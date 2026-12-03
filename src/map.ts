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
      id: 'route', type: 'line', source: 'route',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#ffffff', 'line-width': 2.5, 'line-dasharray': [1.5, 2], 'line-opacity': ['get', 'opacity'] },
    },
  ],
};

export type StopState = 'visited' | 'current' | 'upcoming';
export interface TripFocus { trip: Trip; index: number }
interface Handlers { onPlace(id: string): void }

export class TripMap {
  private map: MapLibre;
  private places: Map<string, Place>;
  private fixed: Marker[] = [];
  private clustered: Marker[] = [];
  private index = new Supercluster<{ id: string }>({ radius: 52, maxZoom: 12 });
  private focus: TripFocus | null = null;
  private home: LngLatBounds;
  private loaded = false;

  constructor(container: HTMLElement, private data: MapData, private handlers: Handlers) {
    this.places = new Map(data.places.map((p) => [p.id, p]));
    const destinations = data.places.filter((p) => p.categoryId === 'destination');
    this.home = bounds(destinations.map((p) => [p.lng, p.lat]));
    this.map = new MapLibre({
      container, style: STYLE, bounds: this.home, fitBoundsOptions: { padding: pad() },
      attributionControl: { compact: true }, cooperativeGestures: true,
      dragRotate: false, pitchWithRotate: false, touchPitch: false, maxZoom: 15, minZoom: 5,
    });
    this.map.touchZoomRotate.disableRotation();
    if (import.meta.env.DEV) (window as unknown as { tripMap: MapLibre }).tripMap = this.map;
    this.map.on('error', (e) => console.error('map error', e.error));
    this.map.on('moveend', () => this.renderClusters());
    this.map.on('load', () => {
      this.loaded = true;
      // Start with the map credits collapsed to the (i) button; they open on tap.
      container.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show');
      this.setRoute(this.focus?.trip ?? null, 1); this.render(); });
  }

  zoom(by: number) { this.map.easeTo({ zoom: this.map.getZoom() + by }); }
  resize() { this.map.resize(); }

  /** Shows the whole region, or a trip with one stop highlighted. */
  show(focus: TripFocus | null, move: 'fit' | 'stop' | 'none' = 'fit') {
    this.focus = focus;
    this.setRoute(focus?.trip ?? null, 1);
    this.render();
    if (move === 'none') return;
    if (!focus) this.map.fitBounds(this.home, { padding: pad() });
    else if (move === 'fit') this.map.fitBounds(bounds(focus.trip.line), { padding: 70 });
    else {
      const p = this.places.get(focus.trip.stops[focus.index].placeId)!;
      this.map.easeTo({ center: [p.lng, p.lat], zoom: Math.max(this.map.getZoom(), 8.5), duration: 700 });
    }
  }

  /** Faint route while a trip card is hovered in the list. */
  preview(trip: Trip | null) {
    if (!this.focus) this.setRoute(trip, 0.55);
  }

  private setRoute(trip: Trip | null, opacity: number) {
    const source = this.map.getSource('route') as GeoJSONSource | undefined;
    source?.setData({
      type: 'FeatureCollection',
      features: trip ? [{ type: 'Feature', properties: { opacity }, geometry: { type: 'LineString', coordinates: trip.line } }] : [],
    });
  }

  private render() {
    if (!this.loaded) return;
    this.fixed.forEach((m) => m.remove());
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
          if (seen.has(place.id) && state !== 'current') return;
          seen.add(place.id);
          return this.addFixed(place, airportLabel(place, state === 'current'), 'left');
        }
        n += 1;
        this.addFixed(place, stopLabel(place, n, state), 'left', state === 'current' ? 3 : 2);
      });
    } else {
      for (const p of this.data.places) {
        if (p.categoryId !== 'destination') continue;
        this.addFixed(p, p.id === AIRPORT_ID ? airportLabel(p, false) : placeLabel(p), 'left', p.id === AIRPORT_ID ? 2 : 1);
      }
    }

    const pois = this.data.places.filter((p) => p.categoryId !== 'destination' && !stopIds.has(p.id));
    this.index.load(pois.map((p) => ({
      type: 'Feature', properties: { id: p.id }, geometry: { type: 'Point', coordinates: [p.lng, p.lat] },
    })));
    this.renderClusters();
  }

  private addFixed(place: Place, el: HTMLElement, anchor: 'left' | 'center', z = 1) {
    el.addEventListener('click', (e) => { e.stopPropagation(); this.handlers.onPlace(place.id); });
    el.style.zIndex = String(z);
    // Labels start with a 22px pin inside 4px padding, so the pin's centre sits on the point.
    const marker = new Marker({ element: el, anchor, offset: anchor === 'left' ? [-15, 0] : [0, 0] })
      .setLngLat([place.lng, place.lat]).addTo(this.map);
    this.fixed.push(marker);
  }

  private renderClusters() {
    if (!this.loaded) return;
    this.clustered.forEach((m) => m.remove());
    this.clustered = [];
    const b = this.map.getBounds();
    const zoom = Math.floor(this.map.getZoom());
    const labelPoints = this.fixed.map((m) => this.map.project(m.getLngLat()));
    for (const f of this.index.getClusters([b.getWest() - 1, b.getSouth() - 1, b.getEast() + 1, b.getNorth() + 1], zoom)) {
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
        el.className = 'poi';
        el.innerHTML = pinHtml(place.categoryId);
        el.setAttribute('aria-label', place.name);
        el.title = place.name;
        el.addEventListener('click', (e) => { e.stopPropagation(); this.handlers.onPlace(place.id); });
      }
      // As in the design, a cluster that would sit under a town label moves to the label's left.
      const pt = this.map.project([lng, lat]);
      const hidden = labelPoints.some((l) => Math.abs(l.x - pt.x) < 30 && Math.abs(l.y - pt.y) < 22);
      this.clustered.push(new Marker({ element: el, offset: hidden ? [-34, 0] : [0, 0] }).setLngLat([lng, lat]).addTo(this.map));
    }
  }
}

const pad = () => (window.innerWidth < 768 ? 30 : 60);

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
  button('label', `${pinHtml('destination')}<span>${esc(p.name)}</span>`, p.name);

const airportLabel = (p: Place, current: boolean) =>
  button(`label label-airport${current ? ' is-current' : ''}`, `${pinHtml('airport')}<span>${esc(p.name)}</span>`, p.name);

const stopLabel = (p: Place, n: number, state: StopState) =>
  button(`label label-stop is-${state}`, `<span class="num">${n}</span><span>${esc(p.name)}</span>`, `Stop ${n}: ${p.name}`);
