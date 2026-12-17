// TACHOS LTD — Official LinkedIn Community Management & Posts API Client
// Zero-dependency Node 22 ESM client targeting Organization Page posts:
//   POST https://api.linkedin.com/rest/posts (author: urn:li:organization:<id>)
//   POST https://api.linkedin.com/rest/images?action=initializeUpload
//   OAuth 2.0 3-legged Authorization Code + Refresh Token lifecycle.
//
// Security invariant: never expose access tokens, refresh tokens, or client secrets
// in logs, serialized status responses, or error messages.

export const DEFAULT_LINKEDIN_ORG_ID = '146598164';
export const DEFAULT_LINKEDIN_API_VERSION = '202611';
export const DEFAULT_LINKEDIN_SCOPES = Object.freeze([
  'w_organization_social',
  'r_organization_social'
]);
export const MAX_LINKEDIN_COMMENTARY_CHARS = 3000;

const LINKEDIN_AUTH_BASE = 'https://www.linkedin.com/oauth/v2/authorization';
const LINKEDIN_TOKEN_URL = 'https://www.linkedin.com/oauth/v2/accessToken';
const LINKEDIN_REST_BASE = 'https://api.linkedin.com/rest';

export function normalizeOrganizationId(raw = '') {
  const cleaned = String(raw || '').trim();
  const match = cleaned.match(/^(?:urn:li:organization:)?(\d+)$/);
  return match ? match[1] : DEFAULT_LINKEDIN_ORG_ID;
}

export function formatOrganizationUrn(orgId = DEFAULT_LINKEDIN_ORG_ID) {
  return `urn:li:organization:${normalizeOrganizationId(orgId)}`;
}

export function resolveLinkedInConfig(env = process.env, { basePath = '/kb' } = {}) {
  const publicOrigin = String(env.TACHOS_PUBLIC_ORIGIN || 'https://ai.tachos.co.uk').replace(/\/+$/, '');
  const cleanBase = basePath ? `/${String(basePath).replace(/^\/+|\/+$/g, '')}` : '';
  const orgId = normalizeOrganizationId(env.LINKEDIN_ORG_ID || DEFAULT_LINKEDIN_ORG_ID);
  const clientId = String(env.LINKEDIN_CLIENT_ID || '').trim();
  const clientSecret = String(env.LINKEDIN_CLIENT_SECRET || '').trim();
  const redirectUri = String(
    env.LINKEDIN_REDIRECT_URI || `${publicOrigin}${cleanBase}/api/v1/linkedin/callback`
  ).trim();
  const apiVersion = /^\d{6}$/.test(String(env.LINKEDIN_API_VERSION || '').trim())
    ? String(env.LINKEDIN_API_VERSION).trim()
    : DEFAULT_LINKEDIN_API_VERSION;
  const scopesRaw = String(env.LINKEDIN_SCOPES || '').trim();
  const scopes = scopesRaw
    ? scopesRaw.split(/[\s,]+/).map((s) => s.trim()).filter(Boolean)
    : [...DEFAULT_LINKEDIN_SCOPES];

  const envAccessToken = String(env.LINKEDIN_ACCESS_TOKEN || '').trim();
  const envRefreshToken = String(env.LINKEDIN_REFRESH_TOKEN || '').trim();
  const envTokenExpiresAt = String(env.LINKEDIN_TOKEN_EXPIRES_AT || '').trim();

  return {
    orgId,
    orgUrn: formatOrganizationUrn(orgId),
    pageUrl: `https://www.linkedin.com/company/${orgId}/`,
    clientId,
    clientSecret,
    oauthConfigured: Boolean(clientId && clientSecret),
    redirectUri,
    apiVersion,
    scopes,
    envAccessToken,
    envRefreshToken,
    envTokenExpiresAt
  };
}

/**
 * Escapes LinkedIn Little Text Format reserved characters outside URLs so
 * POST /rest/posts does not reject legitimate engineering notation with HTTP 422.
 * Preserves #hashtags and raw https:// URLs intact.
 */
