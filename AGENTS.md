---
description: Operating rules for TACHOS LTD — tool/MCP-first deployments, one-step-at-a-time user handoffs, HostArmada vs. VPS boundaries, and editorial guardrails.
---

# TACHOS LTD — Agent Operating Rules

## 1. Use All Available Tools & MCPs First
- Before asking the user to perform manual hosting, cPanel, DNS, or deployment clicks, inspect `<mcp_servers>` and connected plugins and execute everything possible directly.
- **HostArmada MCP:** When a HostArmada MCP server is loaded in the conversation, use it to inspect, sync, and deploy HostArmada-hosted files (`tachos.co.uk`) instead of asking the user to use cPanel manually.
- **Option A AI VPS Remote Ops (`ai.tachos.co.uk/ops/*`):** When `$TACHOS_OPS_TOKEN` (scoped to `ai.tachos.co.uk`) or the `tachos-vps-ops` MCP server is available, use `https://ai.tachos.co.uk/ops/v1/*` (or `/ops/mcp`) directly for VPS health checks, logs, deploys (`tachos` / `codey`), service restarts, and jobs instead of asking the user to SSH into `82.38.198.37`.
- Do **not** attempt direct `curl` calls to `fra1.hostarmada.net:2083` from the remote VM proxy (fails with `400 Bad Request: Port mismatch`).
- Never touch, overwrite, or delete `/forum/` or the live phpBB database on HostArmada.

## 2. Keep Manual User Steps Simple (One Step at a Time)
- The user is comfortable with GitHub PRs, but multi-system server/admin checklists are confusing.
- When a step genuinely requires manual action outside GitHub (e.g., LinkedIn portal, VPS SSH, third-party auth):
  1. Give **only one small step per message** in plain English (minimal jargon).
  2. Provide exact copy-paste text, direct URLs, or single-line commands.
  3. Wait for the user to reply "done" / "ready", verify where possible, then give the next step.

## 3. Infrastructure Split
- **HostArmada (`tachos.co.uk`):** Static frontend (`index.html`, service pages, `briefings/`, `privacy.html`, `assets/social/`) deployed via `.cpanel.yml` allowlist + standalone phpBB at `/forum/`.
- **Option A AI VPS (`82.38.198.37` / `https://ai.tachos.co.uk`):** Dedicated AI Operations server running zero-dependency Node 22 + `node:sqlite` KB, Specialist AI Fleet, News Wire, Operator Console (`/kb/admin`), and LinkedIn Publisher (`tachos-linkedin.timer`). Updating HostArmada does **not** update the VPS, and vice versa.

## 4. TACHOS Brand & Editorial Guardrails
- Always use British English (`data centres`, `fibre`, `standardisation`, `handover`) for TACHOS LTD (UK Companies House no. `17459934`).
- Never claim formal standards compliance, certification, or accreditation; frame BICSI, ISO/IEC 22237, ISO/IEC 11801, ISO/IEC 14763-3, IEEE 802.3, and ASHRAE strictly as working-basis technical references.

## 5. Harness, Security & Verification Guardrails
- **5-Min Task Brief & Scope Lock:** Read real files first; list exact target files and verification commands before editing. Split changes exceeding ~400 lines into small sequential reversible PRs.
- **3-Strike Cap:** Never repeat an identical failed command; stop after 3 consecutive failures, restore clean state, and report root cause.
- **Supply-Chain & Protected Surfaces:** Never install packages <14 days old; require explicit approval before adding dependencies or modifying auth, billing, DB schemas, production configs, or external webhooks.
- **Zero-Slip Verification:** Confirm tests/linters/schemas and `git diff --name-only` match Scope Lock before reporting done; review diffs strictly for bugs, security risks, and regressions (no style nitpicks).
- **Drive Archiving & Learnings:** Archive generated reports and uploaded chat assets into canonical Google Drive folders with path confirmation. Keep recurring repo quirks pruned under 50 lines and prefer tests/scripts over prose rules.

