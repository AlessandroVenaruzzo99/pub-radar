export function renderVenueModal(isOpen) {
  if (!isOpen) return '';
  return `
    <div class="overlay-backdrop center" data-action="close-venue-modal">
      <div class="modal" role="dialog" aria-modal="true" aria-label="Aggiungi sede personalizzata" data-stop-propagation>
        <div class="drawer-header">
          <div>
            <h2 class="drawer-title" style="font-size:22px;">Aggiungi conferenza o journal</h2>
            <div class="row-sub">Salvata nel workspace locale/browser e subito inclusa nel Matcher e nell'export .ics.</div>
          </div>
          <button class="btn btn-sm btn-ghost" data-action="close-venue-modal">✕</button>
        </div>
        <form id="custom-venue-form" class="modal-body">
          <div class="form-grid-2">
            <div>
              <label class="field-label" for="cv-short">Nome breve *</label>
              <input class="input" id="cv-short" name="short_name" placeholder="es. RSS 2027 o ROBIO 2027" required />
            </div>
            <div>
              <label class="field-label" for="cv-type">Tipo *</label>
              <select class="select" id="cv-type" name="type">
                <option value="conference">Conferenza</option>
                <option value="journal">Journal</option>
              </select>
            </div>
          </div>

          <div>
            <label class="field-label" for="cv-name">Nome completo *</label>
            <input class="input" id="cv-name" name="name" placeholder="es. Robotics: Science and Systems 2027" required />
          </div>

          <div class="form-grid-2">
            <div>
              <label class="field-label" for="cv-cat">Categoria</label>
              <select class="select" id="cv-cat" name="category">
                <option value="conference">Conferenza</option>
                <option value="apc_waiver_indexed">Journal APC-Free a scadenza (Indicizzato)</option>
                <option value="apc_waiver_emerging">Journal Emergente con Waiver</option>
                <option value="diamond_oa">Diamond OA permanente</option>
                <option value="crui_subscription">CRUI-CARE / Subscription €0</option>
              </select>
            </div>
            <div>
              <label class="field-label" for="cv-deadline">Scadenza paper / waiver</label>
              <input class="input" id="cv-deadline" name="paper_deadline" type="date" />
            </div>
          </div>

          <div class="form-grid-3">
            <div>
              <label class="field-label" for="cv-tier">Tier prestigio</label>
              <select class="select" id="cv-tier" name="tier">
                <option value="1">Tier 1 (Flagship)</option>
                <option value="2" selected>Tier 2 (Solido)</option>
                <option value="3">Tier 3 (Fallback)</option>
              </select>
            </div>
            <div>
              <label class="field-label" for="cv-rank">Label ranking</label>
              <input class="input" id="cv-rank" name="community_label" placeholder="es. ICORE A / WoS Q1" />
            </div>
            <div>
              <label class="field-label" for="cv-cost">Costo / APC</label>
              <input class="input" id="cv-cost" name="current_cost_label" placeholder="es. APC USD 0 entro ..." />
            </div>
          </div>

          <div class="form-grid-3">
            <div>
              <label class="field-label" for="cv-theo">Teorico (0–100)</label>
              <input class="input" id="cv-theo" name="theoretical" type="number" min="0" max="100" value="50" />
            </div>
            <div>
              <label class="field-label" for="cv-app">Applicativo (0–100)</label>
              <input class="input" id="cv-app" name="applied" type="number" min="0" max="100" value="80" />
            </div>
            <div>
              <label class="field-label" for="cv-ind">Industriale (0–100)</label>
              <input class="input" id="cv-ind" name="industrial" type="number" min="0" max="100" value="50" />
            </div>
          </div>

          <div class="form-grid-2">
            <div>
              <label class="field-label" for="cv-loc">Luogo (se conferenza)</label>
              <input class="input" id="cv-loc" name="location" placeholder="es. Sydney, Australia" />
            </div>
            <div>
              <label class="field-label" for="cv-url">URL CFP / Aims &amp; Scope</label>
              <input class="input" id="cv-url" name="cfp_url" type="url" placeholder="https://..." />
            </div>
          </div>

          <div>
            <label class="field-label" for="cv-topics">Topic tags (separati da virgola)</label>
            <input class="input" id="cv-topics" name="topics" placeholder="manipulation, robot-learning, control" />
          </div>

          <div>
            <label class="field-label" for="cv-scope">Aims &amp; Scope / descrizione CFP</label>
            <textarea class="textarea" id="cv-scope" name="aims_scope" placeholder="Incolla la descrizione ufficiale della rivista o call for papers: il Matcher la userà per calcolare il fit."></textarea>
          </div>

          <div style="display:flex; justify-content:flex-end; gap:8px; padding-top:6px;">
            <button type="button" class="btn" data-action="close-venue-modal">Annulla</button>
            <button type="submit" class="btn btn-primary">Salva sede</button>
          </div>
        </form>
      </div>
    </div>
  `;
}
