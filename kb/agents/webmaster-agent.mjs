// TACHOS Tier-2 Governed Webmaster Agent:
// - Generates DEC-003 Tachitude-compliant static HTML briefings under briefings/<slug>.html + briefings/index.html
// - Updates sitemap.xml additively without touching core pages, CSS, or /forum/
// - Runs automated Tachitude & brand-safety validation before writing or opening a GitHub Pull Request
// - NEVER pushes straight to main: always opens a reviewable PR (or runs --dry-run)

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createStore } from '../store.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..');

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeHref(raw) {
  const s = String(raw || '').trim();
  return /^https?:\/\//i.test(s) ? s : '';
}

function markdownToSimpleHtml(md) {
  const lines = String(md || '').replace(/\r/g, '').split('\n');
  const html = [];
  let inList = false;

  const inline = (text) =>
    escapeHtml(text)
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      if (inList) {
        html.push('</ul>');
        inList = false;
      }
      continue;
    }
    if (line.startsWith('## ')) {
      if (inList) {
        html.push('</ul>');
        inList = false;
      }
      html.push(`<h2>${inline(line.slice(3))}</h2>`);
    } else if (line.startsWith('### ')) {
      if (inList) {
        html.push('</ul>');
        inList = false;
      }
      html.push(`<h3>${inline(line.slice(4))}</h3>`);
    } else if (/^[-*•]\s+/.test(line)) {
      if (!inList) {
        html.push('<ul>');
        inList = true;
      }
      html.push(`<li>${inline(line.replace(/^[-*•]\s+/, ''))}</li>`);
    } else {
      if (inList) {
        html.push('</ul>');
        inList = false;
      }
      html.push(`<p>${inline(line)}</p>`);
    }
  }
  if (inList) html.push('</ul>');
  return html.join('\n');
}

export function renderBriefingHtml(item, { publicOrigin = 'https://tachos.co.uk' } = {}) {
  const origin = String(publicOrigin).replace(/\/+$/, '');
  const slug = String(item.slug || 'briefing').replace(/[^a-z0-9-]/gi, '-').toLowerCase();
  const canonical = `${origin}/briefings/${slug}.html`;
  const title = String(item.title || 'TACHOS Briefing').trim();
  const summary = String(item.summary || title).trim().slice(0, 220);
  const categoryLabel =
    item.category === 'digest'
      ? 'Weekly Executive Digest'
      : item.category === 'technical'
        ? 'Technical Briefing'
        : 'Industry News Wire';
  const pubDate = String(item.publishedAt || new Date().toISOString()).slice(0, 10);
  const sourceHref = safeHref(item.sourceUrl);
  const forumHref = safeHref(item.forumUrl);

  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'NewsArticle',
    headline: title,
    datePublished: item.publishedAt || new Date().toISOString(),
    author: { '@type': 'Organization', name: 'TACHOS LTD' },
    publisher: { '@type': 'Organization', name: 'TACHOS LTD', url: `${origin}/` },
    mainEntityOfPage: canonical,
    description: summary
  });

  return `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)} | TACHOS Briefings</title>
<meta name="description" content="${escapeHtml(summary)}">
<link rel="canonical" href="${escapeHtml(canonical)}">
<link rel="stylesheet" href="../styles.css?v=5">
<link rel="stylesheet" href="../tachos-kb.css?v=4">
<script type="application/ld+json">${jsonLd}</script>
</head>
<body class="work-page">
<main class="tachos-kb" style="padding-top:42px;padding-bottom:64px">
 <div class="tachos-kb__inner" style="max-width:860px">
  <p class="tachos-kb__eyebrow"><a href="../index.html">TACHOS</a> / <a href="index.html">BRIEFINGS</a> / ${escapeHtml(categoryLabel.toUpperCase())}</p>
  <h1 class="tachos-kb__title">${escapeHtml(title)}</h1>
  <p class="tachos-kb__lead">${escapeHtml(item.sourceName || 'TACHOS Wire')} · Published ${escapeHtml(pubDate)} · Curated by ${escapeHtml(item.authorName || 'News_Bot')}</p>
  <article class="kb-card" style="padding:24px;margin-top:20px;line-height:1.65">
   ${markdownToSimpleHtml(item.body || item.summary || '')}
   <div class="tk-news-card__actions" style="margin-top:20px">
    ${forumHref ? `<a class="tk-btn tk-btn--teal tk-btn--sm" href="${escapeHtml(forumHref)}" target="_blank" rel="noopener noreferrer">Discuss in Forum ↗</a>` : ''}
    ${sourceHref ? `<a class="tk-btn tk-btn--ghost tk-btn--sm" href="${escapeHtml(sourceHref)}" target="_blank" rel="noopener noreferrer">Original Source ↗</a>` : ''}
    <a class="tk-btn tk-btn--ghost tk-btn--sm" href="index.html">All Briefings</a>
   </div>
  </article>
 </div>
</main>
<footer class="company-footer">© 2026 TACHOS LTD · Company no. 17459934 · Contact: <a href="mailto:info@tachos.co.uk">info@tachos.co.uk</a></footer>
</body>
</html>
`;
}

