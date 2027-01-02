const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const cache = new Map();
function load(file) {
  file=path.resolve(file);if(cache.has(file)) return cache.get(file).exports;
  const m=new Module(file,module);m.filename=file;m.paths=Module._nodeModulePaths(path.dirname(file));cache.set(file,m);
  const fallback=m.require.bind(m);m.require=id=>id.startsWith('.')&&fs.existsSync(path.resolve(path.dirname(file),id)+'.ts')?load(path.resolve(path.dirname(file),id)+'.ts'):fallback(id);
  m._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true,resolveJsonModule:true}}).outputText,file);return m.exports;
}
const {airports,flights,groundLegs,trips,node,flightPath,monthMatches,stopDates,airportSummary,flightYearMatches,placeYearMatches,flightGaps,sourceCoverage,flightDestination,flightArrivalDate,placeMonthMatches,availableYears,firstVisitDay}=load('src/journey.ts');
const {places}=load('src/data.ts');
assert.equal(flights.length,264);assert.equal(Object.keys(airports).length,100);
assert.equal(flights.filter(f=>!f.canceled).length,263);assert.equal(flights.filter(f=>f.canceled).length,1);
assert.equal(airportSummary().length,99);assert.deepEqual(airports.TSE.coords,airports.NQZ.coords);assert.equal(airports.TSE.canonicalCode,"NQZ");
assert.equal(flights.filter(f=>flightYearMatches(f,2026)&&!f.canceled).length,51);
assert.equal(airportSummary(2020).length,0);
assert.equal(sourceCoverage.sources.timeline.from,"2026-10-03");assert.equal(sourceCoverage.sources.timeline.to,"2026-12-31");
assert.equal(new Set(flights.map(f=>f.id)).size,264);
assert.equal(new Set(places.map(p=>p.id)).size,places.length);
for(const p of places) for(const year of p.years) {const day=firstVisitDay(p,year);if(day){assert(day.startsWith(String(year)));assert(placeMonthMatches(p,Number(day.slice(5,7)),year));}}
assert.equal(firstVisitDay(places.find(p=>p.id==='hue')),'2026-05-10');assert.equal(firstVisitDay(places.find(p=>p.id==='tashkent')),'2026-07-11');
const allowed=['id','date','from','to','flight','canceled','scheduledDeparture','scheduledArrival'].sort();
for(const f of flights) {
  assert.deepEqual(Object.keys(f).sort(),f.divertedTo?[...allowed,'divertedTo'].sort():allowed,'Unexpected field in public flight data');
  assert.match(f.date,/^20\d\d-\d\d-\d\d$/);assert.equal(typeof f.canceled,"boolean");
  assert(airports[f.from]&&airports[flightDestination(f)]);
  const start=airports[f.from].coords,end=airports[flightDestination(f)].coords;
  const points=flightPath(start,end);
  assert(Math.abs(points[0][0]-start[0])<1e-6);
  assert(Math.abs((points.at(-1)[0]-end[0])%360)<1e-6&&Math.abs(points.at(-1)[1]-end[1])<1e-6);
  for(let i=0;i<points.length;i++) {
    assert(points[i].every(Number.isFinite)&&Math.abs(points[i][1])<=90);
    if(i) assert(Math.abs(points[i][0]-points[i-1][0])<=180,'Line jumps across the world');
  }
}
assert(monthMatches('2025-06-29','2025-07-03',7,2025));
assert(!monthMatches('2025-06-29','2025-07-03',7,2026));
assert(!placeYearMatches({years:[2026]},2025));assert(placeYearMatches({years:[2026]},0));
for(const g of flightGaps) {assert.notEqual(airports[g.from].canonicalCode,airports[g.to].canonicalCode);assert(g.after<=g.before);}
for(const summary of airportSummary()) {assert(summary.dates.length>0);assert(summary.arrivals+summary.departures>0);}
assert.equal(flightDestination(flights.find(f=>f.date==='2024-11-03'&&f.flight==='AFL6699')),'LED');
assert.equal(flightArrivalDate({...flights[0],divertedTo:'LED',scheduledArrival:'2017-01-01T10:10'}),flights[0].date);
assert.equal(flightArrivalDate({...flights[0],scheduledArrival:'2016-12-31T10:10'}),'2016-12-31');
const pacific=flightPath(airports.KIX.coords,airports.HNL.coords);
assert(pacific.at(-1)[0]>180,'KIX–HNL must run on past the date line');
assert.deepEqual(places.find(p=>p.id==='oahu').months,[6]);
assert.deepEqual(Array.from({length:12},(_,i)=>i+1).filter(m=>placeMonthMatches(places.find(p=>p.id==='almaty'),m,2026)),[4,5]);
assert.deepEqual(Array.from({length:12},(_,i)=>i+1).filter(m=>placeMonthMatches(places.find(p=>p.id==='tashkent'),m,2026)),[7]);assert(placeMonthMatches(places.find(p=>p.id==='tashkent'),5,2023));
assert(monthMatches('2026-06-29','2026-07-03',6)&&monthMatches('2026-06-29','2026-07-03',7));
assert(!monthMatches('2026-06-26','2026-06-29',7));
for(const leg of groundLegs) {
  assert(node(leg.from)&&node(leg.to));assert(leg.date<=(leg.endDate||leg.date));
  if(leg.source==='history') assert(leg.date>='2026-10-03'&&leg.date<='2026-12-31');
  assert(leg.note.length>30);
}
for(const trip of trips) {assert(trip.from<=trip.to);trip.places.forEach(id=>assert(places.some(p=>p.id===id)));}
for(const [id,dates] of Object.entries(stopDates)) {assert(places.some(p=>p.id===id));dates.forEach(d=>assert(d.from<=(d.to||d.from)));}
const belarus=groundLegs.filter(l=>l.id.startsWith('by-'));
assert.deepEqual(belarus.map(l=>l.from).concat(belarus.at(-1).to),['minsk','mir','nesvizh','bison','trinity','kosava']);
assert(stopDates.grodno.every(d=>d.uncertain));
const {outings,outingsOf,dateRange}=load('src/outings.ts');
const outing=id=>outings.find(o=>o.id===id);
assert(places.every(p=>outingsOf(p).length),'Every place opens a trip');assert.equal(new Set(outings.map(o=>o.id)).size,outings.length);
for(const o of outings) {
  assert(o.from<=o.to);assert(o.flights.every(f=>!f.canceled));
  const ids=new Set(o.places.map(p=>p.id));
  assert(o.legs.every(l=>[l.from,l.to].every(id=>id.startsWith('airport:')||ids.has(id))));
  assert(o.places.every(p=>o.steps.some(s=>s.kind==='stop'&&s.place===p)));
}
assert.deepEqual(outing('baltic').steps.map(s=>s.kind==='flight'?s.flight.to:s.place.id),['KGD','kaliningrad','kaliningrad-luise-church','kaliningrad-central-park','kaliningrad-planet-ocean','kaliningrad-cathedral','kaliningrad-heart','kaliningrad-kant-tomb','kaliningrad-synagogue','kaliningrad-fishing-village','gvardeysk','gvardeysk-john-baptist','tapiau-castle','chernyakhovsk','chernyakhovsk-st-bruno','chernyakhovsk-water-tower','insterburg-castle','chernyakhovsk-archangel','sovetsk','sovetsk-tram','sovetsk-louise-bridge','znamensk-kaliningrad','allenberg-church','druzhba-kaliningrad','allenburg-church','zheleznodorozhny-kaliningrad','gerdauen-church','LED']);
assert.deepEqual(outing('archive-dubai').flights.map(f=>f.to),['DXB','LED']);
assert.equal(outing('garden-route'),undefined);assert.equal(outingsOf(places.find(p=>p.id==='tokyo'),2023)[0].id,'archive-china-hk23');
assert.equal(dateRange('2026-06-12','2026-06-13').replace(/\s/g,' '),'12–13 июня 2026');
console.log(`Validated ${flights.length} flight records, ${airportSummary().length} physical airports, ${groundLegs.length} dated connections and ${trips.length} trips; privacy fields and dateline geometry checked.`);

