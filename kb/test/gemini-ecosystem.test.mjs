import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';

import {
  DEFAULT_GEMINI_MODEL,
  DEFAULT_GEMINI_FRONTIER_MODEL,
  migrateGeminiModel,
  extractInteractionText,
  createGeminiInteraction,
  evaluateGeminiDecisions,
  triageNewsItemWithDecisions
} from '../gemini-client.mjs';
import { resolveProviderConfig, answerQuestion } from '../llm.mjs';
import { routeQuestionToSpecialistSmart } from '../agents/specialists.mjs';

test('migrateGeminiModel upgrades retired Gemini models and resolveProviderConfig defaults to gemini-helium on /v1', () => {
  assert.equal(migrateGeminiModel('gemini-2.5-flash'), DEFAULT_GEMINI_MODEL);
  assert.equal(migrateGeminiModel('gemini-2.5-pro'), DEFAULT_GEMINI_FRONTIER_MODEL);
  assert.equal(migrateGeminiModel('gemini-2.0-flash'), DEFAULT_GEMINI_MODEL);
  assert.equal(migrateGeminiModel('gemini-4-argon'), DEFAULT_GEMINI_MODEL);
  assert.equal(migrateGeminiModel('gemini-4-carbon'), 'gemini-4-carbon');

  const cfg = resolveProviderConfig({ GEMINI_API_KEY: 'test-key' });
  assert.equal(cfg.provider, 'gemini');
  assert.equal(cfg.model, 'gemini-helium');
  assert.equal(cfg.baseUrl, 'https://generativelanguage.googleapis.com/v1');
});

test('extractInteractionText reads trailing consecutive model_output steps and ignores earlier thought/tool steps', () => {
  const payload = {
    id: 'int_abc',
    steps: [
      { type: 'thought', summary: 'Checking optical budget' },
      { type: 'google_search_call', arguments: { query: '800G OS2 MPO-16' } },
      { type: 'model_output', content: [{ type: 'text', text: 'Verify IEC 61300-3-35 cleanliness.' }] },
      { type: 'model_output', content: [{ type: 'text', text: 'Record bidirectional OLTS + OTDR.' }] }
    ]
  };
  assert.equal(
    extractInteractionText(payload),
    'Verify IEC 61300-3-35 cleanliness.\nRecord bidirectional OLTS + OTDR.'
  );
});

