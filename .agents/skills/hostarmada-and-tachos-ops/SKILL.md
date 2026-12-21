---
name: hostarmada-and-tachos-ops
description: >-
  Use this skill when deploying or verifying HostArmada-hosted websites (tachos.co.uk, codey.info),
  updating the Option A AI Operations VPS (ai.tachos.co.uk / ai.codey.info on 82.38.198.37),
  or operating the TACHOS LTD LinkedIn Company Page publisher (urn:li:organization:146598164).
---

# HostArmada, Option A AI VPS & TACHOS LinkedIn Operations

## 1. HostArmada Deployments (`tachos.co.uk`, `codey.info`)
1. Check `<mcp_servers>` for the connected **HostArmada MCP** server first and read its tool schemas before taking action.
2. Deploy via HostArmada MCP (or `.cpanel.yml` allowlist) so only public frontend files update.
3. **Hard boundary:** Never modify, wipe, or overwrite `/forum/` or live phpBB databases.
4. Note: Direct `curl` to `https://fra1.hostarmada.net:2083` from the remote sandbox VM fails with `400 Bad Request: Port mismatch`; always prefer the HostArmada MCP.

## 2. Option A AI Operations VPS (`82.38.198.37`)
- Hosts `https://ai.tachos.co.uk` (`tachos-kb.service`, `ai-ops.service`) and `https://ai.codey.info` (`codey-engine.service`).
- **Preferred (HTTPS/SSL Remote Ops — no SSH needed):** When `$TACHOS_OPS_TOKEN` is available (proxy-swapped for `ai.tachos.co.uk`) or `tachos-vps-ops` MCP (`https://ai.tachos.co.uk/ops/mcp`) is connected, call the allowlisted HTTPS Ops API directly:
  - Health: `curl -fsS -H "Authorization: Bearer $TACHOS_OPS_TOKEN" https://ai.tachos.co.uk/ops/v1/health`
  - Deploy (`tachos` | `codey` | `all`): `curl -fsS -X POST -H "Authorization: Bearer $TACHOS_OPS_TOKEN" -H "Content-Type: application/json" -d '{"target":"tachos"}' https://ai.tachos.co.uk/ops/v1/deploy`
  - Logs: `curl -fsS -H "Authorization: Bearer $TACHOS_OPS_TOKEN" "https://ai.tachos.co.uk/ops/v1/logs?unit=tachos-kb.service&lines=80"`
  - Restart / Run job / Watchdog: `POST /ops/v1/restart`, `POST /ops/v1/run-job`, `POST /ops/v1/watchdog`
- **Fallback (SSH on VPS as `root` when modifying systemd/sudoers/Caddyfile):**
  ```bash
  sudo -u aiops git -C /srv/ai/repos/tachos pull --ff-only origin main && sudo -u aiops npm --prefix /srv/ai/repos/tachos/kb test && bash /srv/ai/repos/tachos/deploy/vps/scripts/install-systemd.sh && systemctl restart tachos-kb.service
  ```
- Verify live Operator Console update from any host by checking `https://ai.tachos.co.uk/kb/admin`.

## 3. TACHOS LinkedIn Company Page Publisher (`urn:li:organization:146598164`)
- **Official API only:** `POST https://api.linkedin.com/rest/posts` with `Linkedin-Version: YYYYMM` and `w_organization_social` scope under **Community Management API** (never use "Share on LinkedIn" / `w_member_social` for Company Pages, and never use unofficial cookie scrapers).
- **OAuth callback:** `https://ai.tachos.co.uk/kb/api/v1/linkedin/callback`
- **Privacy Policy URL (required for LinkedIn review):** `https://tachos.co.uk/privacy.html`
- **Day-1 zero-wait workflow:** Operator Console (`https://ai.tachos.co.uk/kb/admin`) → **Seed 5 Launch Posts** or **Draft Post from Briefings/Wire** → **Copy for LinkedIn**.
- **Safety default:** `linkedinAutoPublish` defaults to `false`; tokens expire every 60 days and auto-refresh when a refresh token is stored.

## 4. User Handoff Style
- Automate everything feasible with tools/MCPs first.
- For any remaining manual action outside GitHub, present **one clear, plain-English step per turn** and wait for confirmation before advancing.
