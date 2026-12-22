#!/usr/bin/env python3
"""Zero-dependency Stdio JSON-RPC 2.0 MCP server for PubRadar (Python 3.12 stdlib only).

Supports both newline-delimited JSON and Content-Length framed JSON-RPC 2.0 so it works
seamlessly with Antigravity Desktop, Claude Desktop / Cowork, Cursor, and MCP Inspector.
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

from matcher_engine import compute_milestones, export_ics, match_venues  # noqa: E402
from pubradar_cli import (  # noqa: E402
    _compact_match,
    archive_venue_by_id,
    get_all_venues,
    get_archived_map,
    load_verification_report,
    load_workspace,
    restore_venue_by_id,
    save_ai_evaluation,
    upsert_paper_record,
)

SERVER_INFO = {
    "name": "pub-radar",
    "version": "1.0.0",
}

PROTOCOL_VERSION = "2024-11-05"

TOOLS: list[dict[str, Any]] = [
    {
        "name": "search_and_match_venues",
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
        "description": "Return full verified metadata, official Aims & Scope, links, APC terms, rankings, verified official historical acceptance rate ('Not published' when unavailable), checklist, and submission milestones for a venue ID.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "venue_id": {"type": "string", "description": "PubRadar venue ID (e.g., iros-2027, birob, corl-2027)."},
            },
            "required": ["venue_id"],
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
        "description": "Return the latest autonomous weekly verification report summary and urgent/changed/expired venues.",
        "inputSchema": {"type": "object", "properties": {}},
    },
]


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
            return {
                "jsonrpc": "2.0",
                "id": msg_id,
                "result": {
                    "content": [{"type": "text", "text": json.dumps(data, ensure_ascii=False, indent=2)}],
                    "isError": False,
                },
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
