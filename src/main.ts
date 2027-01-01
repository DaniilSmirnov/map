import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import '@fontsource-variable/onest/wght.css';
import './style.css';
import { places, months, monthsGenitive, knownDays, type Place, type Region } from './data';
import { initJourney } from './routes';
import { stopDates, availableYears, flights, airportSummary, shortDate, placeYearMatches, placeMonthMatches, stopYearMatches } from './journey';
import { channelName, channelUrl, notes, placeNotes, countryNotes } from './notes';
import { photos } from './photos';
import { NearView } from './near';
import { activityCalendar } from './activity';

interface Country { name: string; iso: string; places: Place[]; months: number[]; }

const app = document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML = `
  <header class="page-header">
    <a id="channel" class="channel"><img id="avatar" src="./avatar.jpg" width="40" height="40" alt=""></a>
    <h1>Где же был Данечка?</h1>
    <a class="channel-link" hidden>Telegram-канал</a>
    <div class="tabs" role="tablist" aria-label="Вид">
      <button id="tab-map" role="tab" type="button" aria-controls="view-map">Карта</button>
      <button id="tab-list" role="tab" type="button" aria-controls="view-list">Список</button>
    </div>
  </header>
  <main>
    <section id="view-map" class="map-panel" role="tabpanel" aria-labelledby="tab-map">
      <div id="travel-map"></div>
      <button id="show-all" class="show-all" type="button" hidden>Показать все</button>
      <div id="map-message" role="status" class="map-message" hidden>Подложка карты не загрузилась, но точки на месте</div>
    </section>
    <section id="view-list" class="sheet" role="tabpanel" aria-labelledby="tab-list">
      <div class="list-header">
        <p id="summary"></p>
        <a class="channel-link" hidden>Telegram-канал</a>
        <button id="theme-toggle" class="theme-toggle" type="button">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.25" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M12 3.75a8.25 8.25 0 0 1 0 16.5Z" fill="currentColor"/></svg>
        </button>
      </div>
      <label class="list-year-filter">Период<select id="list-year-filter"><option value="0">За всё время</option>${availableYears.map(y=>`<option value="${y}">${y}</option>`).join('')}</select></label>
      <p id="places-caption" class="section-caption">Места по фото и хронологии · 2026</p>
      <ul id="countries" class="countries"></ul>
      <section id="airport-index" class="airport-index" aria-label="Аэропорты из Flighty"></section>
    </section>
  </main>
  <dialog id="card" class="card" aria-labelledby="card-title">
    <button id="card-close" class="card-close" type="button" aria-label="Закрыть"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></button>
    <div id="card-body" class="card-body"></div>
    <div class="card-footer"><button id="card-list" class="card-list" type="button">В список</button></div>
  </dialog>
`;

/* Channel: the current avatar comes straight from Telegram, the local copy is the fallback. */
if (channelName) {
  const channel = document.querySelector<HTMLAnchorElement>('#channel')!;
  for (const link of [channel, ...document.querySelectorAll<HTMLAnchorElement>('.channel-link')]) {
    link.href = channelUrl;
    link.target = '_blank';
    link.rel = 'noopener';
    link.hidden = false;
  }
  channel.title = 'Telegram-канал';
  channel.setAttribute('aria-label', 'Telegram-канал');
  const live = new Image();
  live.addEventListener('load', () => { document.querySelector<HTMLImageElement>('#avatar')!.src = live.src; });
  live.src = `https://t.me/i/userpic/320/${channelName}.jpg`;
}

/* Theme: follows the system until the visitor picks the opposite one. */
const themeKey = 'travel-atlas-theme';
const colorScheme = window.matchMedia('(prefers-color-scheme: dark)');
const themeToggle = document.querySelector<HTMLButtonElement>('#theme-toggle')!;
const systemTheme = () => (colorScheme.matches ? 'dark' : 'light');
let chosenTheme: string | null = null;
try {
  const stored = localStorage.getItem(themeKey);
  if (stored === 'dark' || stored === 'light') chosenTheme = stored;
} catch { /* Storage may be disabled; the theme still works for this visit. */ }

