import assert from 'node:assert/strict';
import { once } from 'node:events';
import http from 'node:http';
import test from 'node:test';

import { createStore } from '../store.mjs';
import { createTachosKbServer } from '../server.mjs';
import {
  createPhpbbClient,
  parsePhpbbTopicPosts,
  parseMaxTopicStart,
  isChallengePage,
  detectPostIdentity
} from '../phpbb-bridge.mjs';
import {
  SPECIALIST_ROSTER,
  getSpecialist,
  routeQuestionToSpecialist,
  fetchSpecialistDevelopments,
  formatSpecialistForumPost
} from '../agents/specialists.mjs';
import { runSpecialistFleet, resolveSpecialistCredentials } from '../agents/specialist-fleet.mjs';

test('Specialist routing matches Optical Fibre, NVIDIA Networking, Cisco, Rack/Cooling, Project Delivery, and Docs/Handover accurately', () => {
  assert.equal(SPECIALIST_ROSTER.length, 6);
  assert.equal(getSpecialist('fibre-expert').username, 'FibreOptics_AI');
  assert.equal(getSpecialist('cable_bot').id, 'fibre-expert');
  assert.equal(getSpecialist('nvidia-networking').username, 'NvidiaNet_AI');
  assert.equal(getSpecialist('cisco-generalist').username, 'CiscoOps_AI');
  assert.equal(getSpecialist('net_bot').id, 'cisco-generalist');
  assert.equal(getSpecialist('rack_bot').id, 'rack-thermal');
  assert.equal(getSpecialist('pm_bot').id, 'delivery-handover');
  assert.equal(getSpecialist('doc_bot').id, 'doc-handover');
  assert.equal(getSpecialist('nvidia').id, 'nvidia-networking');
  assert.equal(getSpecialist('cisco').id, 'cisco-generalist');

  const fibreRoute = routeQuestionToSpecialist(
    'What MPO-16 polarity and ISO/IEC 14763-3 OTDR checks are needed for 800G OS2 DR8 trunks?'
  );
  assert.equal(fibreRoute.specialist.id, 'fibre-expert');

  const nvidiaRoute = routeQuestionToSpecialist(
    'How should PFC and ECN be tuned for Spectrum-X RoCEv2 vs Quantum-X800 InfiniBand on ConnectX-8 SuperNICs?'
  );
  assert.equal(nvidiaRoute.specialist.id, 'nvidia-networking');

  const ciscoRoute = routeQuestionToSpecialist(
    'What pre-checks apply to a Cisco Nexus 9000 Silicon One BGP EVPN-VXLAN vPC upgrade on NX-OS?'
  );
  assert.equal(ciscoRoute.specialist.id, 'cisco-generalist');

  const rackRoute = routeQuestionToSpecialist(
    'What slab point-load and direct-to-chip liquid cooling manifold checks are required for a 75 kW cabinet?'
  );
  assert.equal(rackRoute.specialist.id, 'rack-thermal');

  const deliveryRoute = routeQuestionToSpecialist(
    'What site readiness survey and change control gates apply before mobilising a colocation work package?'
  );
  assert.equal(deliveryRoute.specialist.id, 'delivery-handover');

  const docRoute = routeQuestionToSpecialist(
    'What belongs in an audit-ready as-built handover pack, DCIM record, and snag closeout register?'
  );
  assert.equal(docRoute.specialist.id, 'doc-handover');

  // Direct mention overrides keywords
  const mentionRoute = routeQuestionToSpecialist('@CiscoOps_AI can you compare OS2 fibre transceivers on Nexus?');
  assert.equal(mentionRoute.specialist.id, 'cisco-generalist');
  assert.equal(mentionRoute.reason, 'direct_mention');

  // Multi-prefix credential resolution for Five Works phpBB bots (Cable_Bot, Net_Bot, Rack_Bot, PM_Bot, Doc_Bot)
  const mockEnv = {
    TACHOS_BOT_CABLE_USER: 'Cable_Bot',
    TACHOS_BOT_CABLE_PASS: 'cable-secret',
    TACHOS_BOT_NET_USER: 'Net_Bot',
    TACHOS_BOT_NET_PASS: 'net-secret',
    TACHOS_BOT_RACK_USER: 'Rack_Bot',
    TACHOS_BOT_RACK_PASS: 'rack-secret',
    TACHOS_BOT_PM_USER: 'PM_Bot',
    TACHOS_BOT_PM_PASS: 'pm-secret',
    TACHOS_BOT_DOC_USER: 'Doc_Bot',
    TACHOS_BOT_DOC_PASS: 'doc-secret'
  };
  assert.equal(resolveSpecialistCredentials(getSpecialist('fibre-expert'), mockEnv).botUsername, 'Cable_Bot');
  assert.equal(resolveSpecialistCredentials(getSpecialist('nvidia-networking'), mockEnv).botUsername, 'Net_Bot');
  assert.equal(resolveSpecialistCredentials(getSpecialist('cisco-generalist'), mockEnv).botUsername, 'Net_Bot');
  assert.equal(resolveSpecialistCredentials(getSpecialist('rack-thermal'), mockEnv).botUsername, 'Rack_Bot');
  assert.equal(resolveSpecialistCredentials(getSpecialist('delivery-handover'), mockEnv).botUsername, 'PM_Bot');
  assert.equal(resolveSpecialistCredentials(getSpecialist('doc-handover'), mockEnv).botUsername, 'Doc_Bot');
});

