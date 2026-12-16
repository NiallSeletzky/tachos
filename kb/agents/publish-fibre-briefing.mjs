// Idempotent publisher for the peer-edited Passive Optical LAN / PON Technical Briefing:
// 1. Upserts the briefing into SQLite `articles` (Engineer-Verified, WA-03 Cabling)
// 2. Upserts the briefing into SQLite `news_wire` (category: 'technical', Data Centre Development)
// 3. Posts the exact editor-approved plain-text briefing to phpBB board f=7 (Cables and wires) under Cable_Bot
//    and links the live forum topicId & forumUrl into SQLite (skipping forum re-post if already published)

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createStore, WORKING_BASIS_NOTICE } from '../store.mjs';
import { createForumBridge } from '../phpbb-bridge.mjs';
import { getSpecialist } from './specialists.mjs';
import { resolveSpecialistCredentials } from './specialist-fleet.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const KB_ROOT = path.resolve(__dirname, '..');

function loadEnvIfPresent(envPath) {
  if (!envPath || !fs.existsSync(envPath)) return false;
  const raw = fs.readFileSync(envPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    if (Object.prototype.hasOwnProperty.call(process.env, key) && process.env[key] !== '') continue;
    let val = trimmed.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    process.env[key] = val;
  }
  return true;
}

export const BRIEFING_SLUG = 'passive-optical-lan-pon-data-centre-campuses';
export const BRIEFING_BOARD_ID = '7';
export const BRIEFING_WEB_URL =
  'https://tachos.co.uk/briefings/passive-optical-lan-pon-data-centre-campuses.html';
export const BRIEFING_PDF_URL =
  'https://tachos.co.uk/briefings/passive-optical-lan-pon-data-centre-campuses.pdf';
export const BRIEFING_SUBJECT =
  'Technical Briefing: Passive Optical LAN (POL / XGS-PON) for Data Centre Campuses & Enterprise Fibre';

