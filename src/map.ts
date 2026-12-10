import { Map as MapLibre, Marker, LngLatBounds, setWorkerUrl, type StyleSpecification, type GeoJSONSource } from 'maplibre-gl';
// MapLibre looks for its worker next to its own file, which bundling moves, so give Vite the file to ship.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import Supercluster from 'supercluster';
import type { MapData, Place, Trip } from './types';
import { AIRPORT_ID, pinHtml } from './categories';
import { esc } from './format';

setWorkerUrl(workerUrl);

const TILES = 'https://tiles.openfreemap.org/planet';
const ATTRIBUTION = '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> '
  + '© <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a> '
  + '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>';

// Flat two-tone map from the green design: dark green land, mint water, faint region lines.
// Detail fades in as you zoom: built-up areas from about town level, then main roads.
const MINT = '#c2f2d1';
const fadeIn = (from: number, to: number, opacity: number) =>
  ['interpolate', ['linear'], ['zoom'], from, 0, to, opacity] as ['interpolate', ['linear'], ['zoom'], number, number, number, number];
const STYLE: StyleSpecification = {
  version: 8,
  sources: {
    omt: { type: 'vector', url: TILES, attribution: ATTRIBUTION },
    route: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
  },
  layers: [
    { id: 'land', type: 'background', paint: { 'background-color': '#206a67' } },
    { id: 'water', type: 'fill', source: 'omt', 'source-layer': 'water', paint: { 'fill-color': '#c2f2d1' } },
    {
      id: 'regions', type: 'line', source: 'omt', 'source-layer': 'boundary',
      filter: ['all', ['==', ['get', 'admin_level'], 4], ['!=', ['get', 'maritime'], 1]],
      paint: { 'line-color': '#c2f2d1', 'line-width': 1, 'line-opacity': 0.7 },
    },
    {
      // Housing and business areas: rough town and city outlines.
      id: 'built-up', type: 'fill', source: 'omt', 'source-layer': 'landuse', minzoom: 8.5,
      filter: ['in', ['get', 'class'], ['literal', ['residential', 'commercial', 'industrial', 'retail']]],
      paint: { 'fill-color': MINT, 'fill-opacity': fadeIn(8.5, 10, 0.16) },
    },
    {
      // Motorways and state highways.
      id: 'roads-main', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 9.5,
      filter: ['all', ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary']]], ['!=', ['get', 'brunnel'], 'tunnel']],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': MINT, 'line-opacity': fadeIn(9.5, 10.5, 0.5),
        'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1, 13, 2.5, 15, 4],
      },
    },
    {
      // The next tier of main roads, only when zoomed right in.
      id: 'roads-secondary', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 11.5,
      filter: ['all', ['in', ['get', 'class'], ['literal', ['secondary', 'tertiary']]], ['!=', ['get', 'brunnel'], 'tunnel']],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': MINT, 'line-opacity': fadeIn(11.5, 12.5, 0.35),
        'line-width': ['interpolate', ['linear'], ['zoom'], 12, 0.75, 15, 2.5],
      },
    },
    {
      id: 'route', type: 'line', source: 'route',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      // White for an open trip; light blue (Tiraki) for the preview while a trip card is hovered.
      paint: { 'line-color': ['get', 'color'], 'line-width': ['get', 'width'], 'line-dasharray': [1.5, 2] },
    },
  ],
};

export type StopState = 'visited' | 'current' | 'upcoming';
export interface TripFocus { trip: Trip; index: number }
interface Handlers { onPlace(id: string): void }
interface Label { marker: Marker; el: HTMLElement; priority: number; placeId: string }
interface Box { x0: number; y0: number; x1: number; y1: number }

