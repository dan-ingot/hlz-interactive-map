import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv } from '../scripts/csv.mjs';
import { transform } from '../scripts/transform.mjs';

const places = `ID,Name,Region,Category,Latitude,Longitude,Image URL,Booking URL,Publish,Status,Description / notes,Description
a,"Alpha, the first",Waikato,Destination,-37.8,175.3,,,Yes,,internal note,
b,Beta,Rotorua,Walk / outdoor,-38.1,176.2,http://x/y.jpg,,Yes,,,
c,Gone,Ruapehu,Accommodation,-39,175.5,,,Yes,CLOSED - do not book,,
d,NoPin,Waikato,Walk / outdoor,,,,,Yes,,,`;
const trips = `ID,Title,Season,Days,Blurb,Image URL,Publish
t,Trip,Summer,7,Blurb,,Yes`;
const stops = `Trip ID,Order,Day,Place ID,Stop title,Overnight,Description,Driving note
t,2,1,b,,,,
t,1,1,a,,,,`;

const run = (p = places, t = trips, s = stops) =>
  transform({ places: parseCsv(p), trips: parseCsv(t), stops: parseCsv(s) });

test('builds places and ordered stops', () => {
  const { data, errors } = run();
  assert.deepEqual(errors, []);
  assert.deepEqual(data.places.map((p) => p.id), ['a', 'b']);
  assert.equal(data.places[0].name, 'Alpha, the first');
  assert.deepEqual(data.trips[0].stops.map((s) => s.placeId), ['a', 'b']);
});

test('keeps internal notes private and rejects non-https links', () => {
  const { data, warnings } = run();
  assert.equal(data.places[0].description, '');
  assert.equal(data.places[1].image, null);
  assert.ok(warnings.some((w) => w.includes('https')));
});

test('a stop pointing at a hidden place fails the build', () => {
  const { data, errors } = run(places, trips, stops.replace(',b,', ',c,'));
  assert.equal(data, null);
  assert.ok(errors[0].includes('not a visible place'));
});

test('a wrong tab (missing columns) fails the build', () => {
  const { data, errors } = run(places, 'Source CSV,Notes\nx,y');
  assert.equal(data, null);
  assert.ok(errors[0].startsWith('Trips: missing column'));
});

test('duplicate IDs fail the build', () => {
  assert.equal(run(`${places}\na,Copy,W,Destination,-37,175,,,Yes,,,`).data, null);
});

test('trip audience is optional and passed through', () => {
  assert.equal(run().data.trips[0].audience, '');
  const withAudience = trips.replace('Publish\n', 'Publish,Audience\n') + ',Families';
  assert.equal(run(places, withAudience).data.trips[0].audience, 'Families');
});

test('trip featured flag is optional', () => {
  assert.equal(run().data.trips[0].featured, false);
  const withFeatured = trips.replace('Publish\n', 'Publish,Featured\n') + ',Yes';
  assert.equal(run(places, withFeatured).data.trips[0].featured, true);
});