export function formatLinkedInCommentary(rawText = '', { maxChars = MAX_LINKEDIN_COMMENTARY_CHARS } = {}) {
  const normalized = String(rawText || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (!normalized) return '';

  const URL_RE = /(https?:\/\/[^\s<>"{}|\\^`[\]]+)/g;
  const parts = normalized.split(URL_RE);
  const escapedParts = parts.map((segment, index) => {
    // Odd indices are captured URLs — keep verbatim so links stay clickable.
    if (index % 2 === 1) return segment;
    return segment.replace(/([\\|{}@[\]()<>*_~])/g, '\\$1');
  });

  let out = escapedParts.join('');
  if (out.length > maxChars) {
    out = `${out.slice(0, Math.max(0, maxChars - 1)).trimEnd()}…`;
    // Avoid ending with a dangling escape backslash
    if (out.endsWith('\\…')) {
      out = `${out.slice(0, -2)}…`;
    }
  }
  return out;
}

export function buildLinkedInAuthUrl({
  clientId,
  redirectUri,
  state,
  scopes = DEFAULT_LINKEDIN_SCOPES
} = {}) {
  if (!clientId) throw new Error('LINKEDIN_CLIENT_ID is required to build the OAuth URL.');
  if (!redirectUri) throw new Error('LINKEDIN_REDIRECT_URI is required to build the OAuth URL.');
  if (!state) throw new Error('OAuth state parameter is required.');

  const url = new URL(LINKEDIN_AUTH_BASE);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', String(clientId));
  url.searchParams.set('redirect_uri', String(redirectUri));
  url.searchParams.set('state', String(state));
  url.searchParams.set('scope', (Array.isArray(scopes) ? scopes : DEFAULT_LINKEDIN_SCOPES).join(' '));
  return url.toString();
}

function normalizeTokenResponse(payload = {}, nowMs = Date.now()) {
  const accessToken = String(payload.access_token || '').trim();
  if (!accessToken) {
    throw new Error('LinkedIn token response did not include an access_token.');
  }
  const expiresIn = Math.max(60, Number(payload.expires_in) || 5184000); // default 60 days
  const expiresAt = new Date(nowMs + expiresIn * 1000).toISOString();
  const refreshToken = String(payload.refresh_token || '').trim();
  const refreshExpiresIn = Number(payload.refresh_token_expires_in) || 0;
  const refreshTokenExpiresAt = refreshExpiresIn > 0
    ? new Date(nowMs + refreshExpiresIn * 1000).toISOString()
    : '';
  const scope = String(payload.scope || '').trim();

  return {
    accessToken,
    expiresIn,
    expiresAt,
    refreshToken,
    refreshTokenExpiresAt,
    scope,
    obtainedAt: new Date(nowMs).toISOString()
  };
}

async function parseErrorDetail(res) {
  const text = await res.text().catch(() => '');
  if (!text) return `HTTP ${res.status}`;
  try {
    const parsed = JSON.parse(text);
    const msg = parsed.error_description || parsed.message || parsed.error || text;
    return `HTTP ${res.status}: ${String(msg).slice(0, 260)}`;
  } catch {
    return `HTTP ${res.status}: ${text.slice(0, 260)}`;
  }
}

export async function exchangeLinkedInCode({
  code,
  clientId,
  clientSecret,
  redirectUri,
  fetchImpl = globalThis.fetch,
  nowMs = Date.now()
} = {}) {
  if (!code || !clientId || !clientSecret || !redirectUri) {
    throw new Error('Missing required LinkedIn OAuth code exchange parameters.');
  }
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code: String(code),
    redirect_uri: String(redirectUri),
    client_id: String(clientId),
    client_secret: String(clientSecret)
  });

  const res = await fetchImpl(LINKEDIN_TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: body.toString()
  });

  if (!res.ok) {
    throw new Error(`LinkedIn OAuth exchange failed (${await parseErrorDetail(res)})`);
  }
  const data = await res.json();
  return normalizeTokenResponse(data, nowMs);
}

