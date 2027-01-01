import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ALLOWED_DEPLOY_TARGETS,
  ALLOWED_JOB_UNITS,
  ALLOWED_LOG_UNITS,
  ALLOWED_RESTART_UNITS,
  createOpsController,
  redactSecrets,
  resolveHostRole
} from '../../deploy/vps/ops/ops-actions.mjs';
import {
  OPS_MCP_PROTOCOL_VERSION,
  OPS_MCP_TOOLS,
  createOpsServer,
  verifyBearerToken
} from '../../deploy/vps/ops/ops-server.mjs';
import {
  DEFAULT_BACKUP_DRIVE_FOLDER_ID,
  isEncryptedBackupFile,
  uploadEncryptedBackup
} from '../../deploy/vps/scripts/upload-backup-drive.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..', '..');
const TEST_TOKEN = 'test-ops-token-0123456789abcdef0123456789abcdef';

async function startTestServer(options = {}) {
  const server = createOpsServer(options);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  return {
    baseUrl,
    close: () => new Promise((resolve) => server.close(resolve))
  };
}

function makeFakeDeps({ npmTestOk = true, delayMs = 0 } = {}) {
  const calls = [];
  const runCmd = async (bin, args) => {
    calls.push({ bin, args });
    if (delayMs > 0 && bin === '/usr/bin/git' && args.includes('fetch')) {
      await new Promise((r) => setTimeout(r, delayMs));
    }
    if (bin === '/usr/bin/git' && args.includes('log')) {
      return { ok: true, code: 0, stdout: 'abcdef123456|abcdef1|2026-12-21T12:00:00Z|feat: test commit\n', stderr: '' };
    }
    if (bin === '/usr/bin/git' && args.includes('rev-parse')) {
      return { ok: true, code: 0, stdout: 'main\n', stderr: '' };
    }
    if (bin === '/usr/bin/df') {
      return { ok: true, code: 0, stdout: 'Filesystem 1G-blocks Used Available Capacity Mounted on\n/dev/sda1 80 12 64 16% /\n', stderr: '' };
    }
    if (bin === '/usr/bin/systemctl' && args[0] === 'is-active') {
      return { ok: true, code: 0, stdout: 'active\n', stderr: '' };
    }
    if (bin === '/usr/bin/systemctl' && args[0] === 'list-units' && args.includes('--failed')) {
      return { ok: true, code: 0, stdout: '', stderr: '' };
    }
    if (bin === '/usr/bin/systemctl' && args[0] === 'list-timers') {
      return { ok: true, code: 0, stdout: 'Mon 2026-12-21 08:30:00 UTC 1h left n/a n/a tachos-linkedin.timer tachos-linkedin.service\n', stderr: '' };
    }
    if (bin === '/usr/bin/journalctl') {
      return {
        ok: true,
        code: 0,
        stdout: '2026-12-21T12:00:00Z server node[1]: Started Authorization: Bearer supersecretvalue1234567890\n',
        stderr: ''
      };
    }
    if (bin === '/usr/bin/npm' && args.includes('test')) {
      return npmTestOk
        ? { ok: true, code: 0, stdout: '# pass 30\n# fail 0\n', stderr: '' }
        : { ok: false, code: 1, stdout: '# pass 29\n# fail 1\n', stderr: 'AssertionError' };
    }
    if (bin === '/usr/bin/caddy' && args[0] === 'validate') {
      return { ok: true, code: 0, stdout: 'Valid configuration\n', stderr: '' };
    }
    if (bin.endsWith('watchdog.sh')) {
      return { ok: true, code: 0, stdout: '=== Self-Test Summary ===\nDisk usage: 16%\n', stderr: '' };
    }
    return { ok: true, code: 0, stdout: 'ok\n', stderr: '' };
  };

  const fetchImpl = async (url) => ({
    ok: true,
    status: 200,
    text: async () => JSON.stringify({ status: 'ok', service: url.includes('3100') ? 'TACHOS KB' : 'Codey Engine' })
  });

  return { calls, runCmd, fetchImpl };
}

