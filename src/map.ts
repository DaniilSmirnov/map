import { Map as GlMap, LngLatBounds, NavigationControl, AttributionControl, Popup, setWorkerUrl } from 'maplibre-gl';
import type { ExpressionSpecification, FilterSpecification, GeoJSONSource, LayerSpecification, MapMouseEvent, PaddingOptions, Point, StyleSpecification } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { emptyStyle, loadStyle, palette, rasterStyle, type Theme } from './basemap';

type Coords = [number, number]; // Longitude first.
type LineKind = 'flight' | 'history' | 'photo';
interface Mark { id: string; coords: Coords; tip: string | HTMLElement; }
export interface PlaceMark extends Mark { tip: HTMLElement; }
export interface AirportMark extends Mark { transferOnly: boolean; popup: string; }
export interface RouteLine { id: string; kind: LineKind; path: Coords[]; tip: string; popup: string; }
interface Hit { kind: 'place' | 'airport' | 'line'; id: string; }

setWorkerUrl(workerUrl);

const lineStyles: Record<LineKind, { color: string; opacity: number; dash?: number[] }> = {
  flight: { color: '#3c85bd', opacity: 0.58 },
  history: { color: '#218b78', opacity: 0.7, dash: [3.2, 2.3] },
  photo: { color: '#218b78', opacity: 0.7, dash: [0.9, 3.2] },
};
const kinds = Object.keys(lineStyles) as LineKind[];
const pinColors = {
  light: { pin: '#e8432a', ring: '#ffffff' },
  dark: { pin: '#ff6548', ring: '#121314' },
};
const ownSources = ['routes', 'airports', 'places'] as const;
type OwnSource = typeof ownSources[number];

/**
 * The whole map is drawn by one engine. Points and lines are layers of the same picture as the base map,
 * so nothing has to catch up while the scale changes, and the engine repeats them on every copy of the world.
 */
export class TravelMap {
  /** Missing when the browser has no WebGL 2; then every method does nothing. */
  private gl?: GlMap;
  private places = new Map<string, PlaceMark>();
  private airports = new Map<string, AirportMark>();
  private lines = new Map<string, RouteLine>();
  private selected = '';
  private active = '';
  private dimmed?: Set<string>;
  private hovered = '';
  private base: StyleSpecification = emptyStyle();
  private minZoom = -2;
  private popup?: Popup;
  private tip?: Popup;
  private tipKey = '';

  onPlace = (_id: string) => {};
  onLine = (_id: string) => {};
  /** An empty part of the map was pressed while no popup was open. */
  onEmpty = () => {};
  /** The visitor moved the map. */
  onMove = () => {};
  /** Part of the map covered by buttons and panels; popups open outside it. */
  popupSpace = { top: 70, right: 10, bottom: 40, left: 10 };

  constructor(private container: HTMLElement, private theme: Theme, private onStatus: (problem: '' | 'tiles' | 'webgl') => void) {
    try {
      this.gl = new GlMap({
        container,
        style: this.style(),
        center: [0, 30],
        zoom: 0,
        maxZoom: 18,
        attributionControl: false,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
        trackResize: false,
        // Three pixels per point look the same on a phone but take twice the time to draw.
        pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
        // By default the world has to fill the height, so a tall phone screen could not show all of it.
        transformConstrain: (center, zoom) => {
          center.lat = Math.max(-85, Math.min(85, center.lat));
          return { center, zoom: Math.max(this.minZoom, Math.min(18, zoom)) };
        },
        locale: { 'NavigationControl.ZoomIn': 'Приблизить', 'NavigationControl.ZoomOut': 'Отдалить', 'Popup.Close': 'Закрыть', 'Map.Title': 'Карта путешествий' },
      });
    } catch {
      onStatus('webgl');
      return;
    }
    const gl = this.gl;
    gl.touchZoomRotate.disableRotation();
    gl.keyboard.disableRotation();
    gl.addControl(new NavigationControl({ showCompass: false }), 'bottom-right');
    gl.addControl(new AttributionControl({ compact: false }), 'bottom-left');
    gl.setMissingStyleImageResolver(id => {
      const [name, transfer, theme] = id.split(':');
      if (name === 'airport' && !gl.hasImage(id)) gl.addImage(id, diamond(transfer === 'transfer', theme as Theme), { pixelRatio: 2 });
    });
    // Data may have changed while a style was loading.
    gl.on('style.load', () => this.refresh());
    gl.on('movestart', event => { if ((event as { originalEvent?: Event }).originalEvent) this.onMove(); });
    gl.on('wheel', () => this.onMove());
    gl.on('dblclick', () => this.onMove());
    gl.on('movestart', () => this.hideTip());
    gl.on('click', event => this.press(event));
    gl.on('mousemove', event => this.hover(event));
    gl.on('mouseout', () => this.hideTip());
    let tiles = false;
    gl.on('data', event => {
      if (event.dataType === 'source' && 'tile' in event && event.tile && !(ownSources as readonly string[]).includes(event.sourceId) && !tiles) { tiles = true; onStatus(''); }
    });
    gl.on('error', event => { if ('sourceId' in event && !tiles) onStatus('tiles'); });
    void this.loadBase();
  }

