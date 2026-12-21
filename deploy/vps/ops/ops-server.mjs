// TACHOS / Codey.info — Option A AI VPS HTTPS Ops API & Remote MCP Server
// Listens on loopback only (127.0.0.1:3199) behind Caddy HTTPS at https://ai.tachos.co.uk/ops/*
//
// Exposes BOTH:
//   - REST JSON API:  /ops/v1/{ping,health,services,logs,deploy,restart,run-job,watchdog}
//   - Streamable MCP: /ops/mcp (JSON-RPC 2.0, MCP protocol 2025-03-26)
//
// All operational endpoints require Authorization: Bearer <TACHOS_OPS_TOKEN>
// checked in constant time (fail-closed if token is missing or < 24 characters).

import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ALLOWED_DEPLOY_TARGETS,
  ALLOWED_JOB_UNITS,
  ALLOWED_LOG_UNITS,
  ALLOWED_RESTART_UNITS,
  OpsValidationError,
  createOpsController
} from './ops-actions.mjs';

export const OPS_SERVER_INFO = Object.freeze({
  name: 'tachos-vps-ops',
  version: '1.0.0'
});

export const OPS_MCP_PROTOCOL_VERSION = '2025-03-26';
const MIN_TOKEN_LENGTH = 24;
const MAX_BODY_BYTES = 32 * 1024;

export const OPS_MCP_TOOLS = Object.freeze([
  {
    name: 'vps_health',
    description:
      'Check Option A AI VPS health: loopback HTTP probes for tachos-kb & codey-engine, git HEAD commits, disk/memory/load, core systemd unit states, and failed units.',
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    inputSchema: { type: 'object', additionalProperties: false, properties: {} }
  },
  {
    name: 'vps_services',
    description:
      'List active states of all allowlisted TACHOS, Codey, AI ops, and Caddy systemd units plus scheduled timer status.',
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    inputSchema: { type: 'object', additionalProperties: false, properties: {} }
  },
  {
    name: 'vps_logs',
    description:
      'Read recent redacted journald log lines (1-200) for a strictly allowlisted systemd unit on the Option A AI VPS.',
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['unit'],
      properties: {
        unit: {
          type: 'string',
          enum: [...ALLOWED_LOG_UNITS],
          description: 'Allowlisted systemd service or timer unit name.'
        },
        lines: {
          type: 'integer',
          minimum: 1,
          maximum: 200,
          description: 'Number of trailing log lines to return (default 50, max 200).'
        }
      }
    }
  },
  {
    name: 'vps_deploy',
    description:
      'Deploy latest main branch for tachos, codey, or all: git fetch + pull --ff-only, run npm test (aborts if tests fail), restart systemd service, and verify loopback health.',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['target'],
      properties: {
        target: {
          type: 'string',
          enum: [...ALLOWED_DEPLOY_TARGETS],
          description: 'Which stack to deploy: tachos, codey, or all.'
        }
      }
    }
  },
  {
    name: 'vps_restart_service',
    description:
      'Restart tachos-kb.service or codey-engine.service (or validate & reload caddy.service) and verify health.',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['unit'],
      properties: {
        unit: {
          type: 'string',
          enum: [...ALLOWED_RESTART_UNITS],
          description: 'Allowlisted long-running service unit to restart/reload.'
        }
      }
    }
  },
  {
    name: 'vps_run_job',
    description:
      'Trigger an allowlisted oneshot systemd job asynchronously (e.g. tachos-linkedin.service, tachos-news-wire.service, ai-sqlite-backup.service).',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['unit'],
      properties: {
        unit: {
          type: 'string',
          enum: [...ALLOWED_JOB_UNITS],
          description: 'Allowlisted oneshot systemd job unit name.'
        }
      }
    }
  },
  {
    name: 'vps_watchdog',
    description:
      'Run the VPS self-test watchdog script (HTTP probes, SQLite PRAGMA quick_check, disk usage, failed units, timer list).',
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    inputSchema: { type: 'object', additionalProperties: false, properties: {} }
  }
]);

