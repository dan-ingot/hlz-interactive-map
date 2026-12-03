import type { Place, Trip } from './types';
import { AIRPORT_ID, category } from './categories';

export type Audience = 'any' | 'families' | 'couples';

export interface Filters {
  days: number | null;       // trip length, or null for any
  season: string | null;     // 'Summer' | 'Winter' | null
  audience: Audience;        // narrows trips and places
  interests: Set<string>;    // category labels to show on the map; empty means all
}

export const emptyFilters = (): Filters => ({ days: null, season: null, audience: 'any', interests: new Set() });

export const isFiltered = (f: Filters) => f.days != null || f.season != null || f.audience !== 'any';

/**
 * Sheet audience text is free-form ("Couples; families", "Both", "Families and couples").
 * Blank means it suits everyone.
 */
export function suits(text: string, audience: Audience): boolean {
  if (audience === 'any' || !text.trim()) return true;
  const t = text.toLowerCase();
  if (/\bboth\b/.test(t)) return true;
  return audience === 'families' ? /famil/.test(t) : /couple/.test(t);
}

export const tripMatches = (trip: Trip, f: Filters) =>
  (f.days == null || trip.days === f.days)
  && (f.season == null || trip.season === f.season)
  && suits(trip.audience, f.audience);

export const placeMatches = (place: Place, f: Filters) =>
  (f.interests.size === 0 || f.interests.has(category(place.categoryId).label))
  && suits(place.audience, f.audience);

/** Interest chips: one per category present on the map, with the category id used for its pin. */
export function interestOptions(places: Place[]) {
  const seen = new Map<string, string>();
  for (const p of places) {
    if (p.categoryId === 'destination' || p.id === AIRPORT_ID) continue;
    const label = category(p.categoryId).label;
    if (!seen.has(label)) seen.set(label, p.categoryId);
  }
  return [...seen].map(([label, id]) => ({ label, id }));
}
