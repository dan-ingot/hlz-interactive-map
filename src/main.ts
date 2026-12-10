import '@fontsource/barlow-condensed/700.css';
import '@fontsource/barlow/800.css';
import './styles.css';
import type { MapData, Place, Trip } from './types';
import { TripMap } from './map';
import { interestBar, nearbySection, placeCard, tripList, tripView } from './ui';
import { kindOf, nearbyPlaces, type Nearby } from './nearby';
import { emptyFilters, interestOptions, placeMatches, tripMatches, type Audience } from './filters';
import { icon } from './icons';
import { currentSeason } from './format';
import { reportHeight, send, track } from './embed';

const drawer = document.querySelector<HTMLElement>('#drawer')!;
const cardSlot = document.querySelector<HTMLElement>('#card-slot')!;
const interestsEl = document.querySelector<HTMLElement>('#interests')!;
const filters = emptyFilters();

type View = { trip: Trip; index: number } | null;
let view: View = null;

async function start() {
  reportHeight();
  let data: MapData;
  try {
    const res = await fetch('data.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(String(res.status));
    data = await res.json();
  } catch {
    drawer.innerHTML = '<p class="error">The trip map could not load. Please refresh the page.</p>';
    return;
  }

  const places = new Map<string, Place>(data.places.map((p) => [p.id, p]));
  const season = currentSeason();
  const trips = [...data.trips].sort((a, b) => Number(b.season === season) - Number(a.season === season));

  const map = new TripMap(document.querySelector<HTMLElement>('#map')!, data, { onPlace: openPlace });
  document.querySelector('#zoom-in')!.innerHTML = icon('zoom-in');
  document.querySelector('#zoom-out')!.innerHTML = icon('zoom-out');
  document.querySelector('#zoom-in')!.addEventListener('click', () => map.zoom(1));
  document.querySelector('#zoom-out')!.addEventListener('click', () => map.zoom(-1));
  new ResizeObserver(() => map.resize()).observe(document.querySelector('#map')!);

  const interests = interestOptions(data.places);
  const renderInterests = () => { interestsEl.innerHTML = interestBar(interests, filters.interests); };
  const applyPlaceFilter = () => map.setFilter((p) => placeMatches(p, filters));
  renderInterests();

  interestsEl.addEventListener('click', (e) => {
    const chip = (e.target as HTMLElement).closest<HTMLElement>('[data-interest]');
    if (!chip) return;
    const label = chip.dataset.interest!;
    if (!label) filters.interests.clear();
    else if (filters.interests.has(label)) filters.interests.delete(label);
    else filters.interests.add(label);
    renderInterests();
    interestsEl.querySelector<HTMLElement>(`[data-interest="${CSS.escape(label)}"]`)?.focus();
    applyPlaceFilter();
    closeCard();
    track('filter_changed', { filter: 'interests', value: [...filters.interests].join('|') || 'all' });
  });

  // The place whose card is open stays ringed on the map; hovering another nearby row rings that one instead.
  let chosen: string | null = null;

  function openPlace(id: string) {
    const place = places.get(id)!;
    cardSlot.innerHTML = placeCard(place);
    chosen = id;
    map.highlight(id);
    cardSlot.querySelector<HTMLElement>('.close')!.focus({ preventScroll: true });
    track('place_opened', { place: id, category: place.category });
  }

  function closeCard() { cardSlot.innerHTML = ''; chosen = null; map.highlight(null); }

  function showList() {
    view = null;
    closeCard();
    renderList();
    drawer.scrollTop = 0;
    map.show(null);
  }

  function renderList() {
    drawer.innerHTML = tripList(trips.filter((t) => tripMatches(t, filters)), trips, filters);
  }

  // ---- Filter dropdowns ----
  const listOf = (button: HTMLElement) => document.getElementById(button.getAttribute('aria-controls')!)!;

  function closeDropdowns(except?: HTMLElement) {
    drawer.querySelectorAll<HTMLElement>('[data-dropdown][aria-expanded="true"]').forEach((b) => {
      if (b === except) return;
      b.setAttribute('aria-expanded', 'false');
      listOf(b).hidden = true;
    });
  }

  function toggleDropdown(button: HTMLElement) {
    const open = button.getAttribute('aria-expanded') !== 'true';
    closeDropdowns(button);
    button.setAttribute('aria-expanded', String(open));
    const list = listOf(button);
    list.hidden = !open;
    if (open) (list.querySelector<HTMLElement>('[aria-selected="true"]') ?? list.querySelector<HTMLElement>('[role=option]'))?.focus();
  }

  drawer.addEventListener('keydown', (e) => {
    const target = e.target as HTMLElement;
    const option = target.closest<HTMLElement>('[role=option]');
    if (target.dataset.dropdown && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      if (target.getAttribute('aria-expanded') !== 'true') toggleDropdown(target);
      return;
    }
    if (!option) return;
    const options = [...option.parentElement!.querySelectorAll<HTMLElement>('[role=option]')];
    const i = options.indexOf(option);
    const button = drawer.querySelector<HTMLElement>(`[data-dropdown="${option.dataset.filter}"]`)!;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      options[(i + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length].focus();
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      options[e.key === 'Home' ? 0 : options.length - 1].focus();
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setFilter(option.dataset.filter!, option.dataset.value ?? '');
    } else if (e.key === 'Escape' || e.key === 'Tab') {
      if (e.key === 'Escape') e.preventDefault();
      closeDropdowns();
      if (e.key === 'Escape') button.focus();
    }
  });

  // A click anywhere outside an open dropdown closes it.
  document.addEventListener('click', (e) => {
    if (!(e.target as HTMLElement).closest('.filter')) closeDropdowns();
  });

  function setFilter(group: string, value: string) {
    if (group === 'days') filters.days = value ? Number(value) : null;
    else if (group === 'season') filters.season = value || null;
    else if (group === 'audience') { filters.audience = value as Audience; applyPlaceFilter(); }
    renderList();
    map.preview(null);
    // Re-rendering replaces the dropdowns, so put focus back on the one that was used.
    drawer.querySelector<HTMLElement>(`[data-dropdown="${group}"]`)?.focus();
    track('filter_changed', { filter: group, value: value || 'any' });
  }

  // ---- Nearby places under the current stop ----
  let nearby: Nearby = { radius: 0, items: [] };
  let nearbyKind = '';
  const nearbyShown = () => nearby.items.filter(({ place }) => !nearbyKind || kindOf(place) === nearbyKind).map(({ place }) => place);
  function renderNearby() {
    const el = drawer.querySelector<HTMLElement>('.nearby');
    if (el) el.innerHTML = nearbySection(nearby, nearbyKind);
  }

  function showStop(trip: Trip, index: number, move: 'fit' | 'stop') {
    view = { trip, index };
    closeCard();
    drawer.innerHTML = tripView(trip, index, places);
    nearby = nearbyPlaces(places.get(trip.stops[index].placeId)!, trip, data.places);
    nearbyKind = '';
    renderNearby();
    drawer.querySelector('.stop')?.scrollTo(0, 0);
    map.show(view, move, nearbyShown());
    track('stop_viewed', { trip: trip.id, stop: index + 1, place: trip.stops[index].placeId });
  }

  drawer.addEventListener('click', (e) => {
    const target = (e.target as HTMLElement).closest<HTMLElement>('[data-action], [data-dropdown], [data-filter], [data-nearby-kind], [data-place], a[data-track]');
    if (!target) return;
    if (target.dataset.nearbyKind != null) {
      nearbyKind = target.dataset.nearbyKind;
      renderNearby();
      drawer.querySelector<HTMLElement>(`[data-nearby-kind="${CSS.escape(nearbyKind)}"]`)?.focus();
      map.setNearby(nearbyShown());
      track('nearby_filter', { trip: view?.trip.id ?? '', kind: nearbyKind || 'all' });
      return;
    }
    if (target.dataset.place) {
      const id = target.dataset.place;
      openPlace(id);
      map.reveal(id);
      // On phones the map sits above the list: bring it (and the card on it) into view.
      if (window.innerWidth < 768) document.querySelector('.map-pane')!.scrollIntoView({ behavior: 'smooth', block: 'start' });
      track('nearby_opened', { trip: view?.trip.id ?? '', place: id });
      return;
    }
    if (target.dataset.dropdown) return toggleDropdown(target);
    if (target.dataset.filter) return setFilter(target.dataset.filter, target.dataset.value ?? '');
    if (target.matches('a[data-track]')) {
      return track('outbound_click', { kind: target.dataset.track!, url: (target as HTMLAnchorElement).href, trip: view?.trip.id ?? '' });
    }
    const action = target.dataset.action;
    if (action === 'open-trip') {
      const trip = trips.find((t) => t.id === target.dataset.trip)!;
      track('trip_opened', { trip: trip.id });
      showStop(trip, 0, 'fit');
    } else if (action === 'list') showList();
    else if (action === 'clear-filters') {
      Object.assign(filters, { days: null, season: null, audience: 'any' });
      applyPlaceFilter();
      renderList();
    }
    else if (view && action === 'next') showStop(view.trip, view.index + 1, 'stop');
    else if (view && action === 'prev') showStop(view.trip, view.index - 1, 'stop');
    else if (view && action === 'go-stop') showStop(view.trip, Number(target.dataset.index), 'stop');
  });

  // Hovering or focusing a trip card previews its route.
  const previewFrom = (e: Event) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>('.trip-card')?.dataset.trip;
    map.preview(trips.find((t) => t.id === id) ?? null);
  };
  drawer.addEventListener('mouseover', previewFrom);
  drawer.addEventListener('focusin', previewFrom);
  drawer.addEventListener('mouseleave', () => map.preview(null));

  // Hovering a nearby place rings its pin on the map.
  drawer.addEventListener('mouseover', (e) => {
    if (!view) return;
    map.highlight((e.target as HTMLElement).closest<HTMLElement>('[data-place]')?.dataset.place ?? chosen);
  });

  cardSlot.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    if (target.closest('[data-action="close-card"]')) return closeCard();
    const link = target.closest<HTMLAnchorElement>('a[data-track]');
    if (link) track('outbound_click', { kind: link.dataset.track!, url: link.href, trip: view?.trip.id ?? '' });
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeCard(); });

  showList();

  // Opening a trip from outside: the featured carousel (via the host page) or a #trip=…&stop=… link.
  function openFromOutside(id: unknown, stop: unknown) {
    const trip = trips.find((t) => t.id === id);
    if (!trip) return;
    const index = Math.min(Math.max(0, Math.floor(Number(stop) || 0)), trip.stops.length - 1);
    track('trip_opened', { trip: trip.id, from: 'carousel' });
    showStop(trip, index, index === 0 ? 'fit' : 'stop');
  }
  const fromHash = new URLSearchParams(location.hash.slice(1));
  if (fromHash.get('trip')) openFromOutside(fromHash.get('trip'), fromHash.get('stop'));
  window.addEventListener('message', (e) => {
    const m = e.data;
    if (e.source !== window.parent || !m || m.source !== 'hlz-page' || m.type !== 'open-trip') return;
    openFromOutside(m.trip, m.stop);
  });
  send({ type: 'ready' });
}

start();
