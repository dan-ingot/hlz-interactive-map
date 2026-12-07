import { slug } from './csv.mjs';

const REQUIRED = {
  places: ['ID', 'Name', 'Region', 'Category', 'Latitude', 'Longitude', 'Image URL', 'Booking URL', 'Publish'],
  trips: ['ID', 'Title', 'Season', 'Days', 'Blurb', 'Image URL', 'Publish'],
  stops: ['Trip ID', 'Order', 'Day', 'Place ID', 'Stop title', 'Overnight', 'Description', 'Driving note'],
};
const TAB = { places: 'Master directory', trips: 'Trips', stops: 'Stops' };
const published = (v) => /^(yes|y|true)$/i.test(v);

/** Validates the three tabs and returns { data, errors, warnings }. */
export function transform(tabs) {
  const errors = [], warnings = [];
  for (const [key, columns] of Object.entries(REQUIRED)) {
    const missing = columns.filter((c) => !tabs[key].header.includes(c));
    if (missing.length) errors.push(`${TAB[key]}: missing column(s) ${missing.join(', ')}`);
    else if (!tabs[key].records.length) errors.push(`${TAB[key]}: no rows`);
  }
  if (errors.length) return { data: null, errors, warnings };

  const url = (value, where) => {
    if (!value) return null;
    if (/^https:\/\/\S+$/i.test(value)) return value;
    warnings.push(`${where}: link ignored, it must start with https://`);
    return null;
  };

  const places = new Map(), ids = new Set();
  for (const r of tabs.places.records) {
    const where = `Master directory "${r.Name || r.ID}"`;
    if (!r.ID || !r.Name) { errors.push(`${where}: ID and Name are required`); continue; }
    if (ids.has(r.ID)) { errors.push(`${where}: duplicate ID "${r.ID}"`); continue; }
    ids.add(r.ID);
    if (!published(r.Publish)) continue;
    if (/closed/i.test(r.Status ?? '')) { warnings.push(`${where}: hidden because Status says closed`); continue; }
    const lat = Number(r.Latitude), lng = Number(r.Longitude);
    if (!r.Latitude || !r.Longitude || !(lat >= -48 && lat <= -34) || !(lng >= 166 && lng <= 179)) {
      warnings.push(`${where}: not shown, coordinates missing or outside New Zealand`);
      continue;
    }
    places.set(r.ID, {
      id: r.ID, name: r.Name, region: r.Region, category: r.Category, categoryId: slug(r.Category),
      lat, lng, season: r.Season ?? '', audience: r.Audience ?? '',
      // 'Description / notes' holds internal notes, so only a 'Description' column is public.
      description: r.Description ?? '', website: url(r['Website / source'], where),
      image: url(r['Image URL'], where), imageCredit: r['Image credit'] || '',
      bookingUrl: url(r['Booking URL'], where),
    });
  }

  const trips = [], tripIds = new Set(tabs.trips.records.map((r) => r.ID));
  for (const s of tabs.stops.records) {
    if (!tripIds.has(s['Trip ID'])) errors.push(`Stops: unknown Trip ID "${s['Trip ID']}"`);
  }
  for (const t of tabs.trips.records) {
    if (!published(t.Publish)) continue;
    const where = `Trip "${t.ID}"`;
    if (!t.ID || !t.Title) errors.push(`${where}: ID and Title are required`);
    if (!(Number(t.Days) > 0)) errors.push(`${where}: Days must be a number`);
    if (trips.some((x) => x.id === t.ID)) errors.push(`${where}: duplicate ID`);
    const rows = tabs.stops.records.filter((s) => s['Trip ID'] === t.ID);
    if (rows.length < 2) errors.push(`${where}: needs at least two stops`);
    if (rows.some((s) => !(Number(s.Order) > 0))) errors.push(`${where}: every stop needs a numeric Order`);
    if (new Set(rows.map((s) => Number(s.Order))).size !== rows.length) errors.push(`${where}: two stops share an Order number`);
    const stops = rows.sort((a, b) => a.Order - b.Order).map((s) => {
      if (!places.has(s['Place ID'])) errors.push(`${where}: stop ${s.Order} uses "${s['Place ID']}", which is not a visible place`);
      return {
        placeId: s['Place ID'], day: Number(s.Day), title: s['Stop title'] || places.get(s['Place ID'])?.name,
        overnight: s.Overnight, description: s.Description, drivingNote: s['Driving note'],
      };
    });
    trips.push({
      id: t.ID, title: t.Title, season: t.Season, days: Number(t.Days), blurb: t.Blurb,
      // Optional column, e.g. "Families; couples". Blank means the trip suits everyone.
      audience: t.Audience ?? '',
      // Optional column: trips set to Yes appear in the featured carousel (all trips if none are).
      featured: published(t.Featured ?? ''),
      image: url(t['Image URL'], where), stops,
    });
  }
  if (!trips.length) errors.push('Trips: nothing is set to publish');

  return { data: errors.length ? null : { places: [...places.values()], trips }, errors, warnings };
}