export const BRIEFING_ARTICLE = Object.freeze({
  slug: BRIEFING_SLUG,
  title: 'Passive Optical Networks (PON) & Passive Optical LAN (POL) for Modern Data Centre Campuses',
  workArea: 'cabling',
  workAreaLabel: '3 · Cabling & Patch Management',
  status: 'engineer_verified',
  summary:
    'Peer-edited technical briefing covering symmetrical 10G XGS-PON, 25G-PON, and 50G-PON wavelength coexistence on OS2 single-mode fibre, a worked 1×32 link budget, green SC/APC craft, and the strict engineering boundary between campus POL and white-space compute fabrics.',
  standards: [
    'ITU-T G.984 (GPON) & ITU-T G.9807.1 (XGS-PON) — working basis',
    'ITU-T G.989 (NG-PON2), 25GS-PON MSA v4 (June 2026) & ITU-T G.9804.1/.2/.3 (50G-PON)',
    'ITU-T G.652.D & G.657.A1/A2 (OS2 & bend-insensitive single-mode fibre)',
    'ISO/IEC 11801, ISO/IEC 14763-3 & IEC 61300-3-35 (cabling, testing & end-face inspection)'
  ],
  deliverables: [
    'Campus optical distribution architecture (OLT MDF, passive PLC splitter zones, edge ONT schedule)',
    'Worst-case 1270 nm and best-case short-drop 1577 nm optical link-budget worksheet',
    'Green SC/APC end-face inspection logs (IEC 61300-3-35) and ISO/IEC 14763-3 test records',
    'Full illustrated web briefing and downloadable 3-page PDF paper (/briefings/passive-optical-lan-pon-data-centre-campuses.pdf)'
  ],
  checklist: [
    'Enforce the compute-fabric boundary: retain dedicated point-to-point OS2/OM4 MPO trunks for East-West AI/GPU and spine-leaf fabrics; deploy XGS-PON/POL for campus BMS, EPMS, CCTV, offices, Wi-Fi 7, and OOB networks.',
    'Specify ITU-T G.657.A1/A2 bend-insensitive OS2 fibre and green SC/APC (8° angled polish) connectors (typical mated loss ≤ 0.25–0.30 dB; return loss ≥ 60 dB / reflectance ≤ -60 dB). Never cross-mate green APC with blue UPC.',
    'Size optical link budgets conservatively at worst-case 1270 nm upstream attenuation (0.40 dB/km working allowance) with ≥ 3.0 dB ageing/repair margin against ITU-T G.9807.1 Class N1 (14–29 dB) or N2 (16–31 dB).',
    'Run a separate best-case short-drop check at 1577 nm (~16.30 dB on 1×32) and insert inline SC/APC attenuators on short Class N2/E1 drops or smaller splits (1×8, 1×16) to prevent receiver saturation.',
    'Use 2×N PLC splitters with ITU-T Type B feeder protection (dual OLT ports over diverse feeders) for mission-critical physical security or out-of-band management rings.',
    'Preserve multi-generation upgradeability (GPON, XGS-PON, 25G-PON, 50G-PON) via Combo PON OLT optics or a passive coexistence element (CEx, allowing ~1.0–1.5 dB extra loss).'
  ],
  body: [
    '## Executive Summary',
    'Multi-hall data centre campuses carry avoidable physical-layer overhead when support networks—BMS, EPMS, CCTV, access control, Wi-Fi 7, and offices—remain tied to legacy three-tier copper LANs capped at 100 m. Passive Optical LAN (POL), built on symmetrical 10G XGS-PON (ITU-T G.9807.1), replaces intermediate active IDF switches with unpowered PLC optical splitters over ISO/IEC 11801 OS2 single-mode fibre reaching up to 20 km.',
    '',
    `Full illustrated briefing with architecture & wavelength diagrams: ${BRIEFING_WEB_URL}`,
    `Downloadable 3-page PDF paper: ${BRIEFING_PDF_URL}`,
    '',
    '## Data Centre Engineering Boundary',
    '- Do NOT use PON/POL for East-West AI/GPU clusters, spine-leaf fabrics, or storage networks; those require dedicated point-to-point OS2/OM4 trunks, dense MPO/MMC harnesses, and deterministic 400G/800G/1.6T links.',
    '- DO evaluate XGS-PON/POL for dispersed facility networks: BMS/EPMS/DCIM telemetry, perimeter CCTV and gatehouses, corporate/NOC offices, Wi-Fi 7 backhaul, and resilient out-of-band (OOB) management.',
    '',
    '## Standards & Wavelength Coexistence',
    '- GPON (ITU-T G.984): 2.488/1.244 Gbps on 1490/1310 nm (Class B+ 13–28 dB, C+ 17–32 dB).',
    '- XGS-PON (ITU-T G.9807.1): 9.953 Gbps symmetrical on 1577/1270 nm (Class N1 14–29 dB, N2 16–31 dB, E1 18–33 dB, E2 20–35 dB; bidirectional AES-128 mandatory, AES-256 optional/profile-based).',
    '- 25G-PON (25GS-PON MSA v4, June 2026): 24.88 Gbps down / 9.95 or 24.88 Gbps up on 1358 nm O-band down with selectable 1270, 1286, or 1300 nm upstream.',
    '- 50G-PON (ITU-T G.9804.1/.2/.3): 49.77 Gbps down at 1342 nm with 12.44/24.88/49.77 Gbps upstream options, DSP equalisation, and LDPC FEC.',
    '- Distinct spectral allocations allow GPON, XGS-PON, 25G-PON, and 50G-PON to coexist on the same passive OS2 fibre plant via Combo PON optics or a passive coexistence element (CEx).',
    '',
    '## Illustrative 1×32 XGS-PON Campus Link Budget (2.0 km @ 1270 nm)',
    '- OS2 fibre (2.0 km @ 0.40 dB/km): 0.80 dB',
    '- Unconnectorised 1×32 PLC splitter: 17.20 dB (5 binary 1×2 stages; ~16.5–17.5 dB real-world)',
    '- 4 mated green SC/APC pairs (0.30 dB max): 1.20 dB; 4 fusion splices (0.10 dB): 0.40 dB',
    '- Passive subtotal: 19.60 dB + 3.00 dB ageing/repair margin = 22.60 dB total — PASS vs. Class N1 (29 dB, 6.40 dB headroom) and N2 (31 dB, 8.40 dB headroom).',
    '- Best-case short-drop check at 1577 nm (~16.30 dB) clears Class N1 (14 dB) safely; add inline SC/APC attenuators for short Class N2/E1 drops or 1×8/1×16 splits.',
    '',
    '## Working Basis',
    WORKING_BASIS_NOTICE
  ].join('\n'),
  sourceUrl: BRIEFING_WEB_URL,
  verifiedBy: 'TACHOS Principal Technical Editor'
});