test('Hardened phpBB parser handles nested [quote] divs, multi-page pagination, challenge detection, and AI identity', () => {
  const html = `
    <h2 class="topic-title">800G Fibre Polarity Question</h2>
    <a href="./viewforum.php?f=5">AI Technical Desk</a>
    <a href="./viewtopic.php?t=42&amp;start=15">2</a>
    <div id="p100" class="post">
      <a class="username">James</a>
      <time datetime="2026-12-06T10:00:00+00:00">Today</time>
      <div class="content">
        <blockquote class="uncited"><div>Quoted nested div text</div></blockquote>
        <p>Can FibreOptics_AI check Type B MPO-12 polarity?</p>
      </div>
    </div>
    <div id="p101" class="post">
      <a class="username">Cable_Bot</a>
      <time datetime="2026-12-06T10:05:00+00:00">Today</time>
      <div class="content">[FibreOptics_AI — Optical Fibre &amp; Structured Cabling Specialist | Technical Specialist Answer]<br>Use Type B key-up to key-up trunks for parallel optics.</div>
    </div>
  `;

  const parsed = parsePhpbbTopicPosts(html, '42', '', 'https://tachos.co.uk/forum');
  assert.equal(parsed.posts.length, 2);
  assert.match(parsed.posts[0].body, /Quoted nested div text/);
  assert.match(parsed.posts[0].body, /Type B MPO-12 polarity/);
  assert.equal(parsed.posts[0].authorKind, 'human');

  assert.equal(parsed.posts[1].authorKind, 'ai');
  assert.equal(parsed.posts[1].specialistId, 'fibre-expert');
  assert.equal(parsed.posts[1].displayAuthor, 'FibreOptics_AI');

  assert.equal(parseMaxTopicStart(html, 42), 15);
  assert.equal(isChallengePage('<title>One moment, please...</title>imunify360'), true);
  assert.equal(isChallengePage('<html><body>Normal phpBB page</body></html>'), false);

  const relayed = detectPostIdentity('TachosAI', '[Posted via tachos.co.uk by Alex]\n\nQuestion about Spectrum-X.');
  assert.equal(relayed.authorKind, 'human');
  assert.equal(relayed.displayAuthor, 'Alex');

  const netBotNvidia = detectPostIdentity('Net_Bot', '[NvidiaNet_AI — NVIDIA AI Fabric Specialist]\nCheck RoCEv2 ECN thresholds.');
  assert.equal(netBotNvidia.authorKind, 'ai');
  assert.equal(netBotNvidia.specialistId, 'nvidia-networking');
  assert.equal(detectPostIdentity('Doc_Bot', 'As-built register updated.').isAiAssistant, true);
  assert.equal(detectPostIdentity('PM_Bot', 'Readiness gate complete.').isAiAssistant, true);
  assert.equal(detectPostIdentity('Rack_Bot', 'PDU phase balance checked.').isAiAssistant, true);
});

