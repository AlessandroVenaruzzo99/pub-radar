import { t } from '../i18n/index.js';
import {
  categoryShortLabel,
  computeMilestones,
  escapeHtml,
  formatDate,
  statusBadgeClass,
} from '../engine/timeline.js';

export function renderVenuesView(ctx) {
  const { venues, categories, archivedIds, venuesState, leadWeeks } = ctx;
  const activeOnly = venues.filter((v) => !archivedIds.has(v.id));

  const tabs = [
    { id: 'all', label: t('categories.all'), count: activeOnly.length },
    ...categories.map((c) => ({
      id: c.id,
      label: categoryShortLabel(c.id),
      count: activeOnly.filter((v) => v.category === c.id).length,
    })),
  ];

  const q = venuesState.search.trim().toLowerCase();
  let filtered = activeOnly.filter((v) => {
    if (venuesState.category !== 'all' && v.category !== venuesState.category) return false;
    if (!q) return true;
    const hay = `${v.short_name} ${v.name} ${v.publisher || ''} ${v.location || ''} ${(v.topics || []).join(' ')} ${v.aims_scope || ''}`.toLowerCase();
    return hay.includes(q);
  });

  filtered = filtered.map((v) => ({ v, ms: computeMilestones(v, undefined, leadWeeks) }));
  if (venuesState.sort === 'deadline') {
    filtered.sort((a, b) => {
      const da = a.ms.paper_deadline || '9999-12-31';
      const db = b.ms.paper_deadline || '9999-12-31';
      return da.localeCompare(db);
    });
  } else if (venuesState.sort === 'prestige') {
    filtered.sort((a, b) => (a.v.rankings?.tier || 3) - (b.v.rankings?.tier || 3));
  } else {
    filtered.sort((a, b) => a.v.short_name.localeCompare(b.v.short_name));
  }

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">${escapeHtml(t('venues.title'))}</h1>
        <p class="page-subtitle">${escapeHtml(t('venues.subtitle'))}</p>
      </div>
      <div class="header-actions">
        <button class="btn" data-action="export-all-ics">${escapeHtml(t('common.exportActiveIcs'))}</button>
        <button class="btn btn-primary" data-action="open-venue-modal">${escapeHtml(t('venues.addVenueBtn'))}</button>
      </div>
    </div>

    <div class="tabs-bar">
      ${tabs.map((tab) => `
        <button class="tab-btn ${venuesState.category === tab.id ? 'active' : ''}" data-action="set-venue-category" data-category="${escapeHtml(tab.id)}">
          <span>${escapeHtml(tab.label)}</span>
          <span class="tab-count">${tab.count}</span>
        </button>
      `).join('')}
    </div>

    <section class="panel">
      <div class="panel-header">
        <div style="display:flex; gap:10px; align-items:center; flex:1; flex-wrap:wrap;">
          <input
            class="input"
            style="max-width:340px;"
            id="venues-search"
            data-input="venues-search"
            placeholder="${escapeHtml(t('venues.searchPlaceholder'))}"
            value="${escapeHtml(venuesState.search)}"
          />
          <select class="select" style="width:auto;" data-change="venues-sort">
            <option value="deadline" ${venuesState.sort === 'deadline' ? 'selected' : ''}>${escapeHtml(t('venues.sortDeadline'))}</option>
            <option value="prestige" ${venuesState.sort === 'prestige' ? 'selected' : ''}>${escapeHtml(t('venues.sortPrestige'))}</option>
            <option value="name" ${venuesState.sort === 'name' ? 'selected' : ''}>${escapeHtml(t('venues.sortName'))}</option>
          </select>
        </div>
        <span class="row-sub mono">${escapeHtml(t('venues.countLabel', { count: filtered.length }))}</span>
      </div>

      <div class="data-table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>${escapeHtml(t('venues.colVenue'))}</th>
              <th>${escapeHtml(t('venues.colRanking'))}</th>
              <th>${escapeHtml(t('venues.colDeadline'))}</th>
              <th>${escapeHtml(t('venues.colCost'))}</th>
              <th>${escapeHtml(t('venues.colVerify'))}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            ${filtered.length === 0 ? `
              <tr><td colspan="6" style="text-align:center; color:var(--ink-muted); padding:28px;">${escapeHtml(t('venues.noMatches'))}</td></tr>
            ` : filtered.map(({ v, ms }) => `
              <tr>
                <td style="min-width:220px;">
                  <button class="venue-link-btn" data-action="open-venue" data-venue-id="${escapeHtml(v.id)}">${escapeHtml(v.short_name)}</button>
                  <div class="row-sub">${escapeHtml(v.name)}</div>
                  ${v.location ? `<div class="row-sub">${escapeHtml(v.location)} · ${escapeHtml(v.event_dates || '')}</div>` : ''}
                </td>
                <td style="min-width:140px;">
                  <div class="mono" style="font-size:12px;">${escapeHtml(v.rankings?.community_label || '—')}</div>
                  <div class="row-sub">${escapeHtml(t('common.tier'))} ${v.rankings?.tier || 3} · ${v.rankings?.indexed_scopus ? 'Scopus' : ''}${v.rankings?.indexed_scopus && v.rankings?.indexed_wos ? ' + ' : ''}${v.rankings?.indexed_wos ? 'WoS' : ''}${!v.rankings?.indexed_scopus && !v.rankings?.indexed_wos ? escapeHtml(t('venues.notIndexed')) : ''}</div>
                </td>
                <td class="mono" style="white-space:nowrap;">
                  ${ms.has_fixed_deadline ? escapeHtml(formatDate(ms.paper_deadline)) : escapeHtml(t('common.rollingShort'))} ${ms.is_tbd ? `<span title="${escapeHtml(t('venues.estimatedTitle'))}">*</span>` : ''}
                  ${ms.start_by ? `<div class="row-sub">${escapeHtml(t('venues.startPrefix'))} ${escapeHtml(formatDate(ms.start_by))}</div>` : ''}
                </td>
                <td style="max-width:210px;">
                  <div style="font-size:12.5px;">${escapeHtml(v.apc?.current_cost_label || '—')}</div>
                </td>
                <td>
                  <span class="${statusBadgeClass(v.verification?.status)}">${escapeHtml(v.verification?.status || 'ok')}</span>
                </td>
                <td style="text-align:right; white-space:nowrap;">
                  <button class="btn btn-sm" data-action="open-venue" data-venue-id="${escapeHtml(v.id)}">${escapeHtml(t('common.open'))}</button>
                  <button class="btn btn-sm btn-ghost" data-action="archive-venue" data-venue-id="${escapeHtml(v.id)}">${escapeHtml(t('common.archive'))}</button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </section>
  `;
}
