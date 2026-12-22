import {
  ORIENTATION_PRESETS,
  TOPIC_PRESETS,
  highlightExcerpt,
  matchVenues,
} from '../engine/matcher.js';
import {
  categoryShortLabel,
  escapeHtml,
  formatItDate,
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

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">Smart Matcher &amp; Strategia a Cascata</h1>
        <p class="page-subtitle">
          Inserisci topic o abstract e regola il peso <strong>Teorico / Applicativo / Industriale</strong>. Il motore confronta le descrizioni ufficiali <em>Aims &amp; Scope / CFP</em> e costruisce la scala prestige-first.
        </p>
      </div>
      <div class="header-actions">
        <button class="btn" data-action="reset-matcher">Azzera filtri</button>
      </div>
    </div>

    <section class="panel" style="margin-bottom:20px;">
      <div class="panel-body stack">
        <div>
          <label class="field-label" for="matcher-query">Topic, parole chiave o abstract (IT o EN)</label>
          <textarea
            class="textarea"
            id="matcher-query"
            data-input="matcher-query"
            placeholder="Es. bio-inspired cerebellar impedance control for contact-rich industrial peg-in-hole assembly without demonstrations..."
          >${escapeHtml(matcherState.query)}</textarea>
        </div>

        <div>
          <div class="field-label">Topic rapidi</div>
          <div class="chip-row">
            ${TOPIC_PRESETS.map((tp) => {
              const active = matcherState.selectedTopics.includes(tp.id);
              return `<button type="button" class="chip ${active ? 'active' : ''}" data-action="toggle-topic-chip" data-topic="${escapeHtml(tp.id)}">${escapeHtml(tp.label)}</button>`;
            }).join('')}
          </div>
        </div>

        <div>
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
            <span class="field-label" style="margin:0;">Natura del contributo (0–100)</span>
            <div class="chip-row">
              ${ORIENTATION_PRESETS.map((pr) => `
                <button type="button" class="chip" data-action="apply-orient-preset" data-theo="${pr.theoretical}" data-app="${pr.applied}" data-ind="${pr.industrial}">
                  ${escapeHtml(pr.label)}
                </button>
              `).join('')}
            </div>
          </div>
          <div class="sliders-grid">
            <div>
              <div class="slider-head">
                <span>Teorico / Metodologico</span>
                <span class="slider-val" id="val-theo">${matcherState.theoretical}</span>
              </div>
              <input type="range" class="editorial-range" min="0" max="100" value="${matcherState.theoretical}" data-range="theoretical" aria-label="Peso teorico" />
            </div>
            <div>
              <div class="slider-head">
                <span>Applicativo / Sperimentale</span>
                <span class="slider-val" id="val-app">${matcherState.applied}</span>
              </div>
              <input type="range" class="editorial-range" min="0" max="100" value="${matcherState.applied}" data-range="applied" aria-label="Peso applicativo" />
            </div>
            <div>
              <div class="slider-head">
                <span>Industriale / Fabbrica</span>
                <span class="slider-val" id="val-ind">${matcherState.industrial}</span>
              </div>
              <input type="range" class="editorial-range" min="0" max="100" value="${matcherState.industrial}" data-range="industrial" aria-label="Peso industriale" />
            </div>
          </div>
        </div>

        <div class="controls-grid">
          <div>
            <label class="field-label" for="m-type">Tipo sede</label>
            <select class="select" id="m-type" data-change="matcher-venueType">
              <option value="all" ${matcherState.venueType === 'all' ? 'selected' : ''}>Conferenze + Journal</option>
              <option value="conference" ${matcherState.venueType === 'conference' ? 'selected' : ''}>Solo Conferenze</option>
              <option value="journal" ${matcherState.venueType === 'journal' ? 'selected' : ''}>Solo Journal</option>
            </select>
          </div>
          <div>
            <label class="field-label" for="m-budget">Budget / APC</label>
            <select class="select" id="m-budget" data-change="matcher-budgetMode">
              <option value="all" ${matcherState.budgetMode === 'all' ? 'selected' : ''}>Tutte le sedi</option>
              <option value="free_only" ${matcherState.budgetMode === 'free_only' ? 'selected' : ''}>Solo APC-Free / CRUI / Conf.</option>
            </select>
          </div>
          <div>
            <label class="field-label" for="m-idx">Indicizzazione minima</label>
            <select class="select" id="m-idx" data-change="matcher-requireIndexed">
              <option value="any" ${matcherState.requireIndexed === 'any' ? 'selected' : ''}>Qualsiasi</option>
              <option value="scopus" ${matcherState.requireIndexed === 'scopus' ? 'selected' : ''}>Solo Scopus</option>
              <option value="wos" ${matcherState.requireIndexed === 'wos' ? 'selected' : ''}>Solo Web of Science</option>
            </select>
          </div>
          <div>
            <label class="field-label" for="m-weeks">Paper pronto tra (settimane)</label>
            <input class="input mono" id="m-weeks" type="number" min="0" max="52" value="${matcherState.readyInWeeks}" data-change="matcher-readyInWeeks" />
          </div>
        </div>
      </div>
    </section>

    <section class="panel" style="margin-bottom:20px;">
      <div class="panel-header">
        <div>
          <h2 class="panel-title">Cascade Strategy Consigliata (Prestige-First)</h2>
          <div class="row-sub">Sottometti prima alla sede più prestigiosa compatibile; scala al tier successivo solo in caso di rifiuto.</div>
        </div>
        ${papers.length > 0 && result.cascade.length > 0 ? `
          <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
            <select class="select" id="save-cascade-paper" style="width:auto; min-width:210px; height:32px; padding:0 10px;">
              ${papers.map((p) => `<option value="${escapeHtml(p.id)}" ${matcherState.targetPaperId === p.id ? 'selected' : ''}>${escapeHtml(p.title.slice(0, 44))}${p.title.length > 44 ? '…' : ''}</option>`).join('')}
            </select>
            <button class="btn btn-sm btn-primary" data-action="save-cascade-to-paper" data-venue-ids="${escapeHtml(result.cascade.map((c) => c.venue_id).join(','))}">
              Salva Cascade sul Paper
            </button>
          </div>
        ` : ''}
      </div>
      <div class="panel-body">
        ${result.cascade.length === 0 ? `
          <div class="row-sub">Nessuna sede compatibile con i filtri correnti.</div>
        ` : `
          <div class="cascade-strip">
            ${result.cascade.map((step, i) => `
              <div class="cascade-step ${i === 0 ? 'is-active' : ''}">
                <div class="cascade-role">${escapeHtml(step.role)}</div>
                <button class="venue-link-btn cascade-name" data-action="open-venue" data-venue-id="${escapeHtml(step.venue_id)}">${escapeHtml(step.short_name)}</button>
                <div class="row-sub">${escapeHtml(step.community_label || '')}</div>
                <div class="row-sub mono">Fit ${step.score} · Acc. ${escapeHtml(step.acceptance.band)}</div>
                <div class="row-sub">${escapeHtml(step.cost_label)}</div>
                <div class="row-sub mono">${step.paper_deadline ? `Scad: ${escapeHtml(formatItDate(step.paper_deadline))}` : 'Rolling / aperta'}</div>
              </div>
            `).join('')}
          </div>
        `}
      </div>
    </section>

    <section class="panel">
      <div class="panel-header">
        <h2 class="panel-title">Risultati ordinati per fit (${result.total_candidates} sedi valutate)</h2>
        <span class="row-sub">Pesi: 38% Scope BM25 · 27% Orientamento T/A/I · 20% Prestigio · 15% Fattibilità</span>
      </div>
      <div>
        ${result.results.length === 0 ? `
          <div class="empty-state">
            <h3>Nessun risultato</h3>
            <p>Allarga i filtri di indicizzazione o budget per visualizzare più conferenze e journal.</p>
          </div>
        ` : result.results.map((item) => {
          const v = item.venue;
          const ms = item.milestones;
          const accBadge = item.acceptance.level === 'low' ? 'badge badge-warn' : 'badge badge-accent';
          return `
            <article class="match-row">
              <div class="match-top">
                <div style="min-width:0; flex:1;">
                  <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center; margin-bottom:4px;">
                    <button class="venue-link-btn" style="font-size:16px;" data-action="open-venue" data-venue-id="${escapeHtml(v.id)}">${escapeHtml(v.short_name)}</button>
                    <span class="badge badge-mono">${escapeHtml(categoryShortLabel(v.category))}</span>
                    <span class="${accBadge}">Acc. ${escapeHtml(item.acceptance.band)}</span>
                    <span class="${statusBadgeClass(ms.urgency_key)}">${escapeHtml(ms.urgency_label)}</span>
                  </div>
                  <div class="row-sub" style="font-size:13px; color:var(--ink-secondary);">${escapeHtml(v.name)}</div>
                  <div class="row-sub" style="margin-top:4px;">
                    <span class="mono">${escapeHtml(v.rankings?.community_label || '')}</span>
                    · ${escapeHtml(v.apc?.current_cost_label || '')}
                    ${ms.has_fixed_deadline ? ` · Scad. <strong class="mono">${escapeHtml(formatItDate(ms.paper_deadline))}</strong> (avvio <span class="mono">${escapeHtml(formatItDate(ms.start_by))}</span>)` : ' · Rolling'}
                  </div>
                </div>
                <div class="match-score-box">
                  <div class="match-score-num">${item.score.toFixed(1)}</div>
                  <div class="match-score-label">Fit globale</div>
                </div>
              </div>

              <div class="breakdown-bars">
                <div>
                  <div class="bar-meta"><span>Scope / CFP</span><span class="mono">${item.breakdown.scope}</span></div>
                  <div class="bar-track"><div class="bar-fill" style="width:${item.breakdown.scope}%"></div></div>
                </div>
                <div>
                  <div class="bar-meta"><span>Orient. T/A/I</span><span class="mono">${item.breakdown.orientation}</span></div>
                  <div class="bar-track"><div class="bar-fill orient" style="width:${item.breakdown.orientation}%"></div></div>
                </div>
                <div>
                  <div class="bar-meta"><span>Prestigio</span><span class="mono">${item.breakdown.prestige}</span></div>
                  <div class="bar-track"><div class="bar-fill prestige" style="width:${item.breakdown.prestige}%"></div></div>
                </div>
                <div>
                  <div class="bar-meta"><span>Fattibilità</span><span class="mono">${item.breakdown.feasibility}</span></div>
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
                  ${item.matched_terms.slice(0, 6).map((t) => `<span class="badge badge-mono" style="font-size:10.5px;">${escapeHtml(t)}</span>`).join('')}
                </div>
                <div style="display:flex; gap:6px;">
                  <button class="btn btn-sm" data-action="open-venue" data-venue-id="${escapeHtml(v.id)}">Scheda &amp; link</button>
                  <button class="btn btn-sm btn-ghost" data-action="archive-venue" data-venue-id="${escapeHtml(v.id)}">Archivia</button>
                </div>
              </div>
            </article>
          `;
        }).join('')}
      </div>
    </section>
  `;
}
