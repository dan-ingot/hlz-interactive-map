// One-off: turns the current sheet into the new structure (CSV files to import).
// Geocodes with OpenStreetMap Nominatim (max 1 request/second, results cached).
// Do not re-run after the client starts editing the sheet: it would overwrite their changes.
import { readFile, writeFile } from 'node:fs/promises';
import { parseCsv, toCsv, slug } from './csv.mjs';
import { SHEET_ID, sheetUrl } from './config.mjs';

const cachePath = 'data/geocode-cache.json';
const cache = JSON.parse(await readFile(cachePath, 'utf8').catch(() => '{}'));
const inArea = (lat, lng) => lat > -40.5 && lat < -36.5 && lng > 173.5 && lng < 178.5;

async function geocode(query) {
  if (!(query in cache)) {
    await new Promise((r) => setTimeout(r, 1100));
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=nz&q=${encodeURIComponent(query)}`;
    const res = await fetch(url, { headers: { 'User-Agent': 'map-data-build/0.1' } });
    if (!res.ok) throw new Error(`Geocoder returned ${res.status}`);
    const [hit] = await res.json();
    cache[query] = hit ? { lat: +hit.lat, lng: +hit.lon, match: hit.display_name } : null;
    await writeFile(cachePath, JSON.stringify(cache, null, 1));
  }
  const hit = cache[query];
  return hit && inArea(hit.lat, hit.lng) ? hit : null;
}

// Try the sheet's text first; the shorter fallback is marked for checking.
async function locate(name, mapLocation) {
  const full = await geocode(mapLocation);
  if (full) return { ...full, check: 'Check pin' };
  const short = await geocode(`${name}, New Zealand`);
  if (short) return { ...short, check: 'Check pin (name-only match)' };
  return { lat: '', lng: '', check: 'Not found - add by hand' };
}

const res = await fetch(sheetUrl(SHEET_ID, 'Master directory'));
const { header, records } = parseCsv(await res.text());
if (!header.includes('Map location')) throw new Error('Master directory tab not found or sheet not shared');

const destinations = [
  ['hamilton-airport', 'Hamilton Airport', 'Waikato', 'Hamilton Airport, New Zealand'],
  ['hamilton', 'Hamilton', 'Waikato', 'Hamilton, Waikato, New Zealand'],
  ['raglan', 'Raglan', 'Waikato', 'Raglan, Waikato, New Zealand'],
  ['hobbiton', 'Hobbiton Movie Set', 'Waikato', 'Hobbiton Movie Set, New Zealand'],
  ['mount-maunganui', 'Mount Maunganui', 'Bay of Plenty', 'Mount Maunganui, Tauranga, New Zealand'],
  ['rotorua', 'Rotorua', 'Rotorua', 'Rotorua, New Zealand'],
  ['taupo', 'Taupō', 'Taupō', 'Taupō, New Zealand'],
  ['waitomo', 'Waitomo', 'Waitomo', 'Waitomo Caves, New Zealand'],
  ['ohakune', 'Ohakune', 'Ruapehu', 'Ohakune, New Zealand'],
  ['whakapapa', 'Whakapapa', 'Ruapehu', 'Whakapapa Village, New Zealand'],
];

const extra = ['ID', 'Latitude', 'Longitude', 'Pin check', 'Image URL', 'Image credit', 'Booking URL', 'Publish', 'Description'];
const outHeader = ['ID', ...header, ...extra.slice(1)];
const used = new Set();
const uniqueId = (name) => {
  let id = slug(name), n = 2;
  while (used.has(id)) id = `${slug(name)}-${n++}`;
  used.add(id);
  return id;
};

const places = [];
for (const [id, name, region, query] of destinations) {
  used.add(id);
  const g = await locate(name, query);
  places.push({ ID: id, Name: name, Region: region, Category: 'Destination', 'Map location': query,
    Season: 'Both', Latitude: g.lat, Longitude: g.lng, 'Pin check': g.check, Publish: 'Yes' });
}
for (const r of records) {
  // Rental brands geocode to other cities' branches, so they are never pinned automatically.
  const g = r.Category === 'Rental car'
    ? { lat: '', lng: '', check: 'Not pinned (rental car)' }
    : await locate(r.Name, r['Map location']);
  const closed = /closed/i.test(r.Status);
  places.push({ ...r, ID: uniqueId(r.Name), Region: r.Region === 'Taupo' ? 'Taupō' : r.Region,
    Latitude: g.lat, Longitude: g.lng, 'Pin check': g.check, Publish: closed ? 'No' : 'Yes' });
}
// Different names landing on one point usually means an area-level match.
const key = (p) => p.Latitude === '' ? '' : p.Latitude.toFixed(4) + ',' + p.Longitude.toFixed(4);
const seen = new Map();
for (const p of places) if (key(p)) seen.set(key(p), (seen.get(key(p)) ?? 0) + 1);
for (const p of places) if (p.Category !== 'Destination' && seen.get(key(p)) > 1) p['Pin check'] = 'Approximate - shares a point';

await writeFile('sheet-import/Master directory.csv', toCsv(outHeader, places));

const missing = places.filter((p) => p.Latitude === '');
console.log(`${places.length} places, ${missing.length} not found:\n${missing.map((p) => '  ' + p.Name).join('\n')}`);
