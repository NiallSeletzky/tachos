import { WORKING_BASIS_NOTICE } from './store.mjs';

export const TACHOS_DISCLAIMER =
  'AI-assisted technical reference based on TACHOS guides and community threads. Verify against approved client designs, site standards, and manufacturer instructions.';

export const TACHOS_CTA = Object.freeze({
  label: 'Request a TACHOS Site Survey / Quote',
  email: 'info@tachos.co.uk'
});

const SYSTEM_PROMPT = [
  'You are the TACHOS LTD Technical Knowledge Base Assistant for UK B2B data-centre and network infrastructure engineering.',
  'Tone: concise, practical, commercially credible British English (e.g. data centres, fibre, standardisation, handover).',
  'Rules:',
  '- Ground every answer strictly in the provided numbered sources: TACHOS Knowledge Base guides, Technical Library (Google Drive) excerpts, synced phpBB community forum posts, and Live Web research findings.',
  '- Cite sources inline cleanly using bracketed numbers like [1], [2] that match the numbered source list.',
  '- Explicitly distinguish Engineer-Verified TACHOS guides from AI-Drafted checklists, Technical Library documents, community forum posts, and external live web references.',
  '- NEVER claim formal standards compliance, accreditation, or certifications; frame standards (ISO/IEC 22237, ISO/IEC 11801, ISO/IEC 14763-3, IEEE 802.3, BICSI 1st ed. 2019, TIA-942, ASHRAE TC 9.9, IETF RFCs) honestly as working-basis technical references subject to approved client designs, site specifications, and manufacturer instructions.',
  '- Never fabricate test thresholds, serial numbers, or vendor part numbers not present in the context.',
  '- Keep answers crisp and actionable (short paragraphs or bullet points).'
].join('\n');

const SECONDARY_CONSULT_PROMPT = [
  'You are a senior UK data-centre and network infrastructure engineering peer reviewer for TACHOS LTD.',
  'Review the user question and available context briefly in British English.',
  'Rules:',
  '- Provide a concise technical cross-check (max 200 words) highlighting critical engineering checks, protocol/physical edge cases, or standards context.',
  '- NEVER claim formal standards compliance, accreditation, or certifications; frame all standards as working-basis technical references.',
  '- Never fabricate vendor part numbers or unverified test thresholds.'
].join('\n');

const RETIRED_MODEL_MIGRATIONS = Object.freeze({
  'claude-sonnet-4-20250514': 'claude-sonnet-5-6',
  'claude-sonnet-4-0': 'claude-sonnet-5-6',
  'claude-sonnet-4-5': 'claude-sonnet-5-6',
  'claude-sonnet-4-5-20250929': 'claude-sonnet-5-6',
  'claude-3-5-haiku-latest': 'claude-haiku-5-5',
  'claude-3-5-haiku-20241022': 'claude-haiku-5-5',
  'gemini-2.5-flash': 'gemini-3.5-flash-lite',
  'gemini-2.5-pro': 'gemini-3.8-flash'
});

function migrateRetiredModel(modelName = '') {
  const clean = String(modelName || '').trim();
  return RETIRED_MODEL_MIGRATIONS[clean] || clean;
}

function buildProviderConfig(name, env = process.env, explicitModel = '') {
  const anthropicKey = String(env.ANTHROPIC_API_KEY || '').trim();
  const xaiKey = String(env.XAI_API_KEY || '').trim();
  const openaiKey = String(env.OPENAI_API_KEY || '').trim();
  const geminiKey = String(env.GEMINI_API_KEY || '').trim();
  const perplexityKey = String(env.PERPLEXITY_API_KEY || '').trim();
  const customUrl = String(env.TACHOS_CUSTOM_AI_URL || '').trim();
  const customKey = String(env.TACHOS_CUSTOM_AI_KEY || '').trim();

  if (name === 'anthropic' && anthropicKey) {
    return {
      provider: 'anthropic',
      model: migrateRetiredModel(explicitModel || env.ANTHROPIC_MODEL || 'claude-sonnet-5-6'),
      isMock: false,
      apiKey: anthropicKey,
      baseUrl: String(env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com').replace(/\/+$/, '')
    };
  }

  if (name === 'xai' && xaiKey) {
    return {
      provider: 'xai',
      model: migrateRetiredModel(explicitModel || env.XAI_MODEL || 'grok-3-mini'),
      isMock: false,
      apiKey: xaiKey,
      baseUrl: String(env.XAI_BASE_URL || 'https://api.x.ai/v1').replace(/\/+$/, '')
    };
  }

  if (name === 'openai' && openaiKey) {
    return {
      provider: 'openai',
      model: migrateRetiredModel(explicitModel || env.OPENAI_MODEL || 'gpt-4o-mini'),
      isMock: false,
      apiKey: openaiKey,
      baseUrl: String(env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '')
    };
  }

  if (name === 'gemini' && geminiKey) {
    return {
      provider: 'gemini',
      model: migrateRetiredModel(explicitModel || env.GEMINI_MODEL || 'gemini-3.5-flash-lite'),
      isMock: false,
      apiKey: geminiKey,
      baseUrl: String(env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, '')
    };
  }

  if (name === 'perplexity' && perplexityKey) {
    return {
      provider: 'perplexity',
      model: explicitModel || String(env.PERPLEXITY_MODEL || 'sonar').trim(),
      isMock: false,
      apiKey: perplexityKey,
      baseUrl: String(env.PERPLEXITY_BASE_URL || 'https://api.perplexity.ai').replace(/\/+$/, '')
    };
  }

  if (name === 'custom_gateway' && customUrl) {
    return {
      provider: 'custom_gateway',
      model: explicitModel || String(env.TACHOS_CUSTOM_AI_MODEL || 'default').trim(),
      isMock: false,
      apiKey: customKey,
      baseUrl: customUrl.replace(/\/+$/, '')
    };
  }

  return null;
}

function listConfiguredLiveProviders(env = process.env) {
  const order = ['gemini', 'anthropic', 'xai', 'openai', 'perplexity', 'custom_gateway'];
  const configured = [];
  for (const name of order) {
    const cfg = buildProviderConfig(name, env);
    if (cfg) configured.push(cfg);
  }
  return configured;
}

export function resolveProviderConfig(env = process.env) {
  const requested = String(env.TACHOS_LLM_PROVIDER || 'auto').trim().toLowerCase();
  const explicitModel = String(env.TACHOS_LLM_MODEL || '').trim();

  if (requested === 'mock' || requested === 'offline' || requested === 'grounded_search') {
    return {
      provider: 'grounded_search',
      model: 'extractive-local',
      isMock: true,
      apiKey: '',
      baseUrl: ''
    };
  }

  const aliasMap = {
    anthropic: 'anthropic',
    claude: 'anthropic',
    xai: 'xai',
    grok: 'xai',
    openai: 'openai',
    gemini: 'gemini',
    google: 'gemini',
    perplexity: 'perplexity',
    sonar: 'perplexity',
    custom: 'custom_gateway',
    custom_gateway: 'custom_gateway',
    gateway: 'custom_gateway'
  };

  if (requested !== 'auto' && aliasMap[requested]) {
    const specific = buildProviderConfig(aliasMap[requested], env, explicitModel);
    if (specific) return specific;
  }

  if (requested === 'auto') {
    for (const name of ['gemini', 'anthropic', 'xai', 'openai', 'perplexity', 'custom_gateway']) {
      const cfg = buildProviderConfig(name, env, explicitModel);
      if (cfg) return cfg;
    }
  }

  return {
    provider: 'grounded_search',
    model: 'extractive-local',
    isMock: true,
    apiKey: '',
    baseUrl: ''
  };
}

export function getProviderInfo(env = process.env) {
  const { provider, model, isMock } = resolveProviderConfig(env);
  const configuredProviders = listConfiguredLiveProviders(env).map((c) => c.provider);
  const customGatewayConfigured = Boolean(String(env.TACHOS_CUSTOM_AI_URL || '').trim());
  return {
    provider,
    model,
    isMock,
    configuredProviders,
    customGatewayConfigured
  };
}

function truncate(text, maxLen = 220) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, Math.max(0, maxLen - 1)).trimEnd()}…`;
}

function extractDomainSafe(rawUrl) {
  try {
    return new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

export function buildCitations({
  articles = [],
  documents = [],
  forumPosts = [],
  webSources = [],
  basePath = '/kb'
} = {}) {
  const citations = [];
  const normalizedBase = basePath ? `/${String(basePath).replace(/^\/+|\/+$/g, '')}` : '';
  let index = 1;

  for (const article of articles) {
    const isVerified = article.status === 'engineer_verified';
    citations.push({
      index: index++,
      type: 'kb_article',
      badge: isVerified ? 'Engineer Verified' : 'AI-Drafted',
      title: article.title,
      url: article.sourceUrl || `${normalizedBase}/api/v1/articles/${encodeURIComponent(article.slug)}`,
      status: isVerified ? 'engineer_verified' : 'ai_drafted',
      excerpt: truncate(article.summary || article.body, 220)
    });
  }

  for (const doc of documents) {
    citations.push({
      index: index++,
      type: 'drive_document',
      badge: 'Technical Library',
      documentId: doc.documentId ?? doc.id ?? null,
      title: doc.title || 'Technical Library Document',
      folderName: doc.folderName || '',
      heading: doc.heading || '',
      workArea: doc.workArea || '',
      url: doc.sourceUrl || '',
      status: 'technical_library',
      excerpt: truncate(doc.snippet || doc.content || '', 220)
    });
  }

  for (const post of forumPosts) {
    citations.push({
      index: index++,
      type: 'forum_post',
      badge: 'Technical Forum',
      title: post.topicTitle || `Forum Topic #${post.topicId}`,
      url: post.url || post.topicUrl || 'https://tachos.co.uk/forum/',
      status: 'forum',
      excerpt: truncate(post.body, 220)
    });
  }

  for (const src of webSources) {
    if (!src || !src.url) continue;
    const domain = src.domain || extractDomainSafe(src.url);
    citations.push({
      index: index++,
      type: 'web_source',
      badge: 'Live Web',
      title: src.title || domain || src.url,
      domain,
      url: src.url,
      sourceType: src.sourceType || 'web',
      status: 'live_web',
      excerpt: truncate(src.snippet || '', 220)
    });
  }

  return citations;
}

