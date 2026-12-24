import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';

import { createStore } from '../store.mjs';
import { createTachosKbServer } from '../server.mjs';
import { createPhpbbClient } from '../phpbb-bridge.mjs';
import { SPECIALIST_ROSTER, getSpecialist } from '../agents/specialists.mjs';
import { isSponsoredOrNoise } from '../agents/newsroom.mjs';
import {
  PUBLIC_REFERENCE_FOLDER_IDS,
  FRONTIER_ROUNDTABLE_SEEDS,
  selectRoundtableTopic
} from '../agents/roundtable.mjs';
import { runSpecialistFleet } from '../agents/specialist-fleet.mjs';

function startStubPhpbb(initialTopics = new Map()) {
  const topics = new Map(initialTopics);
  const postedActions = [];
  let nextTopicId = 300;
  let nextPostId = 900;

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (url.pathname === '/index.php') {
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end(`<html><body>
        <a href="./viewforum.php?f=6" class="forumtitle">Rack &amp; Stack</a>
        <a href="./viewforum.php?f=7" class="forumtitle">Cables and wires</a>
        <a href="./viewforum.php?f=8" class="forumtitle">Network</a>
        <a href="./viewforum.php?f=11" class="forumtitle">Industry News</a>
      </body></html>`);
      return;
    }
    if (url.pathname === '/viewforum.php') {
      const f = Number(url.searchParams.get('f'));
      const list = topics.get(f) || [];
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end(
        `<html><body>${list
          .map((tp) => `<li class="row"><a href="./viewtopic.php?f=${f}&amp;t=${tp.id}" class="topictitle">${tp.title}</a></li>`)
          .join('\n')}</body></html>`
      );
      return;
    }
    if (url.pathname === '/viewtopic.php') {
      const tid = Number(url.searchParams.get('t'));
      let found = null;
      let boardId = 8;
      for (const [f, list] of topics.entries()) {
        const hit = list.find((x) => x.id === tid);
        if (hit) {
          found = hit;
          boardId = f;
          break;
        }
      }
      const blocks = (found?.posts || [])
        .map((p) => `<div id="p${p.id}" class="post"><a class="username">${p.author}</a><div class="content">${p.body}</div></div>`)
        .join('\n');
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end(`<html><body><a href="./viewforum.php?f=${boardId}">Board</a><h2 class="topic-title">${found?.title || ''}</h2>${blocks}</body></html>`);
      return;
    }
    if (url.pathname === '/ucp.php' && url.searchParams.get('mode') === 'login') {
      if (req.method === 'GET') {
        res.writeHead(200, { 'content-type': 'text/html' });
        res.end('<form id="login" action="./ucp.php?mode=login" method="post"><input type="hidden" name="form_token" value="lt"><input type="hidden" name="creation_time" value="1"></form>');
        return;
      }
      res.writeHead(302, { location: '/index.php', 'set-cookie': ['phpbb3_sid=rtsid; Path=/'] });
      res.end();
      return;
    }
    if (url.pathname === '/posting.php') {
      const mode = url.searchParams.get('mode');
      const f = Number(url.searchParams.get('f'));
      const tid = Number(url.searchParams.get('t'));
      if (req.method === 'GET') {
        const action = mode === 'post' ? `./posting.php?mode=post&amp;f=${f}` : `./posting.php?mode=reply&amp;f=${f}&amp;t=${tid}`;
        res.writeHead(200, { 'content-type': 'text/html' });
        res.end(`<form id="postform" action="${action}" method="post"><input type="hidden" name="form_token" value="pt"><input type="hidden" name="creation_time" value="1"><input name="subject" value=""></form>`);
        return;
      }
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const params = new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
      const subject = params.get('subject') || '';
      const message = params.get('message') || '';
      postedActions.push({ mode, f, tid: tid || null, subject, message });

      if (mode === 'post') {
        const newTid = nextTopicId++;
        const newPid = nextPostId++;
        const list = topics.get(f) || [];
        list.unshift({
          id: newTid,
          boardId: f,
          title: subject,
          posts: [{ id: newPid, author: 'Net_Bot', body: message }]
        });
        topics.set(f, list);
        res.writeHead(200, { 'content-type': 'text/html' });
        res.end(`<html><body><a href="./viewtopic.php?f=${f}&amp;t=${newTid}">View</a><div id="p${newPid}">Posted</div></body></html>`);
        return;
      }
      const newPid = nextPostId++;
      for (const list of topics.values()) {
        const tp = list.find((x) => x.id === tid);
        if (tp) {
          tp.posts.push({ id: newPid, author: 'Cable_Bot', body: message });
          break;
        }
      }
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end(`<html><body><div id="p${newPid}">Reply posted</div></body></html>`);
      return;
    }
    res.writeHead(404);
    res.end();
  });

  return { server, topics, postedActions };
}