function applyTheme() {
  const theme = chosenTheme ?? systemTheme();
  document.documentElement.dataset.theme = theme;
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#121314' : '#ffffff');
  const label = theme === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему';
  themeToggle.setAttribute('aria-label', label);
  themeToggle.title = label;
}
themeToggle.addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  chosenTheme = next === systemTheme() ? null : next;
  applyTheme();
  try {
    if (chosenTheme) localStorage.setItem(themeKey, chosenTheme);
    else localStorage.removeItem(themeKey);
  } catch { /* Optional persistence. */ }
});
colorScheme.addEventListener('change', applyTheme);
applyTheme();

let activeYear=0;

/* Dates */
function plural(count: number, one: string, few: string, many: string) {
  const last = count % 10;
  const lastTwo = count % 100;
  const form = last === 1 && lastTwo !== 11 ? one : last >= 2 && last <= 4 && !(lastTwo >= 12 && lastTwo <= 14) ? few : many;
  return `${count}\u00a0${form}`;
}

/** [2, 6, 7, 8] → «февраль, июнь – август» */
function monthRanges(list: number[]) {
  const ranges: [number, number][] = [];
  for (const month of list) {
    const current = ranges.at(-1);
    if (current && month === current[1] + 1) current[1] = month;
    else ranges.push([month, month]);
  }
  const name = (month: number) => months[month - 1].toLowerCase();
  return ranges.map(([from, to]) => from === to ? name(from) : `${name(from)} – ${name(to)}`).join(', ');
}

/** Exact days where they are known, otherwise only the month. */
function placeDates(place: Place,year=activeYear) {
  const dates=(stopDates[place.id]||[]).filter(d=>!d.uncertain&&stopYearMatches(d,year));
  if(dates.length) return dates.map(d=>(!year&&!d.label.includes(d.from.slice(0,4))?d.from.slice(0,4)+' · ':'')+d.label).join('; ');
  const known = knownDays[place.id];
  if (!known) return monthRanges(place.months);
  return place.months.map(month => {
    const days = known.filter(([m]) => m === month).map(([, from, to]) => to ? `${from}–${to}` : String(from));
    return days.length ? `${days.join(', ')} ${monthsGenitive[month - 1]}` : months[month - 1].toLowerCase();
  }).join(', ');
}