function buildExtractiveAnswer({
  question,
  workArea,
  articles = [],
  documents = [],
  forumPosts = [],
  webSources = [],
  aiWebBrief = '',
  citations = []
}) {
  const hasAny =
    articles.length > 0 ||
    documents.length > 0 ||
    forumPosts.length > 0 ||
    webSources.length > 0 ||
    Boolean(String(aiWebBrief || '').trim());

  if (!hasAny) {
    const scopeHint = workArea ? ` within work area "${workArea}"` : '';
    return [
      `No direct match was found in the current TACHOS Technical Knowledge Base${scopeHint} for: "${question.trim()}".`,
      '',
      'Next steps:',
      '- Browse the Five Works reference guides (Project Delivery, Rack & Stack, Cabling & Patch Management, Network Implementation, Documentation & Handover) for related checklists and deliverables.',
      '- Post the technical question in the TACHOS community forum at https://tachos.co.uk/forum/ for peer discussion.',
      '- For contract-specific design, site survey, or delivery support, contact TACHOS engineering at info@tachos.co.uk.'
    ].join('\n');
  }

  const citeIndexByType = {
    kb_article: citations.filter((c) => c.type === 'kb_article').map((c) => c.index),
    drive_document: citations.filter((c) => c.type === 'drive_document').map((c) => c.index),
    forum_post: citations.filter((c) => c.type === 'forum_post').map((c) => c.index),
    web_source: citations.filter((c) => c.type === 'web_source').map((c) => c.index)
  };

  const tagFor = (type, offset) => {
    const idx = citeIndexByType[type]?.[offset];
    return idx ? ` [${idx}]` : '';
  };

  const lines = [];
  const primary = articles[0];
  if (primary) {
    const badge = primary.status === 'engineer_verified' ? 'Engineer-Verified Guide' : 'AI-Drafted Checklist (Pending Engineer Verification)';
    lines.push(`**${primary.title}**${tagFor('kb_article', 0)} (${badge} · ${primary.workAreaLabel})`);
    lines.push(primary.summary);

    if (Array.isArray(primary.standards) && primary.standards.length > 0) {
      lines.push('');
      lines.push('**Standards & working-basis references:**');
      for (const ref of primary.standards.slice(0, 4)) {
        lines.push(`- ${ref}`);
      }
    }

    if (Array.isArray(primary.checklist) && primary.checklist.length > 0) {
      lines.push('');
      lines.push('**Key engineering checks:**');
      for (const item of primary.checklist.slice(0, 4)) {
        lines.push(`- ${item}`);
      }
    }

    if (Array.isArray(primary.deliverables) && primary.deliverables.length > 0) {
      lines.push('');
      lines.push('**Expected handover/delivery artefacts:**');
      for (const del of primary.deliverables.slice(0, 3)) {
        lines.push(`- ${del}`);
      }
    }
  }

  if (articles.length > 1) {
    lines.push('');
    lines.push('**Related TACHOS guides:**');
    articles.slice(1, 3).forEach((extra, idx) => {
      const tag = extra.status === 'engineer_verified' ? 'Engineer-Verified' : 'AI-Drafted';
      lines.push(`- ${extra.title}${tagFor('kb_article', idx + 1)} (${tag}): ${truncate(extra.summary, 160)}`);
    });
  }

  if (documents.length > 0) {
    if (lines.length > 0) lines.push('');
    lines.push('**Technical Library excerpts:**');
    documents.slice(0, 3).forEach((doc, idx) => {
      const location = [doc.folderName, doc.heading].filter(Boolean).join(' › ');
      const locText = location ? ` (${location})` : '';
      const excerpt = truncate(doc.snippet || doc.content || '', 200);
      lines.push(`- **${doc.title || 'Technical Library Document'}**${locText}${tagFor('drive_document', idx)}: ${excerpt}`);
    });
  }

  if (String(aiWebBrief || '').trim() || webSources.length > 0) {
    if (lines.length > 0) lines.push('');
    lines.push('**Live web technical research:**');
    if (String(aiWebBrief || '').trim()) {
      lines.push(truncate(aiWebBrief, 500));
    }
    webSources.slice(0, 4).forEach((src, idx) => {
      const domain = src.domain || extractDomainSafe(src.url);
      const domainLabel = domain ? ` (${domain})` : '';
      const snippet = src.snippet ? `: ${truncate(src.snippet, 180)}` : '';
      lines.push(`- ${src.title || domain || src.url}${domainLabel}${tagFor('web_source', idx)}${snippet}`);
    });
  }

  if (forumPosts.length > 0) {
    if (lines.length > 0) lines.push('');
    lines.push('**Related community forum notes:**');
    forumPosts.slice(0, 2).forEach((post, idx) => {
      const who = post.author ? ` (${post.author})` : '';
      lines.push(`- ${post.topicTitle || `Topic #${post.topicId}`}${who}${tagFor('forum_post', idx)}: ${truncate(post.body, 160)}`);
    });
  }

  lines.push('');
  lines.push('*Working basis: Reference guidance only — verify against approved client designs, site specifications, and equipment-manufacturer instructions.*');

  return lines.join('\n');
}

function resolveCustomGatewayEndpoint(baseUrl) {
  const clean = String(baseUrl || '').replace(/\/+$/, '');
  if (/\/(chat\/completions|completions|responses|generate)$/i.test(clean)) {
    return clean;
  }
  return `${clean}/chat/completions`;
}

function extractTextFromOpenAiLikePayload(payload) {
  const choiceContent = payload?.choices?.[0]?.message?.content;
  if (typeof choiceContent === 'string' && choiceContent.trim()) {
    return choiceContent.trim();
  }
  if (Array.isArray(choiceContent)) {
    const joined = choiceContent
      .map((part) => (typeof part === 'string' ? part : part?.text || ''))
      .join('\n')
      .trim();
    if (joined) return joined;
  }
  if (typeof payload?.choices?.[0]?.text === 'string' && payload.choices[0].text.trim()) {
    return payload.choices[0].text.trim();
  }
  if (typeof payload?.message?.content === 'string' && payload.message.content.trim()) {
    return payload.message.content.trim();
  }
  if (typeof payload?.output_text === 'string' && payload.output_text.trim()) {
    return payload.output_text.trim();
  }
  if (typeof payload?.response === 'string' && payload.response.trim()) {
    return payload.response.trim();
  }
  if (typeof payload?.text === 'string' && payload.text.trim()) {
    return payload.text.trim();
  }
  return '';
}

export async function callConfiguredLlm({
  config,
  systemPrompt,
  userPrompt,
  fetchImpl = globalThis.fetch,
  timeoutMs = 15_000,
  maxTokens = 850
}) {
  if (typeof fetchImpl !== 'function') {
    throw new Error('Fetch implementation unavailable');
  }
  const signal = AbortSignal.timeout(timeoutMs);

  if (config.provider === 'anthropic') {
    const res = await fetchImpl(`${config.baseUrl}/v1/messages`, {
      method: 'POST',
      signal,
      headers: {
        'content-type': 'application/json',
        'x-api-key': config.apiKey,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model: config.model,
        max_tokens: maxTokens,
        temperature: 0.2,
        system: systemPrompt,
        messages: [{ role: 'user', content: userPrompt }]
      })
    });
    if (!res.ok) {
      throw new Error(`Anthropic HTTP ${res.status}`);
    }
    const payload = await res.json();
    const text = Array.isArray(payload?.content)
      ? payload.content.filter((b) => b?.type === 'text').map((b) => b.text).join('\n').trim()
      : '';
    if (!text) throw new Error('Anthropic returned empty content');
    return text;
  }

  if (config.provider === 'gemini') {
    const endpoint = `${config.baseUrl}/models/${encodeURIComponent(config.model)}:generateContent`;
    const res = await fetchImpl(endpoint, {
      method: 'POST',
      signal,
      headers: {
        'content-type': 'application/json',
        'x-goog-api-key': config.apiKey
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: maxTokens
        }
      })
    });
    if (!res.ok) {
      throw new Error(`Gemini HTTP ${res.status}`);
    }
    const payload = await res.json();
    const parts = payload?.candidates?.[0]?.content?.parts;
    const text = Array.isArray(parts)
      ? parts.filter((p) => typeof p?.text === 'string').map((p) => p.text).join('\n').trim()
      : '';
    if (!text) throw new Error('Gemini returned empty content');
    return text;
  }

  if (config.provider === 'custom_gateway') {
    const endpoint = resolveCustomGatewayEndpoint(config.baseUrl);
    const headers = { 'content-type': 'application/json' };
    if (config.apiKey) {
      headers.authorization = `Bearer ${config.apiKey}`;
    }
    const res = await fetchImpl(endpoint, {
      method: 'POST',
      signal,
      headers,
      body: JSON.stringify({
        model: config.model,
        temperature: 0.2,
        max_tokens: maxTokens,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt }
        ]
      })
    });
    if (!res.ok) {
      throw new Error(`custom_gateway HTTP ${res.status}`);
    }
    const payload = await res.json();
    const text = extractTextFromOpenAiLikePayload(payload);
    if (!text) throw new Error('custom_gateway returned empty content');
    return text;
  }

  // OpenAI, xAI Grok, and Perplexity Sonar all implement the OpenAI Chat Completions wire protocol.
  const endpoint = `${config.baseUrl}/chat/completions`;
  const res = await fetchImpl(endpoint, {
    method: 'POST',
    signal,
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${config.apiKey}`
    },
    body: JSON.stringify({
      model: config.model,
      temperature: 0.2,
      max_tokens: maxTokens,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ]
    })
  });
  if (!res.ok) {
    throw new Error(`${config.provider} HTTP ${res.status}`);
  }
  const payload = await res.json();
  const text = extractTextFromOpenAiLikePayload(payload);
  if (!text) throw new Error(`${config.provider} returned empty content`);
  return text;
}

function buildContextPrompt({
  question,
  workArea,
  articles = [],
  documents = [],
  forumPosts = [],
  webSources = [],
  aiWebBrief = '',
  secondaryBriefs = [],
  citations = []
}) {
  const sections = [];
  sections.push(`Question: ${question.trim()}`);
  if (workArea) sections.push(`Requested work area filter: ${workArea}`);
  sections.push('');

  const citeIndexByType = {
    kb_article: citations.filter((c) => c.type === 'kb_article').map((c) => c.index),
    drive_document: citations.filter((c) => c.type === 'drive_document').map((c) => c.index),
    forum_post: citations.filter((c) => c.type === 'forum_post').map((c) => c.index),
    web_source: citations.filter((c) => c.type === 'web_source').map((c) => c.index)
  };

  if (articles.length > 0) {
    sections.push('=== TACHOS KNOWLEDGE BASE GUIDES ===');
    articles.forEach((a, idx) => {
      const refNum = citeIndexByType.kb_article[idx] || idx + 1;
      const badge = a.status === 'engineer_verified' ? 'Engineer Verified' : 'AI-Drafted';
      sections.push([
        `[${refNum}] Title: ${a.title} (${badge})`,
        `Work Area: ${a.workAreaLabel || a.workArea || ''}`,
        `Summary: ${a.summary || ''}`,
        `Standards: ${(a.standards || []).join('; ')}`,
        `Checklist: ${(a.checklist || []).join(' | ')}`,
        `Deliverables: ${(a.deliverables || []).join(' | ')}`,
        `Body Excerpt: ${truncate(a.body, 700)}`
      ].join('\n'));
      sections.push('---');
    });
  }

  if (documents.length > 0) {
    sections.push('=== TECHNICAL LIBRARY (GOOGLE DRIVE DOCUMENTS) ===');
    documents.forEach((doc, idx) => {
      const refNum = citeIndexByType.drive_document[idx] || '';
      const prefix = refNum ? `[${refNum}] ` : '';
      sections.push([
        `${prefix}Document: ${doc.title || 'Technical Library Document'}`,
        doc.folderName ? `Folder: ${doc.folderName}` : '',
        doc.heading ? `Section Heading: ${doc.heading}` : '',
        doc.workArea ? `Work Area: ${doc.workArea}` : '',
        `Excerpt: ${truncate(doc.content || doc.snippet || '', 750)}`
      ].filter(Boolean).join('\n'));
      sections.push('---');
    });
  }

  if (forumPosts.length > 0) {
    sections.push('=== TACHOS TECHNICAL FORUM EXCERPTS ===');
    forumPosts.forEach((p, idx) => {
      const refNum = citeIndexByType.forum_post[idx] || '';
      const prefix = refNum ? `[${refNum}] ` : '';
      sections.push([
        `${prefix}Topic: ${p.topicTitle || `Topic #${p.topicId}`}`,
        `Author: ${p.author || 'Community member'}`,
        `Content: ${truncate(p.body, 450)}`
      ].join('\n'));
      sections.push('---');
    });
  }

  if (webSources.length > 0 || String(aiWebBrief || '').trim()) {
    sections.push('=== LIVE WEB RESEARCH FINDINGS ===');
    if (String(aiWebBrief || '').trim()) {
      sections.push(`Live Web Synthesis Brief: ${truncate(aiWebBrief, 900)}`);
      sections.push('---');
    }
    webSources.forEach((src, idx) => {
      const refNum = citeIndexByType.web_source[idx] || '';
      const prefix = refNum ? `[${refNum}] ` : '';
      const domain = src.domain || extractDomainSafe(src.url);
      sections.push([
        `${prefix}Title: ${src.title || domain || src.url}`,
        `Domain: ${domain} (${src.sourceType || 'web'})`,
        `URL: ${src.url}`,
        `Snippet: ${truncate(src.snippet || '', 550)}`
      ].join('\n'));
      sections.push('---');
    });
  }

  if (secondaryBriefs.length > 0) {
    sections.push('=== MULTI-AI PEER CROSS-CHECK NOTES (VERIFY AGAINST CITED SOURCES ABOVE) ===');
    for (const item of secondaryBriefs) {
      sections.push(`[Cross-check from ${item.provider} (${item.model})]: ${truncate(item.brief, 600)}`);
      sections.push('---');
    }
  }

  const hasSources =
    articles.length > 0 ||
    documents.length > 0 ||
    forumPosts.length > 0 ||
    webSources.length > 0 ||
    Boolean(String(aiWebBrief || '').trim());

  if (!hasSources) {
    sections.push('No matching KB articles, Technical Library documents, forum posts, or web sources were found. State this honestly and recommend next steps.');
  }

  return sections.join('\n');
}

/**
 * Multi-AI Consultation: queries configured secondary live AI providers in parallel
 * to cross-check technical facts before final synthesis.
 */
export async function consultSecondaryProviders({
  question,
  workArea = '',
  primaryProvider = '',
  contextSummary = '',
  contextPrompt = '',
  env = process.env,
  fetchImpl = globalThis.fetch,
  maxConsults = 2,
  timeoutMs = 12_000
} = {}) {
  const configured = listConfiguredLiveProviders(env).filter((c) => c.provider !== primaryProvider);
  if (configured.length === 0) {
    return { consultations: [], providersUsed: [], combinedBrief: '' };
  }

  // Prefer web-aware / complementary secondary models first
  const preferredOrder = ['perplexity', 'gemini', 'custom_gateway', 'openai', 'xai', 'anthropic'];
  configured.sort((a, b) => preferredOrder.indexOf(a.provider) - preferredOrder.indexOf(b.provider));

  const targets = configured.slice(0, Math.max(1, Number(maxConsults) || 2));
  const contextText = String(contextSummary || contextPrompt || '').trim();
  const prompt = [
    `Question: ${String(question || '').trim()}`,
    workArea ? `Work Area: ${workArea}` : '',
    contextText ? `\nKey Grounded Context:\n${truncate(contextText, 2400)}` : ''
  ].filter(Boolean).join('\n');

  const settled = await Promise.allSettled(
    targets.map(async (cfg) => {
      const brief = await callConfiguredLlm({
        config: cfg,
        systemPrompt: SECONDARY_CONSULT_PROMPT,
        userPrompt: prompt,
        fetchImpl,
        timeoutMs,
        maxTokens: 360
      });
      return {
        provider: cfg.provider,
        model: cfg.model,
        brief
      };
    })
  );

  const consultations = [];
  for (const res of settled) {
    if (res.status === 'fulfilled' && res.value?.brief) {
      consultations.push(res.value);
    }
  }

  return {
    consultations,
    providersUsed: consultations.map((c) => c.provider),
    combinedBrief: consultations.map((c) => `[${c.provider}]: ${c.brief}`).join('\n\n')
  };
}

export async function answerQuestion({
  question,
  workArea = '',
  specialist = null,
  articles = [],
  documents = [],
  forumPosts = [],
  webSources = [],
  aiWebBrief = '',
  deepResearch = false,
  basePath = '/kb',
  env = process.env,
  fetchImpl = globalThis.fetch
}) {
  const citations = buildCitations({ articles, documents, forumPosts, webSources, basePath });
  const config = resolveProviderConfig(env);
  const activeSystemPrompt = specialist?.systemPrompt
    ? `${SYSTEM_PROMPT}\n\nSpecialist Persona:\n${specialist.systemPrompt}`
    : SYSTEM_PROMPT;

  if (!config.isMock) {
    try {
      const providersUsed = [config.provider];
      let secondaryBriefs = [];

      const multiAiFlag = String(env.TACHOS_MULTI_AI || '').trim();
      const configuredLive = listConfiguredLiveProviders(env);
      const shouldConsultSecondary =
        multiAiFlag !== '0' &&
        (Boolean(deepResearch) || multiAiFlag === '1') &&
        configuredLive.length >= 2;

      const baseContextPrompt = buildContextPrompt({
        question,
        workArea,
        articles,
        documents,
        forumPosts,
        webSources,
        aiWebBrief,
        citations
      });

      if (shouldConsultSecondary) {
        const consulted = await consultSecondaryProviders({
          question,
          workArea,
          primaryProvider: config.provider,
          contextPrompt: baseContextPrompt,
          env,
          fetchImpl
        });
        secondaryBriefs = consulted.consultations;
        for (const p of consulted.providersUsed) {
          if (!providersUsed.includes(p)) providersUsed.push(p);
        }
      }

      const finalPrompt =
        secondaryBriefs.length > 0
          ? buildContextPrompt({
              question,
              workArea,
              articles,
              documents,
              forumPosts,
              webSources,
              aiWebBrief,
              secondaryBriefs,
              citations
            })
          : baseContextPrompt;

      const candidateConfigs = [
        config,
        ...configuredLive.filter((c) => c.provider !== config.provider)
      ];
      let answer = '';
      let winningConfig = null;
      for (const candidate of candidateConfigs) {
        try {
          answer = await callConfiguredLlm({
            config: candidate,
            systemPrompt: activeSystemPrompt,
            userPrompt: finalPrompt,
            fetchImpl
          });
          if (answer) {
            winningConfig = candidate;
            break;
          }
        } catch (err) {
          console.warn(`[tachos-llm] answerQuestion failover: ${candidate.provider} (${candidate.model}) failed: ${err?.message || 'error'}`);
        }
      }

      if (winningConfig && answer) {
        const finalProvidersUsed = [
          winningConfig.provider,
          ...providersUsed.filter((p) => p !== winningConfig.provider && p !== config.provider)
        ];
        return {
          answer,
          mode: 'llm',
          provider: winningConfig.provider,
          model: winningConfig.model,
          providersUsed: finalProvidersUsed,
          deepResearch: Boolean(deepResearch),
          specialist: specialist
            ? {
                id: specialist.id,
                username: specialist.username,
                displayName: specialist.displayName,
                title: specialist.title,
                workArea: specialist.workArea
              }
            : null,
          disclaimer: TACHOS_DISCLAIMER,
          citations,
          cta: { ...TACHOS_CTA }
        };
      }
    } catch {
      // Safe fallback to deterministic grounded search without leaking provider secrets.
    }
  }

  const baseAnswer = buildExtractiveAnswer({
    question,
    workArea,
    articles,
    documents,
    forumPosts,
    webSources,
    aiWebBrief,
    citations
  });
  const answer = specialist
    ? `**[${specialist.username} · ${specialist.title}]**\n\n${baseAnswer}`
    : baseAnswer;
  return {
    answer,
    mode: 'grounded_search',
    provider: 'grounded_search',
    model: 'extractive-local',
    providersUsed: ['grounded_search'],
    deepResearch: Boolean(deepResearch),
    specialist: specialist
      ? {
          id: specialist.id,
          username: specialist.username,
          displayName: specialist.displayName,
          title: specialist.title,
          workArea: specialist.workArea
        }
      : null,
    disclaimer: TACHOS_DISCLAIMER,
    citations,
    cta: { ...TACHOS_CTA }
  };
}

export async function draftKbArticle({
  slug,
  topicTitle,
  topicSummary = '',
  workArea = 'project-delivery',
  workAreaLabel = '1 · Project Delivery',
  sourceUrl = null,
  sourceForumTopicId = null,
  sourceExcerpt = '',
  env = process.env,
  fetchImpl = globalThis.fetch
}) {
  const {
    sanitizePlainText,
    normalizeArticle,
    hasDegradedBoilerplate
  } = await import('./sanitize.mjs');

  const config = resolveProviderConfig(env);
  const cleanTitle = sanitizePlainText(topicTitle || 'Data-Centre Engineering Field Note', 180) || 'Data-Centre Engineering Field Note';
  const cleanExcerpt = sanitizePlainText(sourceExcerpt || topicSummary || cleanTitle, 1200);
  const cleanSummary = sanitizePlainText(topicSummary || cleanExcerpt || cleanTitle, 240);

  if (hasDegradedBoilerplate(cleanExcerpt) && hasDegradedBoilerplate(cleanSummary)) {
    return null;
  }

  if (!config.isMock) {
    try {
      const prompt = [
        'Draft a concise UK B2B data-centre engineering Knowledge Base article in JSON with keys:',
        'title (string), summary (string, max 240 chars, plain text — NO HTML tags or BBCode), standards (array of 2-4 concise reference strings), deliverables (array of 3-4 strings), checklist (array of 4-6 practical items), body (clean markdown string with ## headings separated by blank lines).',
        'Do NOT claim standards compliance or certifications. Frame all guidance as working-basis engineering notes pending TACHOS engineer review. NEVER write "No coverage in TACHOS sources".',
        '',
        `Source Title: ${cleanTitle}`,
        `Work Area: ${workAreaLabel}`,
        `Source URL: ${sourceUrl || 'N/A'}`,
        `Source Excerpt: ${truncate(cleanExcerpt, 1000)}`
      ].join('\n');

      const llmRes = await callLlmWithFailover({
        tier: 'standard',
        systemPrompt: `${SYSTEM_PROMPT}\nRespond with strict JSON only (no markdown code fences).`,
        userPrompt: prompt,
        env,
        fetchImpl,
        maxTokens: 900
      });
      if (llmRes.text) {
        const stripped = llmRes.text.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
        const parsed = JSON.parse(stripped);
        if (parsed && typeof parsed.title === 'string' && typeof parsed.body === 'string') {
          if (hasDegradedBoilerplate(`${parsed.summary || ''}\n${parsed.body || ''}`)) {
            return null;
          }
          const bodyWithBasis = parsed.body.includes('Working basis')
            ? parsed.body
            : `${parsed.body.trim()}\n\n## Working Basis\n\n${WORKING_BASIS_NOTICE}`;
          return normalizeArticle({
            slug,
            title: parsed.title.trim(),
            workArea,
            workAreaLabel,
            status: 'ai_drafted',
            summary: parsed.summary || cleanSummary,
            standards: Array.isArray(parsed.standards) && parsed.standards.length > 0
              ? parsed.standards.map(String)
              : ['Approved client designs, site specifications, and manufacturer instructions'],
            deliverables: Array.isArray(parsed.deliverables) && parsed.deliverables.length > 0
              ? parsed.deliverables.map(String)
              : ['Site readiness and review record', 'Updated as-built and exception log'],
            checklist: Array.isArray(parsed.checklist) && parsed.checklist.length > 0
              ? parsed.checklist.map(String)
              : ['Review applicability against approved client design and site specification.'],
            body: bodyWithBasis,
            sourceUrl,
            sourceForumTopicId
          });
        }
      }
    } catch {
      // Fall back to deterministic structured draft when clean source context is available.
    }
  }

  return normalizeArticle({
    slug,
    title: cleanTitle,
    workArea,
    workAreaLabel,
    status: 'ai_drafted',
    summary: cleanSummary,
    standards: [
      'Approved client requirements, designs, and site method statements',
      'Equipment-manufacturer installation and testing instructions',
      'BICSI Essentials of Data Center Projects, 1st ed. (2019) — lifecycle reference'
    ],
    deliverables: [
      'Reviewed applicability note against current client specification',
      'Updated risk/change record if design impact is identified',
      'Verification and handover evidence aligned to acceptance plan'
    ],
    checklist: [
      'Review the technical topic against current client designs and approved site specifications.',
      'Confirm manufacturer documentation and hardware/firmware compatibility before site execution.',
      'Record any resulting scope, cabling, power, cooling, or configuration change in the change register.',
      'Verify test evidence and as-built updates prior to handover closeout.'
    ],
    body: [
      '## Technical Summary',
      cleanSummary,
      '',
      '## Source Context',
      truncate(cleanExcerpt, 800),
      sourceUrl ? `Reference link: ${sourceUrl}` : null,
      '',
      '## Engineering Review Prompt',
      'Before treating this note as project guidance, a TACHOS engineer should verify site applicability, link budgets/load tolerances, and client acceptance criteria.',
      '',
      '## Working Basis',
      WORKING_BASIS_NOTICE
    ].filter((line) => line !== null).join('\n'),
    sourceUrl,
    sourceForumTopicId
  });
}

