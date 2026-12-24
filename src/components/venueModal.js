import { t } from '../i18n/index.js';
import { escapeHtml } from '../engine/timeline.js';

export function renderVenueModal(isOpen, editingVenue = null) {
  if (!isOpen) return '';
  const isEdit = Boolean(editingVenue);
  const v = editingVenue || {};
  const rank = v.rankings || {};
  const dl = v.deadlines || {};
  const apc = v.apc || {};
  const orient = v.orientation || {};
  const links = v.links || {};
  const acc = v.acceptance_rate || {};

  const type = v.type === 'journal' ? 'journal' : 'conference';
  const category = v.category || (type === 'conference' ? 'conference' : 'diamond_oa');
  const tier = Number(rank.tier || 2);
  const indexedScopus = isEdit ? Boolean(rank.indexed_scopus) : true;
  const indexedWos = isEdit ? Boolean(rank.indexed_wos) : false;
  const indexedDoaj = isEdit ? Boolean(rank.indexed_doaj) : false;
  const theo = orient.theoretical ?? 50;
  const app = orient.applied ?? 80;
  const ind = orient.industrial ?? 50;
  const accVal = acc.exact && typeof acc.pct === 'number' ? String(acc.pct) : '';
  const topicsVal = Array.isArray(v.topics) ? v.topics.join(', ') : '';
  const urlVal = links.cfp_or_scope || links.homepage || '';

  return `
    <div class="overlay-backdrop center" data-action="close-venue-modal">
      <div class="modal" role="dialog" aria-modal="true" aria-label="${escapeHtml(isEdit ? t('modal.editAriaLabel') : t('modal.ariaLabel'))}" data-stop-propagation>
        <div class="drawer-header">
          <div>
            <h2 class="drawer-title" style="font-size:22px;">${escapeHtml(isEdit ? t('modal.editTitle') : t('modal.title'))}</h2>
            <div class="row-sub">${escapeHtml(t('modal.subtitle'))}</div>
          </div>
          <button class="btn btn-sm btn-ghost" data-action="close-venue-modal" aria-label="${escapeHtml(t('common.close'))}">✕</button>
        </div>
        <form id="custom-venue-form" class="modal-body">
          <input type="hidden" name="editing_id" value="${escapeHtml(isEdit ? (v.id || '') : '')}" />
          <div class="form-grid-2">
            <div>
              <label class="field-label" for="cv-short">${escapeHtml(t('modal.shortName'))}</label>
              <input class="input" id="cv-short" name="short_name" value="${escapeHtml(v.short_name || '')}" placeholder="${escapeHtml(t('modal.shortNamePh'))}" required />
            </div>
            <div>
              <label class="field-label" for="cv-type">${escapeHtml(t('modal.type'))}</label>
              <select class="select" id="cv-type" name="type">
                <option value="conference" ${type === 'conference' ? 'selected' : ''}>${escapeHtml(t('modal.typeConf'))}</option>
                <option value="journal" ${type === 'journal' ? 'selected' : ''}>${escapeHtml(t('modal.typeJournal'))}</option>
              </select>
            </div>
          </div>

          <div>
            <label class="field-label" for="cv-name">${escapeHtml(t('modal.fullName'))}</label>
            <input class="input" id="cv-name" name="name" value="${escapeHtml(v.name || '')}" placeholder="${escapeHtml(t('modal.fullNamePh'))}" required />
          </div>

          <div class="form-grid-2">
            <div>
              <label class="field-label" for="cv-cat">${escapeHtml(t('modal.category'))}</label>
              <select class="select" id="cv-cat" name="category">
                <option value="conference" ${category === 'conference' ? 'selected' : ''}>${escapeHtml(t('modal.catConf'))}</option>
                <option value="apc_waiver_indexed" ${category === 'apc_waiver_indexed' ? 'selected' : ''}>${escapeHtml(t('modal.catWaiverIdx'))}</option>
                <option value="apc_waiver_emerging" ${category === 'apc_waiver_emerging' ? 'selected' : ''}>${escapeHtml(t('modal.catWaiverEmg'))}</option>
                <option value="diamond_oa" ${category === 'diamond_oa' ? 'selected' : ''}>${escapeHtml(t('modal.catDiamond'))}</option>
                <option value="crui_subscription" ${category === 'crui_subscription' ? 'selected' : ''}>${escapeHtml(t('modal.catTransform'))}</option>
              </select>
            </div>
            <div>
              <label class="field-label" for="cv-deadline">${escapeHtml(t('modal.deadline'))}</label>
              <input class="input" id="cv-deadline" name="paper_deadline" type="date" value="${escapeHtml(dl.paper || '')}" />
            </div>
          </div>

          <div class="form-grid-3">
            <div>
              <label class="field-label" for="cv-tier">${escapeHtml(t('modal.tier'))}</label>
              <select class="select" id="cv-tier" name="tier">
                <option value="1" ${tier === 1 ? 'selected' : ''}>${escapeHtml(t('modal.tier1'))}</option>
                <option value="2" ${tier === 2 ? 'selected' : ''}>${escapeHtml(t('modal.tier2'))}</option>
                <option value="3" ${tier === 3 ? 'selected' : ''}>${escapeHtml(t('modal.tier3'))}</option>
              </select>
            </div>
            <div>
              <label class="field-label" for="cv-rank">${escapeHtml(t('modal.rankLabel'))}</label>
              <input class="input" id="cv-rank" name="community_label" value="${escapeHtml(rank.community_label || '')}" placeholder="${escapeHtml(t('modal.rankPh'))}" />
            </div>
            <div>
              <label class="field-label" for="cv-cost">${escapeHtml(t('modal.costLabel'))}</label>
              <input class="input" id="cv-cost" name="current_cost_label" value="${escapeHtml(apc.current_cost_label || '')}" placeholder="${escapeHtml(t('modal.costPh'))}" />
            </div>
          </div>

          <div>
            <span class="field-label">${escapeHtml(t('modal.indexingLabel'))}</span>
            <div style="display:flex; gap:16px; flex-wrap:wrap; font-size:13px;">
              <label style="display:inline-flex; align-items:center; gap:6px; cursor:pointer;">
                <input type="checkbox" name="indexed_scopus" ${indexedScopus ? 'checked' : ''} style="accent-color:var(--accent);" />
                <span>Scopus</span>
              </label>
              <label style="display:inline-flex; align-items:center; gap:6px; cursor:pointer;">
                <input type="checkbox" name="indexed_wos" ${indexedWos ? 'checked' : ''} style="accent-color:var(--accent);" />
                <span>Web of Science</span>
              </label>
              <label style="display:inline-flex; align-items:center; gap:6px; cursor:pointer;">
                <input type="checkbox" name="indexed_doaj" ${indexedDoaj ? 'checked' : ''} style="accent-color:var(--accent);" />
                <span>DOAJ</span>
              </label>
            </div>
          </div>

          <div class="form-grid-3">
            <div>
              <label class="field-label" for="cv-theo">${escapeHtml(t('modal.theo'))}</label>
              <input class="input" id="cv-theo" name="theoretical" type="number" min="0" max="100" value="${escapeHtml(theo)}" />
            </div>
            <div>
              <label class="field-label" for="cv-app">${escapeHtml(t('modal.app'))}</label>
              <input class="input" id="cv-app" name="applied" type="number" min="0" max="100" value="${escapeHtml(app)}" />
            </div>
            <div>
              <label class="field-label" for="cv-ind">${escapeHtml(t('modal.ind'))}</label>
              <input class="input" id="cv-ind" name="industrial" type="number" min="0" max="100" value="${escapeHtml(ind)}" />
            </div>
          </div>

          <div class="form-grid-3">
            <div>
              <label class="field-label" for="cv-loc">${escapeHtml(t('modal.location'))}</label>
              <input class="input" id="cv-loc" name="location" value="${escapeHtml(v.location || '')}" placeholder="${escapeHtml(t('modal.locationPh'))}" />
            </div>
            <div>
              <label class="field-label" for="cv-url">${escapeHtml(t('modal.url'))}</label>
              <input class="input" id="cv-url" name="cfp_url" type="url" value="${escapeHtml(urlVal)}" placeholder="https://..." />
            </div>
            <div>
              <label class="field-label" for="cv-acc">${escapeHtml(t('modal.acceptanceRate'))}</label>
              <input class="input" id="cv-acc" name="acceptance_rate_pct" type="number" min="1" max="100" step="0.1" value="${escapeHtml(accVal)}" placeholder="${escapeHtml(t('modal.acceptanceRatePh'))}" />
            </div>
          </div>

          <div>
            <label class="field-label" for="cv-topics">${escapeHtml(t('modal.topics'))}</label>
            <input class="input" id="cv-topics" name="topics" value="${escapeHtml(topicsVal)}" placeholder="${escapeHtml(t('modal.topicsPh'))}" />
          </div>

          <div>
            <label class="field-label" for="cv-scope">${escapeHtml(t('modal.scope'))}</label>
            <textarea class="textarea" id="cv-scope" name="aims_scope" placeholder="${escapeHtml(t('modal.scopePh'))}">${escapeHtml(v.aims_scope || '')}</textarea>
          </div>

          <div style="display:flex; justify-content:flex-end; gap:8px; padding-top:6px;">
            <button type="button" class="btn" data-action="close-venue-modal">${escapeHtml(t('common.cancel'))}</button>
            <button type="submit" class="btn btn-primary">${escapeHtml(isEdit ? t('modal.updateBtn') : t('modal.saveBtn'))}</button>
          </div>
        </form>
      </div>
    </div>
  `;
}
