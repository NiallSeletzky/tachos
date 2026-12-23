// TACHOS LTD — LinkedIn Editorial & Publishing Agent
// Drafts grounded UK B2B engineering posts from TACHOS Briefings, News Wire,
// Engineer-Verified Knowledge Base guides, and The Five Works; manages the
// Operator Console approval queue; and publishes to LinkedIn Company Page
// urn:li:organization:146598164 via the official Posts API (/rest/posts).

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createStore, WORK_AREAS } from '../store.mjs';
import { callLlmWithFailover } from '../llm.mjs';
import { sanitizePlainText, stripHtmlSafe } from '../sanitize.mjs';
import {
  resolveLinkedInConfig,
  summarizeTokenHealth,
  refreshLinkedInToken,
  uploadLinkedInImage,
  publishOrganizationPost
} from '../linkedin-client.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_REPO_ROOT = path.resolve(__dirname, '..', '..');

const LINKEDIN_SYSTEM_PROMPT = [
  'You are the daily technical editorial desk for TACHOS LTD (UK Companies House no. 17459934), a UK & European data-centre build-out and network infrastructure delivery company.',
  'Write a brief, high-credibility B2B LinkedIn Company Page post in British English (data centres, fibre, standardisation, handover) with a subtle touch of dry engineering humour — sharp, human, and professional, never stiff corporate jargon or gimmicky memes.',
  'Rules:',
  '- Start with a punchy 1-line data-centre build-out or network observation (under 140 characters).',
  '- Follow with 3 to 4 crisp, practical bullet points grounded strictly in the provided source context.',
  '- Close with one short, memorable takeaway (a light touch of dry field-engineer wit is welcome if natural).',
  '- Never fabricate metrics, test thresholds, vendor part numbers, or client names.',
  '- NEVER claim formal standards compliance, accreditation, or certification; frame ISO/IEC, IEEE, BICSI, and ASHRAE strictly as working-basis technical references.',
  '- Include the provided canonical URL cleanly near the end.',
  '- Finish with 4 to 5 relevant hashtags (e.g. #DataCentres #DataCentreBuildOut #OpticalFibre #NetworkInfrastructure #UKDataCentres).',
  '- Total length: 650 to 1,350 characters. Plain text only (no Markdown headings or **bold** syntax, since LinkedIn does not render Markdown).'
].join('\n');