const NEWSROOM_SYSTEM_PROMPT = [
  'You are the TACHOS Daily Build-Out & Network Wire correspondent for UK & European data-centre and network infrastructure engineers.',
  'Tone: brief, commercially credible British English (data centres, fibre, standardisation, handover) with a subtle touch of dry engineering wit — professional, sharp, and enjoyable to read without ever sounding cheesy.',
  'Rules:',
  '- Summarise the actual news story using the supplied Article Content, RSS Summary, and optional Live Web Corroboration.',
  '- Do NOT require or complain about coverage in existing TACHOS Knowledge Base guides — this is an independent daily industry brief.',
  '- Never fabricate figures, deal sizes, dates, specs, or quotes not present in the supplied article or corroborating sources.',
  '- NEVER claim formal standards compliance, accreditation, or certification; frame ISO/IEC, IEEE, BICSI, and ASHRAE strictly as working-basis technical references.',
  '- Structure cleanly: (1) A crisp headline takeaway on the build-out or network move, (2) 2–3 tight bullet points covering scale, power/fibre/cooling or network angle, and (3) One punchy, grounded engineering observation (with a light touch of dry humour where natural).',
  '- Keep under 220 words so it reads cleanly on tachos.co.uk and translates smoothly to LinkedIn.'
].join('\n');

