import { t } from '../i18n/index.js';
import {
  formatTopicLabel,
  getDynamicTopicPresets,
  getOrientationPresets,
  highlightExcerpt,
  matchVenues,
} from '../engine/matcher.js';
import {
  categoryShortLabel,
  escapeHtml,
  formatDate,
  statusBadgeClass,
} from '../engine/timeline.js';

export function renderMatcherView(ctx) {
  const { venues, archivedIds, workspace, matcherState, leadWeeks } = ctx;
  const result = matchVenues({
    venues,
    query: matcherState.query,
    topics: matcherState.selectedTopics,
    orientation: {
      theoretical: matcherState.theoretical,
      applied: matcherState.applied,
      industrial: matcherState.industrial,
    },
    venueType: matcherState.venueType,
    budgetMode: matcherState.budgetMode,
    requireIndexed: matcherState.requireIndexed,
    readyInWeeks: matcherState.readyInWeeks,
    archivedIds,
    includeAntiTrap: matcherState.includeAntiTrap,
    topK: 24,
    leadWeeks,
  });

  const papers = workspace.papers || [];
  const orientationPresets = getOrientationPresets();
  const useDefaultCatalog = workspace?.researcher_profile?.use_default_catalog !== false;
  const baseTopics = getDynamicTopicPresets(venues, archivedIds, 12);
  const baseTopicIds = new Set(baseTopics.map((tp) => tp.id));
  const extraSelected = (matcherState.selectedTopics || [])
    .filter((id) => !baseTopicIds.has(id))
    .map((id) => ({ id, label: formatTopicLabel(id), count: 0 }));
  const dynamicTopics = [...baseTopics, ...extraSelected];
  const queryPlaceholder = useDefaultCatalog
    ? t('matcher.queryPlaceholder')
    : t('matcher.queryPlaceholderGeneric');

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">${escapeHtml(t('matcher.title'))}</h1>
        <p class="page-subtitle">${t('matcher.subtitle')}</p>
      </div>
      <div class="header-actions">
        <button class="btn" data-action="reset-matcher">${escapeHtml(t('matcher.resetFilters'))}</button>
      </div>
    </div>

    <section class="panel" style="margin-bottom:20px;">
      <div class="panel-body stack">
        <div>
          <label class="field-label" for="matcher-query">${escapeHtml(t('matcher.queryLabel'))}</label>
          <textarea
            class="textarea"
            id="matcher-query"
            data-input="matcher-query"
            placeholder="${escapeHtml(queryPlaceholder)}"
          >${escapeHtml(matcherState.query)}</textarea>
        </div>

        <div>
          <div class="field-label">${escapeHtml(t('matcher.quickTopics'))}</div>
          ${dynamicTopics.length === 0 ? `
            <div class="row-sub">${escapeHtml(t('matcher.noTopicsHint'))}</div>
          ` : `
            <div class="chip-row">
              ${dynamicTopics.map((tp) => {
                const active = matcherState.selectedTopics.includes(tp.id);
                return `<button type="button" class="chip ${active ? 'active' : ''}" data-action="toggle-topic-chip" data-topic="${escapeHtml(tp.id)}">${escapeHtml(tp.label)}</button>`;
              }).join('')}
            </div>
          `}
        </div>

        <div>
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
            <span class="field-label" style="margin:0;">${escapeHtml(t('matcher.orientationLabel'))}</span>
            <div class="chip-row">
              ${orientationPresets.map((pr) => `
                <button type="button" class="chip" data-action="apply-orient-preset" data-theo="${pr.theoretical}" data-app="${pr.applied}" data-ind="${pr.industrial}">
                  ${escapeHtml(pr.label)}
                </button>
              `).join('')}
            </div>
          </div>
          <div class="sliders-grid">
            <div>
              <div class="slider-head">
                <span>${escapeHtml(t('matcher.axisTheo'))}</span>
                <span class="slider-val" id="val-theo">${matcherState.theoretical}</span>
              </div>
              <input type="range" class="editorial-range" min="0" max="100" value="${matcherState.theoretical}" data-range="theoretical" aria-label="${escapeHtml(t('matcher.axisTheo'))}" />
            </div>
            <div>
              <div class="slider-head">
                <span>${escapeHtml(t('matcher.axisApp'))}</span>
                <span class="slider-val" id="val-app">${matcherState.applied}</span>
              </div>
              <input type="range" class="editorial-range" min="0" max="100" value="${matcherState.applied}" data-range="applied" aria-label="${escapeHtml(t('matcher.axisApp'))}" />
            </div>
            <div>
              <div class="slider-head">
                <span>${escapeHtml(t('matcher.axisInd'))}</span>
                <span class="slider-val" id="val-ind">${matcherState.industrial}</span>
              </div>
              <input type="range" class="editorial-range" min="0" max="100" value="${matcherState.industrial}" data-range="industrial" aria-label="${escapeHtml(t('matcher.axisInd'))}" />
            </div>
          </div>
        </div>

        <div class="controls-grid">
          <div>
            <label class="field-label" for="m-type">${escapeHtml(t('matcher.venueType'))}</label>
            <select class="select" id="m-type" data-change="matcher-venueType">
              <option value="all" ${matcherState.venueType === 'all' ? 'selected' : ''}>${escapeHtml(t('matcher.typeAll'))}</option>
              <option value="conference" ${matcherState.venueType === 'conference' ? 'selected' : ''}>${escapeHtml(t('matcher.typeConf'))}</option>
              <option value="journal" ${matcherState.venueType === 'journal' ? 'selected' : ''}>${escapeHtml(t('matcher.typeJournal'))}</option>
            </select>
          </div>
          <div>
            <label class="field-label" for="m-budget">${escapeHtml(t('matcher.budgetLabel'))}</label>
            <select class="select" id="m-budget" data-change="matcher-budgetMode">
              <option value="all" ${matcherState.budgetMode === 'all' ? 'selected' : ''}>${escapeHtml(t('matcher.budgetAll'))}</option>
              <option value="free_only" ${matcherState.budgetMode === 'free_only' ? 'selected' : ''}>${escapeHtml(t('matcher.budgetFree'))}</option>
            </select>
          </div>
          <div>
            <label class="field-label" for="m-idx">${escapeHtml(t('matcher.indexedLabel'))}</label>
            <select class="select" id="m-idx" data-change="matcher-requireIndexed">
              <option value="any" ${matcherState.requireIndexed === 'any' ? 'selected' : ''}>${escapeHtml(t('matcher.idxAny'))}</option>
              <option value="scopus" ${matcherState.requireIndexed === 'scopus' ? 'selected' : ''}>${escapeHtml(t('matcher.idxScopus'))}</option>
              <option value="wos" ${matcherState.requireIndexed === 'wos' ? 'selected' : ''}>${escapeHtml(t('matcher.idxWos'))}</option>
            </select>
          </div>
          <div>
            <label class="field-label" for="m-weeks">${escapeHtml(t('matcher.readyWeeks'))}</label>
            <input class="input mono" id="m-weeks" type="number" min="0" max="52" value="${matcherState.readyInWeeks}" data-change="matcher-readyInWeeks" />
          </div>
        </div>
      </div>
    </section>

    <section class="panel" style="margin-bottom:20px;">
      <div class="panel-header">
        <div>
          <h2 class="panel-title">${escapeHtml(t('matcher.cascadeTitle'))}</h2>
          <div class="row-sub">${escapeHtml(t('matcher.cascadeSub'))}</div>
        </div>
        ${papers.length > 0 && result.cascade.length > 0 ? `
          <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
            <select class="select" id="save-cascade-paper" style="width:auto; min-width:210px; height:32px; padding:0 10px;">
              ${papers.map((p) => `<option value="${escapeHtml(p.id)}" ${matcherState.targetPaperId === p.id ? 'selected' : ''}>${escapeHtml(p.title.slice(0, 44))}${p.title.length > 44 ? '…' : ''}</option>`).join('')}
            </select>
            <button class="btn btn-sm btn-primary" data-action="save-cascade-to-paper" data-venue-ids="${escapeHtml(result.cascade.map((c) => c.venue_id).join(','))}">
              ${escapeHtml(t('matcher.saveCascadeBtn'))}
            </button>
          </div>
        ` : ''}
      </div>
      <div class="panel-body">
        ${result.cascade.length === 0 ? `
          <div class="row-sub">${escapeHtml(t('matcher.noCascade'))}</div>
        ` : `
          <div class="cascade-strip">
            ${result.cascade.map((step, i) => `
              <div class="cascade-step ${i === 0 ? 'is-active' : ''}">
                <div class="cascade-role">${escapeHtml(step.role)}</div>
                <button class="venue-link-btn cascade-name" data-action="open-venue" data-venue-id="${escapeHtml(step.venue_id)}">${escapeHtml(step.short_name)}</button>
                <div class="row-sub">${escapeHtml(step.community_label || '')}</div>
                <div class="row-sub mono">${escapeHtml(t('matcher.fitScore', { score: step.score }))}</div>
                <div class="row-sub">${step.acceptance.is_exact
                  ? `<span class="mono acc-rate-official" style="font-size:11.5px;">${escapeHtml(t('acceptance.exactBadge', { rate: step.acceptance.official_display, date: step.acceptance.date_label }))}</span>`
                  : step.acceptance.is_official
                    ? `<span class="mono acc-rate-est" style="font-size:11.5px;">${escapeHtml(t('acceptance.worstCaseApproxBadge', { range: step.acceptance.range_label, approx: `${step.acceptance.official_display} ${step.acceptance.date_label}` }))}</span>`
                    : `<span class="mono acc-rate-est" style="font-size:11.5px;">${escapeHtml(t('acceptance.worstCaseBadge', { range: step.acceptance.range_label }))}</span>`}</div>
                <div class="row-sub">${escapeHtml(step.cost_label)}</div>
                <div class="row-sub mono">${step.paper_deadline ? `${escapeHtml(t('matcher.deadlineShort'))} ${escapeHtml(formatDate(step.paper_deadline))}` : escapeHtml(t('common.rolling'))}</div>
              </div>
            `).join('')}
          </div>
        `}
      </div>
    </section>

    <section class="panel">
      <div class="panel-header">
        <h2 class="panel-title">${escapeHtml(t('matcher.resultsTitle', { count: result.total_candidates }))}</h2>
        <span class="row-sub">${escapeHtml(t('matcher.weightsNote'))}</span>
      </div>
      <div>
        ${result.results.length === 0 ? `
          <div class="empty-state">
            <h3>${escapeHtml(t('matcher.noResultsTitle'))}</h3>
            <p>${escapeHtml(t('matcher.noResultsBody'))}</p>
          </div>
        ` : result.results.map((item) => {
          const v = item.venue;
          const ms = item.milestones;
          const accBadge = item.acceptance.level === 'low' ? 'badge badge-warn' : 'badge badge-accent';
          const accLabel = item.acceptance.is_exact
            ? t('acceptance.exactBadge', { rate: item.acceptance.official_display, date: item.acceptance.date_label })
            : item.acceptance.is_official
              ? t('acceptance.worstCaseApproxBadge', { range: item.acceptance.range_label, approx: `${item.acceptance.official_display} ${item.acceptance.date_label}` })
              : t('acceptance.worstCaseBadge', { range: item.acceptance.range_label });
          const accClass = item.acceptance.is_exact ? 'badge badge-navy badge-mono' : `${accBadge} badge-mono`;
          return `
            <article class="match-row">
              <div class="match-top">
                <div style="min-width:0; flex:1;">
                  <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center; margin-bottom:4px;">
                    <button class="venue-link-btn" style="font-size:16px;" data-action="open-venue" data-venue-id="${escapeHtml(v.id)}">${escapeHtml(v.short_name)}</button>
                    <span class="badge badge-mono">${escapeHtml(categoryShortLabel(v.category))}</span>
                    <span class="${accClass}" title="${escapeHtml(v.acceptance_rate?.basis || '')}">${escapeHtml(accLabel)}</span>
                    <span class="${statusBadgeClass(ms.urgency_key)}">${escapeHtml(ms.urgency_label)}</span>
                  </div>
                  <div class="row-sub" style="font-size:13px; color:var(--ink-secondary);">${escapeHtml(v.name)}</div>
                  <div class="row-sub" style="margin-top:4px;">
                    <span class="mono">${escapeHtml(v.rankings?.community_label || '')}</span>
                    · ${escapeHtml(v.apc?.current_cost_label || '')}
                    ${ms.has_fixed_deadline ? ` · ${escapeHtml(t('matcher.deadlineShort'))} <strong class="mono">${escapeHtml(formatDate(ms.paper_deadline))}</strong> (${escapeHtml(t('matcher.startShort'))} <span class="mono">${escapeHtml(formatDate(ms.start_by))}</span>)` : ` · ${escapeHtml(t('common.rollingShort'))}`}
                  </div>
                </div>
                <div class="match-score-box">
                  <div class="match-score-num">${item.score.toFixed(1)}</div>
                  <div class="match-score-label">${escapeHtml(t('matcher.overallFit'))}</div>
                </div>
              </div>

              <div class="breakdown-bars">
                <div>
                  <div class="bar-meta"><span>${escapeHtml(t('matcher.barScope'))}</span><span class="mono">${item.breakdown.scope}</span></div>
                  <div class="bar-track"><div class="bar-fill" style="width:${item.breakdown.scope}%"></div></div>
                </div>
                <div>
                  <div class="bar-meta"><span>${escapeHtml(t('matcher.barOrient'))}</span><span class="mono">${item.breakdown.orientation}</span></div>
                  <div class="bar-track"><div class="bar-fill orient" style="width:${item.breakdown.orientation}%"></div></div>
                </div>
                <div>
                  <div class="bar-meta"><span>${escapeHtml(t('matcher.barPrestige'))}</span><span class="mono">${item.breakdown.prestige}</span></div>
                  <div class="bar-track"><div class="bar-fill prestige" style="width:${item.breakdown.prestige}%"></div></div>
                </div>
                <div>
                  <div class="bar-meta"><span>${escapeHtml(t('matcher.barFeas'))}</span><span class="mono">${item.breakdown.feasibility}</span></div>
                  <div class="bar-track"><div class="bar-fill feas" style="width:${item.breakdown.feasibility}%"></div></div>
                </div>
              </div>

              ${item.scope_excerpts.length > 0 ? `
                <div class="scope-excerpt">
                  ${item.scope_excerpts.map((ex) => `<div>&ldquo;${highlightExcerpt(ex, item.matched_terms)}&rdquo;</div>`).join('')}
                </div>
              ` : ''}

              <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; margin-top:10px; flex-wrap:wrap;">
                <div class="chip-row">
                  ${item.matched_terms.slice(0, 6).map((term) => `<span class="badge badge-mono" style="font-size:10.5px;">${escapeHtml(term)}</span>`).join('')}
                </div>
                <div style="display:flex; gap:6px;">
                  <button class="btn btn-sm" data-action="open-venue" data-venue-id="${escapeHtml(v.id)}">${escapeHtml(t('matcher.detailsBtn'))}</button>
                  <button class="btn btn-sm btn-ghost" data-action="archive-venue" data-venue-id="${escapeHtml(v.id)}">${escapeHtml(t('common.archive'))}</button>
                </div>
              </div>
            </article>
          `;
        }).join('')}
      </div>
    </section>
  `;
}
