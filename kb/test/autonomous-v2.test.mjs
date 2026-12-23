import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { once } from 'node:events';

import { createStore } from '../store.mjs';
import { createTachosKbServer } from '../server.mjs';
import { createPhpbbClient } from '../phpbb-bridge.mjs';
import { writeNewsBriefing } from '../llm.mjs';
import { SPECIALIST_ROSTER } from '../agents/specialists.mjs';
import {
  NEWS_WIRE_FEEDS,
  isSponsoredOrNoise,
  classifyEditorialItem,
  fetchNewsWireCandidates
} from '../agents/newsroom.mjs';
import { runSpecialistFleet } from '../agents/specialist-fleet.mjs';
import {
  renderBriefingHtml,
  validateTachitudeHtml,
  mergeSitemapUrls,
  runWebmasterPr
} from '../agents/webmaster-agent.mjs';

test('Editorial triage filters Sponsored content and routes Etisalat/iQ telco M&A to Industry News while routing 800G optical specs to technical specialists', async () => {
  const sponsored = {
    title: 'Sponsored: The cooling question is settled: Five predictions for AI data centers in 2027',
    summary: 'Partner content from Subzero Engineering.',
    url: 'https://www.datacenterdynamics.com/en/opinions/sponsored-cooling-2027/'
  };
  assert.equal(isSponsoredOrNoise(sponsored).skip, true);
  const sponsoredTriage = await classifyEditorialItem(sponsored, { specialists: SPECIALIST_ROSTER });
  assert.equal(sponsoredTriage.category, 'skip');

  const telcoDeal = {
    title: 'Etisalat to snap up 25% stake in Iraqi telco iQ Group',
    summary: 'UAE telecom operator e& (Etisalat) has agreed to acquire a 25% equity stake in Iraqi fibre and telecom provider iQ Group to expand regional connectivity.',
    url: 'https://www.datacenterdynamics.com/en/news/etisalat-to-snap-up-25-stake-in-iraqi-telco-iq-group/'
  };
  const telcoTriage = await classifyEditorialItem(telcoDeal, { specialists: SPECIALIST_ROSTER });
  assert.equal(telcoTriage.category, 'news');
  assert.equal(telcoTriage.specialistId, 'news-wire');

  const techUpdate = {
    title: 'Cisco Nexus 9000 adds 800G OSFP and BGP EVPN-VXLAN telemetry for RoCEv2 AI fabrics',
    summary: 'New NX-OS release introduces lossless PFC/ECN counters and MPO-16 optical diagnostics for leaf-spine data centres.',
    url: 'https://blogs.cisco.com/datacenter/nexus-800g-evpn-rocev2'
  };
  const techTriage = await classifyEditorialItem(techUpdate, { specialists: SPECIALIST_ROSTER });
  assert.equal(techTriage.category, 'technical');
  assert.ok(['cisco-generalist', 'nvidia-networking', 'fibre-expert'].includes(techTriage.specialistId));
});

test('writeNewsBriefing grounds in extracted article text and never complains about missing TACHOS KB coverage', async () => {
  const item = {
    source: 'Data Center Dynamics',
    title: 'Etisalat to snap up 25% stake in Iraqi telco iQ Group',
    url: 'https://www.datacenterdynamics.com/en/news/etisalat-iq-group/',
    summary: 'e& agrees 25% stake in Iraqi fibre operator iQ Group.',
    publishedAt: '2026-12-14T08:00:00Z'
  };
  const articleBody = 'Emirates Telecommunications Group (e&) has signed a definitive agreement to acquire a 25 percent stake in iQ Group, one of Iraq\'s largest wholesale fibre and transit providers connecting Gulf subsea corridors into Europe.';

  const offlineRes = await writeNewsBriefing({
    item,
    articleBody,
    mode: 'news',
    env: {}
  });
  assert.doesNotMatch(offlineRes.answer, /no coverage in tachos sources/i);
  assert.match(offlineRes.answer, /iQ Group/i);
  assert.match(offlineRes.answer, /25 percent/i);
});