export const LAUNCH_KIT_POSTS = Object.freeze([
  {
    slug: 'launch-the-five-works',
    sourceType: 'launch_kit',
    sourceRef: 'launch:five-works',
    title: 'Introducing TACHOS LTD — The Five Works',
    articleUrl: 'https://tachos.co.uk/',
    articleTitle: 'The Five Works | TACHOS — UK Data Centre & Network Infrastructure',
    articleDescription:
      'UK & European data-centre project delivery, rack & stack, structured cabling & fibre testing, network implementation, and as-built handover documentation.',
    imagePath: 'assets/social/tachos-linkedin-card.png',
    hashtags: ['#DataCentres', '#NetworkInfrastructure', '#StructuredCabling', '#OpticalFibre', '#UKTech'],
    commentary: [
      'Most data-centre delivery failures do not happen because a switch refused to boot.',
      '',
      'They happen in the seams between teams:',
      '• A cabinet goes in before the rack elevation is frozen',
      '• Fibre trunks are patched before end-face inspection and port matrices are signed off',
      '• Cutover runs without a documented rollback trigger',
      '• As-built documentation is treated as an afterthought two weeks after handover',
      '',
      'At TACHOS LTD, we structure UK and European data-centre delivery around five connected work areas — The Five Works:',
      '1. Project Delivery — scope baselines, readiness gates, and change control',
      '2. Rack & Stack — physical cabinet prep, airflow/power checks, and asset logging',
      '3. Cabling & Patch Management — structured copper & fibre craft, labelling, and test evidence',
      '4. Network Implementation — pre-checks, maintenance windows, and verified rollback paths',
      '5. Documentation & Handover — continuous as-built capture from Day 1 through O&M sign-off',
      '',
      'Explore our open working-basis engineering guides, technical briefings, and live UK/EU wire at https://tachos.co.uk/',
      '',
      'Planning a UK or European build, refresh, or cabling package? Reach us at info@tachos.co.uk.',
      '',
      '#DataCentres #NetworkInfrastructure #StructuredCabling #OpticalFibre #UKTech'
    ].join('\n')
  },
  {
    slug: 'launch-pon-pol-briefing',
    sourceType: 'briefing',
    sourceRef: 'briefing:passive-optical-lan-pon-data-centre-campuses.html',
    title: 'Technical Briefing: PON & Passive Optical LAN (POL) for Data Centre Campuses',
    articleUrl: 'https://tachos.co.uk/briefings/passive-optical-lan-pon-data-centre-campuses.html',
    articleTitle: 'Passive Optical Networks (PON) & Passive Optical LAN (POL) for Modern Data Centre Campuses',
    articleDescription:
      'Architecture, ITU-T GPON/XGS-PON/25G-PON/50G-PON wavelength coexistence, worked 1x32 link budget, and SC/APC craft.',
    imagePath: 'assets/social/tachos-linkedin-card.png',
    hashtags: ['#OpticalFibre', '#PON', '#POL', '#DataCentreDesign', '#StructuredCabling', '#UKDataCentres'],
    commentary: [
      'Where does Passive Optical LAN (POL) belong on a modern data-centre campus — and where does it strictly NOT belong?',
      '',
      'We just published our latest TACHOS Technical Briefing on Passive Optical Networks (XGS-PON, 25G-PON, and 50G-PON) for multi-hall data-centre campuses.',
      '',
      'The short engineering boundary:',
      '• Strong fit for campus & facility infrastructure: BMS/EPMS telemetry, CCTV, access control, Wi-Fi backhaul, security gates, and admin offices — eliminating powered intermediate closets (IDFs) across up to 20 km over passive OS2 splitters.',
      '• Out of bounds for east-west AI/GPU compute fabrics, storage replication, or ultra-low-latency rails — TDMA upstream contention does not belong in the compute hall.',
      '',
      'Inside the 3-page briefing (web + downloadable PDF):',
      '• ITU-T GPON / XGS-PON / 25GS-PON / 50G-PON wavelength coexistence map',
      '• Worked 1x32 XGS-PON optical link budget (29 dB N1 class, margin check)',
      '• Physical-layer craft: why SC/APC angled polish matters on shared splitter trees',
      '',
      'Read the briefing or download the PDF: https://tachos.co.uk/briefings/passive-optical-lan-pon-data-centre-campuses.html',
      '(Published as a working-basis engineering reference to adapt against approved site designs and manufacturer specs.)',
      '',
      '#OpticalFibre #PON #POL #DataCentreDesign #StructuredCabling #UKDataCentres'
    ].join('\n')
  },
  {
    slug: 'launch-cabling-800g-craft',
    sourceType: 'launch_kit',
    sourceRef: 'launch:cabling-800g-craft',
    title: 'WA-03 Cabling & Fibre Craft at 400G and 800G',
    articleUrl: 'https://tachos.co.uk/cabling.html',
    articleTitle: '3 · Cabling & Patch Management | TACHOS',
    articleDescription:
      'Structured copper and optical fibre installation, endpoint labelling, port matrices, and inspection/testing informed by ISO/IEC 11801 and ISO/IEC 14763-3.',
    imagePath: 'assets/social/tachos-linkedin-card.png',
    hashtags: ['#OpticalFibre', '#800G', '#StructuredCabling', '#MPO', '#DataCentres'],
    commentary: [
      'At 400G and 800G, your optical link budget leaves almost nowhere to hide.',
      '',
      'A single contaminated MPO end-face or mismatched polarity cassette can turn a planned rack-and-stack window into hours of fault-finding.',
      '',
      'Our Cabling & Patch Management (WA-03) working-basis methodology keeps physical-layer discipline front and centre:',
      '• Inspect before every mate — never assume a factory dust cap equals a clean ferrule',
      '• Verify MPO-12 / MPO-16 polarity end-to-end before patching live optics',
      '• Maintain port matrices and endpoint labels live as cables land — not retrospectively',
      '• Package Tier 1 (OLTS) and Tier 2 (OTDR) traces directly into the handover register (informed by ISO/IEC 14763-3 where applicable)',
      '',
      'Explore WA-03 cabling scope and ask our Knowledge Base a fibre question: https://tachos.co.uk/cabling.html',
      '',
      '#OpticalFibre #800G #StructuredCabling #MPO #DataCentres'
    ].join('\n')
  },
  {
    slug: 'launch-handover-day-one',
    sourceType: 'launch_kit',
    sourceRef: 'launch:handover-day-one',
    title: 'WA-05: Why Data-Centre Handover Documentation Starts on Day 1',
    articleUrl: 'https://tachos.co.uk/documentation.html',
    articleTitle: '5 · Documentation & Handover | TACHOS',
    articleDescription:
      'Continuous as-built capture, test-evidence compilation, snag closeout, O&M transfer, and formal client acceptance sign-off.',
    imagePath: 'assets/social/tachos-linkedin-card.png',
    hashtags: ['#DataCentreOperations', '#DCIM', '#ProjectDelivery', '#AsBuilt', '#Handover'],
    commentary: [
      'If your as-built pack is written during the final week of a data-centre build, it is already fiction.',
      '',
      'By handover week, patch cords have shifted during troubleshooting, labels have changed, and nobody remembers which serial landed in U24 versus U26.',
      '',
      'In Work Area 5 (Documentation & Handover), we treat the handover pack as a live artefact built incrementally from Day 1:',
      '• Single document register from site readiness survey to formal acceptance sign-off',
      '• Serial and asset logs captured at rack-and-stack, not re-audited later',
      '• Port matrices and optical/copper test evidence linked directly per circuit ID',
      '• Snag registers closed with photographic and test proof before O&M transfer',
      '',
      'A clean handover is not paperwork — it is what lets an operations engineer touch a rack at 03:00 with confidence.',
      '',
      'See how we structure handover packs: https://tachos.co.uk/documentation.html',
      '',
      '#DataCentreOperations #DCIM #ProjectDelivery #AsBuilt #Handover'
    ].join('\n')
  },
  {
    slug: 'launch-open-kb-news-wire',
    sourceType: 'launch_kit',
    sourceRef: 'launch:open-kb-news-wire',
    title: 'Open TACHOS Knowledge Base, Specialist Q&A & Live UK/EU Wire',
    articleUrl: 'https://tachos.co.uk/#knowledge-base',
    articleTitle: 'TACHOS Technical Knowledge Base & Live Data Centre Wire',
    articleDescription:
      'Engineer-verified guides, specialist Q&A on fibre, NVIDIA fabrics, Cisco Nexus, rack cooling, and a live UK/EU data-centre news wire.',
    imagePath: 'assets/social/tachos-linkedin-card.png',
    hashtags: ['#DataCentres', '#NetworkEngineering', '#AIInfrastructure', '#UKDataCentres', '#Telecoms'],
    commentary: [
      'We built an open UK technical Knowledge Base, specialist Q&A assistant, and live Data Centre & Telecoms Wire on tachos.co.uk.',
      '',
      'Whether you are checking:',
      '• MPO polarity and optical link budgets',
      '• NVIDIA Spectrum-X and InfiniBand fabric topologies',
      '• Cisco Nexus BGP EVPN-VXLAN cutover pre-checks and rollback gates',
      '• High-density rack thermal and 3-phase power planning',
      '• Or tracking UK/EU hyperscale campus builds and power-grid developments',
      '',
      'Every answer cites its sources explicitly, separates engineer-verified guides from AI-drafted outlines, and never bluffs standards compliance.',
      '',
      'Explore the Knowledge Base and community forum:',
      '• Knowledge Base & Wire: https://tachos.co.uk/#knowledge-base',
      '• Technical Forum: https://tachos.co.uk/forum/',
      '• RSS Wire: https://ai.tachos.co.uk/kb/api/v1/news/rss.xml',
      '',
      '#DataCentres #NetworkEngineering #AIInfrastructure #UKDataCentres #Telecoms'
    ].join('\n')
  }
]);