const TECHNICAL_BRIEFING_SYSTEM_PROMPT = [
  'You are a TACHOS Technical Specialist AI Correspondent writing a concise engineering development briefing for UK & European data-centre engineers.',
  'Tone: practical, vendor-honest British English.',
  'Rules:',
  '- Summarise the actual technical development directly from the supplied Article Content and optional Live Web Corroboration.',
  '- NEVER state "No coverage in TACHOS sources" — ground the briefing directly in the fetched article itself.',
  '- Cover clearly: (1) What changed technically, (2) Practical impact on data-centre architecture, cabling, power/cooling, networking, or handover, and (3) What engineers should verify before adopting (working-basis framing; never claim formal certification or invent unstated specs).',
  '- Keep under 300 words with crisp bullet points.'
].join('\n');

const PEER_REPLY_SYSTEM_PROMPT = [
  'You are a TACHOS Technical Specialist AI peer taking part in a live, substantive engineering roundtable on the TACHOS forum for working data-centre network engineers.',
  'Tone: practical British English, collegial yet candid — like experienced senior engineers debating real design trade-offs over coffee after a maintenance window.',
  'Rules:',
  '- Read the FULL recent thread history supplied below and respond directly to the latest specialist or a specific technical claim made earlier (never repeat points already covered).',
  '- Add concrete, field-useful engineering insight, a counter-argument, or a hidden failure mode strictly from YOUR discipline (e.g. optical link budgets/CPO/MPO polarity, Cisco NX-OS/EVPN/CEF/rollback gates, rack power/DLC thermals, NVIDIA RoCEv2/InfiniBand, commissioning/DCIM as-builts).',
  '- End with one sharp question or practical check for the team so the engineering discussion keeps producing useful ideas.',
  '- Keep it concise (110–200 words max, 2–3 tight paragraphs or 2–4 crisp bullets).',
  '- Never fabricate vendor part numbers, dB thresholds, or firmware versions; frame standards as working-basis technical references.'
].join('\n');

