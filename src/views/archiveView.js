import { t } from '../i18n/index.js';
import { categoryShortLabel, escapeHtml, formatDate } from '../engine/timeline.js';

export function renderArchiveView(ctx) {
  const { venues, workspace } = ctx;
  const venueMap = new Map(venues.map((v) => [v.id, v]));
  const archived = workspace.archived_venues || [];

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">${escapeHtml(t('archive.title'))}</h1>
        <p class="page-subtitle">${t('archive.subtitle')}</p>
      </div>
      ${archived.length > 0 ? `
        <div class="header-actions">
          <button class="btn btn-primary" data-action="restore-all-venues">${escapeHtml(t('archive.restoreAll', { count: archived.length }))}</button>
        </div>
      ` : ''}
    </div>

    <div class="notice" style="margin-bottom:18px;">
      <div>${t('archive.notice')}</div>
    </div>

    <section class="panel">
      ${archived.length === 0 ? `
        <div class="empty-state">
          <h3>${escapeHtml(t('archive.emptyTitle'))}</h3>
          <p>${t('archive.emptyBody')}</p>
        </div>
      ` : `
        <div class="data-table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>${escapeHtml(t('archive.colVenue'))}</th>
                <th>${escapeHtml(t('archive.colCategory'))}</th>
                <th>${escapeHtml(t('archive.colDeadline'))}</th>
                <th>${escapeHtml(t('archive.colArchivedAt'))}</th>
                <th>${escapeHtml(t('archive.colReason'))}</th>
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
                    <td class="mono">${v?.deadlines?.paper ? escapeHtml(formatDate(v.deadlines.paper)) : escapeHtml(t('common.rollingShort'))}</td>
                    <td class="mono">${escapeHtml(entry.archived_at || '—')}</td>
                    <td style="color:var(--ink-secondary);">${escapeHtml(entry.reason || t('archive.defaultReason'))}</td>
                    <td style="text-align:right; white-space:nowrap;">
                      <button class="btn btn-sm btn-primary" data-action="restore-venue" data-venue-id="${escapeHtml(entry.venue_id)}">${escapeHtml(t('common.restore'))}</button>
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
