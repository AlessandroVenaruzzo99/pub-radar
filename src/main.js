import './styles/index.css';
import {
  getArchivedIdSet,
  getMergedVenues,
  loadInitialData,
  persistWorkspace,
  runServerVerify,
} from './engine/storage.js';
import { downloadTextFile, generateIcs } from './engine/ics.js';
import { escapeHtml } from './engine/timeline.js';
import { renderOverviewView } from './views/overviewView.js';
import { renderMatcherView } from './views/matcherView.js';
import { renderVenuesView } from './views/venuesView.js';
import { renderPapersView } from './views/papersView.js';
import { renderArchiveView } from './views/archiveView.js';
import { renderSyncView } from './views/syncView.js';
import { renderVenueDrawer } from './components/venueDrawer.js';
import { renderVenueModal } from './components/venueModal.js';

const state = {
  loading: true,
  error: null,
  mode: 'github_pages',
  repoPath: '',
  categories: [],
  baseVenues: [],
  venuesUpdatedAt: null,
  verification: null,
  workspace: null,
  activeView: 'overview',
  selectedVenueId: null,
  venueModalOpen: false,
  paperFormOpen: false,
  verifying: false,
  toast: null,
  matcherState: {
    query: '',
    selectedTopics: [],
    theoretical: 50,
    applied: 85,
    industrial: 60,
    venueType: 'all',
    budgetMode: 'all',
    requireIndexed: 'any',
    readyInWeeks: 8,
    includeAntiTrap: false,
    targetPaperId: '',
  },
  venuesState: {
    category: 'all',
    search: '',
    sort: 'deadline',
  },
};

let toastTimer = null;
function showToast(msg) {
  state.toast = msg;
  renderToastOnly();
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    state.toast = null;
    renderToastOnly();
  }, 3200);
}

function renderToastOnly() {
  let el = document.getElementById('pubradar-toast');
  if (!state.toast) {
    if (el) el.remove();
    return;
  }
  if (!el) {
    el = document.createElement('div');
    el.id = 'pubradar-toast';
    el.className = 'toast';
    el.setAttribute('role', 'status');
    document.body.appendChild(el);
  }
  el.textContent = state.toast;
}

async function saveWs(msg) {
  try {
    await persistWorkspace(state.mode, state.workspace);
    if (msg) showToast(msg);
  } catch (err) {
    showToast(msg ? `${msg} (salvato solo in browser)` : `Salvataggio disco non disponibile: ${err.message}`);
  }
}

function buildCtx() {
  const venues = getMergedVenues(state.baseVenues, state.workspace);
  const archivedIds = getArchivedIdSet(state.workspace);
  const leadWeeks = Number(state.workspace?.researcher_profile?.default_lead_weeks || 8);
  return {
    mode: state.mode,
    repoPath: state.repoPath,
    categories: state.categories,
    venues,
    archivedIds,
    workspace: state.workspace,
    verification: state.verification,
    verifying: state.verifying,
    matcherState: state.matcherState,
    venuesState: state.venuesState,
    paperFormOpen: state.paperFormOpen,
    leadWeeks,
  };
}

