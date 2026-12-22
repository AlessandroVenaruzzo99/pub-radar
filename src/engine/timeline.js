export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function safeUrl(url) {
  if (!url) return '#';
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : '#';
  } catch {
    return '#';
  }
}

export function todayLocal() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

export function parseIsoDate(val) {
  if (!val || typeof val !== 'string') return null;
  const m = val.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

export function toIsoDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDays(d, delta) {
  const out = new Date(d.getTime());
  out.setDate(out.getDate() + delta);
  return out;
}

export function diffDays(a, b) {
  return Math.round((a.getTime() - b.getTime()) / (1000 * 60 * 60 * 24));
}

export function formatItDate(val) {
  const d = typeof val === 'string' ? parseIsoDate(val) : val;
  if (!d) return 'Rolling / aperta';
  return d.toLocaleDateString('it-IT', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function computeMilestones(venue, refDate = todayLocal(), leadWeeks = 8) {
  const dl = venue.deadlines || {};
  const paperD = parseIsoDate(dl.paper);
  const absD = parseIsoDate(dl.abstract);
  if (!paperD) {
    return {
      has_fixed_deadline: false,
      is_tbd: Boolean(dl.is_tbd),
      paper_deadline: null,
      abstract_deadline: null,
      days_remaining: null,
      start_by: null,
      start_now: false,
      urgency_key: 'rolling',
      urgency_label: 'Rolling',
      steps: [],
    };
  }

  const daysRem = diffDays(paperD, refDate);
  const startByDate = addDays(paperD, -leadWeeks * 7);
  const steps = [
    {
      key: 'freeze_experiments',
      label: `Freeze esperimenti & codice (T−${leadWeeks} sett.)`,
      date: toIsoDate(startByDate),
    },
    {
      key: 'draft_overleaf',
      label: 'Prima bozza completa Overleaf (T−4 sett.)',
      date: toIsoDate(addDays(paperD, -28)),
    },
    {
      key: 'coauthor_review',
      label: 'Revisione co-autori & clearance IP/NDA (T−2 sett.)',
      date: toIsoDate(addDays(paperD, -14)),
    },
    {
      key: 'tech_check',
      label: 'Check template, anonimità & portale (T−7 gg)',
      date: toIsoDate(addDays(paperD, -7)),
    },
    {
      key: 'early_upload',
      label: 'Upload anticipato versione stabile (T−2 gg)',
      date: toIsoDate(addDays(paperD, -2)),
    },
  ];
  if (absD) {
    steps.push({
      key: 'abstract_due',
      label: 'Scadenza Abstract obbligatorio',
      date: toIsoDate(absD),
    });
  }
  steps.sort((a, b) => a.date.localeCompare(b.date));

  let urgencyKey = 'ok';
  let urgencyLabel = `Avvio tra ${diffDays(startByDate, refDate)} gg`;
  if (daysRem < 0) {
    urgencyKey = 'expired';
    urgencyLabel = 'Scaduta';
  } else if (daysRem <= 14) {
    urgencyKey = 'urgent';
    urgencyLabel = 'Critica (≤14 gg)';
  } else if (daysRem <= 45) {
    urgencyKey = 'warn';
    urgencyLabel = 'Urgente (≤45 gg)';
  } else if (startByDate <= refDate) {
    urgencyKey = 'warn';
    urgencyLabel = 'Iniziare ora';
  }

  return {
    has_fixed_deadline: true,
    is_tbd: Boolean(dl.is_tbd),
    paper_deadline: toIsoDate(paperD),
    abstract_deadline: absD ? toIsoDate(absD) : null,
    days_remaining: daysRem,
    start_by: toIsoDate(startByDate),
    start_now: daysRem >= 0 && startByDate <= refDate,
    urgency_key: urgencyKey,
    urgency_label: urgencyLabel,
    steps,
  };
}

export function statusBadgeClass(status) {
  switch (status) {
    case 'urgent':
    case 'expired':
      return 'badge badge-urgent';
    case 'warning':
    case 'changed':
    case 'warn':
      return 'badge badge-warn';
    case 'ok':
      return 'badge badge-accent';
    case 'unreachable':
      return 'badge badge-navy';
    default:
      return 'badge';
  }
}

export function categoryShortLabel(categoryId) {
  const map = {
    conference: 'Conferenza',
    apc_waiver_indexed: 'Waiver Indicizzato',
    apc_waiver_emerging: 'Waiver Emergente',
    diamond_oa: 'Diamond OA',
    crui_subscription: 'CRUI / Subscr.',
    anti_trap: 'Anti-Trappola',
  };
  return map[categoryId] || categoryId;
}
