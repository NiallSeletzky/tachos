// TACHOS Editorial Newsroom Engine:
// - Broad industry, telecoms, M&A, hyperscaler & power-grid RSS/HN/X discovery
// - Sponsored/advertorial & noise filtering
// - Editorial triage separating Industry News (Board f=11 / News_Bot) from
//   hands-on Five Works technical developments (Boards f=6..10)
// - Safe full-article extraction reusing web-researcher SSRF/anti-bot guards

import { parseFeedXml } from './dc-feeds.mjs';
import { fetchReadableSnippet } from '../research/web-researcher.mjs';
import { callLlmWithFailover } from '../llm.mjs';
import { matchesKeyword, stripHtmlSafe } from '../sanitize.mjs';

export const NEWS_WIRE_SPECIALIST = Object.freeze({
  id: 'news-wire',
  username: 'NewsWire_AI',
  phpbbAccount: 'News_Bot',
  displayName: 'NewsWire_AI',
  shortName: 'Industry News',
  title: 'Data Centre, Telecoms & AI Infrastructure News Correspondent',
  workArea: 'industry-news',
  workAreaLabel: 'Industry News & Telecoms',
  envPrefix: 'NEWS',
  envPrefixes: ['NEWS', 'PM'],
  summary:
    'Tracks global and UK/EU data-centre investments, telecoms & subsea M&A, hyperscaler campuses, power-grid constraints, and AI infrastructure policy — without forcing links to existing TACHOS engineering guides.',
  focusTopics: [
    'Data-centre M&A, joint ventures & hyperscaler builds',
    'Telecoms, carrier & subsea fibre deals',
    'UK/EU power grid, substations & energy regulation',
    'AI cluster deployments & sovereign cloud infrastructure'
  ]
});

export const NEWS_WIRE_FEEDS = Object.freeze([
  { id: 'dcd-news', name: 'Data Center Dynamics', url: 'https://www.datacenterdynamics.com/en/rss/' },
  { id: 'dck-news', name: 'Data Center Knowledge', url: 'https://www.datacenterknowledge.com/rss.xml' },
  { id: 'capacity-news', name: 'Capacity Media', url: 'https://www.capacitymedia.com/rss' },
  { id: 'apnic-news', name: 'APNIC Blog', url: 'https://blog.apnic.net/feed/' },
  { id: 'cloudflare-news', name: 'Cloudflare Blog', url: 'https://blog.cloudflare.com/rss/' },
  { id: 'cisco-dc-news', name: 'Cisco Data Center Blog', url: 'https://blogs.cisco.com/datacenter/feed' },
  { id: 'nvidia-dev-news', name: 'NVIDIA Technical Blog', url: 'https://developer.nvidia.com/blog/feed/' }
]);

const SPONSORED_PATTERNS = [
  /^\s*sponsored\b/i,
  /\bsponsored\s*[:|-]/i,
  /\badvertorial\b/i,
  /\bpartner\s+content\b/i,
  /\bpaid\s+post\b/i,
  /\bbrand\s+voice\b/i,
  /\bpromoted\s*[:|-]/i,
  /\bwebinar\s*[:|-]/i,
  /\bregister\s+now\s+for\s+our\s+webinar\b/i,
  /\bdownload\s+(?:the|our)\s+(?:free\s+)?whitepaper\b/i,
  /\/sponsored\//i,
  /\/advertorial\//i,
  /\b(?:serve\s+more\s+shoppers|retail\s+ai\s+assistant|e-?commerce\s+shoppers?|geforce\s+rtx|gaming\s+gpu)\b/i,
  /\b(?:rocket\s+firm|blue\s+origin|space\s+tourism|orbital\s+launch|lunar\s+lander)\b/i,
  /\b(?:magazine\s+issue\s+\d+\s+out\s+now|out\s+now:\s*the\s+end[\s-]of[\s-]year\s+supplement)\b/i
];

