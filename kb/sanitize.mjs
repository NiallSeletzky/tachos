// Single-source-of-truth HTML/BBCode/Markdown/Boilerplate sanitizer for TACHOS KB.
// Zero external dependencies; preserves legitimate technical inequalities (e.g. "x < 5 && y > 2" or "<rack-id>").

export const HTML_ENTITIES = Object.freeze({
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
  '&rdquo;': '”',
  '&hellip;': '…',
  '&pound;': '£',
  '&euro;': '€',
  '&deg;': '°',
  '&micro;': 'µ',
  '&bull;': '•',
  '&middot;': '·',
  '&times;': '×',
  '&minus;': '−',
  '&copy;': '©',
  '&reg;': '®',
  '&trade;': '™'
});

const KNOWN_HTML_TAG_NAMES =
  'p|br|div|span|b|strong|i|em|u|s|del|ins|a|ul|ol|li|dl|dt|dd|h[1-6]|blockquote|pre|code|table|thead|tbody|tfoot|tr|td|th|img|hr|figure|figcaption|section|article|aside|header|footer|nav|main|font|center|small|sup|sub|mark|abbr|time|script|style|iframe|object|embed|svg|form|input|button|select|option|textarea|label|meta|link';

const KNOWN_HTML_BLOCK_BREAK_RE = new RegExp(
  `<(?:br\\s*/?|/(?:p|div|li|blockquote|h[1-6]|tr|section|article|header|footer|pre|ul|ol|table))\\s*>`,
  'gi'
);
const KNOWN_HTML_OPEN_BLOCK_RE = /<(?:p|div|li|blockquote|h[1-6]|tr|section|article|pre|ul|ol)\b[^>]*>/gi;
const KNOWN_HTML_TAG_RE = new RegExp(`</?(?:${KNOWN_HTML_TAG_NAMES})(?:\\s[^>]*)?/?>`, 'gi');
const TRAILING_TRUNCATED_HTML_TAG_RE = new RegExp(`</?(?:${KNOWN_HTML_TAG_NAMES})(?:\\s[^>]*)?$`, 'i');

function decodeHtmlEntitiesOnce(input) {
  return String(input || '')
    .replace(/&[a-z0-9#x]+;/gi, (match) => {
      const lower = match.toLowerCase();
      if (Object.prototype.hasOwnProperty.call(HTML_ENTITIES, lower)) {
        return HTML_ENTITIES[lower];
      }
      const dec = lower.match(/^&#(\d+);$/);
      if (dec) {
        const cp = Number(dec[1]);
        if (Number.isInteger(cp) && cp >= 0x20 && cp <= 0x10ffff && !(cp >= 0xd800 && cp <= 0xdfff)) {
          return String.fromCodePoint(cp);
        }
        return '';
      }
      const hex = lower.match(/^&#x([0-9a-f]+);$/);
      if (hex) {
        const cp = parseInt(hex[1], 16);
        if (Number.isInteger(cp) && cp >= 0x20 && cp <= 0x10ffff && !(cp >= 0xd800 && cp <= 0xdfff)) {
          return String.fromCodePoint(cp);
        }
        return '';
      }
      return match;
    });
}

/**
 * Pure bounded HTML entity decoder (max 2 passes for double-encoded RSS entities like &amp;lt;p&amp;gt;).
 */
export function decodeHtmlEntities(input) {
  if (!input || typeof input !== 'string') return '';
  const pass1 = decodeHtmlEntitiesOnce(input);
  if (pass1 === input || !pass1.includes('&')) return pass1;
  return decodeHtmlEntitiesOnce(pass1);
}

/**
 * Safely strips real & entity-encoded HTML tags while preserving technical inequalities
 * like "latency < 5ms and util > 80%" or placeholder syntax like "<rack-id>".
 */
export function stripHtmlSafe(input) {
  if (!input || typeof input !== 'string') return '';
  let text = input
    .replace(/\r\n?/g, '\n')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(KNOWN_HTML_BLOCK_BREAK_RE, '\n')
    .replace(KNOWN_HTML_OPEN_BLOCK_RE, '\n')
    .replace(KNOWN_HTML_TAG_RE, ' ');

  // Decode up to 2 passes (handles Wagtail RSS &lt;p data-block-key="..."&gt;)
  text = decodeHtmlEntities(text);

  // Strip only known HTML tag names after decoding (never greedy /<[^>]+>/g)
  text = text
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(KNOWN_HTML_BLOCK_BREAK_RE, '\n')
    .replace(KNOWN_HTML_OPEN_BLOCK_RE, '\n')
    .replace(KNOWN_HTML_TAG_RE, ' ')
    .replace(TRAILING_TRUNCATED_HTML_TAG_RE, '');

  return text
    .replace(/\r/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Strips phpBB BBCode tags cleanly (including truncated trailing fragments like "[url=https://ww").
 */
export function stripBbcode(input, { keepLinksAsMarkdown = false } = {}) {
  if (!input || typeof input !== 'string') return '';
  let text = input;

  text = text.replace(/\[url=([^\]]+)\]([\s\S]*?)\[\/url\]/gi, (_, href, label) => {
    const cleanHref = String(href || '').trim();
    const cleanLabel = String(label || '').trim();
    if (keepLinksAsMarkdown && /^https?:\/\//i.test(cleanHref)) {
      return `[${cleanLabel || cleanHref}](${cleanHref})`;
    }
    return cleanLabel || cleanHref;
  });

  text = text.replace(/\[url\]([\s\S]*?)\[\/url\]/gi, (_, href) => String(href || '').trim());

  // Unwrap or strip [quote] blocks
  text = text.replace(/\[quote(?:="([^"]*)")?\]([\s\S]*?)\[\/quote\]/gi, (_, author, inner) => {
    const cleanInner = String(inner || '').trim();
    if (!cleanInner) return '';
    return author ? `${author}: ${cleanInner}` : cleanInner;
  });

  if (keepLinksAsMarkdown) {
    text = text
      .replace(/\[b\]([\s\S]*?)\[\/b\]/gi, '**$1**')
      .replace(/\[i\]([\s\S]*?)\[\/i\]/gi, '*$1*')
      .replace(/\[code\]([\s\S]*?)\[\/code\]/gi, '`$1`');
  }

  text = text
    .replace(/\[\/?(?:b|i|u|s|code|quote|list|color|size|img|center|url)(?:=[^\]]*)?\]/gi, '')
    .replace(/\[\*\]/g, '- ')
    .replace(/\[(?:url|quote|b|i|u|code|size|color)(?:=[^\]]*)?$/i, '');

  return text.trim();
}

const BOT_BANNER_LINE_RE =
  /^\[(?:[A-Za-z0-9_]+(?:_AI|_Bot)|TACHOS\s+AI\s+Technical\s+Assistant)[^\]]*\]\s*/gim;
