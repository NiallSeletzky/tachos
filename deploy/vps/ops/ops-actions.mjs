// TACHOS / Codey.info — Option A AI VPS Allowlisted Operations Controller
// Zero-dependency Node 22 ESM module.
//
// Security invariants:
// 1. NEVER invoke a shell (/bin/sh, bash -c, exec). Always use execFile with fixed binaries & argv arrays.
// 2. Strictly validate every target/unit against explicit frozen allowlists.
// 3. NEVER read /srv/ai/env/* or expose environment secrets; always redact secret patterns in output.
// 4. Enforce an in-process deploy lock so concurrent git pulls / test runs cannot collide.

import { execFile } from 'node:child_process';
import os from 'node:os';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export const ALLOWED_DEPLOY_TARGETS = Object.freeze(['tachos', 'codey', 'orchestrator', 'all']);

export const ALLOWED_RESTART_UNITS = Object.freeze([
  'tachos-kb.service',
  'codey-engine.service',
  'orchestrator.service',
  'caddy.service'
]);

export const ALLOWED_JOB_UNITS = Object.freeze([
  'tachos-linkedin.service',
  'tachos-news-wire.service',
  'tachos-specialists-answer.service',
  'tachos-specialists-dev.service',
  'tachos-cross-reply.service',
  'tachos-weekly-digest.service',
  'tachos-curator.service',
  'orchestrator-drive-sync.service',
  'orchestrator-autonomy.service',
  'ai-sqlite-backup.service',
  'ai-watchdog.service'
]);

export const ALLOWED_LOG_UNITS = Object.freeze([
  'tachos-kb.service',
  'tachos-linkedin.service',
  'tachos-linkedin.timer',
  'tachos-news-wire.service',
  'tachos-news-wire.timer',
  'tachos-specialists-answer.service',
  'tachos-specialists-answer.timer',
  'tachos-specialists-dev.service',
  'tachos-specialists-dev.timer',
  'tachos-cross-reply.service',
  'tachos-cross-reply.timer',
  'tachos-weekly-digest.service',
  'tachos-weekly-digest.timer',
  'tachos-curator.service',
  'tachos-curator.timer',
  'codey-engine.service',
  'codey-phpbb-fleet.service',
  'codey-phpbb-fleet.timer',
  'codey-visitors.service',
  'codey-visitors.timer',
  'codey-tavern-tick.service',
  'codey-tavern-tick.timer',
  'codey-drive-vault.service',
  'codey-drive-vault.timer',
  'orchestrator.service',
  'orchestrator-drive-sync.service',
  'orchestrator-drive-sync.timer',
  'orchestrator-autonomy.service',
  'orchestrator-autonomy.timer',
  'ai-ops.service',
  'ai-sqlite-backup.service',
  'ai-sqlite-backup.timer',
  'ai-watchdog.service',
  'ai-watchdog.timer',
  'caddy.service'
]);

export const CORE_SERVICES = Object.freeze([
  'caddy.service',
  'tachos-kb.service',
  'codey-engine.service',
  'orchestrator.service',
  'ai-ops.service'
]);

const DEPLOY_TARGET_SET = new Set(ALLOWED_DEPLOY_TARGETS);
const RESTART_UNIT_SET = new Set(ALLOWED_RESTART_UNITS);
const JOB_UNIT_SET = new Set(ALLOWED_JOB_UNITS);
const LOG_UNIT_SET = new Set(ALLOWED_LOG_UNITS);

const DEFAULT_REPO_CONFIG = Object.freeze({
  tachos: {
    id: 'tachos',
    repoDir: '/srv/ai/repos/tachos',
    testDir: '/srv/ai/repos/tachos/kb',
    serviceUnit: 'tachos-kb.service',
    healthUrl: 'http://127.0.0.1:3100/kb/api/v1/status'
  },
  codey: {
    id: 'codey',
    repoDir: '/srv/ai/repos/codey.info',
    testDir: '/srv/ai/repos/codey.info/engine',
    serviceUnit: 'codey-engine.service',
    healthUrl: 'http://127.0.0.1:4180/engine/api/v1/status'
  },
  orchestrator: {
    id: 'orchestrator',
    repoDir: '/srv/ai/repos/orchestrator',
    testDir: '/srv/ai/repos/orchestrator',
    serviceUnit: 'orchestrator.service',
    healthUrl: 'http://127.0.0.1:3200/api/v1/ping'
  }
});