test('verifyBearerToken enforces min length and constant-time equality', () => {
  assert.equal(verifyBearerToken(`Bearer ${TEST_TOKEN}`, TEST_TOKEN), true);
  assert.equal(verifyBearerToken(`bearer ${TEST_TOKEN}`, TEST_TOKEN), true);
  assert.equal(verifyBearerToken(`Bearer ${TEST_TOKEN}x`, TEST_TOKEN), false);
  assert.equal(verifyBearerToken(`Basic ${TEST_TOKEN}`, TEST_TOKEN), false);
  assert.equal(verifyBearerToken('Bearer short', 'short'), false);
  assert.equal(verifyBearerToken('', TEST_TOKEN), false);
});

test('redactSecrets masks Bearer tokens, provider keys, and env assignments', () => {
  const dirty = [
    'Authorization: Bearer abcdef1234567890secret',
    'key=sk-ant-api03-1234567890abcdef1234567890',
    'xai-1234567890abcdef1234567890',
    'ghp_1234567890abcdef1234567890abcdef',
    'TACHOS_OPS_TOKEN=supersecretvalue999',
    'LINKEDIN_CLIENT_SECRET=my_li_secret_123'
  ].join('\n');
  const clean = redactSecrets(dirty);
  assert.doesNotMatch(clean, /abcdef1234567890secret/);
  assert.doesNotMatch(clean, /sk-ant-api03/);
  assert.doesNotMatch(clean, /xai-1234567890/);
  assert.doesNotMatch(clean, /ghp_1234567890/);
  assert.doesNotMatch(clean, /supersecretvalue999/);
  assert.doesNotMatch(clean, /my_li_secret_123/);
  assert.match(clean, /\[REDACTED\]/);
});

test('ops server fails closed when TACHOS_OPS_TOKEN is unset or short', async () => {
  const srv = await startTestServer({ opsToken: 'too-short' });
  try {
    const pingRes = await fetch(`${srv.baseUrl}/ops/v1/ping`);
    assert.equal(pingRes.status, 200);
    const ping = await pingRes.json();
    assert.equal(ping.ok, true);
    assert.equal(ping.configured, false);

    const healthRes = await fetch(`${srv.baseUrl}/ops/v1/health`, {
      headers: { authorization: 'Bearer too-short' }
    });
    assert.equal(healthRes.status, 503);
  } finally {
    await srv.close();
  }
});

test('ops server enforces Bearer auth and rate-limits repeated failures', async () => {
  const deps = makeFakeDeps();
  const srv = await startTestServer({
    opsToken: TEST_TOKEN,
    maxAuthFailures: 3,
    controller: createOpsController({ ...deps, sleepMs: 0 })
  });
  try {
    for (let i = 0; i < 3; i++) {
      const res = await fetch(`${srv.baseUrl}/ops/v1/health`, {
        headers: { authorization: 'Bearer wrong-token-0000000000000000000000' }
      });
      assert.equal(res.status, 401);
    }
    const blocked = await fetch(`${srv.baseUrl}/ops/v1/health`, {
      headers: { authorization: `Bearer ${TEST_TOKEN}` }
    });
    assert.equal(blocked.status, 429);
  } finally {
    await srv.close();
  }
});