const SPECIALIST_TITLE_PREFIX_RE =
  /^\[(?:Fibre Expert|NVIDIA Networking|Cisco Generalist|Rack & Cooling|Project Delivery|Docs & Handover|Industry News|News)\]\s*/i;
const SUMMARY_BOILERPLATE_PREFIX_RE =
  /^AI-drafted engineering summary\s*\([^)]*\):\s*/i;
const BOT_AUTHOR_PREFIX_RE =
  /^(?:Net_Bot|Cable_Bot|Rack_Bot|PM_Bot|Doc_Bot|News_Bot|TachosAI|FibreOptics_AI|NvidiaNet_AI|CiscoOps_AI|RackThermal_AI|DeliveryQA_AI|NewsWire_AI)\s*:\s*/gim;

export function stripBotBoilerplate(input, { stripTitlePrefix = true } = {}) {
  if (!input || typeof input !== 'string') return '';
  let text = input
    .replace(SUMMARY_BOILERPLATE_PREFIX_RE, '')
    .replace(BOT_BANNER_LINE_RE, '')
    .replace(BOT_AUTHOR_PREFIX_RE, '');
  if (stripTitlePrefix) {
    text = text.replace(SPECIALIST_TITLE_PREFIX_RE, '');
  }
  return text.trim();
}

export function truncateClean(text, maxLen = 240) {
  const clean = String(text || '').trim();
  if (!maxLen || clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, Math.max(1, maxLen - 1));
  const lastSpace = sliced.lastIndexOf(' ');
  const boundary = lastSpace >= Math.floor(maxLen * 0.65) ? sliced.slice(0, lastSpace) : sliced;
  return `${boundary.replace(/[,:;.\-\s]+$/, '')}…`;
}

/**
 * Plain-text sanitizer for metadata fields (title, summary, standards[], deliverables[], checklist[], excerpts).
 */
export function sanitizePlainText(raw, maxLen = 0) {
  if (!raw || typeof raw !== 'string') return '';
  let text = stripHtmlSafe(raw);
  text = stripBbcode(text, { keepLinksAsMarkdown: false });
  text = stripBotBoilerplate(text, { stripTitlePrefix: true });
  text = text
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  return maxLen > 0 ? truncateClean(text, maxLen) : text;
}

/**
 * Canonical Markdown body sanitizer: removes raw HTML/BBCode/bot banners while preserving
 * clean headings (with guaranteed blank-line separation), lists, bold, code, and links.
 */
