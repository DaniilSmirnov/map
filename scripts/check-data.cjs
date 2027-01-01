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
const {airports,flights,groundLegs,trips,node,flightPath,monthMatches,stopDates,airportSummary,flightYearMatches,placeYearMatches,flightGaps,sourceCoverage,flightDestination,flightArrivalDate,firstVisitDay}=load('src/journey.ts');
const {places}=load('src/data.ts');
assert.equal(flights.length,264);assert.equal(Object.keys(airports).length,100);
assert.equal(flights.filter(f=>!f.canceled).length,263);assert.equal(flights.filter(f=>f.canceled).length,1);
assert.equal(airportSummary().length,99);assert.deepEqual(airports.TSE.coords,airports.NQZ.coords);assert.equal(airports.TSE.canonicalCode,"NQZ");
assert.equal(flights.filter(f=>flightYearMatches(f,2026)&&!f.canceled).length,51);
assert.equal(airportSummary(2020).length,0);
assert.equal(sourceCoverage.sources.timeline.from,"2026-10-03");assert.equal(sourceCoverage.sources.timeline.to,"2026-12-31");
assert.equal(new Set(flights.map(f=>f.id)).size,264);
assert.equal(new Set(places.map(p=>p.id)).size,places.length);
for(const p of places) {const day=firstVisitDay(p);if(day) {assert.match(day,/^2026-\d\d-\d\d$/);assert.equal(Number(day.slice(5,7)),p.months[0],`${p.id}: first day is outside its first month`);}}
assert.equal(firstVisitDay(places.find(p=>p.id==='hue')),null);assert.equal(firstVisitDay(places.find(p=>p.id==='tashkent')),'2026-07-11');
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
assert.deepEqual(places.find(p=>p.id==='almaty').months,[4,5]);
assert.deepEqual(places.find(p=>p.id==='tashkent').months,[7]);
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
console.log(`Validated ${flights.length} flight records, ${airportSummary().length} physical airports, ${groundLegs.length} dated connections and ${trips.length} trips; privacy fields and dateline geometry checked.`);
