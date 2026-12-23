import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createStore } from '../store.mjs';
import { createTachosKbServer } from '../server.mjs';
import {
  DEFAULT_LINKEDIN_ORG_ID,
  formatLinkedInCommentary,
  buildOrganizationPostPayload,
  publishOrganizationPost,
  summarizeTokenHealth,
  resolveLinkedInConfig
} from '../linkedin-client.mjs';
import {
  seedLaunchPack,
  selectNextLinkedInCandidate,
  runLinkedInPublisher,
  publishQueuedLinkedInPost
} from '../agents/linkedin-publisher.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..');

function readPngDimensions(filePath) {
  const buf = fs.readFileSync(filePath);
  assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', `${path.basename(filePath)} must be a valid PNG`);
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20)
  };
}

test('kb/linkedin-client.mjs escapes commentary safely, preserves URLs/hashtags, and formats /rest/posts payloads', async () => {
  const raw = 'Check (WA-03) [MPO-16] loss < 0.35 dB | See https://tachos.co.uk/cabling.html?foo_bar=1 #OpticalFibre #UKDataCentres';
  const escaped = formatLinkedInCommentary(raw);
  assert.match(escaped, /\\\(WA-03\\\)/);
  assert.match(escaped, /\\\[MPO-16\\\]/);
  assert.match(escaped, /https:\/\/tachos\.co\.uk\/cabling\.html\?foo_bar=1/);
  assert.match(escaped, /#OpticalFibre #UKDataCentres/);

  const payload = buildOrganizationPostPayload({
    orgId: DEFAULT_LINKEDIN_ORG_ID,
    commentary: raw,
    articleUrl: 'https://tachos.co.uk/cabling.html',
    articleTitle: 'Cabling & Patch Management'
  });
  assert.equal(payload.author, 'urn:li:organization:146598164');
  assert.equal(payload.lifecycleState, 'PUBLISHED');
  assert.equal(payload.visibility, 'PUBLIC');
  assert.equal(payload.content.article.source, 'https://tachos.co.uk/cabling.html');

  const captured = [];
  const mockFetch = async (url, init) => {
    captured.push({ url, init });
    return new Response('', {
      status: 201,
      headers: { 'x-restli-id': 'urn:li:share:7999999999999999999' }
    });
  };

  const result = await publishOrganizationPost({
    accessToken: 'li-secret-token-do-not-leak',
    orgId: '146598164',
    commentary: 'Test UK data-centre engineering update #DataCentres',
    articleUrl: 'https://tachos.co.uk/',
    apiVersion: '202611',
    fetchImpl: mockFetch
  });

  assert.equal(result.ok, true);
  assert.equal(result.postUrn, 'urn:li:share:7999999999999999999');
  assert.match(result.postUrl, /linkedin\.com\/feed\/update\/urn%3Ali%3Ashare%3A7999999999999999999/);
  assert.equal(captured[0].url, 'https://api.linkedin.com/rest/posts');
  assert.equal(captured[0].init.headers['linkedin-version'], '202611');
  assert.equal(captured[0].init.headers['x-restli-protocol-version'], '2.0.0');

  const cfg = resolveLinkedInConfig({ LINKEDIN_ORG_ID: '146598164', LINKEDIN_CLIENT_ID: 'cid', LINKEDIN_CLIENT_SECRET: 'csec' });
  const soon = summarizeTokenHealth(
    {
      accessToken: 'raw-secret',
      refreshToken: 'raw-refresh',
      expiresAt: new Date(Date.now() + 5 * 86_400_000).toISOString(),
      scope: 'w_organization_social'
    },
    cfg
  );
  assert.equal(soon.connected, true);
  assert.equal(soon.expiringSoon, true);
  assert.equal('accessToken' in soon, false);
  assert.equal('refreshToken' in soon, false);
});

test('LinkedIn Editorial Agent seeds 5 launch posts idempotently, respects draft-first & pause controls, and auto-refreshes expiring OAuth tokens', async () => {
  const store = createStore({ dbPath: ':memory:' });
  try {
    const firstSeed = seedLaunchPack(store);
    assert.equal(firstSeed.seeded.length, 5);
    const secondSeed = seedLaunchPack(store);
    assert.equal(secondSeed.seeded.length, 0);
    assert.equal(secondSeed.skipped.length, 5);

    // Seed a published news wire item so the drafter picks it up cleanly
    store.upsertNewsWireItem({
      slug: 'uk-slough-substation-expansion',
      category: 'news',
      title: 'Slough Data Centre Campus Secures 120MW Grid Upgrade',
      summary: 'New 132kV substation allocation unlocks additional data-centre capacity along the M4 corridor.',
      body: 'Key grid engineering milestone for UK colocation capacity.',
      sourceName: 'Data Center Dynamics',
      sourceUrl: 'https://example.com/slough-120mw',
      status: 'published'
    });

    // Respects paused control
    store.setBotControls({ autonomyMode: 'paused' });
    const pausedSummary = await runLinkedInPublisher({ store, mode: 'draft', env: {} });
    assert.equal(pausedSummary.skippedReason, 'autonomy_paused');
    assert.equal(pausedSummary.drafted.length, 0);

    // Drafts from News Wire when active, holds in draft queue because linkedinAutoPublish defaults to false
    store.setBotControls({ autonomyMode: 'autonomous', linkedinEnabled: true, linkedinAutoPublish: false });
    const autoDraftSummary = await runLinkedInPublisher({ store, mode: 'auto', maxPosts: 1, env: {} });
    assert.equal(autoDraftSummary.drafted.length, 1);
    assert.equal(autoDraftSummary.published.length, 0);

    // Store an almost-expired OAuth token (expires in 1 hour) with refresh token -> verify auto-refresh + publish
    const nearExpiryIso = new Date(Date.now() + 3600 * 1000).toISOString();
    store.saveLinkedInToken({
      orgId: '146598164',
      accessToken: 'stale-token',
      refreshToken: 'valid-refresh-token',
      scope: 'w_organization_social r_organization_social',
      expiresAt: nearExpiryIso
    });

    let refreshedCalled = false;
    let postedWithToken = '';
    const mockFetch = async (url, init) => {
      if (url.includes('/oauth/v2/accessToken')) {
        refreshedCalled = true;
        return new Response(
          JSON.stringify({
            access_token: 'fresh-refreshed-token',
            expires_in: 5184000,
            refresh_token: 'valid-refresh-token-2',
            scope: 'w_organization_social r_organization_social'
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      if (url === 'https://api.linkedin.com/rest/posts') {
        postedWithToken = init.headers.authorization;
        return new Response('', {
          status: 201,
          headers: { 'x-restli-id': 'urn:li:share:7111111111111111111' }
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    const pub = await publishQueuedLinkedInPost({
      store,
      slug: 'launch-pon-pol-briefing',
      env: {
        LINKEDIN_ORG_ID: '146598164',
        LINKEDIN_CLIENT_ID: 'test-client-id',
        LINKEDIN_CLIENT_SECRET: 'test-client-secret'
      },
      fetchImpl: mockFetch
    });

    assert.equal(refreshedCalled, true);
    assert.equal(postedWithToken, 'Bearer fresh-refreshed-token');
    assert.equal(pub.ok, true);
    assert.equal(pub.post.status, 'published');
    assert.equal(pub.post.linkedinPostUrn, 'urn:li:share:7111111111111111111');
    assert.equal(store.getLinkedInToken('146598164').accessToken, 'fresh-refreshed-token');
  } finally {
    store.close();
  }
});

test('LinkedIn HTTP API, OAuth 3-legged callback, Operator Console UI, and single-post publish work end-to-end', async (t) => {
  const adminToken = 'test-admin-secret-li';
  const env = {
    TACHOS_ADMIN_TOKEN: adminToken,
    TACHOS_PUBLIC_ORIGIN: 'https://ai.tachos.co.uk',
    LINKEDIN_ORG_ID: '146598164',
    LINKEDIN_CLIENT_ID: 'li-client-123',
    LINKEDIN_CLIENT_SECRET: 'li-secret-456',
    LINKEDIN_API_VERSION: '202611'
  };

  const mockFetch = async (url) => {
    if (url.includes('/oauth/v2/accessToken')) {
      return new Response(
        JSON.stringify({
          access_token: 'oauth-live-token-xyz',
          expires_in: 5184000,
          refresh_token: 'oauth-refresh-xyz',
          scope: 'w_organization_social r_organization_social'
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
    if (url === 'https://api.linkedin.com/rest/posts') {
      return new Response('', {
        status: 201,
        headers: { 'x-restli-id': 'urn:li:share:7222222222222222222' }
      });
    }
    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  const kb = createTachosKbServer({
    dbPath: ':memory:',
    basePath: '/kb',
    env,
    fetchImpl: mockFetch
  });

  await new Promise((resolve) => kb.server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise((resolve) => kb.server.close(resolve));
    kb.store.close();
  });

  const { port } = kb.server.address();
  const base = `http://127.0.0.1:${port}/kb`;
  const authHeaders = {
    authorization: `Bearer ${adminToken}`,
    'content-type': 'application/json'
  };

  // Unauthenticated access rejected
  const unauth = await fetch(`${base}/api/v1/linkedin/status`);
  assert.equal(unauth.status, 401);

  // Operator Console renders LinkedIn Editorial Queue UI
  const adminHtmlRes = await fetch(`${base}/admin`);
  const adminHtml = await adminHtmlRes.text();
  assert.equal(adminHtmlRes.status, 200);
  assert.match(adminHtml, /LinkedIn Company Page &amp; Editorial Queue/);
  assert.match(adminHtml, /Copy for LinkedIn/);

  // Generate OAuth authorization URL
  const authUrlRes = await fetch(`${base}/api/v1/linkedin/auth-url`, { method: 'POST', headers: authHeaders, body: '{}' });
  const authUrlData = await authUrlRes.json();
  assert.equal(authUrlRes.status, 200);
  const parsedAuth = new URL(authUrlData.authUrl);
  assert.equal(parsedAuth.searchParams.get('client_id'), 'li-client-123');
  assert.match(parsedAuth.searchParams.get('scope'), /w_organization_social/);
  const state = parsedAuth.searchParams.get('state');
  assert.ok(state && state.length >= 32);

  // Bad state rejected
  const badCb = await fetch(`${base}/api/v1/linkedin/callback?code=abc&state=forged-state`);
  assert.equal(badCb.status, 400);

  // Valid state completes OAuth exchange and stores token
  const okCb = await fetch(`${base}/api/v1/linkedin/callback?code=auth-code-999&state=${encodeURIComponent(state)}`);
  const okCbHtml = await okCb.text();
  assert.equal(okCb.status, 200);
  assert.match(okCbHtml, /LinkedIn Company Page connected/);
  assert.doesNotMatch(okCbHtml, /oauth-live-token-xyz/);

  // Replaying consumed state fails
  const replayCb = await fetch(`${base}/api/v1/linkedin/callback?code=auth-code-999&state=${encodeURIComponent(state)}`);
  assert.equal(replayCb.status, 400);

  // Status reflects connected without leaking secrets
  const statusRes = await fetch(`${base}/api/v1/linkedin/status`, { headers: authHeaders });
  const statusJson = await statusRes.json();
  assert.equal(statusRes.status, 200);
  assert.equal(statusJson.linkedin.connected, true);
  assert.equal(statusJson.linkedin.orgUrn, 'urn:li:organization:146598164');
  assert.doesNotMatch(JSON.stringify(statusJson), /oauth-live-token-xyz|li-secret-456/);

  // Seed launch posts, edit one, and publish via API
  const seedRes = await fetch(`${base}/api/v1/linkedin/run`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({ mode: 'seed' })
  });
  const seedJson = await seedRes.json();
  assert.equal(seedRes.status, 200);
  assert.equal(seedJson.summary.seeded.length, 5);

  const editRes = await fetch(`${base}/api/v1/linkedin/posts/launch-the-five-works/update`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({ status: 'approved' })
  });
  assert.equal(editRes.status, 200);

  const pubRes = await fetch(`${base}/api/v1/linkedin/posts/launch-the-five-works/publish`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({})
  });
  const pubJson = await pubRes.json();
  assert.equal(pubRes.status, 200);
  assert.equal(pubJson.post.status, 'published');
  assert.equal(pubJson.post.linkedinPostUrn, 'urn:li:share:7222222222222222222');
});

test('Site compliance page, LinkedIn cross-links, exact-pixel social PNGs, .cpanel.yml, and systemd timer are valid', () => {
  // Exact-pixel brand visual assets
  assert.deepEqual(readPngDimensions(path.join(REPO_ROOT, 'assets/social/tachos-linkedin-logo.png')), {
    width: 400,
    height: 400
  });
  assert.deepEqual(readPngDimensions(path.join(REPO_ROOT, 'assets/social/tachos-linkedin-banner.png')), {
    width: 1128,
    height: 191
  });
  assert.deepEqual(readPngDimensions(path.join(REPO_ROOT, 'assets/social/tachos-linkedin-card.png')), {
    width: 1200,
    height: 627
  });

  // Privacy policy required for LinkedIn Developer App review
  const privacyHtml = fs.readFileSync(path.join(REPO_ROOT, 'privacy.html'), 'utf8');
  assert.match(privacyHtml, /17459934/);
  assert.match(privacyHtml, /w_organization_social/);
  assert.match(privacyHtml, /https:\/\/www\.linkedin\.com\/company\/146598164\//);

  // Homepage OG image, JSON-LD sameAs, and footer links
  const indexHtml = fs.readFileSync(path.join(REPO_ROOT, 'index.html'), 'utf8');
  assert.match(indexHtml, /og:image.*tachos-linkedin-card\.png/);
  assert.match(indexHtml, /"sameAs":\["https:\/\/www\.linkedin\.com\/company\/146598164\/"\]/);
  assert.match(indexHtml, /href="privacy\.html"/);

  // Deploy allowlist & sitemap
  const cpanel = fs.readFileSync(path.join(REPO_ROOT, '.cpanel.yml'), 'utf8');
  assert.match(cpanel, /privacy\.html/);
  assert.match(cpanel, /assets\/social/);

  const sitemap = fs.readFileSync(path.join(REPO_ROOT, 'sitemap.xml'), 'utf8');
  assert.match(sitemap, /https:\/\/tachos\.co\.uk\/privacy\.html/);

  // Hardened systemd service & timer (daily 07:30 news pick -> daily 08:00 LinkedIn share)
  const svc = fs.readFileSync(path.join(REPO_ROOT, 'deploy/vps/systemd/tachos-linkedin.service'), 'utf8');
  const timer = fs.readFileSync(path.join(REPO_ROOT, 'deploy/vps/systemd/tachos-linkedin.timer'), 'utf8');
  const newsSvc = fs.readFileSync(path.join(REPO_ROOT, 'deploy/vps/systemd/tachos-news-wire.service'), 'utf8');
  const newsTimer = fs.readFileSync(path.join(REPO_ROOT, 'deploy/vps/systemd/tachos-news-wire.timer'), 'utf8');
  assert.match(svc, /ProtectSystem=strict/);
  assert.match(svc, /PrivateTmp=true/);
  assert.match(svc, /linkedin-publisher\.mjs/);
  assert.match(timer, /OnCalendar=\*-\*-\* 08:00:00/);
  assert.match(newsSvc, /--mode news --max-news 1/);
  assert.match(newsTimer, /OnCalendar=\*-\*-\* 07:30:00/);

  // Daily News Wire item is prioritised ahead of static briefings on disk
  const store = createStore({ dbPath: ':memory:' });
  try {
    store.upsertNewsWireItem({
      slug: 'daily-slough-buildout',
      category: 'news',
      title: 'Slough 120MW Data Centre Campus Breaks Ground',
      summary: 'New hyperscale build-out with dedicated 132kV substation.',
      body: 'Key build-out milestone for UK data centre capacity.',
      sourceName: 'Data Center Knowledge',
      sourceUrl: 'https://example.com/slough-120mw-buildout',
      status: 'published'
    });
    const next = selectNextLinkedInCandidate(store, { repoRoot: REPO_ROOT });
    assert.equal(next.sourceType, 'news_wire');
    assert.equal(next.sourceRef, 'news:daily-slough-buildout');
  } finally {
    store.close();
  }
});