/** Sortable moment of the first visit; places known only by month go after the dated ones. */
function firstVisit(place: Place,year=0) {
  const stop = (stopDates[place.id] || []).find(d => !d.uncertain&&stopYearMatches(d,year));
  const time = stop?.label.match(/\b(\d{1,2}):(\d{2})\b/);
  if (stop) return `${stop.from}T${time ? `${time[1].padStart(2, '0')}:${time[2]}` : '99'}`;
  const day = knownDays[place.id]?.[0][1] ?? 99;
  return `2026-${String(place.months[0]).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/* Countries in the order they were first visited, places inside in the same order. */
const byIso = new Map<string, Country>();
for (const place of places.filter(p=>p.id!=='grodno').sort((a, b) => firstVisit(a).localeCompare(firstVisit(b)))) {
  const country = byIso.get(place.iso) ?? { name: place.country, iso: place.iso, places: [], months: [] };
  country.places.push(place);
  byIso.set(place.iso, country);
}
const countries = [...byIso.values()].sort((a,b)=>firstVisit(a.places[0]).localeCompare(firstVisit(b.places[0])));
countries.forEach(country => {
  country.months = [...new Set(country.places.flatMap(p => p.months))].sort((a, b) => a - b);
});

document.querySelector('#summary')!.textContent =
  `2026 год. ${plural(countries.length, 'страна', 'страны', 'стран')}, ${plural(places.filter(p=>p.id!=='grodno').length, 'место', 'места', 'мест')}`;

/* Map */
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
const mapElement = document.querySelector<HTMLDivElement>('#travel-map')!;
const showAll = document.querySelector<HTMLButtonElement>('#show-all')!;
const map = L.map(mapElement, {
  center: [30, 0],
  zoom: 1,
  minZoom: 0,
  maxZoom: 19,
  zoomSnap: 0.25,
  zoomDelta: 1,
  maxBounds: [[-85, -900], [85, 900]],
  maxBoundsViscosity: 0.8,
  zoomControl: false,
});
L.control.zoom({ position: 'bottomright', zoomInTitle: 'Приблизить', zoomOutTitle: 'Отдалить' }).addTo(map);
map.attributionControl.setPrefix(false).setPosition('bottomleft');
// True while the map shows every place and should stay fitted to the window.
let overview = true;
let activeMonth=0;
let activeRegion: Region|'all'='all';
let journey: ReturnType<typeof initJourney>|undefined;
let visiblePlaces=places.filter(p=>p.id!=='grodno');

const message = document.querySelector<HTMLDivElement>('#map-message')!;
let tileLoaded = false;
const tileUrl = import.meta.env.VITE_OSM_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
// A coarse world underneath: without it, points sit on what looks like open sea until the detailed tiles arrive.
// It loads one screen ahead on every side, so a quick swipe does not outrun it.
const WorldLayer = L.TileLayer.extend({
  _getTiledPixelBounds(this: L.TileLayer, center: L.LatLng) {
    const bounds: L.Bounds = (L.TileLayer.prototype as any)._getTiledPixelBounds.call(this, center);
    const size = bounds.getSize();
    return L.bounds(bounds.min!.subtract(size), bounds.max!.add(size));
  },
}) as unknown as new (url: string, options: L.TileLayerOptions) => L.TileLayer;
new WorldLayer(tileUrl, { minNativeZoom: 2, maxNativeZoom: 2, maxZoom: 8, keepBuffer: 8, updateWhenIdle: false, zIndex: 0 }).addTo(map);
L.tileLayer(tileUrl, {
  maxZoom: 19,
  keepBuffer: 4,
  updateWhenIdle: false,
  attribution: import.meta.env.VITE_OSM_TILE_ATTRIBUTION || '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>',
})
  .on('tileload', () => { tileLoaded = true; message.hidden = true; })
  .on('tileerror', () => { message.hidden = tileLoaded; })
  .addTo(map);

// Source stores longitude first; Leaflet expects latitude first.
const latLng = (place: Place): [number, number] => [place.coords[1], place.coords[0]];

// The base map repeats sideways, so every point is drawn on the neighbouring copies of the world too.
const markers = new Map<string, L.Marker[]>();
const nearMarkers = new NearView(map);
for (const place of places) {
  const tooltip = document.createElement('span');
  const name = document.createElement('strong');
  name.textContent = place.name;
  tooltip.append(name, placeDates(place));
  const [lat, lng] = latLng(place);
  markers.set(place.id, [-720, -360, 0, 360, 720].map(shift => L.marker([lat, lng + shift], {
    icon: L.divIcon({ className: 'travel-pin', iconSize: [28, 28], tooltipAnchor: [0, -8] }),
    keyboard: false, // The list tab offers the same actions to the keyboard.
    riseOnHover: true,
    zIndexOffset: 1000, // Above the airports.
  }).bindTooltip(tooltip.cloneNode(true) as HTMLElement, { direction: 'top', className: 'travel-tip' })
    .on('click', () => openCard(place, lng + shift))
    // A marker gets a new element each time it comes back into view.
    .on('add', event => (event.target as L.Marker).getElement()?.classList.toggle('is-active', place === cardPlace))));
}

/**
 * An instant view change during a zoom animation leaves points and lines on different scales:
 * the animation still finishes afterwards and moves the map back. Wait for it to end.
 */
let pendingView = () => {};
function setInstantly(change: () => void) {
  const zooming = () => (map as unknown as { _animatingZoom?: boolean })._animatingZoom;
  const waiting = pendingView !== noView;
  pendingView = change;
  if (waiting) return;
  const run = () => {
    if (zooming()) { requestAnimationFrame(run); return; }
    const next = pendingView;
    pendingView = noView;
    next();
  };
  run();
}
function noView() {}
pendingView = noView;

function fitAll(animate: boolean) {
  if (!mapElement.clientWidth) return; // The map tab is hidden.
  const bounds = L.latLngBounds(visiblePlaces.map(latLng));
  if (journey?.bounds().isValid()) bounds.extend(journey.bounds());
  if (!bounds.isValid()) return;
  const panelOpen = window.innerWidth > 720 && document.querySelector<HTMLElement>('#route-panel')?.hidden === false;
  const right = panelOpen ? 400 : 32;
  const options: L.FitBoundsOptions = { paddingTopLeft: [32, 40], paddingBottomRight: [right, 40], duration: 0.8 };
  overview = true;
  showAll.hidden = true;
  setInstantly(() => {
    // Zooming out past the whole year would only repeat the world. Set the option directly:
    // setMinZoom() starts a zoom animation of its own.
    map.options.minZoom = 0;
    const world = L.latLngBounds(places.map(latLng));
    map.options.minZoom = Math.min(map.getBoundsZoom(world, false, L.point(32 + right, 80)), map.getBoundsZoom(bounds, false, L.point(32 + right, 80)));
    map.fire('zoomlevelschange');
    if (animate && !calm.matches) map.flyToBounds(bounds, options);
    else map.fitBounds(bounds, { ...options, animate: false });
  });
}

/** Bring a place into the part of the map that the card leaves free. */
function focusOn(place: Place, copyLng?: number) {
  overview = false;
  showAll.hidden = false;
  const [lat, lng] = latLng(place);
  // Without a pressed point, go to the copy closest to the current view.
  const target = L.latLng(lat, copyLng ?? lng + 360 * Math.round((map.getCenter().lng - lng) / 360));
  setInstantly(() => {
    const zoom = Math.max(map.getZoom(), 6);
    const narrow = window.innerWidth <= 720;
    const shift = L.point(narrow ? 0 : 200, narrow ? mapElement.clientHeight * 0.32 : 0);
    const center = map.unproject(map.project(target, zoom).add(shift), zoom);
    if (calm.matches) map.setView(center, zoom, { animate: false });
    else map.flyTo(center, zoom, { duration: 0.8 });
  });
}

/* Card: opens over the map when a point is pressed */
const card = document.querySelector<HTMLDialogElement>('#card')!;
const cardBody = document.querySelector<HTMLDivElement>('#card-body')!;
let cardPlace: Place | null = null;
let closing = 0;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = '') {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

const noteDate = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Photos of a post in one row that scrolls sideways. */
function gallery(id: number, name: string) {
  const list = photos[id];
  const wrap = el('div', 'gallery');
  const strip = el('div', 'gallery-strip');
  strip.tabIndex = 0;
  strip.setAttribute('role', 'group');
  strip.setAttribute('aria-label', `Фотографии из поста: ${plural(list.length, 'фото', 'фото', 'фото')}`);
  list.forEach(([photo, width, height], i) => {
    const img = el('img', '');
    img.width = width;
    img.height = height;
    img.loading = i < 2 ? 'eager' : 'lazy';
    img.decoding = 'async';
    img.draggable = false;
    img.style.aspectRatio = `${width} / ${height}`;
    img.alt = `${name}, фото ${i + 1} из ${list.length}`;
    img.src = `./photos/${photo}.webp`;
    strip.append(img);
  });
  wrap.append(strip);
  if (list.length > 1) {
    const step = (direction: number) => {
      const button = el('button', `gallery-step ${direction < 0 ? 'is-prev' : 'is-next'}`);
      button.type = 'button';
      button.setAttribute('aria-label', direction < 0 ? 'Предыдущие фото' : 'Следующие фото');
      button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      button.addEventListener('click', () =>
        strip.scrollBy({ left: direction * strip.clientWidth * 0.8, behavior: calm.matches ? 'auto' : 'smooth' }));
      return button;
    };
    const prev = step(-1);
    const next = step(1);
    const update = () => {
      prev.hidden = strip.scrollLeft < 8;
      next.hidden = strip.scrollLeft > strip.scrollWidth - strip.clientWidth - 8;
    };
    strip.addEventListener('scroll', update, { passive: true });
    prev.hidden = true;
    wrap.append(prev, next);
    requestAnimationFrame(update);
  }
  return wrap;
}

function fillCard(place: Place) {
  const country = byIso.get(place.iso)!;
  const title = el('h2', 'card-title', place.name);
  title.id = 'card-title';
  title.tabIndex = -1;
  const scopedCountry=country.places.filter(p=>placeYearMatches(p,activeYear));
  const facts = el('div', 'card-country');
  facts.append(
    el('strong', '', country.name),
    el('span', '', `${plural(scopedCountry.length, 'место', 'места', 'мест')}, ${monthRanges([...new Set(scopedCountry.flatMap(p=>monthsForYear(p)))].sort((a,b)=>a-b))}`),
  );
  cardBody.replaceChildren(title, el('p', 'card-dates', placeDates(place)), facts);

  const evidence=el('section','note route-evidence');
  evidence.append(el('p','note-date','Как восстановлено место'));
  if(!activeYear||(activeYear===2026&&place.baseMonths?.length)) evidence.append(el('p','',place.detail));
  for(const d of (stopDates[place.id]||[]).filter(d=>stopYearMatches(d,activeYear))) evidence.append(el('p','route-source',(!activeYear&&!d.label.includes(d.from.slice(0,4))?d.from.slice(0,4)+' · ':'')+d.label+' · '+d.source+(d.note?' · '+d.note:'')+(d.uncertain?' · требует перепроверки':'')));
  evidence.append(el('p','route-source',place.coordinateAccuracy==='landmark'?'Координата достопримечательности из вашей карты поездки. Это не GPS-точка камеры.':'Маркер ориентировочный: центр города или туристического района.'));
  cardBody.append(evidence);
  const own = placeNotes[place.id];
  const linked=(stopDates[place.id]||[]).filter(d=>stopYearMatches(d,activeYear)).flatMap(d=>d.postIds||[]);
  for (const id of [...new Set([...(own ?? countryNotes[place.iso] ?? []),...linked])].filter(id=>!activeYear||notes[id].date.startsWith(String(activeYear))||linked.includes(id))) {
    const note = notes[id];
    const block = el('article', 'note');
    const about = note.summary?'Пересказ поста, опубликован':own ? 'Из канала, опубликовано' : 'Из канала о стране, опубликовано';
    block.append(el('p', 'note-date', `${about}, ${noteDate.format(new Date(note.date))}`));
    if (photos[id]) block.append(gallery(id, own ? place.name : country.name));
    block.append(el('p', 'note-text', note.text));
    if (channelUrl) {
      const link = el('a', 'note-link', 'Открыть пост в Telegram');
      link.href = `${channelUrl}/${id}`;
      link.target = '_blank';
      link.rel = 'noopener';
      block.append(link);
    }
    cardBody.append(block);
  }

  const others = country.places.filter(p => p !== place&&placeYearMatches(p,activeYear));
  if (others.length) {
    const more = el('div', 'card-more');
    more.append(el('p', '', 'Ещё в этой стране'));
    for (const other of others) {
      const button = el('button', '', other.name);
      button.type = 'button';
      button.addEventListener('click', () => openCard(other));
      more.append(button);
    }
    cardBody.append(more);
  }
  cardBody.scrollTop = 0;
}

function openCard(place: Place, copyLng?: number) {
  window.clearTimeout(closing);
  if(journey && !visiblePlaces.some(p=>p.id===place.id)) {activeYear=place.years?.[0]||2026;activeMonth=0;activeRegion='all';journey.reset();applyRouteFilters();}
  markActive(place);
  fillCard(place);
  focusOn(place, copyLng);
  if (!card.open) card.showModal();
  document.querySelector<HTMLElement>('#card-title')!.focus({ preventScroll: true });
  card.getBoundingClientRect(); // Commit the closed position so that the opening is animated.
  card.classList.add('is-open');
}

function closeCard(then?: () => void) {
  if (!card.open) return;
  card.classList.remove('is-open');
  window.clearTimeout(closing);
  closing = window.setTimeout(() => {
    card.close();
    markActive(null);
    then?.();
    // Opened from the list: the pressed row is hidden now, so the keyboard would start over from the top.
    if (!document.activeElement?.getClientRects().length || document.activeElement === document.body) document.querySelector<HTMLElement>('#tab-map')!.focus();
  }, calm.matches ? 0 : 320);
}

function markActive(place: Place | null) {
  const toggle = (p: Place, active: boolean) =>
    markers.get(p.id)?.forEach(marker => marker.getElement()?.classList.toggle('is-active', active));
  if (cardPlace) toggle(cardPlace, false);
  cardPlace = place;
  if (place) toggle(place, true);
}

document.querySelector('#card-close')!.addEventListener('click', () => closeCard());
card.addEventListener('cancel', event => { event.preventDefault(); closeCard(); });
card.addEventListener('click', event => { if (event.target === card) closeCard(); });
document.querySelector('#card-list')!.addEventListener('click', () => {
  const place = cardPlace;
  if (place) closeCard(() => showInList(place));
});

/* List */
interface Item { button: HTMLButtonElement; panel: HTMLUListElement; }
const items = new Map<string, Item>();
const placeButtons = new Map<string, HTMLButtonElement>();
const list = document.querySelector<HTMLUListElement>('#countries')!;

function monthsForYear(p:Place) {return Array.from({length:12},(_,i)=>i+1).filter(m=>placeMonthMatches(p,m,activeYear));}
function renderCountries() {
const expanded=new Set([...items].filter(([,item])=>item.button.getAttribute('aria-expanded')==='true').map(([id])=>id));
items.clear();placeButtons.clear();list.replaceChildren();
const scopedCountries=countries.map(original=>({...original,places:original.places.filter(p=>placeYearMatches(p,activeYear)).sort((a,b)=>firstVisit(a,activeYear).localeCompare(firstVisit(b,activeYear)))})).filter(c=>c.places.length).sort((a,b)=>firstVisit(a.places[0],activeYear).localeCompare(firstVisit(b.places[0],activeYear)));
for (const original of scopedCountries) {
  const country={...original,months:[...new Set(original.places.flatMap(monthsForYear))].sort((a,b)=>a-b)};
  const element = el('li', 'country');
  const heading = document.createElement('h2');
  const button = el('button', 'country-row');
  button.type = 'button';
  button.setAttribute('aria-controls', `places-${country.iso}`);
  button.append(
    el('span', 'country-name', country.name),
    el('span', 'country-count', plural(country.places.length, 'место', 'места', 'мест')),
    el('span', 'country-months', monthRanges(country.months)),
    el('span', 'country-sign'),
  );
  button.addEventListener('click', () => toggleCountry(country.iso, button.getAttribute('aria-expanded') !== 'true'));
  heading.append(button);

  const panel = el('ul', 'places');
  panel.id = `places-${country.iso}`;
  for (const place of country.places) {
    const row = document.createElement('li');
    const placeButton = el('button', 'place-row');
    placeButton.type = 'button';
    placeButton.title = 'Показать на карте';
    placeButton.append(el('span', 'place-name', place.name), el('span', 'place-dates', placeDates(place)));
    placeButton.addEventListener('click', () => {
      showTab('map');
      openCard(place);
    });
    placeButtons.set(place.id, placeButton);
    row.append(placeButton);
    panel.append(row);
  }
  element.append(heading, panel);
  list.append(element);
  items.set(country.iso, { button, panel });
  toggleCountry(country.iso, expanded.has(country.iso));
}

}

let activity: ReturnType<typeof activityCalendar>|undefined;
function renderActivity() {
  const year=activeYear||2026;
  activity?.dispose();activity?.remove();
  activity=activityCalendar(places.filter(p=>p.id!=='grodno'&&placeYearMatches(p,year)), place=>{showTab('map');openCard(place);},year);
  activity.hidden=!places.some(p=>p.id!=='grodno'&&placeYearMatches(p,year));
  document.querySelector('#places-caption')!.before(activity);
}

function toggleCountry(iso: string, open: boolean) {
  const { button, panel } = items.get(iso)!;
  button.setAttribute('aria-expanded', String(open));
  panel.hidden = !open;
}

function showInList(place: Place) {
  if(!placeYearMatches(place,activeYear)){activeYear=place.years?.[0]||0;journey!.reset();applyRouteFilters();}
  showTab('list');
  for (const iso of items.keys()) toggleCountry(iso, iso === place.iso);
  for (const [id, button] of placeButtons) button.classList.toggle('is-found', id === place.id);
  // Unconfirmed places are not in the list, only their country is.
  const button = placeButtons.get(place.id) ?? items.get(place.iso)!.button;
  button.scrollIntoView({ block: 'center', behavior: 'instant' });
  button.focus({ preventScroll: true });
}

/* Tabs */
type Tab = 'map' | 'list';
const tabs: Tab[] = ['map', 'list'];
function showTab(active: Tab) {
  for (const tab of tabs) {
    const button = document.querySelector<HTMLButtonElement>(`#tab-${tab}`)!;
    button.setAttribute('aria-selected', String(tab === active));
    button.tabIndex = tab === active ? 0 : -1;
    document.querySelector<HTMLElement>(`#view-${tab}`)!.hidden = tab !== active;
  }
  history.replaceState(null, '', active === 'list' ? '#list' : location.pathname + location.search);
  if (active === 'map') resizeMap();
}
for (const tab of tabs) {
  const button = document.querySelector<HTMLButtonElement>(`#tab-${tab}`)!;
  button.addEventListener('click', () => showTab(tab));
  button.addEventListener('keydown', event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    const other = tab === 'map' ? 'list' : 'map';
    showTab(other);
    document.querySelector<HTMLButtonElement>(`#tab-${other}`)!.focus();
  });
}

