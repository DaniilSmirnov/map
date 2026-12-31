import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'leaflet.markercluster';
import 'leaflet.markercluster/dist/MarkerCluster.css';
import './style.css';
import { places, months, shortMonths, type Place, type Region } from './data';

const regions: Region[] = ['Европа', 'Азия', 'Америка', 'Африка'];
let activeMonth = 0;
let activeRegion: Region | 'all' = 'all';

const app = document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML = `
  <main class="dashboard">
    <header class="page-header">
      <div class="header-title"><h1>Где же был Данечка?</h1><span class="year-label">2026</span></div>
      <div class="theme-switch" role="group" aria-label="Цветовая тема">
        <button data-theme-choice="system" aria-label="Системная тема" title="Системная тема" type="button" aria-pressed="false"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 21h8m-4-4v4"/></svg></button>
        <button data-theme-choice="light" aria-label="Светлая тема" title="Светлая тема" type="button" aria-pressed="false"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg></button>
        <button data-theme-choice="dark" aria-label="Тёмная тема" title="Тёмная тема" type="button" aria-pressed="false"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.7 13.1A8.8 8.8 0 0 1 10.9 3.3 9 9 0 1 0 20.7 13.1Z"/></svg></button>
      </div>
    </header>
    <div class="dashboard-grid">
      <section class="map-panel" aria-label="Карта путешествий">
        <div class="map-toolbar">
          <div class="filter-group">
            <label class="filter"><span>Месяц</span>
              <select id="month-filter">
                <option value="0">Весь год</option>
                ${months.map((name, i) => `<option value="${i + 1}">${name}</option>`).join('')}
              </select>
            </label>
            <label class="filter"><span>Регион</span>
              <select id="region-filter">
                <option value="all">Все регионы</option>
                ${regions.map(name => `<option value="${name}">${name}</option>`).join('')}
              </select>
            </label>
          </div>
          <div class="map-actions">
            <button id="reset-filters" class="text-action" type="button" disabled>Сбросить</button>
            <button id="fit-map" class="fit-button" type="button" title="Показать все выбранные точки" aria-label="Показать все выбранные точки">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3H3v5M16 3h5v5M21 16v5h-5M8 21H3v-5"/><circle cx="12" cy="12" r="3"/></svg>
            </button>
          </div>
        </div>
        <div class="map-wrap">
          <div id="travel-map" aria-label="Карта OpenStreetMap с местами путешествий"></div>
          <div id="map-message" role="status" class="map-message" hidden></div>
        </div>
      </section>
      <aside class="statistics" aria-labelledby="statistics-title">
        <h2 id="statistics-title">Статистика</h2>
        <div class="metrics" aria-live="polite">
          <div class="metric"><strong id="country-count">0</strong><span>Стран</span></div>
          <div class="metric"><strong id="place-count">0</strong><span>Мест</span></div>
          <div class="metric"><strong id="region-count">0</strong><span>Регионов</span></div>
          <div class="metric"><strong id="month-count">0</strong><span>Месяцев</span></div>
        </div>
        <section class="stat-section" aria-labelledby="months-title">
          <h3 id="months-title">Места по месяцам</h3>
          <div id="month-chart" class="month-chart"></div>
        </section>
        <section class="stat-section countries-section" aria-labelledby="countries-title">
          <h3 id="countries-title">Места по странам</h3>
          <div id="country-chart" class="country-chart"></div>
        </section>
      </aside>
    </div>
  </main>
`;

type ThemeChoice = 'system' | 'light' | 'dark';
const colorScheme = window.matchMedia('(prefers-color-scheme: dark)');
const themeButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-theme-choice]')];
let themeChoice: ThemeChoice = 'system';
try {
  const stored = localStorage.getItem('travel-atlas-theme');
  if (stored === 'dark' || stored === 'light') themeChoice = stored;
} catch { /* Storage may be disabled; the theme still works for this visit. */ }

function applyTheme(choice: ThemeChoice) {
  themeChoice = choice;
  const theme = choice === 'system' ? (colorScheme.matches ? 'dark' : 'light') : choice;
  document.documentElement.dataset.theme = theme;
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#101a22' : '#eef0ed');
  themeButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.themeChoice === choice)));
}
themeButtons.forEach(button => button.addEventListener('click', () => {
  const choice = button.dataset.themeChoice as ThemeChoice;
  applyTheme(choice);
  try { localStorage.setItem('travel-atlas-theme', choice); } catch { /* Optional persistence. */ }
}));
colorScheme.addEventListener('change', () => { if (themeChoice === 'system') applyTheme('system'); });
applyTheme(themeChoice);