test('Specialist Fleet v2 posts standalone News to Board 11, adds bounded cross-bot peer replies, compiles Weekly Digest, and respects budget & pause controls', async (t) => {
  const postedActions = [];
  let nextTopicId = 200;
  let nextPostId = 500;

  const phpbbStub = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (url.pathname === '/index.php') {
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end(`<html><body>
        <a href="./viewforum.php?f=8" class="forumtitle">Network</a>
        <a href="./viewforum.php?f=11" class="forumtitle">Industry News</a>
      </body></html>`);
      return;
    }
    if (url.pathname === '/viewforum.php' && url.searchParams.get('f') === '8') {
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end(`<html><body>
        <li class="row"><a href="./viewtopic.php?f=8&amp;t=88" class="topictitle">[NVIDIA Networking] Spectrum-X800 800G optical rail update</a></li>
      </body></html>`);
      return;
    }
    if (url.pathname === '/viewforum.php' && url.searchParams.get('f') === '11') {
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end('<html><body></body></html>');
      return;
    }
    if (url.pathname === '/viewtopic.php' && url.searchParams.get('t') === '88') {
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end(`<html><body>
        <h2><a href="./viewtopic.php?f=8&amp;t=88">[NVIDIA Networking] Spectrum-X800 800G optical rail update</a></h2>
        <div id="p101" class="post">
          <a class="username">Net_Bot</a>
          <div class="content">[NvidiaNet_AI — NVIDIA AI Fabric Specialist | Technical Development Briefing] Spectrum-X800 adds 800G OS2 DR8 and MPO-16 optical interconnects for high-density GPU pods.</div>
        </div>
      </body></html>`);
      return;
    }
    if (url.pathname === '/ucp.php' && url.searchParams.get('mode') === 'login') {
      if (req.method === 'GET') {
        res.writeHead(200, { 'content-type': 'text/html' });
        res.end('<form id="login" action="./ucp.php?mode=login" method="post"><input type="hidden" name="form_token" value="tok"><input type="hidden" name="creation_time" value="1"></form>');
        return;
      }
      res.writeHead(302, { location: '/index.php', 'set-cookie': ['phpbb3_sid=v2sid; Path=/'] });
      res.end();
      return;
    }
    if (url.pathname === '/posting.php') {
      if (req.method === 'GET') {
        res.writeHead(200, { 'content-type': 'text/html' });
        res.end(`<form id="postform" action="./posting.php?mode=${url.searchParams.get('mode')}&f=${url.searchParams.get('f')}&t=${url.searchParams.get('t') || ''}" method="post">
          <input type="hidden" name="form_token" value="ptok"><input type="hidden" name="creation_time" value="1">
          <input name="subject" value="">
        </form>`);
        return;
      }
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const params = new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
      const mode = url.searchParams.get('mode');
      const f = Number(url.searchParams.get('f'));
      postedActions.push({ mode, f, subject: params.get('subject'), message: params.get('message') });
      if (mode === 'post') {
        const tid = nextTopicId++;
        res.writeHead(200, { 'content-type': 'text/html' });
        res.end(`<html><body><a href="./viewtopic.php?f=${f}&amp;t=${tid}">View topic</a><div id="p${nextPostId++}"></div></body></html>`);
        return;
      }
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end(`<html><body><div id="p${nextPostId++}">Reply posted</div></body></html>`);
      return;
    }
    res.writeHead(404);
    res.end();
  });

  phpbbStub.listen(0, '127.0.0.1');
  await once(phpbbStub, 'listening');
  t.after(() => new Promise((resolve) => phpbbStub.close(resolve)));
  const stubForumUrl = `http://127.0.0.1:${phpbbStub.address().port}`;

  const store = createStore({ dbPath: ':memory:' });
  t.after(() => store.close());

  const env = {
    TACHOS_AI_BOARD_IDS: '8,11',
    TACHOS_BOARD_NEWS: '11',
    TACHOS_BOT_NEWS_USER: 'News_Bot',
    TACHOS_BOT_NEWS_PASS: 'news-secret',
    TACHOS_BOT_CABLE_USER: 'Cable_Bot',
    TACHOS_BOT_CABLE_PASS: 'cable-secret',
    TACHOS_PHPBB_BOT_USER: 'TachosAI',
    TACHOS_PHPBB_BOT_PASS: 'shared-secret'
  };

  const clientFactory = () =>
    createPhpbbClient({
      forumBaseUrl: stubForumUrl,
      botUsername: 'TachosAI',
      botPassword: 'shared-secret',
      formDelayMs: 0
    });

  // 1. Standalone Industry News Wire run (Board f=11)
  const newsRun = await runSpecialistFleet({
    store,
    mode: 'news',
    maxNews: 2,
    forumBaseUrl: stubForumUrl,
    aiBoardIds: '8,11',
    liveEnabled: true,
    webSearch: false,
    forumClientFactory: clientFactory,
    env,
    newsFetcher: async () => ({
      items: [
        {
          source: 'Data Center Dynamics',
          title: 'Sponsored: Buy our miracle PDU',
          url: 'https://www.datacenterdynamics.com/sponsored/pdu',
          summary: 'Sponsored partner content.'
        },
        {
          source: 'Data Center Dynamics',
          title: 'Etisalat to snap up 25% stake in Iraqi telco iQ Group',
          url: 'https://www.datacenterdynamics.com/en/news/etisalat-iq-group/',
          summary: 'e& agrees to acquire a 25% stake in Iraqi wholesale fibre operator iQ Group.',
          publishedAt: '2026-12-14T10:00:00Z'
        }
      ],
      warnings: []
    }),
    articleReader: async () => 'UAE telecoms group e& has agreed to purchase a 25% stake in Iraqi fibre provider iQ Group to boost Middle East-to-Europe transit.'
  });

  assert.equal(newsRun.newsPosted.length, 1);
  assert.equal(newsRun.newsPosted[0].boardId, '11');
  assert.equal(postedActions.filter((a) => a.mode === 'post' && a.f === 11).length, 1);
  assert.doesNotMatch(postedActions[0].message, /no coverage in tachos sources/i);
  assert.equal(store.listNewsWireItems({ category: 'news' }).length, 1);

  // 2. Bounded cross-bot peer reply on Net_Bot's 800G thread (topic 88)
  const peerRun = await runSpecialistFleet({
    store,
    mode: 'cross-reply',
    maxCrossReplies: 2,
    forumBaseUrl: stubForumUrl,
    aiBoardIds: '8,11',
    liveEnabled: true,
    webSearch: false,
    forumClientFactory: clientFactory,
    env
  });
  assert.equal(peerRun.crossBotReplies.length, 1);
  assert.equal(peerRun.crossBotReplies[0].topicId, '88');
  assert.notEqual(peerRun.crossBotReplies[0].specialistId, 'nvidia-networking');

  // 3. Weekly Digest compiles published wire items into a digest
  const digestRun = await runSpecialistFleet({
    store,
    mode: 'weekly-digest',
    forumBaseUrl: stubForumUrl,
    aiBoardIds: '8,11',
    liveEnabled: true,
    webSearch: false,
    forumClientFactory: clientFactory,
    env
  });
  assert.equal(digestRun.weeklyDigests.length, 1);
  assert.equal(store.listNewsWireItems({ category: 'digest' }).length, 1);

  // 4. Operator pause control halts autonomous posting immediately
  store.setBotControls({ autonomyMode: 'paused' });
  const pausedRun = await runSpecialistFleet({
    store,
    mode: 'news',
    forumBaseUrl: stubForumUrl,
    aiBoardIds: '8,11',
    liveEnabled: true,
    forumClientFactory: clientFactory,
    env
  });
  assert.equal(pausedRun.newsPosted.length, 0);
  assert.match(pausedRun.warnings.join(' '), /paused/i);
});

