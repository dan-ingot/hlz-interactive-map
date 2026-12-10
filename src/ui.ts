import type { Place, Stop, Trip } from './types';
import { AIRPORT_ID, category, pinHtml } from './categories';
import { icon } from './icons';
import { duration, esc, plural } from './format';
import type { Filters } from './filters';
import { kindOf, nearbyKinds, type Nearby } from './nearby';

const tag = (iconName: string, text: string) =>
  `<li class="tag"><span class="tag-icon">${icon(iconName)}</span><span>${esc(text)}</span></li>`;

export const stopCount = (trip: Trip) => trip.stops.filter((s) => s.placeId !== AIRPORT_ID).length;

export function tripTags(trip: Trip) {
  return `<ul class="tags" aria-label="Trip summary">${[
    tag('tag-calendar', plural(trip.days, 'day')),
    tag('tag-pin', plural(stopCount(trip), 'stop')),
    trip.totalKm != null ? tag('tag-path', `${trip.totalKm} km`) : '',
    trip.totalMinutes != null ? tag('tag-car', duration(trip.totalMinutes)) : '',
  ].join('')}</ul>`;
}

const CHEVRON = '<svg class="chevron" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/** A labelled dropdown: the button shows the current choice; its list holds every option. */
function dropdown(group: string, label: string, options: [string, string][], selected: string) {
  const current = options.find(([value]) => value === selected) ?? options[0];
  const id = `filter-${group}`;
  return `<div class="filter">
    <span class="filter-label" id="${id}-label">${label}</span>
    <button type="button" class="dropdown" data-dropdown="${group}" aria-haspopup="listbox" aria-expanded="false"
      aria-controls="${id}-list" aria-labelledby="${id}-label ${id}-value">
      <span id="${id}-value">${esc(current[1])}</span>${CHEVRON}
    </button>
    <ul class="dropdown-list" id="${id}-list" role="listbox" aria-labelledby="${id}-label" hidden>
      ${options.map(([value, text]) => `<li role="option" tabindex="-1" aria-selected="${value === current[0]}" data-filter="${group}" data-value="${esc(value)}">${esc(text)}</li>`).join('')}
    </ul>
  </div>`;
}

export function tripFilters(all: Trip[], f: Filters) {
  const days = [...new Set(all.map((t) => t.days))].sort((a, b) => a - b);
  const seasons = [...new Set(all.map((t) => t.season).filter(Boolean))];
  return `<section class="filters" aria-label="Filter trips">
    ${dropdown('days', 'Trip length', [['', 'Any'], ...days.map((d): [string, string] => [String(d), plural(d, 'day')])], f.days == null ? '' : String(f.days))}
    ${dropdown('season', 'Season', [['', 'Any'], ...seasons.map((s): [string, string] => [s, s])], f.season ?? '')}
    ${dropdown('audience', 'Travelling as', [['any', 'Anyone'], ['families', 'Family'], ['couples', 'Couple']], f.audience)}
  </section>`;
}

export function interestBar(options: { label: string; id: string }[], selected: Set<string>) {
  return `<button type="button" class="chip chip-map" data-interest="" aria-pressed="${selected.size === 0}">All</button>`
    + options.map((o) => `<button type="button" class="chip chip-map" data-interest="${esc(o.label)}" aria-pressed="${selected.has(o.label)}">${pinHtml(o.id, 18)}<span>${esc(o.label)}</span></button>`).join('');
}

export function tripList(trips: Trip[], all: Trip[], f: Filters) {
  return `<div class="trip-list">
    <h2 class="list-heading">Start with an itinerary</h2>
    ${tripFilters(all, f)}
    ${trips.length ? '' : `<div class="no-trips"><p>No trips match these filters yet.</p><button type="button" class="btn btn-secondary" data-action="clear-filters"><span>Clear filters</span></button></div>`}
    ${trips.map((t) => `
      <article class="trip-card" data-trip="${esc(t.id)}">
        ${tripTags(t)}
        <h3 class="trip-title">${esc(t.title)}</h3>
        <p class="blurb">${esc(t.blurb)}</p>
        <button type="button" class="btn btn-card" data-action="open-trip" data-trip="${esc(t.id)}">
          <span>Explore trip</span><span class="ic ic-dark">${icon('arrow-right-dark')}</span><span class="ic ic-light">${icon('arrow-right-light')}</span>
        </button>
      </article>`).join('')}
  </div>`;
}

function photo(place: Place | undefined, src: string | null, credit = '') {
  if (src) {
    return `<figure class="photo"><img src="${esc(src)}" alt="" loading="lazy">${credit ? `<figcaption>${esc(credit)}</figcaption>` : ''}</figure>`;
  }
  const id = place?.id === AIRPORT_ID ? 'airport' : place?.categoryId ?? 'destination';
  return `<figure class="photo photo-placeholder">${pinHtml(id, 40)}<figcaption>Photo coming soon</figcaption></figure>`;
}

function directionsUrl(from: Place, to: Place) {
  const q = new URLSearchParams({ api: '1', origin: `${from.lat},${from.lng}`, destination: `${to.lat},${to.lng}`, travelmode: 'driving' });
  return `https://www.google.com/maps/dir/?${q}`;
}