function resizeMap() {
  if (!mapElement.clientWidth) return;
  map.invalidateSize({ pan: false });
  if (overview) fitAll(false);
}

showAll.addEventListener('click', () => fitAll(true));
// Once the visitor moves the map, keep their view and offer the way back.
map.on('dragstart boxzoomend autopanstart', leaveOverview);
mapElement.addEventListener('dblclick', leaveOverview);
mapElement.addEventListener('touchstart', event => { if (event.touches.length > 1) leaveOverview(); }, { passive: true });
mapElement.addEventListener('keydown', event => { if (/^(Arrow|[-+=_]$)/.test(event.key)) leaveOverview(); });
document.querySelector('.leaflet-control-zoom')!.addEventListener('click', leaveOverview);
mapElement.addEventListener('wheel', leaveOverview, { passive: true });
function leaveOverview() {
  overview = false;
  showAll.hidden = false;
}

function renderAirportIndex() {
  const records=airportSummary(activeYear);
  const count=flights.filter(f=>!f.canceled&&(!activeYear||Number(f.date.slice(0,4))===activeYear)).length;
  const canceled=flights.filter(f=>f.canceled&&(!activeYear||Number(f.date.slice(0,4))===activeYear)).length;
  document.querySelector('#summary')!.textContent=`${activeYear||'2016–2026'} · ${plural(count,'перелёт','перелёта','перелётов')} · ${plural(records.length,'аэропорт','аэропорта','аэропортов')}${canceled?' · отменён: '+canceled:''}`;
  const sourcePlaces=places.filter(p=>p.id!=='grodno'&&placeYearMatches(p,activeYear));
  const showPlaces=sourcePlaces.length>0;
  document.querySelector<HTMLElement>('#countries')!.hidden=!showPlaces;
  document.querySelector<HTMLElement>('#places-caption')!.hidden=!showPlaces;
  renderActivity();
  document.querySelector('#places-caption')!.textContent=`Места по фото, истории и личным постам · ${activeYear||'все годы'} · ${plural(new Set(sourcePlaces.map(p=>p.iso)).size,'страна или территория','страны и территории','стран и территорий')} · ${plural(sourcePlaces.length,'место','места','мест')}`;
  document.querySelector<HTMLSelectElement>('#list-year-filter')!.value=String(activeYear);
  const index=document.querySelector<HTMLElement>('#airport-index')!;
  index.replaceChildren(el('h2','','Аэропорты из Flighty'),el('p','airport-explainer','По первому появлению в журнале. Это точки прилёта и вылета; выход в город и наземный маршрут требуют других подтверждений.'));
  if(!records.length) index.append(el('p','airport-explainer','Перелётов без отметки об отмене за этот год в экспорте нет.'));
  const rows=el('ul','airport-rows');
  for(const {airport:a,dates,arrivals,departures,missingArrivalDates} of records) {
    const row=el('li','');const button=el('button','airport-row');button.type='button';
    const title=el('span','airport-row-title');title.append(el('strong','',a.city),el('span','airport-row-code',a.code==='NQZ'?'NQZ / TSE':a.code));
    const date=shortDate(dates[0])+(dates.length>1?' — '+shortDate(dates.at(-1)!):'');
    button.append(title,el('span','airport-row-country',a.country+' · '+a.name),el('span','airport-row-dates',date),el('span','airport-row-count',`Прилётов: ${arrivals} · вылетов: ${departures}${missingArrivalDates?" · дата прилёта не уточнена: "+missingArrivalDates:""}`));
    button.addEventListener('click',()=>{activeMonth=0;activeRegion='all';journey!.reset();showTab('map');applyRouteFilters();journey!.openAirport(a.code);});
    row.append(button);rows.append(row);
  }
  index.append(rows);
}
document.querySelector('#list-year-filter')!.addEventListener('change',e=>{activeYear=Number((e.target as HTMLSelectElement).value);activeMonth=0;activeRegion='all';journey!.reset();applyRouteFilters();});