test('REST endpoints return health, services, redacted logs, deploy, restart, run-job, and watchdog', async () => {
  const deps = makeFakeDeps();
  const srv = await startTestServer({
    opsToken: TEST_TOKEN,
    controller: createOpsController({ ...deps, sleepMs: 0 })
  });
  const headers = {
    authorization: `Bearer ${TEST_TOKEN}`,
    'content-type': 'application/json'
  };

  try {
    const healthRes = await fetch(`${srv.baseUrl}/ops/v1/health`, { headers });
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.ok, true);
    assert.equal(health.repos.tachos.shortSha, 'abcdef1');
    assert.equal(health.host.disk.usedPercent, 16);

    const servicesRes = await fetch(`${srv.baseUrl}/ops/v1/services`, { headers });
    assert.equal(servicesRes.status, 200);
    const services = await servicesRes.json();
    assert.equal(services.ok, true);
    assert.ok(services.units.length >= 10);

    const logsRes = await fetch(`${srv.baseUrl}/ops/v1/logs?unit=tachos-kb.service&lines=20`, { headers });
    assert.equal(logsRes.status, 200);
    const logs = await logsRes.json();
    assert.equal(logs.ok, true);
    assert.doesNotMatch(logs.output, /supersecretvalue1234567890/);
    assert.match(logs.output, /\[REDACTED\]/);

    const deployRes = await fetch(`${srv.baseUrl}/ops/v1/deploy`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ target: 'tachos' })
    });
    assert.equal(deployRes.status, 200);
    const deploy = await deployRes.json();
    assert.equal(deploy.ok, true);
    assert.equal(deploy.results[0].steps.map((s) => s.step).join(','), 'git_fetch,git_pull,npm_test,systemctl_restart,health_check');

    const caddyRes = await fetch(`${srv.baseUrl}/ops/v1/restart`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ unit: 'caddy.service' })
    });
    assert.equal(caddyRes.status, 200);
    const caddy = await caddyRes.json();
    assert.equal(caddy.ok, true);
    assert.equal(caddy.action, 'reload');

    const jobRes = await fetch(`${srv.baseUrl}/ops/v1/run-job`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ unit: 'tachos-linkedin.service' })
    });
    assert.equal(jobRes.status, 200);
    const job = await jobRes.json();
    assert.equal(job.ok, true);
    assert.equal(job.queued, true);

    const wdRes = await fetch(`${srv.baseUrl}/ops/v1/watchdog`, { method: 'POST', headers });
    assert.equal(wdRes.status, 200);
    const wd = await wdRes.json();
    assert.equal(wd.ok, true);
    assert.match(wd.output, /Self-Test Summary/);
  } finally {
    await srv.close();
  }
});

test('allowlist strictly rejects disallowed targets, units, and injection attempts', async () => {
  const deps = makeFakeDeps();
  const srv = await startTestServer({
    opsToken: TEST_TOKEN,
    controller: createOpsController({ ...deps, sleepMs: 0 })
  });
  const headers = {
    authorization: `Bearer ${TEST_TOKEN}`,
    'content-type': 'application/json'
  };

  try {
    const badLog = await fetch(`${srv.baseUrl}/ops/v1/logs?unit=sshd.service`, { headers });
    assert.equal(badLog.status, 400);

    const badDeploy = await fetch(`${srv.baseUrl}/ops/v1/deploy`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ target: 'tachos; rm -rf /' })
    });
    assert.equal(badDeploy.status, 400);

    const badRestart = await fetch(`${srv.baseUrl}/ops/v1/restart`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ unit: 'ssh.service' })
    });
    assert.equal(badRestart.status, 400);

    const badJob = await fetch(`${srv.baseUrl}/ops/v1/run-job`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ unit: 'ai-ops.service' })
    });
    assert.equal(badJob.status, 400);

    assert.equal(deps.calls.length, 0);
  } finally {
    await srv.close();
  }
});

test('deploy aborts before restarting service when npm test fails and blocks concurrent deploys', async () => {
  const failingDeps = makeFakeDeps({ npmTestOk: false });
  const failingCtrl = createOpsController({ ...failingDeps, sleepMs: 0 });
  const failOutcome = await failingCtrl.deploy({ target: 'tachos' });
  assert.equal(failOutcome.ok, false);
  assert.equal(failOutcome.results[0].failedAt, 'npm_test');
  assert.equal(
    failingDeps.calls.some((c) => c.bin === '/usr/bin/sudo'),
    false,
    'Must never restart service when tests fail'
  );

  const slowDeps = makeFakeDeps({ delayMs: 80 });
  const srv = await startTestServer({
    opsToken: TEST_TOKEN,
    controller: createOpsController({ ...slowDeps, sleepMs: 0 })
  });
  const headers = {
    authorization: `Bearer ${TEST_TOKEN}`,
    'content-type': 'application/json'
  };
  try {
    const p1 = fetch(`${srv.baseUrl}/ops/v1/deploy`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ target: 'tachos' })
    });
    await new Promise((r) => setTimeout(r, 15));
    const res2 = await fetch(`${srv.baseUrl}/ops/v1/deploy`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ target: 'codey' })
    });
    assert.equal(res2.status, 409);
    const res1 = await p1;
    assert.equal(res1.status, 200);
  } finally {
    await srv.close();
  }
});