export function sanitizeMarkdownBody(raw) {
  if (!raw || typeof raw !== 'string') return '';
  let text = stripHtmlSafe(raw);
  text = stripBbcode(text, { keepLinksAsMarkdown: true });
  text = stripBotBoilerplate(text, { stripTitlePrefix: false });
  text = text
    .replace(/\r\n?/g, '\n')
    .replace(/([^\n])\n(#{1,4}\s+)/g, '$1\n\n$2')
    .replace(/(#{1,4}[^\n]+)\n([^\n])/g, '$1\n\n$2')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return text;
}

function sanitizeStringList(list, maxItemLen = 260) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const raw of list) {
    const clean = sanitizePlainText(String(raw || ''), maxItemLen);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

/**
 * Normalizes a KB article object for safe write-time storage and read-time API serialization.
 */
export function normalizeArticle(article) {
  if (!article || typeof article !== 'object') return article;
  return {
    ...article,
    title: sanitizePlainText(article.title || '', 180) || String(article.title || '').trim(),
    summary: sanitizePlainText(article.summary || '', 260),
    standards: sanitizeStringList(article.standards, 260),
    deliverables: sanitizeStringList(article.deliverables, 220),
    checklist: sanitizeStringList(article.checklist, 300),
    body: sanitizeMarkdownBody(article.body || '')
  };
}

/**
 * Detects degraded v1 fallback boilerplate, "No coverage in TACHOS sources" outputs,
 * and low-value attachment/TBD forum stubs.
 */
export function hasDegradedBoilerplate(text) {
  const clean = String(text || '');
  if (!clean.trim()) return true;
  if (/no\s+(?:relevant\s+technical\s+development\s+)?coverage/i.test(clean)) return true;
  if (/contain(?:s)?\s+(?:zero|no)\s+(?:technical\s+)?(?:coverage|information)\s+on/i.test(clean)) return true;
  if (/no\s+direct\s+match\s+was\s+found\s+in\s+the\s+current\s+tachos/i.test(clean)) return true;
  if (/\bdownloaded\s+\d+\s+times\b/i.test(clean) && clean.length < 360) return true;
  return false;
}

export function isLowValueForumStub(title = '', body = '') {
  const cleanBody = sanitizePlainText(body);
  const cleanTitle = sanitizePlainText(title);
  const wordCount = cleanBody ? cleanBody.split(/\s+/).filter(Boolean).length : 0;
  if (cleanBody.length < 120 || wordCount < 20) return true;
  if (/^\s*(?:couple of guides|project outline|documentation standards tbd|some useful com+ands|tbd|todo|test(?:\s+post)?)\b/i.test(cleanBody)) {
    return true;
  }
  if (/\.(?:zip|rar|7z|tar\.gz|pdf)\b/i.test(cleanBody) && /\bdownloaded\s+\d+\s+times\b/i.test(cleanBody)) {
    return true;
  }
  if (/^standards$/i.test(cleanTitle) && cleanBody.length < 180) return true;
  return false;
}

/**
 * Word-boundary safe keyword matcher for short/ambiguous codes (<=4 chars or alphanumeric tokens).
 */
export function matchesKeyword(haystackLower, keyword) {
  const kw = String(keyword || '').toLowerCase().trim();
  if (!kw) return false;
  if (kw.length > 4 && (kw.includes(' ') || kw.includes('-'))) {
    return haystackLower.includes(kw);
  }
  if (kw.length <= 4 || /^[a-z0-9]+$/i.test(kw)) {
    const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?<![a-z0-9])${escaped}(?![a-z0-9])`, 'i');
    return re.test(haystackLower);
  }
  return haystackLower.includes(kw);
}

const OFF_TOPIC_OR_SPONSORED_PATTERNS = [
  /^\s*sponsored\b/i,
  /\bsponsored\s*[:|-]/i,
  /\badvertorial\b/i,
  /\bpartner\s+content\b/i,
  /\bpaid\s+post\b/i,
  /\bbrand\s+voice\b/i,
  /\/sponsored\//i,
  /\/advertorial\//i,
  /\b(?:serve\s+more\s+shoppers|retail\s+ai\s+assistant|e-?commerce\s+shoppers?|geforce\s+rtx|gaming\s+gpu)\b/i
];

export function isSponsoredOrOffTopicNoise({ title = '', summary = '', url = '' } = {}) {
  const combined = `${stripHtmlSafe(String(title || ''))} ${stripHtmlSafe(String(summary || ''))} ${String(url || '')}`;
  return OFF_TOPIC_OR_SPONSORED_PATTERNS.some((re) => re.test(combined));
}
