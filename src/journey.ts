import historyData from './history.json';
import airportData from './airports.json';
import flightData from './flights.json';
import coverageData from './source-coverage.json';
import { places, knownDays, type Place, type Region } from './data';

export type Coordinates = [number, number]; // longitude, latitude
export interface Airport { code: string; canonicalCode: string; countryIso: string; name: string; city: string; country: string; region: Region; coords: Coordinates; transferOnly: boolean }
export interface Flight { id: string; date: string; from: string; to: string; divertedTo?: string; flight: string; canceled: boolean; scheduledDeparture: string; scheduledArrival: string }
export const airports: Record<string, Airport> = Object.fromEntries(Object.entries(airportData).map(([code,a])=>[code,{...a,region:a.region as Region,coords:[a.coords[0],a.coords[1]] as Coordinates}]));
export const flights = flightData as Flight[];
export function flightDestination(f: Flight) {return f.divertedTo||f.to;}
export function flightArrivalDate(f: Flight) {return !f.divertedTo&&f.scheduledArrival?f.scheduledArrival.slice(0,10):f.date;}
export const sourceCoverage=coverageData;
/** Years that already have flights or places, the latest first. */
export const recordedYears=[...new Set([...flights.map(f=>Number(f.date.slice(0,4))),...places.flatMap(p=>p.years||[])])].sort((a,b)=>b-a);
export const recordedSpan=`${recordedYears.at(-1)}–${recordedYears[0]}`;
/** Years of the filters: the current one is there before its first trip, and never earlier than 2027. */
export const availableYears=[...new Set([Math.max(2027,new Date().getFullYear()),...recordedYears])].sort((a,b)=>b-a);
export function flightYearMatches(f: Flight,year: number) {return !year||Number(f.date.slice(0,4))===year;}
export function placeYearMatches(p: {years?: number[]},year: number) {return !year||(p.years||[2026]).includes(year);}
export function airportSummary(year=0) {
  const result=new Map<string,{airport:Airport;dates:string[];arrivals:number;departures:number;missingArrivalDates:number}>();
  for(const f of flights.filter(f=>!f.canceled&&flightYearMatches(f,year))) for(const kind of ['from','to'] as const) {
    const a=airports[airports[kind==='to'?flightDestination(f):f.from].canonicalCode],item=result.get(a.code)||{airport:a,dates:[],arrivals:0,departures:0,missingArrivalDates:0};
    const date=kind==='to'?flightArrivalDate(f):f.date;item.dates.push(date);if(kind==='from')item.departures++;else {item.arrivals++;if(!f.scheduledArrival||f.divertedTo)item.missingArrivalDates++;}result.set(a.code,item);
  }
  return [...result.values()].map(x=>({...x,dates:[...new Set(x.dates)].sort()})).sort((a,b)=>a.dates[0].localeCompare(b.dates[0]));
}
export const flightGaps=flights.filter(f=>!f.canceled).flatMap((f,i,list)=>{const next=list[i+1];return next&&airports[flightDestination(f)].canonicalCode!==airports[next.from].canonicalCode?[{from:flightDestination(f),to:next.from,after:flightArrivalDate(f),before:next.date}]:[];});
export interface StopDate { from: string; to?: string; label: string; source: string; uncertain?: boolean; precision?: string; note?:string; postIds?: number[]; /** Local time of day, only to put the stops of one day in order. */ order?: string }
// Flight windows are airport anchors; they do not imply an uninterrupted city stay.
export const stopDates: Record<string, StopDate[]> = {
  'north-cyprus': [{from:'2026-01-01',order:'14:34',label:'1 января · полуостров Карпас',source:'Фото + подтверждение владельца'}],
  sofia: [{from:'2026-01-03',label:'3 января · между рейсами',source:'Фото + Flighty'}],
  berlin: [{from:'2026-01-03',to:'2026-01-06',order:'11:23',label:'3–6 января · границы по перелётам',source:'Flighty; фото 4 января'}],
  bucharest: [{from:'2026-01-06',to:'2026-01-07',order:'20:23',label:'6–7 января · границы по перелётам',source:'Фото + Flighty'}],
  antalya: [{from:'2026-01-08',to:'2026-01-11',label:'8–11 января · границы по перелётам',source:'Flighty + подтверждение владельца'}],
  samarkand: [{from:'2026-02-21',to:'2026-02-23',label:'21–23 февраля · границы по перелётам',source:'Фото + Flighty'}],
  tashkent: [{from:'2026-02-01',to:'2026-02-28',label:'Февраль · требует перепроверки',source:'Предыдущее визуальное распознавание; в Flighty только Самарканд',uncertain:true},{from:'2026-07-11',to:'2026-07-12',label:'11–12 июля',source:'Фото + Flighty'}],
  valaam: [{from:'2026-02-25',label:'25 февраля',source:'Дата узнаваемого снимка'}],
  sortavala: [{from:'2026-02-25',label:'25 февраля',source:'Геометки фото и видео'}],
  istanbul: [{from:'2026-03-05',to:'2026-03-09',label:'5–9 марта · границы по перелётам',source:'Flighty; геометки 6–8 марта'}],
  minsk: [{from:'2026-04-04',label:'4 апреля, 11:40 · Красный костёл',source:'Повторно проверено в Фото'}],
  mir: [{from:'2026-04-04',label:'4 апреля, 13:05 · Мирский замок',source:'Повторно проверено в Фото'}],
  nesvizh: [{from:'2026-04-04',label:'4 апреля, 14:51 · дворец',source:'Повторно проверено в Фото'}],
  kosava: [{from:'2026-04-04',label:'4 апреля, 18:07 · дворец Пусловских',source:'Повторно проверено в Фото'}],
  bison: [{from:'2026-04-04',label:'4 апреля, 15:36 · скульптура зубра',source:'Повторно проверено в Фото + ваша карта поездки'}],
  trinity: [{from:'2026-04-04',label:'4 апреля, 16:00 · Троицкий костёл',source:'Повторно проверено в Фото + ваша карта поездки'}],
  grodno: [{from:'2026-04-03',to:'2026-04-04',label:'Апрель · город требует перепроверки',source:'Предыдущее визуальное распознавание',uncertain:true}],
  almaty: [{from:'2026-04-30',label:'30 апреля · прилёт утром',source:'Flighty + фото'},{from:'2026-05-02',order:'12:24',label:'2 мая · горы и вечер в центре',source:'Фото'},{from:'2026-05-09',order:'13:45',label:'9 мая · день перед вылетом из ALA',source:'Flighty + фото'}],
  karaganda: [{from:'2026-05-04',order:'06:29',label:'4 мая · приезд поездом',source:'Фото'},{from:'2026-05-05',order:'10:06',label:'5 мая · прогулка по городу',source:'Фото'},{from:'2026-05-08',order:'21:54',label:'8 мая · вылет в Алматы',source:'Flighty + фото'}],
  danang: [{from:'2026-05-10',to:'2026-05-14',label:'10–14 мая · границы по перелётам',source:'Фото + Flighty'}],
  hanoi: [{from:'2026-05-14',to:'2026-05-22',label:'14–22 мая · границы по перелётам',source:'Фото + Flighty; в этом окне также поездки за город'}],
  chengdu: [{from:'2026-05-22',to:'2026-05-24',label:'22–24 мая · границы по перелётам',source:'Фото + Flighty'}],
  kaliningrad: [{from:'2026-06-12',to:'2026-06-13',order:'17:37',label:'12–13 июня',source:'Фото + Flighty'}],
  sovetsk: [{from:'2026-06-13',order:'19:00',label:'13 июня',source:'Геометка фото'}],
  tokyo: [{from:'2026-06-21',to:'2026-06-23',label:'21–23 июня',source:'Flighty + фото'}],
  osaka: [{from:'2026-06-23',label:'23 июня',source:'Геометки фото'}],
  nara: [{from:'2026-06-24',label:'24 июня',source:'Геометка фото'}],
  kyoto: [{from:'2026-06-25',label:'25 июня',source:'Геометки фото'}],
  oahu: [{from:'2026-06-26',to:'2026-06-29',label:'26–29 июня · границы по перелётам',source:'Flighty + фото; июль исключён'}],
  la: [{from:'2026-06-29',to:'2026-07-05',label:'Калифорния 29 июня – 5 июля',source:'Фото + BUR/LAX; включает наземные поездки за пределы города'}],
  yosemite: [{from:'2026-07-03',label:'3 июля',source:'Геометки фото'}],
  miami: [{from:'2026-07-06',to:'2026-07-07',label:'6–7 июля',source:'Фото + Flighty'}],
  nyc: [{from:'2026-07-07',to:'2026-07-10',label:'7–10 июля',source:'Фото + Flighty'}],
  belgrade: [{from:'2026-08-09',to:'2026-08-14',label:'9–14 августа',source:'Flighty + фото каждого дня; 13 августа Земун'},{from:'2026-10-03',to:'2026-12-06',label:'Октябрь–декабрь · повторные записи с выездами',source:'История местоположений; фото 10 октября'},{from:'2026-12-30',to:'2026-12-31',label:'30–31 декабря · возвращение',source:'Flighty + история местоположений'}],
  tirana: [{from:'2026-08-15',to:'2026-08-16',label:'15–16 августа',source:'Flighty + геометки фото'}],
  vsevolozhsk: [{from:'2026-08-17',label:'17 августа',source:'Геометки фото'}],
  tivat: [{from:'2026-09-25',to:'2026-09-27',label:'25–27 сентября · границы по перелётам',source:'Фото + Flighty'}],
  novisad: [{from:'2026-10-17',label:'17 октября · дневная поездка',source:'История: остановка в центре 11:31–15:53'}],
  subotica: [{from:'2026-11-04',label:'4 ноября · дневная поездка',source:'История: центр 13:19–15:29 + фото'}],
  nis: [{from:'2026-11-07',to:'2026-11-08',label:'7–8 ноября',source:'Flighty + история + фото'}],
  skopje: [{from:'2026-11-20',to:'2026-11-21',label:'20–21 ноября',source:'Flighty + история + фото'}],
  capetown: [{from:'2026-12-07',to:'2026-12-30',label:'7–30 декабря · поездка в ЮАР с выездами',source:'Flighty + история + фото'}],
  bettysbay: [{from:'2026-12-14',label:'14 декабря, 12:49–13:37 · район Stony Point',source:'Остановка в истории местоположений'}],
  hermanus: [{from:'2026-12-14',order:'14:47',label:'14 декабря, 14:51–15:49',source:'История местоположений + геометки фото'}],
  agulhas: [{from:'2026-12-14',to:'2026-12-15',label:'14–15 декабря',source:'История местоположений + геометки фото'}],
  bredasdorp: [{from:'2026-12-15',order:'11:54',label:'15 декабря · по дороге',source:'Геометки фото'}],
  swellendam: [{from:'2026-12-15',order:'12:45',label:'15 декабря · по дороге',source:'Геометки фото'},{from:'2026-12-20',order:'18:28',to:'2026-12-21',label:'20–21 декабря',source:'История местоположений + фото'}],
  riversdale: [{from:'2026-12-15',order:'13:40',label:'15 декабря · по дороге',source:'Геометки фото'}],
  mosselbay: [{from:'2026-12-15',label:'15 декабря, 14:46',source:'История + геометки фото'}],
  wilderness: [{from:'2026-12-15',order:'16:54',label:'15 декабря',source:'Геометки видео'}],
  knysna: [{from:'2026-12-15',to:'2026-12-17',label:'15–17 декабря · записи истории',source:'История + фото; прочие фото датированы до 20 декабря'}],
  thecrags: [{from:'2026-12-17',label:'17 декабря, 14:05–16:30 · парки The Crags',source:'История + фото парков животных'}],
  plettenberg: [{from:'2026-12-17',to:'2026-12-20',label:'17–20 декабря · район Плеттенберг-Бей',source:'История + фото; адрес проживания не отображается'}],
  keurboom: [{from:'2026-12-19',order:'11:11',label:'19 декабря · Arch Rock',source:'Геометки фото'}],
  oudtshoorn: [{from:'2026-12-20',label:'20 декабря, 13:28',source:'История + геометки фото'}],
  ladismith: [{from:'2026-12-20',order:'16:22',label:'20 декабря · по дороге',source:'Геометки фото'}],
  barrydale: [{from:'2026-12-20',to:'2026-12-21',label:'Обратная дорога · день требует уточнения',source:'Фото; история не даёт отдельной остановки',uncertain:true}],
  simonstown: [{from:'2026-12-12',label:'12 декабря, 15:13–16:30 · район Боулдерс',source:'История + геометки фото'}],
  capepoint: [{from:'2026-12-22',order:'14:24',label:'22 декабря · по геометкам фото',source:'Фото; отдельной точки мыса в истории нет'}],
  muizenberg: [{from:'2026-12-22',label:'22 декабря · точка истории у Мёйзенберга',source:'История + узнаваемые фото'}],
};
/** These have a stop date for the route, but the source does not say on which day the place itself was seen. */
const dayUnknown=new Set<string>();
/** First day of the first confirmed visit, or null when only the month is known. */
export function firstVisitDay(place: Place, year=2026): string|null {
  if(!placeYearMatches(place,year)||(year===2026&&dayUnknown.has(place.id))) return null;
  const stop=(stopDates[place.id]||[]).find(d=>!d.uncertain&&d.precision!=='window'&&d.from.startsWith(String(year)));
  if(stop) return stop.from;
  const day=year===2026?knownDays[place.id]?.[0]:null;
  return day?`2026-${String(day[0]).padStart(2,'0')}-${String(day[1]).padStart(2,'0')}`:null;
}