test('Streamable HTTP MCP endpoint (/ops/mcp) enforces auth and executes initialize, tools/list, and tools/call', async () => {
  const deps = makeFakeDeps();
  const srv = await startTestServer({
    opsToken: TEST_TOKEN,
    controller: createOpsController({ ...deps, sleepMs: 0 })
  });
  const headers = {
    authorization: `Bearer ${TEST_TOKEN}`,
    'content-type': 'application/json'
  };

  try {
    const unauth = await fetch(`${srv.baseUrl}/ops/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' })
    });
    assert.equal(unauth.status, 401);

    const initRes = await fetch(`${srv.baseUrl}/ops/mcp`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} })
    });
    assert.equal(initRes.status, 200);
    const sessionId = initRes.headers.get('mcp-session-id');
    assert.ok(sessionId);
    const initJson = await initRes.json();
    assert.equal(initJson.result.protocolVersion, OPS_MCP_PROTOCOL_VERSION);

    const listRes = await fetch(`${srv.baseUrl}/ops/mcp`, {
      method: 'POST',
      headers: { ...headers, 'mcp-session-id': sessionId },
      body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' })
    });
    const listJson = await listRes.json();
    assert.equal(listJson.result.tools.length, OPS_MCP_TOOLS.length);

    const callRes = await fetch(`${srv.baseUrl}/ops/mcp`, {
      method: 'POST',
      headers: { ...headers, 'mcp-session-id': sessionId },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'vps_deploy', arguments: { target: 'codey' } }
      })
    });
    const callJson = await callRes.json();
    assert.equal(callJson.result.isError, false);
    assert.equal(callJson.result.structuredContent.ok, true);
    assert.equal(callJson.result.structuredContent.target, 'codey');

    const badCallRes = await fetch(`${srv.baseUrl}/ops/mcp`, {
      method: 'POST',
      headers: { ...headers, 'mcp-session-id': sessionId },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: { name: 'vps_logs', arguments: { unit: 'sshd.service' } }
      })
    });
    const badCallJson = await badCallRes.json();
    assert.equal(badCallJson.result.isError, true);
  } finally {
    await srv.close();
  }
});

test('VPS deploy configs (Caddyfile, sudoers, systemd, install-systemd.sh) maintain security invariants', () => {
  const caddyfile = fs.readFileSync(path.join(REPO_ROOT, 'deploy/vps/Caddyfile'), 'utf8');
  assert.match(caddyfile, /handle \/ops\*/);
  assert.match(caddyfile, /reverse_proxy 127\.0\.0\.1:3199/);

  const service = fs.readFileSync(path.join(REPO_ROOT, 'deploy/vps/systemd/ai-ops.service'), 'utf8');
  assert.match(service, /^User=aiops$/m);
  assert.match(service, /^EnvironmentFile=\/srv\/ai\/env\/ai-ops\.env$/m);

  const sudoers = fs.readFileSync(path.join(REPO_ROOT, 'deploy/vps/sudoers/aiops-vps-ops'), 'utf8');
  const commandLines = sudoers
    .split('\n')
    .filter((line) => line.trim() && !line.trim().startsWith('#'));
  const joined = commandLines.join(' ');
  assert.doesNotMatch(joined, /\*/, 'Sudoers must not use wildcards');
  assert.doesNotMatch(joined, /\/bin\/(ba)?sh\b/, 'Sudoers must not allow shells');
  assert.match(joined, /\/usr\/bin\/systemctl restart tachos-kb\.service/);
  assert.match(joined, /\/usr\/bin\/systemctl restart codey-engine\.service/);
  assert.match(joined, /\/usr\/bin\/systemctl restart orchestrator\.service/);
  assert.match(joined, /\/usr\/bin\/systemctl reload caddy\.service/);
  for (const job of ALLOWED_JOB_UNITS) {
    assert.ok(joined.includes(`/usr/bin/systemctl start --no-block ${job}`), `Missing sudoers entry for ${job}`);
  }
  assert.ok(ALLOWED_DEPLOY_TARGETS.includes('tachos'));
  assert.ok(ALLOWED_DEPLOY_TARGETS.includes('orchestrator'));
  assert.ok(ALLOWED_RESTART_UNITS.includes('orchestrator.service'));
  assert.ok(ALLOWED_RESTART_UNITS.includes('caddy.service'));
  assert.ok(ALLOWED_LOG_UNITS.includes('orchestrator.service'));
  assert.ok(ALLOWED_LOG_UNITS.includes('orchestrator-drive-sync.timer'));
  assert.ok(ALLOWED_LOG_UNITS.includes('orchestrator-autonomy.timer'));
  assert.ok(ALLOWED_JOB_UNITS.includes('orchestrator-drive-sync.service'));
  assert.ok(ALLOWED_JOB_UNITS.includes('orchestrator-autonomy.service'));
  assert.ok(ALLOWED_LOG_UNITS.includes('ai-ops.service'));
});

test('ops controller auto-detects Flux and Spark roles cleanly under security-isolated hosting split', async () => {
  assert.equal(
    resolveHostRole('auto', { 'orchestrator.service': 'active', 'tachos-kb.service': 'inactive', 'codey-engine.service': 'inactive' }),
    'flux'
  );
  assert.equal(
    resolveHostRole('auto', { 'orchestrator.service': 'inactive', 'tachos-kb.service': 'active', 'codey-engine.service': 'active' }),
    'spark'
  );
  assert.equal(resolveHostRole('flux', { 'tachos-kb.service': 'active' }), 'flux');

  // Flux host: only orchestrator.service is active and healthy; tachos-kb/codey-engine live on Spark
  const fluxDeps = makeFakeDeps();
  const fluxCtrl = createOpsController({
    sleepMs: 0,
    runCmd: async (bin, args) => {
      if (bin === '/usr/bin/systemctl' && args[0] === 'is-active') {
        const unit = args[1];
        const active = unit === 'orchestrator.service' || unit === 'caddy.service' || unit === 'ai-ops.service';
        return { ok: active, code: active ? 0 : 3, stdout: active ? 'active\n' : 'inactive\n', stderr: '' };
      }
      return fluxDeps.runCmd(bin, args);
    },
    fetchImpl: async (url) => {
      if (url.includes('3200')) {
        return { ok: true, status: 200, text: async () => JSON.stringify({ ok: true, service: 'tachos-central-orchestrator' }) };
      }
      throw new Error('fetch failed');
    }
  });

  const fluxHealth = await fluxCtrl.getHealth();
  assert.equal(fluxHealth.hostRole, 'flux');
  assert.equal(fluxHealth.ok, true);
  assert.equal(fluxHealth.endpoints.orchestrator.healthy, true);
  assert.equal(fluxHealth.endpoints.tachos.healthy, false);

  // Spark host: tachos-kb & codey-engine are active and healthy; orchestrator lives on Flux
  const sparkCtrl = createOpsController({
    sleepMs: 0,
    runCmd: async (bin, args) => {
      if (bin === '/usr/bin/systemctl' && args[0] === 'is-active') {
        const unit = args[1];
        const active = unit !== 'orchestrator.service';
        return { ok: active, code: active ? 0 : 3, stdout: active ? 'active\n' : 'inactive\n', stderr: '' };
      }
      return fluxDeps.runCmd(bin, args);
    },
    fetchImpl: async (url) => {
      if (url.includes('3200')) throw new Error('fetch failed');
      return { ok: true, status: 200, text: async () => JSON.stringify({ status: 'ok', service: 'public' }) };
    }
  });

  const sparkHealth = await sparkCtrl.getHealth();
  assert.equal(sparkHealth.hostRole, 'spark');
  assert.equal(sparkHealth.ok, true);
  assert.equal(sparkHealth.endpoints.tachos.healthy, true);
  assert.equal(sparkHealth.endpoints.codey.healthy, true);
  assert.equal(sparkHealth.endpoints.orchestrator.healthy, false);

  // Refocused split: Spark runs tachos only (codey retired); Flux runs orchestrator + codey (tachos inactive)
  assert.equal(
    resolveHostRole('auto', { 'orchestrator.service': 'inactive', 'tachos-kb.service': 'active', 'codey-engine.service': 'inactive' }),
    'spark'
  );
  assert.equal(
    resolveHostRole('auto', { 'orchestrator.service': 'active', 'tachos-kb.service': 'inactive', 'codey-engine.service': 'active' }),
    'flux'
  );
  assert.ok(ALLOWED_LOG_UNITS.includes('codey-drive-vault.service'));
  assert.ok(ALLOWED_LOG_UNITS.includes('codey-drive-vault.timer'));

  const sparkTachosOnly = createOpsController({
    sleepMs: 0,
    runCmd: async (bin, args) => {
      if (bin === '/usr/bin/systemctl' && args[0] === 'is-active') {
        const unit = args[1];
        const active = unit === 'tachos-kb.service' || unit === 'caddy.service' || unit === 'ai-ops.service';
        return { ok: active, code: active ? 0 : 3, stdout: active ? 'active\n' : 'inactive\n', stderr: '' };
      }
      return fluxDeps.runCmd(bin, args);
    },
    fetchImpl: async (url) => {
      if (url.includes('3100')) return { ok: true, status: 200, text: async () => JSON.stringify({ status: 'ok' }) };
      throw new Error('fetch failed');
    }
  });
  const sparkOnlyHealth = await sparkTachosOnly.getHealth();
  assert.equal(sparkOnlyHealth.hostRole, 'spark');
  assert.equal(sparkOnlyHealth.ok, true);

  const fluxWithCodey = createOpsController({
    sleepMs: 0,
    runCmd: async (bin, args) => {
      if (bin === '/usr/bin/systemctl' && args[0] === 'is-active') {
        const unit = args[1];
        const active =
          unit === 'orchestrator.service' ||
          unit === 'codey-engine.service' ||
          unit === 'caddy.service' ||
          unit === 'ai-ops.service';
        return { ok: active, code: active ? 0 : 3, stdout: active ? 'active\n' : 'inactive\n', stderr: '' };
      }
      return fluxDeps.runCmd(bin, args);
    },
    fetchImpl: async (url) => {
      if (url.includes('3200') || url.includes('4180')) {
        return { ok: true, status: 200, text: async () => JSON.stringify({ status: 'ok' }) };
      }
      throw new Error('fetch failed');
    }
  });
  const fluxWithCodeyHealth = await fluxWithCodey.getHealth();
  assert.equal(fluxWithCodeyHealth.hostRole, 'flux');
  assert.equal(fluxWithCodeyHealth.ok, true);
});

test('upload-backup-drive.mjs enforces encrypted-only files and uploads via Service Account JWT', async (t) => {
  const { generateKeyPairSync } = await import('node:crypto');
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });

  assert.equal(isEncryptedBackupFile('/srv/ai/backups/flux-20261222.tar.gz.enc'), true);
  assert.equal(isEncryptedBackupFile('/srv/ai/backups/flux-20261222.tar.gz.age'), true);
  assert.equal(isEncryptedBackupFile('/srv/ai/backups/health.db'), false);
  assert.equal(isEncryptedBackupFile('/srv/ai/backups/snapshot.tar.gz'), false);

  await assert.rejects(
    () =>
      uploadEncryptedBackup({
        filePath: '/tmp/health.db',
        saCredentials: { client_email: 'sa@example.iam.gserviceaccount.com', private_key: pem }
      }),
    /Refusing to upload unencrypted backup/i
  );

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tachos-backup-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const encFile = path.join(dir, 'flux-20261222T180000Z.tar.gz.enc');
  fs.writeFileSync(encFile, Buffer.from('Salted__fake_ciphertext_bytes'));

  const seenUrls = [];
  const res = await uploadEncryptedBackup({
    filePath: encFile,
    folderId: DEFAULT_BACKUP_DRIVE_FOLDER_ID,
    saCredentials: { client_email: 'sa@example.iam.gserviceaccount.com', private_key: pem },
    fetchImpl: async (url, init = {}) => {
      seenUrls.push({ url: String(url), method: init.method || 'GET' });
      if (String(url).includes('oauth2.googleapis.com/token')) {
        return { ok: true, status: 200, json: async () => ({ access_token: 'mock-access-token' }) };
      }
      if (String(url).includes('/upload/drive/v3/files')) {
        return { ok: true, status: 200, json: async () => ({ id: 'drive-file-123', name: path.basename(encFile) }) };
      }
      if (String(url).includes('/drive/v3/files?q=')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ files: [{ id: 'old-enc-1', name: 'flux-old.tar.gz.enc' }, { id: 'skip-txt', name: 'README.txt' }] })
        };
      }
      if (String(url).includes('/drive/v3/files/old-enc-1') && init.method === 'DELETE') {
        return { ok: true, status: 204, json: async () => ({}) };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    }
  });

  assert.equal(res.ok, true);
  assert.equal(res.id, 'drive-file-123');
  assert.equal(res.prunedOldBackups, 1);
  assert.equal(seenUrls.some((u) => u.url.includes('skip-txt')), false);
});

test('getHealth uses systemctl list-units --failed and surfaces failed units accurately', async () => {
  const deps = makeFakeDeps();
  let seenFailedArgs = null;
  const ctrl = createOpsController({
    sleepMs: 0,
    runCmd: async (bin, args) => {
      if (bin === '/usr/bin/systemctl' && args.includes('--failed')) {
        seenFailedArgs = args;
        return { ok: true, code: 0, stdout: 'ai-watchdog.service loaded failed failed AI VPS Health Watchdog\n', stderr: '' };
      }
      return deps.runCmd(bin, args);
    },
    fetchImpl: deps.fetchImpl
  });

  const health = await ctrl.getHealth();
  assert.ok(Array.isArray(seenFailedArgs), 'Expected systemctl --failed check');
  assert.equal(seenFailedArgs[0], 'list-units');
  assert.equal(health.ok, false);
  assert.equal(health.failedUnits.length, 1);
  assert.match(health.failedUnits[0], /ai-watchdog\.service/);
});

test('watchdog.sh, backup-sqlite.sh, ai-watchdog.service, and install-systemd.sh enforce Spark/Flux split invariants', () => {
  const watchdog = fs.readFileSync(path.join(REPO_ROOT, 'deploy/vps/scripts/watchdog.sh'), 'utf8');
  assert.match(watchdog, /systemctl list-units --failed --no-legend --plain/);
  assert.doesNotMatch(watchdog, /systemctl --failed/);
  assert.match(watchdog, /sudo -n \/usr\/bin\/systemctl restart/);
  assert.match(watchdog, /if \[ "\$\{orch_active\}" -eq 1 \] && \[ "\$\{tachos_active\}" -eq 0 \]; then\s+echo "flux"/);

  const backup = fs.readFileSync(path.join(REPO_ROOT, 'deploy/vps/scripts/backup-sqlite.sh'), 'utf8');
  assert.match(backup, /detect_role\(\)/);
  assert.match(backup, /if \[ "\$\{ROLE\}" = "spark" \] \|\| \[ "\$\{ROLE\}" = "all" \]; then[\s\S]*tachos-kb\.sqlite/);
  assert.match(backup, /if \[ "\$\{ROLE\}" = "flux" \] \|\| \[ "\$\{ROLE\}" = "all" \]; then[\s\S]*tavern\.db/);

  const wdUnit = fs.readFileSync(path.join(REPO_ROOT, 'deploy/vps/systemd/ai-watchdog.service'), 'utf8');
  assert.doesNotMatch(wdUnit, /NoNewPrivileges=true/);
  assert.match(wdUnit, /EnvironmentFile=-\/srv\/ai\/env\/ai-ops\.env/);

  const installScript = fs.readFileSync(path.join(REPO_ROOT, 'deploy/vps/scripts/install-systemd.sh'), 'utf8');
  assert.match(installScript, /--install-caddyfile/);
  assert.match(installScript, /Preserving existing \/etc\/caddy\/Caddyfile/);
});

test('shared Flux–Drive Bridge OAuth2 credentials work across gdrive-sync, backup uploader, and systemd units', async () => {
  const { getGoogleDriveAccessToken } = await import('../ingest/gdrive-sync.mjs');
  const { uploadEncryptedBackup } = await import('../../deploy/vps/scripts/upload-backup-drive.mjs');

  let seenGrantType = '';
  const token = await getGoogleDriveAccessToken({
    env: {
      FLUX_DRIVE_BRIDGE_CLIENT_ID: 'cid.apps.googleusercontent.com',
      FLUX_DRIVE_BRIDGE_CLIENT_SECRET: 'csec',
      FLUX_DRIVE_BRIDGE_REFRESH_TOKEN: '1//refresh'
    },
    fetchImpl: async (_url, init) => {
      seenGrantType = String(init?.body || '');
      return { ok: true, status: 200, json: async () => ({ access_token: 'bridge-access-token' }) };
    }
  });
  assert.equal(token, 'bridge-access-token');
  assert.match(seenGrantType, /grant_type=refresh_token/);

  const tmpEnc = path.join(os.tmpdir(), `tachos-bridge-test-${Date.now()}.tar.gz.enc`);
  fs.writeFileSync(tmpEnc, 'encrypted-bytes');
  try {
    const up = await uploadEncryptedBackup({
      filePath: tmpEnc,
      oauthCredentials: {
        clientId: 'cid.apps.googleusercontent.com',
        clientSecret: 'csec',
        refreshToken: '1//refresh'
      },
      retentionDays: 0,
      fetchImpl: async (url) => {
        if (String(url).includes('oauth2.googleapis.com/token')) {
          return { ok: true, status: 200, json: async () => ({ access_token: 'bridge-backup-token' }) };
        }
        return { ok: true, status: 200, json: async () => ({ id: 'backup-file-1', name: path.basename(tmpEnc) }) };
      }
    });
    assert.equal(up.ok, true);
    assert.equal(up.id, 'backup-file-1');
  } finally {
    fs.rmSync(tmpEnc, { force: true });
  }

  for (const unit of ['tachos-curator.service', 'tachos-kb.service', 'ai-sqlite-backup.service']) {
    const raw = fs.readFileSync(path.join(REPO_ROOT, 'deploy/vps/systemd', unit), 'utf8');
    assert.match(raw, /EnvironmentFile=-\/srv\/ai\/env\/flux-drive-bridge\.env/, `${unit} missing shared bridge env`);
  }
});

test('gdrive-sync ignores Office ~$ lock files and does not count rejected binaries against maxFiles budget', async () => {
  const { isAllowedTechnicalFile } = await import('../ingest/extractors.mjs');
  const { syncGoogleDrive } = await import('../ingest/gdrive-sync.mjs');

  assert.equal(
    isAllowedTechnicalFile({
      name: '~$sco Certified Support Technician Networking.docx',
      path: '02_Cisco_And_Networking/CCST/~$sco Certified Support Technician Networking.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      size: 162
    }).allowed,
    false
  );
  assert.equal(
    isAllowedTechnicalFile({
      name: '.~lock.lab-notes.odt#',
      path: '02_Cisco_And_Networking/.~lock.lab-notes.odt#',
      mimeType: 'text/plain',
      size: 80
    }).allowed,
    false
  );

  const rootId = '1SYcHAERNFvJ4YrAw6_h_BSR4nDl5dwbd';
  const summary = await syncGoogleDrive({
    folderIds: [rootId],
    maxFiles: 2,
    dryRun: true,
    env: { TACHOS_GDRIVE_ACCESS_TOKEN: 'mock-token' },
    fetchImpl: async (url) => {
      const u = String(url);
      if (u.includes(`/files/${rootId}?fields=`)) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ id: rootId, name: '02_Cisco_And_Networking', mimeType: 'application/vnd.google-apps.folder' })
        };
      }
      if (u.includes('/drive/v3/files?q=')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            files: [
              { id: 'img1', name: 'topology1.png', mimeType: 'image/png', size: '5000' },
              { id: 'img2', name: 'topology2.png', mimeType: 'image/png', size: '5000' },
              { id: 'pkt1', name: 'lab.pkt', mimeType: 'application/octet-stream', size: '5000' },
              { id: 'lock1', name: '~$cisco-temp.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', size: '162' },
              { id: 'doc1', name: 'ospf-areas.md', mimeType: 'text/markdown', size: '250', modifiedTime: '2027-01-01T10:00:00Z' },
              { id: 'doc2', name: 'bgp-communities.md', mimeType: 'text/markdown', size: '250', modifiedTime: '2027-01-01T10:00:00Z' }
            ]
          })
        };
      }
      if (u.includes('/files/doc1?alt=media')) {
        return { ok: true, status: 200, arrayBuffer: async () => Buffer.from('# OSPF Areas\nArea 0 is the backbone area in OSPF multi-area routing.') };
      }
      if (u.includes('/files/doc2?alt=media')) {
        return { ok: true, status: 200, arrayBuffer: async () => Buffer.from('# BGP Communities\nWell-known communities include NO_EXPORT and NO_ADVERTISE.') };
      }
      return { ok: false, status: 404, text: async () => 'not found' };
    }
  });

  assert.equal(summary.scanned, 6);
  assert.equal(summary.rejected, 4);
  assert.equal(summary.ingested, 2);
  assert.deepEqual(summary.errors, []);
});

