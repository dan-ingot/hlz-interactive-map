import type { Place, Trip } from './types';
import { AIRPORT_ID, category } from './categories';

export interface NearbyPlace { place: Place; km: number }
export interface Nearby { radius: number; items: NearbyPlace[] }

// Look within 5 km first. Quieter stops (Hobbiton, Raglan) widen the search so the list isn't empty.
const RADII = [5, 10, 25];
const ENOUGH = 3;

export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const r = (x: number) => (x * Math.PI) / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** Places near a trip stop, closest first. Towns and the trip's own stops are left out. */
export function nearbyPlaces(stop: Place, trip: Trip, all: Place[]): Nearby {
  const stopIds = new Set(trip.stops.map((s) => s.placeId));
  const candidates = all
    .filter((p) => p.categoryId !== 'destination' && p.id !== AIRPORT_ID && !stopIds.has(p.id))
    .map((place) => ({ place, km: distanceKm(stop, place) }))
    .sort((a, b) => a.km - b.km);
  for (const radius of RADII) {
    const items = candidates.filter((c) => c.km <= radius);
    if (items.length >= ENOUGH || radius === RADII[RADII.length - 1]) return { radius, items };
  }
  return { radius: RADII[0], items: [] };
}

/** One chip per kind of place (by its label, so "Experience" covers both experience categories). */
export function nearbyKinds(items: NearbyPlace[]) {
  const kinds = new Map<string, { label: string; id: string; count: number }>();
  for (const { place } of items) {
    const label = category(place.categoryId).label;
    const kind = kinds.get(label) ?? { label, id: place.categoryId, count: 0 };
    kind.count += 1;
    kinds.set(label, kind);
  }
  return [...kinds.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

export const kindOf = (p: Place) => category(p.categoryId).label;