// Where a label may go, in order of preference: [side of the pin, vertical shift in px].
const PLACEMENTS: ['right' | 'left', number][] = [
  ['right', 0], ['left', 0], ['right', -20], ['right', 20], ['left', -20], ['left', 20], ['right', -36], ['right', 36], ['left', -36], ['left', 36],
];
const PIN_CENTRE = 15; // 4px padding + half of the 22px pin
// Below this zoom, town labels show just their pin; the name appears on hover or focus.
// The airport and the stops of an open trip keep their names wherever there is room.
const NAMES_ZOOM = 9;
// Stepping through a trip zooms in at least this far, so each town's outline and highways show.
const STOP_ZOOM = 9.5;
// Inside a trip, other places (clusters and pins) stay hidden until zoomed in past the stop view.
const TRIP_PLACES_ZOOM = 10.5;
// A stop with places nearby zooms in to fit them, up to this close.
const NEARBY_MAX_ZOOM = 12.5;
const overlaps = (a: Box, b: Box) => a.x0 < b.x1 + 2 && b.x0 < a.x1 + 2 && a.y0 < b.y1 + 2 && b.y0 < a.y1 + 2;

export class TripMap {
  private map: MapLibre;
  private places: Map<string, Place>;
  private fixed: Label[] = [];
  private labelBoxes: Box[] = [];
  private filter: (p: Place) => boolean = () => true;
  private clustered: Marker[] = [];
  private index = new Supercluster<{ id: string }>({ radius: 52, maxZoom: 12 });
  private focus: TripFocus | null = null;
  private previewed: Trip | null = null;
  // Places listed under the current stop: always drawn as their own pins, never clustered.
  private nearby: Place[] = [];
  // Every nearby place for the stop, including ones the Nearby chips hide: kept out of the clusters.
  private nearbyAll = new Set<string>();
  private nearbyPins = new Map<string, HTMLElement>();
  private highlighted: string | null = null;
  private home: LngLatBounds;
  private loaded = false;

  constructor(container: HTMLElement, private data: MapData, private handlers: Handlers) {
    this.places = new Map(data.places.map((p) => [p.id, p]));
    const destinations = data.places.filter((p) => p.categoryId === 'destination');
    this.home = bounds(destinations.map((p) => [p.lng, p.lat]));
    this.map = new MapLibre({
      container, style: STYLE, bounds: this.home, fitBoundsOptions: { padding: padding() },
      attributionControl: { compact: true }, cooperativeGestures: true,
      dragRotate: false, pitchWithRotate: false, touchPitch: false, maxZoom: 15, minZoom: 6.5,
    });
    this.map.touchZoomRotate.disableRotation();
    if (import.meta.env.DEV) (window as unknown as { tripMap: MapLibre }).tripMap = this.map;
    this.map.on('error', (e) => console.error('map error', e.error));
    this.map.on('moveend', () => { this.layoutLabels(); this.renderClusters(); });
    this.map.on('load', () => {
      this.loaded = true;
      // Start with the map credits collapsed to the (i) button; they open on tap.
      container.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show');
      this.setRoute(this.focus?.trip ?? null); this.render(); });
  }

  zoom(by: number) { this.map.easeTo({ zoom: this.map.getZoom() + by }); }
  resize() { this.map.resize(); }

  /** Shows the whole region, or a trip with one stop highlighted. */
  show(focus: TripFocus | null, move: 'fit' | 'stop' | 'none' = 'fit', nearby: Place[] = []) {
    this.focus = focus;
    this.nearby = focus ? nearby : [];
    this.nearbyAll = new Set(this.nearby.map((p) => p.id));
    this.highlighted = null;
    this.previewed = null;
    this.setRoute(focus?.trip ?? null);
    this.render();
    if (move === 'none') return;
    if (!focus) this.map.fitBounds(this.home, { padding: padding() });
    else if (move === 'fit') this.map.fitBounds(bounds(focus.trip.line), { padding: padding(70) });
    else {
      const p = this.places.get(focus.trip.stops[focus.index].placeId)!;
      // Frame the stop with its nearby places, close enough that their pins don't pile up.
      const camera = this.nearby.length
        ? this.map.cameraForBounds(bounds([[p.lng, p.lat], ...this.nearby.map((n): [number, number] => [n.lng, n.lat])]), { padding: padding(50), maxZoom: NEARBY_MAX_ZOOM })
        : null;
      if (camera?.center) this.map.easeTo({ center: camera.center, zoom: Math.max(camera.zoom ?? STOP_ZOOM, STOP_ZOOM), duration: 700 });
      else this.map.easeTo({ center: [p.lng, p.lat], zoom: Math.max(this.map.getZoom(), STOP_ZOOM), duration: 700 });
    }
  }

