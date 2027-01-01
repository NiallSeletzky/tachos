import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createStore, WORK_AREAS, WORK_AREA_MAP, WORKING_BASIS_NOTICE } from './store.mjs';
import { answerQuestion, getProviderInfo } from './llm.mjs';
import { createForumBridge } from './phpbb-bridge.mjs';
import { createMcpHandler, MCP_RESOURCES, MCP_SERVER_INFO, MCP_TOOLS } from './mcp.mjs';
import { isAllowedTechnicalFile, classifyDocumentWorkArea, chunkText, sha256Hex } from './ingest/extractors.mjs';
import { syncGoogleDrive, syncLocalFolder } from './ingest/gdrive-sync.mjs';
import { researchWeb, getWebResearchCapabilities } from './research/web-researcher.mjs';
import {
  SPECIALIST_ROSTER,
  getSpecialist,
  listSpecialists,
  routeQuestionToSpecialist,
  askSpecialist,
  formatSpecialistForumPost
} from './agents/specialists.mjs';
import { runSpecialistFleet, resolveSpecialistCredentials } from './agents/specialist-fleet.mjs';
import { NEWS_WIRE_SPECIALIST } from './agents/newsroom.mjs';
import { PUBLIC_REFERENCE_FOLDER_IDS } from './agents/roundtable.mjs';
import { renderOperatorConsoleHtml } from './admin-ui.mjs';
import {
  resolveLinkedInConfig,
  buildLinkedInAuthUrl,
  exchangeLinkedInCode,
  summarizeTokenHealth
} from './linkedin-client.mjs';
import {
  runLinkedInPublisher,
  publishQueuedLinkedInPost
} from './agents/linkedin-publisher.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MAX_BODY_BYTES = 64 * 1024;
const MAX_INGEST_BODY_BYTES = 5 * 1024 * 1024;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const STATIC_MIME_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8'
});

function normalizeBasePath(raw) {
  if (raw === '' || raw === '/') return '';
  const cleaned = `/${String(raw || '/kb').replace(/^\/+|\/+$/g, '')}`;
  return cleaned === '/' ? '' : cleaned;
}

function stripBasePath(pathname, basePath) {
  if (!basePath) return pathname || '/';
  if (pathname === basePath || pathname === `${basePath}/`) return '/';
  if (pathname.startsWith(`${basePath}/`)) {
    return pathname.slice(basePath.length);
  }
  return pathname || '/';
}

function createRateLimiter({ windowMs = 3_600_000, max = 20 } = {}) {
  const buckets = new Map();

  function check(key) {
    const now = Date.now();
    if (buckets.size > 5000) {
      for (const [k, entry] of buckets.entries()) {
        if (now >= entry.resetAt) buckets.delete(k);
      }
    }
    let entry = buckets.get(key);
    if (!entry || now >= entry.resetAt) {
      entry = { count: 0, resetAt: now + windowMs };
      buckets.set(key, entry);
    }
    if (entry.count >= max) {
      const retryAfterSeconds = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      return { allowed: false, remaining: 0, retryAfterSeconds };
    }
    entry.count += 1;
    return { allowed: true, remaining: Math.max(0, max - entry.count), retryAfterSeconds: 0 };
  }

  return { check };
}

function getClientIp(req) {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || '127.0.0.1';
}

function timingSafeTokenEquals(provided, expected) {
  if (!provided || !expected) return false;
  const a = crypto.createHash('sha256').update(String(provided)).digest();
  const b = crypto.createHash('sha256').update(String(expected)).digest();
  return crypto.timingSafeEqual(a, b);
}

function readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let settled = false;

    req.on('data', (chunk) => {
      if (settled) return;
      total += chunk.length;
      if (total > maxBytes) {
        settled = true;
        const err = new Error('Request payload too large.');
        err.statusCode = 413;
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        const err = new Error('Malformed JSON request body.');
        err.statusCode = 400;
        reject(err);
      }
    });

    req.on('error', () => {
      if (settled) return;
      settled = true;
      const err = new Error('Failed to read request body.');
      err.statusCode = 400;
      reject(err);
    });
  });
}

function countStrongLocalHits(question, articles = [], documents = []) {
  const tokens = String(question || '').toLowerCase().match(/[a-z0-9]{3,}/g) ?? [];
  const uniqueTokens = [...new Set(tokens)];
  let hits = 0;

  for (const article of articles) {
    const hay = [
      article.title,
      article.summary,
      ...(Array.isArray(article.standards) ? article.standards : []),
      ...(Array.isArray(article.checklist) ? article.checklist : [])
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    const matched = uniqueTokens.filter((t) => hay.includes(t)).length;
    if (matched >= 2 || (uniqueTokens.length <= 2 && matched >= 1)) {
      hits += 1;
    }
  }

  for (const doc of documents) {
    if (Number(doc?.score ?? 0) >= 2) {
      hits += 1;
    }
  }

  return hits;
}

function toPublicDocumentSummary(doc) {
  return {
    id: doc.id,
    title: doc.title,
    folderName: doc.folderName,
    workArea: doc.workArea,
    workAreaLabel: doc.workAreaLabel,
    source: doc.source,
    chunkCount: doc.chunkCount,
    modifiedTime: doc.modifiedTime,
    indexedAt: doc.indexedAt,
    rawExcerpt: doc.rawExcerpt
  };
}

export function buildLlmsTxt({
  publicOrigin = 'https://tachos.co.uk',
  basePath = '/kb',
  articles = [],
  newsItems = [],
  documentCount = 0
} = {}) {
  const origin = String(publicOrigin).replace(/\/+$/, '');
  const prefix = `${origin}${normalizeBasePath(basePath)}`;
  const verified = articles.filter((a) => a.status === 'engineer_verified');
  const drafted = articles.filter((a) => a.status === 'ai_drafted');
  const publishedNews = (Array.isArray(newsItems) ? newsItems : []).slice(0, 10);

  const lines = [
    '# TACHOS LTD — Technical Knowledge Base & Community',
    '',
    '> UK B2B data-centre and network infrastructure engineering reference grounded in the TACHOS Five Works methodology.',
    '> Company: TACHOS LTD (Company no. 17459934) · Contact: info@tachos.co.uk · Web: https://tachos.co.uk/',
    '',
    '## Working Basis & Honesty Notice',
    WORKING_BASIS_NOTICE,
    '',
    '## Five Works Reference Pages',
    ...WORK_AREAS.map((a) => `- ${a.label}: ${a.sourceUrl} — ${a.lead}`),
    '',
    '## HTTP API Endpoints',
    `- Service status: GET ${prefix}/api/v1/status`,
    `- Industry News & Technical Wire: GET ${prefix}/api/v1/news?category=all|news|technical|digest&limit=20`,
    `- Industry News RSS Feed: GET ${prefix}/api/v1/news/rss.xml`,
    `- Weekly UK & EU Executive Digests: GET ${prefix}/api/v1/digests`,
    `- List/search KB guides: GET ${prefix}/api/v1/articles?workArea=&status=&q=&limit=`,
    `- Read single KB guide: GET ${prefix}/api/v1/articles/:slug`,
    `- Ask citation-backed assistant: POST ${prefix}/api/v1/ask`,
    `- Deep technical research (KB + Forum + Live Web): POST ${prefix}/api/v1/research`,
    `- List technical specialist AI agents: GET ${prefix}/api/v1/specialists`,
    `- Query a specialist AI agent directly (or "auto"): POST ${prefix}/api/v1/specialists/:id/ask`,
    `- Browse technical forum boards: GET ${prefix}/api/v1/forum/boards`,
    `- Browse technical forum topics: GET ${prefix}/api/v1/forum/topics?boardId=&limit=`,
    `- Post a technical question to an authorised AI board: POST ${prefix}/api/v1/forum/topics`,
    `- Read forum topic posts: GET ${prefix}/api/v1/forum/topics/:topicId`,
    `- Submit site survey / project inquiry: POST ${prefix}/api/v1/inquiries`,
    `- Private Technical Document Library (TACHOS Engineer auth required): GET ${prefix}/api/v1/documents`,
    '',
    '## Technical Specialist AI Agents',
    ...SPECIALIST_ROSTER.map((s) => `- ${s.username} (${s.id}): ${s.title} — POST ${prefix}/api/v1/specialists/${s.id}/ask`),
    '',
    `## Remote MCP Server (Streamable HTTP — ${MCP_SERVER_INFO.name} v${MCP_SERVER_INFO.version})`,
    `- Endpoint: ${prefix}/mcp (supports POST, GET, DELETE)`,
    '- Read-only Tools:',
    ...MCP_TOOLS.map((t) => `  - ${t.name}: ${t.description}`),
    '- Resources:',
    ...MCP_RESOURCES.map((r) => `  - ${r.uri}: ${r.description}`),
    '',
    '## Private Technical Document Library',
    '- Internal TACHOS engineering manuals and Google Drive notes require Private Engineer authentication (signed session cookie or Bearer token).',
    ...(documentCount > 0 ? [`- Indexed private documents visible to authenticated session: ${documentCount}`] : []),
    '',
    `## Engineer-Verified Guides (${verified.length})`,
    ...verified.map((a) => `- [${a.slug}] ${a.title} (${a.workAreaLabel}) — ${prefix}/api/v1/articles/${a.slug}`),
    '',
    `## AI-Drafted Technical Checklists — Pending Engineer Verification (${drafted.length})`,
    ...drafted.map((a) => `- [${a.slug}] ${a.title} (${a.workAreaLabel}) — ${prefix}/api/v1/articles/${a.slug}`),
    ...(publishedNews.length > 0
      ? [
          '',
          `## Latest Industry News & Technical Briefings (${publishedNews.length})`,
          ...publishedNews.map(
            (n) => `- [${n.category}] ${n.title} (${n.sourceName || 'TACHOS Wire'}) — ${n.forumUrl || n.sourceUrl || `${prefix}/api/v1/news/${n.slug}`}`
          )
        ]
      : []),
    ''
  ];

  return lines.join('\n');
}

function escapeXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildNewsRssXml({
  publicOrigin = 'https://tachos.co.uk',
  basePath = '/kb',
  items = []
} = {}) {
  const origin = String(publicOrigin).replace(/\/+$/, '');
  const prefix = `${origin}${normalizeBasePath(basePath)}`;
  const rssItems = (Array.isArray(items) ? items : []).slice(0, 30).map((it) => {
    const link = it.forumUrl || it.sourceUrl || `${prefix}/api/v1/news/${encodeURIComponent(it.slug)}`;
    const pubDate = new Date(it.publishedAt || it.createdAt || Date.now()).toUTCString();
    return [
      '    <item>',
      `      <title>${escapeXml(it.title)}</title>`,
      `      <link>${escapeXml(link)}</link>`,
      `      <guid isPermaLink="false">${escapeXml(it.slug)}</guid>`,
      `      <category>${escapeXml(it.category || 'news')}</category>`,
      `      <pubDate>${escapeXml(pubDate)}</pubDate>`,
      `      <description>${escapeXml(it.summary || '')}</description>`,
      '    </item>'
    ].join('\n');
  });

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0">',
    '  <channel>',
    '    <title>TACHOS Industry News &amp; Data Centre Wire</title>',
    `    <link>${escapeXml(origin)}/</link>`,
    '    <description>Live data-centre, telecoms, fibre, and AI infrastructure briefings curated by TACHOS LTD.</description>',
    '    <language>en-gb</language>',
    ...rssItems,
    '  </channel>',
    '</rss>'
  ].join('\n');
}