const history=JSON.parse(fs.readFileSync('src/history.json','utf8'));
assert.equal(history.places.length,1393);assert.equal(history.visits.length,1955);
assert(availableYears.includes(2018));assert(availableYears.includes(2027));
const tokyo=places.find(p=>p.id==='tokyo'),almaty=places.find(p=>p.id==='almaty');
assert(placeMonthMatches(tokyo,5,2023));assert(!placeMonthMatches(tokyo,6,2023));assert(placeMonthMatches(tokyo,6,2026));assert(!placeMonthMatches(tokyo,5,2026));
assert(placeMonthMatches(almaty,5,2025));assert(placeMonthMatches(almaty,7,2025));assert(!placeMonthMatches(almaty,8,2025));assert(placeMonthMatches(almaty,8,2022));
assert(!places.some(p=>['sealand','alishan','kirkenes'].includes(p.id)),'Plans, guest posts and adverts must not create visits');
for(const p of places) {assert(p.years?.length);assert(p.coords.every(Number.isFinite));assert(Math.abs(p.coords[0])<=180&&Math.abs(p.coords[1])<=85);}
for(const p of history.places) {assert(p.coordinateSource==='UNESCO'&&p.unescoId==='775'||p.coordinateSource==='OpenStreetMap'||p.coordinateSource==='Official registry'&&p.id==='kirovsk-taina-forest'&&p.coordinateReference?.startsWith('https://minobr.gov-murman.ru/')||p.coordinateSource==='Published page'&&({'nesebar-mig21':'https://www.tracesofwar.com/sights/157030/Nessebar-Pilots-Monument.htm','oi-qaragai':'https://2gis.kz/almaty/firm/70000001017492915','hanoi-flag-tower':'https://en.wikipedia.org/wiki/Flag_Tower_of_Hanoi','karaganda-independence':'https://www.komandirovka.ru/sights/karaganda/stella-nezavisimosti/','gde-gde-karaganda':'https://www.komandirovka.ru/sights/karaganda/pamyatnik-fraze-gde-gde-v-karagande/'})[p.id]===p.coordinateReference&&!!p.coordinateReference||p.coordinateSource==='Wikidata'&&/^Q[1-9][0-9]*$/.test(p.wikidataId)||p.gazetteerId&&p.coordinateSource.startsWith('GeoNames'));assert(!p.coords.every(x=>x===0));}
const heidelberg=places.find(p=>p.id==='heidelberg-za');assert(heidelberg.coords[0]>20&&heidelberg.coords[0]<22&&heidelberg.coords[1]<-33,'Heidelberg must be in Western Cape, not Gauteng');
assert(stopDates.barrydale.some(d=>d.from==='2026-12-20'&&!d.uncertain));
for(const v of history.visits) {assert(places.some(p=>p.id===v.place));assert(v.from<=(v.to||v.from));for(const id of v.postIds||[])assert(history.posts[id]||[369].includes(id));}
assert(history.visits.filter(v=>v.place==='krasnoyarsk').every(v=>v.from==='2025-08-02'));
assert(history.visits.filter(v=>v.place==='london').every(v=>!v.from.startsWith('2024-11')),'Publication date must not become visit date');
const {notes,placeNotes}=load('src/notes.ts');for(const ids of Object.values(placeNotes))for(const id of ids)assert(notes[id]);
console.log(`Validated ${history.places.length} added places, ${history.visits.length} visit records, ${history.legs.length} new connections and ${Object.keys(history.posts).length} linked summaries.`);

assert.equal(firstVisitDay(tokyo,2023),'2023-05-03');assert.equal(firstVisitDay(places.find(p=>p.id==='london'),2024),'2024-01-01','Days in January 2024 are known from photos');

