// Zero-dependency Google AI Studio Ecosystem client (Node 22 native fetch):
// - Managed File Search Stores (gemini-embedding-2) + multipart upload + operation polling + file_citation parsing
// - Managed Agents (antigravity-preview-09-2026) CRUD & invocation
// - Scheduled Triggers (v1beta/triggers) CRUD
// - Deep Research (deep-research-preview-04-2026) async background runner

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_GEMINI_MODEL,
  extractInteractionText,
  extractInteractionUsage,
  normalizeGeminiBaseUrl
} from './gemini-client.mjs';

export const DEFAULT_EMBEDDING_MODEL = 'models/gemini-embedding-2';
export const DEFAULT_MANAGED_BASE_AGENT = 'antigravity-preview-09-2026';
export const DEFAULT_DEEP_RESEARCH_AGENT = 'deep-research-preview-04-2026';

function resolveApiKey(apiKey = '', env = process.env) {
  const key = String(apiKey || env?.GEMINI_STUDIO_API_KEY || env?.GEMINI_API_KEY || '').trim();
  if (!key) throw new Error('GEMINI_API_KEY (or GEMINI_STUDIO_API_KEY) is required');
  return key;
}

function buildUploadOrigin(baseUrl = '') {
  const beta = normalizeGeminiBaseUrl(baseUrl, { beta: true });
  return beta.replace(/\/v1beta$/, '/upload/v1beta');
}

