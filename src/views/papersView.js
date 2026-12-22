import { t } from '../i18n/index.js';
import { computeMilestones, escapeHtml, formatDate } from '../engine/timeline.js';

const PAPER_CHECK_KEYS = [
  'freeze_experiments',
  'draft_overleaf',
  'coauthor_review',
  'ip_nda_clearance',
  'early_upload',
];

export function renderPapersView(ctx) {
  const { venues, workspace, paperFormOpen, leadWeeks } = ctx;
  const papers = workspace.papers || [];
  const venueMap = new Map(venues.map((v) => [v.id, v]));

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">${escapeHtml(t('papers.title'))}</h1>
        <p class="page-subtitle">${t('papers.subtitle')}</p>
      </div>
      <div class="header-actions">
        <button class="btn btn-primary" data-action="toggle-paper-form">${escapeHtml(paperFormOpen ? t('papers.closeFormBtn') : t('papers.newBtn'))}</button>
      </div>
    </div>

    ${paperFormOpen ? `
      <section class="panel" style="margin-bottom:20px;">
        <div class="panel-header">
          <h2 class="panel-title">${escapeHtml(t('papers.addTitle'))}</h2>
        </div>
        <form id="new-paper-form" class="panel-body stack">
          <div class="form-grid-2">
            <div>
              <label class="field-label" for="np-title">${escapeHtml(t('papers.fieldTitle'))}</label>
              <input class="input" id="np-title" name="title" placeholder="${escapeHtml(t('papers.fieldTitlePh'))}" required />
            </div>
            <div>
              <label class="field-label" for="np-stage">${escapeHtml(t('papers.fieldStage'))}</label>
              <select class="select" id="np-stage" name="stage">
                <option value="idea">${escapeHtml(t('papers.stages.idea'))}</option>
                <option value="experiments" selected>${escapeHtml(t('papers.stages.experiments'))}</option>
                <option value="drafting">${escapeHtml(t('papers.stages.drafting'))}</option>
                <option value="manuscript">${escapeHtml(t('papers.stages.manuscript'))}</option>
                <option value="submitted">${escapeHtml(t('papers.stages.submitted'))}</option>
                <option value="revision">${escapeHtml(t('papers.stages.revision'))}</option>
              </select>
            </div>
          </div>
          <div>
            <label class="field-label" for="np-abstract">${escapeHtml(t('papers.fieldAbstract'))}</label>
            <textarea class="textarea" id="np-abstract" name="abstract" placeholder="${escapeHtml(t('papers.fieldAbstractPh'))}"></textarea>
          </div>
          <div class="form-grid-2">
            <div>
              <label class="field-label" for="np-topics">${escapeHtml(t('papers.fieldTopics'))}</label>
              <input class="input" id="np-topics" name="topics" placeholder="${escapeHtml(t('papers.fieldTopicsPh'))}" />
            </div>
            <div>
              <label class="field-label" for="np-weeks">${escapeHtml(t('papers.fieldWeeks'))}</label>
              <input class="input mono" id="np-weeks" name="ready_in_weeks" type="number" min="0" max="52" value="8" />
            </div>
          </div>
          <div class="form-grid-3">
            <div>
              <label class="field-label" for="np-theo">${escapeHtml(t('papers.fieldTheo'))}</label>
              <input class="input mono" id="np-theo" name="theoretical" type="number" min="0" max="100" value="50" />
            </div>
            <div>
              <label class="field-label" for="np-app">${escapeHtml(t('papers.fieldApp'))}</label>
              <input class="input mono" id="np-app" name="applied" type="number" min="0" max="100" value="85" />
            </div>
            <div>
              <label class="field-label" for="np-ind">${escapeHtml(t('papers.fieldInd'))}</label>
              <input class="input mono" id="np-ind" name="industrial" type="number" min="0" max="100" value="60" />
            </div>
          </div>
          <div style="display:flex; justify-content:flex-end; gap:8px;">
            <button type="button" class="btn" data-action="toggle-paper-form">${escapeHtml(t('common.cancel'))}</button>
            <button type="submit" class="btn btn-primary">${escapeHtml(t('papers.createBtn'))}</button>
          </div>
        </form>
      </section>
    ` : ''}

    <div class="stack">
      ${papers.length === 0 ? `
        <section class="panel">
          <div class="empty-state">
            <h3>${escapeHtml(t('papers.emptyTitle'))}</h3>
            <p>${escapeHtml(t('papers.emptyBody'))}</p>
          </div>
        </section>
      ` : papers.map((p) => {
        const cascade = p.cascade || [];
        const hasActiveTier = cascade.some((c) => c.status === 'active');
        const history = p.history || [];
        const ai = p.ai_evaluation;
        const checklist = p.checklist || {};
        const stageKey = `papers.stages.${p.stage || 'drafting'}`;
        const stageLabel = t(stageKey) === stageKey ? (p.stage || 'drafting') : t(stageKey);
        return `
          <section class="panel">
            <div class="panel-header">
              <div style="min-width:0;">
                <h2 class="panel-title" style="font-size:20px;">${escapeHtml(p.title)}</h2>
                <div class="row-sub" style="margin-top:4px;">
                  ${escapeHtml(t('papers.metaStage'))} <strong>${escapeHtml(stageLabel)}</strong>
                  · ${escapeHtml(t('papers.metaReady'))} <span class="mono">${p.ready_in_weeks ?? 8}</span> ${escapeHtml(t('papers.metaWeeks'))}
                  · ${escapeHtml(t('papers.metaOrient'))} <span class="mono">${p.orientation?.theoretical ?? 50}/${p.orientation?.applied ?? 50}/${p.orientation?.industrial ?? 50}</span>
                </div>
              </div>
              <div style="display:flex; gap:6px; flex-wrap:wrap;">
                <button class="btn btn-sm" data-action="match-for-paper" data-paper-id="${escapeHtml(p.id)}">${escapeHtml(t('papers.recalcBtn'))}</button>
                ${hasActiveTier ? `<button class="btn btn-sm btn-danger" data-action="escalate-paper" data-paper-id="${escapeHtml(p.id)}">${escapeHtml(t('papers.escalateBtn'))}</button>` : ''}
                <button class="btn btn-sm btn-ghost" data-action="delete-paper" data-paper-id="${escapeHtml(p.id)}">${escapeHtml(t('common.delete'))}</button>
              </div>
            </div>

            <div class="panel-body stack">
              ${p.abstract ? `<p style="margin:0; font-size:13px; color:var(--ink-secondary);">${escapeHtml(p.abstract)}</p>` : ''}

              <div>
                <div class="field-label">${escapeHtml(t('papers.ladderLabel'))}</div>
                ${cascade.length === 0 ? `
                  <div class="row-sub">${t('papers.noCascade')}</div>
                ` : `
                  <div class="cascade-strip">
                    ${cascade.map((step) => {
                      const v = venueMap.get(step.venue_id);
                      const ms = v ? computeMilestones(v, undefined, leadWeeks) : null;
                      const cls = step.status === 'active'
                        ? 'cascade-step is-active'
                        : step.status === 'rejected'
                          ? 'cascade-step is-rejected'
                          : 'cascade-step';
                      return `
                        <div class="${cls}">
                          <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                            <span class="cascade-role">${escapeHtml(t('common.tier'))} ${step.tier}</span>
                            <span class="badge badge-mono">${escapeHtml(step.status)}</span>
                          </div>
                          <button class="venue-link-btn cascade-name" data-action="open-venue" data-venue-id="${escapeHtml(step.venue_id)}">${escapeHtml(v ? v.short_name : step.venue_id)}</button>
                          ${v ? `<div class="row-sub">${escapeHtml(v.rankings?.community_label || '')}</div>` : ''}
                          ${ms?.has_fixed_deadline ? `<div class="row-sub mono">${escapeHtml(t('matcher.deadlineShort'))} ${escapeHtml(formatDate(ms.paper_deadline))}</div>` : `<div class="row-sub">${escapeHtml(t('common.rolling'))}</div>`}
                          ${step.notes ? `<div class="row-sub">${escapeHtml(step.notes)}</div>` : ''}
                        </div>
                      `;
                    }).join('')}
                  </div>
                `}
              </div>

              ${ai ? `
                <div class="ai-eval-block">
                  <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
                    <strong style="color:var(--navy); font-size:12.5px;">${escapeHtml(t('papers.aiTitle'))}</strong>
                    <span class="row-sub mono">${escapeHtml(ai.source || 'ai')} · ${escapeHtml(ai.updated_at || '')}</span>
                  </div>
                  <div class="ai-scores">
                    <span>${escapeHtml(t('papers.novelty'))}: <strong>${ai.novelty_score}/100</strong></span>
                    <span>${escapeHtml(t('papers.methodology'))}: <strong>${ai.methodological_score}/100</strong></span>
                    <span>${escapeHtml(t('papers.experiments'))}: <strong>${ai.experimental_score}/100</strong></span>
                  </div>
                  <div style="font-size:13px; color:var(--ink);">${escapeHtml(ai.summary)}</div>
                  ${ai.recommended_cascade?.length ? `
                    <div class="row-sub" style="margin-top:6px;">
                      ${escapeHtml(t('papers.suggestedLadder'))} <strong>${ai.recommended_cascade.map((id) => escapeHtml(venueMap.get(id)?.short_name || id)).join(' → ')}</strong>
                    </div>
                  ` : ''}
                </div>
              ` : `
                <div class="notice">
                  <div>${t('papers.aiEmpty')}</div>
                </div>
              `}

              <div class="form-grid-2" style="gap:20px;">
                <div>
                  <div class="field-label">${escapeHtml(t('papers.checklistLabel'))}</div>
                  <div>
                    ${PAPER_CHECK_KEYS.map((key) => {
                      const done = Boolean(checklist[key]);
                      return `
                        <label class="check-item ${done ? 'done' : ''}">
                          <input type="checkbox" data-action="toggle-paper-check" data-paper-id="${escapeHtml(p.id)}" data-key="${key}" ${done ? 'checked' : ''} />
                          <span>${escapeHtml(t(`papers.checks.${key}`))}</span>
                        </label>
                      `;
                    }).join('')}
                  </div>
                </div>

                <div>
                  <div class="field-label">${escapeHtml(t('papers.historyLabel'))}</div>
                  ${history.length === 0 ? `
                    <div class="row-sub">${t('papers.historyEmpty')}</div>
                  ` : history.map((h) => `
                    <div style="padding:7px 0; border-bottom:1px solid var(--bg-subtle); font-size:12.5px;">
                      <span class="mono">${escapeHtml(h.date)}</span> ·
                      <strong>${escapeHtml(venueMap.get(h.venue_id)?.short_name || h.venue_id)}</strong> ·
                      <span class="badge badge-urgent">${escapeHtml(h.outcome)}</span>
                      ${h.notes ? `<div class="row-sub">${escapeHtml(h.notes)}</div>` : ''}
                    </div>
                  `).join('')}
                </div>
              </div>
            </div>
          </section>
        `;
      }).join('')}
    </div>
  `;
}
