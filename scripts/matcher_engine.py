"""PubRadar matching, timeline, cascade ladder, and RFC-5545 ICS engine (stdlib only)."""

from __future__ import annotations

import math
import re
from datetime import date, datetime, timedelta, timezone
from typing import Any

# English academic domain synonym expansion
SYNONYMS: dict[str, list[str]] = {
    "manipulation": ["grasping", "insertion", "peg-in-hole", "dexterous", "pick-and-place", "contact-rich"],
    "grasping": ["pick-and-place", "grasp", "manipulation", "dexterous"],
    "insertion": ["peg-in-hole", "contact-rich", "assembly", "manipulation"],
    "assembly": ["insertion", "peg-in-hole", "manufacturing", "industrial"],
    "control": ["impedance", "admittance", "adaptive", "force", "feedback", "learning-based-control"],
    "impedance": ["admittance", "force", "torque", "contact-rich", "compliance"],
    "admittance": ["impedance", "force", "compliance", "control"],
    "cerebellar": ["bio-inspired", "biomimetic", "neuro-inspired", "bionic"],
    "bio-inspired": ["biomimetic", "bionic", "neuro-inspired", "cerebellar"],
    "biomimetic": ["bio-inspired", "bionic", "neuro-inspired", "cerebellar"],
    "bionic": ["biomimetic", "bio-inspired", "neuro-inspired"],
    "industrial": ["manufacturing", "factory", "automation", "collaborative", "assembly"],
    "manufacturing": ["factory", "smart-manufacturing", "production", "industrial"],
    "factory": ["manufacturing", "industrial", "automation", "cyber-physical"],
    "automation": ["industrial", "manufacturing", "cyber-physical", "robotics"],
    "robot": ["robotics", "robotic", "manipulator", "autonomous"],
    "robotics": ["robot", "manipulation", "autonomous", "embodied"],
    "vision": ["computer-vision", "perception", "stereo", "3d", "pose"],
    "pose": ["pose-6d", "6d", "object-detection", "estimation"],
    "stereo": ["3d-vision", "depth", "perception", "vision"],
    "safety": ["safe", "trustworthy", "reliability", "risk"],
    "reinforcement": ["rl", "residual-rl", "hierarchical-rl", "reinforcement-learning"],
    "imitation": ["imitation-learning", "demonstrations", "bc", "policy"],
    "learning": ["machine-learning", "robot-learning", "reinforcement-learning", "deep-learning"],
    "vla": ["vision-language-action", "vlm", "embodied", "foundation", "multimodal"],
    "embodied": ["embodied-ai", "physical", "vla", "sensorimotor", "robot-learning"],
    "contrastive": ["contrastive-learning", "representation", "self-supervised"],
    "simulation": ["sim2real", "digital-twins", "virtual", "physics"],
    "sim2real": ["sim-to-real", "transfer", "simulation", "digital-twins"],
    "twin": ["digital-twins", "digital", "simulation"],
    "neuro-symbolic": ["symbolic", "reasoning", "planning", "llm"],
    "collaborative": ["human-robot", "hri", "cobots", "shared-autonomy"],
    "tactile": ["sensor", "sensing", "sensor-fusion", "haptic"],
    "optics": ["precision", "inspection", "metrology", "photonics"],
    "sustainable": ["sustainability", "green", "remanufacturing", "efficiency"],
}

STOPWORDS = {
    "a", "an", "and", "are", "as", "at", "be", "by", "for", "from", "in", "into",
    "is", "it", "of", "on", "or", "that", "the", "this", "to", "with", "via",
    "using", "based", "toward", "towards", "novel", "paper", "research", "project",
    "work", "study", "method", "approach", "system",
}

SELECTIVITY_WORST_CASE_HIGH = {
    "very_high": 20,    # -> 10–20%
    "high": 25,         # -> 15–25%
    "medium_high": 35,  # -> 25–35%
    "medium": 45,       # -> 35–45%
}


