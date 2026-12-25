#!/usr/bin/env python3
"""PubRadar CLI — manage venues, smart matching, paper cascades, AI evaluations, and ICS export (stdlib only)."""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any

SCRIPT_DIR = Path(__file__).resolve().parent
ROOT = SCRIPT_DIR.parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from matcher_engine import compute_milestones, export_ics, match_venues  # noqa: E402

VENUES_PATH = ROOT / "data" / "venues.json"
SAMPLE_WORKSPACE_PATH = ROOT / "data" / "workspace.sample.json"
LOCAL_WORKSPACE_PATH = ROOT / "data" / "workspace.local.json"
REPORT_PATH = ROOT / "data" / "verification_report.json"


def get_default_workspace_path() -> Path:
    env_path = os.environ.get("PUBRADAR_WORKSPACE_PATH", "").strip()
    if env_path and not (env_path.startswith("${") and env_path.endswith("}")):
        return Path(env_path).expanduser().resolve()
    return LOCAL_WORKSPACE_PATH


def today_iso() -> str:
    return date.today().isoformat()


def load_workspace(workspace_path: Path | None = None) -> dict[str, Any]:
    workspace_path = workspace_path or get_default_workspace_path()
    if not workspace_path.exists():
        if SAMPLE_WORKSPACE_PATH.exists():
            data = json.loads(SAMPLE_WORKSPACE_PATH.read_text(encoding="utf-8"))
        else:
            data = {
                "schema_version": 1,
                "researcher_profile": {
                    "name": "Researcher",
                    "affiliation": "",
                    "research_domain": "Robotics & AI",
                    "use_default_catalog": True,
                    "onboarding_dismissed": False,
                    "crui_care_enabled": False,
                    "default_lead_weeks": 8,
                    "default_reminder_minutes": 30,
                },
                "archived_venues": [],
                "custom_venues": [],
                "venue_checklists": {},
                "papers": [],
            }
        workspace_path.parent.mkdir(parents=True, exist_ok=True)
        workspace_path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        return data
    return json.loads(workspace_path.read_text(encoding="utf-8"))