export function redactSecrets(input = '') {
  let text = String(input ?? '');
  const patterns = [
    [/(Authorization\s*:\s*Bearer\s+)[^\s"'`]+/gi, '$1[REDACTED]'],
    [/(\bBearer\s+)[A-Za-z0-9._~+/-]{12,}=*/g, '$1[REDACTED]'],
    [/\b(sk-ant-[A-Za-z0-9_-]{12,}|sk-[A-Za-z0-9_-]{16,}|xai-[A-Za-z0-9_-]{12,}|AIza[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g, '[REDACTED_KEY]'],
    [/(\b[A-Z0-9_]*(?:TOKEN|SECRET|PASSWORD|API_KEY|PASSWD)[A-Z0-9_]*\s*=\s*)[^\s"'`]+/g, '$1[REDACTED]']
  ];
  for (const [re, replacement] of patterns) {
    text = text.replace(re, replacement);
  }
  return text;
}

function truncateTail(text = '', maxChars = 12000) {
  const clean = redactSecrets(text);
  if (clean.length <= maxChars) return clean;
  return `...[truncated ${clean.length - maxChars} chars]...\n` + clean.slice(-maxChars);
}

async function defaultRunCmd(bin, args, { timeoutMs = 120000, cwd } = {}) {
  try {
    const { stdout, stderr } = await execFileAsync(bin, args, {
      cwd,
      timeout: timeoutMs,
      maxBuffer: 2 * 1024 * 1024,
      env: {
        PATH: process.env.PATH || '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin',
        HOME: process.env.HOME || '/home/aiops',
        LANG: 'C.UTF-8'
      }
    });
    return {
      ok: true,
      code: 0,
      stdout: String(stdout || ''),
      stderr: String(stderr || '')
    };
  } catch (err) {
    return {
      ok: false,
      code: typeof err.code === 'number' ? err.code : 1,
      stdout: String(err.stdout || ''),
      stderr: String(err.stderr || err.message || 'Command failed')
    };
  }
}

export class OpsValidationError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = 'OpsValidationError';
    this.statusCode = statusCode;
  }
}

export function resolveHostRole(configuredRole = 'auto', services = {}) {
  const clean = String(configuredRole || 'auto').trim().toLowerCase();
  if (clean === 'flux' || clean === 'spark' || clean === 'all') return clean;
  const orchActive = services['orchestrator.service'] === 'active';
  const tachosActive = services['tachos-kb.service'] === 'active';
  const codeyActive = services['codey-engine.service'] === 'active';
  if (orchActive && !tachosActive) return 'flux';
  if ((tachosActive || codeyActive) && !orchActive) return 'spark';
  return 'all';
}

export function createOpsController(options = {}) {
  const runCmd = options.runCmd || defaultRunCmd;
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const repos = options.repos || DEFAULT_REPO_CONFIG;
  const watchdogScript = options.watchdogScript || '/srv/ai/scripts/watchdog.sh';
  const caddyfilePath = options.caddyfilePath || '/etc/caddy/Caddyfile';
  const configuredHostRole = options.hostRole ?? process.env.OPS_HOST_ROLE ?? 'auto';
  const sleepMs = Number.isFinite(options.sleepMs) ? options.sleepMs : 1500;

  let deployLock = null;

  async function sleep(ms) {
    if (ms <= 0) return;
    await new Promise((resolve) => setTimeout(resolve, ms));
  }

  async function probeHttpJson(url, timeoutMs = 8000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchImpl(url, { signal: controller.signal });
      const text = await res.text();
      let parsed = null;
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = null;
      }
      const healthy =
        res.ok &&
        (parsed?.ok === true || parsed?.status === 'ok');
      return {
        url,
        httpStatus: res.status,
        healthy,
        service: parsed?.service || null,
        status: parsed?.status || (res.ok ? 'ok' : 'error')
      };
    } catch (err) {
      return {
        url,
        httpStatus: 0,
        healthy: false,
        error: redactSecrets(err?.message || 'probe failed')
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async function getRepoInfo(repoCfg) {
    const res = await runCmd('/usr/bin/git', [
      '-C',
      repoCfg.repoDir,
      'log',
      '-n',
      '1',
      '--format=%H|%h|%cI|%s'
    ], { timeoutMs: 10000 });

    const branchRes = await runCmd('/usr/bin/git', [
      '-C',
      repoCfg.repoDir,
      'rev-parse',
      '--abbrev-ref',
      'HEAD'
    ], { timeoutMs: 10000 });

    if (!res.ok) {
      return {
        id: repoCfg.id,
        ok: false,
        error: redactSecrets(res.stderr.trim() || 'git status unavailable')
      };
    }
    const [sha = '', shortSha = '', committedAt = '', ...subjectParts] = res.stdout.trim().split('|');
    return {
      id: repoCfg.id,
      ok: true,
      branch: branchRes.ok ? branchRes.stdout.trim() : 'unknown',
      sha,
      shortSha,
      committedAt,
      subject: redactSecrets(subjectParts.join('|'))
    };
  }

  async function getDiskUsage() {
    const res = await runCmd('/usr/bin/df', ['-P', '-B1G', '/'], { timeoutMs: 5000 });
    if (!res.ok) {
      return { ok: false, error: redactSecrets(res.stderr.trim()) };
    }
    const lines = res.stdout.trim().split('\n');
    const parts = (lines[1] || '').trim().split(/\s+/);
    return {
      ok: true,
      totalGb: Number(parts[1]) || null,
      usedGb: Number(parts[2]) || null,
      availGb: Number(parts[3]) || null,
      usedPercent: parts[4] ? Number(String(parts[4]).replace('%', '')) : null
    };
  }

  async function getUnitState(unit) {
    const res = await runCmd('/usr/bin/systemctl', ['is-active', unit], { timeoutMs: 5000 });
    return (res.stdout || res.stderr || 'unknown').trim().split('\n')[0] || 'unknown';
  }

  async function getHealth() {
    const [tachosProbe, codeyProbe, orchProbe, tachosGit, codeyGit, orchGit, disk, failedRes, coreStates] =
      await Promise.all([
        probeHttpJson(repos.tachos.healthUrl),
        probeHttpJson(repos.codey.healthUrl),
        repos.orchestrator ? probeHttpJson(repos.orchestrator.healthUrl) : Promise.resolve(null),
        getRepoInfo(repos.tachos),
        getRepoInfo(repos.codey),
        repos.orchestrator ? getRepoInfo(repos.orchestrator) : Promise.resolve(null),
        getDiskUsage(),
        runCmd(
          '/usr/bin/systemctl',
          ['list-units', '--failed', '--no-legend', '--plain', 'tachos-*', 'codey-*', 'orchestrator-*', 'ai-*'],
          { timeoutMs: 8000 }
        ),
        Promise.all(
          CORE_SERVICES.map(async (unit) => [unit, await getUnitState(unit)])
        )
      ]);

    const failedUnits = failedRes.stdout
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    const services = Object.fromEntries(coreStates);
    const hostRole = resolveHostRole(configuredHostRole, services);
    const diskOk = disk.usedPercent === null || disk.usedPercent < 90;
    const codeyActiveHere =
      services['codey-engine.service'] === 'active' || services['codey-engine.service'] === 'activating';
    const endpointsHealthy =
      hostRole === 'flux'
        ? Boolean(orchProbe?.healthy) && (!codeyActiveHere || codeyProbe.healthy)
        : hostRole === 'spark'
          ? tachosProbe.healthy && (!codeyActiveHere || codeyProbe.healthy)
          : tachosProbe.healthy && codeyProbe.healthy && (!orchProbe || orchProbe.healthy);

    const overallOk = endpointsHealthy && failedUnits.length === 0 && diskOk;

    const endpoints = {
      tachos: tachosProbe,
      codey: codeyProbe,
      ...(orchProbe ? { orchestrator: orchProbe } : {})
    };
    const repoMap = {
      tachos: tachosGit,
      codey: codeyGit,
      ...(orchGit ? { orchestrator: orchGit } : {})
    };

    return {
      ok: overallOk,
      hostRole,
      checkedAt: new Date().toISOString(),
      host: {
        hostname: os.hostname(),
        uptimeSeconds: Math.floor(os.uptime()),
        loadAvg: os.loadavg().map((n) => Number(n.toFixed(2))),
        memoryMb: {
          total: Math.round(os.totalmem() / (1024 * 1024)),
          free: Math.round(os.freemem() / (1024 * 1024))
        },
        disk
      },
      services,
      endpoints,
      repos: repoMap,
      failedUnits,
      deployInProgress: deployLock ? { target: deployLock.target, startedAt: deployLock.startedAt } : null
    };
  }

  async function listServices() {
    const [unitStates, timersRes] = await Promise.all([
      Promise.all(
        ALLOWED_LOG_UNITS.map(async (unit) => ({
          unit,
          active: await getUnitState(unit)
        }))
      ),
      runCmd(
        '/usr/bin/systemctl',
        ['list-timers', '--all', '--no-pager', '--no-legend', 'tachos-*', 'codey-*', 'orchestrator-*', 'ai-*'],
        { timeoutMs: 8000 }
      )
    ]);

    const timers = timersRes.stdout
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    return {
      ok: true,
      checkedAt: new Date().toISOString(),
      units: unitStates,
      timers
    };
  }

  async function readLogs({ unit, lines = 50 } = {}) {
    const cleanUnit = String(unit || '').trim();
    if (!LOG_UNIT_SET.has(cleanUnit)) {
      throw new OpsValidationError(
        `Unit "${cleanUnit}" is not in the allowlist. Allowed units: ${ALLOWED_LOG_UNITS.join(', ')}`,
        400
      );
    }
    const clampedLines = Math.max(1, Math.min(200, Math.floor(Number(lines) || 50)));
    const res = await runCmd(
      '/usr/bin/journalctl',
      ['-u', cleanUnit, '-n', String(clampedLines), '--no-pager', '-o', 'short-iso'],
      { timeoutMs: 15000 }
    );

    return {
      ok: res.ok,
      unit: cleanUnit,
      linesRequested: clampedLines,
      exitCode: res.code,
      output: truncateTail(res.stdout || res.stderr, 16000)
    };
  }

  async function deploySingleRepo(repoCfg) {
    const steps = [];

    const fetchRes = await runCmd(
      '/usr/bin/git',
      ['-C', repoCfg.repoDir, 'fetch', '--prune', 'origin', 'main'],
      { timeoutMs: 30000 }
    );
    steps.push({
      step: 'git_fetch',
      ok: fetchRes.ok,
      output: truncateTail(fetchRes.stdout || fetchRes.stderr, 2000)
    });
    if (!fetchRes.ok) {
      return { id: repoCfg.id, ok: false, failedAt: 'git_fetch', steps };
    }

    const pullRes = await runCmd(
      '/usr/bin/git',
      ['-C', repoCfg.repoDir, 'pull', '--ff-only', 'origin', 'main'],
      { timeoutMs: 30000 }
    );
    steps.push({
      step: 'git_pull',
      ok: pullRes.ok,
      output: truncateTail(pullRes.stdout || pullRes.stderr, 2000)
    });
    if (!pullRes.ok) {
      return { id: repoCfg.id, ok: false, failedAt: 'git_pull', steps };
    }

    const testRes = await runCmd(
      '/usr/bin/npm',
      ['--prefix', repoCfg.testDir, 'test'],
      { timeoutMs: 120000 }
    );
    steps.push({
      step: 'npm_test',
      ok: testRes.ok,
      output: truncateTail(testRes.stdout + (testRes.stderr ? `\n${testRes.stderr}` : ''), 6000)
    });
    if (!testRes.ok) {
      return {
        id: repoCfg.id,
        ok: false,
        failedAt: 'npm_test',
        message: 'Unit tests failed; service restart aborted for safety.',
        steps
      };
    }

    const restartRes = await runCmd(
      '/usr/bin/sudo',
      ['-n', '/usr/bin/systemctl', 'restart', repoCfg.serviceUnit],
      { timeoutMs: 30000 }
    );
    steps.push({
      step: 'systemctl_restart',
      ok: restartRes.ok,
      output: truncateTail(restartRes.stdout || restartRes.stderr, 2000)
    });
    if (!restartRes.ok) {
      return { id: repoCfg.id, ok: false, failedAt: 'systemctl_restart', steps };
    }

    await sleep(sleepMs);
    const health = await probeHttpJson(repoCfg.healthUrl, 10000);
    const repo = await getRepoInfo(repoCfg);
    steps.push({ step: 'health_check', ok: health.healthy, health });

    return {
      id: repoCfg.id,
      ok: health.healthy,
      failedAt: health.healthy ? null : 'health_check',
      repo,
      health,
      steps
    };
  }

  async function deploy({ target = 'tachos' } = {}) {
    const cleanTarget = String(target || '').trim().toLowerCase();
    if (!DEPLOY_TARGET_SET.has(cleanTarget)) {
      throw new OpsValidationError(
        `Invalid deploy target "${cleanTarget}". Allowed: ${ALLOWED_DEPLOY_TARGETS.join(', ')}`,
        400
      );
    }
    if (deployLock) {
      throw new OpsValidationError(
        `A deploy for "${deployLock.target}" is already running (started ${deployLock.startedAt}).`,
        409
      );
    }

    deployLock = { target: cleanTarget, startedAt: new Date().toISOString() };
    try {
      const targets = cleanTarget === 'all' ? ['tachos', 'codey'] : [cleanTarget];
      const results = [];
      for (const t of targets) {
        const outcome = await deploySingleRepo(repos[t]);
        results.push(outcome);
        if (!outcome.ok) break;
      }
      return {
        ok: results.every((r) => r.ok),
        target: cleanTarget,
        completedAt: new Date().toISOString(),
        results
      };
    } finally {
      deployLock = null;
    }
  }

  async function restartService({ unit } = {}) {
    const cleanUnit = String(unit || '').trim();
    if (!RESTART_UNIT_SET.has(cleanUnit)) {
      throw new OpsValidationError(
        `Unit "${cleanUnit}" cannot be restarted via ops API. Allowed: ${ALLOWED_RESTART_UNITS.join(', ')}`,
        400
      );
    }

    if (cleanUnit === 'caddy.service') {
      const validateRes = await runCmd(
        '/usr/bin/caddy',
        ['validate', '--config', caddyfilePath],
        { timeoutMs: 10000 }
      );
      if (!validateRes.ok) {
        return {
          ok: false,
          unit: cleanUnit,
          failedAt: 'caddy_validate',
          output: truncateTail(validateRes.stdout || validateRes.stderr, 4000)
        };
      }
      const reloadRes = await runCmd(
        '/usr/bin/sudo',
        ['-n', '/usr/bin/systemctl', 'reload', 'caddy.service'],
        { timeoutMs: 20000 }
      );
      return {
        ok: reloadRes.ok,
        unit: cleanUnit,
        action: 'reload',
        active: await getUnitState(cleanUnit),
        output: truncateTail(reloadRes.stdout || reloadRes.stderr, 2000)
      };
    }

    const restartRes = await runCmd(
      '/usr/bin/sudo',
      ['-n', '/usr/bin/systemctl', 'restart', cleanUnit],
      { timeoutMs: 30000 }
    );
    if (!restartRes.ok) {
      return {
        ok: false,
        unit: cleanUnit,
        action: 'restart',
        output: truncateTail(restartRes.stdout || restartRes.stderr, 2000)
      };
    }

    await sleep(sleepMs);
    const probeUrl =
      cleanUnit === 'tachos-kb.service'
        ? repos.tachos.healthUrl
        : cleanUnit === 'codey-engine.service'
          ? repos.codey.healthUrl
          : cleanUnit === 'orchestrator.service'
            ? repos.orchestrator.healthUrl
            : null;
    const health = probeUrl ? await probeHttpJson(probeUrl, 10000) : null;

    return {
      ok: health ? health.healthy : true,
      unit: cleanUnit,
      action: 'restart',
      active: await getUnitState(cleanUnit),
      health
    };
  }

  async function runJob({ unit } = {}) {
    const cleanUnit = String(unit || '').trim();
    if (!JOB_UNIT_SET.has(cleanUnit)) {
      throw new OpsValidationError(
        `Job "${cleanUnit}" is not in the allowlist. Allowed jobs: ${ALLOWED_JOB_UNITS.join(', ')}`,
        400
      );
    }
    const res = await runCmd(
      '/usr/bin/sudo',
      ['-n', '/usr/bin/systemctl', 'start', '--no-block', cleanUnit],
      { timeoutMs: 15000 }
    );
    return {
      ok: res.ok,
      unit: cleanUnit,
      queued: res.ok,
      note: res.ok
        ? `Triggered ${cleanUnit} asynchronously. Check vps_logs for execution output.`
        : 'Failed to trigger unit.',
      output: truncateTail(res.stdout || res.stderr, 2000)
    };
  }

  async function runWatchdog() {
    const res = await runCmd(watchdogScript, ['--self-test'], { timeoutMs: 60000 });
    return {
      ok: res.ok,
      exitCode: res.code,
      checkedAt: new Date().toISOString(),
      output: truncateTail(res.stdout + (res.stderr ? `\n${res.stderr}` : ''), 12000)
    };
  }

  return {
    getHealth,
    listServices,
    readLogs,
    deploy,
    restartService,
    runJob,
    runWatchdog
  };
}
