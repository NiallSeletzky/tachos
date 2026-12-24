// Autonomous TACHOS Technical Specialist AI Fleet & Newsroom Wire for https://tachos.co.uk/forum/.
// v2 Upgrade:
// - Runs on Option A AI VPS (systemd timers) against unified tachos-kb.sqlite (zero split-brain)
// - Auto-loads kb/.env on startup (supports Anthropic, xAI, OpenAI, Gemini, Perplexity, Custom Gateway)
// - Two-mode editorial writing:
//     * Engineering Q&A (grounded in TACHOS KB + Forum + Live Web)
//     * Newsroom & Technical Briefings (reads full fetched article, filters sponsored fluff,
//       never complains "No coverage in TACHOS sources", routes M&A/telco/market news to News board)
// - Bounded cross-specialist peer replies (max N per thread, anti-loop guarded in SQLite)
// - Weekly UK & EU Data Centre & Telecoms Executive Digest generator
// - Enforces Operator Console controls (autonomyMode, feature toggles) and monthly GBP budget cap

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createStore, getWorkAreaLabel } from '../store.mjs';
import {
  draftKbArticle,
  writeDailyNewsRoundup,
  writeEngineeringRoundtable,
  writeNewsBriefing,
  writePeerBotReply,
  writeWeeklyDigest
} from '../llm.mjs';
import { createForumBridge, detectPostIdentity } from '../phpbb-bridge.mjs';
import { slugify } from './tachos-curator.mjs';
import {
  SPECIALIST_ROSTER,
  getSpecialist,
  routeQuestionToSpecialist,
  fetchSpecialistDevelopments,
  askSpecialist,
  formatSpecialistForumPost
} from './specialists.mjs';
import {
  NEWS_WIRE_SPECIALIST,
  isSponsoredOrNoise,
  classifyEditorialItem,
  readFullArticleContext,
  fetchNewsWireCandidates
} from './newsroom.mjs';
import { selectRoundtableTopic } from './roundtable.mjs';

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

export function resolveSpecialistCredentials(specialist, env = process.env) {
  const prefixes = Array.isArray(specialist?.envPrefixes) && specialist.envPrefixes.length > 0
    ? specialist.envPrefixes
    : specialist?.envPrefix
      ? [specialist.envPrefix]
      : [];

  for (const prefix of prefixes) {
    const u = String(env[`TACHOS_BOT_${prefix}_USER`] || '').trim();
    const p = String(env[`TACHOS_BOT_${prefix}_PASS`] || '').trim();
    if (u && p) {
      return {
        botUsername: u,
        botPassword: p,
        usesDedicatedAccount: true,
        matchedPrefix: prefix
      };
    }
  }

  return {
    botUsername: String(env.TACHOS_PHPBB_BOT_USER || '').trim(),
    botPassword: String(env.TACHOS_PHPBB_BOT_PASS || '').trim(),
    usesDedicatedAccount: false,
    matchedPrefix: null
  };
}

export function resolveSpecialistTargetBoard(specialist, forumBridge, env = process.env) {
  const prefixes = Array.isArray(specialist?.envPrefixes) && specialist.envPrefixes.length > 0
    ? specialist.envPrefixes
    : specialist?.envPrefix
      ? [specialist.envPrefix]
      : [];

  for (const prefix of prefixes) {
    const preferred = String(env[`TACHOS_BOARD_${prefix}`] || '').trim();
    if (preferred && forumBridge.isAuthorizedWriteBoard(preferred)) {
      return preferred;
    }
  }
  return forumBridge.aiBoardId || '';
}

export function resolveNewsBoardId(forumBridge, env = process.env) {
  const explicit = String(env.TACHOS_BOARD_NEWS || '').trim();
  if (explicit && forumBridge.isAuthorizedWriteBoard(explicit)) {
    return explicit;
  }
  return '';
}

function looksLikeQuestionOrRequest(topicTitle = '', body = '') {
  const combined = `${topicTitle} ${body}`.trim();
  if (combined.length < 12) return false;
  if (combined.includes('?')) return true;
  if (/\b(how|what|why|when|where|which|should|can we|recommend|advice|help|issue|problem|error|compare|vs\.?|versus|best practice|check|troubleshoot|spec|budget|loss|polarity)\b/i.test(combined)) {
    return true;
  }
  for (const s of SPECIALIST_ROSTER) {
    if (s.mentionPattern.test(combined)) return true;
  }
  return false;
}

function pickPeerSpecialist({ topicTitle, postBody, excludeSpecialistIds = new Set(), roster = SPECIALIST_ROSTER }) {
  const routed = routeQuestionToSpecialist(`${topicTitle}\n\n${postBody}`);
  const scored = Array.isArray(routed.scores) ? routed.scores : [];
  for (const entry of scored) {
    if (entry.score <= 0) continue;
    if (excludeSpecialistIds.has(entry.id)) continue;
    const candidate = roster.find((s) => s.id === entry.id);
    if (candidate) return candidate;
  }
  // Complementary discipline fallback pairs (e.g. network <-> fibre, rack <-> delivery)
  const fallbackMap = {
    'nvidia-networking': 'fibre-expert',
    'cisco-generalist': 'fibre-expert',
    'fibre-expert': 'rack-thermal',
    'rack-thermal': 'delivery-handover',
    'delivery-handover': 'doc-handover',
    'doc-handover': 'delivery-handover',
    'news-wire': 'delivery-handover'
  };
  for (const excludedId of excludeSpecialistIds) {
    const pairId = fallbackMap[excludedId];
    if (pairId && !excludeSpecialistIds.has(pairId)) {
      const pair = roster.find((s) => s.id === pairId);
      if (pair) return pair;
    }
  }
  return null;
}