// Second pass: precise photo days replace broad windows; route detours must survive.
assert.equal(firstVisitDay(places.find(p=>p.id==='narva'),2022),'2022-05-01');
assert.equal(firstVisitDay(places.find(p=>p.id==='charyn'),2022),'2022-08-25');
assert.equal(firstVisitDay(places.find(p=>p.id==='coffs'),2025),'2025-03-18');
assert.equal(firstVisitDay(places.find(p=>p.id==='monaco'),2023),'2023-04-04');
assert.equal(firstVisitDay(places.find(p=>p.id==='banahills'),2026),'2026-05-11');
assert(!groundLegs.some(l=>['au-1','au-2','au-3'].includes(l.id)),'Old bypasses must be replaced by the coastal chain');
const coastal=groundLegs.filter(l=>l.id.startsWith('au-coast-'));
assert.deepEqual(coastal.map(l=>l.from).concat(coastal.at(-1).to),['brisbane','goldcoast','ballina','coffs','portmacquarie','newcastle-au','sydney','katoomba','sydney','melbourne','portcampbell','melbourne','phillipisland','melbourne']);
assert.deepEqual(groundLegs.filter(l=>l.id.startsWith('central-europe-')).map(l=>[l.from,l.to]),[['budapest','prague'],['prague','brno'],['brno','prague'],['prague','budapest']]);
assert(!placeMonthMatches(places.find(p=>p.id==='escaldes'),11,2023));
assert(placeMonthMatches(places.find(p=>p.id==='escaldes'),11,2022));
assert(places.find(p=>p.id==='newcastle-au').coords[0]>150);
assert(places.find(p=>p.id==='ballina').coords[1]<-28);

assert.equal(firstVisitDay(places.find(p=>p.id==='chongqing'),2026),'2026-05-22');
assert.equal(firstVisitDay(places.find(p=>p.id==='hongkong'),2023),'2023-08-29');
assert(!placeMonthMatches(places.find(p=>p.id==='hongkong'),10,2022));

// Third pass: photo-confirmed visits, correct homonyms and return legs.
assert.equal(firstVisitDay(places.find(p=>p.id==='taipei'),2024),'2024-04-02');
assert.equal(firstVisitDay(places.find(p=>p.id==='macau'),2023),'2023-09-06');
assert.equal(firstVisitDay(places.find(p=>p.id==='macau'),2024),null,'Later publication date must not become a visit');
assert.equal(firstVisitDay(places.find(p=>p.id==='nyc'),2025),'2025-11-02');
assert.equal(places.find(p=>p.id==='niagara-us').iso,'840');
assert.equal(places.find(p=>p.id==='niagara-us').gazetteerId,'5128723');
assert(places.find(p=>p.id==='winnetka').coords[0]>-88&&places.find(p=>p.id==='winnetka').coords[0]<-87);
assert.deepEqual(groundLegs.filter(l=>l.id.startsWith('us-niagara-')).map(l=>[l.from,l.to]),[['buffalo','niagara-us'],['niagara-us','buffalo']]);
assert.deepEqual(groundLegs.filter(l=>l.id.startsWith('hk-mo-')).map(l=>[l.from,l.to]),[['hongkong','macau'],['macau','hongkong']]);
assert(!groundLegs.some(l=>l.from==='nyc'&&l.to==='buffalo'),'Flighty flight must not become an invented ground connection');
assert.equal(history.posts['214'].date,'2024-04-04');

// Before 2022: old visits stay in their own year and do not leak into 2026.
const kazan=places.find(p=>p.id==='kazan'),sofia=places.find(p=>p.id==='sofia');
assert.equal(firstVisitDay(kazan,2020),'2020-07-19');assert.deepEqual(kazan.years,[2020,2021,2025]);assert(!placeMonthMatches(kazan,7,2026));
assert.equal(firstVisitDay(sofia,2021),'2021-07-15');assert.equal(firstVisitDay(sofia,2026),'2026-01-03');assert(!placeMonthMatches(sofia,7,2026));
assert.equal(firstVisitDay(places.find(p=>p.id==='pskov'),2021),'2021-02-13');

// Sights inside cities are separate points, except in Tolyatti and St Petersburg (the owner's rule).
const sights=places.filter(p=>p.coordinateSource==='OpenStreetMap');
assert(['kulsharif','arkhangelsk-lenina','solombala','pskov-kremlin'].every(id=>sights.some(p=>p.id===id)));
for(const p of sights) for(const [lon,lat] of [[49.3461,53.5303],[30.31413,59.93863]]) assert(Math.hypot((p.coords[0]-lon)*Math.cos(lat*Math.PI/180),p.coords[1]-lat)>0.25,p.id+' is inside a city that is shown only as a whole');
assert.equal(firstVisitDay(places.find(p=>p.id==='kulsharif'),2020),'2020-07-19');assert.equal(firstVisitDay(places.find(p=>p.id==='solombala'),2021),null);

// Google Photos, July 2016 – October 2019: place names from day headers.
assert.equal(firstVisitDay(places.find(p=>p.id==='nesebar'),2016),'2016-07-16');assert.equal(firstVisitDay(places.find(p=>p.id==='ruse'),2018),'2018-08-02');
assert.equal(firstVisitDay(places.find(p=>p.id==='almaty'),2017),'2017-01-03');assert(!placeMonthMatches(places.find(p=>p.id==='almaty'),1,2026));
assert.equal(firstVisitDay(sofia,2019),'2019-07-22');assert.equal(firstVisitDay(places.find(p=>p.id==='spb'),2019),null,'A window must not count as an exact day');