function applyRouteFilters() {
  if(!journey) return;
  journey.update(activeMonth,activeRegion,activeYear);
  renderAirportIndex();renderCountries();
  visiblePlaces=places.filter(p=>placeMonthMatches(p,activeMonth,activeYear)&&(activeRegion==='all'||p.region===activeRegion)&&journey!.placeMatches(p));
  const ids=new Set(visiblePlaces.map(p=>p.id));
  for(const [id,copies] of markers) for(const marker of copies) {const p=places.find(p=>p.id===id)!;const tip=document.createElement('span');const title=document.createElement('strong');title.textContent=p.name;tip.append(title,placeDates(p));marker.setTooltipContent(tip);if(ids.has(id)){if(!nearMarkers.has(marker))nearMarkers.add(marker);}else if(nearMarkers.has(marker))nearMarkers.remove(marker);}
  fitAll(false);
}
journey=initJourney(map,setInstantly,leaveOverview,()=>{if(overview)fitAll(false);},p=>openCard(p),reset=>{
  activeYear=Number(document.querySelector<HTMLSelectElement>('#year-filter')!.value);
  if(reset){activeMonth=0;activeRegion='all';}
  else {activeMonth=Number(document.querySelector<HTMLSelectElement>('#month-filter')!.value);activeRegion=document.querySelector<HTMLSelectElement>('#region-filter')!.value as Region|'all';}
  applyRouteFilters();
});
applyRouteFilters();
const showHash = () => showTab(location.hash === '#list' ? 'list' : 'map');
showHash();
window.addEventListener('hashchange', showHash);
new ResizeObserver(resizeMap).observe(mapElement);
