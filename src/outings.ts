import { places, type Place } from './data';
import { airports, flights, flightArrivalDate, flightDestination, groundLegs, inWindow, stopDates, trips, type Coordinates, type Flight, type GroundLeg, type StopDate } from './journey';

/** One trip as the map shows it after a point is pressed: its flights, stops and links, and nothing else. */
export interface Outing { id: string; name: string; from: string; to: string; /** The exact days are not known. */ approximate: boolean; places: Place[]; flights: Flight[]; legs: GroundLeg[]; steps: Step[] }
/** A stop without a day has an empty `date`; `loose` means that only the dates around it are known. */
export type Step = { kind: 'flight'; date: string; flight: Flight } | { kind: 'stop'; date: string; to: string; place: Place; loose: boolean; time?: string };
interface Draft { id: string; name: string; from: string; to: string; places: Place[]; curated: boolean }

const homeCity = 'spb';
const homeAirports = new Set(['LED', 'KUF']);
/** A flight to or from a city of departure does not belong to a visit somewhere near that city. */
const isBase = (code: string, date: string) => code === 'LED' || code === 'TLL' || (code === 'BEG' && date > '2026-08-20' && date < '2026-12-30');
const placeById = new Map(places.map(place => [place.id, place]));
const flown = flights.filter(flight => !flight.canceled);
const origin = (flight: Flight) => airports[flight.from].coords;
const target = (flight: Flight) => airports[flightDestination(flight)].coords;
const lastDay = (stop: StopDate) => stop.to || stop.from;
const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 864e5;

