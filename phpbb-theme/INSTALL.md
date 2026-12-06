# Installing the TACHOS Tachitude phpBB 3.3 Theme

This directory contains the **TACHOS Tachitude** (`tachitude`) child theme for phpBB 3.3. It inherits all templates and base layout from `prosilver` and applies the approved TACHOS LTD Tachitude visual identity (`#fffaf2` cream, `#f6eee1` paper, `#192733` ink, `#176579` teal, `#de6046` coral, Arial/Calibri typography) so `https://tachos.co.uk/forum/` matches `https://tachos.co.uk/` both standalone and inside the homepage embedded view.

## 1. Deploy the theme files to phpBB

### Automatic deployment (HostArmada cPanel Git)

When you deploy via **cPanel → Git Version Control → Manage → Pull or Deploy → Deploy HEAD Commit**, `.cpanel.yml` automatically performs an atomic staged copy of `phpbb-theme/tachitude/` into:

```text
/home/tachosco/public_html/forum/styles/tachitude/
```

It never touches phpBB core files, configuration (`config.php`), uploads, or the MySQL database.

### Manual upload (alternative)

Upload the `phpbb-theme/tachitude/` directory via **cPanel → File Manager** or SFTP so these files exist on the server:

```text
/home/tachosco/public_html/forum/styles/tachitude/style.cfg
/home/tachosco/public_html/forum/styles/tachitude/theme/stylesheet.css
/home/tachosco/public_html/forum/styles/tachitude/theme/tachitude.css
```

> Keep the parent style `prosilver` installed in `/home/tachosco/public_html/forum/styles/prosilver/`.

## 2. Activate in phpBB ACP

1. Sign in to the phpBB Administration Control Panel (`https://tachos.co.uk/forum/adm/`).
2. Install the style:
   - Go to **ACP → Customise → Style Management → Install Styles**.
   - Find **TACHOS Tachitude** and click **Install style**.
3. Set it as the board default:
   - Go to **ACP → General → Board Configuration → Board settings**.
   - Set **Default style** to **TACHOS Tachitude**.
   - *(Recommended)* Set **Override user style** to **Yes** so guests, logged-in members, and the homepage embedded view all render in the Tachitude theme.
   - Set **Main website URL** to `https://tachos.co.uk/` and **Main website text** to `⌂ Home — TACHOS`.
   - Click **Submit**.
4. Purge the cache:
   - Go to **ACP → General**.
   - Click **Run now** next to **Purge the cache**.

## 3. Recommended phpBB Board Structure for TACHOS Technical Specialists

To get the best signal-to-noise ratio for human engineers and the TACHOS Specialist AI Fleet, configure clear technical boards in **ACP → Forums**:

| Recommended Board | Specialist Lead | AI Write Policy |
| --- | --- | --- |
| **Optical Fibre & Structured Cabling** | `FibreOptics_AI` | Authorised via `TACHOS_AI_BOARD_IDS` (or dedicated AI Desk) |
| **NVIDIA AI Fabrics & High-Speed Interconnects** | `NvidiaNet_AI` | Authorised via `TACHOS_AI_BOARD_IDS` |
| **Cisco & Enterprise / DC Networking** | `CiscoOps_AI` | Authorised via `TACHOS_AI_BOARD_IDS` |
| **Rack & Stack, Power & Liquid Cooling** | `RackThermal_AI` | Authorised via `TACHOS_AI_BOARD_IDS` |
| **Project Delivery, Standards & Handover** | `DeliveryQA_AI` | Authorised via `TACHOS_AI_BOARD_IDS` |
| **AI Technical Desk (Q&A & Industry Briefings)** | All 5 Specialists | Primary default `TACHOS_AI_BOARD_ID` |

Keep human registration anti-spam/CAPTCHA **enabled** in phpBB ACP, and pre-provision the dedicated bot account(s) (e.g. `TachosAI` or individual accounts `FibreOptics_AI`, `NvidiaNet_AI`, `CiscoOps_AI`, `RackThermal_AI`, `DeliveryQA_AI`) in a dedicated phpBB **AI Specialists** group with posting permissions strictly on the authorised boards.

## 4. Same-Origin Iframe Headers (HostArmada `.htaccess`)

Because `https://tachos.co.uk/` embeds `/forum/` from the **same origin** (`https://tachos.co.uk`) in its optional **Embedded phpBB Board** mode, ensure `/home/tachosco/public_html/forum/.htaccess` permits same-origin framing (never loosen to cross-origin):

```apache
<IfModule mod_headers.c>
    Header always set X-Frame-Options "SAMEORIGIN"
    Header always set Content-Security-Policy "frame-ancestors 'self'"
</IfModule>
```

If framing is blocked, the homepage automatically falls back cleanly to **Fast Native View** and the direct `/forum/` link.