  /** Changes which nearby places are drawn (the Nearby chips), without moving the map. */
  setNearby(places: Place[]) {
    this.nearby = places;
    this.render();
  }

  /** Rings a nearby pin while its row in the list is hovered or chosen. */
  highlight(id: string | null) {
    this.highlighted = id;
    this.nearbyPins.forEach((el, pid) => el.classList.toggle('is-highlighted', pid === id));
  }

  /** Brings a place into view if it is off screen. */
  reveal(id: string) {
    const p = this.places.get(id);
    if (p && !this.map.getBounds().contains([p.lng, p.lat])) this.map.easeTo({ center: [p.lng, p.lat], duration: 500 });
  }

  /** Limits which places (other than towns and trip stops) show on the map. */
  setFilter(filter: (p: Place) => boolean) {
    this.filter = filter;
    this.render();
  }

  /** Faint route while a trip card is hovered in the list. */
  preview(trip: Trip | null) {
    if (this.focus || trip === this.previewed) return;
    this.previewed = trip;
    this.setRoute(trip, true);
    // Name the trip's stops while it's previewed.
    if (this.loaded) { this.layoutLabels(); this.renderClusters(); }
  }

  private setRoute(trip: Trip | null, preview = false) {
    const properties = preview ? { color: '#5acffd', width: 3 } : { color: '#ffffff', width: 2.5 };
    const source = this.map.getSource('route') as GeoJSONSource | undefined;
    source?.setData({
      type: 'FeatureCollection',
      features: trip ? [{ type: 'Feature', properties, geometry: { type: 'LineString', coordinates: trip.line } }] : [],
    });
  }

  private render() {
    if (!this.loaded) return;
    this.fixed.forEach((l) => l.marker.remove());
    this.fixed = [];
    const stopIds = new Set(this.focus?.trip.stops.map((s) => s.placeId));

    if (this.focus) {
      const { trip, index } = this.focus;
      let n = 0;
      const seen = new Set<string>();
      trip.stops.forEach((stop, i) => {
        const place = this.places.get(stop.placeId)!;
        const state: StopState = i < index ? 'visited' : i === index ? 'current' : 'upcoming';
        if (place.id === AIRPORT_ID) {
          // Trips start and end at the airport: draw it once, highlighted while either end is current.
          if (seen.has(place.id)) return;
          seen.add(place.id);
          const current = trip.stops[index].placeId === AIRPORT_ID;
          return this.addFixed(place, airportLabel(place, current), current ? 3 : 2);
        }
        n += 1;
        this.addFixed(place, stopLabel(place, n, state), state === 'current' ? 3 : 1);
      });
    } else {
      for (const p of this.data.places) {
        if (p.categoryId !== 'destination') continue;
        this.addFixed(p, p.id === AIRPORT_ID ? airportLabel(p, false) : placeLabel(p), p.id === AIRPORT_ID ? 2 : 1);
      }
    }

    this.layoutLabels();
    const pois = this.data.places.filter((p) => p.categoryId !== 'destination' && !stopIds.has(p.id) && !this.nearbyAll.has(p.id) && this.filter(p));
    this.index.load(pois.map((p) => ({
      type: 'Feature', properties: { id: p.id }, geometry: { type: 'Point', coordinates: [p.lng, p.lat] },
    })));
    this.renderClusters();
  }

  private addFixed(place: Place, el: HTMLElement, priority: number) {
    el.addEventListener('click', (e) => { e.stopPropagation(); this.handlers.onPlace(place.id); });
    el.style.zIndex = String(priority);
    const marker = new Marker({ element: el, anchor: 'left', offset: [-PIN_CENTRE, 0] })
      .setLngLat([place.lng, place.lat]).addTo(this.map);
    this.fixed.push({ marker, el, priority, placeId: place.id });
  }