export function tripView(trip: Trip, index: number, places: Map<string, Place>) {
  const stop: Stop = trip.stops[index];
  const place = places.get(stop.placeId)!;
  const previous = index > 0 ? places.get(trip.stops[index - 1].placeId)! : null;
  const last = index === trip.stops.length - 1;
  const legTags = [
    tag('tag-calendar', `Day ${stop.day}`),
    stop.fromPrevious ? tag('tag-path', `${stop.fromPrevious.km} km`) : '',
    stop.fromPrevious ? tag('tag-car', duration(stop.fromPrevious.minutes)) : '',
  ].join('');

  return `<div class="trip-view">
    <header class="trip-head">
      <button type="button" class="back" data-action="list">${icon('arrow-left-green')}<span>All trips</span></button>
      ${tripTags(trip)}
      <h2 class="trip-title trip-title-lg">${esc(trip.title)}</h2>
    </header>
    <section class="stop" aria-label="Stop ${index + 1} of ${trip.stops.length}">
      ${photo(place, place.image, place.imageCredit)}
      <ol class="progress" aria-label="Stop ${index + 1} of ${trip.stops.length}">
        ${trip.stops.map((_, i) => `<li class="${i <= index ? 'done' : ''}"><button type="button" data-action="go-stop" data-index="${i}" aria-label="Go to stop ${i + 1}"></button></li>`).join('')}
      </ol>
      <h3 class="stop-title${stop.title.length > 8 ? ' stop-title-long' : ''}">${esc(stop.title)}</h3>
      <ul class="tags" aria-label="Stop summary">${legTags}</ul>
      ${stop.description ? `<p class="stop-desc">${esc(stop.description)}</p>` : ''}
      <dl class="stop-facts">
        ${stop.overnight ? `<div><dt>Overnight</dt><dd>${esc(stop.overnight)}</dd></div>` : ''}
        ${stop.drivingNote ? `<div><dt>Driving</dt><dd>${esc(stop.drivingNote)}</dd></div>` : ''}
      </dl>
      <div class="links">
        ${previous ? `<a class="link" href="${directionsUrl(previous, place)}" target="_blank" rel="noopener" data-track="directions">Directions${icon('arrow-up-right-green')}</a>` : ''}
        ${place.website ? `<a class="link" href="${esc(place.website)}" target="_blank" rel="noopener" data-track="website">Website${icon('arrow-up-right-green')}</a>` : ''}
      </div>
      <section class="nearby" aria-labelledby="nearby-heading"></section>
    </section>
    <nav class="stop-nav" aria-label="Stops">
      <button type="button" class="btn btn-secondary" data-action="prev" ${index === 0 ? 'disabled' : ''}>${icon('arrow-left-dark')}<span>Prev stop</span></button>
      <button type="button" class="btn btn-primary" data-action="${last ? 'list' : 'next'}"><span>${last ? 'All trips' : 'Next stop'}</span>${icon('arrow-right-light')}</button>
    </nav>
  </div>`;
}

export function placeCard(place: Place) {
  const c = category(place.id === AIRPORT_ID ? 'airport' : place.categoryId);
  const actions = [
    place.website ? `<a class="btn btn-secondary" href="${esc(place.website)}" target="_blank" rel="noopener" data-track="website"><span>More</span>${icon('arrow-up-right-dark')}</a>` : '',
    place.bookingUrl ? `<a class="btn btn-secondary" href="${esc(place.bookingUrl)}" target="_blank" rel="noopener sponsored" data-track="booking"><span>Book</span>${icon('arrow-up-right-dark')}</a>` : '',
  ].join('');
  return `<article class="place-card" aria-label="${esc(place.name)}">
    <button type="button" class="close" data-action="close-card" aria-label="Close">×</button>
    ${photo(place, place.image, place.imageCredit)}
    <div class="title-row"><h3>${esc(place.name)}</h3>${pinHtml(place.id === AIRPORT_ID ? 'airport' : place.categoryId, 29)}</div>
    <p class="meta">${esc([c.label, place.region].filter(Boolean).join(' · '))}</p>
    ${place.description ? `<p class="desc">${esc(place.description)}</p>` : ''}
    ${actions ? `<div class="actions">${actions}</div>` : ''}
  </article>`;
}

const km = (n: number) => (n < 0.1 ? 'under 100 m' : n < 1 ? `${Math.round(n * 1000 / 50) * 50} m` : `${n < 10 ? n.toFixed(1) : Math.round(n)} km`);

/** "Nearby" under a trip stop: chips to narrow by kind of place, then the places closest first. */
export function nearbySection(nearby: Nearby, kind: string) {
  if (!nearby.items.length) return '';
  const kinds = nearbyKinds(nearby.items);
  const shown = nearby.items.filter(({ place }) => !kind || kindOf(place) === kind);
  const chip = (value: string, inner: string, label: string) =>
    `<button type="button" class="chip nearby-chip" data-nearby-kind="${esc(value)}" aria-pressed="${kind === value}" aria-label="${esc(label)}">${inner}</button>`;
  return `<h4 class="nearby-heading" id="nearby-heading">Nearby <span>within ${nearby.radius} km</span></h4>
    <div class="nearby-chips" role="group" aria-label="Show nearby">
      ${chip('', `All ${nearby.items.length}`, `All ${nearby.items.length} nearby places`)}
      ${kinds.map((k) => chip(k.label, `${pinHtml(k.id, 22)}<span>${k.count}</span>`, `${k.label}: ${k.count}`)).join('')}
    </div>
    <ul class="nearby-list">
      ${shown.map(({ place, km: d }) => `<li><button type="button" class="nearby-item" data-place="${esc(place.id)}">
        ${pinHtml(place.categoryId, 26)}
        <span class="nearby-text"><span class="nearby-name">${esc(place.name)}</span><span class="nearby-meta">${esc(kindOf(place))} · ${km(d)} away</span></span>
      </button></li>`).join('')}
    </ul>`;
}
