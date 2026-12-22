import {
  categoryShortLabel,
  computeMilestones,
  escapeHtml,
  formatItDate,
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
    { label: 'Homepage ufficiale', url: links.homepage },
    { label: 'CFP / Aims & Scope', url: links.cfp_or_scope },
    { label: 'Guida Autori / Policy APC', url: links.guidelines_or_apc },
    { label: 'Indexing / Ranking', url: links.indexing },
  ].filter((l) => l.url);

  return `
    <div class="overlay-backdrop" data-action="close-drawer">
      <aside class="drawer" role="dialog" aria-modal="true" aria-label="${escapeHtml(venue.short_name)}" data-stop-propagation>
        <div class="drawer-header">
          <div>
            <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:8px;">
              <span class="badge badge-mono">${escapeHtml(categoryShortLabel(venue.category))}</span>
              <span class="${statusBadgeClass(ver.status)}">${escapeHtml(ver.status || 'ok')}</span>
              ${isArchived ? '<span class="badge badge-warn">Archiviata</span>' : ''}
              ${venue.custom ? '<span class="badge badge-navy">Custom</span>' : ''}
            </div>
            <h2 class="drawer-title">${escapeHtml(venue.short_name)}</h2>
            <div class="row-sub" style="font-size:13px; margin-top:4px;">${escapeHtml(venue.name)}</div>
          </div>
          <button class="btn btn-sm btn-ghost" data-action="close-drawer" aria-label="Chiudi">✕</button>
        </div>

        <div class="drawer-body">
          ${ver.warning ? `<div class="notice warn"><div><strong>Avviso verifica:</strong> ${escapeHtml(ver.warning)}</div></div>` : ''}

          <div class="kv-grid">
            <div>
              <div class="kv-k">Editore / Ente</div>
              <div class="kv-v">${escapeHtml(venue.publisher || '—')}</div>
            </div>
            <div>
              <div class="kv-k">Ranking & Indicizzazione</div>
              <div class="kv-v mono" style="font-size:12px;">${escapeHtml(rank.community_label || '—')}</div>
            </div>
            <div>
              <div class="kv-k">Scadenza Paper / Waiver</div>
              <div class="kv-v mono">${ms.has_fixed_deadline ? escapeHtml(formatItDate(ms.paper_deadline)) : 'Rolling'} ${ms.is_tbd ? '(stima)' : ''}</div>
            </div>
            <div>
              <div class="kv-k">Inizio lavori consigliato</div>
              <div class="kv-v mono">${ms.start_by ? escapeHtml(formatItDate(ms.start_by)) : 'Sempre aperta'}</div>
            </div>
            <div>
              <div class="kv-k">Costo / Modello APC</div>
              <div class="kv-v">${escapeHtml(apc.current_cost_label || '—')}</div>
            </div>
            <div>
              <div class="kv-k">Scopus / WoS / DOAJ</div>
              <div class="kv-v">${rank.indexed_scopus ? 'Scopus' : 'No Scopus'} · ${rank.indexed_wos ? 'WoS' : 'No WoS'} · ${rank.indexed_doaj ? 'DOAJ' : 'No DOAJ'}</div>
            </div>
            ${venue.location ? `
            <div>
              <div class="kv-k">Luogo</div>
              <div class="kv-v">${escapeHtml(venue.location)}</div>
            </div>
            <div>
              <div class="kv-k">Date evento</div>
              <div class="kv-v">${escapeHtml(venue.event_dates || '—')}</div>
            </div>` : ''}
            <div>
              <div class="kv-k">Profilo sede (T / A / I)</div>
              <div class="kv-v mono">${venue.orientation?.theoretical ?? 50} / ${venue.orientation?.applied ?? 50} / ${venue.orientation?.industrial ?? 50}</div>
            </div>
            <div>
              <div class="kv-k">Ultima verifica</div>
              <div class="kv-v mono">${escapeHtml(ver.last_verified || '—')}</div>
            </div>
          </div>

          ${venue.deadlines?.deadline_note ? `
          <section>
            <div class="field-label">Note scadenza</div>
            <div style="font-size:13px; color:var(--ink-secondary);">${escapeHtml(venue.deadlines.deadline_note)}</div>
          </section>` : ''}

          <section>
            <div class="field-label">Descrizione ufficiale / Aims &amp; Scope</div>
            <div class="scope-excerpt" style="margin-top:0;">${escapeHtml(venue.aims_scope || 'Nessuna descrizione inserita.')}</div>
            <div class="chip-row" style="margin-top:10px;">
              ${(venue.topics || []).map((t) => `<span class="badge badge-mono">${escapeHtml(t)}</span>`).join('')}
            </div>
          </section>

          <section>
            <div class="field-label">Link ufficiali verificati</div>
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
            <div class="field-label">Timeline operativa inversa (T−${leadWeeks} sett.)</div>
            <div>
              ${ms.steps.map((s) => `
                <div style="display:flex; justify-content:space-between; gap:10px; padding:7px 0; border-bottom:1px solid var(--bg-subtle); font-size:12.5px;">
                  <span>${escapeHtml(s.label)}</span>
                  <span class="mono" style="color:var(--ink-secondary); white-space:nowrap;">${escapeHtml(formatItDate(s.date))}</span>
                </div>
              `).join('')}
            </div>
          </section>` : ''}

          <section>
            <div class="field-label">Checklist procedura di sottomissione</div>
            <div>
              ${steps.length === 0 ? '<div class="row-sub">Nessuna voce di checklist.</div>' : steps.map((txt, idx) => {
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
            <button class="btn btn-sm" data-action="export-single-ics" data-venue-id="${escapeHtml(venue.id)}">Esporta .ics</button>
            <button class="btn btn-sm" data-action="use-venue-in-matcher" data-venue-id="${escapeHtml(venue.id)}">Usa nel Matcher</button>
          </div>
          ${isArchived
            ? `<button class="btn btn-sm btn-primary" data-action="restore-venue" data-venue-id="${escapeHtml(venue.id)}">Ripristina sede</button>`
            : `<button class="btn btn-sm btn-danger" data-action="archive-venue" data-venue-id="${escapeHtml(venue.id)}">Rimuovi / Archivia</button>`}
        </div>
      </aside>
    </div>
  `;
}
