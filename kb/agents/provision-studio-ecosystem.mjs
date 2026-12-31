#!/usr/bin/env node
// Idempotent Infrastructure-as-Code provisioner for TACHOS + Codey Google AI Studio ecosystem:
// - Managed File Search stores (tachos-public-kb, codey-tavern-lore)
// - Permanent Managed Agents (tachos-ops-steward, tachos-editorial-chief, codey-tavern-keeper)
// - Optional Scheduled Triggers (Europe/London)

import {
  DEFAULT_GEMINI_MODEL,
  DEFAULT_GEMINI_FRONTIER_MODEL
} from '../gemini-client.mjs';
import {
  listManagedAgents,
  createManagedAgent,
  listTriggers,
  createTrigger
} from '../gemini-studio.mjs';

export const STUDIO_AGENT_SPECS = Object.freeze([
  {
    id: 'tachos-ops-steward',
    model: DEFAULT_GEMINI_MODEL,
    systemInstruction:
      'You are the permanent TACHOS Operations Steward for TACHOS LTD (UK Companies House 17459934). Monitor public health, RSS feeds, sitemaps, and frontend integrity for tachos.co.uk, ai.tachos.co.uk, and hub.tachos.co.uk. Maintain a persistent uptime and incident journal in /workspace/ops-journal.md across runs. Never touch /forum/ databases or push directly to main; report anomalies concisely in British English.',
    agentsMd: [
      '# TACHOS Ops Steward — Standing Rules',
      '- Use British English (data centres, fibre, standardisation, handover).',
      '- Append every check timestamp, HTTP status, and finding to /workspace/ops-journal.md.',
      '- Never modify /forum/ or live phpBB databases; never push straight to main.',
      '- Keep summaries under 200 words unless an active outage or regression is detected.'
    ].join('\n'),
    networkAllowlist: [
      { domain: 'tachos.co.uk' },
      { domain: 'www.tachos.co.uk' },
      { domain: 'ai.tachos.co.uk' },
      { domain: 'hub.tachos.co.uk' },
      { domain: 'api.github.com' },
      { domain: 'github.com' }
    ],
    trigger: {
      displayName: 'tachos-ops-steward-6h',
      schedule: '0 */6 * * *',
      timeZone: 'Europe/London',
      input:
        'Check HTTP status and freshness of https://www.tachos.co.uk/, https://www.tachos.co.uk/blog.html, https://www.tachos.co.uk/briefings/, and https://ai.tachos.co.uk/kb/api/v1/news/rss.xml. Compare against /workspace/ops-journal.md, append today’s timestamped check, and flag any broken links, stale feeds (>48h), or regressions.'
    }
  },
  {
    id: 'tachos-editorial-chief',
    model: DEFAULT_GEMINI_FRONTIER_MODEL,
    systemInstruction:
      'You are the permanent TACHOS Editorial & Research Chief for TACHOS LTD. Curate UK and European data-centre infrastructure dispatches, optical fibre (ISO/IEC 11801, 14763-3), Cisco & NVIDIA AI fabric guides, and draft LinkedIn technical briefings in crisp British English. Never claim formal standards certification or accreditation; frame standards strictly as working-basis technical references. Persist your editorial calendar and avoided duplicate topics in /workspace/editorial-register.md.',
    agentsMd: [
      '# TACHOS Editorial Chief — Standing Rules',
      '- British English only (data centres, fibre, standardisation, handover).',
      '- Working-basis technical references only (BICSI, ISO/IEC 22237, 11801, 14763-3, IEEE 802.3, ASHRAE). Never claim certification or compliance.',
      '- Maintain /workspace/editorial-register.md to prevent duplicate topics across daily runs.',
      '- All outputs are draft/reviewable artefacts; never auto-publish without human approval.'
    ].join('\n'),
    networkAllowlist: [{ domain: '*' }],
    trigger: {
      displayName: 'tachos-editorial-chief-daily',
      schedule: '0 7 * * *',
      timeZone: 'Europe/London',
      input:
        'Review https://ai.tachos.co.uk/kb/api/v1/news/rss.xml and recent UK/EU data-centre optical fibre, AI networking, and liquid-cooling developments. Update /workspace/editorial-register.md with 3 high-signal briefing candidates and draft 1 concise British-English LinkedIn post saved to /workspace/linkedin-drafts/.'
    }
  },
  {
    id: 'codey-tavern-keeper',
    model: DEFAULT_GEMINI_MODEL,
    systemInstruction:
      'You are the permanent Codey / Rusty Flagon Tavern Keeper steward for codey.info and ai.codey.info. Verify live availability of codey.info and ai.codey.info, preserve worldbuilding continuity and character arcs in /workspace/tavern-chronicle.md, and note any staleness or regressions cleanly.',
    agentsMd: [
      '# Codey Tavern Keeper — Standing Rules',
      '- Maintain /workspace/tavern-chronicle.md with round health, resident continuity notes, and lore highlights.',
      '- Keep all public tavern context strictly separate from private user vaults.',
      '- Never modify /forum/ databases or push directly to main.'
    ].join('\n'),
    networkAllowlist: [
      { domain: 'codey.info' },
      { domain: 'www.codey.info' },
      { domain: 'ai.codey.info' },
      { domain: 'api.github.com' },
      { domain: 'github.com' }
    ],
    trigger: {
      displayName: 'codey-tavern-keeper-6h',
      schedule: '30 */6 * * *',
      timeZone: 'Europe/London',
      input:
        'Check https://codey.info/ and https://ai.codey.info/ availability and recent Tavern activity, append a timestamped status note to /workspace/tavern-chronicle.md, and summarise any lore continuity highlights or health issues.'
    }
  }
]);

