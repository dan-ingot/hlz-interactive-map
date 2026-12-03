import type { Place, Stop, Trip } from './types';
import { AIRPORT_ID, category, pinHtml } from './categories';
import { icon } from './icons';
import { duration, esc, plural } from './format';
import type { Filters } from './filters';

const tag = (iconName: string, text: string) =>
  `<li class="tag"><span class="tag-icon">${icon(iconName)}</span><span>${esc(text)}</span></li>`;

const stopCount = (trip: Trip) => trip.stops.filter((s) => s.placeId !== AIRPORT_ID).length;

function tripTags(trip: Trip) {
  return `<ul class="tags" aria-label="Trip summary">${[
    tag('tag-calendar', plural(trip.days, 'day')),
    tag('tag-pin', plural(stopCount(trip), 'stop')),
    trip.totalKm != null ? tag('tag-path', `${trip.totalKm} km`) : '',
    trip.totalMinutes != null ? tag('tag-car', duration(trip.totalMinutes)) : '',
  ].join('')}</ul>`;
}

const chip = (group: string, value: string, text: string, pressed: boolean) =>
  `<button type="button" class="chip" data-filter="${group}" data-value="${esc(value)}" aria-pressed="${pressed}">${esc(text)}</button>`;

function chipRow(label: string, chips: string) {
  return `<div class="filter-row"><h3 class="filter-label">${label}</h3><div class="chips" role="group" aria-label="${label}">${chips}</div></div>`;
}

export function tripFilters(all: Trip[], f: Filters) {
  const days = [...new Set(all.map((t) => t.days))].sort((a, b) => a - b);
  const seasons = [...new Set(all.map((t) => t.season).filter(Boolean))];
  return `<section class="filters" aria-label="Filter trips">
    ${chipRow('Trip length', chip('days', '', 'Any', f.days == null) + days.map((d) => chip('days', String(d), plural(d, 'day'), f.days === d)).join(''))}
    ${chipRow('Season', chip('season', '', 'Any', f.season == null) + seasons.map((s) => chip('season', s, s, f.season === s)).join(''))}
    ${chipRow('Travelling as', chip('audience', 'any', 'Anyone', f.audience === 'any') + chip('audience', 'families', 'Family', f.audience === 'families') + chip('audience', 'couples', 'Couple', f.audience === 'couples'))}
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
      <h3 class="stop-title${stop.title.length > 12 ? ' stop-title-long' : ''}">${esc(stop.title)}</h3>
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
