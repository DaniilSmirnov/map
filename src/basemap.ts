import type { StyleSpecification } from 'maplibre-gl';

export type Theme = 'light' | 'dark';

/**
 * Map styles without forests, parks and terrain: drawn in grey, those patches look like lakes.
 * Water has the same colour as the page behind the map (--water in style.css).
 */
export const palette = {
  light: { url: 'https://tiles.openfreemap.org/styles/positron', land: '#f4f4f3', water: '#cdcdcd', label: '#5b6065' },
  dark: { url: 'https://tiles.openfreemap.org/styles/dark', land: '#1b1c1e', water: '#393939', label: '#a3a7ac' },
};
const patches = new Set(['park', 'landuse_park', 'landcover_wood', 'landcover_glacier', 'landcover_ice_shelf', 'landuse_residential']);

export const emptyStyle = (): StyleSpecification => ({ version: 8, sources: {}, layers: [] });

const loaded = new Map<Theme, Promise<StyleSpecification>>();
export function loadStyle(theme: Theme) {
  let style = loaded.get(theme);
  if (!style) {
    const customTiles = import.meta.env.VITE_OSM_TILE_URL;
    style = customTiles ? Promise.resolve(rasterStyle(theme, customTiles)) : fetchStyle(theme);
    style.catch(() => loaded.delete(theme)); // The next theme change tries again.
    loaded.set(theme, style);
  }
  return style;
}

async function fetchStyle(theme: Theme) {
  const { url, land, water, label } = palette[theme];
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Map style: ${response.status}`);
  const style = await response.json() as StyleSpecification;
  style.layers = style.layers.filter(layer => !patches.has(layer.id));
  for (const layer of style.layers) {
    if (layer.type === 'background') layer.paint = { 'background-color': land };
    if (layer.id === 'water') layer.paint = { ...layer.paint, 'fill-color': water } as typeof layer.paint;
    if (layer.id === 'waterway') layer.paint = { ...layer.paint, 'line-color': water } as typeof layer.paint;
    if (layer.type === 'symbol' && layer['source-layer'] === 'place') {
      layer.paint = { ...layer.paint, 'text-color': label, 'text-halo-color': land };
      delete layer.layout?.['icon-image']; // Town dots would compete with the visited places.
    }
    if (layer.type === 'symbol' && layer['source-layer'] === 'water_name') {
      layer.paint = { ...layer.paint, 'text-color': label, 'text-halo-color': water };
    }
  }
  return style;
}

/** Standard OpenStreetMap pictures in grey, for when the main map style is unavailable. */
export function rasterStyle(theme: Theme, url = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'): StyleSpecification {
  return {
    version: 8,
    sources: {
      raster: {
        type: 'raster',
        tiles: [url],
        tileSize: 256,
        maxzoom: 19,
        attribution: import.meta.env.VITE_OSM_TILE_ATTRIBUTION || '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>',
      },
    },
    layers: [{
      id: 'raster',
      type: 'raster',
      source: 'raster',
      paint: theme === 'dark'
        // The swapped limits turn the picture into a negative.
        ? { 'raster-saturation': -1, 'raster-brightness-min': 0.85, 'raster-brightness-max': 0.1 }
        : { 'raster-saturation': -1, 'raster-brightness-min': 0.15 },
    }],
  };
}
