import { computeMilestones, escapeHtml, formatItDate } from '../engine/timeline.js';

const PAPER_CHECK_LABELS = [
  { key: 'freeze_experiments', label: 'Freeze esperimenti, tabelle e codice' },
  { key: 'draft_overleaf', label: 'Prima bozza completa su Overleaf' },
  { key: 'coauthor_review', label: 'Revisione interna co-autori' },
  { key: 'ip_nda_clearance', label: 'Clearance IP / NDA / data privacy' },
  { key: 'early_upload', label: 'Upload anticipato sul portale ufficiale' },
];

export function renderPapersView(ctx) {
  const { venues, workspace, paperFormOpen, leadWeeks } = ctx;
  const papers = workspace.papers || [];
  const venueMap = new Map(venues.map((v) => [v.id, v]));

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">Paper &amp; Strategia a Cascata</h1>
        <p class="page-subtitle">
          Gestisci ogni manoscritto con scala <strong>Prestige-First</strong> (Tier 1 → Tier 2 → Tier 3), registro esiti, checklist operativa e valutazioni AI sincronizzate da Antigravity o MCP.
        </p>
      </div>
      <div class="header-actions">
        <button class="btn btn-primary" data-action="toggle-paper-form">${paperFormOpen ? 'Chiudi modulo' : '+ Nuovo Paper'}</button>
      </div>
    </div>

    ${paperFormOpen ? `
      <section class="panel" style="margin-bottom:20px;">
        <div class="panel-header">
          <h2 class="panel-title">Aggiungi nuovo paper</h2>
        </div>
        <form id="new-paper-form" class="panel-body stack">
          <div class="form-grid-2">
            <div>
              <label class="field-label" for="np-title">Titolo provvisorio *</label>
              <input class="input" id="np-title" name="title" placeholder="es. Adaptive Impedance Control for Precision Insertion" required />
            </div>
            <div>
              <label class="field-label" for="np-stage">Stato avanzamento</label>
              <select class="select" id="np-stage" name="stage">
                <option value="idea">Idea / scoping</option>
                <option value="experiments" selected>Esperimenti in corso</option>
                <option value="drafting">Scrittura bozza</option>
                <option value="manuscript">Manoscritto quasi pronto</option>
                <option value="submitted">Sottomesso</option>
                <option value="revision">In revisione</option>
              </select>
            </div>
          </div>
          <div>
            <label class="field-label" for="np-abstract">Abstract / sintesi contributo</label>
            <textarea class="textarea" id="np-abstract" name="abstract" placeholder="Descrivi metodo, esperimenti e novità per lo Smart Matcher..."></textarea>
          </div>
          <div class="form-grid-2">
            <div>
              <label class="field-label" for="np-topics">Topic tags (separati da virgola)</label>
              <input class="input" id="np-topics" name="topics" placeholder="manipulation, rl-il, industrial-robotics" />
            </div>
            <div>
              <label class="field-label" for="np-weeks">Pronto tra (settimane)</label>
              <input class="input mono" id="np-weeks" name="ready_in_weeks" type="number" min="0" max="52" value="8" />
            </div>
          </div>
          <div class="form-grid-3">
            <div>
              <label class="field-label" for="np-theo">Teorico (0–100)</label>
              <input class="input mono" id="np-theo" name="theoretical" type="number" min="0" max="100" value="50" />
            </div>
            <div>
              <label class="field-label" for="np-app">Applicativo (0–100)</label>
              <input class="input mono" id="np-app" name="applied" type="number" min="0" max="100" value="85" />
            </div>
            <div>
              <label class="field-label" for="np-ind">Industriale (0–100)</label>
              <input class="input mono" id="np-ind" name="industrial" type="number" min="0" max="100" value="60" />
            </div>
          </div>
          <div style="display:flex; justify-content:flex-end; gap:8px;">
            <button type="button" class="btn" data-action="toggle-paper-form">Annulla</button>
            <button type="submit" class="btn btn-primary">Crea Paper</button>
          </div>
        </form>
      </section>
    ` : ''}

    <div class="stack">
      ${papers.length === 0 ? `
        <section class="panel">
          <div class="empty-state">
            <h3>Ancora nessun paper</h3>
            <p>Crea un paper oppure importa un workspace JSON dalla vista Verifica &amp; MCP.</p>
          </div>
        </section>
      ` : papers.map((p) => {
        const cascade = p.cascade || [];
        const hasActiveTier = cascade.some((c) => c.status === 'active');
        const history = p.history || [];
        const ai = p.ai_evaluation;
        const checklist = p.checklist || {};
        return `
          <section class="panel">
            <div class="panel-header">
              <div style="min-width:0;">
                <h2 class="panel-title" style="font-size:20px;">${escapeHtml(p.title)}</h2>
                <div class="row-sub" style="margin-top:4px;">
                  Stato: <strong>${escapeHtml(p.stage || 'drafting')}</strong>
                  · Pronto tra <span class="mono">${p.ready_in_weeks ?? 8}</span> sett.
                  · Orientamento T/A/I: <span class="mono">${p.orientation?.theoretical ?? 50}/${p.orientation?.applied ?? 50}/${p.orientation?.industrial ?? 50}</span>
                </div>
              </div>
              <div style="display:flex; gap:6px; flex-wrap:wrap;">
                <button class="btn btn-sm" data-action="match-for-paper" data-paper-id="${escapeHtml(p.id)}">Ricalcola Match</button>
                ${hasActiveTier ? `<button class="btn btn-sm btn-danger" data-action="escalate-paper" data-paper-id="${escapeHtml(p.id)}">Rifiutato? Scala Tier</button>` : ''}
                <button class="btn btn-sm btn-ghost" data-action="delete-paper" data-paper-id="${escapeHtml(p.id)}">Elimina</button>
              </div>
            </div>

            <div class="panel-body stack">
              ${p.abstract ? `<p style="margin:0; font-size:13px; color:var(--ink-secondary);">${escapeHtml(p.abstract)}</p>` : ''}

              <div>
                <div class="field-label">Cascade Ladder (Prestige-First)</div>
                ${cascade.length === 0 ? `
                  <div class="row-sub">Nessuna cascade assegnata. Usa <strong>Ricalcola Match</strong> per generare e salvare la scala consigliata.</div>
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
                            <span class="cascade-role">Tier ${step.tier}</span>
                            <span class="badge badge-mono">${escapeHtml(step.status)}</span>
                          </div>
                          <button class="venue-link-btn cascade-name" data-action="open-venue" data-venue-id="${escapeHtml(step.venue_id)}">${escapeHtml(v ? v.short_name : step.venue_id)}</button>
                          ${v ? `<div class="row-sub">${escapeHtml(v.rankings?.community_label || '')}</div>` : ''}
                          ${ms?.has_fixed_deadline ? `<div class="row-sub mono">Scad: ${escapeHtml(formatItDate(ms.paper_deadline))}</div>` : '<div class="row-sub">Rolling / aperta</div>'}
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
                    <strong style="color:var(--navy); font-size:12.5px;">Valutazione AI (Antigravity / MCP)</strong>
                    <span class="row-sub mono">${escapeHtml(ai.source || 'ai')} · ${escapeHtml(ai.updated_at || '')}</span>
                  </div>
                  <div class="ai-scores">
                    <span>Novelty: <strong>${ai.novelty_score}/100</strong></span>
                    <span>Metodologia: <strong>${ai.methodological_score}/100</strong></span>
                    <span>Esperimenti: <strong>${ai.experimental_score}/100</strong></span>
                  </div>
                  <div style="font-size:13px; color:var(--ink);">${escapeHtml(ai.summary)}</div>
                  ${ai.recommended_cascade?.length ? `
                    <div class="row-sub" style="margin-top:6px;">
                      Scala suggerita: <strong>${ai.recommended_cascade.map((id) => escapeHtml(venueMap.get(id)?.short_name || id)).join(' → ')}</strong>
                    </div>
                  ` : ''}
                </div>
              ` : `
                <div class="notice">
                  <div>
                    <strong>Valutazione AI non ancora eseguita:</strong> carica il PDF/LaTeX o collega il repository nella chat Antigravity (o via server MCP) e chiedi di valutare novelty, rigore e cascade.
                  </div>
                </div>
              `}

              <div class="form-grid-2" style="gap:20px;">
                <div>
                  <div class="field-label">Checklist pubblicazione</div>
                  <div>
                    ${PAPER_CHECK_LABELS.map((item) => {
                      const done = Boolean(checklist[item.key]);
                      return `
                        <label class="check-item ${done ? 'done' : ''}">
                          <input type="checkbox" data-action="toggle-paper-check" data-paper-id="${escapeHtml(p.id)}" data-key="${item.key}" ${done ? 'checked' : ''} />
                          <span>${escapeHtml(item.label)}</span>
                        </label>
                      `;
                    }).join('')}
                  </div>
                </div>

                <div>
                  <div class="field-label">Storico esiti sottomissione</div>
                  ${history.length === 0 ? `
                    <div class="row-sub">Nessun esito registrato finora. Quando una sede rifiuta un lavoro, premi <strong>Rifiutato? Scala Tier</strong> per tracciare la cronologia e promuovere automaticamente il Tier successivo.</div>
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
