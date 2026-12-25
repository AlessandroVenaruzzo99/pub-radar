import { getDateLocale, t } from '../i18n/index.js';
import { escapeHtml, statusBadgeClass } from '../engine/timeline.js';

export function renderSyncView(ctx) {
  const {
    mode,
    repoPath,
    verification,
    verifying,
    archivedIds,
    workspace,
    leadWeeks,
    baseVenuesCount = 54,
    packPasteOpen = false,
    mcpClientTab = 'antigravity',
  } = ctx;
  const summary = verification?.summary || {};
  const items = verification?.items || [];
  const repoDir = repoPath || '/ABSOLUTE/PATH/TO/pub-radar';
  const mcpPath = `${repoDir}/mcp/server.py`;
  const domain = workspace?.researcher_profile?.research_domain || 'Robotics & AI';
  const useDefaultCatalog = workspace?.researcher_profile?.use_default_catalog !== false;

  const activeClient = ['antigravity', 'claude', 'chatgpt'].includes(mcpClientTab)
    ? mcpClientTab
    : 'antigravity';

  const jsonSnippet = JSON.stringify(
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

  const codexTomlSnippet = [
    '[mcp_servers.pub-radar]',
    'command = "python3"',
    `args = [${JSON.stringify(mcpPath)}]`,
  ].join('\n');

  const httpServerCmd = [
    'python3 mcp/http_server.py --port 8765 --token YOUR_SECRET',
    '# Expose over HTTPS: cloudflared tunnel --url http://127.0.0.1:8765',
    '# Paste https://<tunnel-host>/mcp into ChatGPT Settings > Connectors',
  ].join('\n');

  let clientPanelHtml = '';
  if (activeClient === 'antigravity') {
    clientPanelHtml = `
      <div class="stack" style="gap:12px;">
        <div>
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:4px; flex-wrap:wrap;">
            <span class="field-label" style="margin:0;">${escapeHtml(t('sync.mcpPluginCmdLabel'))}</span>
            <button type="button" class="btn btn-sm" data-action="copy-mcp-cmd">${escapeHtml(t('sync.copyCmdBtn'))}</button>
          </div>
          <pre class="code-block" id="mcp-setup-cmd">python3 scripts/setup_antigravity.py --mode plugin</pre>
          <div class="row-sub" style="margin-top:4px;">${t('sync.mcpAllHint')}</div>
        </div>
        <div>
          <div class="field-label" style="margin-bottom:4px;">${t('sync.mcpDirectLabel')}</div>
          <pre class="code-block" id="mcp-config-snippet">${escapeHtml(jsonSnippet)}</pre>
        </div>
      </div>
    `;
  } else if (activeClient === 'claude') {
    clientPanelHtml = `
      <div class="stack" style="gap:12px;">
        <div>
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:4px; flex-wrap:wrap;">
            <span class="field-label" style="margin:0;">${escapeHtml(t('sync.claudeAutoLabel'))}</span>
            <button type="button" class="btn btn-sm" data-action="copy-mcp-cmd">${escapeHtml(t('sync.copyCmdBtn'))}</button>
          </div>
          <pre class="code-block" id="mcp-setup-cmd">python3 scripts/setup_antigravity.py --mode claude</pre>
        </div>
        <div>
          <div class="field-label" style="margin-bottom:4px;">${escapeHtml(t('sync.claudeMcpbLabel'))}</div>
          <pre class="code-block">python3 scripts/build_claude_mcpb.py</pre>
        </div>
        <div>
          <div class="field-label" style="margin-bottom:4px;">${escapeHtml(t('sync.claudeCodeLabel'))}</div>
          <pre class="code-block">claude --plugin-dir ${escapeHtml(repoDir)}</pre>
        </div>
        <div>
          <div class="field-label" style="margin-bottom:4px;">${t('sync.claudeDirectLabel')}</div>
          <pre class="code-block" id="mcp-config-snippet">${escapeHtml(jsonSnippet)}</pre>
        </div>
      </div>
    `;
  } else {
    clientPanelHtml = `
      <div class="stack" style="gap:12px;">
        <div>
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:4px; flex-wrap:wrap;">
            <span class="field-label" style="margin:0;">${escapeHtml(t('sync.chatgptStdioLabel'))}</span>
            <button type="button" class="btn btn-sm" data-action="copy-mcp-cmd">${escapeHtml(t('sync.copyCmdBtn'))}</button>
          </div>
          <pre class="code-block" id="mcp-setup-cmd">python3 scripts/setup_antigravity.py --mode chatgpt</pre>
        </div>
        <div>
          <div class="field-label" style="margin-bottom:4px;">${escapeHtml(t('sync.chatgptHttpLabel'))}</div>
          <pre class="code-block" style="white-space:pre-wrap; word-break:break-word;">${escapeHtml(httpServerCmd)}</pre>
          <div class="row-sub" style="margin-top:4px;">${t('sync.chatgptHttpHint')}</div>
        </div>
        <div>
          <div class="field-label" style="margin-bottom:4px;">${t('sync.chatgptTomlLabel')}</div>
          <pre class="code-block" id="mcp-config-snippet">${escapeHtml(codexTomlSnippet)}</pre>
        </div>
      </div>
    `;
  }

  const flaggedItems = items
    .filter((it) => it.status !== 'ok')
    .concat(items.filter((it) => it.status === 'ok'))
    .slice(0, 30);

  const genAt = verification?.generated_at
    ? new Date(verification.generated_at).toLocaleString(getDateLocale(), {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'N/A';

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">${escapeHtml(t('sync.title'))}</h1>
        <p class="page-subtitle">${t('sync.subtitle')}</p>
      </div>
      <div class="header-actions">
        ${mode === 'local_desktop'
          ? `<button class="btn btn-primary" data-action="run-verify" ${verifying ? 'disabled' : ''}>${escapeHtml(verifying ? t('sync.verifying') : t('sync.runVerify'))}</button>`
          : `<span class="badge badge-navy">${escapeHtml(t('sync.staticBadge'))}</span>`}
      </div>
    </div>

    <div class="two-col" style="margin-bottom:20px;">
      <section class="panel">
        <div class="panel-header">
          <h2 class="panel-title">${escapeHtml(t('sync.exportTitle'))}</h2>
        </div>
        <div class="panel-body stack">
          <div style="font-size:13px; color:var(--ink-secondary);">${t('sync.exportBody', { weeks: leadWeeks, archived: archivedIds.size })}</div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button class="btn btn-primary" data-action="export-all-ics">${escapeHtml(t('sync.exportAllBtn'))}</button>
            <button class="btn" data-action="export-cascade-ics">${escapeHtml(t('sync.exportCascadeBtn'))}</button>
          </div>

          <div style="border-top:1px solid var(--line); padding-top:14px;">
            <div class="field-label">${escapeHtml(t('sync.domainTitle'))}</div>
            <div style="display:flex; flex-direction:column; gap:10px;">
              <div>
                <label class="row-sub" for="sync-domain-input" style="display:block; margin-bottom:4px;">${escapeHtml(t('sync.domainLabel'))}</label>
                <input
                  class="input"
                  id="sync-domain-input"
                  data-change="set-research-domain"
                  placeholder="${escapeHtml(t('sync.domainPlaceholder'))}"
                  value="${escapeHtml(domain)}"
                />
              </div>
              <label class="check-item" style="border-bottom:none; padding:2px 0;">
                <input type="checkbox" data-action="toggle-default-catalog" ${useDefaultCatalog ? 'checked' : ''} />
                <span>${escapeHtml(t('sync.defaultPackToggle', { count: baseVenuesCount }))}</span>
              </label>
              <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
                <button class="btn btn-sm btn-danger" data-action="start-blank-workspace">${escapeHtml(t('sync.startBlankBtn'))}</button>
                <button class="btn btn-sm btn-ghost" data-action="reset-sample-workspace">${escapeHtml(t('sync.resetDemo'))}</button>
              </div>
              <div class="row-sub">${escapeHtml(t('sync.startBlankHint'))}</div>
            </div>
          </div>

          <div style="border-top:1px solid var(--line); padding-top:14px;">
            <div class="field-label">${escapeHtml(t('sync.packTitle'))}</div>
            <div class="row-sub" style="margin-bottom:8px;">${escapeHtml(t('sync.packHint'))}</div>
            <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
              <label class="btn btn-sm" style="cursor:pointer;">
                ${escapeHtml(t('sync.importPackFileBtn'))}
                <input type="file" accept="application/json,.json" data-action="import-venue-pack-file" style="display:none;" />
              </label>
              <button type="button" class="btn btn-sm ${packPasteOpen ? 'btn-primary' : ''}" data-action="toggle-pack-paste">${escapeHtml(t('sync.pastePackBtn'))}</button>
              <button type="button" class="btn btn-sm" data-action="export-venue-pack-json">${escapeHtml(t('sync.exportPackBtn'))}</button>
            </div>
            ${packPasteOpen ? `
              <form id="venue-pack-paste-form" style="margin-top:12px; display:flex; flex-direction:column; gap:8px;">
                <label class="row-sub" for="venue-pack-json-input">${escapeHtml(t('sync.pastePackLabel'))}</label>
                <textarea
                  class="textarea mono"
                  id="venue-pack-json-input"
                  name="pack_json"
                  style="min-height:130px; font-size:12px;"
                  placeholder="${escapeHtml(t('sync.pastePackPh'))}"
                  required
                ></textarea>
                <label class="check-item" style="border-bottom:none; padding:2px 0;">
                  <input type="checkbox" name="hide_starter_pack" ${!useDefaultCatalog ? 'checked' : ''} />
                  <span>${escapeHtml(t('sync.pasteHideStarter'))}</span>
                </label>
                <div style="display:flex; gap:8px; justify-content:flex-end;">
                  <button type="button" class="btn btn-sm" data-action="toggle-pack-paste">${escapeHtml(t('common.cancel'))}</button>
                  <button type="submit" class="btn btn-sm btn-primary">${escapeHtml(t('sync.pasteImportSubmit'))}</button>
                </div>
              </form>
            ` : ''}
          </div>

          <div style="border-top:1px solid var(--line); padding-top:14px;">
            <div class="field-label">${escapeHtml(t('sync.backupLabel'))}</div>
            <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
              <button class="btn btn-sm" data-action="export-workspace-json">${escapeHtml(t('sync.downloadJson'))}</button>
              <label class="btn btn-sm" style="cursor:pointer;">
                ${escapeHtml(t('sync.importJson'))}
                <input type="file" accept="application/json,.json" data-action="import-workspace-json" style="display:none;" />
              </label>
            </div>
            <div class="row-sub" style="margin-top:6px;">${mode === 'local_desktop' ? t('sync.diskPersist') : t('sync.browserPersist')}</div>
          </div>
          <div style="border-top:1px solid var(--line); padding-top:14px;">
            <div class="field-label">${escapeHtml(t('sync.leadWeeksLabel'))}</div>
            <div style="display:flex; gap:8px; align-items:center;">
              <input class="input mono" type="number" min="2" max="24" value="${leadWeeks}" style="max-width:100px;" data-change="set-lead-weeks" />
              <span class="row-sub">${escapeHtml(t('sync.leadWeeksHint', { papers: workspace.papers?.length || 0 }))}</span>
            </div>
          </div>
        </div>
      </section>

      <section class="panel">
        <div class="panel-header">
          <h2 class="panel-title">${escapeHtml(t('sync.mcpTitle'))}</h2>
          <button class="btn btn-sm" data-action="copy-mcp-config">${escapeHtml(t('sync.copyJson'))}</button>
        </div>
        <div class="panel-body stack">
          <div style="font-size:13px; color:var(--ink-secondary);">${t('sync.mcpIntro')}</div>
          <div class="tabs-bar" role="tablist" aria-label="AI client integrations" style="margin-bottom:4px;">
            <button type="button" role="tab" aria-selected="${activeClient === 'antigravity'}" class="tab-btn ${activeClient === 'antigravity' ? 'active' : ''}" data-action="set-mcp-client-tab" data-client="antigravity">${escapeHtml(t('sync.tabAntigravity'))}</button>
            <button type="button" role="tab" aria-selected="${activeClient === 'claude'}" class="tab-btn ${activeClient === 'claude' ? 'active' : ''}" data-action="set-mcp-client-tab" data-client="claude">${escapeHtml(t('sync.tabClaude'))}</button>
            <button type="button" role="tab" aria-selected="${activeClient === 'chatgpt'}" class="tab-btn ${activeClient === 'chatgpt' ? 'active' : ''}" data-action="set-mcp-client-tab" data-client="chatgpt">${escapeHtml(t('sync.tabChatgpt'))}</button>
          </div>
          ${clientPanelHtml}
          <div style="border-top:1px solid var(--line); padding-top:12px;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:6px; flex-wrap:wrap;">
              <span class="field-label" style="margin:0;">${escapeHtml(t('sync.mcpPromptLabel'))}</span>
              <button class="btn btn-sm" data-action="copy-mcp-prompt">${escapeHtml(t('sync.copyPromptBtn'))}</button>
            </div>
            <pre class="code-block" id="mcp-domain-prompt" style="white-space:pre-wrap; word-break:break-word;">${escapeHtml(t('sync.mcpPromptText'))}</pre>
          </div>
          <div style="border-top:1px solid var(--line); padding-top:12px;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:6px; flex-wrap:wrap;">
              <span class="field-label" style="margin:0;">${escapeHtml(t('sync.webAiPromptLabel'))}</span>
              <button class="btn btn-sm" data-action="copy-web-ai-prompt">${escapeHtml(t('sync.copyPromptBtn'))}</button>
            </div>
            <pre class="code-block" id="web-ai-pack-prompt" style="white-space:pre-wrap; word-break:break-word; max-height:190px;">${escapeHtml(t('sync.webAiPromptText'))}</pre>
          </div>
          <div class="row-sub">
            ${escapeHtml(t('sync.mcpToolsList'))} <code>search_and_match_venues</code>, <code>list_venues</code>, <code>get_venue_details</code>, <code>upsert_custom_venue</code>, <code>batch_upsert_custom_venues</code>, <code>delete_custom_venue</code>, <code>configure_workspace_domain</code>, <code>archive_venue</code>, <code>restore_venue</code>, <code>list_papers</code>, <code>upsert_paper</code>, <code>save_ai_paper_evaluation</code>, <code>export_active_ics</code>, <code>get_verification_status</code>, <code>search</code>, <code>fetch</code>.
          </div>
        </div>
      </section>
    </div>

    <section class="panel">
      <div class="panel-header">
        <div>
          <h2 class="panel-title">${escapeHtml(t('sync.reportTitle'))}</h2>
          <div class="row-sub">
            ${escapeHtml(t('sync.reportGenerated'))} <span class="mono">${escapeHtml(genAt)}</span>
            · ${escapeHtml(t('sync.reportMode'))} <strong>${escapeHtml(verification?.mode || 'N/A')}</strong>
          </div>
        </div>
        <div class="chip-row">
          <span class="badge badge-accent">OK: ${summary.ok || 0}</span>
          <span class="badge badge-urgent">Urgent: ${summary.urgent || 0}</span>
          <span class="badge badge-warn">Warning: ${summary.warning || 0}</span>
          <span class="badge badge-warn">Changed: ${summary.changed || 0}</span>
          <span class="badge badge-urgent">Expired: ${summary.expired || 0}</span>
          <span class="badge badge-navy">Bot-block/403: ${summary.unreachable || 0}</span>
        </div>
      </div>

      ${verification?.notes ? `<div class="panel-body" style="padding-bottom:0; font-size:12.5px; color:var(--ink-secondary);">${escapeHtml(verification.notes)}</div>` : ''}

      <div class="data-table-wrap" style="margin-top:12px;">
        <table class="data-table">
          <thead>
            <tr>
              <th>${escapeHtml(t('sync.colVenue'))}</th>
              <th>${escapeHtml(t('sync.colStatus'))}</th>
              <th>${escapeHtml(t('sync.colHttp'))}</th>
              <th>${escapeHtml(t('sync.colDeadlineState'))}</th>
              <th>${escapeHtml(t('sync.colMessage'))}</th>
            </tr>
          </thead>
          <tbody>
            ${flaggedItems.length === 0 ? `
              <tr>
                <td colspan="5" style="text-align:center; color:var(--ink-muted); padding:26px;">
                  ${mode === 'local_desktop' ? t('sync.reportEmptyLocal') : t('sync.reportEmptyWeb')}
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