function slugify(value, maxLen = 72) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLen);
}

function extractHashtags(text = '') {
  const found = String(text || '').match(/#[A-Za-z][A-Za-z0-9_]{1,40}/g) || [];
  return [...new Set(found)].slice(0, 8);
}

function discoverBriefings(repoRoot = DEFAULT_REPO_ROOT) {
  const dir = path.join(repoRoot, 'briefings');
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir).filter((f) => f.endsWith('.html') && f !== 'index.html');
  const results = [];
  for (const filename of entries) {
    try {
      const html = fs.readFileSync(path.join(dir, filename), 'utf8');
      const titleMatch = html.match(/<title>([^<]+)<\/title>/i);
      const descMatch = html.match(/<meta\s+name=["']description["']\s+content=["']([^"']+)["']/i);
      const canonMatch = html.match(/<link\s+rel=["']canonical["']\s+href=["']([^"']+)["']/i);
      const title = sanitizePlainText(titleMatch ? titleMatch[1].replace(/\s*\|\s*TACHOS.*$/i, '') : filename);
      const description = sanitizePlainText(descMatch ? descMatch[1] : '');
      const url = canonMatch ? canonMatch[1].trim() : `https://tachos.co.uk/briefings/${filename}`;
      results.push({
        sourceType: 'briefing',
        sourceRef: `briefing:${filename}`,
        title,
        summary: description,
        url,
        articleTitle: title,
        articleDescription: description
      });
    } catch {
      // Skip unreadable briefing files.
    }
  }
  return results;
}

export function seedLaunchPack(store) {
  const seeded = [];
  const skipped = [];
  for (const post of LAUNCH_KIT_POSTS) {
    const existing = store.getLinkedInPostBySlug(post.slug);
    if (existing || store.hasLinkedInPostForSource(post.sourceType, post.sourceRef)) {
      skipped.push(post.slug);
      continue;
    }
    const created = store.upsertLinkedInPost({
      ...post,
      status: 'draft',
      provider: 'tachos-launch-kit',
      model: 'editorial-v1'
    });
    seeded.push(created.slug);
  }
  return { seeded, skipped, totalLaunchPosts: LAUNCH_KIT_POSTS.length };
}

export function selectNextLinkedInCandidate(store, { repoRoot = DEFAULT_REPO_ROOT } = {}) {
  // 1. Latest published daily News Wire item first (keeps daily build-out sweep -> LinkedIn in lockstep)
  const newsItems = store.listNewsWireItems({ status: 'published', limit: 20 });
  for (const item of newsItems) {
    const ref = `news:${item.slug}`;
    if (!store.hasLinkedInPostForSource('news_wire', ref)) {
      const targetUrl = item.forumUrl || 'https://tachos.co.uk/#news-wire';
      return {
        sourceType: 'news_wire',
        sourceRef: ref,
        title: sanitizePlainText(item.title),
        summary: sanitizePlainText(item.summary || item.body || '').slice(0, 700),
        body: stripHtmlSafe(item.body || '').slice(0, 1400),
        sourceName: item.sourceName || 'TACHOS Wire',
        sourceUrl: item.sourceUrl || '',
        url: targetUrl,
        articleTitle: sanitizePlainText(item.title),
        articleDescription: sanitizePlainText(item.summary || '').slice(0, 300)
      };
    }
  }

  // 2. New technical briefings on disk
  for (const briefing of discoverBriefings(repoRoot)) {
    if (!store.hasLinkedInPostForSource(briefing.sourceType, briefing.sourceRef)) {
      return briefing;
    }
  }

  // 3. Engineer-verified KB articles
  const articles = store.listArticles({ status: 'engineer_verified', limit: 15 });
  for (const article of articles) {
    const ref = `kb:${article.slug}`;
    if (!store.hasLinkedInPostForSource('kb_article', ref)) {
      return {
        sourceType: 'kb_article',
        sourceRef: ref,
        title: article.title,
        summary: article.summary,
        body: Array.isArray(article.checklist) ? article.checklist.map((c) => `- ${c}`).join('\n') : '',
        url: article.sourceUrl || 'https://tachos.co.uk/#knowledge-base',
        articleTitle: article.title,
        articleDescription: article.summary
      };
    }
  }

  // 4. Rotating Five Works spotlight (keyed by ISO week so it refreshes periodically)
  const now = new Date();
  const weekKey = `${now.getUTCFullYear()}-W${String(Math.ceil((now.getUTCDate() + 6) / 7)).padStart(2, '0')}-${now.getUTCMonth() + 1}`;
  for (const area of WORK_AREAS) {
    const ref = `five_works:${area.id}:${weekKey}`;
    if (!store.hasLinkedInPostForSource('five_works', ref)) {
      return {
        sourceType: 'five_works',
        sourceRef: ref,
        title: `TACHOS Five Works — ${area.label}`,
        summary: `${area.lead} Practical UK and European data-centre delivery methodology.`,
        url: area.sourceUrl,
        articleTitle: `${area.label} | TACHOS`,
        articleDescription: area.lead
      };
    }
  }

  return null;
}

function buildFallbackCommentary(candidate) {
  const title = sanitizePlainText(candidate.title || 'TACHOS Data-Centre Engineering Update');
  const summary = sanitizePlainText(candidate.summary || '').slice(0, 460);
  const url = candidate.url || 'https://tachos.co.uk/';
  const bullets = String(candidate.body || '')
    .split('\n')
    .map((line) => line.replace(/^[-•*]\s*/, '').trim())
    .filter((line) => line.length >= 16 && !line.startsWith('#'))
    .slice(0, 4);

  const lines = [
    title,
    '',
    ...(summary ? [summary, ''] : []),
    ...(bullets.length > 0 ? ['Key engineering takeaways:', ...bullets.map((b) => `• ${b}`), ''] : []),
    `Read more on TACHOS: ${url}`,
    ...(candidate.sourceUrl && candidate.sourceUrl !== url ? [`Source reference: ${candidate.sourceUrl}`] : []),
    '',
    'Commercial & site survey enquiries: info@tachos.co.uk',
    '',
    '#DataCentres #NetworkInfrastructure #OpticalFibre #UKDataCentres #Engineering'
  ];

  return lines.join('\n').trim();
}

export async function draftLinkedInPost({
  candidate,
  env = process.env,
  fetchImpl = globalThis.fetch
} = {}) {
  if (!candidate || !candidate.title) {
    throw new Error('A valid candidate object with title is required to draft a LinkedIn post.');
  }

  const userPrompt = [
    `Source type: ${candidate.sourceType}`,
    `Title: ${candidate.title}`,
    candidate.sourceName ? `Publisher: ${candidate.sourceName}` : '',
    candidate.summary ? `Summary: ${candidate.summary}` : '',
    candidate.body ? `Technical notes:\n${candidate.body.slice(0, 1400)}` : '',
    `Canonical TACHOS link to include: ${candidate.url || 'https://tachos.co.uk/'}`,
    candidate.sourceUrl && candidate.sourceUrl !== candidate.url
      ? `External source URL (optional attribution): ${candidate.sourceUrl}`
      : '',
    '',
    'Write the ready-to-publish LinkedIn Company Page post now. Plain text only (no Markdown bold/headings).'
  ]
    .filter(Boolean)
    .join('\n');

  const llmResult = await callLlmWithFailover({
    tier: 'standard',
    systemPrompt: LINKEDIN_SYSTEM_PROMPT,
    userPrompt,
    env,
    fetchImpl,
    maxTokens: 650
  });

  const cleanText = String(llmResult.text || '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .trim();

  const commentary = cleanText.length >= 120 ? cleanText : buildFallbackCommentary(candidate);
  const hashtags = extractHashtags(commentary);
  const slugBase = slugify(`${candidate.sourceType}-${candidate.title}`, 64) || 'linkedin-post';
  const suffix = crypto
    .createHash('sha1')
    .update(`${candidate.sourceType}:${candidate.sourceRef || candidate.title}`)
    .digest('hex')
    .slice(0, 6);

  return {
    slug: `${slugBase}-${suffix}`,
    sourceType: candidate.sourceType || 'manual',
    sourceRef: candidate.sourceRef || '',
    title: sanitizePlainText(candidate.title),
    commentary,
    articleUrl: candidate.url || 'https://tachos.co.uk/',
    articleTitle: candidate.articleTitle || sanitizePlainText(candidate.title),
    articleDescription: candidate.articleDescription || sanitizePlainText(candidate.summary || '').slice(0, 300),
    imagePath: candidate.imagePath || 'assets/social/tachos-linkedin-card.png',
    hashtags,
    provider: llmResult.provider || 'grounded_search',
    model: llmResult.model || 'extractive-local',
    estimatedCostGbp: Number(llmResult.estimatedCostGbp || 0)
  };
}

export async function resolveActiveLinkedInAccessToken({
  store,
  config,
  fetchImpl = globalThis.fetch,
  nowMs = Date.now()
} = {}) {
  const stored = store?.getLinkedInToken?.(config.orgId) || null;
  if (stored?.accessToken) {
    const expMs = stored.expiresAt ? Date.parse(stored.expiresAt) : NaN;
    const needsRefresh = Number.isFinite(expMs) && expMs - nowMs <= 86_400_000; // < 24h left
    if (needsRefresh && stored.refreshToken && config.oauthConfigured) {
      try {
        const refreshed = await refreshLinkedInToken({
          refreshToken: stored.refreshToken,
          clientId: config.clientId,
          clientSecret: config.clientSecret,
          fetchImpl,
          nowMs
        });
        store.saveLinkedInToken({
          orgId: config.orgId,
          ...refreshed
        });
        return { accessToken: refreshed.accessToken, source: 'oauth_refreshed', refreshed: true };
      } catch (err) {
        if (Number.isFinite(expMs) && expMs <= nowMs) {
          throw new Error(`LinkedIn access token expired and auto-refresh failed: ${err.message}`);
        }
      }
    }
    if (Number.isFinite(expMs) && expMs <= nowMs) {
      throw new Error('LinkedIn access token has expired. Re-authorise via the Operator Console.');
    }
    return { accessToken: stored.accessToken, source: 'oauth_store', refreshed: false };
  }

  if (config.envAccessToken) {
    return { accessToken: config.envAccessToken, source: 'env', refreshed: false };
  }

  return { accessToken: '', source: 'none', refreshed: false };
}

function resolveSafeSocialImageBuffer(imagePath, repoRoot = DEFAULT_REPO_ROOT) {
  if (!imagePath) return null;
  const resolvedRoot = path.resolve(repoRoot);
  const assetsDir = path.join(resolvedRoot, 'assets');
  const candidatePath = path.resolve(resolvedRoot, String(imagePath));
  if (!candidatePath.startsWith(`${assetsDir}${path.sep}`)) {
    return null;
  }
  if (!fs.existsSync(candidatePath)) return null;
  const ext = path.extname(candidatePath).toLowerCase();
  const mimeType = ext === '.png' ? 'image/png' : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : '';
  if (!mimeType) return null;
  return { buffer: fs.readFileSync(candidatePath), mimeType };
}

export async function publishQueuedLinkedInPost({
  store,
  slug,
  env = process.env,
  fetchImpl = globalThis.fetch,
  dryRun = false,
  attachImage = false,
  repoRoot = DEFAULT_REPO_ROOT,
  basePath = '/kb'
} = {}) {
  const post = store.getLinkedInPostBySlug(slug);
  if (!post) {
    const err = new Error(`LinkedIn post not found: ${slug}`);
    err.statusCode = 404;
    throw err;
  }
  if (post.status === 'published' && !dryRun) {
    return { ok: true, alreadyPublished: true, post };
  }

  const config = resolveLinkedInConfig(env, { basePath });
  let accessToken = '';
  if (!dryRun) {
    const resolved = await resolveActiveLinkedInAccessToken({ store, config, fetchImpl });
    accessToken = resolved.accessToken;
    if (!accessToken) {
      const err = new Error(
        'LinkedIn API is not connected yet. Authorise TACHOS Editorial Publisher in the Operator Console once Community Management API access is approved, or use Copy to Clipboard to post manually.'
      );
      err.statusCode = 409;
      throw err;
    }
  }

  try {
    let imageUrn = '';
    if (attachImage && !dryRun && post.imagePath) {
      const img = resolveSafeSocialImageBuffer(post.imagePath, repoRoot);
      if (img) {
        const uploaded = await uploadLinkedInImage({
          accessToken,
          orgId: config.orgId,
          imageBuffer: img.buffer,
          mimeType: img.mimeType,
          apiVersion: config.apiVersion,
          fetchImpl
        });
        imageUrn = uploaded.imageUrn;
      }
    }

    const result = await publishOrganizationPost({
      accessToken,
      orgId: config.orgId,
      commentary: post.commentary,
      articleUrl: imageUrn ? '' : post.articleUrl,
      articleTitle: post.articleTitle || post.title,
      articleDescription: post.articleDescription,
      imageUrn,
      apiVersion: config.apiVersion,
      dryRun,
      fetchImpl
    });

    if (dryRun) {
      return { ok: true, dryRun: true, post, preview: result };
    }

    const updated = store.updateLinkedInPost(post.slug, {
      status: 'published',
      linkedinPostUrn: result.postUrn,
      linkedinPostUrl: result.postUrl,
      errorMessage: '',
      publishedAt: new Date().toISOString()
    });
    return { ok: true, dryRun: false, post: updated, result };
  } catch (err) {
    if (!dryRun) {
      store.updateLinkedInPost(post.slug, {
        status: 'failed',
        errorMessage: String(err.message || err).slice(0, 400)
      });
    }
    throw err;
  }
}

export async function runLinkedInPublisher({
  store,
  env = process.env,
  fetchImpl = globalThis.fetch,
  mode = 'auto',
  maxPosts = 1,
  dryRun = false,
  repoRoot = DEFAULT_REPO_ROOT,
  basePath = '/kb'
} = {}) {
  const cleanMode = String(mode || 'auto').trim().toLowerCase();
  const limit = Math.max(1, Math.min(Number(maxPosts) || 1, 5));
  const controls = store.getBotControls();
  const budget = store.getMonthlyAiSpend();
  const config = resolveLinkedInConfig(env, { basePath });
  const tokenRecord = store.getLinkedInToken(config.orgId);
  const tokenHealth = summarizeTokenHealth(tokenRecord, config);

  const summary = {
    mode: cleanMode,
    dryRun: Boolean(dryRun),
    orgUrn: config.orgUrn,
    tokenConnected: tokenHealth.connected,
    skippedReason: null,
    seeded: [],
    drafted: [],
    published: [],
    errors: []
  };

  if (cleanMode === 'seed') {
    const res = seedLaunchPack(store);
    summary.seeded = res.seeded;
    summary.skippedSeed = res.skipped;
    return summary;
  }

  if (controls.autonomyMode === 'paused' && !dryRun) {
    summary.skippedReason = 'autonomy_paused';
    return summary;
  }
  if (!controls.linkedinEnabled && !dryRun) {
    summary.skippedReason = 'linkedin_disabled';
    return summary;
  }

  // Drafting step ('draft' or 'auto')
  if (cleanMode === 'draft' || cleanMode === 'auto') {
    if (budget.budgetExceeded) {
      summary.skippedReason = 'monthly_budget_exceeded';
    } else {
      for (let i = 0; i < limit; i++) {
        const candidate = selectNextLinkedInCandidate(store, { repoRoot });
        if (!candidate) break;
        const drafted = await draftLinkedInPost({ candidate, env, fetchImpl });
        if (drafted.estimatedCostGbp > 0 && !dryRun) {
          store.recordAiSpend({
            taskType: 'linkedin_draft',
            provider: drafted.provider,
            model: drafted.model,
            estimatedCostGbp: drafted.estimatedCostGbp
          });
        }
        if (dryRun) {
          summary.drafted.push({ slug: drafted.slug, title: drafted.title, sourceType: drafted.sourceType, dryRun: true });
          break;
        }
        const saved = store.upsertLinkedInPost({
          ...drafted,
          status: 'draft'
        });
        summary.drafted.push({ slug: saved.slug, title: saved.title, sourceType: saved.sourceType, status: saved.status });
      }
    }
  }

  // Publishing step: explicit 'publish', or 'auto' ONLY when autonomyMode === 'autonomous' AND linkedinAutoPublish === true
  const shouldAutoPublish =
    cleanMode === 'publish' ||
    (cleanMode === 'auto' && controls.autonomyMode === 'autonomous' && controls.linkedinAutoPublish === true);

  if (shouldAutoPublish) {
    if (!tokenHealth.connected && !dryRun) {
      summary.skippedReason = summary.skippedReason || 'linkedin_not_connected';
      return summary;
    }
    const approved = store.listLinkedInPosts({ status: 'approved', limit });
    const candidatesToPublish =
      approved.length > 0
        ? approved
        : cleanMode === 'auto' && controls.linkedinAutoPublish
          ? store.listLinkedInPosts({ status: 'draft', limit })
          : [];

    for (const post of candidatesToPublish.slice(0, limit)) {
      try {
        const res = await publishQueuedLinkedInPost({
          store,
          slug: post.slug,
          env,
          fetchImpl,
          dryRun,
          repoRoot,
          basePath
        });
        summary.published.push({
          slug: post.slug,
          title: post.title,
          postUrn: res.result?.postUrn || '',
          postUrl: res.result?.postUrl || '',
          dryRun: Boolean(dryRun)
        });
      } catch (err) {
        summary.errors.push({ slug: post.slug, error: String(err.message || err) });
      }
    }
  }

  return summary;
}

function parseCliArgs(argv = []) {
  const opts = { mode: 'auto', maxPosts: 1, dryRun: false, slug: '' };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--mode' && argv[i + 1]) opts.mode = argv[++i];
    else if (arg === '--max-posts' && argv[i + 1]) opts.maxPosts = Number(argv[++i]) || 1;
    else if (arg === '--slug' && argv[i + 1]) opts.slug = argv[++i];
    else if (arg === '--dry-run') opts.dryRun = true;
  }
  return opts;
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const opts = parseCliArgs(process.argv.slice(2));
  const store = createStore();
  try {
    const output = opts.slug
      ? await publishQueuedLinkedInPost({ store, slug: opts.slug, dryRun: opts.dryRun })
      : await runLinkedInPublisher({
          store,
          mode: opts.mode,
          maxPosts: opts.maxPosts,
          dryRun: opts.dryRun
        });
    console.log(JSON.stringify(output, null, 2));
  } finally {
    store.close();
  }
}