// Google Photos, 5–12 November 2022: sights inside the cities belong to one trip.
const nov=outingsOf(places.find(p=>p.id==='vienna'),2022)[0];
assert.equal(nov.id,'archive-andorra');assert.deepEqual(nov.flights.map(f=>f.to),['SAW','VIE','BCN','PMI','BCN','TLL']);
for(const id of ['karlskirche','donauturm','casa-batllo','park-guell','noblesse-du-temps','palma','palma-cathedral','mnac','can-pere-antoni','barceloneta','almaty']) assert.equal(outingsOf(places.find(p=>p.id===id),2022)[0],nov,id);
assert.equal(firstVisitDay(places.find(p=>p.id==='palma'),2022),'2022-11-11');assert.equal(firstVisitDay(places.find(p=>p.id==='sagrada-familia'),2022),'2022-08-17');
const aug22=outingsOf(places.find(p=>p.id==='trigrad'),2022)[0];assert.equal(aug22.places.length,49);assert.deepEqual(aug22.flights.map(f=>f.from+f.to),['TLLARN','ARNBOJ','SOFBCN','BCNTLL']);for(const id of ['plovdiv','boqueria','casa-de-la-vall','viru-gate']) assert.equal(outingsOf(places.find(p=>p.id===id),2022).some(o=>o.id===aug22.id),true,id);

// Google Photos, May, June and October 2022.
const inTrip=(id,ids)=>{for(const p of ids) assert(outings.some(o=>o.id===id&&o.places.some(q=>q.id===p)),id+' '+p);};
inTrip('stockholm-may-2022',['narva','tallinn','oleviste','stockholm','stadshuset','langholmen']);inTrip('archive-paris',['kohtuotsa','eiffel-tower','orsay','disneyland-paris']);inTrip('kazakhstan-2022',['almaty','medeu','shymbulak','karaganda','temirtau','kok-tobe','atakent']);
assert.deepEqual(outing('stockholm-may-2022').flights,[]);for(const id of ['stockholm-may-2022','archive-paris']) assert.equal(outing(id).steps[0].place.id,'narva');assert.deepEqual(outing('kazakhstan-2022').flights.map(f=>f.to),['BSZ']);assert.deepEqual(outing('archive-paris').flights.map(f=>f.to),['BVA','HEL','TLL']);
assert.equal(nov.places.length,37);

// Google Photos, November 2019 – December 2021.
assert.equal(firstVisitDay(places.find(p=>p.id==='aalto'),2019),'2019-11-15');assert.equal(firstVisitDay(places.find(p=>p.id==='novgorod'),2020),'2020-10-18');
assert.equal(firstVisitDay(places.find(p=>p.id==='belgorod'),2021),'2021-06-12');assert(placeMonthMatches(places.find(p=>p.id==='burgas'),12,2021));


// Fourth photo pass: dated stops, timezone windows and corrected Kyushu chronology.
assert.equal(firstVisitDay(places.find(p=>p.id==='sanfrancisco'),2024),'2024-07-23','Camera clock ran on Moscow time: 24 July 00:00 is 23 July 14:00 in California');
assert(placeMonthMatches(places.find(p=>p.id==='sanfrancisco'),7,2024));
assert(!placeMonthMatches(places.find(p=>p.id==='sanfrancisco'),7,2026));
assert.equal(firstVisitDay(places.find(p=>p.id==='shanghai'),2024),'2024-09-14');
assert.equal(firstVisitDay(places.find(p=>p.id==='sakurajima'),2024),'2024-12-08');
assert.equal(firstVisitDay(places.find(p=>p.id==='shimabara'),2024),'2024-12-08');
assert.equal(firstVisitDay(places.find(p=>p.id==='nanzoin'),2024),'2024-12-04');
assert.equal(places.find(p=>p.id==='kumamoto').gazetteerId,'1858420');
assert.deepEqual(groundLegs.filter(l=>['kyushu-1','kyushu-2','kyushu-photo-5'].includes(l.id)).map(l=>[l.from,l.to]),[['fukuoka','dazaifu'],['dazaifu','yanagawa'],['yanagawa','nagasaki']]);
assert.deepEqual(groundLegs.filter(l=>['kyushu-photo-8','kyushu-photo-9','kyushu-photo-10','kyushu-photo-11'].includes(l.id)).map(l=>[l.from,l.to]),[['shimabara','kumamoto'],['kumamoto','kagoshima'],['kagoshima','sakurajima'],['sakurajima','kagoshima']]);
assert(!groundLegs.some(l=>l.from==='sanfrancisco'&&l.to==='airport:LAX'),'Unobserved return route must stay a gap');
assert(!groundLegs.some(l=>l.from==='osaka'&&l.to==='beijing'),'International flight must not become a ground connection');

// Fourth pass city detail shares the curated trip and keeps uncertain dates as windows.
inTrip('archive-california24',['santa-monica-pier','venice-canals','hollywood-walk-of-fame','chinese-theatre','alamo-square']);
inTrip('archive-shanghai24',['shanghai-bund','yuyuan-garden']);inTrip('archive-kyushu',['shimabara-castle','shinchi-chinatown','tenmonkan','dotonbori-glico']);
inTrip('archive-fuji-seoul',['seoul','gyeongbokgung','tokyo','imado-shrine','chureito-pagoda','kawaguchiko','imjingak','dora-observatory','tashkent','hazrati-imam']);inTrip('archive-spring-japan',['tokyo','chureito-pagoda','okayama-castle','hiroshima','genbaku-dome','misen','taipei','jiufen','longshan-temple','sensoji']);inTrip('archive-armenia',['yerevan','garni','sevan','kecharis']);inTrip('archive-gibraltar',['london','tower-bridge','gibraltar','st-michaels-cave','primrose-hill']);
assert.equal(firstVisitDay(places.find(p=>p.id==='alamo-square'),2024),'2024-07-23');
assert.deepEqual(groundLegs.filter(l=>l.id.startsWith('photo24-sight-')).slice(0,3).map(l=>[l.from,l.to]),[['santa-monica-pier','venice-canals'],['venice-canals','hollywood-walk-of-fame'],['hollywood-walk-of-fame','chinese-theatre']]);

assert.equal(places.length,1463);assert(!places.some(p=>p.id==='anaheim'),'The owner was not in Anaheim');assert.equal(places.find(p=>p.id==='venice-canals').coordinateAccuracy,'landmark');

assert(stopDates.fujiyoshida.some(v=>v.from==='2024-03-28'&&v.precision==='day'));