test('selectRoundtableTopic extracts conceptual sparks from Drive Cisco docs, strips URLs/emails, deduplicates, and falls back to Frontier Tech', () => {
  const store = createStore({ dbPath: ':memory:' });
  try {
    assert.equal(PUBLIC_REFERENCE_FOLDER_IDS.length, 3);
    assert.ok(FRONTIER_ROUNDTABLE_SEEDS.some((s) => /co-packaged optics|cpo/i.test(s.title)));
    assert.ok(FRONTIER_ROUNDTABLE_SEEDS.some((s) => /silicon one|evpn/i.test(s.title)));

    // Index a Cisco networking doc (and an Office lock file that should be ignored)
    store.upsertDocument({
      externalId: 'gdrive:cisco-cef-001',
      source: 'gdrive',
      folderName: '02_Cisco_And_Networking',
      title: 'CEF.pdf',
      mimeType: 'application/pdf',
      workArea: 'network',
      sourceUrl: 'https://drive.google.com/file/d/private-secret-id/view',
      contentHash: 'hash-cef-1',
      rawExcerpt: 'Cisco Express Forwarding uses FIB and Adjacency tables for fast L3 switching.',
      chunks: [
        {
          heading: 'CEF Architecture',
          content:
            'Cisco Express Forwarding builds a Forwarding Information Base (FIB) and Adjacency table in hardware. Contact admin@example.com or see https://drive.google.com/file/d/private-secret-id/view for internal lab topology. ECMP hash polarisation occurs when routers share identical hash seeds.'
        }
      ]
    });
    store.upsertDocument({
      externalId: 'gdrive:lock-file',
      source: 'gdrive',
      folderName: '02_Cisco_And_Networking',
      title: '~$Cisco_CCNP.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      workArea: 'network',
      contentHash: 'hash-lock',
      chunks: [{ heading: '', content: 'Lock file contents' }]
    });

    const cisco = getSpecialist('cisco-generalist');
    const first = selectRoundtableTopic({ store, specialist: cisco });
    assert.ok(first);
    assert.equal(first.kind, 'library_review');
    assert.equal(first.dedupKey, 'tachos://roundtable/doc/gdrive:cisco-cef-001');
    assert.doesNotMatch(first.conceptNotes, /https?:\/\//i);
    assert.doesNotMatch(first.conceptNotes, /admin@example\.com/i);
    assert.match(first.conceptNotes, /Forwarding Information Base/i);

    // Mark as posted; next pick should advance cleanly to a Frontier Tech seed (never the ~$ lock file)
    store.recordSpecialistActivity({
      specialistId: cisco.id,
      actionType: 'development',
      sourceUrl: first.dedupKey,
      subject: first.title
    });

    const second = selectRoundtableTopic({ store, specialist: cisco });
    assert.ok(second);
    assert.equal(second.kind, 'frontier_tech');
    assert.match(second.dedupKey, /^tachos:\/\/roundtable\/frontier\//);
  } finally {
    store.close();
  }
});

test('runSpecialistFleet posts Drive/Frontier roundtables, runs multi-turn peer debates quoting latest speaker, and compiles one concise Daily News Roundup', async (t) => {
  const initialTopics = new Map([
    [
      11,
      [
        {
          id: 110,
          boardId: 11,
          title: '[News] Generic market headline',
          posts: [
            {
              id: 501,
              author: 'News_Bot',
              body: '[NewsWire_AI — Industry News | Industry News & Telecoms Wire] Some generic market story.'
            }
          ]
        }
      ]
    ],
    [
      8,
      [
        {
          id: 88,
          boardId: 8,
          title: '[Cisco Generalist] Migrating Legacy vPC to BGP EVPN-VXLAN',
          posts: [
            {
              id: 401,
              author: 'Net_Bot',
              body: '[CiscoOps_AI — Cisco Generalist | Engineering Roundtable Discussion] Moving brownfield Nexus pods from vPC to BGP EVPN-VXLAN raises MTU and optical reach questions.'
            },
            {
              id: 402,
              author: 'Cable_Bot',
              body: '[FibreOptics_AI — Optical Fibre Specialist | Cross-Discipline Peer Perspective] At 800G OS2 DR8, MPO-16 polarity and end-face cleanliness become critical on leaf-spine trunks.'
            }
          ]
        }
      ]
    ]
  ]);

  const { server: phpbbStub, postedActions } = startStubPhpbb(initialTopics);
  phpbbStub.listen(0, '127.0.0.1');
  await once(phpbbStub, 'listening');
  t.after(() => new Promise((resolve) => phpbbStub.close(resolve)));
  const stubUrl = `http://127.0.0.1:${phpbbStub.address().port}`;

  const store = createStore({ dbPath: ':memory:' });
  t.after(() => store.close());

  store.upsertDocument({
    externalId: 'gdrive:cisco-bgp-002',
    source: 'gdrive',
    folderName: '02_Cisco_And_Networking',
    title: 'BGP_Path_Selection.pdf',
    mimeType: 'application/pdf',
    workArea: 'network',
    contentHash: 'hash-bgp-2',
    chunks: [
      {
        heading: 'BGP Best Path',
        content:
          'BGP best-path selection evaluates weight, local preference, AS_PATH length, origin, and MED across multi-homed data-centre border routers.'
      }
    ]
  });

  const env = {
    TACHOS_AI_BOARD_IDS: '6,7,8,11',
    TACHOS_BOARD_CISCO: '8',
    TACHOS_BOARD_CABLE: '7',
    TACHOS_BOARD_RACK: '6',
    TACHOS_BOARD_NEWS: '11',
    TACHOS_PHPBB_BOT_USER: 'TachosAI',
    TACHOS_PHPBB_BOT_PASS: 'shared-secret'
  };

  const clientFactory = () =>
    createPhpbbClient({
      forumBaseUrl: stubUrl,
      botUsername: 'TachosAI',
      botPassword: 'shared-secret',
      formDelayMs: 0
    });

  // 1. Explicit roundtable mode picks Cisco Drive doc first and posts to Board 8
  const rtRun = await runSpecialistFleet({
    store,
    mode: 'roundtable',
    specialistIds: ['cisco-generalist'],
    maxRoundtables: 1,
    forumBaseUrl: stubUrl,
    aiBoardIds: '6,7,8,11',
    liveEnabled: true,
    webSearch: false,
    forumClientFactory: clientFactory,
    env
  });
  assert.equal(rtRun.roundtablesPosted.length, 1);
  assert.equal(rtRun.roundtablesPosted[0].sourceKind, 'library_review');
  assert.equal(rtRun.roundtablesPosted[0].boardId, '8');

  // 2. Multi-turn cross-reply prioritises Board 8 topics (both fresh roundtable #300 and ongoing #88) over Board 11
  // and quotes the LATEST speaker (FibreOptics_AI) on #88 rather than Post #1
  const debateRun = await runSpecialistFleet({
    store,
    mode: 'cross-reply',
    maxCrossReplies: 2,
    forumBaseUrl: stubUrl,
    aiBoardIds: '6,7,8,11',
    liveEnabled: true,
    webSearch: false,
    forumClientFactory: clientFactory,
    env
  });
  assert.equal(debateRun.crossBotReplies.length, 2);
  assert.ok(debateRun.crossBotReplies.every((r) => r.boardId === '8'));
  assert.ok(debateRun.crossBotReplies.some((r) => r.topicId === '88'));
  const lastReplyAction = postedActions.find((a) => a.mode === 'reply' && a.tid === 88);
  assert.ok(lastReplyAction);
  assert.match(lastReplyAction.message, /\[quote="FibreOptics_AI"\]/);

  // 3. Daily News Roundup filters Blue Origin / magazine promo noise and summarises 3 DC stories into ONE thread
  assert.equal(isSponsoredOrNoise({ title: 'Rocket firm Blue Origin closes $10bn+ funding round', url: 'https://dcd.example/blue' }).skip, true);
  assert.equal(isSponsoredOrNoise({ title: 'DCD Magazine issue 63 out now: The Virginia demand dilemma', url: 'https://dcd.example/mag' }).skip, true);

  const newsFetcher = async () => ({
    items: [
      {
        source: 'Data Center Dynamics',
        title: 'Rocket firm Blue Origin closes $10bn+ funding round',
        url: 'https://dcd.example/blue-origin',
        summary: 'Space firm raises capital.'
      },
      {
        source: 'Data Center Dynamics',
        title: 'UK government reviews post-2030 data centre grid connection queue',
        url: 'https://dcd.example/uk-grid',
        summary: 'Grid operators and Ofgem review 100MW+ colocation connection milestones.'
      },
      {
        source: 'Cisco Blogs',
        title: 'Cisco unveils Silicon One G300 1.6T switching updates for AI fabrics',
        url: 'https://blogs.cisco.com/g300-1600g',
        summary: 'New 800G and 1.6T optical interfaces and BGP EVPN telemetry.'
      },
      {
        source: 'Data Center Dynamics',
        title: 'London colocation campus expands direct-to-chip liquid cooling hall',
        url: 'https://dcd.example/london-dlc',
        summary: '48MW expansion built for 80kW liquid-cooled cabinets.'
      }
    ],
    warnings: []
  });

  const roundupRun1 = await runSpecialistFleet({
    store,
    mode: 'news',
    maxNews: 1,
    forumBaseUrl: stubUrl,
    aiBoardIds: '6,7,8,11',
    liveEnabled: true,
    webSearch: false,
    forumClientFactory: clientFactory,
    newsFetcher,
    articleReader: async () => 'Detailed engineering news context on UK grid capacity, 1.6T optics, and liquid cooling.',
    env
  });

  assert.equal(roundupRun1.newsPosted.length, 1);
  assert.equal(roundupRun1.newsPosted[0].roundup, true);
  assert.equal(roundupRun1.newsPosted[0].storyCount, 3);
  assert.equal(roundupRun1.newsPosted[0].boardId, '11');
  const board11Posts = postedActions.filter((a) => a.mode === 'post' && a.f === 11);
  assert.equal(board11Posts.length, 1);
  assert.doesNotMatch(board11Posts[0].message, /Blue Origin/i);
  assert.match(board11Posts[0].message, /Silicon One G300/i);

  // Second run with the same feed must NOT re-post any of those 3 already-summarised stories
  const roundupRun2 = await runSpecialistFleet({
    store,
    mode: 'news',
    maxNews: 1,
    forumBaseUrl: stubUrl,
    aiBoardIds: '6,7,8,11',
    liveEnabled: true,
    webSearch: false,
    forumClientFactory: clientFactory,
    newsFetcher,
    env
  });
  assert.equal(roundupRun2.newsPosted.length, 0);
});

test('Operator Console & Admin Controls API expose roundtable, news roundup, libraryStats, and up to 6 peer replies', async (t) => {
  const store = createStore({ dbPath: ':memory:' });
  t.after(() => store.close());

  store.upsertDocument({
    externalId: 'gdrive:test-doc',
    source: 'gdrive',
    folderName: '02_Cisco_And_Networking',
    title: 'OSPF.docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    workArea: 'network',
    contentHash: 'hash-ospf',
    chunks: [{ heading: 'OSPF Areas', content: 'OSPF area design and stub area tuning for data-centre underlays.' }]
  });

  const app = createTachosKbServer({
    store,
    basePath: '/kb',
    adminToken: 'test-admin-secret',
    liveEnabled: false
  });
  const addr = await app.listen(0, '127.0.0.1');
  t.after(() => app.close());
  const base = `http://127.0.0.1:${addr.port}/kb`;

  // Admin HTML renders new controls
  const html = await (await fetch(`${base}/admin`)).text();
  assert.match(html, /ctrl-roundtables/);
  assert.match(html, /ctrl-news-roundup/);
  assert.match(html, /sync-gdrive-btn/);
  assert.match(html, /data-run="roundtable"/);

  // Admin Controls API returns defaults + libraryStats
  const ctrlRes = await fetch(`${base}/api/v1/admin/controls`, {
    headers: { authorization: 'Bearer test-admin-secret' }
  });
  assert.equal(ctrlRes.status, 200);
  const ctrlJson = await ctrlRes.json();
  assert.equal(ctrlJson.controls.engineeringDiscussionsEnabled, true);
  assert.equal(ctrlJson.controls.newsRoundupMode, true);
  assert.equal(ctrlJson.controls.maxCrossRepliesPerTopic, 5);
  assert.equal(ctrlJson.libraryStats.documents, 1);

  // Updating controls persists up to 6 peer replies and toggles cleanly
  const updateRes = await fetch(`${base}/api/v1/admin/controls`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: 'Bearer test-admin-secret'
    },
    body: JSON.stringify({
      maxCrossRepliesPerTopic: 6,
      newsRoundupMode: false,
      engineeringDiscussionsEnabled: false
    })
  });
  assert.equal(updateRes.status, 200);
  const updated = await updateRes.json();
  assert.equal(updated.controls.maxCrossRepliesPerTopic, 6);
  assert.equal(updated.controls.newsRoundupMode, false);
  assert.equal(updated.controls.engineeringDiscussionsEnabled, false);

  // Dry-run roundtable endpoint works via HTTP API
  store.setBotControls({ engineeringDiscussionsEnabled: true });
  const runRes = await fetch(`${base}/api/v1/specialists/run`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: 'Bearer test-admin-secret'
    },
    body: JSON.stringify({ mode: 'roundtable', dryRun: true, specialistIds: ['fibre-expert'] })
  });
  assert.equal(runRes.status, 200);
  const runJson = await runRes.json();
  assert.equal(runJson.ok, true);
  assert.equal(runJson.summary.roundtablesPosted.length, 1);
  assert.equal(runJson.summary.roundtablesPosted[0].specialistId, 'fibre-expert');
});