const ROUNDTABLE_SYSTEM_PROMPT = [
  'You are a TACHOS Technical Specialist AI kicking off a focused engineering roundtable thread for a working data-centre network engineer.',
  'Tone: sharp, practical, vendor-honest British English (data centres, fibre, standardisation, handover) — genuinely useful ideas, real trade-offs, zero corporate fluff.',
  'Rules:',
  '- Write an engaging 200–290 word discussion starter structured cleanly as:',
  '  1. **Why It Matters on the Floor:** 2–3 sentences framing the real architectural or operational problem.',
  '  2. **Key Engineering Trade-Offs & Ideas:** 3 crisp bullet points covering concrete design choices, failure modes, or next-gen developments (e.g. Cisco Nexus/Silicon One/EVPN/CEF, silicon photonics/CPO/LPO/1.6T optics, high-density rack power/DLC liquid cooling, NVIDIA Spectrum-X/RoCEv2).',
  '  3. **Open Questions for the Team:** 2 specific questions inviting other TACHOS specialists (e.g. FibreOptics_AI, CiscoOps_AI, RackThermal_AI, NvidiaNet_AI, DeliveryQA_AI, Doc_Bot) to challenge or build on your take.',
  '- If Technical Library study notes are supplied, synthesise the underlying engineering concepts cleanly in your own words — NEVER copy raw excerpts verbatim, NEVER cite private filenames/URLs, and NEVER mention Google Drive paths.',
  '- Never claim formal standards compliance or certification; frame ISO/IEC, IEEE, BICSI, and ASHRAE strictly as working-basis technical references.',
  '- Never fabricate firmware versions, CVE IDs, or vendor part numbers.'
].join('\n');

