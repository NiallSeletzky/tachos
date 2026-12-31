// Zero-dependency Google Gemini Interactions & Decisions API client (Node 22 native fetch).
// Uses stable /v1/interactions for Gemini 4 / Helium models and /v1beta/decisions for gemini-decision-2.

export const DEFAULT_GEMINI_MODEL = 'gemini-helium';
export const DEFAULT_GEMINI_FRONTIER_MODEL = 'gemini-4-neon';
export const DEFAULT_GEMINI_DEEP_MODEL = 'gemini-4-carbon';
export const DEFAULT_GEMINI_DECISION_MODEL = 'gemini-decision-2';

const RETIRED_GEMINI_MODELS = Object.freeze({
  'gemini-2.5-flash': DEFAULT_GEMINI_MODEL,
  'gemini-2.5-flash-lite': 'gemini-3.5-flash-lite',
  'gemini-2.5-pro': DEFAULT_GEMINI_FRONTIER_MODEL,
  'gemini-2.0-flash': DEFAULT_GEMINI_MODEL,
  'gemini-2.0-flash-lite': 'gemini-3.5-flash-lite',
  'gemini-1.5-flash': DEFAULT_GEMINI_MODEL,
  'gemini-1.5-pro': DEFAULT_GEMINI_FRONTIER_MODEL,
  'gemini-4-argon': DEFAULT_GEMINI_MODEL
});

export function migrateGeminiModel(modelName = '') {
  const clean = String(modelName || '').trim();
  if (!clean) return DEFAULT_GEMINI_MODEL;
  return RETIRED_GEMINI_MODELS[clean] || clean;
}

export function normalizeGeminiBaseUrl(rawBaseUrl = '', { beta = false } = {}) {
  const fallback = beta
    ? 'https://generativelanguage.googleapis.com/v1beta'
    : 'https://generativelanguage.googleapis.com/v1';
  const clean = String(rawBaseUrl || '').trim().replace(/\/+$/, '');
  if (!clean) return fallback;
  if (beta && /\/v1$/.test(clean)) {
    return `${clean.slice(0, -3)}/v1beta`;
  }
  return clean;
}

export function extractInteractionText(payload = {}) {
  const steps = Array.isArray(payload?.steps) ? payload.steps : [];
  if (steps.length > 0) {
    // Match SDK interaction.output_text semantics: last consecutive run of trailing model_output steps.
    const trailingOutputs = [];
    for (let i = steps.length - 1; i >= 0; i -= 1) {
      const step = steps[i];
      if (step?.type === 'model_output') {
        trailingOutputs.unshift(step);
      } else if (trailingOutputs.length > 0) {
        break;
      }
    }
    const chunks = [];
    for (const step of trailingOutputs) {
      const items = Array.isArray(step?.content) ? step.content : [];
      for (const item of items) {
        if (item?.type === 'text' && typeof item.text === 'string' && item.text.trim()) {
          chunks.push(item.text);
        }
      }
    }
    if (chunks.length > 0) return chunks.join('\n').trim();
  }

  // Backward-compatible fallback for legacy generateContent mock stubs.
  const parts = payload?.candidates?.[0]?.content?.parts;
  if (Array.isArray(parts)) {
    return parts.filter((p) => typeof p?.text === 'string').map((p) => p.text).join('\n').trim();
  }
  return '';
}

export function extractInteractionUsage(payload = {}) {
  const usage = payload?.usage || {};
  const legacy = payload?.usageMetadata || {};
  const inputTokens = Number(usage.total_input_tokens ?? usage.input_tokens ?? legacy.promptTokenCount ?? 0) || 0;
  const outputTokens = Number(usage.total_output_tokens ?? usage.output_tokens ?? legacy.candidatesTokenCount ?? 0) || 0;
  const totalTokens = Number(usage.total_tokens ?? legacy.totalTokenCount ?? (inputTokens + outputTokens)) || 0;
  return { inputTokens, outputTokens, totalTokens };
}