assert.equal(firstVisitDay(places.find(p=>p.id==='okayama'),2024),'2024-03-29');assert.equal(firstVisitDay(places.find(p=>p.id==='astana'),2022),'2022-12-26');

// Google Photos, 4–5 January 2025: Baku and the way north belong to the Dagestan trip.
inTrip('archive-dagestan',['baku','icherisheher','heydar-aliyev-center','beshbarmag','masazir-lake','derbent']);
assert.equal(firstVisitDay(places.find(p=>p.id==='baku'),2025),'2025-01-04');assert.equal(outing('archive-dagestan').flights[0].from,'KUF');

// Google Photos, 4–6 October 2024.
inTrip('archive-almaty24',['almaty','medeu','shymbulak','issyk-lake','medvezhy-falls','big-almaty-gorge','ascension-cathedral','glory-memorial','zhambyl-monument','hotel-kazakhstan']);
assert.deepEqual(outing('archive-almaty24').flights.map(f=>f.to),['ALA','LED']);

// Google Photos, 1–5 April 2023: one trip from Lyon to Ventimiglia, with sights inside the cities.
const riviera=outing('archive-riviera');
assert.deepEqual(riviera.flights.map(f=>f.to),['DME','IST','LYS','HEL']);
assert.deepEqual(groundLegs.filter(l=>l.id.startsWith('fr-photo-')).map(l=>[l.from,l.to]),[['lyon','grenoble'],['grenoble','lyon'],['lyon','nice'],['nice','monaco'],['monaco','ventimiglia'],['ventimiglia','nice']]);
for(const id of ['lyon','grenoble','nice','monaco','ventimiglia','fourviere-theatre','grenoble-bastille','negresco','oceanographic-monaco']) assert.equal(outingsOf(places.find(p=>p.id===id),2023)[0],riviera,id);

// Google Photos, 1–9 June 2024: one trip from Baku to Narva, with sights in every city.
inTrip('archive-europe24',['baku','maiden-tower-baku','budapest','hungarian-parliament','charles-bridge','spilberk','warsaw-old-town','tallinn-raekoja','narva']);
assert.equal(firstVisitDay(places.find(p=>p.id==='charles-bridge'),2024),'2024-06-03');assert.deepEqual(outing('archive-europe24').flights.map(f=>f.to),['GYD','BUD','WAW','TLL']);

// Google Photos, 19–28 July 2024: the road from Los Angeles to San Francisco and back.
const california=outing('archive-california24');
assert.deepEqual(california.flights.map(f=>f.to),['IST','LAX','IST','LED']);
const californiaCities=['santamonica','downey','fresno','cupertino','mountainview','sanfrancisco','santaclara','monterey','pacificgrove','carmel'];
assert.deepEqual([...new Set(california.steps.filter(s=>s.kind==='stop').map(s=>s.place.id))].filter(id=>californiaCities.includes(id)),californiaCities);
assert(california.steps.every(s=>s.date&&!s.loose));
inTrip('archive-california24',['general-sherman','seventeen-mile-drive','garrapata']);
assert(!groundLegs.some(l=>l.from==='downey'&&l.to==='sanfrancisco'),'Sequoia and Fresno lie between Downey and San Francisco');

// Google Photos, 2–10 December 2024: sights inside the cities join the Kyushu trip.
inTrip('archive-kyushu',['hiroshima-peace-boulevard','senjokaku','momijidani','shishiiwa','ohori-park','fukuoka-castle','tenjin','dazaifu-tenmangu','tenkai-inari','ohana','okinohata-suitengu','hakushu-birthplace','nagasaki-peace-park','nagasaki-hypocenter','nagasaki-bomb-museum','sanno-torii','dejima','oranda-zaka','higashiyamate-13','nagasaki-confucius','inasayama','fuchi-shrine','hamanomachi','unzen-jigoku','myokendake','oshidorinoike','unzen-onsen-shrine','kagoshima-ferry','tsukiyomi-sakurajima','sakurajima-visitor-center','nagisa-lava-park','midosuji','zhengyangmen-tower','qianmen-street']);
assert.equal(firstVisitDay(places.find(p=>p.id==='dejima'),2024),'2024-12-06');assert.equal(firstVisitDay(places.find(p=>p.id==='hiroshima-peace-boulevard'),2024),'2024-12-02');
assert.deepEqual(outing('archive-kyushu').flights.map(f=>f.to),['PKX','KIX','ITM','PEK','SVO']);

// Niš, 7–8 November 2026: sights from the trip photos, in the order of the photos.
assert.deepEqual(outing('nis').flights.map(f=>f.to),['INI','BEG']);
assert.deepEqual(outing('nis').steps.filter(s=>s.kind==='stop'&&s.place.id!=='nis').map(s=>s.place.id),['nis-liberators','nis-court','skull-tower','bubanj-fists','nis-obrenoviceva','nisava-quay','nis-fortress','bali-bey-mosque','nis-city-hall','nis-teachers-house','nis-saint-luke']);
assert.equal(firstVisitDay(places.find(p=>p.id==='skull-tower'),2026),'2026-11-07');

// Google Photos, 20–21 November 2026: sights inside Skopje join its trip, in the order of the photos.
assert.deepEqual(outing('skopje').steps.filter(s=>s.kind==='stop'&&!s.loose).map(s=>s.place.id),['skopje','macedonia-square','skopje-constantine-helena','skopje-old-station','mother-teresa-house','porta-macedonia','skopje-stone-bridge','skopje-post-office']);
inTrip('skopje',['skopje-fortress','mustafa-pasha-mosque']);assert.deepEqual(outing('skopje').flights.map(f=>f.to),['SKP','BEG']);assert.equal(firstVisitDay(places.find(p=>p.id==='porta-macedonia'),2026),'2026-11-21');