test('Gemini Interactions API & Decisions API work end-to-end over zero-dep REST with smart specialist routing and news triage', async (t) => {
  const seen = [];
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    seen.push({ url: req.url, apiKey: req.headers['x-goog-api-key'], body });

    res.setHeader('content-type', 'application/json');
    if (req.url === '/v1/interactions') {
      res.end(JSON.stringify({
        id: 'int_live_1',
        steps: [
          {
            type: 'model_output',
            content: [{ type: 'text', text: 'Use Type-A/B MPO-16 polarity mapping and inspect every ferrule under IEC 61300-3-35 [1].' }]
          }
        ],
        usage: { total_input_tokens: 95, total_output_tokens: 24, total_tokens: 119 }
      }));
      return;
    }

    if (req.url === '/v1beta/decisions') {
      if (body.questions?.specialist) {
        res.end(JSON.stringify({
          answers: {
            specialist: {
              type: 'choice',
              choice: 'rack-thermal',
              confidence: 0.92,
              probabilities: { 'rack-thermal': 0.92, 'delivery-handover': 0.08 }
            },
            is_dc_engineering: { type: 'noul', noul: 0.97, confidence: 0.97 }
          },
          usage: { total_input_tokens: 110, total_output_tokens: 0, total_tokens: 110 }
        }));
        return;
      }
      if (body.questions?.is_sponsored_fluff) {
        const isPromo = String(body.input || '').toLowerCase().includes('sponsored');
        res.end(JSON.stringify({
          answers: {
            is_relevant: { type: 'noul', noul: isPromo ? 0.3 : 0.95, confidence: 0.95 },
            is_sponsored_fluff: { type: 'noul', noul: isPromo ? 0.94 : 0.04, confidence: 0.94 },
            worth_linkedin: { type: 'noul', noul: isPromo ? 0.05 : 0.88, confidence: 0.88 },
            work_area: { type: 'choice', choice: 'cabling', confidence: 0.91 }
          },
          usage: { total_input_tokens: 84, total_output_tokens: 0, total_tokens: 84 }
        }));
        return;
      }
    }

    res.statusCode = 404;
    res.end(JSON.stringify({ error: { message: 'unexpected route' } }));
  });

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const baseV1 = `http://127.0.0.1:${server.address().port}/v1`;
  const env = { GEMINI_API_KEY: 'test-gemini-key', GEMINI_BASE_URL: baseV1 };

  // 1. Direct Interactions call omits deprecated temperature/top_p/top_k and parses steps + usage
  const direct = await createGeminiInteraction({
    apiKey: env.GEMINI_API_KEY,
    model: 'gemini-helium',
    systemInstruction: 'Be concise.',
    input: 'Check MPO-16 polarity.',
    maxOutputTokens: 400,
    baseUrl: baseV1
  });
  assert.equal(direct.id, 'int_live_1');
  assert.equal(direct.usage.inputTokens, 95);
  assert.equal(seen[0].url, '/v1/interactions');
  assert.equal(seen[0].apiKey, 'test-gemini-key');
  assert.equal('temperature' in (seen[0].body.generation_config || {}), false);

  // 2. answerQuestion routes through Interactions API when GEMINI_API_KEY is configured
  const qa = await answerQuestion({
    question: 'Check MPO-16 polarity?',
    articles: [{ id: 'a1', slug: 'cabling', title: 'Cabling Guide', workArea: 'cabling', status: 'engineer_verified', summary: 'MPO-16 guide.' }],
    env
  });
  assert.equal(qa.provider, 'gemini');
  assert.equal(qa.model, 'gemini-helium');
  assert.match(qa.answer, /MPO-16/);

  // 3. Ambiguous question escalates cleanly to Decisions API (/v1beta/decisions)
  const smart = await routeQuestionToSpecialistSmart(
    'Our white-space heat rejection loop keeps tripping high delta-T alarms overnight.',
    { env }
  );
  assert.equal(smart.specialist.id, 'rack-thermal');
  assert.equal(smart.reason, 'gemini_decisions_routing');
  assert.equal(seen.some((s) => s.url === '/v1beta/decisions' && s.body.model === 'gemini-decision-2'), true);

  // 4. News triage accepts deep technical story and rejects sponsored promo
  const good = await triageNewsItemWithDecisions({
    title: 'Slough campus deploys 800G OS2 optical trunks',
    summary: 'Multi-hall optical fabric upgrade using IEC 61300-3-35 inspection.',
    source: 'DCD',
    env
  });
  assert.equal(good.evaluated, true);
  assert.equal(good.accept, true);
  assert.equal(good.workArea, 'cabling');

  const promo = await triageNewsItemWithDecisions({
    title: 'Sponsored: 5 reasons to love our mystery widget',
    summary: 'Sponsored advertorial press release.',
    source: 'PromoWire',
    env
  });
  assert.equal(promo.evaluated, true);
  assert.equal(promo.accept, false);
  assert.equal(promo.reason, 'decisions_sponsored_fluff');

  // 5. Offline safety: without GEMINI_API_KEY, triage passes through without throwing
  const offline = await triageNewsItemWithDecisions({ title: 'Offline test', env: {} });
  assert.equal(offline.evaluated, false);
  assert.equal(offline.accept, true);

  // 6. Direct Decisions helper verifies usage extraction
  const rawDec = await evaluateGeminiDecisions({
    apiKey: env.GEMINI_API_KEY,
    baseUrl: baseV1,
    input: 'Sponsored promo',
    questions: { is_sponsored_fluff: { type: 'noul', instructions: 'Sponsored?' } }
  });
  assert.equal(rawDec.usage.outputTokens, 0);
});
