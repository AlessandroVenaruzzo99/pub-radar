#!/usr/bin/env python3
"""PubRadar CLI — manage venues, smart matching, paper cascades, AI evaluations, and ICS export (stdlib only)."""

from __future__ import annotations

import argparse
import json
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


def today_iso() -> str:
    return date.today().isoformat()


def load_workspace(workspace_path: Path = LOCAL_WORKSPACE_PATH) -> dict[str, Any]:
    if not workspace_path.exists():
        if SAMPLE_WORKSPACE_PATH.exists():
            data = json.loads(SAMPLE_WORKSPACE_PATH.read_text(encoding="utf-8"))
        else:
            data = {
                "schema_version": 1,
                "researcher_profile": {
                    "name": "Researcher",
                    "affiliation": "",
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


def save_workspace(workspace: dict[str, Any], workspace_path: Path = LOCAL_WORKSPACE_PATH) -> None:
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
    venues = list(data.get("venues", []))
    if workspace:
        existing_ids = {v["id"] for v in venues}
        for cv in workspace.get("custom_venues", []):
            if cv.get("id") and cv["id"] not in existing_ids:
                venues.append(cv)
                existing_ids.add(cv["id"])
    return data.get("categories", []), venues


def load_verification_report() -> dict[str, Any]:
    if not REPORT_PATH.exists():
        return {"generated_at": None, "mode": "missing", "total_venues": 0, "summary": {}, "items": []}
    return json.loads(REPORT_PATH.read_text(encoding="utf-8"))


def archive_venue_by_id(venue_id: str, reason: str = "", workspace_path: Path = LOCAL_WORKSPACE_PATH) -> dict[str, Any]:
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


def restore_venue_by_id(venue_id: str, workspace_path: Path = LOCAL_WORKSPACE_PATH) -> dict[str, Any]:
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


def upsert_paper_record(payload: dict[str, Any], workspace_path: Path = LOCAL_WORKSPACE_PATH) -> dict[str, Any]:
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
    workspace_path: Path = LOCAL_WORKSPACE_PATH,
) -> dict[str, Any]:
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
