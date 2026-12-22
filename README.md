# PubRadar

**Workbench locale-first e open source per la gestione delle pubblicazioni accademiche** (conferenze, journal APC-free a scadenza, Diamond OA, contratti CRUI-CARE, matching intelligente su *Aims & Scope* e strategia di sottomissione a cascata).

> *English summary:* PubRadar is a local-first desktop/PWA academic publication manager with a verified 54-venue robotics/AI/automation dataset, IT/EN smart scope matcher (Theoretical / Applied / Industrial sliders), Prestige-First Cascade planner, reversible archive/restore, RFC-5545 `.ics` export, autonomous weekly GitHub Actions verifier, Antigravity Workspace Skill, and a zero-dependency Stdio **MCP server** for Antigravity Desktop and Claude Desktop / Cowork.

---

## Funzionalità principali

- **Dataset verificato (54 sedi)**: conferenze 2027–2028 (ICORE 2026 / CCF 2026), journal indicizzati Scopus/WoS con APC waiver a scadenza (modello BIROB), journal emergenti con waiver, Diamond OA permanenti, top Q1 CRUI-CARE/Subscription e sezione **Anti-Trappola**.
- **Smart Matcher interno**: inserisci topic, parole chiave o abstract (IT/EN) e regola i 3 slider **Teorico / Applicativo / Industriale** (0–100). Il motore confronta le descrizioni ufficiali *Aims & Scope / CFP* con BM25 + espansione sinonimi + cosine similarity e mostra gli **estratti ufficiali evidenziati**.
- **Strategia Prestige-First Cascade**: propone automaticamente `Tier 1 Flagship → Tier 2 Target Solido → Tier 3 Fallback / APC-Free` con fascia indicativa di accettazione e salvataggio diretto sul paper. Pulsante **“Rifiutato? Scala Tier”** per tracciare lo storico esiti e promuovere il target successivo.
- **Quando iniziare a lavorare**: calcolo automatico della timeline inversa (`T−8w`, `T−4w`, `T−2w`, `T−7d`, `T−2d` e abstract deadline) personalizzabile.
- **Archivia & Ripristina in 1 click**: rimuove una sede dal Matcher, dalla panoramica e dalle esportazioni `.ics`, mantenendola ripristinabile in qualsiasi momento.
- **Link ufficiali & checklist**: ogni scheda sede contiene link a Homepage, CFP/*Aims & Scope*, Guida Autori/APC e Indexing, più checklist di procedura salvata in locale.
- **Verifica settimanale autonoma**: ogni lunedì alle `06:00 UTC` GitHub Actions esegue `scripts/verify_venues.py`, aggiorna `data/verification_report.json` e apre/aggiorna un'Issue etichettata `verification-alert` se una pagina cambia o un waiver scade.
- **Condivisibile tra ricercatori**: ogni ricercatore può usare la demo GitHub Pages (dati salvati nel proprio browser `localStorage` + backup JSON) oppure fare fork/clone del repo e aggiungere le proprie sedi con `+ Aggiungi Sede`.

---

## Avvio Desktop locale (Opzione B)

Requisiti: **Node.js ≥ 18** e **Python ≥ 3.10** (zero dipendenze Python esterne).

```bash
git clone https://github.com/AlessandroVenaruzzo99/pub-radar.git
cd pub-radar
npm install
npm start
```

Apri il browser su `http://127.0.0.1:4173` — da Chrome/Edge/Brave puoi anche cliccare **“Installa PubRadar”** per averla come app desktop (PWA) con icona dedicata.

In alternativa, doppio click sui launcher inclusi:
- macOS / Linux: `./desktop/launch_mac_linux.sh`
- Windows: `desktop\launch_windows.bat`

I tuoi dati personali (`data/workspace.local.json`) sono ignorati da Git (`.gitignore`): puoi aggiornare il repo con `git pull` senza sovrascrivere i tuoi paper, archivi o sedi personalizzate.

*(Opzionale)* Wrapper Electron nativo incluso in `desktop/electron_main.cjs` (`npm i -D electron`).

---

## Integrazione MCP (Antigravity Desktop & Claude Desktop / Cowork)

**Serve un server MCP?**
- Per usare PubRadar **da una chat Antigravity collegata al repo** non è strettamente obbligatorio: bastano la Workspace Skill (`.agents/skills/pub-radar/SKILL.md`) e la CLI (`scripts/pubradar_cli.py`).
- Per collegare PubRadar **direttamente ad ambienti desktop come Antigravity Desktop o Claude Desktop / Cowork**, il server MCP è il ponte standard ideale.

Per questo PubRadar include già **`mcp/server.py`**: un server **Stdio JSON-RPC 2.0 a zero dipendenze** (compatibile sia con newline-delimited JSON sia con framing `Content-Length`) che espone **10 tool nativi**:

`search_and_match_venues`, `list_venues`, `get_venue_details`, `archive_venue`, `restore_venue`, `list_papers`, `upsert_paper`, `save_ai_paper_evaluation`, `export_active_ics`, `get_verification_status`.

Esempio di configurazione (vedi anche `mcp/mcp_config.example.json`):

- **Antigravity Desktop**: `~/.gemini/config/mcp_config.json`
- **Claude Desktop / Cowork**: `~/Library/Application Support/Claude/claude_desktop_config.json` (macOS) oppure `%APPDATA%\Claude\claude_desktop_config.json` (Windows)

```json
{
  "mcpServers": {
    "pub-radar": {
      "command": "python3",
      "args": ["/PERCORSO/ASSOLUTO/A/pub-radar/mcp/server.py"]
    }
  }
}
```

---

## CLI & Verifica manuale

```bash
# Matching da terminale
python3 scripts/pubradar_cli.py match \
  --query "bio-inspired impedance control for industrial peg-in-hole" \
  --theoretical 40 --applied 85 --industrial 80

# Archivia / Ripristina una sede
python3 scripts/pubradar_cli.py archive aim-2027 --reason "Fuori scope"
python3 scripts/pubradar_cli.py restore aim-2027

# Esporta .ics (esclude automaticamente le archiviate)
python3 scripts/pubradar_cli.py export-ics --out pubradar-attive.ics

# Dry-run della verifica URL ufficiali
python3 scripts/verify_venues.py --dry-run --limit 5
```

---

## Struttura del repository

```text
pub-radar/
├── data/
│   ├── venues.json                  # 54 sedi verificate (CFP, APC, ranking, Aims & Scope, link)
│   ├── workspace.sample.json        # Workspace dimostrativo anonimo
│   └── verification_report.json     # Report settimanale aggiornato da GitHub Actions
├── scripts/
│   ├── matcher_engine.py            # Motore BM25 + sinonimi IT/EN + Cosine T/A/I + Cascade + ICS
│   ├── verify_venues.py             # Verificatore HTTP concorrente (stdlib Python)
│   └── pubradar_cli.py              # CLI completa
├── mcp/
│   ├── server.py                    # Server Stdio MCP zero-dipendenze (10 tool)
│   └── mcp_config.example.json      # Config pronte per Antigravity e Claude Desktop/Cowork
├── server/local_server.mjs          # Server desktop Node zero-dipendenze (dist + /api/*)
├── src/                             # Frontend Vanilla JS + Vanilla CSS (Vite)
├── desktop/                         # Launcher macOS/Linux/Windows + wrapper Electron opzionale
├── .agents/skills/pub-radar/        # Workspace Skill per valutazione paper in chat Antigravity
└── .github/workflows/               # Verifica settimanale + deploy GitHub Pages
```

---

## Nota sulla qualità dei dati

Le scadenze `is_tbd: true` sono finestre storiche stimate in attesa del CFP ufficiale; alcuni portali (es. Elsevier/Wiley/Cloudflare) possono restituire HTTP 403 ai bot automatici e vengono marcati come `unreachable` senza sovrascrivere i dati verificati manualmente. Verificare sempre la pagina ufficiale collegata prima della sottomissione finale.
