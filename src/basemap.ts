import L from 'leaflet';
import type { StyleSpecification } from 'maplibre-gl';

type Theme = 'light' | 'dark';

/**
 * Map styles without forests, parks and terrain: drawn in grey, those patches look like lakes.
 * Water has the same colour as the page behind the map (--water in style.css).
 */
const styles = {
  light: { url: 'https://tiles.openfreemap.org/styles/positron', land: '#f4f4f3', water: '#cdcdcd', label: '#5b6065', halo: '#f4f4f3' },
  dark: { url: 'https://tiles.openfreemap.org/styles/dark', land: '#1b1c1e', water: '#393939', label: '#a3a7ac', halo: '#1b1c1e' },
};
const patches = new Set(['park', 'landuse_park', 'landcover_wood', 'landcover_glacier', 'landcover_ice_shelf', 'landuse_residential']);
const osmCredit = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>';
const credit = `<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> &copy; <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a> ${osmCredit}`;

const loaded = new Map<Theme, Promise<StyleSpecification>>();
function loadStyle(theme: Theme) {
  let style = loaded.get(theme);
  if (!style) {
    style = fetchStyle(theme);
    style.catch(() => loaded.delete(theme)); // The next theme change tries again.
    loaded.set(theme, style);
  }
  return style;
}

async function fetchStyle(theme: Theme) {
  const { url, land, water, label, halo } = styles[theme];
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Map style: ${response.status}`);
  const style = await response.json() as StyleSpecification;
  style.layers = style.layers.filter(layer => !patches.has(layer.id));
  for (const layer of style.layers) {
    if (layer.type === 'background') layer.paint = { 'background-color': land };
    if (layer.id === 'water') layer.paint = { ...layer.paint, 'fill-color': water } as typeof layer.paint;
    if (layer.id === 'waterway') layer.paint = { ...layer.paint, 'line-color': water } as typeof layer.paint;
    if (layer.type === 'symbol' && layer['source-layer'] === 'place') {
      layer.paint = { ...layer.paint, 'text-color': label, 'text-halo-color': halo };
      delete layer.layout?.['icon-image']; // Town dots would compete with the visited places.
    }
    if (layer.type === 'symbol' && layer['source-layer'] === 'water_name') {
      layer.paint = { ...layer.paint, 'text-color': label, 'text-halo-color': water };
    }
  }
  return style;
}

/** Draws the base map and returns a function that repaints it for another theme. */
export function addBasemap(map: L.Map, first: Theme, onStatus: (ok: boolean) => void): (theme: Theme) => void {
  const customTiles = import.meta.env.VITE_OSM_TILE_URL;
  if (customTiles || !document.createElement('canvas').getContext('webgl2')) {
    addRaster(map, customTiles, onStatus);
    return () => {};
  }

  let theme = first;
  let repaint = () => {};
  void (async () => {
    try {
      // The map engine is heavy, so points and lines do not wait for it.
      const [maplibre, { default: maplibreGL }, { default: workerUrl }, style] = await Promise.all([
        import('maplibre-gl'),
        import('@maplibre/maplibre-gl-leaflet'),
        import('maplibre-gl/dist/maplibre-gl-worker.mjs?url'),
        loadStyle(first),
        import('maplibre-gl/dist/maplibre-gl.css'),
      ]);
      maplibre.setWorkerUrl(workerUrl);
      const layer = maplibreGL({ style, minZoom: -2, attributionControl: { customAttribution: credit } }).addTo(map);
      const gl = layer.getMaplibreMap();
      let ready = false;
      gl.on('load', () => { ready = true; onStatus(true); });
      gl.on('error', () => { if (!ready) onStatus(false); });
      repaint = () => {
        const wanted = theme;
        loadStyle(wanted).then(next => { if (wanted === theme) gl.setStyle(next); }, () => { /* Keep the previous colours. */ });
      };
      if (theme !== first) repaint();
    } catch {
      addRaster(map, undefined, onStatus);
    }
  })();
  return next => {
    if (next === theme) return;
    theme = next;
    repaint();
  };
}

/** Standard OpenStreetMap pictures, for browsers without WebGL 2 or when the main map style is unavailable. */
function addRaster(map: L.Map, customTiles: string | undefined, onStatus: (ok: boolean) => void) {
  const url = customTiles || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
  let tileLoaded = false;
  map.getPane('tilePane')!.classList.add('raster-tiles');
  // A coarse world underneath: without it, points sit on what looks like open sea until the detailed tiles arrive.
  L.tileLayer(url, { minNativeZoom: 2, maxNativeZoom: 2, maxZoom: 8, keepBuffer: 8, updateWhenIdle: false, zIndex: 0 }).addTo(map);
  L.tileLayer(url, {
    maxZoom: 19,
    keepBuffer: 4,
    updateWhenIdle: false,
    attribution: import.meta.env.VITE_OSM_TILE_ATTRIBUTION || osmCredit,
  })
    .on('tileload', () => { tileLoaded = true; onStatus(true); })
    .on('tileerror', () => { if (!tileLoaded) onStatus(false); })
    .addTo(map);
}
