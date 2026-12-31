import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';

import {
  DEFAULT_IMAGE_MODEL,
  generateTachitudePlate,
  generateTechnicalSvgDiagram
} from '../gemini-media.mjs';
import {
  renderDeepResearchBriefingHtml,
  runDeepResearchBriefing
} from '../agents/deep-research-briefing.mjs';
import { validateTachitudeHtml } from '../agents/webmaster-agent.mjs';

test('gemini-media.mjs calls Nano Banana 3 over /v1beta/interactions for Tachitude plates and layered SVG diagrams', async (t) => {
  const seen = [];
  const fakePngB64 = Buffer.from('PNG_BYTES').toString('base64');
  const fakeSvgB64 = Buffer.from('<svg viewBox="0 0 800 450"><g id="spine"><rect width="100" height="50"/><script>alert(1)</script></g></svg>').toString('base64');

  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = req.method === 'POST' ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : null;
    seen.push({ method: req.method, url: req.url, apiKey: req.headers['x-goog-api-key'], body });

    res.setHeader('content-type', 'application/json');
    if (req.method === 'POST' && req.url === '/v1beta/interactions') {
      if (body.agent === 'deep-research-preview-04-2026') {
        res.end(JSON.stringify({ id: 'dr_1', status: 'in_progress' }));
        return;
      }
      const isSvg = body.generation_config?.image_config?.task === 'svg_layering';
      res.end(JSON.stringify({
        id: isSvg ? 'img_svg_1' : 'img_plate_1',
        steps: [{
          type: 'model_output',
          content: isSvg
            ? [
                { type: 'image', mime_type: 'image/svg+xml', data: fakeSvgB64 },
                { type: 'image', mime_type: 'image/png', data: fakePngB64 },
                { type: 'text', text: 'Layered SVG generated.' }
              ]
            : [
                { type: 'image', mime_type: 'image/png', data: fakePngB64 },
                { type: 'text', text: 'Plate ready.' }
              ]
        }],
        usage: { total_input_tokens: 80, total_output_tokens: 0, total_tokens: 80 }
      }));
      return;
    }

    if (req.method === 'GET' && req.url === '/v1beta/interactions/dr_1') {
      res.end(JSON.stringify({
        id: 'dr_1',
        status: 'completed',
        steps: [{
          type: 'model_output',
          content: [{
            type: 'text',
            text: '## 800G OS2 Optical Fibre Summary\n- Verify MPO-16 polarity and IEC 61300-3-35 cleanliness.\n- Record bidirectional OLTS and OTDR results per ISO/IEC 14763-3 working-basis practice.'
          }]
        }],
        usage: { total_input_tokens: 500, total_output_tokens: 120, total_tokens: 620 }
      }));
      return;
    }

    res.statusCode = 404;
    res.end(JSON.stringify({ error: { message: 'not found' } }));
  });

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const baseUrl = `http://127.0.0.1:${server.address().port}/v1`;
  const opts = { apiKey: 'AQ.test-key', baseUrl };

  // 1. Tachitude plate generation omits max_output_tokens and uses v1beta
  const plate = await generateTachitudePlate({
    prompt: 'High-density liquid-cooled AI server hall',
    aspectRatio: '16:9',
    imageSize: '2K',
    ...opts
  });
  assert.equal(plate.model, DEFAULT_IMAGE_MODEL);
  assert.equal(plate.image.mimeType, 'image/png');
  assert.equal('max_output_tokens' in (seen[0].body.generation_config || {}), false);

  // 2. Layered SVG technical diagram returns both svgText and previewPng
  const svg = await generateTechnicalSvgDiagram({
    prompt: '800G leaf-spine optical rail topology',
    ...opts
  });
  assert.match(svg.svgText, /^<svg /);
  assert.ok(Buffer.isBuffer(svg.previewPng));
  assert.equal(seen[1].body.generation_config.image_config.task, 'svg_layering');

  // 3. Deep Research + SVG briefing pipeline produces DEC-003 validated HTML with stripped SVG <script>
  const briefing = await runDeepResearchBriefing({
    topic: '800G OS2 Optical Trunks for UK AI Data Centres',
    title: '800G OS2 Optical Trunks for UK AI Data Centres',
    slug: '800g-os2-optical-trunks',
    fileSearchStoreNames: ['fileSearchStores/tachospublickb-godnpx78b7q3'],
    includeSvgDiagram: true,
    pollIntervalMs: 10,
    ...opts
  });
  assert.equal(briefing.validation.valid, true);
  assert.equal(briefing.hasSvgDiagram, true);
  assert.match(briefing.html, /TACHOS LTD/);
  assert.match(briefing.html, /17459934/);
  assert.doesNotMatch(briefing.html, /<script>alert/i);

  const staticCheck = validateTachitudeHtml(
    renderDeepResearchBriefingHtml({ title: 'Sanity Check', slug: 'sanity', bodyMarkdown: '## Scope\n- Verify handover.' })
  );
  assert.equal(staticCheck.valid, true);
});