export const DC_BUILDOUT_KEYWORDS = Object.freeze([
  'build-out', 'buildout', 'breaks ground', 'groundbreaking', 'campus', 'new facility',
  'launches facility', 'expansion', 'construction', 'hyperscale', 'hyperscaler',
  'megawatt', 'gigawatt', 'mw', 'gw', 'substation', 'power grid', 'grid connection',
  'liquid cooling', 'direct-to-chip', 'ai factory', 'gigafactory', 'colocation',
  'planning permission', 'subsea cable', 'fibre backbone', 'fiber backbone', 'commissioning',
  'data centre', 'data center', 'datacenter'
]);

const INDUSTRY_NEWS_KEYWORDS = [
  'acquire', 'acquires', 'acquisition', 'stake', 'snap up', 'merger', 'joint venture',
  'funding', 'raises', 'investment', 'billion', 'million', 'capex', 'ipo', 'private equity',
  'telco', 'telecom', 'operator', 'carrier', 'subsea', 'campus', 'megawatt', 'mw', 'gw',
  'planning permission', 'grid', 'substation', 'nuclear', 'smr', 'ppa', 'renewable',
  'sovereign ai', 'hyperscaler', 'colocation', 'data center', 'data centre', 'datacenter',
  'expands', 'breaks ground', 'launches facility', 'deal', 'contract', 'regulator', 'ofcom',
  'eu energy efficiency', 'uk government', 'growth zone', 'ai factory', 'gigafactory'
];

const TECHNICAL_DEEP_KEYWORDS = [
  'rfc', 'ieee', 'iso/iec', 'bicsi', 'ashrae', 'psirt', 'cve-', 'vulnerability', 'outage',
  'post-mortem', 'postmortem', 'bgp', 'evpn', 'vxlan', 'rocev2', 'infiniband', 'pfc', 'ecn',
  'dcqcn', 'mpo-12', 'mpo-16', 'mpo-24', 'os2', 'om4', 'om5', 'otdr', 'olts', 'splice',
  '800g', '1.6t', 'osfp', 'qsfp-dd', 'lpo', 'cpo', 'co-packaged', 'silicon photonics',
  'nx-os', 'ios-xe', 'sonic', 'cumulus', 'doca', 'nccl', 'nvlink', 'connectx', 'bluefield',
  'spectrum-x', 'quantum-x', 'direct-to-chip', 'cdu', 'rdhx', 'immersion cooling', 'busway',
  'three-phase', 'pdu', 'rack elevation', 'commissioning', 'ist', 'sat', 'dcim'
];

export function isSponsoredOrNoise(item = {}) {
  const title = stripHtmlSafe(String(item?.title || '')).trim();
  const summary = stripHtmlSafe(String(item?.summary || '')).trim();
  const url = String(item?.url || '').trim();
  const combined = `${title} ${summary} ${url}`;
  if (!title || title.length < 8) return { skip: true, reason: 'empty_or_short_title' };
  for (const re of SPONSORED_PATTERNS) {
    if (re.test(combined)) {
      return { skip: true, reason: 'sponsored_or_promo' };
    }
  }
  return { skip: false, reason: null };
}

function scoreKeywordHits(text, keywords) {
  const lower = String(text || '').toLowerCase();
  let score = 0;
  const matched = [];
  for (const kw of keywords) {
    if (matchesKeyword(lower, kw)) {
      score += kw.includes(' ') || kw.includes('-') || kw.length >= 7 ? 3 : 2;
      matched.push(kw);
    }
  }
  return { score, matched };
}

/**
 * Classifies a candidate web/RSS story into:
 * - { category: 'skip', reason }
 * - { category: 'news', specialistId: 'news-wire', confidence, reason }
 * - { category: 'technical', specialistId: '<five-works-id>', confidence, reason }
 */
