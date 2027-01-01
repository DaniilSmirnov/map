import './activity.css';
import { months, monthsGenitive, shortMonths, type Place } from './data';
import { firstVisitDay, placeMonthMatches } from './journey';

const DAY = 86_400_000;
const WEEKDAYS = ['Пн', '', 'Ср', '', 'Пт', '', ''];
/** The week of 1 July opens the second half, so a phone can show the halves one under the other. */
const HALF = 26;

const level = (count: number) => count >= 5 ? 4 : count >= 3 ? 3 : count;
const placesWord = (count: number) => {
  const last = count % 10, lastTwo = count % 100;
  return last === 1 && lastTwo !== 11 ? 'место' : last >= 2 && last <= 4 && !(lastTwo >= 12 && lastTwo <= 14) ? 'места' : 'мест';
};
const counted = (count: number) => `${count}\u00a0${placesWord(count)}`;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

/** A GitHub-like year: one action is one place, on the day of its first visit. */
export function activityCalendar(places: Place[], openPlace: (place: Place) => void, YEAR=2026) {
  const byDay = new Map<string, Place[]>();
  const undated: Place[] = [];
  for (const place of places) {
    const day = firstVisitDay(place,YEAR);
    if (day) byDay.set(day, [...(byDay.get(day) ?? []), place]);
    else undated.push(place);
  }
  const firstMonth=(place:Place)=>Array.from({length:12},(_,i)=>i+1).find(m=>placeMonthMatches(place,m,YEAR))||1;
  undated.sort((a, b) => firstMonth(a) - firstMonth(b));

  const root = el('section', 'activity');
  const title = el('h2', '', `${counted(places.length)} за ${YEAR} год`);
  title.id = 'activity-title';
  root.setAttribute('aria-labelledby', title.id);
  const halves = el('div', 'activity-halves');
  halves.setAttribute('role', 'group');
  halves.setAttribute('aria-label', 'Дни, когда появлялись новые места');
  const details = el('div', 'activity-details');
  details.setAttribute('aria-live', 'polite');
  details.hidden = true;
  const tip = el('div', 'activity-tip');
  tip.setAttribute('aria-hidden', 'true');
  tip.hidden = true;

  /* Weeks start on Monday. */
  const start = Date.UTC(YEAR, 0, 1);
  const offset = (new Date(start).getUTCDay() + 6) % 7;
  const total = (Date.UTC(YEAR + 1, 0, 1) - start) / DAY;
  const grids = [el('div', 'activity-half'), el('div', 'activity-half')];
  // On a wide screen the second half has no column for weekday names.
  const narrow = window.matchMedia('(max-width: 720px)');
  const placed: { cell: HTMLElement; week: number }[] = [];
  const put = (cell: HTMLElement, week: number, row: number) => {
    cell.style.gridRow = String(row);
    grids[week < HALF ? 0 : 1].append(cell);
    placed.push({ cell, week });
  };
  const setColumns = () => {
    for (const { cell, week } of placed) cell.style.gridColumnStart = String(week < HALF ? week + 2 : week - HALF + (narrow.matches ? 2 : 1));
  };
  for (const grid of grids) WEEKDAYS.forEach((name, i) => {
    if (!name) return;
    const label = el('span', 'activity-weekday', name);
    label.style.gridArea = `${i + 2} / 1`;
    label.setAttribute('aria-hidden', 'true');
    grid.append(label);
  });

  const days: HTMLButtonElement[] = [];
  const found = new Map<HTMLElement, { heading: string; places: Place[] }>();
  for (let i = 0; i < total; i++) {
    const date = new Date(start + i * DAY);
    const week = Math.floor((i + offset) / 7);
    const month = date.getUTCMonth();
    if (date.getUTCDate() === 1) {
      const label = el('span', 'activity-month', shortMonths[month]);
      label.setAttribute('aria-hidden', 'true');
      label.style.gridColumnEnd = 'span 3';
      put(label, week, 1);
    }
    const list = byDay.get(date.toISOString().slice(0, 10));
    const cell = el(list ? 'button' : 'span', 'activity-day');
    if (list && cell instanceof HTMLButtonElement) {
      const heading = `${date.getUTCDate()} ${monthsGenitive[month]}, ${counted(list.length)}`;
      cell.type = 'button';
      cell.dataset.level = String(level(list.length));
      cell.setAttribute('aria-label', `${heading}: ${list.map(p => p.name).join(', ')}`);
      cell.setAttribute('aria-pressed', 'false');
      cell.tabIndex = days.length ? -1 : 0;
      found.set(cell, { heading, places: list });
      days.push(cell);
    }
    put(cell, week, (i + offset) % 7 + 2);
  }
  setColumns();
  narrow.addEventListener('change', setColumns);
  halves.append(...grids);

  const footer = el('div', 'activity-footer');
  const legend = el('div', 'activity-legend');
  legend.setAttribute('role', 'img');
  legend.setAttribute('aria-label', 'Чем насыщеннее цвет, тем больше мест за день: 1, 2, 3–4, от 5');
  legend.append(el('span', '', 'Меньше'));
  for (let i = 0; i <= 4; i++) {
    const key = el('i', 'activity-key');
    key.dataset.level = String(i);
    key.title = ['Нет новых мест', '1 место', '2 места', '3–4 места', 'От 5 мест'][i];
    legend.append(key);
  }
  legend.append(el('span', '', 'Больше'));
  const undatedButton = el('button', 'activity-undated', `Ещё ${counted(undated.length)} без точного дня`);
  undatedButton.type = 'button';
  undatedButton.setAttribute('aria-pressed', 'false');
  found.set(undatedButton, { heading: 'Точный день не установлен', places: undated });
  if (undated.length) footer.append(undatedButton);
  footer.append(legend);

  let selected: HTMLElement | null = null;
  function select(button: HTMLElement) {
    selected?.setAttribute('aria-pressed', 'false');
    selected = selected === button ? null : button;
    tip.hidden = true;
    details.hidden = !selected;
    if (!selected) return;
    selected.setAttribute('aria-pressed', 'true');
    const { heading, places: list } = found.get(selected)!;
    const rows = el('ul');
    for (const place of list) {
      const row = el('li');
      const open = el('button', '', place.name);
      open.type = 'button';
      open.title = 'Показать на карте';
      if (button === undatedButton) open.append(el('span', '', ` ${months[firstMonth(place) - 1].toLowerCase()}`));
      open.addEventListener('click', () => openPlace(place));
      row.append(open);
      rows.append(row);
    }
    details.replaceChildren(el('h3', '', heading), rows);
  }
  undatedButton.addEventListener('click', () => select(undatedButton));

  // Cells are small for a finger, so a tap picks the closest day with places.
  halves.addEventListener('click', event => {
    let target = days.find(day => day === event.target);
    if (!target) {
      let closest = 18;
      for (const day of days) {
        const box = day.getBoundingClientRect();
        const distance = Math.hypot(box.x + box.width / 2 - event.clientX, box.y + box.height / 2 - event.clientY);
        if (distance < closest) { closest = distance; target = day; }
      }
    }
    if (target) { moveFocus(target, false); select(target); }
  });
  function moveFocus(day: HTMLButtonElement, focus = true) {
    for (const other of days) other.tabIndex = other === day ? 0 : -1;
    if (focus) day.focus();
  }
  halves.addEventListener('keydown', event => {
    const index = days.indexOf(event.target as HTMLButtonElement);
    const next = { ArrowRight: index + 1, ArrowDown: index + 1, ArrowLeft: index - 1, ArrowUp: index - 1, Home: 0, End: days.length - 1 }[event.key];
    if (index < 0 || next === undefined) return;
    event.preventDefault();
    if (days[next]) moveFocus(days[next]);
  });

  function showTip(day: HTMLButtonElement) {
    const { heading, places: list } = found.get(day)!;
    tip.replaceChildren(el('strong', '', heading), list.map(p => p.name).join(', '));
    tip.hidden = false;
    const box = day.getBoundingClientRect(), area = root.getBoundingClientRect();
    const left = box.x + box.width / 2 - area.x - tip.offsetWidth / 2;
    tip.style.left = `${Math.max(0, Math.min(left, area.width - tip.offsetWidth))}px`;
    tip.style.top = `${box.y - area.y - tip.offsetHeight - 8}px`;
  }
  for (const day of days) {
    day.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse') showTip(day); });
    day.addEventListener('pointerleave', () => { tip.hidden = true; });
    day.addEventListener('focus', () => { if (day.matches(':focus-visible')) showTip(day); });
    day.addEventListener('blur', () => { tip.hidden = true; });
  }

  root.append(title, halves, footer, details, tip);
  return Object.assign(root, {dispose: () => narrow.removeEventListener('change', setColumns)});
}
