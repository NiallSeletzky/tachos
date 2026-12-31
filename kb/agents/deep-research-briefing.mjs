// Zero-dependency Deep Research + Nano Banana 3 DEC-003 Tachitude Briefing Pipeline.
// Draft-only / PR-ready: generates validated British-English engineering briefings without pushing to main.

import fs from 'node:fs';
import path from 'node:path';
import { extractInteractionText, extractInteractionUsage, normalizeGeminiBaseUrl } from '../gemini-client.mjs';
import { startDeepResearch, DEFAULT_DEEP_RESEARCH_AGENT } from '../gemini-studio.mjs';
import { generateTechnicalSvgDiagram } from '../gemini-media.mjs';
import { validateTachitudeHtml } from './webmaster-agent.mjs';

function escapeHtml(raw = '') {
  return String(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeSvgMarkup(svgText = '') {
  const clean = String(svgText || '').trim();
  if (!clean.startsWith('<svg')) return '';
  // Strip any executable <script> tags or inline event handlers from generated SVGs.
  return clean
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
}

function markdownToBriefingHtml(markdown = '') {
  const lines = String(markdown || '').split(/\r?\n/);
  const out = [];
  let inList = false;
  const closeList = () => {
    if (inList) {
      out.push('</ul>');
      inList = false;
    }
  };
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      closeList();
      continue;
    }
    if (line.startsWith('### ')) {
      closeList();
      out.push(`<h3>${escapeHtml(line.slice(4))}</h3>`);
    } else if (line.startsWith('## ')) {
      closeList();
      out.push(`<h2>${escapeHtml(line.slice(3))}</h2>`);
    } else if (line.startsWith('# ')) {
      closeList();
      out.push(`<h2>${escapeHtml(line.slice(2))}</h2>`);
    } else if (/^[-*]\s+/.test(line)) {
      if (!inList) {
        out.push('<ul>');
        inList = true;
      }
      out.push(`<li>${escapeHtml(line.replace(/^[-*]\s+/, ''))}</li>`);
    } else {
      closeList();
      out.push(`<p>${escapeHtml(line)}</p>`);
    }
  }
  closeList();
  return out.join('\n');
}

export async function pollDeepResearchInteraction({
  interactionId,
  pollIntervalMs = 5000,
  maxWaitMs = 600_000,
  apiKey,
  baseUrl,
  env = process.env,
  fetchImpl = globalThis.fetch,
  signal
}) {
  const key = String(apiKey || env?.GEMINI_STUDIO_API_KEY || env?.GEMINI_API_KEY || '').trim();
  if (!key) throw new Error('GEMINI_API_KEY (or GEMINI_STUDIO_API_KEY) is required');
  const beta = normalizeGeminiBaseUrl(baseUrl, { beta: true });
  const deadline = Date.now() + maxWaitMs;

  while (Date.now() < deadline) {
    const res = await fetchImpl(`${beta}/interactions/${encodeURIComponent(interactionId)}`, {
      method: 'GET',
      signal,
      headers: { 'x-goog-api-key': key }
    });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(`Deep Research poll HTTP ${res.status}: ${payload?.error?.message || 'poll failed'}`);
    }
    const status = String(payload?.status || '');
    if (status === 'completed') {
      return {
        id: payload?.id || interactionId,
        status,
        text: extractInteractionText(payload),
        usage: extractInteractionUsage(payload),
        raw: payload
      };
    }
    if (['failed', 'cancelled', 'incomplete'].includes(status)) {
      throw new Error(`Deep Research ended with status: ${status}`);
    }
    await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
  }
  throw new Error('Deep Research polling timed out');
}