// Creating a formatter is slow, and the map asks for the same dates thousands of times.
const shortDateFormat=new Intl.DateTimeFormat('ru',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
const shortDates=new Map<string,string>();
export function shortDate(date: string) {
  const day=date.slice(0,10);
  let text=shortDates.get(day);
  if(text===undefined) shortDates.set(day,text=shortDateFormat.format(new Date(day+'T12:00:00Z')));
  return text;
}

for(const visit of historyData.visits) {
  const dates=stopDates[visit.place] ||= [];
  dates.push({from:visit.from,to:visit.to,source:visit.source,label:(visit.precision==='window'?'Окно поездки: ':'')+shortDate(visit.from)+(visit.to?' — '+shortDate(visit.to):''),precision:visit.precision,note:visit.note,postIds:visit.postIds,order:(visit as {order?:string}).order});
}
// The new photo pass resolved the day previously left open in Barrydale.
stopDates.barrydale=stopDates.barrydale.filter(d=>!d.uncertain);
for(const dates of Object.values(stopDates)) dates.sort((a,b)=>a.from.localeCompare(b.from));
export function stopYearMatches(d:StopDate,year:number) {return !year||inWindow(d.from,d.to||d.from,`${year}-01-01`,`${year}-12-31`);}
export function placeMonthMatches(p:{id:string;months:number[];baseMonths?:number[];years?:number[]},month:number,year=0) {
  if(!placeYearMatches(p,year)) return false;
  if(!month) return true;
  if(!year) return p.months.includes(month);
  return (year===2026&&(p.baseMonths||[]).includes(month))||(stopDates[p.id]||[]).some(d=>!d.uncertain&&stopYearMatches(d,year)&&monthMatches(d.from,d.to||d.from,month,year));
}

export interface GroundLeg { id: string; from: string; to: string; date: string; endDate?: string; source: 'history' | 'photo' | 'telegram'; precision?:string; mode: string; note: string }
const leg = (id: string, from: string, to: string, date: string, source: GroundLeg['source'], mode: string, note: string, endDate?: string): GroundLeg => ({id,from,to,date,endDate,source,mode,note});
const photoNote = 'Порядок опорных точек подтверждается датами фото. Возможны промежуточные остановки и возвращения; дорога и транспорт не установлены.';
const historyNote = 'Направление и день восстановлены по истории. Запись редкая: линия между точками не повторяет точную дорогу. Маркеры стоят в центрах городов.';
export const groundLegs: GroundLeg[] = [
  leg('by-1','minsk','mir','2026-04-04','photo','Наземный переезд',photoNote),
  leg('by-2','mir','nesvizh','2026-04-04','photo','Наземный переезд',photoNote),
  leg('by-3','nesvizh','bison','2026-04-04','photo','Наземный переезд',photoNote),
  leg('by-4','bison','trinity','2026-04-04','photo','Наземный переезд',photoNote),
  leg('by-5','trinity','kosava','2026-04-04','photo','Наземный переезд',photoNote),
  leg('jp-1','tokyo','osaka','2026-06-23','photo','Поезд синкансэн','Порядок и день видны по фото. Поезд определён по снимкам из вагона и со станции.'),
  leg('jp-2','osaka','nara','2026-06-24','photo','Наземный переезд','Порядок и день видны по фото. Транспорт и точная дорога не установлены.'),
  leg('jp-3','nara','osaka','2026-06-24','photo','Наземный переезд','Порядок и день видны по фото. Транспорт и точная дорога не установлены.'),
  leg('jp-4','osaka','kyoto','2026-06-25','photo','Поезд','Порядок и день видны по фото. Поезд определён по снимкам из вагона и со станции.'),
  leg('jp-5','kyoto','osaka','2026-06-25','photo','Наземный переезд','Порядок и день видны по фото. Транспорт и точная дорога не установлены.'),
  leg('jp-6','osaka','airport:KIX','2026-06-26','photo','Поезд','Порядок и день видны по фото. Поезд определён по снимкам из вагона и со станции.'),
  leg('us-1','airport:BUR','la','2026-06-29','photo','На машине','Порядок и день видны по фото из машины и с остановок. Точная дорога не установлена.'),
  leg('us-2','la','fresno','2026-07-02','photo','На машине','Порядок и день видны по фото из машины и с остановок. Точная дорога не установлена.'),
  leg('us-3','fresno','mariposa','2026-07-02','photo','На машине','Порядок и день видны по фото из машины и с остановок. Точная дорога не установлена.'),
  leg('us-4','mariposa','yosemite','2026-07-02','photo','На машине','Порядок и день видны по фото из машины и с остановок. Точная дорога не установлена.'),
  leg('us-5','yosemite','la','2026-07-03','photo','На машине','Порядок и день видны по фото из машины и с остановок. Точная дорога не установлена.'),
  leg('us-6','la','airport:LAX','2026-07-05','photo','Наземный переезд','Порядок и день видны по фото. Транспорт и точная дорога не установлены.'),
  leg('ns-1','belgrade','novisad','2026-10-17','history','Поезд · оценка истории',historyNote),
  leg('ns-2','novisad','belgrade','2026-10-17','history','Наземный переезд',historyNote),
  leg('su-1','belgrade','subotica','2026-11-04','history','Поезд · оценка истории',historyNote),
  leg('su-2','subotica','belgrade','2026-11-04','history','Поезд · оценка истории',historyNote),
  leg('sa-12-1','capetown','simonstown','2026-12-12','history','Автомобиль · оценка истории',historyNote),
  leg('sa-12-2','simonstown','capetown','2026-12-12','history','Автомобиль · оценка истории',historyNote),
  leg('sa-14-1','capetown','bettysbay','2026-12-14','history','Автомобиль · оценка истории',historyNote),
  leg('sa-14-2','bettysbay','hermanus','2026-12-14','history','Автомобиль · оценка истории',historyNote),
  leg('sa-14-3','hermanus','agulhas','2026-12-14','history','Автомобиль · оценка истории',historyNote),
  leg('sa-15-1','agulhas','mosselbay','2026-12-15','history','Автомобиль · оценка истории','История: выезд из района Агульяса утром, Моссел-Бей в 14:46. Бредасдорп, Свеллендам и Риверсдейл видны в фото этого дня, но время отдельных проездов ещё не уточнено.'),
  leg('sa-15-2','mosselbay','knysna','2026-12-15','history','Автомобиль · оценка истории','История: Моссел-Бей 14:46 → район Найсны 18:39. Уилдернесс есть на видео этого дня. Линия соединяет опорные точки и не повторяет дорогу.'),
  leg('sa-17','knysna','thecrags','2026-12-17','history','Автомобиль · оценка истории','История: Найсна 10:43 → парки The Crags 14:05–16:30. На фото этой поездки — парки животных.'),
  leg('sa-17-return','thecrags','plettenberg','2026-12-17','history','Автомобиль · оценка истории','После парков история показывает возвращение в район Плеттенберг-Бей. Адрес проживания заменён центром города.'),
  leg('sa-20-1','plettenberg','oudtshoorn','2026-12-20','history','Автомобиль · оценка истории',historyNote),
  leg('sa-20-2','oudtshoorn','swellendam','2026-12-20','history','Автомобиль · оценка истории','История подтверждает Оудсхорн 13:28 → Свеллендам 18:34. Ладисмит виден на фото этого дня; детальный ход дороги не записан.'),
  leg('sa-21-1','swellendam','montagu-za','2026-12-21','photo','Автомобиль · фото','Свеллендам → ущелье Когмансклоф 10:38 → Монтегю 11:15 по снимкам. Точная дорога не восстановлена.'),
  leg('sa-21','montagu-za','capetown','2026-12-21','history','Автомобиль · оценка истории','Возвращение в Кейптаун 21 декабря. Есть промежуточная точка к югу от Монтагу; точная дорога между редкими точками неизвестна.'),
];

export interface Trip { id: string; name: string; from: string; to: string; places: string[] }
const trip = (id: string, name: string, from: string, to: string, ids: string[]): Trip => ({id,name,from,to,places:ids});
export const trips: Trip[] = [
  trip('winter','Стамбул, Болгария, Кипр, Берлин, Бухарест и Анталья','2025-12-20','2026-01-12',['istanbul','ahmed-fountain','hagia-irene','topkapi','nesebar','burgas-troikata','burgas','burgas-cathedral','burgas-pier','burgas-seagarden','burgas-pantheon','nesebar-stephen','nesebar-sofia','nesebar-pantocrator','nesebar-john-baptist','sunnybeach','burgas-station','sofia','sofia-lions-bridge','sofia-ndk','sofia-market-hall','sofia-petka','sofia-banya-bashi','sofia-mineral-baths','sofia-council-ministers','sofia-party-house','sofia-basilica','sofia-nevsky','sofia-russian-church','sofia-vazov-theatre','sofia-rotunda','sofia-nedelya','sofia-vitosha','sofia-tsar-liberator','sofia-national-assembly','sofia-academy','sofia-library','limassol','limassol-town-hall','limassol-castle','limassol-ayia-napa','limassol-molos','nicosia','nicosia-chrysaliniotissa','rizokarpaso','rizokarpaso-synesios','cape-apostolos-andreas','karpas-golden-beach','larnaca','larnaca-lazarus','petra-tou-romiou','paphos','edro-iii','paphos-sea-caves','larnaca-district-office','berlin-treptow-memorial','berlin-world-clock','berlin-red-town-hall','berlin-cathedral','berlin-bebelplatz','berlin-russian-embassy','berlin-brandenburg-gate','berlin-reichstag','berlin-tv-tower','berlin-marienkirche','berlin-nikolaikirche','berlin-maerkisches-museum','berlin-east-side-gallery','berlin-oberbaum','berlin-checkpoint-charlie','berlin-topography-terror','berlin-gropius-bau','berlin-abgeordnetenhaus','berlin-potsdamer-platz','berlin-holocaust-memorial','berlin-admiralspalast','berlin-ensemble','berlin-state-library','berlin-altes-museum','berlin-charlottenburg','berlin-charlottenburg-town-hall','berlin-karl-marx-allee','berlin-pfingstkirche','berlin-gedaechtniskirche','berlin-friedrichswerder','berlin-tiergarten-memorial','berlin-stasi-museum','berlin-glaubenskirche','berlin-lichtenberg-court','bucharest-cec','bucharest-caru-cu-bere','bucharest-stavropoleos','bucharest-national-bank','bucharest-zlatari','bucharest-military-circle','bucharest-continental','bucharest-university-library','bucharest-athenaeum','bucharest-kretzulescu','bucharest-parliament','bucharest-macca-vilacrosse','belgrade','duden-upper','candir-river','karacaoren','duden-lower','north-cyprus','berlin','bucharest','antalya']),
  trip('samarkand','Самарканд','2026-02-21','2026-02-23',['samarkand']),
  trip('karelia','Карелия и Валаам','2026-02-25','2026-02-25',['sortavala','valaam']),
  trip('istanbul','Стамбул','2026-03-05','2026-03-09',['istanbul']),
  trip('belarus','Беларусь · Минск и замки','2026-04-03','2026-04-04',['minsk','mir','nesvizh','bison','trinity','kosava','grodno']),
  trip('asia','Казахстан, Вьетнам и Чэнду','2026-04-29','2026-05-24',['almaty','karaganda','danang','hue','banahills','marblemountains','hoian','hanoi','halong','ninhbinh','hangmua','chongqing','chengdu','kurmangazy-orchestra','almaty-government-house','kazpotrebsoyuz','talgar-pass','karaganda-station','karaganda-independence','karaganda-miners-palace','karaganda-miners-glory','gde-gde-karaganda','karaganda-fatima','karaganda-mosque','temirtau-memorial','temirtau-metallurgists','temirtau-palace','hai-van-pass','phu-van-lau','hue-ngo-mon','hue-the-to-mieu','golden-bridge-bana','bana-french-village','bana-linh-chua','am-phu-cave','xa-loi-tower','hoian-japanese-bridge','cu-lao-cham','sung-sot-cave','luon-cave','titov-island','hoa-lu','trang-an','turtle-tower-hanoi','huu-tiep-lake','temple-of-literature','hanoi-lenin','hanoi-cathedral','hanoi-train-street','hanoi-flag-tower','hanoi-foreign-ministry','ho-chi-minh-mausoleum','hanoi-presidential-palace','quang-an-flower-market','tran-quoc','hoa-phong-tower','thong-nhat-park','chengdu-panda-base','chengdu-peoples-park','chengdu-global-center','chengdu-skp','anshun-bridge','wangjianglou','hotel-kazakhstan','abai-square','almaty-2','temirtau','shymbulak','medeu','oi-qaragai','raffles-city-chongqing']),
  trip('baltic','Калининградская область','2026-06-12','2026-06-13',['kaliningrad','kaliningrad-luise-church','kaliningrad-central-park','kaliningrad-planet-ocean','kaliningrad-cathedral','kaliningrad-heart','kaliningrad-kant-tomb','kaliningrad-synagogue','kaliningrad-fishing-village','gvardeysk','gvardeysk-john-baptist','tapiau-castle','chernyakhovsk','chernyakhovsk-st-bruno','chernyakhovsk-water-tower','insterburg-castle','chernyakhovsk-archangel','sovetsk','sovetsk-tram','sovetsk-louise-bridge','znamensk-kaliningrad','allenberg-church','druzhba-kaliningrad','allenburg-church','zheleznodorozhny-kaliningrad','gerdauen-church']),
  trip('pacific','Кругосветка · Япония, Гавайи, США и Ташкент','2026-06-20','2026-07-12',['tokyo','osaka','nara','kyoto','oahu','la','santamonica','yosemite','miami','nyc','tashkent','tokyo-tower','zojoji','tokyo-station','kabukicho','harajuku','roppongi-hills','osaka-castle','osaka-hokoku','tsutenkaku','denden-town','nakanoshima','nara-park','todaiji','kasuga-taisha','ukimido','sarusawa-pond','fushimi-momoyama','ninenzaka','yasaka-pagoda','ippombashi','heian-jingu','kawaiahao','hawaii-capitol','iolani-palace','honolulu-chinatown','izumo-taisha-hawaii','waikiki','hoomaluhia','pearl-harbor','kualoa-ranch','diamond-head','capitol-records','marciano','koreatown','filipinotown','little-tokyo','venice-sign','beverly-hills-city-hall','the-grove','fresno-chandler','forestiere','mariposa','bridalveil-fall','tunnel-view','el-capitan-yosemite','lower-yosemite-fall','universal-overlook','beverly-gardens','dodger-stadium','warner-bros-gate','wende-museum','lincoln-road','little-havana','ferre-park','freedom-tower-miami','gesu-church','ocean-drive','casa-casuarina','espanola-way','south-beach','miami-beach-post-office','south-pointe-park','lenin-norfolk','nyc-chinatown','nyc-city-hall','trinity-church-nyc','memorial-911','oculus','soho-nyc','flatiron','nypl','st-patrick-nyc','rockefeller-center','trump-tower','plaza-nyc','dumbo','brooklyn-bridge','jersey-city','jersey-peter-paul','katyn-memorial','central-park','radio-city','staten-island-ferry','tudor-city','un-headquarters','chrysler-building','times-square','magic-city','chorsu-bazaar','kukeldash','sensoji','ginza','shinjuku','shibuya-crossing','dotonbori-glico','griffith-observatory','la-downtown','venice-canals','santa-monica-pier','fresno','hollywood-walk-of-fame','silver-lake','navoi-metro']),
  trip('balkans','Белград и Тирана','2026-08-09','2026-08-17',['belgrade','tirana','vsevolozhsk','belgrade-drama-theatre','saint-sava','belgrade-railways','zeleni-venac','belgrade-republic-square','gardos-tower','zemun-nicholas-church','galerija-belgrade','tirana-history-museum','skanderbeg-square','bunkart-2','tirana-orthodox-cathedral','tanners-bridge','namazgah-mosque','tirana-pyramid','postbllok','air-albania-stadium','hoxha-villa','house-of-leaves','dajti','pazari-i-ri']),
  trip('samara','Самара · аэропорт KUF','2026-09-06','2026-09-10',[]),
  trip('montenegro','Черногория через Белград','2026-09-18','2026-09-27',['belgrade','hotel-moskva-belgrade','tivat','porto-montenegro','kavac','trojica-kotor','skaljari','kotor','gurdic-gate','kotor-sea-gate','kotor-clock-tower','kotor-st-mary','kotor-st-nicholas','kotor-st-tryphon','karampana','kotor-river-gate','dobrota','perast','perast-st-nicholas','kalimanj']),
  trip('novisad','Нови-Сад','2026-10-17','2026-10-17',['belgrade','novisad']),
  trip('subotica','Суботица','2026-11-04','2026-11-04',['belgrade','subotica','raichle-palace','subotica-korzo','subotica-city-hall','subotica-synagogue','subotica-library']),
  trip('nis','Ниш','2026-11-07','2026-11-08',['nis','nis-liberators','nis-court','skull-tower','bubanj-fists','nis-obrenoviceva','nisava-quay','nis-fortress','bali-bey-mosque','nis-city-hall','nis-teachers-house','nis-saint-luke']),
  trip('skopje','Скопье','2026-11-20','2026-11-21',['skopje','macedonia-square','skopje-constantine-helena','skopje-old-station','mother-teresa-house','porta-macedonia','skopje-stone-bridge','skopje-post-office','skopje-fortress','mustafa-pasha-mosque']),
  trip('garden-route','Garden Route · 14–21 декабря','2026-12-14','2026-12-21',['capetown','bettysbay','hermanus','agulhas','bredasdorp','swellendam','riversdale','mosselbay','wilderness','knysna','thecrags','plettenberg','keurboom','oudtshoorn','ladismith','barrydale']),
  trip('south-africa','ЮАР · Кейптаун и Garden Route','2026-12-06','2026-12-30',places.filter(p=>p.country==='ЮАР').map(p=>p.id)),
];
groundLegs.push(...historyData.legs as GroundLeg[]);
trips.push(...historyData.trips as Trip[]);

export function node(id: string) {
  if (id.startsWith('airport:')) { const a=airports[id.slice(8)]; return { name:`${a.city} · ${a.code}`,coords:a.coords,region:a.region }; }
  const p=places.find(p=>p.id===id); if(!p) throw new Error(`Unknown route node: ${id}`); return p;
}
export function inWindow(from: string, to: string, start: string, end: string) { return from<=end && to>=start; }
export function monthMatches(from: string, to: string, month: number, year=0) {
  if(!month) return true;
  const first=year||Number(from.slice(0,4)),last=year||Number(to.slice(0,4));
  for(let y=first;y<=last;y++){const start=`${y}-${String(month).padStart(2,'0')}-01`,end=`${y}-${String(month).padStart(2,'0')}-31`;if(inWindow(from,to,start,end))return true;}
  return false;
}

// Great-circle visualization, not the flown GPS track. Longitudes stay continuous and may run past ±180°.
export function flightPath(start: Coordinates, end: Coordinates): Coordinates[] {
  const rad=Math.PI/180;
  const vec=([lng,lat]: Coordinates)=>[Math.cos(lat*rad)*Math.cos(lng*rad),Math.cos(lat*rad)*Math.sin(lng*rad),Math.sin(lat*rad)];
  const a=vec(start),b=vec(end),omega=Math.acos(Math.max(-1,Math.min(1,a.reduce((s,v,i)=>s+v*b[i],0))));
  const points: Coordinates[]=[];
  for(let i=0;i<=80;i++) {
    const t=i/80,s=Math.sin(omega);
    const k=omega<1e-9?1-t:Math.sin((1-t)*omega)/s,l=omega<1e-9?t:Math.sin(t*omega)/s;
    const v=a.map((x,j)=>x*k+b[j]*l);
    let lng=Math.atan2(v[1],v[0])/rad;
    const previous=points.at(-1);
    if(previous) lng+=360*Math.round((previous[0]-lng)/360);
    points.push([lng,Math.atan2(v[2],Math.hypot(v[0],v[1]))/rad]);
  }
  return points;
}
