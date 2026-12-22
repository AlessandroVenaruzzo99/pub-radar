---
name: pub-radar
description: Evaluate research papers, abstracts, or code repositories against PubRadar conferences and APC-free journals, compute Prestige-First Cascade strategies, archive/restore venues, and export ICS calendars.
---

# PubRadar — AI Submission Strategist

Use this skill when the user shares a manuscript (PDF/LaTeX/abstract), links a repository, or asks where to submit a paper, when to start working, or to archive/restore a conference or journal.

## Workflow

1. **Assess the manuscript or repository**
   - Extract: title, core contribution, keywords/topics, estimated weeks until ready (`ready_in_weeks`), and **Theoretical / Applied / Industrial** weights (`0–100`).
   - Score objectively (0–100):
     - **Novelty**: originality vs. current SOTA in the venue's community.
     - **Methodological rigor**: formal formulation, baselines, ablations, reproducibility.
     - **Experimental evidence**: real hardware vs. sim-only, statistical significance, industrial validation.

2. **Run PubRadar Smart Matcher**
   Use the CLI (or MCP tool `search_and_match_venues` if connected):
   ```bash
   python3 scripts/pubradar_cli.py match \
     --query "<abstract or core keywords>" \
     --topics "<comma,separated,tags>" \
     --theoretical <0-100> --applied <0-100> --industrial <0-100> \
     --ready-weeks <N> --top-k 12
   ```
   - Never fabricate deadlines or rankings: cite strictly from `data/venues.json` / `scripts/pubradar_cli.py details <venue_id>`.
   - Highlight warnings (`⚠️`), estimated (`is_tbd: true`) dates, APC waiver expiration dates, and CRUI-CARE eligibility.

3. **Recommend a Prestige-First Cascade Ladder**
   - **Tier 1 (Flagship)**: highest prestigious venue where the paper has realistic competitiveness given novelty and experiments.
   - **Tier 2 (Strong Target)**: solid ICORE A / Q1 / high-fit backup if rejected at Tier 1.
   - **Tier 3 (Fallback / APC-Free)**: indexed Diamond OA or active APC-waiver journal ensuring zero-cost publication.
   - Clearly explain **why** each venue fits using the official Aims & Scope excerpts and what to strengthen before submission.

4. **Persist back to PubRadar**
   - Create or update the paper record:
     ```bash
     python3 scripts/pubradar_cli.py paper-upsert --json '<JSON>'
     ```
   - Save the AI evaluation and optionally apply the Cascade Ladder:
     ```bash
     python3 scripts/pubradar_cli.py ai-eval <paper_id> \
       --novelty <N> --methodology <M> --experimental <E> \
       --summary "<concise evaluation in English (or the user's preferred language)>" \
       --cascade "<tier1_id>,<tier2_id>,<tier3_id>" \
       --apply-cascade
     ```

5. **Venue lifecycle & calendar**
   - Archive unwanted venues: `python3 scripts/pubradar_cli.py archive <venue_id> --reason "<reason>"`
   - Restore venues: `python3 scripts/pubradar_cli.py restore <venue_id>`
   - Export active ICS (excluding archived venues): `python3 scripts/pubradar_cli.py export-ics --out pubradar-active.ics`
   - Never include private NDA details or confidential repository IDs when pushing changes to the public `pub-radar` repo.
