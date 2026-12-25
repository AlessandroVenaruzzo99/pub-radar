import './styles/index.css';
import {
  SUPPORTED_LANGUAGES,
  getLanguage,
  hasSavedLanguage,
  setLanguage,
  t,
} from './i18n/index.js';
import {
  buildVenuePackExport,
  getArchivedIdSet,
  getMergedVenues,
  loadInitialData,
  mergeVenuePackIntoWorkspace,
  normalizeCustomVenue,
  parseVenuePackJson,
  persistWorkspace,
  runServerVerify,
  slugifyVenueId,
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
  editingVenueId: null,
  packPasteOpen: false,
  mcpClientTab: 'antigravity',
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
    showToast(msg ? `${msg} ${t('toasts.browserOnly')}` : t('toasts.diskUnavailable', { error: err.message }));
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
    baseVenuesCount: state.baseVenues.length,
    archivedIds,
    workspace: state.workspace,
    verification: state.verification,
    verifying: state.verifying,
    matcherState: state.matcherState,
    venuesState: state.venuesState,
    paperFormOpen: state.paperFormOpen,
    packPasteOpen: state.packPasteOpen,
    mcpClientTab: state.mcpClientTab,
    leadWeeks,
  };
}

function renderApp(preserveFocusId = null) {
  const root = document.getElementById('app');
  if (state.loading) {
    root.innerHTML = `<div style="padding:48px; text-align:center; color:var(--ink-muted); font-family:var(--font-serif); font-size:20px;">${escapeHtml(t('app.loading'))}</div>`;
    return;
  }
  if (state.error) {
    root.innerHTML = `<div style="padding:48px; max-width:640px; margin:0 auto;"><h2>${escapeHtml(t('app.loadError'))}</h2><p>${escapeHtml(state.error)}</p></div>`;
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
  const activeLang = getLanguage();
  const activeVenueCount = ctx.venues.filter((v) => !ctx.archivedIds.has(v.id) && v.category !== 'anti_trap').length;

  const navItems = [
    { id: 'overview', label: t('nav.overview'), count: null },
    { id: 'matcher', label: t('nav.matcher'), count: null },
    { id: 'venues', label: t('nav.venues'), count: activeVenueCount },
    { id: 'papers', label: t('nav.papers'), count: ctx.workspace.papers.length },
    { id: 'archive', label: t('nav.archive'), count: ctx.archivedIds.size },
    { id: 'sync', label: t('nav.sync'), count: null },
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
  const editingVenue = state.editingVenueId
    ? (state.workspace.custom_venues || []).find((v) => v.id === state.editingVenueId) || null
    : null;

  root.innerHTML = `
    <div class="app-shell">
      <aside class="sidebar">
        <div class="brand">
          <img src="./icon.svg" alt="PubRadar" />
          <div>
            <div class="brand-name">PubRadar</div>
            <div class="brand-sub">${escapeHtml(t('app.subtitle'))}</div>
          </div>
        </div>

        <nav class="nav-list" aria-label="Main navigation">
          ${navItems.map((it) => `
            <button class="nav-btn ${state.activeView === it.id ? 'active' : ''}" data-action="goto-view" data-view="${it.id}">
              <span class="nav-btn-left">${escapeHtml(it.label)}</span>
              ${it.count !== null ? `<span class="nav-count">${it.count}</span>` : ''}
            </button>
          `).join('')}
        </nav>

        <div class="sidebar-footer">
          <div class="lang-row">
            <span>${escapeHtml(t('app.languageLabel'))}</span>
            <div class="lang-switcher" role="group" aria-label="${escapeHtml(t('app.languageLabel'))}">
              ${SUPPORTED_LANGUAGES.map((lang) => `
                <button
                  type="button"
                  class="lang-btn ${activeLang === lang.code ? 'active' : ''}"
                  data-action="set-language"
                  data-lang="${lang.code}"
                  title="${escapeHtml(lang.label)}"
                  aria-pressed="${activeLang === lang.code ? 'true' : 'false'}"
                >${escapeHtml(lang.short)}</button>
              `).join('')}
            </div>
          </div>
          <div class="mode-indicator">
            <span class="mode-dot ${state.mode === 'local_desktop' ? '' : 'static'}"></span>
            <span>${escapeHtml(state.mode === 'local_desktop' ? t('app.modeDesktop') : t('app.modeStatic'))}</span>
          </div>
          <div>${escapeHtml(t('app.datasetUpdated'))} <span class="mono">${escapeHtml(state.venuesUpdatedAt || '—')}</span></div>
          <a href="https://github.com/AlessandroVenaruzzo99/pub-radar" target="_blank" rel="noopener noreferrer">${escapeHtml(t('app.githubRepo'))}</a>
        </div>
      </aside>

      <main class="main-area">
        ${viewHtml}
      </main>
    </div>
    ${renderVenueDrawer(selectedVenue, ctx)}
    ${renderVenueModal(state.venueModalOpen, editingVenue)}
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

async function archiveVenue(venueId, reason = '') {
  const archived = state.workspace.archived_venues;
  if (!archived.some((x) => x.venue_id === venueId)) {
    archived.push({
      venue_id: venueId,
      archived_at: new Date().toISOString().slice(0, 10),
      reason: reason || t('archive.defaultReason'),
    });
    await saveWs(t('toasts.archived'));
  }
  renderApp();
}

async function restoreVenue(venueId) {
  state.workspace.archived_venues = state.workspace.archived_venues.filter((x) => x.venue_id !== venueId);
  await saveWs(t('toasts.restored'));
  renderApp();
}

function exportAllIcs() {
  const ctx = buildCtx();
  const { content, eventCount } = generateIcs({
    venues: ctx.venues,
    archivedIds: ctx.archivedIds,
    leadWeeks: ctx.leadWeeks,
  });
  downloadTextFile('pubradar-active-deadlines.ics', content);
  showToast(t('toasts.exportedIcs', { count: eventCount }));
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
    showToast(t('toasts.noCascadeVenues'));
    return;
  }
  const { content, eventCount } = generateIcs({
    venues: ctx.venues,
    archivedIds: ctx.archivedIds,
    onlyVenueIds: only,
    leadWeeks: ctx.leadWeeks,
    calendarName: t('ics.calCascade'),
  });
  downloadTextFile('pubradar-paper-cascades.ics', content);
  showToast(t('toasts.exportedCascadeIcs', { count: eventCount }));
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
    case 'set-language': {
      const code = btn.dataset.lang;
      setLanguage(code);
      if (state.workspace) {
        state.workspace.researcher_profile = state.workspace.researcher_profile || {};
        state.workspace.researcher_profile.language = code;
        await saveWs();
      }
      renderApp();
      break;
    }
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
      state.editingVenueId = null;
      state.venueModalOpen = true;
      renderApp();
      break;
    }
    case 'close-venue-modal': {
      state.venueModalOpen = false;
      state.editingVenueId = null;
      renderApp();
      break;
    }
    case 'edit-custom-venue': {
      state.editingVenueId = btn.dataset.venueId || null;
      state.venueModalOpen = Boolean(state.editingVenueId);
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
      await saveWs(t('toasts.restoredAll'));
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
          notes: 'Saved from Smart Matcher',
        }));
        p.target_venue_id = ids[0];
        await saveWs(t('toasts.cascadeSaved', { title: p.title.slice(0, 32) }));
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
          notes: t('toasts.manualEscalation'),
        });
        const next = cascade.slice(activeIdx + 1).find((c) => c.status === 'queued');
        if (next) {
          next.status = 'active';
          p.target_venue_id = next.venue_id;
          await saveWs(t('toasts.escalated', { tier: next.tier }));
        } else {
          p.target_venue_id = null;
          await saveWs(t('toasts.escalatedEnd'));
        }
        renderApp();
      }
      break;
    }
    case 'delete-paper': {
      const pid = btn.dataset.paperId;
      state.workspace.papers = state.workspace.papers.filter((p) => p.id !== pid);
      await saveWs(t('toasts.paperDeleted'));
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
        showToast(t('toasts.noFixedDeadline'));
      } else {
        downloadTextFile(`pubradar-${vid}.ics`, content);
        showToast(t('toasts.exportedSingle', { id: vid, count: eventCount }));
      }
      break;
    }
    case 'export-workspace-json': {
      downloadTextFile(
        `pubradar-workspace-${new Date().toISOString().slice(0, 10)}.json`,
        JSON.stringify(state.workspace, null, 2),
        'application/json;charset=utf-8',
      );
      showToast(t('toasts.backupDownloaded'));
      break;
    }
    case 'dismiss-onboarding': {
      state.workspace.researcher_profile = state.workspace.researcher_profile || {};
      state.workspace.researcher_profile.onboarding_dismissed = true;
      await saveWs(t('toasts.onboardingDismissed'));
      renderApp();
      break;
    }
    case 'quick-start-domain': {
      const inp = document.getElementById('onboarding-domain-input');
      const nextDom = inp && inp.value.trim() ? inp.value.trim() : 'Custom Domain';
      state.workspace.researcher_profile = state.workspace.researcher_profile || {};
      state.workspace.researcher_profile.research_domain = nextDom;
      state.workspace.researcher_profile.use_default_catalog = false;
      state.workspace.researcher_profile.onboarding_dismissed = true;
      state.workspace.papers = [];
      state.workspace.archived_venues = [];
      state.matcherState.selectedTopics = [];
      state.matcherState.targetPaperId = '';
      state.selectedVenueId = null;
      state.activeView = 'venues';
      window.scrollTo({ top: 0, behavior: 'instant' });
      await saveWs(t('toasts.domainSwitched', { domain: nextDom }));
      renderApp();
      break;
    }
    case 'open-pack-paste-in-sync': {
      state.activeView = 'sync';
      state.packPasteOpen = true;
      window.scrollTo({ top: 0, behavior: 'instant' });
      renderApp();
      break;
    }
    case 'toggle-pack-paste': {
      state.packPasteOpen = !state.packPasteOpen;
      renderApp();
      break;
    }
    case 'export-venue-pack-json': {
      const customList = state.workspace.custom_venues || [];
      if (customList.length === 0) {
        showToast(t('toasts.packEmptyExport'));
        break;
      }
      const pack = buildVenuePackExport(state.workspace);
      const slug = slugifyVenueId(pack.research_domain) || 'custom';
      downloadTextFile(
        `pubradar-venue-pack-${slug}.json`,
        JSON.stringify(pack, null, 2),
        'application/json;charset=utf-8',
      );
      showToast(t('toasts.packExported', { count: customList.length }));
      break;
    }
    case 'start-blank-workspace': {
      state.workspace.researcher_profile = state.workspace.researcher_profile || {};
      state.workspace.researcher_profile.use_default_catalog = false;
      state.workspace.researcher_profile.onboarding_dismissed = true;
      const curDom = state.workspace.researcher_profile.research_domain || 'Robotics & AI';
      if (curDom === 'Robotics & AI') {
        state.workspace.researcher_profile.research_domain = 'Custom Domain';
      }
      state.workspace.papers = [];
      state.workspace.archived_venues = [];
      state.matcherState.selectedTopics = [];
      state.matcherState.targetPaperId = '';
      state.selectedVenueId = null;
      await saveWs(t('toasts.blankStarted'));
      renderApp();
      break;
    }
    case 'enable-default-catalog': {
      state.workspace.researcher_profile = state.workspace.researcher_profile || {};
      state.workspace.researcher_profile.use_default_catalog = true;
      state.workspace.researcher_profile.onboarding_dismissed = true;
      const curDom = String(state.workspace.researcher_profile.research_domain || '').trim();
      if (!curDom || curDom === 'Custom Domain') {
        state.workspace.researcher_profile.research_domain = 'Robotics & AI';
      }
      state.matcherState.selectedTopics = [];
      await saveWs(t('toasts.starterEnabled'));
      renderApp();
      break;
    }
    case 'delete-custom-venue': {
      const vid = btn.dataset.venueId;
      state.workspace.custom_venues = (state.workspace.custom_venues || []).filter((v) => v.id !== vid);
      state.workspace.archived_venues = (state.workspace.archived_venues || []).filter((x) => x.venue_id !== vid);
      state.selectedVenueId = null;
      state.editingVenueId = null;
      await saveWs(t('toasts.customVenueDeleted'));
      renderApp();
      break;
    }
    case 'reset-sample-workspace': {
      const currentLang = getLanguage();
      const res = await fetch('./data/workspace.sample.json', { cache: 'no-store' });
      state.workspace = await res.json();
      state.workspace.researcher_profile = state.workspace.researcher_profile || {};
      state.workspace.researcher_profile.language = currentLang;
      state.matcherState.selectedTopics = [];
      state.matcherState.targetPaperId = state.workspace.papers[0]?.id || '';
      await saveWs(t('toasts.demoReset'));
      renderApp();
      break;
    }
    case 'set-mcp-client-tab': {
      state.mcpClientTab = btn.dataset.client || 'antigravity';
      renderApp();
      break;
    }
    case 'copy-mcp-cmd': {
      const el = document.getElementById('mcp-setup-cmd');
      if (el && navigator.clipboard) {
        await navigator.clipboard.writeText(el.textContent || '');
        showToast(t('toasts.cmdCopied'));
      }
      break;
    }
    case 'copy-mcp-config': {
      const el = document.getElementById('mcp-config-snippet');
      if (el && navigator.clipboard) {
        await navigator.clipboard.writeText(el.textContent || '');
        showToast(t('toasts.mcpCopied'));
      }
      break;
    }
    case 'copy-mcp-prompt': {
      const el = document.getElementById('mcp-domain-prompt');
      if (el && navigator.clipboard) {
        await navigator.clipboard.writeText(el.textContent || '');
        showToast(t('toasts.promptCopied'));
      }
      break;
    }
    case 'copy-web-ai-prompt': {
      const el = document.getElementById('web-ai-pack-prompt');
      if (el && navigator.clipboard) {
        await navigator.clipboard.writeText(el.textContent || '');
        showToast(t('toasts.webPromptCopied'));
      }
      break;
    }
    case 'run-verify': {
      state.verifying = true;
      renderApp();
      try {
        const res = await runServerVerify({});
        if (res.report) state.verification = res.report;
        showToast(t('toasts.verifyDone'));
      } catch (err) {
        showToast(t('toasts.verifyError', { error: err.message }));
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
  const el = ev.target;
  if (el.dataset.input === 'matcher-query') {
    state.matcherState.query = el.value;
    clearTimeout(inputDebounce);
    inputDebounce = setTimeout(() => renderApp('matcher-query'), 200);
    return;
  }
  if (el.dataset.input === 'venues-search') {
    state.venuesState.search = el.value;
    clearTimeout(inputDebounce);
    inputDebounce = setTimeout(() => renderApp('venues-search'), 120);
    return;
  }
  if (el.dataset.range) {
    const k = el.dataset.range;
    state.matcherState[k] = Number(el.value);
    const valId = k === 'theoretical' ? 'val-theo' : k === 'applied' ? 'val-app' : 'val-ind';
    const valEl = document.getElementById(valId);
    if (valEl) valEl.textContent = el.value;
  }
});

document.addEventListener('change', async (ev) => {
  const el = ev.target;
  if (el.dataset.range) {
    state.matcherState[el.dataset.range] = Number(el.value);
    renderApp();
    return;
  }
  if (el.dataset.change === 'matcher-venueType') {
    state.matcherState.venueType = el.value;
    renderApp();
    return;
  }
  if (el.dataset.change === 'matcher-budgetMode') {
    state.matcherState.budgetMode = el.value;
    renderApp();
    return;
  }
  if (el.dataset.change === 'matcher-requireIndexed') {
    state.matcherState.requireIndexed = el.value;
    renderApp();
    return;
  }
  if (el.dataset.change === 'matcher-readyInWeeks') {
    state.matcherState.readyInWeeks = Math.max(0, Number(el.value || 0));
    renderApp();
    return;
  }
  if (el.dataset.change === 'venues-sort') {
    state.venuesState.sort = el.value;
    renderApp();
    return;
  }
  if (el.dataset.change === 'set-lead-weeks') {
    state.workspace.researcher_profile = state.workspace.researcher_profile || {};
    state.workspace.researcher_profile.default_lead_weeks = Math.max(2, Math.min(24, Number(el.value || 8)));
    await saveWs(t('toasts.leadUpdated'));
    renderApp();
    return;
  }
  if (el.dataset.change === 'set-research-domain') {
    state.workspace.researcher_profile = state.workspace.researcher_profile || {};
    state.workspace.researcher_profile.research_domain = el.value.trim() || 'Custom Domain';
    state.workspace.researcher_profile.onboarding_dismissed = true;
    await saveWs(t('toasts.domainUpdated'));
    renderApp();
    return;
  }
  if (el.dataset.action === 'toggle-default-catalog') {
    state.workspace.researcher_profile = state.workspace.researcher_profile || {};
    state.workspace.researcher_profile.use_default_catalog = el.checked;
    state.workspace.researcher_profile.onboarding_dismissed = true;
    if (el.checked) {
      const curDom = String(state.workspace.researcher_profile.research_domain || '').trim();
      if (!curDom || curDom === 'Custom Domain') {
        state.workspace.researcher_profile.research_domain = 'Robotics & AI';
      }
    }
    state.matcherState.selectedTopics = [];
    await saveWs(el.checked ? t('toasts.starterEnabled') : t('toasts.starterHidden'));
    renderApp();
    return;
  }
  if (el.dataset.action === 'toggle-venue-check') {
    const vid = el.dataset.venueId;
    const idx = el.dataset.idx;
    state.workspace.venue_checklists[vid] = state.workspace.venue_checklists[vid] || {};
    state.workspace.venue_checklists[vid][idx] = el.checked;
    await saveWs();
    renderApp();
    return;
  }
  if (el.dataset.action === 'toggle-paper-check') {
    const p = state.workspace.papers.find((x) => x.id === el.dataset.paperId);
    if (p) {
      p.checklist = p.checklist || {};
      p.checklist[el.dataset.key] = el.checked;
      await saveWs();
      renderApp();
    }
    return;
  }
  if (el.dataset.action === 'import-venue-pack-file' && el.files?.[0]) {
    try {
      const txt = await el.files[0].text();
      const { researchDomain, venues } = parseVenuePackJson(txt);
      const { created, updated } = mergeVenuePackIntoWorkspace(state.workspace, venues, researchDomain);
      state.matcherState.selectedTopics = [];
      state.packPasteOpen = false;
      await saveWs(t('toasts.packImported', { created, updated }));
      renderApp();
    } catch (err) {
      showToast(t('toasts.importError', { error: err.message }));
    }
    el.value = '';
    return;
  }
  if (el.dataset.action === 'import-workspace-json' && el.files?.[0]) {
    try {
      const txt = await el.files[0].text();
      const parsed = JSON.parse(txt);
      if (!parsed || typeof parsed !== 'object') throw new Error('Invalid JSON');
      state.workspace = parsed;
      await saveWs(t('toasts.imported'));
      renderApp();
    } catch (err) {
      showToast(t('toasts.importError', { error: err.message }));
    }
  }
});

document.addEventListener('submit', async (ev) => {
  if (ev.target.id === 'venue-pack-paste-form') {
    ev.preventDefault();
    const fd = new FormData(ev.target);
    const raw = String(fd.get('pack_json') || '');
    const hideStarter = fd.get('hide_starter_pack') === 'on';
    try {
      const { researchDomain, venues } = parseVenuePackJson(raw);
      state.workspace.researcher_profile = state.workspace.researcher_profile || {};
      if (hideStarter) {
        state.workspace.researcher_profile.use_default_catalog = false;
      }
      const { created, updated } = mergeVenuePackIntoWorkspace(state.workspace, venues, researchDomain);
      state.matcherState.selectedTopics = [];
      state.packPasteOpen = false;
      await saveWs(t('toasts.packImported', { created, updated }));
      renderApp();
    } catch (err) {
      showToast(t('toasts.importError', { error: err.message }));
    }
    return;
  }

  if (ev.target.id === 'custom-venue-form') {
    ev.preventDefault();
    const fd = new FormData(ev.target);
    const editingId = String(fd.get('editing_id') || '').trim();
    const shortName = String(fd.get('short_name') || '').trim();
    const name = String(fd.get('name') || '').trim();
    const type = String(fd.get('type') || 'conference');

    const payload = {
      short_name: shortName,
      name,
      type,
      category: String(fd.get('category') || (type === 'conference' ? 'conference' : 'diamond_oa')),
      paper_deadline: String(fd.get('paper_deadline') || '').trim() || null,
      tier: Number(fd.get('tier') || 2),
      community_label: String(fd.get('community_label') || '').trim(),
      current_cost_label: String(fd.get('current_cost_label') || '').trim(),
      indexed_scopus: fd.get('indexed_scopus') === 'on',
      indexed_wos: fd.get('indexed_wos') === 'on',
      indexed_doaj: fd.get('indexed_doaj') === 'on',
      theoretical: Number(fd.get('theoretical') || 50),
      applied: Number(fd.get('applied') || 80),
      industrial: Number(fd.get('industrial') || 50),
      location: String(fd.get('location') || '').trim() || null,
      cfp_url: String(fd.get('cfp_url') || '').trim(),
      acceptance_rate_pct: String(fd.get('acceptance_rate_pct') || '').trim(),
      topics: String(fd.get('topics') || ''),
      aims_scope: String(fd.get('aims_scope') || '').trim(),
    };

    state.workspace.custom_venues = Array.isArray(state.workspace.custom_venues)
      ? state.workspace.custom_venues
      : [];
    const existingIdx = editingId
      ? state.workspace.custom_venues.findIndex((v) => v.id === editingId)
      : -1;

    if (existingIdx >= 0) {
      const updatedVenue = normalizeCustomVenue(payload, state.workspace.custom_venues[existingIdx]);
      state.workspace.custom_venues[existingIdx] = updatedVenue;
      state.venueModalOpen = false;
      state.editingVenueId = null;
      await saveWs(t('toasts.venueUpdated', { name: shortName }));
    } else {
      const baseId = `custom-${slugifyVenueId(shortName) || Date.now()}`;
      const existingIds = new Set(state.workspace.custom_venues.map((v) => v.id));
      let uniqueId = baseId;
      let suffix = 2;
      while (existingIds.has(uniqueId)) {
        uniqueId = `${baseId}-${suffix}`;
        suffix += 1;
      }
      payload.id = uniqueId;
      payload.deadline_note = 'Added manually to workspace';
      const venue = normalizeCustomVenue(payload);
      state.workspace.custom_venues.push(venue);
      state.workspace.researcher_profile = state.workspace.researcher_profile || {};
      state.workspace.researcher_profile.onboarding_dismissed = true;
      state.venueModalOpen = false;
      state.editingVenueId = null;
      await saveWs(t('toasts.venueAdded', { name: shortName }));
    }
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
    await saveWs(t('toasts.paperCreated'));
    renderApp();
  }
});

document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape') {
    if (state.venueModalOpen) {
      state.venueModalOpen = false;
      state.editingVenueId = null;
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
    if (!hasSavedLanguage()) {
      setLanguage(state.workspace?.researcher_profile?.language || 'en');
    } else {
      setLanguage(getLanguage());
    }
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