export const BRIEFING_FORUM_MESSAGE = [
  'We have published our latest TACHOS LTD technical briefing on Passive Optical Networks (PON) and Passive Optical LAN (POL) for modern data centre campuses and enterprise fibre infrastructure.',
  '',
  'Full Web Briefing (with architecture & spectrum diagrams):',
  BRIEFING_WEB_URL,
  '',
  'Downloadable PDF Paper:',
  BRIEFING_PDF_URL,
  '',
  'WHY THIS MATTERS FOR DATA CENTRE CAMPUSES',
  '',
  'Legacy three-tier copper LANs force operators to power, cool, and UPS-back floor comms closets (IDFs) across sprawling estates just to work around the 100 m copper limit. Passive Optical LAN replaces intermediate active switches with a central OLT in the MDF, ISO/IEC 11801 OS2 single-mode fibre reaching up to 20 km, unpowered PLC splitters, and edge ONTs (in-wall PoE, 1U rack-mount, industrial -40 C to +75 C, and SFP/SFP+ sticks).',
  '',
  'DRAWING THE ENGINEERING BOUNDARY',
  '',
  '- DO NOT use PON/POL for East-West AI/GPU clusters or spine-leaf compute fabrics. White-space compute demands dedicated point-to-point OS2/OM4 trunks, dense MPO/MMC harnesses, and deterministic low-latency 400G/800G/1.6T links.',
  '- DO evaluate symmetrical 10G XGS-PON (ITU-T G.9807.1) for campus and facility networks: BMS/EPMS/DCIM telemetry, perimeter CCTV and security, gatehouses, corporate/NOC offices, Wi-Fi 7 backhaul, and resilient out-of-band (OOB) management (with 2xN splitters and Type B feeder protection where diversity is required).',
  '',
  'STANDARDS EVOLUTION & OPTICAL CRAFT HIGHLIGHTS',
  '',
  '- Coexistence without re-cabling: GPON (1310/1490 nm), XGS-PON (1270/1577 nm), 25G-PON (25GS-PON MSA v4, 1358 nm O-band), and 50G-PON (ITU-T G.9804, 1342 nm) use distinct spectra. Combined via Combo PON OLT optics or a passive coexistence element (CEx), upgrades happen at the optics/ONT layer without touching the passive OS2 plant.',
  '- Splitters and link budgets: A 1x32 PLC splitter (~16.5-17.5 dB loss) is the enterprise sweet spot. Our worked 2.0 km budget (19.60 dB passive loss at 1270 nm + 3.00 dB margin = 22.60 dB) passes ITU-T G.9807.1 Class N1 (14-29 dB) with 6.40 dB headroom, while a best-case 1577 nm short-drop check flags where Class N2 or smaller splits need inline attenuators.',
  '- Physical-layer discipline: Specify ITU-T G.657.A1/A2 bend-insensitive OS2 fibre and green SC/APC (8-degree polish, return loss at least 60 dB, reflectance -60 dB or lower), inspected per IEC 61300-3-35 and tested per ISO/IEC 14763-3 (working basis).',
  '',
  'All standards and budgets are cited on a working-basis engineering footing (TACHOS LTD, Company No. 17459934).',
  '',
  'QUESTIONS FOR THE COMMUNITY',
  '',
  '1. On multi-hall campuses, where are you seeing the biggest operational win from moving BMS, CCTV, or OOB off active IDF switch stacks onto XGS-PON?',
  '2. Across mixed data centre environments, what labelling and containment practices best prevent accidental blue UPC / green APC cross-mating during MACs?'
].join('\n');