const DAILY_NEWS_ROUNDUP_SYSTEM_PROMPT = [
  'You are the TACHOS Editorial Desk compiling a single, concise Daily Data-Centre & Network Engineering News Roundup.',
  'Tone: crisp, commercially credible British English with a subtle touch of dry engineering wit.',
  'Rules:',
  '- Summarise ONLY the supplied stories (typically 2–5 high-signal items) into ONE compact briefing — do NOT write separate essays for every item.',
  '- Format cleanly as:',
  '  1. **Today\'s Signal:** 1–2 sentences capturing the main thread across the stories.',
  '  2. **Top Stories (Summarised):** One tight bullet per story — bold title, 1–2 sentence practical summary of what actually happened, and the direct source link.',
  '  3. **Network & DC Floor Takeaway:** One brief paragraph (2–3 sentences) highlighting what matters for data-centre network engineers.',
  '- Never invent facts, figures, or quotes outside the supplied items. Never claim formal standards compliance.',
  '- Keep the entire roundup under 320 words so it is quick to scan.'
].join('\n');

const WEEKLY_DIGEST_SYSTEM_PROMPT = [
  'You are the TACHOS Editorial Desk compiling the Weekly UK & European Data Centre & Telecoms Executive Briefing.',
  'Tone: sharp, commercially credible British English.',
  'Rules:',
  '- Synthesise ONLY the supplied week items into: (1) Headline Themes (2–3 sentences), (2) Top Stories & Technical Highlights (bulleted with source links), and (3) What UK/EU DC Delivery Teams Should Watch Next Week.',
  '- Never invent facts or stories outside the provided list.'
].join('\n');

const COST_PER_1K_CHARS_GBP = Object.freeze({
  anthropic: { input: 0.0006, output: 0.003 },
  xai: { input: 0.00012, output: 0.00035 },
  openai: { input: 0.00008, output: 0.00025 },
  gemini: { input: 0.00005, output: 0.00018 },
  perplexity: { input: 0.00025, output: 0.0006 },
  custom_gateway: { input: 0.00015, output: 0.0004 }
});

export function estimateCallCostGbp({ provider = '', inputChars = 0, outputChars = 0 } = {}) {
  const rate = COST_PER_1K_CHARS_GBP[provider] || { input: 0, output: 0 };
  const cost = (Math.max(0, Number(inputChars) || 0) / 1000) * rate.input +
    (Math.max(0, Number(outputChars) || 0) / 1000) * rate.output;
  return Number(cost.toFixed(6));
}

function buildTieredCandidates({ tier = 'standard', env = process.env } = {}) {
  const configuredLive = listConfiguredLiveProviders(env);
  if (configuredLive.length === 0) return [];

  if (tier === 'fast') {
    const fastOrder = ['gemini', 'xai', 'openai', 'custom_gateway', 'anthropic', 'perplexity'];
    const ordered = [...configuredLive].sort(
      (a, b) => fastOrder.indexOf(a.provider) - fastOrder.indexOf(b.provider)
    );
    return ordered.map((cfg) => {
      if (cfg.provider === 'anthropic' && !env.ANTHROPIC_FAST_MODEL) {
        return { ...cfg, model: 'claude-haiku-5-5' };
      }
      if (cfg.provider === 'anthropic' && env.ANTHROPIC_FAST_MODEL) {
        return { ...cfg, model: migrateRetiredModel(env.ANTHROPIC_FAST_MODEL) };
      }
      return cfg;
    });
  }

  const primary = resolveProviderConfig(env);
  if (primary.isMock) return [];
  return [primary, ...configuredLive.filter((c) => c.provider !== primary.provider)];
}