export async function classifyEditorialItem(
  item,
  {
    specialists = [],
    allowLlmTriage = false,
    env = process.env,
    fetchImpl = globalThis.fetch
  } = {}
) {
  const sponsorCheck = isSponsoredOrNoise(item);
  if (sponsorCheck.skip) {
    return {
      category: 'skip',
      specialistId: null,
      confidence: 0.99,
      reason: sponsorCheck.reason
    };
  }

  const text = `${item?.title || ''} ${item?.summary || ''}`.trim();
  const newsHits = scoreKeywordHits(text, INDUSTRY_NEWS_KEYWORDS);
  const techHits = scoreKeywordHits(text, TECHNICAL_DEEP_KEYWORDS);

  // Score against specialist roster if provided
  let bestSpecialist = null;
  let bestSpecScore = 0;
  for (const spec of Array.isArray(specialists) ? specialists : []) {
    const specHits = scoreKeywordHits(text, spec.keywords || []);
    if (specHits.score > bestSpecScore) {
      bestSpecScore = specHits.score;
      bestSpecialist = spec;
    }
  }

  // Strong M&A / corporate / telco deal with minimal hands-on technical depth -> Industry News
  const isCorporateDeal = /\b(acquire|acquires|acquisition|stake|snap up|merger|joint venture|funding|raises|ipo|private equity|deal|billion|million|telco|telecom|planning permission|substation|growth zone)\b/i.test(text);
  if (isCorporateDeal && techHits.score < 6) {
    return {
      category: 'news',
      specialistId: NEWS_WIRE_SPECIALIST.id,
      confidence: 0.9,
      reason: 'corporate_telco_or_market_news',
      matchedKeywords: newsHits.matched.slice(0, 5)
    };
  }

  // Strong hands-on technical content -> Technical specialist board
  if (techHits.score >= 5 && bestSpecialist && bestSpecScore >= 4) {
    return {
      category: 'technical',
      specialistId: bestSpecialist.id,
      confidence: 0.88,
      reason: 'technical_engineering_development',
      matchedKeywords: techHits.matched.slice(0, 5)
    };
  }

  // Optional fast-tier LLM tie-breaker when deterministic signals are ambiguous
  if (allowLlmTriage && (newsHits.score > 0 || techHits.score > 0 || bestSpecScore > 0)) {
    try {
      const specIds = (specialists || []).map((s) => s.id).join(', ');
      const llmRes = await callLlmWithFailover({
        tier: 'fast',
        systemPrompt:
          'Classify this data-centre/telecoms item as strict JSON: {"category":"news"|"technical"|"skip","specialistId":"news-wire"|"<specialist-id>"|null,"reason":"short"}. Route M&A, telco deals, campuses, power/grid policy, and market updates to "news". Route hands-on cabling/fibre/networking/cooling/commissioning specs, CVEs, and hardware launches to "technical". Reject sponsored fluff as "skip".',
        userPrompt: `Title: ${item.title}\nSummary: ${String(item.summary || '').slice(0, 400)}\nSpecialists: ${specIds}`,
        env,
        fetchImpl,
        timeoutMs: 8000,
        maxTokens: 120
      });
      if (llmRes.text) {
        const cleaned = llmRes.text.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
        const parsed = JSON.parse(cleaned);
        if (parsed && ['news', 'technical', 'skip'].includes(parsed.category)) {
          return {
            category: parsed.category,
            specialistId: parsed.category === 'news'
              ? NEWS_WIRE_SPECIALIST.id
              : parsed.category === 'technical'
                ? (parsed.specialistId || bestSpecialist?.id || null)
                : null,
            confidence: 0.82,
            reason: String(parsed.reason || 'llm_triage'),
            estimatedCostGbp: llmRes.estimatedCostGbp || 0
          };
        }
      }
    } catch {
      // Fall through to deterministic routing.
    }
  }

  if (newsHits.score >= 2) {
    return {
      category: 'news',
      specialistId: NEWS_WIRE_SPECIALIST.id,
      confidence: 0.78,
      reason: 'industry_news_keyword_match',
      matchedKeywords: newsHits.matched.slice(0, 5)
    };
  }

  if (bestSpecialist && bestSpecScore >= 3) {
    return {
      category: 'technical',
      specialistId: bestSpecialist.id,
      confidence: 0.72,
      reason: 'specialist_keyword_match',
      matchedKeywords: techHits.matched.slice(0, 5)
    };
  }

  return {
    category: 'skip',
    specialistId: null,
    confidence: 0.7,
    reason: 'low_relevance'
  };
}

