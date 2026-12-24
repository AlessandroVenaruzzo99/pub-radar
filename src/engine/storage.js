const LS_KEY = 'pubradar_workspace_v1';

async function fetchJsonSafe(url, opts = {}) {
  const res = await fetch(url, opts);
  if (!res.ok) throw new Error(`HTTP ${res.status} on ${url}`);
  return res.json();
}

export function normalizeArchivedList(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((item) => {
      if (typeof item === 'string') return { venue_id: item, archived_at: null, reason: '' };
      if (item && typeof item === 'object' && item.venue_id) return item;
      return null;
    })
    .filter(Boolean);
}

export async function loadInitialData() {
  let mode = 'github_pages';
  let repoPath = '';
  try {
    const health = await fetchJsonSafe('./api/health', { cache: 'no-store' });
    if (health && health.ok && health.mode === 'local_desktop') {
      mode = 'local_desktop';
      repoPath = health.repo_path || '';
    }
  } catch {
    mode = 'github_pages';
  }

  let venuesDoc;
  let verification;
  let workspace;

  if (mode === 'local_desktop') {
    [venuesDoc, verification, workspace] = await Promise.all([
      fetchJsonSafe('./api/venues', { cache: 'no-store' }),
      fetchJsonSafe('./api/verification', { cache: 'no-store' }),
      fetchJsonSafe('./api/workspace', { cache: 'no-store' }),
    ]);
  } else {
    [venuesDoc, verification] = await Promise.all([
      fetchJsonSafe('./data/venues.json', { cache: 'no-store' }),
      fetchJsonSafe('./data/verification_report.json', { cache: 'no-store' }).catch(() => ({
        generated_at: null,
        mode: 'missing',
        total_venues: 0,
        summary: {},
        items: [],
      })),
    ]);
    const saved = localStorage.getItem(LS_KEY);
    if (saved) {
      try {
        workspace = JSON.parse(saved);
      } catch {
        workspace = null;
      }
    }
    if (!workspace) {
      workspace = await fetchJsonSafe('./data/workspace.sample.json', { cache: 'no-store' });
      localStorage.setItem(LS_KEY, JSON.stringify(workspace));
    }
  }

  workspace.archived_venues = normalizeArchivedList(workspace.archived_venues);
  workspace.custom_venues = Array.isArray(workspace.custom_venues) ? workspace.custom_venues : [];
  workspace.venue_checklists = workspace.venue_checklists && typeof workspace.venue_checklists === 'object'
    ? workspace.venue_checklists
    : {};
  workspace.papers = Array.isArray(workspace.papers) ? workspace.papers : [];

  return {
    mode,
    repoPath,
    categories: venuesDoc.categories || [],
    baseVenues: venuesDoc.venues || [],
    venuesUpdatedAt: venuesDoc.updated_at || null,
    verification,
    workspace,
  };
}

export async function persistWorkspace(mode, workspace) {
  localStorage.setItem(LS_KEY, JSON.stringify(workspace));
  if (mode === 'local_desktop') {
    await fetchJsonSafe('./api/workspace', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(workspace),
    });
  }
}

export async function runServerVerify(opts = {}) {
  return fetchJsonSafe('./api/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(opts),
  });
}

export function getMergedVenues(baseVenues, workspace) {
  const useDefault = workspace?.researcher_profile?.use_default_catalog !== false;
  const byId = new Map();
  if (useDefault) {
    for (const v of baseVenues) {
      if (v?.id) byId.set(v.id, v);
    }
  }
  for (const cv of workspace?.custom_venues || []) {
    if (cv?.id) {
      byId.set(cv.id, { ...cv, custom: true });
    }
  }
  return [...byId.values()];
}

export function getArchivedIdSet(workspace) {
  return new Set(normalizeArchivedList(workspace.archived_venues).map((x) => x.venue_id));
}