export function renderBriefingsIndexHtml(items = [], { publicOrigin = 'https://tachos.co.uk' } = {}) {
  const origin = String(publicOrigin).replace(/\/+$/, '');
  const cards = items
    .map((it) => {
      const slug = String(it.slug || '').replace(/[^a-z0-9-]/gi, '-').toLowerCase();
      const dateStr = String(it.publishedAt || '').slice(0, 10);
      return `   <article class="kb-card tk-news-card">
    <div class="kb-card__top">
     <span class="kb-badge kb-badge--verified">${escapeHtml(it.category || 'news')}</span>
     <span class="tk-news-card__meta">${escapeHtml(it.sourceName || 'TACHOS Wire')} · ${escapeHtml(dateStr)}</span>
    </div>
    <h2 class="kb-card__title"><a href="${escapeHtml(slug)}.html">${escapeHtml(it.title)}</a></h2>
    <p class="kb-card__summary">${escapeHtml(it.summary || '')}</p>
   </article>`;
    })
    .join('\n');

  return `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Industry Briefings &amp; Wire | TACHOS</title>
<meta name="description" content="Data-centre, telecoms, optical fibre, and AI infrastructure briefings curated by TACHOS LTD.">
<link rel="canonical" href="${escapeHtml(origin)}/briefings/">
<link rel="stylesheet" href="../styles.css?v=5">
<link rel="stylesheet" href="../tachos-kb.css?v=4">
</head>
<body class="work-page">
<main class="tachos-kb" style="padding-top:42px;padding-bottom:64px">
 <div class="tachos-kb__inner">
  <p class="tachos-kb__eyebrow"><a href="../index.html">TACHOS</a> / INDUSTRY BRIEFINGS</p>
  <h1 class="tachos-kb__title">Data centre &amp; telecoms briefings</h1>
  <p class="tachos-kb__lead">Archive of published industry news briefs, specialist engineering developments, and weekly UK/EU executive digests.</p>
  <div class="kb-grid" style="margin-top:20px">
${cards || '   <div class="kb-empty">No archived briefings yet.</div>'}
  </div>
 </div>
</main>
<footer class="company-footer">© 2026 TACHOS LTD · Company no. 17459934 · Contact: <a href="mailto:info@tachos.co.uk">info@tachos.co.uk</a></footer>
</body>
</html>
`;
}

/**
 * Validates DEC-003 Tachitude compliance and basic HTML safety before writing or opening a PR.
 */
export function validateTachitudeHtml(html) {
  const errors = [];
  const raw = String(html || '');
  if (!raw.includes('styles.css')) errors.push('Missing mandatory Tachitude styles.css reference.');
  if (!raw.includes('TACHOS LTD') || !raw.includes('17459934')) errors.push('Missing mandatory TACHOS LTD company footer.');
  if (/\btacos\b/i.test(raw)) errors.push('Brand violation (DEC-003): prohibited word detected.');
  if (/<script(?![^>]*application\/ld\+json)/i.test(raw)) errors.push('Unexpected inline executable <script> tag detected.');
  return { valid: errors.length === 0, errors };
}