def tokenize(text: str) -> list[str]:
    if not text:
        return []
    tokens = re.findall(r"[a-z0-9]+(?:-[a-z0-9]+)*", text.lower())
    out: list[str] = []
    for tok in tokens:
        if len(tok) < 2 or tok in STOPWORDS:
            continue
        out.append(tok)
        if "-" in tok:
            for part in tok.split("-"):
                if len(part) >= 2 and part not in STOPWORDS:
                    out.append(part)
    return out


def expand_terms(tokens: list[str], extra_topics: list[str] | None = None) -> tuple[set[str], dict[str, float]]:
    weights: dict[str, float] = {}
    for tok in tokens:
        weights[tok] = max(weights.get(tok, 0.0), 1.0)
        for syn in SYNONYMS.get(tok, []):
            weights[syn] = max(weights.get(syn, 0.0), 0.85)
            for part in syn.split("-"):
                if len(part) >= 2 and part not in STOPWORDS:
                    weights[part] = max(weights.get(part, 0.0), 0.65)
    for topic in extra_topics or []:
        t_clean = topic.strip().lower()
        if not t_clean:
            continue
        weights[t_clean] = max(weights.get(t_clean, 0.0), 1.4)
        for tok in tokenize(t_clean):
            weights[tok] = max(weights.get(tok, 0.0), 1.25)
            for syn in SYNONYMS.get(tok, []):
                weights[syn] = max(weights.get(syn, 0.0), 0.9)
    return set(weights.keys()), weights


def orientation_similarity(user_o: dict[str, float], venue_o: dict[str, float]) -> float:
    u = [
        max(0.0, float(user_o.get("theoretical", 50))),
        max(0.0, float(user_o.get("applied", 50))),
        max(0.0, float(user_o.get("industrial", 50))),
    ]
    v = [
        max(0.0, float(venue_o.get("theoretical", 50))),
        max(0.0, float(venue_o.get("applied", 50))),
        max(0.0, float(venue_o.get("industrial", 50))),
    ]
    nu = math.sqrt(sum(x * x for x in u))
    nv = math.sqrt(sum(x * x for x in v))
    if nu == 0 or nv == 0:
        return 50.0
    cos = sum(a * b for a, b in zip(u, v)) / (nu * nv)
    # Also reward magnitude proximity on strong axes
    l1 = sum(abs(a - b) for a, b in zip(u, v)) / 300.0
    score = 0.72 * cos + 0.28 * max(0.0, 1.0 - l1)
    return round(max(0.0, min(100.0, score * 100.0)), 1)


def prestige_score(venue: dict[str, Any], require_indexed: str = "any") -> float:
    rank = venue.get("rankings", {})
    tier = int(rank.get("tier", 3))
    base = {1: 94.0, 2: 76.0, 3: 56.0}.get(tier, 55.0)
    if rank.get("icore_2026") == "A*":
        base += 6.0
    elif rank.get("icore_2026") == "A":
        base += 2.0
    if rank.get("wos_index") == "SCIE" and rank.get("jcr_quartile") == "Q1":
        base += 5.0
    elif rank.get("jcr_quartile") == "Q1":
        base += 2.0
    if rank.get("indexed_scopus") and rank.get("scopus_quartile", "") and "Q1" in str(rank.get("scopus_quartile")):
        base += 2.0
    if venue.get("category") == "apc_waiver_emerging":
        base -= 10.0
    if venue.get("category") == "anti_trap":
        base -= 25.0
    if require_indexed == "scopus" and not rank.get("indexed_scopus"):
        base -= 30.0
    if require_indexed == "wos" and not rank.get("indexed_wos"):
        base -= 35.0
    return round(max(0.0, min(100.0, base)), 1)


def is_free_venue(venue: dict[str, Any]) -> bool:
    model = venue.get("apc", {}).get("model", "")
    return model in {"waiver_deadline", "diamond_oa", "subscription_free", "crui_care", "conference_registration"}


