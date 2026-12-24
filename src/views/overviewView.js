import { getDateLocale, t } from '../i18n/index.js';
import { getVenueAcceptanceSummary } from '../engine/matcher.js';
import {
  categoryShortLabel,
  computeMilestones,
  escapeHtml,
  formatDate,
  statusBadgeClass,
} from '../engine/timeline.js';

export function renderOverviewView(ctx) {
  const { venues, archivedIds, workspace, verification, leadWeeks } = ctx;
  const activeVenues = venues.filter((v) => !archivedIds.has(v.id) && v.category !== 'anti_trap');
  const activeConfs = activeVenues.filter((v) => v.type === 'conference').length;
  const freeJournals = activeVenues.filter((v) => v.type === 'journal').length;

  const withMs = activeVenues
    .map((v) => ({ v, ms: computeMilestones(v, undefined, leadWeeks) }))
    .filter((x) => x.ms.has_fixed_deadline && x.ms.days_remaining >= 0)
    .sort((a, b) => a.ms.paper_deadline.localeCompare(b.ms.paper_deadline));

  const urgentCount = withMs.filter((x) => x.ms.days_remaining <= 30).length;
  const startNowTriggers = withMs
    .filter((x) => x.ms.days_remaining <= 120)
    .slice(0, 9);

  const papers = workspace.papers || [];
  const venueMap = new Map(venues.map((v) => [v.id, v]));

  const summary = verification?.summary || {};
  const lastVerDate = verification?.generated_at
    ? new Date(verification.generated_at).toLocaleDateString(getDateLocale(), { day: '2-digit', month: 'short', year: 'numeric' })
    : 'N/A';

  const domain = workspace?.researcher_profile?.research_domain || 'Robotics & AI';
  const useDefaultCatalog = workspace?.researcher_profile?.use_default_catalog !== false;
  const showDomainBadge = !useDefaultCatalog || domain !== 'Robotics & AI';
  const showOnboarding = !workspace?.researcher_profile?.onboarding_dismissed
    && useDefaultCatalog
    && (workspace?.custom_venues || []).length === 0;

  return `
    <div class="page-header">
      <div>
        <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
          <h1 class="page-title">${escapeHtml(t('overview.title'))}</h1>
          ${showDomainBadge ? `<span class="badge badge-navy">${escapeHtml(t('overview.domainBadge', { domain }))}</span>` : ''}
        </div>
        <p class="page-subtitle">${t('overview.subtitle', { weeks: leadWeeks })}</p>
      </div>
      <div class="header-actions">
        <button class="btn" data-action="export-all-ics">${escapeHtml(t('common.exportActiveIcs'))}</button>
        <button class="btn btn-primary" data-action="goto-view" data-view="matcher">${escapeHtml(t('overview.ctaMatcher'))}</button>
      </div>
    </div>

    ${showOnboarding ? `
      <section class="onboarding-banner" role="region" aria-label="${escapeHtml(t('overview.onboardingTitle'))}">
        <div class="onboarding-banner-text">
          <div class="onboarding-banner-title">${escapeHtml(t('overview.onboardingTitle'))}</div>
          <p class="onboarding-banner-body">${t('overview.onboardingBody')}</p>
        </div>
        <div class="onboarding-controls">
          <input
            class="input onboarding-domain-input"
            id="onboarding-domain-input"
            type="text"
            placeholder="${escapeHtml(t('overview.onboardingDomainPh'))}"
            aria-label="${escapeHtml(t('overview.onboardingDomainPh'))}"
          />
          <button type="button" class="btn btn-sm btn-primary" data-action="quick-start-domain">${escapeHtml(t('overview.onboardingStartBlank'))}</button>
          <button type="button" class="btn btn-sm" data-action="open-pack-paste-in-sync">${escapeHtml(t('overview.onboardingImportBtn'))}</button>
          <button type="button" class="btn btn-sm btn-ghost" data-action="dismiss-onboarding">${escapeHtml(t('overview.onboardingKeepBtn'))}</button>
        </div>
      </section>
    ` : ''}

    <div class="kpi-strip">
      <div class="kpi-card">
        <div class="kpi-label">${escapeHtml(t('overview.kpiActive'))}</div>
        <div class="kpi-value">${activeVenues.length}</div>
        <div class="kpi-meta">${escapeHtml(t('overview.kpiActiveMeta', { confs: activeConfs, journals: freeJournals }))}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">${escapeHtml(t('overview.kpiUrgent'))}</div>
        <div class="kpi-value ${urgentCount > 0 ? 'urgent' : ''}">${urgentCount}</div>
        <div class="kpi-meta">${escapeHtml(t('overview.kpiUrgentMeta'))}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">${escapeHtml(t('overview.kpiPapers'))}</div>
        <div class="kpi-value accent">${papers.length}</div>
        <div class="kpi-meta">${escapeHtml(t('overview.kpiPapersMeta', { archived: archivedIds.size }))}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">${escapeHtml(t('overview.kpiVerify'))}</div>
        <div class="kpi-value" style="font-size:20px; padding-top:6px;">${escapeHtml(lastVerDate)}</div>
        <div class="kpi-meta">${escapeHtml(t('overview.kpiVerifyMeta', { urgent: summary.urgent || 0, changed: summary.changed || 0 }))}</div>
      </div>
    </div>

    <div class="two-col">
      <section class="panel">
        <div class="panel-header">
          <h2 class="panel-title">${escapeHtml(t('overview.triggersTitle'))}</h2>
          <button class="btn btn-sm btn-ghost" data-action="goto-view" data-view="venues">${escapeHtml(t('overview.allVenuesBtn'))}</button>
        </div>
        <div class="data-table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>${escapeHtml(t('overview.colVenue'))}</th>
                <th>${escapeHtml(t('overview.colDeadline'))}</th>
                <th>${escapeHtml(t('overview.colStartBy', { weeks: leadWeeks }))}</th>
                <th style="text-align:right;">${escapeHtml(t('overview.colStatus'))}</th>
              </tr>
            </thead>
            <tbody>
              ${startNowTriggers.length === 0 ? `
                <tr><td colspan="4" style="text-align:center; color:var(--ink-muted); padding:24px;">${activeVenues.length === 0 ? t('overview.blankTriggers') : escapeHtml(t('overview.noTriggers'))}</td></tr>
              ` : startNowTriggers.map(({ v, ms }) => {
                const acc = getVenueAcceptanceSummary(v);
                return `
                <tr>
                  <td>
                    <button class="venue-link-btn" data-action="open-venue" data-venue-id="${escapeHtml(v.id)}">${escapeHtml(v.short_name)}</button>
                    <div class="row-sub">${escapeHtml(categoryShortLabel(v.category))} · ${escapeHtml(v.rankings?.community_label || '')}</div>
                    <div class="row-sub">${acc.is_exact
                      ? `<span class="mono acc-rate-official" style="font-size:11.5px;">${escapeHtml(t('overview.accInline', { val: `${acc.display} (${acc.date_label})` }))}</span>`
                      : `<span class="mono acc-rate-est" style="font-size:11.5px;" title="${escapeHtml(acc.basis)}">${escapeHtml(t('overview.accInline', { val: `${acc.range_label} (${t('acceptance.worstCaseShort')})` }))}</span>`}</div>
                  </td>
                  <td class="mono" style="white-space:nowrap;">
                    ${escapeHtml(formatDate(ms.paper_deadline))}
                    <div class="row-sub">${escapeHtml(t('overview.daysShort', { days: ms.days_remaining }))}</div>
                  </td>
                  <td class="mono" style="white-space:nowrap;">
                    ${ms.start_now ? `<strong style="color:var(--crimson);">${escapeHtml(t('overview.now'))}</strong>` : escapeHtml(formatDate(ms.start_by))}
                  </td>
                  <td style="text-align:right; white-space:nowrap;">
                    <span class="${statusBadgeClass(ms.urgency_key)}">${escapeHtml(ms.urgency_label)}</span>
                    <div style="margin-top:4px;">
                      <button class="btn btn-sm btn-ghost" style="height:24px; padding:0 6px; font-size:11.5px; color:var(--ink-muted);" data-action="archive-venue" data-venue-id="${escapeHtml(v.id)}" title="${escapeHtml(t('common.archive'))}">${escapeHtml(t('common.archive'))}</button>
                    </div>
                  </td>
                </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </section>

      <div class="stack">
        <section class="panel">
          <div class="panel-header">
            <h2 class="panel-title">${escapeHtml(t('overview.papersTitle'))}</h2>
            <button class="btn btn-sm btn-ghost" data-action="goto-view" data-view="papers">${escapeHtml(t('overview.manageBtn'))}</button>
          </div>
          <div class="row-list">
            ${papers.length === 0 ? `
              <div class="empty-state">
                <h3>${escapeHtml(t('overview.emptyPapersTitle'))}</h3>
                <p>${escapeHtml(t('overview.emptyPapersBody'))}</p>
              </div>
            ` : papers.map((p) => {
              const activeTier = (p.cascade || []).find((c) => c.status === 'active') || (p.cascade || [])[0];
              const targetVenue = activeTier ? venueMap.get(activeTier.venue_id) : null;
              const targetMs = targetVenue ? computeMilestones(targetVenue, undefined, leadWeeks) : null;
              return `
                <div class="row-item">
                  <div style="min-width:0;">
                    <div class="row-item-title">
                      <span>${escapeHtml(p.title)}</span>
                    </div>
                    <div class="row-sub" style="margin-top:4px;">
                      ${escapeHtml(t('overview.activeTarget'))} <strong>${escapeHtml(targetVenue ? targetVenue.short_name : (activeTier?.venue_id || t('overview.toAssign')))}</strong>
                      ${targetMs?.has_fixed_deadline ? ` · <span class="mono">${escapeHtml(formatDate(targetMs.paper_deadline))}</span>` : ''}
                    </div>
                    <div class="row-sub" style="margin-top:2px;">
                      ${escapeHtml(t('overview.ladder'))} ${(p.cascade || []).map((c) => escapeHtml(venueMap.get(c.venue_id)?.short_name || c.venue_id)).join(' → ') || '—'}
                    </div>
                  </div>
                  <button class="btn btn-sm" data-action="match-for-paper" data-paper-id="${escapeHtml(p.id)}">${escapeHtml(t('common.match'))}</button>
                </div>
              `;
            }).join('')}
          </div>
        </section>

        <section class="panel">
          <div class="panel-header">
            <h2 class="panel-title">${escapeHtml(t('overview.qualityTitle'))}</h2>
          </div>
          <div class="panel-body" style="font-size:13px; color:var(--ink-secondary); display:flex; flex-direction:column; gap:10px;">
            <p style="margin:0;">${t('overview.qualityBody')}</p>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              <button class="btn btn-sm" data-action="goto-view" data-view="venues" data-category="anti_trap">${escapeHtml(t('overview.viewAntiTrap'))}</button>
              <button class="btn btn-sm" data-action="goto-view" data-view="sync">${escapeHtml(t('overview.viewSync'))}</button>
            </div>
          </div>
        </section>
      </div>
    </div>
  `;
}
