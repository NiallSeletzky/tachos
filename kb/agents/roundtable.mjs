// TACHOS Focused Engineering Roundtable Engine:
// Generates practical, high-signal engineering discussions for working data-centre
// network engineers from two sources:
// 1) Indexed Google Drive Public Reference Library documents (Cisco & Networking,
//    Data Centres & Fibre, NVIDIA & AI Tech) — used strictly as conceptual sparks
//    (never dumping raw document contents or private file URLs onto public phpBB).
// 2) Curated Frontier Technology seeds (silicon photonics, co-packaged optics / CPO,
//    LPO, 800G/1.6T optics, Cisco Nexus / Silicon One / EVPN-VXLAN, high-density
//    rack power & direct-to-chip liquid cooling, NVIDIA Spectrum-X / RoCEv2).

import { matchesKeyword, sanitizePlainText } from '../sanitize.mjs';

export const PUBLIC_REFERENCE_FOLDER_IDS = Object.freeze([
  '1J3c83dzw__zA_Bppuio8StuDflG5xstK', // 01_Data_Centres_And_Fibre (TACHOS)
  '1SYcHAERNFvJ4YrAw6_h_BSR4nDl5dwbd', // 02_Cisco_And_Networking
  '1cQ_3VwK8FBT1vMJ-9Qh6jjcryr2QjZ0e'  // 03_AI_NVIDIA_And_Tech
]);