  setTheme(theme: Theme) {
    if (theme === this.theme) return;
    this.theme = theme;
    void this.loadBase();
  }

  private async loadBase() {
    const theme = this.theme;
    const base = await loadStyle(theme).catch(() => rasterStyle(theme));
    if (theme !== this.theme) return;
    this.base = base;
    this.gl?.setStyle(this.style());
  }

  setPlaces(places: PlaceMark[]) {
    this.places = new Map(places.map(place => [place.id, place]));
    this.hideTip();
    this.setData('places');
  }

  setRoutes(lines: RouteLine[], airports: AirportMark[]) {
    this.lines = new Map(lines.map(line => [line.id, line]));
    this.airports = new Map(airports.map(airport => [airport.id, airport]));
    this.closePopup();
    this.hideTip();
    this.setData('routes');
    this.setData('airports');
  }

  selectLine(id: string) {
    this.selected = id;
    for (const kind of kinds) this.setFilter(`route-${kind}-selected`, this.lineFilter(kind, true));
  }

  /** Keeps these places bright and fades the others; without a list all are bright. */
  highlight(ids?: string[]) {
    this.dimmed = ids && new Set(ids);
    this.setData('places');
  }

  setActive(id: string) {
    this.active = id;
    this.setFilter('places-active', ['==', ['get', 'id'], id]);
  }

  /* Camera */

  /** Zooming out further than these points need would only repeat the world. */
  limitZoom(points: Coords[], padding: PaddingOptions) {
    if (!this.gl) return;
    this.minZoom = -2;
    const zoom = this.gl.cameraForBounds(boundsOf(points), { padding })?.zoom;
    if (zoom === undefined) return;
    this.minZoom = Math.min(zoom, 2);
    this.gl.setMinZoom(Math.max(-2, this.minZoom));
  }

  fit(points: Coords[], options: { padding: PaddingOptions; maxZoom?: number; duration: number }) {
    if (points.length) this.gl?.fitBounds(boundsOf(points), options);
  }

  /** Flies to the copy of the point closest to the current view. */
  flyTo(center: Coords, minZoom: number, offset: [number, number], duration: number) {
    if (!this.gl) return;
    this.gl.flyTo({ center, zoom: Math.max(this.gl.getZoom(), minZoom), offset, duration });
  }

  resize() { this.gl?.resize(); }

  /* Popups */

  openAirport(id: string, zoom?: number) {
    const airport = this.airports.get(id);
    if (!airport) return;
    if (zoom !== undefined) this.gl?.jumpTo({ center: airport.coords, zoom });
    this.openPopup(airport.coords, airport.popup, 8);
  }

  openLine(id: string, at: Coords) {
    const line = this.lines.get(id);
    if (line) this.openPopup(at, line.popup, 4);
  }

  closePopup() { this.popup?.remove(); this.popup = undefined; }

  private openPopup(at: Coords, html: string, offset: number) {
    const gl = this.gl;
    if (!gl) return;
    this.closePopup();
    this.hideTip();
    this.popup = new Popup({ anchor: 'bottom', offset, maxWidth: '300px', closeOnClick: false, focusAfterOpen: false }).setLngLat(at).setHTML(html).addTo(gl);
    // Move the map so that the whole popup is clear of the buttons and the panel.
    const box = this.popup.getElement().getBoundingClientRect();
    const area = this.container.getBoundingClientRect();
    const space = this.popupSpace;
    const shift = (start: number, end: number, from: number, to: number) => start < from ? start - from : end > to ? Math.min(end - to, start - from) : 0;
    const x = shift(box.left, box.right, area.left + space.left, area.right - space.right);
    const y = shift(box.top, box.bottom, area.top + space.top, area.bottom - space.bottom);
    if (x || y) gl.panBy([x, y], { duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 250 });
  }

