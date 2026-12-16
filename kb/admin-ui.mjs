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
  header{display:flex;align-items:center;justify-content:space-between;padding:16px 24px;border-bottom:1px solid var(--line);background:#08101c}
  h1{margin:0;font-size:18px;letter-spacing:.04em}
  h1 span{color:var(--teal)}
  main{max-width:1080px;margin:24px auto;padding:0 20px 60px;display:grid;gap:18px}
  .card{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:18px}
  .card h2{margin:0 0 12px;font-size:15px;color:var(--teal);text-transform:uppercase;letter-spacing:.06em}
  .row{display:flex;flex-wrap:wrap;gap:12px;align-items:center}
  .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px}
  input,select,textarea{background:#060c14;color:var(--text);border:1px solid var(--line);border-radius:6px;padding:8px 10px;font:inherit}
  textarea.li-editor{width:100%;min-height:140px;margin:8px 0;font:13px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;resize:vertical}
  button{background:var(--teal);color:#041118;border:0;border-radius:6px;padding:8px 14px;font-weight:700;cursor:pointer}
  button.ghost{background:transparent;color:var(--text);border:1px solid var(--line)}
  button.warn{background:var(--amber);color:#140d02}
  button.danger{background:var(--danger);color:#fff}
  button:disabled{opacity:.5;cursor:not-allowed}
  label.toggle{display:flex;align-items:center;gap:8px;padding:8px 10px;border:1px solid var(--line);border-radius:6px;background:#07101c}
  .metric{padding:12px;border:1px solid var(--line);border-radius:8px;background:#07101c}
  .metric .k{font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:.06em}
  .metric .v{font-size:20px;font-weight:700;margin-top:4px}
  .item{border-top:1px solid var(--line);padding:10px 0;display:flex;justify-content:space-between;gap:12px;align-items:flex-start}
  .item:first-child{border-top:0;padding-top:0}
  .li-card{border-top:1px solid var(--line);padding:14px 0}
  .li-card:first-child{border-top:0;padding-top:0}
  .muted{color:var(--muted);font-size:12px}
  .pill{display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:700;background:#12253a;color:var(--teal)}
  .pill.ok{background:#0f2e25;color:var(--ok)}
  .pill.warn{background:#332409;color:var(--amber)}
  .pill.err{background:#341313;color:var(--danger)}
  pre{background:#050a10;border:1px solid var(--line);border-radius:6px;padding:12px;overflow:auto;max-height:260px;font-size:12px}
  .hidden{display:none}
</style>
</head>
<body>
<header>
  <h1>TACHOS <span>〰</span> OPERATOR CONSOLE</h1>
  <div class="row">
    <a href="https://tachos.co.uk/" style="color:var(--muted);text-decoration:none">tachos.co.uk ↗</a>
    <a href="https://tachos.co.uk/forum/" style="color:var(--muted);text-decoration:none">Forum ↗</a>
    <a href="https://www.linkedin.com/company/146598164/" target="_blank" rel="noopener noreferrer" style="color:var(--muted);text-decoration:none">LinkedIn ↗</a>
    <button id="logout-btn" class="ghost hidden" type="button">Lock Console</button>
  </div>
</header>
<main>
  <section id="auth-card" class="card">
    <h2>Admin Authentication</h2>
    <p class="muted">Enter <code>TACHOS_ADMIN_TOKEN</code> to manage bot autonomy, monthly AI budget caps, LinkedIn publishing, draft queues, and manual runs.</p>
    <form id="auth-form" class="row">
      <input id="token-input" type="password" placeholder="TACHOS_ADMIN_TOKEN" style="min-width:280px" required>
      <button type="submit">Unlock Console</button>
    </form>
    <p id="auth-error" class="muted" style="color:var(--danger)"></p>
  </section>

  <div id="console-body" class="hidden" style="display:grid;gap:18px">
    <section class="card">
      <h2>Monthly AI Budget &amp; Health</h2>
      <div id="metrics-grid" class="grid"></div>
    </section>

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
          <input id="ctrl-cross-max" type="number" min="0" max="3" step="1" style="width:72px">
        </label>
      </div>
      <div class="grid" style="margin-bottom:14px">
        <label class="toggle"><input id="ctrl-news" type="checkbox"> Industry News Wire (Board f=11)</label>
        <label class="toggle"><input id="ctrl-dev" type="checkbox"> Technical Developments (Boards f=6–10)</label>
        <label class="toggle"><input id="ctrl-cross" type="checkbox"> Bounded Cross-Bot Peer Replies</label>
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
      <h2>LinkedIn Company Page &amp; Editorial Queue</h2>
      <div id="linkedin-status-bar" class="row" style="margin-bottom:12px"></div>
      <div class="row" style="margin-bottom:12px">
        <button data-li-run="seed" type="button">Seed 5 Launch Posts</button>
        <button data-li-run="draft" type="button">Draft Post from Briefings/Wire</button>
        <button data-li-run="publish" class="warn" type="button">Publish Approved via API</button>
        <button id="li-connect-btn" class="ghost" type="button">Connect LinkedIn OAuth</button>
        <button id="li-disconnect-btn" class="danger hidden" type="button">Disconnect</button>
      </div>
      <p id="linkedin-feedback" class="muted" style="margin:0 0 12px"></p>
      <div id="linkedin-posts-list">Loading…</div>
    </section>

    <section class="card">
      <h2>On-Demand Bot Runs</h2>
      <div class="row" style="margin-bottom:10px">
        <button data-run="news" type="button">Run Industry News Sweep</button>
        <button data-run="developments" type="button">Run Technical Briefings</button>
        <button data-run="answer" class="ghost" type="button">Answer Forum Questions</button>
        <button data-run="cross-reply" class="ghost" type="button">Run Peer Bot Replies</button>
        <button data-run="weekly-digest" class="warn" type="button">Compile Weekly Digest</button>
        <button data-run="preview" class="ghost" type="button">Dry-Run Preview</button>
      </div>
      <pre id="run-output">Ready.</pre>
    </section>

    <section class="card">
      <h2>News Wire Drafts &amp; Recent Items</h2>
      <div id="news-list">Loading…</div>
    </section>

    <section class="card">
      <h2>AI-Drafted KB Articles Pending Verification</h2>
      <div id="articles-list">Loading…</div>
    </section>
  </div>
</main>
<script>
const API = ${JSON.stringify(prefix)};
let TOKEN = sessionStorage.getItem('tachos_admin_token') || '';
const $ = (id) => document.getElementById(id);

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

function renderLinkedInSection(li, posts) {
  const info = li || {};
  const pillClass = info.connected ? (info.expiringSoon ? 'warn' : 'ok') : 'warn';
  const statusText = info.connected
    ? ('CONNECTED (' + info.source + (info.daysRemaining !== null ? ' · ' + info.daysRemaining + 'd left' : '') + ')')
    : (info.expired ? 'TOKEN EXPIRED — RE-CONNECT' : 'DRAFT-ONLY MODE (API NOT CONNECTED)');

  $('linkedin-status-bar').innerHTML =
    '<span class="pill ' + pillClass + '">' + esc(statusText) + '</span>' +
    '<span class="muted">Org: <code>' + esc(info.orgUrn || 'urn:li:organization:146598164') + '</code> · API v' + esc(info.apiVersion || '202611') + ' · Callback: <code>' + esc(info.redirectUri || '') + '</code></span>';

  $('li-disconnect-btn').classList.toggle('hidden', info.source !== 'oauth_store');

  const list = Array.isArray(posts) ? posts : [];
  $('linkedin-posts-list').innerHTML = list.length === 0
    ? '<p class="muted">No LinkedIn drafts yet. Click <strong>Seed 5 Launch Posts</strong> or <strong>Draft Post from Briefings/Wire</strong> above.</p>'
    : list.map((p) => {
        const pClass = p.status === 'published' ? 'ok' : p.status === 'failed' ? 'err' : p.status === 'approved' ? 'warn' : '';
        const isDone = p.status === 'published';
        return '<div class="li-card" data-li-card="' + esc(p.slug) + '">' +
          '<div class="row" style="justify-content:space-between">' +
            '<div><span class="pill ' + pClass + '">' + esc(p.status.toUpperCase()) + '</span> ' +
            '<span class="pill">' + esc(p.sourceType) + '</span> ' +
            '<strong>' + esc(p.title) + '</strong></div>' +
            '<span class="muted">' + esc((p.commentary || '').length) + ' / 3000 chars</span>' +
          '</div>' +
          (p.articleUrl ? '<div class="muted" style="margin-top:4px">Link: <a href="' + esc(p.articleUrl) + '" target="_blank" rel="noopener noreferrer" style="color:var(--teal)">' + esc(p.articleUrl) + '</a></div>' : '') +
          (p.errorMessage ? '<div class="muted" style="color:var(--danger);margin-top:4px">Last error: ' + esc(p.errorMessage) + '</div>' : '') +
          '<textarea class="li-editor" data-li-text="' + esc(p.slug) + '"' + (isDone ? ' readonly' : '') + '>' + esc(p.commentary) + '</textarea>' +
          '<div class="row">' +
            '<button type="button" class="ghost" data-li-copy="' + esc(p.slug) + '">Copy for LinkedIn</button>' +
            (!isDone ? '<button type="button" class="ghost" data-li-save="' + esc(p.slug) + '">Save Draft</button>' : '') +
            (!isDone && p.status !== 'approved' ? '<button type="button" class="warn" data-li-status="approved" data-slug="' + esc(p.slug) + '">Approve</button>' : '') +
            (!isDone ? '<button type="button" data-li-publish="' + esc(p.slug) + '">Publish via API</button>' : '') +
            (isDone && p.linkedinPostUrl ? '<a href="' + esc(p.linkedinPostUrl) + '" target="_blank" rel="noopener noreferrer" style="color:var(--ok)">View on LinkedIn ↗</a>' : '') +
            (!isDone && p.status !== 'discarded' ? '<button type="button" class="danger" data-li-status="discarded" data-slug="' + esc(p.slug) + '">Discard</button>' : '') +
          '</div>' +
        '</div>';
      }).join('');
}

async function loadAll() {
  const data = await api('/api/v1/admin/controls');
  $('auth-card').classList.add('hidden');
  $('console-body').classList.remove('hidden');
  $('logout-btn').classList.remove('hidden');

  const b = data.budget || {};
  const c = data.controls || {};
  $('metrics-grid').innerHTML = [
    { k: 'Autonomy Mode', v: String(c.autonomyMode || 'autonomous').toUpperCase() },
    { k: 'Month Spend (' + (b.monthKey || '') + ')', v: '£' + Number(b.spentGbp || 0).toFixed(2) + ' / £' + Number(b.capGbp || 25).toFixed(2) },
    { k: 'LLM Calls This Month', v: String(b.callCount || 0) },
    { k: 'Budget Guardrail', v: b.budgetExceeded ? 'PAUSED (CAP HIT)' : 'ACTIVE (£' + Number(b.remainingGbp || 0).toFixed(2) + ' left)' }
  ].map((m) => '<div class="metric"><div class="k">' + esc(m.k) + '</div><div class="v">' + esc(m.v) + '</div></div>').join('');

  $('ctrl-mode').value = c.autonomyMode || 'autonomous';
  $('ctrl-budget').value = c.monthlyBudgetGbp ?? 25;
  $('ctrl-cross-max').value = c.maxCrossRepliesPerTopic ?? 2;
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
    ? '<p class="muted">No news wire items yet. Trigger an Industry News Sweep above.</p>'
    : items.map((it) =>
        '<div class="item"><div><span class="pill">' + esc(it.category) + ' · ' + esc(it.status) + '</span> ' +
        '<strong>' + esc(it.title) + '</strong><div class="muted">' + esc(it.sourceName) + ' · ' + esc(it.publishedAt.slice(0, 16)) + '</div></div>' +
        '<div class="row">' +
          (it.status !== 'published' ? '<button type="button" data-news-status="published" data-slug="' + esc(it.slug) + '">Publish</button>' : '') +
          (it.status !== 'rejected' ? '<button type="button" class="danger" data-news-status="rejected" data-slug="' + esc(it.slug) + '">Hide</button>' : '') +
        '</div></div>'
      ).join('');

  const drafts = data.pendingArticles || [];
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