// Google Photos, 18–27 September 2026: Belgrade, then the Bay of Kotor in the order of the photos.
const montenegro=outing('montenegro');
assert.deepEqual(montenegro.flights.map(f=>f.to),['SAW','BEG','TIV','BEG']);
inTrip('montenegro',['belgrade','hotel-moskva-belgrade','tivat','porto-montenegro','kavac','trojica-kotor','skaljari','kotor','gurdic-gate','kotor-sea-gate','kotor-clock-tower','kotor-st-mary','kotor-st-nicholas','kotor-st-tryphon','karampana','kotor-river-gate','dobrota','perast','perast-st-nicholas','kalimanj']);
assert.equal(firstVisitDay(places.find(p=>p.id==='kotor'),2026),'2026-09-26');assert.equal(firstVisitDay(places.find(p=>p.id==='porto-montenegro'),2026),'2026-09-25');

// Google Photos, 27 March – 10 April 2022: Bergamo and Vienna were only transfers.
{const o=outing('bulgaria-apr22');assert.deepEqual(o.flights.map(f=>f.to),['BGY','SOF','VIE','LPP']);assert(!o.places.some(p=>p.id==='vienna'));assert.equal(o.steps[0].place.id,'tallinn');assert.equal(o.steps.at(-1).place.id,'vyborg-castle');}

// Google Photos, 3 September 2022: a day in Lappeenranta, in the order of the photos.
assert.deepEqual(outing('lappeenranta-2022').steps.map(s=>s.place?.id),['lappeenranta','tasihin-house','linnoitus-lappeenranta','kissamies-mural','sotaorvot-lappeenranta']);
assert.deepEqual(outing('archive-helsinki').steps.map(s=>s.place?.id),['narva-sign','narva','tallinn','viru-gate','vana-turg','kohtuotsa','tallinn-d-terminal','bad-bad-boy','helsinki','amos-rex','helsinki-central','kallio-church','helsinki-cathedral','senate-square','kaisa-house','aleksanterinkatu','design-museum-helsinki','kamppi']);

// Google Photos, 30 April – 5 May 2025: Dover comes before Canterbury, and sights follow the order of the photos.
const britain=outing('archive-britain');
assert.deepEqual(britain.flights.map(f=>f.to),['SAW','STN','IST','LED']);
inTrip('archive-britain',['london','dover','canterbury','oxford','big-ben','south-foreland-lighthouse','canterbury-cathedral','bodleian','new-college-oxford','tower-bridge','royal-observatory-greenwich','alexandra-palace']);
assert.equal(firstVisitDay(places.find(p=>p.id==='dover'),2025),'2025-05-01');assert.equal(firstVisitDay(places.find(p=>p.id==='canterbury'),2025),'2025-05-01');

// Google Photos, 9–16 August 2026: sights inside Belgrade and Tirana join their trip, in the order of the photos.
assert.deepEqual(outing('balkans').flights.map(f=>f.to),['SAW','BEG','TIA','SAW','LED']);
assert.deepEqual(outing('balkans').steps.filter(s=>s.kind==='stop').map(s=>s.place.id).filter(id=>!['belgrade','tirana','vsevolozhsk'].includes(id)),['belgrade-drama-theatre','saint-sava','belgrade-railways','zeleni-venac','belgrade-republic-square','gardos-tower','zemun-nicholas-church','galerija-belgrade','tirana-history-museum','skanderbeg-square','bunkart-2','tirana-orthodox-cathedral','tanners-bridge','namazgah-mosque','tirana-pyramid','postbllok','air-albania-stadium','hoxha-villa','house-of-leaves','dajti','pazari-i-ri']);
assert.equal(firstVisitDay(places.find(p=>p.id==='belgrade'),2026),'2026-01-07');

// Google Photos, 6–15 June 2025: one trip from Belgrade to Sarajevo through London and Scotland.
const june25=outing('archive-scotland');
assert.deepEqual(june25.flights.map(f=>f.to),['BEG','LHR','INV','LTN','SJJ','SAW','LED']);
inTrip('archive-scotland',['drina-house','vrelo-perucac','banjska-stena','mokra-gora','avala-tower','kalemegdan','staple-inn','urquhart-castle','old-man-of-storr','kilt-rock','falcon-square','st-pancras','covid-memorial-wall','latin-bridge','sarajevo-parliament']);
assert(june25.steps.every(s=>s.date&&!s.loose));
const june25Flight=code=>june25.steps.findIndex(s=>s.kind==='flight'&&s.flight.to===code),june25Stop=(id,last)=>june25.steps[last?'findLastIndex':'findIndex'](s=>s.kind==='stop'&&s.place.id===id);
assert(june25Stop('belgrade-republic-square')<june25Flight('LHR')&&june25Flight('INV')<june25Stop('urquhart-castle')&&june25Stop('falcon-square')<june25Flight('LTN')&&june25Flight('LTN')<june25Stop('st-pancras')&&june25Stop('sarajevo-parliament')<june25Flight('SAW'));

// Google Photos, 12–28 March 2025: sights inside the cities join the Australian road trip.
inTrip('archive-australia',['beenleigh-village','bay-of-islands','brisbane-city-hall','tamborine-mountain','juicenet-cafe','look-at-me-now','motorcycle-museum-nabiac','newcastle-cathedral','sydney-opera-house','glow-worm-tunnel','taronga-zoo','flinders-street-station','twelve-apostles','brighton-boxes','penguin-parade','kerferd-pier','melbourne-zoo']);
assert.deepEqual(outing('archive-australia').flights.map(f=>f.to),['DXB','BNE','DXB','LED']);
assert.equal(firstVisitDay(places.find(p=>p.id==='sydney-opera-house'),2025),'2025-03-19');