export function verifyBearerToken(authHeader = '', expectedToken = '') {
  const secret = String(expectedToken || '').trim();
  if (secret.length < MIN_TOKEN_LENGTH) return false;
  const match = String(authHeader || '').match(/^Bearer\s+(.+)$/i);
  if (!match) return false;
  const provided = match[1].trim();
  if (!provided) return false;
  const expectedDigest = crypto.createHash('sha256').update(secret).digest();
  const providedDigest = crypto.createHash('sha256').update(provided).digest();
  return crypto.timingSafeEqual(expectedDigest, providedDigest);
}

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload, null, 2);
  res.writeHead(statusCode, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'x-robots-tag': 'noindex, nofollow',
    ...extraHeaders
  });
  res.end(body);
}

async function readJsonBody(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > MAX_BODY_BYTES) {
      const err = new Error('Request payload too large.');
      err.statusCode = 413;
      throw err;
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    const err = new Error('Invalid JSON payload.');
    err.statusCode = 400;
    throw err;
  }
}

function jsonRpcResult(id, result) {
  return { jsonrpc: '2.0', id, result };
}

function jsonRpcError(id, code, message) {
  return { jsonrpc: '2.0', id: id ?? null, error: { code, message } };
}

export function createOpsServer(options = {}) {
  const opsToken = String(options.opsToken ?? process.env.TACHOS_OPS_TOKEN ?? '').trim();
  const controller = options.controller || createOpsController(options.controllerOptions);
  const authWindowMs = options.authWindowMs ?? 5 * 60 * 1000;
  const maxAuthFailures = options.maxAuthFailures ?? 15;

  const authFailures = new Map();
  const mcpSessions = new Map();

  function getClientKey(req) {
    const xff = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    return xff || req.socket?.remoteAddress || 'unknown';
  }

  function isRateLimited(clientKey) {
    const entry = authFailures.get(clientKey);
    if (!entry) return false;
    if (Date.now() - entry.windowStart > authWindowMs) {
      authFailures.delete(clientKey);
      return false;
    }
    return entry.count >= maxAuthFailures;
  }

  function recordAuthFailure(clientKey) {
    const now = Date.now();
    const entry = authFailures.get(clientKey);
    if (!entry || now - entry.windowStart > authWindowMs) {
      authFailures.set(clientKey, { count: 1, windowStart: now });
      return;
    }
    entry.count += 1;
  }

  async function executeTool(name, args = {}) {
    if (!args || typeof args !== 'object' || Array.isArray(args)) {
      throw new OpsValidationError('Tool arguments must be a JSON object.', 400);
    }
    switch (name) {
      case 'vps_health':
        return controller.getHealth();
      case 'vps_services':
        return controller.listServices();
      case 'vps_logs':
        return controller.readLogs({ unit: args.unit, lines: args.lines });
      case 'vps_deploy':
        return controller.deploy({ target: args.target });
      case 'vps_restart_service':
        return controller.restartService({ unit: args.unit });
      case 'vps_run_job':
        return controller.runJob({ unit: args.unit });
      case 'vps_watchdog':
        return controller.runWatchdog();
      default:
        throw new OpsValidationError(`Unknown tool: ${name}`, 404);
    }
  }

  async function processMcpRpc(msg, sessionId) {
    if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
      return { response: jsonRpcError(msg?.id ?? null, -32600, 'Invalid JSON-RPC 2.0 request.') };
    }
    const { id, method, params = {} } = msg;
    const isNotification = id === undefined || id === null;

    if (method === 'initialize') {
      const nextSessionId = sessionId || crypto.randomUUID();
      mcpSessions.set(nextSessionId, { createdAt: Date.now(), lastSeen: Date.now() });
      return {
        sessionId: nextSessionId,
        response: jsonRpcResult(id, {
          protocolVersion: OPS_MCP_PROTOCOL_VERSION,
          capabilities: { tools: { listChanged: false } },
          serverInfo: OPS_SERVER_INFO,
          instructions:
            'Allowlisted Option A AI VPS operations server for TACHOS LTD and Codey.info. All actions are strictly scoped; no arbitrary shell execution or env secret reads.'
        })
      };
    }

    if (method === 'notifications/initialized') {
      return { response: null };
    }

    if (method === 'ping') {
      return { response: isNotification ? null : jsonRpcResult(id, {}) };
    }

    if (method === 'tools/list') {
      return { response: isNotification ? null : jsonRpcResult(id, { tools: OPS_MCP_TOOLS }) };
    }

    if (method === 'tools/call') {
      const toolName = String(params?.name || '').trim();
      const toolArgs = params?.arguments ?? {};
      try {
        const result = await executeTool(toolName, toolArgs);
        return {
          response: isNotification
            ? null
            : jsonRpcResult(id, {
                content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
                structuredContent: result,
                isError: result?.ok === false
              })
        };
      } catch (err) {
        const isValidation = err instanceof OpsValidationError;
        return {
          response: isNotification
            ? null
            : jsonRpcResult(id, {
                content: [{ type: 'text', text: JSON.stringify({ ok: false, error: err.message }) }],
                isError: true,
                ...(isValidation ? {} : {})
              })
        };
      }
    }

    return {
      response: isNotification ? null : jsonRpcError(id, -32601, `Method not found: ${method}`)
    };
  }

  async function handleMcpRequest(req, res) {
    const incomingSessionId = String(req.headers['mcp-session-id'] || '').trim();
    if (incomingSessionId && mcpSessions.has(incomingSessionId)) {
      mcpSessions.get(incomingSessionId).lastSeen = Date.now();
    }

    if (req.method === 'GET') {
      return sendJson(
        res,
        200,
        {
          protocol: 'mcp',
          transport: 'streamable-http',
          protocolVersion: OPS_MCP_PROTOCOL_VERSION,
          serverInfo: OPS_SERVER_INFO,
          tools: OPS_MCP_TOOLS.map((t) => t.name)
        },
        incomingSessionId ? { 'mcp-session-id': incomingSessionId } : {}
      );
    }

    if (req.method === 'DELETE') {
      const existed = incomingSessionId ? mcpSessions.delete(incomingSessionId) : false;
      return sendJson(res, 200, { ok: true, terminated: true, existed });
    }

    if (req.method !== 'POST') {
      return sendJson(res, 405, { error: 'method_not_allowed' }, { allow: 'GET, POST, DELETE' });
    }

    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      return sendJson(res, err.statusCode || 400, jsonRpcError(null, -32700, err.message));
    }

    if (Array.isArray(body)) {
      if (body.length === 0) {
        return sendJson(res, 400, jsonRpcError(null, -32600, 'Empty JSON-RPC batch.'));
      }
      const responses = [];
      let assignedSessionId = incomingSessionId;
      for (const item of body) {
        const outcome = await processMcpRpc(item, assignedSessionId);
        if (outcome.sessionId) assignedSessionId = outcome.sessionId;
        if (outcome.response) responses.push(outcome.response);
      }
      const extraHeaders = assignedSessionId ? { 'mcp-session-id': assignedSessionId } : {};
      if (responses.length === 0) {
        res.writeHead(202, { 'cache-control': 'no-store', ...extraHeaders });
        return res.end();
      }
      return sendJson(res, 200, responses, extraHeaders);
    }

    const outcome = await processMcpRpc(body, incomingSessionId);
    const assignedSessionId = outcome.sessionId || incomingSessionId;
    const extraHeaders = assignedSessionId ? { 'mcp-session-id': assignedSessionId } : {};
    if (!outcome.response) {
      res.writeHead(202, { 'cache-control': 'no-store', ...extraHeaders });
      return res.end();
    }
    return sendJson(res, 200, outcome.response, extraHeaders);
  }

  async function requestHandler(req, res) {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const pathname = url.pathname.replace(/\/+$/, '') || '/';

    // Unauthenticated liveness ping (no sensitive data)
    if (req.method === 'GET' && (pathname === '/ops/v1/ping' || pathname === '/v1/ping')) {
      return sendJson(res, 200, {
        ok: true,
        service: OPS_SERVER_INFO.name,
        version: OPS_SERVER_INFO.version,
        configured: opsToken.length >= MIN_TOKEN_LENGTH
      });
    }

    // Fail-closed if token is not configured
    if (opsToken.length < MIN_TOKEN_LENGTH) {
      return sendJson(res, 503, {
        ok: false,
        error: 'ops_not_configured',
        message: 'TACHOS_OPS_TOKEN must be configured (minimum 24 characters) in /srv/ai/env/ai-ops.env.'
      });
    }

    const clientKey = getClientKey(req);
    if (isRateLimited(clientKey)) {
      return sendJson(res, 429, {
        ok: false,
        error: 'rate_limited',
        message: 'Too many failed authentication attempts. Try again later.'
      });
    }

    if (!verifyBearerToken(req.headers.authorization, opsToken)) {
      recordAuthFailure(clientKey);
      return sendJson(res, 401, {
        ok: false,
        error: 'unauthorized',
        message: 'Valid Authorization: Bearer <TACHOS_OPS_TOKEN> header required.'
      });
    }

    try {
      if (pathname === '/ops/mcp' || pathname === '/mcp') {
        return await handleMcpRequest(req, res);
      }

      if (req.method === 'GET' && (pathname === '/ops/v1/health' || pathname === '/v1/health')) {
        const data = await controller.getHealth();
        return sendJson(res, 200, data);
      }

      if (req.method === 'GET' && (pathname === '/ops/v1/services' || pathname === '/v1/services')) {
        const data = await controller.listServices();
        return sendJson(res, 200, data);
      }

      if (req.method === 'GET' && (pathname === '/ops/v1/logs' || pathname === '/v1/logs')) {
        const unit = url.searchParams.get('unit') || '';
        const lines = url.searchParams.get('lines') || '50';
        const data = await controller.readLogs({ unit, lines: Number(lines) });
        return sendJson(res, 200, data);
      }

      if (req.method === 'POST' && (pathname === '/ops/v1/deploy' || pathname === '/v1/deploy')) {
        const body = await readJsonBody(req);
        const data = await controller.deploy({ target: body.target });
        return sendJson(res, data.ok ? 200 : 500, data);
      }

      if (req.method === 'POST' && (pathname === '/ops/v1/restart' || pathname === '/v1/restart')) {
        const body = await readJsonBody(req);
        const data = await controller.restartService({ unit: body.unit });
        return sendJson(res, data.ok ? 200 : 500, data);
      }

      if (req.method === 'POST' && (pathname === '/ops/v1/run-job' || pathname === '/v1/run-job')) {
        const body = await readJsonBody(req);
        const data = await controller.runJob({ unit: body.unit });
        return sendJson(res, data.ok ? 200 : 500, data);
      }

      if (req.method === 'POST' && (pathname === '/ops/v1/watchdog' || pathname === '/v1/watchdog')) {
        const data = await controller.runWatchdog();
        return sendJson(res, data.ok ? 200 : 500, data);
      }

      return sendJson(res, 404, {
        ok: false,
        error: 'not_found',
        endpoints: [
          'GET /ops/v1/ping',
          'GET /ops/v1/health',
          'GET /ops/v1/services',
          'GET /ops/v1/logs?unit=<allowlisted>&lines=50',
          'POST /ops/v1/deploy',
          'POST /ops/v1/restart',
          'POST /ops/v1/run-job',
          'POST /ops/v1/watchdog',
          'POST /ops/mcp'
        ]
      });
    } catch (err) {
      const statusCode = err instanceof OpsValidationError ? err.statusCode : err.statusCode || 500;
      return sendJson(res, statusCode, {
        ok: false,
        error: err.name || 'ops_error',
        message: err.message || 'Internal ops error'
      });
    }
  }

  return http.createServer((req, res) => {
    requestHandler(req, res).catch((err) => {
      if (!res.headersSent) {
        sendJson(res, 500, { ok: false, error: 'internal_error', message: err?.message || 'Unexpected error' });
      }
    });
  });
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  const host = String(process.env.OPS_HOST || '127.0.0.1').trim();
  const port = Number(process.env.OPS_PORT || 3199);
  const server = createOpsServer();
  server.listen(port, host, () => {
    console.log(`[ai-ops] Listening on http://${host}:${port} (behind Caddy HTTPS /ops/*)`);
  });
}
