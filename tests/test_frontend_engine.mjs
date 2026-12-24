import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { en } from '../src/i18n/locales/en.js';
import { it } from '../src/i18n/locales/it.js';
import { setLanguage } from '../src/i18n/index.js';
import {
  buildVenuePackExport,
  getMergedVenues,
  mergeVenuePackIntoWorkspace,
  normalizeCustomVenue,
  parseVenuePackJson,
} from '../src/engine/storage.js';
import {
  getDynamicTopicPresets,
  getVenueAcceptanceSummary,
  matchVenues,
} from '../src/engine/matcher.js';
import { generateIcs } from '../src/engine/ics.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function collectKeys(obj, prefix = '', ignoreTop = new Set()) {
  const keys = [];
  for (const [k, v] of Object.entries(obj)) {
    if (!prefix && ignoreTop.has(k)) continue;
    const full = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      keys.push(...collectKeys(v, full, ignoreTop));
    } else {
      keys.push(full);
    }
  }
  return keys.sort();
}

test('EN and IT locale packs maintain 100% key parity', () => {
  const ignore = new Set(['queryAliases']);
  const enKeys = collectKeys(en, '', ignore);
  const itKeys = collectKeys(it, '', ignore);
  assert.deepEqual(itKeys, enKeys);
});

test('normalizeCustomVenue handles flat, nested, and edit preservation', () => {
  const created = normalizeCustomVenue({
    short_name: 'ISMB 2027',
    name: 'Intelligent Systems for Molecular Biology 2027',
    type: 'conference',
    paper_deadline: '2027-02-01',
    tier: 1,
    indexed_scopus: true,
    indexed_wos: true,
    theoretical: 45,
    applied: 90,
    industrial: 20,
    acceptance_rate_pct: '22.4',
    topics: 'Bioinformatics, Genomics',
    cfp_url: 'https://example.org/ismb',
  });
  assert.equal(created.id, 'custom-ismb-2027');
  assert.equal(created.custom, true);
  assert.equal(created.rankings.indexed_wos, true);
  assert.equal(created.acceptance_rate.pct, 22.4);
  assert.equal(created.acceptance_rate.exact, true);
  assert.deepEqual(created.topics, ['bioinformatics', 'genomics']);

  const edited = normalizeCustomVenue(
    {
      short_name: 'ISMB 2027',
      name: 'ISMB 2027 Updated',
      type: 'conference',
      paper_deadline: '2027-02-15',
      acceptance_rate_pct: '',
    },
    created,
  );
  assert.equal(edited.id, created.id);
  assert.equal(edited.deadlines.paper, '2027-02-15');
  assert.equal(edited.acceptance_rate.exact, false);
  assert.equal(edited.acceptance_rate.pct, null);
});

test('parseVenuePackJson accepts fenced JSON, wrappers, arrays, and single objects', () => {
  const fenced = '```json\n' + JSON.stringify({
    research_domain: 'Materials Science',
    venues: [
      { short_name: 'MAT 2027', name: 'Materials Forum 2027', type: 'conference', topics: ['polymers'] },
      { invalid_entry: true },
    ],
  }) + '\n```';
  const parsed = parseVenuePackJson(fenced);
  assert.equal(parsed.researchDomain, 'Materials Science');
  assert.equal(parsed.venues.length, 1);
  assert.equal(parsed.skipped, 1);

  const single = parseVenuePackJson(JSON.stringify({ short_name: 'JMat', name: 'Journal of Materials', type: 'journal' }));
  assert.equal(single.venues.length, 1);
  assert.equal(single.venues[0].category, 'diamond_oa');

  assert.throws(() => parseVenuePackJson('not valid json'), /Malformed JSON/);
  assert.throws(() => parseVenuePackJson('[]'), /No valid venues/);
});

test('mergeVenuePackIntoWorkspace, buildVenuePackExport, and getMergedVenues work end-to-end', () => {
  const ws = {
    researcher_profile: { research_domain: 'Robotics & AI', use_default_catalog: false, onboarding_dismissed: false },
    custom_venues: [],
    archived_venues: [],
  };
  const { venues, researchDomain } = parseVenuePackJson(JSON.stringify({
    research_domain: 'Materials Science',
    venues: [
      { short_name: 'AMJ', name: 'Advanced Materials Journal', type: 'journal', category: 'diamond_oa', topics: ['nanomaterials', 'polymers'] },
      { short_name: 'MAT 2027', name: 'Materials Conf 2027', type: 'conference', topics: ['polymers', 'composites'] },
    ],
  }));
  const mergedStats = mergeVenuePackIntoWorkspace(ws, venues, researchDomain);
  assert.equal(mergedStats.created, 2);
  assert.equal(ws.researcher_profile.research_domain, 'Materials Science');
  assert.equal(ws.researcher_profile.onboarding_dismissed, true);

  const baseVenues = [{ id: 'base-1', short_name: 'BASE', name: 'Base Venue' }];
  assert.equal(getMergedVenues(baseVenues, ws).length, 2);

  const exported = buildVenuePackExport(ws);
  assert.equal(exported.pack_type, 'pubradar_venue_pack');
  assert.equal(exported.venues.length, 2);
});

test('getVenueAcceptanceSummary, getDynamicTopicPresets, matchVenues, and generateIcs', () => {
  setLanguage('en');
  const bundled = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'venues.json'), 'utf-8')).venues;
  const neurips = bundled.find((v) => v.id === 'neurips-2027');
  const exactSum = getVenueAcceptanceSummary(neurips);
  assert.equal(exactSum.is_exact, true);
  assert.ok(exactSum.date_label);

  const birob = bundled.find((v) => v.id === 'birob');
  const wcSum = getVenueAcceptanceSummary(birob);
  assert.equal(wcSum.is_exact, false);
  assert.equal(wcSum.range_high - wcSum.range_low, 10);

  const topics = getDynamicTopicPresets(
    [
      { id: 'c1', category: 'conference', topics: ['polymers', 'optics'] },
      { id: 'c2', category: 'diamond_oa', topics: ['polymers', 'composites'] },
    ],
    new Set(),
    5,
  );
  assert.equal(topics[0].id, 'polymers');

  const future = new Date(Date.now() + 45 * 86400 * 1000).toISOString().slice(0, 10);
  const customPack = [
    normalizeCustomVenue({
      short_name: 'POLY 2027',
      name: 'International Polymer Symposium 2027',
      type: 'conference',
      paper_deadline: future,
      topics: ['polymers', 'composites'],
      aims_scope: 'Polymer synthesis, composites, and nanomaterials.',
    }),
    normalizeCustomVenue({
      short_name: 'SKIP 2027',
      name: 'Archived Symposium 2027',
      type: 'conference',
      paper_deadline: future,
      topics: ['polymers'],
    }),
  ];
  const matched = matchVenues({
    venues: customPack,
    query: 'polymer synthesis',
    topics: ['polymers'],
    archivedIds: new Set(['custom-skip-2027']),
  });
  assert.equal(matched.total_candidates, 1);
  assert.equal(matched.results[0].venue.id, 'custom-poly-2027');

  const { content, eventCount } = generateIcs({
    venues: customPack,
    archivedIds: new Set(['custom-skip-2027']),
  });
  assert.ok(eventCount > 0);
  assert.ok(content.includes('\r\n'));
  assert.ok(content.includes('custom-poly-2027'));
  assert.ok(!content.includes('custom-skip-2027'));
  const enc = new TextEncoder();
  for (const line of content.split('\r\n')) {
    assert.ok(enc.encode(line).length <= 75, `ICS line > 75 bytes: ${line}`);
  }
});