def parse_iso_date(val: str | None) -> date | None:
    if not val:
        return None
    try:
        return datetime.strptime(val, "%Y-%m-%d").date()
    except ValueError:
        return None


def compute_milestones(venue: dict[str, Any], ref_date: date | None = None, lead_weeks: int = 8) -> dict[str, Any]:
    today = ref_date or date.today()
    dl = venue.get("deadlines", {})
    paper_d = parse_iso_date(dl.get("paper"))
    abs_d = parse_iso_date(dl.get("abstract"))
    if not paper_d:
        return {
            "has_fixed_deadline": False,
            "is_tbd": bool(dl.get("is_tbd")),
            "paper_deadline": None,
            "abstract_deadline": None,
            "days_remaining": None,
            "start_by": None,
            "start_now": False,
            "urgency_label": "Rolling",
            "steps": [],
        }

    days_rem = (paper_d - today).days
    steps = [
        {"key": "freeze_experiments", "label": f"Freeze experiments & code (T−{lead_weeks}w)", "date": (paper_d - timedelta(weeks=lead_weeks)).isoformat()},
        {"key": "draft_overleaf", "label": "Complete first Overleaf draft (T−4w)", "date": (paper_d - timedelta(weeks=4)).isoformat()},
        {"key": "coauthor_review", "label": "Co-author review & IP/NDA clearance (T−2w)", "date": (paper_d - timedelta(weeks=2)).isoformat()},
        {"key": "tech_check", "label": "Template, anonymity & portal check (T−7d)", "date": (paper_d - timedelta(days=7)).isoformat()},
        {"key": "early_upload", "label": "Early stable upload (T−2d)", "date": (paper_d - timedelta(days=2)).isoformat()},
    ]
    if abs_d:
        steps.insert(3, {"key": "abstract_due", "label": "Mandatory abstract deadline", "date": abs_d.isoformat()})
    steps.sort(key=lambda s: s["date"])

    start_by = paper_d - timedelta(weeks=lead_weeks)
    if days_rem < 0:
        label = "Expired"
    elif days_rem <= 14:
        label = "Critical (≤14d)"
    elif days_rem <= 45:
        label = "Urgent (≤45d)"
    elif start_by <= today:
        label = "Start now"
    else:
        label = f"Starts in {(start_by - today).days}d"

    return {
        "has_fixed_deadline": True,
        "is_tbd": bool(dl.get("is_tbd")),
        "paper_deadline": paper_d.isoformat(),
        "abstract_deadline": abs_d.isoformat() if abs_d else None,
        "days_remaining": days_rem,
        "start_by": start_by.isoformat(),
        "start_now": (days_rem >= 0 and start_by <= today),
        "urgency_label": label,
        "steps": steps,
    }


def extract_scope_excerpts(venue: dict[str, Any], term_weights: dict[str, float]) -> tuple[list[str], list[str]]:
    scope_text = venue.get("aims_scope", "")
    if not scope_text:
        return [], []
    # Split into clauses/sentences keeping meaningful chunks
    chunks = re.split(r"(?<=[.;:])\s+", scope_text)
    scored_chunks: list[tuple[float, str]] = []
    matched_terms_global: dict[str, float] = {}

    for ch in chunks:
        c_tokens = set(tokenize(ch))
        hit_score = 0.0
        for tok in c_tokens:
            if tok in term_weights:
                hit_score += term_weights[tok]
                matched_terms_global[tok] = max(matched_terms_global.get(tok, 0.0), term_weights[tok])
        if hit_score > 0:
            scored_chunks.append((hit_score, ch.strip()))

    # Also record topic-tag hits
    for topic in venue.get("topics", []):
        for tok in tokenize(topic):
            if tok in term_weights:
                matched_terms_global[topic] = max(matched_terms_global.get(topic, 0.0), term_weights[tok])

    scored_chunks.sort(key=lambda x: x[0], reverse=True)
    excerpts = [c for _, c in scored_chunks[:2]]
    top_terms = [k for k, _ in sorted(matched_terms_global.items(), key=lambda x: x[1], reverse=True)[:10]]
    return excerpts, top_terms


