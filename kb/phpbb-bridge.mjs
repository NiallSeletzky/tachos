// Hardened zero-dependency phpBB 3.3 bridge for https://tachos.co.uk/forum/.
// Incorporates lessons learned from codey.info:
// - 2 MiB bounded HTML reads, same-origin redirect enforcement, challenge detection
// - Balanced <div> content parsing (preserves nested phpBB [quote] blocks)
// - Multi-page pagination support for active topics
// - Read-only multi-board ingestion + strict authorised board write guardrails
// - Support for dedicated specialist bot accounts or shared bot relay with attribution

const MAX_HTML_BYTES = 2 * 1024 * 1024; // 2 MiB streaming cap

const HTML_ENTITIES = Object.freeze({
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&#x27;': "'",
  '&apos;': "'",
  '&nbsp;': ' ',
  '&ndash;': '–',
  '&mdash;': '—',
  '&rsquo;': '’',
  '&lsquo;': '‘',
  '&ldquo;': '“',
  '&rdquo;': '”'
});

const KNOWN_SPECIALIST_PATTERNS = Object.freeze([
  { id: 'fibre-expert', username: 'FibreOptics_AI', phpbbBot: 'Cable_Bot', re: /\b(?:fibreoptics_ai|cable_bot|fibre\s*optics?\s*(?:specialist|expert|ai))\b/i },
  { id: 'nvidia-networking', username: 'NvidiaNet_AI', phpbbBot: 'Net_Bot', re: /\b(?:nvidianet_ai|nvidia\s*(?:networking|ai\s*fabric)\s*(?:specialist|expert|ai))\b/i },
  { id: 'cisco-generalist', username: 'CiscoOps_AI', phpbbBot: 'Net_Bot', re: /\b(?:ciscoops_ai|cisco\s*(?:generalist|networking|ops)\s*(?:specialist|expert|ai)?)\b/i },
  { id: 'rack-thermal', username: 'RackThermal_AI', phpbbBot: 'Rack_Bot', re: /\b(?:rackthermal_ai|rack_bot|rack\s*[&/]\s*thermal\s*(?:specialist|expert|ai))\b/i },
  { id: 'delivery-handover', username: 'DeliveryQA_AI', phpbbBot: 'PM_Bot', re: /\b(?:deliveryqa_ai|pm_bot|project\s*delivery\s*(?:specialist|expert|ai)|delivery\s*[&/]\s*handover\s*(?:specialist|expert|ai))\b/i },
  { id: 'doc-handover', username: 'Doc_Bot', phpbbBot: 'Doc_Bot', re: /\b(?:doc_bot|docqa_ai|documentation\s*[&/]\s*handover\s*(?:specialist|expert|ai))\b/i },
  { id: 'news-wire', username: 'NewsWire_AI', phpbbBot: 'News_Bot', re: /\b(?:newswire_ai|news_bot|wire_bot|industry\s*news\s*(?:wire|desk|bot|ai))\b/i }
]);

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function decodeHtmlEntities(input) {
  if (!input || typeof input !== 'string') return '';
  return input
    .replace(/&(?:amp|lt|gt|quot|apos|nbsp|ndash|mdash|rsquo|lsquo|ldquo|rdquo|#39|#x27);/gi, (m) => {
      return HTML_ENTITIES[m.toLowerCase()] ?? m;
    })
    .replace(/&#(\d+);/g, (_, num) => {
      const code = Number(num);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    });
}