const VALID_CATEGORIES = new Set([
  'conference',
  'apc_waiver_indexed',
  'apc_waiver_emerging',
  'diamond_oa',
  'crui_subscription',
  'anti_trap',
]);

const VALID_SELECTIVITY = new Set(['very_high', 'high', 'medium_high', 'medium']);

const DEFAULT_CHECKLIST = [
  'Verify official CFP / Aims & Scope',
  'Check formatting template and page limits',
  'Upload final version before the deadline',
];

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function clampNum(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function slugifyVenueId(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

export function normalizeCustomVenue(raw, existing = null) {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Venue entry must be a JSON object.');
  }
  const shortName = String(raw.short_name ?? existing?.short_name ?? '').trim();
  const name = String(raw.name ?? existing?.name ?? '').trim();
  if (!shortName || !name) {
    throw new Error("Venue requires both 'short_name' and 'name'.");
  }

  const rawId = String(existing?.id || raw.id || '').trim();
  const id = rawId || `custom-${slugifyVenueId(shortName) || Date.now()}`;

  const rawType = String(raw.type ?? existing?.type ?? 'conference').trim();
  const type = rawType === 'journal' ? 'journal' : 'conference';

  const defaultCat = type === 'conference' ? 'conference' : 'diamond_oa';
  const rawCat = String(raw.category ?? existing?.category ?? defaultCat).trim();
  const category = VALID_CATEGORIES.has(rawCat) ? rawCat : defaultCat;

  const dlIn = raw.deadlines && typeof raw.deadlines === 'object' ? raw.deadlines : {};
  const existingDl = existing?.deadlines || {};
  const paperDlRaw = 'paper_deadline' in raw ? raw.paper_deadline : ('paper' in dlIn ? dlIn.paper : existingDl.paper);
  const absDlRaw = 'abstract_deadline' in raw ? raw.abstract_deadline : ('abstract' in dlIn ? dlIn.abstract : existingDl.abstract);
  const paperDl = paperDlRaw ? String(paperDlRaw).trim() || null : null;
  const abstractDl = absDlRaw ? String(absDlRaw).trim() || null : null;
  const isTbd = Boolean('is_tbd' in raw ? raw.is_tbd : ('is_tbd' in dlIn ? dlIn.is_tbd : existingDl.is_tbd));
  const deadlineNote = String(
    'deadline_note' in raw ? raw.deadline_note : ('deadline_note' in dlIn ? dlIn.deadline_note : (existingDl.deadline_note ?? '')),
  ).trim();

  const apcIn = raw.apc && typeof raw.apc === 'object' ? raw.apc : {};
  const existingApc = existing?.apc || {};
  const defaultApcModel = type === 'conference'
    ? 'conference_registration'
    : (category === 'apc_waiver_indexed' || category === 'apc_waiver_emerging')
      ? 'waiver_deadline'
      : category === 'diamond_oa'
        ? 'diamond_oa'
        : 'crui_care';
  const apcModel = String(raw.apc_model || apcIn.model || existingApc.model || defaultApcModel).trim();
  const currentCostLabel = String(
    'current_cost_label' in raw
      ? raw.current_cost_label
      : ('current_cost_label' in apcIn ? apcIn.current_cost_label : (existingApc.current_cost_label || '')),
  ).trim() || 'TBD';
  const waiverDlRaw = 'waiver_deadline' in raw
    ? raw.waiver_deadline
    : ('waiver_deadline' in apcIn ? apcIn.waiver_deadline : existingApc.waiver_deadline);
  const waiverDl = waiverDlRaw ? String(waiverDlRaw).trim() || null : (apcModel === 'waiver_deadline' ? paperDl : null);

  const rankIn = raw.rankings && typeof raw.rankings === 'object' ? raw.rankings : {};
  const existingRank = existing?.rankings || {};
  const tierRaw = 'tier' in raw ? raw.tier : ('tier' in rankIn ? rankIn.tier : (existingRank.tier ?? 2));
  const tier = Math.round(clampNum(tierRaw, 1, 3, 2));
  const indexedScopus = Boolean(
    'indexed_scopus' in raw
      ? raw.indexed_scopus
      : ('indexed_scopus' in rankIn ? rankIn.indexed_scopus : (existingRank.indexed_scopus ?? false)),
  );
  const indexedWos = Boolean(
    'indexed_wos' in raw
      ? raw.indexed_wos
      : ('indexed_wos' in rankIn ? rankIn.indexed_wos : (existingRank.indexed_wos ?? false)),
  );
  const indexedDoaj = Boolean(
    'indexed_doaj' in raw
      ? raw.indexed_doaj
      : ('indexed_doaj' in rankIn ? rankIn.indexed_doaj : (existingRank.indexed_doaj ?? false)),
  );
  const communityLabel = String(
    'community_label' in raw
      ? raw.community_label
      : ('community_label' in rankIn ? rankIn.community_label : (existingRank.community_label || '')),
  ).trim() || `Tier ${tier}`;

  const rankings = {
    ...existingRank,
    ...rankIn,
    tier,
    indexed_scopus: indexedScopus,
    indexed_wos: indexedWos,
    indexed_doaj: indexedDoaj,
    community_label: communityLabel,
  };
  for (const optKey of ['jcr_quartile', 'scopus_quartile', 'icore_2026']) {
    if (optKey in raw && raw[optKey] != null) {
      rankings[optKey] = String(raw[optKey]).trim();
    }
  }

  const orientIn = raw.orientation && typeof raw.orientation === 'object' ? raw.orientation : {};
  const existingOrient = existing?.orientation || {};
  const orientation = {
    theoretical: clampNum('theoretical' in raw ? raw.theoretical : ('theoretical' in orientIn ? orientIn.theoretical : existingOrient.theoretical), 0, 100, 50),
    applied: clampNum('applied' in raw ? raw.applied : ('applied' in orientIn ? orientIn.applied : existingOrient.applied), 0, 100, 80),
    industrial: clampNum('industrial' in raw ? raw.industrial : ('industrial' in orientIn ? orientIn.industrial : existingOrient.industrial), 0, 100, 50),
  };

  const selRaw = String(raw.selectivity ?? existing?.selectivity ?? 'high').trim();
  const selectivity = VALID_SELECTIVITY.has(selRaw) ? selRaw : 'high';

  const linksIn = raw.links && typeof raw.links === 'object' ? raw.links : {};
  const existingLinks = existing?.links || {};
  const homepage = String(
    'cfp_url' in raw && raw.cfp_url
      ? raw.cfp_url
      : (linksIn.homepage || raw.url || existingLinks.homepage || ''),
  ).trim();
  const cfpOrScope = String(
    'cfp_url' in raw
      ? (raw.cfp_url || linksIn.cfp_or_scope || homepage)
      : (linksIn.cfp_or_scope || homepage || existingLinks.cfp_or_scope || ''),
  ).trim();
  const guidelines = String(
    linksIn.guidelines_or_apc || existingLinks.guidelines_or_apc || cfpOrScope || homepage,
  ).trim();
  const indexingUrl = String(linksIn.indexing || existingLinks.indexing || '').trim();
  const links = {
    homepage: homepage || cfpOrScope,
    cfp_or_scope: cfpOrScope || homepage,
    guidelines_or_apc: guidelines || cfpOrScope || homepage,
  };
  if (indexingUrl) links.indexing = indexingUrl;

  const arIn = raw.acceptance_rate && typeof raw.acceptance_rate === 'object' ? raw.acceptance_rate : null;
  const existingAr = existing?.acceptance_rate || {};
  let acceptanceRate;
  if ('acceptance_rate_pct' in raw) {
    const rawPctStr = String(raw.acceptance_rate_pct ?? '').trim();
    const num = rawPctStr ? Number(rawPctStr) : NaN;
    if (Number.isFinite(num) && num >= 1 && num <= 100) {
      const today = todayIso();
      const unchanged = existingAr.pct === num && existingAr.as_of;
      acceptanceRate = {
        pct: num,
        display: `${num}%`,
        year: unchanged ? existingAr.year : today.slice(0, 4),
        as_of: unchanged ? existingAr.as_of : today,
        basis: unchanged ? (existingAr.basis || 'User-entered acceptance rate') : 'User-entered acceptance rate',
        source_url: existingAr.source_url || links.cfp_or_scope || null,
        verified: true,
        exact: true,
      };
    } else {
      acceptanceRate = {
        pct: null,
        display: null,
        year: null,
        as_of: null,
        basis: 'Not officially published',
        source_url: null,
        verified: false,
        exact: false,
      };
    }
  } else {
    const srcAr = arIn || existingAr;
    const rawPct = srcAr.pct;
    const pct = typeof rawPct === 'number' && Number.isFinite(rawPct) && rawPct > 0 && rawPct <= 100 ? rawPct : null;
    const verified = pct !== null ? Boolean(srcAr.verified ?? true) : false;
    const exact = verified && pct !== null ? Boolean(srcAr.exact ?? true) : false;
    const asOf = String(srcAr.as_of || srcAr.year || '').trim() || (verified ? todayIso() : null);
    const year = String(srcAr.year || (asOf ? asOf.slice(0, 4) : '')).trim() || null;
    acceptanceRate = {
      pct,
      display: srcAr.display ? String(srcAr.display).trim() : (pct !== null ? `${pct}%` : null),
      year,
      as_of: asOf,
      basis: String(srcAr.basis || (verified ? 'Verified primary source' : 'Not officially published')).trim(),
      source_url: srcAr.source_url ? String(srcAr.source_url).trim() : null,
      verified,
      exact,
    };
  }

  let topics;
  if ('topics' in raw) {
    if (Array.isArray(raw.topics)) {
      topics = raw.topics.map((x) => String(x).trim().toLowerCase()).filter(Boolean);
    } else if (typeof raw.topics === 'string') {
      topics = raw.topics.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
    } else {
      topics = [];
    }
  } else {
    topics = Array.isArray(existing?.topics) ? [...existing.topics] : [];
  }

  let procedureChecklist;
  if (Array.isArray(raw.procedure_checklist) && raw.procedure_checklist.some((x) => String(x).trim())) {
    procedureChecklist = raw.procedure_checklist.map((x) => String(x).trim()).filter(Boolean);
  } else if (Array.isArray(existing?.procedure_checklist) && existing.procedure_checklist.length > 0) {
    procedureChecklist = [...existing.procedure_checklist];
  } else {
    procedureChecklist = [...DEFAULT_CHECKLIST];
  }

  const verIn = raw.verification && typeof raw.verification === 'object' ? raw.verification : {};
  const existingVer = existing?.verification || {};
  const warning = String(
    'warning' in raw ? raw.warning : ('warning' in verIn ? verIn.warning : (existingVer.warning ?? '')),
  ).trim();
  const verifyUrl = String(raw.verify_url || verIn.verify_url || existingVer.verify_url || links.cfp_or_scope || links.homepage || '').trim();
  const expectedPatterns = Array.isArray(raw.expected_patterns)
    ? raw.expected_patterns.map((p) => String(p)).filter((p) => p.trim())
    : Array.isArray(verIn.expected_patterns)
      ? verIn.expected_patterns.map((p) => String(p)).filter((p) => p.trim())
      : Array.isArray(existingVer.expected_patterns)
        ? [...existingVer.expected_patterns]
        : [];
  const verification = {
    last_verified: String(verIn.last_verified || existingVer.last_verified || todayIso()).trim(),
    status: String(verIn.status || existingVer.status || (warning || category === 'anti_trap' ? 'warning' : 'ok')).trim(),
    verify_url: verifyUrl,
    expected_patterns: expectedPatterns,
    warning,
  };

  return {
    id,
    custom: true,
    name,
    short_name: shortName,
    type,
    category,
    publisher: String(raw.publisher ?? existing?.publisher ?? 'Custom entry').trim() || 'Custom entry',
    location: 'location' in raw
      ? (raw.location ? String(raw.location).trim() || null : null)
      : (existing?.location ?? null),
    event_dates: 'event_dates' in raw
      ? (raw.event_dates ? String(raw.event_dates).trim() || null : null)
      : (existing?.event_dates ?? null),
    deadlines: {
      abstract: abstractDl,
      paper: paperDl,
      is_tbd: isTbd,
      deadline_note: deadlineNote,
    },
    apc: {
      model: apcModel,
      current_cost_label: currentCostLabel,
      waiver_deadline: waiverDl,
    },
    rankings,
    orientation,
    selectivity,
    acceptance_rate: acceptanceRate,
    topics,
    aims_scope: String('aims_scope' in raw ? raw.aims_scope : (existing?.aims_scope ?? '')).trim(),
    procedure_checklist: procedureChecklist,
    links,
    verification,
  };
}

export function parseVenuePackJson(rawText) {
  let cleaned = String(rawText || '').trim();
  if (!cleaned) {
    throw new Error('Paste or select a Venue Pack JSON.');
  }
  cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    throw new Error(`Malformed JSON: ${err.message}`);
  }

  let researchDomain = null;
  let candidates = [];
  if (Array.isArray(parsed)) {
    candidates = parsed;
  } else if (parsed && typeof parsed === 'object' && Array.isArray(parsed.venues)) {
    candidates = parsed.venues;
    if (typeof parsed.research_domain === 'string' && parsed.research_domain.trim()) {
      researchDomain = parsed.research_domain.trim();
    }
  } else if (parsed && typeof parsed === 'object' && (parsed.short_name || parsed.name)) {
    candidates = [parsed];
  } else {
    throw new Error('Expected a JSON array of venues or an object with a "venues" array.');
  }

  const venues = [];
  let skipped = 0;
  for (const item of candidates) {
    try {
      venues.push(normalizeCustomVenue(item));
    } catch {
      skipped += 1;
    }
  }
  if (venues.length === 0) {
    throw new Error('No valid venues found (each entry requires "short_name" and "name").');
  }
  return { researchDomain, venues, skipped };
}