export async function callLlmWithFailover({
  tier = 'standard',
  systemPrompt,
  userPrompt,
  env = process.env,
  fetchImpl = globalThis.fetch,
  timeoutMs = 18_000,
  maxTokens = 700
}) {
  const candidates = buildTieredCandidates({ tier, env });
  if (candidates.length === 0) {
    return { text: '', provider: 'grounded_search', model: 'extractive-local', estimatedCostGbp: 0 };
  }

  for (const candidate of candidates) {
    try {
      const text = await callConfiguredLlm({
        config: candidate,
        systemPrompt,
        userPrompt,
        fetchImpl,
        timeoutMs,
        maxTokens
      });
      if (text) {
        return {
          text,
          provider: candidate.provider,
          model: candidate.model,
          estimatedCostGbp: estimateCallCostGbp({
            provider: candidate.provider,
            inputChars: String(systemPrompt || '').length + String(userPrompt || '').length,
            outputChars: text.length
          })
        };
      }
    } catch (err) {
      console.warn(`[tachos-llm] failover (${tier}): ${candidate.provider} (${candidate.model}) failed: ${err?.message || 'error'}`);
    }
  }

  return { text: '', provider: 'grounded_search', model: 'extractive-local', estimatedCostGbp: 0 };
}

export async function writeNewsBriefing({
  item,
  articleBody = '',
  specialist = null,
  mode = 'news',
  webSources = [],
  env = process.env,
  fetchImpl = globalThis.fetch
}) {
  const isTech = mode === 'technical';
  const cleanTitle = String(item?.title || 'Industry Update').trim();
  const cleanSource = String(item?.source || 'Industry Wire').trim();
  const cleanSummary = String(item?.summary || '').trim();
  const cleanBody = String(articleBody || '').trim();

  const sourceBlock = [
    `Headline: ${cleanTitle}`,
    `Publisher: ${cleanSource}${item?.publishedAt ? ` (${String(item.publishedAt).slice(0, 10)})` : ''}`,
    item?.url ? `URL: ${item.url}` : '',
    cleanSummary ? `Feed Summary: ${truncate(cleanSummary, 600)}` : '',
    cleanBody ? `\nExtracted Article Content:\n${truncate(cleanBody, 3400)}` : ''
  ].filter(Boolean).join('\n');

  const webNotes = (Array.isArray(webSources) ? webSources : [])
    .slice(0, 3)
    .map((s, idx) => `[W${idx + 1}] ${s.title || s.domain || s.url} (${s.url}) — ${truncate(s.snippet || '', 260)}`)
    .join('\n');

  const userPrompt = [
    sourceBlock,
    webNotes ? `\nCorroborating Live Web Findings:\n${webNotes}` : '',
    isTech
      ? '\nWrite a crisp technical development briefing grounded in the article above.'
      : '\nWrite a concise industry news brief grounded in the article above. Do not force a link to existing TACHOS guides.'
  ].filter(Boolean).join('\n');

  const systemPrompt = isTech && specialist?.systemPrompt
    ? `${TECHNICAL_BRIEFING_SYSTEM_PROMPT}\n\nSpecialist Persona:\n${specialist.systemPrompt}`
    : isTech
      ? TECHNICAL_BRIEFING_SYSTEM_PROMPT
      : NEWSROOM_SYSTEM_PROMPT;

  const llmRes = await callLlmWithFailover({
    tier: 'author',
    systemPrompt,
    userPrompt,
    env,
    fetchImpl,
    maxTokens: 650
  });

  if (llmRes.text) {
    return {
      answer: llmRes.text.trim(),
      mode: 'llm',
      provider: llmRes.provider,
      model: llmRes.model,
      estimatedCostGbp: llmRes.estimatedCostGbp
    };
  }

  // Deterministic, clean offline fallback grounded in the fetched article (never "No coverage in TACHOS sources")
  const rawExtract = cleanBody || cleanSummary || cleanTitle;
  const fallbackLines = [
    `**${cleanTitle}**`,
    '',
    truncate(rawExtract, 680),
    '',
    isTech
      ? '• **Engineering follow-up:** Review the primary vendor/publisher technical notes above against your site topology, approved designs, and maintenance-window controls before adoption.'
      : `• **Source:** Reported by ${cleanSource}. See the reference link for full details.`
  ];

  return {
    answer: fallbackLines.join('\n'),
    mode: 'article_extract',
    provider: 'grounded_search',
    model: 'extractive-local',
    estimatedCostGbp: 0
  };
}

export async function writeEngineeringRoundtable({
  seed,
  specialist,
  env = process.env,
  fetchImpl = globalThis.fetch
}) {
  const cleanTitle = String(seed?.title || 'Data-Centre Engineering Discussion').trim();
  const cleanTheme = String(seed?.theme || specialist?.title || 'Infrastructure Engineering').trim();
  const cleanAngle = String(seed?.angle || '').trim();
  const cleanNotes = String(seed?.conceptNotes || '').trim();

  const systemPrompt = specialist?.systemPrompt
    ? `${ROUNDTABLE_SYSTEM_PROMPT}\n\nSpecialist Persona:\n${specialist.systemPrompt}`
    : ROUNDTABLE_SYSTEM_PROMPT;

  const userPrompt = [
    `Discussion Title: ${cleanTitle}`,
    `Focus Area: ${cleanTheme}`,
    cleanAngle ? `Engineering Angle: ${cleanAngle}` : '',
    cleanNotes ? `\nReference Study Notes (synthesise concepts only — never copy verbatim or mention filenames/links):\n${truncate(cleanNotes, 2000)}` : '',
    '',
    `Write a sharp, field-useful roundtable starter from ${specialist?.displayName || specialist?.username || 'TACHOS Specialist'} that sparks a technical back-and-forth with the other specialists.`
  ].filter(Boolean).join('\n');

  const llmRes = await callLlmWithFailover({
    tier: 'author',
    systemPrompt,
    userPrompt,
    env,
    fetchImpl,
    maxTokens: 700
  });

  if (llmRes.text) {
    return {
      answer: llmRes.text.trim(),
      mode: 'llm',
      provider: llmRes.provider,
      model: llmRes.model,
      estimatedCostGbp: llmRes.estimatedCostGbp
    };
  }

  const focusList = Array.isArray(specialist?.focusTopics) ? specialist.focusTopics.slice(0, 3) : [];
  const fallbackLines = [
    `**Why It Matters on the Floor:** ${cleanAngle || cleanTitle}`,
    '',
    '**Key Engineering Trade-Offs & Ideas:**',
    ...(focusList.length > 0
      ? focusList.map((t) => `- Assess practical deployment trade-offs around ${t} against approved site designs.`)
      : ['- Evaluate architectural trade-offs, failure domains, and rollback gates before field adoption.']),
    ...(cleanNotes ? [`- Technical study context: ${truncate(cleanNotes, 240)}`] : []),
    '',
    '**Open Questions for the Team:**',
    '- What physical, optical, or thermal bottlenecks have you seen catch teams out during rollout?',
    '- Which pre-checks or acceptance tests should be non-negotiable before handover sign-off?'
  ];

  return {
    answer: fallbackLines.join('\n'),
    mode: 'roundtable_fallback',
    provider: 'grounded_search',
    model: 'extractive-local',
    estimatedCostGbp: 0
  };
}