async function studioJsonFetch(url, { method = 'GET', apiKey, body = null, fetchImpl = globalThis.fetch, signal } = {}) {
  const headers = { 'x-goog-api-key': apiKey };
  const opts = { method, headers, signal };
  if (body !== null && body !== undefined) {
    headers['content-type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  const res = await fetchImpl(url, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.error?.message || `HTTP ${res.status}`;
    throw new Error(`Gemini Studio ${method} ${url} failed (${res.status}): ${msg}`);
  }
  return data;
}

// ============================================================================
// 1. Managed File Search Stores (Semantic + Multimodal RAG)
// ============================================================================

export async function listFileSearchStores({ apiKey, baseUrl, env, fetchImpl = globalThis.fetch, signal } = {}) {
  const key = resolveApiKey(apiKey, env);
  const beta = normalizeGeminiBaseUrl(baseUrl, { beta: true });
  const data = await studioJsonFetch(`${beta}/fileSearchStores`, { apiKey: key, fetchImpl, signal });
  return Array.isArray(data?.fileSearchStores) ? data.fileSearchStores : [];
}

export async function createFileSearchStore({
  displayName,
  embeddingModel = DEFAULT_EMBEDDING_MODEL,
  apiKey,
  baseUrl,
  env,
  fetchImpl = globalThis.fetch,
  signal
}) {
  const key = resolveApiKey(apiKey, env);
  const beta = normalizeGeminiBaseUrl(baseUrl, { beta: true });
  return studioJsonFetch(`${beta}/fileSearchStores`, {
    method: 'POST',
    apiKey: key,
    body: { displayName: String(displayName), embedding_model: embeddingModel },
    fetchImpl,
    signal
  });
}

export async function ensureFileSearchStore({ displayName, embeddingModel = DEFAULT_EMBEDDING_MODEL, apiKey, baseUrl, env, fetchImpl = globalThis.fetch, signal }) {
  const existing = await listFileSearchStores({ apiKey, baseUrl, env, fetchImpl, signal });
  const found = existing.find((s) => s?.displayName === displayName);
  if (found) return { store: found, created: false };
  const created = await createFileSearchStore({ displayName, embeddingModel, apiKey, baseUrl, env, fetchImpl, signal });
  return { store: created, created: true };
}

export async function listFileSearchDocuments({ storeName, apiKey, baseUrl, env, fetchImpl = globalThis.fetch, signal }) {
  const key = resolveApiKey(apiKey, env);
  const beta = normalizeGeminiBaseUrl(baseUrl, { beta: true });
  const data = await studioJsonFetch(`${beta}/${storeName}/documents`, { apiKey: key, fetchImpl, signal });
  return Array.isArray(data?.documents) ? data.documents : [];
}

export async function uploadToFileSearchStore({
  storeName,
  filePath = '',
  buffer = null,
  displayName = '',
  mimeType = 'text/plain',
  customMetadata = [],
  wait = true,
  pollIntervalMs = 2000,
  maxWaitMs = 90_000,
  apiKey,
  baseUrl,
  env,
  fetchImpl = globalThis.fetch,
  signal
}) {
  const key = resolveApiKey(apiKey, env);
  const uploadBase = buildUploadOrigin(baseUrl);
  const beta = normalizeGeminiBaseUrl(baseUrl, { beta: true });

  const fileBytes = buffer ? Buffer.from(buffer) : fs.readFileSync(filePath);
  const resolvedName = displayName || (filePath ? path.basename(filePath) : 'document.txt');
  const metadata = { displayName: resolvedName, mimeType };
  if (Array.isArray(customMetadata) && customMetadata.length > 0) {
    metadata.customMetadata = customMetadata;
  }

  const boundary = `tachos_fs_${crypto.randomBytes(8).toString('hex')}`;
  const head = Buffer.from(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`,
    'utf8'
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8');
  const multipartBody = Buffer.concat([head, fileBytes, tail]);

  const res = await fetchImpl(`${uploadBase}/${storeName}:uploadToFileSearchStore?uploadType=multipart`, {
    method: 'POST',
    signal,
    headers: {
      'x-goog-api-key': key,
      'content-type': `multipart/related; boundary=${boundary}`
    },
    body: multipartBody
  });
  let operation = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`File Search upload failed (${res.status}): ${operation?.error?.message || 'upload error'}`);
  }

  if (wait && operation?.name && !operation.done) {
    const deadline = Date.now() + maxWaitMs;
    while (!operation.done && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
      operation = await studioJsonFetch(`${beta}/${operation.name}`, { apiKey: key, fetchImpl, signal });
    }
  }
  return operation;
}

export function extractFileCitations(payload = {}) {
  const citations = [];
  const seen = new Set();
  const steps = Array.isArray(payload?.steps) ? payload.steps : [];
  for (const step of steps) {
    if (step?.type !== 'model_output') continue;
    for (const block of Array.isArray(step.content) ? step.content : []) {
      for (const ann of Array.isArray(block?.annotations) ? block.annotations : []) {
        if (ann?.type === 'file_citation') {
          const key = `${ann.file_name || ''}|${ann.source || ''}`;
          if (!seen.has(key)) {
            seen.add(key);
            citations.push({
              fileName: ann.file_name || 'File Search Source',
              source: ann.source || ''
            });
          }
        }
      }
    }
  }
  return citations;
}

export async function queryFileSearch({
  question,
  storeNames = [],
  systemInstruction = '',
  model = DEFAULT_GEMINI_MODEL,
  maxOutputTokens = 1200,
  apiKey,
  baseUrl,
  env,
  fetchImpl = globalThis.fetch,
  signal
}) {
  const key = resolveApiKey(apiKey, env);
  const v1 = normalizeGeminiBaseUrl(baseUrl, { beta: false });
  const body = {
    model,
    input: String(question || ''),
    store: false,
    tools: [{ type: 'file_search', file_search_store_names: storeNames }],
    generation_config: { max_output_tokens: maxOutputTokens }
  };
  if (systemInstruction) body.system_instruction = systemInstruction;
  const payload = await studioJsonFetch(`${v1}/interactions`, { method: 'POST', apiKey: key, body, fetchImpl, signal });
  return {
    id: payload?.id || null,
    text: extractInteractionText(payload),
    citations: extractFileCitations(payload),
    usage: extractInteractionUsage(payload)
  };
}

// ============================================================================
// 2. Permanent Managed Agents & Scheduled Triggers (v1beta/agents & triggers)
// ============================================================================

export async function listManagedAgents({ apiKey, baseUrl, env, fetchImpl = globalThis.fetch, signal } = {}) {
  const key = resolveApiKey(apiKey, env);
  const beta = normalizeGeminiBaseUrl(baseUrl, { beta: true });
  const data = await studioJsonFetch(`${beta}/agents`, { apiKey: key, fetchImpl, signal });
  return Array.isArray(data?.agents) ? data.agents : [];
}

export async function createManagedAgent({
  id,
  baseAgent = DEFAULT_MANAGED_BASE_AGENT,
  model = DEFAULT_GEMINI_MODEL,
  systemInstruction,
  sources = [],
  networkAllowlist = null,
  apiKey,
  baseUrl,
  env,
  fetchImpl = globalThis.fetch,
  signal
}) {
  const key = resolveApiKey(apiKey, env);
  const beta = normalizeGeminiBaseUrl(baseUrl, { beta: true });
  const environment = { type: 'remote' };
  if (Array.isArray(sources) && sources.length > 0) environment.sources = sources;
  if (Array.isArray(networkAllowlist) && networkAllowlist.length > 0) {
    environment.network = { allowlist: networkAllowlist };
  }
  return studioJsonFetch(`${beta}/agents`, {
    method: 'POST',
    apiKey: key,
    body: {
      id,
      base_agent: baseAgent,
      agent_config: { type: 'antigravity', model },
      system_instruction: systemInstruction,
      environment
    },
    fetchImpl,
    signal
  });
}

export async function invokeManagedAgent({
  agentId,
  input,
  previousInteractionId = '',
  background = false,
  apiKey,
  baseUrl,
  env,
  fetchImpl = globalThis.fetch,
  signal
}) {
  const key = resolveApiKey(apiKey, env);
  const beta = normalizeGeminiBaseUrl(baseUrl, { beta: true });
  const body = { agent: agentId, input };
  if (previousInteractionId) body.previous_interaction_id = previousInteractionId;
  if (background) body.background = true;
  const payload = await studioJsonFetch(`${beta}/interactions`, { method: 'POST', apiKey: key, body, fetchImpl, signal });
  return {
    id: payload?.id || null,
    status: payload?.status || 'completed',
    environmentId: payload?.environment_id || null,
    text: extractInteractionText(payload),
    usage: extractInteractionUsage(payload),
    raw: payload
  };
}

export async function listTriggers({ apiKey, baseUrl, env, fetchImpl = globalThis.fetch, signal } = {}) {
  const key = resolveApiKey(apiKey, env);
  const beta = normalizeGeminiBaseUrl(baseUrl, { beta: true });
  const data = await studioJsonFetch(`${beta}/triggers`, { apiKey: key, fetchImpl, signal });
  return Array.isArray(data?.triggers) ? data.triggers : [];
}

export async function createTrigger({
  displayName,
  schedule,
  timeZone = 'Europe/London',
  agentId,
  input,
  apiKey,
  baseUrl,
  env,
  fetchImpl = globalThis.fetch,
  signal
}) {
  const key = resolveApiKey(apiKey, env);
  const beta = normalizeGeminiBaseUrl(baseUrl, { beta: true });
  return studioJsonFetch(`${beta}/triggers`, {
    method: 'POST',
    apiKey: key,
    body: {
      display_name: displayName,
      schedule,
      time_zone: timeZone,
      interaction: {
        agent: agentId,
        input: typeof input === 'string' ? [{ type: 'text', text: input }] : input
      }
    },
    fetchImpl,
    signal
  });
}

export async function startDeepResearch({
  prompt,
  fileSearchStoreNames = [],
  agent = DEFAULT_DEEP_RESEARCH_AGENT,
  apiKey,
  baseUrl,
  env,
  fetchImpl = globalThis.fetch,
  signal
}) {
  const key = resolveApiKey(apiKey, env);
  const beta = normalizeGeminiBaseUrl(baseUrl, { beta: true });
  const body = { agent, input: prompt, background: true };
  if (Array.isArray(fileSearchStoreNames) && fileSearchStoreNames.length > 0) {
    body.tools = [{ type: 'file_search', file_search_store_names: fileSearchStoreNames }];
  }
  return studioJsonFetch(`${beta}/interactions`, { method: 'POST', apiKey: key, body, fetchImpl, signal });
}
