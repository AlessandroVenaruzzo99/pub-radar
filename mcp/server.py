#!/usr/bin/env python3
"""Zero-dependency Stdio JSON-RPC 2.0 MCP server for PubRadar (Python 3.12 stdlib only).

Supports both newline-delimited JSON and Content-Length framed JSON-RPC 2.0 so it works
seamlessly with Antigravity, Claude Desktop / Cowork / Claude Code, ChatGPT Desktop / Web / Codex CLI,
Cursor, and MCP Inspector.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

MCP_DIR = Path(__file__).resolve().parent
ROOT = MCP_DIR.parent
SCRIPTS_DIR = ROOT / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from matcher_engine import (  # noqa: E402
    compute_milestones,
    export_ics,
    match_venues,
    venue_acceptance_summary,
)
from pubradar_cli import (  # noqa: E402
    _compact_match,
    archive_venue_by_id,
    batch_upsert_custom_venues_records,
    configure_workspace_domain_record,
    delete_custom_venue_by_id,
    get_all_venues,
    get_archived_map,
    load_verification_report,
    load_workspace,
    restore_venue_by_id,
    save_ai_evaluation,
    upsert_custom_venue_record,
    upsert_paper_record,
)

SERVER_INFO = {
    "name": "pub-radar",
    "version": "1.3.0",
}

PROTOCOL_VERSION = "2024-11-05"

VENUE_OBJECT_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "id": {"type": "string", "description": "Optional stable ID (auto-slugged from short_name if omitted)."},
        "short_name": {"type": "string", "description": "Short label, e.g. 'ISMB 2027' or 'GigaScience'."},
        "name": {"type": "string", "description": "Full official conference or journal name."},
        "type": {"type": "string", "enum": ["conference", "journal"]},
        "category": {
            "type": "string",
            "enum": ["conference", "apc_waiver_indexed", "apc_waiver_emerging", "diamond_oa", "crui_subscription", "anti_trap"],
        },
        "publisher": {"type": "string"},
        "location": {"type": "string"},
        "event_dates": {"type": "string"},
        "paper_deadline": {"type": "string", "description": "YYYY-MM-DD or null for rolling journals."},
        "abstract_deadline": {"type": "string"},
        "is_tbd": {"type": "boolean"},
        "deadline_note": {"type": "string"},
        "apc_model": {
            "type": "string",
            "enum": ["conference_registration", "waiver_deadline", "diamond_oa", "subscription_free", "crui_care", "paid_oa"],
        },
        "current_cost_label": {"type": "string", "description": "e.g. 'Diamond OA — USD 0' or 'Waived until 2027-06-30'."},
        "waiver_deadline": {"type": "string"},
        "tier": {"type": "integer", "minimum": 1, "maximum": 3},
        "community_label": {"type": "string", "description": "e.g. 'ICORE A* / JCR Q1'."},
        "indexed_scopus": {"type": "boolean"},
        "indexed_wos": {"type": "boolean"},
        "indexed_doaj": {"type": "boolean"},
        "jcr_quartile": {"type": "string"},
        "scopus_quartile": {"type": "string"},
        "icore_2026": {"type": "string"},
        "orientation": {
            "type": "object",
            "properties": {
                "theoretical": {"type": "number", "minimum": 0, "maximum": 100},
                "applied": {"type": "number", "minimum": 0, "maximum": 100},
                "industrial": {"type": "number", "minimum": 0, "maximum": 100},
            },
        },
        "selectivity": {"type": "string", "enum": ["very_high", "high", "medium_high", "medium"]},
        "acceptance_rate": {
            "type": "object",
            "properties": {
                "pct": {"type": ["number", "null"]},
                "display": {"type": ["string", "null"]},
                "year": {"type": ["string", "null"]},
                "as_of": {"type": ["string", "null"]},
                "basis": {"type": "string"},
                "source_url": {"type": ["string", "null"]},
                "verified": {"type": "boolean"},
                "exact": {"type": "boolean"},
            },
        },
        "topics": {"type": "array", "items": {"type": "string"}, "description": "Lowercase tags used for matching & dynamic Quick Topics."},
        "aims_scope": {"type": "string", "description": "Official Aims & Scope or CFP summary used by BM25 Smart Matcher."},
        "procedure_checklist": {"type": "array", "items": {"type": "string"}},
        "links": {
            "type": "object",
            "properties": {
                "homepage": {"type": "string"},
                "cfp_or_scope": {"type": "string"},
                "guidelines_or_apc": {"type": "string"},
                "indexing": {"type": "string"},
            },
        },
        "verify_url": {"type": "string"},
        "expected_patterns": {"type": "array", "items": {"type": "string"}},
        "warning": {"type": "string"},
    },
    "required": ["short_name", "name", "type"],
}

TOOLS: list[dict[str, Any]] = [
    {
        "name": "search_and_match_venues",
        "annotations": {"readOnlyHint": True},
        "description": (
            "Search and rank conferences and APC-free journals against a paper topic, keywords, or abstract "
            "plus Theoretical / Applied / Industrial weights (0-100). Returns matched official Aims & Scope "
            "excerpts, exact official historical acceptance rates with reference date (or conservative 10% worst-case ranges when uncertain/unpublished), 'when to start' milestones, and a Prestige-First Cascade Ladder."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "Paper topic, keywords, or abstract (IT or EN)."},
                "topics": {"type": "array", "items": {"type": "string"}, "description": "Optional topic tags."},
                "theoretical": {"type": "number", "minimum": 0, "maximum": 100, "default": 50},
                "applied": {"type": "number", "minimum": 0, "maximum": 100, "default": 80},
                "industrial": {"type": "number", "minimum": 0, "maximum": 100, "default": 50},
                "venue_type": {"type": "string", "enum": ["all", "conference", "journal"], "default": "all"},
                "budget_mode": {"type": "string", "enum": ["all", "free_only"], "default": "all"},
                "require_indexed": {"type": "string", "enum": ["any", "scopus", "wos"], "default": "any"},
                "ready_in_weeks": {"type": "integer", "minimum": 0, "default": 8},
                "top_k": {"type": "integer", "minimum": 1, "maximum": 50, "default": 10},
                "include_anti_trap": {"type": "boolean", "default": False},
            },
            "required": ["query"],
        },
    },
    {
        "name": "list_venues",
        "annotations": {"readOnlyHint": True},
        "description": "List PubRadar venues (conferences, APC-waiver journals, Diamond OA, CRUI-CARE, anti-trap) with deadlines, ranking labels, and verified official acceptance rates ('Not published' when unavailable).",
        "inputSchema": {
            "type": "object",
            "properties": {
                "category": {
                    "type": "string",
                    "enum": ["all", "conference", "apc_waiver_indexed", "apc_waiver_emerging", "diamond_oa", "crui_subscription", "anti_trap"],
                    "default": "all",
                },
                "venue_type": {"type": "string", "enum": ["all", "conference", "journal"], "default": "all"},
                "include_archived": {"type": "boolean", "default": False},
            },
        },
    },
    {
        "name": "get_venue_details",
        "annotations": {"readOnlyHint": True},
        "description": "Return full verified metadata, official Aims & Scope, links, APC terms, rankings, verified official historical acceptance rate ('Not published' when unavailable), checklist, and submission milestones for a venue ID.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "venue_id": {"type": "string", "description": "PubRadar venue ID (e.g., iros-2027, birob, corl-2027, or custom-*)."},
            },
            "required": ["venue_id"],
        },
    },
    {
        "name": "upsert_custom_venue",
        "description": "Create or update a verified conference or journal in the user's local PubRadar workspace (custom_venues), immediately making it available in Smart Matcher, Overview, dynamic Quick Topics, and .ics export.",
        "inputSchema": VENUE_OBJECT_SCHEMA,
    },
    {
        "name": "batch_upsert_custom_venues",
        "description": "Bulk create or update multiple verified conferences and journals in one atomic write — ideal for onboarding PubRadar to a new research domain.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "venues": {
                    "type": "array",
                    "items": VENUE_OBJECT_SCHEMA,
                    "description": "Non-empty list of verified venue objects to create or update.",
                },
            },
            "required": ["venues"],
        },
    },
    {
        "name": "delete_custom_venue",
        "description": "Permanently delete a custom venue from custom_venues in the local PubRadar workspace.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "venue_id": {"type": "string", "description": "ID of the custom venue to delete permanently."},
            },
            "required": ["venue_id"],
        },
    },
    {
        "name": "configure_workspace_domain",
        "description": "Configure the researcher's active research domain, toggle the bundled Robotics & AI starter pack (use_default_catalog: false hides it cleanly without cluttering Archive), and optionally clear demo papers, archived entries, or custom venues.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "research_domain": {"type": "string", "description": "e.g. 'Bioinformatics', 'Physics', 'Cybersecurity', 'Economics'."},
                "use_default_catalog": {"type": "boolean", "description": "Set false to hide the bundled Robotics & AI starter pack."},
                "name": {"type": "string"},
                "affiliation": {"type": "string"},
                "default_lead_weeks": {"type": "integer", "minimum": 2, "maximum": 24},
                "clear_papers": {"type": "boolean", "default": False},
                "clear_archived": {"type": "boolean", "default": False},
                "clear_custom_venues": {"type": "boolean", "default": False},
            },
        },
    },
    {
        "name": "archive_venue",
        "description": "Archive/remove a conference or journal from active radar, matching, and ICS exports (reversible with restore_venue).",
        "inputSchema": {
            "type": "object",
            "properties": {
                "venue_id": {"type": "string"},
                "reason": {"type": "string", "default": "Archived via MCP"},
            },
            "required": ["venue_id"],
        },
    },
    {
        "name": "restore_venue",
        "description": "Restore a previously archived conference or journal back into active radar, matching, and ICS exports.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "venue_id": {"type": "string"},
            },
            "required": ["venue_id"],
        },
    },
    {
        "name": "list_papers",
        "annotations": {"readOnlyHint": True},
        "description": "List all papers saved in the local PubRadar workspace along with their Cascade Ladders and AI evaluations.",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "upsert_paper",
        "description": "Create or update a paper record in the local PubRadar workspace (title, abstract, topics, theoretical/applied/industrial orientation, ready_in_weeks, cascade).",
        "inputSchema": {
            "type": "object",
            "properties": {
                "id": {"type": "string"},
                "title": {"type": "string"},
                "abstract": {"type": "string"},
                "repo_url": {"type": "string"},
                "topics": {"type": "array", "items": {"type": "string"}},
                "orientation": {
                    "type": "object",
                    "properties": {
                        "theoretical": {"type": "number", "minimum": 0, "maximum": 100},
                        "applied": {"type": "number", "minimum": 0, "maximum": 100},
                        "industrial": {"type": "number", "minimum": 0, "maximum": 100},
                    },
                },
                "ready_in_weeks": {"type": "integer", "minimum": 0},
                "stage": {"type": "string", "enum": ["idea", "experiments", "drafting", "manuscript", "submitted", "revision", "accepted"]},
                "target_venue_id": {"type": "string"},
                "cascade": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "tier": {"type": "integer"},
                            "venue_id": {"type": "string"},
                            "status": {"type": "string"},
                            "notes": {"type": "string"},
                        },
                        "required": ["venue_id"],
                    },
                },
            },
            "required": ["title"],
        },
    },
    {
        "name": "save_ai_paper_evaluation",
        "description": "Save a novelty, methodological, and experimental AI evaluation plus a recommended Prestige-First Cascade Ladder directly onto a saved paper.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "paper_id": {"type": "string"},
                "novelty_score": {"type": "integer", "minimum": 0, "maximum": 100},
                "methodological_score": {"type": "integer", "minimum": 0, "maximum": 100},
                "experimental_score": {"type": "integer", "minimum": 0, "maximum": 100},
                "summary": {"type": "string"},
                "recommended_cascade": {"type": "array", "items": {"type": "string"}},
                "source": {"type": "string", "default": "mcp-assistant"},
                "apply_cascade": {"type": "boolean", "default": False},
            },
            "required": ["paper_id", "novelty_score", "methodological_score", "experimental_score", "summary", "recommended_cascade"],
        },
    },
    {
        "name": "export_active_ics",
        "description": "Generate an RFC-5545 .ics calendar payload for active (non-archived) venues and milestones.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "only_venue_ids": {"type": "array", "items": {"type": "string"}},
                "include_milestones": {"type": "boolean", "default": True},
                "output_path": {"type": "string", "description": "Optional local path to save the .ics file."},
            },
        },
    },
    {
        "name": "get_verification_status",
        "annotations": {"readOnlyHint": True},
        "description": "Return the latest autonomous weekly verification report summary and urgent/changed/expired venues.",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "search",
        "annotations": {"readOnlyHint": True},
        "description": (
            "OpenAI ChatGPT Connectors / Deep Research compatible search across active PubRadar venues "
            "and saved papers. Returns {results: [{id, title, url}]} for citation-backed retrieval with fetch."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "Search query matching venues, scopes, topics, or saved papers."},
            },
            "required": ["query"],
        },
    },
    {
        "name": "fetch",
        "annotations": {"readOnlyHint": True},
        "description": (
            "OpenAI ChatGPT Connectors / Deep Research compatible document fetch for a PubRadar venue or paper ID "
            "(accepts 'venue:<id>', 'paper:<id>', or a raw ID). Returns {id, title, text, url, metadata}."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "id": {"type": "string", "description": "Document ID returned by search (e.g., 'venue:iros-2027' or 'paper:<id>')."},
            },
            "required": ["id"],
        },
    },
]


DEFAULT_CANONICAL_BASE = "https://alessandrovenaruzzo99.github.io/pub-radar/"


def _canonical_venue_url(v: dict[str, Any]) -> str:
    links = v.get("links") or {}
    for key in ("cfp_or_scope", "homepage", "guidelines_or_apc", "indexing"):
        val = str(links.get(key) or "").strip()
        if val.startswith("http://") or val.startswith("https://"):
            return val
    return f"{DEFAULT_CANONICAL_BASE}#venue-{v['id']}"


def _canonical_paper_url(p: dict[str, Any]) -> str:
    repo_url = str(p.get("repo_url") or "").strip()
    if repo_url.startswith("http://") or repo_url.startswith("https://"):
        return repo_url
    return f"{DEFAULT_CANONICAL_BASE}#paper-{p['id']}"


def _openai_search(
    query: str,
    venues: list[dict[str, Any]],
    archived_ids: set[str],
    papers: list[dict[str, Any]],
) -> dict[str, Any]:
    q = str(query or "").strip()
    results: list[dict[str, str]] = []

    matched = match_venues(
        venues=venues,
        query=q,
        archived_ids=archived_ids,
        top_k=10,
    )
    venue_hits = [r["venue"] for r in matched.get("results", [])]
    if not venue_hits:
        venue_hits = [
            v for v in venues if v["id"] not in archived_ids and v.get("category") != "anti_trap"
        ][:5]

    for v in venue_hits:
        rank_label = (v.get("rankings") or {}).get("community_label") or v.get("category", "")
        results.append({
            "id": f"venue:{v['id']}",
            "title": f"{v['short_name']} — {v['name']} ({rank_label})",
            "url": _canonical_venue_url(v),
        })

    q_lower = q.lower()
    tokens = [tok for tok in q_lower.replace(",", " ").split() if len(tok) >= 2]
    for p in papers:
        haystack = " ".join([
            str(p.get("title") or ""),
            str(p.get("abstract") or ""),
            " ".join(str(t) for t in (p.get("topics") or [])),
        ]).lower()
        if not q_lower or q_lower in haystack or any(tok in haystack for tok in tokens):
            results.append({
                "id": f"paper:{p['id']}",
                "title": f"Paper: {p.get('title', p['id'])}",
                "url": _canonical_paper_url(p),
            })

    return {"results": results}


def _openai_fetch(
    doc_id: str,
    venues: list[dict[str, Any]],
    archived_ids: set[str],
    papers: list[dict[str, Any]],
) -> dict[str, Any]:
    raw_id = str(doc_id or "").strip()
    if not raw_id:
        raise ValueError("Document ID is required")

    target_kind: str | None = None
    lookup_id = raw_id
    if raw_id.startswith("venue:"):
        target_kind = "venue"
        lookup_id = raw_id.split(":", 1)[1]
    elif raw_id.startswith("paper:"):
        target_kind = "paper"
        lookup_id = raw_id.split(":", 1)[1]

    if target_kind in (None, "venue"):
        v = next((x for x in venues if x["id"] == lookup_id), None)
        if v:
            ms = compute_milestones(v)
            acc = venue_acceptance_summary(v)
            rankings = v.get("rankings") or {}
            apc = v.get("apc") or {}
            links = v.get("links") or {}
            acc_text = (
                f"{acc['display']} (exact official, as of {acc.get('as_of') or 'N/A'})"
                if acc.get("is_exact")
                else f"{acc.get('display') or 'Not officially published'} (conservative 10% worst-case range: {acc.get('band')})"
            )
            indexing_flags = ", ".join([
                f"Scopus={'yes' if rankings.get('indexed_scopus') else 'no'}",
                f"WoS={'yes' if rankings.get('indexed_wos') else 'no'}",
                f"DOAJ={'yes' if rankings.get('indexed_doaj') else 'no'}",
            ])
            lines = [
                f"{v['short_name']} — {v['name']}",
                f"Type: {v.get('type')} | Category: {v.get('category')} | Publisher: {v.get('publisher') or 'N/A'}",
                f"Ranking: {rankings.get('community_label') or 'N/A'} (Tier {rankings.get('tier', 'N/A')}) | Indexing: {indexing_flags}",
                f"Paper / Waiver Deadline: {ms.get('paper_deadline') or 'Rolling / TBD'} | Start by: {ms.get('start_by') or 'N/A'}",
                f"APC / Cost: {apc.get('current_cost_label') or apc.get('model') or 'N/A'}",
                f"Acceptance Rate: {acc_text}",
                f"Location: {v.get('location') or 'N/A'} | Event Dates: {v.get('event_dates') or 'N/A'}",
                "",
                "Official Aims & Scope / CFP:",
                str(v.get("aims_scope") or "No description provided."),
            ]
            if v.get("topics"):
                lines.extend(["", f"Topics: {', '.join(str(t) for t in v['topics'])}"])
            if v.get("procedure_checklist"):
                lines.extend(["", "Submission Checklist:"])
                for item in v["procedure_checklist"]:
                    lines.append(f"- {item}")
            link_lines = [f"- {k}: {val}" for k, val in links.items() if val]
            if link_lines:
                lines.extend(["", "Official Links:", *link_lines])

            return {
                "id": f"venue:{v['id']}",
                "title": f"{v['short_name']} — {v['name']}",
                "text": "\n".join(lines),
                "url": _canonical_venue_url(v),
                "metadata": {
                    "kind": "venue",
                    "venue_id": v["id"],
                    "type": v.get("type"),
                    "category": v.get("category"),
                    "tier": rankings.get("tier"),
                    "paper_deadline": ms.get("paper_deadline"),
                    "start_by": ms.get("start_by"),
                    "archived": v["id"] in archived_ids,
                    "acceptance_rate": v.get("acceptance_rate"),
                    "indexed_scopus": rankings.get("indexed_scopus"),
                    "indexed_wos": rankings.get("indexed_wos"),
                    "indexed_doaj": rankings.get("indexed_doaj"),
                },
            }

    if target_kind in (None, "paper"):
        p = next((x for x in papers if x["id"] == lookup_id), None)
        if p:
            orient = p.get("orientation") or {}
            lines = [
                f"Paper: {p.get('title', p['id'])}",
                f"Stage: {p.get('stage') or 'idea'} | Ready in: {p.get('ready_in_weeks', 'N/A')} weeks",
                f"Orientation (T/A/I): {orient.get('theoretical', 50)} / {orient.get('applied', 50)} / {orient.get('industrial', 50)}",
                f"Topics: {', '.join(str(t) for t in (p.get('topics') or [])) or 'N/A'}",
                "",
                "Abstract:",
                str(p.get("abstract") or "No abstract provided."),
            ]
            cascade = p.get("cascade") or []
            if cascade:
                lines.extend(["", "Cascade Ladder:"])
                for step in cascade:
                    lines.append(
                        f"- Tier {step.get('tier', '?')}: {step.get('venue_id')} [{step.get('status', 'queued')}] {step.get('notes') or ''}".strip()
                    )
            ai_eval = p.get("ai_evaluation")
            if isinstance(ai_eval, dict):
                lines.extend([
                    "",
                    (
                        f"AI Evaluation ({ai_eval.get('source', 'mcp')}): "
                        f"Novelty={ai_eval.get('novelty_score')}/100, "
                        f"Methodology={ai_eval.get('methodological_score')}/100, "
                        f"Experiments={ai_eval.get('experimental_score')}/100"
                    ),
                    str(ai_eval.get("summary") or ""),
                ])
            return {
                "id": f"paper:{p['id']}",
                "title": p.get("title", p["id"]),
                "text": "\n".join(lines),
                "url": _canonical_paper_url(p),
                "metadata": {
                    "kind": "paper",
                    "paper_id": p["id"],
                    "stage": p.get("stage"),
                    "target_venue_id": p.get("target_venue_id"),
                },
            }

    raise ValueError(f"Document not found: {raw_id}")


def call_tool(name: str, args: dict[str, Any]) -> Any:
    ws = load_workspace()
    _, venues = get_all_venues(ws)
    archived_map = get_archived_map(ws)
    archived_ids = set(archived_map.keys())

    if name == "search_and_match_venues":
        res = match_venues(
            venues=venues,
            query=str(args.get("query", "")),
            topics=list(args.get("topics") or []),
            orientation={
                "theoretical": float(args.get("theoretical", 50)),
                "applied": float(args.get("applied", 80)),
                "industrial": float(args.get("industrial", 50)),
            },
            venue_type=str(args.get("venue_type", "all")),
            budget_mode=str(args.get("budget_mode", "all")),
            require_indexed=str(args.get("require_indexed", "any")),
            ready_in_weeks=int(args.get("ready_in_weeks", 8)),
            archived_ids=archived_ids,
            include_anti_trap=bool(args.get("include_anti_trap", False)),
            top_k=int(args.get("top_k", 10)),
        )
        return _compact_match(res)

    if name == "list_venues":
        category = str(args.get("category", "all"))
        venue_type = str(args.get("venue_type", "all"))
        include_archived = bool(args.get("include_archived", False))
        rows = []
        for v in venues:
            if not include_archived and v["id"] in archived_ids:
                continue
            if category != "all" and v.get("category") != category:
                continue
            if venue_type != "all" and v.get("type") != venue_type:
                continue
            ms = compute_milestones(v)
            rows.append({
                "id": v["id"],
                "short_name": v["short_name"],
                "name": v["name"],
                "category": v["category"],
                "type": v["type"],
                "archived": v["id"] in archived_ids,
                "community_label": v["rankings"].get("community_label"),
                "cost_label": v["apc"].get("current_cost_label"),
                "acceptance_rate": v.get("acceptance_rate"),
                "paper_deadline": ms["paper_deadline"],
                "start_by": ms["start_by"],
                "urgency_label": ms["urgency_label"],
                "verification_status": v.get("verification", {}).get("status"),
            })
        return {"count": len(rows), "archived_count": len(archived_ids), "venues": rows}

    if name == "get_venue_details":
        vid = str(args.get("venue_id", ""))
        v = next((x for x in venues if x["id"] == vid), None)
        if not v:
            raise ValueError(f"Venue not found: {vid}")
        return {
            "venue": v,
            "archived": vid in archived_ids,
            "archive_entry": archived_map.get(vid),
            "milestones": compute_milestones(v),
        }

    if name == "upsert_custom_venue":
        return upsert_custom_venue_record(args)

    if name == "batch_upsert_custom_venues":
        return batch_upsert_custom_venues_records(list(args.get("venues") or []))

    if name == "delete_custom_venue":
        return delete_custom_venue_by_id(str(args["venue_id"]))

    if name == "configure_workspace_domain":
        return configure_workspace_domain_record(args)

    if name == "archive_venue":
        return archive_venue_by_id(str(args["venue_id"]), str(args.get("reason", "Archived via MCP")))

    if name == "restore_venue":
        return restore_venue_by_id(str(args["venue_id"]))

    if name == "list_papers":
        return {"count": len(ws.get("papers", [])), "papers": ws.get("papers", [])}

    if name == "upsert_paper":
        return upsert_paper_record(args)

    if name == "save_ai_paper_evaluation":
        return save_ai_evaluation(
            paper_id=str(args["paper_id"]),
            novelty_score=int(args["novelty_score"]),
            methodological_score=int(args["methodological_score"]),
            experimental_score=int(args["experimental_score"]),
            summary=str(args["summary"]),
            recommended_cascade=list(args["recommended_cascade"]),
            source=str(args.get("source", "mcp-assistant")),
            apply_cascade=bool(args.get("apply_cascade", False)),
        )

    if name == "export_active_ics":
        only_list = args.get("only_venue_ids")
        only_ids = set(only_list) if only_list else None
        ics_text = export_ics(
            venues=venues,
            archived_ids=archived_ids,
            only_venue_ids=only_ids,
            include_milestones=bool(args.get("include_milestones", True)),
        )
        out_path_str = args.get("output_path")
        if out_path_str:
            out_path = Path(out_path_str)
            out_path.parent.mkdir(parents=True, exist_ok=True)
            out_path.write_bytes(ics_text.encode("utf-8"))
            return {"status": "exported", "path": str(out_path), "bytes": len(ics_text.encode("utf-8"))}
        return {"status": "ok", "event_count": ics_text.count("BEGIN:VEVENT"), "ics": ics_text}

    if name == "get_verification_status":
        report = load_verification_report()
        flagged = [
            {"id": it.get("id"), "short_name": it.get("short_name"), "status": it.get("status"), "message": it.get("message")}
            for it in report.get("items", [])
            if it.get("status") in {"urgent", "expired", "changed", "warning"}
        ]
        return {
            "generated_at": report.get("generated_at"),
            "mode": report.get("mode"),
            "total_venues": report.get("total_venues"),
            "summary": report.get("summary"),
            "notes": report.get("notes"),
            "flagged_count": len(flagged),
            "flagged": flagged[:25],
        }

    if name == "search":
        return _openai_search(
            query=str(args.get("query", "")),
            venues=venues,
            archived_ids=archived_ids,
            papers=list(ws.get("papers") or []),
        )

    if name == "fetch":
        return _openai_fetch(
            doc_id=str(args.get("id", "")),
            venues=venues,
            archived_ids=archived_ids,
            papers=list(ws.get("papers") or []),
        )

    raise KeyError(f"Unknown tool: {name}")


def read_message() -> tuple[dict[str, Any] | None, str]:
    """Read one JSON-RPC message in either Content-Length or newline-delimited framing."""
    stream = sys.stdin.buffer
    while True:
        line = stream.readline()
        if not line:
            return None, "newline"
        stripped = line.strip()
        if not stripped:
            continue
        if stripped.lower().startswith(b"content-length:"):
            length = int(stripped.split(b":", 1)[1].strip())
            # Consume remaining headers up to blank line
            while True:
                hdr = stream.readline()
                if not hdr or hdr.strip() == b"":
                    break
            body = stream.read(length)
            if not body:
                return None, "content-length"
            return json.loads(body.decode("utf-8")), "content-length"
        return json.loads(stripped.decode("utf-8")), "newline"


def write_message(msg: dict[str, Any], framing: str) -> None:
    payload = json.dumps(msg, ensure_ascii=False).encode("utf-8")
    out = sys.stdout.buffer
    if framing == "content-length":
        header = f"Content-Length: {len(payload)}\r\n\r\n".encode("ascii")
        out.write(header + payload)
    else:
        out.write(payload + b"\n")
    out.flush()


def handle_request(req: dict[str, Any]) -> dict[str, Any] | None:
    method = req.get("method")
    msg_id = req.get("id")
    params = req.get("params") or {}

    # Notifications have no id and expect no response
    if msg_id is None:
        return None

    if method == "initialize":
        requested_ver = params.get("protocolVersion") or PROTOCOL_VERSION
        return {
            "jsonrpc": "2.0",
            "id": msg_id,
            "result": {
                "protocolVersion": requested_ver if isinstance(requested_ver, str) else PROTOCOL_VERSION,
                "capabilities": {"tools": {"listChanged": False}},
                "serverInfo": SERVER_INFO,
            },
        }

    if method == "ping":
        return {"jsonrpc": "2.0", "id": msg_id, "result": {}}

    if method == "tools/list":
        return {"jsonrpc": "2.0", "id": msg_id, "result": {"tools": TOOLS}}

    if method == "tools/call":
        tool_name = params.get("name", "")
        tool_args = params.get("arguments") or {}
        try:
            data = call_tool(tool_name, tool_args)
            result_payload: dict[str, Any] = {
                "content": [{"type": "text", "text": json.dumps(data, ensure_ascii=False, indent=2)}],
                "isError": False,
            }
            if isinstance(data, dict):
                result_payload["structuredContent"] = data
            return {
                "jsonrpc": "2.0",
                "id": msg_id,
                "result": result_payload,
            }
        except Exception as exc:  # noqa: BLE001
            return {
                "jsonrpc": "2.0",
                "id": msg_id,
                "result": {
                    "content": [{"type": "text", "text": json.dumps({"error": str(exc)}, ensure_ascii=False)}],
                    "isError": True,
                },
            }

    return {
        "jsonrpc": "2.0",
        "id": msg_id,
        "error": {"code": -32601, "message": f"Method not found: {method}"},
    }


def main() -> int:
    while True:
        try:
            req, framing = read_message()
        except Exception as exc:  # noqa: BLE001
            sys.stderr.write(f"[pub-radar-mcp] parse error: {exc}\n")
            sys.stderr.flush()
            continue
        if req is None:
            break
        resp = handle_request(req)
        if resp is not None:
            write_message(resp, framing)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