const monthSelect = document.querySelector<HTMLSelectElement>('#month-filter')!;
const regionSelect = document.querySelector<HTMLSelectElement>('#region-filter')!;
const resetFilters = document.querySelector<HTMLButtonElement>('#reset-filters')!;
const fitButton = document.querySelector<HTMLButtonElement>('#fit-map')!;
const message = document.querySelector<HTMLDivElement>('#map-message')!;
const monthChart = document.querySelector<HTMLDivElement>('#month-chart')!;
const countryChart = document.querySelector<HTMLDivElement>('#country-chart')!;

const map = L.map('travel-map', {
  center: [35, 0],
  zoom: 1,
  minZoom: 0,
  maxZoom: 19,
  zoomSnap: 0.25,
  zoomDelta: 1,
  maxBounds: [[-85, -180], [85, 180]],
  maxBoundsViscosity: 0.8,
  attributionControl: true,
});
map.attributionControl.setPrefix(false);
const tiles = L.tileLayer(import.meta.env.VITE_OSM_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  noWrap: true,
  attribution: import.meta.env.VITE_OSM_TILE_ATTRIBUTION || '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>',
});
let tileLoaded = false;
let tileFailed = false;
let visiblePlaces: Place[] = [];

function updateMapMessage() {
  const text = visiblePlaces.length === 0
    ? 'Нет мест для выбранных фильтров'
    : tileFailed && !tileLoaded ? 'Не удалось загрузить подложку карты. Маркеры доступны.' : '';
  message.textContent = text;
  message.hidden = !text;
}

tiles.on('tileload', () => { tileLoaded = true; updateMapMessage(); });
tiles.on('tileerror', () => { tileFailed = true; updateMapMessage(); });
tiles.addTo(map);

const pinIcon = L.divIcon({
  className: 'travel-pin',
  html: '<span aria-hidden="true"></span>',
  iconSize: [22, 22],
  iconAnchor: [11, 11],
  popupAnchor: [0, -15],
  tooltipAnchor: [0, -14],
});
const clusters = L.markerClusterGroup({
  maxClusterRadius: 62,
  showCoverageOnHover: false,
  spiderfyOnMaxZoom: true,
  removeOutsideVisibleBounds: true,
  iconCreateFunction: cluster => {
    const count = cluster.getChildCount();
    const size = count >= 20 ? 42 : count >= 8 ? 36 : 30;
    return L.divIcon({
      className: 'travel-cluster',
      html: `<span>${count}</span>`,
      iconSize: [size, size],
    });
  },
}).addTo(map);

function filteredPlaces() {
  return places.filter(p => (!activeMonth || p.months.includes(activeMonth)) &&
    (activeRegion === 'all' || p.region === activeRegion));
}

function popupContent(place: Place) {
  const [lng, lat] = place.coords;
  const content = document.createElement('div');
  content.className = 'place-popup';
  const title = document.createElement('h3');
  title.textContent = place.name;
  const country = document.createElement('p');
  country.className = 'popup-country';
  country.textContent = `${place.country} · ${place.months.map(m => months[m - 1]).join(', ')}`;
  const coords = document.createElement('div');
  coords.className = 'popup-coords';
  const label = document.createElement('span');
  label.textContent = place.coordinateAccuracy === 'exact' ? 'Точные координаты' : 'Ориентировочные координаты';
  const value = document.createElement('strong');
  // Preserve the precision stored in the source rather than inventing GPS digits.
  value.textContent = `${lat}, ${lng}`;
  coords.append(label, value);
  const link = document.createElement('a');
  link.href = `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=15/${lat}/${lng}`;
  link.target = '_blank';
  link.rel = 'noopener';
  link.textContent = 'Открыть в OpenStreetMap ↗';
  content.append(title, country, coords, link);
  return content;
}

function drawMarkers() {
  map.closePopup();
  clusters.clearLayers();
  clusters.addLayers(visiblePlaces.map(place => {
    // Source stores longitude first; Leaflet expects latitude first.
    const [lng, lat] = place.coords;
    return L.marker([lat, lng], {
      icon: pinIcon,
      title: place.name,
      alt: place.name,
      keyboard: true,
      riseOnHover: true,
    }).bindPopup(popupContent(place), { maxWidth: 260, minWidth: 175 });
  }));
}

function fitPoints() {
  if (!visiblePlaces.length) return;
  if (visiblePlaces.length === 1) {
    const [lng, lat] = visiblePlaces[0].coords;
    map.setView([lat, lng], 11, { animate: false });
    return;
  }
  map.fitBounds(clusters.getBounds(), {
    padding: [32, 32],
    maxZoom: 11,
    animate: false,
  });
}