  /* Pointer */

  private press(event: MapMouseEvent) {
    const touch = (event.originalEvent as PointerEvent).pointerType === 'touch' || matchMedia('(pointer: coarse)').matches;
    const hit = this.find(event.point, touch ? 16 : 10, touch ? 10 : 5);
    if (!hit) {
      if (this.popup?.isOpen()) this.closePopup();
      else this.onEmpty();
      return;
    }
    this.hideTip();
    if (hit.kind === 'place') { this.closePopup(); this.onPlace(hit.id); }
    else if (hit.kind === 'airport') this.openAirport(hit.id);
    else {
      this.openLine(hit.id, event.lngLat.toArray() as Coords);
      this.onLine(hit.id);
    }
  }

  private hover(event: MapMouseEvent) {
    const gl = this.gl!;
    if (gl.isMoving() || !matchMedia('(hover: hover)').matches) return;
    const hit = this.find(event.point, 10, 5);
    gl.getCanvas().style.cursor = hit ? 'pointer' : '';
    if (!hit) { this.hideTip(); return; }
    const mark = hit.kind === 'place' ? this.places.get(hit.id) : hit.kind === 'airport' ? this.airports.get(hit.id) : undefined;
    const key = `${hit.kind}:${hit.id}`;
    if (key !== this.tipKey) {
      this.hideTip();
      this.tipKey = key;
      this.tip = new Popup({ offset: hit.kind === 'place' ? 12 : 9, closeButton: false, closeOnClick: false, focusAfterOpen: false, className: 'travel-tip', maxWidth: '280px' });
      const text = mark?.tip ?? this.lines.get(hit.id)!.tip;
      if (typeof text === 'string') this.tip.setText(text);
      else this.tip.setDOMContent(text);
      this.tip.setLngLat(mark?.coords ?? event.lngLat).addTo(gl);
      gl.getCanvas().style.cursor = 'pointer';
      if (hit.kind === 'place') this.setHovered(hit.id);
    } else if (!mark) this.tip?.setLngLat(event.lngLat);
  }

  private hideTip() {
    this.tip?.remove();
    this.tip = undefined;
    this.tipKey = '';
    if (this.gl) this.gl.getCanvas().style.cursor = '';
    this.setHovered('');
  }

  private setHovered(id: string) {
    if (id === this.hovered) return;
    this.hovered = id;
    this.setFilter('places-hover', ['==', ['get', 'id'], id]);
  }

  /** The nearest place, else the nearest airport, else a line under the pointer. */
  private find(point: Point, reach: number, lineReach: number): Hit | null {
    const gl = this.gl!;
    const near = (layers: string[], radius: number) => {
      const found = layers.filter(layer => gl.getLayer(layer));
      return found.length ? gl.queryRenderedFeatures([[point.x - radius, point.y - radius], [point.x + radius, point.y + radius]], { layers: found }) : [];
    };
    for (const kind of ['place', 'airport'] as const) {
      let best: string | null = null;
      let distance = Infinity;
      for (const feature of near([`${kind}s`], reach)) {
        if (feature.geometry.type !== 'Point') continue;
        // The same point repeats on every copy of the world; measure to the copy under the pointer.
        const [lng, lat] = feature.geometry.coordinates;
        const turn = 360 * Math.round((gl.unproject(point).lng - lng) / 360);
        const at = gl.project([lng + turn, lat]);
        const away = Math.hypot(at.x - point.x, at.y - point.y);
        if (away < distance) { distance = away; best = feature.properties.id as string; }
      }
      if (best) return { kind, id: best };
    }
    const line = near(kinds.flatMap(kind => [`route-${kind}-selected`, `route-${kind}`]), lineReach)[0];
    return line ? { kind: 'line', id: line.properties.id as string } : null;
  }

  /* Drawing */

  private lineFilter(kind: LineKind, selected: boolean): FilterSpecification {
    const sameKind: ExpressionSpecification = ['==', ['get', 'kind'], kind];
    return selected ? ['all', sameKind, ['==', ['get', 'id'], this.selected]] : sameKind;
  }

