import { getLanguage, t } from '../i18n/index.js';
import { addDays, computeMilestones, parseIsoDate, todayLocal } from './timeline.js';

function icsEscape(val) {
  return String(val ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\r\n/g, '\\n')
    .replace(/\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function icsDateStamp(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}${m}${day}`;
}

function foldLine(line, maxBytes = 75) {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= maxBytes) return [line];
  const chunks = [];
  let cur = '';
  let curLen = 0;
  for (const ch of line) {
    const b = encoder.encode(ch).length;
    if (curLen + b > maxBytes) {
      chunks.push(cur);
      cur = ` ${ch}`;
      curLen = 1 + b;
    } else {
      cur += ch;
      curLen += b;
    }
  }
  if (cur) chunks.push(cur);
  return chunks;
}

export function generateIcs({
  venues,
  archivedIds = new Set(),
  onlyVenueIds = null,
  includeMilestones = true,
  leadWeeks = 8,
  calendarName = null,
}) {
  const today = todayLocal();
  const cutoff = addDays(today, -30);
  const nowStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const langTag = getLanguage().toUpperCase();
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:-//PubRadar//Academic Publication Manager//${langTag}`,
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${icsEscape(calendarName || t('ics.calName'))}`,
  ];

  let eventCount = 0;
  for (const v of venues) {
    if (archivedIds.has(v.id)) continue;
    if (onlyVenueIds && !onlyVenueIds.has(v.id)) continue;
    const ms = computeMilestones(v, today, leadWeeks);
    if (!ms.has_fixed_deadline) continue;
    const paperD = parseIsoDate(ms.paper_deadline);
    if (!paperD || paperD < cutoff) continue;

    const tbdTag = ms.is_tbd ? ` ${t('common.tbdTag')}` : '';
    const kindTag = v.type === 'conference' ? 'CFP' : 'APC-FREE';
    const summary = `[${kindTag}]${tbdTag} ${v.short_name} — ${t('ics.paperDeadline')}`;
    const descParts = [
      v.name,
      `${t('ics.rank')} ${v.rankings?.community_label || ''}`,
      `${t('ics.cost')} ${v.apc?.current_cost_label || ''}`,
    ];
    if (v.location) descParts.push(`${t('ics.location')} ${v.location} (${v.event_dates || ''})`);
    if (v.deadlines?.deadline_note) descParts.push(`${t('ics.notes')} ${v.deadlines.deadline_note}`);
    if (v.links?.cfp_or_scope) descParts.push(`URL: ${v.links.cfp_or_scope}`);

    lines.push(
      'BEGIN:VEVENT',
      `UID:pubradar-${v.id}-deadline@pubradar`,
      `DTSTAMP:${nowStamp}`,
      `DTSTART;VALUE=DATE:${icsDateStamp(paperD)}`,
      `DTEND;VALUE=DATE:${icsDateStamp(addDays(paperD, 1))}`,
      `SUMMARY:${icsEscape(summary)}`,
      `DESCRIPTION:${icsEscape(descParts.join('\n'))}`,
      'TRANSP:TRANSPARENT',
      'STATUS:CONFIRMED',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      'TRIGGER:-P14D',
      `DESCRIPTION:${icsEscape(`${t('ics.alarm14')} ${summary}`)}`,
      'END:VALARM',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      'TRIGGER:-P3D',
      `DESCRIPTION:${icsEscape(`${t('ics.alarm3')} ${summary}`)}`,
      'END:VALARM',
      'END:VEVENT',
    );
    eventCount += 1;

    if (includeMilestones) {
      for (const st of ms.steps) {
        if (st.key === 'tech_check') continue;
        const sd = parseIsoDate(st.date);
        if (!sd || sd < today) continue;
        const msSum = `[${v.short_name}] ${st.label}`;
        lines.push(
          'BEGIN:VEVENT',
          `UID:pubradar-${v.id}-${st.key}@pubradar`,
          `DTSTAMP:${nowStamp}`,
          `DTSTART;VALUE=DATE:${icsDateStamp(sd)}`,
          `DTEND;VALUE=DATE:${icsDateStamp(addDays(sd, 1))}`,
          `SUMMARY:${icsEscape(msSum)}`,
          `DESCRIPTION:${icsEscape(`${v.name}\nURL: ${v.links?.cfp_or_scope || ''}`)}`,
          'TRANSP:TRANSPARENT',
          'STATUS:CONFIRMED',
          'BEGIN:VALARM',
          'ACTION:DISPLAY',
          'TRIGGER:-P1D',
          `DESCRIPTION:${icsEscape(`${t('ics.alarm1')} ${msSum}`)}`,
          'END:VALARM',
          'END:VEVENT',
        );
        eventCount += 1;
      }
    }
  }

  lines.push('END:VCALENDAR');
  const folded = [];
  for (const line of lines) {
    folded.push(...foldLine(line, 75));
  }
  return { content: `${folded.join('\r\n')}\r\n`, eventCount };
}

export function downloadTextFile(filename, content, mime = 'text/calendar;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