test('News Wire HTTP API, RSS feed, llms.txt, Operator Console (/admin), and Controls API work end-to-end', async (t) => {
  const store = createStore({ dbPath: ':memory:' });
  t.after(() => store.close());

  store.upsertNewsWireItem({
    slug: 'etisalat-iq-group-stake',
    category: 'news',
    title: 'Etisalat to snap up 25% stake in Iraqi telco iQ Group',
    summary: 'e& acquires 25% of Iraqi wholesale fibre carrier iQ Group.',
    body: 'Detailed summary of the e& / iQ Group telecoms deal.',
    sourceName: 'Data Center Dynamics',
    sourceUrl: 'https://www.datacenterdynamics.com/en/news/etisalat-iq-group/',
    forumUrl: 'https://tachos.co.uk/forum/viewtopic.php?f=11&t=200',
    status: 'published'
  });
  store.upsertNewsWireItem({
    slug: 'draft-story-pending',
    category: 'news',
    title: 'Draft Story Pending Operator Approval',
    summary: 'Held in draft queue.',
    body: 'Pending.',
    status: 'draft'
  });

  const app = createTachosKbServer({
    store,
    basePath: '/kb',
    adminToken: 'super-secret-admin-token',
    liveEnabled: false
  });
  const addr = await app.listen(0, '127.0.0.1');
  t.after(() => app.close());
  const base = `http://127.0.0.1:${addr.port}/kb`;

  // Public News API only returns published items (hides draft)
  const newsRes = await fetch(`${base}/api/v1/news?category=news`);
  assert.equal(newsRes.status, 200);
  const newsData = await newsRes.json();
  assert.equal(newsData.count, 1);
  assert.equal(newsData.items[0].slug, 'etisalat-iq-group-stake');

  // RSS 2.0 feed
  const rssRes = await fetch(`${base}/api/v1/news/rss.xml`);
  assert.equal(rssRes.status, 200);
  const rssXml = await rssRes.text();
  assert.match(rssXml, /<rss version="2.0">/);
  assert.match(rssXml, /Etisalat to snap up 25% stake/);

  // llms.txt includes live Industry Wire
  const llmsRes = await fetch(`${base}/llms.txt`);
  const llmsText = await llmsRes.text();
  assert.match(llmsText, /Latest Industry News & Technical Briefings/);
  assert.match(llmsText, /Etisalat to snap up 25% stake/);

  // Operator Console HTML is served cleanly without leaking admin token
  const adminHtmlRes = await fetch(`${base}/admin`);
  assert.equal(adminHtmlRes.status, 200);
  const adminHtml = await adminHtmlRes.text();
  assert.match(adminHtml, /OPERATOR CONSOLE/);
  assert.doesNotMatch(adminHtml, /super-secret-admin-token/);

  // Admin controls require Bearer token
  const unauthCtrl = await fetch(`${base}/api/v1/admin/controls`);
  assert.equal(unauthCtrl.status, 401);

  const authHeaders = {
    authorization: 'Bearer super-secret-admin-token',
    'content-type': 'application/json'
  };
  const updateCtrl = await fetch(`${base}/api/v1/admin/controls`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({ autonomyMode: 'draft', monthlyBudgetGbp: 20 })
  });
  assert.equal(updateCtrl.status, 200);
  const ctrlData = await updateCtrl.json();
  assert.equal(ctrlData.controls.autonomyMode, 'draft');
  assert.equal(ctrlData.controls.monthlyBudgetGbp, 20);

  // Admin can promote draft news item to published
  const promoteRes = await fetch(`${base}/api/v1/news/draft-story-pending/status`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({ status: 'published' })
  });
  assert.equal(promoteRes.status, 200);
  const promoted = await promoteRes.json();
  assert.equal(promoted.item.status, 'published');
});