function renderApp(preserveFocusId = null) {
  const root = document.getElementById('app');
  if (state.loading) {
    root.innerHTML = `<div style="padding:48px; text-align:center; color:var(--ink-muted); font-family:var(--font-serif); font-size:20px;">Caricamento PubRadar…</div>`;
    return;
  }
  if (state.error) {
    root.innerHTML = `<div style="padding:48px; max-width:640px; margin:0 auto;"><h2>Errore di caricamento</h2><p>${escapeHtml(state.error)}</p></div>`;
    return;
  }

  let selStart = null;
  let selEnd = null;
  if (preserveFocusId) {
    const active = document.getElementById(preserveFocusId);
    if (active && typeof active.selectionStart === 'number') {
      selStart = active.selectionStart;
      selEnd = active.selectionEnd;
    }
  }

  const ctx = buildCtx();
  const activeVenueCount = ctx.venues.filter((v) => !ctx.archivedIds.has(v.id) && v.category !== 'anti_trap').length;

  const navItems = [
    { id: 'overview', label: 'Panoramica', count: null },
    { id: 'matcher', label: 'Smart Matcher', count: null },
    { id: 'venues', label: 'Conferenze & Journal', count: activeVenueCount },
    { id: 'papers', label: 'Paper & Cascade', count: ctx.workspace.papers.length },
    { id: 'archive', label: 'Archivio', count: ctx.archivedIds.size },
    { id: 'sync', label: 'Verifica & MCP', count: null },
  ];

  let viewHtml = '';
  switch (state.activeView) {
    case 'matcher':
      viewHtml = renderMatcherView(ctx);
      break;
    case 'venues':
      viewHtml = renderVenuesView(ctx);
      break;
    case 'papers':
      viewHtml = renderPapersView(ctx);
      break;
    case 'archive':
      viewHtml = renderArchiveView(ctx);
      break;
    case 'sync':
      viewHtml = renderSyncView(ctx);
      break;
    default:
      viewHtml = renderOverviewView(ctx);
  }

  const selectedVenue = state.selectedVenueId
    ? ctx.venues.find((v) => v.id === state.selectedVenueId)
    : null;

  root.innerHTML = `
    <div class="app-shell">
      <aside class="sidebar">
        <div class="brand">
          <img src="./icon.svg" alt="PubRadar" />
          <div>
            <div class="brand-name">PubRadar</div>
            <div class="brand-sub">Academic Workbench</div>
          </div>
        </div>

        <nav class="nav-list" aria-label="Navigazione principale">
          ${navItems.map((it) => `
            <button class="nav-btn ${state.activeView === it.id ? 'active' : ''}" data-action="goto-view" data-view="${it.id}">
              <span class="nav-btn-left">${escapeHtml(it.label)}</span>
              ${it.count !== null ? `<span class="nav-count">${it.count}</span>` : ''}
            </button>
          `).join('')}
        </nav>

        <div class="sidebar-footer">
          <div class="mode-indicator">
            <span class="mode-dot ${state.mode === 'local_desktop' ? '' : 'static'}"></span>
            <span>${state.mode === 'local_desktop' ? 'Desktop locale (sync disco)' : 'Web statico (localStorage)'}</span>
          </div>
          <div>Dataset aggiornato: <span class="mono">${escapeHtml(state.venuesUpdatedAt || '—')}</span></div>
          <a href="https://github.com/AlessandroVenaruzzo99/pub-radar" target="_blank" rel="noopener noreferrer">Repository GitHub ↗</a>
        </div>
      </aside>

      <main class="main-area">
        ${viewHtml}
      </main>
    </div>
    ${renderVenueDrawer(selectedVenue, ctx)}
    ${renderVenueModal(state.venueModalOpen)}
  `;

  if (preserveFocusId) {
    const el = document.getElementById(preserveFocusId);
    if (el) {
      el.focus();
      if (selStart !== null && typeof el.setSelectionRange === 'function') {
        el.setSelectionRange(selStart, selEnd);
      }
    }
  }
}

