// Autonomous TACHOS Technical Specialist AI Fleet for https://tachos.co.uk/forum/.
// Incorporates lessons learned from codey.info:
// - Runs directly on HostArmada cPanel cron against unified tachos-kb.sqlite (no split-brain)
// - Auto-loads kb/.env on startup (supports Anthropic, xAI, OpenAI, Gemini, Perplexity, Custom Gateway)
// - Multi-board read-only ingestion + strict authorised board write guardrails (TACHOS_AI_BOARD_IDS)
// - Answers posted community questions with specialist routing + Live Web + Technical Library RAG
// - Posts fresh internet-sourced technical developments with SQLite URL deduplication
// - Supports per-specialist phpBB accounts OR single shared bot account with clear specialist headers

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createStore, getWorkAreaLabel } from '../store.mjs';
import { draftKbArticle } from '../llm.mjs';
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

function looksLikeQuestionOrRequest(topicTitle = '', body = '') {
  const combined = `${topicTitle} ${body}`.trim();
  if (combined.length < 12) return false;
  if (combined.includes('?')) return true;
  if (/\b(how|what|why|when|where|which|should|can we|recommend|advice|help|issue|problem|error|compare|vs\.?|versus|best practice|check|troubleshoot|spec|budget|loss|polarity)\b/i.test(combined)) {
    return true;
  }
  // Also answer explicit specialist mentions
  for (const s of SPECIALIST_ROSTER) {
    if (s.mentionPattern.test(combined)) return true;
  }
  return false;
}

export async function runSpecialistFleet(options = {}) {
  loadEnvIfPresent(options.envPath);
  const env = options.env ?? process.env;
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const mode = String(options.mode ?? env.TACHOS_FLEET_MODE ?? 'auto').trim().toLowerCase();
  const dryRun = Boolean(options.dryRun || mode === 'preview');
  const maxAnswers = Math.max(0, Math.min(Number(options.maxAnswers ?? env.TACHOS_FLEET_MAX_ANSWERS ?? 2), 6));
  const maxDevelopments = Math.max(0, Math.min(Number(options.maxDevelopments ?? env.TACHOS_FLEET_MAX_DEVELOPMENTS ?? 1), 5));
  const draftKb = options.draftKb !== false && env.TACHOS_FLEET_DRAFT_KB !== '0';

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

  const summary = {
    ranAt: new Date().toISOString(),
    mode,
    dryRun,
    activeSpecialists: activeRoster.map((s) => s.id),
    boardsSynced: 0,
    topicsSynced: 0,
    questionsAnswered: [],
    developmentsPosted: [],
    kbArticlesDrafted: [],
    warnings: []
  };

  try {
    // 1. Sync public forum boards & topics (strictly read-only on non-authorised boards)
    let syncedTopics = [];
    if (options.skipForumSync !== true) {
      try {
        const boardsRes = await forumBridge.listBoards();
        summary.boardsSynced = (boardsRes.boards || []).length;
        const topicsRes = await forumBridge.listTopics({ limit: options.maxTopicsToScan ?? 20 });
        syncedTopics = topicsRes.topics || [];
        summary.topicsSynced = syncedTopics.length;
      } catch (err) {
        summary.warnings.push(`Forum sync failed: ${err.message}`);
      }
    } else {
      syncedTopics = store.listForumTopics({ limit: options.maxTopicsToScan ?? 20 });
      summary.topicsSynced = syncedTopics.length;
    }

    // 2. Answer unanswered community questions on authorised boards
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

        if (dryRun) {
          summary.questionsAnswered.push({
            dryRun: true,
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

    // 3. Post fresh internet-sourced technical developments
    if ((mode === 'auto' || mode === 'developments' || mode === 'preview') && maxDevelopments > 0) {
      // Order specialists by least recently posted development so every discipline gets balanced coverage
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

        const freshItem = (feedRes?.items || []).find((item) => item?.url && !store.hasPostedDevelopmentUrl(item.url));
        if (!freshItem) {
          continue;
        }

        const briefingPrompt = [
          `Summarise this recent technical development for UK & European data-centre and network engineers: "${freshItem.title}".`,
          freshItem.summary ? `Context: ${freshItem.summary}` : '',
          'Cover: (1) what changed technically, (2) practical impact on UK/EU data-centre architecture, cabling, or operations, and (3) what engineers should verify before adopting it.'
        ]
          .filter(Boolean)
          .join(' ');

        const briefRes = await askSpecialist({
          specialist,
          question: briefingPrompt.slice(0, 580),
          workArea: specialist.workArea,
          store,
          env,
          fetchImpl,
          deepResearch: false,
          webSearch: options.webSearch !== false
        });

        const subject = `[${specialist.shortName}] ${freshItem.title}`.slice(0, 120);
        const formattedBrief = formatSpecialistForumPost({
          specialist,
          kind: 'development',
          title: freshItem.title,
          answer: briefRes.answer,
          citations: briefRes.citations,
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
          const creds = resolveSpecialistCredentials(specialist, env);
          const created = await forumBridge.createTopic({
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

          summary.developmentsPosted.push({
            dryRun: false,
            specialistId: specialist.id,
            specialistUsername: specialist.username,
            boardId: targetBoardId,
            topicId: created.topicId,
            subject,
            sourceUrl: freshItem.url,
            sourceName: freshItem.source,
            provider: briefRes.provider,
            model: briefRes.model
          });

          // Optional companion AI-Drafted KB article (never downgrades engineer_verified guides)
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
                sourceForumTopicId: created.topicId || null,
                sourceExcerpt: `${freshItem.source}: ${freshItem.summary || freshItem.title}\n\n${briefRes.answer}`,
                env,
                fetchImpl
              });
              const saved = store.upsertArticle(draft, { allowDowngradeVerified: false });
              summary.kbArticlesDrafted.push(saved.slug);
            }
          }
        } catch (err) {
          summary.warnings.push(`Development post failed (${specialist.username}): ${err.message}`);
        }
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
  const args = { mode: undefined, specialistIds: undefined, dryRun: false, maxAnswers: undefined, maxDevelopments: undefined };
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
