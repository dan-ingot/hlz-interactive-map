// Featured-trips carousel: a separate embed that sits higher up the page than the map.
import '@fontsource/barlow-condensed/700.css';
import './carousel.css';
import type { MapData, Place, Trip } from './types';
import { AIRPORT_ID, pinHtml } from './categories';
import { icon } from './icons';
import { esc } from './format';
import { tripTags } from './ui';
import { embedded, reportHeight, send, setEmbedSource, track } from './embed';

setEmbedSource('hlz-carousel');
if (embedded) document.documentElement.classList.add('embedded');

const track_ = document.querySelector<HTMLElement>('#track')!;
const nav = document.querySelector<HTMLElement>('#track-nav')!;

/** One frame of a card: the trip's cover, then each stop away from the airport. */
interface Frame { stopIndex: number; label: string; name: string; image: string | null; pin: string }

function framesFor(trip: Trip, places: Map<string, Place>): Frame[] {
  const stops = trip.stops
    .map((s, stopIndex) => ({ s, stopIndex, place: places.get(s.placeId) }))
    .filter(({ s }) => s.placeId !== AIRPORT_ID);
  const cover: Frame = {
    stopIndex: 0, label: 'Trip overview', name: `${stops.length} stops from Hamilton Airport`,
    image: trip.image ?? stops.find(({ place }) => place?.image)?.place?.image ?? null, pin: 'airport',
  };
  return [cover, ...stops.map(({ s, stopIndex, place }, i): Frame => ({
    stopIndex, label: `Stop ${i + 1} · Day ${s.day}`, name: s.title || place?.name || '',
    image: place?.image ?? null, pin: place?.categoryId ?? 'destination',
  }))];
}

function media(frame: Frame) {
  return frame.image
    ? `<img src="${esc(frame.image)}" alt="" loading="lazy">`
    : `<div class="placeholder">${pinHtml(frame.pin, 44)}</div>`;
}

function caption(frame: Frame) {
  return `<span class="fc-label">${esc(frame.label)}</span><span class="fc-name">${esc(frame.name)}</span>`;
}

function card(trip: Trip, frames: Frame[], n: number, total: number) {
  return `<article class="fc" data-trip="${esc(trip.id)}" aria-roledescription="slide" aria-label="${n} of ${total}: ${esc(trip.title)}">
    <div class="fc-media">
      <div class="fc-image">${media(frames[0])}</div>
      <p class="fc-caption" aria-live="polite">${caption(frames[0])}</p>
      <button type="button" class="fc-arrow fc-prev" data-step="-1" aria-label="Previous stop" disabled>${icon('arrow-left-dark')}</button>
      <button type="button" class="fc-arrow fc-next" data-step="1" aria-label="Next stop">${icon('arrow-right-dark')}</button>
      <ol class="fc-progress" aria-hidden="true">${frames.map((_, i) => `<li class="${i === 0 ? 'on' : ''}"></li>`).join('')}</ol>
    </div>
    <div class="fc-body">
      ${tripTags(trip)}
      <h3 class="trip-title">${esc(trip.title)}</h3>
      ${trip.blurb ? `<p class="fc-blurb">${esc(trip.blurb)}</p>` : ''}
      <a class="btn btn-card" href="./#trip=${encodeURIComponent(trip.id)}" target="_top" data-open>
        <span>View trip on map</span><span class="ic ic-dark">${icon('arrow-right-dark')}</span><span class="ic ic-light">${icon('arrow-right-light')}</span>
      </a>
    </div>
  </article>`;
}

async function start() {
  reportHeight();
  let data: MapData;
  try {
    const res = await fetch('data.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(String(res.status));
    data = await res.json();
  } catch {
    track_.innerHTML = '<p class="error">Featured trips could not load. Please refresh the page.</p>';
    return;
  }

  const places = new Map(data.places.map((p) => [p.id, p]));
  const featured = data.trips.some((t) => t.featured) ? data.trips.filter((t) => t.featured) : data.trips;
  const frames = new Map(featured.map((t) => [t.id, framesFor(t, places)]));
  const position = new Map(featured.map((t) => [t.id, 0]));

  track_.innerHTML = featured.map((t, i) => card(t, frames.get(t.id)!, i + 1, featured.length)).join('');

  function show(cardEl: HTMLElement, index: number) {
    const id = cardEl.dataset.trip!;
    const list = frames.get(id)!;
    position.set(id, index);
    const frame = list[index];
    cardEl.querySelector('.fc-image')!.innerHTML = media(frame);
    cardEl.querySelector('.fc-caption')!.innerHTML = caption(frame);
    cardEl.querySelector<HTMLButtonElement>('.fc-prev')!.disabled = index === 0;
    cardEl.querySelector<HTMLButtonElement>('.fc-next')!.disabled = index === list.length - 1;
    cardEl.querySelectorAll('.fc-progress li').forEach((li, i) => li.classList.toggle('on', i <= index));
    const link = cardEl.querySelector<HTMLAnchorElement>('[data-open]')!;
    link.href = `./#trip=${encodeURIComponent(id)}${index ? `&stop=${frame.stopIndex}` : ''}`;
    link.querySelector('span')!.textContent = index ? 'View stop on map' : 'View trip on map';
  }

  track_.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    const cardEl = target.closest<HTMLElement>('.fc');
    if (!cardEl) return;
    const id = cardEl.dataset.trip!;
    const step = target.closest<HTMLButtonElement>('[data-step]');
    if (step) {
      const next = position.get(id)! + Number(step.dataset.step);
      show(cardEl, next);
      // Keep focus on an arrow even when the one pressed becomes disabled at the end.
      if (step.disabled) cardEl.querySelector<HTMLButtonElement>(step.dataset.step === '1' ? '.fc-prev' : '.fc-next')!.focus();
      track('carousel_stop_viewed', { trip: id, frame: next });
      return;
    }
    if (target.closest('[data-open]')) {
      const stop = frames.get(id)![position.get(id)!].stopIndex;
      track('carousel_trip_opened', { trip: id, stop });
      // On the website the page scrolls to the map and opens the trip there; opened directly, the link goes to the map.
      if (embedded) {
        e.preventDefault();
        send({ type: 'open-trip', trip: id, stop });
      }
    }
  });

  // Arrows for the whole row, shown only when the cards don't all fit.
  const cardStep = () => {
    const first = track_.querySelector<HTMLElement>('.fc');
    return first ? first.offsetWidth + parseFloat(getComputedStyle(track_).columnGap || '0') : track_.clientWidth;
  };
  const [back, forward] = nav.querySelectorAll<HTMLButtonElement>('[data-scroll]');
  back.innerHTML = icon('arrow-left-dark');
  forward.innerHTML = icon('arrow-right-dark');
  const updateNav = () => {
    const overflow = track_.scrollWidth - track_.clientWidth > 2;
    nav.hidden = !overflow;
    back.disabled = track_.scrollLeft < 2;
    forward.disabled = track_.scrollLeft > track_.scrollWidth - track_.clientWidth - 2;
  };
  nav.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-scroll]');
    if (b) track_.scrollBy({ left: Number(b.dataset.scroll) * cardStep(), behavior: 'smooth' });
  });
  track_.addEventListener('scroll', updateNav, { passive: true });
  new ResizeObserver(updateNav).observe(track_);
  updateNav();
}

start();
