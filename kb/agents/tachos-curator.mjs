import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createStore, getWorkAreaLabel } from '../store.mjs';
import { draftKbArticle, TACHOS_DISCLAIMER } from '../llm.mjs';
import { createForumBridge } from '../phpbb-bridge.mjs';
import { syncGoogleDrive } from '../ingest/gdrive-sync.mjs';
import { classifyWorkArea, fetchIndustryFeeds } from './dc-feeds.mjs';
import { PUBLIC_REFERENCE_FOLDER_IDS } from './roundtable.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const KB_ROOT = path.resolve(__dirname, '..');

function loadEnvIfPresent(envPath = path.join(KB_ROOT, '.env')) {
  if (!fs.existsSync(envPath)) return false;
  try {
    const raw = fs.readFileSync(envPath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx <= 0) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
      if (Object.prototype.hasOwnProperty.call(process.env, key) && process.env[key] !== '') continue;
      let val = trimmed.slice(eqIdx + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      process.env[key] = val;
    }
    return true;
  } catch {
    return false;
  }
}

export function slugify(text, prefix = 'draft') {
  const base = String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return base || `${prefix}-${Date.now()}`;
}

export async function runCurator(options = {}) {
  loadEnvIfPresent(options.envPath);
  const env = options.env ?? process.env;
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;

  const ownsStore = !options.store;
  const store = options.store ?? createStore({ dbPath: options.dbPath ?? env.TACHOS_DB_PATH });
  const forumBridge = options.forumBridge ?? createForumBridge({
    store,
    forumBaseUrl: options.forumBaseUrl ?? env.TACHOS_FORUM_URL ?? 'https://tachos.co.uk/forum',
    aiBoardId: options.aiBoardId ?? env.TACHOS_AI_BOARD_ID ?? '',
    botUsername: options.botUsername ?? env.TACHOS_PHPBB_BOT_USER ?? '',
    botPassword: options.botPassword ?? env.TACHOS_PHPBB_BOT_PASS ?? '',
    liveEnabled: options.liveEnabled,
    forumClientFactory: options.forumClientFactory,
    fetchImpl
  });

  const summary = {
    ranAt: new Date().toISOString(),
    forumBoardsSynced: 0,
    forumTopicsSynced: 0,
    forumPostsSynced: 0,
    driveSync: null,
    feedItemsFetched: 0,
    draftedArticleSlug: null,
    forumBriefPosted: false,
    warnings: []
  };

  try {
    // 1. Ingest public forum boards, recent topics, and posts into tachos-kb.db
    if (options.skipForumSync !== true) {
      try {
        const boardsRes = await forumBridge.listBoards();
        const boards = boardsRes.boards || [];
        summary.forumBoardsSynced = boards.length;

        const topicsRes = await forumBridge.listTopics({ limit: options.maxTopicsToSync ?? 15 });
        const topics = topicsRes.topics || [];
        summary.forumTopicsSynced = topics.length;

        let postCount = 0;
        for (const topic of topics.slice(0, options.maxTopicDetails ?? 8)) {
          const detail = await forumBridge.getTopic(topic.id);
          postCount += (detail.posts || []).length;
        }
        summary.forumPostsSynced = postCount;
      } catch (err) {
        summary.warnings.push(`Forum sync skipped: ${err.message}`);
      }
    }

    // 1b. Incrementally sync Public Reference Library Google Drive folders when credentials exist
    if (options.skipDriveSync !== true) {
      const syncEnv = { ...env };
      if (!syncEnv.TACHOS_GDRIVE_SERVICE_ACCOUNT_FILE && syncEnv.GOOGLE_DRIVE_SERVICE_ACCOUNT_FILE) {
        syncEnv.TACHOS_GDRIVE_SERVICE_ACCOUNT_FILE = String(syncEnv.GOOGLE_DRIVE_SERVICE_ACCOUNT_FILE).trim();
      }
      const hasExplicitCreds = Boolean(
        syncEnv.FLUX_DRIVE_BRIDGE_REFRESH_TOKEN ||
        syncEnv.FLUX_DRIVE_BRIDGE_SA_FILE ||
        syncEnv.TACHOS_GDRIVE_SERVICE_ACCOUNT_FILE ||
        syncEnv.GOOGLE_SERVICE_ACCOUNT_PATH ||
        syncEnv.TACHOS_GDRIVE_SERVICE_ACCOUNT_JSON ||
        syncEnv.GOOGLE_SERVICE_ACCOUNT_JSON ||
        syncEnv.TACHOS_GDRIVE_REFRESH_TOKEN ||
        syncEnv.TACHOS_GDRIVE_ACCESS_TOKEN ||
        String(syncEnv.TACHOS_GDRIVE_USE_CLI || '') === '1'
      );
      if (!hasExplicitCreds) {
        const fallbackSa = String(options.defaultSaPath ?? '/srv/ai/env/gdrive-sa.json').trim();
        if (fallbackSa && fs.existsSync(fallbackSa)) {
          syncEnv.TACHOS_GDRIVE_SERVICE_ACCOUNT_FILE = fallbackSa;
        }
      }

      const driveReady = Boolean(
        syncEnv.FLUX_DRIVE_BRIDGE_REFRESH_TOKEN ||
        syncEnv.FLUX_DRIVE_BRIDGE_SA_FILE ||
        syncEnv.TACHOS_GDRIVE_SERVICE_ACCOUNT_FILE ||
        syncEnv.GOOGLE_SERVICE_ACCOUNT_PATH ||
        syncEnv.TACHOS_GDRIVE_SERVICE_ACCOUNT_JSON ||
        syncEnv.GOOGLE_SERVICE_ACCOUNT_JSON ||
        syncEnv.TACHOS_GDRIVE_REFRESH_TOKEN ||
        syncEnv.TACHOS_GDRIVE_ACCESS_TOKEN ||
        String(syncEnv.TACHOS_GDRIVE_USE_CLI || '') === '1'
      );

      if (driveReady) {
        try {
          const folderIds =
            options.driveFolderIds !== undefined && options.driveFolderIds !== null
              ? options.driveFolderIds
              : (String(syncEnv.TACHOS_GDRIVE_FOLDER_IDS || '').trim() || [...PUBLIC_REFERENCE_FOLDER_IDS]);
          const driveRes = await syncGoogleDrive({
            store,
            folderIds,
            env: syncEnv,
            fetchImpl,
            maxFiles: Math.max(1, Math.min(Number(options.maxDriveFiles ?? syncEnv.TACHOS_GDRIVE_MAX_FILES) || 250, 1000))
          });
          summary.driveSync = {
            scanned: driveRes.scanned || 0,
            ingested: driveRes.ingested || 0,
            skipped: driveRes.skipped || 0,
            rejected: driveRes.rejected || 0,
            errors: Array.isArray(driveRes.errors) ? driveRes.errors.length : 0
          };
          if (Array.isArray(driveRes.errors) && driveRes.errors.length > 0) {
            summary.warnings.push(`Drive sync reported ${driveRes.errors.length} error(s): ${driveRes.errors[0]}`);
          }
        } catch (err) {
          summary.warnings.push(`Drive sync failed: ${err.message}`);
        }
      }
    }

    // 2. Scan data-centre & networking industry feeds
    let feedItems = [];
    if (options.skipFeeds !== true) {
      const feedRes = await fetchIndustryFeeds({
        fetchImpl,
        includeX: Boolean(env.X_BEARER_TOKEN),
        xBearerToken: env.X_BEARER_TOKEN || ''
      });
      feedItems = feedRes.items || [];
      summary.feedItemsFetched = feedItems.length;
      if (Array.isArray(feedRes.warnings) && feedRes.warnings.length > 0) {
        summary.warnings.push(...feedRes.warnings);
      }
    }

    // 3. Pick 1 fresh high-signal candidate (skip AI mirrors, live_* stubs, low-value stubs & sponsored fluff)
    const { detectPostIdentity } = await import('../phpbb-bridge.mjs');
    const { isSponsoredOrNoise } = await import('./newsroom.mjs');
    const { sanitizePlainText, isLowValueForumStub, hasDegradedBoilerplate } = await import('../sanitize.mjs');

    const SPECIALIST_TITLE_RE = /^\[(?:Fibre Expert|NVIDIA Networking|Cisco Generalist|Rack & Cooling|Project Delivery|Docs & Handover|Industry News|News)\]/i;
    const candidates = [];
    const recentForumTopics = store.listForumTopics({ limit: 15 });
    for (const topic of recentForumTopics) {
      if (String(topic.id || '').startsWith('live_')) continue;
      if (SPECIALIST_TITLE_RE.test(String(topic.title || ''))) continue;

      const posts = store.listForumPosts(topic.id);
      const firstPost = posts[0];
      const firstBody = firstPost?.body || topic.excerpt || '';
      const starterIdentity = detectPostIdentity(firstPost?.author || topic.author || '', firstBody);
      if (firstPost?.isAiAssistant || starterIdentity.isAiAssistant) continue;
      if (isLowValueForumStub(topic.title, firstBody)) continue;

      const cleanTitle = sanitizePlainText(topic.title, 180);
      const cleanSummary = sanitizePlainText(firstBody, 240);
      const humanExcerpt = posts
        .filter((p) => !p.isAiAssistant && !detectPostIdentity(p.author, p.body).isAiAssistant)
        .slice(0, 3)
        .map((p) => sanitizePlainText(p.body, 500))
        .filter(Boolean)
        .join('\n\n');
      if (!humanExcerpt || hasDegradedBoilerplate(humanExcerpt)) continue;

      const { workArea } = classifyWorkArea(`${cleanTitle} ${cleanSummary}`);
      candidates.push({
        slug: slugify(`forum-${cleanTitle}`, `forum-${topic.id}`),
        topicTitle: cleanTitle,
        topicSummary: cleanSummary,
        sourceExcerpt: humanExcerpt,
        workArea,
        sourceUrl: topic.url || null,
        sourceForumTopicId: topic.id
      });
    }

    for (const item of feedItems) {
      if (isSponsoredOrNoise(item).skip) continue;
      const cleanTitle = sanitizePlainText(item.title, 180);
      const cleanSummary = sanitizePlainText(item.summary || item.title, 320);
      const wordCount = `${cleanTitle} ${cleanSummary}`.trim().split(/\s+/).filter(Boolean).length;
      if (wordCount < 12) continue;
      if (typeof store.hasPublishedNewsUrl === 'function' && item.url && store.hasPublishedNewsUrl(item.url)) {
        continue;
      }
      candidates.push({
        slug: slugify(`brief-${cleanTitle}`, 'brief'),
        topicTitle: cleanTitle,
        topicSummary: cleanSummary,
        sourceExcerpt: `${item.source}: ${cleanSummary}`,
        workArea: item.workArea || 'project-delivery',
        sourceUrl: item.url || null,
        sourceForumTopicId: null
      });
    }

    const existingArticles = store.listArticles({ limit: 200 });
    const existingUrls = new Set(existingArticles.map((a) => String(a.sourceUrl || '').toLowerCase()).filter(Boolean));
    const existingTopics = new Set(existingArticles.map((a) => String(a.sourceForumTopicId || '')).filter(Boolean));

    const freshCandidate = candidates.find((c) => {
      if (store.getArticleBySlug(c.slug)) return false;
      if (c.sourceUrl && existingUrls.has(String(c.sourceUrl).toLowerCase())) return false;
      if (c.sourceForumTopicId && existingTopics.has(String(c.sourceForumTopicId))) return false;
      return true;
    });

    let draftedArticle = null;
    if (freshCandidate) {
      const articleDraft = await draftKbArticle({
        slug: freshCandidate.slug,
        topicTitle: freshCandidate.topicTitle,
        topicSummary: freshCandidate.topicSummary,
        workArea: freshCandidate.workArea,
        workAreaLabel: getWorkAreaLabel(freshCandidate.workArea),
        sourceUrl: freshCandidate.sourceUrl,
        sourceForumTopicId: freshCandidate.sourceForumTopicId,
        sourceExcerpt: freshCandidate.sourceExcerpt,
        env,
        fetchImpl
      });
      if (articleDraft) {
        draftedArticle = store.upsertArticle(articleDraft, { allowDowngradeVerified: false });
        summary.draftedArticleSlug = draftedArticle.slug;
      }
    }

    // 4. Optionally post clearly labeled TACHOS AI Technical Assistant brief on TACHOS_AI_BOARD_ID
    const shouldPostBrief = options.postToForum === true || env.TACHOS_CURATOR_POST_BRIEF === '1';
    const aiBoardId = String(options.aiBoardId ?? env.TACHOS_AI_BOARD_ID ?? '').trim();
    const targetTopicId = String(options.targetTopicId ?? env.TACHOS_AI_BRIEF_TOPIC_ID ?? '').trim();

    if (shouldPostBrief && draftedArticle && aiBoardId && targetTopicId) {
      const publicOrigin = String(env.TACHOS_PUBLIC_ORIGIN || 'https://tachos.co.uk').replace(/\/+$/, '');
      const basePath = String(env.TACHOS_BASE_PATH ?? '/kb').replace(/\/+$/, '');
      const briefMessage = [
        '[TACHOS AI Technical Assistant — Automated Technical Brief]',
        '',
        `New AI-Drafted KB Guide (pending engineer verification): ${draftedArticle.title}`,
        `Work Area: ${draftedArticle.workAreaLabel}`,
        `Summary: ${draftedArticle.summary}`,
        `Review in Knowledge Base: ${publicOrigin}${basePath}/api/v1/articles/${encodeURIComponent(draftedArticle.slug)}`,
        '',
        TACHOS_DISCLAIMER
      ].join('\n');

      try {
        await forumBridge.replyToTopic({
          topicId: targetTopicId,
          boardId: aiBoardId,
          message: briefMessage
        });
        summary.forumBriefPosted = true;
      } catch (err) {
        summary.warnings.push(`Forum brief not posted (${err.code || 'error'}): ${err.message}`);
      }
    }

    store.recordCuratorRun(summary);
    return summary;
  } finally {
    if (ownsStore) {
      store.close();
    }
  }
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectRun) {
  runCurator()
    .then((summary) => {
      process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
    })
    .catch((err) => {
      process.stderr.write(`TACHOS curator failed: ${err.message}\n`);
      process.exitCode = 1;
    });
}