// Google Photos, 20 June – 12 July 2026: one trip around the world, Osaka is the base for Nara and Kyoto.
const world=outing('pacific');
inTrip('pacific',['tokyo-tower','sensoji','osaka-castle','nara-park','yasaka-pagoda','iolani-palace','kualoa-ranch','dodger-stadium','tunnel-view','mariposa','little-havana','ocean-drive','jersey-city','times-square','chorsu-bazaar']);
assert.deepEqual(world.flights.map(f=>f.to),['PKX','HND','HNL','BUR','MIA','LGA','TAS','LED']);
assert.deepEqual(groundLegs.filter(l=>/^(jp|us)-[1-6]$/.test(l.id)).map(l=>l.to),['osaka','nara','osaka','kyoto','osaka','airport:KIX','la','fresno','mariposa','yosemite','la','airport:LAX']);
const worldOrder=world.steps.map(s=>s.kind==='flight'?s.flight.to:s.place.id),at=id=>worldOrder.lastIndexOf(id);
assert(at('nakanoshima')<at('HNL')&&at('HNL')<worldOrder.indexOf('kawaiahao')&&worldOrder.indexOf('kawaiahao')<at('diamond-head')&&at('diamond-head')<at('BUR'),'26 June happens twice: in Osaka, then in Honolulu');

// 6–30 December 2026: sights join the South African trip, and the way back runs over Tradouw Pass to Swellendam.
inTrip('south-africa',['metropolitan-methodist-cpt','bo-kaap','maidens-cove','va-waterfront','sea-point-promenade','time-out-market-cpt','llandudno-za','boulders-beach','table-mountain','zeitz-mocaa','kogel-bay','stony-point','agulhas-lighthouse','africa-southernmost','struisbaai-harbour','albertinia','dolphin-point-za','knysna-heads','swartvlei-beach','knysna-waterfront','monkeyland','elephant-sanctuary-crags','birds-of-eden','arch-rock-keurboom','natures-valley','bramon-wine','outeniqua-pass','huisrivier-pass','tradouw-pass','kogmanskloof','montagu-za','montagu-mission-church','cape-point-lighthouse','de-waterkant','cape-town-city-hall','st-marys-cathedral-cpt','groote-kerk-cpt','kalk-bay','camps-bay-beach','buitenverwachting','cape-town-heliport','kloof-corner','giraffe-house','aquila','stellenbosch','moederkerk']);
assert.deepEqual(outing('south-africa').flights.map(f=>f.to),['IST','CPT','IST','BEG']);
{const day=outing('south-africa').steps.filter(s=>s.kind==='stop'&&s.date==='2026-12-20').map(s=>s.place.id);assert.deepEqual(day.slice(day.indexOf('huisrivier-pass')),['huisrivier-pass','ladismith','barrydale','tradouw-pass','suurbraak','swellendam']);}
assert.equal(firstVisitDay(places.find(p=>p.id==='boulders-beach'),2026),'2026-12-12');

// Subotica, 4 November 2026: sights from the trip photos, in the order of the photos.
assert.deepEqual(outing('subotica').steps.filter(s=>s.kind==='stop'&&!['belgrade','subotica'].includes(s.place.id)).map(s=>s.place.id),['raichle-palace','subotica-korzo','subotica-city-hall','subotica-synagogue','subotica-library']);

// Photo review: Volgograd and Pskov, October 2025; dated Stolby hike.
inTrip('volgograd-oct25',['volgograd','volgograd-motherland','volgograd-pavlov','volgograd-mill','volgograd-panorama','volgograd-station','volgograd-barmaley','volgograd-planetarium']);
assert.equal(firstVisitDay(places.find(p=>p.id==='stolby'),2025),'2025-08-03');
assert.equal(firstVisitDay(places.find(p=>p.id==='pskov'),2025),'2025-10-17');

// Photo review, August 2025: Krasnoyarsk and the Volga cities.
inTrip('archive-stolby',['krasnoyarsk-paraskeva','stolby-perya','tsar-fish-viewpoint','krasnoyarsk-dam']);
inTrip('nizhny-kazan-aug25',['nizhny','nizhny-avtozavodskaya','nizhny-kremlin','nizhny-state-bank','tolyatti','kazan','kazan-old-tatar','kazan-marjani','kazan-kremlin','kulsharif','kazan-suyumbike']);
assert.equal(firstVisitDay(places.find(p=>p.id==='kazan'),2025),'2025-08-16');

// Google Photos, 27–30 July 2023: Antalya with Perge and the Düden waterfall.
inTrip('antalya-jul23',['antalya-hadrian-gate','antalya-kaleici','antalya-konyaalti','antalya-friendship-park','perge','perge-stadium','duden-upper']);
assert.equal(firstVisitDay(places.find(p=>p.id==='antalya'),2023),'2023-07-27');assert.equal(firstVisitDay(places.find(p=>p.id==='antalya'),2026),'2026-01-08');

// Google Photos, 8–12 May 2025: Almaty, Charyn canyon, Turgen and Issyk.
inTrip('archive-almaty25',['almaty','medeu','shymbulak','charyn','medvezhy-falls','issyk-lake','ascension-cathedral','glory-memorial','almaty-officers-house','hotel-kazakhstan','kok-tobe','zhibek-zholy-metro','green-bazaar-almaty','kbtu-almaty']);
assert.deepEqual(outing('archive-almaty25').flights.map(f=>f.to),['ALA','LED']);

// Google Photos, 8–12 October 2025: one trip along the Bulgarian coast and to Sofia.
const bulgaria25=outing('bulgaria-oct25');
assert.deepEqual(bulgaria25.flights.map(f=>f.to),['IST','VAR','SOF','SAW','LED']);
inTrip('bulgaria-oct25',['sunnybeach','burgas-pier','nesebar-stephen','varna-cathedral','sofia-serdica','sofia-library']);
{const order=bulgaria25.steps.map(s=>s.kind==='flight'?s.flight.to:s.place.id);assert(order.indexOf('VAR')<order.indexOf('burgas')&&order.indexOf('varna-st-nicholas')<order.indexOf('SOF')&&order.indexOf('SOF')<order.indexOf('sofia')&&order.indexOf('sofia-library')<order.indexOf('SAW'));}
assert.equal(firstVisitDay(sofia,2025),'2025-10-12');