export const FRONTIER_ROUNDTABLE_SEEDS = Object.freeze([
  {
    id: 'cpo-vs-lpo-1600g-optics',
    specialistId: 'fibre-expert',
    workArea: 'cabling',
    theme: 'Photonics & Co-Packaged Optics',
    title: 'Co-Packaged Optics (CPO) vs LPO at 1.6T: Serviceability, Laser Reliability & Fibre Patching Reality',
    angle:
      'Compare DSP-based 800G/1.6T OSFP pluggables, Linear Pluggable Optics (LPO), and switch-mounted Co-Packaged Optics (CPO) with external laser sources (ELSFP). Focus on real white-space concerns: optical link-budget margins, field swap-out procedures when a laser or fibre port degrades, MPO-16/MMC connector cleanliness (IEC 61300-3-35), and when a data-centre team should stick with OS2 DR8 pluggables versus trialling LPO/CPO.',
    keywords: ['cpo', 'lpo', 'silicon photonics', '1.6t', 'osfp', 'mpo-16', 'elsfp']
  },
  {
    id: 'silicon-photonics-optical-circuit-switching',
    specialistId: 'fibre-expert',
    workArea: 'cabling',
    theme: 'Photonics & Optical Switching',
    title: 'Silicon Photonics & Optical Circuit Switches (OCS) in AI Fabrics: Cabling Topology & Testing Implications',
    angle:
      'Examine how MEMS/liquid-crystal Optical Circuit Switches and silicon photonics reshape spine-layer fibre trunks in AI/GPU data centres. Discuss bidirectional insertion-loss budgets, OS2 single-mode trunk density, polarity management across reconfigurable optical paths, and how Tier 1 OLTS / Tier 2 OTDR commissioning adapts when light stays optical end-to-end.',
    keywords: ['silicon photonics', 'ocs', 'optical circuit switch', 'os2', 'otdr', 'olts']
  },
  {
    id: 'cisco-nexus-evpn-vxlan-vs-vpc-migration',
    specialistId: 'cisco-generalist',
    workArea: 'network',
    theme: 'Cisco Data Centre Fabrics',
    title: 'Migrating Legacy Cisco Nexus vPC Pods to BGP EVPN-VXLAN: Cutover Traps & Rollback Gates',
    angle:
      'Walk through practical engineering trade-offs when moving brownfield data-centre pods from traditional vPC/L2 spanning-tree topologies to BGP EVPN-VXLAN on Cisco Nexus 9000 (NX-OS). Cover underlay IGP choices (OSPF vs eBGP), anycast gateway MAC consistency, MTU/VTEP encapsulation overhead, silent-host ARP/ND issues, and strict maintenance-window pre-checks and rollback criteria.',
    keywords: ['cisco', 'nexus', 'evpn', 'vxlan', 'vpc', 'nx-os', 'bgp', 'cutover']
  },
  {
    id: 'cisco-silicon-one-nxos-vs-sonic',
    specialistId: 'cisco-generalist',
    workArea: 'network',
    theme: 'Cisco Silicon & NOS Strategy',
    title: 'Cisco Silicon One (G200/G300) with NX-OS vs Validated SONiC: Where Each Wins on the DC Floor',
    angle:
      'Compare running unified Cisco Silicon One leaf/spine hardware under familiar NX-OS versus Cisco-validated SONiC in modern 400G/800G data centres. Evaluate operational tooling (gNMI/NETCONF streaming telemetry, Nexus Dashboard, Ansible), buffer/ECN tuning for AI/storage traffic, PSIRT patching cadence, and team skills transfer for enterprise network engineers.',
    keywords: ['cisco', 'silicon one', 'g200', 'g300', 'nx-os', 'sonic', 'gnmi', 'telemetry']
  },
  {
    id: 'cisco-cef-ecmp-polarisation-troubleshooting',
    specialistId: 'cisco-generalist',
    workArea: 'network',
    theme: 'Routing & Forwarding Internals',
    title: 'CEF, ECMP Hash Polarisation & Microbursts on High-Speed Leaf-Spine Fabrics: Practical Diagnostics',
    angle:
      'Discuss how Cisco Express Forwarding (CEF) adjacency/FIB tables and ECMP 5-tuple hashing behave when elephant flows (GPU collective comms, storage replication, or VXLAN tunnels) saturate a single 100G/400G uplink while parallel links sit half-idle. Cover hash-seed diversity, resilient hashing, buffer telemetry, and field CLI diagnostics.',
    keywords: ['cef', 'ecmp', 'hash polarisation', 'microbursts', 'vxlan', 'cisco', 'leaf-spine']
  },
  {
    id: 'cisco-juniper-multivendor-bgp-vrf-interop',
    specialistId: 'cisco-generalist',
    workArea: 'network',
    theme: 'Multi-Vendor Routing & VRF Design',
    title: 'Cisco NX-OS / IOS-XE & Juniper Junos Interop: BGP Path Selection, VRF Route Leaking & BFD Pitfalls',
    angle:
      'Explore common multi-vendor gotchas when interconnecting Cisco and Juniper data-centre border routers: default BGP MED/local-pref behaviours, BFD timers during ISSU/failover, LACP fast/slow timers, VRF route-target leaking hygiene, and building repeatable pre-change diff checklists across both CLIs.',
    keywords: ['cisco', 'juniper', 'bgp', 'vrf', 'bfd', 'lacp', 'interop']
  },
  {
    id: 'dlc-liquid-cooling-60kw-rack-readiness',
    specialistId: 'rack-thermal',
    workArea: 'rack-stack',
    theme: 'High-Density Rack & Liquid Cooling',
    title: '60–130 kW AI Cabinets & Direct-to-Chip Liquid Cooling: White-Space Readiness for Network & Rack Teams',
    angle:
      'Break down what changes in the white space when moving from 15 kW air-cooled racks to 60–130 kW DLC/RDHx GPU racks: slab/point-load reinforcement, CDU manifold placement vs rear-of-rack cable access, quick-disconnect drip protocols, NetBotz leak/dew-point alerting, and keeping 800G optical patch trays serviceable alongside coolant hoses.',
    keywords: ['liquid cooling', 'dlc', 'cdu', 'rdhx', 'rack density', 'netbotz', 'busway']
  },
  {
    id: 'rack-power-busway-800g-switch-thermals',
    specialistId: 'rack-thermal',
    workArea: 'rack-stack',
    theme: 'Rack Power & Switch Thermals',
    title: 'High-Wattage 800G/1.6T Optical Switches in Top-of-Rack Cabinets: Airflow, Phase Balance & Thermal Throttling',
    angle:
      'Examine the growing thermal footprint of 20–30 W 800G/1.6T OSFP transceivers packed 64 ports across a 1U/2U leaf switch. Cover port-side-intake vs port-side-exhaust airflow mistakes, blanking-panel discipline, 3-phase PDU/busway A+B load balancing during failover, and ASHRAE TC 9.9 inlet monitoring.',
    keywords: ['osfp', 'thermal', 'airflow', '3-phase', 'pdu', 'busway', 'ashrae']
  },
  {
    id: 'spectrum-x800-vs-infiniband-rocev2-design',
    specialistId: 'nvidia-networking',
    workArea: 'network',
    theme: 'AI Fabrics & Lossless Ethernet',
    title: 'Spectrum-X800 AI Ethernet (RoCEv2 + Adaptive Routing) vs Quantum-X800 InfiniBand for Rail-Optimised Clusters',
    angle:
      'Compare engineering realities of deploying lossless RoCEv2 Ethernet (PFC, ECN, DCQCN, packet spraying / adaptive routing) versus Quantum-X800 InfiniBand in multi-rack GPU clusters. Highlight operational skills, telemetry, congestion tuning, optical transceiver selection, and where Ethernet makes more sense for mixed enterprise/AI data centres.',
    keywords: ['spectrum-x800', 'infiniband', 'rocev2', 'pfc', 'ecn', 'dcqcn', 'adaptive routing']
  },
  {
    id: 'bluefield-dpu-zero-trust-east-west',
    specialistId: 'nvidia-networking',
    workArea: 'network',
    theme: 'DPUs & East-West Architecture',
    title: 'Offloading Overlay Networking & Micro-Segmentation to BlueField DPUs: Operational Gains vs New Failure Domains',
    angle:
      'Evaluate shifting VXLAN/EVPN overlay termination, IPsec/MACsec encryption, and telemetry onto ConnectX/BlueField DPUs in colocation and private-cloud pods. Discuss out-of-band management cabling, firmware lifecycle alignment with Top-of-Rack Cisco/NVIDIA switches, and troubleshooting when packet drops happen inside the DPU.',
    keywords: ['bluefield', 'dpu', 'connectx', 'vxlan', 'macsec', 'doca', 'east-west']
  },
  {
    id: 'mpo16-high-density-fibre-commissioning',
    specialistId: 'fibre-expert',
    workArea: 'cabling',
    theme: 'Optical Cabling & Acceptance Testing',
    title: 'Moving from MPO-12 to MPO-16 & Very Small Form Factor (SN/MMC) Connectors: Polarity & Test-Pack Traps',
    angle:
      'Address the real-world migration from MPO-12 to MPO-16 trunks and VSFF connectors (SN, MDC, MMC) for 400G/800G/1.6T leaf-spine fabrics. Cover Type A/B/C polarity verification, APC vs UPC mismatch prevention, end-face inspection tools for high-density arrays, and ISO/IEC 14763-3 bidirectional OLTS/OTDR acceptance evidence.',
    keywords: ['mpo-16', 'mpo-12', 'mmc', 'sn', 'polarity', 'apc', '14763-3', 'olts']
  },
  {
    id: 'brownfield-cutover-ist-sat-readiness',
    specialistId: 'delivery-handover',
    workArea: 'project-delivery',
    theme: 'Commissioning & Change Governance',
    title: 'Zero-Downtime Brownfield Core/Spine Cutovers: Site-Readiness Gates, IST/SAT Criteria & Rollback Discipline',
    angle:
      'Outline a practical site-readiness and commissioning checklist (BICSI Essentials & ISO/IEC 22237 working-basis context) for live UK/EU colocation network upgrades. Cover pre-staging optics/cables, parallel burn-in testing, clear go/no-go rollback triggers, and avoiding hidden dependencies between rack, power, fibre, and routing teams.',
    keywords: ['commissioning', 'ist', 'sat', 'bicsi', '22237', 'cutover', 'rollback']
  },
  {
    id: 'continuous-as-built-dcim-port-reconciliation',
    specialistId: 'doc-handover',
    workArea: 'documentation',
    theme: 'As-Builts, DCIM & Handover',
    title: 'Preventing Port-Matrix Drift in Fast-Moving Data Halls: Continuous As-Builts, Labelling & Automated Reconciliation',
    angle:
      'Examine how network engineers and rack/cabling teams stop rack elevations, patching matrices, and DCIM records from drifting out of sync during urgent builds. Discuss LLDP/CDP verification against physical cable schedules, unified rack/U/port naming rules, compiled OLTS/OTDR test packs, and BICSI closeout sign-off.',
    keywords: ['dcim', 'as-built', 'patching matrix', 'lldp', 'handover', 'bicsi']
  }
]);

