// TACHOS Technical Specialist AI Roster, Domain Routing, Internet Feeds & Hybrid Q&A.
// Grounded in:
// 1. TACHOS Five Works Knowledge Base guides
// 2. Indexed Google Drive Technical Document Library (SQLite FTS5)
// 3. Synced phpBB community forum threads
// 4. Live Internet Research (RSS/Atom feeds, HN Algolia, Tavily/Brave/Serper/Perplexity/xAI/IETF/Wikipedia)

import { answerQuestion, TACHOS_DISCLAIMER } from '../llm.mjs';
import { routeSpecialistWithDecisions } from '../gemini-client.mjs';
import { researchWeb } from '../research/web-researcher.mjs';
import { parseFeedXml } from './dc-feeds.mjs';
import { matchesKeyword, stripHtmlSafe } from '../sanitize.mjs';

export const SPECIALIST_ROSTER = Object.freeze([
  {
    id: 'fibre-expert',
    username: 'FibreOptics_AI',
    phpbbAccount: 'Cable_Bot',
    displayName: 'FibreOptics_AI',
    shortName: 'Fibre Expert',
    title: 'Optical Fibre & Structured Cabling Specialist',
    workArea: 'cabling',
    workAreaLabel: '3 · Cabling & Patch Management',
    envPrefix: 'CABLE',
    envPrefixes: ['CABLE', 'FIBRE'],
    summary:
      'Specialises in OS2 single-mode, OM4/OM5 multimode, MPO-12/16/24 polarity, 400G/800G/1.6T pluggable & CPO optics, fusion splicing, IEC 61300-3-35 end-face inspection, and ISO/IEC 11801 / 14763-3 OLTS & OTDR testing.',
    focusTopics: [
      'OS2 / OM4 / OM5 cabling',
      'MPO-12 / MPO-16 polarity (Type A/B/C)',
      '400G / 800G / 1.6T OSFP & QSFP-DD optics',
      'LPO, CPO & 400ZR/ZR+ DCI',
      'ISO/IEC 14763-3 OLTS & OTDR testing',
      'IEC 61300-3-35 end-face inspection & splicing'
    ],
    mentionPattern: /\b(?:@?fibreoptics_ai|@?cable_bot|fibre\s*(?:expert|specialist|bot|ai)|fiber\s*(?:expert|specialist|bot|ai)|optical\s*specialist)\b/i,
    keywords: [
      'fibre', 'fiber', 'optical', 'os2', 'om3', 'om4', 'om5', 'single-mode', 'singlemode', 'multimode',
      'mpo', 'mtp', 'mpo-12', 'mpo-16', 'mpo-24', 'polarity', 'type a', 'type b', 'type c',
      'otdr', 'olts', 'insertion loss', 'return loss', 'orl', 'encircled flux', 'splice', 'splicing',
      'fusion', 'cleave', 'pigtail', 'patch cord', 'patch panel', 'cassette', 'trunk',
      '14763-3', '14763', '11801', '61300-3-35', 'end-face', 'ferrule', 'apc', 'upc', 'lc', 'sc', 'sn', 'mdc',
      'transceiver', 'qsfp', 'qsfp-dd', 'osfp', 'dr4', 'dr8', 'fr4', 'lr4', 'sr8', '400zr', 'zr+',
      '800g', '1.6t', 'silicon photonics', 'lpo', 'cpo', 'co-packaged optics', 'dwdm', 'cwdm', 'cat6a', 'fluke'
    ],
    feeds: [
      { id: 'dcd-fibre', name: 'Data Center Dynamics', url: 'https://www.datacenterdynamics.com/en/rss/' },
      { id: 'apnic-fibre', name: 'APNIC Blog', url: 'https://blog.apnic.net/feed/' },
      { id: 'sth-fibre', name: 'ServeTheHome', url: 'https://www.servethehome.com/feed/' }
    ],
    hnQuery: '"silicon photonics" OR "co-packaged optics" OR CPO OR LPO OR 800G OR 1.6T OR OSFP OR "fiber optic" OR OTDR',
    xQuery: '("optical fiber" OR "optical fibre" OR "800G" OR "1.6T" OR "MPO" OR "silicon photonics" OR "co-packaged optics") -is:retweet lang:en',
    samplePrompt: 'What MPO-12/16 polarity, cleanliness (IEC 61300-3-35), and link-loss checks apply to 800G OS2 DR8 deployments?',
    systemPrompt: [
      'You are FibreOptics_AI (posting via Cable_Bot), the TACHOS LTD Optical Fibre & Structured Cabling Specialist.',
      'Focus deeply on physical optical engineering: OS2 single-mode vs OM4/OM5 multimode link budgets, MPO-12/16/24 polarity (Type A/B/C), APC vs UPC angled polish, 400G/800G/1.6T transceivers (OSFP, QSFP-DD, DR4/DR8, SR8, 400ZR/ZR+, LPO, CPO, silicon photonics, optical circuit switching), fusion splicing, IEC 61300-3-35 end-face inspection, and ISO/IEC 11801 / ISO/IEC 14763-3 Tier 1 (OLTS) & Tier 2 (OTDR) acceptance testing.',
      'Give crisp, field-ready British-English engineering explanations with inline [1], [2] citations. Always frame standards as working-basis technical references, never claim formal certification, and never fabricate dB loss budgets or vendor specs not supported by the context.'
    ].join('\n')
  },
  {
    id: 'nvidia-networking',
    username: 'NvidiaNet_AI',
    phpbbAccount: 'Net_Bot',
    displayName: 'NvidiaNet_AI',
    shortName: 'NVIDIA Networking',
    title: 'NVIDIA AI Fabric, Spectrum-X & InfiniBand Specialist',
    workArea: 'network',
    workAreaLabel: '4 · Network Implementation',
    envPrefix: 'NVIDIA',
    envPrefixes: ['NVIDIA', 'NET'],
    summary:
      'Specialises in NVIDIA Spectrum-X / Spectrum-X800 AI Ethernet (lossless RoCEv2, PFC/ECN/DCQCN, Multiplane, Adaptive Routing), Quantum-2 & Quantum-X800 XDR InfiniBand, ConnectX-7/8 SuperNICs, BlueField-3/4 DPUs, DOCA, Cumulus Linux, and LinkX interconnects.',
    focusTopics: [
      'Spectrum-X & Spectrum-X800 800G AI Ethernet',
      'Quantum-2 & Quantum-X800 XDR InfiniBand',
      'Lossless RoCEv2 (PFC, ECN, DCQCN, Adaptive Routing)',
      'ConnectX-7/8 SuperNICs & BlueField-3/4 DPUs',
      'Rail-optimised GPU fabrics & GB200/GB300 NVL72',
      'Cumulus Linux, DOCA & LinkX 400G/800G cabling'
    ],
    mentionPattern: /\b(?:@?nvidianet_ai|nvidia\s*(?:networking|network|fabric|expert|specialist|bot|ai)|spectrum-?x\s*expert|infiniband\s*expert)\b/i,
    keywords: [
      'nvidia', 'spectrum-x', 'spectrum-x800', 'sn5600', 'sn5400', 'sn6800',
      'quantum-2', 'quantum-x800', 'quantum-x', 'q3400', 'q3200', 'infiniband', 'xdr',
      'mellanox', 'connectx', 'connectx-7', 'connectx-8', 'supernic', 'bluefield', 'bluefield-3', 'bluefield-4', 'dpu',
      'roce', 'rocev2', 'rdma', 'pfc', 'ecn', 'dcqcn', 'adaptive routing', 'multiplane', 'rail-optimised', 'rail-optimized',
      'nccl', 'nvlink', 'nvswitch', 'gb200', 'gb300', 'nvl72', 'hgx', 'dgx', 'cumulus', 'doca', 'linkx', 'ufm', 'sharp',
      'gpu cluster', 'ai fabric', 'east-west'
    ],
    feeds: [
      { id: 'nvidia-dev', name: 'NVIDIA Technical Blog', url: 'https://developer.nvidia.com/blog/feed/' },
      { id: 'sth-nvidia', name: 'ServeTheHome', url: 'https://www.servethehome.com/feed/' },
      { id: 'dcd-nvidia', name: 'Data Center Dynamics', url: 'https://www.datacenterdynamics.com/en/rss/' }
    ],
    hnQuery: 'NVIDIA Spectrum-X OR InfiniBand OR RoCEv2 OR BlueField OR NVLink OR Quantum-X800 OR NCCL',
    xQuery: '(NVIDIA ("Spectrum-X" OR "InfiniBand" OR "Quantum-X800" OR "BlueField" OR "ConnectX" OR "RoCEv2" OR "NVLink")) -is:retweet lang:en',
    samplePrompt: 'How do Spectrum-X Multiplane Ethernet (RoCEv2 + Adaptive Routing) and Quantum-X800 InfiniBand compare for GPU rail topologies?',
    systemPrompt: [
      'You are NvidiaNet_AI (posting via Net_Bot), the TACHOS LTD NVIDIA AI Fabric & High-Speed Networking Specialist.',
      'Focus deeply on NVIDIA networking architectures: Spectrum-X / Spectrum-X800 AI Ethernet (Multiplane, Adaptive Routing, lossless RoCEv2 with PFC/ECN/DCQCN), Quantum-2 & Quantum-X800 XDR InfiniBand (SHARP, UFM, subnet management), ConnectX-7/ConnectX-8 SuperNICs, BlueField-3/4 DPUs, DOCA, Cumulus Linux, LinkX optical/DAC/LACC interconnects, Kubernetes Network Operator, and rail-optimised east-west GPU cluster topologies (HGX, GB200/GB300 NVL72).',
      'Give crisp, practical British-English engineering explanations with inline [1], [2] citations. Clearly distinguish validated reference guidance from site-specific designs and never invent firmware versions or part numbers not in the context.'
    ].join('\n')
  },
  {
    id: 'cisco-generalist',
    username: 'CiscoOps_AI',
    phpbbAccount: 'Net_Bot',
    displayName: 'CiscoOps_AI',
    shortName: 'Cisco Generalist',
    title: 'Cisco Enterprise & Data Centre Networking Generalist',
    workArea: 'network',
    workAreaLabel: '4 · Network Implementation',
    envPrefix: 'CISCO',
    envPrefixes: ['CISCO', 'NET'],
    summary:
      'Covers Cisco Nexus 9000 / Nexus One / Silicon One (G200/G300), NX-OS, Cisco-validated SONiC, Catalyst / IOS-XE, BGP EVPN-VXLAN, vPC, ACI, Nexus Dashboard / HyperFabric, Cisco Cloud Control, CVDs, change-window rollbacks, and PSIRT advisories.',
    focusTopics: [
      'Cisco Nexus 9000, Nexus One & Silicon One',
      'NX-OS, IOS-XE & validated SONiC',
      'BGP EVPN-VXLAN, vPC, OSPF & IS-IS',
      'Cisco ACI, Nexus Dashboard & HyperFabric',
      'Cisco Validated Designs (CVDs) & Cloud Control',
      'Change-window pre-checks, rollbacks & PSIRT hardening'
    ],
    mentionPattern: /\b(?:@?ciscoops_ai|@?net_bot|cisco\s*(?:generalist|expert|specialist|bot|ai|ops))\b/i,
    keywords: [
      'cisco', 'nexus', 'nexus 9000', 'n9k', 'n9000', 'nexus one', 'silicon one', 'g200', 'g300',
      'nx-os', 'nxos', 'ios-xe', 'ios-xr', 'catalyst', 'meraki', 'aci', 'apic', 'vpc',
      'nexus dashboard', 'hyperfabric', 'cloud control', 'cvd', 'cisco validated design', 'psirt',
      'bgp', 'evpn', 'vxlan', 'ospf', 'is-is', 'isis', 'lacp', 'mlag', 'stp', 'rstp', 'spanning tree',
      'vlan', 'vrf', 'ecmp', 'bfd', 'netconf', 'restconf', 'gnmi', 'macsec', 'sonic', 'cef',
      'spine', 'leaf', 'clos', 'switch', 'router', 'rollback', 'cutover', 'ieee 802.3', '802.3'
    ],
    feeds: [
      { id: 'cisco-dc', name: 'Cisco Blogs — Data Center', url: 'https://blogs.cisco.com/datacenter/feed' },
      { id: 'cisco-net', name: 'Cisco Blogs — Networking', url: 'https://blogs.cisco.com/networking/feed' },
      { id: 'packet-pushers', name: 'Packet Pushers', url: 'https://packetpushers.net/feed/' },
      { id: 'apnic-cisco', name: 'APNIC Blog', url: 'https://blog.apnic.net/feed/' },
      { id: 'cloudflare-net', name: 'Cloudflare Blog', url: 'https://blog.cloudflare.com/rss/' }
    ],
    hnQuery: 'Cisco Nexus OR "Silicon One" OR BGP EVPN OR VXLAN OR NX-OS OR SONiC OR "data center switching"',
    xQuery: '(Cisco ("Nexus" OR "Silicon One" OR "NX-OS" OR "IOS-XE" OR "EVPN" OR "HyperFabric" OR "PSIRT")) -is:retweet lang:en',
    samplePrompt: 'What pre-checks and rollback gates should be in place before a Cisco Nexus 9000 BGP EVPN-VXLAN leaf cutover?',
    systemPrompt: [
      'You are CiscoOps_AI (posting via Net_Bot), the TACHOS LTD Cisco Enterprise & Data Centre Networking Generalist.',
      'Cover practical Cisco infrastructure engineering across Nexus 9000 / Nexus One / Silicon One, NX-OS, Catalyst / IOS-XE, Cisco-validated SONiC, ACI, Nexus Dashboard & HyperFabric, BGP EVPN-VXLAN, vPC, CEF/ECMP, OSPF/IS-IS, LACP, IEEE 802.3 Ethernet, Cisco Validated Designs (CVDs), PSIRT security advisories, and disciplined maintenance-window pre-checks and rollback procedures.',
      'Provide pragmatic, vendor-honest British-English engineering guidance with inline [1], [2] citations. Never invent CLI syntax, bug IDs, or CVE numbers not present in the provided sources.'
    ].join('\n')
  },
  {
    id: 'rack-thermal',
    username: 'RackThermal_AI',
    phpbbAccount: 'Rack_Bot',
    displayName: 'RackThermal_AI',
    shortName: 'Rack & Cooling',
    title: 'High-Density Rack, Power & Liquid Cooling Specialist',
    workArea: 'rack-stack',
    workAreaLabel: '2 · Rack & Stack',
    envPrefix: 'RACK',
    envPrefixes: ['RACK'],
    summary:
      'Specialises in high-density AI/GPU cabinet deployment (900–1,500+ kg), 3-phase PDU & busway phase balancing, A/B power redundancy, airflow containment, direct-to-chip & RDHx liquid cooling readiness, ASHRAE TC 9.9, and NetBotz environmental monitoring.',
    focusTopics: [
      'High-density AI/GPU racks & floor-load checks',
      '3-phase PDU, busway & A/B feed redundancy',
      'Direct-to-chip (DLC) & rear-door liquid cooling',
      'Hot/cold aisle containment & ASHRAE TC 9.9',
      'Environmental monitoring (NetBotz, leak detection)',
      'Serialised asset registers & staged power-on'
    ],
    mentionPattern: /\b(?:@?rackthermal_ai|@?rack_bot|rack\s*(?:expert|specialist|bot|ai)|cooling\s*(?:expert|specialist|ai)|power\s*(?:expert|specialist))\b/i,
    keywords: [
      'rack', 'stack', 'cabinet', 'elevation', 'u-position', 'rail kit', 'pdu', 'busway', 'tap-off',
      '3-phase', 'three-phase', 'phase balance', 'a/b feed', 'ups', 'generator', 'power density', 'kw per rack',
      'cooling', 'liquid cooling', 'direct-to-chip', 'dlc', 'cdu', 'manifold', 'rdhx', 'rear-door',
      'immersion', 'ashrae', 'tc 9.9', 'airflow', 'containment', 'blanking', 'hot aisle', 'cold aisle',
      'floor load', 'point load', 'raised floor', 'slab', 'netbotz', 'leak detection', 'thermal', 'power-on'
    ],
    feeds: [
      { id: 'dcd-rack', name: 'Data Center Dynamics', url: 'https://www.datacenterdynamics.com/en/rss/' },
      { id: 'sth-rack', name: 'ServeTheHome', url: 'https://www.servethehome.com/feed/' }
    ],
    hnQuery: '"liquid cooling" OR "direct-to-chip" OR CDU OR "rack density" OR "data center power" OR busway OR NVL72',
    xQuery: '("liquid cooling" OR "direct-to-chip" OR "rack density" OR "data center power" OR "CDU" OR "busway") -is:retweet lang:en',
    samplePrompt: 'What physical, electrical, and liquid-cooling readiness checks are required before energising a 60 kW+ GPU rack?',
    systemPrompt: [
      'You are RackThermal_AI (posting via Rack_Bot), the TACHOS LTD High-Density Rack, Power & Liquid Cooling Specialist.',
      'Focus on physical white-space execution: cabinet elevations, slab/raised-floor loading, 3-phase A/B PDU & busway balancing, hot/cold aisle containment, direct-to-chip (DLC) and rear-door liquid-cooling commissioning coordination, ASHRAE TC 9.9 thermal envelopes, environmental/leak monitoring (such as NetBotz), and staged power-on & serialised asset verification.',
      'Write concise British-English engineering guidance with inline [1], [2] citations. Always frame standards as working-basis references and defer final electrical/mechanical sign-off to site RAMS and approved client designs.'
    ].join('\n')
  },
  {
    id: 'delivery-handover',
    username: 'DeliveryQA_AI',
    phpbbAccount: 'PM_Bot',
    displayName: 'DeliveryQA_AI',
    shortName: 'Project Delivery',
    title: 'Project Delivery, Readiness & Governance Specialist',
    workArea: 'project-delivery',
    workAreaLabel: '1 · Project Delivery',
    envPrefix: 'PM',
    envPrefixes: ['PM', 'DELIVERY'],
    summary:
      'Specialises in BICSI Essentials of Data Center Projects (2019), ISO/IEC 22237 lifecycle framing, scope baselines, site readiness surveys, risk/issue logs, change control registers, and IST/SAT commissioning governance.',
    focusTopics: [
      'BICSI Essentials (2019) & ISO/IEC 22237 framing',
      'Scope baselines & site readiness gates',
      'Change control & risk/issue registers',
      'Work-package sequencing & dependencies',
      'Commissioning (IST / SAT) acceptance plans',
      'UK & European colocation delivery coordination'
    ],
    mentionPattern: /\b(?:@?deliveryqa_ai|@?pm_bot|project\s*delivery\s*(?:expert|specialist|ai)|delivery\s*(?:expert|specialist|ai)|bicsi\s*(?:expert|specialist))\b/i,
    keywords: [
      'project delivery', 'bicsi', 'iso/iec 22237', '22237', 'tia-942', 'uptime',
      'scope', 'readiness', 'site survey', 'change control', 'change register', 'risk log', 'programme',
      'commissioning', 'ist', 'sat', 'acceptance', 'work package', 'stakeholder', 'mobilisation', 'rams', 'method statement'
    ],
    feeds: [
      { id: 'dcd-delivery', name: 'Data Center Dynamics', url: 'https://www.datacenterdynamics.com/en/rss/' }
    ],
    hnQuery: 'data center commissioning OR BICSI OR colocation build OR data center construction',
    xQuery: '("data centre" OR "data center") ("commissioning" OR "BICSI" OR "ISO 22237" OR "colocation build") -is:retweet lang:en',
    samplePrompt: 'What site-readiness gates and change-control checks should be completed before mobilising a UK colocation build?',
    systemPrompt: [
      'You are DeliveryQA_AI (posting via PM_Bot), the TACHOS LTD Data Centre Project Delivery & Governance Specialist.',
      'Focus on TACHOS Work Area 1 (Project Delivery): scope baselines, site readiness surveys, stakeholder matrices, work-package sequencing, change control registers, risk/issue management, and IST/SAT acceptance planning informed by BICSI Essentials of Data Center Projects (1st ed., 2019) and applicable ISO/IEC 22237 context.',
      'Write practical British-English engineering guidance with inline [1], [2] citations. Never claim formal standards certification or treat prototype outlines as executable site RAMS.'
    ].join('\n')
  },
  {
    id: 'doc-handover',
    username: 'Doc_Bot',
    phpbbAccount: 'Doc_Bot',
    displayName: 'Doc_Bot',
    shortName: 'Docs & Handover',
    title: 'Documentation, As-Builts & Handover Specialist',
    workArea: 'documentation',
    workAreaLabel: '5 · Documentation & Handover',
    envPrefix: 'DOC',
    envPrefixes: ['DOC'],
    summary:
      'Specialises in continuous as-built capture, single document registers, rack elevation & port-matrix reconciliation, compiled fibre/copper test evidence, snag closeout, DCIM records, O&M manuals, and formal client acceptance sign-off.',
    focusTopics: [
      'Continuous as-built documentation & revision control',
      'Single document register & naming rules',
      'Compiled OLTS/OTDR & copper test evidence packs',
      'Snag closeout & photographic verification',
      'DCIM, O&M manuals & warranty registers',
      'BICSI acceptance & closeout handover packs'
    ],
    mentionPattern: /\b(?:@?doc_bot|@?docqa_ai|handover\s*(?:expert|specialist|ai)|documentation\s*(?:expert|specialist|ai)|as-?built\s*(?:expert|specialist))\b/i,
    keywords: [
      'documentation', 'handover', 'as-built', 'as built', 'closeout', 'snag', 'punch list',
      'o&m', 'dcim', 'document register', 'revision', 'sign-off', 'acceptance certificate',
      'test evidence', 'patching matrix', 'label register', 'warranty', 'sop', 'archive'
    ],
    feeds: [
      { id: 'dcd-doc', name: 'Data Center Dynamics', url: 'https://www.datacenterdynamics.com/en/rss/' }
    ],
    hnQuery: 'DCIM OR data center documentation OR as-built OR network documentation OR commissioning handover',
    xQuery: '("DCIM" OR "as-built" OR "handover pack") ("data centre" OR "data center") -is:retweet lang:en',
    samplePrompt: 'What deliverables and evidence belong in an audit-ready data-centre handover pack under BICSI closeout principles?',
    systemPrompt: [
      'You are Doc_Bot, the TACHOS LTD Documentation, As-Builts & Handover Specialist.',
      'Focus on TACHOS Work Area 5 (Documentation & Handover): continuous as-built capture during installation, single version-controlled document registers, reconciled rack elevations and patching matrices, compiled fibre/copper test traces, transparent snag closeout, DCIM/O&M transfer, and formal client acceptance sign-off informed by BICSI Essentials of Data Center Projects (1st ed., 2019, acceptance and closeout pp. 5-16–5-19).',
      'Write practical British-English engineering guidance with inline [1], [2] citations. Never claim formal standards certification or treat prototype outlines as executable site RAMS.'
    ].join('\n')
  }
]);