test('Tier-2 Webmaster Agent enforces DEC-003 Tachitude validation, generates static briefings, and merges sitemap.xml cleanly', async (t) => {
  const store = createStore({ dbPath: ':memory:' });
  t.after(() => store.close());

  store.upsertNewsWireItem({
    slug: 'uk-colocation-grid-update',
    category: 'news',
    title: 'UK Grid Reforms Accelerate Slough & London Data Centre Connections',
    summary: 'NESO queue reforms prioritise ready-to-build UK data-centre substations.',
    body: '## Key Takeaway\n- Queue reform prioritises shovel-ready projects.\n- Developers must demonstrate land and power readiness.',
    sourceName: 'Data Center Dynamics',
    sourceUrl: 'https://www.datacenterdynamics.com/en/news/uk-grid-reforms/',
    forumUrl: 'https://tachos.co.uk/forum/viewtopic.php?f=11&t=205',
    status: 'published'
  });

  const html = renderBriefingHtml(store.getNewsWireItemBySlug('uk-colocation-grid-update'));
  assert.equal(validateTachitudeHtml(html).valid, true);

  // Brand/security guardrails reject prohibited words and executable scripts
  assert.equal(validateTachitudeHtml(html.replace('TACHOS', 'tacos')).valid, false);
  assert.equal(validateTachitudeHtml(`${html}<script>alert(1)</script>`).valid, false);

  const tmpRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'tachos-webmaster-'));
  t.after(() => fs.rmSync(tmpRepo, { recursive: true, force: true }));
  fs.writeFileSync(
    path.join(tmpRepo, 'sitemap.xml'),
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>https://tachos.co.uk/</loc></url>\n</urlset>\n'
  );

  const res = await runWebmasterPr({ store, repoRoot: tmpRepo, dryRun: false, openPr: false });
  assert.equal(res.generatedCount, 1);
  assert.equal(res.validationErrors.length, 0);
  assert.ok(fs.existsSync(path.join(tmpRepo, 'briefings', 'uk-colocation-grid-update.html')));
  assert.ok(fs.existsSync(path.join(tmpRepo, 'briefings', 'index.html')));
  const sitemap = fs.readFileSync(path.join(tmpRepo, 'sitemap.xml'), 'utf8');
  assert.match(sitemap, /https:\/\/tachos\.co\.uk\/briefings\/uk-colocation-grid-update\.html/);
  assert.equal(mergeSitemapUrls(sitemap, ['https://tachos.co.uk/briefings/uk-colocation-grid-update.html']), sitemap.trim());
});