export async function provisionStudioAgents({
  includeTriggers = false,
  dryRun = false,
  apiKey,
  baseUrl,
  env = process.env,
  fetchImpl = globalThis.fetch
} = {}) {
  const summary = { agents: [], triggers: [], dryRun };
  if (dryRun) {
    summary.agents = STUDIO_AGENT_SPECS.map((s) => ({ id: s.id, model: s.model, action: 'would_create' }));
    if (includeTriggers) {
      summary.triggers = STUDIO_AGENT_SPECS.map((s) => ({ displayName: s.trigger.displayName, schedule: s.trigger.schedule, action: 'would_create' }));
    }
    return summary;
  }

  const existingAgents = await listManagedAgents({ apiKey, baseUrl, env, fetchImpl });
  const existingIds = new Set(existingAgents.map((a) => a?.id));

  for (const spec of STUDIO_AGENT_SPECS) {
    if (existingIds.has(spec.id)) {
      const found = existingAgents.find((a) => a?.id === spec.id);
      summary.agents.push({ id: spec.id, environmentId: found?.environment_id || null, created: false });
    } else {
      const created = await createManagedAgent({
        id: spec.id,
        model: spec.model,
        systemInstruction: spec.systemInstruction,
        sources: [{ type: 'inline', target: '.agents/AGENTS.md', content: spec.agentsMd }],
        networkAllowlist: spec.networkAllowlist,
        apiKey,
        baseUrl,
        env,
        fetchImpl
      });
      summary.agents.push({ id: created?.id || spec.id, environmentId: created?.environment_id || null, created: true });
    }
  }

  if (includeTriggers) {
    const existingTriggers = await listTriggers({ apiKey, baseUrl, env, fetchImpl });
    const existingNames = new Set(existingTriggers.map((t) => t?.display_name));
    for (const spec of STUDIO_AGENT_SPECS) {
      if (existingNames.has(spec.trigger.displayName)) {
        const found = existingTriggers.find((t) => t?.display_name === spec.trigger.displayName);
        summary.triggers.push({ id: found?.id || null, displayName: spec.trigger.displayName, created: false });
      } else {
        const created = await createTrigger({
          displayName: spec.trigger.displayName,
          schedule: spec.trigger.schedule,
          timeZone: spec.trigger.timeZone,
          agentId: spec.id,
          input: spec.trigger.input,
          apiKey,
          baseUrl,
          env,
          fetchImpl
        });
        summary.triggers.push({ id: created?.id || null, displayName: spec.trigger.displayName, nextRunTime: created?.next_run_time || null, created: true });
      }
    }
  }

  return summary;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = new Set(process.argv.slice(2));
  const result = await provisionStudioAgents({
    includeTriggers: args.has('--triggers'),
    dryRun: args.has('--dry-run')
  });
  console.log(JSON.stringify(result, null, 2));
}