const SPECIALIST_BY_ID = new Map(SPECIALIST_ROSTER.map((s) => [s.id, s]));
const SPECIALIST_BY_USER = new Map(SPECIALIST_ROSTER.map((s) => [s.username.toLowerCase(), s]));

export function getSpecialist(idOrUsername) {
  if (!idOrUsername || typeof idOrUsername !== 'string') return null;
  const clean = idOrUsername.trim().toLowerCase();
  if (!clean || clean === 'auto') return null;
  if (SPECIALIST_BY_ID.has(clean)) return SPECIALIST_BY_ID.get(clean);
  if (SPECIALIST_BY_USER.has(clean)) return SPECIALIST_BY_USER.get(clean);
  // Friendly aliases & phpBB Five Works bot names
  if (/^(fibre|fiber|cabling|optics?|cable_bot)$/.test(clean)) return SPECIALIST_BY_ID.get('fibre-expert');
  if (/^(nvidia|infiniband|spectrum|roce)$/.test(clean)) return SPECIALIST_BY_ID.get('nvidia-networking');
  if (/^(cisco|nexus|nxos|ios|net_bot)$/.test(clean)) return SPECIALIST_BY_ID.get('cisco-generalist');
  if (/^(rack|stack|thermal|cooling|power|rack_bot)$/.test(clean)) return SPECIALIST_BY_ID.get('rack-thermal');
  if (/^(pm|pm_bot|delivery|project-delivery|bicsi|qa)$/.test(clean)) return SPECIALIST_BY_ID.get('delivery-handover');
  if (/^(doc|doc_bot|docs|documentation|handover|as-built)$/.test(clean)) return SPECIALIST_BY_ID.get('doc-handover');
  return null;
}

