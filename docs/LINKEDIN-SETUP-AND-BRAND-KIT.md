# TACHOS LTD — LinkedIn Company Page Setup & Autonomous Publisher Guide

Target Company Page: **TACHOS LTD** (`urn:li:organization:146598164`) · `https://www.linkedin.com/company/146598164/`

---

## 1. Brand Visual Assets (Ready to Upload)

All exact-pixel Tachitude brand assets are committed in `assets/social/`:

| Asset | Dimensions | Use |
| :--- | :--- | :--- |
| `assets/social/tachos-linkedin-logo.png` | `400 × 400 px` | LinkedIn Company Page square logo |
| `assets/social/tachos-linkedin-banner.png` | `1128 × 191 px` | LinkedIn Company Page cover banner (bottom-left avatar safe zone preserved) |
| `assets/social/tachos-linkedin-card.png` | `1200 × 627 px` | OpenGraph `og:image` on `tachos.co.uk` & LinkedIn link-share preview card |

---

## 2. Day-1 Workflow (Works Immediately — Before LinkedIn API Approval)

1. Deploy this branch to HostArmada (`.cpanel.yml`) and your VPS (`https://ai.tachos.co.uk`).
2. Open the **TACHOS Operator Console** at `https://ai.tachos.co.uk/kb/admin` and unlock with `TACHOS_ADMIN_TOKEN`.
3. Under **LinkedIn Company Page & Editorial Queue**, click **Seed 5 Launch Posts**.
4. Review/edit any post, click **Copy for LinkedIn**, and paste directly onto your LinkedIn Page — or click **Draft Post from Briefings/Wire** anytime to generate fresh posts grounded in your latest Briefings, News Wire stories, and Engineer-Verified KB guides.

---

## 3. Official LinkedIn API Setup (Direct & Scheduled Publishing)

Posting programmatically as a **Company Page** (`urn:li:organization:146598164`) uses LinkedIn's official versioned **Posts API** (`POST https://api.linkedin.com/rest/posts`) with the **`w_organization_social`** scope under the **Community Management API** product *(not the self-serve "Share on LinkedIn" product, which only covers personal profiles)*.

### Step-by-step in LinkedIn Developer Portal
1. Visit [https://www.linkedin.com/developers/apps](https://www.linkedin.com/developers/apps) → **Create app**:
   - **App name:** `TACHOS Editorial Publisher`
   - **LinkedIn Page:** `TACHOS LTD` (`146598164`)
   - **Privacy policy URL:** `https://tachos.co.uk/privacy.html`
   - **App logo:** upload `assets/social/tachos-linkedin-logo.png`
2. Click **Verify** on the Settings tab as a TACHOS Page Super Admin to confirm page association.
3. Open **Products** → request access to **Community Management API** (Development Tier first — 500 calls/day app, 100/day member, free):
   - Legal entity: `TACHOS LTD` (UK Companies House no. `17459934`)
   - Use case: First-party internal editorial publisher posting TACHOS LTD technical briefings, data-centre engineering guides, and industry news from `tachos.co.uk` to TACHOS LTD's own LinkedIn Company Page with human-in-the-loop review via our internal Operator Console.
4. Open **Auth** → add **Authorized redirect URL**:
   ```text
   https://ai.tachos.co.uk/kb/api/v1/linkedin/callback
   ```
5. Once LinkedIn approves Development Tier access, add these lines to `/srv/ai/env/tachos-kb.env` on the VPS and restart `tachos-kb.service`:
   ```bash
   LINKEDIN_ORG_ID=146598164
   LINKEDIN_CLIENT_ID=<your-client-id>
   LINKEDIN_CLIENT_SECRET=<your-client-secret>
   LINKEDIN_API_VERSION=202611
   ```
6. Open `https://ai.tachos.co.uk/kb/admin` → click **Connect LinkedIn OAuth** → approve as a TACHOS Page Super Admin or Content Admin.
7. Enable the scheduled timer on the VPS:
   ```bash
   sudo bash /srv/ai/repos/tachos/deploy/vps/scripts/install-systemd.sh
   sudo systemctl enable --now tachos-linkedin.timer
   ```

### Safety & Token Lifecycle
- **Draft-first by default:** `linkedinAutoPublish` defaults to `false`, so `tachos-linkedin.timer` drafts posts into the Operator Console queue until you explicitly enable **LinkedIn Auto-Publish (API)**.
- **60-day token expiry:** LinkedIn access tokens expire every 60 days. The Operator Console displays a countdown badge (amber warning at ≤ 10 days remaining), and the publisher automatically refreshes tokens when a LinkedIn refresh token is present.
- **Monthly budget guardrail:** All LLM drafting calls log into `ai_spend_ledger` and stop automatically if `TACHOS_MONTHLY_BUDGET_GBP` is reached.