  /**
   * Keeps labels from covering each other. Higher-priority labels (current stop, airport) are placed
   * first; each later label takes the first free spot: its usual side, the other side, then a little
   * above or below. The pin stays on the point unless the label has to move up or down.
   */
  private layoutLabels() {
    const placed: Box[] = [];
    const previewIds = new Set(this.previewed?.stops.map((s) => s.placeId));
    // Previewed stops are placed before other towns so their names get the room.
    const rank = (l: Label) => l.priority + (previewIds.has(l.placeId) ? 0.5 : 0);
    const order = [...this.fixed].sort((a, b) => rank(b) - rank(a));
    const close = this.map.getZoom() >= NAMES_ZOOM;
    for (const label of order) {
      const p = this.map.project(label.marker.getLngLat());
      // Try the label named first (towns only when zoomed in; trip stops always), then pin-only.
      const tryNamed = close || label.priority >= 2 || this.focus != null || previewIds.has(label.placeId);
      let fit: { choice: [string, number]; box: Box; w: number } | null = null;
      for (const collapsed of tryNamed ? [false, true] : [true]) {
        label.el.classList.toggle('collapsed', collapsed);
        label.el.hidden = false;
        const w = label.el.offsetWidth, h = label.el.offsetHeight;
        const boxFor = ([side, dy]: [string, number]): Box => {
          const x0 = side === 'right' ? p.x - PIN_CENTRE : p.x + PIN_CENTRE - w;
          return { x0, x1: x0 + w, y0: p.y + dy - h / 2, y1: p.y + dy + h / 2 };
        };
        // A pin-only label opens to the right on hover, so it never flips sides.
        const options = collapsed ? PLACEMENTS.filter(([side]) => side === 'right') : PLACEMENTS;
        const free = options.find((c) => !placed.some((b) => overlaps(b, boxFor(c))));
        if (free) { fit = { choice: free, box: boxFor(free), w }; break; }
        // The airport and a trip's stops always show (as a pin at least), even without a free spot.
        if (collapsed && (label.priority >= 2 || this.focus)) fit = { choice: PLACEMENTS[0], box: boxFor(PLACEMENTS[0]), w };
      }
      // Otherwise (only when zoomed far out) a minor label waits until there's room.
      label.el.hidden = !fit;
      if (!fit) continue;
      const [side, dy] = fit.choice;
      label.el.classList.toggle('flip', side === 'left');
      label.marker.setOffset(side === 'right' ? [-PIN_CENTRE, dy] : [PIN_CENTRE - fit.w, dy]);
      placed.push(fit.box);
    }
    this.labelBoxes = placed;
  }