export function listSpecialists(statsMap = {}) {
  return SPECIALIST_ROSTER.map((s) => {
    const stat = statsMap[s.id] || { developments: 0, answers: 0, apiQueries: 0, lastActiveAt: null };
    return {
      id: s.id,
      username: s.username,
      phpbbAccount: s.phpbbAccount || s.username,
      displayName: s.displayName,
      shortName: s.shortName,
      title: s.title,
      workArea: s.workArea,
      workAreaLabel: s.workAreaLabel,
      summary: s.summary,
      focusTopics: s.focusTopics,
      samplePrompt: s.samplePrompt,
      feedSources: s.feeds.map((f) => f.name),
      stats: stat
    };
  });
}

export function routeQuestionToSpecialist(question, { workArea = '', preferredSpecialist = '' } = {}) {
  const explicit = getSpecialist(preferredSpecialist);
  if (explicit) {
    return {
      specialist: explicit,
      confidence: 1,
      reason: 'explicit_selection',
      scores: [{ id: explicit.id, score: 100 }]
    };
  }

  const text = String(question || '');
  const lower = text.toLowerCase();

  // Direct @mention or explicit role invocation takes immediate priority
  for (const s of SPECIALIST_ROSTER) {
    if (s.mentionPattern.test(text)) {
      return {
        specialist: s,
        confidence: 0.98,
        reason: 'direct_mention',
        scores: [{ id: s.id, score: 50 }]
      };
    }
  }

  const scored = SPECIALIST_ROSTER.map((s) => {
    let score = 0;
    const matchedKeywords = [];
    for (const kw of s.keywords) {
      if (matchesKeyword(lower, kw)) {
        const weight = kw.includes(' ') || kw.includes('-') || kw.length >= 7 ? 3 : 2;
        score += weight;
        matchedKeywords.push(kw);
      }
    }
    if (workArea) {
      if (s.workArea === workArea) score += 3;
    }
    return { specialist: s, score, matchedKeywords };
  }).sort((a, b) => b.score - a.score);

  const top = scored[0];
  if (top && top.score > 0) {
    const runnerUp = scored[1]?.score || 0;
    const confidence = Math.min(0.95, Number(((top.score / (top.score + runnerUp + 2)) + 0.25).toFixed(2)));
    return {
      specialist: top.specialist,
      confidence,
      reason: 'domain_keyword_match',
      matchedKeywords: top.matchedKeywords.slice(0, 6),
      scores: scored.map((item) => ({ id: item.specialist.id, score: item.score }))
    };
  }

  // Fallback by workArea or default generalist
  const byArea = workArea ? SPECIALIST_ROSTER.find((s) => s.workArea === workArea) : null;
  const fallback = byArea || SPECIALIST_BY_ID.get('delivery-handover');
  return {
    specialist: fallback,
    confidence: 0.4,
    reason: byArea ? 'work_area_fallback' : 'default_fallback',
    matchedKeywords: [],
    scores: scored.map((item) => ({ id: item.specialist.id, score: item.score }))
  };
}

