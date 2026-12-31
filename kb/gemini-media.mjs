// Zero-dependency Nano Banana 3 (gemini-nano-banana-3) Media & Layered SVG client (Node 22 native fetch).
// Uses /v1beta/interactions for lossless PNG, transparent alpha, and editable layered SVG diagrams.

import { normalizeGeminiBaseUrl, extractInteractionText, extractInteractionUsage } from './gemini-client.mjs';

export const DEFAULT_IMAGE_MODEL = 'gemini-nano-banana-3';
export const TACHITUDE_STYLE_PREFIX =
  'Classical Renaissance engraving & warm oil-painting illustration in the TACHOS LTD Tachitude palette (warm cream #fffaf2, parchment #f6eee1, deep ink #192733, teal #176579, coral #de6046, burnished gold #f6c477), clean editorial composition with zero embedded text: ';

function resolveApiKey(apiKey = '', env = process.env) {
  const key = String(apiKey || env?.GEMINI_STUDIO_API_KEY || env?.GEMINI_API_KEY || '').trim();
  if (!key) throw new Error('GEMINI_API_KEY (or GEMINI_STUDIO_API_KEY) is required');
  return key;
}

export function extractInteractionImages(payload = {}) {
  const images = [];
  const steps = Array.isArray(payload?.steps) ? payload.steps : [];
  for (const step of steps) {
    if (step?.type !== 'model_output') continue;
    for (const item of Array.isArray(step.content) ? step.content : []) {
      if (item?.type === 'image' && typeof item.data === 'string' && item.data.length > 0) {
        const mimeType = String(item.mime_type || 'image/png');
        const buffer = Buffer.from(item.data, 'base64');
        const isSvg = mimeType.toLowerCase().includes('svg');
        images.push({
          mimeType,
          isSvg,
          data: item.data,
          buffer,
          svgText: isSvg ? buffer.toString('utf8') : null
        });
      }
    }
  }
  return images;
}

export async function generateTachitudePlate({
  prompt,
  aspectRatio = '16:9',
  imageSize = '2K',
  mimeType = 'image/png',
  background = 'auto',
  thinkingLevel = 'medium',
  applyTachitudeStyle = true,
  model = DEFAULT_IMAGE_MODEL,
  apiKey,
  baseUrl,
  env = process.env,
  fetchImpl = globalThis.fetch,
  signal
}) {
  const key = resolveApiKey(apiKey, env);
  const beta = normalizeGeminiBaseUrl(baseUrl, { beta: true });
  const fullPrompt = applyTachitudeStyle ? `${TACHITUDE_STYLE_PREFIX}${String(prompt || '').trim()}` : String(prompt || '').trim();

  // Nano Banana 3 rules: omit max_output_tokens; thinking_level must be minimal/medium/high (never low).
  const safeThinking = ['minimal', 'medium', 'high'].includes(thinkingLevel) ? thinkingLevel : 'medium';
  const body = {
    model,
    input: fullPrompt,
    store: false,
    response_modalities: ['text', 'image'],
    generation_config: { thinking_level: safeThinking },
    response_format: {
      type: 'image',
      aspect_ratio: aspectRatio,
      image_size: imageSize,
      mime_type: background === 'transparent' ? 'image/png' : mimeType,
      background
    }
  };

  const res = await fetchImpl(`${beta}/interactions`, {
    method: 'POST',
    signal: signal || AbortSignal.timeout(300_000),
    headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify(body)
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`Nano Banana 3 HTTP ${res.status}: ${payload?.error?.message || 'image generation failed'}`);
  }
  const images = extractInteractionImages(payload);
  if (images.length === 0) throw new Error('Nano Banana 3 returned no image outputs');

  return {
    id: payload?.id || null,
    model,
    image: images[images.length - 1],
    images,
    caption: extractInteractionText(payload),
    usage: extractInteractionUsage(payload)
  };
}

export async function generateTechnicalSvgDiagram({
  prompt,
  aspectRatio = '16:9',
  imageSize = '2K',
  thinkingLevel = 'medium',
  model = DEFAULT_IMAGE_MODEL,
  apiKey,
  baseUrl,
  env = process.env,
  fetchImpl = globalThis.fetch,
  signal
}) {
  const key = resolveApiKey(apiKey, env);
  const beta = normalizeGeminiBaseUrl(baseUrl, { beta: true });
  // svg_layering requires thinking_level medium or high and single-turn (no previous_interaction_id, no tools).
  const safeThinking = thinkingLevel === 'high' ? 'high' : 'medium';

  const body = {
    model,
    input: `Clean UK data-centre engineering technical diagram in the TACHOS Tachitude palette (#192733 ink, #176579 teal, #de6046 coral, #fffaf2 cream background, #f6eee1 parchment panels), crisp vector labels and boxes, British English: ${String(prompt || '').trim()}`,
    store: false,
    response_modalities: ['text', 'image'],
    generation_config: {
      thinking_level: safeThinking,
      image_config: { task: 'svg_layering' }
    },
    response_format: {
      type: 'image',
      aspect_ratio: aspectRatio,
      image_size: imageSize
    }
  };

  const res = await fetchImpl(`${beta}/interactions`, {
    method: 'POST',
    signal: signal || AbortSignal.timeout(300_000),
    headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify(body)
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`Nano Banana 3 SVG HTTP ${res.status}: ${payload?.error?.message || 'svg generation failed'}`);
  }
  const images = extractInteractionImages(payload);
  const svgImage = images.find((img) => img.isSvg) || null;
  const previewImage = images.find((img) => !img.isSvg) || null;
  if (!svgImage && !previewImage) {
    throw new Error('Nano Banana 3 SVG layering returned no visual outputs');
  }

  return {
    id: payload?.id || null,
    model,
    svgText: svgImage?.svgText || null,
    svgBuffer: svgImage?.buffer || null,
    previewPng: previewImage?.buffer || null,
    caption: extractInteractionText(payload),
    usage: extractInteractionUsage(payload)
  };
}
