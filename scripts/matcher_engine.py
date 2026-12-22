"""PubRadar matching, timeline, cascade ladder, and RFC-5545 ICS engine (stdlib only)."""

from __future__ import annotations

import math
import re
from datetime import date, datetime, timedelta, timezone
from typing import Any

# Italian <-> English academic domain synonym expansion
SYNONYMS: dict[str, list[str]] = {
    "manipolazione": ["manipulation", "grasping", "dexterous", "insertion", "peg-in-hole"],
    "manipulation": ["grasping", "insertion", "peg-in-hole", "dexterous", "pick-and-place"],
    "presa": ["grasping", "pick-and-place", "grasp"],
    "inserimento": ["insertion", "peg-in-hole", "contact-rich", "assembly"],
    "assemblaggio": ["assembly", "insertion", "peg-in-hole", "manufacturing"],
    "controllo": ["control", "impedance", "admittance", "adaptive", "force", "feedback"],
    "control": ["impedance", "admittance", "adaptive", "feedback", "learning-based-control"],
    "impedenza": ["impedance", "admittance", "force", "torque", "contact-rich"],
    "ammettenza": ["admittance", "impedance", "force", "compliance"],
    "cerebellare": ["cerebellar", "bio-inspired", "biomimetic", "neuro-inspired", "bionic"],
    "bioispirato": ["bio-inspired", "biomimetic", "bionic", "neuro-inspired", "cerebellar"],
    "bio-ispirato": ["bio-inspired", "biomimetic", "bionic", "neuro-inspired", "cerebellar"],
    "bionico": ["bionic", "biomimetic", "bio-inspired"],
    "industriale": ["industrial", "manufacturing", "factory", "automation", "assembly"],
    "industrial": ["manufacturing", "factory", "automation", "collaborative", "assembly"],
    "manifattura": ["manufacturing", "factory", "smart-manufacturing", "production"],
    "fabbrica": ["factory", "manufacturing", "industrial", "automation"],
    "automazione": ["automation", "industrial", "manufacturing", "cyber-physical"],
    "robot": ["robotics", "robotic", "manipulator", "autonomous"],
    "robotica": ["robotics", "robot", "manipulation", "autonomous"],
    "visione": ["vision", "computer-vision", "perception", "stereo", "3d", "pose"],
    "posa": ["pose", "pose-6d", "6d", "object-detection"],
    "stereo": ["stereo", "3d-vision", "depth", "perception"],
    "sicurezza": ["safety", "safe", "trustworthy", "reliability", "risk"],
    "safety": ["safe", "trustworthy", "reliability", "behavioral"],
    "rinforzo": ["reinforcement", "rl", "residual-rl", "hierarchical-rl"],
    "imitazione": ["imitation", "imitation-learning", "demonstrations", "bc"],
    "apprendimento": ["learning", "machine-learning", "robot-learning", "reinforcement-learning"],
    "vla": ["vision-language-action", "vla", "vlm", "embodied", "foundation", "multimodal"],
    "embodied": ["embodied-ai", "physical", "vla", "sensorimotor", "robot-learning"],
    "contrastivo": ["contrastive", "contrastive-learning", "representation", "self-supervised"],
    "contrastive": ["contrastive-learning", "representation", "self-supervised"],
    "simulazione": ["simulation", "sim2real", "digital-twins", "virtual"],
    "sim2real": ["sim-to-real", "transfer", "simulation", "digital-twins"],
    "gemello": ["digital-twins", "digital", "twin", "simulation"],
    "neurosimbolico": ["neuro-symbolic", "symbolic", "reasoning", "planning", "llm"],
    "neuro-simbolico": ["neuro-symbolic", "symbolic", "reasoning", "planning", "llm"],
    "collaborativo": ["collaborative", "human-robot", "hri", "cobots"],
    "tattile": ["tactile", "sensor", "sensing", "sensor-fusion"],
    "ottica": ["optics", "precision", "inspection", "metrology"],
    "sostenibile": ["sustainability", "sustainable", "green", "remanufacturing"],
}

STOPWORDS = {
    "a", "an", "and", "are", "as", "at", "be", "by", "for", "from", "in", "into",
    "is", "it", "of", "on", "or", "that", "the", "this", "to", "with", "via",
    "di", "da", "del", "della", "delle", "dei", "degli", "e", "ed", "il", "la",
    "le", "lo", "gli", "i", "in", "nel", "nella", "nelle", "su", "sul", "sulla",
    "per", "con", "tra", "fra", "un", "una", "uno", "che", "piu", "più", "come",
    "sono", "essere", "sia", "anche", "molto", "lavoro", "paper", "articolo",
    "ricerca", "progetto", "using", "based", "toward", "towards", "novel",
}