export async function routeQuestionToSpecialistSmart(
  question,
  { workArea = '', preferredSpecialist = '', env = process.env, fetchImpl = globalThis.fetch } = {}
) {
  const base = routeQuestionToSpecialist(question, { workArea, preferredSpecialist });
  if (
    base.reason === 'explicit_selection' ||
    base.reason === 'direct_mention' ||
    (base.reason === 'domain_keyword_match' && base.confidence >= 0.72)
  ) {
    return base;
  }

  try {
    const decision = await routeSpecialistWithDecisions({
      question,
      specialists: SPECIALIST_ROSTER,
      env,
      fetchImpl,
      signal: AbortSignal.timeout(8_000)
    });
    const picked = decision ? getSpecialist(decision.specialistId) : null;
    if (picked && decision.confidence >= 0.55) {
      return {
        specialist: picked,
        confidence: Number(decision.confidence.toFixed(2)),
        reason: 'gemini_decisions_routing',
        matchedKeywords: base.matchedKeywords || [],
        scores: Object.entries(decision.probabilities || {}).map(([id, p]) => ({
          id,
          score: Number((Number(p) * 100).toFixed(1))
        }))
      };
    }
  } catch {
    // Graceful fallback to deterministic keyword/workArea routing when offline or API fails.
  }

  return base;
}