def save_workspace(workspace: dict[str, Any], workspace_path: Path | None = None) -> None:
    workspace_path = workspace_path or get_default_workspace_path()
    workspace_path.parent.mkdir(parents=True, exist_ok=True)
    workspace_path.write_text(json.dumps(workspace, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def get_archived_map(workspace: dict[str, Any]) -> dict[str, dict[str, Any]]:
    result: dict[str, dict[str, Any]] = {}
    for entry in workspace.get("archived_venues", []):
        if isinstance(entry, str):
            result[entry] = {"venue_id": entry, "archived_at": None, "reason": ""}
        elif isinstance(entry, dict) and entry.get("venue_id"):
            result[entry["venue_id"]] = entry
    return result


def get_all_venues(workspace: dict[str, Any] | None = None) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    data = json.loads(VENUES_PATH.read_text(encoding="utf-8"))
    use_default = True
    if workspace is not None:
        use_default = workspace.get("researcher_profile", {}).get("use_default_catalog", True) is not False
    by_id: dict[str, dict[str, Any]] = {}
    if use_default:
        for v in data.get("venues", []):
            if v.get("id"):
                by_id[v["id"]] = v
    if workspace:
        for cv in workspace.get("custom_venues", []):
            if cv.get("id"):
                item = dict(cv)
                item["custom"] = True
                by_id[item["id"]] = item
    return data.get("categories", []), list(by_id.values())


def load_verification_report() -> dict[str, Any]:
    if not REPORT_PATH.exists():
        return {"generated_at": None, "mode": "missing", "total_venues": 0, "summary": {}, "items": []}
    return json.loads(REPORT_PATH.read_text(encoding="utf-8"))


def archive_venue_by_id(venue_id: str, reason: str = "", workspace_path: Path | None = None) -> dict[str, Any]:
    workspace_path = workspace_path or get_default_workspace_path()
    ws = load_workspace(workspace_path)
    _, venues = get_all_venues(ws)
    if not any(v["id"] == venue_id for v in venues):
        raise ValueError(f"Venue not found: {venue_id}")
    archived = get_archived_map(ws)
    if venue_id not in archived:
        entry = {
            "venue_id": venue_id,
            "archived_at": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
            "reason": reason or "Archived manually",
        }
        ws.setdefault("archived_venues", []).append(entry)
        save_workspace(ws, workspace_path)
        return {"status": "archived", "entry": entry, "archived_count": len(ws["archived_venues"])}
    return {"status": "already_archived", "entry": archived[venue_id], "archived_count": len(archived)}


def restore_venue_by_id(venue_id: str, workspace_path: Path | None = None) -> dict[str, Any]:
    workspace_path = workspace_path or get_default_workspace_path()
    ws = load_workspace(workspace_path)
    new_list = []
    removed = False
    for entry in ws.get("archived_venues", []):
        eid = entry if isinstance(entry, str) else entry.get("venue_id")
        if eid == venue_id:
            removed = True
            continue
        new_list.append(entry)
    ws["archived_venues"] = new_list
    save_workspace(ws, workspace_path)
    return {"status": "restored" if removed else "not_archived", "venue_id": venue_id, "archived_count": len(new_list)}


DEFAULT_CHECKLIST = [
    "Verify official CFP / Aims & Scope",
    "Check formatting template and page limits",
    "Upload final version before the deadline",
]


def _slugify(text: str) -> str:
    cleaned = "".join(ch if ch.isalnum() else "-" for ch in str(text or "").lower())
    parts = [p for p in cleaned.split("-") if p]
    return "-".join(parts)[:40]


def _normalize_custom_venue(payload: dict[str, Any]) -> dict[str, Any]:
    short_name = str(payload.get("short_name") or "").strip()
    name = str(payload.get("name") or "").strip()
    if not short_name or not name:
        raise ValueError("Custom venue requires both 'short_name' and 'name'.")

    raw_id = str(payload.get("id") or "").strip()
    vid = raw_id if raw_id else f"custom-{_slugify(short_name) or 'venue'}"

    vtype = str(payload.get("type") or "conference").strip()
    if vtype not in {"conference", "journal"}:
        raise ValueError("Venue 'type' must be 'conference' or 'journal'.")

    default_cat = "conference" if vtype == "conference" else "diamond_oa"
    category = str(payload.get("category") or default_cat).strip()
    valid_cats = {
        "conference",
        "apc_waiver_indexed",
        "apc_waiver_emerging",
        "diamond_oa",
        "crui_subscription",
        "anti_trap",
    }
    if category not in valid_cats:
        category = default_cat

    dl_in = payload.get("deadlines") if isinstance(payload.get("deadlines"), dict) else {}
    paper_dl = payload.get("paper_deadline") if "paper_deadline" in payload else dl_in.get("paper")
    abstract_dl = payload.get("abstract_deadline") if "abstract_deadline" in payload else dl_in.get("abstract")
    paper_dl = str(paper_dl).strip() if paper_dl else None
    abstract_dl = str(abstract_dl).strip() if abstract_dl else None
    is_tbd = bool(payload.get("is_tbd") if "is_tbd" in payload else dl_in.get("is_tbd", False))
    deadline_note = str(payload.get("deadline_note") if "deadline_note" in payload else dl_in.get("deadline_note", "")).strip()

    apc_in = payload.get("apc") if isinstance(payload.get("apc"), dict) else {}
    default_apc_model = (
        "conference_registration" if vtype == "conference"
        else "waiver_deadline" if category in {"apc_waiver_indexed", "apc_waiver_emerging"}
        else "diamond_oa" if category == "diamond_oa"
        else "crui_care"
    )
    apc_model = str(payload.get("apc_model") or apc_in.get("model") or default_apc_model).strip()
    current_cost_label = str(
        payload.get("current_cost_label") if "current_cost_label" in payload else apc_in.get("current_cost_label", "TBD")
    ).strip() or "TBD"
    waiver_dl = payload.get("waiver_deadline") if "waiver_deadline" in payload else apc_in.get("waiver_deadline")
    waiver_dl = str(waiver_dl).strip() if waiver_dl else (paper_dl if apc_model == "waiver_deadline" else None)

    rank_in = payload.get("rankings") if isinstance(payload.get("rankings"), dict) else {}
    tier_raw = payload.get("tier") if "tier" in payload else rank_in.get("tier", 2)
    tier = max(1, min(3, int(tier_raw)))
    indexed_scopus = bool(payload.get("indexed_scopus") if "indexed_scopus" in payload else rank_in.get("indexed_scopus", False))
    indexed_wos = bool(payload.get("indexed_wos") if "indexed_wos" in payload else rank_in.get("indexed_wos", False))
    indexed_doaj = bool(payload.get("indexed_doaj") if "indexed_doaj" in payload else rank_in.get("indexed_doaj", False))
    community_label = str(
        payload.get("community_label") if "community_label" in payload else rank_in.get("community_label", f"Tier {tier}")
    ).strip() or f"Tier {tier}"
    rankings: dict[str, Any] = {
        **rank_in,
        "tier": tier,
        "indexed_scopus": indexed_scopus,
        "indexed_wos": indexed_wos,
        "indexed_doaj": indexed_doaj,
        "community_label": community_label,
    }
    for opt_k in ("jcr_quartile", "scopus_quartile", "icore_2026"):
        if opt_k in payload and payload[opt_k] is not None:
            rankings[opt_k] = str(payload[opt_k]).strip()

    orient_in = payload.get("orientation") if isinstance(payload.get("orientation"), dict) else {}
    orientation = {
        "theoretical": max(0, min(100, float(orient_in.get("theoretical", 50)))),
        "applied": max(0, min(100, float(orient_in.get("applied", 80)))),
        "industrial": max(0, min(100, float(orient_in.get("industrial", 40)))),
    }

    selectivity = str(payload.get("selectivity") or "high").strip()
    if selectivity not in {"very_high", "high", "medium_high", "medium"}:
        selectivity = "high"

    ar_in = payload.get("acceptance_rate") if isinstance(payload.get("acceptance_rate"), dict) else {}
    raw_pct = ar_in.get("pct")
    pct: float | None = None
    if isinstance(raw_pct, (int, float)) and not isinstance(raw_pct, bool) and 0 < float(raw_pct) <= 100:
        pct = float(raw_pct)
    verified = bool(ar_in.get("verified", pct is not None)) if pct is not None else False
    exact = bool(ar_in.get("exact", verified)) if (verified and pct is not None) else False
    as_of = str(ar_in.get("as_of") or ar_in.get("year") or "").strip() or (today_iso() if verified else None)
    year = str(ar_in.get("year") or (as_of[:4] if as_of else "")).strip() or None
    acceptance_rate = {
        "pct": pct,
        "display": str(ar_in.get("display")).strip() if ar_in.get("display") else (f"{pct:g}%" if pct is not None else None),
        "year": year,
        "as_of": as_of,
        "basis": str(ar_in.get("basis") or ("Verified primary source" if verified else "Not officially published")).strip(),
        "source_url": str(ar_in.get("source_url")).strip() if ar_in.get("source_url") else None,
        "verified": verified,
        "exact": exact,
    }

    raw_topics = payload.get("topics")
    if isinstance(raw_topics, str):
        topics = [t.strip().lower() for t in raw_topics.split(",") if t.strip()]
    elif isinstance(raw_topics, list):
        topics = [str(t).strip().lower() for t in raw_topics if str(t).strip()]
    else:
        topics = []

    raw_checklist = payload.get("procedure_checklist")
    if isinstance(raw_checklist, list) and any(str(x).strip() for x in raw_checklist):
        procedure_checklist = [str(x).strip() for x in raw_checklist if str(x).strip()]
    else:
        procedure_checklist = list(DEFAULT_CHECKLIST)

    links_in = payload.get("links") if isinstance(payload.get("links"), dict) else {}
    homepage = str(links_in.get("homepage") or payload.get("url") or "").strip()
    cfp_or_scope = str(links_in.get("cfp_or_scope") or homepage).strip()
    guidelines = str(links_in.get("guidelines_or_apc") or homepage).strip()
    indexing_url = str(links_in.get("indexing") or "").strip()
    links: dict[str, Any] = {
        "homepage": homepage,
        "cfp_or_scope": cfp_or_scope,
        "guidelines_or_apc": guidelines,
    }
    if indexing_url:
        links["indexing"] = indexing_url

    ver_in = payload.get("verification") if isinstance(payload.get("verification"), dict) else {}
    verify_url = str(payload.get("verify_url") or ver_in.get("verify_url") or cfp_or_scope or homepage).strip()
    expected_patterns = payload.get("expected_patterns") if isinstance(payload.get("expected_patterns"), list) else ver_in.get("expected_patterns", [])
    warning = str(payload.get("warning") if "warning" in payload else ver_in.get("warning", "")).strip()
    ver_status = str(ver_in.get("status") or ("warning" if warning or category == "anti_trap" else "ok")).strip()
    verification = {
        "last_verified": str(ver_in.get("last_verified") or today_iso()).strip(),
        "status": ver_status,
        "verify_url": verify_url,
        "expected_patterns": [str(p) for p in expected_patterns if str(p).strip()],
        "warning": warning,
    }

    return {
        "id": vid,
        "custom": True,
        "name": name,
        "short_name": short_name,
        "type": vtype,
        "category": category,
        "publisher": str(payload.get("publisher") or "Custom entry").strip(),
        "location": str(payload.get("location")).strip() if payload.get("location") else None,
        "event_dates": str(payload.get("event_dates")).strip() if payload.get("event_dates") else None,
        "deadlines": {
            "abstract": abstract_dl,
            "paper": paper_dl,
            "is_tbd": is_tbd,
            "deadline_note": deadline_note,
        },
        "apc": {
            "model": apc_model,
            "current_cost_label": current_cost_label,
            "waiver_deadline": waiver_dl,
        },
        "rankings": rankings,
        "orientation": orientation,
        "selectivity": selectivity,
        "acceptance_rate": acceptance_rate,
        "topics": topics,
        "aims_scope": str(payload.get("aims_scope") or "").strip(),
        "procedure_checklist": procedure_checklist,
        "links": links,
        "verification": verification,
    }


def upsert_custom_venue_record(payload: dict[str, Any], workspace_path: Path | None = None) -> dict[str, Any]:
    workspace_path = workspace_path or get_default_workspace_path()
    venue = _normalize_custom_venue(payload)
    ws = load_workspace(workspace_path)
    custom_list = ws.setdefault("custom_venues", [])
    idx = next((i for i, item in enumerate(custom_list) if item.get("id") == venue["id"]), None)
    if idx is not None:
        custom_list[idx] = venue
        status = "updated"
    else:
        custom_list.append(venue)
        status = "created"
    save_workspace(ws, workspace_path)
    return {"status": status, "venue": venue, "custom_venues_count": len(custom_list)}


def batch_upsert_custom_venues_records(venues_list: list[dict[str, Any]], workspace_path: Path | None = None) -> dict[str, Any]:
    workspace_path = workspace_path or get_default_workspace_path()
    if not isinstance(venues_list, list) or len(venues_list) == 0:
        raise ValueError("'venues' must be a non-empty array of venue objects.")
    normalized = [_normalize_custom_venue(item) for item in venues_list]
    ws = load_workspace(workspace_path)
    custom_list = ws.setdefault("custom_venues", [])
    created: list[str] = []
    updated: list[str] = []
    for venue in normalized:
        idx = next((i for i, item in enumerate(custom_list) if item.get("id") == venue["id"]), None)
        if idx is not None:
            custom_list[idx] = venue
            updated.append(venue["id"])
        else:
            custom_list.append(venue)
            created.append(venue["id"])
    save_workspace(ws, workspace_path)
    return {
        "status": "ok",
        "count": len(normalized),
        "created": created,
        "updated": updated,
        "custom_venues_count": len(custom_list),
    }


def delete_custom_venue_by_id(venue_id: str, workspace_path: Path | None = None) -> dict[str, Any]:
    workspace_path = workspace_path or get_default_workspace_path()
    ws = load_workspace(workspace_path)
    custom_list = ws.get("custom_venues", [])
    new_custom = [item for item in custom_list if item.get("id") != venue_id]
    if len(new_custom) == len(custom_list):
        raise ValueError(f"Custom venue not found: {venue_id}")
    ws["custom_venues"] = new_custom
    ws["archived_venues"] = [
        e for e in ws.get("archived_venues", [])
        if (e if isinstance(e, str) else e.get("venue_id")) != venue_id
    ]
    save_workspace(ws, workspace_path)
    return {"status": "deleted", "venue_id": venue_id, "custom_venues_count": len(new_custom)}


def configure_workspace_domain_record(payload: dict[str, Any], workspace_path: Path | None = None) -> dict[str, Any]:
    workspace_path = workspace_path or get_default_workspace_path()
    ws = load_workspace(workspace_path)
    profile = ws.setdefault("researcher_profile", {})
    if payload.get("research_domain") is not None:
        profile["research_domain"] = str(payload["research_domain"]).strip() or "Custom Domain"
        profile["onboarding_dismissed"] = True
    if payload.get("use_default_catalog") is not None:
        use_default = bool(payload["use_default_catalog"])
        profile["use_default_catalog"] = use_default
        profile["onboarding_dismissed"] = True
        if use_default and payload.get("research_domain") is None:
            cur_dom = str(profile.get("research_domain") or "").strip()
            if not cur_dom or cur_dom == "Custom Domain":
                profile["research_domain"] = "Robotics & AI"
    if payload.get("name") is not None:
        profile["name"] = str(payload["name"]).strip()
    if payload.get("affiliation") is not None:
        profile["affiliation"] = str(payload["affiliation"]).strip()
    if payload.get("default_lead_weeks") is not None:
        profile["default_lead_weeks"] = max(2, min(24, int(payload["default_lead_weeks"])))

    if payload.get("clear_papers"):
        ws["papers"] = []
    if payload.get("clear_archived"):
        ws["archived_venues"] = []
    if payload.get("clear_custom_venues"):
        ws["custom_venues"] = []

    save_workspace(ws, workspace_path)
    _, merged = get_all_venues(ws)
    return {
        "status": "configured",
        "researcher_profile": profile,
        "active_venues_count": len(merged),
        "custom_venues_count": len(ws.get("custom_venues", [])),
        "papers_count": len(ws.get("papers", [])),
        "archived_count": len(ws.get("archived_venues", [])),
    }


def upsert_paper_record(payload: dict[str, Any], workspace_path: Path | None = None) -> dict[str, Any]:
    workspace_path = workspace_path or get_default_workspace_path()
    ws = load_workspace(workspace_path)
    pid = (payload.get("id") or "").strip()
    if not pid:
        title = (payload.get("title") or "paper").lower()
        slug = "".join(ch if ch.isalnum() else "-" for ch in title).strip("-")
        slug = "-".join(p for p in slug.split("-") if p)[:36]
        pid = f"paper-{slug or 'untitled'}"

    papers = ws.setdefault("papers", [])
    existing = next((p for p in papers if p.get("id") == pid), None)
    base: dict[str, Any] = existing if existing else {
        "id": pid,
        "title": "New Paper",
        "abstract": "",
        "repo_url": "",
        "topics": [],
        "orientation": {"theoretical": 50, "applied": 80, "industrial": 50},
        "ready_in_weeks": 8,
        "stage": "drafting",
        "target_venue_id": None,
        "cascade": [],
        "history": [],
        "checklist": {
            "freeze_experiments": False,
            "draft_overleaf": False,
            "coauthor_review": False,
            "ip_nda_clearance": False,
            "early_upload": False,
        },
        "ai_evaluation": None,
    }
    for field in (
        "title", "abstract", "repo_url", "topics", "orientation",
        "ready_in_weeks", "stage", "target_venue_id", "cascade", "history", "checklist",
    ):
        if field in payload and payload[field] is not None:
            base[field] = payload[field]
    if base.get("cascade") and not base.get("target_venue_id"):
        active = next((c for c in base["cascade"] if c.get("status") == "active"), base["cascade"][0])
        base["target_venue_id"] = active.get("venue_id")
    if not existing:
        papers.append(base)
    save_workspace(ws, workspace_path)
    return {"status": "updated" if existing else "created", "paper": base}


def save_ai_evaluation(
    paper_id: str,
    novelty_score: int,
    methodological_score: int,
    experimental_score: int,
    summary: str,
    recommended_cascade: list[str],
    source: str = "antigravity-mcp",
    apply_cascade: bool = False,
    workspace_path: Path | None = None,
) -> dict[str, Any]:
    workspace_path = workspace_path or get_default_workspace_path()
    ws = load_workspace(workspace_path)
    paper = next((p for p in ws.get("papers", []) if p.get("id") == paper_id), None)
    if not paper:
        raise ValueError(f"Paper not found: {paper_id}")
    evaluation = {
        "updated_at": today_iso(),
        "source": source,
        "novelty_score": max(0, min(100, int(novelty_score))),
        "methodological_score": max(0, min(100, int(methodological_score))),
        "experimental_score": max(0, min(100, int(experimental_score))),
        "summary": summary.strip(),
        "recommended_cascade": recommended_cascade,
    }
    paper["ai_evaluation"] = evaluation
    if apply_cascade and recommended_cascade:
        paper["cascade"] = [
            {
                "tier": idx + 1,
                "venue_id": vid,
                "status": "active" if idx == 0 else "queued",
                "notes": f"Recommended by {source}",
            }
            for idx, vid in enumerate(recommended_cascade)
        ]
        paper["target_venue_id"] = recommended_cascade[0]
    save_workspace(ws, workspace_path)
    return {"status": "saved", "paper_id": paper_id, "ai_evaluation": evaluation, "cascade_applied": apply_cascade}


def _compact_match(result: dict[str, Any]) -> dict[str, Any]:
    return {
        "query": result["query"],
        "topics": result["topics"],
        "orientation": result["orientation"],
        "total_candidates": result["total_candidates"],
        "cascade": result["cascade"],
        "results": [
            {
                "id": item["venue"]["id"],
                "short_name": item["venue"]["short_name"],
                "name": item["venue"]["name"],
                "type": item["venue"]["type"],
                "category": item["venue"]["category"],
                "score": item["score"],
                "breakdown": item["breakdown"],
                "acceptance": item["acceptance"],
                "acceptance_rate": item["venue"].get("acceptance_rate"),
                "community_label": item["venue"]["rankings"].get("community_label"),
                "cost_label": item["venue"]["apc"].get("current_cost_label"),
                "paper_deadline": item["milestones"]["paper_deadline"],
                "start_by": item["milestones"]["start_by"],
                "urgency_label": item["milestones"]["urgency_label"],
                "matched_terms": item["matched_terms"],
                "scope_excerpts": item["scope_excerpts"],
                "cfp_or_scope_url": item["venue"]["links"].get("cfp_or_scope"),
            }
            for item in result["results"]
        ],
    }


def _parse_topics(raw: str | None) -> list[str]:
    if not raw:
        return []
    return [t.strip() for t in raw.split(",") if t.strip()]


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="PubRadar CLI")
    sub = parser.add_subparsers(dest="command", required=True)

    p_match = sub.add_parser("match", help="Smart match query/abstract and orientation to venues")
    p_match.add_argument("--query", default="", help="Topic, keywords, or abstract")
    p_match.add_argument("--topics", default="", help="Comma-separated topic tags")
    p_match.add_argument("--theoretical", type=float, default=50.0)
    p_match.add_argument("--applied", type=float, default=80.0)
    p_match.add_argument("--industrial", type=float, default=50.0)
    p_match.add_argument("--type", dest="venue_type", choices=["all", "conference", "journal"], default="all")
    p_match.add_argument("--budget", dest="budget_mode", choices=["all", "free_only"], default="all")
    p_match.add_argument("--indexed", dest="require_indexed", choices=["any", "scopus", "wos"], default="any")
    p_match.add_argument("--ready-weeks", type=int, default=8)
    p_match.add_argument("--top-k", type=int, default=12)
    p_match.add_argument("--include-archived", action="store_true")
    p_match.add_argument("--include-anti-trap", action="store_true")
    p_match.add_argument("--full", action="store_true", help="Include full venue objects")

    p_list = sub.add_parser("list", help="List venues")
    p_list.add_argument("--category", default="all")
    p_list.add_argument("--type", dest="venue_type", choices=["all", "conference", "journal"], default="all")
    p_list.add_argument("--include-archived", action="store_true")

    p_det = sub.add_parser("details", help="Get full details for a venue")
    p_det.add_argument("venue_id")

    p_arch = sub.add_parser("archive", help="Archive a venue and exclude it from radar/ICS")
    p_arch.add_argument("venue_id")
    p_arch.add_argument("--reason", default="")

    p_res = sub.add_parser("restore", help="Restore an archived venue")
    p_res.add_argument("venue_id")

    p_vu = sub.add_parser("venue-upsert", help="Create or update a custom venue from JSON string or file")
    p_vu.add_argument("--json", dest="json_str", default="")
    p_vu.add_argument("--file", dest="json_file", default="")

    p_vd = sub.add_parser("venue-delete", help="Permanently delete a custom venue")
    p_vd.add_argument("venue_id")

    p_dom = sub.add_parser("domain-config", help="Configure workspace research domain and default starter catalog")
    p_dom.add_argument("--domain", default=None, help="Active research domain label")
    p_dom.add_argument("--use-default-catalog", choices=["true", "false"], default=None)
    p_dom.add_argument("--clear-papers", action="store_true")
    p_dom.add_argument("--clear-archived", action="store_true")
    p_dom.add_argument("--clear-custom-venues", action="store_true")

    sub.add_parser("paper-list", help="List saved papers in local workspace")

    p_up = sub.add_parser("paper-upsert", help="Create or update a paper from JSON string or file")
    p_up.add_argument("--json", dest="json_str", default="")
    p_up.add_argument("--file", dest="json_file", default="")

    p_cas = sub.add_parser("paper-cascade", help="Update or escalate a paper's cascade ladder")
    p_cas.add_argument("paper_id")
    p_cas.add_argument("--venues", default="", help="Comma-separated ordered venue IDs")
    p_cas.add_argument("--reject-current", action="store_true", help="Mark active tier rejected and escalate")
    p_cas.add_argument("--reason", default="Desk reject / reviewer feedback")

    p_ai = sub.add_parser("ai-eval", help="Save an AI evaluation for a paper")
    p_ai.add_argument("paper_id")
    p_ai.add_argument("--novelty", type=int, required=True)
    p_ai.add_argument("--methodology", type=int, required=True)
    p_ai.add_argument("--experimental", type=int, required=True)
    p_ai.add_argument("--summary", required=True)
    p_ai.add_argument("--cascade", required=True, help="Comma-separated venue IDs")
    p_ai.add_argument("--source", default="antigravity-skill")
    p_ai.add_argument("--apply-cascade", action="store_true")

    p_ics = sub.add_parser("export-ics", help="Export RFC-5545 ICS for active venues")
    p_ics.add_argument("--out", default="", help="Output .ics file path (prints to stdout if omitted)")
    p_ics.add_argument("--only", default="", help="Comma-separated venue IDs to include")
    p_ics.add_argument("--no-milestones", action="store_true")

    p_ver = sub.add_parser("verify", help="Run weekly URL verifier script")
    p_ver.add_argument("--dry-run", action="store_true")
    p_ver.add_argument("--limit", type=int, default=0)
    p_ver.add_argument("--venue", default="")

    return parser


def main() -> int:
    parser = build_parser()
    args = parser.parse_args()
    ws = load_workspace()
    _, venues = get_all_venues(ws)
    archived_map = get_archived_map(ws)
    archived_ids = set(archived_map.keys())

    if args.command == "match":
        res = match_venues(
            venues=venues,
            query=args.query,
            topics=_parse_topics(args.topics),
            orientation={
                "theoretical": args.theoretical,
                "applied": args.applied,
                "industrial": args.industrial,
            },
            venue_type=args.venue_type,
            budget_mode=args.budget_mode,
            require_indexed=args.require_indexed,
            ready_in_weeks=args.ready_weeks,
            archived_ids=set() if args.include_archived else archived_ids,
            include_anti_trap=args.include_anti_trap,
            top_k=args.top_k,
        )
        out = res if args.full else _compact_match(res)
        print(json.dumps(out, ensure_ascii=False, indent=2))
        return 0

    if args.command == "list":
        rows = []
        for v in venues:
            if not args.include_archived and v["id"] in archived_ids:
                continue
            if args.category != "all" and v.get("category") != args.category:
                continue
            if args.venue_type != "all" and v.get("type") != args.venue_type:
                continue
            ms = compute_milestones(v)
            rows.append({
                "id": v["id"],
                "short_name": v["short_name"],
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
        print(json.dumps({"count": len(rows), "archived_count": len(archived_ids), "venues": rows}, ensure_ascii=False, indent=2))
        return 0

    if args.command == "details":
        v = next((x for x in venues if x["id"] == args.venue_id), None)
        if not v:
            print(json.dumps({"error": f"Venue not found: {args.venue_id}"}), file=sys.stderr)
            return 1
        out = {
            "venue": v,
            "archived": v["id"] in archived_ids,
            "archive_entry": archived_map.get(v["id"]),
            "milestones": compute_milestones(v),
        }
        print(json.dumps(out, ensure_ascii=False, indent=2))
        return 0

    if args.command == "archive":
        print(json.dumps(archive_venue_by_id(args.venue_id, args.reason), ensure_ascii=False, indent=2))
        return 0

    if args.command == "restore":
        print(json.dumps(restore_venue_by_id(args.venue_id), ensure_ascii=False, indent=2))
        return 0

    if args.command == "venue-upsert":
        raw = Path(args.json_file).read_text(encoding="utf-8") if args.json_file else args.json_str
        if not raw:
            print(json.dumps({"error": "Specify --json or --file"}), file=sys.stderr)
            return 1
        payload = json.loads(raw)
        if isinstance(payload, list):
            print(json.dumps(batch_upsert_custom_venues_records(payload), ensure_ascii=False, indent=2))
        else:
            print(json.dumps(upsert_custom_venue_record(payload), ensure_ascii=False, indent=2))
        return 0

    if args.command == "venue-delete":
        print(json.dumps(delete_custom_venue_by_id(args.venue_id), ensure_ascii=False, indent=2))
        return 0

    if args.command == "domain-config":
        cfg: dict[str, Any] = {
            "clear_papers": args.clear_papers,
            "clear_archived": args.clear_archived,
            "clear_custom_venues": args.clear_custom_venues,
        }
        if args.domain is not None:
            cfg["research_domain"] = args.domain
        if args.use_default_catalog is not None:
            cfg["use_default_catalog"] = args.use_default_catalog == "true"
        print(json.dumps(configure_workspace_domain_record(cfg), ensure_ascii=False, indent=2))
        return 0

    if args.command == "paper-list":
        print(json.dumps({"count": len(ws.get("papers", [])), "papers": ws.get("papers", [])}, ensure_ascii=False, indent=2))
        return 0

    if args.command == "paper-upsert":
        raw = Path(args.json_file).read_text(encoding="utf-8") if args.json_file else args.json_str
        if not raw:
            print(json.dumps({"error": "Specify --json or --file"}), file=sys.stderr)
            return 1
        payload = json.loads(raw)
        print(json.dumps(upsert_paper_record(payload), ensure_ascii=False, indent=2))
        return 0

    if args.command == "paper-cascade":
        paper = next((p for p in ws.get("papers", []) if p.get("id") == args.paper_id), None)
        if not paper:
            print(json.dumps({"error": f"Paper not found: {args.paper_id}"}), file=sys.stderr)
            return 1
        if args.venues:
            vids = _parse_topics(args.venues)
            paper["cascade"] = [
                {"tier": i + 1, "venue_id": vid, "status": "active" if i == 0 else "queued", "notes": ""}
                for i, vid in enumerate(vids)
            ]
            paper["target_venue_id"] = vids[0] if vids else None
        if args.reject_current:
            cascade = paper.setdefault("cascade", [])
            active_idx = next((i for i, c in enumerate(cascade) if c.get("status") == "active"), None)
            if active_idx is not None:
                cur = cascade[active_idx]
                cur["status"] = "rejected"
                paper.setdefault("history", []).append({
                    "date": today_iso(),
                    "venue_id": cur["venue_id"],
                    "outcome": "rejected",
                    "notes": args.reason,
                })
                nxt = next((c for c in cascade[active_idx + 1:] if c.get("status") == "queued"), None)
                if nxt:
                    nxt["status"] = "active"
                    paper["target_venue_id"] = nxt["venue_id"]
                else:
                    paper["target_venue_id"] = None
        save_workspace(ws)
        print(json.dumps({"status": "updated", "paper": paper}, ensure_ascii=False, indent=2))
        return 0

    if args.command == "ai-eval":
        res = save_ai_evaluation(
            paper_id=args.paper_id,
            novelty_score=args.novelty,
            methodological_score=args.methodology,
            experimental_score=args.experimental,
            summary=args.summary,
            recommended_cascade=_parse_topics(args.cascade),
            source=args.source,
            apply_cascade=args.apply_cascade,
        )
        print(json.dumps(res, ensure_ascii=False, indent=2))
        return 0

    if args.command == "export-ics":
        only_ids = set(_parse_topics(args.only)) if args.only else None
        ics_text = export_ics(
            venues=venues,
            archived_ids=archived_ids,
            only_venue_ids=only_ids,
            include_milestones=not args.no_milestones,
        )
        if args.out:
            out_path = Path(args.out)
            out_path.parent.mkdir(parents=True, exist_ok=True)
            out_path.write_bytes(ics_text.encode("utf-8"))
            print(json.dumps({"status": "exported", "path": str(out_path), "bytes": len(ics_text.encode("utf-8"))}))
        else:
            sys.stdout.write(ics_text)
        return 0

    if args.command == "verify":
        cmd = [sys.executable, str(SCRIPT_DIR / "verify_venues.py")]
        if args.dry_run:
            cmd.append("--dry-run")
        if args.limit:
            cmd.extend(["--limit", str(args.limit)])
        if args.venue:
            cmd.extend(["--venue", args.venue])
        return subprocess.call(cmd)

    return 1


if __name__ == "__main__":
    raise SystemExit(main())
