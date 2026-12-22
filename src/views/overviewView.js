import {
  categoryShortLabel,
  computeMilestones,
  escapeHtml,
  formatItDate,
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
    ? new Date(verification.generated_at).toLocaleDateString('it-IT', { day: '2-digit', month: 'short', year: 'numeric' })
    : 'N/D';

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">Panoramica PubRadar</h1>
        <p class="page-subtitle">
          Controllo centrale delle scadenze verificate, dei trigger <strong>&ldquo;quando iniziare a lavorare&rdquo;</strong> (T−${leadWeeks} sett.) e della strategia prestige-first dei tuoi paper.
        </p>
      </div>
      <div class="header-actions">
        <button class="btn" data-action="export-all-ics">Esporta .ics attivi</button>
        <button class="btn btn-primary" data-action="goto-view" data-view="matcher">Avvia Smart Matcher</button>
      </div>
    </div>

    <div class="kpi-strip">
      <div class="kpi-card">
        <div class="kpi-label">Sedi attive nel radar</div>
        <div class="kpi-value">${activeVenues.length}</div>
        <div class="kpi-meta">${activeConfs} conferenze · ${freeJournals} journal free / CRUI</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Scadenze ≤ 30 giorni</div>
        <div class="kpi-value ${urgentCount > 0 ? 'urgent' : ''}">${urgentCount}</div>
        <div class="kpi-meta">Richiedono freeze o invio imminente</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Paper monitorati</div>
        <div class="kpi-value accent">${papers.length}</div>
        <div class="kpi-meta">${archivedIds.size} sedi archiviate / escluse</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Verifica settimanale</div>
        <div class="kpi-value" style="font-size:20px; padding-top:6px;">${escapeHtml(lastVerDate)}</div>
        <div class="kpi-meta">${summary.urgent || 0} urgenti · ${summary.changed || 0} variati</div>
      </div>
    </div>

    <div class="two-col">
      <section class="panel">
        <div class="panel-header">
          <h2 class="panel-title">Prossimi trigger di inizio lavoro</h2>
          <button class="btn btn-sm btn-ghost" data-action="goto-view" data-view="venues">Tutte le sedi →</button>
        </div>
        <div class="data-table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Sede</th>
                <th>Scadenza</th>
                <th>Avvio (T−${leadWeeks}w)</th>
                <th style="text-align:right;">Stato</th>
              </tr>
            </thead>
            <tbody>
              ${startNowTriggers.length === 0 ? `
                <tr><td colspan="4" style="text-align:center; color:var(--ink-muted); padding:24px;">Nessuna scadenza fissa nei prossimi 120 giorni.</td></tr>
              ` : startNowTriggers.map(({ v, ms }) => `
                <tr>
                  <td>
                    <button class="venue-link-btn" data-action="open-venue" data-venue-id="${escapeHtml(v.id)}">${escapeHtml(v.short_name)}</button>
                    <div class="row-sub">${escapeHtml(categoryShortLabel(v.category))} · ${escapeHtml(v.rankings?.community_label || '')}</div>
                  </td>
                  <td class="mono" style="white-space:nowrap;">
                    ${escapeHtml(formatItDate(ms.paper_deadline))}
                    <div class="row-sub">${ms.days_remaining} gg</div>
                  </td>
                  <td class="mono" style="white-space:nowrap;">
                    ${ms.start_now ? '<strong style="color:var(--crimson);">ORA</strong>' : escapeHtml(formatItDate(ms.start_by))}
                  </td>
                  <td style="text-align:right; white-space:nowrap;">
                    <span class="${statusBadgeClass(ms.urgency_key)}">${escapeHtml(ms.urgency_label)}</span>
                    <div style="margin-top:4px;">
                      <button class="btn btn-sm btn-ghost" style="height:24px; padding:0 6px; font-size:11.5px; color:var(--ink-muted);" data-action="archive-venue" data-venue-id="${escapeHtml(v.id)}" title="Archivia">Archivia</button>
                    </div>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </section>

      <div class="stack">
        <section class="panel">
          <div class="panel-header">
            <h2 class="panel-title">Paper attivi &amp; Cascade</h2>
            <button class="btn btn-sm btn-ghost" data-action="goto-view" data-view="papers">Gestisci →</button>
          </div>
          <div class="row-list">
            ${papers.length === 0 ? `
              <div class="empty-state">
                <h3>Nessun paper salvato</h3>
                <p>Aggiungi il tuo primo lavoro dalla vista Paper oppure salva una cascade dallo Smart Matcher.</p>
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
                      Target attivo: <strong>${escapeHtml(targetVenue ? targetVenue.short_name : (activeTier?.venue_id || 'Da assegnare'))}</strong>
                      ${targetMs?.has_fixed_deadline ? ` · <span class="mono">${escapeHtml(formatItDate(targetMs.paper_deadline))}</span>` : ''}
                    </div>
                    <div class="row-sub" style="margin-top:2px;">
                      Scala: ${(p.cascade || []).map((c) => escapeHtml(venueMap.get(c.venue_id)?.short_name || c.venue_id)).join(' → ') || '—'}
                    </div>
                  </div>
                  <button class="btn btn-sm" data-action="match-for-paper" data-paper-id="${escapeHtml(p.id)}">Match</button>
                </div>
              `;
            }).join('')}
          </div>
        </section>

        <section class="panel">
          <div class="panel-header">
            <h2 class="panel-title">Anti-Trappola &amp; Qualità Dati</h2>
          </div>
          <div class="panel-body" style="font-size:13px; color:var(--ink-secondary); display:flex; flex-direction:column; gap:10px;">
            <p style="margin:0;">
              Le riviste con waiver scaduto o tariffe in conflitto sono isolate nella categoria <strong>Anti-Trappola</strong> ed escluse di default dallo Smart Matcher e dai promemoria.
            </p>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              <button class="btn btn-sm" data-action="goto-view" data-view="venues" data-category="anti_trap">Vedi voci Anti-Trappola</button>
              <button class="btn btn-sm" data-action="goto-view" data-view="sync">Report verifica / MCP</button>
            </div>
          </div>
        </section>
      </div>
    </div>
  `;
}