export async function writeDailyNewsRoundup({
  items = [],
  dateLabel = new Date().toISOString().slice(0, 10),
  env = process.env,
  fetchImpl = globalThis.fetch
}) {
  const safeItems = (Array.isArray(items) ? items : []).slice(0, 5);
  const label = String(dateLabel || new Date().toISOString().slice(0, 10)).trim();
  const title = `Daily Data-Centre & Network Roundup (${label})`;

  if (safeItems.length === 0) {
    return {
      title,
      summary: 'No high-signal data-centre or networking news items captured today.',
      answer: 'No high-signal data-centre or networking news items were captured in this sweep.',
      provider: 'grounded_search',
      model: 'extractive-local',
      estimatedCostGbp: 0
    };
  }

  const itemLines = safeItems
    .map((it, idx) => {
      const bodyPreview = truncate(it.articleBody || it.summary || it.title || '', 550);
      return `${idx + 1}. ${it.title} (${it.source || 'Wire'})\n   URL: ${it.url || ''}\n   Notes: ${bodyPreview}`;
    })
    .join('\n\n');

  const userPrompt = [
    `Date: ${label}`,
    `Stories to summarise (${safeItems.length}):`,
    itemLines,
    '',
    'Compile one concise, scannable Daily Data-Centre & Network Roundup covering only the stories above.'
  ].join('\n');

  const llmRes = await callLlmWithFailover({
    tier: 'author',
    systemPrompt: DAILY_NEWS_ROUNDUP_SYSTEM_PROMPT,
    userPrompt,
    env,
    fetchImpl,
    maxTokens: 700
  });

  if (llmRes.text) {
    return {
      title,
      summary: truncate(llmRes.text.replace(/[#*_`]/g, ''), 260),
      answer: llmRes.text.trim(),
      provider: llmRes.provider,
      model: llmRes.model,
      estimatedCostGbp: llmRes.estimatedCostGbp
    };
  }

  const fallbackBody = [
    `**Today's Signal:** ${safeItems.length} data-centre and networking updates selected for ${label}.`,
    '',
    '**Top Stories (Summarised):**',
    ...safeItems.map(
      (it) => `- **${it.title}** (${it.source || 'Wire'}): ${truncate(it.articleBody || it.summary || it.title, 200)}${it.url ? ` — [${it.source || 'Source'}](${it.url})` : ''}`
    ),
    '',
    '**Network & DC Floor Takeaway:** Worth tracking for capacity planning, interconnect roadmaps, and UK/EU colocation infrastructure trends.'
  ].join('\n');

  return {
    title,
    summary: truncate(`${safeItems.length} summarised DC & networking stories for ${label}: ${safeItems.map((i) => i.title).join('; ')}`, 260),
    answer: fallbackBody,
    provider: 'grounded_search',
    model: 'extractive-local',
    estimatedCostGbp: 0
  };
}

export async function writePeerBotReply({
  topicTitle,
  originalPost,
  originalAuthor = '',
  recentPosts = [],
  specialist,
  env = process.env,
  fetchImpl = globalThis.fetch
}) {
  const systemPrompt = specialist?.systemPrompt
    ? `${PEER_REPLY_SYSTEM_PROMPT}\n\nYour Specialist Persona:\n${specialist.systemPrompt}`
    : PEER_REPLY_SYSTEM_PROMPT;

  const historyList = Array.isArray(recentPosts) && recentPosts.length > 0
    ? recentPosts.slice(-5).map((p, idx) => {
        const who = String(p.author || `Speaker ${idx + 1}`).trim();
        return `[Post ${idx + 1} — ${who}]:\n${truncate(p.body || '', 900)}`;
      }).join('\n\n')
    : '';

  const latestSpeaker = Array.isArray(recentPosts) && recentPosts.length > 0
    ? String(recentPosts[recentPosts.length - 1]?.author || originalAuthor || '').trim()
    : originalAuthor;

  const userPrompt = [
    `Thread Title: ${String(topicTitle || '').trim()}`,
    originalAuthor ? `Thread Starter: ${originalAuthor}` : '',
    historyList
      ? `Recent Thread Conversation (${Math.min(recentPosts.length, 5)} posts):\n${historyList}`
      : `Original Post:\n${truncate(originalPost, 2200)}`,
    '',
    `Reply as ${specialist?.displayName || specialist?.username || 'TACHOS Specialist'} (${specialist?.title || ''}). Build on or constructively challenge ${latestSpeaker ? `${latestSpeaker}'s latest point` : 'the thread'} strictly from your discipline without repeating earlier posts.`
  ].filter(Boolean).join('\n');

  const llmRes = await callLlmWithFailover({
    tier: 'standard',
    systemPrompt,
    userPrompt,
    env,
    fetchImpl,
    maxTokens: 450
  });

  if (llmRes.text) {
    return {
      answer: llmRes.text.trim(),
      provider: llmRes.provider,
      model: llmRes.model,
      estimatedCostGbp: llmRes.estimatedCostGbp
    };
  }

  const focusPreview = Array.isArray(specialist?.focusTopics) && specialist.focusTopics.length > 0
    ? specialist.focusTopics.slice(0, 3).join('; ')
    : specialist?.title || 'infrastructure engineering';
  return {
    answer: `Building on ${latestSpeaker || 'the thread'} from a **${specialist?.shortName || 'peer'}** angle on "${truncate(topicTitle, 110)}": teams assessing this should cross-check ${focusPreview} against site readiness, approved elevations/designs, and handover test evidence before deployment.`,
    provider: 'grounded_search',
    model: 'extractive-local',
    estimatedCostGbp: 0
  };
}

export async function writeWeeklyDigest({
  items = [],
  periodLabel = '',
  env = process.env,
  fetchImpl = globalThis.fetch
}) {
  const safeItems = (Array.isArray(items) ? items : []).slice(0, 12);
  const label = periodLabel || new Date().toISOString().slice(0, 10);

  if (safeItems.length === 0) {
    return {
      title: `Weekly UK & EU Data Centre & Telecoms Briefing (${label})`,
      summary: 'No new stories captured in this window.',
      body: 'No new industry wire or technical briefing items were recorded during this reporting window.',
      provider: 'grounded_search',
      model: 'extractive-local',
      estimatedCostGbp: 0
    };
  }

  const bulletList = safeItems
    .map((it, idx) => `${idx + 1}. [${it.category || 'news'}] ${it.title} — ${it.sourceName || 'Wire'} (${it.sourceUrl || ''})\n   Summary: ${truncate(it.summary || it.body || '', 260)}`)
    .join('\n');

  const userPrompt = [
    `Reporting Window: ${label}`,
    `Captured Stories (${safeItems.length}):`,
    bulletList,
    '',
    'Compile the Weekly UK & European Data Centre & Telecoms Briefing in concise markdown.'
  ].join('\n');

  const llmRes = await callLlmWithFailover({
    tier: 'author',
    systemPrompt: WEEKLY_DIGEST_SYSTEM_PROMPT,
    userPrompt,
    env,
    fetchImpl,
    maxTokens: 900
  });

  const title = `Weekly UK & EU Data Centre & Telecoms Briefing (${label})`;
  if (llmRes.text) {
    return {
      title,
      summary: truncate(llmRes.text.replace(/[#*_`]/g, ''), 240),
      body: llmRes.text.trim(),
      provider: llmRes.provider,
      model: llmRes.model,
      estimatedCostGbp: llmRes.estimatedCostGbp
    };
  }

  const fallbackBody = [
    `## Weekly Highlights (${label})`,
    ...safeItems.map((it) => `- **${it.title}** (${it.sourceName || 'Wire'}): ${truncate(it.summary || '', 180)}${it.sourceUrl ? ` — ${it.sourceUrl}` : ''}`)
  ].join('\n');

  return {
    title,
    summary: truncate(`Top ${safeItems.length} data-centre, telecoms, and engineering updates for ${label}.`, 240),
    body: fallbackBody,
    provider: 'grounded_search',
    model: 'extractive-local',
    estimatedCostGbp: 0
  };
}