def compute_scope_bm25(venues: list[dict[str, Any]], query_weights: dict[str, float]) -> dict[str, float]:
    if not query_weights:
        return {v["id"]: 55.0 for v in venues}

    docs: dict[str, list[str]] = {}
    for v in venues:
        combined = " ".join([
            v.get("name", ""),
            v.get("short_name", ""),
            " ".join(v.get("topics", [])) + " " + " ".join(v.get("topics", [])),
            v.get("aims_scope", ""),
        ])
        docs[v["id"]] = tokenize(combined)

    n_docs = len(docs)
    avgdl = sum(len(d) for d in docs.values()) / max(1, n_docs)
    df: dict[str, int] = {}
    for d in docs.values():
        for tok in set(d):
            df[tok] = df.get(tok, 0) + 1

    k1, b = 1.4, 0.7
    raw_scores: dict[str, float] = {}
    for vid, d in docs.items():
        tf: dict[str, int] = {}
        for tok in d:
            tf[tok] = tf.get(tok, 0) + 1
        score = 0.0
        dl = len(d) or 1
        for qt, qw in query_weights.items():
            f = tf.get(qt, 0)
            if f == 0:
                continue
            doc_freq = df.get(qt, 0)
            idf = math.log(1.0 + (n_docs - doc_freq + 0.5) / (doc_freq + 0.5))
            denom = f + k1 * (1.0 - b + b * dl / avgdl)
            score += qw * idf * (f * (k1 + 1.0) / denom)
        raw_scores[vid] = score

    max_score = max(raw_scores.values()) if raw_scores else 1.0
    if max_score <= 0:
        return {vid: 25.0 for vid in raw_scores}
    return {vid: round(min(100.0, (s / max_score) * 100.0), 1) for vid, s in raw_scores.items()}


