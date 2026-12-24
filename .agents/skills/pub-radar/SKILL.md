---
name: pub-radar
description: Onboard any research domain (search and load verified conferences and APC-free journals via MCP), evaluate research papers or repositories against PubRadar venues, compute Prestige-First Cascade strategies, archive/restore venues, and export ICS calendars.
---

# PubRadar — Multi-Domain AI Publication Strategist

Use this skill when the user wants to set up PubRadar for a new research field, shares a manuscript (PDF/LaTeX/abstract), links a repository, or asks where to submit a paper, when to start working, or to manage conferences and journals.

## Workflow A — Onboarding a New Research Domain (Any Field)

Use this workflow when a researcher works outside the bundled Robotics & AI starter pack (e.g., Bioinformatics, Physics, Medicine, Cybersecurity, Economics, NLP, Materials Science).

1. **Confirm the target domain**
   - Ask or infer the researcher's domain, subfield keywords, indexing requirements (Scopus, Web of Science, PubMed, DOAJ), and budget preference (APC-free, Diamond OA, institutional agreements, conferences).

2. **Switch the workspace to the new domain**
   - Call MCP tool `configure_workspace_domain` (or CLI `python3 scripts/pubradar_cli.py domain-config`):
     - `research_domain`: e.g. `"Bioinformatics"`
     - `use_default_catalog`: `false` (hides the bundled Robotics & AI pack cleanly without polluting Archive — set `true` only if the user explicitly wants to keep it)
     - `clear_papers`: `true`, `clear_archived`: `true` (only when initializing a fresh blank workspace)

3. **Research verified primary sources (ZERO hallucinations)**
   - For every conference or journal to add, verify directly from official sources:
     - Official homepage, CFP / *Aims & Scope* description, and author guidelines / APC policy URL
     - Official deadlines (`paper_deadline`, `abstract_deadline`, `waiver_deadline`) — mark `is_tbd: true` if estimating from prior edition
     - Verified indexing (`indexed_scopus`, `indexed_wos`, `indexed_doaj`, quartiles, ICORE/CORE rank)
     - Official historical acceptance rate (`pct`, `as_of`, `source_url`, `verified: true`, `exact: true`) **only** from primary sources; otherwise set `pct: null`, `verified: false`, `exact: false` (PubRadar will display a conservative 10% worst-case range)
     - Relevant lowercase `topics` tags (these automatically power the Smart Matcher **Quick Topics** chips!)
     - Accurate `orientation` weights (`theoretical`, `applied`, `industrial`, 0–100)
     - `verify_url` and `expected_patterns` so the local verifier script can monitor future changes

4. **Load venues into PubRadar**
   - Call MCP tool `batch_upsert_custom_venues` with all verified venues in one atomic call (or `upsert_custom_venue` for single additions/updates).
   - Use `delete_custom_venue` to permanently remove obsolete custom entries.
   - Tell the user to refresh PubRadar: Overview, Catalog, dynamic Quick Topics, Smart Matcher, and `.ics` export immediately reflect the new domain.

## Workflow B — Evaluating a Paper & Building a Cascade

1. **Assess the manuscript or repository**
   - Extract: title, core contribution, keywords/topics, estimated weeks until ready (`ready_in_weeks`), and **Theoretical / Applied / Industrial** weights (`0–100`).
   - Score objectively (0–100):
     - **Novelty**: originality vs. current SOTA in the venue's community.
     - **Methodological rigor**: formal formulation, baselines, ablations, reproducibility.
     - **Experimental evidence**: real hardware/data vs. sim-only, statistical significance, industrial/clinical validation.

2. **Run PubRadar Smart Matcher**
   Use the MCP tool `search_and_match_venues` (or CLI):
   ```bash
   python3 scripts/pubradar_cli.py match \
     --query "<abstract or core keywords>" \
     --topics "<comma,separated,tags>" \
     --theoretical <0-100> --applied <0-100> --industrial <0-100> \
     --ready-weeks <N> --top-k 12
   ```
   - Never fabricate deadlines or rankings: cite strictly from `data/venues.json` / `custom_venues` / `get_venue_details`.
   - Highlight warnings, estimated (`is_tbd: true`) dates, APC waiver expiration dates, and institutional agreement eligibility.

3. **Recommend a Prestige-First Cascade Ladder**
   - **Tier 1 (Flagship)**: highest prestigious venue where the paper has realistic competitiveness given novelty and experiments.
   - **Tier 2 (Strong Target)**: solid Tier 2 / Q1 / high-fit backup if rejected at Tier 1.
   - **Tier 3 (Fallback / APC-Free)**: indexed Diamond OA or active APC-waiver journal ensuring zero-cost publication.
   - Clearly explain **why** each venue fits using the official Aims & Scope excerpts and what to strengthen before submission.

4. **Persist back to PubRadar**
   - Create or update the paper record via `upsert_paper` (or CLI `paper-upsert --json '<JSON>'`).
   - Save the AI evaluation and optionally apply the Cascade Ladder via `save_ai_paper_evaluation` (or CLI `ai-eval`):
     ```bash
     python3 scripts/pubradar_cli.py ai-eval <paper_id> \
       --novelty <N> --methodology <M> --experimental <E> \
       --summary "<concise evaluation in English (or the user's preferred language)>" \
       --cascade "<tier1_id>,<tier2_id>,<tier3_id>" \
       --apply-cascade
     ```

5. **Venue lifecycle & calendar**
   - Archive unwanted venues: `archive_venue` / `python3 scripts/pubradar_cli.py archive <venue_id> --reason "<reason>"`
   - Restore venues: `restore_venue` / `python3 scripts/pubradar_cli.py restore <venue_id>`
   - Export active ICS (excluding archived venues): `export_active_ics` / `python3 scripts/pubradar_cli.py export-ics --out pubradar-active.ics`
   - Never include private NDA details or confidential repository IDs when pushing changes to a public repo.