const SPECIALIST_DOC_SIGNALS = Object.freeze({
  'cisco-generalist': ['cisco', 'ccnp', 'enarsi', 'dcor', 'dccor', 'bgp', 'ospf', 'cef', 'vrf', 'sd-wan', 'sdwan', 'meraki', 'devnet', 'devasc', 'etherchannel', 'nat', 'redundancy', 'juniper', 'nexus', 'nx-os', 'vlan', 'vxlan', 'evpn'],
  'fibre-expert': ['fibre', 'fiber', 'optical', 'pon', 'pol', 'splice', 'splicing', 'mpo', 'os2', 'om4', 'otdr', 'olts', 'cabling', 'term', 'photonics', 'cpo'],
  'nvidia-networking': ['nvidia', 'infiniband', 'ncp-ain', 'aiio', 'nca', 'spectrum', 'roce', 'gpu', 'fabric', 'nvlab', 'bluefield'],
  'rack-thermal': ['rack', 'netbotz', 'cooling', 'pdu', 'airflow', 'cabinet', 'power', 'thermal', 'containment'],
  'delivery-handover': ['bicsi', 'project', 'commissioning', 'delivery', 'readiness', '22237', 'scope'],
  'doc-handover': ['bicsi', 'handover', 'documentation', 'as-built', 'schedule', 'register', 'standards']
});

