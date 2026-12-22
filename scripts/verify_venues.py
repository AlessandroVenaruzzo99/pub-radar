#!/usr/bin/env python3
"""Autonomous weekly verifier for PubRadar conference CFPs and journal APC waivers (stdlib only)."""

from __future__ import annotations

import argparse
import concurrent.futures
import html
import json
import re
import ssl
import urllib.error
import urllib.request
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
VENUES_PATH = ROOT / "data" / "venues.json"
REPORT_PATH = ROOT / "data" / "verification_report.json"

USER_AGENT = (
    "Mozilla/5.0 (compatible; PubRadarVerifier/1.0; +https://github.com/AlessandroVenaruzzo99/pub-radar)"
)


def strip_html(raw: str) -> str:
    cleaned = re.sub(r"(?is)<(script|style).*?>.*?</\1>", " ", raw)
    cleaned = re.sub(r"(?s)<[^>]+>", " ", cleaned)
    cleaned = html.unescape(cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned)
    return cleaned


def fetch_url(url: str, timeout: int = 12) -> tuple[int | None, str, str | None]:
    ctx = ssl.create_default_context()
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": USER_AGENT,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.8,it;q=0.5",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:
            status = getattr(resp, "status", 200)
            body = resp.read(250_000).decode("utf-8", errors="ignore")
            return status, body, None
    except urllib.error.HTTPError as exc:
        return exc.code, "", str(exc)
    except Exception as exc:
        return None, "", str(exc)


def parse_iso(val: str | None) -> date | None:
    if not val:
        return None
    try:
        return datetime.strptime(val, "%Y-%m-%d").date()
    except ValueError:
        return None


def verify_one(venue: dict[str, Any], today: date) -> dict[str, Any]:
    ver = venue.get("verification", {})
    url = ver.get("verify_url") or venue.get("links", {}).get("homepage", "")
    patterns = ver.get("expected_patterns", [])
    dl = venue.get("deadlines", {})
    paper_d = parse_iso(dl.get("paper"))
    waiver_d = parse_iso(venue.get("apc", {}).get("waiver_deadline"))

    result: dict[str, Any] = {
        "id": venue["id"],
        "short_name": venue["short_name"],
        "category": venue["category"],
        "url": url,
        "http_status": None,
        "matched_patterns": [],
        "missing_patterns": [],
        "deadline_state": "rolling",
        "status": "ok",
        "message": "",
        "checked_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
    }

    if paper_d:
        days_left = (paper_d - today).days
        if days_left < 0:
            result["deadline_state"] = "expired"
        elif days_left <= 30:
            result["deadline_state"] = f"urgent ({days_left}d)"
        else:
            result["deadline_state"] = f"upcoming ({days_left}d)"
    elif waiver_d:
        w_left = (waiver_d - today).days
        if w_left < 0:
            result["deadline_state"] = "waiver_expired"
        elif w_left <= 30:
            result["deadline_state"] = f"waiver_urgent ({w_left}d)"

    if venue.get("category") == "anti_trap":
        result["status"] = ver.get("status", "warning")
        result["message"] = ver.get("warning") or "Voce anti-trappola."
        return result

    if not url:
        result["status"] = "unreachable"
        result["message"] = "Nessun verify_url configurato."
        return result

    http_status, raw_body, err = fetch_url(url)
    result["http_status"] = http_status
    if err or http_status is None or http_status >= 400:
        result["status"] = "unreachable"
        result["message"] = f"HTTP {http_status or 'ERR'}: {err or 'pagina non raggiungibile'}"
        return result

    text = strip_html(raw_body)
    matched, missing = [], []
    for pat in patterns:
        if re.search(pat, text, flags=re.IGNORECASE):
            matched.append(pat)
        else:
            missing.append(pat)

    result["matched_patterns"] = matched
    result["missing_patterns"] = missing

    if result["deadline_state"] in {"expired", "waiver_expired"}:
        result["status"] = "expired"
        result["message"] = "Scadenza o waiver superati rispetto alla data odierna."
    elif missing:
        result["status"] = "changed"
        result["message"] = f"Pattern non più rilevati ({', '.join(missing)}) — verifica manuale consigliata."
    elif result["deadline_state"].startswith(("urgent", "waiver_urgent")):
        result["status"] = "urgent"
        result["message"] = f"Pagina verificata; scadenza imminente ({result['deadline_state']})."
    elif ver.get("warning"):
        result["status"] = "warning"
        result["message"] = ver["warning"]
    else:
        result["status"] = "ok"
        result["message"] = "Pagina ufficiale raggiungibile e pattern confermati."

    return result


def main() -> int:
    parser = argparse.ArgumentParser(description="Verify PubRadar venues against official URLs.")
    parser.add_argument("--limit", type=int, default=0, help="Limit number of venues checked.")
    parser.add_argument("--venue", type=str, default="", help="Check a single venue ID.")
    parser.add_argument("--dry-run", action="store_true", help="Print report without writing files.")
    parser.add_argument("--out", type=str, default=str(REPORT_PATH), help="Output report JSON path.")
    parser.add_argument("--workers", type=int, default=6, help="Concurrent HTTP workers.")
    args = parser.parse_args()

    data = json.loads(VENUES_PATH.read_text(encoding="utf-8"))
    venues: list[dict[str, Any]] = data["venues"]
    if args.venue:
        venues = [v for v in venues if v["id"] == args.venue]
    if args.limit and args.limit > 0:
        venues = venues[: args.limit]

    today = date.today()
    items: list[dict[str, Any]] = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=max(1, args.workers)) as pool:
        futs = [pool.submit(verify_one, v, today) for v in venues]
        for fut in futs:
            items.append(fut.result())

    summary = {"ok": 0, "warning": 0, "urgent": 0, "expired": 0, "changed": 0, "unreachable": 0}
    for it in items:
        st = it["status"]
        summary[st] = summary.get(st, 0) + 1

    report = {
        "generated_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "mode": "dry_run" if args.dry_run else "automated_weekly",
        "total_venues": len(items),
        "summary": summary,
        "notes": "Controllo automatico su pagine ufficiali CFP / Open Access. Alcuni siti (Elsevier/Wiley/Cloudflare) possono restituire HTTP 403 ai bot automatici: in tal caso lo stato è 'unreachable' senza alterare i dati verificati.",
        "items": items,
    }

    if args.dry_run:
        print(json.dumps(report, ensure_ascii=False, indent=2))
        return 0

    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Update last_verified ONLY for venues verified OK / urgent / warning (reachable)
    item_map = {it["id"]: it for it in items}
    updated_count = 0
    for v in data["venues"]:
        it = item_map.get(v["id"])
        if it and it["status"] in {"ok", "urgent", "warning"} and it["http_status"] and it["http_status"] < 400:
            v.setdefault("verification", {})["last_verified"] = today.isoformat()
            updated_count += 1

    if updated_count > 0:
        data["updated_at"] = today.isoformat()
        VENUES_PATH.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    print(f"Verification complete: {summary} | Updated {updated_count} venue timestamps.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
