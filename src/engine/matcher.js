import { getQueryAliases, t } from '../i18n/index.js';
import { computeMilestones, todayLocal } from './timeline.js';

export const SYNONYMS = {
  manipulation: ['grasping', 'insertion', 'peg-in-hole', 'dexterous', 'pick-and-place', 'contact-rich'],
  grasping: ['pick-and-place', 'grasp', 'manipulation', 'dexterous'],
  insertion: ['peg-in-hole', 'contact-rich', 'assembly', 'manipulation'],
  assembly: ['insertion', 'peg-in-hole', 'manufacturing', 'industrial'],
  control: ['impedance', 'admittance', 'adaptive', 'force', 'feedback', 'learning-based-control'],
  impedance: ['admittance', 'force', 'torque', 'contact-rich', 'compliance'],
  admittance: ['impedance', 'force', 'compliance', 'control'],
  cerebellar: ['bio-inspired', 'biomimetic', 'neuro-inspired', 'bionic'],
  'bio-inspired': ['biomimetic', 'bionic', 'neuro-inspired', 'cerebellar'],
  biomimetic: ['bio-inspired', 'bionic', 'neuro-inspired', 'cerebellar'],
  bionic: ['biomimetic', 'bio-inspired', 'neuro-inspired'],
  industrial: ['manufacturing', 'factory', 'automation', 'collaborative', 'assembly'],
  manufacturing: ['factory', 'smart-manufacturing', 'production', 'industrial'],
  factory: ['manufacturing', 'industrial', 'automation', 'cyber-physical'],
  automation: ['industrial', 'manufacturing', 'cyber-physical', 'robotics'],
  robot: ['robotics', 'robotic', 'manipulator', 'autonomous'],
  robotics: ['robot', 'manipulation', 'autonomous', 'embodied'],
  vision: ['computer-vision', 'perception', 'stereo', '3d', 'pose'],
  pose: ['pose-6d', '6d', 'object-detection', 'estimation'],
  stereo: ['3d-vision', 'depth', 'perception', 'vision'],
  safety: ['safe', 'trustworthy', 'reliability', 'risk'],
  reinforcement: ['rl', 'residual-rl', 'hierarchical-rl', 'reinforcement-learning'],
  imitation: ['imitation-learning', 'demonstrations', 'bc', 'policy'],
  learning: ['machine-learning', 'robot-learning', 'reinforcement-learning', 'deep-learning'],
  vla: ['vision-language-action', 'vlm', 'embodied', 'foundation', 'multimodal'],
  embodied: ['embodied-ai', 'physical', 'vla', 'sensorimotor', 'robot-learning'],
  contrastive: ['contrastive-learning', 'representation', 'self-supervised'],
  simulation: ['sim2real', 'digital-twins', 'virtual', 'physics'],
  sim2real: ['sim-to-real', 'transfer', 'simulation', 'digital-twins'],
  twin: ['digital-twins', 'digital', 'simulation'],
  'neuro-symbolic': ['symbolic', 'reasoning', 'planning', 'llm'],
  collaborative: ['human-robot', 'hri', 'cobots', 'shared-autonomy'],
  tactile: ['sensor', 'sensing', 'sensor-fusion', 'haptic'],
  optics: ['precision', 'inspection', 'metrology', 'photonics'],
  sustainable: ['sustainability', 'green', 'remanufacturing', 'efficiency'],
};

const STOPWORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from', 'in', 'into',
  'is', 'it', 'of', 'on', 'or', 'that', 'the', 'this', 'to', 'with', 'via',
  'using', 'based', 'toward', 'towards', 'novel', 'paper', 'research', 'project',
  'work', 'study', 'method', 'approach', 'system',
]);

const SELECTIVITY_WORST_CASE_HIGH = {
  very_high: 20,   // -> 10–20%
  high: 25,        // -> 15–25%
  medium_high: 35, // -> 25–35%
  medium: 45,      // -> 35–45%
};

export const TOPIC_PRESETS = [
  { id: 'manipulation', label: 'Manipulation' },
  { id: 'peg-in-hole', label: 'Peg-in-Hole' },
  { id: 'robot-learning', label: 'Robot Learning' },
  { id: 'vla', label: 'VLA / Embodied' },
  { id: 'bio-inspired', label: 'Bio-inspired' },
  { id: 'control', label: 'Impedance / Control' },
  { id: 'industrial-robotics', label: 'Industrial' },
  { id: 'pose-6d', label: '6D Pose / Vision' },
  { id: 'rl-il', label: 'RL / IL' },
  { id: 'sim2real', label: 'Sim2Real' },
  { id: 'safety', label: 'Safety' },
  { id: 'neuro-symbolic', label: 'Neuro-symbolic' },
];