export function mergeVenuePackIntoWorkspace(workspace, normalizedVenues, researchDomain = null) {
  workspace.custom_venues = Array.isArray(workspace.custom_venues) ? workspace.custom_venues : [];
  let created = 0;
  let updated = 0;
  for (const incoming of normalizedVenues) {
    const idx = workspace.custom_venues.findIndex((v) => v.id === incoming.id);
    if (idx >= 0) {
      workspace.custom_venues[idx] = { ...workspace.custom_venues[idx], ...incoming, custom: true };
      updated += 1;
    } else {
      workspace.custom_venues.push({ ...incoming, custom: true });
      created += 1;
    }
  }
  workspace.researcher_profile = workspace.researcher_profile || {};
  workspace.researcher_profile.onboarding_dismissed = true;
  if (researchDomain) {
    const curDom = String(workspace.researcher_profile.research_domain || '').trim();
    if (!curDom || curDom === 'Robotics & AI' || curDom === 'Custom Domain') {
      workspace.researcher_profile.research_domain = researchDomain;
    }
  }
  return { created, updated, total: workspace.custom_venues.length };
}

export function buildVenuePackExport(workspace) {
  const domain = String(workspace?.researcher_profile?.research_domain || 'Custom Domain').trim() || 'Custom Domain';
  return {
    schema_version: 1,
    pack_type: 'pubradar_venue_pack',
    research_domain: domain,
    exported_at: todayIso(),
    venues: Array.isArray(workspace?.custom_venues) ? workspace.custom_venues : [],
  };
}

