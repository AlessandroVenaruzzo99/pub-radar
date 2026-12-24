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
