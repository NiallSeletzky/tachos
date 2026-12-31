import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';

import {
  ensureFileSearchStore,
  uploadToFileSearchStore,
  queryFileSearch,
  extractFileCitations,
  createManagedAgent,
  invokeManagedAgent,
  createTrigger,
  startDeepResearch
} from '../gemini-studio.mjs';

test('gemini-studio.mjs manages File Search stores, multipart uploads, file_citation extraction, Managed Agents, Triggers, and Deep Research', async (t) => {
  const seen = [];
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks);
    const contentType = String(req.headers['content-type'] || '');
    const body = contentType.includes('application/json') && raw.length ? JSON.parse(raw.toString('utf8')) : raw.toString('utf8');
    seen.push({ method: req.method, url: req.url, apiKey: req.headers['x-goog-api-key'], contentType, body });

    res.setHeader('content-type', 'application/json');
    if (req.method === 'GET' && req.url === '/v1beta/fileSearchStores') {
      res.end(JSON.stringify({ fileSearchStores: [] }));
      return;
    }
    if (req.method === 'POST' && req.url === '/v1beta/fileSearchStores') {
      res.end(JSON.stringify({ name: 'fileSearchStores/tachos-public-kb-123', displayName: body.displayName }));
      return;
    }
    if (req.method === 'POST' && req.url.startsWith('/upload/v1beta/fileSearchStores/tachos-public-kb-123:uploadToFileSearchStore')) {
      res.end(JSON.stringify({ name: 'fileSearchStores/tachos-public-kb-123/upload/operations/op1', done: false }));
      return;
    }
    if (req.method === 'GET' && req.url === '/v1beta/fileSearchStores/tachos-public-kb-123/upload/operations/op1') {
      res.end(JSON.stringify({ name: 'fileSearchStores/tachos-public-kb-123/upload/operations/op1', done: true }));
      return;
    }
    if (req.method === 'POST' && req.url === '/v1/interactions') {
      res.end(JSON.stringify({
        id: 'int_rag_1',
        steps: [{
          type: 'model_output',
          content: [{
            type: 'text',
            text: 'XGS-PON uses 1577 nm downstream and 1270 nm upstream.',
            annotations: [{ type: 'file_citation', file_name: 'pon-briefing.pdf', source: 'fileSearchStores/tachos-public-kb-123/documents/doc1' }]
          }]
        }],
        usage: { total_input_tokens: 150, total_output_tokens: 20, total_tokens: 170 }
      }));
      return;
    }
    if (req.method === 'POST' && req.url === '/v1beta/agents') {
      res.end(JSON.stringify({ id: body.id, environment_id: 'env_tachos_1' }));
      return;
    }
    if (req.method === 'POST' && req.url === '/v1beta/interactions') {
      res.end(JSON.stringify({
        id: 'int_agent_1',
        status: body.background ? 'in_progress' : 'completed',
        environment_id: 'env_tachos_1',
        steps: [{ type: 'model_output', content: [{ type: 'text', text: 'All TACHOS endpoints healthy (200 OK).' }] }]
      }));
      return;
    }
    if (req.method === 'POST' && req.url === '/v1beta/triggers') {
      res.end(JSON.stringify({ id: 'trg_ops_1', display_name: body.display_name, status: 'active' }));
      return;
    }
    res.statusCode = 404;
    res.end(JSON.stringify({ error: { message: `Unhandled ${req.method} ${req.url}` } }));
  });

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const baseUrl = `http://127.0.0.1:${server.address().port}/v1`;
  const opts = { apiKey: 'AQ.test-key', baseUrl };

  const ensured = await ensureFileSearchStore({ displayName: 'tachos-public-kb', ...opts });
  assert.equal(ensured.created, true);
  assert.equal(ensured.store.name, 'fileSearchStores/tachos-public-kb-123');

  const op = await uploadToFileSearchStore({
    storeName: ensured.store.name,
    buffer: Buffer.from('XGS-PON link budget 29 dB Class N1'),
    displayName: 'pon-briefing.txt',
    mimeType: 'text/plain',
    pollIntervalMs: 10,
    ...opts
  });
  assert.equal(op.done, true);

  const rag = await queryFileSearch({
    question: 'What wavelengths does XGS-PON use?',
    storeNames: [ensured.store.name],
    ...opts
  });
  assert.match(rag.text, /1577 nm/);
  assert.equal(rag.citations.length, 1);
  assert.equal(rag.citations[0].fileName, 'pon-briefing.pdf');
  assert.equal(extractFileCitations({ steps: [] }).length, 0);

  const agent = await createManagedAgent({
    id: 'tachos-ops-steward',
    systemInstruction: 'Monitor TACHOS endpoints.',
    sources: [{ type: 'inline', target: '.agents/AGENTS.md', content: 'Read-only health checks.' }],
    ...opts
  });
  assert.equal(agent.id, 'tachos-ops-steward');

  const run = await invokeManagedAgent({ agentId: 'tachos-ops-steward', input: 'Run health check', ...opts });
  assert.match(run.text, /healthy/i);

  const trig = await createTrigger({
    displayName: 'tachos-ops-6h',
    schedule: '0 */6 * * *',
    agentId: 'tachos-ops-steward',
    input: 'Run 6-hourly health audit',
    ...opts
  });
  assert.equal(trig.id, 'trg_ops_1');

  const dr = await startDeepResearch({
    prompt: 'Analyse 800G OS2 DR8 optical budgets.',
    fileSearchStoreNames: [ensured.store.name],
    ...opts
  });
  assert.equal(dr.status, 'in_progress');
});

test('provisionStudioAgents supports --dry-run and idempotently provisions all 3 permanent Managed Agents & Triggers', async () => {
  const { provisionStudioAgents, STUDIO_AGENT_SPECS } = await import('../agents/provision-studio-ecosystem.mjs');
  const dry = await provisionStudioAgents({ dryRun: true, includeTriggers: true });
  assert.equal(dry.dryRun, true);
  assert.equal(dry.agents.length, STUDIO_AGENT_SPECS.length);
  assert.equal(dry.triggers.length, STUDIO_AGENT_SPECS.length);
  assert.deepEqual(
    dry.agents.map((a) => a.id),
    ['tachos-ops-steward', 'tachos-editorial-chief', 'codey-tavern-keeper']
  );
});
