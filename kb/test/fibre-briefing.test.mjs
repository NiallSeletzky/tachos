import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createStore } from '../store.mjs';
import { createTachosKbServer } from '../server.mjs';
import { validateTachitudeHtml } from '../agents/webmaster-agent.mjs';
import {
  BRIEFING_SLUG,
  BRIEFING_SUBJECT,
  BRIEFING_FORUM_MESSAGE,
  publishFibreBriefing
} from '../agents/publish-fibre-briefing.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..');

test('Fibre POL/PON briefing HTML, briefings/index.html, and downloadable PDF comply with DEC-003 Tachitude standards', () => {
  const briefingPath = path.join(REPO_ROOT, 'briefings', 'passive-optical-lan-pon-data-centre-campuses.html');
  const indexPath = path.join(REPO_ROOT, 'briefings', 'index.html');
  const pdfPath = path.join(REPO_ROOT, 'briefings', 'passive-optical-lan-pon-data-centre-campuses.pdf');

  assert.ok(fs.existsSync(briefingPath), 'briefing HTML must exist');
  assert.ok(fs.existsSync(indexPath), 'briefings/index.html must exist');
  assert.ok(fs.existsSync(pdfPath), 'briefing PDF attachment must exist');
  assert.ok(fs.statSync(pdfPath).size > 20000, 'PDF must be non-empty');

  for (const filePath of [briefingPath, indexPath]) {
    const html = fs.readFileSync(filePath, 'utf8');
    const res = validateTachitudeHtml(html);
    assert.equal(res.valid, true, `${path.basename(filePath)} failed DEC-003 validation: ${res.errors.join('; ')}`);
  }

  const briefingHtml = fs.readFileSync(briefingPath, 'utf8');
  assert.match(briefingHtml, /ITU-T G\.9807\.1/);
  assert.match(briefingHtml, /25GS-PON MSA/);
  assert.match(briefingHtml, /ITU-T G\.9804/);
  assert.match(briefingHtml, /<svg viewBox="0 0 860 340"/);
  assert.match(briefingHtml, /<svg viewBox="0 0 860 285"/);
  assert.match(briefingHtml, /<svg viewBox="0 0 860 326"/);

  // Forum message must be pure plain text with zero raw HTML tags
  assert.ok(BRIEFING_SUBJECT.length >= 10 && BRIEFING_SUBJECT.length <= 120);
  assert.ok(BRIEFING_FORUM_MESSAGE.length >= 500 && BRIEFING_FORUM_MESSAGE.length <= 6000);
  assert.doesNotMatch(BRIEFING_FORUM_MESSAGE, /<[a-z/][^>]*>/i);
  assert.doesNotMatch(BRIEFING_FORUM_MESSAGE, /\btacos\b/i);
});

test('POST /kb/api/v1/forum/topics routes dedicated specialist credentials by boardId and publishFibreBriefing is idempotent', async () => {
  const store = createStore({ dbPath: ':memory:' });
  const receivedCalls = [];

  const mockBridge = {
    aiBoardId: '10',
    aiBoardIds: ['6', '7', '8', '9', '10', '11'],
    forumBaseUrl: 'https://tachos.co.uk/forum',
    allowLive: true,
    isAuthorizedWriteBoard: () => true,
    canPostToBoard: () => true,
    async listBoards() {
      return { boards: [{ id: '7', name: 'Cables and wires', isAiBoard: true }], aiBoardId: '10', aiBoardIds: ['7', '10'] };
    },
    async createTopic(opts) {
      receivedCalls.push(opts);
      return {
        ok: true,
        pendingApproval: false,
        boardId: opts.boardId,
        topicId: '999',
        topic: { id: '999', boardId: opts.boardId, title: opts.subject, url: 'https://tachos.co.uk/forum/viewtopic.php?t=999' },
        post: { id: '1999', topicId: '999', author: opts.botUsername || 'Cable_Bot', body: opts.message }
      };
    }
  };

  const env = {
    TACHOS_BOT_FIBRE_USER: 'Cable_Bot',
    TACHOS_BOT_FIBRE_PASS: 'secret-pass'
  };

  // 1. Verify POST /kb/api/v1/forum/topics resolves Cable_Bot for board 7
  const app = createTachosKbServer({ store, forumBridge: mockBridge, env });
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  const { port } = app.server.address();
  try {
    const res = await fetch(`http://127.0.0.1:${port}/kb/api/v1/forum/topics`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        boardId: '7',
        subject: 'XGS-PON 1x32 link budget check',
        message: 'Checking Class N1 headroom over 2 km OS2.',
        authorName: 'Test Engineer',
        askSpecialist: false
      })
    });
    assert.equal(res.status, 201);
    assert.equal(receivedCalls.length, 1);
    assert.equal(receivedCalls[0].botUsername, 'Cable_Bot');
    assert.equal(receivedCalls[0].botPassword, 'secret-pass');
  } finally {
    app.server.closeAllConnections?.();
    await new Promise((resolve) => app.server.close(resolve));
  }

  // 2. Verify publishFibreBriefing posts once, writes both news_wire and articles, and skips duplicate on second run
  const first = await publishFibreBriefing({ store, forumBridge: mockBridge, env });
  assert.equal(first.ok, true);
  assert.equal(first.forumPosted, true);
  assert.equal(first.topicId, '999');
  assert.equal(first.forumUrl, 'https://tachos.co.uk/forum/viewtopic.php?t=999');

  const wire = store.getNewsWireItemBySlug(BRIEFING_SLUG);
  assert.equal(wire.category, 'technical');
  assert.equal(wire.topicId, '999');
  assert.equal(wire.forumUrl, 'https://tachos.co.uk/forum/viewtopic.php?t=999');

  const article = store.getArticleBySlug(BRIEFING_SLUG);
  assert.equal(article.status, 'engineer_verified');
  assert.equal(article.workArea, 'cabling');

  const second = await publishFibreBriefing({ store, forumBridge: mockBridge, env });
  assert.equal(second.ok, true);
  assert.equal(second.forumPosted, false);
  assert.equal(second.skippedForumDuplicate, true);
  assert.equal(receivedCalls.length, 2); // 1 from HTTP API + 1 from first publish; 0 from second publish

  store.close();
});