def venue_acceptance_summary(venue: dict[str, Any]) -> dict[str, Any]:
    ar = venue.get("acceptance_rate") or {}
    raw_pct = ar.get("pct")
    pct = float(raw_pct) if isinstance(raw_pct, (int, float)) and not isinstance(raw_pct, bool) else None
    is_official = bool(ar.get("verified"))
    is_exact = bool(is_official and ar.get("exact") is not False and pct is not None)
    as_of = ar.get("as_of") or ar.get("year") or None

    if is_exact:
        return {
            "is_exact": True,
            "is_official": True,
            "pct": pct,
            "display": ar.get("display") or f"{pct}%",
            "date_label": as_of or "",
            "year": ar.get("year") or None,
            "as_of": as_of,
            "range_low": None,
            "range_high": None,
            "range_label": None,
            "basis": ar.get("basis") or "",
            "source_url": ar.get("source_url") or None,
        }

    if pct is not None:
        base_high = max(15, min(50, (int(pct) // 5) * 5))
    else:
        base_high = SELECTIVITY_WORST_CASE_HIGH.get(venue.get("selectivity", "high"), 25)
    low = max(5, base_high - 10)
    high = low + 10

    return {
        "is_exact": False,
        "is_official": is_official,
        "pct": pct,
        "display": ar.get("display") or None,
        "date_label": as_of,
        "year": ar.get("year") or None,
        "as_of": as_of,
        "range_low": low,
        "range_high": high,
        "range_label": f"{low}–{high}%",
        "basis": ar.get("basis") or "",
        "source_url": ar.get("source_url") or None,
    }


def acceptance_band(venue: dict[str, Any], scope_score: float, orient_score: float) -> dict[str, Any]:
    summary = venue_acceptance_summary(venue)
    if summary["is_exact"]:
        pct = summary["pct"]
        level = "low" if pct < 20 else "medium" if pct < 30 else "medium_high" if pct < 40 else "high"
        band = f"{summary['display']} ({summary['date_label']})" if summary["date_label"] else summary["display"]
        return {
            "is_exact": True,
            "is_official": True,
            "official_pct": pct,
            "official_display": summary["display"],
            "official_year": summary["year"],
            "date_label": summary["date_label"],
            "range_low": None,
            "range_high": None,
            "range_label": None,
            "band": band,
            "level": level,
            "indicative_pct": round(pct),
            "note": "Verified exact official acceptance rate.",
        }

    fit = 0.6 * scope_score + 0.4 * orient_score
    penalty = min(10.0, (70.0 - fit) * 0.2) if fit < 70.0 else 0.0
    raw_high = summary["range_high"] - penalty
    high = max(15, min(50, (int(math.floor(raw_high)) // 5) * 5))
    low = high - 10
    range_label = f"{low}–{high}%"
    level = "low" if high <= 20 else "medium" if high <= 30 else "medium_high" if high <= 40 else "high"

    return {
        "is_exact": False,
        "is_official": summary["is_official"],
        "official_pct": summary["pct"],
        "official_display": summary["display"],
        "official_year": summary["year"],
        "date_label": summary["date_label"],
        "range_low": low,
        "range_high": high,
        "range_label": range_label,
        "band": range_label,
        "level": level,
        "indicative_pct": low,
        "note": "Conservative 10% worst-case range estimate (lower-bound bias; no exact official rate published).",
    }


def feasibility_score(venue: dict[str, Any], ready_in_weeks: int, budget_mode: str, ref_date: date) -> float:
    score = 88.0
    ms = compute_milestones(venue, ref_date)
    if ms["has_fixed_deadline"]:
        days_rem = ms["days_remaining"]
        needed_days = max(0, int(ready_in_weeks)) * 7
        if days_rem < 0:
            score = 10.0
        elif days_rem + 5 < needed_days:
            score = 35.0
        elif days_rem >= needed_days + 14:
            score = 96.0
        else:
            score = 72.0
    if venue.get("category") == "anti_trap":
        score -= 40.0
    if budget_mode == "free_only" and not is_free_venue(venue):
        score -= 55.0
    return round(max(0.0, min(100.0, score)), 1)


def match_venues(
    venues: list[dict[str, Any]],
    query: str = "",
    topics: list[str] | None = None,
    orientation: dict[str, float] | None = None,
    venue_type: str = "all",
    budget_mode: str = "all",
    require_indexed: str = "any",
    ready_in_weeks: int = 8,
    archived_ids: set[str] | None = None,
    include_anti_trap: bool = False,
    top_k: int = 20,
    ref_date: date | None = None,
) -> dict[str, Any]:
    today = ref_date or date.today()
    archived = archived_ids or set()
    user_orient = orientation or {"theoretical": 50, "applied": 80, "industrial": 50}

    candidates = []
    for v in venues:
        if v["id"] in archived:
            continue
        if not include_anti_trap and v.get("category") == "anti_trap":
            continue
        if venue_type != "all" and v.get("type") != venue_type:
            continue
        if budget_mode == "free_only" and not is_free_venue(v):
            continue
        if require_indexed == "scopus" and not v.get("rankings", {}).get("indexed_scopus"):
            continue
        if require_indexed == "wos" and not v.get("rankings", {}).get("indexed_wos"):
            continue
        candidates.append(v)

    q_tokens = tokenize(query)
    _, q_weights = expand_terms(q_tokens, topics)
    bm25_scores = compute_scope_bm25(candidates, q_weights)

    scored = []
    for v in candidates:
        s_score = bm25_scores.get(v["id"], 0.0)
        o_score = orientation_similarity(user_orient, v.get("orientation", {}))
        p_score = prestige_score(v, require_indexed)
        f_score = feasibility_score(v, ready_in_weeks, budget_mode, today)
        composite = round(0.38 * s_score + 0.27 * o_score + 0.20 * p_score + 0.15 * f_score, 1)
        excerpts, matched_terms = extract_scope_excerpts(v, q_weights)
        ms = compute_milestones(v, today)
        acc = acceptance_band(v, s_score, o_score)
        scored.append({
            "venue": v,
            "score": composite,
            "breakdown": {
                "scope": s_score,
                "orientation": o_score,
                "prestige": p_score,
                "feasibility": f_score,
            },
            "matched_terms": matched_terms,
            "scope_excerpts": excerpts,
            "acceptance": acc,
            "milestones": ms,
        })

    scored.sort(key=lambda x: x["score"], reverse=True)
    cascade = build_cascade_ladder(scored)
    return {
        "query": query,
        "topics": topics or [],
        "orientation": user_orient,
        "total_candidates": len(candidates),
        "cascade": cascade,
        "results": scored[:top_k],
    }


def build_cascade_ladder(scored: list[dict[str, Any]]) -> list[dict[str, Any]]:
    non_trap = [item for item in scored if item["venue"].get("category") != "anti_trap"]
    if not non_trap:
        return []
    used: set[str] = set()
    ladder: list[dict[str, Any]] = []

    def pick(label: str, predicate, fallback_any: bool = True) -> None:
        pool = [x for x in non_trap if x["venue"]["id"] not in used and predicate(x)]
        if not pool and fallback_any:
            pool = [x for x in non_trap if x["venue"]["id"] not in used]
        if pool:
            choice = pool[0]
            used.add(choice["venue"]["id"])
            ladder.append({
                "tier": len(ladder) + 1,
                "role": label,
                "venue_id": choice["venue"]["id"],
                "short_name": choice["venue"]["short_name"],
                "name": choice["venue"]["name"],
                "type": choice["venue"]["type"],
                "score": choice["score"],
                "acceptance": choice["acceptance"],
                "cost_label": choice["venue"]["apc"]["current_cost_label"],
                "community_label": choice["venue"]["rankings"]["community_label"],
                "paper_deadline": choice["milestones"]["paper_deadline"],
                "start_by": choice["milestones"]["start_by"],
            })

    pick(
        "Tier 1 — Flagship (Prestige-First)",
        lambda x: x["venue"]["rankings"].get("tier") == 1,
    )
    pick(
        "Tier 2 — Strong Target",
        lambda x: x["venue"]["rankings"].get("tier") == 2
        or (x["venue"]["rankings"].get("tier") == 1 and x["venue"]["selectivity"] != "very_high"),
    )
    pick(
        "Tier 3 — Fallback / APC-Free",
        lambda x: x["venue"].get("category") in {"apc_waiver_indexed", "diamond_oa", "apc_waiver_emerging"}
        or x["venue"]["rankings"].get("tier") == 3,
    )
    return ladder


def _ics_escape(val: str) -> str:
    return (
        val.replace("\\", "\\\\")
        .replace("\r\n", "\\n")
        .replace("\n", "\\n")
        .replace(";", "\\;")
        .replace(",", "\\,")
    )


def _ics_fold(line: str, max_bytes: int = 75) -> list[str]:
    if len(line.encode("utf-8")) <= max_bytes:
        return [line]
    chunks: list[str] = []
    cur: list[str] = []
    cur_len = 0
    for ch in line:
        b = len(ch.encode("utf-8"))
        if cur_len + b > max_bytes:
            chunks.append("".join(cur))
            cur = [" ", ch]
            cur_len = 1 + b
        else:
            cur.append(ch)
            cur_len += b
    if cur:
        chunks.append("".join(cur))
    return chunks


def export_ics(
    venues: list[dict[str, Any]],
    archived_ids: set[str] | None = None,
    only_venue_ids: set[str] | None = None,
    include_milestones: bool = True,
    ref_date: date | None = None,
    calendar_name: str = "PubRadar — Academic Publications",
) -> str:
    today = ref_date or date.today()
    archived = archived_ids or set()
    now_stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")

    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//PubRadar//Academic Publication Manager//EN",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        f"X-WR-CALNAME:{_ics_escape(calendar_name)}",
    ]

    for v in venues:
        vid = v["id"]
        if vid in archived:
            continue
        if only_venue_ids is not None and vid not in only_venue_ids:
            continue
        ms = compute_milestones(v, today)
        if not ms["has_fixed_deadline"]:
            continue
        paper_d = parse_iso_date(ms["paper_deadline"])
        if not paper_d or paper_d < today - timedelta(days=30):
            continue

        tbd_tag = " [TBD est.]" if ms["is_tbd"] else ""
        kind_tag = "CFP" if v["type"] == "conference" else "APC-FREE"
        summary = f"[{kind_tag}]{tbd_tag} {v['short_name']} — Paper Deadline"
        desc_parts = [
            v["name"],
            f"Rank: {v['rankings'].get('community_label') or ''}",
            f"Cost/APC: {v['apc'].get('current_cost_label') or ''}",
        ]
        if v.get("location"):
            desc_parts.append(f"Location: {v['location']} ({v.get('event_dates') or ''})")
        if v.get("deadlines", {}).get("deadline_note"):
            desc_parts.append(f"Notes: {v['deadlines']['deadline_note']}")
        if v.get("links", {}).get("cfp_or_scope"):
            desc_parts.append(f"URL: {v['links']['cfp_or_scope']}")

        d_end = paper_d + timedelta(days=1)
        lines.extend([
            "BEGIN:VEVENT",
            f"UID:pubradar-{vid}-deadline@pubradar",
            f"DTSTAMP:{now_stamp}",
            f"DTSTART;VALUE=DATE:{paper_d.strftime('%Y%m%d')}",
            f"DTEND;VALUE=DATE:{d_end.strftime('%Y%m%d')}",
            f"SUMMARY:{_ics_escape(summary)}",
            f"DESCRIPTION:{_ics_escape(chr(10).join(desc_parts))}",
            "TRANSP:TRANSPARENT",
            "STATUS:CONFIRMED",
            "BEGIN:VALARM",
            "ACTION:DISPLAY",
            "TRIGGER:-P14D",
            f"DESCRIPTION:{_ics_escape('In 14 days: ' + summary)}",
            "END:VALARM",
            "BEGIN:VALARM",
            "ACTION:DISPLAY",
            "TRIGGER:-P3D",
            f"DESCRIPTION:{_ics_escape('In 3 days: ' + summary)}",
            "END:VALARM",
            "END:VEVENT",
        ])

        if include_milestones:
            for st in ms["steps"]:
                if st["key"] == "tech_check":
                    continue
                sd = parse_iso_date(st["date"])
                if not sd or sd < today:
                    continue
                sd_end = sd + timedelta(days=1)
                ms_sum = f"[{v['short_name']}] {st['label']}"
                lines.extend([
                    "BEGIN:VEVENT",
                    f"UID:pubradar-{vid}-{st['key']}@pubradar",
                    f"DTSTAMP:{now_stamp}",
                    f"DTSTART;VALUE=DATE:{sd.strftime('%Y%m%d')}",
                    f"DTEND;VALUE=DATE:{sd_end.strftime('%Y%m%d')}",
                    f"SUMMARY:{_ics_escape(ms_sum)}",
                    f"DESCRIPTION:{_ics_escape(v['name'] + chr(10) + 'URL: ' + v.get('links', {}).get('cfp_or_scope', ''))}",
                    "TRANSP:TRANSPARENT",
                    "STATUS:CONFIRMED",
                    "BEGIN:VALARM",
                    "ACTION:DISPLAY",
                    "TRIGGER:-P1D",
                    f"DESCRIPTION:{_ics_escape('Tomorrow: ' + ms_sum)}",
                    "END:VALARM",
                    "END:VEVENT",
                ])

    lines.append("END:VCALENDAR")
    folded: list[str] = []
    for line in lines:
        folded.extend(_ics_fold(line, 75))
    return "\r\n".join(folded) + "\r\n"