export function mergeSitemapUrls(existingXml, newUrls = []) {
  const cleanExisting = String(existingXml || '').trim();
  const urlsToAdd = [];
  for (const rawUrl of newUrls) {
    const url = safeHref(rawUrl);
    if (!url || cleanExisting.includes(`<loc>${url}</loc>`)) continue;
    urlsToAdd.push(`  <url><loc>${url}</loc><changefreq>weekly</changefreq><priority>0.6</priority></url>`);
  }
  if (urlsToAdd.length === 0) return cleanExisting;
  if (cleanExisting.includes('</urlset>')) {
    return cleanExisting.replace('</urlset>', `${urlsToAdd.join('\n')}\n</urlset>`);
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlsToAdd.join('\n')}\n</urlset>\n`;
}

export async function runWebmasterPr({
  store,
  repoRoot = REPO_ROOT,
  publicOrigin = 'https://tachos.co.uk',
  limit = 12,
  dryRun = true,
  openPr = false,
  env = process.env,
  fetchImpl = globalThis.fetch
} = {}) {
  const ownsStore = !store;
  const activeStore = store ?? createStore({ dbPath: env.TACHOS_DB_PATH });

  try {
    const items = activeStore.listNewsWireItems({ status: 'published', limit });
    const generated = [];
    const errors = [];

    for (const item of items) {
      const slug = String(item.slug || '').replace(/[^a-z0-9-]/gi, '-').toLowerCase();
      const html = renderBriefingHtml(item, { publicOrigin });
      const check = validateTachitudeHtml(html);
      if (!check.valid) {
        errors.push({ slug, errors: check.errors });
        continue;
      }
      generated.push({
        slug,
        relPath: `briefings/${slug}.html`,
        url: `${String(publicOrigin).replace(/\/+$/, '')}/briefings/${slug}.html`,
        html
      });
    }

    const indexHtml = renderBriefingsIndexHtml(items, { publicOrigin });
    const indexCheck = validateTachitudeHtml(indexHtml);
    if (!indexCheck.valid) {
      errors.push({ slug: 'index', errors: indexCheck.errors });
    }

    const summary = {
      dryRun: Boolean(dryRun),
      generatedCount: generated.length,
      files: generated.map((g) => g.relPath).concat(generated.length > 0 ? ['briefings/index.html', 'sitemap.xml'] : []),
      validationErrors: errors,
      prUrl: null
    };

    if (dryRun || generated.length === 0 || !indexCheck.valid) {
      return summary;
    }

    const briefingsDir = path.join(repoRoot, 'briefings');
    fs.mkdirSync(briefingsDir, { recursive: true });
    for (const g of generated) {
      fs.writeFileSync(path.join(repoRoot, g.relPath), g.html, 'utf8');
    }
    fs.writeFileSync(path.join(briefingsDir, 'index.html'), indexHtml, 'utf8');

    const sitemapPath = path.join(repoRoot, 'sitemap.xml');
    if (fs.existsSync(sitemapPath)) {
      const existing = fs.readFileSync(sitemapPath, 'utf8');
      const updated = mergeSitemapUrls(
        existing,
        [`${String(publicOrigin).replace(/\/+$/, '')}/briefings/`, ...generated.map((g) => g.url)]
      );
      fs.writeFileSync(sitemapPath, updated, 'utf8');
    }

    if (openPr) {
      const githubToken = String(env.GITHUB_TOKEN || env.TACHOS_GITHUB_TOKEN || '').trim();
      const repoSlug = String(env.TACHOS_GITHUB_REPO || 'NiallSeletzky/tachos').trim();
      const branch = `bot/briefings-${new Date().toISOString().slice(0, 10)}`;
      execFileSync('git', ['checkout', '-B', branch], { cwd: repoRoot, stdio: 'pipe' });
      execFileSync('git', ['add', 'briefings', 'sitemap.xml'], { cwd: repoRoot, stdio: 'pipe' });
      const statusOut = execFileSync('git', ['status', '--porcelain'], { cwd: repoRoot, encoding: 'utf8' }).trim();
      if (statusOut) {
        execFileSync('git', ['commit', '-m', `chore(briefings): publish ${generated.length} Tachitude static briefings`], {
          cwd: repoRoot,
          stdio: 'pipe'
        });
        execFileSync('git', ['push', '-u', 'origin', branch], { cwd: repoRoot, stdio: 'pipe' });
        if (githubToken && typeof fetchImpl === 'function') {
          const res = await fetchImpl(`https://api.github.com/repos/${repoSlug}/pulls`, {
            method: 'POST',
            headers: {
              authorization: `Bearer ${githubToken}`,
              accept: 'application/vnd.github+json',
              'content-type': 'application/json',
              'user-agent': 'TACHOS-Webmaster-Agent/2.0'
            },
            body: JSON.stringify({
              title: `chore(briefings): publish ${generated.length} static Tachitude briefings`,
              head: branch,
              base: 'main',
              body: `Automated Tier-2 Webmaster PR publishing ${generated.length} DEC-003 validated static briefing pages under \`briefings/\` and updating \`sitemap.xml\`. Merging triggers HostArmada deployment.`
            })
          });
          if (res.ok) {
            const prData = await res.json();
            summary.prUrl = prData.html_url || null;
          }
        }
      }
    }

    return summary;
  } finally {
    if (ownsStore) activeStore.close();
  }
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectRun) {
  const dryRun = !process.argv.includes('--write') && !process.argv.includes('--open-pr');
  const openPr = process.argv.includes('--open-pr');
  runWebmasterPr({ dryRun, openPr })
    .then((res) => process.stdout.write(`${JSON.stringify(res, null, 2)}\n`))
    .catch((err) => {
      process.stderr.write(`TACHOS webmaster agent failed: ${err.message}\n`);
      process.exitCode = 1;
    });
}
