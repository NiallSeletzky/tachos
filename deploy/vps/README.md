# Dedicated AI Operations VPS — Option A (`82.38.198.37`)

Turnkey deployment files for running **TACHOS KB + Specialist AI Fleet** (`https://ai.tachos.co.uk`) alongside **Codey.info Rusty Flagon Engine + Forum Fleet** (`https://ai.codey.info`) on a dedicated, AI-only Linux VPS while static sites and phpBB remain on HostArmada.

## Quick Setup Sequence

1. **DNS & HostArmada prep:**
   - Add DNS `A` records: `ai.tachos.co.uk` → `82.38.198.37` and `ai.codey.info` → `82.38.198.37`.
   - Whitelist `82.38.198.37` in HostArmada Imunify360 for `tachos.co.uk` and `codey.info`.
2. **Bootstrap the VPS** (as `root`, preserving provider `/32` networking):
   ```bash
   AIOPS_SSH_PUBKEY="ssh-ed25519 AAAA..." bash bootstrap.sh
   ```
3. **Create scoped env files** (`chmod 600`, owner `aiops:aiops`):
   - Copy `env/tachos-kb.env.example` → `/srv/ai/env/tachos-kb.env`
   - Copy `/srv/ai/repos/codey.info/deploy/vps/env/codey-engine.env.example` → `/srv/ai/env/codey-engine.env`
4. **Install Caddyfile, ops scripts, and all `systemd` units/timers:**
   ```bash
   sudo bash /srv/ai/repos/tachos/deploy/vps/scripts/install-systemd.sh
   ```
5. **Migrate SQLite state from HostArmada**, disable HostArmada cron/Node apps (zero split-brain), dry-run both fleets, and enable all services/timers.
6. **Flip frontend cutover** when verified:
   - In `tachos/index.html`, add `<meta name="tachos-kb-origin" content="https://ai.tachos.co.uk">`.
   - In `codey.info/portal/index.html` and `portal/crew.html`, add `<meta name="tavern-engine-origin" content="https://ai.codey.info">`.
7. **Enable HTTPS Remote Ops API & MCP (`ai-ops.service`)** *(optional, recommended — no SSH keys required)*:
   - Generate a 256-bit `TACHOS_OPS_TOKEN` (`openssl rand -hex 32`) into `/srv/ai/env/ai-ops.env` (`aiops:aiops`, `chmod 600`).
   - Run `sudo bash /srv/ai/repos/tachos/deploy/vps/scripts/install-systemd.sh && sudo systemctl enable --now ai-ops.service`.
   - Exposes allowlisted `GET/POST https://ai.tachos.co.uk/ops/v1/*` and Streamable HTTP MCP at `https://ai.tachos.co.uk/ops/mcp` over SSL/TLS (`Authorization: Bearer <TACHOS_OPS_TOKEN>`).