function pluralCount(count: number, forms: [string, string, string]) {
  const last = count % 10;
  const lastTwo = count % 100;
  return last === 1 && lastTwo !== 11 ? forms[0]
    : last >= 2 && last <= 4 && !(lastTwo >= 12 && lastTwo <= 14) ? forms[1] : forms[2];
}
function setCount(id: string, count: number, forms: [string, string, string]) {
  const element = document.querySelector<HTMLElement>(`#${id}`)!;
  element.textContent = String(count);
  if (element.nextElementSibling) element.nextElementSibling.textContent = pluralCount(count, forms);
}

function renderStats() {
  setCount('country-count', new Set(visiblePlaces.map(p => p.iso)).size, ['Страна', 'Страны', 'Стран']);
  setCount('place-count', visiblePlaces.length, ['Место', 'Места', 'Мест']);
  setCount('region-count', new Set(visiblePlaces.map(p => p.region)).size, ['Регион', 'Региона', 'Регионов']);
  setCount('month-count', new Set(visiblePlaces.flatMap(p => p.months.filter(m => !activeMonth || m === activeMonth))).size, ['Месяц', 'Месяца', 'Месяцев']);

  // Always show the full year for the selected region; click a bar to filter the map by that month.
  const inRegion = places.filter(p => activeRegion === 'all' || p.region === activeRegion);
  const monthlyCounts = months.map((_, i) => inRegion.filter(p => p.months.includes(i + 1)).length);
  const maxMonth = Math.max(1, ...monthlyCounts);
  monthChart.replaceChildren();
  monthlyCounts.forEach((count, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'month-bar' + (activeMonth === i + 1 ? ' is-active' : '');
    button.setAttribute('aria-label', `${months[i]}: ${count} ${pluralCount(count, ['место', 'места', 'мест'])}`);
    button.setAttribute('aria-pressed', String(activeMonth === i + 1));
    button.title = `${months[i]}: ${count} ${pluralCount(count, ['место', 'места', 'мест'])}`;
    button.disabled = count === 0;
    const number = document.createElement('span');
    number.className = 'month-value';
    number.textContent = String(count);
    const track = document.createElement('span');
    track.className = 'month-track';
    const bar = document.createElement('span');
    bar.className = 'month-fill';
    bar.style.height = `${count / maxMonth * 100}%`;
    track.append(bar);
    const label = document.createElement('span');
    label.className = 'month-label';
    label.textContent = shortMonths[i];
    button.append(number, track, label);
    button.addEventListener('click', () => {
      activeMonth = activeMonth === i + 1 ? 0 : i + 1;
      applyFilters();
      monthChart.querySelectorAll<HTMLButtonElement>('button')[i]?.focus({ preventScroll: true });
    });
    monthChart.append(button);
  });

  const countryCounts = new Map<string, number>();
  visiblePlaces.forEach(p => countryCounts.set(p.country, (countryCounts.get(p.country) || 0) + 1));
  const sorted = [...countryCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ru'));
  const maxCountry = Math.max(1, ...sorted.map(([, count]) => count));
  countryChart.replaceChildren();
  for (const [country, count] of sorted) {
    const row = document.createElement('div');
    row.className = 'country-row';
    const name = document.createElement('span');
    name.className = 'country-name';
    name.textContent = country;
    const track = document.createElement('span');
    track.className = 'country-track';
    track.setAttribute('aria-hidden', 'true');
    const bar = document.createElement('span');
    bar.style.width = `${count / maxCountry * 100}%`;
    track.append(bar);
    const value = document.createElement('strong');
    value.textContent = String(count);
    row.append(name, track, value);
    countryChart.append(row);
  }
  if (!sorted.length) {
    const empty = document.createElement('p');
    empty.className = 'empty-stat';
    empty.textContent = 'Нет мест';
    countryChart.append(empty);
  }
}

function applyFilters() {
  visiblePlaces = filteredPlaces();
  monthSelect.value = String(activeMonth);
  regionSelect.value = activeRegion;
  resetFilters.disabled = !activeMonth && activeRegion === 'all';
  fitButton.disabled = visiblePlaces.length === 0;
  drawMarkers();
  renderStats();
  updateMapMessage();
  fitPoints();
}

monthSelect.addEventListener('change', () => { activeMonth = Number(monthSelect.value); applyFilters(); });
regionSelect.addEventListener('change', () => { activeRegion = regionSelect.value as Region | 'all'; applyFilters(); });
resetFilters.addEventListener('click', () => { activeMonth = 0; activeRegion = 'all'; applyFilters(); });
fitButton.addEventListener('click', fitPoints);
const observer = new ResizeObserver(() => map.invalidateSize({ pan: false }));
observer.observe(document.querySelector('#travel-map')!);

applyFilters();
