import { t } from '../i18n/index.js';
import { getVenueAcceptanceSummary } from '../engine/matcher.js';
import {
  categoryShortLabel,
  computeMilestones,
  escapeHtml,
  formatDate,
  safeUrl,
  statusBadgeClass,
} from '../engine/timeline.js';

export function renderVenueDrawer(venue, ctx) {
  if (!venue) return '';
  const { archivedIds, workspace, leadWeeks } = ctx;
  const isArchived = archivedIds.has(venue.id);
  const ms = computeMilestones(venue, undefined, leadWeeks);
  const rank = venue.rankings || {};
  const apc = venue.apc || {};
  const links = venue.links || {};
  const ver = venue.verification || {};
  const savedChecks = workspace.venue_checklists?.[venue.id] || {};
  const steps = venue.procedure_checklist || [];

  const linkItems = [
    { label: t('drawer.linkHome'), url: links.homepage },
    { label: t('drawer.linkScope'), url: links.cfp_or_scope },
    { label: t('drawer.linkGuide'), url: links.guidelines_or_apc },
    { label: t('drawer.linkIdx'), url: links.indexing },
  ].filter((l) => l.url);

  return `
    <div class="overlay-backdrop" data-action="close-drawer">
      <aside class="drawer" role="dialog" aria-modal="true" aria-label="${escapeHtml(venue.short_name)}" data-stop-propagation>
        <div class="drawer-header">
          <div>
            <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:8px;">
              <span class="badge badge-mono">${escapeHtml(categoryShortLabel(venue.category))}</span>
              <span class="${statusBadgeClass(ver.status)}">${escapeHtml(ver.status || 'ok')}</span>
              ${isArchived ? `<span class="badge badge-warn">${escapeHtml(t('common.archived'))}</span>` : ''}
              ${venue.custom ? `<span class="badge badge-navy">${escapeHtml(t('common.custom'))}</span>` : ''}
            </div>
            <h2 class="drawer-title">${escapeHtml(venue.short_name)}</h2>
            <div class="row-sub" style="font-size:13px; margin-top:4px;">${escapeHtml(venue.name)}</div>
          </div>
          <button class="btn btn-sm btn-ghost" data-action="close-drawer" aria-label="${escapeHtml(t('common.close'))}">✕</button>
        </div>

        <div class="drawer-body">
          ${ver.warning ? `<div class="notice warn"><div><strong>${escapeHtml(t('drawer.warningPrefix'))}</strong> ${escapeHtml(ver.warning)}</div></div>` : ''}

          <div class="kv-grid">
            <div>
              <div class="kv-k">${escapeHtml(t('drawer.publisher'))}</div>
              <div class="kv-v">${escapeHtml(venue.publisher || '—')}</div>
            </div>
            <div>
              <div class="kv-k">${escapeHtml(t('drawer.ranking'))}</div>
              <div class="kv-v mono" style="font-size:12px;">${escapeHtml(rank.community_label || '—')}</div>
            </div>
            <div>
              <div class="kv-k">${escapeHtml(t('drawer.deadline'))}</div>
              <div class="kv-v mono">${ms.has_fixed_deadline ? escapeHtml(formatDate(ms.paper_deadline)) : escapeHtml(t('common.rollingShort'))} ${ms.is_tbd ? escapeHtml(t('common.estimatedShort')) : ''}</div>
            </div>
            <div>
              <div class="kv-k">${escapeHtml(t('drawer.startBy'))}</div>
              <div class="kv-v mono">${ms.start_by ? escapeHtml(formatDate(ms.start_by)) : escapeHtml(t('common.alwaysOpen'))}</div>
            </div>
            <div>
              <div class="kv-k">${escapeHtml(t('drawer.cost'))}</div>
              <div class="kv-v">${escapeHtml(apc.current_cost_label || '—')}</div>
            </div>
            <div>
              <div class="kv-k">${escapeHtml(t('drawer.indexing'))}</div>
              <div class="kv-v">${rank.indexed_scopus ? 'Scopus' : escapeHtml(t('drawer.noScopus'))} · ${rank.indexed_wos ? 'WoS' : escapeHtml(t('drawer.noWos'))} · ${rank.indexed_doaj ? 'DOAJ' : escapeHtml(t('drawer.noDoaj'))}</div>
            </div>
            ${venue.location ? `
            <div>
              <div class="kv-k">${escapeHtml(t('drawer.location'))}</div>
              <div class="kv-v">${escapeHtml(venue.location)}</div>
            </div>
            <div>
              <div class="kv-k">${escapeHtml(t('drawer.eventDates'))}</div>
              <div class="kv-v">${escapeHtml(venue.event_dates || '—')}</div>
            </div>` : ''}
            <div>
              <div class="kv-k">${escapeHtml(t('drawer.profile'))}</div>
              <div class="kv-v mono">${venue.orientation?.theoretical ?? 50} / ${venue.orientation?.applied ?? 50} / ${venue.orientation?.industrial ?? 50}</div>
            </div>
            <div>
              <div class="kv-k">${escapeHtml(t('drawer.lastVerified'))}</div>
              <div class="kv-v mono">${escapeHtml(ver.last_verified || '—')}</div>
            </div>
            <div style="grid-column: 1 / -1; border-top:1px solid var(--line); padding-top:8px; margin-top:2px;">
              <div class="kv-k">${escapeHtml(t('drawer.acceptanceRate'))}</div>
              ${(() => {
                const acc = getVenueAcceptanceSummary(venue);
                if (acc.is_exact) {
                  return `
                    <div class="kv-v">
                      <span class="mono acc-rate-official">${escapeHtml(acc.display)}</span>
                      <span class="row-sub" style="display:inline;"> · ${escapeHtml(t('drawer.asOfDate'))} <span class="mono">${escapeHtml(acc.date_label)}</span></span>
                      ${acc.source_url ? `<a href="${safeUrl(acc.source_url)}" target="_blank" rel="noopener noreferrer" style="margin-left:8px; font-size:12px; font-weight:500;">${escapeHtml(t('acceptance.sourceLink'))}</a>` : ''}
                    </div>
                    <div class="row-sub">${escapeHtml(acc.basis)}</div>
                  `;
                }
                return `
                  <div class="kv-v">
                    <span class="mono acc-rate-est">${escapeHtml(acc.range_label)}</span>
                    <span class="row-sub" style="display:inline;"> (${escapeHtml(t('acceptance.worstCaseShort'))})</span>
                    ${acc.is_official
                      ? `<span class="row-sub" style="display:inline;"> · ${escapeHtml(acc.display)} (${escapeHtml(acc.date_label)})</span>`
                      : `<span class="row-sub" style="display:inline;"> · <span class="acc-rate-na">${escapeHtml(t('drawer.acceptanceUnpublished'))}</span></span>`}
                    ${acc.source_url ? `<a href="${safeUrl(acc.source_url)}" target="_blank" rel="noopener noreferrer" style="margin-left:8px; font-size:12px; font-weight:500;">${escapeHtml(t('acceptance.sourceLink'))}</a>` : ''}
                  </div>
                  <div class="row-sub">${escapeHtml(acc.basis)}</div>
                `;
              })()}
            </div>
          </div>

          ${venue.deadlines?.deadline_note ? `
          <section>
            <div class="field-label">${escapeHtml(t('drawer.deadlineNotes'))}</div>
            <div style="font-size:13px; color:var(--ink-secondary);">${escapeHtml(venue.deadlines.deadline_note)}</div>
          </section>` : ''}

          <section>
            <div class="field-label">${escapeHtml(t('drawer.scopeTitle'))}</div>
            <div class="scope-excerpt" style="margin-top:0;">${escapeHtml(venue.aims_scope || t('drawer.noScope'))}</div>
            <div class="chip-row" style="margin-top:10px;">
              ${(venue.topics || []).map((tp) => `<span class="badge badge-mono">${escapeHtml(tp)}</span>`).join('')}
            </div>
          </section>

          <section>
            <div class="field-label">${escapeHtml(t('drawer.linksTitle'))}</div>
            <div class="link-list">
              ${linkItems.map((l) => `
                <a class="link-card" href="${safeUrl(l.url)}" target="_blank" rel="noopener noreferrer">
                  <span>${escapeHtml(l.label)}</span>
                  <span aria-hidden="true">↗</span>
                </a>
              `).join('')}
            </div>
          </section>

          ${ms.steps.length > 0 ? `
          <section>
            <div class="field-label">${escapeHtml(t('drawer.timelineTitle', { weeks: leadWeeks }))}</div>
            <div>
              ${ms.steps.map((s) => `
                <div style="display:flex; justify-content:space-between; gap:10px; padding:7px 0; border-bottom:1px solid var(--bg-subtle); font-size:12.5px;">
                  <span>${escapeHtml(s.label)}</span>
                  <span class="mono" style="color:var(--ink-secondary); white-space:nowrap;">${escapeHtml(formatDate(s.date))}</span>
                </div>
              `).join('')}
            </div>
          </section>` : ''}

          <section>
            <div class="field-label">${escapeHtml(t('drawer.checklistTitle'))}</div>
            <div>
              ${steps.length === 0 ? `<div class="row-sub">${escapeHtml(t('drawer.noChecklist'))}</div>` : steps.map((txt, idx) => {
                const checked = Boolean(savedChecks[idx]);
                return `
                  <label class="check-item ${checked ? 'done' : ''}">
                    <input type="checkbox" data-action="toggle-venue-check" data-venue-id="${escapeHtml(venue.id)}" data-idx="${idx}" ${checked ? 'checked' : ''} />
                    <span>${escapeHtml(txt)}</span>
                  </label>
                `;
              }).join('')}
            </div>
          </section>
        </div>

        <div class="drawer-footer">
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button class="btn btn-sm" data-action="export-single-ics" data-venue-id="${escapeHtml(venue.id)}">${escapeHtml(t('common.exportSingleIcs'))}</button>
            <button class="btn btn-sm" data-action="use-venue-in-matcher" data-venue-id="${escapeHtml(venue.id)}">${escapeHtml(t('drawer.useInMatcher'))}</button>
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            ${venue.custom ? `<button class="btn btn-sm" data-action="edit-custom-venue" data-venue-id="${escapeHtml(venue.id)}">${escapeHtml(t('drawer.editCustomVenue'))}</button>` : ''}
            ${venue.custom ? `<button class="btn btn-sm btn-danger" data-action="delete-custom-venue" data-venue-id="${escapeHtml(venue.id)}">${escapeHtml(t('drawer.deleteCustomVenue'))}</button>` : ''}
            ${isArchived
              ? `<button class="btn btn-sm btn-primary" data-action="restore-venue" data-venue-id="${escapeHtml(venue.id)}">${escapeHtml(t('drawer.restoreVenue'))}</button>`
              : `<button class="btn btn-sm btn-danger" data-action="archive-venue" data-venue-id="${escapeHtml(venue.id)}">${escapeHtml(t('drawer.archiveVenue'))}</button>`}
          </div>
        </div>
      </aside>
    </div>
  `;
}