export function renderDeepResearchBriefingHtml({
  title,
  slug,
  workAreaLabel = 'WA-03 · Optical Fibre & Data Centre Infrastructure',
  summary = '',
  bodyMarkdown = '',
  svgDiagram = '',
  publishedDate = new Date().toISOString().slice(0, 10),
  publicOrigin = 'https://tachos.co.uk'
}) {
  const safeSlug = String(slug || 'briefing').replace(/[^a-z0-9-]/gi, '-').toLowerCase();
  const origin = String(publicOrigin).replace(/\/+$/, '');
  const cleanSvg = sanitizeSvgMarkup(svgDiagram);
  const figureHtml = cleanSvg
    ? `<figure class="briefing-figure">${cleanSvg}<figcaption>Generated technical reference diagram — verify all dimensions and optical/electrical parameters against approved client designs.</figcaption></figure>`
    : '';

  return `<!doctype html>
<html lang="en-GB">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${escapeHtml(title)} | TACHOS Briefings</title>
  <meta name="description" content="${escapeHtml(summary || title)}">
  <link rel="canonical" href="${escapeHtml(origin)}/briefings/${escapeHtml(safeSlug)}.html">
  <link rel="stylesheet" href="../styles.css?v=9">
  <link rel="stylesheet" href="../tachos-kb.css?v=8">
</head>
<body class="work-page">
  <header class="site-nav">
    <div class="site-nav__inner">
      <a class="site-nav__brand" href="../index.html" aria-label="TACHOS home"><span class="brand">TACHOS <span class="stache" aria-hidden="true">〰</span></span><span class="site-nav__tag">UK Data Centres</span></a>
      <nav class="site-nav__links" aria-label="Primary">
        <a class="site-nav__link" href="../index.html#ask-expert">Ask an Expert</a>
        <a class="site-nav__link" href="../blog.html">Dispatches &amp; Guides</a>
        <a class="site-nav__link" href="index.html" aria-current="page">PDF Briefings</a>
        <a class="site-nav__link" href="/forum/">Full Forum ↗</a>
      </nav>
    </div>
  </header>
  <main class="content">
    <p class="eyebrow">${escapeHtml(workAreaLabel)} · ${escapeHtml(publishedDate)}</p>
    <h1>${escapeHtml(title)}</h1>
    ${summary ? `<p class="lead">${escapeHtml(summary)}</p>` : ''}
    ${figureHtml}
    <article class="briefing-body">
      ${markdownToBriefingHtml(bodyMarkdown)}
    </article>
    <aside class="note"><strong>Working-basis notice:</strong> This engineering briefing is prepared by TACHOS LTD for technical reference in British English. Standards referenced (such as BICSI, ISO/IEC 22237, ISO/IEC 11801, ISO/IEC 14763-3, IEEE 802.3, and ASHRAE) serve strictly as working-basis technical references, not claims of formal compliance or certification.</aside>
  </main>
  <footer class="company-footer">© 2026 TACHOS LTD · Company no. 17459934 · <a href="mailto:info@tachos.co.uk">info@tachos.co.uk</a> · <a href="../blog.html">Data-centre dispatches &amp; technical guides</a> · <a href="index.html">PDF Briefings</a> · <a href="../privacy.html">Privacy</a></footer>
</body>
</html>
`;
}

export async function runDeepResearchBriefing({
  topic,
  title,
  slug,
  workAreaLabel = 'WA-03 · Optical Fibre & AI Infrastructure',
  fileSearchStoreNames = [],
  includeSvgDiagram = false,
  svgPrompt = '',
  agent = DEFAULT_DEEP_RESEARCH_AGENT,
  writeToDisk = false,
  repoRoot = process.cwd(),
  pollIntervalMs = 5000,
  maxWaitMs = 600_000,
  apiKey,
  baseUrl,
  env = process.env,
  fetchImpl = globalThis.fetch,
  signal
}) {
  const prompt = [
    `Prepare a rigorous UK data-centre engineering briefing in British English on: ${topic}.`,
    'Structure with clear ## headings, concise technical bullets, and practical field verification checks.',
    'Frame standards (BICSI, ISO/IEC 22237, ISO/IEC 11801, ISO/IEC 14763-3, IEEE 802.3, ASHRAE) strictly as working-basis technical references — never claim formal certification or accreditation.'
  ].join('\n');

  const started = await startDeepResearch({ prompt, fileSearchStoreNames, agent, apiKey, baseUrl, env, fetchImpl, signal });
  const completed =
    started?.status === 'completed'
      ? { id: started.id, status: 'completed', text: extractInteractionText(started), usage: extractInteractionUsage(started) }
      : await pollDeepResearchInteraction({ interactionId: started.id, pollIntervalMs, maxWaitMs, apiKey, baseUrl, env, fetchImpl, signal });

  let svgDiagram = '';
  if (includeSvgDiagram) {
    const diagram = await generateTechnicalSvgDiagram({
      prompt: svgPrompt || `Architecture and signal-flow diagram for ${title || topic}`,
      apiKey,
      baseUrl,
      env,
      fetchImpl,
      signal
    });
    svgDiagram = diagram.svgText || '';
  }

  const html = renderDeepResearchBriefingHtml({
    title: title || topic,
    slug,
    workAreaLabel,
    summary: `Deep-research technical briefing on ${topic}.`,
    bodyMarkdown: completed.text,
    svgDiagram
  });

  const validation = validateTachitudeHtml(html);
  if (!validation.valid) {
    throw new Error(`Generated briefing failed DEC-003 Tachitude validation: ${validation.errors.join('; ')}`);
  }

  let outputPath = null;
  if (writeToDisk) {
    const safeSlug = String(slug || 'briefing').replace(/[^a-z0-9-]/gi, '-').toLowerCase();
    outputPath = path.join(repoRoot, 'briefings', `${safeSlug}.html`);
    fs.writeFileSync(outputPath, html, 'utf8');
  }

  return {
    interactionId: completed.id,
    validation,
    hasSvgDiagram: Boolean(svgDiagram),
    outputPath,
    html,
    usage: completed.usage
  };
}