// Google Photos, 14–16 September 2024: sights inside Shanghai, in local time.
assert.deepEqual(outing('archive-shanghai24').steps.filter(s=>s.kind==='stop'&&s.place.id!=='shanghai'&&s.place.id!=='tianshan-tea-city').map(s=>s.place.id),['shanghai-maglev','shanghai-bund','shanghai-union-building','shanghai-customs-house','yuyuan-garden','huxinting','yuyuan-bazaar','shanghai-union-church','shanghai-motocross','jade-buddha-temple','nanjing-road','shanghai-bund']);

// Google Photos, 29 April – 24 May 2026: Kazakhstan, Vietnam and China, one trip in local time.
const asia=outing('asia'),asiaIds=asia.steps.filter(s=>s.kind==='stop').map(s=>s.place.id);
assert.deepEqual(asia.flights.map(f=>f.to),['ALA','ALA','KUL','DAD','HAN','TFU','LED']);
inTrip('asia',['oi-qaragai','kazpotrebsoyuz','talgar-pass','karaganda-mosque','temirtau-palace','hai-van-pass','hue-ngo-mon','golden-bridge-bana','cu-lao-cham','titov-island','trang-an','hanoi-flag-tower','tran-quoc','medeu','chengdu-panda-base','wangjianglou']);
assert.deepEqual(asiaIds.slice(asiaIds.indexOf('hue'),asiaIds.indexOf('hoian')),['hue','phu-van-lau','hue-ngo-mon','hue-the-to-mieu','banahills','golden-bridge-bana','bana-french-village','bana-linh-chua','marblemountains','am-phu-cave','xa-loi-tower']);
assert.deepEqual(asiaIds.slice(-9),['chongqing','raffles-city-chongqing','chengdu','chengdu-panda-base','chengdu-peoples-park','chengdu-global-center','chengdu-skp','anshun-bridge','wangjianglou']);
assert.equal(firstVisitDay(places.find(p=>p.id==='karaganda'),2026),'2026-05-04');
assert(!outings.some(o=>o.id!=='asia'&&o.from<'2026-05-25'&&o.to>'2026-04-28'),'Nothing of these days is left outside the trip');

// Google Photos, 23 December 2023 – 7 January 2024: one New Year trip across Dubai, Paris, Britain, Toulouse and Amsterdam.
inTrip('archive-newyear',['dubai','museum-of-future','paris','champs-elysees','london','cutty-sark','windsor-castle','eton','kew-gardens','british-museum','edinburgh','calton-hill','toulouse','aeroscopia','amsterdam','rijksmuseum','st-matthias-richmond','st-barnabas-pimlico']);
assert.deepEqual(outing('archive-newyear').flights.map(f=>f.to),['DXB','CDG','LTN','TLS','AMS','TMP','TLL']);
assert.equal(firstVisitDay(places.find(p=>p.id==='edinburgh'),2024),'2024-01-04');assert.equal(firstVisitDay(places.find(p=>p.id==='toulouse'),2024),'2024-01-06');

// Google Photos, 20 December 2025 – 12 January 2026: one winter trip from Istanbul to Antalya.
const winter=outing('winter');
assert.deepEqual(winter.flights.map(f=>f.to),['IST','LCA','SOF','BER','OTP','BEG','ESB','AYT','SAW','LED']);
inTrip('winter',['topkapi','nesebar-pantocrator','burgas-cathedral','sofia-rotunda','limassol-castle','nicosia-chrysaliniotissa','cape-apostolos-andreas','larnaca-lazarus','petra-tou-romiou','edro-iii','berlin-reichstag','berlin-stasi-museum','bucharest-stavropoleos','belgrade','duden-upper','duden-lower']);
{const order=winter.steps.map(s=>s.kind==='flight'?s.flight.to:s.place.id),route=['IST','istanbul','nesebar','burgas-cathedral','sofia-ndk','LCA','limassol','nicosia','cape-apostolos-andreas','karpas-golden-beach','larnaca-lazarus','paphos','edro-iii','BER','berlin-cathedral','berlin-pfingstkirche','OTP','bucharest-cec','BEG','belgrade','AYT','duden-upper','candir-river','karacaoren','duden-lower','SAW','LED'];
  route.reduce((at,id)=>{const next=order.indexOf(id);assert(next>at,'Winter trip: '+id+' is out of order');return next;},-1);}
assert.equal(firstVisitDay(places.find(p=>p.id==='paphos'),2026),'2026-01-02');assert.equal(firstVisitDay(places.find(p=>p.id==='north-cyprus'),2026),'2026-01-01');

// Google Photos, 28 August – 10 September 2023: China, Hong Kong, Japan and Macau are one trip, in local time.
const china23=outing('archive-china-hk23'),china23Ids=china23.steps.filter(s=>s.kind==='stop').map(s=>s.place.id);
assert.deepEqual(china23.flights.map(f=>f.to),['PEK','HKG','NRT','HKG','PEK','LED']);assert.equal(outing('archive-hk-macau23'),undefined);
inTrip('archive-china-hk23',['mao-mausoleum','hk-tst-promenade','hk-monster-building','sensoji','tokyo-tower','osaka-castle','fushimi-inari','kiyomizudera','take-no-michi','kobe-oji-zoo','nara-park','osaka-tempozan','macau-st-paul','macau-tower','hk-statue-square','hk-street-opera']);
assert.deepEqual(china23Ids.filter(id=>['tokyo','osaka','kyoto','muko','kobe','nara','macau'].includes(id)),['tokyo','osaka','kyoto','muko','osaka','kobe','nara','macau']);
inTrip('archive-shanghai24',['tianshan-tea-city']);assert.equal(firstVisitDay(places.find(p=>p.id==='tianshan-tea-city'),2024),'2024-09-16');
// Merged duplicates: one place has one marker.
for(const id of ['almaty-government-house','sevanavank','itsukushima-torii'])assert(!places.some(p=>p.id===id),id+' was merged into another place');
for(const [id,days] of [['kbtu-almaty',['2022-08-23','2025-05-11','2026-05-02']],['sevan',['2024-04-30']],['itsukushima',['2024-03-31','2024-12-03']]])assert.deepEqual(history.visits.filter(v=>v.place===id).map(v=>v.from).sort(),days);