export async function createGeminiInteraction({
  apiKey,
  model = DEFAULT_GEMINI_MODEL,
  input,
  systemInstruction = '',
  previousInteractionId = '',
  tools = null,
  responseFormat = null,
  maxOutputTokens = 1200,
  thinkingLevel = '',
  store = false,
  baseUrl = '',
  fetchImpl = globalThis.fetch,
  signal
}) {
  const key = String(apiKey || '').trim();
  if (!key) throw new Error('GEMINI_API_KEY is not configured');

  const resolvedModel = migrateGeminiModel(model);
  const endpoint = `${normalizeGeminiBaseUrl(baseUrl, { beta: false })}/interactions`;
  const body = {
    model: resolvedModel,
    input,
    store: Boolean(store || previousInteractionId)
  };
  if (systemInstruction) body.system_instruction = String(systemInstruction);
  if (previousInteractionId) body.previous_interaction_id = String(previousInteractionId);
  if (Array.isArray(tools) && tools.length > 0) body.tools = tools;
  if (responseFormat && typeof responseFormat === 'object') body.response_format = responseFormat;

  const genConfig = {};
  if (Number.isFinite(Number(maxOutputTokens)) && Number(maxOutputTokens) > 0) {
    genConfig.max_output_tokens = Math.round(Number(maxOutputTokens));
  }
  if (thinkingLevel) genConfig.thinking_level = String(thinkingLevel);
  if (Object.keys(genConfig).length > 0) body.generation_config = genConfig;

  const res = await fetchImpl(endpoint, {
    method: 'POST',
    signal,
    headers: {
      'content-type': 'application/json',
      'x-goog-api-key': key
    },
    body: JSON.stringify(body)
  });

  if (!res.ok) {
    const errPayload = await res.json().catch(() => ({}));
    const detail = errPayload?.error?.message ? `: ${errPayload.error.message}` : '';
    throw new Error(`Gemini Interactions HTTP ${res.status}${detail}`);
  }

  const payload = await res.json();
  const text = extractInteractionText(payload);
  if (!text) throw new Error('Gemini returned empty content');
  return {
    id: payload?.id || null,
    model: resolvedModel,
    text,
    usage: extractInteractionUsage(payload),
    steps: Array.isArray(payload?.steps) ? payload.steps : []
  };
}

export async function evaluateGeminiDecisions({
  apiKey,
  model = DEFAULT_GEMINI_DECISION_MODEL,
  input,
  questions,
  baseUrl = '',
  fetchImpl = globalThis.fetch,
  signal
}) {
  const key = String(apiKey || '').trim();
  if (!key) throw new Error('GEMINI_API_KEY is not configured');

  const endpoint = `${normalizeGeminiBaseUrl(baseUrl, { beta: true })}/decisions`;
  const res = await fetchImpl(endpoint, {
    method: 'POST',
    signal,
    headers: {
      'content-type': 'application/json',
      'x-goog-api-key': key
    },
    body: JSON.stringify({
      model: String(model || DEFAULT_GEMINI_DECISION_MODEL).trim(),
      input,
      questions
    })
  });

  if (!res.ok) {
    const errPayload = await res.json().catch(() => ({}));
    const detail = errPayload?.error?.message ? `: ${errPayload.error.message}` : '';
    throw new Error(`Gemini Decisions HTTP ${res.status}${detail}`);
  }

  const payload = await res.json();
  return {
    answers: payload?.answers && typeof payload.answers === 'object' ? payload.answers : {},
    usage: extractInteractionUsage(payload)
  };
}

export async function routeSpecialistWithDecisions({
  question,
  specialists = [],
  env = process.env,
  fetchImpl = globalThis.fetch,
  signal
}) {
  const apiKey = String(env?.GEMINI_API_KEY || '').trim();
  if (!apiKey || String(env?.TACHOS_GEMINI_DECISIONS || '').toLowerCase() === 'false') {
    return null;
  }
  const criteria = {};
  for (const s of specialists) {
    if (s?.id) criteria[s.id] = `${s.title || s.shortName || s.id}: ${s.summary || ''}`.slice(0, 260);
  }
  if (Object.keys(criteria).length < 2) return null;

  const result = await evaluateGeminiDecisions({
    apiKey,
    model: env?.GEMINI_DECISION_MODEL || DEFAULT_GEMINI_DECISION_MODEL,
    baseUrl: env?.GEMINI_BASE_URL || '',
    input: String(question || '').slice(0, 4000),
    questions: {
      specialist: {
        type: 'choice',
        instructions: 'Which TACHOS data-centre engineering specialist is the best owner for this question?',
        criteria
      },
      is_dc_engineering: {
        type: 'noul',
        instructions: 'Is this a genuine data-centre, optical fibre, networking, rack/cooling, or project-handover engineering question?'
      }
    },
    fetchImpl,
    signal
  });

  const pick = result.answers?.specialist;
  if (pick?.type !== 'choice' || !pick.choice) return null;
  const relevance = result.answers?.is_dc_engineering;
  return {
    specialistId: pick.choice,
    confidence: Number(pick.confidence ?? 0),
    probabilities: pick.probabilities || {},
    relevanceProbability: relevance?.type === 'noul' ? Number(relevance.noul ?? 1) : 1,
    usage: result.usage
  };
}

