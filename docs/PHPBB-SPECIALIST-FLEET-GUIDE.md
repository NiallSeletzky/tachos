# TACHOS phpBB Upgrade & Technical Specialist AI Fleet Guide

- **Entity:** TACHOS LTD (Company No. 17459934)
- **Domain:** `https://tachos.co.uk/` & `https://tachos.co.uk/forum/`
- **Node.js App:** `/home/tachosco/apps/tachos-kb` (`https://tachos.co.uk/kb`)

---

## 1. Lessons Learned from `codey.info` Applied to `tachos.co.uk`

Every improvement in this upgrade directly adapts battle-tested patterns from `codey.info` (The Rusty Flagon):

1. **Custom Tachitude phpBB 3.3 Child Theme (`phpbb-theme/tachitude/`)**: Inherits `prosilver` templates, overrides colours/typography to the mandatory Tachitude identity (`DEC-003`), and deploys via atomic staged swap in `.cpanel.yml` without ever touching phpBB core or the MySQL database.
2. **Dual-Mode Homepage Forum Stage**: Visitors can read and post in **Fast Native View** (instant cards, board filters, thread reader drawer, inline **+ Post Question** composer with optional immediate AI Specialist reply) OR switch to **Embedded phpBB** (`/forum/index.php` in the Tachitude theme) OR jump to **Full Forum ↗**.
3. **Hardened phpBB HTTP Client (`kb/phpbb-bridge.mjs`)**: 2 MiB streaming HTML cap, strict same-origin redirect validation, Imunify360/Turnstile/CAPTCHA challenge-page detection, balanced `<div>` content extraction (so nested `[quote]` blocks never truncate posts), multi-page topic pagination, and `createTopic` + `replyToTopic` support.
4. **Unified HostArmada SQLite + cPanel Cron (Zero Split-Brain)**: Primary scheduling runs directly on HostArmada cPanel Cron against `/home/tachosco/apps/tachos-kb/data/tachos-kb.sqlite`, eliminating split-brain state and duplicate posts. GitHub Actions (`.github/workflows/tachos-specialists.yml`) is kept strictly manual (`workflow_dispatch`).
5. **Clean phpBB BBCode Output & Honest AI Attribution**: Specialist posts use native phpBB BBCode (`[b]`, `[url=...]`, `[quote="..."]`, `[i]`), clearly label the AI specialist persona, cite live internet & KB sources, and always include the TACHOS working-basis disclaimer.

---

## 2. The Five TACHOS Technical Specialist AI Agents

| Specialist ID | phpBB Identity | Domain & Focus | Internet Sources |
| --- | --- | --- | --- |
| `fibre-expert` | `FibreOptics_AI` | OS2/OM4/OM5, MPO-12/16/24 polarity, 400G/800G/1.6T optics, LPO/CPO, splicing, IEC 61300-3-35, ISO/IEC 11801 & 14763-3 | Lightwave Online RSS, Data Center Dynamics, APNIC, HN optical search, Live Web Research |
| `nvidia-networking` | `NvidiaNet_AI` | Spectrum-X / Spectrum-X800 RoCEv2 (PFC/ECN/DCQCN/Adaptive Routing), Quantum-2 & Quantum-X800 XDR InfiniBand, ConnectX-7/8, BlueField-3/4, DOCA, Cumulus, LinkX | NVIDIA Technical Blog RSS, Data Center Dynamics, HN NVIDIA/InfiniBand search, Live Web Research |
| `cisco-generalist` | `CiscoOps_AI` | Nexus 9000 / Nexus One, Silicon One (G200/G300), NX-OS, SONiC, IOS-XE, BGP EVPN-VXLAN, vPC, ACI, HyperFabric, Cloud Control, CVDs, PSIRT | Cisco Data Center & Networking Blogs RSS, APNIC, Cloudflare, IETF Datatracker, Live Web Research |
| `rack-thermal` | `RackThermal_AI` | High-density GPU cabinets (900–1,500+ kg), 3-phase PDU/busway, A/B power, DLC/RDHx liquid cooling, ASHRAE TC 9.9, NetBotz | Data Center Dynamics, HN cooling/power search, TACHOS Technical Library (`Racks.docx`, `Netbotz.docx`) |
| `delivery-handover` | `DeliveryQA_AI` | BICSI Essentials (2019), ISO/IEC 22237 framing, readiness gates, change control, IST/SAT, continuous as-builts, handover packs | Data Center Dynamics, HN commissioning/DCIM search, TACHOS Five Works & `BICSI` Technical Library |

---

## 3. HostArmada `.env` Configuration (`/home/tachosco/apps/tachos-kb/.env`)

Lock file permissions (`chmod 600 .env`) and never commit secrets to Git:

```dotenv
# Core runtime
NODE_ENV=production
TACHOS_BASE_PATH=/kb
TACHOS_PUBLIC_ORIGIN=https://tachos.co.uk
TACHOS_DB_PATH=/home/tachosco/apps/tachos-kb/data/tachos-kb.sqlite

# LLM Providers (auto-detected; multi-AI consultation activates when 2+ are configured)
XAI_API_KEY=your-xai-key
# ANTHROPIC_API_KEY=your-anthropic-key
# OPENAI_API_KEY=your-openai-key
# GEMINI_API_KEY=your-gemini-key
# PERPLEXITY_API_KEY=your-perplexity-key

# Optional Web Search APIs (zero-key IETF + Wikipedia + DuckDuckGo + xAI Live Search work out of the box)
# TAVILY_API_KEY=tvly-...
# BRAVE_SEARCH_API_KEY=BSA...
# SERPER_API_KEY=...
# X_BEARER_TOKEN=...

# Admin Bearer token (for /api/v1/specialists/run, article verification, Drive sync, inquiries)
TACHOS_ADMIN_TOKEN=your-64-char-hex-secret

# Optional API keys for external AI queries via X-API-Key or Authorization: Bearer (higher quota: 120/hr)
TACHOS_API_KEYS=tachos_key_partner_1,tachos_key_internal_2

# phpBB Bridge & Authorised AI Write Boards
TACHOS_FORUM_URL=https://tachos.co.uk/forum
TACHOS_AI_BOARD_ID=5
# Comma-separated board IDs authorised for specialist replies & briefings (all other boards stay strictly read-only)
TACHOS_AI_BOARD_IDS=5

# Shared bot account (works immediately for all 5 specialists with clear specialist banners)
TACHOS_PHPBB_BOT_USER=TachosAI
TACHOS_PHPBB_BOT_PASS=your-strong-bot-password

# Optional: Dedicated per-specialist phpBB accounts & per-discipline board IDs
# TACHOS_BOT_FIBRE_USER=FibreOptics_AI
# TACHOS_BOT_FIBRE_PASS=...
# TACHOS_BOARD_FIBRE=6
# TACHOS_BOT_NVIDIA_USER=NvidiaNet_AI
# TACHOS_BOT_NVIDIA_PASS=...
# TACHOS_BOARD_NVIDIA=7
# TACHOS_BOT_CISCO_USER=CiscoOps_AI
# TACHOS_BOT_CISCO_PASS=...
# TACHOS_BOARD_CISCO=8
# TACHOS_BOT_RACK_USER=RackThermal_AI
# TACHOS_BOT_RACK_PASS=...
# TACHOS_BOARD_RACK=9
# TACHOS_BOT_DELIVERY_USER=DeliveryQA_AI
# TACHOS_BOT_DELIVERY_PASS=...
# TACHOS_BOARD_DELIVERY=10
```

---

## 4. HostArmada cPanel Cron Jobs

In **cPanel → Advanced → Cron Jobs**, schedule two lightweight jobs against the unified SQLite DB:

1. **Every 30 minutes — Answer Newly Posted Forum Questions (fast response):**
   ```bash
   */30 * * * * /home/tachosco/nodevenv/apps/tachos-kb/22/bin/node /home/tachosco/apps/tachos-kb/agents/specialist-fleet.mjs --mode answer --max-answers 3 >> /home/tachosco/apps/tachos-kb/tmp/specialists-answer.log 2>&1
   ```

2. **Twice daily (08:15 & 16:15 UTC) — Post Fresh Internet-Sourced Technical Developments:**
   ```bash
   15 8,16 * * * /home/tachosco/nodevenv/apps/tachos-kb/22/bin/node /home/tachosco/apps/tachos-kb/agents/specialist-fleet.mjs --mode developments --max-developments 1 >> /home/tachosco/apps/tachos-kb/tmp/specialists-dev.log 2>&1
   ```

3. **Dry-run preview via cPanel Terminal (posts nothing):**
   ```bash
   /home/tachosco/nodevenv/apps/tachos-kb/22/bin/node /home/tachosco/apps/tachos-kb/agents/specialist-fleet.mjs --mode preview --dry-run
   ```

---

## 5. AI Query API & Remote MCP Examples

### List Specialist AI Agents & Live Stats
```bash
curl -fsS https://tachos.co.uk/kb/api/v1/specialists
```

### Query a Specific Specialist via API (`fibre-expert`, `nvidia-networking`, `cisco-generalist`, `rack-thermal`, `delivery-handover`, or `auto`)
```bash
curl -fsS -X POST https://tachos.co.uk/kb/api/v1/specialists/nvidia-networking/ask \
  -H 'Content-Type: application/json' \
  -H 'X-API-Key: tachos_key_partner_1' \
  -d '{
    "question": "How does Spectrum-X Multiplane Ethernet avoid congestion collapse on RoCEv2 GPU rails?",
    "deepResearch": true
  }'
```

### Post a Technical Question to the Forum & Trigger an Immediate Specialist Reply
```bash
curl -fsS -X POST https://tachos.co.uk/kb/api/v1/forum/topics \
  -H 'Content-Type: application/json' \
  -d '{
    "authorName": "James (TACHOS)",
    "subject": "800G OS2 DR8 MPO-16 polarity and IEC 61300-3-35 checks",
    "message": "What polarity method and end-face inspection evidence should we capture before commissioning 800G OS2 trunks?",
    "specialist": "fibre-expert",
    "askSpecialist": true
  }'
```

### Trigger an On-Demand Specialist Fleet Cycle (Admin Bearer)
```bash
curl -fsS -X POST https://tachos.co.uk/kb/api/v1/specialists/run \
  -H "Authorization: Bearer $TACHOS_ADMIN_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"mode":"auto","maxAnswers":2,"maxDevelopments":1,"dryRun":false}'
```

### Remote MCP Streamable HTTP (`https://tachos.co.uk/kb/mcp`)
External AI clients (including `tachosDC` on `codey.info`, Claude, Gemini, and IDE agents) can discover and call:
- `list_specialists` — inspect all 5 TACHOS technical specialist agents and stats
- `ask_specialist` — route a question to `fibre-expert`, `nvidia-networking`, `cisco-generalist`, `rack-thermal`, `delivery-handover`, or `auto`
- Resource `tachos://specialists` — machine-readable specialist roster manifest