export function createTachosKbServer(options = {}) {
  const env = options.env ?? process.env;
  const basePath = normalizeBasePath(options.basePath ?? env.TACHOS_BASE_PATH ?? '/kb');
  const publicOrigin = options.publicOrigin ?? env.TACHOS_PUBLIC_ORIGIN ?? 'https://tachos.co.uk';
  const corsOrigin = options.corsOrigin ?? env.TACHOS_CORS_ORIGIN ?? '*';
  const adminToken = options.adminToken ?? env.TACHOS_ADMIN_TOKEN ?? '';
  const apiKeys = String(options.apiKeys ?? env.TACHOS_API_KEYS ?? '')
    .split(/[\s,;]+/)
    .map((k) => k.trim())
    .filter(Boolean);
  const inquiryWebhookUrl = options.inquiryWebhookUrl ?? env.TACHOS_INQUIRY_WEBHOOK_URL ?? '';
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const publicDir = options.publicDir ?? path.join(__dirname, 'public');

  const ownsStore = !options.store;
  const store = options.store ?? createStore({ dbPath: options.dbPath ?? env.TACHOS_DB_PATH });
  const engineerToken = String(options.engineerToken ?? env.TACHOS_ENGINEER_TOKEN ?? adminToken ?? '').trim();

  const forumBridge = options.forumBridge ?? createForumBridge({
    store,
    forumBaseUrl: options.forumBaseUrl ?? options.forumUrl ?? env.TACHOS_FORUM_URL ?? 'https://tachos.co.uk/forum',
    aiBoardId: options.aiBoardId ?? env.TACHOS_AI_BOARD_ID ?? '',
    aiBoardIds: options.aiBoardIds ?? env.TACHOS_AI_BOARD_IDS ?? '',
    botUsername: options.botUsername ?? env.TACHOS_PHPBB_BOT_USER ?? '',
    botPassword: options.botPassword ?? env.TACHOS_PHPBB_BOT_PASS ?? '',
    cacheTtlMs: options.forumCacheTtlMs ?? 60_000,
    liveEnabled: options.liveEnabled,
    forumClientFactory: options.forumClientFactory,
    fetchImpl
  });

  const rateWindowMs = options.rateLimitWindowMs ?? 3_600_000;
  const askLimiter = createRateLimiter({
    windowMs: rateWindowMs,
    max: options.askRateLimitMax ?? (Number(env.TACHOS_ASK_RATE_LIMIT) || 20)
  });
  const apiKeyAskLimiter = createRateLimiter({
    windowMs: rateWindowMs,
    max: options.apiKeyRateLimitMax ?? (Number(env.TACHOS_API_KEY_RATE_LIMIT) || 120)
  });
  const inquiryLimiter = createRateLimiter({
    windowMs: rateWindowMs,
    max: options.inquiryRateLimitMax ?? (Number(env.TACHOS_INQUIRY_RATE_LIMIT) || 8)
  });
  const replyLimiter = createRateLimiter({
    windowMs: rateWindowMs,
    max: options.replyRateLimitMax ?? (Number(env.TACHOS_REPLY_RATE_LIMIT) || 10)
  });
  const engineerLoginLimiter = createRateLimiter({
    windowMs: options.engineerLoginWindowMs ?? 900_000,
    max: options.engineerLoginRateLimitMax ?? 5
  });

  const ENGINEER_COOKIE_NAME = 'tachos_engineer_session';
  const ENGINEER_SESSION_TTL_SEC = 30 * 24 * 60 * 60; // 30 days

  const allowedCorsOrigins = String(corsOrigin || '*')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  const isWildcardCors = allowedCorsOrigins.length === 0 || allowedCorsOrigins.includes('*');

  const staticSecurityHeaders = {
    'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
    'access-control-allow-headers': 'Content-Type, Authorization, X-API-Key, Accept, Mcp-Session-Id',
    'access-control-expose-headers': 'Mcp-Session-Id',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'x-frame-options': 'SAMEORIGIN'
  };

  const responseCorsMap = new WeakMap();

  function resolveCorsHeaders(req) {
    if (isWildcardCors) {
      return {
        'access-control-allow-origin': '*',
        ...staticSecurityHeaders
      };
    }
    const reqOrigin = String(req?.headers?.origin || '').trim().replace(/\/+$/, '');
    const matchedOrigin = allowedCorsOrigins.includes(reqOrigin) ? reqOrigin : allowedCorsOrigins[0];
    return {
      'access-control-allow-origin': matchedOrigin,
      'access-control-allow-credentials': 'true',
      vary: 'Origin',
      ...staticSecurityHeaders
    };
  }

  function getResponseHeaders(res) {
    return responseCorsMap.get(res) || resolveCorsHeaders(null);
  }

  function sendJson(res, statusCode, payload, extraHeaders = {}) {
    const body = JSON.stringify(payload);
    res.writeHead(statusCode, {
      ...getResponseHeaders(res),
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...extraHeaders
    });
    res.end(body);
  }

  function sendText(res, statusCode, text, contentType = 'text/plain; charset=utf-8', extraHeaders = {}) {
    res.writeHead(statusCode, {
      ...getResponseHeaders(res),
      'content-type': contentType,
      ...extraHeaders
    });
    res.end(text);
  }

  function parseCookies(req) {
    const header = String(req.headers.cookie || '');
    const map = {};
    if (!header) return map;
    for (const part of header.split(';')) {
      const idx = part.indexOf('=');
      if (idx <= 0) continue;
      const key = part.slice(0, idx).trim();
      const val = part.slice(idx + 1).trim();
      if (key) map[key] = val;
    }
    return map;
  }

  function deriveSessionSecret() {
    if (!engineerToken) return null;
    return crypto.createHmac('sha256', engineerToken).update('tachos-engineer-session-v1').digest();
  }

  function signEngineerSessionToken(nowSec = Math.floor(Date.now() / 1000)) {
    const key = deriveSessionSecret();
    if (!key) return '';
    const payload = Buffer.from(
      JSON.stringify({ v: 1, exp: nowSec + ENGINEER_SESSION_TTL_SEC }),
      'utf8'
    ).toString('base64url');
    const sig = crypto.createHmac('sha256', key).update(payload).digest('base64url');
    return `${payload}.${sig}`;
  }

  function verifyEngineerSessionToken(rawToken, nowSec = Math.floor(Date.now() / 1000)) {
    const key = deriveSessionSecret();
    if (!key || typeof rawToken !== 'string') return false;
    const dot = rawToken.indexOf('.');
    if (dot <= 0) return false;
    const payload = rawToken.slice(0, dot);
    const sig = rawToken.slice(dot + 1);
    if (!payload || !sig) return false;
    const expected = crypto.createHmac('sha256', key).update(payload).digest('base64url');
    if (!timingSafeTokenEquals(sig, expected)) return false;
    try {
      const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
      return Boolean(parsed && parsed.v === 1 && Number(parsed.exp) > nowSec);
    } catch {
      return false;
    }
  }

  function shouldUseSecureCookie(req) {
    const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
    if (proto === 'https') return true;
    const host = String(req.headers.host || '').toLowerCase();
    if (host.startsWith('127.0.0.1') || host.startsWith('localhost')) return false;
    return String(publicOrigin).toLowerCase().startsWith('https://');
  }

  function buildEngineerCookieHeader(req, value, maxAgeSec) {
    const parts = [
      `${ENGINEER_COOKIE_NAME}=${value}`,
      'Path=/',
      `Max-Age=${maxAgeSec}`,
      'HttpOnly',
      'SameSite=Strict'
    ];
    if (shouldUseSecureCookie(req)) parts.push('Secure');
    return parts.join('; ');
  }

  function isValidEngineerSecret(candidate) {
    const clean = typeof candidate === 'string' ? candidate.trim() : '';
    if (!clean) return false;
    if (engineerToken && timingSafeTokenEquals(clean, engineerToken)) return true;
    if (adminToken && timingSafeTokenEquals(clean, adminToken)) return true;
    return false;
  }

  function isEngineerAuthenticated(req) {
    if (!engineerToken && !adminToken) return false;
    const authHeader = String(req.headers.authorization || '');
    const bearer = authHeader.match(/^Bearer\s+(.+)$/i);
    if (bearer && isValidEngineerSecret(bearer[1])) {
      return true;
    }
    const cookies = parseCookies(req);
    if (cookies[ENGINEER_COOKIE_NAME] && verifyEngineerSessionToken(cookies[ENGINEER_COOKIE_NAME])) {
      return true;
    }
    return false;
  }

  function resolveApiKeyAuth(req) {
    const rawHeaderKey = String(req.headers['x-api-key'] || '').trim();
    const authHeader = String(req.headers.authorization || '');
    const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
    const provided = rawHeaderKey || (bearerMatch ? bearerMatch[1].trim() : '');
    if (!provided) return { authenticated: false, keyId: null, isAdmin: false };
    if (adminToken && timingSafeTokenEquals(provided, adminToken)) {
      return { authenticated: true, keyId: 'admin', isAdmin: true };
    }
    for (let i = 0; i < apiKeys.length; i += 1) {
      if (timingSafeTokenEquals(provided, apiKeys[i])) {
        return { authenticated: true, keyId: `key_${i + 1}`, isAdmin: false };
      }
    }
    return { authenticated: false, keyId: null, isAdmin: false, invalidProvided: Boolean(rawHeaderKey) };
  }

  function checkAskRateLimit(req) {
    const keyAuth = resolveApiKeyAuth(req);
    if (keyAuth.authenticated) {
      return { ...apiKeyAskLimiter.check(`api:${keyAuth.keyId}`), apiAuthenticated: true };
    }
    return { ...askLimiter.check(getClientIp(req)), apiAuthenticated: false };
  }

  function requireAdminAuth(req, res) {
    if (!adminToken) {
      sendJson(res, 503, {
        error: 'admin_not_configured',
        message: 'Admin token is not configured on this server.'
      });
      return false;
    }
    const authHeader = String(req.headers.authorization || '');
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match || !timingSafeTokenEquals(match[1].trim(), adminToken)) {
      sendJson(res, 401, {
        error: 'unauthorized',
        message: 'Valid Bearer authorization token required.'
      });
      return false;
    }
    return true;
  }

  function getLlmsTxt() {
    const articles = store.listArticles({});
    const newsItems = typeof store.listNewsWireItems === 'function'
      ? store.listNewsWireItems({ status: 'published', limit: 10 })
      : [];
    // Never advertise private Engineer Google Drive document counts in public /llms.txt
    return buildLlmsTxt({
      publicOrigin,
      basePath,
      articles,
      newsItems,
      documentCount: 0
    });
  }

  const handleMcp = createMcpHandler({
    store,
    forumBridge,
    getLlmsTxt,
    basePath,
    env,
    fetchImpl
  });

  const linkedinOAuthStates = new Map();
  function escapeHtmlSafe(raw = '') {
    return String(raw || '').replace(/[&<>"']/g, (ch) => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
    ));
  }
  function createLinkedInOAuthState() {
    const now = Date.now();
    for (const [k, exp] of linkedinOAuthStates.entries()) {
      if (now >= exp) linkedinOAuthStates.delete(k);
    }
    if (linkedinOAuthStates.size > 50) {
      const oldest = linkedinOAuthStates.keys().next().value;
      if (oldest) linkedinOAuthStates.delete(oldest);
    }
    const state = crypto.randomBytes(24).toString('hex');
    linkedinOAuthStates.set(state, now + 10 * 60_000);
    return state;
  }
  function consumeLinkedInOAuthState(state) {
    if (!state || typeof state !== 'string') return false;
    const exp = linkedinOAuthStates.get(state);
    linkedinOAuthStates.delete(state);
    return Boolean(exp && Date.now() < exp);
  }
  function getLinkedInStatus() {
    const cfg = resolveLinkedInConfig(env, { basePath });
    const storedToken = store.getLinkedInToken(cfg.orgId);
    const health = summarizeTokenHealth(storedToken, cfg);
    const posts = store.listLinkedInPosts({ status: 'all', limit: 100 });
    const counts = { total: posts.length, draft: 0, approved: 0, published: 0, failed: 0, discarded: 0 };
    for (const p of posts) {
      if (Object.prototype.hasOwnProperty.call(counts, p.status)) counts[p.status] += 1;
    }
    return { ...health, queueCounts: counts };
  }

  function tryServeStatic(routePath, res) {
    if (!fs.existsSync(publicDir)) return false;
    const rel = routePath === '/' ? 'index.html' : routePath.replace(/^\/+/, '');
    const ext = path.extname(rel).toLowerCase();
    if (!STATIC_MIME_TYPES[ext]) return false;

    const resolvedPublic = path.resolve(publicDir);
    const candidate = path.resolve(resolvedPublic, rel);
    if (!candidate.startsWith(`${resolvedPublic}${path.sep}`)) return false;

    try {
      const stat = fs.statSync(candidate);
      if (!stat.isFile()) return false;
      const content = fs.readFileSync(candidate);
      res.writeHead(200, {
        ...getResponseHeaders(res),
        'content-type': STATIC_MIME_TYPES[ext],
        'cache-control': ext === '.html' ? 'no-cache' : 'public, max-age=300'
      });
      res.end(content);
      return true;
    } catch {
      return false;
    }
  }

  async function handleRequest(req, res) {
    const corsHeaders = resolveCorsHeaders(req);
    responseCorsMap.set(res, corsHeaders);
    try {
      if (req.method === 'OPTIONS') {
        res.writeHead(204, corsHeaders);
        res.end();
        return;
      }

      const parsedUrl = new URL(req.url || '/', 'http://localhost');
      const routePath = stripBasePath(parsedUrl.pathname, basePath);
      const isEngineer = isEngineerAuthenticated(req);

      // 10. GET /llms.txt
      if (req.method === 'GET' && routePath === '/llms.txt') {
        sendText(res, 200, getLlmsTxt(), 'text/plain; charset=utf-8', { 'cache-control': 'public, max-age=300' });
        return;
      }

      // 9. POST/GET/DELETE /mcp
      if (routePath === '/mcp') {
        await handleMcp(req, res, { readJsonBody, sendJson, corsHeaders, isEngineer });
        return;
      }

      // 0. Private Engineer Mode session endpoints
      if (req.method === 'GET' && routePath === '/api/v1/engineer/session') {
        sendJson(res, 200, {
          authenticated: isEngineer,
          configured: Boolean(engineerToken || adminToken)
        });
        return;
      }

      if (req.method === 'POST' && routePath === '/api/v1/engineer/login') {
        if (!engineerToken && !adminToken) {
          sendJson(res, 503, {
            error: 'engineer_auth_not_configured',
            message: 'Engineer token is not configured on this server.'
          });
          return;
        }
        const ip = getClientIp(req);
        const rate = engineerLoginLimiter.check(ip);
        if (!rate.allowed) {
          sendJson(
            res,
            429,
            {
              error: 'rate_limited',
              retryAfterSeconds: rate.retryAfterSeconds,
              message: 'Too many sign-in attempts. Please try again later.'
            },
            { 'retry-after': String(rate.retryAfterSeconds) }
          );
          return;
        }
        const body = await readJsonBody(req);
        const supplied = typeof body.token === 'string'
          ? body.token
          : (typeof body.passcode === 'string' ? body.passcode : '');
        if (!isValidEngineerSecret(supplied)) {
          sendJson(res, 401, {
            error: 'invalid_credentials',
            message: 'Invalid engineer passcode.'
          });
          return;
        }
        const sessionToken = signEngineerSessionToken();
        sendJson(
          res,
          200,
          {
            authenticated: true,
            engineerMode: true,
            stats: store.getStats()
          },
          { 'set-cookie': buildEngineerCookieHeader(req, sessionToken, ENGINEER_SESSION_TTL_SEC) }
        );
        return;
      }

      if (req.method === 'POST' && routePath === '/api/v1/engineer/logout') {
        sendJson(
          res,
          200,
          { authenticated: false, engineerMode: false },
          { 'set-cookie': buildEngineerCookieHeader(req, '', 0) }
        );
        return;
      }

      // 1. GET /api/v1/status
      if (req.method === 'GET' && routePath === '/api/v1/status') {
        const rawStats = store.getStats();
        const stats = isEngineer
          ? rawStats
          : { ...rawStats, documents: 0, documentChunks: 0 };
        sendJson(res, 200, {
          status: 'ok',
          service: 'TACHOS Technical Knowledge Base',
          engineerMode: isEngineer,
          engineerAuthConfigured: Boolean(engineerToken || adminToken),
          provider: getProviderInfo(env),
          webResearch: getWebResearchCapabilities(env),
          specialists: listSpecialists(store.getSpecialistStats()),
          forum: {
            url: forumBridge.forumBaseUrl,
            aiBoardId: forumBridge.aiBoardId,
            aiBoardIds: forumBridge.aiBoardIds,
            canCreateTopic: forumBridge.canPostToBoard()
          },
          stats
        });
        return;
      }

      // 1b. GET /api/v1/specialists (Public specialist roster + live activity stats)
      if (req.method === 'GET' && routePath === '/api/v1/specialists') {
        const statsMap = store.getSpecialistStats();
        const specialists = listSpecialists(statsMap);
        const recentActivity = store.listSpecialistActivity({ limit: 15 });
        sendJson(res, 200, {
          count: specialists.length,
          specialists,
          recentActivity
        });
        return;
      }

      // 1c. POST /api/v1/specialists/run (Admin Bearer — trigger specialist fleet cycle)
      if (req.method === 'POST' && routePath === '/api/v1/specialists/run') {
        if (!requireAdminAuth(req, res)) return;
        const body = await readJsonBody(req);
        const mode = typeof body.mode === 'string' && body.mode.trim() ? body.mode.trim().toLowerCase() : 'auto';
        const allowedModes = new Set(['auto', 'answer', 'developments', 'roundtable', 'news', 'cross-reply', 'weekly-digest', 'preview']);
        if (!allowedModes.has(mode)) {
          sendJson(res, 400, {
            error: 'invalid_mode',
            message: 'Field "mode" must be one of: auto, answer, developments, roundtable, news, cross-reply, weekly-digest, preview.'
          });
          return;
        }
        const summary = await runSpecialistFleet({
          store,
          forumBridge,
          env,
          fetchImpl,
          mode,
          dryRun: Boolean(body.dryRun || mode === 'preview'),
          specialistIds: body.specialistIds ?? body.specialists ?? null,
          maxAnswers: body.maxAnswers,
          maxDevelopments: body.maxDevelopments,
          maxRoundtables: body.maxRoundtables,
          maxNews: body.maxNews,
          roundupMaxStories: body.roundupMaxStories,
          newsRoundupMode: body.newsRoundupMode,
          preferLibrary: body.preferLibrary,
          maxCrossReplies: body.maxCrossReplies,
          draftKb: body.draftKb,
          webSearch: body.webSearch
        });
        sendJson(res, 200, { ok: true, summary });
        return;
      }

      // 1e. GET /admin (Operator Console HTML — token entered interactively in browser)
      if (req.method === 'GET' && (routePath === '/admin' || routePath === '/admin/')) {
        sendText(res, 200, renderOperatorConsoleHtml({ basePath }), 'text/html; charset=utf-8', {
          'cache-control': 'no-store'
        });
        return;
      }

      // 1f. GET/POST /api/v1/admin/controls (Admin Bearer — autonomy toggles, budget ledger, draft queue)
      if (req.method === 'GET' && routePath === '/api/v1/admin/controls') {
        if (!requireAdminAuth(req, res)) return;
        const rawStats = store.getStats();
        sendJson(res, 200, {
          controls: store.getBotControls(),
          budget: store.getMonthlyAiSpend(),
          libraryStats: {
            documents: rawStats.documents,
            documentChunks: rawStats.documentChunks
          },
          newsItems: store.listNewsWireItems({ status: 'all', limit: 30 }),
          pendingArticles: store.listArticles({ status: 'ai_drafted', limit: 30 }),
          linkedinStatus: getLinkedInStatus(),
          linkedinPosts: store.listLinkedInPosts({ status: 'all', limit: 30 })
        });
        return;
      }

      if (req.method === 'POST' && routePath === '/api/v1/admin/controls') {
        if (!requireAdminAuth(req, res)) return;
        const body = await readJsonBody(req);
        const controls = store.setBotControls(body);
        sendJson(res, 200, {
          ok: true,
          controls,
          budget: store.getMonthlyAiSpend()
        });
        return;
      }

      if (req.method === 'POST' && routePath === '/api/v1/admin/articles/hygiene') {
        if (!requireAdminAuth(req, res)) return;
        const body = await readJsonBody(req);
        const report = store.runArticleHygiene({ dryRun: Boolean(body.dryRun) });
        sendJson(res, 200, { ok: true, ...report });
        return;
      }

      // 1f-ii. LinkedIn Community Management API OAuth & Editorial Publishing Queue
      if (req.method === 'GET' && routePath === '/api/v1/linkedin/status') {
        if (!requireAdminAuth(req, res)) return;
        sendJson(res, 200, { ok: true, linkedin: getLinkedInStatus() });
        return;
      }

      if (req.method === 'POST' && routePath === '/api/v1/linkedin/auth-url') {
        if (!requireAdminAuth(req, res)) return;
        const cfg = resolveLinkedInConfig(env, { basePath });
        if (!cfg.oauthConfigured) {
          sendJson(res, 400, {
            error: 'linkedin_oauth_not_configured',
            message:
              'Set LINKEDIN_CLIENT_ID and LINKEDIN_CLIENT_SECRET in /srv/ai/env/tachos-kb.env after creating the TACHOS LinkedIn Developer App.',
            redirectUri: cfg.redirectUri,
            scopes: cfg.scopes
          });
          return;
        }
        const state = createLinkedInOAuthState();
        const authUrl = buildLinkedInAuthUrl({
          clientId: cfg.clientId,
          redirectUri: cfg.redirectUri,
          state,
          scopes: cfg.scopes
        });
        sendJson(res, 200, {
          ok: true,
          authUrl,
          redirectUri: cfg.redirectUri,
          scopes: cfg.scopes,
          stateExpiresInSec: 600
        });
        return;
      }

      if (req.method === 'GET' && routePath === '/api/v1/linkedin/callback') {
        const cfg = resolveLinkedInConfig(env, { basePath });
        const adminUrl = `${basePath || ''}/admin`;
        const errCode = parsedUrl.searchParams.get('error');
        const errDesc = parsedUrl.searchParams.get('error_description') || '';
        const state = parsedUrl.searchParams.get('state') || '';
        const code = parsedUrl.searchParams.get('code') || '';

        const renderCallbackHtml = ({ ok, heading, detail }) => `<!doctype html>
<html lang="en-GB"><head><meta charset="utf-8"><meta name="robots" content="noindex,nofollow"><title>TACHOS LinkedIn OAuth</title>
<style>body{margin:0;background:#060c14;color:#e6eef8;font:15px/1.6 system-ui,sans-serif;display:grid;place-items:center;min-height:100vh}
.box{max-width:520px;background:#0b1523;border:1px solid #1a2d44;border-radius:12px;padding:28px}
h1{margin:0 0 10px;font-size:19px;color:${ok ? '#34d399' : '#e55353'}}a{color:#22c7b8}</style></head>
<body><div class="box"><h1>${escapeHtmlSafe(heading)}</h1><p>${escapeHtmlSafe(detail)}</p>
<p><a href="${escapeHtmlSafe(adminUrl)}">← Return to TACHOS Operator Console</a></p></div></body></html>`;

        if (errCode) {
          sendText(
            res,
            400,
            renderCallbackHtml({
              ok: false,
              heading: 'LinkedIn authorisation declined',
              detail: `${errCode}${errDesc ? `: ${errDesc}` : ''}`
            }),
            'text/html; charset=utf-8',
            { 'cache-control': 'no-store' }
          );
          return;
        }

        if (!consumeLinkedInOAuthState(state)) {
          sendText(
            res,
            400,
            renderCallbackHtml({
              ok: false,
              heading: 'Invalid or expired OAuth state',
              detail: 'Start the LinkedIn connection flow again from the TACHOS Operator Console.'
            }),
            'text/html; charset=utf-8',
            { 'cache-control': 'no-store' }
          );
          return;
        }

        if (!code || !cfg.oauthConfigured) {
          sendText(
            res,
            400,
            renderCallbackHtml({
              ok: false,
              heading: 'Missing authorisation code or client config',
              detail: 'Verify LINKEDIN_CLIENT_ID and LINKEDIN_CLIENT_SECRET are configured on the server.'
            }),
            'text/html; charset=utf-8',
            { 'cache-control': 'no-store' }
          );
          return;
        }

        try {
          const token = await exchangeLinkedInCode({
            code,
            clientId: cfg.clientId,
            clientSecret: cfg.clientSecret,
            redirectUri: cfg.redirectUri,
            fetchImpl
          });
          store.saveLinkedInToken({
            orgId: cfg.orgId,
            ...token
          });
          sendText(
            res,
            200,
            renderCallbackHtml({
              ok: true,
              heading: 'LinkedIn Company Page connected',
              detail: `Authorised ${cfg.orgUrn} until ${token.expiresAt.slice(0, 10)}. You can now publish directly from the Operator Console.`
            }),
            'text/html; charset=utf-8',
            { 'cache-control': 'no-store' }
          );
        } catch (err) {
          sendText(
            res,
            502,
            renderCallbackHtml({
              ok: false,
              heading: 'LinkedIn token exchange failed',
              detail: String(err.message || err)
            }),
            'text/html; charset=utf-8',
            { 'cache-control': 'no-store' }
          );
        }
        return;
      }

      if (req.method === 'POST' && routePath === '/api/v1/linkedin/disconnect') {
        if (!requireAdminAuth(req, res)) return;
        const cfg = resolveLinkedInConfig(env, { basePath });
        const removed = store.deleteLinkedInToken(cfg.orgId);
        sendJson(res, 200, { ok: true, removed, linkedin: getLinkedInStatus() });
        return;
      }

      if (req.method === 'GET' && routePath === '/api/v1/linkedin/posts') {
        if (!requireAdminAuth(req, res)) return;
        const status = parsedUrl.searchParams.get('status') || 'all';
        const limit = parsedUrl.searchParams.get('limit') || 30;
        const posts = store.listLinkedInPosts({ status, limit });
        sendJson(res, 200, { ok: true, count: posts.length, linkedin: getLinkedInStatus(), posts });
        return;
      }

      if (req.method === 'POST' && routePath === '/api/v1/linkedin/posts') {
        if (!requireAdminAuth(req, res)) return;
        const body = await readJsonBody(req);
        if (!body.title || !body.commentary) {
          sendJson(res, 400, { error: 'missing_fields', message: 'Both title and commentary are required.' });
          return;
        }
        const post = store.upsertLinkedInPost({
          slug: body.slug,
          sourceType: body.sourceType || 'manual',
          sourceRef: body.sourceRef || '',
          title: body.title,
          commentary: body.commentary,
          articleUrl: body.articleUrl || '',
          articleTitle: body.articleTitle || '',
          articleDescription: body.articleDescription || '',
          imagePath: body.imagePath || '',
          hashtags: Array.isArray(body.hashtags) ? body.hashtags : [],
          status: ['draft', 'approved'].includes(body.status) ? body.status : 'draft'
        });
        sendJson(res, 201, { ok: true, post });
        return;
      }

      if (req.method === 'POST' && routePath === '/api/v1/linkedin/run') {
        if (!requireAdminAuth(req, res)) return;
        const body = await readJsonBody(req);
        const mode = typeof body.mode === 'string' && body.mode.trim() ? body.mode.trim().toLowerCase() : 'draft';
        if (!new Set(['seed', 'draft', 'publish', 'auto']).has(mode)) {
          sendJson(res, 400, {
            error: 'invalid_mode',
            message: 'Field "mode" must be one of: seed, draft, publish, auto.'
          });
          return;
        }
        const summary = await runLinkedInPublisher({
          store,
          env,
          fetchImpl,
          mode,
          maxPosts: body.maxPosts,
          dryRun: Boolean(body.dryRun),
          basePath
        });
        sendJson(res, 200, { ok: true, summary, linkedin: getLinkedInStatus() });
        return;
      }

      const liUpdateMatch = routePath.match(/^\/api\/v1\/linkedin\/posts\/([^/]+)\/update$/);
      if (req.method === 'POST' && liUpdateMatch) {
        if (!requireAdminAuth(req, res)) return;
        const slug = decodeURIComponent(liUpdateMatch[1]);
        const body = await readJsonBody(req);
        const allowedPatch = {};
        if (typeof body.title === 'string') allowedPatch.title = body.title;
        if (typeof body.commentary === 'string') allowedPatch.commentary = body.commentary;
        if (typeof body.articleUrl === 'string') allowedPatch.articleUrl = body.articleUrl;
        if (typeof body.articleTitle === 'string') allowedPatch.articleTitle = body.articleTitle;
        if (typeof body.articleDescription === 'string') allowedPatch.articleDescription = body.articleDescription;
        if (['draft', 'approved', 'discarded'].includes(body.status)) allowedPatch.status = body.status;
        const updated = store.updateLinkedInPost(slug, allowedPatch);
        if (!updated) {
          sendJson(res, 404, { error: 'not_found', message: `LinkedIn post "${slug}" not found.` });
          return;
        }
        sendJson(res, 200, { ok: true, post: updated });
        return;
      }

      const liPublishMatch = routePath.match(/^\/api\/v1\/linkedin\/posts\/([^/]+)\/publish$/);
      if (req.method === 'POST' && liPublishMatch) {
        if (!requireAdminAuth(req, res)) return;
        const slug = decodeURIComponent(liPublishMatch[1]);
        const body = await readJsonBody(req);
        try {
          const outcome = await publishQueuedLinkedInPost({
            store,
            slug,
            env,
            fetchImpl,
            dryRun: Boolean(body.dryRun),
            attachImage: Boolean(body.attachImage),
            basePath
          });
          sendJson(res, 200, outcome);
        } catch (err) {
          sendJson(res, err.statusCode || 502, {
            error: 'linkedin_publish_failed',
            message: String(err.message || err)
          });
        }
        return;
      }

      // 1g. Public Industry News & Technical Wire endpoints (+ RSS feed & Weekly Digests)
      if (req.method === 'GET' && routePath === '/api/v1/news/rss.xml') {
        const items = store.listNewsWireItems({ status: 'published', limit: 30 });
        sendText(res, 200, buildNewsRssXml({ publicOrigin, basePath, items }), 'application/rss+xml; charset=utf-8', {
          'cache-control': 'public, max-age=300'
        });
        return;
      }

      if (req.method === 'GET' && routePath === '/api/v1/news') {
        const category = parsedUrl.searchParams.get('category') || 'all';
        const limit = parsedUrl.searchParams.get('limit') || 20;
        const items = store.listNewsWireItems({ category, status: 'published', limit });
        sendJson(res, 200, {
          count: items.length,
          category,
          rssUrl: `${basePath}/api/v1/news/rss.xml`,
          items
        });
        return;
      }

      if (req.method === 'GET' && routePath === '/api/v1/digests') {
        const limit = parsedUrl.searchParams.get('limit') || 10;
        const digests = store.listNewsWireItems({ category: 'digest', status: 'published', limit });
        sendJson(res, 200, {
          count: digests.length,
          digests
        });
        return;
      }

      const newsStatusMatch = routePath.match(/^\/api\/v1\/news\/([^/]+)\/status$/);
      if (req.method === 'POST' && newsStatusMatch) {
        if (!requireAdminAuth(req, res)) return;
        const slug = decodeURIComponent(newsStatusMatch[1]);
        const body = await readJsonBody(req);
        const updated = store.updateNewsWireStatus(slug, body.status);
        if (!updated) {
          sendJson(res, 404, { error: 'not_found', message: 'News wire item not found or invalid status.' });
          return;
        }
        sendJson(res, 200, { ok: true, item: updated });
        return;
      }

      const newsDetailMatch = routePath.match(/^\/api\/v1\/news\/([^/]+)$/);
      if (req.method === 'GET' && newsDetailMatch) {
        const slug = decodeURIComponent(newsDetailMatch[1]);
        const item = store.getNewsWireItemBySlug(slug);
        if (!item || item.status !== 'published') {
          sendJson(res, 404, { error: 'not_found', message: 'News item not found.' });
          return;
        }
        sendJson(res, 200, { item });
        return;
      }

      // 1d. POST /api/v1/specialists/:id/ask (Query a specific specialist AI agent or "auto")
      const specialistAskMatch = routePath.match(/^\/api\/v1\/specialists\/([^/]+)\/ask$/);
      if (req.method === 'POST' && specialistAskMatch) {
        const rate = checkAskRateLimit(req);
        if (!rate.allowed) {
          sendJson(
            res,
            429,
            {
              error: 'rate_limited',
              retryAfterSeconds: rate.retryAfterSeconds,
              message: 'Too many specialist queries from this address. Please try again shortly.'
            },
            { 'retry-after': String(rate.retryAfterSeconds) }
          );
          return;
        }

        const rawSpecId = decodeURIComponent(specialistAskMatch[1]).trim();
        const explicitSpecialist = rawSpecId.toLowerCase() === 'auto' ? null : getSpecialist(rawSpecId);
        if (rawSpecId.toLowerCase() !== 'auto' && !explicitSpecialist) {
          sendJson(res, 404, {
            error: 'specialist_not_found',
            message: `Unknown specialist "${rawSpecId}". Valid IDs: ${SPECIALIST_ROSTER.map((s) => s.id).join(', ')}, or auto.`
          });
          return;
        }

        const body = await readJsonBody(req);
        const question = typeof body.question === 'string' ? body.question.trim() : '';
        if (question.length < 5 || question.length > 600) {
          sendJson(res, 400, {
            error: 'invalid_question',
            message: 'Field "question" is required and must be between 5 and 600 characters.'
          });
          return;
        }

        const workArea = typeof body.workArea === 'string' ? body.workArea.trim() : '';
        const deepResearch = body.deepResearch !== false;
        const webSearch = body.webSearch !== false;
        const includePrivateDocuments = Boolean(isEngineer && body.postToForum !== true);

        const result = await askSpecialist({
          specialist: explicitSpecialist,
          specialistId: rawSpecId,
          question,
          workArea,
          store,
          env,
          fetchImpl,
          deepResearch,
          webSearch,
          includePrivateDocuments,
          basePath,
          recordActivity: true
        });

        let forumPublication = null;
        if (body.postToForum === true && forumBridge.canPostToBoard(body.boardId || forumBridge.aiBoardId)) {
          const postRate = replyLimiter.check(getClientIp(req));
          if (postRate.allowed) {
            try {
              const targetSpecialist = getSpecialist(result.specialist?.id) || explicitSpecialist || SPECIALIST_ROSTER[0];
              const creds = resolveSpecialistCredentials(targetSpecialist, env);
              const subject = String(body.subject || `[${targetSpecialist.shortName}] ${question.slice(0, 88)}`).trim().slice(0, 120);
              const formatted = formatSpecialistForumPost({
                specialist: targetSpecialist,
                kind: 'answer',
                answer: result.answer,
                citations: result.citations,
                quoteAuthor: typeof body.authorName === 'string' && body.authorName.trim() ? body.authorName.trim() : 'API Query',
                quoteExcerpt: question
              });
              const created = await forumBridge.createTopic({
                boardId: body.boardId || forumBridge.aiBoardId,
                subject,
                message: formatted,
                botUsername: creds.botUsername,
                botPassword: creds.botPassword
              });
              store.recordSpecialistActivity({
                specialistId: targetSpecialist.id,
                actionType: 'answer',
                boardId: created.boardId,
                topicId: created.topicId,
                postId: created.post?.id || '',
                subject,
                summary: result.answer.slice(0, 320),
                provider: result.provider || '',
                model: result.model || ''
              });
              forumPublication = {
                posted: true,
                boardId: created.boardId,
                topicId: created.topicId,
                url: created.topic?.url || null
              };
            } catch (err) {
              forumPublication = { posted: false, error: err.message };
            }
          }
        }

        sendJson(res, 200, {
          ...result,
          engineerMode: isEngineer,
          apiAuthenticated: rate.apiAuthenticated,
          forumPublication
        });
        return;
      }

      // 2. GET /api/v1/articles
      if (req.method === 'GET' && routePath === '/api/v1/articles') {
        const workArea = parsedUrl.searchParams.get('workArea') || undefined;
        const status = parsedUrl.searchParams.get('status') || undefined;
        const q = parsedUrl.searchParams.get('q') || undefined;
        const limit = parsedUrl.searchParams.get('limit') || undefined;
        const articles = store.listArticles({ workArea, status, q, limit });
        sendJson(res, 200, { articles });
        return;
      }

      // 4. POST /api/v1/articles/:slug/verify
      const verifyMatch = routePath.match(/^\/api\/v1\/articles\/([^/]+)\/verify$/);
      if (req.method === 'POST' && verifyMatch) {
        if (!requireAdminAuth(req, res)) return;
        const slug = decodeURIComponent(verifyMatch[1]);
        const body = await readJsonBody(req);
        try {
          const updated = store.verifyArticle(slug, {
            verifiedBy: body.verifiedBy,
            status: body.status || 'engineer_verified',
            notes: body.notes
          });
          if (!updated) {
            sendJson(res, 404, { error: 'not_found', message: 'Article not found.' });
            return;
          }
          sendJson(res, 200, { article: updated });
        } catch (err) {
          sendJson(res, err.statusCode || 400, { error: 'invalid_request', message: err.message });
        }
        return;
      }

      // 3. GET /api/v1/articles/:slug
      const articleMatch = routePath.match(/^\/api\/v1\/articles\/([^/]+)$/);
      if (req.method === 'GET' && articleMatch) {
        const slug = decodeURIComponent(articleMatch[1]);
        const article = store.getArticleBySlug(slug);
        if (!article) {
          sendJson(res, 404, { error: 'not_found', message: 'Article not found.' });
          return;
        }
        sendJson(res, 200, { article });
        return;
      }

      // 5. POST /api/v1/ask
      if (req.method === 'POST' && routePath === '/api/v1/ask') {
        const rate = checkAskRateLimit(req);
        if (!rate.allowed) {
          sendJson(
            res,
            429,
            {
              error: 'rate_limited',
              retryAfterSeconds: rate.retryAfterSeconds,
              message: 'Too many assistant queries from this address. Please try again shortly.'
            },
            { 'retry-after': String(rate.retryAfterSeconds) }
          );
          return;
        }

        const body = await readJsonBody(req);
        const question = typeof body.question === 'string' ? body.question.trim() : '';
        if (question.length < 5 || question.length > 600) {
          sendJson(res, 400, {
            error: 'invalid_question',
            message: 'Field "question" is required and must be between 5 and 600 characters.'
          });
          return;
        }
        const workArea = typeof body.workArea === 'string' ? body.workArea.trim() : '';
        const reqSpecialist = typeof body.specialist === 'string' ? body.specialist.trim() : '';
        const routedSpec = reqSpecialist
          ? routeQuestionToSpecialist(question, { workArea, preferredSpecialist: reqSpecialist })
          : null;
        const chosenSpecialist = routedSpec ? routedSpec.specialist : null;
        const effectiveWorkArea = workArea || chosenSpecialist?.workArea || '';

        const reqMode = typeof body.mode === 'string' ? body.mode.trim().toLowerCase() : '';
        const deepResearch = Boolean(body.deepResearch) || reqMode === 'deep';
        const webSearchParam = deepResearch
          ? true
          : (typeof body.webSearch === 'boolean' ? body.webSearch : undefined);

        const { articles, documents, forumPosts } = store.searchKnowledge({
          question,
          workArea: effectiveWorkArea,
          articleLimit: 4,
          documentLimit: isEngineer ? (deepResearch ? 6 : 4) : 0,
          postLimit: 3
        });

        const strongLocalHits = countStrongLocalHits(question, articles, documents);
        const autoWebEnabled = env.TACHOS_AUTO_WEB_SEARCH !== '0';
        const shouldRunWeb =
          webSearchParam === true ||
          deepResearch === true ||
          (webSearchParam !== false && autoWebEnabled && strongLocalHits < 2);

        let webSources = [];
        let aiWebBrief = '';
        let webProvidersUsed = [];
        let webSearchUsed = false;

        if (shouldRunWeb) {
          try {
            const research = await researchWeb({
              question,
              workArea: effectiveWorkArea,
              maxResults: deepResearch ? 8 : 5,
              env,
              fetchImpl,
              store
            });
            webSources = Array.isArray(research?.webSources) ? research.webSources : [];
            aiWebBrief = typeof research?.aiWebBrief === 'string' ? research.aiWebBrief : '';
            webProvidersUsed = Array.isArray(research?.providersUsed) ? research.providersUsed : [];
            webSearchUsed = true;
          } catch {
            // Degrade gracefully to local KB + Technical Library + Forum synthesis
          }
        }

        const result = await answerQuestion({
          question,
          workArea: effectiveWorkArea,
          specialist: chosenSpecialist,
          articles,
          documents,
          forumPosts,
          webSources,
          aiWebBrief,
          deepResearch,
          basePath,
          env,
          fetchImpl
        });

        if (chosenSpecialist) {
          store.recordSpecialistActivity({
            specialistId: chosenSpecialist.id,
            actionType: 'api_query',
            subject: question.slice(0, 180),
            summary: String(result.answer || '').slice(0, 320),
            provider: result.provider || '',
            model: result.model || ''
          });
        }

        const providersUsed = [...new Set([
          ...(Array.isArray(result.providersUsed) ? result.providersUsed : []),
          ...webProvidersUsed
        ].filter(Boolean))];
        const researchMode = deepResearch ? 'deep' : (webSearchUsed ? 'hybrid_web' : 'local_kb');

        sendJson(res, 200, {
          ...result,
          question,
          workArea: effectiveWorkArea,
          engineerMode: isEngineer,
          routing: routedSpec
            ? {
                specialistId: chosenSpecialist.id,
                confidence: routedSpec.confidence,
                reason: routedSpec.reason
              }
            : null,
          providersUsed,
          researchMode,
          webSearchUsed,
          apiAuthenticated: rate.apiAuthenticated,
          documentHits: documents.length,
          webHits: webSources.length
        });
        return;
      }

      // 5b. POST /api/v1/research (Dedicated deep research: KB + Library (Engineer-only) + Forum + Live Web)
      if (req.method === 'POST' && routePath === '/api/v1/research') {
        const rate = checkAskRateLimit(req);
        if (!rate.allowed) {
          sendJson(
            res,
            429,
            {
              error: 'rate_limited',
              retryAfterSeconds: rate.retryAfterSeconds,
              message: 'Too many research queries from this address. Please try again shortly.'
            },
            { 'retry-after': String(rate.retryAfterSeconds) }
          );
          return;
        }

        const body = await readJsonBody(req);
        const question = typeof body.question === 'string' ? body.question.trim() : '';
        if (question.length < 5 || question.length > 600) {
          sendJson(res, 400, {
            error: 'invalid_question',
            message: 'Field "question" is required and must be between 5 and 600 characters.'
          });
          return;
        }
        const workArea = typeof body.workArea === 'string' ? body.workArea.trim() : '';
        const reqSpecialist = typeof body.specialist === 'string' ? body.specialist.trim() : '';
        const routedSpec = reqSpecialist
          ? routeQuestionToSpecialist(question, { workArea, preferredSpecialist: reqSpecialist })
          : null;
        const chosenSpecialist = routedSpec ? routedSpec.specialist : null;
        const effectiveWorkArea = workArea || chosenSpecialist?.workArea || '';

        const { articles, documents, forumPosts } = store.searchKnowledge({
          question,
          workArea: effectiveWorkArea,
          articleLimit: 5,
          documentLimit: isEngineer ? 6 : 0,
          postLimit: 4
        });

        let webSources = [];
        let aiWebBrief = '';
        let webProvidersUsed = [];
        let webQuery = question;
        let webCached = false;

        try {
          const research = await researchWeb({
            question,
            workArea: effectiveWorkArea,
            maxResults: 8,
            env,
            fetchImpl,
            store
          });
          webQuery = research?.query || question;
          webSources = Array.isArray(research?.webSources) ? research.webSources : [];
          aiWebBrief = typeof research?.aiWebBrief === 'string' ? research.aiWebBrief : '';
          webProvidersUsed = Array.isArray(research?.providersUsed) ? research.providersUsed : [];
          webCached = Boolean(research?.cached);
        } catch {
          // Graceful degradation when web research is unavailable
        }

        const result = await answerQuestion({
          question,
          workArea: effectiveWorkArea,
          specialist: chosenSpecialist,
          articles,
          documents,
          forumPosts,
          webSources,
          aiWebBrief,
          deepResearch: true,
          basePath,
          env,
          fetchImpl
        });

        const providersUsed = [...new Set([
          ...(Array.isArray(result.providersUsed) ? result.providersUsed : []),
          ...webProvidersUsed
        ].filter(Boolean))];

        sendJson(res, 200, {
          question,
          workArea: effectiveWorkArea,
          engineerMode: isEngineer,
          specialist: result.specialist,
          answer: result.answer,
          citations: result.citations,
          documents,
          webSources,
          aiWebBrief,
          provider: result.provider,
          model: result.model,
          isMock: result.isMock,
          providersUsed,
          researchMode: 'deep',
          apiAuthenticated: rate.apiAuthenticated,
          researchTrace: {
            query: webQuery,
            workArea: effectiveWorkArea || null,
            specialistId: chosenSpecialist?.id || null,
            articleHits: articles.length,
            documentHits: documents.length,
            forumPostHits: forumPosts.length,
            webSourceHits: webSources.length,
            webCached,
            webProviders: webProvidersUsed,
            llmProvider: result.provider,
            llmModel: result.model
          },
          disclaimer: result.disclaimer,
          cta: result.cta
        });
        return;
      }

      // 5c. GET /api/v1/documents (Private Engineer-only listing of indexed technical library documents)
      if (req.method === 'GET' && routePath === '/api/v1/documents') {
        if (!isEngineer) {
          sendJson(res, 401, {
            error: 'engineer_auth_required',
            message: 'Engineer sign-in required to access the private Technical Document Library.'
          });
          return;
        }
        const workArea = parsedUrl.searchParams.get('workArea') || undefined;
        const source = parsedUrl.searchParams.get('source') || undefined;
        const folderName = parsedUrl.searchParams.get('folderName') || undefined;
        const q = parsedUrl.searchParams.get('q') || undefined;
        const limit = parsedUrl.searchParams.get('limit') || 100;
        const docs = store.listDocuments({ workArea, source, folderName, q, limit });
        sendJson(res, 200, {
          engineerMode: true,
          count: docs.length,
          documents: docs.map(toPublicDocumentSummary)
        });
        return;
      }

      // 5d. POST /api/v1/documents/ingest (Admin Bearer, 5 MB limit)
      if (req.method === 'POST' && routePath === '/api/v1/documents/ingest') {
        if (!requireAdminAuth(req, res)) return;
        const body = await readJsonBody(req, MAX_INGEST_BODY_BYTES);
        const items = Array.isArray(body?.documents)
          ? body.documents
          : (body && typeof body === 'object' && Object.keys(body).length > 0 ? [body] : []);

        if (items.length === 0) {
          sendJson(res, 400, {
            error: 'invalid_request',
            message: 'Provide a technical document object or a non-empty "documents" array.'
          });
          return;
        }

        let rejected = 0;
        const rejectedReasons = [];
        const ingestedDocs = [];

        for (const doc of items) {
          if (!doc || typeof doc !== 'object') {
            rejected += 1;
            rejectedReasons.push({ title: '', reason: 'Invalid document entry.' });
            continue;
          }

          const title = String(doc.title || doc.name || doc.fileName || '').trim();
          const fileName = String(doc.fileName || doc.name || title).trim();
          const docPath = String(doc.path || doc.folderName || '').trim();
          const mimeType = String(doc.mimeType || 'text/plain').trim();
          const rawText = typeof doc.text === 'string' ? doc.text : '';
          const size = Number.isFinite(Number(doc.size))
            ? Number(doc.size)
            : Buffer.byteLength(rawText, 'utf8');

          const allowance = isAllowedTechnicalFile({
            name: fileName,
            path: docPath,
            mimeType,
            size
          });
          if (!allowance?.allowed) {
            rejected += 1;
            rejectedReasons.push({
              title: title || fileName,
              reason: allowance?.reason || 'File blocked by technical allowlist/denylist.'
            });
            continue;
          }

          const suppliedChunks = Array.isArray(doc.chunks) && doc.chunks.length > 0 ? doc.chunks : null;
          const chunks = suppliedChunks || (rawText.trim()
            ? chunkText(rawText, {
                chunkSize: Number(doc.chunkSize) || 1200,
                overlap: Number(doc.overlap) || 180,
                title
              })
            : []);

          if (!title || chunks.length === 0) {
            rejected += 1;
            rejectedReasons.push({
              title: title || fileName,
              reason: 'Document requires a title and non-empty text or chunks.'
            });
            continue;
          }

          const combinedText = rawText.trim() || chunks.map((c) => c.content || '').join('\n');
          const folderName = String(doc.folderName || '').trim();
          const workArea = doc.workArea && WORK_AREA_MAP.has(doc.workArea)
            ? doc.workArea
            : classifyDocumentWorkArea({ title, text: combinedText, folderName });
          const source = String(doc.source || 'api').trim();
          const contentHash = typeof doc.contentHash === 'string' && doc.contentHash.trim()
            ? doc.contentHash.trim()
            : sha256Hex(combinedText);
          const externalId = typeof doc.externalId === 'string' && doc.externalId.trim()
            ? doc.externalId.trim()
            : `ingest:${sha256Hex(`${source}:${folderName}:${title}`).slice(0, 24)}`;

          const saved = store.upsertDocument({
            externalId,
            source,
            folderName,
            title,
            mimeType,
            workArea,
            sourceUrl: typeof doc.sourceUrl === 'string' ? doc.sourceUrl : '',
            modifiedTime: typeof doc.modifiedTime === 'string' && doc.modifiedTime
              ? doc.modifiedTime
              : new Date().toISOString(),
            contentHash,
            rawExcerpt: typeof doc.rawExcerpt === 'string' && doc.rawExcerpt
              ? doc.rawExcerpt
              : combinedText.replace(/\s+/g, ' ').trim().slice(0, 320),
            chunks,
            metadata: doc.metadata && typeof doc.metadata === 'object' ? doc.metadata : {}
          });

          ingestedDocs.push(toPublicDocumentSummary(saved));
        }

        sendJson(res, 201, {
          ingested: ingestedDocs.length,
          rejected,
          rejectedReasons,
          documents: ingestedDocs
        });
        return;
      }

      // 5e. POST /api/v1/sync/gdrive (Admin Bearer)
      if (req.method === 'POST' && routePath === '/api/v1/sync/gdrive') {
        if (!requireAdminAuth(req, res)) return;
        const body = await readJsonBody(req);
        const maxFiles = Math.max(1, Math.min(Number(body.maxFiles) || 150, 1000));
        const dryRun = Boolean(body.dryRun);
        const resolvedFolderIds =
          body.folderIds !== undefined && body.folderIds !== null && String(body.folderIds).trim() !== ''
            ? body.folderIds
            : (String(env.TACHOS_GDRIVE_FOLDER_IDS || '').trim() || [...PUBLIC_REFERENCE_FOLDER_IDS]);
        const syncEnv = { ...env };
        if (
          !syncEnv.FLUX_DRIVE_BRIDGE_REFRESH_TOKEN &&
          !syncEnv.TACHOS_GDRIVE_REFRESH_TOKEN &&
          !syncEnv.TACHOS_GDRIVE_SERVICE_ACCOUNT_FILE &&
          !syncEnv.GOOGLE_SERVICE_ACCOUNT_PATH &&
          !syncEnv.TACHOS_GDRIVE_SERVICE_ACCOUNT_JSON &&
          !syncEnv.GOOGLE_SERVICE_ACCOUNT_JSON
        ) {
          const fallbackSa = String(syncEnv.GOOGLE_DRIVE_SERVICE_ACCOUNT_FILE || '/srv/ai/env/gdrive-sa.json').trim();
          if (fallbackSa && fs.existsSync(fallbackSa)) {
            syncEnv.TACHOS_GDRIVE_SERVICE_ACCOUNT_FILE = fallbackSa;
          }
        }

        const gdriveSummary = await syncGoogleDrive({
          store,
          folderIds: resolvedFolderIds,
          env: syncEnv,
          fetchImpl,
          useCli: Boolean(body.useCli),
          maxFiles,
          dryRun
        });

        let localSummary = null;
        const localDir = typeof body.localDir === 'string' && body.localDir.trim()
          ? body.localDir.trim()
          : (typeof env.TACHOS_LOCAL_DOCS_DIR === 'string' ? env.TACHOS_LOCAL_DOCS_DIR.trim() : '');
        if (localDir) {
          localSummary = await syncLocalFolder({
            store,
            dirPath: localDir,
            folderLabel: typeof body.folderLabel === 'string' && body.folderLabel.trim()
              ? body.folderLabel.trim()
              : 'Local Technical Library',
            maxFiles,
            dryRun
          });
        }

        sendJson(res, 200, {
          ok: true,
          dryRun,
          gdrive: gdriveSummary,
          local: localSummary,
          stats: store.getStats()
        });
        return;
      }

      // 6. Forum endpoints
      if (req.method === 'GET' && routePath === '/api/v1/forum/boards') {
        const result = await forumBridge.listBoards();
        sendJson(res, 200, result);
        return;
      }

      if (req.method === 'GET' && routePath === '/api/v1/forum/topics') {
        const boardId = parsedUrl.searchParams.get('boardId') || '';
        const limit = parsedUrl.searchParams.get('limit') || 20;
        const result = await forumBridge.listTopics({ boardId, limit });
        sendJson(res, 200, result);
        return;
      }

      if (req.method === 'POST' && routePath === '/api/v1/forum/topics') {
        const ip = getClientIp(req);
        const rate = replyLimiter.check(ip);
        if (!rate.allowed) {
          sendJson(
            res,
            429,
            {
              error: 'rate_limited',
              retryAfterSeconds: rate.retryAfterSeconds,
              message: 'Too many forum posting requests. Please try again later.'
            },
            { 'retry-after': String(rate.retryAfterSeconds) }
          );
          return;
        }

        const body = await readJsonBody(req);
        try {
          const requestedBoardId = String(body.boardId ?? forumBridge.aiBoardId ?? '').trim();
          const requestedSpecId = typeof body.specialist === 'string' ? body.specialist.trim() : '';
          const boardToSpecialist = {
            '6': 'rack-thermal',
            '7': 'fibre-expert',
            '8': 'cisco-generalist',
            '9': 'doc-handover',
            '10': 'delivery-handover'
          };
          const resolvedSpec =
            (requestedSpecId && requestedSpecId !== 'auto' ? getSpecialist(requestedSpecId) : null) ||
            (boardToSpecialist[requestedBoardId] ? getSpecialist(boardToSpecialist[requestedBoardId]) : null) ||
            (requestedBoardId === '11' ? NEWS_WIRE_SPECIALIST : null);
          const topicCreds = resolvedSpec ? resolveSpecialistCredentials(resolvedSpec, env) : { botUsername: '', botPassword: '' };

          const created = await forumBridge.createTopic({
            boardId: body.boardId ?? '',
            subject: body.subject ?? '',
            message: body.message ?? '',
            authorName: body.authorName ?? '',
            botUsername: topicCreds.botUsername || '',
            botPassword: topicCreds.botPassword || ''
          });

          let specialistReply = null;
          if (body.askSpecialist === true && /^\d+$/.test(String(created?.topicId || ''))) {
            try {
              const questionText = `${body.subject || ''}\n\n${body.message || ''}`.trim().slice(0, 580);
              const specId = typeof body.specialist === 'string' ? body.specialist.trim() : 'auto';
              const answerRes = await askSpecialist({
                specialistId: specId,
                question: questionText,
                store,
                env,
                fetchImpl,
                deepResearch: true,
                webSearch: body.webSearch !== false,
                includePrivateDocuments: false,
                basePath
              });
              const chosen = getSpecialist(answerRes.specialist?.id) || routeQuestionToSpecialist(questionText).specialist;
              const creds = resolveSpecialistCredentials(chosen, env);
              const formatted = formatSpecialistForumPost({
                specialist: chosen,
                kind: 'answer',
                answer: answerRes.answer,
                citations: answerRes.citations,
                quoteAuthor: String(body.authorName || 'Community Member').trim(),
                quoteExcerpt: String(body.message || '')
              });
              const replyRes = await forumBridge.replyToTopic({
                topicId: created.topicId,
                boardId: created.boardId,
                message: formatted,
                botUsername: creds.botUsername,
                botPassword: creds.botPassword
              });
              store.recordSpecialistActivity({
                specialistId: chosen.id,
                actionType: 'answer',
                boardId: created.boardId,
                topicId: created.topicId,
                postId: created.post?.id || '',
                subject: String(body.subject || '').trim(),
                summary: answerRes.answer.slice(0, 320),
                provider: answerRes.provider || '',
                model: answerRes.model || ''
              });
              specialistReply = {
                specialist: answerRes.specialist,
                post: replyRes.post,
                provider: answerRes.provider
              };
              if (replyRes.topic) {
                created.topic = replyRes.topic;
              }
            } catch (specErr) {
              specialistReply = { error: specErr.message };
            }
          }

          sendJson(res, 201, {
            ...created,
            specialistReply
          });
        } catch (err) {
          sendJson(res, err.statusCode || 500, {
            error: err.code || 'forum_topic_error',
            message: err.message || 'Unable to create forum topic.'
          });
        }
        return;
      }

      const forumReplyMatch = routePath.match(/^\/api\/v1\/forum\/topics\/([^/]+)\/reply$/);
      if (req.method === 'POST' && forumReplyMatch) {
        const ip = getClientIp(req);
        const rate = replyLimiter.check(ip);
        if (!rate.allowed) {
          sendJson(
            res,
            429,
            {
              error: 'rate_limited',
              retryAfterSeconds: rate.retryAfterSeconds,
              message: 'Too many forum reply requests. Please try again later.'
            },
            { 'retry-after': String(rate.retryAfterSeconds) }
          );
          return;
        }

        const topicId = decodeURIComponent(forumReplyMatch[1]);
        const body = await readJsonBody(req);
        try {
          let resolvedBoardId = String(body.boardId ?? '').trim();
          if (!resolvedBoardId && store) {
            const storedTopic = store.getForumTopic(topicId);
            if (storedTopic?.boardId) resolvedBoardId = String(storedTopic.boardId);
          }
          const requestedSpecId = typeof body.specialist === 'string' ? body.specialist.trim() : '';
          const boardToSpecialist = {
            '6': 'rack-thermal',
            '7': 'fibre-expert',
            '8': 'cisco-generalist',
            '9': 'doc-handover',
            '10': 'delivery-handover'
          };
          const resolvedSpec =
            (requestedSpecId && requestedSpecId !== 'auto' ? getSpecialist(requestedSpecId) : null) ||
            (boardToSpecialist[resolvedBoardId] ? getSpecialist(boardToSpecialist[resolvedBoardId]) : null) ||
            (resolvedBoardId === '11' ? NEWS_WIRE_SPECIALIST : null);
          const replyCreds = resolvedSpec ? resolveSpecialistCredentials(resolvedSpec, env) : { botUsername: '', botPassword: '' };

          const result = await forumBridge.replyToTopic({
            topicId,
            boardId: resolvedBoardId || (body.boardId ?? ''),
            subject: body.subject ?? '',
            authorName: body.authorName ?? '',
            message: body.message ?? '',
            botUsername: replyCreds.botUsername || '',
            botPassword: replyCreds.botPassword || ''
          });
          sendJson(res, 201, result);
        } catch (err) {
          sendJson(res, err.statusCode || 500, {
            error: err.code || 'forum_reply_error',
            message: err.message || 'Unable to post reply.'
          });
        }
        return;
      }

      const forumTopicMatch = routePath.match(/^\/api\/v1\/forum\/topics\/([^/]+)$/);
      if (req.method === 'GET' && forumTopicMatch) {
        const topicId = decodeURIComponent(forumTopicMatch[1]);
        const result = await forumBridge.getTopic(topicId);
        if (!result.topic && (!result.posts || result.posts.length === 0)) {
          sendJson(res, 404, { error: 'not_found', message: 'Forum topic not found.' });
          return;
        }
        sendJson(res, 200, result);
        return;
      }

      // 7. POST /api/v1/inquiries
      if (req.method === 'POST' && routePath === '/api/v1/inquiries') {
        const ip = getClientIp(req);
        const rate = inquiryLimiter.check(ip);
        if (!rate.allowed) {
          sendJson(
            res,
            429,
            {
              error: 'rate_limited',
              retryAfterSeconds: rate.retryAfterSeconds,
              message: 'Too many inquiry submissions from this address. Please email info@tachos.co.uk directly.'
            },
            { 'retry-after': String(rate.retryAfterSeconds) }
          );
          return;
        }

        const body = await readJsonBody(req);
        const name = typeof body.name === 'string' ? body.name.trim() : '';
        const company = typeof body.company === 'string' ? body.company.trim().slice(0, 150) : '';
        const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
        const region = typeof body.region === 'string' ? body.region.trim().slice(0, 120) : '';
        const scope = typeof body.scope === 'string' ? body.scope.trim() : '';
        const workAreas = Array.isArray(body.workAreas)
          ? body.workAreas.map((w) => String(w).trim()).filter(Boolean).slice(0, 10)
          : [];

        if (name.length < 2 || name.length > 120) {
          sendJson(res, 400, { error: 'invalid_name', message: 'Field "name" is required (2–120 characters).' });
          return;
        }
        if (!EMAIL_RE.test(email) || email.length > 200) {
          sendJson(res, 400, { error: 'invalid_email', message: 'A valid "email" address is required.' });
          return;
        }
        if (scope.length < 10 || scope.length > 3000) {
          sendJson(res, 400, { error: 'invalid_scope', message: 'Field "scope" is required (10–3000 characters).' });
          return;
        }

        const inquiry = store.createInquiry({
          name,
          company,
          email,
          workAreas,
          region,
          scope,
          clientIp: ip
        });

        // Non-blocking optional webhook notification
        if (inquiryWebhookUrl && typeof fetchImpl === 'function') {
          void fetchImpl(inquiryWebhookUrl, {
            method: 'POST',
            signal: AbortSignal.timeout(5000),
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              event: 'tachos.inquiry.created',
              inquiryId: inquiry.id,
              name: inquiry.name,
              company: inquiry.company,
              email: inquiry.email,
              workAreas: inquiry.workAreas,
              region: inquiry.region,
              scope: inquiry.scope,
              createdAt: inquiry.createdAt
            })
          }).catch(() => {
            // Never fail user inquiry or log webhook URL/credentials.
          });
        }

        sendJson(res, 201, {
          ok: true,
          inquiryId: inquiry.id,
          message: 'Inquiry logged. TACHOS engineering will respond via info@tachos.co.uk.'
        });
        return;
      }

      // 8. GET /api/v1/inquiries (Admin Bearer)
      if (req.method === 'GET' && routePath === '/api/v1/inquiries') {
        if (!requireAdminAuth(req, res)) return;
        const limit = parsedUrl.searchParams.get('limit') || 100;
        const inquiries = store.listInquiries({ limit });
        sendJson(res, 200, { inquiries });
        return;
      }

      // Optional static UI files in kb/public/
      if (req.method === 'GET' && tryServeStatic(routePath, res)) {
        return;
      }

      if (req.method === 'GET' && routePath === '/') {
        sendJson(res, 200, {
          service: 'TACHOS Technical Knowledge Base',
          basePath,
          endpoints: {
            status: `${basePath}/api/v1/status`,
            news: `${basePath}/api/v1/news`,
            newsRss: `${basePath}/api/v1/news/rss.xml`,
            digests: `${basePath}/api/v1/digests`,
            specialists: `${basePath}/api/v1/specialists`,
            specialistAsk: `${basePath}/api/v1/specialists/:id/ask`,
            articles: `${basePath}/api/v1/articles`,
            documents: `${basePath}/api/v1/documents`,
            ask: `${basePath}/api/v1/ask`,
            research: `${basePath}/api/v1/research`,
            forumBoards: `${basePath}/api/v1/forum/boards`,
            forumTopics: `${basePath}/api/v1/forum/topics`,
            inquiries: `${basePath}/api/v1/inquiries`,
            adminConsole: `${basePath}/admin`,
            mcp: `${basePath}/mcp`,
            llmsTxt: `${basePath}/llms.txt`
          }
        });
        return;
      }

      sendJson(res, 404, { error: 'not_found', message: 'Endpoint not found.' });
    } catch (err) {
      if (!res.headersSent) {
        sendJson(res, err.statusCode || 500, {
          error: err.code || 'internal_error',
          message: err.statusCode && err.statusCode < 500 ? err.message : 'Internal server error.'
        });
      }
    }
  }

  const server = http.createServer((req, res) => {
    void handleRequest(req, res);
  });

  function listen(port = Number(env.PORT) || 3100, host = env.HOST || '127.0.0.1') {
    return new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, host, () => {
        server.off('error', reject);
        resolve(server.address());
      });
    });
  }

  function close({ closeStore = ownsStore } = {}) {
    return new Promise((resolve) => {
      const finish = () => {
        if (closeStore) store.close();
        resolve();
      };
      if (server.listening) {
        server.close(finish);
      } else {
        finish();
      }
    });
  }

  return {
    server,
    handleRequest,
    store,
    forumBridge,
    basePath,
    listen,
    close
  };
}

// Start standalone HTTP server only when executed directly (`node server.mjs`)
const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectRun && process.env.TACHOS_NO_AUTOSTART !== '1' && !process.execArgv.includes('--test')) {
  const app = createTachosKbServer();
  const port = Number(process.env.PORT) || 3100;
  const host = process.env.HOST || '127.0.0.1';
  app.listen(port, host).then((addr) => {
    const boundPort = typeof addr === 'object' && addr ? addr.port : port;
    process.stdout.write(`TACHOS Technical Knowledge Base listening on http://${host}:${boundPort}${app.basePath}\n`);
  }).catch((err) => {
    process.stderr.write(`Failed to start TACHOS Technical Knowledge Base: ${err.message}\n`);
    process.exitCode = 1;
  });
}