function distance([lng1, lat1]: Coordinates, [lng2, lat2]: Coordinates) {
  const rad = Math.PI / 180;
  const h = Math.sin((lat2 - lat1) * rad / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin((lng2 - lng1) * rad / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
const near = (a: Coordinates, b: Coordinates, km = 150) => distance(a, b) <= km;

/** Trips described by hand. One that lies inside another adds nothing to it. */
const curated: Draft[] = trips.filter((trip, index) => trip.places.length && !trips.some((other, at) =>
  other !== trip && other.from <= trip.from && other.to >= trip.to && trip.places.every(id => other.places.includes(id))
  && (at > index || other.from < trip.from || other.to > trip.to || other.places.length > trip.places.length)))
  .map(trip => ({ ...trip, places: trip.places.map(id => placeById.get(id)!), curated: true }));

/** Visits outside those trips, put together when they are close in time and space. */
function remaining(): Draft[] {
  const drafts: Draft[] = [];
  const loose = Object.entries(stopDates).flatMap(([id, stops]) => stops
    .filter(stop => !stop.uncertain && placeById.has(id) && !curated.some(trip => trip.places.some(place => place.id === id) && inWindow(stop.from, lastDay(stop), trip.from, trip.to)))
    .map(stop => ({ place: placeById.get(id)!, stop }))).sort((a, b) => a.stop.from.localeCompare(b.stop.from));
  for (const { place, stop } of loose) {
    const draft = stop.precision === 'window' || place.id === homeCity ? undefined : drafts.find(item => item.curated === false
      && item.places.every(other => other.id !== homeCity && distance(other.coords, place.coords) <= 400)
      && daysBetween(item.to, stop.from) <= (item.places.includes(place) ? 3 : 1));
    if (!draft) drafts.push({ id: `visit-${place.id}-${stop.from}`, name: '', from: stop.from, to: lastDay(stop), places: [place], curated: false });
    else {
      if (!draft.places.includes(place)) draft.places.push(place);
      if (lastDay(stop) > draft.to) draft.to = lastDay(stop);
    }
  }
  for (const draft of drafts) draft.name = draft.places.slice(0, 3).map(place => place.name).join(', ') + (draft.places.length > 3 ? ' и другие места' : '');
  return drafts;
}

/** Flights of the dates of the trip, the ones that brought there and back, and their connections. */
function flightsOf(draft: Draft, taken: Set<Flight>): Flight[] {
  if (!draft.curated && (draft.places[0].id === homeCity || daysBetween(draft.from, draft.to) > 20)) return [];
  const isNear = (coords: Coordinates) => draft.places.some(place => near(place.coords, coords, 250));
  const away = draft.places.filter(place => place.id !== homeCity);
  const own = flown.filter(flight => flight.date >= draft.from && flight.date <= draft.to
    // Trips between the two home cities do not belong to a trip elsewhere in the same dates.
    && !(homeAirports.has(flight.from) && homeAirports.has(flightDestination(flight)) && !away.some(place => near(place.coords, origin(flight)) || near(place.coords, target(flight)))));
  const elsewhere = (flight: Flight) => taken.has(flight) || curated.some(trip => trip.id !== draft.id && flight.date >= trip.from && flight.date <= trip.to);
  const before = flown.filter(flight => flight.date < draft.from).reverse();
  for (const flight of before) {
    const next = own[0];
    if (next && homeAirports.has(next.from)) break;
    const connects = next && near(target(flight), origin(next)) && daysBetween(flightArrivalDate(flight), next.date) <= 1 && !elsewhere(flight);
    const brings = flight === before[0] && isNear(target(flight)) && !isBase(flightDestination(flight), flight.date) && daysBetween(flightArrivalDate(flight), draft.from) <= 5;
    if (!connects && !brings) break;
    own.unshift(flight);
  }
  const after = flown.filter(flight => flight.date > draft.to);
  for (const flight of after) {
    const last = own.at(-1);
    if (last && last.date >= draft.from && homeAirports.has(flightDestination(last))) break;
    const connects = last && near(target(last), origin(flight)) && daysBetween(flightArrivalDate(last), flight.date) <= 1 && !elsewhere(flight);
    const takes = flight === after[0] && isNear(origin(flight)) && !isBase(flight.from, flight.date) && daysBetween(draft.to, flight.date) <= 5;
    if (!connects && !takes) break;
    own.push(flight);
  }
  // Some flights are recorded twice.
  return own.filter((flight, index) => own.findIndex(other => other.date === flight.date && other.from === flight.from && other.to === flight.to) === index);
}

/** Flights and stops in order. Within one day the next step is the one that starts closest to the previous. */
function stepsOf(draft: Draft, own: Flight[], known: GroundLeg[]): Step[] {
  const stops = draft.places.flatMap((place): Extract<Step, { kind: 'stop' }>[] => {
    const dated = (stopDates[place.id] || []).filter(stop => !stop.uncertain && inWindow(stop.from, lastDay(stop), draft.from, draft.to));
    return dated.length ? dated.map(stop => ({
      kind: 'stop', place, loose: stop.precision === 'window', time: stop.order || stop.label.match(/\b(\d{1,2}:\d{2})\b/)?.[1].padStart(5, '0'),
      date: stop.from < draft.from ? draft.from : stop.from, to: lastDay(stop) > draft.to ? draft.to : lastDay(stop),
    })) : [{ kind: 'stop', place, date: '', to: '', loose: true }];
  });
  const time = (step: Step) => step.kind === 'stop' ? step.time : undefined;
  const steps: Step[] = [];
  let at: Coordinates | undefined;
  const all: Step[] = [...own.map(flight => ({ kind: 'flight' as const, date: flight.date, flight })), ...stops.filter(stop => stop.date)];
  for (const date of [...new Set(all.map(step => step.date))].sort()) {
    const today = all.filter(step => step.date === date);
    const air = today.filter(step => step.kind === 'flight');
    const timed = today.filter(step => time(step)).sort((a, b) => time(a)!.localeCompare(time(b)!));
    const free = today.filter(step => step.kind === 'stop' && !time(step));
    // A recorded link of this day says which of its two stops was first.
    const waits = (step: Step) => step.kind === 'stop' && known.some(leg => leg.date === date && leg.to === step.place.id
      && [...timed, ...free].some(other => other !== step && other.kind === 'stop' && other.place.id === leg.from));
    // On the first day a stop near the airport, seen before the departure, comes before the flight.
    const seenBefore = (flight: Flight) => timed[0]?.kind === 'stop' && near(timed[0].place.coords, origin(flight)) && time(timed[0])! < flight.scheduledDeparture.slice(11, 16);
    while (air.length || timed.length || free.length) {
      const cost = (step: Step) => step.kind === 'flight' ? (at ? distance(at, origin(step.flight)) + 150 : seenBefore(step.flight) ? 2 : 0) : (waits(step) ? 1e5 : 0) + (at ? distance(at, step.place.coords) : 1);
      const next = [air[0], timed[0], ...free].filter(Boolean).reduce((best, step) => cost(step) < cost(best) ? step : best);
      const queue = [air, timed, free].find(list => list.includes(next))!;
      queue.splice(queue.indexOf(next), 1);
      const last = steps.at(-1);
      if (next.kind === 'stop' && last?.kind === 'stop' && last.place === next.place) {
        if (next.to > last.to) last.to = next.to;
        last.loose &&= next.loose;
      } else steps.push(next);
      at = next.kind === 'flight' ? target(next.flight) : next.place.coords;
    }
  }
  return [...steps, ...stops.filter(stop => !stop.date)];
}

/** Links known from the sources. */
function knownLegs(draft: Draft, own: Flight[]): GroundLeg[] {
  const ids = new Set(draft.places.map(place => place.id));
  const from = own[0] && own[0].date < draft.from ? own[0].date : draft.from;
  const to = own.length && own.at(-1)!.date > draft.to ? own.at(-1)!.date : draft.to;
  return groundLegs.filter(leg => leg.date >= from && (leg.endDate || leg.date) <= to && [leg.from, leg.to].every(id => id.startsWith('airport:') || ids.has(id)));
}

/** Links between neighbouring stops that have no recorded link, where the dates give the order. */
function orderedLegs(draft: Draft, known: GroundLeg[], steps: Step[]): GroundLeg[] {
  const group = new Map<string, string>();
  const root = (id: string): string => group.has(id) ? root(group.get(id)!) : id;
  for (const leg of known) if (root(leg.from) !== root(leg.to)) group.set(root(leg.from), root(leg.to));
  const added: GroundLeg[] = [];
  let previous: Extract<Step, { kind: 'stop' }> | undefined;
  let flewSince = false;
  for (const step of steps) {
    if (step.kind === 'flight') { flewSince = true; continue; }
    if (!step.date || step.loose) continue;
    const a = previous?.place, b = step.place;
    const length = a ? distance(a.coords, b.coords) : 0;
    if (a && a !== b && root(a.id) !== root(b.id) && length <= (flewSince ? 150 : 1200)
      && !added.some(leg => [leg.from, leg.to].includes(a.id) && [leg.from, leg.to].includes(b.id))) {
      added.push({ id: `${draft.id}:${a.id}-${b.id}`, from: a.id, to: b.id, date: previous!.date, endDate: step.date === previous!.date ? undefined : step.date, source: 'photo', mode: 'Порядок по датам', note: 'Остановки соединены по датам. Дорога, транспорт и порядок внутри одного дня не установлены.' });
    }
    previous = step;
    flewSince = false;
  }
  return added;
}

const taken = new Set<Flight>();
export const outings: Outing[] = [...curated, ...remaining()].map(draft => {
  const own = flightsOf(draft, taken);
  if (draft.curated) own.forEach(flight => taken.add(flight));
  const known = knownLegs(draft, own);
  const steps = stepsOf(draft, own, known);
  const dated = steps.filter(step => step.kind === 'stop' && step.date);
  return {
    id: draft.id, name: draft.name, places: draft.places, flights: own, steps, legs: [...known, ...orderedLegs(draft, known, steps)],
    from: [draft.from, ...own.map(flight => flight.date)].sort()[0],
    to: [draft.to, ...own.map(flightArrivalDate)].sort().at(-1)!,
    approximate: !own.length && dated.length > 0 && dated.every(step => step.kind === 'stop' && step.loose),
  };
}).sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));

/** Trips that include the place, latest first. */
export function outingsOf(place: Place, year = 0) {
  const all = outings.filter(outing => outing.places.includes(place)).reverse();
  const scoped = year ? all.filter(outing => inWindow(outing.from, outing.to, `${year}-01-01`, `${year}-12-31`)) : all;
  return scoped.length ? scoped : all;
}

const rangeFormat = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
/** «12–13 июня 2026» */
export function dateRange(from: string, to = from) {
  return rangeFormat.formatRange(new Date(`${from}T12:00:00Z`), new Date(`${to}T12:00:00Z`)).replace(/\s*г\./g, '');
}