export async function triageNewsItemWithDecisions({
  title,
  summary = '',
  source = '',
  env = process.env,
  fetchImpl = globalThis.fetch,
  signal
}) {
  const apiKey = String(env?.GEMINI_API_KEY || '').trim();
  if (!apiKey || String(env?.TACHOS_GEMINI_DECISIONS || '').toLowerCase() === 'false') {
    return { evaluated: false, accept: true, reason: 'decisions_unconfigured' };
  }

  const input = [
    source ? `Source: ${source}` : '',
    `Title: ${String(title || '').trim()}`,
    summary ? `Summary: ${String(summary || '').trim().slice(0, 1800)}` : ''
  ].filter(Boolean).join('\n');

  const result = await evaluateGeminiDecisions({
    apiKey,
    model: env?.GEMINI_DECISION_MODEL || DEFAULT_GEMINI_DECISION_MODEL,
    baseUrl: env?.GEMINI_BASE_URL || '',
    input,
    questions: {
      is_relevant: {
        type: 'noul',
        instructions: 'Is this item directly relevant to data-centre infrastructure, optical fibre, AI fabrics, switching, power/cooling, or UK/EU colocation delivery?',
        criteria: {
          true_description: 'Covers data-centre builds, subsea/campus fibre, Cisco/NVIDIA networking, rack power/cooling, or commissioning/handover.',
          false_description: 'Consumer gadgets, retail marketing, generic SaaS announcements, or unrelated software news.'
        }
      },
      is_sponsored_fluff: {
        type: 'noul',
        instructions: 'Is this a sponsored advertorial, press-release fluff piece, or thin marketing promo with no technical substance?'
      },
      worth_linkedin: {
        type: 'noul',
        instructions: 'Would a senior UK data-centre engineering director find this valuable as a concise technical LinkedIn briefing?'
      },
      work_area: {
        type: 'choice',
        instructions: 'Which of the TACHOS Five Works best matches this item?',
        criteria: {
          'project-delivery': 'UK/EU colocation builds, planning, commissioning, grid/site readiness, and programme delivery.',
          'rack-stack': 'High-density GPU racks, PDUs, busways, air/liquid cooling, CDUs, and white-space thermal.',
          cabling: 'Optical fibre, MPO/OS2/OM4, 400G/800G optics, PON/POL, subsea fibre, and structured cabling.',
          network: 'Cisco Nexus, NVIDIA Spectrum-X / InfiniBand, EVPN-VXLAN, RoCEv2, AI fabrics, and switching.',
          documentation: 'DCIM, as-built documentation, handover packs, test evidence, and standards governance.'
        }
      }
    },
    fetchImpl,
    signal
  });

  const rel = Number(result.answers?.is_relevant?.noul ?? 1);
  const fluff = Number(result.answers?.is_sponsored_fluff?.noul ?? 0);
  const linkedin = Number(result.answers?.worth_linkedin?.noul ?? 0);
  const workArea = result.answers?.work_area?.choice || 'project-delivery';
  const accept = rel >= 0.55 && fluff < 0.7;

  return {
    evaluated: true,
    accept,
    reason: accept ? 'decisions_accepted' : (fluff >= 0.7 ? 'decisions_sponsored_fluff' : 'decisions_off_topic'),
    relevanceProbability: rel,
    sponsoredProbability: fluff,
    linkedinProbability: linkedin,
    workArea,
    usage: result.usage
  };
}
