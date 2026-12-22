import { t } from '../i18n/index.js';
import { escapeHtml } from '../engine/timeline.js';

export function renderVenueModal(isOpen) {
  if (!isOpen) return '';
  return `
    <div class="overlay-backdrop center" data-action="close-venue-modal">
      <div class="modal" role="dialog" aria-modal="true" aria-label="${escapeHtml(t('modal.ariaLabel'))}" data-stop-propagation>
        <div class="drawer-header">
          <div>
            <h2 class="drawer-title" style="font-size:22px;">${escapeHtml(t('modal.title'))}</h2>
            <div class="row-sub">${escapeHtml(t('modal.subtitle'))}</div>
          </div>
          <button class="btn btn-sm btn-ghost" data-action="close-venue-modal" aria-label="${escapeHtml(t('common.close'))}">✕</button>
        </div>
        <form id="custom-venue-form" class="modal-body">
          <div class="form-grid-2">
            <div>
              <label class="field-label" for="cv-short">${escapeHtml(t('modal.shortName'))}</label>
              <input class="input" id="cv-short" name="short_name" placeholder="${escapeHtml(t('modal.shortNamePh'))}" required />
            </div>
            <div>
              <label class="field-label" for="cv-type">${escapeHtml(t('modal.type'))}</label>
              <select class="select" id="cv-type" name="type">
                <option value="conference">${escapeHtml(t('modal.typeConf'))}</option>
                <option value="journal">${escapeHtml(t('modal.typeJournal'))}</option>
              </select>
            </div>
          </div>

          <div>
            <label class="field-label" for="cv-name">${escapeHtml(t('modal.fullName'))}</label>
            <input class="input" id="cv-name" name="name" placeholder="${escapeHtml(t('modal.fullNamePh'))}" required />
          </div>

          <div class="form-grid-2">
            <div>
              <label class="field-label" for="cv-cat">${escapeHtml(t('modal.category'))}</label>
              <select class="select" id="cv-cat" name="category">
                <option value="conference">${escapeHtml(t('modal.catConf'))}</option>
                <option value="apc_waiver_indexed">${escapeHtml(t('modal.catWaiverIdx'))}</option>
                <option value="apc_waiver_emerging">${escapeHtml(t('modal.catWaiverEmg'))}</option>
                <option value="diamond_oa">${escapeHtml(t('modal.catDiamond'))}</option>
                <option value="crui_subscription">${escapeHtml(t('modal.catTransform'))}</option>
              </select>
            </div>
            <div>
              <label class="field-label" for="cv-deadline">${escapeHtml(t('modal.deadline'))}</label>
              <input class="input" id="cv-deadline" name="paper_deadline" type="date" />
            </div>
          </div>

          <div class="form-grid-3">
            <div>
              <label class="field-label" for="cv-tier">${escapeHtml(t('modal.tier'))}</label>
              <select class="select" id="cv-tier" name="tier">
                <option value="1">${escapeHtml(t('modal.tier1'))}</option>
                <option value="2" selected>${escapeHtml(t('modal.tier2'))}</option>
                <option value="3">${escapeHtml(t('modal.tier3'))}</option>
              </select>
            </div>
            <div>
              <label class="field-label" for="cv-rank">${escapeHtml(t('modal.rankLabel'))}</label>
              <input class="input" id="cv-rank" name="community_label" placeholder="${escapeHtml(t('modal.rankPh'))}" />
            </div>
            <div>
              <label class="field-label" for="cv-cost">${escapeHtml(t('modal.costLabel'))}</label>
              <input class="input" id="cv-cost" name="current_cost_label" placeholder="${escapeHtml(t('modal.costPh'))}" />
            </div>
          </div>

          <div class="form-grid-3">
            <div>
              <label class="field-label" for="cv-theo">${escapeHtml(t('modal.theo'))}</label>
              <input class="input" id="cv-theo" name="theoretical" type="number" min="0" max="100" value="50" />
            </div>
            <div>
              <label class="field-label" for="cv-app">${escapeHtml(t('modal.app'))}</label>
              <input class="input" id="cv-app" name="applied" type="number" min="0" max="100" value="80" />
            </div>
            <div>
              <label class="field-label" for="cv-ind">${escapeHtml(t('modal.ind'))}</label>
              <input class="input" id="cv-ind" name="industrial" type="number" min="0" max="100" value="50" />
            </div>
          </div>

          <div class="form-grid-3">
            <div>
              <label class="field-label" for="cv-loc">${escapeHtml(t('modal.location'))}</label>
              <input class="input" id="cv-loc" name="location" placeholder="${escapeHtml(t('modal.locationPh'))}" />
            </div>
            <div>
              <label class="field-label" for="cv-url">${escapeHtml(t('modal.url'))}</label>
              <input class="input" id="cv-url" name="cfp_url" type="url" placeholder="https://..." />
            </div>
            <div>
              <label class="field-label" for="cv-acc">${escapeHtml(t('modal.acceptanceRate'))}</label>
              <input class="input" id="cv-acc" name="acceptance_rate_pct" type="number" min="1" max="100" step="0.1" placeholder="${escapeHtml(t('modal.acceptanceRatePh'))}" />
            </div>
          </div>

          <div>
            <label class="field-label" for="cv-topics">${escapeHtml(t('modal.topics'))}</label>
            <input class="input" id="cv-topics" name="topics" placeholder="${escapeHtml(t('modal.topicsPh'))}" />
          </div>

          <div>
            <label class="field-label" for="cv-scope">${escapeHtml(t('modal.scope'))}</label>
            <textarea class="textarea" id="cv-scope" name="aims_scope" placeholder="${escapeHtml(t('modal.scopePh'))}"></textarea>
          </div>

          <div style="display:flex; justify-content:flex-end; gap:8px; padding-top:6px;">
            <button type="button" class="btn" data-action="close-venue-modal">${escapeHtml(t('common.cancel'))}</button>
            <button type="submit" class="btn btn-primary">${escapeHtml(t('modal.saveBtn'))}</button>
          </div>
        </form>
      </div>
    </div>
  `;
}
