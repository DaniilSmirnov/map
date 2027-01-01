import type { ExpressionSpecification, LayerSpecification, StyleSpecification } from 'maplibre-gl';

export type Theme = 'light' | 'dark';

/** Water has the same colour as the page behind the map (--water in style.css). */
export const palette = {
  light: { land: '#f4f4f3', water: '#cdcdcd', border: '#c2c4c6', road: '#e2e3e3', label: '#73787d' },
  dark: { land: '#1b1c1e', water: '#393939', border: '#45484b', road: '#2b2d2f', label: '#8d9297' },
};
const tiles = 'https://tiles.openfreemap.org';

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
  // The style refers to this description anyway; asking for it first shows whether the map is available.
  const response = await fetch(`${tiles}/planet`);
  if (!response.ok) throw new Error(`Map tiles: ${response.status}`);
  return quietStyle(theme);
}

/**
 * Only what helps to recognise a place: land, water, country borders and a few names.
 * No forests or parks (in grey they look like lakes), no regions, villages, rivers, buildings or street names.
 */
function quietStyle(theme: Theme): StyleSpecification {
  const { land, water, border, road, label } = palette[theme];
  const source = { source: 'openmaptiles' } as const;
  const classIs = (...names: string[]): ExpressionSpecification => ['in', ['get', 'class'], ['literal', names]];
  const names = (id: string, minzoom: number, maxzoom: number, filter: ExpressionSpecification, size: [number, number], country = false): LayerSpecification => ({
    id,
    type: 'symbol',
    ...source,
    'source-layer': 'place',
    minzoom,
    maxzoom,
    filter,
    layout: {
      // One name instead of two: Russian, as the rest of the site, or else in Latin letters.
      'text-field': ['coalesce', ['get', 'name:ru'], ['get', 'name:latin'], ['get', 'name']],
      'text-font': ['Noto Sans Regular'],
      'text-size': ['interpolate', ['linear'], ['zoom'], minzoom, size[0], maxzoom, size[1]],
      'text-max-width': 7,
      'text-padding': 12,
      'symbol-sort-key': ['coalesce', ['get', 'rank'], 99],
      // Town names go above the spot, where the visited point is.
      ...(country ? { 'text-letter-spacing': 0.06 } : { 'text-anchor': 'bottom', 'text-offset': [0, -0.7] }),
    },
    paint: { 'text-color': label, 'text-halo-color': land, 'text-halo-width': 1.2 },
  });
  const roads = (id: string, minzoom: number, classes: string[], width: number): LayerSpecification => ({
    id,
    type: 'line',
    ...source,
    'source-layer': 'transportation',
    minzoom,
    filter: classIs(...classes),
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': road,
      'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], minzoom, width, 18, width * 10],
      'line-opacity': ['interpolate', ['linear'], ['zoom'], minzoom, 0, minzoom + 1, 1],
    },
  });
  const borders: ExpressionSpecification = ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]];
  return {
    version: 8,
    glyphs: `${tiles}/fonts/{fontstack}/{range}.pbf`,
    sources: { openmaptiles: { type: 'vector', url: `${tiles}/planet` } },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': land } },
      {
        id: 'water',
        type: 'fill',
        ...source,
        'source-layer': 'water',
        // Lakes that are dry most of the year would look like holes too.
        filter: ['all', ['!=', ['get', 'intermittent'], 1], ['!', classIs('pond', 'swimming_pool', 'dock')]],
        paint: { 'fill-color': water },
      },
      // The points mark towns, not addresses, so roads only appear close up, without names.
      roads('roads-minor', 13, ['secondary', 'tertiary', 'minor'], 0.6),
      roads('roads-main', 10, ['motorway', 'trunk', 'primary'], 1),
      {
        id: 'borders',
        type: 'line',
        ...source,
        'source-layer': 'boundary',
        filter: borders,
        layout: { 'line-join': 'round' },
        paint: { 'line-color': border, 'line-width': ['interpolate', ['linear'], ['zoom'], 0, 0.5, 6, 1.2] },
      },
      names('towns', 9, 15, classIs('town'), [11, 14]),
      names('cities', 6, 14, classIs('city'), [11, 16]),
      names('big-cities', 4, 6, ['all', classIs('city'), ['<=', ['get', 'rank'], 4]], [11, 12]),
      names('countries', 2, 6, classIs('country'), [11, 15], true),
    ],
  };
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