export async function refreshLinkedInToken({
  refreshToken,
  clientId,
  clientSecret,
  fetchImpl = globalThis.fetch,
  nowMs = Date.now()
} = {}) {
  if (!refreshToken || !clientId || !clientSecret) {
    throw new Error('Missing required LinkedIn OAuth refresh parameters.');
  }
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: String(refreshToken),
    client_id: String(clientId),
    client_secret: String(clientSecret)
  });

  const res = await fetchImpl(LINKEDIN_TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: body.toString()
  });

  if (!res.ok) {
    throw new Error(`LinkedIn token refresh failed (${await parseErrorDetail(res)})`);
  }
  const data = await res.json();
  return normalizeTokenResponse({ refresh_token: refreshToken, ...data }, nowMs);
}

export function summarizeTokenHealth(tokenRecord = null, config = resolveLinkedInConfig(), nowMs = Date.now()) {
  const hasStoredToken = Boolean(tokenRecord?.accessToken);
  const hasEnvToken = Boolean(config?.envAccessToken);
  const source = hasStoredToken ? 'oauth_store' : hasEnvToken ? 'env' : 'none';
  const expiresAt = hasStoredToken
    ? String(tokenRecord.expiresAt || '')
    : hasEnvToken
      ? String(config.envTokenExpiresAt || '')
      : '';

  let daysRemaining = null;
  let expired = false;
  let expiringSoon = false;

  if (expiresAt) {
    const expMs = Date.parse(expiresAt);
    if (Number.isFinite(expMs)) {
      const diffDays = (expMs - nowMs) / 86_400_000;
      daysRemaining = Math.floor(diffDays);
      expired = diffDays <= 0;
      expiringSoon = !expired && diffDays <= 10;
    }
  }

  return {
    connected: source !== 'none' && !expired,
    source,
    oauthConfigured: Boolean(config?.oauthConfigured),
    orgId: config?.orgId || DEFAULT_LINKEDIN_ORG_ID,
    orgUrn: config?.orgUrn || formatOrganizationUrn(DEFAULT_LINKEDIN_ORG_ID),
    pageUrl: config?.pageUrl || `https://www.linkedin.com/company/${DEFAULT_LINKEDIN_ORG_ID}/`,
    apiVersion: config?.apiVersion || DEFAULT_LINKEDIN_API_VERSION,
    redirectUri: config?.redirectUri || '',
    scope: hasStoredToken ? String(tokenRecord.scope || '') : (config?.scopes || []).join(' '),
    expiresAt,
    daysRemaining,
    expiringSoon,
    expired,
    hasRefreshToken: Boolean(tokenRecord?.refreshToken || config?.envRefreshToken),
    updatedAt: String(tokenRecord?.updatedAt || '')
  };
}

export function buildOrganizationPostPayload({
  orgId = DEFAULT_LINKEDIN_ORG_ID,
  commentary = '',
  articleUrl = '',
  articleTitle = '',
  articleDescription = '',
  imageUrn = '',
  visibility = 'PUBLIC',
  escapeCommentary = true
} = {}) {
  const text = escapeCommentary
    ? formatLinkedInCommentary(commentary)
    : String(commentary || '').trim().slice(0, MAX_LINKEDIN_COMMENTARY_CHARS);

  if (!text) {
    throw new Error('LinkedIn post commentary cannot be empty.');
  }

  const payload = {
    author: formatOrganizationUrn(orgId),
    commentary: text,
    visibility: visibility === 'CONNECTIONS' ? 'CONNECTIONS' : 'PUBLIC',
    distribution: {
      feedDistribution: 'MAIN_FEED',
      targetEntities: [],
      thirdPartyDistributionChannels: []
    },
    lifecycleState: 'PUBLISHED',
    isReshareDisabledByAuthor: false
  };

  if (imageUrn) {
    payload.content = {
      media: {
        id: String(imageUrn).trim(),
        title: String(articleTitle || 'TACHOS LTD').trim().slice(0, 200)
      }
    };
  } else if (articleUrl && /^https?:\/\//i.test(String(articleUrl).trim())) {
    payload.content = {
      article: {
        source: String(articleUrl).trim(),
        title: String(articleTitle || 'TACHOS LTD — UK Data Centre Engineering').trim().slice(0, 200),
        description: String(articleDescription || '').trim().slice(0, 400)
      }
    };
  }

  return payload;
}