  private renderClusters() {
    if (!this.loaded) return;
    this.clustered.forEach((m) => m.remove());
    this.clustered = [];
    this.nearbyPins.clear();
    const b = this.map.getBounds();
    const zoom = Math.floor(this.map.getZoom());
    const occupied = [...this.labelBoxes];
    type Feature = ReturnType<typeof this.index.getClusters>[number];
    const asFeature = (p: Place): Feature => ({ type: 'Feature', properties: { id: p.id }, geometry: { type: 'Point', coordinates: [p.lng, p.lat] } });
    // The current stop's nearby places come first and always show.
    const nearby = this.focus ? this.nearby.map(asFeature) : [];
    // Keep the route and its stops clear: no other places while a trip is previewed,
    // and inside a trip only once zoomed in on a stop.
    const others = this.previewed || (this.focus && this.map.getZoom() < TRIP_PLACES_ZOOM)
      ? [] : this.index.getClusters([b.getWest() - 1, b.getSouth() - 1, b.getEast() + 1, b.getNorth() + 1], zoom);
    const features = [...nearby, ...others];
    // Biggest clusters first, so they get the best spots.
    const size = (f: (typeof features)[number]) => (f.properties as { point_count?: number }).point_count ?? 1;
    // (Nearby pins stay at the front.)
    features.sort((a, c) => Number(nearby.includes(c)) - Number(nearby.includes(a)) || size(c) - size(a));
    for (const f of features) {
      const [lng, lat] = f.geometry.coordinates;
      const props = f.properties as { cluster?: boolean; cluster_id?: number; point_count?: number; id?: string };
      const el = document.createElement('button');
      el.type = 'button';
      if (props.cluster) {
        el.className = 'cluster';
        el.textContent = String(props.point_count);
        el.setAttribute('aria-label', `${props.point_count} places, zoom in`);
        el.addEventListener('click', (e) => {
          e.stopPropagation();
          const to = Math.min(this.index.getClusterExpansionZoom(props.cluster_id!), 14);
          this.map.easeTo({ center: [lng, lat], zoom: to });
        });
      } else {
        const place = this.places.get(props.id!)!;
        el.className = nearby.includes(f) ? 'poi poi-nearby' : 'poi';
        if (nearby.includes(f)) {
          this.nearbyPins.set(place.id, el);
          el.classList.toggle('is-highlighted', place.id === this.highlighted);
        }
        el.innerHTML = `${pinHtml(place.categoryId)}<span class="name">${esc(place.name)}</span>`;
        el.setAttribute('aria-label', place.name);
        el.addEventListener('click', (e) => { e.stopPropagation(); this.handlers.onPlace(place.id); });
      }
      // A cluster or pin that would cover something moves beside it; as in the design, left first.
      const pt = this.map.project([lng, lat]);
      const r = props.cluster ? 27 : 15; // clusters include their 6px halo
      const box = (dx: number, dy: number): Box => ({ x0: pt.x + dx - r, x1: pt.x + dx + r, y0: pt.y + dy - r, y1: pt.y + dy + r });
      const hit = occupied.find((b) => overlaps(b, box(0, 0)));
      let offset: [number, number] = [0, 0];
      if (hit) {
        const cy = (hit.y0 + hit.y1) / 2 - pt.y, cx = (hit.x0 + hit.x1) / 2 - pt.x;
        const beside: [number, number][] = [
          [hit.x0 - r - 4 - pt.x, cy], [hit.x1 + r + 4 - pt.x, cy], [cx, hit.y0 - r - 4 - pt.y], [cx, hit.y1 + r + 4 - pt.y],
        ];
        // Then a step further out in each direction, then diagonals.
        const step = 2 * r + 4;
        const options: [number, number][] = [
          ...beside,
          [beside[0][0] - step, cy], [beside[1][0] + step, cy], [cx, beside[2][1] - step], [cx, beside[3][1] + step],
          [beside[0][0], beside[2][1]], [beside[1][0], beside[2][1]], [beside[0][0], beside[3][1]], [beside[1][0], beside[3][1]],
        ];
        const free = options.find(([dx, dy]) => !occupied.some((b) => overlaps(b, box(dx, dy))));
        // Nowhere free (only when zoomed far out): leave it off until the user zooms in.
        if (!free && !nearby.includes(f)) continue;
        offset = free ?? [0, 0];
      }
      occupied.push(box(...offset));
      // Pins are anchored at their left edge so the name can open to the right on hover.
      const marker = props.cluster
        ? new Marker({ element: el, offset })
        : new Marker({ element: el, anchor: 'left', offset: [offset[0] - PIN_CENTRE, offset[1]] });
      this.clustered.push(marker.setLngLat([lng, lat]).addTo(this.map));
    }
  }
}

const pad = () => (window.innerWidth < 768 ? 30 : 60);
// Extra room at the bottom for the interest chips.
const padding = (base = pad()) => ({ top: base, left: base, right: base, bottom: base + 40 });

function bounds(points: [number, number][]) {
  const b = new LngLatBounds(points[0], points[0]);
  points.forEach((p) => b.extend(p));
  return b;
}

function button(className: string, html: string, label: string) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = className;
  el.innerHTML = html;
  el.setAttribute('aria-label', label);
  return el;
}

const placeLabel = (p: Place) =>
  button('label', `${pinHtml('destination')}<span class="name">${esc(p.name)}</span>`, p.name);

const airportLabel = (p: Place, current: boolean) =>
  button(`label label-airport${current ? ' is-current' : ''}`, `${pinHtml('airport')}<span class="name">${esc(p.name)}</span>`, p.name);

const stopLabel = (p: Place, n: number, state: StopState) =>
  button(`label label-stop is-${state}`, `<span class="num">${n}</span><span class="name">${esc(p.name)}</span>`, `Stop ${n}: ${p.name}`);