export async function publishFibreBriefing({
  store: injectedStore = null,
  forumBridge: injectedBridge = null,
  env = process.env,
  dryRun = false
} = {}) {
  if (!injectedStore) {
    loadEnvIfPresent('/etc/tachos/tachos-kb.env');
    loadEnvIfPresent(path.join(KB_ROOT, '.env'));
  }

  const ownsStore = !injectedStore;
  const store = injectedStore ?? createStore({ dbPath: env.TACHOS_DB_PATH });

  try {
    const specialist = getSpecialist('fibre-expert');
    const creds = resolveSpecialistCredentials(specialist, env);

    if (dryRun) {
      return {
        ok: true,
        dryRun: true,
        slug: BRIEFING_SLUG,
        boardId: BRIEFING_BOARD_ID,
        botUsername: creds.botUsername || '(missing)',
        subject: BRIEFING_SUBJECT,
        messageLength: BRIEFING_FORUM_MESSAGE.length
      };
    }

    const now = new Date().toISOString();
    const existingWire = store.getNewsWireItemBySlug(BRIEFING_SLUG);
    let liveTopicId = existingWire && /^\d+$/.test(String(existingWire.topicId || '')) ? String(existingWire.topicId) : '';
    let liveForumUrl =
      existingWire && liveTopicId && existingWire.forumUrl
        ? existingWire.forumUrl
        : `https://tachos.co.uk/forum/viewforum.php?f=${BRIEFING_BOARD_ID}`;
    let pendingApproval = false;
    let forumPosted = false;

    if (!liveTopicId) {
      const bridge =
        injectedBridge ??
        createForumBridge({
          store,
          forumBaseUrl: env.TACHOS_FORUM_URL || 'https://tachos.co.uk/forum',
          aiBoardId: env.TACHOS_FORUM_AI_BOARD_ID || '10',
          aiBoardIds: env.TACHOS_FORUM_AI_BOARD_IDS || '6,7,8,9,10,11',
          botUsername: creds.botUsername,
          botPassword: creds.botPassword,
          liveEnabled: true
        });

      const created = await bridge.createTopic({
        boardId: BRIEFING_BOARD_ID,
        subject: BRIEFING_SUBJECT,
        message: BRIEFING_FORUM_MESSAGE,
        botUsername: creds.botUsername,
        botPassword: creds.botPassword
      });

      forumPosted = true;
      pendingApproval = Boolean(created.pendingApproval);
      if (/^\d+$/.test(String(created.topicId || ''))) {
        liveTopicId = String(created.topicId);
        liveForumUrl = `https://tachos.co.uk/forum/viewtopic.php?t=${liveTopicId}`;
      }
    }

    // 1. Upsert into Data Centre & Telecoms Wire (`news_wire` -> Technical Briefings)
    store.upsertNewsWireItem({
      slug: BRIEFING_SLUG,
      category: 'technical',
      specialistId: 'fibre-expert',
      authorName: 'Cable_Bot',
      title: BRIEFING_ARTICLE.title,
      summary: BRIEFING_ARTICLE.summary,
      body: BRIEFING_FORUM_MESSAGE,
      sourceName: 'TACHOS Optical Fibre Desk (PDF + Diagrams)',
      sourceUrl: BRIEFING_WEB_URL,
      boardId: BRIEFING_BOARD_ID,
      topicId: liveTopicId,
      forumUrl: liveForumUrl,
      status: 'published',
      provider: 'tachos-editorial',
      model: 'author+editor-review',
      publishedAt: existingWire?.publishedAt || now
    });

    // 2. Upsert into Knowledge Base Engineering Register (`articles` -> WA-03 Cabling, Verified)
    store.db
      .prepare(`
        INSERT INTO articles (
          slug, title, work_area, work_area_label, status, summary,
          standards_json, deliverables_json, checklist_json, body,
          source_url, source_forum_topic_id, verified_by, verified_at,
          verification_notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(slug) DO UPDATE SET
          title = excluded.title,
          summary = excluded.summary,
          standards_json = excluded.standards_json,
          deliverables_json = excluded.deliverables_json,
          checklist_json = excluded.checklist_json,
          body = excluded.body,
          source_url = excluded.source_url,
          source_forum_topic_id = COALESCE(NULLIF(excluded.source_forum_topic_id, ''), articles.source_forum_topic_id),
          status = 'engineer_verified',
          verified_by = excluded.verified_by,
          verified_at = excluded.verified_at,
          updated_at = excluded.updated_at
      `)
      .run(
        BRIEFING_ARTICLE.slug,
        BRIEFING_ARTICLE.title,
        BRIEFING_ARTICLE.workArea,
        BRIEFING_ARTICLE.workAreaLabel,
        'engineer_verified',
        BRIEFING_ARTICLE.summary,
        JSON.stringify(BRIEFING_ARTICLE.standards),
        JSON.stringify(BRIEFING_ARTICLE.deliverables),
        JSON.stringify(BRIEFING_ARTICLE.checklist),
        BRIEFING_ARTICLE.body,
        BRIEFING_ARTICLE.sourceUrl,
        liveTopicId || null,
        BRIEFING_ARTICLE.verifiedBy,
        now,
        'Authored by Cable_Bot / Fibre Technical Author; reviewed and audited by Principal Technical Editor.',
        now,
        now
      );

    return {
      ok: true,
      forumPosted,
      skippedForumDuplicate: !forumPosted,
      pendingApproval,
      boardId: BRIEFING_BOARD_ID,
      botUsername: creds.botUsername,
      topicId: liveTopicId || null,
      forumUrl: liveForumUrl,
      webUrl: BRIEFING_WEB_URL,
      pdfUrl: BRIEFING_PDF_URL
    };
  } finally {
    if (ownsStore) store.close();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const dryRun = process.argv.includes('--dry-run');
  publishFibreBriefing({ dryRun })
    .then((res) => {
      console.log(JSON.stringify(res, null, 2));
    })
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    });
}
