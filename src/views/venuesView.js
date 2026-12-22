import {
  categoryShortLabel,
  computeMilestones,
  escapeHtml,
  formatItDate,
  statusBadgeClass,
} from '../engine/timeline.js';

export function renderVenuesView(ctx) {
  const { venues, categories, archivedIds, venuesState, leadWeeks } = ctx;
  const activeOnly = venues.filter((v) => !archivedIds.has(v.id));

  const tabs = [
    { id: 'all', label: 'Tutte attive', count: activeOnly.length },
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
        <h1 class="page-title">Catalogo Conferenze &amp; Journal</h1>
        <p class="page-subtitle">
          Tutte le sedi verificate con ranking, luoghi, condizioni APC/waiver, link ufficiali e checklist di procedura.
        </p>
      </div>
      <div class="header-actions">
        <button class="btn" data-action="export-all-ics">Esporta .ics attivi</button>
        <button class="btn btn-primary" data-action="open-venue-modal">+ Aggiungi Sede</button>
      </div>
    </div>

    <div class="tabs-bar">
      ${tabs.map((t) => `
        <button class="tab-btn ${venuesState.category === t.id ? 'active' : ''}" data-action="set-venue-category" data-category="${escapeHtml(t.id)}">
          <span>${escapeHtml(t.label)}</span>
          <span class="tab-count">${t.count}</span>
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
            placeholder="Filtra per nome, topic, luogo o editore..."
            value="${escapeHtml(venuesState.search)}"
          />
          <select class="select" style="width:auto;" data-change="venues-sort">
            <option value="deadline" ${venuesState.sort === 'deadline' ? 'selected' : ''}>Ordina: Scadenza</option>
            <option value="prestige" ${venuesState.sort === 'prestige' ? 'selected' : ''}>Ordina: Prestigio (Tier)</option>
            <option value="name" ${venuesState.sort === 'name' ? 'selected' : ''}>Ordina: Nome A–Z</option>
          </select>
        </div>
        <span class="row-sub mono">${filtered.length} sedi</span>
      </div>

      <div class="data-table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Sede</th>
              <th>Ranking</th>
              <th>Scadenza / Avvio</th>
              <th>Costo / APC</th>
              <th>Verifica</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            ${filtered.length === 0 ? `
              <tr><td colspan="6" style="text-align:center; color:var(--ink-muted); padding:28px;">Nessuna sede trovata per questo filtro.</td></tr>
            ` : filtered.map(({ v, ms }) => `
              <tr>
                <td style="min-width:220px;">
                  <button class="venue-link-btn" data-action="open-venue" data-venue-id="${escapeHtml(v.id)}">${escapeHtml(v.short_name)}</button>
                  <div class="row-sub">${escapeHtml(v.name)}</div>
                  ${v.location ? `<div class="row-sub">${escapeHtml(v.location)} · ${escapeHtml(v.event_dates || '')}</div>` : ''}
                </td>
                <td style="min-width:140px;">
                  <div class="mono" style="font-size:12px;">${escapeHtml(v.rankings?.community_label || '—')}</div>
                  <div class="row-sub">Tier ${v.rankings?.tier || 3} · ${v.rankings?.indexed_scopus ? 'Scopus' : ''}${v.rankings?.indexed_scopus && v.rankings?.indexed_wos ? ' + ' : ''}${v.rankings?.indexed_wos ? 'WoS' : ''}${!v.rankings?.indexed_scopus && !v.rankings?.indexed_wos ? 'Non Scopus/WoS' : ''}</div>
                </td>
                <td class="mono" style="white-space:nowrap;">
                  ${ms.has_fixed_deadline ? escapeHtml(formatItDate(ms.paper_deadline)) : 'Rolling'} ${ms.is_tbd ? '<span title="Data stimata">*</span>' : ''}
                  ${ms.start_by ? `<div class="row-sub">Avvio: ${escapeHtml(formatItDate(ms.start_by))}</div>` : ''}
                </td>
                <td style="max-width:210px;">
                  <div style="font-size:12.5px;">${escapeHtml(v.apc?.current_cost_label || '—')}</div>
                </td>
                <td>
                  <span class="${statusBadgeClass(v.verification?.status)}">${escapeHtml(v.verification?.status || 'ok')}</span>
                </td>
                <td style="text-align:right; white-space:nowrap;">
                  <button class="btn btn-sm" data-action="open-venue" data-venue-id="${escapeHtml(v.id)}">Apri</button>
                  <button class="btn btn-sm btn-ghost" data-action="archive-venue" data-venue-id="${escapeHtml(v.id)}">Archivia</button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </section>
  `;
}