const TOPIC_ACRONYMS = {
  ai: 'AI',
  ml: 'ML',
  rl: 'RL',
  il: 'IL',
  'rl-il': 'RL / IL',
  vla: 'VLA / Embodied',
  vlm: 'VLM',
  llm: 'LLM',
  nlp: 'NLP',
  iot: 'IoT',
  hri: 'HRI',
  cad: 'CAD',
  'pose-6d': '6D Pose / Vision',
  sim2real: 'Sim2Real',
  'bio-inspired': 'Bio-inspired',
  'peg-in-hole': 'Peg-in-Hole',
  'neuro-symbolic': 'Neuro-symbolic',
  '3d': '3D',
  cv: 'CV',
  hpc: 'HPC',
  qa: 'QA',
  dna: 'DNA',
  rna: 'RNA',
};

export function formatTopicLabel(tag) {
  const clean = String(tag || '').trim().toLowerCase();
  if (!clean) return '';
  if (TOPIC_ACRONYMS[clean]) return TOPIC_ACRONYMS[clean];
  return clean
    .split('-')
    .map((part) => (TOPIC_ACRONYMS[part] ? TOPIC_ACRONYMS[part] : part.charAt(0).toUpperCase() + part.slice(1)))
    .join(' ');
}

export function getDynamicTopicPresets(venues = [], archivedIds = new Set(), limit = 12) {
  const counts = new Map();
  for (const v of venues) {
    if (!v || archivedIds.has(v.id) || v.category === 'anti_trap') continue;
    const seenInVenue = new Set();
    for (const raw of v.topics || []) {
      const id = String(raw || '').trim().toLowerCase();
      if (!id || seenInVenue.has(id)) continue;
      seenInVenue.add(id);
      counts.set(id, (counts.get(id) || 0) + 1);
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([id, count]) => ({ id, label: formatTopicLabel(id), count }));
}

export function getOrientationPresets() {
  return [
    { id: 'theoretical', label: t('matcher.presets.theoretical'), theoretical: 85, applied: 55, industrial: 15 },
    { id: 'applied', label: t('matcher.presets.applied'), theoretical: 45, applied: 90, industrial: 45 },
    { id: 'industrial', label: t('matcher.presets.industrial'), theoretical: 20, applied: 80, industrial: 95 },
    { id: 'hybrid', label: t('matcher.presets.hybrid'), theoretical: 60, applied: 85, industrial: 75 },
  ];
}

export function tokenize(text) {
  if (!text) return [];
  const raw = text.toLowerCase().match(/[a-z0-9]+(?:-[a-z0-9]+)*/g) || [];
  const out = [];
  for (const tok of raw) {
    if (tok.length < 2 || STOPWORDS.has(tok)) continue;
    out.push(tok);
    if (tok.includes('-')) {
      for (const part of tok.split('-')) {
        if (part.length >= 2 && !STOPWORDS.has(part)) out.push(part);
      }
    }
  }
  return out;
}

export function expandTerms(tokens, extraTopics = []) {
  const aliases = getQueryAliases();
  const weights = new Map();
  const bump = (k, w) => {
    weights.set(k, Math.max(weights.get(k) || 0, w));
  };
  for (const tok of tokens) {
    bump(tok, 1.0);
    const expanded = [...(SYNONYMS[tok] || []), ...(aliases[tok] || [])];
    for (const syn of expanded) {
      bump(syn, 0.85);
      for (const part of syn.split('-')) {
        if (part.length >= 2 && !STOPWORDS.has(part)) bump(part, 0.65);
      }
    }
  }
  for (const topic of extraTopics) {
    const clean = topic.trim().toLowerCase();
    if (!clean) continue;
    bump(clean, 1.4);
    for (const tok of tokenize(clean)) {
      bump(tok, 1.25);
      const expanded = [...(SYNONYMS[tok] || []), ...(aliases[tok] || [])];
      for (const syn of expanded) bump(syn, 0.9);
    }
  }
  return weights;
}

export function orientationSimilarity(userO, venueO) {
  const u = [
    Math.max(0, Number(userO?.theoretical ?? 50)),
    Math.max(0, Number(userO?.applied ?? 50)),
    Math.max(0, Number(userO?.industrial ?? 50)),
  ];
  const v = [
    Math.max(0, Number(venueO?.theoretical ?? 50)),
    Math.max(0, Number(venueO?.applied ?? 50)),
    Math.max(0, Number(venueO?.industrial ?? 50)),
  ];
  const nu = Math.sqrt(u.reduce((s, x) => s + x * x, 0));
  const nv = Math.sqrt(v.reduce((s, x) => s + x * x, 0));
  if (nu === 0 || nv === 0) return 50;
  const dot = u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const cos = dot / (nu * nv);
  const l1 = (Math.abs(u[0] - v[0]) + Math.abs(u[1] - v[1]) + Math.abs(u[2] - v[2])) / 300;
  const score = 0.72 * cos + 0.28 * Math.max(0, 1 - l1);
  return Math.round(Math.max(0, Math.min(100, score * 100)) * 10) / 10;
}

export function isFreeVenue(venue) {
  const model = venue?.apc?.model || '';
  return ['waiver_deadline', 'diamond_oa', 'subscription_free', 'crui_care', 'conference_registration'].includes(model);
}

export function prestigeScore(venue, requireIndexed = 'any') {
  const rank = venue.rankings || {};
  const tier = Number(rank.tier || 3);
  let base = tier === 1 ? 94 : tier === 2 ? 76 : 56;
  if (rank.icore_2026 === 'A*') base += 6;
  else if (rank.icore_2026 === 'A') base += 2;
  if (rank.wos_index === 'SCIE' && rank.jcr_quartile === 'Q1') base += 5;
  else if (rank.jcr_quartile === 'Q1') base += 2;
  if (rank.indexed_scopus && String(rank.scopus_quartile || '').includes('Q1')) base += 2;
  if (venue.category === 'apc_waiver_emerging') base -= 10;
  if (venue.category === 'anti_trap') base -= 25;
  if (requireIndexed === 'scopus' && !rank.indexed_scopus) base -= 30;
  if (requireIndexed === 'wos' && !rank.indexed_wos) base -= 35;
  return Math.round(Math.max(0, Math.min(100, base)) * 10) / 10;
}

function computeScopeBM25(venues, queryWeights) {
  const scores = new Map();
  if (queryWeights.size === 0) {
    for (const v of venues) scores.set(v.id, 55);
    return scores;
  }

  const docs = new Map();
  for (const v of venues) {
    const topicsStr = (v.topics || []).join(' ');
    const combined = `${v.name || ''} ${v.short_name || ''} ${topicsStr} ${topicsStr} ${v.aims_scope || ''}`;
    docs.set(v.id, tokenize(combined));
  }

  const nDocs = docs.size || 1;
  let totalLen = 0;
  const df = new Map();
  for (const toks of docs.values()) {
    totalLen += toks.length;
    for (const tKey of new Set(toks)) df.set(tKey, (df.get(tKey) || 0) + 1);
  }
  const avgdl = totalLen / nDocs || 1;

  const k1 = 1.4;
  const b = 0.7;
  let maxScore = 0;
  const raw = new Map();
  for (const [vid, toks] of docs.entries()) {
    const tf = new Map();
    for (const tok of toks) tf.set(tok, (tf.get(tok) || 0) + 1);
    let score = 0;
    const dl = toks.length || 1;
    for (const [qt, qw] of queryWeights.entries()) {
      const f = tf.get(qt) || 0;
      if (f === 0) continue;
      const docFreq = df.get(qt) || 0;
      const idf = Math.log(1 + (nDocs - docFreq + 0.5) / (docFreq + 0.5));
      const denom = f + k1 * (1 - b + (b * dl) / avgdl);
      score += qw * idf * ((f * (k1 + 1)) / denom);
    }
    raw.set(vid, score);
    if (score > maxScore) maxScore = score;
  }

  for (const [vid, s] of raw.entries()) {
    if (maxScore <= 0) scores.set(vid, 25);
    else scores.set(vid, Math.round(Math.min(100, (s / maxScore) * 100) * 10) / 10);
  }
  return scores;
}

function extractScopeExcerpts(venue, termWeights) {
  const scopeText = venue.aims_scope || '';
  if (!scopeText) return { excerpts: [], matchedTerms: [] };
  const chunks = scopeText.split(/(?<=[.;:])\s+/);
  const scored = [];
  const matched = new Map();

  for (const ch of chunks) {
    const cToks = new Set(tokenize(ch));
    let hit = 0;
    for (const tok of cToks) {
      if (termWeights.has(tok)) {
        const w = termWeights.get(tok);
        hit += w;
        matched.set(tok, Math.max(matched.get(tok) || 0, w));
      }
    }
    if (hit > 0) scored.push({ hit, text: ch.trim() });
  }

  for (const topic of venue.topics || []) {
    for (const tok of tokenize(topic)) {
      if (termWeights.has(tok)) {
        matched.set(topic, Math.max(matched.get(topic) || 0, termWeights.get(tok)));
      }
    }
  }

  scored.sort((a, b) => b.hit - a.hit);
  const matchedTerms = [...matched.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([k]) => k);

  return {
    excerpts: scored.slice(0, 2).map((s) => s.text),
    matchedTerms,
  };
}

export function getVenueAcceptanceSummary(venue) {
  const ar = venue?.acceptance_rate || null;
  const rawPct = typeof ar?.pct === 'number' && Number.isFinite(ar.pct) ? ar.pct : null;
  const isOfficial = Boolean(ar?.verified);
  const isExact = Boolean(isOfficial && ar?.exact !== false && rawPct !== null);
  const asOf = ar?.as_of || ar?.year || null;

  if (isExact) {
    return {
      is_exact: true,
      is_official: true,
      pct: rawPct,
      display: ar?.display || `${rawPct}%`,
      date_label: asOf || '',
      year: ar?.year || null,
      as_of: asOf,
      range_low: null,
      range_high: null,
      range_label: null,
      basis: ar?.basis || '',
      source_url: ar?.source_url || null,
    };
  }

  let baseHigh;
  if (rawPct !== null) {
    baseHigh = Math.max(15, Math.min(50, Math.floor(rawPct / 5) * 5));
  } else {
    baseHigh = SELECTIVITY_WORST_CASE_HIGH[venue?.selectivity] || 25;
  }
  const low = Math.max(5, baseHigh - 10);
  const high = low + 10;

  return {
    is_exact: false,
    is_official: isOfficial,
    pct: rawPct,
    display: ar?.display || null,
    date_label: asOf,
    year: ar?.year || null,
    as_of: asOf,
    range_low: low,
    range_high: high,
    range_label: `${low}–${high}%`,
    basis: ar?.basis || '',
    source_url: ar?.source_url || null,
  };
}

function acceptanceBand(venue, scopeScore, orientScore) {
  const summary = getVenueAcceptanceSummary(venue);
  if (summary.is_exact) {
    return {
      is_exact: true,
      is_official: true,
      official_pct: summary.pct,
      official_display: summary.display,
      official_year: summary.year,
      date_label: summary.date_label,
      range_low: null,
      range_high: null,
      range_label: null,
      band: summary.date_label ? `${summary.display} (${summary.date_label})` : summary.display,
      level: summary.pct < 20 ? 'low' : summary.pct < 30 ? 'medium' : summary.pct < 40 ? 'medium_high' : 'high',
      indicative_pct: Math.round(summary.pct),
    };
  }

  const fit = 0.6 * scopeScore + 0.4 * orientScore;
  const penalty = fit < 70 ? Math.min(10, (70 - fit) * 0.2) : 0;
  const rawHigh = summary.range_high - penalty;
  const high = Math.max(15, Math.min(50, Math.floor(rawHigh / 5) * 5));
  const low = high - 10;
  const rangeLabel = `${low}–${high}%`;

  return {
    is_exact: false,
    is_official: summary.is_official,
    official_pct: summary.pct,
    official_display: summary.display,
    official_year: summary.year,
    date_label: summary.date_label,
    range_low: low,
    range_high: high,
    range_label: rangeLabel,
    band: rangeLabel,
    level: high <= 20 ? 'low' : high <= 30 ? 'medium' : high <= 40 ? 'medium_high' : 'high',
    indicative_pct: low,
  };
}

function feasibilityScore(venue, readyInWeeks, budgetMode, refDate) {
  let score = 88;
  const ms = computeMilestones(venue, refDate);
  if (ms.has_fixed_deadline) {
    const neededDays = Math.max(0, Number(readyInWeeks)) * 7;
    if (ms.days_remaining < 0) score = 10;
    else if (ms.days_remaining + 5 < neededDays) score = 35;
    else if (ms.days_remaining >= neededDays + 14) score = 96;
    else score = 72;
  }
  if (venue.category === 'anti_trap') score -= 40;
  if (budgetMode === 'free_only' && !isFreeVenue(venue)) score -= 55;
  return Math.round(Math.max(0, Math.min(100, score)) * 10) / 10;
}

export function buildCascadeLadder(scored) {
  const nonTrap = scored.filter((item) => item.venue.category !== 'anti_trap');
  if (nonTrap.length === 0) return [];
  const used = new Set();
  const ladder = [];

  const pick = (role, pred) => {
    let pool = nonTrap.filter((x) => !used.has(x.venue.id) && pred(x));
    if (pool.length === 0) pool = nonTrap.filter((x) => !used.has(x.venue.id));
    if (pool.length === 0) return;
    const choice = pool[0];
    used.add(choice.venue.id);
    ladder.push({
      tier: ladder.length + 1,
      role,
      venue_id: choice.venue.id,
      short_name: choice.venue.short_name,
      name: choice.venue.name,
      type: choice.venue.type,
      score: choice.score,
      acceptance: choice.acceptance,
      cost_label: choice.venue.apc?.current_cost_label || '',
      community_label: choice.venue.rankings?.community_label || '',
      paper_deadline: choice.milestones.paper_deadline,
      start_by: choice.milestones.start_by,
    });
  };

  pick(t('cascadeRoles.tier1'), (x) => Number(x.venue.rankings?.tier) === 1);
  pick(
    t('cascadeRoles.tier2'),
    (x) =>
      Number(x.venue.rankings?.tier) === 2 ||
      (Number(x.venue.rankings?.tier) === 1 && x.venue.selectivity !== 'very_high'),
  );
  pick(
    t('cascadeRoles.tier3'),
    (x) =>
      ['apc_waiver_indexed', 'diamond_oa', 'apc_waiver_emerging'].includes(x.venue.category) ||
      Number(x.venue.rankings?.tier) === 3,
  );
  return ladder;
}

export function matchVenues({
  venues,
  query = '',
  topics = [],
  orientation = { theoretical: 50, applied: 80, industrial: 50 },
  venueType = 'all',
  budgetMode = 'all',
  requireIndexed = 'any',
  readyInWeeks = 8,
  archivedIds = new Set(),
  includeAntiTrap = false,
  topK = 24,
  refDate = todayLocal(),
  leadWeeks = 8,
}) {
  const candidates = venues.filter((v) => {
    if (archivedIds.has(v.id)) return false;
    if (!includeAntiTrap && v.category === 'anti_trap') return false;
    if (venueType !== 'all' && v.type !== venueType) return false;
    if (budgetMode === 'free_only' && !isFreeVenue(v)) return false;
    if (requireIndexed === 'scopus' && !v.rankings?.indexed_scopus) return false;
    if (requireIndexed === 'wos' && !v.rankings?.indexed_wos) return false;
    return true;
  });

  const qWeights = expandTerms(tokenize(query), topics);
  const bm25 = computeScopeBM25(candidates, qWeights);

  const scored = candidates.map((v) => {
    const scope = bm25.get(v.id) ?? 0;
    const orient = orientationSimilarity(orientation, v.orientation || {});
    const prestige = prestigeScore(v, requireIndexed);
    const feasibility = feasibilityScore(v, readyInWeeks, budgetMode, refDate);
    const score = Math.round((0.38 * scope + 0.27 * orient + 0.2 * prestige + 0.15 * feasibility) * 10) / 10;
    const { excerpts, matchedTerms } = extractScopeExcerpts(v, qWeights);
    const milestones = computeMilestones(v, refDate, leadWeeks);
    const acceptance = acceptanceBand(v, scope, orient);
    return {
      venue: v,
      score,
      breakdown: { scope, orientation: orient, prestige, feasibility },
      matched_terms: matchedTerms,
      scope_excerpts: excerpts,
      acceptance,
      milestones,
    };
  });

  scored.sort((a, b) => b.score - a.score);
  return {
    query,
    topics,
    orientation,
    total_candidates: candidates.length,
    cascade: buildCascadeLadder(scored),
    results: scored.slice(0, topK),
  };
}

export function highlightExcerpt(text, terms) {
  const escaped = String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  if (!terms || terms.length === 0) return escaped;
  const cleanTerms = [...new Set(terms.map((term) => term.trim()).filter((term) => term.length >= 2))]
    .sort((a, b) => b.length - a.length)
    .slice(0, 12);
  if (cleanTerms.length === 0) return escaped;
  const pattern = cleanTerms.map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const re = new RegExp(`\\b(${pattern})\\b`, 'gi');
  return escaped.replace(re, '<mark>$1</mark>');
}