function slugify(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

async function archiveVenue(venueId, reason = 'Rimossa manualmente') {
  const archived = state.workspace.archived_venues;
  if (!archived.some((x) => x.venue_id === venueId)) {
    archived.push({
      venue_id: venueId,
      archived_at: new Date().toISOString().slice(0, 10),
      reason,
    });
    await saveWs('Sede archiviata (esclusa da Matcher e .ics).');
  }
  renderApp();
}

async function restoreVenue(venueId) {
  state.workspace.archived_venues = state.workspace.archived_venues.filter((x) => x.venue_id !== venueId);
  await saveWs('Sede ripristinata nel radar.');
  renderApp();
}

function exportAllIcs() {
  const ctx = buildCtx();
  const { content, eventCount } = generateIcs({
    venues: ctx.venues,
    archivedIds: ctx.archivedIds,
    leadWeeks: ctx.leadWeeks,
  });
  downloadTextFile('pubradar-scadenze-attive.ics', content);
  showToast(`Esportati ${eventCount} eventi .ics (archiviate escluse).`);
}

function exportCascadeIcs() {
  const ctx = buildCtx();
  const only = new Set();
  for (const p of ctx.workspace.papers || []) {
    for (const c of p.cascade || []) {
      if (c.status === 'active' || c.status === 'queued') only.add(c.venue_id);
    }
  }
  if (only.size === 0) {
    showToast('Nessuna sede presente nelle Cascade dei paper.');
    return;
  }
  const { content, eventCount } = generateIcs({
    venues: ctx.venues,
    archivedIds: ctx.archivedIds,
    onlyVenueIds: only,
    leadWeeks: ctx.leadWeeks,
    calendarName: 'PubRadar — Cascade Paper',
  });
  downloadTextFile('pubradar-cascade-paper.ics', content);
  showToast(`Esportati ${eventCount} eventi delle Cascade attive.`);
}

// Event delegation
document.addEventListener('click', async (ev) => {
  const stopInside = ev.target.closest('[data-stop-propagation]');
  const btn = ev.target.closest('[data-action]');
  if (!btn) return;
  const action = btn.dataset.action;

  if ((action === 'close-drawer' || action === 'close-venue-modal') && stopInside && btn.classList.contains('overlay-backdrop')) {
    return;
  }

  switch (action) {
    case 'goto-view': {
      state.activeView = btn.dataset.view;
      if (btn.dataset.category) state.venuesState.category = btn.dataset.category;
      window.scrollTo({ top: 0, behavior: 'instant' });
      renderApp();
      break;
    }
    case 'open-venue': {
      state.selectedVenueId = btn.dataset.venueId;
      renderApp();
      break;
    }
    case 'close-drawer': {
      state.selectedVenueId = null;
      renderApp();
      break;
    }
    case 'open-venue-modal': {
      state.venueModalOpen = true;
      renderApp();
      break;
    }
    case 'close-venue-modal': {
      state.venueModalOpen = false;
      renderApp();
      break;
    }
    case 'set-venue-category': {
      state.venuesState.category = btn.dataset.category;
      renderApp();
      break;
    }
    case 'archive-venue': {
      await archiveVenue(btn.dataset.venueId);
      break;
    }
    case 'restore-venue': {
      await restoreVenue(btn.dataset.venueId);
      break;
    }
    case 'restore-all-venues': {
      state.workspace.archived_venues = [];
      await saveWs('Tutte le sedi archiviate sono state ripristinate.');
      renderApp();
      break;
    }
    case 'toggle-topic-chip': {
      const topic = btn.dataset.topic;
      const list = state.matcherState.selectedTopics;
      const idx = list.indexOf(topic);
      if (idx >= 0) list.splice(idx, 1);
      else list.push(topic);
      renderApp();
      break;
    }
    case 'apply-orient-preset': {
      state.matcherState.theoretical = Number(btn.dataset.theo);
      state.matcherState.applied = Number(btn.dataset.app);
      state.matcherState.industrial = Number(btn.dataset.ind);
      renderApp();
      break;
    }
    case 'reset-matcher': {
      state.matcherState = {
        query: '',
        selectedTopics: [],
        theoretical: 50,
        applied: 85,
        industrial: 60,
        venueType: 'all',
        budgetMode: 'all',
        requireIndexed: 'any',
        readyInWeeks: 8,
        includeAntiTrap: false,
        targetPaperId: '',
      };
      renderApp();
      break;
    }
    case 'use-venue-in-matcher': {
      const ctx = buildCtx();
      const v = ctx.venues.find((x) => x.id === btn.dataset.venueId);
      if (v) {
        state.matcherState.query = v.topics?.slice(0, 5).join(' ') || v.short_name;
        state.matcherState.theoretical = v.orientation?.theoretical ?? 50;
        state.matcherState.applied = v.orientation?.applied ?? 80;
        state.matcherState.industrial = v.orientation?.industrial ?? 50;
        state.selectedVenueId = null;
        state.activeView = 'matcher';
        renderApp();
      }
      break;
    }
    case 'match-for-paper': {
      const p = state.workspace.papers.find((x) => x.id === btn.dataset.paperId);
      if (p) {
        state.matcherState.query = `${p.title} ${p.abstract || ''}`.trim();
        state.matcherState.selectedTopics = [...(p.topics || [])];
        state.matcherState.theoretical = p.orientation?.theoretical ?? 50;
        state.matcherState.applied = p.orientation?.applied ?? 85;
        state.matcherState.industrial = p.orientation?.industrial ?? 50;
        state.matcherState.readyInWeeks = Number(p.ready_in_weeks ?? 8);
        state.matcherState.targetPaperId = p.id;
        state.activeView = 'matcher';
        window.scrollTo({ top: 0, behavior: 'instant' });
        renderApp();
      }
      break;
    }
    case 'save-cascade-to-paper': {
      const select = document.getElementById('save-cascade-paper');
      const paperId = select ? select.value : state.workspace.papers[0]?.id;
      const p = state.workspace.papers.find((x) => x.id === paperId);
      const ids = (btn.dataset.venueIds || '').split(',').filter(Boolean);
      if (p && ids.length > 0) {
        p.cascade = ids.map((vid, idx) => ({
          tier: idx + 1,
          venue_id: vid,
          status: idx === 0 ? 'active' : 'queued',
          notes: 'Salvato da Smart Matcher',
        }));
        p.target_venue_id = ids[0];
        await saveWs(`Cascade salvata su "${p.title.slice(0, 32)}…".`);
        renderApp();
      }
      break;
    }
    case 'toggle-paper-form': {
      state.paperFormOpen = !state.paperFormOpen;
      renderApp();
      break;
    }
    case 'escalate-paper': {
      const p = state.workspace.papers.find((x) => x.id === btn.dataset.paperId);
      if (!p) break;
      const cascade = p.cascade || [];
      const activeIdx = cascade.findIndex((c) => c.status === 'active');
      if (activeIdx >= 0) {
        const cur = cascade[activeIdx];
        cur.status = 'rejected';
        p.history = Array.isArray(p.history) ? p.history : [];
        p.history.push({
          date: new Date().toISOString().slice(0, 10),
          venue_id: cur.venue_id,
          outcome: 'rejected',
          notes: 'Escalation manuale al Tier successivo',
        });
        const next = cascade.slice(activeIdx + 1).find((c) => c.status === 'queued');
        if (next) {
          next.status = 'active';
          p.target_venue_id = next.venue_id;
          await saveWs(`Escalation completata → Tier ${next.tier} attivo.`);
        } else {
          p.target_venue_id = null;
          await saveWs('Esito registrato; nessun altro Tier in coda.');
        }
        renderApp();
      }
      break;
    }
    case 'delete-paper': {
      const pid = btn.dataset.paperId;
      state.workspace.papers = state.workspace.papers.filter((p) => p.id !== pid);
      await saveWs('Paper eliminato.');
      renderApp();
      break;
    }
    case 'export-all-ics':
      exportAllIcs();
      break;
    case 'export-cascade-ics':
      exportCascadeIcs();
      break;
    case 'export-single-ics': {
      const ctx = buildCtx();
      const vid = btn.dataset.venueId;
      const { content, eventCount } = generateIcs({
        venues: ctx.venues,
        archivedIds: new Set(),
        onlyVenueIds: new Set([vid]),
        leadWeeks: ctx.leadWeeks,
      });
      if (eventCount === 0) {
        showToast('Questa sede è rolling / senza scadenza fissa.');
      } else {
        downloadTextFile(`pubradar-${vid}.ics`, content);
        showToast(`Esportato pubradar-${vid}.ics (${eventCount} eventi).`);
      }
      break;
    }
    case 'export-workspace-json': {
      downloadTextFile(
        `pubradar-workspace-${new Date().toISOString().slice(0, 10)}.json`,
        JSON.stringify(state.workspace, null, 2),
        'application/json;charset=utf-8',
      );
      showToast('Backup workspace JSON scaricato.');
      break;
    }
    case 'reset-sample-workspace': {
      const res = await fetch('./data/workspace.sample.json', { cache: 'no-store' });
      state.workspace = await res.json();
      await saveWs('Workspace demo ripristinato.');
      renderApp();
      break;
    }
    case 'copy-mcp-config': {
      const el = document.getElementById('mcp-config-snippet');
      if (el && navigator.clipboard) {
        await navigator.clipboard.writeText(el.textContent || '');
        showToast('Configurazione MCP copiata negli appunti.');
      }
      break;
    }
    case 'run-verify': {
      state.verifying = true;
      renderApp();
      try {
        const res = await runServerVerify({});
        if (res.report) state.verification = res.report;
        showToast('Verifica completata e report aggiornato.');
      } catch (err) {
        showToast(`Errore verifica: ${err.message}`);
      } finally {
        state.verifying = false;
        renderApp();
      }
      break;
    }
    default:
      break;
  }
});

let inputDebounce = null;
document.addEventListener('input', (ev) => {
  const t = ev.target;
  if (t.dataset.input === 'matcher-query') {
    state.matcherState.query = t.value;
    clearTimeout(inputDebounce);
    inputDebounce = setTimeout(() => renderApp('matcher-query'), 200);
    return;
  }
  if (t.dataset.input === 'venues-search') {
    state.venuesState.search = t.value;
    clearTimeout(inputDebounce);
    inputDebounce = setTimeout(() => renderApp('venues-search'), 120);
    return;
  }
  if (t.dataset.range) {
    const k = t.dataset.range;
    state.matcherState[k] = Number(t.value);
    const valId = k === 'theoretical' ? 'val-theo' : k === 'applied' ? 'val-app' : 'val-ind';
    const valEl = document.getElementById(valId);
    if (valEl) valEl.textContent = t.value;
  }
});

document.addEventListener('change', async (ev) => {
  const t = ev.target;
  if (t.dataset.range) {
    state.matcherState[t.dataset.range] = Number(t.value);
    renderApp();
    return;
  }
  if (t.dataset.change === 'matcher-venueType') {
    state.matcherState.venueType = t.value;
    renderApp();
    return;
  }
  if (t.dataset.change === 'matcher-budgetMode') {
    state.matcherState.budgetMode = t.value;
    renderApp();
    return;
  }
  if (t.dataset.change === 'matcher-requireIndexed') {
    state.matcherState.requireIndexed = t.value;
    renderApp();
    return;
  }
  if (t.dataset.change === 'matcher-readyInWeeks') {
    state.matcherState.readyInWeeks = Math.max(0, Number(t.value || 0));
    renderApp();
    return;
  }
  if (t.dataset.change === 'venues-sort') {
    state.venuesState.sort = t.value;
    renderApp();
    return;
  }
  if (t.dataset.change === 'set-lead-weeks') {
    state.workspace.researcher_profile = state.workspace.researcher_profile || {};
    state.workspace.researcher_profile.default_lead_weeks = Math.max(2, Math.min(24, Number(t.value || 8)));
    await saveWs('Anticipo predefinito aggiornato.');
    renderApp();
    return;
  }
  if (t.dataset.action === 'toggle-venue-check') {
    const vid = t.dataset.venueId;
    const idx = t.dataset.idx;
    state.workspace.venue_checklists[vid] = state.workspace.venue_checklists[vid] || {};
    state.workspace.venue_checklists[vid][idx] = t.checked;
    await saveWs();
    renderApp();
    return;
  }
  if (t.dataset.action === 'toggle-paper-check') {
    const p = state.workspace.papers.find((x) => x.id === t.dataset.paperId);
    if (p) {
      p.checklist = p.checklist || {};
      p.checklist[t.dataset.key] = t.checked;
      await saveWs();
      renderApp();
    }
    return;
  }
  if (t.dataset.action === 'import-workspace-json' && t.files?.[0]) {
    try {
      const txt = await t.files[0].text();
      const parsed = JSON.parse(txt);
      if (!parsed || typeof parsed !== 'object') throw new Error('JSON non valido');
      state.workspace = parsed;
      await saveWs('Workspace importato con successo.');
      renderApp();
    } catch (err) {
      showToast(`Errore import JSON: ${err.message}`);
    }
  }
});

document.addEventListener('submit', async (ev) => {
  if (ev.target.id === 'custom-venue-form') {
    ev.preventDefault();
    const fd = new FormData(ev.target);
    const shortName = String(fd.get('short_name') || '').trim();
    const name = String(fd.get('name') || '').trim();
    const type = String(fd.get('type') || 'conference');
    const paperDl = String(fd.get('paper_deadline') || '').trim() || null;
    const topics = String(fd.get('topics') || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const cfpUrl = String(fd.get('cfp_url') || '').trim();

    const venue = {
      id: `custom-${slugify(shortName) || Date.now()}`,
      custom: true,
      name,
      short_name: shortName,
      type,
      category: String(fd.get('category') || (type === 'conference' ? 'conference' : 'diamond_oa')),
      publisher: 'Custom entry',
      location: String(fd.get('location') || '').trim() || null,
      event_dates: null,
      deadlines: {
        abstract: null,
        paper: paperDl,
        is_tbd: false,
        deadline_note: 'Inserita manualmente nel workspace',
      },
      apc: {
        model: type === 'conference' ? 'conference_registration' : 'waiver_deadline',
        current_cost_label: String(fd.get('current_cost_label') || '').trim() || 'Da verificare',
        waiver_deadline: type === 'journal' ? paperDl : null,
      },
      rankings: {
        tier: Number(fd.get('tier') || 2),
        indexed_scopus: true,
        indexed_wos: false,
        indexed_doaj: false,
        community_label: String(fd.get('community_label') || '').trim() || `Tier ${fd.get('tier') || 2}`,
      },
      orientation: {
        theoretical: Number(fd.get('theoretical') || 50),
        applied: Number(fd.get('applied') || 80),
        industrial: Number(fd.get('industrial') || 50),
      },
      selectivity: 'high',
      topics,
      aims_scope: String(fd.get('aims_scope') || '').trim(),
      procedure_checklist: [
        'Verificare CFP / Aims & Scope ufficiali',
        'Controllare template e limiti di pagina',
        'Caricare versione finale entro la scadenza',
      ],
      links: {
        homepage: cfpUrl,
        cfp_or_scope: cfpUrl,
        guidelines_or_apc: cfpUrl,
      },
      verification: {
        last_verified: new Date().toISOString().slice(0, 10),
        status: 'ok',
        warning: '',
      },
    };
    state.workspace.custom_venues.push(venue);
    state.venueModalOpen = false;
    await saveWs(`Sede "${shortName}" aggiunta.`);
    renderApp();
    return;
  }

  if (ev.target.id === 'new-paper-form') {
    ev.preventDefault();
    const fd = new FormData(ev.target);
    const title = String(fd.get('title') || '').trim();
    const paper = {
      id: `paper-${slugify(title) || Date.now()}`,
      title,
      abstract: String(fd.get('abstract') || '').trim(),
      repo_url: '',
      topics: String(fd.get('topics') || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      orientation: {
        theoretical: Number(fd.get('theoretical') || 50),
        applied: Number(fd.get('applied') || 85),
        industrial: Number(fd.get('industrial') || 60),
      },
      ready_in_weeks: Number(fd.get('ready_in_weeks') || 8),
      stage: String(fd.get('stage') || 'experiments'),
      target_venue_id: null,
      cascade: [],
      history: [],
      checklist: {
        freeze_experiments: false,
        draft_overleaf: false,
        coauthor_review: false,
        ip_nda_clearance: false,
        early_upload: false,
      },
      ai_evaluation: null,
    };
    state.workspace.papers.unshift(paper);
    state.paperFormOpen = false;
    await saveWs('Nuovo paper creato.');
    renderApp();
  }
});

document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape') {
    if (state.venueModalOpen) {
      state.venueModalOpen = false;
      renderApp();
    } else if (state.selectedVenueId) {
      state.selectedVenueId = null;
      renderApp();
    }
  }
});

async function init() {
  try {
    const data = await loadInitialData();
    Object.assign(state, data, { loading: false });
    if (state.workspace.papers.length > 0) {
      state.matcherState.targetPaperId = state.workspace.papers[0].id;
    }
    renderApp();
  } catch (err) {
    state.loading = false;
    state.error = err.message || String(err);
    renderApp();
  }

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

init();
