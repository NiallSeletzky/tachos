// Lightweight, zero-dependency Tachitude Operator Console for https://ai.tachos.co.uk/kb/admin
// Token is entered interactively in the browser and held in sessionStorage only — never embedded in HTML.

export function renderOperatorConsoleHtml({ basePath = '/kb' } = {}) {
  const prefix = basePath ? `/${String(basePath).replace(/^\/+|\/+$/g, '')}` : '';
  return `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>TACHOS Operator Console — Autonomous Fleet &amp; Newsroom</title>
<style>
  :root{--bg:#060c14;--panel:#0b1523;--line:#1a2d44;--teal:#22c7b8;--amber:#f0a534;--text:#e6eef8;--muted:#90a4bd;--danger:#e55353;--ok:#34d399}
  *{box-sizing:border-box}
  body{margin:0;background:var(--bg);color:var(--text);font:14px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
  header{display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between;padding:14px 24px;border-bottom:1px solid var(--line);background:#08101c}
  h1{margin:0;font-size:17px;letter-spacing:.04em}
  h1 span{color:var(--teal)}
  main{max-width:980px;margin:20px auto;padding:0 20px 60px;display:grid;gap:16px}
  .card{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:16px 18px}
  .card + .card{margin-top:16px}
  .card h2{margin:0 0 12px;font-size:14px;color:var(--teal);text-transform:uppercase;letter-spacing:.06em}
  .row{display:flex;flex-wrap:wrap;gap:10px;align-items:center}
  .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px}
  .view-tabs{display:flex;flex-wrap:nowrap;overflow-x:auto;gap:4px;border-bottom:1px solid var(--line);scroll-snap-type:inline proximity;scrollbar-width:none}
  .view-tabs::-webkit-scrollbar{display:none}
  .view-tab{flex:none;position:relative;display:inline-flex;align-items:center;gap:6px;min-height:44px;padding:10px 14px;background:transparent;color:var(--muted);border:0;border-radius:8px 8px 0 0;font-weight:700;scroll-snap-align:start}
  .view-tab[aria-selected="true"]{color:var(--teal)}
  .view-tab[aria-selected="true"]::after{content:"";position:absolute;inset:auto 0 0;border-block-end:3px solid var(--teal)}
  :where(a,button,input,select,textarea,summary):focus-visible{outline:2px solid var(--teal);outline-offset:2px}
  input,select,textarea{background:#060c14;color:var(--text);border:1px solid var(--line);border-radius:6px;padding:8px 10px;font:inherit}
  textarea.li-editor{width:100%;min-height:130px;margin:8px 0;font:13px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;resize:vertical}
  button{min-height:38px;background:var(--teal);color:#041118;border:0;border-radius:6px;padding:8px 14px;font-weight:700;cursor:pointer}
  button.ghost{background:transparent;color:var(--text);border:1px solid var(--line)}
  button.warn{background:var(--amber);color:#140d02}
  button.danger{background:var(--danger);color:#fff}
  button:disabled{opacity:.5;cursor:not-allowed}
  details.box{margin-top:10px;border:1px solid var(--line);border-radius:8px;background:#07101c;padding:8px 12px}
  details.box>summary{cursor:pointer;font-weight:600;color:var(--muted);font-size:13px;list-style:none}
  details.box>summary::-webkit-details-marker{display:none}
  label.toggle{display:flex;align-items:center;gap:8px;padding:8px 10px;border:1px solid var(--line);border-radius:6px;background:#07101c}
  .metric{padding:11px 13px;border:1px solid var(--line);border-radius:10px;background:var(--panel)}
  .metric .k{font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:.06em}
  .metric .v{font-size:17px;font-weight:700;margin-top:4px}
  .item{border-top:1px solid var(--line);padding:10px 0;display:flex;justify-content:space-between;gap:12px;align-items:flex-start}
  .item:first-child{border-top:0;padding-top:0}
  .li-card{border-top:1px solid var(--line);padding:12px 0}
  .li-card:first-child{border-top:0;padding-top:0}
  .li-preview{margin:8px 0;font-size:13px;color:var(--text);white-space:pre-wrap;line-height:1.5}
  .muted{color:var(--muted);font-size:12px}
  .pill{display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:700;background:#12253a;color:var(--teal)}
  .pill.ok{background:#0f2e25;color:var(--ok)}
  .pill.warn{background:#332409;color:var(--amber)}
  .pill.err{background:#341313;color:var(--danger)}
  pre{background:#050a10;border:1px solid var(--line);border-radius:6px;padding:12px;overflow:auto;max-height:240px;font-size:12px}
  .hidden{display:none!important}
</style>
</head>
<body>
<header>
  <h1>TACHOS <span>〰</span> OPERATOR CONSOLE</h1>
  <div class="row">
    <a href="https://hub.tachos.co.uk/" style="color:var(--teal);text-decoration:none;font-weight:600">Command Centre ↗</a>
    <a href="https://tachos.co.uk/" style="color:var(--muted);text-decoration:none">tachos.co.uk ↗</a>
    <a href="https://www.linkedin.com/company/146598164/" target="_blank" rel="noopener noreferrer" style="color:var(--muted);text-decoration:none">LinkedIn ↗</a>
    <button id="logout-btn" class="ghost hidden" type="button">Lock Console</button>
  </div>
</header>
<main>
  <section id="auth-card" class="card">
    <h2>Admin Authentication</h2>
    <p class="muted">Enter <code>TACHOS_ADMIN_TOKEN</code> to manage the daily news sweep, LinkedIn queue, and autonomy settings.</p>
    <form id="auth-form" class="row">
      <input id="token-input" type="password" placeholder="TACHOS_ADMIN_TOKEN" style="min-width:280px" required>
      <button type="submit">Unlock Console</button>
    </form>
    <p id="auth-error" class="muted" style="color:var(--danger)"></p>
  </section>

  <div id="console-body" class="hidden" style="display:grid;gap:16px">
    <div id="metrics-grid" class="grid" aria-label="Monthly AI Budget and Health"></div>

    <div id="console-tabs" class="view-tabs" role="tablist" aria-label="Operator Console Views">
      <button id="ctab-newsroom" type="button" role="tab" class="view-tab" data-ctab="newsroom" aria-selected="true" tabindex="0">
        <span>Daily News &amp; LinkedIn</span>
        <span id="li-badge" class="pill hidden">0</span>
      </button>
      <button id="ctab-kb" type="button" role="tab" class="view-tab" data-ctab="kb" aria-selected="false" tabindex="-1">
        <span>KB Drafts</span>
        <span id="kb-badge" class="pill hidden">0</span>
      </button>
      <button id="ctab-controls" type="button" role="tab" class="view-tab" data-ctab="controls" aria-selected="false" tabindex="-1">Autonomy &amp; Manual Runs</button>
    </div>

    <div id="cpanel-newsroom" role="tabpanel" aria-labelledby="ctab-newsroom">
      <section class="card">
        <h2>LinkedIn Company Page &amp; Editorial Queue</h2>
        <div id="linkedin-status-bar" class="row" style="margin-bottom:10px"></div>
        <div class="row" style="margin-bottom:10px">
          <button data-li-run="draft" type="button">Draft Daily Post</button>
          <button data-li-run="publish" class="warn" type="button">Publish Approved via API</button>
          <button id="li-connect-btn" class="ghost" type="button">Connect LinkedIn OAuth</button>
          <button id="li-disconnect-btn" class="danger hidden" type="button">Disconnect</button>
        </div>
        <details class="box" style="margin:0 0 12px">
          <summary>Additional LinkedIn Setup Tools</summary>
          <div class="row" style="margin-top:8px">
            <button data-li-run="seed" class="ghost" type="button">Seed 5 Launch Posts</button>
          </div>
        </details>
        <p id="linkedin-feedback" class="muted" style="margin:0 0 12px"></p>
        <div id="linkedin-posts-list">Loading…</div>
      </section>

      <section class="card">
        <h2>Recent Data-Centre Build-Out News Wire</h2>
        <div id="news-list">Loading…</div>
      </section>
    </div>

    <div id="cpanel-kb" role="tabpanel" aria-labelledby="ctab-kb" hidden>
      <section class="card">
        <h2>AI-Drafted KB Articles Pending Verification</h2>
        <div id="articles-list">Loading…</div>
      </section>
    </div>

    <div id="cpanel-controls" role="tabpanel" aria-labelledby="ctab-controls" hidden>
      <section class="card">
        <h2>Autonomy &amp; Safety Controls</h2>
        <div class="row" style="margin-bottom:12px">
          <label>Autonomy Mode:
            <select id="ctrl-mode">
              <option value="autonomous">Autonomous (Auto-Publish)</option>
              <option value="draft">Draft Queue (Hold for Approval)</option>
              <option value="paused">Paused (Manual Only)</option>
            </select>
          </label>
          <label>Monthly Cap (£ GBP):
            <input id="ctrl-budget" type="number" min="0" max="1000" step="1" style="width:96px">
          </label>
          <label>Max Peer Bot Replies / Thread:
            <input id="ctrl-cross-max" type="number" min="0" max="6" step="1" style="width:72px">
          </label>
        </div>
        <div class="grid" style="margin-bottom:14px">
          <label class="toggle"><input id="ctrl-roundtables" type="checkbox"> Engineering Roundtables (Library + Frontier Tech)</label>
          <label class="toggle"><input id="ctrl-news-roundup" type="checkbox"> Daily News Roundup Mode (Summarise Top 3–5)</label>
          <label class="toggle"><input id="ctrl-news" type="checkbox"> Industry News Wire (Board f=11)</label>
          <label class="toggle"><input id="ctrl-dev" type="checkbox"> Technical Developments (Boards f=6–10)</label>
          <label class="toggle"><input id="ctrl-cross" type="checkbox"> Multi-Turn Cross-Bot Debates</label>
          <label class="toggle"><input id="ctrl-digest" type="checkbox"> Weekly UK/EU Executive Digest</label>
          <label class="toggle"><input id="ctrl-webmaster" type="checkbox"> Webmaster Website PRs</label>
          <label class="toggle"><input id="ctrl-linkedin" type="checkbox"> LinkedIn Editorial Drafter</label>
          <label class="toggle"><input id="ctrl-linkedin-auto" type="checkbox"> LinkedIn Auto-Publish (API)</label>
        </div>
        <div class="row">
          <button id="save-controls-btn" type="button">Save Controls</button>
          <span id="save-status" class="muted"></span>
        </div>
      </section>

      <section class="card">
        <h2>On-Demand Bot Runs &amp; Drive Reference Library</h2>
        <div class="row" style="margin-bottom:10px">
          <button data-run="roundtable" type="button">Start Engineering Roundtable</button>
          <button data-run="cross-reply" type="button">Run Peer Debate Replies</button>
          <button data-run="news" type="button">Run Daily News Roundup</button>
          <button data-run="developments" class="ghost" type="button">Run Technical Briefings</button>
          <button data-run="answer" class="ghost" type="button">Answer Forum Questions</button>
          <button data-run="weekly-digest" class="warn" type="button">Compile Weekly Digest</button>
          <button id="sync-gdrive-btn" class="ghost" type="button">Sync Drive Reference Folders</button>
          <button data-run="preview" class="ghost" type="button">Dry-Run Preview</button>
        </div>
        <pre id="run-output">Ready.</pre>
      </section>
    </div>
  </div>
</main>
<script>
const API = ${JSON.stringify(prefix)};
let TOKEN = sessionStorage.getItem('tachos_admin_token') || '';
const $ = (id) => document.getElementById(id);

function selectConsoleTab(name, focusTab = false) {
  const tabs = Array.from(document.querySelectorAll('#console-tabs [role="tab"]'));
  const valid = tabs.some((t) => t.getAttribute('data-ctab') === name) ? name : 'newsroom';
  for (const tab of tabs) {
    const active = tab.getAttribute('data-ctab') === valid;
    tab.setAttribute('aria-selected', active ? 'true' : 'false');
    tab.tabIndex = active ? 0 : -1;
    const panel = $('cpanel-' + tab.getAttribute('data-ctab'));
    if (panel) panel.hidden = !active;
    if (active) {
      if (focusTab) tab.focus();
      if (tab.scrollIntoView) tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }
  try { sessionStorage.setItem('tachos_admin_tab', valid); } catch {}
}

(() => {
  const tabs = Array.from(document.querySelectorAll('#console-tabs [role="tab"]'));
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => selectConsoleTab(tab.getAttribute('data-ctab')));
    tab.addEventListener('keydown', (e) => {
      let next = -1;
      if (e.key === 'ArrowRight') next = (i + 1) % tabs.length;
      else if (e.key === 'ArrowLeft') next = (i - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = tabs.length - 1;
      if (next >= 0) {
        e.preventDefault();
        selectConsoleTab(tabs[next].getAttribute('data-ctab'), true);
      }
    });
  });
  try {
    const saved = sessionStorage.getItem('tachos_admin_tab');
    if (saved) selectConsoleTab(saved);
  } catch {}
})();

async function api(path, opts = {}) {
  const res = await fetch(API + path, {
    ...opts,
    headers: {
      'content-type': 'application/json',
      authorization: 'Bearer ' + TOKEN,
      ...(opts.headers || {})
    }
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || data.error || ('HTTP ' + res.status));
  return data;
}

function esc(s) {
  return String(s || '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

function renderLinkedInCard(p) {
  const pClass = p.status === 'published' ? 'ok' : p.status === 'failed' ? 'err' : p.status === 'approved' ? 'warn' : '';
  const isDone = p.status === 'published';
  const preview = String(p.commentary || '').slice(0, 260) + (String(p.commentary || '').length > 260 ? '…' : '');
  return '<div class="li-card" data-li-card="' + esc(p.slug) + '">' +
    '<div class="row" style="justify-content:space-between">' +
      '<div><span class="pill ' + pClass + '">' + esc(p.status.toUpperCase()) + '</span> ' +
      '<span class="pill">' + esc(p.sourceType) + '</span> ' +
      '<strong>' + esc(p.title) + '</strong></div>' +
      '<span class="muted">' + esc((p.commentary || '').length) + ' chars</span>' +
    '</div>' +
    (p.articleUrl ? '<div class="muted" style="margin-top:4px"><a href="' + esc(p.articleUrl) + '" target="_blank" rel="noopener noreferrer" style="color:var(--teal)">' + esc(p.articleUrl) + '</a></div>' : '') +
    (p.errorMessage ? '<div class="muted" style="color:var(--danger);margin-top:4px">Last error: ' + esc(p.errorMessage) + '</div>' : '') +
    '<div class="li-preview">' + esc(preview) + '</div>' +
    '<div class="row">' +
      '<button type="button" class="ghost" data-li-copy="' + esc(p.slug) + '">Copy for LinkedIn</button>' +
      (!isDone && p.status !== 'approved' ? '<button type="button" class="warn" data-li-status="approved" data-slug="' + esc(p.slug) + '">Approve</button>' : '') +
      (!isDone ? '<button type="button" data-li-publish="' + esc(p.slug) + '">Publish via API</button>' : '') +
      (isDone && p.linkedinPostUrl ? '<a href="' + esc(p.linkedinPostUrl) + '" target="_blank" rel="noopener noreferrer" style="color:var(--ok)">View on LinkedIn ↗</a>' : '') +
      (!isDone && p.status !== 'discarded' ? '<button type="button" class="danger" data-li-status="discarded" data-slug="' + esc(p.slug) + '">Discard</button>' : '') +
    '</div>' +
    '<details class="box">' +
      '<summary>' + (isDone ? 'View full post text' : 'Edit full commentary') + '</summary>' +
      '<textarea class="li-editor" data-li-text="' + esc(p.slug) + '"' + (isDone ? ' readonly' : '') + '>' + esc(p.commentary) + '</textarea>' +
      (!isDone ? '<button type="button" class="ghost" data-li-save="' + esc(p.slug) + '">Save Draft Edits</button>' : '') +
    '</details>' +
  '</div>';
}

function renderLinkedInSection(li, posts) {
  const info = li || {};
  const pillClass = info.connected ? (info.expiringSoon ? 'warn' : 'ok') : 'warn';
  const statusText = info.connected
    ? ('CONNECTED (' + info.source + (info.daysRemaining !== null ? ' · ' + info.daysRemaining + 'd left' : '') + ')')
    : (info.expired ? 'TOKEN EXPIRED — RE-CONNECT' : 'DRAFT-ONLY MODE (AWAITING LINKEDIN API APPROVAL)');

  $('linkedin-status-bar').innerHTML =
    '<span class="pill ' + pillClass + '">' + esc(statusText) + '</span>' +
    '<span class="muted">Org: <code>' + esc(info.orgUrn || 'urn:li:organization:146598164') + '</code></span>';

  $('li-disconnect-btn').classList.toggle('hidden', info.source !== 'oauth_store');

  const list = Array.isArray(posts) ? posts : [];
  const activePosts = list.filter((p) => p.status !== 'published' && p.status !== 'discarded');
  const archivedPosts = list.filter((p) => p.status === 'published' || p.status === 'discarded');

  const liBadge = $('li-badge');
  liBadge.textContent = String(activePosts.length);
  liBadge.className = 'pill ' + (activePosts.length > 0 ? 'warn' : 'hidden');

  if (list.length === 0) {
    $('linkedin-posts-list').innerHTML = '<p class="muted">No LinkedIn drafts yet. The daily sweep runs at 07:30 UTC and drafts at 08:00 UTC.</p>';
    return;
  }
  const activeHtml = activePosts.length
    ? activePosts.map(renderLinkedInCard).join('')
    : '<p class="muted">All clear — no pending LinkedIn drafts awaiting review.</p>';
  const archiveHtml = archivedPosts.length
    ? '<details class="box"><summary>Published &amp; Discarded Archive (' + archivedPosts.length + ')</summary>' + archivedPosts.map(renderLinkedInCard).join('') + '</details>'
    : '';
  $('linkedin-posts-list').innerHTML = activeHtml + archiveHtml;
}

async function loadAll() {
  const data = await api('/api/v1/admin/controls');
  $('auth-card').classList.add('hidden');
  $('console-body').classList.remove('hidden');
  $('logout-btn').classList.remove('hidden');

  const b = data.budget || {};
  const c = data.controls || {};
  const lib = data.libraryStats || {};
  $('metrics-grid').innerHTML = [
    { k: 'Autonomy Mode', v: String(c.autonomyMode || 'autonomous').toUpperCase() },
    { k: 'Month Spend (' + (b.monthKey || '') + ')', v: '£' + Number(b.spentGbp || 0).toFixed(2) + ' / £' + Number(b.capGbp || 25).toFixed(2) },
    { k: 'Indexed Drive Library', v: String(lib.documents || 0) + ' docs (' + String(lib.documentChunks || 0) + ' chunks)' },
    { k: 'Budget Guardrail', v: b.budgetExceeded ? 'PAUSED (CAP HIT)' : 'ACTIVE (£' + Number(b.remainingGbp || 0).toFixed(2) + ' left)' }
  ].map((m) => '<div class="metric"><div class="k">' + esc(m.k) + '</div><div class="v">' + esc(m.v) + '</div></div>').join('');

  $('ctrl-mode').value = c.autonomyMode || 'autonomous';
  $('ctrl-budget').value = c.monthlyBudgetGbp ?? 25;
  $('ctrl-cross-max').value = c.maxCrossRepliesPerTopic ?? 5;
  $('ctrl-roundtables').checked = c.engineeringDiscussionsEnabled !== false;
  $('ctrl-news-roundup').checked = c.newsRoundupMode !== false;
  $('ctrl-news').checked = c.newsWireEnabled !== false;
  $('ctrl-dev').checked = c.technicalDevelopmentsEnabled !== false;
  $('ctrl-cross').checked = c.crossBotRepliesEnabled !== false;
  $('ctrl-digest').checked = c.weeklyDigestEnabled !== false;
  $('ctrl-webmaster').checked = Boolean(c.webmasterPrEnabled);
  $('ctrl-linkedin').checked = c.linkedinEnabled !== false;
  $('ctrl-linkedin-auto').checked = Boolean(c.linkedinAutoPublish);

  renderLinkedInSection(data.linkedinStatus, data.linkedinPosts);

  const items = data.newsItems || [];
  $('news-list').innerHTML = items.length === 0
    ? '<p class="muted">No news wire items yet. The daily sweep runs at 07:30 UTC.</p>'
    : items.slice(0, 10).map((it) =>
        '<div class="item"><div><span class="pill">' + esc(it.category) + ' · ' + esc(it.status) + '</span> ' +
        '<strong>' + esc(it.title) + '</strong><div class="muted">' + esc(it.sourceName) + ' · ' + esc(it.publishedAt.slice(0, 16)) + '</div></div>' +
        '<div class="row">' +
          (it.status !== 'published' ? '<button type="button" data-news-status="published" data-slug="' + esc(it.slug) + '">Publish</button>' : '') +
          (it.status !== 'rejected' ? '<button type="button" class="danger" data-news-status="rejected" data-slug="' + esc(it.slug) + '">Hide</button>' : '') +
        '</div></div>'
      ).join('');

  const drafts = data.pendingArticles || [];
  const kbBadge = $('kb-badge');
  kbBadge.textContent = String(drafts.length);
  kbBadge.className = 'pill ' + (drafts.length > 0 ? 'warn' : 'hidden');
  $('articles-list').innerHTML = drafts.length === 0
    ? '<p class="muted">All KB guides are verified.</p>'
    : drafts.map((a) =>
        '<div class="item"><div><strong>' + esc(a.title) + '</strong><div class="muted">' + esc(a.workAreaLabel) + ' · ' + esc(a.slug) + '</div></div>' +
        '<button type="button" data-verify="' + esc(a.slug) + '">Mark Engineer-Verified</button></div>'
      ).join('');
}

$('auth-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('auth-error').textContent = '';
  TOKEN = $('token-input').value.trim();
  try {
    await loadAll();
    sessionStorage.setItem('tachos_admin_token', TOKEN);
  } catch (err) {
    TOKEN = '';
    $('auth-error').textContent = 'Auth failed: ' + err.message;
  }
});

$('logout-btn').addEventListener('click', () => {
  sessionStorage.removeItem('tachos_admin_token');
  TOKEN = '';
  location.reload();
});

$('save-controls-btn').addEventListener('click', async () => {
  $('save-status').textContent = 'Saving…';
  try {
    await api('/api/v1/admin/controls', {
      method: 'POST',
      body: JSON.stringify({
        autonomyMode: $('ctrl-mode').value,
        monthlyBudgetGbp: Number($('ctrl-budget').value),
        maxCrossRepliesPerTopic: Number($('ctrl-cross-max').value),
        engineeringDiscussionsEnabled: $('ctrl-roundtables').checked,
        newsRoundupMode: $('ctrl-news-roundup').checked,
        newsWireEnabled: $('ctrl-news').checked,
        technicalDevelopmentsEnabled: $('ctrl-dev').checked,
        crossBotRepliesEnabled: $('ctrl-cross').checked,
        weeklyDigestEnabled: $('ctrl-digest').checked,
        webmasterPrEnabled: $('ctrl-webmaster').checked,
        linkedinEnabled: $('ctrl-linkedin').checked,
        linkedinAutoPublish: $('ctrl-linkedin-auto').checked
      })
    });
    $('save-status').textContent = 'Saved.';
    await loadAll();
  } catch (err) {
    $('save-status').textContent = 'Error: ' + err.message;
  }
});

$('sync-gdrive-btn').addEventListener('click', async () => {
  $('run-output').textContent = 'Syncing Google Drive reference folders (Cisco, Data Centres & Fibre, NVIDIA)…';
  try {
    const res = await api('/api/v1/sync/gdrive', {
      method: 'POST',
      body: JSON.stringify({ maxFiles: 150 })
    });
    $('run-output').textContent = JSON.stringify(res, null, 2);
    await loadAll();
  } catch (err) {
    $('run-output').textContent = 'Sync error: ' + err.message;
  }
});

$('li-connect-btn').addEventListener('click', async () => {
  $('linkedin-feedback').textContent = 'Preparing LinkedIn OAuth redirect…';
  try {
    const res = await api('/api/v1/linkedin/auth-url', { method: 'POST', body: '{}' });
    if (res.authUrl) window.location.href = res.authUrl;
  } catch (err) {
    $('linkedin-feedback').textContent = err.message;
  }
});

$('li-disconnect-btn').addEventListener('click', async () => {
  $('linkedin-feedback').textContent = 'Disconnecting LinkedIn token…';
  try {
    await api('/api/v1/linkedin/disconnect', { method: 'POST', body: '{}' });
    $('linkedin-feedback').textContent = 'LinkedIn token removed.';
    await loadAll();
  } catch (err) {
    $('linkedin-feedback').textContent = 'Error: ' + err.message;
  }
});

document.addEventListener('click', async (e) => {
  const liRunBtn = e.target.closest('[data-li-run]');
  if (liRunBtn) {
    const mode = liRunBtn.getAttribute('data-li-run');
    $('linkedin-feedback').textContent = 'Running LinkedIn agent (' + mode + ')…';
    try {
      const res = await api('/api/v1/linkedin/run', {
        method: 'POST',
        body: JSON.stringify({ mode, maxPosts: 1 })
      });
      $('linkedin-feedback').textContent = JSON.stringify(res.summary);
      await loadAll();
    } catch (err) {
      $('linkedin-feedback').textContent = 'Error: ' + err.message;
    }
    return;
  }

  const copyBtn = e.target.closest('[data-li-copy]');
  if (copyBtn) {
    const slug = copyBtn.getAttribute('data-li-copy');
    const ta = document.querySelector('[data-li-text="' + CSS.escape(slug) + '"]');
    if (ta && navigator.clipboard) {
      await navigator.clipboard.writeText(ta.value);
      $('linkedin-feedback').textContent = 'Copied "' + slug + '" to clipboard — ready to paste into LinkedIn.';
    }
    return;
  }

  const saveBtn = e.target.closest('[data-li-save]');
  if (saveBtn) {
    const slug = saveBtn.getAttribute('data-li-save');
    const ta = document.querySelector('[data-li-text="' + CSS.escape(slug) + '"]');
    if (ta) {
      $('linkedin-feedback').textContent = 'Saving draft…';
      await api('/api/v1/linkedin/posts/' + encodeURIComponent(slug) + '/update', {
        method: 'POST',
        body: JSON.stringify({ commentary: ta.value })
      });
      $('linkedin-feedback').textContent = 'Saved edits to "' + slug + '".';
      await loadAll();
    }
    return;
  }

  const liStatusBtn = e.target.closest('[data-li-status]');
  if (liStatusBtn) {
    const slug = liStatusBtn.getAttribute('data-slug');
    const status = liStatusBtn.getAttribute('data-li-status');
    await api('/api/v1/linkedin/posts/' + encodeURIComponent(slug) + '/update', {
      method: 'POST',
      body: JSON.stringify({ status })
    });
    await loadAll();
    return;
  }

  const liPubBtn = e.target.closest('[data-li-publish]');
  if (liPubBtn) {
    const slug = liPubBtn.getAttribute('data-li-publish');
    $('linkedin-feedback').textContent = 'Publishing "' + slug + '" to LinkedIn…';
    try {
      const res = await api('/api/v1/linkedin/posts/' + encodeURIComponent(slug) + '/publish', {
        method: 'POST',
        body: JSON.stringify({ attachImage: false })
      });
      $('linkedin-feedback').textContent = 'Published: ' + (res.post?.linkedinPostUrl || res.post?.linkedinPostUrn || 'OK');
      await loadAll();
    } catch (err) {
      $('linkedin-feedback').textContent = 'Publish error: ' + err.message;
      await loadAll();
    }
    return;
  }

  const runBtn = e.target.closest('[data-run]');
  if (runBtn) {
    const mode = runBtn.getAttribute('data-run');
    $('run-output').textContent = 'Running ' + mode + '…';
    try {
      const res = await api('/api/v1/specialists/run', {
        method: 'POST',
        body: JSON.stringify({ mode, dryRun: mode === 'preview' })
      });
      $('run-output').textContent = JSON.stringify(res.summary, null, 2);
      await loadAll();
    } catch (err) {
      $('run-output').textContent = 'Error: ' + err.message;
    }
    return;
  }

  const statusBtn = e.target.closest('[data-news-status]');
  if (statusBtn) {
    const slug = statusBtn.getAttribute('data-slug');
    const status = statusBtn.getAttribute('data-news-status');
    await api('/api/v1/news/' + encodeURIComponent(slug) + '/status', {
      method: 'POST',
      body: JSON.stringify({ status })
    });
    await loadAll();
    return;
  }

  const verifyBtn = e.target.closest('[data-verify]');
  if (verifyBtn) {
    const slug = verifyBtn.getAttribute('data-verify');
    await api('/api/v1/articles/' + encodeURIComponent(slug) + '/verify', {
      method: 'POST',
      body: JSON.stringify({ verifiedBy: 'TACHOS Engineering (Operator Console)' })
    });
    await loadAll();
  }
});

if (TOKEN) {
  loadAll().catch(() => {
    sessionStorage.removeItem('tachos_admin_token');
    TOKEN = '';
  });
}
</script>
</body>
</html>`;
}