export async function runSpecialistFleet(options = {}) {
  loadEnvIfPresent(options.envPath);
  const env = options.env ?? process.env;
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const mode = String(options.mode ?? env.TACHOS_FLEET_MODE ?? 'auto').trim().toLowerCase();
  const dryRun = Boolean(options.dryRun || mode === 'preview');
  const maxAnswers = Math.max(0, Math.min(Number(options.maxAnswers ?? env.TACHOS_FLEET_MAX_ANSWERS ?? 2), 6));
  const maxDevelopments = Math.max(0, Math.min(Number(options.maxDevelopments ?? env.TACHOS_FLEET_MAX_DEVELOPMENTS ?? 1), 5));
  const maxNews = Math.max(
    0,
    Math.min(
      Number(
        options.maxNews ??
          env.TACHOS_FLEET_MAX_NEWS ??
          (mode === 'news' ? 2 : env.TACHOS_BOARD_NEWS || options.newsFetcher ? 1 : 0)
      ),
      6
    )
  );
  const maxCrossReplies = Math.max(
    0,
    Math.min(
      Number(
        options.maxCrossReplies ??
          env.TACHOS_FLEET_MAX_CROSS_REPLIES ??
          (mode === 'cross-reply' ? 2 : 0)
      ),
      4
    )
  );
  const draftKb = options.draftKb === true || env.TACHOS_FLEET_DRAFT_KB === '1';

  const ownsStore = !options.store;
  const store = options.store ?? createStore({ dbPath: options.dbPath ?? env.TACHOS_DB_PATH });
  const forumBridge =
    options.forumBridge ??
    createForumBridge({
      store,
      forumBaseUrl: options.forumBaseUrl ?? env.TACHOS_FORUM_URL ?? 'https://tachos.co.uk/forum',
      aiBoardId: options.aiBoardId ?? env.TACHOS_AI_BOARD_ID ?? '',
      aiBoardIds: options.aiBoardIds ?? env.TACHOS_AI_BOARD_IDS ?? '',
      botUsername: options.botUsername ?? env.TACHOS_PHPBB_BOT_USER ?? '',
      botPassword: options.botPassword ?? env.TACHOS_PHPBB_BOT_PASS ?? '',
      liveEnabled: options.liveEnabled,
      forumClientFactory: options.forumClientFactory,
      fetchImpl
    });

  const requestedList = Array.isArray(options.specialistIds)
    ? options.specialistIds
    : typeof options.specialistIds === 'string' && options.specialistIds.trim()
      ? options.specialistIds.split(',').map((s) => s.trim()).filter(Boolean)
      : [];
  const activeRoster =
    requestedList.length > 0
      ? requestedList.map(getSpecialist).filter(Boolean)
      : [...SPECIALIST_ROSTER];

  const controls = typeof store.getBotControls === 'function'
    ? store.getBotControls()
    : {
        autonomyMode: 'autonomous',
        newsWireEnabled: true,
        newsRoundupMode: true,
        technicalDevelopmentsEnabled: true,
        engineeringDiscussionsEnabled: true,
        crossBotRepliesEnabled: true,
        maxCrossRepliesPerTopic: 5,
        weeklyDigestEnabled: true
      };
  const spendStatus = typeof store.getMonthlyAiSpend === 'function'
    ? store.getMonthlyAiSpend()
    : { budgetExceeded: false, spentGbp: 0, capGbp: 25 };

  const summary = {
    ranAt: new Date().toISOString(),
    mode,
    dryRun,
    autonomyMode: controls.autonomyMode,
    budgetStatus: spendStatus,
    activeSpecialists: activeRoster.map((s) => s.id),
    boardsSynced: 0,
    topicsSynced: 0,
    questionsAnswered: [],
    developmentsPosted: [],
    roundtablesPosted: [],
    newsPosted: [],
    crossBotReplies: [],
    weeklyDigests: [],
    kbArticlesDrafted: [],
    warnings: []
  };

  try {
    if (!dryRun && controls.autonomyMode === 'paused') {
      summary.warnings.push('Bot fleet is paused via Operator Console controls.');
      store.recordCuratorRun(summary);
      return summary;
    }

    if (!dryRun && spendStatus.budgetExceeded) {
      summary.warnings.push(
        `Monthly AI budget cap reached (£${spendStatus.spentGbp.toFixed(2)} / £${spendStatus.capGbp.toFixed(2)}); skipping autonomous posting.`
      );
      store.recordCuratorRun(summary);
      return summary;
    }

    const isDraftOnly = !dryRun && controls.autonomyMode === 'draft';

    // 1. Sync public forum boards & topics (strictly read-only on non-authorised boards)
    let syncedTopics = [];
    if (options.skipForumSync !== true) {
      try {
        const boardsRes = await forumBridge.listBoards();
        summary.boardsSynced = (boardsRes.boards || []).length;
        const topicsRes = await forumBridge.listTopics({ limit: options.maxTopicsToScan ?? 25 });
        syncedTopics = topicsRes.topics || [];
        summary.topicsSynced = syncedTopics.length;
      } catch (err) {
        summary.warnings.push(`Forum sync failed: ${err.message}`);
      }
    } else {
      syncedTopics = store.listForumTopics({ limit: options.maxTopicsToScan ?? 25 });
      summary.topicsSynced = syncedTopics.length;
    }

    // 2. Answer unanswered human community questions on authorised boards
    if ((mode === 'auto' || mode === 'answer' || mode === 'preview') && maxAnswers > 0) {
      for (const topic of syncedTopics) {
        if (summary.questionsAnswered.length >= maxAnswers) break;
        const topicBoardId = String(topic.boardId || '');
        if (!forumBridge.isAuthorizedWriteBoard(topicBoardId)) {
          continue;
        }

        let detail;
        try {
          detail = await forumBridge.getTopic(topic.id);
        } catch (err) {
          summary.warnings.push(`Failed reading topic #${topic.id}: ${err.message}`);
          continue;
        }

        const posts = Array.isArray(detail?.posts) ? detail.posts : [];
        if (posts.length === 0) continue;

        const latestPost = posts[posts.length - 1];
        const latestIdentity = detectPostIdentity(latestPost.author, latestPost.body);
        if (latestIdentity.isAiAssistant) {
          continue; // Latest post is already an AI specialist reply — never talk to ourselves in a loop.
        }

        const questionText = `${detail.topic?.title || topic.title}\n\n${latestPost.body || ''}`.trim();
        if (!looksLikeQuestionOrRequest(detail.topic?.title || topic.title, latestPost.body)) {
          continue;
        }

        const routed = routeQuestionToSpecialist(questionText);
        const specialist = routed.specialist;
        if (!activeRoster.some((s) => s.id === specialist.id)) {
          continue;
        }

        if (store.hasAnsweredForumPost(topic.id, latestPost.id, specialist.id)) {
          continue;
        }

        const answerRes = await askSpecialist({
          specialist,
          question: questionText.slice(0, 580),
          workArea: specialist.workArea,
          store,
          env,
          fetchImpl,
          deepResearch: true,
          webSearch: options.webSearch !== false
        });

        const formattedReply = formatSpecialistForumPost({
          specialist,
          kind: 'answer',
          answer: answerRes.answer,
          citations: answerRes.citations,
          quoteAuthor: latestIdentity.displayAuthor || latestPost.author,
          quoteExcerpt: latestPost.body
        });

        if (dryRun || isDraftOnly) {
          summary.questionsAnswered.push({
            dryRun: true,
            draftOnly: isDraftOnly,
            specialistId: specialist.id,
            specialistUsername: specialist.username,
            boardId: topicBoardId,
            topicId: String(topic.id),
            topicTitle: detail.topic?.title || topic.title,
            targetPostId: String(latestPost.id),
            provider: answerRes.provider,
            preview: formattedReply.slice(0, 320)
          });
          continue;
        }

        try {
          const creds = resolveSpecialistCredentials(specialist, env);
          const posted = await forumBridge.replyToTopic({
            topicId: String(topic.id),
            boardId: topicBoardId,
            message: formattedReply,
            botUsername: creds.botUsername,
            botPassword: creds.botPassword
          });

          store.recordSpecialistActivity({
            specialistId: specialist.id,
            actionType: 'answer',
            boardId: topicBoardId,
            topicId: String(topic.id),
            postId: String(latestPost.id),
            subject: detail.topic?.title || topic.title,
            summary: answerRes.answer.slice(0, 320),
            provider: answerRes.provider || '',
            model: answerRes.model || ''
          });

          summary.questionsAnswered.push({
            dryRun: false,
            specialistId: specialist.id,
            specialistUsername: specialist.username,
            boardId: topicBoardId,
            topicId: String(topic.id),
            topicTitle: detail.topic?.title || topic.title,
            targetPostId: String(latestPost.id),
            replyPostId: posted?.post?.id || null,
            provider: answerRes.provider,
            model: answerRes.model
          });
        } catch (err) {
          summary.warnings.push(`Answer post failed for topic #${topic.id} (${specialist.username}): ${err.message}`);
        }
      }
    }

    // 3. Post fresh technical developments (grounded in the actual fetched article — never "No coverage in TACHOS sources")
    if (
      (mode === 'auto' || mode === 'developments' || mode === 'preview') &&
      maxDevelopments > 0 &&
      controls.technicalDevelopmentsEnabled !== false
    ) {
      const statsMap = store.getSpecialistStats();
      const orderedSpecialists = [...activeRoster].sort((a, b) => {
        const aCount = statsMap[a.id]?.developments ?? 0;
        const bCount = statsMap[b.id]?.developments ?? 0;
        if (aCount !== bCount) return aCount - bCount;
        return String(statsMap[a.id]?.lastActiveAt || '').localeCompare(String(statsMap[b.id]?.lastActiveAt || ''));
      });

      for (const specialist of orderedSpecialists) {
        if (summary.developmentsPosted.length >= maxDevelopments) break;

        const targetBoardId = resolveSpecialistTargetBoard(specialist, forumBridge, env);
        if (!targetBoardId && !dryRun) {
          summary.warnings.push(`No authorised board configured for ${specialist.username} (set TACHOS_AI_BOARD_ID or TACHOS_AI_BOARD_IDS).`);
          continue;
        }

        const feedRes =
          typeof options.developmentFetcher === 'function'
            ? await options.developmentFetcher(specialist)
            : await fetchSpecialistDevelopments(specialist, {
                fetchImpl,
                env,
                includeHackerNews: options.includeHackerNews !== false,
                includeX: Boolean(env.X_BEARER_TOKEN)
              });

        if (Array.isArray(feedRes?.warnings) && feedRes.warnings.length > 0) {
          summary.warnings.push(...feedRes.warnings.map((w) => `[${specialist.id}] ${w}`));
        }

        let freshItem = null;
        const candidates = (feedRes?.items || []).slice(0, 6);
        for (const item of candidates) {
          if (!item?.url) continue;
          if (isSponsoredOrNoise(item).skip) continue;
          if (store.hasPublishedNewsUrl(item.url)) continue;
          if (typeof options.developmentFetcher !== 'function') {
            const triage = await classifyEditorialItem(item, { specialists: SPECIALIST_ROSTER, env, fetchImpl });
            if (triage.category === 'skip' || triage.category === 'news') continue;
          }
          freshItem = item;
          break;
        }
        if (!freshItem) {
          continue;
        }

        const articleBody =
          typeof options.articleReader === 'function'
            ? await options.articleReader(freshItem.url)
            : options.webSearch === false
              ? ''
              : await readFullArticleContext(freshItem.url, { fetchImpl });

        const briefRes = await writeNewsBriefing({
          item: freshItem,
          articleBody,
          specialist,
          mode: 'technical',
          env,
          fetchImpl
        });

        if (briefRes.estimatedCostGbp > 0 && typeof store.recordAiSpend === 'function') {
          store.recordAiSpend({
            taskType: 'development',
            provider: briefRes.provider,
            model: briefRes.model,
            estimatedCostGbp: briefRes.estimatedCostGbp
          });
        }

        const subject = `[${specialist.shortName}] ${freshItem.title}`.slice(0, 120);
        const formattedBrief = formatSpecialistForumPost({
          specialist,
          kind: 'development',
          title: freshItem.title,
          answer: briefRes.answer,
          citations: [],
          sourceItem: freshItem
        });

        if (dryRun) {
          summary.developmentsPosted.push({
            dryRun: true,
            specialistId: specialist.id,
            specialistUsername: specialist.username,
            boardId: targetBoardId || null,
            subject,
            sourceUrl: freshItem.url,
            sourceName: freshItem.source,
            provider: briefRes.provider,
            preview: formattedBrief.slice(0, 320)
          });
          continue;
        }

        try {
          let created = null;
          if (!isDraftOnly) {
            const creds = resolveSpecialistCredentials(specialist, env);
            created = await forumBridge.createTopic({
              boardId: targetBoardId,
              subject,
              message: formattedBrief,
              botUsername: creds.botUsername,
              botPassword: creds.botPassword
            });

            store.recordSpecialistActivity({
              specialistId: specialist.id,
              actionType: 'development',
              boardId: targetBoardId,
              topicId: String(created.topicId || ''),
              postId: String(created.post?.id || ''),
              sourceUrl: freshItem.url,
              subject,
              summary: briefRes.answer.slice(0, 320),
              provider: briefRes.provider || '',
              model: briefRes.model || ''
            });
          }

          const wireSlug = slugify(`${specialist.id}-${freshItem.title}`, `tech-${specialist.id}`);
          if (typeof store.upsertNewsWireItem === 'function') {
            store.upsertNewsWireItem({
              slug: wireSlug,
              category: 'technical',
              specialistId: specialist.id,
              authorName: specialist.phpbbAccount || specialist.username,
              title: freshItem.title,
              summary: briefRes.answer.replace(/\*\*|\[[^\]]+\]/g, '').trim().slice(0, 320),
              body: briefRes.answer,
              sourceName: freshItem.source || 'Technical Wire',
              sourceUrl: freshItem.url,
              boardId: targetBoardId,
              topicId: String(created?.topicId || ''),
              forumUrl: created?.topic?.url || '',
              status: isDraftOnly ? 'draft' : 'published',
              provider: briefRes.provider || '',
              model: briefRes.model || '',
              publishedAt: freshItem.publishedAt || new Date().toISOString()
            });
          }

          summary.developmentsPosted.push({
            dryRun: false,
            draftOnly: isDraftOnly,
            specialistId: specialist.id,
            specialistUsername: specialist.username,
            boardId: targetBoardId,
            topicId: created?.topicId || null,
            subject,
            sourceUrl: freshItem.url,
            sourceName: freshItem.source,
            provider: briefRes.provider,
            model: briefRes.model
          });

          // Optional companion AI-Drafted KB article (opt-in; never downgrades engineer_verified guides)
          if (draftKb) {
            const slug = slugify(`${specialist.id}-${freshItem.title}`, `brief-${specialist.id}`);
            if (!store.getArticleBySlug(slug)) {
              const draft = await draftKbArticle({
                slug,
                topicTitle: freshItem.title,
                topicSummary: freshItem.summary || freshItem.title,
                workArea: specialist.workArea,
                workAreaLabel: getWorkAreaLabel(specialist.workArea),
                sourceUrl: freshItem.url,
                sourceForumTopicId: /^\d+$/.test(String(created?.topicId || '')) ? String(created.topicId) : null,
                sourceExcerpt: `${freshItem.source}: ${articleBody || freshItem.summary || freshItem.title}\n\n${briefRes.answer}`,
                env,
                fetchImpl
              });
              if (draft) {
                const saved = store.upsertArticle(draft, { allowDowngradeVerified: false });
                summary.kbArticlesDrafted.push(saved.slug);
              }
            }
          }
        } catch (err) {
          summary.warnings.push(`Development post failed (${specialist.username}): ${err.message}`);
        }
      }
    }

    // 3b. Focused Engineering Roundtables (Drive Reference Library concepts + Frontier Tech)
    // Runs explicitly in --mode roundtable, or automatically as fallback in developments/auto mode
    // when RSS/HN feeds yield no fresh technical story (so the discussion board stays active & useful).
    const shouldRunRoundtable =
      controls.engineeringDiscussionsEnabled !== false &&
      (mode === 'roundtable' ||
        ((mode === 'auto' || mode === 'developments' || mode === 'preview') &&
          maxDevelopments > 0 &&
          summary.developmentsPosted.length === 0 &&
          typeof options.developmentFetcher !== 'function'));

    if (shouldRunRoundtable) {
      const maxRoundtables = Math.max(
        1,
        Math.min(Number(options.maxRoundtables ?? (mode === 'roundtable' ? 1 : maxDevelopments)), 3)
      );
      const priorityRank = {
        'cisco-generalist': 0,
        'fibre-expert': 1,
        'rack-thermal': 2,
        'nvidia-networking': 3,
        'delivery-handover': 4,
        'doc-handover': 5
      };
      const statsMap = store.getSpecialistStats();
      const orderedSpecialists = [...activeRoster].sort((a, b) => {
        const aCount = statsMap[a.id]?.developments ?? 0;
        const bCount = statsMap[b.id]?.developments ?? 0;
        if (aCount !== bCount) return aCount - bCount;
        const aRank = priorityRank[a.id] ?? 99;
        const bRank = priorityRank[b.id] ?? 99;
        if (aRank !== bRank) return aRank - bRank;
        return String(statsMap[a.id]?.lastActiveAt || '').localeCompare(String(statsMap[b.id]?.lastActiveAt || ''));
      });

      for (const specialist of orderedSpecialists) {
        if (summary.roundtablesPosted.length >= maxRoundtables) break;

        const targetBoardId = resolveSpecialistTargetBoard(specialist, forumBridge, env);
        if (!targetBoardId && !dryRun) {
          summary.warnings.push(`No authorised board configured for ${specialist.username} (set TACHOS_AI_BOARD_ID or TACHOS_AI_BOARD_IDS).`);
          continue;
        }

        const seed = selectRoundtableTopic({
          store,
          specialist,
          preferLibrary: options.preferLibrary !== false
        });
        if (!seed) continue;

        const rtRes = await writeEngineeringRoundtable({
          seed,
          specialist,
          env,
          fetchImpl
        });

        if (rtRes.estimatedCostGbp > 0 && typeof store.recordAiSpend === 'function') {
          store.recordAiSpend({
            taskType: 'roundtable',
            provider: rtRes.provider,
            model: rtRes.model,
            estimatedCostGbp: rtRes.estimatedCostGbp
          });
        }

        const subject = `[${specialist.shortName}] ${seed.title}`.slice(0, 120);
        const formattedRoundtable = formatSpecialistForumPost({
          specialist,
          kind: 'roundtable',
          title: seed.title,
          answer: rtRes.answer,
          citations: [],
          sourceItem: { theme: seed.theme }
        });

        if (dryRun) {
          summary.roundtablesPosted.push({
            dryRun: true,
            sourceKind: seed.kind,
            specialistId: specialist.id,
            specialistUsername: specialist.username,
            boardId: targetBoardId || null,
            subject,
            theme: seed.theme,
            dedupKey: seed.dedupKey,
            provider: rtRes.provider,
            preview: formattedRoundtable.slice(0, 320)
          });
          continue;
        }

        try {
          let created = null;
          if (!isDraftOnly) {
            const creds = resolveSpecialistCredentials(specialist, env);
            created = await forumBridge.createTopic({
              boardId: targetBoardId,
              subject,
              message: formattedRoundtable,
              botUsername: creds.botUsername,
              botPassword: creds.botPassword
            });

            store.recordSpecialistActivity({
              specialistId: specialist.id,
              actionType: 'development',
              boardId: targetBoardId,
              topicId: String(created.topicId || ''),
              postId: String(created.post?.id || ''),
              sourceUrl: seed.dedupKey,
              subject,
              summary: rtRes.answer.slice(0, 320),
              provider: rtRes.provider || '',
              model: rtRes.model || ''
            });
          }

          const wireSlug = slugify(`rt-${specialist.id}-${seed.title}`, `rt-${specialist.id}`);
          if (typeof store.upsertNewsWireItem === 'function') {
            store.upsertNewsWireItem({
              slug: wireSlug,
              category: 'technical',
              specialistId: specialist.id,
              authorName: specialist.phpbbAccount || specialist.username,
              title: seed.title,
              summary: rtRes.answer.replace(/\*\*|\[[^\]]+\]/g, '').trim().slice(0, 320),
              body: rtRes.answer,
              sourceName: seed.kind === 'library_review' ? 'TACHOS Technical Library Study' : 'TACHOS Engineering Roundtable',
              sourceUrl: created?.topic?.url || '',
              boardId: targetBoardId,
              topicId: String(created?.topicId || ''),
              forumUrl: created?.topic?.url || '',
              status: isDraftOnly ? 'draft' : 'published',
              provider: rtRes.provider || '',
              model: rtRes.model || '',
              publishedAt: new Date().toISOString()
            });
          }

          summary.roundtablesPosted.push({
            dryRun: false,
            draftOnly: isDraftOnly,
            sourceKind: seed.kind,
            specialistId: specialist.id,
            specialistUsername: specialist.username,
            boardId: targetBoardId,
            topicId: created?.topicId || null,
            subject,
            theme: seed.theme,
            dedupKey: seed.dedupKey,
            provider: rtRes.provider,
            model: rtRes.model
          });
        } catch (err) {
          summary.warnings.push(`Roundtable post failed (${specialist.username}): ${err.message}`);
        }
      }
    }

    // 4. Industry News & Telecoms Wire (Board f=11 / News_Bot)
    // Supports Daily News Roundup mode (one concise summary of top 3-5 stories) or legacy single-story mode.
    if (
      (mode === 'news' || mode === 'auto' || mode === 'preview') &&
      maxNews > 0 &&
      controls.newsWireEnabled !== false
    ) {
      const targetNewsBoard =
        resolveNewsBoardId(forumBridge, env) ||
        (mode === 'news' ? forumBridge.aiBoardId : '');

      const newsRes =
        typeof options.newsFetcher === 'function'
          ? await options.newsFetcher()
          : await fetchNewsWireCandidates({
              fetchImpl,
              env,
              includeHackerNews: options.includeHackerNews !== false
            });

      if (Array.isArray(newsRes?.warnings) && newsRes.warnings.length > 0) {
        summary.warnings.push(...newsRes.warnings.map((w) => `[news-wire] ${w}`));
      }

      const useRoundup = controls.newsRoundupMode !== false && options.newsRoundupMode !== false;

      if (useRoundup) {
        const roundupLimit = Math.max(1, Math.min(Number(options.roundupMaxStories ?? 5), 5));
        const selectedStories = [];
        for (const candidate of newsRes?.items || []) {
          if (selectedStories.length >= roundupLimit) break;
          if (!candidate?.url || store.hasPublishedNewsUrl(candidate.url)) continue;

          const triage = await classifyEditorialItem(candidate, {
            specialists: SPECIALIST_ROSTER,
            allowLlmTriage: Boolean(options.allowLlmTriage),
            env,
            fetchImpl
          });
          if (triage.category === 'skip') continue;
          if (mode !== 'news' && triage.category !== 'news') continue;

          const articleBody =
            typeof options.articleReader === 'function'
              ? await options.articleReader(candidate.url)
              : options.webSearch === false
                ? ''
                : await readFullArticleContext(candidate.url, { fetchImpl });

          selectedStories.push({ ...candidate, articleBody, triageCategory: triage.category });
        }

        if (selectedStories.length > 0) {
          const dateLabel = new Date().toISOString().slice(0, 10);
          const roundupRes = await writeDailyNewsRoundup({
            items: selectedStories,
            dateLabel,
            env,
            fetchImpl
          });

          if (roundupRes.estimatedCostGbp > 0 && typeof store.recordAiSpend === 'function') {
            store.recordAiSpend({
              taskType: 'news',
              provider: roundupRes.provider,
              model: roundupRes.model,
              estimatedCostGbp: roundupRes.estimatedCostGbp
            });
          }

          const subject = `[News Roundup] ${roundupRes.title}`.slice(0, 120);
          const formattedRoundup = formatSpecialistForumPost({
            specialist: NEWS_WIRE_SPECIALIST,
            kind: 'news_roundup',
            title: roundupRes.title,
            answer: roundupRes.answer,
            citations: selectedStories.map((st, idx) => ({
              index: idx + 1,
              title: st.title,
              url: st.url,
              badge: st.source || 'News'
            }))
          });

          if (dryRun) {
            summary.newsPosted.push({
              dryRun: true,
              roundup: true,
              storyCount: selectedStories.length,
              boardId: targetNewsBoard || null,
              subject,
              storyUrls: selectedStories.map((s) => s.url),
              provider: roundupRes.provider,
              preview: formattedRoundup.slice(0, 320)
            });
          } else {
            try {
              let created = null;
              if (!isDraftOnly && targetNewsBoard) {
                const creds = resolveSpecialistCredentials(NEWS_WIRE_SPECIALIST, env);
                created = await forumBridge.createTopic({
                  boardId: targetNewsBoard,
                  subject,
                  message: formattedRoundup,
                  botUsername: creds.botUsername,
                  botPassword: creds.botPassword
                });
              }

              const newsSlug = slugify(`daily-roundup-${dateLabel}-${selectedStories[0].title.slice(0, 24)}`, `daily-roundup-${dateLabel}`);
              const savedWire = store.upsertNewsWireItem({
                slug: newsSlug,
                category: 'news',
                specialistId: NEWS_WIRE_SPECIALIST.id,
                authorName: NEWS_WIRE_SPECIALIST.phpbbAccount,
                title: roundupRes.title,
                summary: roundupRes.summary,
                body: roundupRes.answer,
                sourceName: `TACHOS Daily Roundup (${selectedStories.length} ${selectedStories.length === 1 ? 'story' : 'stories'})`,
                sourceUrl: selectedStories[0].url,
                boardId: targetNewsBoard,
                topicId: String(created?.topicId || ''),
                forumUrl: created?.topic?.url || '',
                status: isDraftOnly ? 'draft' : 'published',
                provider: roundupRes.provider || '',
                model: roundupRes.model || '',
                publishedAt: new Date().toISOString()
              });

              // Mark every summarised story URL as seen so future sweeps never repeat them
              if (!isDraftOnly && typeof store.recordSpecialistActivity === 'function') {
                for (const st of selectedStories) {
                  store.recordSpecialistActivity({
                    specialistId: NEWS_WIRE_SPECIALIST.id,
                    actionType: 'development',
                    boardId: targetNewsBoard,
                    topicId: String(created?.topicId || ''),
                    postId: String(created?.post?.id || ''),
                    sourceUrl: st.url,
                    subject: st.title,
                    summary: String(st.summary || '').slice(0, 240),
                    provider: roundupRes.provider || '',
                    model: roundupRes.model || ''
                  });
                }
              }

              summary.newsPosted.push({
                dryRun: false,
                draftOnly: isDraftOnly,
                roundup: true,
                storyCount: selectedStories.length,
                slug: savedWire?.slug || newsSlug,
                boardId: targetNewsBoard || null,
                topicId: created?.topicId || null,
                subject,
                storyUrls: selectedStories.map((s) => s.url),
                sourceUrl: selectedStories[0].url,
                sourceName: savedWire?.sourceName || 'TACHOS Daily Roundup',
                provider: roundupRes.provider,
                model: roundupRes.model
              });
            } catch (err) {
              summary.warnings.push(`News roundup post failed: ${err.message}`);
            }
          }
        }
      } else {
        for (const candidate of newsRes?.items || []) {
          if (summary.newsPosted.length >= maxNews) break;
          if (!candidate?.url || store.hasPublishedNewsUrl(candidate.url)) continue;

          const triage = await classifyEditorialItem(candidate, {
            specialists: SPECIALIST_ROSTER,
            allowLlmTriage: Boolean(options.allowLlmTriage),
            env,
            fetchImpl
          });
          if (triage.category === 'skip') continue;
          if (mode !== 'news' && triage.category !== 'news') continue;

          const articleBody =
            typeof options.articleReader === 'function'
              ? await options.articleReader(candidate.url)
              : options.webSearch === false
                ? ''
                : await readFullArticleContext(candidate.url, { fetchImpl });

          const briefRes = await writeNewsBriefing({
            item: candidate,
            articleBody,
            specialist: NEWS_WIRE_SPECIALIST,
            mode: 'news',
            env,
            fetchImpl
          });

          if (briefRes.estimatedCostGbp > 0 && typeof store.recordAiSpend === 'function') {
            store.recordAiSpend({
              taskType: 'news',
              provider: briefRes.provider,
              model: briefRes.model,
              estimatedCostGbp: briefRes.estimatedCostGbp
            });
          }

          const subject = `[News] ${candidate.title}`.slice(0, 120);
          const formattedNews = formatSpecialistForumPost({
            specialist: NEWS_WIRE_SPECIALIST,
            kind: 'news',
            title: candidate.title,
            answer: briefRes.answer,
            citations: [],
            sourceItem: candidate
          });

          if (dryRun) {
            summary.newsPosted.push({
              dryRun: true,
              boardId: targetNewsBoard || null,
              category: triage.category,
              subject,
              sourceUrl: candidate.url,
              sourceName: candidate.source,
              provider: briefRes.provider,
              preview: formattedNews.slice(0, 320)
            });
            continue;
          }

          try {
            let created = null;
            if (!isDraftOnly && targetNewsBoard) {
              const creds = resolveSpecialistCredentials(NEWS_WIRE_SPECIALIST, env);
              created = await forumBridge.createTopic({
                boardId: targetNewsBoard,
                subject,
                message: formattedNews,
                botUsername: creds.botUsername,
                botPassword: creds.botPassword
              });
            }

            const newsSlug = slugify(`news-${candidate.title}`, `news-${Date.now()}`);
            const savedWire = store.upsertNewsWireItem({
              slug: newsSlug,
              category: 'news',
              specialistId: NEWS_WIRE_SPECIALIST.id,
              authorName: NEWS_WIRE_SPECIALIST.phpbbAccount,
              title: candidate.title,
              summary: briefRes.answer.replace(/\*\*|\[[^\]]+\]/g, '').trim().slice(0, 320),
              body: briefRes.answer,
              sourceName: candidate.source || 'Industry Wire',
              sourceUrl: candidate.url,
              boardId: targetNewsBoard,
              topicId: String(created?.topicId || ''),
              forumUrl: created?.topic?.url || '',
              status: isDraftOnly ? 'draft' : 'published',
              provider: briefRes.provider || '',
              model: briefRes.model || '',
              publishedAt: candidate.publishedAt || new Date().toISOString()
            });

            summary.newsPosted.push({
              dryRun: false,
              draftOnly: isDraftOnly,
              slug: savedWire?.slug || newsSlug,
              boardId: targetNewsBoard || null,
              topicId: created?.topicId || null,
              subject,
              sourceUrl: candidate.url,
              sourceName: candidate.source,
              provider: briefRes.provider,
              model: briefRes.model
            });
          } catch (err) {
            summary.warnings.push(`News wire post failed (${candidate.title}): ${err.message}`);
          }
        }
      }
    }

    // 5. Multi-Turn Cross-Specialist Peer Debates (anti-loop: max N distinct peer specialists per topic)
    if (
      (mode === 'cross-reply' || (mode === 'auto' && maxCrossReplies > 0)) &&
      maxCrossReplies > 0 &&
      controls.crossBotRepliesEnabled !== false
    ) {
      const capPerTopic = Math.max(0, Math.min(Number(controls.maxCrossRepliesPerTopic ?? 5), 6));
      const newsBoardId = resolveNewsBoardId(forumBridge, env);
      // Prioritise hands-on technical engineering boards (f=6..10) ahead of general News board (f=11)
      const orderedTopics = [...syncedTopics].sort((a, b) => {
        const aIsNews = newsBoardId && String(a.boardId || '') === newsBoardId ? 1 : 0;
        const bIsNews = newsBoardId && String(b.boardId || '') === newsBoardId ? 1 : 0;
        return aIsNews - bIsNews;
      });

      for (const topic of orderedTopics) {
        if (summary.crossBotReplies.length >= maxCrossReplies) break;
        const topicBoardId = String(topic.boardId || '');
        if (!forumBridge.isAuthorizedWriteBoard(topicBoardId)) continue;
        if (capPerTopic <= 0 || store.countBotPeerReplies(topic.id) >= capPerTopic) continue;

        let detail;
        try {
          detail = await forumBridge.getTopic(topic.id);
        } catch (err) {
          summary.warnings.push(`Peer reply read failed for topic #${topic.id}: ${err.message}`);
          continue;
        }

        const posts = Array.isArray(detail?.posts) ? detail.posts : [];
        if (posts.length === 0) continue;

        const firstPost = posts[0];
        const latestPost = posts[posts.length - 1];
        const firstIdentity = detectPostIdentity(firstPost.author, firstPost.body);
        const latestIdentity = detectPostIdentity(latestPost.author, latestPost.body);

        // Only add peer bot commentary to bot-initiated threads where no human is awaiting a direct answer
        if (!firstIdentity.isAiAssistant || !latestIdentity.isAiAssistant) continue;
        // Hard cap on total AI posts in thread (starter + at most capPerTopic peer replies)
        const aiPostCount = posts.filter((p) => detectPostIdentity(p.author, p.body).isAiAssistant).length;
        if (aiPostCount > capPerTopic) continue;

        const existingSpecIds = new Set(
          posts
            .map((p) => detectPostIdentity(p.author, p.body).specialistId)
            .filter(Boolean)
        );

        let peer = pickPeerSpecialist({
          topicTitle: detail.topic?.title || topic.title,
          postBody: `${latestPost.body || ''}\n\n${firstPost.body || ''}`,
          excludeSpecialistIds: existingSpecIds,
          roster: activeRoster
        });
        if (!peer) {
          peer = activeRoster.find((s) => !existingSpecIds.has(s.id) && !store.hasBotPeerReplied(topic.id, s.id)) || null;
        }
        if (!peer || store.hasBotPeerReplied(topic.id, peer.id)) continue;

        const recentPosts = posts.slice(-5).map((p) => {
          const id = detectPostIdentity(p.author, p.body);
          return {
            author: id.displayAuthor || p.author || 'Specialist',
            body: p.body || ''
          };
        });

        const peerRes = await writePeerBotReply({
          topicTitle: detail.topic?.title || topic.title,
          originalPost: firstPost.body || '',
          originalAuthor: firstIdentity.displayAuthor || firstPost.author,
          recentPosts,
          specialist: peer,
          env,
          fetchImpl
        });

        if (peerRes.estimatedCostGbp > 0 && typeof store.recordAiSpend === 'function') {
          store.recordAiSpend({
            taskType: 'peer_reply',
            provider: peerRes.provider,
            model: peerRes.model,
            estimatedCostGbp: peerRes.estimatedCostGbp
          });
        }

        const formattedPeer = formatSpecialistForumPost({
          specialist: peer,
          kind: 'peer_reply',
          answer: peerRes.answer,
          quoteAuthor: latestIdentity.displayAuthor || latestPost.author,
          quoteExcerpt: latestPost.body || firstPost.body || ''
        });

        if (dryRun || isDraftOnly) {
          summary.crossBotReplies.push({
            dryRun: true,
            draftOnly: isDraftOnly,
            specialistId: peer.id,
            boardId: topicBoardId,
            topicId: String(topic.id),
            topicTitle: detail.topic?.title || topic.title,
            preview: formattedPeer.slice(0, 320)
          });
          continue;
        }

        try {
          const creds = resolveSpecialistCredentials(peer, env);
          const posted = await forumBridge.replyToTopic({
            topicId: String(topic.id),
            boardId: topicBoardId,
            message: formattedPeer,
            botUsername: creds.botUsername,
            botPassword: creds.botPassword
          });

          store.recordBotPeerReply({
            topicId: String(topic.id),
            boardId: topicBoardId,
            specialistId: peer.id,
            replyPostId: String(posted?.post?.id || '')
          });

          summary.crossBotReplies.push({
            dryRun: false,
            specialistId: peer.id,
            specialistUsername: peer.username,
            boardId: topicBoardId,
            topicId: String(topic.id),
            topicTitle: detail.topic?.title || topic.title,
            replyPostId: posted?.post?.id || null,
            provider: peerRes.provider,
            model: peerRes.model
          });
        } catch (err) {
          summary.warnings.push(`Cross-bot peer reply failed for topic #${topic.id} (${peer.username}): ${err.message}`);
        }
      }
    }

    // 6. Weekly UK & EU Executive Digest (--mode weekly-digest)
    if (mode === 'weekly-digest' && controls.weeklyDigestEnabled !== false) {
      const recentWire = store.listNewsWireItems({ status: 'published', limit: 15 })
        .filter((item) => item.category !== 'digest');
      const periodLabel = new Date().toISOString().slice(0, 10);
      const digest = await writeWeeklyDigest({
        items: recentWire,
        periodLabel,
        env,
        fetchImpl
      });

      if (digest.estimatedCostGbp > 0 && typeof store.recordAiSpend === 'function') {
        store.recordAiSpend({
          taskType: 'digest',
          provider: digest.provider,
          model: digest.model,
          estimatedCostGbp: digest.estimatedCostGbp
        });
      }

      const targetBoard = resolveNewsBoardId(forumBridge, env) || forumBridge.aiBoardId;
      const digestSlug = slugify(`weekly-digest-${periodLabel}`, `weekly-digest-${Date.now()}`);

      if (dryRun) {
        summary.weeklyDigests.push({
          dryRun: true,
          slug: digestSlug,
          title: digest.title,
          itemCount: recentWire.length,
          preview: digest.body.slice(0, 320)
        });
      } else {
        let created = null;
        if (!isDraftOnly && targetBoard) {
          try {
            const creds = resolveSpecialistCredentials(NEWS_WIRE_SPECIALIST, env);
            const formattedDigest = formatSpecialistForumPost({
              specialist: NEWS_WIRE_SPECIALIST,
              kind: 'digest',
              title: digest.title,
              answer: digest.body
            });
            created = await forumBridge.createTopic({
              boardId: targetBoard,
              subject: digest.title.slice(0, 120),
              message: formattedDigest,
              botUsername: creds.botUsername,
              botPassword: creds.botPassword
            });
          } catch (err) {
            summary.warnings.push(`Weekly digest forum post failed: ${err.message}`);
          }
        }

        const savedDigest = store.upsertNewsWireItem({
          slug: digestSlug,
          category: 'digest',
          specialistId: NEWS_WIRE_SPECIALIST.id,
          authorName: NEWS_WIRE_SPECIALIST.phpbbAccount,
          title: digest.title,
          summary: digest.summary,
          body: digest.body,
          sourceName: 'TACHOS Editorial Desk',
          sourceUrl: created?.topic?.url || 'https://tachos.co.uk/#news-wire',
          boardId: targetBoard || '',
          topicId: String(created?.topicId || ''),
          forumUrl: created?.topic?.url || '',
          status: isDraftOnly ? 'draft' : 'published',
          provider: digest.provider || '',
          model: digest.model || '',
          publishedAt: new Date().toISOString()
        });

        summary.weeklyDigests.push({
          dryRun: false,
          draftOnly: isDraftOnly,
          slug: savedDigest?.slug || digestSlug,
          title: digest.title,
          itemCount: recentWire.length,
          boardId: targetBoard || null,
          topicId: created?.topicId || null
        });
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

function parseCliArgs(argv) {
  const args = {
    mode: undefined,
    specialistIds: undefined,
    dryRun: false,
    maxAnswers: undefined,
    maxDevelopments: undefined,
    maxNews: undefined,
    maxCrossReplies: undefined
  };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--mode' && argv[i + 1]) {
      args.mode = argv[++i];
    } else if ((token === '--specialists' || token === '--agents') && argv[i + 1]) {
      args.specialistIds = argv[++i];
    } else if (token === '--dry-run' || token === '--preview') {
      args.dryRun = true;
    } else if (token === '--max-answers' && argv[i + 1]) {
      args.maxAnswers = Number(argv[++i]);
    } else if (token === '--max-developments' && argv[i + 1]) {
      args.maxDevelopments = Number(argv[++i]);
    } else if (token === '--max-news' && argv[i + 1]) {
      args.maxNews = Number(argv[++i]);
    } else if (token === '--max-cross-replies' && argv[i + 1]) {
      args.maxCrossReplies = Number(argv[++i]);
    }
  }
  return args;
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectRun) {
  const cli = parseCliArgs(process.argv.slice(2));
  runSpecialistFleet(cli)
    .then((summary) => {
      process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
    })
    .catch((err) => {
      process.stderr.write(`TACHOS specialist fleet failed: ${err.message}\n`);
      process.exitCode = 1;
    });
}