  private data(source: OwnSource): GeoJSON.FeatureCollection {
    const features: GeoJSON.Feature[] = source === 'routes'
      ? [...this.lines.values()].map(({ id, kind, path }) => ({ type: 'Feature', properties: { id, kind }, geometry: { type: 'LineString', coordinates: path } }))
      : [...(source === 'airports' ? this.airports : this.places).values()].map(mark => ({
        type: 'Feature',
        properties: { id: mark.id, dim: source === 'places' && !!this.dimmed && !this.dimmed.has(mark.id), icon: 'transferOnly' in mark && mark.transferOnly ? 'transfer' : 'visited' },
        geometry: { type: 'Point', coordinates: mark.coords },
      }));
    return { type: 'FeatureCollection', features };
  }

  private setData(source: OwnSource) {
    this.gl?.getSource<GeoJSONSource>(source)?.setData(this.data(source));
  }

  private setFilter(layer: string, filter: FilterSpecification) {
    if (this.gl?.getLayer(layer)) this.gl.setFilter(layer, filter);
  }

  private refresh() {
    ownSources.forEach(source => this.setData(source));
    this.selectLine(this.selected);
    this.setActive(this.active);
  }

  /** The base map with the points and lines above it. */
  private style(): StyleSpecification {
    const { pin, ring } = pinColors[this.theme];
    const line = (kind: LineKind, selected: boolean): LayerSpecification => {
      const { color, opacity, dash } = lineStyles[kind];
      return {
        id: `route-${kind}${selected ? '-selected' : ''}`,
        type: 'line',
        source: 'routes',
        filter: this.lineFilter(kind, selected),
        layout: { 'line-join': 'round', 'line-cap': dash ? 'butt' : 'round' },
        paint: {
          'line-color': selected ? '#db8749' : color,
          'line-width': selected ? 4.5 : 2.2,
          'line-opacity': selected ? 1 : opacity,
          ...(dash && { 'line-dasharray': selected ? dash.map(part => part / 2) : dash }),
        },
      };
    };
    const pins = (id: string, scale: number, filter?: FilterSpecification): LayerSpecification => ({
      id,
      type: 'circle',
      source: 'places',
      ...(filter && { filter }),
      paint: { 'circle-radius': 5.5 * scale, 'circle-color': pin, 'circle-stroke-width': 2 * scale, 'circle-stroke-color': ring, 'circle-opacity': ['case', ['get', 'dim'], 0.3, 1], 'circle-stroke-opacity': ['case', ['get', 'dim'], 0.3, 1] },
    });
    return {
      ...this.base,
      sources: {
        ...this.base.sources,
        ...Object.fromEntries(ownSources.map(source => [source, { type: 'geojson', data: this.data(source), tolerance: 0.2 }])),
      },
      layers: [
        ...(this.base.layers.length ? this.base.layers : [{ id: 'background', type: 'background', paint: { 'background-color': palette[this.theme].water } } satisfies LayerSpecification]),
        ...kinds.map(kind => line(kind, false)),
        ...kinds.map(kind => line(kind, true)),
        {
          id: 'airports',
          type: 'symbol',
          source: 'airports',
          layout: { 'icon-image': ['concat', 'airport:', ['get', 'icon'], `:${this.theme}`], 'icon-allow-overlap': true, 'icon-ignore-placement': true },
        },
        pins('places', 1),
        pins('places-hover', 1.3, ['==', ['get', 'id'], this.hovered]),
        pins('places-active', 1.6, ['==', ['get', 'id'], this.active]),
      ],
    };
  }
}

function boundsOf(points: Coords[]) {
  const bounds = new LngLatBounds();
  for (const point of points) bounds.extend(point);
  return bounds;
}

/** An airport sign at double size for sharp screens. */
function diamond(transferOnly: boolean, theme: Theme) {
  const size = 36;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d')!;
  const surface = pinColors[theme].ring;
  const color = transferOnly ? '#7b70ac' : '#3979ac';
  context.translate(size / 2, size / 2);
  context.rotate(Math.PI / 4);
  const square = (side: number, fill: string) => { context.fillStyle = fill; context.fillRect(-side / 2, -side / 2, side, side); };
  square(24, color);
  square(20, transferOnly ? color : surface);
  square(12, transferOnly ? surface : color);
  return context.getImageData(0, 0, size, size);
}