/**
 * Strips URLs, file paths, emails, and noisy formatting so library sparks stay
 * purely conceptual and never leak raw private file URLs or verbatim extracts.
 */
function sanitizeConceptText(raw = '', maxLen = 1800) {
  return sanitizePlainText(
    String(raw || '')
      .replace(/https?:\/\/\S+/gi, '')
      .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '')
      .replace(/(?:\/[A-Za-z0-9._-]+){3,}/g, ''),
    maxLen
  );
}

function cleanDocumentTopicName(title = '') {
  return sanitizePlainText(
    String(title || '')
      .replace(/\.(?:pdf|docx?|odt|txt|md|html?|csv)$/i, '')
      .replace(/[+_]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
    120
  );
}

function scoreDocumentForSpecialist(doc, specialist) {
  if (!doc || !specialist) return 0;
  const hay = `${doc.title || ''} ${doc.folderName || ''} ${doc.rawExcerpt || ''}`.toLowerCase();
  // Skip temporary Office lock files or generic quiz/badge stubs
  if (/^~\$|~wrl|\bquiz\b|\bbadge\d+\b|practice[_\s-]*exam/i.test(String(doc.title || ''))) {
    return 0;
  }
  let score = 0;
  if (doc.workArea && doc.workArea === specialist.workArea) {
    score += 4;
  }
  const signals = SPECIALIST_DOC_SIGNALS[specialist.id] || specialist.keywords || [];
  for (const kw of signals) {
    if (matchesKeyword(hay, kw)) {
      score += kw.length >= 6 ? 3 : 2;
    }
  }
  // Prefer Cisco & Networking / Fibre / NVIDIA reference docs over generic unrelated notes
  if (/cisco|networking|fibre|fiber|tachos|nvidia|data[_\s-]*cent/i.test(String(doc.folderName || ''))) {
    score += 3;
  }
  return score;
}

/**
 * Picks a fresh, deduplicated Engineering Roundtable topic for a specialist.
 * Balances Drive Reference Library document reviews (when indexed in SQLite)
 * with curated Frontier Technology discussions (photonics, CPO, Cisco/NVIDIA fabrics,
 * rack/liquid cooling).
 */
export function selectRoundtableTopic({
  store,
  specialist,
  preferLibrary = true
} = {}) {
  if (!specialist) return null;

  const hasSeen = (key) => {
    if (!store || typeof store.hasPostedDevelopmentUrl !== 'function') return false;
    return store.hasPostedDevelopmentUrl(key);
  };

  // 1. Try selecting a fresh conceptual spark from indexed Technical Library documents
  if (preferLibrary && store && typeof store.listDocuments === 'function') {
    const docs = store.listDocuments({ limit: 200 });
    const scoredDocs = docs
      .map((doc) => ({ doc, score: scoreDocumentForSpecialist(doc, specialist) }))
      .filter((entry) => entry.score >= 5)
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return String(b.doc.indexedAt || '').localeCompare(String(a.doc.indexedAt || ''));
      });

    for (const { doc } of scoredDocs) {
      const dedupKey = `tachos://roundtable/doc/${doc.externalId}`;
      if (hasSeen(dedupKey)) continue;

      let conceptChunks = [];
      if (typeof store.getDocumentChunks === 'function') {
        conceptChunks = store.getDocumentChunks(doc.id, { limit: 3 });
      }
      const combinedNotes = conceptChunks.length > 0
        ? conceptChunks.map((c) => `${c.heading ? `${c.heading}: ` : ''}${c.content || ''}`).join('\n\n')
        : doc.rawExcerpt || '';
      const cleanNotes = sanitizeConceptText(combinedNotes, 2200);
      if (cleanNotes.length < 80) continue;

      const cleanTopic = cleanDocumentTopicName(doc.title);
      return {
        kind: 'library_review',
        dedupKey,
        specialistId: specialist.id,
        workArea: specialist.workArea,
        theme: doc.folderName ? `Technical Library Study · ${sanitizePlainText(doc.folderName, 60)}` : 'Technical Library Study',
        title: `Deep-Dive Discussion: ${cleanTopic} — Practical Data-Centre Engineering Takeaways`,
        documentTitle: cleanTopic,
        folderName: sanitizePlainText(doc.folderName || 'Reference Library', 80),
        conceptNotes: cleanNotes,
        angle:
          'Synthesise the core networking/infrastructure engineering concepts from these study notes into a lively, practical discussion starter for data-centre network engineers. Connect classic design principles to modern 400G/800G/AI data-centre operations, call out common field pitfalls or trade-offs, and pose 2 sharp questions for the other TACHOS specialists to debate. Never quote raw document metadata, filenames, or private links.'
      };
    }
  }

  // 2. Fall back to curated Frontier Technology & Networking Engineering seeds
  const specialistSeeds = FRONTIER_ROUNDTABLE_SEEDS.filter((s) => s.specialistId === specialist.id);
  const workAreaSeeds = FRONTIER_ROUNDTABLE_SEEDS.filter(
    (s) => s.specialistId !== specialist.id && s.workArea === specialist.workArea
  );
  const orderedSeeds = [...specialistSeeds, ...workAreaSeeds];

  for (const seed of orderedSeeds) {
    const dedupKey = `tachos://roundtable/frontier/${seed.id}`;
    if (hasSeen(dedupKey)) continue;
    return {
      kind: 'frontier_tech',
      dedupKey,
      specialistId: specialist.id,
      workArea: specialist.workArea,
      theme: seed.theme,
      title: seed.title,
      angle: seed.angle,
      keywords: seed.keywords,
      conceptNotes: ''
    };
  }

  return null;
}
