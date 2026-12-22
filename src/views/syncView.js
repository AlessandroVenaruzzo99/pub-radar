import { escapeHtml, statusBadgeClass } from '../engine/timeline.js';

export function renderSyncView(ctx) {
  const { mode, repoPath, verification, verifying, archivedIds, workspace, leadWeeks } = ctx;
  const summary = verification?.summary || {};
  const items = verification?.items || [];
  const mcpPath = repoPath ? `${repoPath}/mcp/server.py` : '/PERCORSO/ASSOLUTO/A/pub-radar/mcp/server.py';

  const antigravitySnippet = JSON.stringify(
    {
      mcpServers: {
        'pub-radar': {
          command: 'python3',
          args: [mcpPath],
        },
      },
    },
    null,
    2,
  );

  const flaggedItems = items
    .filter((it) => it.status !== 'ok')
    .concat(items.filter((it) => it.status === 'ok'))
    .slice(0, 30);

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">Verifica Settimanale, Export &amp; MCP</h1>
        <p class="page-subtitle">
          Controllo autonomo delle pagine ufficiali CFP / APC waiver (ogni lunedì via GitHub Actions), esportazione calendario <code>.ics</code>, backup JSON e configurazione MCP per Antigravity e Claude Desktop / Cowork.
        </p>
      </div>
      <div class="header-actions">
        ${mode === 'local_desktop'
          ? `<button class="btn btn-primary" data-action="run-verify" ${verifying ? 'disabled' : ''}>${verifying ? 'Verifica in corso…' : 'Esegui verifica ora'}</button>`
          : '<span class="badge badge-navy">Modalità Web / GitHub Pages</span>'}
      </div>
    </div>

    <div class="two-col" style="margin-bottom:20px;">
      <section class="panel">
        <div class="panel-header">
          <h2 class="panel-title">Esportazione Calendario &amp; Backup</h2>
        </div>
        <div class="panel-body stack">
          <div style="font-size:13px; color:var(--ink-secondary);">
            I file <code>.ics</code> generati sono conformi RFC-5545 (CRLF, folding 75 byte, promemoria <code>T−14d</code>/<code>T−3d</code> e milestone <code>T−${leadWeeks}w</code>) ed <strong>escludono automaticamente le ${archivedIds.size} sedi archiviate</strong>.
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button class="btn btn-primary" data-action="export-all-ics">Esporta .ics (tutte attive)</button>
            <button class="btn" data-action="export-cascade-ics">Esporta .ics (solo Cascade paper)</button>
          </div>
          <div style="border-top:1px solid var(--line); padding-top:14px;">
            <div class="field-label">Backup workspace personale (JSON)</div>
            <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
              <button class="btn btn-sm" data-action="export-workspace-json">Scarica workspace JSON</button>
              <label class="btn btn-sm" style="cursor:pointer;">
                Importa JSON
                <input type="file" accept="application/json,.json" data-action="import-workspace-json" style="display:none;" />
              </label>
              <button class="btn btn-sm btn-ghost" data-action="reset-sample-workspace">Ripristina demo</button>
            </div>
            <div class="row-sub" style="margin-top:6px;">
              ${mode === 'local_desktop'
                ? 'Persistenza locale attiva: <code>data/workspace.local.json</code> (gitignored).'
                : 'Persistenza browser attiva: <code>localStorage</code> (condivisibile via export JSON).'}
            </div>
          </div>
          <div style="border-top:1px solid var(--line); padding-top:14px;">
            <div class="field-label">Anticipo predefinito per inizio lavori (settimane)</div>
            <div style="display:flex; gap:8px; align-items:center;">
              <input class="input mono" type="number" min="2" max="24" value="${leadWeeks}" style="max-width:100px;" data-change="set-lead-weeks" />
              <span class="row-sub">Applicato ai calcoli &ldquo;Iniziare entro&rdquo; e alle milestone .ics (${workspace.papers?.length || 0} paper salvati).</span>
            </div>
          </div>
        </div>
      </section>

      <section class="panel">
        <div class="panel-header">
          <h2 class="panel-title">Server MCP (Antigravity Desktop &amp; Claude Cowork)</h2>
          <button class="btn btn-sm" data-action="copy-mcp-config">Copia JSON</button>
        </div>
        <div class="panel-body stack">
          <div style="font-size:13px; color:var(--ink-secondary);">
            Collega PubRadar direttamente ai tuoi assistenti AI locali tramite Stdio MCP (zero dipendenze Python, 10 tool nativi).
            Incolla la configurazione in <code>~/.gemini/config/mcp_config.json</code> (Antigravity) o in <code>claude_desktop_config.json</code> (Claude Desktop / Cowork):
          </div>
          <pre class="code-block" id="mcp-config-snippet">${escapeHtml(antigravitySnippet)}</pre>
          <div class="row-sub">
            Tool esposti: <code>search_and_match_venues</code>, <code>list_venues</code>, <code>get_venue_details</code>, <code>archive_venue</code>, <code>restore_venue</code>, <code>list_papers</code>, <code>upsert_paper</code>, <code>save_ai_paper_evaluation</code>, <code>export_active_ics</code>, <code>get_verification_status</code>.
          </div>
        </div>
      </section>
    </div>

    <section class="panel">
      <div class="panel-header">
        <div>
          <h2 class="panel-title">Stato ultima verifica ufficiale</h2>
          <div class="row-sub">
            Generato: <span class="mono">${escapeHtml(verification?.generated_at || 'N/D')}</span>
            · Modalità: <strong>${escapeHtml(verification?.mode || 'N/D')}</strong>
          </div>
        </div>
        <div class="chip-row">
          <span class="badge badge-accent">OK: ${summary.ok || 0}</span>
          <span class="badge badge-urgent">Urgenti: ${summary.urgent || 0}</span>
          <span class="badge badge-warn">Warning: ${summary.warning || 0}</span>
          <span class="badge badge-warn">Variati: ${summary.changed || 0}</span>
          <span class="badge badge-urgent">Scaduti: ${summary.expired || 0}</span>
          <span class="badge badge-navy">Bot-block/403: ${summary.unreachable || 0}</span>
        </div>
      </div>

      ${verification?.notes ? `<div class="panel-body" style="padding-bottom:0; font-size:12.5px; color:var(--ink-secondary);">${escapeHtml(verification.notes)}</div>` : ''}

      <div class="data-table-wrap" style="margin-top:12px;">
        <table class="data-table">
          <thead>
            <tr>
              <th>Sede</th>
              <th>Stato</th>
              <th>HTTP</th>
              <th>Scadenza</th>
              <th>Messaggio</th>
            </tr>
          </thead>
          <tbody>
            ${flaggedItems.length === 0 ? `
              <tr>
                <td colspan="5" style="text-align:center; color:var(--ink-muted); padding:26px;">
                  Baseline verificata manualmente al 22 dic 2026. ${mode === 'local_desktop' ? 'Premi <strong>Esegui verifica ora</strong> oppure attendi il run automatico settimanale su GitHub Actions.' : 'Il report dettagliato per singola sede viene aggiornato automaticamente ogni lunedì alle 06:00 UTC su GitHub Actions.'}
                </td>
              </tr>
            ` : flaggedItems.map((it) => `
              <tr>
                <td>
                  <button class="venue-link-btn" data-action="open-venue" data-venue-id="${escapeHtml(it.id)}">${escapeHtml(it.short_name || it.id)}</button>
                </td>
                <td><span class="${statusBadgeClass(it.status)}">${escapeHtml(it.status)}</span></td>
                <td class="mono">${it.http_status || '—'}</td>
                <td class="mono">${escapeHtml(it.deadline_state || '—')}</td>
                <td style="font-size:12.5px; color:var(--ink-secondary);">${escapeHtml(it.message || '')}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </section>
  `;
}