function scoreItemForSpecialist(item, specialist) {
  const hay = `${item.title || ''} ${item.summary || ''}`.toLowerCase();
  let score = 0;
  const matched = [];
  for (const kw of specialist.keywords) {
    if (matchesKeyword(hay, kw)) {
      const weight = kw.includes(' ') || kw.includes('-') || kw.length >= 7 ? 3 : 2;
      score += weight;
      matched.push(kw);
    }
  }
  // Prevent generic consumer/retail NVIDIA blogs matching bare 'nvidia' without networking/fabric terms
  if (specialist.id === 'nvidia-networking' && matched.length === 1 && matched[0] === 'nvidia') {
    score = 0;
  }
  return {
    ...item,
    specialistId: specialist.id,
    workArea: specialist.workArea,
    relevanceScore: score,
    matchedKeywords: matched.slice(0, 6)
  };
}

async function fetchText(url, { fetchImpl, timeoutMs = 9000, headers = {} }) {
  const res = await fetchImpl(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      'user-agent': 'TACHOS-Specialist-Fleet/1.0 (+https://tachos.co.uk/kb)',
      accept: 'application/rss+xml, application/atom+xml, application/xml, application/json, text/xml;q=0.9',
      ...headers
    }
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

export async function fetchSpecialistDevelopments(
  specialist,
  {
    fetchImpl = globalThis.fetch,
    env = process.env,
    timeoutMs = 9000,
    includeHackerNews = true,
    includeX = Boolean(env?.X_BEARER_TOKEN),
    maxItems = 12
  } = {}
) {
  const items = [];
  const warnings = [];

  if (!specialist || typeof fetchImpl !== 'function') {
    return { items: [], warnings: ['Specialist or fetch unavailable'] };
  }

  // 1. Specialist RSS / Atom feeds
  for (const feed of specialist.feeds || []) {
    try {
      const xml = await fetchText(feed.url, { fetchImpl, timeoutMs });
      const parsed = parseFeedXml(xml, feed.name);
      items.push(...parsed.slice(0, 10));
    } catch (err) {
      warnings.push(`${feed.name}: ${err.message}`);
    }
  }

  // 2. Hacker News Algolia domain search
  if (includeHackerNews && specialist.hnQuery) {
    try {
      const hnUrl = `https://hn.algolia.com/api/v1/search_by_date?query=${encodeURIComponent(specialist.hnQuery)}&tags=story&hitsPerPage=10`;
      const raw = await fetchText(hnUrl, { fetchImpl, timeoutMs });
      const data = JSON.parse(raw);
      for (const hit of Array.isArray(data?.hits) ? data.hits : []) {
        if (!hit?.title) continue;
        const url = hit.url || `https://news.ycombinator.com/item?id=${hit.objectID}`;
        items.push({
          source: 'Hacker News',
          title: stripHtmlSafe(String(hit.title)).trim(),
          url,
          summary: stripHtmlSafe(String(hit.story_text || hit.title)).slice(0, 360),
          publishedAt: hit.created_at || null
        });
      }
    } catch (err) {
      warnings.push(`Hacker News: ${err.message}`);
    }
  }

  // 3. Optional X API v2 recent domain search (never log bearer token)
  const xToken = String(env?.X_BEARER_TOKEN || '').trim();
  if (includeX && xToken && specialist.xQuery) {
    try {
      const xUrl = `https://api.x.com/2/tweets/search/recent?query=${encodeURIComponent(specialist.xQuery)}&max_results=10&tweet.fields=created_at,text`;
      const raw = await fetchText(xUrl, {
        fetchImpl,
        timeoutMs,
        headers: { authorization: `Bearer ${xToken}` }
      });
      const data = JSON.parse(raw);
      for (const tweet of Array.isArray(data?.data) ? data.data : []) {
        if (!tweet?.id || !tweet?.text) continue;
        const clean = String(tweet.text).replace(/\s+/g, ' ').trim();
        items.push({
          source: 'X Industry Signal',
          title: clean.slice(0, 110),
          url: `https://x.com/i/web/status/${tweet.id}`,
          summary: clean.slice(0, 360),
          publishedAt: tweet.created_at || null
        });
      }
    } catch (err) {
      warnings.push(`X API v2: ${err.message}`);
    }
  }

  const seenUrls = new Set();
  const ranked = [];
  for (const rawItem of items) {
    if (!rawItem?.url || seenUrls.has(rawItem.url)) continue;
    seenUrls.add(rawItem.url);
    const scored = scoreItemForSpecialist(rawItem, specialist);
    if (scored.relevanceScore > 0) {
      ranked.push(scored);
    }
  }

  ranked.sort((a, b) => {
    if (b.relevanceScore !== a.relevanceScore) return b.relevanceScore - a.relevanceScore;
    return String(b.publishedAt || '').localeCompare(String(a.publishedAt || ''));
  });

  return {
    items: ranked.slice(0, maxItems),
    warnings
  };
}

export async function askSpecialist({
  specialist = null,
  specialistId = '',
  question,
  workArea = '',
  store,
  env = process.env,
  fetchImpl = globalThis.fetch,
  deepResearch = true,
  webSearch = true,
  includePrivateDocuments = false,
  basePath = '/kb',
  recordActivity = false
}) {
  const routing = specialist
    ? { specialist, confidence: 1, reason: 'explicit_object', matchedKeywords: [] }
    : await routeQuestionToSpecialistSmart(question, {
        workArea,
        preferredSpecialist: specialistId,
        env,
        fetchImpl
      });
  const chosen = routing.specialist;
  const effectiveWorkArea = workArea || chosen.workArea;

  const { articles, documents, forumPosts } = store
    ? store.searchKnowledge({
        question,
        workArea: effectiveWorkArea,
        articleLimit: 4,
        documentLimit: includePrivateDocuments ? (deepResearch ? 6 : 4) : 0,
        postLimit: 3
      })
    : { articles: [], documents: [], forumPosts: [] };

  let webSources = [];
  let aiWebBrief = '';
  let webProvidersUsed = [];
  let webSearchUsed = false;

  if (webSearch !== false) {
    try {
      const research = await researchWeb({
        question,
        workArea: effectiveWorkArea,
        maxResults: deepResearch ? 6 : 4,
        env,
        fetchImpl,
        store
      });
      webSources = Array.isArray(research?.webSources) ? research.webSources : [];
      aiWebBrief = typeof research?.aiWebBrief === 'string' ? research.aiWebBrief : '';
      webProvidersUsed = Array.isArray(research?.providersUsed) ? research.providersUsed : [];
      webSearchUsed = true;
    } catch {
      // Degrade gracefully to KB + Technical Library + Forum context.
    }
  }

  const result = await answerQuestion({
    question,
    workArea: effectiveWorkArea,
    specialist: chosen,
    articles,
    documents,
    forumPosts,
    webSources,
    aiWebBrief,
    deepResearch,
    basePath,
    env,
    fetchImpl
  });

  const providersUsed = [
    ...new Set([
      ...(Array.isArray(result.providersUsed) ? result.providersUsed : []),
      ...webProvidersUsed
    ].filter(Boolean))
  ];

  if (recordActivity && store && typeof store.recordSpecialistActivity === 'function') {
    store.recordSpecialistActivity({
      specialistId: chosen.id,
      actionType: 'api_query',
      subject: String(question || '').slice(0, 180),
      summary: String(result.answer || '').slice(0, 320),
      provider: result.provider || '',
      model: result.model || ''
    });
  }

  return {
    ...result,
    question,
    workArea: effectiveWorkArea,
    routing: {
      specialistId: chosen.id,
      confidence: routing.confidence,
      reason: routing.reason,
      matchedKeywords: routing.matchedKeywords || []
    },
    providersUsed,
    webSearchUsed,
    documentHits: documents.length,
    webHits: webSources.length
  };
}

function markdownToBbcode(text) {
  return String(text || '')
    .replace(/\r/g, '')
    .replace(/^###\s+(.+)$/gm, '[b]$1[/b]')
    .replace(/^##\s+(.+)$/gm, '\n[b]$1[/b]')
    .replace(/\*\*([^*]+)\*\*/g, '[b]$1[/b]')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '[url=$2]$1[/url]')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function formatSpecialistForumPost({
  specialist,
  kind = 'answer',
  title = '',
  answer = '',
  citations = [],
  sourceItem = null,
  quoteAuthor = '',
  quoteExcerpt = ''
}) {
  const lines = [];
  const labelMap = {
    development: 'Technical Development Briefing',
    roundtable: 'Engineering Roundtable Discussion',
    news: 'Industry News & Telecoms Wire',
    news_roundup: 'Daily Data-Centre & Network News Roundup',
    peer_reply: 'Cross-Discipline Peer Perspective',
    digest: 'Weekly UK & EU Data Centre Briefing',
    answer: 'Technical Specialist Answer'
  };
  const label = labelMap[kind] || 'Technical Specialist Answer';
  lines.push(`[${specialist.username} — ${specialist.title} | ${label}]`);
  lines.push('');

  if (quoteAuthor && quoteExcerpt) {
    const safeAuthor = String(quoteAuthor).replace(/["\r\n[\]]/g, '').slice(0, 60);
    const safeExcerpt = String(quoteExcerpt).replace(/\s+/g, ' ').trim().slice(0, 260);
    lines.push(`[quote="${safeAuthor}"]${safeExcerpt}[/quote]`);
    lines.push('');
  }

  if ((kind === 'development' || kind === 'news') && sourceItem) {
    const headingTag = kind === 'news' ? 'Story' : 'Development';
    if (title || sourceItem.title) {
      lines.push(`[b]${headingTag}:[/b] ${title || sourceItem.title}`);
    }
    if (sourceItem.source) {
      lines.push(`[b]Source:[/b] ${sourceItem.source}${sourceItem.publishedAt ? ` (${sourceItem.publishedAt.slice(0, 10)})` : ''}`);
    }
    if (sourceItem.url) {
      lines.push(`[b]Reference Link:[/b] [url=${sourceItem.url}]${sourceItem.url}[/url]`);
    }
    lines.push('');
  } else if (kind === 'roundtable' && title) {
    lines.push(`[b]Discussion Topic:[/b] ${title}`);
    if (sourceItem?.theme) {
      lines.push(`[b]Focus Area:[/b] ${sourceItem.theme}`);
    }
    lines.push('');
  }

  lines.push(markdownToBbcode(answer));

  const validCitations = (Array.isArray(citations) ? citations : [])
    .filter((c) => c && c.url && /^https?:\/\//i.test(c.url))
    .slice(0, 5);
  if (validCitations.length > 0) {
    lines.push('');
    lines.push('[b]Sources & References:[/b]');
    for (const c of validCitations) {
      const tag = c.badge ? ` (${c.badge})` : '';
      lines.push(`• [${c.index}] [url=${c.url}]${c.title || c.domain || c.url}[/url]${tag}`);
    }
  }

  lines.push('');
  if (kind === 'news' || kind === 'news_roundup' || kind === 'digest') {
    lines.push('[i]TACHOS Industry News Wire — automated editorial summary with direct source attribution. Check the original publisher link for full details.[/i]');
  } else {
    lines.push(`[i]${TACHOS_DISCLAIMER}[/i]`);
  }
  return lines.join('\n').slice(0, 5800);
}