export async function uploadLinkedInImage({
  accessToken,
  orgId = DEFAULT_LINKEDIN_ORG_ID,
  imageBuffer,
  mimeType = 'image/png',
  apiVersion = DEFAULT_LINKEDIN_API_VERSION,
  fetchImpl = globalThis.fetch
} = {}) {
  if (!accessToken) throw new Error('LinkedIn access token is required to upload an image.');
  if (!imageBuffer || imageBuffer.length === 0) throw new Error('Image buffer is empty.');

  const initRes = await fetchImpl(`${LINKEDIN_REST_BASE}/images?action=initializeUpload`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${accessToken}`,
      'linkedin-version': apiVersion,
      'x-restli-protocol-version': '2.0.0',
      'content-type': 'application/json'
    },
    body: JSON.stringify({
      initializeUploadRequest: {
        owner: formatOrganizationUrn(orgId)
      }
    })
  });

  if (!initRes.ok) {
    throw new Error(`LinkedIn image initializeUpload failed (${await parseErrorDetail(initRes)})`);
  }

  const initData = await initRes.json();
  const uploadUrl = initData?.value?.uploadUrl;
  const imageUrn = initData?.value?.image;
  if (!uploadUrl || !imageUrn) {
    throw new Error('LinkedIn image initializeUpload response missing uploadUrl or image URN.');
  }

  const putRes = await fetchImpl(uploadUrl, {
    method: 'PUT',
    headers: {
      authorization: `Bearer ${accessToken}`,
      'content-type': mimeType
    },
    body: imageBuffer
  });

  if (!putRes.ok) {
    throw new Error(`LinkedIn image binary upload failed (${await parseErrorDetail(putRes)})`);
  }

  return { imageUrn };
}

export async function publishOrganizationPost({
  accessToken,
  orgId = DEFAULT_LINKEDIN_ORG_ID,
  commentary,
  articleUrl = '',
  articleTitle = '',
  articleDescription = '',
  imageUrn = '',
  visibility = 'PUBLIC',
  apiVersion = DEFAULT_LINKEDIN_API_VERSION,
  dryRun = false,
  fetchImpl = globalThis.fetch
} = {}) {
  const payload = buildOrganizationPostPayload({
    orgId,
    commentary,
    articleUrl,
    articleTitle,
    articleDescription,
    imageUrn,
    visibility
  });

  if (dryRun) {
    return {
      ok: true,
      dryRun: true,
      postUrn: '',
      postUrl: '',
      apiVersion,
      payload
    };
  }

  if (!accessToken) {
    throw new Error(
      'LinkedIn is not connected yet. Connect via Community Management API OAuth in the Operator Console or configure LINKEDIN_ACCESS_TOKEN.'
    );
  }

  const res = await fetchImpl(`${LINKEDIN_REST_BASE}/posts`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${accessToken}`,
      'linkedin-version': apiVersion,
      'x-restli-protocol-version': '2.0.0',
      'content-type': 'application/json'
    },
    body: JSON.stringify(payload)
  });

  if (!res.ok) {
    throw new Error(`LinkedIn Posts API publish failed (${await parseErrorDetail(res)})`);
  }

  const headerId = res.headers?.get?.('x-restli-id') || res.headers?.get?.('X-RestLi-Id') || '';
  let postUrn = String(headerId).trim();
  if (!postUrn) {
    const bodyData = await res.json().catch(() => ({}));
    postUrn = String(bodyData?.id || '').trim();
  }
  const postUrl = postUrn
    ? `https://www.linkedin.com/feed/update/${encodeURIComponent(postUrn)}/`
    : `https://www.linkedin.com/company/${normalizeOrganizationId(orgId)}/posts/`;

  return {
    ok: true,
    dryRun: false,
    postUrn,
    postUrl,
    apiVersion,
    payload
  };
}