SELECTIVITY_BASE = {
    "very_high": 18,
    "high": 30,
    "medium_high": 42,
    "medium": 54,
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
        {"key": "freeze_experiments", "label": f"Freeze esperimenti & codice (T−{lead_weeks} sett.)", "date": (paper_d - timedelta(weeks=lead_weeks)).isoformat()},
        {"key": "draft_overleaf", "label": "Prima bozza completa Overleaf (T−4 sett.)", "date": (paper_d - timedelta(weeks=4)).isoformat()},
        {"key": "coauthor_review", "label": "Revisione co-autori & clearance IP/NDA (T−2 sett.)", "date": (paper_d - timedelta(weeks=2)).isoformat()},
        {"key": "tech_check", "label": "Check template, anonimità & portale (T−7 gg)", "date": (paper_d - timedelta(days=7)).isoformat()},
        {"key": "early_upload", "label": "Upload anticipato versione stabile (T−2 gg)", "date": (paper_d - timedelta(days=2)).isoformat()},
    ]
    if abs_d:
        steps.insert(3, {"key": "abstract_due", "label": "Scadenza Abstract obbligatorio", "date": abs_d.isoformat()})
    steps.sort(key=lambda s: s["date"])

    start_by = paper_d - timedelta(weeks=lead_weeks)
    if days_rem < 0:
        label = "Scaduta"
    elif days_rem <= 14:
        label = "Critica (≤14 gg)"
    elif days_rem <= 45:
        label = "Urgente (≤45 gg)"
    elif start_by <= today:
        label = "Iniziare ora"
    else:
        label = f"Avvio tra {(start_by - today).days} gg"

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


def acceptance_band(venue: dict[str, Any], scope_score: float, orient_score: float) -> dict[str, Any]:
    sel = venue.get("selectivity", "high")
    base = SELECTIVITY_BASE.get(sel, 30)
    fit_delta = ((0.6 * scope_score + 0.4 * orient_score) - 65.0) * 0.25
    est = max(12.0, min(68.0, base + fit_delta))
    if est < 25:
        band = "Bassa (15–25%)"
        level = "low"
    elif est < 40:
        band = "Media (25–40%)"
        level = "medium"
    elif est < 55:
        band = "Medio-Alta (40–55%)"
        level = "medium_high"
    else:
        band = "Alta (55%+)"
        level = "high"
    return {
        "band": band,
        "level": level,
        "indicative_pct": round(est),
        "note": "Stima indicativa basata su selettività della sede e allineamento allo scope.",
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
        "Tier 2 — Target Solido",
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
        "PRODID:-//PubRadar//Academic Publication Manager//IT",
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

        tbd_tag = " [TBD stima]" if ms["is_tbd"] else ""
        kind_tag = "CFP" if v["type"] == "conference" else "APC-FREE"
        summary = f"[{kind_tag}]{tbd_tag} {v['short_name']} — Scadenza Paper"
        desc_parts = [
            v["name"],
            f"Rank: {v['rankings'].get('community_label') or ''}",
            f"Costo/APC: {v['apc'].get('current_cost_label') or ''}",
        ]
        if v.get("location"):
            desc_parts.append(f"Luogo: {v['location']} ({v.get('event_dates') or ''})")
        if v.get("deadlines", {}).get("deadline_note"):
            desc_parts.append(f"Note: {v['deadlines']['deadline_note']}")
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
            f"DESCRIPTION:{_ics_escape('Tra 14 giorni: ' + summary)}",
            "END:VALARM",
            "BEGIN:VALARM",
            "ACTION:DISPLAY",
            "TRIGGER:-P3D",
            f"DESCRIPTION:{_ics_escape('Tra 3 giorni: ' + summary)}",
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
                    f"DESCRIPTION:{_ics_escape('Domani: ' + ms_sum)}",
                    "END:VALARM",
                    "END:VEVENT",
                ])

    lines.append("END:VCALENDAR")
    folded: list[str] = []
    for line in lines:
        folded.extend(_ics_fold(line, 75))
    return "\r\n".join(folded) + "\r\n"