test('Specialist AI Fleet answers unanswered phpBB questions, posts internet developments, and prevents double-posting', async (t) => {
  const boardsHtml =
    '<a href="./viewforum.php?f=2" class="forumtitle">General Engineering</a>' +
    '<a href="./viewforum.php?f=5" class="forumtitle">AI Technical Desk</a>';

  const topics = new Map([
    [
      2,
      [
        {
          id: 20,
          boardId: 2,
          title: 'General site note',
          posts: [{ id: 201, author: 'Engineer1', body: 'Should we use NVIDIA Spectrum-X here?' }]
        }
      ]
    ],
    [
      5,
      [
        {
          id: 50,
          boardId: 5,
          title: 'NVIDIA Spectrum-X vs Quantum-X800 for GPU rails?',
          posts: [
            {
              id: 501,
              author: 'James',
              body: 'How should we evaluate NVIDIA Spectrum-X RoCEv2 vs Quantum-X800 InfiniBand for an 800G GPU cluster?'
            }
          ]
        }
      ]
    ]
  ]);
  let nextTopicId = 60;
  let nextPostId = 900;
  const postedActions = [];

  const phpbbStub = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const params = new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
    const u = new URL(req.url, 'http://127.0.0.1');

    if (u.pathname === '/index.php') return res.end(boardsHtml);
    if (u.pathname === '/ucp.php' && u.searchParams.get('mode') === 'login') {
      if (req.method === 'GET') {
        return res.end('<form id="login" action="./ucp.php?mode=login"><input type="hidden" name="form_token" value="lt"></form>');
      }
      res.writeHead(200, { 'content-type': 'text/html', 'set-cookie': 'sid=tachos_fleet; Path=/' });
      return res.end('<a href="ucp.php?mode=logout">Logout</a>');
    }
    if (u.pathname === '/viewforum.php') {
      const f = Number(u.searchParams.get('f'));
      const list = topics.get(f) || [];
      return res.end(
        list.map((tp) => `<a href="./viewtopic.php?f=${f}&amp;t=${tp.id}" class="topictitle">${tp.title}</a>`).join('\n')
      );
    }
    if (u.pathname === '/viewtopic.php') {
      const tid = Number(u.searchParams.get('t'));
      const tp = [...topics.values()].flat().find((x) => x.id === tid);
      const blocks = (tp?.posts || [])
        .map((p) => `<div id="p${p.id}" class="post"><a class="username">${p.author}</a><div class="content">${p.body}</div></div>`)
        .join('\n');
      return res.end(
        `<a href="./viewforum.php?f=${tp?.boardId || 5}">Board</a><h2 class="topic-title">${tp?.title || ''}</h2>${blocks}`
      );
    }
    if (u.pathname === '/posting.php') {
      const mode = u.searchParams.get('mode');
      const f = Number(u.searchParams.get('f'));
      const tid = Number(u.searchParams.get('t'));
      if (req.method === 'GET') {
        const action = mode === 'post' ? `./posting.php?mode=post&amp;f=${f}` : `./posting.php?mode=reply&amp;f=${f}&amp;t=${tid}`;
        return res.end(
          `<form id="postform" action="${action}">` +
            `<input type="hidden" name="form_token" value="pt">` +
            `<input type="hidden" name="creation_time" value="1700000000"></form>`
        );
      }
      if (mode === 'post') {
        const newTid = nextTopicId++;
        const newPid = nextPostId++;
        const subject = params.get('subject') || 'New Topic';
        const message = params.get('message') || '';
        const list = topics.get(f) || [];
        list.unshift({ id: newTid, boardId: f, title: subject, posts: [{ id: newPid, author: 'TachosAI', body: message }] });
        topics.set(f, list);
        postedActions.push({ mode: 'post', f, tid: newTid, subject, message });
        return res.end(`<a href="./viewtopic.php?f=${f}&amp;t=${newTid}">View</a><div id="p${newPid}" class="post">Posted</div>`);
      }
      const newPid = nextPostId++;
      const message = params.get('message') || '';
      const tp = (topics.get(f) || []).find((x) => x.id === tid);
      tp.posts.push({ id: newPid, author: 'TachosAI', body: message });
      postedActions.push({ mode: 'reply', f, tid, message });
      return res.end(`<div id="p${newPid}" class="post">Posted</div>`);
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

  const stubDevelopments = async (specialist) => ({
    items: [
      {
        source: 'Lightwave Online',
        title: `1.6T Silicon Photonics & MPO-16 Fibre Testing Update (${specialist.shortName})`,
        url: 'https://www.lightwaveonline.com/articles/1-6t-mpo16-testing-2026',
        summary: 'New 800G and 1.6T optical modules tighten MPO-16 insertion-loss budgets and IEC 61300-3-35 cleanliness.',
        publishedAt: '2026-12-05T12:00:00.000Z',
        relevanceScore: 10
      }
    ],
    warnings: []
  });

  const run1 = await runSpecialistFleet({
    store,
    forumBaseUrl: stubForumUrl,
    aiBoardId: '5',
    botUsername: 'TachosAI',
    botPassword: 'test-password',
    liveEnabled: true,
    webSearch: false,
    draftKb: true,
    forumClientFactory: () =>
      createPhpbbClient({
        forumBaseUrl: stubForumUrl,
        botUsername: 'TachosAI',
        botPassword: 'test-password',
        formDelayMs: 0
      }),
    developmentFetcher: stubDevelopments,
    env: {}
  });

  // 1. Answered the NVIDIA question on authorised board f=5 (and ignored non-authorised f=2)
  assert.equal(run1.questionsAnswered.length, 1);
  assert.equal(run1.questionsAnswered[0].specialistId, 'nvidia-networking');
  assert.equal(run1.questionsAnswered[0].topicId, '50');

  // 2. Posted 1 fresh development topic + drafted companion AI KB guide
  assert.equal(run1.developmentsPosted.length, 1);
  assert.equal(run1.kbArticlesDrafted.length, 1);
  assert.equal(postedActions.filter((a) => a.f === 2).length, 0);

  // 3. Second run with same state does NOT double-answer or double-post the same URL
  const run2 = await runSpecialistFleet({
    store,
    forumBaseUrl: stubForumUrl,
    aiBoardId: '5',
    botUsername: 'TachosAI',
    botPassword: 'test-password',
    liveEnabled: true,
    webSearch: false,
    forumClientFactory: () =>
      createPhpbbClient({
        forumBaseUrl: stubForumUrl,
        botUsername: 'TachosAI',
        botPassword: 'test-password',
        formDelayMs: 0
      }),
    developmentFetcher: stubDevelopments,
    env: {}
  });

  assert.equal(run2.questionsAnswered.length, 0);
  assert.equal(run2.developmentsPosted.length, 0);
});

test('Specialist HTTP API, API Key auth, Forum topic creation with auto-specialist reply, and MCP specialist tools work end-to-end', async (t) => {
  const topics = new Map([[5, []]]);
  let nextTopicId = 100;
  let nextPostId = 500;

  const phpbbStub = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const params = new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
    const u = new URL(req.url, 'http://127.0.0.1');

    if (u.pathname === '/index.php') {
      return res.end('<a href="./viewforum.php?f=5" class="forumtitle">AI Technical Desk</a>');
    }
    if (u.pathname === '/ucp.php' && u.searchParams.get('mode') === 'login') {
      if (req.method === 'GET') {
        return res.end('<form id="login" action="./ucp.php?mode=login"><input type="hidden" name="form_token" value="lt"></form>');
      }
      res.writeHead(200, { 'content-type': 'text/html', 'set-cookie': 'sid=api_test; Path=/' });
      return res.end('<a href="ucp.php?mode=logout">Logout</a>');
    }
    if (u.pathname === '/viewforum.php') {
      const f = Number(u.searchParams.get('f'));
      const list = topics.get(f) || [];
      return res.end(list.map((tp) => `<a href="./viewtopic.php?f=${f}&amp;t=${tp.id}" class="topictitle">${tp.title}</a>`).join('\n'));
    }
    if (u.pathname === '/viewtopic.php') {
      const tid = Number(u.searchParams.get('t'));
      const tp = [...topics.values()].flat().find((x) => x.id === tid);
      const blocks = (tp?.posts || [])
        .map((p) => `<div id="p${p.id}" class="post"><a class="username">${p.author}</a><div class="content">${p.body}</div></div>`)
        .join('\n');
      return res.end(`<a href="./viewforum.php?f=5">AI Technical Desk</a><h2 class="topic-title">${tp?.title || ''}</h2>${blocks}`);
    }
    if (u.pathname === '/posting.php') {
      const mode = u.searchParams.get('mode');
      const f = Number(u.searchParams.get('f'));
      const tid = Number(u.searchParams.get('t'));
      if (req.method === 'GET') {
        const action = mode === 'post' ? `./posting.php?mode=post&amp;f=${f}` : `./posting.php?mode=reply&amp;f=${f}&amp;t=${tid}`;
        return res.end(
          `<form id="postform" action="${action}">` +
            `<input type="hidden" name="form_token" value="pt">` +
            `<input type="hidden" name="creation_time" value="1700000000"></form>`
        );
      }
      if (mode === 'post') {
        const newTid = nextTopicId++;
        const newPid = nextPostId++;
        const list = topics.get(f) || [];
        list.unshift({
          id: newTid,
          boardId: f,
          title: params.get('subject') || 'Topic',
          posts: [{ id: newPid, author: 'TachosAI', body: params.get('message') || '' }]
        });
        topics.set(f, list);
        return res.end(`<a href="./viewtopic.php?f=${f}&amp;t=${newTid}">View</a><div id="p${newPid}" class="post">Posted</div>`);
      }
      const newPid = nextPostId++;
      const tp = (topics.get(f) || []).find((x) => x.id === tid);
      tp.posts.push({ id: newPid, author: 'TachosAI', body: params.get('message') || '' });
      return res.end(`<div id="p${newPid}" class="post">Posted</div>`);
    }
    res.writeHead(404);
    res.end();
  });

  phpbbStub.listen(0, '127.0.0.1');
  await once(phpbbStub, 'listening');
  t.after(() => new Promise((resolve) => phpbbStub.close(resolve)));
  const stubForumUrl = `http://127.0.0.1:${phpbbStub.address().port}`;

  const store = createStore({ dbPath: ':memory:' });
  const app = createTachosKbServer({
    store,
    basePath: '/kb',
    adminToken: 'admin-secret',
    apiKeys: 'partner-api-key-123',
    forumBaseUrl: stubForumUrl,
    aiBoardId: '5',
    liveEnabled: true,
    forumClientFactory: () =>
      createPhpbbClient({
        forumBaseUrl: stubForumUrl,
        botUsername: 'TachosAI',
        botPassword: 'test-password',
        formDelayMs: 0
      }),
    env: { TACHOS_AUTO_WEB_SEARCH: '0' }
  });
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  t.after(() => app.close());
  const base = `http://127.0.0.1:${app.server.address().port}/kb`;

  // 1. GET /api/v1/specialists
  const listRes = await fetch(`${base}/api/v1/specialists`);
  assert.equal(listRes.status, 200);
  const listJson = await listRes.json();
  assert.equal(listJson.count, 6);

  // 2. POST /api/v1/specialists/cisco-generalist/ask with X-API-Key
  const askRes = await fetch(`${base}/api/v1/specialists/cisco-generalist/ask`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': 'partner-api-key-123'
    },
    body: JSON.stringify({
      question: 'What change-window pre-checks and rollback steps apply to a Cisco Nexus EVPN cutover?',
      webSearch: false
    })
  });
  assert.equal(askRes.status, 200);
  const askJson = await askRes.json();
  assert.equal(askJson.apiAuthenticated, true);
  assert.equal(askJson.specialist.id, 'cisco-generalist');
  assert.match(askJson.answer, /CiscoOps_AI/);

  // 3. POST /api/v1/forum/topics with askSpecialist: true
  const topicRes = await fetch(`${base}/api/v1/forum/topics`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      boardId: '5',
      authorName: 'James',
      subject: 'ISO/IEC 14763-3 OLTS vs OTDR for OS2 trunks?',
      message: 'When commissioning 400G OS2 fibre trunks, should we run both OLTS and bidirectional OTDR?',
      askSpecialist: true,
      webSearch: false
    })
  });
  assert.equal(topicRes.status, 201);
  const topicJson = await topicRes.json();
  assert.equal(topicJson.ok, true);
  assert.equal(topicJson.specialistReply.specialist.id, 'fibre-expert');
  assert.ok(topicJson.topic.posts.length >= 2);

  // 4. MCP list_specialists & ask_specialist + tachos://specialists resource
  const rpc = async (body) => {
    const r = await fetch(`${base}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body)
    });
    return r.json();
  };

  const mcpList = await rpc({
    jsonrpc: '2.0',
    id: 10,
    method: 'tools/call',
    params: { name: 'list_specialists', arguments: {} }
  });
  assert.equal(mcpList.result.isError, false);
  assert.equal(mcpList.result.structuredContent.count, 6);

  const mcpAsk = await rpc({
    jsonrpc: '2.0',
    id: 11,
    method: 'tools/call',
    params: {
      name: 'ask_specialist',
      arguments: {
        specialist: 'auto',
        question: 'How does NVIDIA Spectrum-X handle RoCEv2 congestion?',
        deepResearch: false
      }
    }
  });
  assert.equal(mcpAsk.result.isError, false);
  assert.equal(mcpAsk.result.structuredContent.specialist.id, 'nvidia-networking');

  const mcpRes = await rpc({
    jsonrpc: '2.0',
    id: 12,
    method: 'resources/read',
    params: { uri: 'tachos://specialists' }
  });
  assert.match(mcpRes.result.contents[0].text, /FibreOptics_AI/);
  assert.match(mcpRes.result.contents[0].text, /NvidiaNet_AI/);
  assert.match(mcpRes.result.contents[0].text, /CiscoOps_AI/);

  // 5. BBCode formatting sanity check
  const bbcode = formatSpecialistForumPost({
    specialist: getSpecialist('fibre-expert'),
    kind: 'development',
    title: '1.6T Optics Ramp',
    answer: '**Summary**\nCheck [FOA](https://thefoa.org) guidance.',
    citations: [{ index: 1, title: 'FOA', url: 'https://thefoa.org', badge: 'Live Web' }],
    sourceItem: { source: 'Lightwave', title: '1.6T Optics Ramp', url: 'https://thefoa.org' }
  });
  assert.match(bbcode, /\[b\]Summary\[\/b\]/);
  assert.match(bbcode, /\[url=https:\/\/thefoa\.org\]FOA\[\/url\]/);
});

test('fetchSpecialistDevelopments parses RSS & HN domain stories cleanly with mock fetch', async () => {
  const sampleRss = `<rss><channel><item>
    <title>NVIDIA Spectrum-X800 Multiplane 800G Ethernet Update</title>
    <link>https://developer.nvidia.com/blog/spectrum-x800-multiplane</link>
    <description>New adaptive routing and ConnectX-8 SuperNIC guidance for RoCEv2 AI clusters.</description>
    <pubDate>Sat, 05 Dec 2026 09:00:00 GMT</pubDate>
  </item></channel></rss>`;

  const mockFetch = async (url) => {
    if (String(url).includes('hn.algolia.com')) {
      return new Response(
        JSON.stringify({
          hits: [
            {
              objectID: '999',
              title: 'Quantum-X800 InfiniBand and BlueField-3 deployment notes',
              url: 'https://example.org/quantum-x800',
              created_at: '2026-12-06T08:00:00.000Z'
            }
          ]
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
    return new Response(sampleRss, { status: 200, headers: { 'content-type': 'application/xml' } });
  };

  const res = await fetchSpecialistDevelopments(getSpecialist('nvidia-networking'), {
    fetchImpl: mockFetch,
    env: {}
  });
  assert.ok(res.items.length >= 2);
  assert.equal(res.items[0].specialistId, 'nvidia-networking');
});

test('Private Engineer Mode gates Google Drive technical docs on Specialist AI HTTP & MCP endpoints and never leaks to public forum posts', async (t) => {
  const store = createStore({ dbPath: ':memory:' });
  store.upsertDocument({
    externalId: 'drive-mpo-private-01',
    source: 'gdrive',
    folderName: 'TACHOS DATA CENTER',
    title: 'TACHOS Private MPO-24 Polarity & Loss Playbook',
    mimeType: 'application/pdf',
    workArea: 'cabling-fibre',
    contentHash: 'hash-mpo-private-01',
    rawExcerpt: 'Internal TACHOS MPO-24 polarity verification and 0.35 dB ultra-low-loss cassette target.',
    chunks: [
      {
        heading: 'MPO-24 Polarity Verification',
        content:
          'Internal TACHOS MPO-24 Method-B polarity checklist requires 0.35 dB ultra-low-loss APC trunk verification and bidirectional OTDR launch cables.'
      }
    ]
  });

  const postedMessages = [];
  const phpbbStub = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    let body = '';
    for await (const chunk of req) body += chunk;
    const params = new URLSearchParams(body);
    res.setHeader('content-type', 'text/html; charset=utf-8');
    if (u.pathname === '/ucp.php') {
      if (req.method === 'GET') {
        return res.end('<form><input type="hidden" name="creation_time" value="1"><input type="hidden" name="form_token" value="t"></form>');
      }
      res.setHeader('set-cookie', ['phpbb3_sid=engsid; Path=/']);
      return res.end('<a href="./ucp.php?mode=logout">Logout</a>');
    }
    if (u.pathname === '/posting.php') {
      if (req.method === 'GET') {
        return res.end('<form id="postform"><input type="hidden" name="form_token" value="pt"><input type="hidden" name="creation_time" value="1"></form>');
      }
      postedMessages.push(params.get('message') || '');
      return res.end('<a href="./viewtopic.php?f=5&amp;t=88">View</a><div id="p801" class="post">Posted</div>');
    }
    res.writeHead(200);
    res.end('<html></html>');
  });
  phpbbStub.listen(0, '127.0.0.1');
  await once(phpbbStub, 'listening');
  t.after(() => new Promise((resolve) => phpbbStub.close(resolve)));
  const stubForumUrl = `http://127.0.0.1:${phpbbStub.address().port}`;

  const app = createTachosKbServer({
    store,
    basePath: '/kb',
    adminToken: 'admin-secret',
    engineerToken: 'engineer-secret-token',
    forumBaseUrl: stubForumUrl,
    aiBoardId: '5',
    liveEnabled: true,
    forumClientFactory: () =>
      createPhpbbClient({
        forumBaseUrl: stubForumUrl,
        botUsername: 'Cable_Bot',
        botPassword: 'test-password',
        formDelayMs: 0
      }),
    env: { TACHOS_AUTO_WEB_SEARCH: '0' }
  });
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  t.after(() => app.close());
  const base = `http://127.0.0.1:${app.server.address().port}/kb`;

  const question = 'What is our MPO-24 Method-B polarity checklist and ultra-low-loss cassette target?';

  // 1. Public specialist query must NOT see private Drive docs
  const pubRes = await fetch(`${base}/api/v1/specialists/fibre-expert/ask`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ question, webSearch: false })
  });
  assert.equal(pubRes.status, 200);
  const pubJson = await pubRes.json();
  assert.equal(pubJson.engineerMode, false);
  assert.equal(pubJson.documentHits, 0);
  assert.doesNotMatch(pubJson.answer, /TACHOS Private MPO-24 Polarity/);

  // 2. Public MCP ask_specialist must NOT see private Drive docs
  const pubMcpRes = await fetch(`${base}/mcp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 21,
      method: 'tools/call',
      params: { name: 'ask_specialist', arguments: { specialist: 'fibre-expert', question, deepResearch: false } }
    })
  });
  const pubMcp = await pubMcpRes.json();
  assert.equal(pubMcp.result.isError, false);
  assert.equal(pubMcp.result.structuredContent.engineerMode, false);
  assert.equal(pubMcp.result.structuredContent.documentHits, 0);

  // 3. Authenticated Engineer specialist query DOES search private Drive docs
  const engRes = await fetch(`${base}/api/v1/specialists/fibre-expert/ask`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: 'Bearer engineer-secret-token'
    },
    body: JSON.stringify({ question, webSearch: false })
  });
  assert.equal(engRes.status, 200);
  const engJson = await engRes.json();
  assert.equal(engJson.engineerMode, true);
  assert.ok(engJson.documentHits >= 1);
  assert.ok(engJson.citations.some((c) => /TACHOS Private MPO-24 Polarity/.test(c.title || '')));

  // 4. Authenticated Engineer MCP ask_specialist DOES search private Drive docs
  const engMcpRes = await fetch(`${base}/mcp`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: 'Bearer engineer-secret-token'
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 22,
      method: 'tools/call',
      params: { name: 'ask_specialist', arguments: { specialist: 'fibre-expert', question, deepResearch: false } }
    })
  });
  const engMcp = await engMcpRes.json();
  assert.equal(engMcp.result.isError, false);
  assert.equal(engMcp.result.structuredContent.engineerMode, true);
  assert.ok(engMcp.result.structuredContent.documentHits >= 1);

  // 5. Even an authenticated Engineer with postToForum: true must NEVER leak private Drive docs onto public phpBB
  const postRes = await fetch(`${base}/api/v1/specialists/fibre-expert/ask`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: 'Bearer engineer-secret-token'
    },
    body: JSON.stringify({ question, webSearch: false, postToForum: true, boardId: '5' })
  });
  assert.equal(postRes.status, 200);
  const postJson = await postRes.json();
  assert.equal(postJson.documentHits, 0);
  assert.equal(postJson.forumPublication?.posted, true);
  assert.equal(postedMessages.length, 1);
  assert.doesNotMatch(postedMessages[0], /TACHOS Private MPO-24 Polarity/);
});

