// Road geometry, distance and drive time per leg, cached in data/route-cache.json.
// Uses the public OSRM demo server: fine for development, replace before launch.
import { readFile, writeFile } from 'node:fs/promises';

const cachePath = 'data/route-cache.json';

export async function addRoutes(data, warnings) {
  const cache = JSON.parse(await readFile(cachePath, 'utf8').catch(() => '{}'));
  const places = new Map(data.places.map((p) => [p.id, p]));
  for (const trip of data.trips) {
    const points = trip.stops.map((s) => places.get(s.placeId));
    const key = points.map((p) => `${p.lng.toFixed(5)},${p.lat.toFixed(5)}`).join(';');
    if (!cache[key]) {
      try {
        const res = await fetch(`https://router.project-osrm.org/route/v1/driving/${key}?overview=simplified&geometries=geojson`);
        const body = await res.json();
        if (body.code !== 'Ok') throw new Error(body.code);
        const [route] = body.routes;
        cache[key] = {
          line: route.geometry.coordinates,
          legs: route.legs.map((l) => ({ km: Math.round(l.distance / 1000), minutes: Math.round(l.duration / 60) })),
        };
        await writeFile(cachePath, JSON.stringify(cache));
      } catch (error) {
        warnings.push(`Trip "${trip.id}": no road route (${error.message}), using straight lines`);
      }
    }
    const route = cache[key];
    trip.line = route?.line ?? points.map((p) => [p.lng, p.lat]);
    trip.stops.forEach((stop, i) => { stop.fromPrevious = (i && route?.legs[i - 1]) || null; });
    trip.totalKm = route ? route.legs.reduce((n, l) => n + l.km, 0) : null;
    trip.totalMinutes = route ? route.legs.reduce((n, l) => n + l.minutes, 0) : null;
  }
}
