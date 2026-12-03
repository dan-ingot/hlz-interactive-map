import '@fontsource/barlow-condensed/700.css';
import '@fontsource/barlow/800.css';
import './styles.css';
import type { MapData, Place, Trip } from './types';
import { TripMap } from './map';
import { placeCard, tripList, tripView } from './ui';
import { icon } from './icons';
import { currentSeason } from './format';
import { reportHeight, track } from './embed';

const drawer = document.querySelector<HTMLElement>('#drawer')!;
const cardSlot = document.querySelector<HTMLElement>('#card-slot')!;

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

  function openPlace(id: string) {
    const place = places.get(id)!;
    cardSlot.innerHTML = placeCard(place);
    cardSlot.querySelector<HTMLElement>('.close')!.focus({ preventScroll: true });
    track('place_opened', { place: id, category: place.category });
  }

  function closeCard() { cardSlot.innerHTML = ''; }

  function showList() {
    view = null;
    closeCard();
    drawer.innerHTML = tripList(trips);
    drawer.scrollTop = 0;
    map.show(null);
  }

  function showStop(trip: Trip, index: number, move: 'fit' | 'stop') {
    view = { trip, index };
    closeCard();
    drawer.innerHTML = tripView(trip, index, places);
    drawer.querySelector('.stop')?.scrollTo(0, 0);
    map.show(view, move);
    track('stop_viewed', { trip: trip.id, stop: index + 1, place: trip.stops[index].placeId });
  }

  drawer.addEventListener('click', (e) => {
    const target = (e.target as HTMLElement).closest<HTMLElement>('[data-action], a[data-track]');
    if (!target) return;
    if (target.matches('a[data-track]')) {
      return track('outbound_click', { kind: target.dataset.track!, url: (target as HTMLAnchorElement).href, trip: view?.trip.id ?? '' });
    }
    const action = target.dataset.action;
    if (action === 'open-trip') {
      const trip = trips.find((t) => t.id === target.dataset.trip)!;
      track('trip_opened', { trip: trip.id });
      showStop(trip, 0, 'fit');
    } else if (action === 'list') showList();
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

  cardSlot.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    if (target.closest('[data-action="close-card"]')) return closeCard();
    const link = target.closest<HTMLAnchorElement>('a[data-track]');
    if (link) track('outbound_click', { kind: link.dataset.track!, url: link.href, trip: view?.trip.id ?? '' });
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeCard(); });

  showList();
}

start();