export function stripHtml(html) {
  if (!html || typeof html !== 'string') return '';
  const withoutScripts = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|li|blockquote|h[1-6]|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  return decodeHtmlEntities(withoutScripts)
    .replace(/\r/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

export function isChallengePage(html) {
  const sample = String(html || '').slice(0, 6000);
  return (
    /One moment,\s*please/i.test(sample) ||
    /imunify360/i.test(sample) ||
    /cf-turnstile|g-recaptcha|h-captcha|verify you are human/i.test(sample)
  );
}

async function readBoundedHtml(response, maxBytes = MAX_HTML_BYTES) {
  if (!response?.body || typeof response.body.getReader !== 'function') {
    const text = await response.text();
    return Buffer.byteLength(text, 'utf8') > maxBytes ? text.slice(0, maxBytes) : text;
  }
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      const remaining = maxBytes - total;
      if (value.byteLength >= remaining) {
        chunks.push(Buffer.from(value.buffer, value.byteOffset, remaining));
        await reader.cancel().catch(() => {});
        break;
      }
      chunks.push(Buffer.from(value.buffer, value.byteOffset, value.byteLength));
      total += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks).toString('utf8');
}

function extractBalancedDivInner(html, openTagRegex) {
  const match = openTagRegex.exec(html);
  if (!match) return null;
  const startIdx = match.index + match[0].length;
  const divTokenRe = /<\/?div\b[^>]*>/gi;
  divTokenRe.lastIndex = startIdx;
  let depth = 1;
  let token;
  while ((token = divTokenRe.exec(html)) !== null) {
    if (/^<\/div/i.test(token[0])) {
      depth -= 1;
      if (depth === 0) {
        return html.slice(startIdx, token.index);
      }
    } else if (!/\/>\s*$/.test(token[0])) {
      depth += 1;
    }
  }
  return html.slice(startIdx);
}

function extractForm(htmlDoc, formId) {
  const re = new RegExp(
    `<form\\b[^>]*id=["']${formId}["'][^>]*action=["']([^"']+)["'][^>]*>([\\s\\S]*?)<\\/form>`,
    'i'
  );
  const m = htmlDoc.match(re);
  if (m) return { action: decodeHtmlEntities(m[1]), body: m[2] };
  const reAlt = new RegExp(
    `<form\\b[^>]*action=["']([^"']+)["'][^>]*id=["']${formId}["'][^>]*>([\\s\\S]*?)<\\/form>`,
    'i'
  );
  const m2 = htmlDoc.match(reAlt);
  if (m2) return { action: decodeHtmlEntities(m2[1]), body: m2[2] };
  return null;
}

function extractFormByAction(htmlDoc, actionSubstring) {
  const re = /<form\b([^>]*)>([\s\S]*?)<\/form>/gi;
  for (const m of htmlDoc.matchAll(re)) {
    const action = decodeHtmlEntities(m[1].match(/action=["']([^"']+)["']/i)?.[1] || '');
    if (action.includes(actionSubstring)) {
      return { action, body: m[2] };
    }
  }
  return null;
}

function extractErrors(htmlDoc) {
  const errors = [];
  for (const m of String(htmlDoc || '').matchAll(
    /<(?:p|div|dd|span)[^>]*class=["'][^"']*\berror\b[^"']*["'][^>]*>([\s\S]*?)<\/(?:p|div|dd|span)>/gi
  )) {
    const clean = stripHtml(m[1]);
    if (clean) errors.push(clean);
  }
  return errors;
}

function extractMessages(htmlDoc) {
  const messages = [];
  for (const m of String(htmlDoc || '').matchAll(/<div[^>]*id=["']message["'][^>]*>([\s\S]*?)<\/div>/gi)) {
    const clean = stripHtml(m[1]);
    if (clean) messages.push(clean);
  }
  return messages;
}

function normalizeUrl(href, baseUrl) {
  if (!href) return baseUrl;
  const cleanHref = decodeHtmlEntities(href)
    .replace(/&sid=[a-f0-9]+/gi, '')
    .replace(/\?sid=[a-f0-9]+&?/i, '?')
    .replace(/\?$/, '');
  try {
    const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
    return new URL(cleanHref, base).toString();
  } catch {
    return cleanHref;
  }
}

function extractQueryParam(href, key) {
  const decoded = decodeHtmlEntities(href || '');
  const re = new RegExp(`[?&]${key}=([0-9]+)`, 'i');
  const match = decoded.match(re);
  return match ? match[1] : null;
}

export function detectPostIdentity(author, body = '') {
  const rawAuthor = String(author || 'Community Member').trim();
  const rawBody = String(body || '');
  const firstLine = rawBody.split(/\r?\n/)[0] || '';

  // Detect human relay attribution: "[Posted via tachos.co.uk by Name]"
  const humanRelay = firstLine.match(/^\[Posted via tachos\.co\.uk by ([^\]]{1,80})\]/i);
  if (humanRelay) {
    return {
      displayAuthor: humanRelay[1].trim(),
      authorKind: 'human',
      isAiAssistant: false,
      specialistId: null
    };
  }

  // 1. Check first-line specialist header first (e.g. Net_Bot posting as NvidiaNet_AI or CiscoOps_AI)
  for (const spec of KNOWN_SPECIALIST_PATTERNS) {
    if (spec.re.test(firstLine)) {
      return {
        displayAuthor: spec.username,
        authorKind: 'ai',
        isAiAssistant: true,
        specialistId: spec.id
      };
    }
  }

  // 2. Check phpBB author username against known specialist accounts (Cable_Bot, Rack_Bot, PM_Bot, Doc_Bot, etc.)
  for (const spec of KNOWN_SPECIALIST_PATTERNS) {
    if (spec.re.test(rawAuthor)) {
      return {
        displayAuthor: rawAuthor,
        authorKind: 'ai',
        isAiAssistant: true,
        specialistId: spec.id
      };
    }
  }

  const isGenericAi =
    /^(?:net_bot|cable_bot|rack_bot|pm_bot|doc_bot)$/i.test(rawAuthor) ||
    /_(?:ai|bot)$/i.test(rawAuthor) ||
    /tachos\s*ai|tachosai|ai\s*technical\s*assistant/i.test(rawAuthor) ||
    /\[TACHOS AI Technical Assistant/i.test(firstLine) ||
    /\[[A-Za-z0-9_]+_(?:AI|Bot)\s*[—–-]/i.test(firstLine);

  if (isGenericAi) {
    const tagMatch = firstLine.match(/^\[([A-Za-z0-9_]+_(?:AI|Bot))\b/i);
    return {
      displayAuthor: tagMatch ? tagMatch[1] : rawAuthor,
      authorKind: 'ai',
      isAiAssistant: true,
      specialistId: null
    };
  }

  return {
    displayAuthor: rawAuthor,
    authorKind: 'human',
    isAiAssistant: false,
    specialistId: null
  };
}

export function parseAuthorizedBoardIds(rawSingle = '', rawMultiple = '') {
  const ids = new Set();
  for (const raw of [rawSingle, rawMultiple]) {
    if (raw === undefined || raw === null) continue;
    const parts = Array.isArray(raw) ? raw : String(raw).split(/[\s,;]+/);
    for (const part of parts) {
      const clean = String(part || '').trim();
      if (/^\d+$/.test(clean)) {
        ids.add(clean);
      }
    }
  }
  return [...ids];
}

export function parsePhpbbBoards(html, baseUrl = 'https://tachos.co.uk/forum') {
  if (!html || typeof html !== 'string') return [];
  const boards = [];
  const seen = new Set();

  const rowMatches = html.match(/<li\b[^>]*class="[^"]*\brow\b[^"]*"[^>]*>[\s\S]*?<\/li>/gi) ?? [];
  for (const row of rowMatches) {
    const linkMatch =
      row.match(/<a\b[^>]*href="([^"]*viewforum\.php[^"]*)"[^>]*class="[^"]*forumtitle[^"]*"[^>]*>([\s\S]*?)<\/a>/i) ||
      row.match(/<a\b[^>]*class="[^"]*forumtitle[^"]*"[^>]*href="([^"]*viewforum\.php[^"]*)"[^>]*>([\s\S]*?)<\/a>/i);
    if (!linkMatch) continue;
    const href = linkMatch[1];
    const id = extractQueryParam(href, 'f');
    if (!id || seen.has(id)) continue;
    seen.add(id);

    const name = stripHtml(linkMatch[2]);
    let description = '';
    const descAfterLink = row.slice(row.indexOf(linkMatch[0]) + linkMatch[0].length);
    const brDesc = descAfterLink.match(/<br\s*\/?>\s*([\s\S]*?)<(?:div|\/dt|strong)/i);
    if (brDesc) {
      description = stripHtml(brDesc[1]);
    }
    const topicsMatch = row.match(/<dd\b[^>]*class="[^"]*topics[^"]*"[^>]*>\s*([0-9,]+)/i);
    const postsMatch = row.match(/<dd\b[^>]*class="[^"]*posts[^"]*"[^>]*>\s*([0-9,]+)/i);

    boards.push({
      id,
      name: name || `Board ${id}`,
      description,
      url: normalizeUrl(href, baseUrl),
      topicCount: topicsMatch ? Number(topicsMatch[1].replace(/,/g, '')) : 0,
      postCount: postsMatch ? Number(postsMatch[1].replace(/,/g, '')) : 0
    });
  }

  if (boards.length === 0) {
    const linkRe =
      /<a\b[^>]*href="([^"]*viewforum\.php\?[^"]*f=\d+[^"]*)"[^>]*class="[^"]*forumtitle[^"]*"[^>]*>([\s\S]*?)<\/a>/gi;
    let m;
    while ((m = linkRe.exec(html)) !== null) {
      const id = extractQueryParam(m[1], 'f');
      if (!id || seen.has(id)) continue;
      seen.add(id);
      boards.push({
        id,
        name: stripHtml(m[2]) || `Board ${id}`,
        description: '',
        url: normalizeUrl(m[1], baseUrl),
        topicCount: 0,
        postCount: 0
      });
    }
  }

  return boards;
}

export function parsePhpbbTopics(html, boardId = '', baseUrl = 'https://tachos.co.uk/forum') {
  if (!html || typeof html !== 'string') return [];
  const topics = [];
  const seen = new Set();

  const rowMatches = html.match(/<li\b[^>]*class="[^"]*\brow\b[^"]*"[^>]*>[\s\S]*?<\/li>/gi) ?? [];
  for (const row of rowMatches) {
    const linkMatch =
      row.match(/<a\b[^>]*href="([^"]*viewtopic\.php[^"]*)"[^>]*class="[^"]*topictitle[^"]*"[^>]*>([\s\S]*?)<\/a>/i) ||
      row.match(/<a\b[^>]*class="[^"]*topictitle[^"]*"[^>]*href="([^"]*viewtopic\.php[^"]*)"[^>]*>([\s\S]*?)<\/a>/i);
    if (!linkMatch) continue;
    const href = linkMatch[1];
    const id = extractQueryParam(href, 't');
    if (!id || seen.has(id)) continue;
    seen.add(id);

    const resolvedBoardId = String(boardId || extractQueryParam(href, 'f') || '');
    const title = stripHtml(linkMatch[2]);
    const authorMatch =
      row.match(/class="[^"]*topic-poster[^"]*"[\s\S]*?<(?:a|span)\b[^>]*class="[^"]*username[^"]*"[^>]*>([\s\S]*?)<\/(?:a|span)>/i) ||
      row.match(/<(?:a|span)\b[^>]*class="[^"]*username[^"]*"[^>]*>([\s\S]*?)<\/(?:a|span)>/i);
    const repliesMatch = row.match(/<dd\b[^>]*class="[^"]*posts[^"]*"[^>]*>\s*([0-9,]+)/i);
    const viewsMatch = row.match(/<dd\b[^>]*class="[^"]*views[^"]*"[^>]*>\s*([0-9,]+)/i);
    const timeMatches = [...row.matchAll(/<time\b[^>]*datetime="([^"]+)"[^>]*>/gi)];
    const lastPostAt = timeMatches.length > 0 ? timeMatches[timeMatches.length - 1][1] : null;

    topics.push({
      id,
      boardId: resolvedBoardId,
      title: title || `Topic #${id}`,
      author: authorMatch ? stripHtml(authorMatch[1]) : '',
      url: normalizeUrl(href, baseUrl),
      replies: repliesMatch ? Number(repliesMatch[1].replace(/,/g, '')) : 0,
      views: viewsMatch ? Number(viewsMatch[1].replace(/,/g, '')) : 0,
      lastPostAt,
      excerpt: ''
    });
  }

  // Fallback for minimal/stub HTML without <li class="row">
  if (topics.length === 0) {
    const linkRe =
      /<a\b[^>]*href="([^"]*viewtopic\.php\?[^"]*t=\d+[^"]*)"[^>]*class="[^"]*topictitle[^"]*"[^>]*>([\s\S]*?)<\/a>/gi;
    let m;
    while ((m = linkRe.exec(html)) !== null) {
      const id = extractQueryParam(m[1], 't');
      if (!id || seen.has(id)) continue;
      seen.add(id);
      topics.push({
        id,
        boardId: String(boardId || extractQueryParam(m[1], 'f') || ''),
        title: stripHtml(m[2]) || `Topic #${id}`,
        author: '',
        url: normalizeUrl(m[1], baseUrl),
        replies: 0,
        views: 0,
        lastPostAt: null,
        excerpt: ''
      });
    }
  }

  return topics;
}

export function parseMaxTopicStart(htmlDoc, topicId) {
  const src = String(htmlDoc || '');
  let maxStart = 0;
  for (const m of src.matchAll(
    /href=["']([^"']*viewtopic\.php\?[^"']*(?:[?&]|&amp;)start=(\d+)[^"']*)["']/gi
  )) {
    const href = decodeHtmlEntities(m[1]);
    const tMatch = href.match(/[?&]t=(\d+)/i);
    if (tMatch && Number(tMatch[1]) !== Number(topicId)) continue;
    const startVal = Number(m[2]);
    if (Number.isSafeInteger(startVal) && startVal > maxStart) {
      maxStart = startVal;
    }
  }
  return maxStart;
}

export function parsePhpbbTopicPosts(html, topicId, boardId = '', baseUrl = 'https://tachos.co.uk/forum') {
  if (!html || typeof html !== 'string') {
    return { topic: null, posts: [] };
  }

  const titleMatch =
    html.match(/<h2\b[^>]*class="[^"]*topic-title[^"]*"[^>]*>([\s\S]*?)<\/h2>/i) ||
    html.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i) ||
    html.match(/<title>([\s\S]*?)<\/title>/i);
  const topicTitle = titleMatch ? stripHtml(titleMatch[1]).replace(/\s*-\s*TACHOS.*$/i, '').trim() : `Topic #${topicId}`;

  let resolvedBoardId = String(boardId || '');
  if (!resolvedBoardId) {
    const replyMatch = html.match(/posting\.php\?[^"']*mode=reply[^"']*(?:&amp;|&)f=(\d+)/i);
    if (replyMatch) {
      resolvedBoardId = replyMatch[1];
    }
  }
  if (!resolvedBoardId) {
    const dataForumMatches = [...html.matchAll(/data-forum-id=["'](\d+)["']/gi)];
    if (dataForumMatches.length > 0) {
      resolvedBoardId = dataForumMatches[dataForumMatches.length - 1][1];
    }
  }
  if (!resolvedBoardId) {
    const crumbMatches = [...html.matchAll(/href="[^"]*viewforum\.php\?[^"]*f=(\d+)[^"]*"/gi)];
    if (crumbMatches.length > 0) {
      resolvedBoardId = crumbMatches[crumbMatches.length - 1][1];
    }
  }

  const posts = [];
  const postStartRe =
    /<div\b[^>]*id="p(\d+)"[^>]*class="[^"]*\bpost\b[^"]*"[^>]*>|<div\b[^>]*class="[^"]*\bpost\b[^"]*"[^>]*id="p(\d+)"[^>]*>/gi;
  const starts = [];
  let match;
  while ((match = postStartRe.exec(html)) !== null) {
    starts.push({ id: match[1] || match[2], index: match.index });
  }

  for (let i = 0; i < starts.length; i += 1) {
    const start = starts[i];
    const endIdx = i + 1 < starts.length ? starts[i + 1].index : html.length;
    const chunk = html.slice(start.index, endIdx);

    const authorMatch = chunk.match(
      /<(?:a|span)\b[^>]*class="[^"]*username(?:-coloured)?[^"]*"[^>]*>([\s\S]*?)<\/(?:a|span)>/i
    );
    const timeMatch = chunk.match(/<time\b[^>]*datetime="([^"]+)"[^>]*>/i);
    const contentInner = extractBalancedDivInner(chunk, /<div\b[^>]*class="[^"]*\bcontent\b[^"]*"[^>]*>/i);
    const body = contentInner !== null ? stripHtml(contentInner) : '';
    const author = authorMatch ? stripHtml(authorMatch[1]) : 'Community Member';
    const identity = detectPostIdentity(author, body);
    const postUrl = normalizeUrl(`./viewtopic.php?t=${encodeURIComponent(topicId)}#p${encodeURIComponent(start.id)}`, baseUrl);

    posts.push({
      id: String(start.id),
      topicId: String(topicId),
      boardId: resolvedBoardId,
      author,
      displayAuthor: identity.displayAuthor,
      authorKind: identity.authorKind,
      specialistId: identity.specialistId,
      postedAt: timeMatch ? timeMatch[1] : null,
      timestamp: timeMatch ? timeMatch[1] : null,
      body,
      url: postUrl,
      postUrl,
      isAiAssistant: identity.isAiAssistant
    });
  }

  const topic = {
    id: String(topicId),
    topicId: String(topicId),
    boardId: resolvedBoardId,
    title: topicTitle,
    author: posts[0]?.displayAuthor || posts[0]?.author || '',
    url: normalizeUrl(`./viewtopic.php?t=${encodeURIComponent(topicId)}`, baseUrl),
    replies: Math.max(0, posts.length - 1),
    postCount: posts.length,
    views: 0,
    lastPostAt: posts.length > 0 ? posts[posts.length - 1].postedAt : null,
    updatedAt: posts.length > 0 ? posts[posts.length - 1].postedAt : null,
    latestAuthor: posts.length > 0 ? posts[posts.length - 1].displayAuthor || posts[posts.length - 1].author : '',
    excerpt: posts[0]?.body ? posts[0].body.slice(0, 240) : '',
    latestExcerpt: posts.length > 0 ? posts[posts.length - 1].body.slice(0, 240) : ''
  };

  return { topic, posts };
}

export function parsePhpbbFormFields(html) {
  const fields = {};
  if (!html || typeof html !== 'string') return fields;
  const inputRe = /<input\b[^>]*type=["']hidden["'][^>]*>/gi;
  let m;
  while ((m = inputRe.exec(html)) !== null) {
    const tag = m[0];
    const nameMatch = tag.match(/\bname=["']([^"']+)["']/i);
    const valueMatch = tag.match(/\bvalue=["']([^"']*)["']/i);
    if (nameMatch) {
      fields[nameMatch[1]] = decodeHtmlEntities(valueMatch ? valueMatch[1] : '');
    }
  }
  return fields;
}

function updateCookieJar(cookieJar, headers) {
  if (!headers) return;
  const setCookies =
    typeof headers.getSetCookie === 'function'
      ? headers.getSetCookie()
      : headers.get('set-cookie')
        ? [headers.get('set-cookie')]
        : [];
  for (const raw of setCookies) {
    if (!raw) continue;
    const firstPart = raw.split(';')[0];
    const eqIdx = firstPart.indexOf('=');
    if (eqIdx > 0) {
      const key = firstPart.slice(0, eqIdx).trim();
      const val = firstPart.slice(eqIdx + 1).trim();
      if (val === 'deleted' || val === '') cookieJar.delete(key);
      else cookieJar.set(key, val);
    }
  }
}

function serializeCookieJar(cookieJar) {
  return [...cookieJar.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
}

export function createPhpbbClient({
  forumBaseUrl = process.env.TACHOS_FORUM_URL || 'https://tachos.co.uk/forum',
  botUsername = process.env.TACHOS_PHPBB_BOT_USER || '',
  botPassword = process.env.TACHOS_PHPBB_BOT_PASS || '',
  fetchImpl = globalThis.fetch,
  timeoutMs = 12_000,
  formDelayMs = 1800
} = {}) {
  const baseUrl = String(forumBaseUrl).replace(/\/+$/, '');
  const baseOrigin = new URL(baseUrl).origin;
  const userAgent = 'TACHOS-Technical-KB/1.2 (+https://tachos.co.uk/kb)';

  function resolveSameOrigin(relOrAbs) {
    const clean = String(relOrAbs || '').replace(/^\.\//, '');
    const target = /^https?:\/\//i.test(clean)
      ? clean
      : clean.startsWith('/')
        ? `${baseOrigin}${clean}`
        : `${baseUrl}/${clean}`;
    const parsed = new URL(target);
    if (parsed.origin !== baseOrigin) {
      throw new Error(`Blocked cross-origin phpBB request to ${parsed.origin}`);
    }
    return parsed.toString();
  }

  async function requestWithCookies(cookieJar, relOrAbs, { method = 'GET', form = null, maxRedirects = 5 } = {}) {
    if (typeof fetchImpl !== 'function') {
      throw new Error('Fetch implementation unavailable');
    }
    let url = resolveSameOrigin(relOrAbs);
    let currentMethod = method;
    let currentBody = form ? new URLSearchParams(form).toString() : null;

    for (let hop = 0; hop <= maxRedirects; hop += 1) {
      url = resolveSameOrigin(url);
      const headers = {
        'user-agent': userAgent,
        accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8'
      };
      const cookieStr = serializeCookieJar(cookieJar);
      if (cookieStr) headers.cookie = cookieStr;
      if (currentBody !== null) {
        headers['content-type'] = 'application/x-www-form-urlencoded';
      }

      const res = await fetchImpl(url, {
        method: currentMethod,
        redirect: 'manual',
        signal: AbortSignal.timeout(timeoutMs),
        headers,
        body: currentBody
      });
      updateCookieJar(cookieJar, res.headers);

      if ([301, 302, 303, 307, 308].includes(res.status)) {
        const loc = res.headers.get('location');
        await res.body?.cancel?.().catch(() => {});
        if (!loc) return { res, url, status: res.status, text: '' };
        const nextUrl = new URL(loc, url);
        if (nextUrl.origin !== baseOrigin) {
          throw new Error(`Blocked cross-origin phpBB redirect to ${nextUrl.origin}`);
        }
        url = nextUrl.toString();
        if (res.status === 303 || ((res.status === 301 || res.status === 302) && currentMethod === 'POST')) {
          currentMethod = 'GET';
          currentBody = null;
        }
        continue;
      }

      const text = await readBoundedHtml(res);
      return { res, url, status: res.status, text };
    }
    throw new Error('Too many phpBB redirects');
  }

  async function loginSession(cookieJar, username, password) {
    const loginGet = await requestWithCookies(cookieJar, 'ucp.php?mode=login');
    if (loginGet.status >= 400 || isChallengePage(loginGet.text)) {
      const err = new Error('phpBB login page unavailable or gated by security challenge.');
      err.statusCode = 502;
      err.code = 'forum_challenge';
      throw err;
    }
    const loginForm = extractForm(loginGet.text, 'login') || extractFormByAction(loginGet.text, 'mode=login');
    const loginHidden = parsePhpbbFormFields(loginForm ? loginForm.body : loginGet.text);
    const loginAction = loginForm ? loginForm.action : 'ucp.php?mode=login';

    if (formDelayMs > 0) await delay(Math.min(formDelayMs, 1000));

    const loginPost = await requestWithCookies(cookieJar, loginAction, {
      method: 'POST',
      form: {
        ...loginHidden,
        username,
        password,
        autologin: 'on',
        login: 'Login'
      }
    });
    const errors = extractErrors(loginPost.text);
    if (isChallengePage(loginPost.text)) {
      const err = new Error('phpBB login blocked by security challenge.');
      err.statusCode = 502;
      err.code = 'forum_challenge';
      throw err;
    }
    if (errors.length > 0 && !loginPost.text.includes('mode=logout')) {
      const err = new Error(`phpBB login failed: ${errors.join('; ')}`);
      err.statusCode = 502;
      err.code = 'forum_login_failed';
      throw err;
    }
    return loginPost;
  }

  return {
    baseUrl,
    hasWriteCredentials(overrideUser = '', overridePass = '') {
      const u = overrideUser || botUsername;
      const p = overridePass || botPassword;
      return Boolean(u && p);
    },

    async fetchBoards() {
      const { status, text } = await requestWithCookies(new Map(), 'index.php');
      if (status >= 400) throw new Error(`phpBB HTTP ${status}`);
      if (isChallengePage(text)) throw new Error('phpBB board index gated by anti-bot challenge');
      return parsePhpbbBoards(text, baseUrl);
    },

    async fetchTopics(boardId, { limit = 20 } = {}) {
      const target = boardId
        ? `viewforum.php?f=${encodeURIComponent(boardId)}`
        : 'search.php?search_id=active_topics';
      const { status, text } = await requestWithCookies(new Map(), target);
      if (status >= 400) throw new Error(`phpBB HTTP ${status}`);
      if (isChallengePage(text)) throw new Error('phpBB topic list gated by anti-bot challenge');
      return parsePhpbbTopics(text, boardId, baseUrl).slice(0, limit);
    },

    async fetchTopic(topicId, { boardId = '' } = {}) {
      const { status, text } = await requestWithCookies(new Map(), `viewtopic.php?t=${encodeURIComponent(topicId)}`);
      if (status >= 400) throw new Error(`phpBB HTTP ${status}`);
      if (isChallengePage(text)) throw new Error('phpBB topic view gated by anti-bot challenge');

      const firstPage = parsePhpbbTopicPosts(text, topicId, boardId, baseUrl);
      const maxStart = parseMaxTopicStart(text, topicId);
      if (maxStart > 0) {
        try {
          const lastRes = await requestWithCookies(
            new Map(),
            `viewtopic.php?t=${encodeURIComponent(topicId)}&start=${encodeURIComponent(maxStart)}`
          );
          if (lastRes.status < 400 && !isChallengePage(lastRes.text)) {
            const lastPage = parsePhpbbTopicPosts(lastRes.text, topicId, boardId || firstPage.topic?.boardId || '', baseUrl);
            if (lastPage.posts.length > 0) {
              const seenIds = new Set(firstPage.posts.map((p) => p.id));
              const merged = [...firstPage.posts];
              for (const p of lastPage.posts) {
                if (!seenIds.has(p.id)) {
                  seenIds.add(p.id);
                  merged.push(p);
                }
              }
              const latest = merged[merged.length - 1];
              return {
                topic: {
                  ...(firstPage.topic || lastPage.topic),
                  replies: Math.max(0, merged.length - 1),
                  postCount: merged.length,
                  lastPostAt: latest?.postedAt || firstPage.topic?.lastPostAt || null,
                  updatedAt: latest?.postedAt || firstPage.topic?.updatedAt || null,
                  latestAuthor: latest?.displayAuthor || latest?.author || '',
                  latestExcerpt: latest?.body ? latest.body.slice(0, 240) : ''
                },
                posts: merged
              };
            }
          }
        } catch {
          // Return page 1 cleanly if pagination fetch fails.
        }
      }
      return firstPage;
    },

    async verifyCredentials({ username = botUsername, password = botPassword } = {}) {
      if (!username || !password) return { ok: false, reason: 'missing_credentials' };
      try {
        const jar = new Map();
        const res = await loginSession(jar, username, password);
        const loggedIn = res.text.includes('mode=logout');
        return { ok: loggedIn, username, reason: loggedIn ? 'ok' : 'login_not_confirmed' };
      } catch (err) {
        return { ok: false, username, reason: err.code || 'login_error', message: err.message };
      }
    },

    async createTopic({
      boardId,
      subject,
      message,
      botUsername: overrideUser = '',
      botPassword: overridePass = ''
    }) {
      const activeUser = overrideUser || botUsername;
      const activePass = overridePass || botPassword;
      if (!activeUser || !activePass) {
        const err = new Error('Forum bot credentials are not configured.');
        err.statusCode = 503;
        err.code = 'forum_posting_unavailable';
        throw err;
      }

      const cookieJar = new Map();
      await loginSession(cookieJar, activeUser, activePass);

      const postUrl = `posting.php?mode=post&f=${encodeURIComponent(boardId)}`;
      const postGet = await requestWithCookies(cookieJar, postUrl);
      if (postGet.status >= 400 || isChallengePage(postGet.text)) {
        const err = new Error('Unable to load phpBB new-topic form.');
        err.statusCode = 502;
        err.code = 'forum_post_failed';
        throw err;
      }
      const postForm = extractForm(postGet.text, 'postform');
      const hidden = parsePhpbbFormFields(postForm ? postForm.body : postGet.text);
      if (!hidden.form_token || !hidden.creation_time) {
        const err = new Error('Unable to obtain phpBB topic form token (check bot permissions on board).');
        err.statusCode = 502;
        err.code = 'forum_post_failed';
        throw err;
      }

      if (formDelayMs > 0) await delay(formDelayMs);

      const submitRes = await requestWithCookies(cookieJar, postForm ? postForm.action : postUrl, {
        method: 'POST',
        form: {
          ...hidden,
          subject: String(subject || '').trim().slice(0, 120),
          message: String(message || '').slice(0, 6000),
          post: 'Submit'
        }
      });

      const errors = extractErrors(submitRes.text);
      const messages = extractMessages(submitRes.text);
      if (submitRes.status >= 400 || isChallengePage(submitRes.text) || errors.length > 0) {
        const err = new Error(errors[0] || `phpBB new topic failed with HTTP ${submitRes.status}`);
        err.statusCode = 502;
        err.code = 'forum_post_failed';
        throw err;
      }

      const topicIdMatch =
        submitRes.url.match(/[?&]t=(\d+)/) ||
        submitRes.text.match(/viewtopic\.php\?[^"']*(?:[?&]|&amp;)t=(\d+)/);
      const topicId = topicIdMatch ? String(topicIdMatch[1]) : `live_${Date.now()}`;
      const postIdMatch = submitRes.url.match(/[?&]p=(\d+)/) || submitRes.text.match(/id=["']p(\d+)["']/);
      const postId = postIdMatch ? String(postIdMatch[1]) : `live_${Date.now()}`;
      const pendingApproval = messages.some((m) => /approved by a moderator/i.test(m));
      const now = new Date().toISOString();
      const identity = detectPostIdentity(activeUser, message);
      const topicHref = `${baseUrl}/viewtopic.php?f=${encodeURIComponent(boardId)}&t=${encodeURIComponent(topicId)}`;

      return {
        ok: true,
        pendingApproval,
        topic: {
          id: topicId,
          topicId,
          boardId: String(boardId),
          title: String(subject || '').trim().slice(0, 120),
          author: identity.displayAuthor,
          url: topicHref,
          replies: 0,
          postCount: 1,
          views: 1,
          lastPostAt: now,
          updatedAt: now,
          latestAuthor: identity.displayAuthor,
          excerpt: String(message || '').slice(0, 240),
          latestExcerpt: String(message || '').slice(0, 240)
        },
        post: {
          id: postId,
          topicId,
          boardId: String(boardId),
          author: activeUser,
          displayAuthor: identity.displayAuthor,
          authorKind: identity.authorKind,
          specialistId: identity.specialistId,
          postedAt: now,
          timestamp: now,
          body: String(message || ''),
          url: `${topicHref}#p${encodeURIComponent(postId)}`,
          postUrl: `${topicHref}#p${encodeURIComponent(postId)}`,
          isAiAssistant: identity.isAiAssistant
        }
      };
    },

    async replyToTopic({
      topicId,
      boardId,
      subject = '',
      message,
      botUsername: overrideUser = '',
      botPassword: overridePass = ''
    }) {
      const activeUser = overrideUser || botUsername;
      const activePass = overridePass || botPassword;
      if (!activeUser || !activePass) {
        const err = new Error('Forum bot credentials are not configured.');
        err.statusCode = 503;
        err.code = 'forum_posting_unavailable';
        throw err;
      }

      const cookieJar = new Map();
      await loginSession(cookieJar, activeUser, activePass);

      const replyUrl = `posting.php?mode=reply&f=${encodeURIComponent(boardId)}&t=${encodeURIComponent(topicId)}`;
      const replyGet = await requestWithCookies(cookieJar, replyUrl);
      if (replyGet.status >= 400 || isChallengePage(replyGet.text)) {
        const err = new Error('Unable to load phpBB reply form.');
        err.statusCode = 502;
        err.code = 'forum_post_failed';
        throw err;
      }
      const replyForm = extractForm(replyGet.text, 'postform');
      const replyHidden = parsePhpbbFormFields(replyForm ? replyForm.body : replyGet.text);
      if (!replyHidden.form_token || !replyHidden.creation_time) {
        const err = new Error('Unable to obtain phpBB posting form token (check bot login/permissions).');
        err.statusCode = 502;
        err.code = 'forum_post_failed';
        throw err;
      }

      const defaultSubject =
        (replyForm?.body || '').match(/name=["']subject["'][^>]*value=["']([^"']*)["']/i)?.[1] || '';

      if (formDelayMs > 0) await delay(formDelayMs);

      const replyFormPayload = {
        ...replyHidden,
        message: String(message || '').slice(0, 6000),
        post: 'Submit'
      };
      const resolvedSubject = String(subject || decodeHtmlEntities(defaultSubject)).trim();
      if (resolvedSubject) {
        replyFormPayload.subject = resolvedSubject.slice(0, 120);
      }

      const replyPost = await requestWithCookies(cookieJar, replyForm ? replyForm.action : replyUrl, {
        method: 'POST',
        form: replyFormPayload
      });

      const errors = extractErrors(replyPost.text);
      const messages = extractMessages(replyPost.text);
      if (replyPost.status >= 400 || isChallengePage(replyPost.text) || errors.length > 0) {
        const err = new Error(errors[0] || `phpBB reply failed with HTTP ${replyPost.status}`);
        err.statusCode = 502;
        err.code = 'forum_post_failed';
        throw err;
      }

      const postIdMatch = replyPost.url.match(/[?&]p=(\d+)/) || replyPost.text.match(/id=["']p(\d+)["']/);
      const postId = postIdMatch ? String(postIdMatch[1]) : `live_${Date.now()}`;
      const pendingApproval = messages.some((m) => /approved by a moderator/i.test(m));
      const now = new Date().toISOString();
      const identity = detectPostIdentity(activeUser, message);
      const postHref = `${baseUrl}/viewtopic.php?t=${encodeURIComponent(topicId)}#p${encodeURIComponent(postId)}`;

      return {
        id: postId,
        topicId: String(topicId),
        boardId: String(boardId),
        author: activeUser,
        displayAuthor: identity.displayAuthor,
        authorKind: identity.authorKind,
        specialistId: identity.specialistId,
        postedAt: now,
        timestamp: now,
        body: String(message || ''),
        url: postHref,
        postUrl: postHref,
        pendingApproval,
        isAiAssistant: identity.isAiAssistant
      };
    }
  };
}

export function createForumBridge({
  store,
  forumBaseUrl = process.env.TACHOS_FORUM_URL || 'https://tachos.co.uk/forum',
  aiBoardId = process.env.TACHOS_AI_BOARD_ID || '',
  aiBoardIds = process.env.TACHOS_AI_BOARD_IDS || '',
  botUsername = process.env.TACHOS_PHPBB_BOT_USER || '',
  botPassword = process.env.TACHOS_PHPBB_BOT_PASS || '',
  cacheTtlMs = 60_000,
  liveEnabled,
  forumClientFactory,
  fetchImpl = globalThis.fetch
} = {}) {
  const authorizedBoardIds = parseAuthorizedBoardIds(aiBoardId, aiBoardIds);
  const authorizedSet = new Set(authorizedBoardIds);
  const primaryAiBoardId = authorizedBoardIds[0] || '';
  const allowLive =
    typeof liveEnabled === 'boolean'
      ? liveEnabled
      : Boolean(forumClientFactory) || Boolean(store && store.dbPath !== ':memory:');

  const cache = new Map();
  let clientInstance = null;

  function getClient() {
    if (!clientInstance) {
      clientInstance =
        typeof forumClientFactory === 'function'
          ? forumClientFactory({
              forumBaseUrl,
              aiBoardId: primaryAiBoardId,
              aiBoardIds: authorizedBoardIds,
              botUsername,
              botPassword,
              fetchImpl
            })
          : createPhpbbClient({ forumBaseUrl, botUsername, botPassword, fetchImpl });
    }
    return clientInstance;
  }

  function isAuthorizedWriteBoard(boardId) {
    const clean = String(boardId || '').trim();
    return Boolean(clean && authorizedSet.has(clean));
  }

  function getCached(key) {
    const entry = cache.get(key);
    if (!entry) return null;
    if (Date.now() >= entry.expiresAt) {
      cache.delete(key);
      return null;
    }
    return entry.value;
  }

  function setCached(key, value) {
    cache.set(key, { value, expiresAt: Date.now() + cacheTtlMs });
  }

  function enrichPost(post) {
    const identity = detectPostIdentity(post.author, post.body);
    return {
      ...post,
      displayAuthor: post.displayAuthor || identity.displayAuthor,
      authorKind: post.authorKind || identity.authorKind,
      specialistId: post.specialistId ?? identity.specialistId,
      isAiAssistant: Boolean(post.isAiAssistant || identity.isAiAssistant),
      timestamp: post.timestamp || post.postedAt || null,
      postUrl: post.postUrl || post.url || `${String(forumBaseUrl).replace(/\/+$/, '')}/viewtopic.php?t=${encodeURIComponent(post.topicId)}`
    };
  }

  function enrichTopic(topic, boardMap, posts = null) {
    const bId = String(topic.boardId || '');
    const board = boardMap.get(bId);
    const isAi = isAuthorizedWriteBoard(bId) || Boolean(board?.isAiBoard);
    const postList = Array.isArray(posts) ? posts.map(enrichPost) : null;
    const latestPost = postList && postList.length > 0 ? postList[postList.length - 1] : null;
    const postCount =
      typeof topic.postCount === 'number'
        ? topic.postCount
        : postList
          ? postList.length
          : (Number(topic.replies) || 0) + 1;
    const latestAuthor =
      topic.latestAuthor ||
      latestPost?.displayAuthor ||
      latestPost?.author ||
      topic.author ||
      '';
    const latestExcerpt =
      topic.latestExcerpt ||
      (latestPost?.body ? latestPost.body.slice(0, 240) : '') ||
      topic.excerpt ||
      '';
    const updatedAt = topic.updatedAt || latestPost?.postedAt || topic.lastPostAt || null;

    const enriched = {
      ...topic,
      id: String(topic.id),
      topicId: String(topic.topicId || topic.id),
      boardId: bId,
      boardName: board?.name || (isAi ? 'AI Technical Desk' : 'Technical Forum'),
      isAiBoard: isAi,
      canReply: Boolean(isAi && allowLive && getClient().hasWriteCredentials()),
      postCount,
      latestAuthor,
      latestExcerpt,
      updatedAt
    };
    if (postList) {
      enriched.posts = postList;
    }
    return enriched;
  }

  function clearTopicCaches(topicId = '') {
    if (topicId) cache.delete(`topic:${topicId}`);
    for (const key of cache.keys()) {
      if (key.startsWith('topics:') || key === 'boards') cache.delete(key);
    }
  }

  return {
    aiBoardId: primaryAiBoardId || null,
    aiBoardIds: authorizedBoardIds,
    forumBaseUrl: String(forumBaseUrl).replace(/\/+$/, ''),
    allowLive,
    isAuthorizedWriteBoard,

    clearCache() {
      cache.clear();
    },

    canPostToBoard(boardId = primaryAiBoardId) {
      return Boolean(isAuthorizedWriteBoard(boardId) && allowLive && getClient().hasWriteCredentials());
    },

    async listBoards() {
      const cacheKey = 'boards';
      const cached = getCached(cacheKey);
      if (cached) {
        return {
          boards: cached,
          source: 'cache',
          aiBoardId: primaryAiBoardId || null,
          aiBoardIds: authorizedBoardIds,
          forumUrl: String(forumBaseUrl).replace(/\/+$/, '')
        };
      }

      if (allowLive) {
        try {
          const liveBoards = await getClient().fetchBoards();
          const enriched = liveBoards.map((b) => ({
            ...b,
            isAiBoard: isAuthorizedWriteBoard(b.id)
          }));
          if (store && enriched.length > 0) {
            store.upsertForumBoards(enriched, primaryAiBoardId);
          }
          setCached(cacheKey, enriched);
          return {
            boards: enriched,
            source: 'live',
            aiBoardId: primaryAiBoardId || null,
            aiBoardIds: authorizedBoardIds,
            forumUrl: String(forumBaseUrl).replace(/\/+$/, '')
          };
        } catch {
          // Fall back cleanly to SQLite cache.
        }
      }

      const fallbackBoards = (store ? store.listForumBoards() : []).map((b) => ({
        ...b,
        isAiBoard: Boolean(b.isAiBoard || isAuthorizedWriteBoard(b.id))
      }));
      return {
        boards: fallbackBoards,
        source: allowLive ? 'sqlite_fallback' : 'sqlite',
        aiBoardId: primaryAiBoardId || null,
        aiBoardIds: authorizedBoardIds,
        forumUrl: String(forumBaseUrl).replace(/\/+$/, '')
      };
    },

    async listTopics({ boardId = '', limit = 20 } = {}) {
      const normalizedBoardId = boardId ? String(boardId).trim() : '';
      const parsedLimit = Math.max(1, Math.min(Number(limit) || 20, 100));
      const cacheKey = `topics:${normalizedBoardId || 'all'}:${parsedLimit}`;
      const cached = getCached(cacheKey);
      const boardsRes = await this.listBoards();
      const boards = boardsRes.boards || [];
      const boardMap = new Map(boards.map((b) => [String(b.id), b]));

      if (cached) {
        return {
          topics: cached,
          boards,
          forumUrl: String(forumBaseUrl).replace(/\/+$/, ''),
          aiBoardId: primaryAiBoardId || null,
          aiBoardIds: authorizedBoardIds,
          canCreateTopic: this.canPostToBoard(normalizedBoardId || primaryAiBoardId),
          source: 'cache',
          boardId: normalizedBoardId || null
        };
      }

      if (allowLive) {
        try {
          const client = getClient();
          let liveTopics = [];
          if (normalizedBoardId) {
            liveTopics = await client.fetchTopics(normalizedBoardId, { limit: parsedLimit });
          } else {
            const targetBoards = boards.slice(0, 8);
            if (targetBoards.length > 0) {
              for (const b of targetBoards) {
                try {
                  const boardTopics = await client.fetchTopics(b.id, { limit: parsedLimit });
                  liveTopics.push(...boardTopics);
                } catch {
                  // Continue reading remaining boards cleanly.
                }
              }
            } else {
              liveTopics = await client.fetchTopics('', { limit: parsedLimit });
            }
          }
          const deduped = [];
          const seen = new Set();
          for (const topic of liveTopics) {
            if (!topic?.id || seen.has(String(topic.id))) continue;
            seen.add(String(topic.id));
            deduped.push(topic);
          }
          const sliced = deduped.slice(0, parsedLimit);
          if (store && sliced.length > 0) {
            store.upsertForumTopics(sliced);
          }
          const enrichedTopics = sliced.map((t) => enrichTopic(t, boardMap));
          setCached(cacheKey, enrichedTopics);
          return {
            topics: enrichedTopics,
            boards,
            forumUrl: String(forumBaseUrl).replace(/\/+$/, ''),
            aiBoardId: primaryAiBoardId || null,
            aiBoardIds: authorizedBoardIds,
            canCreateTopic: this.canPostToBoard(normalizedBoardId || primaryAiBoardId),
            source: 'live',
            boardId: normalizedBoardId || null
          };
        } catch {
          // Fall back cleanly to SQLite cache.
        }
      }

      const fallbackTopics = (
        store ? store.listForumTopics({ boardId: normalizedBoardId || undefined, limit: parsedLimit }) : []
      ).map((t) => enrichTopic(t, boardMap));
      return {
        topics: fallbackTopics,
        boards,
        forumUrl: String(forumBaseUrl).replace(/\/+$/, ''),
        aiBoardId: primaryAiBoardId || null,
        aiBoardIds: authorizedBoardIds,
        canCreateTopic: this.canPostToBoard(normalizedBoardId || primaryAiBoardId),
        source: allowLive ? 'sqlite_fallback' : 'sqlite',
        boardId: normalizedBoardId || null
      };
    },

    async getTopic(topicId) {
      const normalizedId = String(topicId || '').trim();
      if (!normalizedId) return { topic: null, posts: [], source: 'sqlite' };

      const cacheKey = `topic:${normalizedId}`;
      const cached = getCached(cacheKey);
      if (cached) {
        return { ...cached, source: 'cache' };
      }

      const boardsRes = await this.listBoards();
      const boardMap = new Map((boardsRes.boards || []).map((b) => [String(b.id), b]));

      if (allowLive) {
        try {
          const existing = store ? store.getForumTopic(normalizedId) : null;
          const result = await getClient().fetchTopic(normalizedId, { boardId: existing?.boardId || '' });
          if (result && (result.topic || (result.posts && result.posts.length > 0))) {
            if (store) {
              if (result.topic) store.upsertForumTopics([result.topic]);
              if (Array.isArray(result.posts) && result.posts.length > 0) {
                store.upsertForumPosts(result.posts);
              }
            }
            const enrichedPosts = (result.posts || []).map(enrichPost);
            const enrichedTopic = result.topic ? enrichTopic(result.topic, boardMap, enrichedPosts) : null;
            const payload = { topic: enrichedTopic, posts: enrichedPosts };
            setCached(cacheKey, payload);
            return { ...payload, source: 'live' };
          }
        } catch {
          // Fall back to SQLite.
        }
      }

      const storedTopic = store ? store.getForumTopic(normalizedId) : null;
      const storedPosts = (store ? store.listForumPosts(normalizedId) : []).map(enrichPost);
      const enrichedTopic = storedTopic ? enrichTopic(storedTopic, boardMap, storedPosts) : null;
      return {
        topic: enrichedTopic,
        posts: storedPosts,
        source: allowLive ? 'sqlite_fallback' : 'sqlite'
      };
    },

    async createTopic({
      boardId = primaryAiBoardId,
      subject = '',
      message = '',
      authorName = '',
      botUsername: overrideUser = '',
      botPassword: overridePass = ''
    } = {}) {
      const resolvedBoardId = String(boardId || primaryAiBoardId || '').trim();
      if (!isAuthorizedWriteBoard(resolvedBoardId)) {
        const err = new Error('New topics via the bridge are restricted to authorised TACHOS AI technical boards.');
        err.statusCode = 403;
        err.code = 'read_only_board';
        throw err;
      }

      const cleanSubject = String(subject || '').trim();
      const cleanMessage = String(message || '').trim();
      if (cleanSubject.length < 4 || cleanSubject.length > 120) {
        const err = new Error('Topic subject must be between 4 and 120 characters.');
        err.statusCode = 400;
        err.code = 'invalid_subject';
        throw err;
      }
      if (cleanMessage.length < 5 || cleanMessage.length > 6000) {
        const err = new Error('Topic message must be between 5 and 6000 characters.');
        err.statusCode = 400;
        err.code = 'invalid_message';
        throw err;
      }
      if (!allowLive) {
        const err = new Error('Live forum posting is disabled in offline mode.');
        err.statusCode = 503;
        err.code = 'forum_posting_unavailable';
        throw err;
      }

      const cleanAuthor = String(authorName || '').trim().slice(0, 80);
      const formattedMessage = cleanAuthor
        ? `[Posted via tachos.co.uk by ${cleanAuthor}]\n\n${cleanMessage}`
        : cleanMessage;

      const created = await getClient().createTopic({
        boardId: resolvedBoardId,
        subject: cleanSubject,
        message: formattedMessage,
        botUsername: overrideUser,
        botPassword: overridePass
      });

      if (store) {
        if (created.topic) store.upsertForumTopics([created.topic]);
        if (created.post) store.upsertForumPosts([created.post]);
      }
      clearTopicCaches(created.topic?.id);

      const boardsRes = await this.listBoards();
      const boardMap = new Map((boardsRes.boards || []).map((b) => [String(b.id), b]));
      const enrichedPost = enrichPost(created.post);
      const enrichedTopic = enrichTopic(created.topic, boardMap, [enrichedPost]);

      return {
        ok: true,
        pendingApproval: Boolean(created.pendingApproval),
        boardId: resolvedBoardId,
        topicId: enrichedTopic.id,
        topic: enrichedTopic,
        post: enrichedPost
      };
    },

    async replyToTopic({
      topicId,
      boardId = '',
      subject = '',
      message = '',
      authorName = '',
      botUsername: overrideUser = '',
      botPassword: overridePass = ''
    } = {}) {
      const normalizedTopicId = String(topicId || '').trim();
      if (!normalizedTopicId) {
        const err = new Error('topicId is required.');
        err.statusCode = 400;
        err.code = 'invalid_request';
        throw err;
      }

      let resolvedBoardId = boardId ? String(boardId).trim() : '';
      if (!resolvedBoardId && store) {
        const storedTopic = store.getForumTopic(normalizedTopicId);
        if (storedTopic?.boardId) {
          resolvedBoardId = String(storedTopic.boardId);
        }
      }
      if (!resolvedBoardId && allowLive) {
        try {
          const liveTopicRes = await this.getTopic(normalizedTopicId);
          if (liveTopicRes?.topic?.boardId) {
            resolvedBoardId = String(liveTopicRes.topic.boardId);
          }
        } catch {
          // Keep empty so guard rejects safely.
        }
      }

      if (!isAuthorizedWriteBoard(resolvedBoardId)) {
        const err = new Error('Posting is restricted to authorised TACHOS AI technical boards.');
        err.statusCode = 403;
        err.code = 'read_only_board';
        throw err;
      }

      const cleanMessage = String(message || '').trim();
      if (cleanMessage.length < 5 || cleanMessage.length > 6000) {
        const err = new Error('Reply message must be between 5 and 6000 characters.');
        err.statusCode = 400;
        err.code = 'invalid_message';
        throw err;
      }

      if (!allowLive) {
        const err = new Error('Live forum posting is disabled in offline mode.');
        err.statusCode = 503;
        err.code = 'forum_posting_unavailable';
        throw err;
      }

      const cleanAuthor = String(authorName || '').trim().slice(0, 80);
      const formattedMessage = cleanAuthor
        ? `[Posted via tachos.co.uk by ${cleanAuthor}]\n\n${cleanMessage}`
        : cleanMessage;

      const post = await getClient().replyToTopic({
        topicId: normalizedTopicId,
        boardId: resolvedBoardId,
        subject,
        message: formattedMessage,
        botUsername: overrideUser,
        botPassword: overridePass
      });

      const enrichedPost = enrichPost(post);
      if (store && enrichedPost) {
        store.upsertForumPosts([enrichedPost]);
      }
      clearTopicCaches(normalizedTopicId);

      const refreshed = await this.getTopic(normalizedTopicId);

      return {
        ok: true,
        topicId: normalizedTopicId,
        boardId: resolvedBoardId,
        post: enrichedPost,
        topic: refreshed.topic
      };
    }
  };
}
