# PubRadar

**Local-first, open-source academic publication workbench** for managing conferences, time-limited APC-free journals, permanent Diamond OA titles, institutional transformative-agreement venues, smart *Aims & Scope* matching, and prestige-first cascade submission planning.

The repository, verified dataset, CLI, MCP server, and default interface are **100% in English**. The app includes a built-in **Language Switcher (`EN` / `IT`)** in the sidebar so researchers can switch the UI language instantly (new locale packs live under `src/i18n/locales/`).

Live web demo (zero install, browser `localStorage`): **https://alessandrovenaruzzo99.github.io/pub-radar/**

---

## Key Features

- **Verified 54-venue dataset** (`data/venues.json`): 16 conferences (2027–2028, ICORE 2026 / CCF 2026), 7 indexed time-limited APC-free journals (BIROB model), 9 emerging waiver journals, 12 permanent Diamond OA journals, 4 top Q1 transformative/subscription journals, and 6 **Anti-Trap** watchlist entries (expired waivers or conflicting APC figures).
- **Verified historical acceptance rates**: exact primary-source percentages with reference dates (official chairs reports, proceedings prefaces, IEEE/JAIR/JMLR disclosures) surfaced alongside rankings and **Indexed Waiver** entries, and conservative **10% worst-case ranges** (lower-bound bias) whenever official figures are approximate or unpublished.
- **Internal Smart Matcher**: enter topics, keywords, or an abstract and tune the **Theoretical / Applied / Industrial** sliders (0–100). Ranks venues using BM25 over official *Aims & Scope / CFP* descriptions, domain synonym expansion, 3-axis cosine similarity, prestige tiering, and deadline feasibility — displaying **highlighted official scope excerpts**.
- **Prestige-First Cascade Strategy**: automatically builds a `Tier 1 Flagship → Tier 2 Strong Target → Tier 3 Fallback / APC-Free` ladder with indicative acceptance bands. Save directly to a paper and click **“Rejected? Escalate Tier”** to log the rejection and promote the next target.
- **When-to-start timeline**: reverse milestone calculator (`T−8w`, `T−4w`, `T−2w`, `T−7d`, `T−2d`, plus mandatory abstract cutoffs) with customizable lead time.
- **One-click Archive & Restore**: excludes dismissed venues from Overview, Smart Matcher, and `.ics` exports; restore any item anytime.
- **Verified official links & checklists**: every venue drawer includes Homepage, CFP/*Aims & Scope*, Author Guidelines/APC Policy, Indexing links, and persistent submission checklists.
- **Autonomous weekly verification**: every Monday at `06:00 UTC`, GitHub Actions runs `scripts/verify_venues.py`, updates `data/verification_report.json`, and opens/updates a `verification-alert` Issue if waivers expire or pages change.
- **Built-in Language Switcher (`EN` / `IT`)**: toggle languages anytime from the sidebar footer without reloading. Preference is stored in `localStorage` and `workspace.researcher_profile.language`.
- **Multi-researcher friendly**: share the GitHub Pages link (each researcher keeps private data in their own browser with JSON backup/import), or fork/clone and add custom venues with `+ Add Venue`.

---

## Using PubRadar for Any Research Field

PubRadar ships with a verified **Robotics & AI** starter pack (54 venues) so you can explore every feature right away — and it is built to adapt to **any academic discipline** (Bioinformatics, Physics, Medicine, Cybersecurity, Economics, NLP, Materials Science, etc.) via three rapid onboarding paths:

1. **1-click Overview Onboarding & Manual UI (zero AI required)**:
   - Open **Overview**, enter your research field in the onboarding banner, and click **Start blank for my field** (also available under **Sync & MCP → Research Domain & Starter Catalog**).
   - The Robotics & AI starter pack is hidden cleanly (your Archive stays empty), demo papers are cleared, and your domain label is saved.
   - Add, **Edit**, or permanently delete custom venues directly from the UI modal/drawer — **Quick Topics** in Smart Matcher regenerate automatically from your active venues' tags!
2. **Paste a Shareable Venue Pack JSON (No MCP needed — works on GitHub Pages!)**:
   - Open **Sync & MCP → Shareable Venue Pack (JSON)** and copy the built-in **Web AI prompt**.
   - Paste it into ChatGPT, Gemini, or Claude Web to generate a verified JSON pack for your discipline.
   - Click **Paste Venue Pack JSON** (markdown code fences allowed) or **Import Pack (.json)** to load all venues in one click, and **Export Custom Venues (.json)** to share your curated pack with teammates.
3. **MCP Auto-Onboarding (Antigravity / Claude Desktop / Cowork — 14 native tools)**:
   - Connect PubRadar to your desktop AI assistant (see below) and paste the MCP onboarding prompt from **Sync & MCP**.
   - The assistant uses `configure_workspace_domain` and `batch_upsert_custom_venues` to populate your workspace directly — zero manual JSON editing.

---

## Best Way to Install on Your Desktop

**Do you need a Python `venv`, `conda` env, or Docker?**
No — **PubRadar is intentionally zero-runtime-dependency**:
- All Python tools (`scripts/*.py`, `mcp/server.py`) use **only the Python 3.10+ standard library**.
- The local runtime server (`server/local_server.mjs`) uses **only built-in Node.js 18+ APIs**.
- `npm install` only fetches `vite` as a dev dependency to build the static bundle into `dist/`.

### One-Step Desktop Installer (Recommended)

Requirements: **Node.js ≥ 18** and **Python ≥ 3.10**.

```bash
git clone https://github.com/AlessandroVenaruzzo99/pub-radar.git
cd pub-radar
```

**macOS / Linux:**
```bash
./desktop/install_desktop.sh --with-antigravity-plugin
```
Creates a double-clickable Desktop launcher (`~/Desktop/PubRadar.command` on macOS, `~/Desktop/PubRadar.desktop` + application menu entry on Linux) and optionally registers the Antigravity Plugin.

**Windows (PowerShell):**
```powershell
.\desktop\install_desktop.ps1 -WithAntigravityPlugin
```
Creates a `PubRadar` shortcut on your Windows Desktop and optionally registers the Antigravity Plugin.

Once launched at `http://127.0.0.1:4173`, you can also click **“Install PubRadar”** in Chrome/Edge/Brave to run it as a standalone PWA desktop window with its own icon.

Personal data is saved in `data/workspace.local.json` (gitignored), so `git pull` updates the venue dataset and app without overwriting your papers, archives, or custom venues.

*(Optional)* Native Electron wrapper: `desktop/electron_main.cjs` (`npm i -D electron`).

---

## Connecting PubRadar to Antigravity & Claude Desktop / Cowork

PubRadar ships a zero-dependency **Stdio JSON-RPC 2.0 MCP Server** (`mcp/server.py`) supporting both newline-delimited JSON and `Content-Length` framing, exposing **14 native tools**:

`search_and_match_venues`, `list_venues`, `get_venue_details`, `upsert_custom_venue`, `batch_upsert_custom_venues`, `delete_custom_venue`, `configure_workspace_domain`, `archive_venue`, `restore_venue`, `list_papers`, `upsert_paper`, `save_ai_paper_evaluation`, `export_active_ics`, `get_verification_status`.

### How Antigravity Connects & Where It Appears

Antigravity supports two ways to register PubRadar:

1. **As an Antigravity Plugin (Recommended — appears under `Plugins > Installed`)**:
   ```bash
   python3 scripts/setup_antigravity.py --mode plugin
   # or: npm run setup:plugin
   ```
   Installs `~/.gemini/config/plugins/pub-radar/` containing:
   - `plugin.json` (plugin manifest)
   - `mcp_config.json` (auto-configured absolute path to `mcp/server.py`)
   - `skills/pub-radar/SKILL.md` (multi-domain onboarding & submission-strategist workflow skill)

   It appears directly under **Plugins > Installed** as a toggleable bundle (you can turn it on/off anytime).

2. **As a Standalone Global MCP Server (appears under `Plugins > Installed > MCP Servers`)**:
   ```bash
   python3 scripts/setup_antigravity.py --mode mcp
   # or: npm run setup:mcp
   ```
   Safely merges `"pub-radar"` into `~/.gemini/config/mcp_config.json` without overwriting existing servers. Also accessible via **Additional Options (...) > MCP Servers**.

3. **For Claude Desktop / Cowork**:
   ```bash
   python3 scripts/setup_antigravity.py --mode claude
   ```
   Merges `"pub-radar"` into `claude_desktop_config.json` (macOS: `~/Library/Application Support/Claude/`, Windows: `%APPDATA%\Claude\`, Linux: `~/.config/Claude/`).

Use `--dry-run` to preview changes or `--uninstall` to remove cleanly. See also `mcp/mcp_config.example.json`.

### How MCP Works at Runtime

1. Antigravity spawns `python3 /ABSOLUTE/PATH/TO/pub-radar/mcp/server.py` as a local Stdio child process.
2. On startup, Antigravity performs **Tool Discovery** (`tools/list`) and automatically injects all 14 tools into the agent's toolset.
3. When you switch research domains, upload a PDF/LaTeX, or ask where to submit a paper, the agent calls `configure_workspace_domain`, `batch_upsert_custom_venues`, `search_and_match_venues`, `get_venue_details`, `upsert_paper`, and `save_ai_paper_evaluation` directly over stdin/stdout — writing results to `data/workspace.local.json`, immediately visible inside your PubRadar desktop app.

---

## CLI & Manual Verification

```bash
# Smart match from terminal
python3 scripts/pubradar_cli.py match \
  --query "bio-inspired impedance control for industrial peg-in-hole" \
  --theoretical 40 --applied 85 --industrial 80

# Switch to a new research domain (hide starter pack cleanly)
python3 scripts/pubradar_cli.py domain-config \
  --domain "Bioinformatics" --use-default-catalog false --clear-papers

# Add / update or delete a custom venue
python3 scripts/pubradar_cli.py venue-upsert --json '{"short_name":"ISMB 2027","name":"Intelligent Systems for Molecular Biology 2027","type":"conference","topics":["bioinformatics","genomics"]}'
python3 scripts/pubradar_cli.py venue-delete custom-ismb-2027

# Archive / Restore a venue
python3 scripts/pubradar_cli.py archive aim-2027 --reason "Out of scope"
python3 scripts/pubradar_cli.py restore aim-2027

# Export RFC-5545 .ics (archived venues automatically excluded)
python3 scripts/pubradar_cli.py export-ics --out pubradar-active.ics

# Dry-run official URL verifier (checks base + custom venues; pass --only-base for CI)
python3 scripts/verify_venues.py --dry-run --limit 5
```

---

## Testing & CI

PubRadar includes a zero-dependency automated test suite covering dataset invariants, exact vs. 10% worst-case acceptance bands, BM25 matching, RFC-5545 `.ics` export, isolated multi-domain CLI/MCP workflows (both newline and `Content-Length` framing), EN/IT locale key parity, Venue Pack parsing/merging, and repo hygiene:

```bash
npm test
# Runs:
#   python3 -m unittest discover -s tests -v
#   node --test tests/test_frontend_engine.mjs
```

Set `PUBRADAR_WORKSPACE_PATH=/path/to/workspace.json` to override the default `data/workspace.local.json` file for `scripts/pubradar_cli.py`, `scripts/verify_venues.py`, `mcp/server.py`, and `server/local_server.mjs`.

Every push and pull request to `main` runs `.github/workflows/ci.yml` (`npm test` + `npm run build`).

---

## Adding a New UI Language

1. Copy `src/i18n/locales/en.js` to `src/i18n/locales/<code>.js` and translate the keys.
2. Optionally populate `queryAliases` to expand native-language Smart Matcher queries to English academic terms.
3. Register the locale inside `SUPPORTED_LANGUAGES` and `PACKS` in `src/i18n/index.js`.

---

## Repository Structure

```text
pub-radar/
├── data/
│   ├── venues.json                  # 54 verified venues (CFP, APC, rankings, Aims & Scope, links)
│   ├── workspace.sample.json        # Anonymized sample workspace
│   └── verification_report.json     # Weekly report updated by GitHub Actions
├── scripts/
│   ├── matcher_engine.py            # BM25 + English synonyms + Cosine T/A/I + Cascade + ICS
│   ├── verify_venues.py             # Concurrent HTTP verifier (Python stdlib, supports custom venues)
│   ├── pubradar_cli.py              # Full CLI (matching, domain config, custom venues, papers, ICS)
│   └── setup_antigravity.py         # Automated Plugin / MCP / Claude Desktop installer
├── mcp/
│   ├── server.py                    # Zero-dependency Stdio MCP server (14 tools)
│   └── mcp_config.example.json      # Reference snippets for Antigravity & Claude Desktop/Cowork
├── server/local_server.mjs          # Zero-dependency Node desktop server (dist + /api/*)
├── tests/
│   ├── test_pubradar.py             # Python stdlib unittest suite (dataset, CLI, MCP, verifier, hygiene)
│   └── test_frontend_engine.mjs     # Node built-in test runner (i18n parity, venue packs, matcher, ICS)
├── src/
│   ├── i18n/                        # Runtime language switcher (EN default, IT locale pack)
│   ├── engine/                      # Storage/Venue Packs, matcher, timeline, ICS exporter
│   ├── components/                  # Venue detail drawer & add/edit custom venue modal
│   ├── views/                       # Overview, Matcher, Catalog, Papers, Archive, Sync & MCP
│   └── styles/index.css             # Warm scholarly editorial Vanilla CSS
├── desktop/                         # macOS/Linux/Windows installers, launchers, optional Electron
├── .agents/skills/pub-radar/        # Antigravity workspace skill
└── .github/workflows/               # CI tests + weekly verifier (--only-base) + GitHub Pages deploy
```

---

## Data Quality Disclaimer

Dates marked `is_tbd: true` are historical planning estimates awaiting official CFP publication. Some publisher portals (e.g., Elsevier/Wiley/Cloudflare) return HTTP 403 to automated clients and are flagged as `unreachable` without overwriting manually verified entries. Always double-check the linked official venue page before final submission.