test('Daily News Wire replaces dead Lightwave feed and ranks data-centre build-outs above generic stories', async () => {
  assert.equal(
    NEWS_WIRE_FEEDS.some((f) => /lightwaveonline\.com\/rss/i.test(f.url)),
    false,
    'Dead Lightwave Online 404 feed must not remain in NEWS_WIRE_FEEDS'
  );
  assert.ok(NEWS_WIRE_FEEDS.some((f) => f.id === 'dck-news'));
  assert.ok(NEWS_WIRE_FEEDS.some((f) => f.id === 'capacity-news'));

  const mockRss = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel>
    <item>
      <title>Regional telco announces quarterly earnings call</title>
      <link>https://example.com/telco-earnings</link>
      <description>A regional telecom operator shares standard corporate investor updates.</description>
      <pubDate>Wed, 23 Dec 2026 07:00:00 GMT</pubDate>
    </item>
    <item>
      <title>London bakery announces weekend pastry menu in UK</title>
      <link>https://example.com/london-bakery</link>
      <description>A local cafe in London adds sourdough croissants across the UK.</description>
      <pubDate>Wed, 23 Dec 2026 07:15:00 GMT</pubDate>
    </item>
    <item>
      <title>Hyperscaler breaks ground on 120MW Slough data centre campus with liquid cooling and new substation</title>
      <link>https://example.com/slough-buildout</link>
      <description>UK data centre build-out expands hyperscale colocation capacity with direct-to-chip liquid cooling and fibre backbone commissioning.</description>
      <pubDate>Wed, 23 Dec 2026 06:30:00 GMT</pubDate>
    </item>
  </channel></rss>`;

  const res = await fetchNewsWireCandidates({
    feeds: [{ id: 'mock-dc', name: 'Mock DC', url: 'https://example.com/rss' }],
    includeHackerNews: false,
    fetchImpl: async () => ({ ok: true, status: 200, text: async () => mockRss })
  });

  assert.equal(res.items.length, 2);
  assert.equal(res.items[0].url, 'https://example.com/slough-buildout');
  assert.equal(res.items.some((i) => i.url === 'https://example.com/london-bakery'), false);
  assert.ok(res.items[0].buildoutScore > res.items[1].buildoutScore);
});