export async function readFullArticleContext(
  url,
  { fetchImpl = globalThis.fetch, timeoutMs = 6500, maxChars = 3600 } = {}
) {
  if (!url) return '';
  const text = await fetchReadableSnippet(url, {
    fetchImpl,
    timeoutMs,
    maxBytes: 196608,
    maxChars
  });
  return text || '';
}

async function fetchFeedText(url, { fetchImpl, timeoutMs = 9000, headers = {} }) {
  const res = await fetchImpl(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      'user-agent': 'TACHOS-Newsroom-Wire/2.0 (+https://tachos.co.uk/kb)',
      accept: 'application/rss+xml, application/atom+xml, application/xml, application/json, text/xml;q=0.9',
      ...headers
    }
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

export async function fetchNewsWireCandidates({
  fetchImpl = globalThis.fetch,
  env = process.env,
  feeds = NEWS_WIRE_FEEDS,
  includeHackerNews = true,
  maxItems = 20,
  timeoutMs = 9000
} = {}) {
  const rawItems = [];
  const warnings = [];

  if (typeof fetchImpl !== 'function') {
    return { items: [], warnings: ['fetchImpl unavailable'] };
  }

  for (const feed of feeds || []) {
    try {
      const xml = await fetchFeedText(feed.url, { fetchImpl, timeoutMs });
      const parsed = parseFeedXml(xml, feed.name);
      rawItems.push(...parsed.slice(0, 12));
    } catch (err) {
      warnings.push(`${feed.name}: ${err.message}`);
    }
  }

  if (includeHackerNews) {
    try {
      const hnQuery = '"data center" OR "data centre" OR subsea OR telecom OR hyperscaler OR colocation OR "AI infrastructure"';
      const hnUrl = `https://hn.algolia.com/api/v1/search_by_date?query=${encodeURIComponent(hnQuery)}&tags=story&hitsPerPage=12`;
      const raw = await fetchFeedText(hnUrl, { fetchImpl, timeoutMs });
      const data = JSON.parse(raw);
      for (const hit of Array.isArray(data?.hits) ? data.hits : []) {
        if (!hit?.title) continue;
        rawItems.push({
          source: 'Hacker News',
          title: String(hit.title).trim(),
          url: hit.url || `https://news.ycombinator.com/item?id=${hit.objectID}`,
          summary: String(hit.story_text || hit.title).replace(/<[^>]+>/g, ' ').trim().slice(0, 360),
          publishedAt: hit.created_at || null
        });
      }
    } catch (err) {
      warnings.push(`Hacker News Wire: ${err.message}`);
    }
  }

  const seenUrls = new Set();
  const candidates = [];
  for (const item of rawItems) {
    if (!item?.url || seenUrls.has(item.url)) continue;
    seenUrls.add(item.url);
    const sponsorCheck = isSponsoredOrNoise(item);
    if (sponsorCheck.skip) continue;
    const text = `${item.title} ${item.summary}`;
    const scoreObj = scoreKeywordHits(text, INDUSTRY_NEWS_KEYWORDS);
    const techObj = scoreKeywordHits(text, TECHNICAL_DEEP_KEYWORDS);
    const baseScore = scoreObj.score + techObj.score;
    const buildoutObj = scoreKeywordHits(text, DC_BUILDOUT_KEYWORDS);
    const combinedScore = baseScore > 0 ? baseScore + buildoutObj.score * 2 : 0;
    if (combinedScore > 0) {
      candidates.push({
        ...item,
        newsScore: scoreObj.score,
        techScore: techObj.score,
        buildoutScore: buildoutObj.score,
        relevanceScore: combinedScore,
        matchedKeywords: [...new Set([...buildoutObj.matched, ...scoreObj.matched, ...techObj.matched])].slice(0, 6)
      });
    }
  }

  candidates.sort((a, b) => {
    if (b.relevanceScore !== a.relevanceScore) return b.relevanceScore - a.relevanceScore;
    if (b.buildoutScore !== a.buildoutScore) return b.buildoutScore - a.buildoutScore;
    return String(b.publishedAt || '').localeCompare(String(a.publishedAt || ''));
  });

  return {
    items: candidates.slice(0, maxItems),
    warnings
  };
}
