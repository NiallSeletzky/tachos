/* TACHOS AI Technical Knowledge Base, Native Forum & Commercial Site Survey UI.
   Strict DOM construction only (createElement + textContent + validated URLs). */
(() => {
  'use strict';

  function resolveApiBase() {
    if (typeof document !== 'undefined') {
      const meta = document.querySelector('meta[name="tachos-kb-origin"]');
      const raw = meta ? String(meta.getAttribute('content') || '').trim() : '';
      if (raw) {
        try {
          const parsed = new URL(raw);
          const isHttps = parsed.protocol === 'https:';
          const isLocal =
            parsed.protocol === 'http:' &&
            (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost');
          if (isHttps || isLocal) {
            return `${parsed.origin}/kb/api/v1`;
          }
        } catch (_) {
          // Ignore malformed meta origin and fall back to same-origin /kb/api/v1
        }
      }
    }
    return '/kb/api/v1';
  }

  const API_BASE = resolveApiBase();
  const IS_CROSS_ORIGIN_API = API_BASE.startsWith('http');
  const CONTACT_EMAIL = 'info@tachos.co.uk';

  const WORK_AREA_META = {
    'project-delivery': { label: '1 · Project Delivery', short: '1 · Project Delivery', page: 'project-delivery.html' },
    'rack-stack': { label: '2 · Rack & Stack', short: '2 · Rack & Stack', page: 'rack-stack.html' },
    'cabling': { label: '3 · Cabling & Patch Management', short: '3 · Cabling', page: 'cabling.html' },
    'network': { label: '4 · Network Implementation', short: '4 · Network', page: 'network.html' },
    'documentation': { label: '5 · Documentation & Handover', short: '5 · Handover', page: 'documentation.html' },
    'handover': { label: '5 · Documentation & Handover', short: '5 · Handover', page: 'documentation.html' }
  };

  const WORKING_BASIS_TEXT =
    'Working basis: These TACHOS engineering guides are prototype outlines to adapt and approve for each contract — not executable site procedures or a claim of standards compliance. Always confirm against current client specifications, approved designs, site RAMS, and manufacturer instructions.';

  /* Grounded offline fallback guides derived directly from TACHOS's Five Works pages. */
  const SEEDED_ARTICLES = [
    {
      slug: 'project-delivery-readiness-and-change-control',
      title: 'Project Delivery: Site Readiness, Scope Baseline & Change Control',
      workArea: 'project-delivery',
      workAreaLabel: '1 · Project Delivery',
      status: 'engineer_verified',
      summary:
        'Plan and govern UK data-centre deployments from agreed scope, readiness surveys, and stakeholder responsibilities through controlled baseline changes to formal acceptance.',
      standards: ['BICSI Essentials (2019)', 'ISO/IEC 22237'],
      deliverables: [
        'Approved scope of work, exclusions, and responsibility matrix',
        'Site readiness survey notes, programme, and risk/issue log',
        'Traceable change register, daily progress logs, and acceptance plan'
      ],
      checklist: [
        'Confirm scope, exclusions, stakeholders, and measurable acceptance criteria before mobilisation.',
        'Survey site access, loading bays, power/cooling readiness, dependencies, and working constraints.',
        'Establish a single document register with owner, revision, approval status, and naming convention.',
        'Record every proposed change, assess programme and technical impact, obtain written approval, and update the baseline.'
      ],
      body:
        'Effective data-centre delivery starts well before engineers step onto the white-space floor. TACHOS structures project governance around an agreed scope baseline, clear site-readiness gates, and a single version-controlled document register.\n\nLifecycle and documentation practices draw on BICSI Essentials of Data Center Projects (1st ed., 2019 — change control and acceptance closeout) alongside client specifications and applicable ISO/IEC 22237 facility requirements.',
      sourceUrl: 'project-delivery.html',
      verifiedBy: 'TACHOS Engineering',
      updatedAt: '2026-11-26'
    },
    {
      slug: 'rack-and-stack-installation-standards',
      title: 'Rack & Stack: Physical Platform Preparation, Elevations & Asset Logging',
      workArea: 'rack-stack',
      workAreaLabel: '2 · Rack & Stack',
      status: 'engineer_verified',
      summary:
        'Prepare and install cabinets, compute, storage, and switching hardware strictly against approved rack elevations, airflow containment rules, load limits, and manufacturer instructions.',
      standards: ['Approved Rack Elevations', 'Site RAMS', 'Manufacturer Instructions'],
      deliverables: [
        'Updated as-built rack elevation drawings and verified asset register',
        'Goods-received inspection record and installation checklist',
        'Exception log, authorised power-on checks, and snag closeout list'
      ],
      checklist: [
        'Confirm site access, lifting equipment, ESD protection, and cabinet readiness before handling hardware.',
        'Validate goods received against the delivery inventory and approved rack-elevation U-positions.',
        'Check mechanical load ratings, hot/cold aisle airflow blanking, dual-feed PDU paths, and cable management.',
        'Record serial numbers, asset tags, physical locations, deviations for approval, and authorised power-on checks.'
      ],
      body:
        'Physical platform reliability depends on consistent mechanical execution and disciplined asset traceability. Every cabinet installation follows one agreed rack/U-position notation and equipment identifier scheme.\n\nEach installed unit is physically inspected, identified, checked for airflow and power-feed separation, and logged with exceptions escalated for client sign-off prior to energisation.',
      sourceUrl: 'rack-stack.html',
      verifiedBy: 'TACHOS Engineering',
      updatedAt: '2026-11-26'
    },
    {
      slug: 'structured-cabling-fibre-testing-patch-management',
      title: 'Cabling & Patch Management: Structured Routes, Labelling & Fibre Testing',
      workArea: 'cabling',
      workAreaLabel: '3 · Cabling & Patch Management',
      status: 'engineer_verified',
      summary:
        'Install, dress, label, inspect, and certify optical fibre and structured copper cabling against approved routes, port matrices, and agreed acceptance test plans.',
      standards: ['ISO/IEC 11801', 'ISO/IEC 14763-3', 'Port Matrix Standardisation'],
      deliverables: [
        'Verified cable schedule, patching matrix, and label register',
        'Fibre and copper test evidence plus defect/retest logs',
        'As-built containment route mark-ups and port occupancy records'
      ],
      checklist: [
        'Verify both physical endpoints, polarity/transceiver types, and approved containment routes before pulling or patching.',
        'Apply agreed cable IDs, durable endpoint labels, bend-radius discipline, and clean dressing practices.',
        'Inspect and clean optical end-faces before mating connectors; test links per agreed methods informed by ISO/IEC 14763-3.',
        'Log every pass/fail trace against the cable ID, rectify faults, retest to pass, and reconcile the patching matrix.'
      ],
      body:
        'Structured cabling links every layer of a data-centre deployment. TACHOS works from approved cable routes, port schedules, and labelling rules with ISO/IEC 11801 as a structured-cabling reference where applicable.\n\nOptical fibre inspection, cleaning, and loss/OTDR testing follow agreed client test plans informed by ISO/IEC 14763-3, keeping physical labels and the digital connection matrix synchronised through every approved change.',
      sourceUrl: 'cabling.html',
      verifiedBy: 'TACHOS Engineering',
      updatedAt: '2026-11-26'
    },
    {
      slug: 'network-implementation-change-windows-rollback',
      title: 'Network Implementation: Baselines, Change Windows & Rollback Validation',
      workArea: 'network',
      workAreaLabel: '4 · Network Implementation',
      status: 'engineer_verified',
      summary:
        'Deploy and validate switching, routing, and out-of-band infrastructure using authorised maintenance windows, pre-checks, documented rollback criteria, and service-acceptance tests.',
      standards: ['IEEE 802.3 Ethernet', 'Authorised Change Control', 'Rollback Criteria'],
      deliverables: [
        'Approved implementation runbook, pre-checks, and rollback plan',
        'Configuration/firmware version register and change execution record',
        'Validated connectivity, failover/redundancy test results, and updated topology'
      ],
      checklist: [
        'Confirm approved topology, IP/VLAN addressing plan, software baseline, and authorised change window.',
        'Capture pre-change telemetry, routing/switching tables, and verified out-of-band console access.',
        'Keep credentials and client configurations strictly within authorised private systems.',
        'Execute changes step-by-step, validate links and redundancy against acceptance criteria, or trigger documented rollback.'
      ],
      body:
        'Network cutovers demand predictable repeatability. Implementation starts from an approved topology, addressing plan, and standardised device/interface naming templates aligned to relevant IEEE 802.3 Ethernet requirements and vendor guidance.\n\nEvery change window pairs explicit pre-checks with unambiguous go/no-go rollback triggers so production services remain protected throughout commissioning.',
      sourceUrl: 'network.html',
      verifiedBy: 'TACHOS Engineering',
      updatedAt: '2026-11-26'
    },
    {
      slug: 'as-built-documentation-and-handover-pack',
      title: 'Documentation & Handover: Continuous As-Builts, Snag Closeout & Sign-Off',
      workArea: 'documentation',
      workAreaLabel: '5 · Documentation & Handover',
      status: 'engineer_verified',
      summary:
        'Maintain live as-built evidence throughout installation, close snags transparently, and transfer a controlled handover pack with signed client acceptance.',
      standards: ['BICSI Closeout (2019)', 'Controlled Revision Archive'],
      deliverables: [
        'Approved handover pack: as-built drawings, rack elevations, and patching matrix',
        'Compiled test evidence, snag closeout tracker, and signed acceptance certificate',
        'O&M information, warranties, controlled archive, and outstanding-action owners'
      ],
      checklist: [
        'Capture as-built changes continuously during installation rather than reconstructing records at the end.',
        'Audit the deliverables register against every clause of the agreed acceptance plan.',
        'Close open snags with photographic or test verification and obtain formal owner sign-off.',
        'Archive superseded revisions cleanly and hand over the final approved pack with warranty and O&M references.'
      ],
      body:
        'Documentation begins on day one of installation, not the afternoon before handover. Maintaining revision-controlled rack elevations, cable schedules, test traces, and change records continuously eliminates closeout bottlenecks.\n\nAt completion, TACHOS reconciles as-builts against the acceptance plan, closes snags with evidence, transfers agreed operating data, and records formal sign-off informed by BICSI project closeout guidance.',
      sourceUrl: 'documentation.html',
      verifiedBy: 'TACHOS Engineering',
      updatedAt: '2026-11-26'
    }
  ];

  /* =========================================================================
     Safe DOM & URL Helpers (strictly zero HTML string parsing)
     ========================================================================= */
  function el(tag, attrs, ...children) {
    const node = document.createElement(tag);
    if (attrs && typeof attrs === 'object') {
      for (const [k, v] of Object.entries(attrs)) {
        if (v === null || v === undefined || v === false) continue;
        if (k === 'className') {
          node.className = String(v);
        } else if (k === 'textContent') {
          node.textContent = String(v);
        } else if (k === 'dataset' && typeof v === 'object') {
          for (const [dk, dv] of Object.entries(v)) {
            if (dv !== null && dv !== undefined) node.dataset[dk] = String(dv);
          }
        } else if (k.startsWith('on') && typeof v === 'function') {
          node.addEventListener(k.slice(2).toLowerCase(), v);
        } else if (v === true) {
          node.setAttribute(k, '');
        } else {
          node.setAttribute(k, String(v));
        }
      }
    }
    for (const child of children) {
      if (child === null || child === undefined || child === false) continue;
      if (Array.isArray(child)) {
        for (const item of child) {
          if (item !== null && item !== undefined && item !== false) {
            node.appendChild(typeof item === 'string' ? document.createTextNode(item) : item);
          }
        }
      } else {
        node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
      }
    }
    return node;
  }

  function safeUrl(raw) {
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (/[\u0000-\u001f\u007f\\]/.test(trimmed)) return null;
    if (trimmed.startsWith('//')) return null;
    if (trimmed.startsWith('/') || /^[a-z0-9][a-z0-9._/-]*\.html(#[\w-]+)?$/i.test(trimmed)) {
      return trimmed;
    }
    try {
      const parsed = new URL(trimmed, window.location.origin);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.href;
      }
    } catch (_) {
      return null;
    }
    return null;
  }

  const HTML_ENTITY_MAP = {
    '&amp;': '&',
    '&lt;': '<',
    '&gt;': '>',
    '&quot;': '"',
    '&#39;': "'",
    '&#x27;': "'",
    '&apos;': "'",
    '&nbsp;': ' ',
    '&ndash;': '–',
    '&mdash;': '—',
    '&lsquo;': '‘',
    '&rsquo;': '’',
    '&ldquo;': '“',
    '&rdquo;': '”',
    '&hellip;': '…',
    '&pound;': '£',
    '&euro;': '€',
    '&middot;': '·',
    '&bull;': '•',
    '&times;': '×',
    '&deg;': '°',
    '&micro;': 'µ'
  };

  function decodeHtmlEntitiesOnce(str) {
    return String(str || '').replace(/&[a-z0-9#x]+;/gi, (m) => {
      const lower = m.toLowerCase();
      if (Object.prototype.hasOwnProperty.call(HTML_ENTITY_MAP, lower)) {
        return HTML_ENTITY_MAP[lower];
      }
      const dec = lower.match(/^&#(\d+);$/);
      if (dec) {
        const cp = Number(dec[1]);
        if (Number.isInteger(cp) && cp >= 0x20 && cp <= 0x10ffff && !(cp >= 0xd800 && cp <= 0xdfff)) {
          return String.fromCodePoint(cp);
        }
        return '';
      }
      const hex = lower.match(/^&#x([0-9a-f]+);$/);
      if (hex) {
        const cp = parseInt(hex[1], 16);
        if (Number.isInteger(cp) && cp >= 0x20 && cp <= 0x10ffff && !(cp >= 0xd800 && cp <= 0xdfff)) {
          return String.fromCodePoint(cp);
        }
        return '';
      }
      return m;
    });
  }

  function decodeHtmlEntities(str) {
    if (!str || typeof str !== 'string') return '';
    const p1 = decodeHtmlEntitiesOnce(str);
    return p1 === str || !p1.includes('&') ? p1 : decodeHtmlEntitiesOnce(p1);
  }

  const KNOWN_HTML_TAG_LIST =
    'p|br|div|span|b|strong|i|em|u|s|a|ul|ol|li|h[1-6]|blockquote|pre|code|table|thead|tbody|tr|td|th|img|hr|figure|figcaption|section|article|header|footer|nav|font|center|small|sup|sub|script|style|iframe|object|embed|svg|form|input|button';
  const KNOWN_HTML_TAG_STRIP_RE = new RegExp(`</?(?:${KNOWN_HTML_TAG_LIST})(?:\\s[^>]*)?/?>`, 'gi');
  const TRAILING_HTML_TAG_RE = new RegExp(`</?(?:${KNOWN_HTML_TAG_LIST})(?:\\s[^>]*)?$`, 'i');

  function normalizeRichInput(raw, opts) {
    const options = opts || {};
    let text = Array.isArray(raw) ? raw.join('\n\n') : String(raw || '');
    text = text.replace(/\r\n?/g, '\n');

    // Convert basic inline & block HTML safely to canonical Markdown before stripping unknown tags
    text = text
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>|<p\b[^>]*>/gi, '\n\n')
      .replace(/<li\b[^>]*>/gi, '\n- ')
      .replace(/<\/(?:li|ul|ol|div|tr)>/gi, '\n')
      .replace(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/gi, '\n\n## $1\n\n')
      .replace(/<(?:b|strong)\b[^>]*>([\s\S]*?)<\/(?:b|strong)>/gi, '**$1**')
      .replace(/<(?:i|em)\b[^>]*>([\s\S]*?)<\/(?:i|em)>/gi, '*$1*')
      .replace(/<code\b[^>]*>([\s\S]*?)<\/code>/gi, '`$1`')
      .replace(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, '[$2]($1)')
      .replace(KNOWN_HTML_TAG_STRIP_RE, ' ');

    // Decode entities (max 2 passes) then strip only explicit known HTML tag names (preserves <rack-id> / inequalities)
    text = decodeHtmlEntities(text)
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>|<p\b[^>]*>/gi, '\n\n')
      .replace(/<(?:b|strong)\b[^>]*>([\s\S]*?)<\/(?:b|strong)>/gi, '**$1**')
      .replace(/<(?:i|em)\b[^>]*>([\s\S]*?)<\/(?:i|em)>/gi, '*$1*')
      .replace(/<code\b[^>]*>([\s\S]*?)<\/code>/gi, '`$1`')
      .replace(KNOWN_HTML_TAG_STRIP_RE, ' ')
      .replace(TRAILING_HTML_TAG_RE, '');

    // Convert phpBB BBCode cleanly
    text = text
      .replace(/\[quote(?:="([^"]*)")?\]([\s\S]*?)\[\/quote\]/gi, (_, author, inner) => {
        const clean = String(inner || '').trim();
        if (!clean) return '';
        return `\n\n> ${author ? `**${author}:** ` : ''}${clean.replace(/\n+/g, ' ')}\n\n`;
      })
      .replace(/\[b\]([\s\S]*?)\[\/b\]/gi, '**$1**')
      .replace(/\[i\]([\s\S]*?)\[\/i\]/gi, '*$1*')
      .replace(/\[code\]([\s\S]*?)\[\/code\]/gi, '`$1`')
      .replace(/\[url=([^\]]+)\]([\s\S]*?)\[\/url\]/gi, '[$2]($1)')
      .replace(/\[url\]([\s\S]*?)\[\/url\]/gi, '[$1]($1)')
      .replace(/\[\*\]/g, '\n- ')
      .replace(/\[\/?(?:b|i|u|s|code|quote|list|color|size|url)(?:=[^\]]*)?\]/gi, '')
      .replace(/\[(?:url|quote|b|i|code)(?:=[^\]]*)?$/i, '');

    // Strip bot headers & ensure headings always have clean paragraph breaks
    text = text
      .replace(/^\[(?:[A-Za-z0-9_]+(?:_AI|_Bot)|TACHOS\s+AI\s+Technical\s+Assistant)[^\]]*\]\s*/gim, '')
      .replace(/([^\n])\n(#{1,4}\s+)/g, '$1\n\n$2')
      .replace(/(#{1,4}[^\n]+)\n([^\n])/g, '$1\n\n$2');

    if (options.omitWorkingBasis) {
      text = text.replace(/\n{0,2}#{1,4}\s*Working Basis[\s\S]*$/i, '').trim();
    }

    return text.replace(/\n{3,}/g, '\n\n').trim();
  }

  function toPlainExcerpt(raw, maxLen) {
    const preCleaned = String(raw || '').replace(/^AI-drafted engineering summary\s*\([^)]*\):\s*/i, '');
    let text = normalizeRichInput(preCleaned, { omitWorkingBasis: false });
    text = text
      .replace(/^\[(?:Fibre Expert|NVIDIA Networking|Cisco Generalist|Rack & Cooling|Project Delivery|Docs & Handover|Industry News|News)\]\s*/i, '')
      .replace(/^#{1,4}\s+/gm, '')
      .replace(/^>\s*/gm, '')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/\*([^*]+)\*/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\s+/g, ' ')
      .trim();
    if (!maxLen || text.length <= maxLen) return text;
    const cut = text.slice(0, maxLen - 1);
    const sp = cut.lastIndexOf(' ');
    return `${(sp > maxLen * 0.65 ? cut.slice(0, sp) : cut).replace(/[,:;.\-\s]+$/, '')}…`;
  }

  function formatShortStandard(raw) {
    const clean = toPlainExcerpt(raw || '', 80);
    if (!clean) return '';
    const trimmed = clean
      .replace(/\s*[—–-]\s+.*$/, '')
      .replace(/,\s*1st\s+ed\.\s*\((\d{4})\).*$/i, ' ($1)')
      .replace(/\s*\([^)]{18,}\).*$/, '')
      .trim();
    return trimmed.length <= 26 ? trimmed : `${trimmed.slice(0, 25).trimEnd()}…`;
  }

  function appendInlineDom(parent, text, depth) {
    const level = depth || 0;
    const str = String(text || '');
    const tokenRe = /`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*|\*([^*\n]+)\*|(https?:\/\/[^\s<>)\]]+)/g;
    let lastIdx = 0;
    let match;
    while ((match = tokenRe.exec(str)) !== null) {
      if (match.index > lastIdx) {
        parent.appendChild(document.createTextNode(str.slice(lastIdx, match.index)));
      }
      if (match[1] !== undefined) {
        parent.appendChild(el('code', { className: 'tk-rich-code', textContent: match[1] }));
      } else if (match[2] !== undefined && match[3] !== undefined) {
        const href = safeUrl(match[3]);
        if (href) {
          const isExt = /^https?:\/\//i.test(href);
          parent.appendChild(
            el('a', {
              className: 'tk-rich-link',
              href,
              target: isExt ? '_blank' : null,
              rel: isExt ? 'noopener noreferrer' : null,
              textContent: match[2]
            })
          );
        } else {
          parent.appendChild(document.createTextNode(match[2]));
        }
      } else if (match[4] !== undefined) {
        const strong = el('strong');
        if (level < 2) {
          appendInlineDom(strong, match[4], level + 1);
        } else {
          strong.textContent = match[4];
        }
        parent.appendChild(strong);
      } else if (match[5] !== undefined) {
        parent.appendChild(el('em', { textContent: match[5] }));
      } else if (match[6] !== undefined) {
        const rawUrl = match[6].replace(/[.,;!?]+$/, '');
        const trailing = match[6].slice(rawUrl.length);
        const href = safeUrl(rawUrl);
        if (href) {
          let label = rawUrl;
          try {
            const u = new URL(href);
            label = rawUrl.length > 48 ? `${u.hostname.replace(/^www\./, '')}${u.pathname.slice(0, 24)}…` : rawUrl;
          } catch (_) {
            label = rawUrl;
          }
          parent.appendChild(
            el('a', {
              className: 'tk-rich-link',
              href,
              target: '_blank',
              rel: 'noopener noreferrer',
              textContent: label
            })
          );
        } else {
          parent.appendChild(document.createTextNode(rawUrl));
        }
        if (trailing) parent.appendChild(document.createTextNode(trailing));
      }
      lastIdx = tokenRe.lastIndex;
    }
    if (lastIdx < str.length) {
      parent.appendChild(document.createTextNode(str.slice(lastIdx)));
    }
  }

  function renderRichText(container, raw, opts) {
    const normalized = normalizeRichInput(raw, opts);
    if (!normalized) {
      container.appendChild(el('p', { className: 'tk-rich-p', textContent: 'No detailed notes available.' }));
      return;
    }

    const lines = normalized.split('\n');
    let i = 0;
    while (i < lines.length) {
      const trimmed = lines[i].trim();
      if (!trimmed) {
        i += 1;
        continue;
      }
      const headingMatch = trimmed.match(/^#{1,4}\s+(.+)$/);
      if (headingMatch) {
        const h = el('h5', { className: 'tk-rich-h' });
        appendInlineDom(h, headingMatch[1].trim(), 0);
        container.appendChild(h);
        i += 1;
        continue;
      }
      if (trimmed.startsWith('> ')) {
        const q = el('blockquote', { className: 'tk-rich-quote' });
        const qLines = [];
        while (i < lines.length && lines[i].trim().startsWith('> ')) {
          qLines.push(lines[i].trim().slice(2));
          i += 1;
        }
        appendInlineDom(q, qLines.join(' '), 0);
        container.appendChild(q);
        continue;
      }
      if (/^[-*•]\s+/.test(trimmed)) {
        const ul = el('ul', { className: 'tk-rich-list' });
        while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
          const li = el('li');
          appendInlineDom(li, lines[i].trim().replace(/^[-*•]\s+/, ''), 0);
          ul.appendChild(li);
          i += 1;
        }
        container.appendChild(ul);
        continue;
      }
      if (/^\d+\.\s+/.test(trimmed)) {
        const ol = el('ol', { className: 'tk-rich-list' });
        while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
          const li = el('li');
          appendInlineDom(li, lines[i].trim().replace(/^\d+\.\s+/, ''), 0);
          ol.appendChild(li);
          i += 1;
        }
        container.appendChild(ol);
        continue;
      }
      const paraLines = [];
      while (
        i < lines.length &&
        lines[i].trim() &&
        !/^#{1,4}\s+/.test(lines[i].trim()) &&
        !lines[i].trim().startsWith('> ') &&
        !/^[-*•]\s+/.test(lines[i].trim()) &&
        !/^\d+\.\s+/.test(lines[i].trim())
      ) {
        paraLines.push(lines[i].trim());
        i += 1;
      }
      const p = el('p', { className: 'tk-rich-p' });
      appendInlineDom(p, paraLines.join(' '), 0);
      container.appendChild(p);
    }
  }

  function formatDateUK(value) {
    if (!value) return '';
    try {
      const d = new Date(value);
      if (Number.isNaN(d.getTime())) return String(value);
      return new Intl.DateTimeFormat('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric'
      }).format(d);
    } catch (_) {
      return String(value);
    }
  }

  function formatDateTimeUK(value) {
    if (!value) return '';
    try {
      const d = new Date(value);
      if (Number.isNaN(d.getTime())) return String(value);
      return new Intl.DateTimeFormat('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      }).format(d);
    } catch (_) {
      return String(value);
    }
  }

  function appendParagraphs(container, text, opts) {
    renderRichText(container, text, opts);
  }

  async function fetchJson(url, options = {}, timeoutMs = 8000) {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      const res = await fetch(url, {
        credentials: IS_CROSS_ORIGIN_API ? 'include' : 'same-origin',
        ...options,
        headers: {
          Accept: 'application/json',
          ...(options.headers || {})
        },
        signal: controller ? controller.signal : undefined
      });
      let data = null;
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        data = await res.json();
      } else {
        const text = await res.text();
        try {
          data = JSON.parse(text);
        } catch (_) {
          data = null;
        }
      }
      if (!res.ok) {
        const err = new Error((data && (data.error || data.message)) || `HTTP ${res.status}`);
        err.status = res.status;
        err.data = data;
        throw err;
      }
      if (!data || typeof data !== 'object') {
        throw new Error('Unexpected non-JSON response');
      }
      return data;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function workAreaLabelFor(article) {
    if (article.workAreaLabel) return article.workAreaLabel;
    const meta = WORK_AREA_META[article.workArea];
    return meta ? meta.label : 'General Infrastructure';
  }

  function normalizeWorkArea(key) {
    if (!key) return '';
    const lower = String(key).toLowerCase().trim();
    if (lower === 'handover') return 'documentation';
    return lower;
  }

  function createStatusBadge(status) {
    if (status === 'ai_drafted') {
      return el('span', {
        className: 'tk-badge tk-badge--ai',
        textContent: '✦ AI-Drafted (Pending Review)'
      });
    }
    return el('span', {
      className: 'tk-badge tk-badge--verified',
      textContent: '✓ Engineer Verified'
    });
  }

  /* =========================================================================
     State
     ========================================================================= */
  const state = {
    kbOnline: false,
    kbStats: null,
    engineerMode: false,
    engineerAuthConfigured: false,
    articles: SEEDED_ARTICLES.slice(),
    articleFilter: {
      workArea: '',
      status: '',
      q: ''
    },
    articlePage: 1,
    forumOnline: false,
    forumUrl: '/forum/',
    boards: [],
    topics: [],
    selectedBoardId: '',
    activeDrawer: null,
    lastFocus: null,
    currentTopic: null
  };

  /* =========================================================================
     Drawer / Modal Focus Management
     ========================================================================= */
  function closeActiveDrawer() {
    if (!state.activeDrawer) return;
    state.activeDrawer.hidden = true;
    state.activeDrawer = null;
    document.body.classList.remove('tk-modal-open');
    if (state.lastFocus && typeof state.lastFocus.focus === 'function') {
      state.lastFocus.focus();
    }
    state.lastFocus = null;
  }

  function openDrawer(backdropEl, triggerEl) {
    if (state.activeDrawer && state.activeDrawer !== backdropEl) {
      state.activeDrawer.hidden = true;
    }
    state.lastFocus = triggerEl || document.activeElement;
    state.activeDrawer = backdropEl;
    backdropEl.hidden = false;
    document.body.classList.add('tk-modal-open');
    const closeBtn = backdropEl.querySelector('[data-close-drawer]');
    if (closeBtn) closeBtn.focus();
  }

  document.addEventListener('keydown', (evt) => {
    if (evt.key === 'Escape' && state.activeDrawer) {
      evt.preventDefault();
      closeActiveDrawer();
    }
  });

  function wireDrawerChrome(backdropEl) {
    if (!backdropEl) return;
    backdropEl.addEventListener('click', (evt) => {
      if (evt.target === backdropEl) closeActiveDrawer();
    });
    const closeBtns = backdropEl.querySelectorAll('[data-close-drawer]');
    for (const btn of closeBtns) {
      btn.addEventListener('click', () => closeActiveDrawer());
    }
  }

  /* =========================================================================
     1. Knowledge Base — Consolidated Engineering Register & Reader Drawer
     ========================================================================= */
  const kbGrid = document.getElementById('kb-articles-grid');
  const kbPagination = document.getElementById('kb-pagination');
  const kbCountStatus = document.getElementById('kb-count-status');
  const kbSourceMode = document.getElementById('kb-source-mode');
  const kbSearchInput = document.getElementById('kb-search-input');
  const kbWorkFilterBtns = Array.from(document.querySelectorAll('#kb-work-filters [data-work-filter]'));
  const kbStatusFilterBtns = Array.from(document.querySelectorAll('#kb-status-filters [data-status-filter]'));

  const readerBackdrop = document.getElementById('kb-article-reader');
  const readerMeta = document.getElementById('kb-reader-meta');
  const readerTitle = document.getElementById('kb-reader-title');
  const readerSubtitle = document.getElementById('kb-reader-subtitle');
  const readerBody = document.getElementById('kb-reader-body');
  const readerFooter = document.getElementById('kb-reader-footer');

  const WORK_AREA_CODE_MAP = {
    'project-delivery': { code: 'WA-01', order: 1 },
    'rack-stack': { code: 'WA-02', order: 2 },
    cabling: { code: 'WA-03', order: 3 },
    network: { code: 'WA-04', order: 4 },
    documentation: { code: 'WA-05', order: 5 }
  };

  function workAreaMetaFor(article) {
    const key = normalizeWorkArea(article.workArea || '');
    return WORK_AREA_CODE_MAP[key] || { code: 'WA-00', order: 9 };
  }

  function sortArticlesForRegister(list) {
    return list.slice().sort((a, b) => {
      const aVer = a.status === 'engineer_verified' ? 0 : 1;
      const bVer = b.status === 'engineer_verified' ? 0 : 1;
      if (aVer !== bVer) return aVer - bVer;
      const aOrd = workAreaMetaFor(a).order;
      const bOrd = workAreaMetaFor(b).order;
      if (aVer === 0 && aOrd !== bOrd) return aOrd - bOrd;
      return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
    });
  }

  function getRegisterPageSize() {
    return typeof window !== 'undefined' && window.innerWidth <= 680 ? 6 : 8;
  }

  function filterArticlesLocally(list) {
    const { workArea, status, q } = state.articleFilter;
    const needle = q.trim().toLowerCase();
    return list.filter((art) => {
      if (workArea && normalizeWorkArea(art.workArea) !== normalizeWorkArea(workArea)) {
        return false;
      }
      if (status && art.status !== status) {
        return false;
      }
      if (needle) {
        const hay = [
          art.title,
          art.summary,
          art.body,
          workAreaLabelFor(art),
          ...(Array.isArray(art.standards) ? art.standards : []),
          ...(Array.isArray(art.deliverables) ? art.deliverables : [])
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }

  function renderArticles(rawList) {
    if (!kbGrid) return;
    kbGrid.replaceChildren();
    const sorted = sortArticlesForRegister(Array.isArray(rawList) ? rawList : []);
    const total = sorted.length;
    const verifiedCount = sorted.filter((a) => a.status === 'engineer_verified').length;
    const draftCount = total - verifiedCount;

    if (kbCountStatus) {
      if (!total) {
        kbCountStatus.textContent = '0 GUIDES MATCH';
      } else if (verifiedCount > 0 && draftCount > 0) {
        kbCountStatus.textContent = `${total} GUIDES · ${verifiedCount} VERIFIED · ${draftCount} AI`;
      } else if (verifiedCount === total) {
        kbCountStatus.textContent = `${total} ENGINEER-VERIFIED ${total === 1 ? 'GUIDE' : 'GUIDES'}`;
      } else {
        kbCountStatus.textContent = `${total} AI-DRAFTED ${total === 1 ? 'NOTE' : 'NOTES'}`;
      }
    }

    if (!total) {
      if (kbPagination) kbPagination.hidden = true;
      const msg =
        state.articleFilter.status === 'ai_drafted' && !state.kbOnline
          ? 'No AI-drafted articles are queued in static fallback mode. Live community drafts appear automatically once the /kb/ service is active.'
          : 'No technical guides match the current filters. Try clearing your filter or asking the Technical Assistant above.';
      kbGrid.appendChild(
        el(
          'li',
          { className: 'kb-empty' },
          el('p', { textContent: msg }),
          el('button', {
            type: 'button',
            className: 'tk-btn tk-btn--ghost tk-btn--sm',
            textContent: 'Reset filters',
            onClick: () => {
              state.articleFilter = { workArea: '', status: '', q: '' };
              state.articlePage = 1;
              if (kbSearchInput) kbSearchInput.value = '';
              syncFilterButtons();
              loadArticles();
            }
          })
        )
      );
      return;
    }

    const pageSize = getRegisterPageSize();
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    if (state.articlePage > totalPages) state.articlePage = totalPages;
    if (state.articlePage < 1) state.articlePage = 1;
    const startIdx = (state.articlePage - 1) * pageSize;
    const pageItems = sorted.slice(startIdx, startIdx + pageSize);

    for (const article of pageItems) {
      const waMeta = workAreaMetaFor(article);
      const isAi = article.status === 'ai_drafted';
      const cleanTitle = toPlainExcerpt(article.title || 'Technical Guide', 140) || 'Technical Guide';
      const cleanSummary = toPlainExcerpt(article.summary || '', 140);
      const primaryStd =
        Array.isArray(article.standards) && article.standards.length > 0
          ? formatShortStandard(article.standards[0])
          : '';
      const extraStdCount =
        Array.isArray(article.standards) && article.standards.length > 1
          ? article.standards.length - 1
          : 0;

      const compactBadge = isAi
        ? el('span', {
            className: 'tk-badge tk-badge--ai',
            title: 'AI-Drafted (Pending Engineer Verification)',
            textContent: '✦ AI Draft'
          })
        : el('span', {
            className: 'tk-badge tk-badge--verified',
            title: 'Engineer Verified TACHOS Guide',
            textContent: '✓ Verified'
          });

      const row = el(
        'li',
        { className: `kb-row${isAi ? ' kb-row--ai' : ''}` },
        el('span', { className: 'kb-row__code', title: workAreaLabelFor(article), textContent: waMeta.code }),
        el(
          'div',
          { className: 'kb-row__main' },
          el(
            'h3',
            { className: 'kb-row__heading' },
            el('button', {
              type: 'button',
              className: 'kb-row__trigger',
              textContent: cleanTitle,
              onClick: (evt) => openArticleReader(article, evt.currentTarget)
            })
          ),
          cleanSummary ? el('p', { className: 'kb-row__summary', textContent: cleanSummary }) : null
        ),
        el(
          'div',
          { className: 'kb-row__std' },
          primaryStd ? el('span', { className: 'kb-std-chip', title: article.standards[0], textContent: primaryStd }) : null,
          extraStdCount > 0 ? el('span', { className: 'tk-post__time', textContent: `+${extraStdCount}` }) : null
        ),
        el('div', { className: 'kb-row__badge' }, compactBadge),
        el('span', {
          className: 'kb-row__date',
          textContent: article.updatedAt ? formatDateUK(article.updatedAt) : ''
        }),
        el('span', { className: 'kb-row__chev', 'aria-hidden': 'true', textContent: '→' })
      );

      kbGrid.appendChild(row);
    }

    if (kbPagination) {
      if (totalPages <= 1) {
        kbPagination.hidden = true;
        kbPagination.replaceChildren();
      } else {
        kbPagination.hidden = false;
        const endNum = Math.min(startIdx + pageItems.length, total);
        kbPagination.replaceChildren(
          el('span', { textContent: `Showing ${startIdx + 1}–${endNum} of ${total} guides` }),
          el(
            'div',
            { className: 'kb-index__pager-btns' },
            el('button', {
              type: 'button',
              className: 'tk-btn tk-btn--ghost tk-btn--sm',
              disabled: state.articlePage <= 1,
              textContent: '← Prev',
              onClick: () => {
                if (state.articlePage > 1) {
                  state.articlePage -= 1;
                  renderArticles(sorted);
                }
              }
            }),
            el('span', { textContent: `Page ${state.articlePage} of ${totalPages}` }),
            el('button', {
              type: 'button',
              className: 'tk-btn tk-btn--ghost tk-btn--sm',
              disabled: state.articlePage >= totalPages,
              textContent: 'Next →',
              onClick: () => {
                if (state.articlePage < totalPages) {
                  state.articlePage += 1;
                  renderArticles(sorted);
                }
              }
            })
          )
        );
      }
    }
  }

  async function openArticleReader(articleSummary, triggerEl) {
    if (!readerBackdrop || !readerBody || !readerTitle) return;

    let article = articleSummary;
    renderArticleReaderContent(article, false);
    openDrawer(readerBackdrop, triggerEl);

    if (state.kbOnline && articleSummary.slug) {
      try {
        const res = await fetchJson(`${API_BASE}/articles/${encodeURIComponent(articleSummary.slug)}`, {}, 6000);
        if (res && res.article) {
          article = res.article;
          renderArticleReaderContent(article, false);
        }
      } catch (_) {
        /* Retain summary payload already rendered cleanly. */
      }
    }
  }

  function renderArticleReaderContent(article) {
    readerMeta.replaceChildren(
      el('span', { className: 'tk-badge tk-badge--work', textContent: workAreaLabelFor(article) }),
      createStatusBadge(article.status)
    );

    if (article.verifiedBy && article.status === 'engineer_verified') {
      readerMeta.appendChild(
        el('span', {
          className: 'tk-badge tk-badge--community',
          textContent: `Reviewed by ${article.verifiedBy}`
        })
      );
    }

    readerTitle.textContent = toPlainExcerpt(article.title || 'Technical Guide', 180) || 'Technical Guide';
    readerSubtitle.textContent = toPlainExcerpt(article.summary || '', 280);

    readerBody.replaceChildren();

    if (Array.isArray(article.standards) && article.standards.length) {
      const pills = article.standards.map((std) =>
        el('span', { className: 'kb-std-pill', textContent: toPlainExcerpt(std, 200) })
      );
      readerBody.appendChild(
        el(
          'div',
          { className: 'tk-reader-section', style: 'margin-top:0' },
          el('h4', { textContent: 'Referenced Standards & Baselines' }),
          el('div', { className: 'kb-card__standards' }, pills)
        )
      );
    }

    if (article.body) {
      const bodyWrap = el('div', { className: 'tk-reader-body' });
      appendParagraphs(bodyWrap, article.body, { omitWorkingBasis: true });
      readerBody.appendChild(
        el(
          'div',
          { className: 'tk-reader-section' },
          el('h4', { textContent: 'Engineering Guidance' }),
          bodyWrap
        )
      );
    }

    if (Array.isArray(article.deliverables) && article.deliverables.length) {
      readerBody.appendChild(
        el(
          'div',
          { className: 'tk-reader-section' },
          el('h4', { textContent: 'Key Deliverables' }),
          el(
            'ul',
            { className: 'tk-list' },
            article.deliverables.map((item) => el('li', { textContent: item }))
          )
        )
      );
    }

    if (Array.isArray(article.checklist) && article.checklist.length) {
      readerBody.appendChild(
        el(
          'div',
          { className: 'tk-reader-section' },
          el('h4', { textContent: 'Site Execution Checklist' }),
          el(
            'ul',
            { className: 'tk-checklist' },
            article.checklist.map((item) =>
              el(
                'li',
                null,
                el('span', { className: 'tk-checklist__mark', 'aria-hidden': 'true', textContent: '✓' }),
                el('span', { textContent: item })
              )
            )
          )
        )
      );
    }

    const workingBasisNote = el(
      'div',
      {
        className:
          article.status === 'ai_drafted' ? 'tk-note-box tk-note-box--warn' : 'tk-note-box'
      },
      el('strong', {
        textContent:
          article.status === 'ai_drafted'
            ? 'AI-Drafted Technical Note (Pending Engineer Review): '
            : 'Working basis: '
      }),
      article.status === 'ai_drafted'
        ? 'This guide was synthesised from TACHOS technical discussions and awaits formal sign-off by a TACHOS engineer. Verify against approved client designs, site RAMS, and manufacturer specifications before execution.'
        : WORKING_BASIS_TEXT.replace(/^Working basis:\s*/i, '')
    );
    readerBody.appendChild(workingBasisNote);

    /* Footer: source links + commercial survey CTA */
    readerFooter.replaceChildren();
    const linksWrap = el('div', { className: 'kb-pills' });

    const validatedSource = safeUrl(article.sourceUrl);
    if (validatedSource) {
      const isExternal = /^https?:\/\//i.test(validatedSource);
      linksWrap.appendChild(
        el('a', {
          className: 'tk-btn tk-btn--ghost tk-btn--sm',
          href: validatedSource,
          target: isExternal ? '_blank' : null,
          rel: isExternal ? 'noopener noreferrer' : null,
          textContent: validatedSource.endsWith('.html') ? 'Open Five Works page →' : 'View source reference ↗'
        })
      );
    }

    if (article.sourceForumTopicId) {
      linksWrap.appendChild(
        el('button', {
          type: 'button',
          className: 'tk-btn tk-btn--ghost tk-btn--sm',
          textContent: 'Read forum thread →',
          onClick: () => {
            openForumThread(article.sourceForumTopicId, null);
          }
        })
      );
    }

    const surveyBtn = el('button', {
      type: 'button',
      className: 'tk-btn tk-btn--primary tk-btn--sm',
      textContent: 'Request a Site Survey for this work area',
      onClick: () => {
        openSurveyModal(normalizeWorkArea(article.workArea), null);
      }
    });

    readerFooter.appendChild(linksWrap);
    readerFooter.appendChild(surveyBtn);
  }

  function syncFilterButtons() {
    for (const btn of kbWorkFilterBtns) {
      const active = btn.dataset.workFilter === state.articleFilter.workArea;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    for (const btn of kbStatusFilterBtns) {
      const active = btn.dataset.statusFilter === state.articleFilter.status;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  }

  function updateKbSourceMode() {
    if (!kbSourceMode) return;
    if (!state.kbOnline) {
      kbSourceMode.textContent = 'Five Works Reference Mode (static fallback)';
      return;
    }
    const guideCount =
      state.kbStats && typeof state.kbStats.articles === 'number'
        ? state.kbStats.articles
        : state.articles.length;
    const guideLabel = guideCount === 1 ? '1 guide' : `${guideCount} guides`;
    if (state.engineerMode && state.kbStats && typeof state.kbStats.documents === 'number') {
      const docCount = state.kbStats.documents;
      const docLabel = docCount === 1 ? '1 private Drive doc' : `${docCount} private Drive docs`;
      kbSourceMode.textContent = `Live Knowledge Base · ${guideLabel} · ${docLabel}`;
    } else {
      kbSourceMode.textContent = `Live Knowledge Base · ${guideLabel} connected`;
    }
  }

  const kbAssistantBadge = document.getElementById('kb-assistant-badge');
  const kbResearchToggleLabel = document.getElementById('kb-research-toggle-label');
  const engineerToggleBtn = document.getElementById('kb-engineer-toggle');
  const engineerPanel = document.getElementById('kb-engineer-panel');
  const engineerLoginForm = document.getElementById('kb-engineer-login-form');
  const engineerPasscodeInput = document.getElementById('kb-engineer-passcode');
  const engineerSubmitBtn = document.getElementById('kb-engineer-submit');
  const engineerCancelBtn = document.getElementById('kb-engineer-cancel');
  const engineerSignedInBox = document.getElementById('kb-engineer-signed-in');
  const engineerStatusText = document.getElementById('kb-engineer-status-text');
  const engineerLogoutBtn = document.getElementById('kb-engineer-logout');
  const engineerFeedback = document.getElementById('kb-engineer-feedback');

  function setEngineerFeedback(message) {
    if (!engineerFeedback) return;
    if (!message) {
      engineerFeedback.textContent = '';
      engineerFeedback.hidden = true;
      return;
    }
    engineerFeedback.textContent = message;
    engineerFeedback.hidden = false;
  }

  function setEngineerPanelOpen(open) {
    if (!engineerPanel || !engineerToggleBtn) return;
    engineerPanel.hidden = !open;
    engineerToggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) {
      setEngineerFeedback('');
      if (!state.engineerMode && engineerPasscodeInput) {
        engineerPasscodeInput.focus();
      }
    }
  }

  function syncEngineerUi() {
    const docCount =
      state.kbStats && typeof state.kbStats.documents === 'number'
        ? state.kbStats.documents
        : 0;

    if (kbAssistantBadge) {
      kbAssistantBadge.textContent = state.engineerMode
        ? '✦ Specialist AI Agents · Private Drive Library · Live Web'
        : '✦ Specialist AI Agents · Live Web';
    }
    if (kbResearchToggleLabel) {
      kbResearchToggleLabel.textContent = state.engineerMode
        ? 'Include Live Web + Private Drive Library'
        : 'Include Live Web Research';
    }

    if (engineerToggleBtn) {
      engineerToggleBtn.hidden = !(state.kbOnline && state.engineerAuthConfigured);
      engineerToggleBtn.classList.toggle('is-active', Boolean(state.engineerMode));
      engineerToggleBtn.textContent = state.engineerMode ? '🔓 Engineer Mode' : '🔒 Engineer';
    }
    if (engineerLoginForm) {
      engineerLoginForm.hidden = Boolean(state.engineerMode);
    }
    if (engineerSignedInBox) {
      engineerSignedInBox.hidden = !state.engineerMode;
    }
    if (engineerStatusText && state.engineerMode) {
      const docSummary =
        docCount === 1
          ? '1 Google Drive technical doc indexed'
          : `${docCount} Google Drive technical docs indexed`;
      engineerStatusText.textContent = `Private Engineer Mode active · ${docSummary}.`;
    }
    updateKbSourceMode();
  }

  if (engineerToggleBtn && engineerPanel) {
    engineerToggleBtn.addEventListener('click', () => {
      setEngineerPanelOpen(engineerPanel.hidden);
    });
  }

  if (engineerCancelBtn) {
    engineerCancelBtn.addEventListener('click', () => {
      if (engineerPasscodeInput) engineerPasscodeInput.value = '';
      setEngineerFeedback('');
      setEngineerPanelOpen(false);
    });
  }

  if (engineerLoginForm) {
    engineerLoginForm.addEventListener('submit', async (evt) => {
      evt.preventDefault();
      if (!engineerPasscodeInput) return;
      const passcode = engineerPasscodeInput.value.trim();
      if (!passcode) {
        setEngineerFeedback('Enter the TACHOS Engineer passcode.');
        engineerPasscodeInput.focus();
        return;
      }
      if (engineerSubmitBtn) {
        engineerSubmitBtn.disabled = true;
        engineerSubmitBtn.textContent = 'Unlocking…';
      }
      setEngineerFeedback('');
      try {
        const res = await fetchJson(
          `${API_BASE}/engineer/login`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ passcode })
          },
          8000
        );
        engineerPasscodeInput.value = '';
        state.engineerMode = Boolean(res && res.engineerMode);
        if (res && res.stats && typeof res.stats === 'object') {
          state.kbStats = res.stats;
        }
        syncEngineerUi();
        setEngineerPanelOpen(false);
      } catch (err) {
        const msg =
          err && err.status === 429
            ? 'Too many sign-in attempts. Please wait a few minutes and try again.'
            : (err && err.data && err.data.message) || 'Invalid engineer passcode.';
        setEngineerFeedback(msg);
      } finally {
        if (engineerSubmitBtn) {
          engineerSubmitBtn.disabled = false;
          engineerSubmitBtn.textContent = 'Unlock Drive Library';
        }
      }
    });
  }

  if (engineerLogoutBtn) {
    engineerLogoutBtn.addEventListener('click', async () => {
      engineerLogoutBtn.disabled = true;
      setEngineerFeedback('');
      try {
        await fetchJson(`${API_BASE}/engineer/logout`, { method: 'POST' }, 6000);
      } catch (_) {
        /* Proceed to clear local UI state even if request fails */
      } finally {
        engineerLogoutBtn.disabled = false;
        state.engineerMode = false;
        setEngineerPanelOpen(false);
        await loadKbStatus();
      }
    });
  }

  async function loadKbStatus() {
    try {
      const data = await fetchJson(`${API_BASE}/status`, {}, 6000);
      if (data && data.stats && typeof data.stats === 'object') {
        state.kbOnline = true;
        state.kbStats = data.stats;
        state.engineerMode = Boolean(data.engineerMode);
        state.engineerAuthConfigured = Boolean(data.engineerAuthConfigured);
        syncEngineerUi();
      }
    } catch (_) {
      /* Graceful fallback when /kb/status is unavailable */
    }
  }

  async function loadArticles() {
    if (!kbGrid && !askForm) return;
    const params = new URLSearchParams();
    if (state.articleFilter.workArea) params.set('workArea', state.articleFilter.workArea);
    if (state.articleFilter.status) params.set('status', state.articleFilter.status);
    if (state.articleFilter.q.trim()) params.set('q', state.articleFilter.q.trim());
    const qs = params.toString();
    const endpoint = `${API_BASE}/articles${qs ? `?${qs}` : ''}`;

    try {
      const data = await fetchJson(endpoint, {}, 6000);
      if (data && Array.isArray(data.articles)) {
        state.kbOnline = true;
        state.articles = data.articles;
        updateKbSourceMode();
        renderArticles(data.articles);
        return;
      }
    } catch (_) {
      /* Graceful fallback to built-in Five Works outlines */
    }

    state.kbOnline = false;
    state.articles = SEEDED_ARTICLES.slice();
    updateKbSourceMode();
    renderArticles(filterArticlesLocally(SEEDED_ARTICLES));
  }

  for (const btn of kbWorkFilterBtns) {
    btn.addEventListener('click', () => {
      state.articleFilter.workArea = btn.dataset.workFilter || '';
      state.articlePage = 1;
      syncFilterButtons();
      if (state.kbOnline) {
        loadArticles();
      } else {
        renderArticles(filterArticlesLocally(state.articles));
      }
    });
  }

  for (const btn of kbStatusFilterBtns) {
    btn.addEventListener('click', () => {
      state.articleFilter.status = btn.dataset.statusFilter || '';
      state.articlePage = 1;
      syncFilterButtons();
      if (state.kbOnline) {
        loadArticles();
      } else {
        renderArticles(filterArticlesLocally(state.articles));
      }
    });
  }

  let searchTimer = null;
  if (kbSearchInput) {
    kbSearchInput.addEventListener('input', () => {
      state.articleFilter.q = kbSearchInput.value || '';
      state.articlePage = 1;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        if (state.kbOnline) {
          loadArticles();
        } else {
          renderArticles(filterArticlesLocally(state.articles));
        }
      }, 220);
    });
  }

  /* =========================================================================
     2. Ask the TACHOS Technical Assistant (#kb-ask-form)
     ========================================================================= */
  const askForm = document.getElementById('kb-ask-form');
  const askInput = document.getElementById('kb-ask-input');
  const askSpecialistSelect = document.getElementById('kb-ask-specialist');
  const askWorkArea = document.getElementById('kb-ask-work-area');
  const askWebResearchToggle = document.getElementById('kb-ask-web-research');
  const askSubmitBtn = document.getElementById('kb-ask-submit');
  const askResultBox = document.getElementById('kb-ask-result');
  const promptChips = Array.from(document.querySelectorAll('[data-kb-prompt]'));

  function runOfflineExtractiveAnswer(question, workArea) {
    const tokens = question
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3);

    const pool = workArea
      ? SEEDED_ARTICLES.filter((a) => normalizeWorkArea(a.workArea) === normalizeWorkArea(workArea))
      : SEEDED_ARTICLES;

    const candidates = pool.length ? pool : SEEDED_ARTICLES;

    const scored = candidates
      .map((art) => {
        const hay = [
          art.title,
          art.summary,
          art.body,
          ...(art.standards || []),
          ...(art.deliverables || []),
          ...(art.checklist || [])
        ]
          .join(' ')
          .toLowerCase();
        let score = 0;
        for (const t of tokens) {
          if (hay.includes(t)) score += 2;
          if ((art.title || '').toLowerCase().includes(t)) score += 3;
          if ((art.standards || []).join(' ').toLowerCase().includes(t)) score += 3;
        }
        return { art, score };
      })
      .sort((a, b) => b.score - a.score);

    const top = scored.filter((item) => item.score > 0).slice(0, 2);
    const chosen = top.length ? top.map((i) => i.art) : [candidates[0]];

    const primary = chosen[0];
    const parts = [
      `Based on TACHOS's ${workAreaLabelFor(primary)} guidance (${primary.title}): ${primary.summary}`,
      `Key site checkpoints include: ${(primary.checklist || []).slice(0, 3).join(' ')}`
    ];

    if (chosen[1]) {
      parts.push(
        `Related cross-work area reference — ${workAreaLabelFor(chosen[1])}: ${chosen[1].summary}`
      );
    }

    return {
      answer: parts.join('\n\n'),
      mode: 'Grounded Offline Reference',
      disclaimer:
        'Offline extractive reference from TACHOS Five Works outlines (live AI synthesis activates automatically once /kb/ is connected). Confirm all details against approved client designs, site RAMS, and manufacturer specifications.',
      citations: chosen.map((art) => ({
        type: 'kb_article',
        slug: art.slug,
        title: art.title,
        url: art.sourceUrl,
        status: art.status,
        excerpt: art.summary
      })),
      cta: 'Need boots on the ground in the UK or Europe? Request a Site Survey.'
    };
  }

  function createCitationBadge(cite) {
    const type = String(cite.type || '').toLowerCase();
    if (type === 'drive_document' || type === 'technical_document' || type === 'document') {
      return el('span', {
        className: 'tk-badge tk-badge--library',
        textContent: '📄 Technical Library'
      });
    }
    if (type === 'web_source' || type === 'web') {
      return el('span', {
        className: 'tk-badge tk-badge--web',
        textContent: '🌐 Live Web'
      });
    }
    if (type === 'forum_post' || type === 'forum_topic' || type === 'forum') {
      return el('span', {
        className: 'tk-badge tk-badge--forum',
        textContent: '💬 Forum'
      });
    }
    if (cite.status === 'ai_drafted') {
      return el('span', {
        className: 'tk-badge tk-badge--ai',
        textContent: '✦ AI-Drafted'
      });
    }
    if (cite.status === 'engineer_verified' || type === 'kb_article') {
      return el('span', {
        className: 'tk-badge tk-badge--verified',
        textContent: '✓ Engineer Verified'
      });
    }
    return null;
  }

  function extractHostname(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return '';
    try {
      return new URL(rawUrl).hostname.replace(/^www\./i, '');
    } catch (_) {
      return '';
    }
  }

  function formatCitationMeta(cite) {
    const type = String(cite.type || '').toLowerCase();
    if (type === 'drive_document' || type === 'technical_document' || type === 'document') {
      const parts = [cite.folderName, cite.heading || cite.section].filter(Boolean);
      return parts.join(' · ');
    }
    if (type === 'web_source' || type === 'web') {
      const host = cite.domain || extractHostname(cite.url);
      const parts = [host, cite.provider || cite.source].filter(Boolean);
      return parts.join(' · ');
    }
    if (type === 'forum_post' || type === 'forum_topic' || type === 'forum') {
      return cite.author ? `Posted by ${cite.author}` : 'Community technical discussion';
    }
    return '';
  }

  function renderAskResponse(payload, selectedArea) {
    if (!askResultBox) return;
    askResultBox.hidden = false;
    askResultBox.replaceChildren();

    const isEngResponse = Boolean(payload.engineerMode || state.engineerMode);
    let modeLabel = 'Technical Assistant';
    if (payload.researchMode === 'deep' || payload.webSearchUsed) {
      const extraParts = [];
      if (isEngResponse && Number(payload.documentHits) > 0) {
        extraParts.push(`${payload.documentHits} Drive library`);
      }
      if (Number(payload.webHits) > 0) {
        extraParts.push(`${payload.webHits} web`);
      }
      modeLabel = extraParts.length
        ? `Deep Research (${extraParts.join(' + ')})`
        : (isEngResponse ? 'Private Drive Library + Live Web' : 'KB + Live Web');
    } else if (payload.mode === 'ai' || payload.mode === 'live' || payload.mode === 'llm') {
      modeLabel = 'AI-Assisted Synthesis';
    } else if (payload.mode === 'grounded_search') {
      modeLabel = isEngResponse ? 'Grounded KB & Drive Library' : 'Grounded KB Search';
    } else if (payload.mode) {
      modeLabel = String(payload.mode);
    }

    const bodyEl = el('div', { className: 'kb-answer__body' });
    appendParagraphs(bodyEl, payload.answer || 'No answer returned.');

    const headingText = payload.specialist && payload.specialist.username
      ? `✦ ${payload.specialist.username} · ${payload.specialist.title || 'Technical Specialist'}`
      : 'Technical Assistant Response';

    askResultBox.appendChild(
      el(
        'div',
        { className: 'kb-answer__top' },
        el('h4', { className: 'kb-answer__heading', textContent: headingText }),
        el('span', { className: 'kb-answer__mode', textContent: modeLabel })
      )
    );
    askResultBox.appendChild(bodyEl);

    const disclaimerText =
      payload.disclaimer ||
      'Engineering guidance only — verify against approved client specifications, site RAMS, and manufacturer instructions before execution.';
    askResultBox.appendChild(
      el(
        'div',
        { className: 'kb-answer__disclaimer' },
        el('strong', { textContent: 'Engineering note: ' }),
        disclaimerText
      )
    );

    if (Array.isArray(payload.citations) && payload.citations.length) {
      const grid = el('div', { className: 'kb-citations__grid' });
      for (const cite of payload.citations) {
        const citeType = String(cite.type || '').toLowerCase();
        const isKbArticle =
          citeType === 'kb_article' || (!citeType && (cite.slug || cite.status));
        const matchedArticle = isKbArticle
          ? state.articles.find(
              (a) =>
                (cite.slug && a.slug === cite.slug) ||
                (cite.title && a.title === cite.title)
            )
          : null;

        const badge = createCitationBadge(cite);
        const metaLine = formatCitationMeta(cite);
        const excerptText = cite.excerpt || cite.snippet || '';

        if (matchedArticle) {
          grid.appendChild(
            el(
              'button',
              {
                type: 'button',
                className: 'kb-citation-card',
                onClick: (evt) => openArticleReader(matchedArticle, evt.currentTarget)
              },
              badge,
              el('span', { className: 'kb-citation-card__title', textContent: cite.title || 'Technical guide' }),
              excerptText ? el('span', { className: 'kb-citation-card__excerpt', textContent: excerptText }) : null
            )
          );
        } else if (
          (citeType === 'forum_post' || citeType === 'forum_topic' || citeType === 'forum') &&
          cite.topicId &&
          state.forumOnline
        ) {
          grid.appendChild(
            el(
              'button',
              {
                type: 'button',
                className: 'kb-citation-card',
                onClick: (evt) => openForumThread(cite.topicId, evt.currentTarget, { title: cite.title, url: cite.url })
              },
              badge,
              el('span', { className: 'kb-citation-card__title', textContent: cite.title || 'Forum thread' }),
              metaLine ? el('span', { className: 'kb-citation-card__meta', textContent: metaLine }) : null,
              excerptText ? el('span', { className: 'kb-citation-card__excerpt', textContent: excerptText }) : null
            )
          );
        } else {
          const validHref = safeUrl(cite.url || cite.sourceUrl);
          const isWebSource = citeType === 'web_source' || citeType === 'web';
          if (validHref) {
            const isExt = isWebSource || /^https?:\/\//i.test(validHref);
            grid.appendChild(
              el(
                'a',
                {
                  className: 'kb-citation-card',
                  href: validHref,
                  target: isExt ? '_blank' : null,
                  rel: isExt ? 'noopener noreferrer' : null
                },
                badge,
                el('span', {
                  className: 'kb-citation-card__title',
                  textContent: isWebSource ? `${cite.title || 'External reference'} ↗` : cite.title || 'Reference source'
                }),
                metaLine ? el('span', { className: 'kb-citation-card__meta', textContent: metaLine }) : null,
                excerptText
                  ? el('span', { className: 'kb-citation-card__excerpt', textContent: excerptText })
                  : null
              )
            );
          } else {
            grid.appendChild(
              el(
                'div',
                { className: 'kb-citation-card' },
                badge,
                el('span', { className: 'kb-citation-card__title', textContent: cite.title || 'Reference source' }),
                metaLine ? el('span', { className: 'kb-citation-card__meta', textContent: metaLine }) : null,
                excerptText
                  ? el('span', { className: 'kb-citation-card__excerpt', textContent: excerptText })
                  : null
              )
            );
          }
        }
      }

      askResultBox.appendChild(
        el(
          'div',
          { className: 'kb-citations' },
          el('p', { className: 'kb-citations__title', textContent: 'Grounded References' }),
          grid
        )
      );
    }

    const ctaText =
      typeof payload.cta === 'string'
        ? payload.cta
        : (payload.cta && (payload.cta.text || payload.cta.label)) ||
          'Planning a live data-centre build, rack deployment, or cabling handover?';

    askResultBox.appendChild(
      el(
        'div',
        { className: 'kb-answer__cta' },
        el('p', {
          className: 'kb-answer__cta-text',
          textContent: ctaText
        }),
        el('button', {
          type: 'button',
          className: 'tk-btn tk-btn--primary tk-btn--sm',
          textContent: 'Need boots on the ground? Request a Site Survey',
          onClick: (evt) => openSurveyModal(selectedArea || '', evt.currentTarget)
        })
      )
    );
  }

  async function handleAskSubmit(evt) {
    if (evt) evt.preventDefault();
    if (!askInput || !askResultBox) return;

    const question = askInput.value.trim();
    const workArea = askWorkArea ? askWorkArea.value : '';
    const specialist = askSpecialistSelect ? askSpecialistSelect.value : 'auto';
    const includeWebResearch = askWebResearchToggle ? Boolean(askWebResearchToggle.checked) : true;
    if (!question) {
      askInput.focus();
      return;
    }

    if (askSubmitBtn) {
      askSubmitBtn.disabled = true;
      askSubmitBtn.textContent = includeWebResearch ? 'Researching…' : 'Checking guides…';
    }
    askResultBox.hidden = false;
    const loadingText = state.engineerMode
      ? (includeWebResearch
          ? 'Consulting TACHOS AI Specialist across Five Works guides, Private Drive Library, forum threads, and live internet sources…'
          : 'Consulting TACHOS AI Specialist across verified guides, Private Drive Library, and forum threads…')
      : (includeWebResearch
          ? 'Consulting TACHOS AI Specialist across Five Works guides, forum threads, and live internet sources…'
          : 'Consulting TACHOS AI Specialist across verified guides and forum threads…');
    askResultBox.replaceChildren(
      el('p', {
        className: 'kb-answer__cta-text',
        textContent: loadingText
      })
    );

    const requestBody = {
      question,
      specialist: specialist || 'auto',
      webSearch: includeWebResearch,
      deepResearch: includeWebResearch,
      mode: includeWebResearch ? 'deep' : 'standard'
    };
    if (workArea) requestBody.workArea = workArea;

    const endpoint =
      specialist && specialist !== 'auto'
        ? `${API_BASE}/specialists/${encodeURIComponent(specialist)}/ask`
        : `${API_BASE}/ask`;

    try {
      const data = await fetchJson(
        endpoint,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(requestBody)
        },
        includeWebResearch ? 25000 : 14000
      );
      renderAskResponse(data, workArea);
    } catch (_) {
      const offline = runOfflineExtractiveAnswer(question, workArea);
      renderAskResponse(offline, workArea);
    } finally {
      if (askSubmitBtn) {
        askSubmitBtn.disabled = false;
        askSubmitBtn.textContent = 'Ask Specialist';
      }
    }
  }

  const specialistChips = Array.from(document.querySelectorAll('[data-specialist-chip]'));
  function syncSpecialistChips(selectedId) {
    const activeId = selectedId || 'auto';
    for (const btn of specialistChips) {
      const isMatch = (btn.dataset.specialistChip || 'auto') === activeId;
      btn.classList.toggle('is-active', isMatch);
      btn.setAttribute('aria-pressed', isMatch ? 'true' : 'false');
    }
  }

  for (const btn of specialistChips) {
    btn.addEventListener('click', () => {
      const nextId = btn.dataset.specialistChip || 'auto';
      if (askSpecialistSelect) askSpecialistSelect.value = nextId;
      syncSpecialistChips(nextId);
      if (askInput) askInput.focus();
    });
  }

  if (askSpecialistSelect) {
    askSpecialistSelect.addEventListener('change', () => {
      syncSpecialistChips(askSpecialistSelect.value);
    });
  }

  if (askForm) {
    askForm.addEventListener('submit', handleAskSubmit);
  }

  for (const chip of promptChips) {
    chip.addEventListener('click', () => {
      if (!askInput) return;
      askInput.value = chip.dataset.kbPrompt || chip.textContent || '';
      if (askWorkArea && chip.dataset.kbWorkArea !== undefined) {
        askWorkArea.value = chip.dataset.kbWorkArea;
      }
      if (askSpecialistSelect && chip.dataset.kbSpecialist !== undefined) {
        askSpecialistSelect.value = chip.dataset.kbSpecialist;
        syncSpecialistChips(chip.dataset.kbSpecialist);
      }
      handleAskSubmit(null);
    });
  }

  /* =========================================================================
     3. Native Technical Community Forum, Specialist Desk & Dual-Mode phpBB
     ========================================================================= */
  const forumLiveStatus = document.getElementById('forum-live-status');
  const forumBoardFilters = document.getElementById('forum-board-filters');
  const forumControlsBar = document.getElementById('forum-controls-bar');
  const forumTopicsGrid = document.getElementById('forum-topics-grid');
  const forumFallback = document.getElementById('forum-fallback');
  const forumSpecialistsGrid = document.getElementById('forum-specialists-grid');

  const forumNativeWrap = document.getElementById('forum-native-wrap');
  const forumEmbedWrap = document.getElementById('forum-embed-wrap');
  const forumModeNativeBtn = document.getElementById('forum-mode-native');
  const forumModeEmbedBtn = document.getElementById('forum-mode-embed');
  const forumEmbedFrame = document.getElementById('forum-embed-frame');
  const forumEmbedReloadBtn = document.getElementById('forum-embed-reload');
  const forumEmbedToNativeBtn = document.getElementById('forum-embed-to-native');

  const newTopicToggleBtn = document.getElementById('forum-new-topic-toggle');
  const newTopicPanel = document.getElementById('forum-new-topic-panel');
  const newTopicForm = document.getElementById('forum-new-topic-form');
  const newTopicCancelBtn = document.getElementById('forum-new-topic-cancel');
  const newTopicCancelBottomBtn = document.getElementById('forum-new-topic-cancel-bottom');
  const newTopicAuthorInput = document.getElementById('forum-topic-author');
  const newTopicSpecialistSelect = document.getElementById('forum-topic-specialist');
  const newTopicSubjectInput = document.getElementById('forum-topic-subject');
  const newTopicMessageInput = document.getElementById('forum-topic-message');
  const newTopicAskAiCheckbox = document.getElementById('forum-topic-ask-ai');
  const newTopicSubmitBtn = document.getElementById('forum-new-topic-submit');
  const newTopicStatus = document.getElementById('forum-new-topic-status');

  const threadBackdrop = document.getElementById('tachos-thread-drawer');
  const threadMeta = document.getElementById('thread-drawer-meta');
  const threadTitle = document.getElementById('thread-drawer-title');
  const threadBody = document.getElementById('thread-drawer-body');
  const threadFooter = document.getElementById('thread-drawer-footer');

  const SEEDED_SPECIALISTS = [
    {
      id: 'fibre-expert',
      username: 'FibreOptics_AI',
      phpbbAccount: 'Cable_Bot',
      shortName: 'Fibre Expert',
      title: 'Optical Fibre & Cabling Specialist (Cable_Bot)',
      workArea: 'cabling',
      summary: 'OS2/OM4/OM5, MPO-12/16 polarity, 400G/800G/1.6T optics, IEC 61300-3-35 & ISO/IEC 14763-3 testing.',
      samplePrompt: 'What MPO-12/16 polarity, IEC 61300-3-35 cleanliness, and ISO/IEC 14763-3 checks apply to 800G OS2 trunks?',
      stats: { developments: 0, answers: 0, apiQueries: 0 }
    },
    {
      id: 'nvidia-networking',
      username: 'NvidiaNet_AI',
      phpbbAccount: 'Net_Bot',
      shortName: 'NVIDIA Networking',
      title: 'NVIDIA AI Fabric & InfiniBand Specialist (Net_Bot)',
      workArea: 'network',
      summary: 'Spectrum-X / Spectrum-X800 RoCEv2, Quantum-X800 InfiniBand, ConnectX-8, BlueField-3/4, DOCA & LinkX.',
      samplePrompt: 'How do NVIDIA Spectrum-X Multiplane Ethernet (RoCEv2 + Adaptive Routing) and Quantum-X800 InfiniBand compare for GPU rails?',
      stats: { developments: 0, answers: 0, apiQueries: 0 }
    },
    {
      id: 'cisco-generalist',
      username: 'CiscoOps_AI',
      phpbbAccount: 'Net_Bot',
      shortName: 'Cisco Generalist',
      title: 'Cisco Enterprise & DC Networking Generalist (Net_Bot)',
      workArea: 'network',
      summary: 'Nexus 9000 / Nexus One, Silicon One, NX-OS, SONiC, IOS-XE, BGP EVPN-VXLAN, vPC, HyperFabric & PSIRT.',
      samplePrompt: 'What pre-checks and rollback gates should be verified before a Cisco Nexus 9000 BGP EVPN-VXLAN leaf cutover?',
      stats: { developments: 0, answers: 0, apiQueries: 0 }
    },
    {
      id: 'rack-thermal',
      username: 'RackThermal_AI',
      phpbbAccount: 'Rack_Bot',
      shortName: 'Rack & Cooling',
      title: 'High-Density Rack, Power & Cooling Specialist (Rack_Bot)',
      workArea: 'rack-stack',
      summary: 'High-density GPU cabinets, 3-phase PDU/busway balance, DLC/RDHx liquid cooling, ASHRAE TC 9.9 & NetBotz.',
      samplePrompt: 'What physical, electrical, and liquid-cooling readiness checks are required before energising a 60 kW+ GPU rack?',
      stats: { developments: 0, answers: 0, apiQueries: 0 }
    },
    {
      id: 'delivery-handover',
      username: 'DeliveryQA_AI',
      phpbbAccount: 'PM_Bot',
      shortName: 'Project Delivery',
      title: 'Project Delivery & Governance Specialist (PM_Bot)',
      workArea: 'project-delivery',
      summary: 'BICSI Essentials (2019), ISO/IEC 22237 framing, readiness gates, change control & IST/SAT commissioning.',
      samplePrompt: 'What site-readiness gates and change-control checks should be completed before mobilising a UK colocation build?',
      stats: { developments: 0, answers: 0, apiQueries: 0 }
    },
    {
      id: 'doc-handover',
      username: 'Doc_Bot',
      phpbbAccount: 'Doc_Bot',
      shortName: 'Docs & Handover',
      title: 'Documentation, As-Builts & Handover Specialist (Doc_Bot)',
      workArea: 'documentation',
      summary: 'Continuous as-builts, single document registers, compiled test traces, snag closeout, DCIM & handover packs.',
      samplePrompt: 'What deliverables and evidence belong in an audit-ready data-centre handover pack under BICSI closeout principles?',
      stats: { developments: 0, answers: 0, apiQueries: 0 }
    }
  ];

  function renderSpecialistsGrid(list) {
    if (!forumSpecialistsGrid) return;
    forumSpecialistsGrid.replaceChildren();
    const items = Array.isArray(list) && list.length ? list : SEEDED_SPECIALISTS;

    for (const spec of items) {
      const stats = spec.stats || {};
      const postsTotal = (Number(stats.developments) || 0) + (Number(stats.answers) || 0);
      const statText =
        postsTotal > 0
          ? `${stats.developments || 0} briefings · ${stats.answers || 0} answers`
          : 'Internet + KB grounded';

      const card = el(
        'button',
        {
          type: 'button',
          className: 'tk-specialist-card',
          'aria-label': `Ask ${spec.username} (${spec.title})`,
          onClick: () => {
            if (askSpecialistSelect) askSpecialistSelect.value = spec.id;
            if (askWorkArea && spec.workArea) askWorkArea.value = spec.workArea;
            if (askInput) {
              askInput.value = spec.samplePrompt || '';
              askInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
              askInput.focus();
            }
          }
        },
        el(
          'div',
          { className: 'tk-specialist-card__top' },
          el('span', { className: 'tk-specialist-card__name', textContent: `✦ ${spec.username}` }),
          el('span', { className: 'tk-badge tk-badge--work', textContent: spec.shortName || 'Specialist' })
        ),
        el('p', { className: 'tk-specialist-card__title', textContent: spec.title }),
        el('p', { className: 'tk-specialist-card__summary', textContent: spec.summary }),
        el(
          'div',
          { className: 'tk-specialist-card__foot' },
          el('span', { textContent: statText }),
          el('span', { className: 'tk-specialist-card__cta', textContent: 'Ask →' })
        )
      );
      forumSpecialistsGrid.appendChild(card);
    }
  }

  async function loadSpecialists() {
    if (!forumSpecialistsGrid) return;
    renderSpecialistsGrid(SEEDED_SPECIALISTS);
    try {
      const data = await fetchJson(`${API_BASE}/specialists`, {}, 6000);
      if (data && Array.isArray(data.specialists) && data.specialists.length) {
        renderSpecialistsGrid(data.specialists);
      }
    } catch (_) {
      /* Seeded specialist cards remain visible when /kb/ is offline */
    }
  }

  function setForumMode(mode) {
    const isEmbed = mode === 'embed';
    if (forumNativeWrap) forumNativeWrap.hidden = isEmbed;
    if (forumEmbedWrap) forumEmbedWrap.hidden = !isEmbed;
    if (forumModeNativeBtn) {
      forumModeNativeBtn.classList.toggle('is-active', !isEmbed);
      forumModeNativeBtn.setAttribute('aria-pressed', isEmbed ? 'false' : 'true');
    }
    if (forumModeEmbedBtn) {
      forumModeEmbedBtn.classList.toggle('is-active', isEmbed);
      forumModeEmbedBtn.setAttribute('aria-pressed', isEmbed ? 'true' : 'false');
    }
    if (isEmbed && forumEmbedFrame && !forumEmbedFrame.getAttribute('src')) {
      forumEmbedFrame.setAttribute('src', '/forum/index.php');
    }
  }

  if (forumModeNativeBtn) {
    forumModeNativeBtn.addEventListener('click', () => setForumMode('native'));
  }
  if (forumModeEmbedBtn) {
    forumModeEmbedBtn.addEventListener('click', () => setForumMode('embed'));
  }
  if (forumEmbedToNativeBtn) {
    forumEmbedToNativeBtn.addEventListener('click', () => setForumMode('native'));
  }
  if (forumEmbedReloadBtn && forumEmbedFrame) {
    forumEmbedReloadBtn.addEventListener('click', () => {
      forumEmbedFrame.setAttribute('src', `/forum/index.php?r=${Date.now()}`);
    });
  }

  function setComposerOpen(open) {
    if (!newTopicPanel || !newTopicToggleBtn) return;
    newTopicPanel.hidden = !open;
    newTopicToggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open && newTopicSubjectInput) {
      newTopicSubjectInput.focus();
    }
  }

  if (newTopicToggleBtn) {
    newTopicToggleBtn.addEventListener('click', () => {
      setComposerOpen(newTopicPanel ? newTopicPanel.hidden : true);
    });
  }
  if (newTopicCancelBtn) {
    newTopicCancelBtn.addEventListener('click', () => setComposerOpen(false));
  }
  if (newTopicCancelBottomBtn) {
    newTopicCancelBottomBtn.addEventListener('click', () => setComposerOpen(false));
  }

  if (newTopicForm) {
    newTopicForm.addEventListener('submit', async (evt) => {
      evt.preventDefault();
      if (!newTopicStatus) return;

      const authorName = newTopicAuthorInput ? newTopicAuthorInput.value.trim() : '';
      const subject = newTopicSubjectInput ? newTopicSubjectInput.value.trim() : '';
      const message = newTopicMessageInput ? newTopicMessageInput.value.trim() : '';
      const specialist = newTopicSpecialistSelect ? newTopicSpecialistSelect.value : 'auto';
      const askSpecialistFlag = newTopicAskAiCheckbox ? Boolean(newTopicAskAiCheckbox.checked) : true;

      if (!authorName || subject.length < 4 || message.length < 5) {
        newTopicStatus.replaceChildren(
          el('div', {
            className: 'tk-status-box tk-status-box--error',
            textContent: 'Please provide your name, a subject (min 4 chars), and technical details (min 5 chars).'
          })
        );
        return;
      }

      if (newTopicSubmitBtn) {
        newTopicSubmitBtn.disabled = true;
        newTopicSubmitBtn.textContent = askSpecialistFlag ? 'Publishing & consulting specialist…' : 'Publishing…';
      }
      newTopicStatus.replaceChildren();

      try {
        const res = await fetchJson(
          `${API_BASE}/forum/topics`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              authorName,
              subject,
              message,
              specialist,
              askSpecialist: askSpecialistFlag
            })
          },
          25000
        );
        if (res && res.ok) {
          newTopicForm.reset();
          setComposerOpen(false);
          loadForumTopics(state.selectedBoardId);
          loadSpecialists();
          if (forumEmbedFrame && forumEmbedWrap && !forumEmbedWrap.hidden) {
            forumEmbedFrame.setAttribute('src', `/forum/index.php?r=${Date.now()}`);
          }
          if (res.topic) {
            renderForumThread(res.topic);
            openDrawer(threadBackdrop, newTopicToggleBtn);
          }
        } else {
          throw new Error((res && res.message) || 'Could not publish question right now.');
        }
      } catch (err) {
        newTopicStatus.replaceChildren(
          el(
            'div',
            { className: 'tk-status-box tk-status-box--fallback' },
            `${(err && err.message) || 'Live forum relay unavailable.'} `,
            el('a', { href: '/forum/', textContent: 'Post directly in phpBB ↗' })
          )
        );
      } finally {
        if (newTopicSubmitBtn) {
          newTopicSubmitBtn.disabled = false;
          newTopicSubmitBtn.textContent = 'Publish to Forum';
        }
      }
    });
  }

  function renderForumBoardFilters() {
    if (!forumBoardFilters || !forumControlsBar) return;
    forumBoardFilters.replaceChildren();

    if (!state.boards.length) {
      forumControlsBar.hidden = true;
      return;
    }

    forumControlsBar.hidden = false;

    const allBtn = el('button', {
      type: 'button',
      className: `kb-pill${state.selectedBoardId === '' ? ' is-active' : ''}`,
      'aria-pressed': state.selectedBoardId === '' ? 'true' : 'false',
      textContent: 'All boards',
      onClick: () => {
        state.selectedBoardId = '';
        loadForumTopics('');
      }
    });
    forumBoardFilters.appendChild(allBtn);

    for (const board of state.boards) {
      const id = String(board.id ?? board.boardId ?? '');
      const name = String(board.name ?? board.boardName ?? 'Board');
      if (!id) continue;
      const isActive = state.selectedBoardId === id;
      forumBoardFilters.appendChild(
        el('button', {
          type: 'button',
          className: `kb-pill${isActive ? ' is-active' : ''}`,
          'aria-pressed': isActive ? 'true' : 'false',
          textContent: name,
          onClick: () => {
            state.selectedBoardId = id;
            loadForumTopics(id);
          }
        })
      );
    }
  }

  function renderForumTopics(topics) {
    if (!forumTopicsGrid || !forumFallback) return;
    forumTopicsGrid.replaceChildren();

    if (!topics.length) {
      forumTopicsGrid.hidden = true;
      forumFallback.hidden = false;
      return;
    }

    forumFallback.hidden = true;
    forumTopicsGrid.hidden = false;

    for (const topic of topics) {
      const boardBadge = el('span', {
        className: topic.isAiBoard ? 'tk-badge tk-badge--verified' : 'tk-badge tk-badge--work',
        textContent: topic.isAiBoard
          ? `✦ ${topic.boardName || 'AI Technical Q&A'}`
          : topic.boardName || 'Technical Discussion'
      });

      const replyBadge = topic.canReply
        ? el('span', { className: 'tk-badge tk-badge--community', textContent: 'Replies open' })
        : null;

      const postCountText =
        typeof topic.postCount === 'number'
          ? topic.postCount === 1
            ? '1 post'
            : `${topic.postCount} posts`
          : '';

      const metaParts = [
        postCountText,
        topic.latestAuthor ? `Latest: ${topic.latestAuthor}` : '',
        topic.updatedAt ? formatDateUK(topic.updatedAt) : ''
      ].filter(Boolean);

      const card = el(
        'button',
        {
          type: 'button',
          className: 'forum-topic-card',
          'aria-label': `Open forum discussion: ${topic.title}`,
          onClick: (evt) => openForumThread(topic.topicId, evt.currentTarget, topic)
        },
        el('div', { className: 'forum-topic-card__head' }, boardBadge, replyBadge),
        el('h3', { className: 'forum-topic-card__title', textContent: topic.title || 'Untitled topic' }),
        topic.latestExcerpt
          ? el('p', { className: 'forum-topic-card__excerpt', textContent: topic.latestExcerpt })
          : null,
        el(
          'div',
          { className: 'forum-topic-card__meta' },
          el('span', { textContent: metaParts.join(' · ') }),
          el('span', { style: 'color:var(--teal);font-weight:700', textContent: 'Read thread →' })
        )
      );

      forumTopicsGrid.appendChild(card);
    }
  }

  function showForumOfflineFallback() {
    state.forumOnline = false;
    if (forumControlsBar) forumControlsBar.hidden = true;
    if (forumTopicsGrid) {
      forumTopicsGrid.replaceChildren();
      forumTopicsGrid.hidden = true;
    }
    if (forumFallback) forumFallback.hidden = false;
    if (forumLiveStatus) {
      forumLiveStatus.textContent = 'COMMUNITY FORUM · Browse discussions directly at /forum/';
    }
  }

  async function loadForumTopics(boardId = '') {
    if (!forumTopicsGrid) return;
    const params = new URLSearchParams({ limit: '16' });
    if (boardId) params.set('boardId', String(boardId));

    try {
      const data = await fetchJson(`${API_BASE}/forum/topics?${params.toString()}`, {}, 7000);
      if (data && Array.isArray(data.topics)) {
        state.forumOnline = true;
        state.forumUrl = safeUrl(data.forumUrl) || '/forum/';
        if (Array.isArray(data.boards)) {
          state.boards = data.boards;
        }
        state.topics = data.topics;
        if (forumLiveStatus) {
          forumLiveStatus.textContent = `LIVE DISCUSSIONS · ${data.topics.length} active technical thread${
            data.topics.length === 1 ? '' : 's'
          } — click any topic to read or reply`;
        }
        renderForumBoardFilters();
        renderForumTopics(data.topics);
        return;
      }
    } catch (_) {
      /* Graceful fallback when /kb/ is not yet active on HostArmada */
    }
    showForumOfflineFallback();
  }

  function isAiAuthor(post) {
    if (post.isAiAssistant || post.specialistId) return true;
    const kind = String(post.authorKind || '').toLowerCase();
    if (kind === 'ai' || kind === 'assistant' || kind === 'bot' || post.viaTavern) return true;
    const name = String(post.displayAuthor || post.author || '').toLowerCase();
    return name.includes('assistant') || name.includes('tachos ai') || name.endsWith('_ai') || name.endsWith('_bot');
  }

  function specialistBadgeLabel(post) {
    if (post.specialistId) {
      const match = SEEDED_SPECIALISTS.find((s) => s.id === post.specialistId);
      if (match) return `✦ ${match.shortName} AI`;
    }
    return '✦ AI Technical Specialist';
  }

  function renderForumThread(topic) {
    state.currentTopic = topic;
    threadMeta.replaceChildren(
      el('span', { className: 'tk-badge tk-badge--work', textContent: topic.boardName || 'Technical Forum' })
    );
    if (topic.canReply) {
      threadMeta.appendChild(
        el('span', { className: 'tk-badge tk-badge--verified', textContent: 'Inline replies enabled' })
      );
    }

    threadTitle.textContent = topic.title || 'Forum Thread';
    threadBody.replaceChildren();

    const posts = Array.isArray(topic.posts) ? topic.posts : [];
    const postList = el('div', { className: 'tk-post-list' });

    if (!posts.length) {
      postList.appendChild(el('p', { textContent: 'No posts found in this discussion yet.' }));
    } else {
      for (const post of posts) {
        const ai = isAiAuthor(post);
        const authorLabel = post.displayAuthor || post.author || 'Community Member';
        const badge = el('span', {
          className: ai ? 'tk-badge tk-badge--verified' : 'tk-badge tk-badge--community',
          textContent: ai ? specialistBadgeLabel(post) : 'Engineer / Community'
        });

        const bodyEl = el('div', { className: 'tk-post__body' });
        appendParagraphs(bodyEl, post.body || '');

        const timeItems = [];
        if (post.timestamp) {
          timeItems.push(el('span', { className: 'tk-post__time', textContent: formatDateTimeUK(post.timestamp) }));
        }
        const postHref = safeUrl(post.postUrl);
        if (postHref) {
          timeItems.push(
            el('a', {
              href: postHref,
              className: 'tk-post__time',
              target: /^https?:\/\//i.test(postHref) ? '_blank' : null,
              rel: /^https?:\/\//i.test(postHref) ? 'noopener noreferrer' : null,
              textContent: 'Permalink ↗'
            })
          );
        }

        postList.appendChild(
          el(
            'article',
            { className: `tk-post${ai ? ' tk-post--ai' : ''}` },
            el(
              'div',
              { className: 'tk-post__head' },
              el(
                'div',
                { className: 'tk-post__author-group' },
                el('span', { className: 'tk-post__author', textContent: authorLabel }),
                badge
              ),
              el('div', { className: 'tk-post__author-group' }, timeItems)
            ),
            bodyEl
          )
        );
      }
    }

    threadBody.appendChild(postList);

    /* Inline reply form when canReply is true */
    if (topic.canReply) {
      const statusSlot = el('div', { 'aria-live': 'polite' });
      const nameInput = el('input', {
        id: 'thread-reply-author',
        type: 'text',
        className: 'kb-input',
        required: true,
        maxlength: '80',
        placeholder: 'e.g. Alex Carter (Network Engineer)'
      });
      const msgInput = el('textarea', {
        id: 'thread-reply-message',
        className: 'kb-textarea',
        required: true,
        maxlength: '4000',
        placeholder: 'Share practical site notes, questions, or test observations…'
      });
      const submitBtn = el('button', {
        type: 'submit',
        className: 'tk-btn tk-btn--teal',
        textContent: 'Post technical reply'
      });

      const replyForm = el(
        'form',
        {
          id: 'thread-reply-form',
          className: 'tk-form',
          onSubmit: async (evt) => {
            evt.preventDefault();
            const authorName = nameInput.value.trim();
            const message = msgInput.value.trim();
            if (!authorName || !message) return;

            submitBtn.disabled = true;
            submitBtn.textContent = 'Posting reply…';
            statusSlot.replaceChildren();

            try {
              const res = await fetchJson(
                `${API_BASE}/forum/topics/${encodeURIComponent(topic.topicId)}/reply`,
                {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ authorName, message })
                },
                10000
              );
              if (res && res.topic) {
                renderForumThread(res.topic);
                const latestStatus = threadBody.querySelector('#thread-reply-status');
                if (latestStatus) {
                  latestStatus.replaceChildren(
                    el('div', {
                      className: 'tk-status-box tk-status-box--ok',
                      textContent: 'Your reply has been posted to the thread.'
                    })
                  );
                }
              } else {
                await openForumThread(topic.topicId, null);
              }
              loadForumTopics(state.selectedBoardId);
            } catch (err) {
              statusSlot.replaceChildren(
                el('div', {
                  className: 'tk-status-box tk-status-box--error',
                  textContent:
                    (err && err.message) ||
                    'Could not post reply right now. You can reply directly in phpBB using the link below.'
                })
              );
            } finally {
              submitBtn.disabled = false;
              submitBtn.textContent = 'Post technical reply';
            }
          }
        },
        el(
          'div',
          { className: 'tk-field' },
          el('label', { for: 'thread-reply-author', textContent: 'Your name / role *' }),
          nameInput
        ),
        el(
          'div',
          { className: 'tk-field' },
          el('label', { for: 'thread-reply-message', textContent: 'Reply *' }),
          msgInput
        ),
        el('div', { id: 'thread-reply-status' }, statusSlot),
        el('div', null, submitBtn)
      );

      threadBody.appendChild(
        el(
          'div',
          { className: 'tk-reply-box' },
          el('h4', { textContent: 'Add a reply to this discussion' }),
          replyForm
        )
      );
    } else {
      threadBody.appendChild(
        el(
          'div',
          { className: 'tk-note-box' },
          'This board requires a forum account to post. Open the thread in phpBB below to sign in and reply.'
        )
      );
    }

    /* Drawer footer: discreet Open in phpBB link + Survey CTA */
    threadFooter.replaceChildren();
    const phpbbHref = safeUrl(topic.url) || '/forum/';
    const isExt = /^https?:\/\//i.test(phpbbHref);
    threadFooter.appendChild(
      el('a', {
        className: 'tk-btn tk-btn--ghost tk-btn--sm',
        href: phpbbHref,
        target: isExt ? '_blank' : null,
        rel: isExt ? 'noopener noreferrer' : null,
        textContent: 'Open in phpBB ↗'
      })
    );
    threadFooter.appendChild(
      el('button', {
        type: 'button',
        className: 'tk-btn tk-btn--primary tk-btn--sm',
        textContent: 'Need site engineering support?',
        onClick: () => openSurveyModal('', null)
      })
    );
  }

  async function openForumThread(topicId, triggerEl, previewTopic = null) {
    if (!threadBackdrop || !threadTitle || !threadBody) return;

    threadMeta.replaceChildren();
    threadTitle.textContent = (previewTopic && previewTopic.title) || 'Loading discussion…';
    threadBody.replaceChildren(el('p', { textContent: 'Loading thread posts…' }));
    threadFooter.replaceChildren();
    openDrawer(threadBackdrop, triggerEl);

    try {
      const data = await fetchJson(`${API_BASE}/forum/topics/${encodeURIComponent(topicId)}`, {}, 8000);
      if (data && data.topic) {
        renderForumThread(data.topic);
        return;
      }
    } catch (_) {
      /* Fall through to clean phpBB link */
    }

    const fallbackHref = safeUrl(previewTopic && previewTopic.url) || '/forum/';
    threadBody.replaceChildren(
      el(
        'div',
        { className: 'tk-status-box tk-status-box--fallback' },
        el('p', {
          textContent:
            'The live thread view could not be loaded right now. Open this discussion directly in the TACHOS forum.'
        }),
        el(
          'div',
          { className: 'tk-status-actions' },
          el('a', {
            className: 'tk-btn tk-btn--ink tk-btn--sm',
            href: fallbackHref,
            textContent: 'Open in phpBB ↗'
          })
        )
      )
    );
  }

  /* =========================================================================
     4. Commercial Site Survey / Quote Modal (#survey-modal)
     ========================================================================= */
  const surveyBackdrop = document.getElementById('survey-modal');
  const surveyForm = document.getElementById('survey-form');
  const surveyStatus = document.getElementById('survey-status');
  const surveySubmitBtn = document.getElementById('survey-submit-btn');

  function openSurveyModal(preselectWorkArea, triggerEl) {
    if (!surveyBackdrop) return;
    if (surveyStatus) surveyStatus.replaceChildren();
    if (preselectWorkArea && surveyForm) {
      const norm = normalizeWorkArea(preselectWorkArea);
      const boxes = surveyForm.querySelectorAll('input[name="workAreas"]');
      for (const box of boxes) {
        box.checked = normalizeWorkArea(box.value) === norm;
      }
    }
    openDrawer(surveyBackdrop, triggerEl);
    const nameInput = document.getElementById('survey-name');
    if (nameInput) setTimeout(() => nameInput.focus(), 20);
  }

  function buildMailtoHref(payload) {
    const areas = payload.workAreas.length
      ? payload.workAreas.map((w) => (WORK_AREA_META[w] ? WORK_AREA_META[w].label : w)).join(', ')
      : 'To be discussed';
    const subject = `Site Survey / Quote Request — ${payload.company || payload.name}`;
    const bodyLines = [
      'Hello TACHOS LTD,',
      '',
      'Please find our data-centre / network infrastructure enquiry below:',
      '',
      `Name: ${payload.name}`,
      `Company: ${payload.company || 'Not specified'}`,
      `Work Email: ${payload.email}`,
      `Work Areas: ${areas}`,
      `Site Region: ${payload.region || 'UK / Europe'}`,
      '',
      'Project Scope & Timeline:',
      payload.scope
    ];
    return `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(
      bodyLines.join('\n')
    )}`;
  }

  function renderSurveyFallback(payload) {
    if (!surveyStatus) return;
    const mailtoHref = buildMailtoHref(payload);
    const plainSummary = [
      `To: ${CONTACT_EMAIL}`,
      `Name: ${payload.name}`,
      `Company: ${payload.company || 'Not specified'}`,
      `Email: ${payload.email}`,
      `Region: ${payload.region || 'UK / Europe'}`,
      `Work Areas: ${payload.workAreas.join(', ') || 'General'}`,
      `Scope: ${payload.scope}`
    ].join('\n');

    const copyBtn = el('button', {
      type: 'button',
      className: 'tk-btn tk-btn--ghost tk-btn--sm',
      textContent: 'Copy enquiry details',
      onClick: async () => {
        try {
          await navigator.clipboard.writeText(plainSummary);
          copyBtn.textContent = 'Copied ✓';
        } catch (_) {
          copyBtn.textContent = 'Email info@tachos.co.uk directly';
        }
      }
    });

    surveyStatus.replaceChildren(
      el(
        'div',
        { className: 'tk-status-box tk-status-box--fallback' },
        el('strong', { textContent: 'Direct email handover ready — no enquiry lost. ' }),
        'Our automated intake service is currently offline, so we have pre-filled your site survey brief for direct delivery to info@tachos.co.uk.',
        el(
          'div',
          { className: 'tk-status-actions' },
          el('a', {
            className: 'tk-btn tk-btn--primary tk-btn--sm',
            href: mailtoHref,
            textContent: 'Open pre-filled email to info@tachos.co.uk →'
          }),
          copyBtn
        )
      )
    );
  }

  if (surveyForm) {
    surveyForm.addEventListener('submit', async (evt) => {
      evt.preventDefault();
      if (!surveyStatus) return;

      const fd = new FormData(surveyForm);
      const payload = {
        name: String(fd.get('name') || '').trim(),
        company: String(fd.get('company') || '').trim(),
        email: String(fd.get('email') || '').trim(),
        workAreas: fd.getAll('workAreas').map((v) => String(v)),
        region: String(fd.get('region') || '').trim(),
        scope: String(fd.get('scope') || '').trim()
      };

      if (!payload.name || !payload.email || !payload.scope) {
        surveyStatus.replaceChildren(
          el('div', {
            className: 'tk-status-box tk-status-box--error',
            textContent: 'Please complete your name, work email, and project scope before submitting.'
          })
        );
        return;
      }

      if (surveySubmitBtn) {
        surveySubmitBtn.disabled = true;
        surveySubmitBtn.textContent = 'Sending request…';
      }
      surveyStatus.replaceChildren();

      try {
        const res = await fetchJson(
          `${API_BASE}/inquiries`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          },
          10000
        );

        if (res && res.ok) {
          const refText = res.inquiryId ? ` (Ref: ${res.inquiryId})` : '';
          surveyStatus.replaceChildren(
            el(
              'div',
              { className: 'tk-status-box tk-status-box--ok' },
              el('strong', { textContent: `Site survey request received${refText}. ` }),
              res.message ||
                'Thank you — a TACHOS delivery engineer will respond directly to confirm scoping details.'
            )
          );
          surveyForm.reset();
        } else {
          renderSurveyFallback(payload);
        }
      } catch (_) {
        renderSurveyFallback(payload);
      } finally {
        if (surveySubmitBtn) {
          surveySubmitBtn.disabled = false;
          surveySubmitBtn.textContent = 'Send Site Survey Request';
        }
      }
    });
  }

  /* Bind all [data-open-survey] triggers across the page */
  document.addEventListener('click', (evt) => {
    const trigger = evt.target && evt.target.closest ? evt.target.closest('[data-open-survey]') : null;
    if (!trigger) return;
    evt.preventDefault();
    openSurveyModal(trigger.dataset.workArea || '', trigger);
  });

  /* Live Industry News & Technical Wire (served from VPS ai.tachos.co.uk/kb/api/v1/news) */
  const newsSection = document.getElementById('news-wire');
  const newsGrid = document.getElementById('news-wire-grid');
  const newsFilters = document.getElementById('news-wire-filters');
  const newsRssLink = document.getElementById('news-wire-rss');
  let activeNewsCategory = 'all';

  function formatNewsDate(raw) {
    if (!raw) return '';
    try {
      const d = new Date(raw);
      if (Number.isNaN(d.getTime())) return '';
      return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    } catch (_) {
      return '';
    }
  }

  function renderNewsWire(items) {
    if (!newsSection || !newsGrid) return;
    const isBlogPage = document.body && document.body.classList.contains('blog-page');
    if (!Array.isArray(items) || items.length === 0) {
      if (activeNewsCategory === 'all' && !isBlogPage) {
        newsSection.hidden = true;
      } else {
        newsGrid.replaceChildren(
          el('div', {
            className: 'kb-empty',
            textContent:
              activeNewsCategory === 'all'
                ? 'Live dispatches are temporarily unavailable — browse the Technical Register below or open the forum.'
                : 'No items in this category yet.'
          })
        );
      }
      return;
    }

    newsSection.hidden = false;
    const cards = items.map((item) => {
      const catLabel =
        item.category === 'digest'
          ? 'Weekly Digest'
          : item.category === 'technical'
            ? 'Technical Briefing'
            : 'Industry News';
      const metaParts = [toPlainExcerpt(item.sourceName || 'TACHOS Wire', 60), formatNewsDate(item.publishedAt)].filter(Boolean).join(' · ');
      const actions = [];
      const validForumUrl = safeUrl(item.forumUrl);
      if (validForumUrl && !/[?&]t=live_/i.test(validForumUrl)) {
        actions.push(
          el('a', {
            className: 'tk-btn tk-btn--teal tk-btn--sm',
            href: validForumUrl,
            target: '_blank',
            rel: 'noopener noreferrer',
            textContent: 'Discuss in Forum ↗'
          })
        );
      }
      const validSourceUrl = safeUrl(item.sourceUrl);
      if (validSourceUrl && validSourceUrl !== validForumUrl) {
        actions.push(
          el('a', {
            className: 'tk-btn tk-btn--ghost tk-btn--sm',
            href: validSourceUrl,
            target: '_blank',
            rel: 'noopener noreferrer',
            textContent: 'Source ↗'
          })
        );
      }
      return el(
        'article',
        { className: `kb-card tk-news-card tk-news-card--${item.category || 'news'}` },
        el(
          'div',
          { className: 'kb-card__top' },
          el('span', { className: `tk-badge ${item.category === 'technical' ? 'tk-badge--ai' : 'tk-badge--verified'}`, textContent: catLabel }),
          el('span', { className: 'tk-news-card__meta', textContent: metaParts })
        ),
        el('h3', { className: 'kb-card__title', textContent: toPlainExcerpt(item.title || 'Industry Update', 150) }),
        el('p', { className: 'kb-card__summary', textContent: toPlainExcerpt(item.summary || '', 220) }),
        actions.length > 0 ? el('div', { className: 'tk-news-card__actions' }, ...actions) : null
      );
    });

    newsGrid.replaceChildren(...cards);
  }

  async function loadNewsWire(category = activeNewsCategory) {
    if (!newsSection || !newsGrid) return;
    const isBlogPage = document.body && document.body.classList.contains('blog-page');
    activeNewsCategory = category || 'all';
    if (newsRssLink) {
      newsRssLink.href = `${API_BASE}/news/rss.xml`;
    }
    try {
      const qs = new URLSearchParams({ category: activeNewsCategory, limit: isBlogPage ? '9' : '6' });
      const data = await fetchJson(`${API_BASE}/news?${qs.toString()}`, {}, 7000);
      renderNewsWire(Array.isArray(data?.items) ? data.items : []);
    } catch (_) {
      if (isBlogPage) {
        renderNewsWire([]);
      } else if (activeNewsCategory === 'all') {
        newsSection.hidden = true;
      }
    }
  }

  if (newsFilters) {
    newsFilters.addEventListener('click', (evt) => {
      const btn = evt.target && evt.target.closest ? evt.target.closest('[data-news-category]') : null;
      if (!btn) return;
      const cat = btn.dataset.newsCategory || 'all';
      newsFilters.querySelectorAll('[data-news-category]').forEach((b) => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      loadNewsWire(cat);
    });
  }

  /* Wire drawers and boot live data with graceful static fallback */
  wireDrawerChrome(readerBackdrop);
  wireDrawerChrome(threadBackdrop);
  wireDrawerChrome(surveyBackdrop);

  syncFilterButtons();
  loadKbStatus();
  loadArticles();
  loadNewsWire('all');
  loadSpecialists();
  loadForumTopics('');
})();
