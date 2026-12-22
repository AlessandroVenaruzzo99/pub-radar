import { categoryShortLabel, escapeHtml, formatItDate } from '../engine/timeline.js';

export function renderArchiveView(ctx) {
  const { venues, workspace } = ctx;
  const venueMap = new Map(venues.map((v) => [v.id, v]));
  const archived = workspace.archived_venues || [];

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">Archivio / Sedi Rimosse</h1>
        <p class="page-subtitle">
          Le conferenze e i journal archiviati sono esclusi dallo Smart Matcher, dalla panoramica e da ogni esportazione calendario <code>.ics</code>. Puoi ripristinarli in qualsiasi momento con un click.
        </p>
      </div>
      ${archived.length > 0 ? `
        <div class="header-actions">
          <button class="btn btn-primary" data-action="restore-all-venues">Ripristina tutto (${archived.length})</button>
        </div>
      ` : ''}
    </div>

    <div class="notice" style="margin-bottom:18px;">
      <div>
        <strong>Nota calendario:</strong> le sedi in archivio non vengono incluse nei file <code>.ics</code> generati da PubRadar. Se avevi già importato gli eventi in Google Calendar, rimuovi l'appuntamento singolo o reimporta il calendario filtrato.
      </div>
    </div>

    <section class="panel">
      ${archived.length === 0 ? `
        <div class="empty-state">
          <h3>Nessuna sede archiviata</h3>
          <p>Quando non sei interessato a una conferenza o a un journal, premi <strong>Archivia</strong>: apparirà qui e potrai rimetterla quando vuoi.</p>
        </div>
      ` : `
        <div class="data-table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Sede</th>
                <th>Categoria</th>
                <th>Scadenza</th>
                <th>Data archivio</th>
                <th>Motivo</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              ${archived.map((entry) => {
                const v = venueMap.get(entry.venue_id);
                return `
                  <tr>
                    <td>
                      ${v
                        ? `<button class="venue-link-btn" data-action="open-venue" data-venue-id="${escapeHtml(v.id)}">${escapeHtml(v.short_name)}</button><div class="row-sub">${escapeHtml(v.name)}</div>`
                        : `<span class="mono">${escapeHtml(entry.venue_id)}</span>`}
                    </td>
                    <td>${v ? escapeHtml(categoryShortLabel(v.category)) : '—'}</td>
                    <td class="mono">${v?.deadlines?.paper ? escapeHtml(formatItDate(v.deadlines.paper)) : 'Rolling'}</td>
                    <td class="mono">${escapeHtml(entry.archived_at || '—')}</td>
                    <td style="color:var(--ink-secondary);">${escapeHtml(entry.reason || 'Rimossa manualmente')}</td>
                    <td style="text-align:right; white-space:nowrap;">
                      <button class="btn btn-sm btn-primary" data-action="restore-venue" data-venue-id="${escapeHtml(entry.venue_id)}">Ripristina</button>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      `}
    </section>
  `;
}
