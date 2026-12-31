import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createStore } from '../store.mjs';
import { createTachosKbServer } from '../server.mjs';
import {
  decodeHtmlEntities,
  stripHtmlSafe,
  stripBbcode,
  sanitizePlainText,
  sanitizeMarkdownBody,
  matchesKeyword
} from '../sanitize.mjs';
import { routeQuestionToSpecialist } from '../agents/specialists.mjs';
import { runSpecialistFleet } from '../agents/specialist-fleet.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..');

test('kb/sanitize.mjs strips real/double-encoded HTML & BBCode while preserving engineering inequalities and placeholders', () => {
  assert.equal(decodeHtmlEntities('&amp;lt;b&amp;gt;800G&amp;lt;/b&amp;gt; &pound;25 &hellip;'), '<b>800G</b> £25 …');

  // Wagtail entity-encoded HTML tags are stripped cleanly
  const wagtail = '&lt;p data-block-key=&quot;kpelz&quot;&gt;The UAE telco will pay $85m upfront.&lt;/p&gt;';
  assert.equal(stripHtmlSafe(wagtail), 'The UAE telco will pay $85m upfront.');

  // Engineering inequalities & placeholders MUST survive untouched
  const techExpr = 'Verify latency < 5ms and util > 80% on <rack-id> / <ASN> with <b>clean</b> optics';
  const cleaned = stripHtmlSafe(techExpr);
  assert.match(cleaned, /latency < 5ms and util > 80%/);
  assert.match(cleaned, /<rack-id>/);
  assert.match(cleaned, /<ASN>/);
  assert.doesNotMatch(cleaned, /<b>|<\/b>/i);

  // BBCode & truncated trailing tags stripped cleanly
  const bb = '[b]Development:[/b] 800G OS2 [url=https://example.com]Spec[/url] [url=https://ww';
  assert.equal(stripBbcode(bb), 'Development: 800G OS2 Spec');

  // Bot boilerplate & repetitive summary prefix removed
  const dirty = 'AI-drafted engineering summary (pending TACHOS engineer review): [CiscoOps_AI — Cisco Generalist | Technical Development Briefing] **Nexus 9000** update';
  assert.equal(sanitizePlainText(dirty), 'Nexus 9000 update');

  // Markdown body preserves headings with blank lines and removes HTML/BBCode
  const md = sanitizeMarkdownBody('## Summary\n<p>Check [b]MPO-16[/b] polarity.</p>\n## Next\n- Verify loss');
  assert.match(md, /## Summary\n\nCheck \*\*MPO-16\*\* polarity\./);
  assert.match(md, /## Next\n\n- Verify loss/);
  assert.doesNotMatch(md, /<p>|<\/p>|\[b\]/i);
});

test('Word-boundary keyword matching prevents short-code false positives (sc/sn/ist/sat)', () => {
  assert.equal(matchesKeyword('cisco scope schedule', 'sc'), false);
  assert.equal(matchesKeyword('sc connector polish', 'sc'), true);
  assert.equal(matchesKeyword('existing list of switches', 'ist'), false);
  assert.equal(matchesKeyword('run ist commissioning', 'ist'), true);
  assert.equal(matchesKeyword('saturday satellite feed', 'sat'), false);
  assert.equal(matchesKeyword('complete sat sign-off', 'sat'), true);

  const routed = routeQuestionToSpecialist('Cisco Nexus 9000 scope schedule check');
  assert.equal(routed.specialist.id, 'cisco-generalist');
});

test('SQLite listArticles sorts Engineer-Verified guides in canonical Five Works order (WA-01..WA-05)', () => {
  const store = createStore({ dbPath: ':memory:' });
  try {
    const tempStore = store.db.prepare('PRAGMA temp_store').get();
    assert.equal(Number(tempStore?.temp_store), 2);
    const verified = store.listArticles({ status: 'engineer_verified' });
    assert.deepEqual(
      verified.map((a) => a.workArea),
      ['project-delivery', 'rack-stack', 'cabling', 'network', 'documentation']
    );
  } finally {
    store.close();
  }
});

test('runArticleHygiene purges polluted/duplicate/stub/live_* drafts, preserves verified & seeded guides, and never leaks migration keys into getBotControls()', () => {
  const store = createStore({ dbPath: ':memory:', autoHygiene: false });
  try {
    // Seed realistic polluted production rows directly into SQLite
    const insertRaw = store.db.prepare(`
      INSERT INTO articles (
        slug, title, work_area, work_area_label, status, summary,
        standards_json, deliverables_json, checklist_json, body,
        source_url, source_forum_topic_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, 'ai_drafted', ?, '[]', '[]', '[]', ?, ?, ?, '2026-12-14T00:00:00Z', '2026-12-14T00:00:00Z')
    `);

    insertRaw.run(
      'forum-cisco-generalist-big-dumb-networking',
      '[Cisco Generalist] Big, dumb networking',
      'network',
      '4 · Network Implementation',
      'AI-drafted engineering summary (pending TACHOS engineer review): [CiscoOps_AI — Cisco Generalist] ...',
      '## Source Context\nNet_Bot: [b]No relevant technical development covered.[/b]',
      'https://tachos.co.uk/forum/viewtopic.php?f=8&t=13',
      '13'
    );
    insertRaw.run(
      'forum-standards',
      'Standards',
      'documentation',
      '5 · Documentation & Handover',
      'AI-drafted engineering summary (pending TACHOS engineer review): Documentation standards tbd',
      '## Source Context\nadmin: Documentation standards tbd',
      'https://tachos.co.uk/forum/viewtopic.php?f=9&t=6',
      '6'
    );
    insertRaw.run(
      'rack-thermal-sponsored-cooling',
      'Sponsored: The cooling question is settled',
      'rack-stack',
      '2 · Rack & Stack',
      'AI-drafted engineering summary (pending TACHOS engineer review): <p data-block-key="55imk">Sponsored post</p>',
      '## Source Context\n**No coverage of the Subzero Engineering predictions in TACHOS sources.**',
      'https://www.datacenterdynamics.com/en/opinions/sponsored-cooling/',
      'live_1797236217742'
    );
    insertRaw.run(
      'nvidia-retail-shoppers',
      'Serve More Shoppers at Once: Scale Your Retail AI Assistant with NVIDIA Nemotron',
      'network',
      '4 · Network Implementation',
      'AI-drafted engineering summary (pending TACHOS engineer review): Retail shopper AI agents.',
      '## Source Context\n**No relevant technical development covered.**',
      'https://developer.nvidia.com/blog/retail-shoppers/',
      '12'
    );
    insertRaw.run(
      'clean-custom-field-note',
      '<b>800G OSFP Thermal Margin Field Note</b>',
      'cabling',
      '3 · Cabling & Patch Management',
      'AI-drafted engineering summary (pending TACHOS engineer review): <p>Verify <b>OSFP</b> cage airflow and transceiver case temperature limits (&lt; 70C) during high-density optical commissioning.</p>',
      '## Technical Summary\n<p>Confirm [b]OSFP[/b] module airflow and optical end-face cleanliness.</p>\n## Checks\n- Record DOM temperature readings.',
      'https://tachos.co.uk/notes/800g-osfp',
      null
    );

    // Seed orphaned synthetic live_* forum rows
    store.db.prepare(
      "INSERT INTO forum_topics (id, board_id, title, author, url, synced_at) VALUES ('live_999', '7', 'Fake', 'Cable_Bot', 'https://tachos.co.uk/forum/viewtopic.php?t=live_999', '2026-12-14T00:00:00Z')"
    ).run();
    store.db.prepare(
      "INSERT INTO forum_posts (id, topic_id, board_id, author, body, url, synced_at) VALUES ('live_999', 'live_999', '7', 'Cable_Bot', '[b]raw[/b]', 'https://tachos.co.uk/forum/viewtopic.php?t=live_999', '2026-12-14T00:00:00Z')"
    ).run();

    // Dry-run does not mutate DB
    const dry = store.runArticleHygiene({ dryRun: true });
    assert.equal(dry.purgedCount, 4);
    assert.equal(dry.sanitizedCount, 1);
    assert.equal(store.listArticles().length, 12); // 7 seeded + 5 added

    // Real hygiene run purges 4 bad drafts, sanitizes 1 clean draft, deletes live_* forum rows, keeps all 7 seeded
    const applied = store._runStartupHygieneOnce('kb_hygiene_v1');
    assert.equal(applied.purgedCount, 4);
    assert.equal(applied.sanitizedCount, 1);
    assert.equal(applied.removedForumTopics, 1);
    assert.equal(applied.removedForumPosts, 1);
    assert.equal(applied.remainingArticles, 8); // 5 verified + 2 seeded checklists + 1 clean sanitized custom draft

    // Verify clean custom draft was sanitized in-place
    const cleaned = store.getArticleBySlug('clean-custom-field-note');
    assert.equal(cleaned.title, '800G OSFP Thermal Margin Field Note');
    assert.doesNotMatch(cleaned.summary, /<p>|<b>|AI-drafted engineering summary/i);
    assert.match(cleaned.summary, /< 70C/);
    assert.doesNotMatch(cleaned.body, /<p>|\[b\]/i);

    // Idempotent second call does nothing
    assert.equal(store._runStartupHygieneOnce('kb_hygiene_v1'), null);

    // getBotControls NEVER leaks migration keys
    const controls = store.getBotControls();
    assert.equal('kb_hygiene_v1' in controls, false);
  } finally {
    store.close();
  }
});

test('POST /kb/api/v1/admin/articles/hygiene requires Admin Bearer auth and specialist fleet defaults draftKb to false', async (t) => {
  const store = createStore({ dbPath: ':memory:' });
  t.after(() => store.close());

  const app = createTachosKbServer({
    store,
    basePath: '/kb',
    adminToken: 'hygiene-admin-token',
    liveEnabled: false
  });
  const addr = await app.listen(0, '127.0.0.1');
  t.after(() => app.close());
  const base = `http://127.0.0.1:${addr.port}/kb`;

  const unauth = await fetch(`${base}/api/v1/admin/articles/hygiene`, { method: 'POST' });
  assert.equal(unauth.status, 401);

  const authRes = await fetch(`${base}/api/v1/admin/articles/hygiene`, {
    method: 'POST',
    headers: {
      authorization: 'Bearer hygiene-admin-token',
      'content-type': 'application/json'
    },
    body: JSON.stringify({ dryRun: true })
  });
  assert.equal(authRes.status, 200);
  const payload = await authRes.json();
  assert.equal(payload.ok, true);
  assert.equal(payload.remainingArticles, 7);

  // Confirm specialist fleet does NOT auto-draft KB articles when draftKb is not opted in
  const dryFleet = await runSpecialistFleet({
    store,
    mode: 'developments',
    dryRun: false,
    skipForumSync: true,
    aiBoardId: '8',
    liveEnabled: false,
    webSearch: false,
    developmentFetcher: async () => ({
      items: [
        {
          source: 'Cisco Blog',
          title: 'Cisco Nexus 9000 800G EVPN-VXLAN Telemetry Update',
          url: 'https://blogs.cisco.com/datacenter/nexus-800g-telemetry',
          summary: 'Adds 800G OSFP and RoCEv2 ECN/PFC counters for high-density AI leaf-spine fabrics.'
        }
      ],
      warnings: []
    }),
    env: {}
  });
  assert.equal(dryFleet.kbArticlesDrafted.length, 0);
});

test('Frontend layout, Ask-first ordering without category pills, single-link Five Works, TACHOS Blog register, zero innerHTML, and News Wire contrast fixes are in place', () => {
  const html = fs.readFileSync(path.join(REPO_ROOT, 'index.html'), 'utf8');
  const blogHtml = fs.readFileSync(path.join(REPO_ROOT, 'blog.html'), 'utf8');
  const js = fs.readFileSync(path.join(REPO_ROOT, 'tachos-kb.js'), 'utf8');
  const css = fs.readFileSync(path.join(REPO_ROOT, 'tachos-kb.css'), 'utf8');

  assert.match(html, /tachos-kb\.css\?v=8/);
  assert.match(html, /tachos-kb\.js\?v=7/);
  assert.match(html, /id="forum"/);
  assert.match(html, /id="ask-expert"/);

  // Bulletin Board must default to phpBB View
  assert.match(html, /id="forum-mode-embed"[^>]*aria-pressed="true"/);
  assert.match(html, /id="forum-embed-wrap"[^>]*>(?!.*hidden)/);
  assert.match(html, /id="forum-embed-frame"[^>]*src="\/forum\/index\.php"/);
  assert.match(html, /id="forum-native-wrap"[^>]*hidden/);

  // Ask a Specialist must appear immediately beneath the Five Works, above the Bulletin Board, without category pills
  const askIdx = html.indexOf('id="ask-expert"');
  const forumIdx = html.indexOf('id="forum"');
  assert.ok(askIdx > 0 && forumIdx > askIdx, 'Expected #ask-expert to appear before #forum on index.html');
  assert.doesNotMatch(html, /data-specialist-chip=/, 'Expected category/specialist pills removed from Ask a Specialist');

  // Three full-width feature plates must follow #forum in order: Dispatches & Guides -> Request Site Survey -> PDF Briefings
  const dispIdx = html.indexOf('id="dispatches-guides"');
  const surveyIdx = html.indexOf('id="site-survey"');
  const pdfIdx = html.indexOf('id="pdf-briefings"');
  assert.ok(dispIdx > forumIdx, 'Expected Data-centre dispatches & technical guides plate after #forum');
  assert.ok(surveyIdx > dispIdx, 'Expected Request Site Survey plate after Dispatches & Guides');
  assert.ok(pdfIdx > surveyIdx, 'Expected PDF Briefings plate after Request Site Survey');
  assert.doesNotMatch(html, /TACHOS Blog/i, 'Expected unified "Data-centre dispatches & technical guides" wording without "TACHOS Blog"');

  for (const plate of ['plate-dispatches.webp', 'plate-survey.webp', 'plate-briefings.webp']) {
    assert.ok(fs.existsSync(path.join(REPO_ROOT, 'assets', plate)), `Expected assets/${plate} to exist`);
  }

  // Each of the Five Works must be linked exactly once on the homepage (from the 5 hero cards)
  for (const workHref of ['project-delivery.html', 'rack-stack.html', 'cabling.html', 'network.html', 'documentation.html']) {
    const matches = html.match(new RegExp(`href="${workHref}"`, 'g')) || [];
    assert.equal(matches.length, 1, `Expected ${workHref} to be linked exactly once on index.html, found ${matches.length}`);
  }

  // Live News Wire & Technical Register live on dedicated blog.html
  assert.match(blogHtml, /tachos-kb\.css\?v=8/);
  assert.match(blogHtml, /tachos-kb\.js\?v=6/);
  assert.match(blogHtml, /id="news-wire"/);
  assert.match(blogHtml, /id="kb-index"/);
  assert.match(blogHtml, /id="kb-pagination"/);

  // Each subpage must carry its corresponding front-page heading artwork
  assert.match(blogHtml, /class="page-plate-hero"[\s\S]*assets\/plate-dispatches\.webp[^>]*fetchpriority="high"/);
  assert.match(blogHtml, /id="survey-modal"[\s\S]*assets\/plate-survey\.webp[^>]*fetchpriority="low"/);
  assert.match(html, /id="survey-modal"[\s\S]*assets\/plate-survey\.webp[^>]*fetchpriority="low"/);

  const briefingsHtml = fs.readFileSync(path.join(REPO_ROOT, 'briefings', 'index.html'), 'utf8');
  assert.match(briefingsHtml, /class="page-plate-hero"[\s\S]*\.\.\/assets\/plate-briefings\.webp[^>]*fetchpriority="high"/);

  const fiveWorkOffsets = {
    'project-delivery.html': '-55.55556%',
    'rack-stack.html': '-161.11111%',
    'cabling.html': '-262.22222%',
    'network.html': '-361.11111%',
    'documentation.html': '-456.66667%'
  };
  for (const [file, leftOffset] of Object.entries(fiveWorkOffsets)) {
    const workHtml = fs.readFileSync(path.join(REPO_ROOT, file), 'utf8');
    assert.match(workHtml, /class="work-hero"/, `Expected .work-hero on ${file}`);
    assert.ok(workHtml.includes(`--image-left:${leftOffset}`), `Expected Five Works crop ${leftOffset} on ${file}`);
    assert.match(workHtml, /assets\/five-works\.webp[^>]*fetchpriority="high"/, `Expected high-priority five-works.webp on ${file}`);
  }

  assert.doesNotMatch(js, /\.innerHTML\s*=/);
  assert.doesNotMatch(js, /kb-badge/);
  assert.match(css, /\.tk-news-card__meta\s*\{[^}]*color:\s*var\(--muted\)/);
  assert.match(css, /\.kb-row\s*\{/);
});
