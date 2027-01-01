import type { ExpressionSpecification, LayerSpecification, StyleSpecification } from 'maplibre-gl';

export type Theme = 'light' | 'dark';

/** Water has the same colour as the page behind the map (--water in style.css). */
export const palette = {
  light: { land: '#f4f4f3', water: '#cdcdcd', border: '#aeb1b4', region: '#cccecf', road: '#dcddde', label: '#6a6f74' },
  dark: { land: '#1b1c1e', water: '#393939', border: '#5a5e62', region: '#3b3e41', road: '#323538', label: '#969ba0' },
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
 * Everything that helps to find one's way: land, water, rivers, borders of countries and regions, roads, and names
 * down to villages and streets. Each kind appears at the scale where it becomes useful, and stays paler than the
 * visited points and routes.
 * Left out: forests and parks (in grey they look like lakes), buildings, railways, airfields, road numbers,
 * names of seas, and second names in another language.
 */
function quietStyle(theme: Theme): StyleSpecification {
  const { land, water, border, region, road, label } = palette[theme];
  const source = { source: 'openmaptiles' } as const;
  const classIs = (...names: string[]): ExpressionSpecification => ['in', ['get', 'class'], ['literal', names]];
  // One name instead of two: Russian, as the rest of the site, or else in Latin letters.
  const name: ExpressionSpecification = ['coalesce', ['get', 'name:ru'], ['get', 'name:latin'], ['get', 'name']];
  const names = (id: string, minzoom: number, maxzoom: number, filter: ExpressionSpecification, size: [number, number], country = false): LayerSpecification => ({
    id,
    type: 'symbol',
    ...source,
    'source-layer': 'place',
    minzoom,
    maxzoom,
    filter,
    layout: {
      'text-field': name,
      'text-font': ['Noto Sans Regular'],
      'text-size': ['interpolate', ['linear'], ['zoom'], minzoom, size[0], maxzoom, size[1]],
      'text-max-width': 7,
      'text-padding': 6,
      'symbol-sort-key': ['coalesce', ['get', 'rank'], 99],
      // Town names go above the spot, where the visited point is.
      ...(country ? { 'text-letter-spacing': 0.06 } : { 'text-anchor': 'bottom', 'text-offset': [0, -0.7] }),
    },
    paint: { 'text-color': label, 'text-halo-color': land, 'text-halo-width': 1.2 },
  });
  // Widths at the scale where the roads appear, at 12 and at 18.
  const roads = (id: string, minzoom: number, classes: string[], widths: [number, number, number]): LayerSpecification => ({
    id,
    type: 'line',
    ...source,
    'source-layer': 'transportation',
    minzoom,
    filter: classIs(...classes),
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': road,
      'line-width': ['interpolate', ['exponential', 1.4], ['zoom'], minzoom, widths[0], Math.max(12, minzoom + 1), widths[1], 18, widths[2]],
      'line-opacity': ['interpolate', ['linear'], ['zoom'], minzoom, 0, minzoom + 1, 1],
    },
  });
  const streetNames = (id: string, minzoom: number, classes: string[]): LayerSpecification => ({
    id,
    type: 'symbol',
    ...source,
    'source-layer': 'transportation_name',
    minzoom,
    filter: classIs(...classes),
    layout: {
      'symbol-placement': 'line',
      'symbol-spacing': 400,
      'text-field': name,
      'text-font': ['Noto Sans Regular'],
      'text-size': ['interpolate', ['linear'], ['zoom'], minzoom, 10, 18, 13],
    },
    paint: { 'text-color': label, 'text-halo-color': land, 'text-halo-width': 1.2 },
  });
  const borders = (id: string, minzoom: number, level: number, color: string, width: [number, number], dash?: number[]): LayerSpecification => ({
    id,
    type: 'line',
    ...source,
    'source-layer': 'boundary',
    minzoom,
    filter: ['all', ['==', ['get', 'admin_level'], level], ['!=', ['get', 'maritime'], 1]],
    layout: { 'line-join': 'round' },
    paint: { 'line-color': color, 'line-width': ['interpolate', ['linear'], ['zoom'], minzoom, width[0], 10, width[1]], ...(dash && { 'line-dasharray': dash }) },
  });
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
      {
        id: 'rivers',
        type: 'line',
        ...source,
        'source-layer': 'waterway',
        minzoom: 6,
        filter: ['all', classIs('river', 'canal'), ['!=', ['get', 'intermittent'], 1], ['!=', ['get', 'brunnel'], 'tunnel']],
        paint: { 'line-color': water, 'line-width': ['interpolate', ['exponential', 1.3], ['zoom'], 6, 0.6, 12, 1.4, 18, 5] },
      },
      roads('roads-minor', 12, ['tertiary', 'minor'], [0.5, 0.8, 7]),
      roads('roads-secondary', 8, ['secondary'], [0.5, 1.2, 10]),
      roads('roads-primary', 6, ['primary'], [0.5, 1.6, 13]),
      roads('roads-trunk', 6, ['trunk'], [0.6, 2, 15]),
      roads('roads-motorway', 4, ['motorway'], [0.6, 2.2, 16]),
      borders('region-borders', 3, 4, region, [0.6, 1.1], [3, 2]),
      borders('country-borders', 0, 2, border, [0.5, 1.5]),
      // The later a layer is listed, the sooner its names get a place on the map.
      streetNames('street-names', 15, ['tertiary', 'minor']),
      streetNames('road-names', 13, ['motorway', 'trunk', 'primary', 'secondary']),
      names('hamlets', 12, 18, classIs('hamlet', 'suburb', 'quarter', 'neighbourhood', 'island'), [10, 13]),
      names('villages', 10, 17, classIs('village'), [10, 13]),
      names('regions', 5, 8, classIs('state', 'province'), [10, 12], true),
      names('towns', 7, 16, classIs('town'), [10, 14]),
      names('cities', 5, 15, classIs('city'), [11, 17]),
      names('big-cities', 3, 5, ['all', classIs('city'), ['<=', ['get', 'rank'], 4]], [10, 12]),
      names('countries', 1, 6, classIs('country'), [10, 15], true),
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
