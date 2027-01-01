import L from 'leaflet';
import './routes.css';
import { NearView } from './near';
import { places, months, type Place, type Region } from './data';
import { airports, flights, groundLegs, trips, stopDates, node, shortDate, monthMatches, inWindow, flightPath, availableYears, flightYearMatches, flightDestination, flightArrivalDate, placeYearMatches, placeMonthMatches, stopYearMatches, flightGaps, type Flight, type GroundLeg } from './journey';

const latlng = (coords: [number,number]): L.LatLngTuple => [coords[1],coords[0]];
const counted=(n:number,forms:[string,string,string])=>`${n} ${forms[n%100>=11&&n%100<=14?2:n%10===1?0:n%10>=2&&n%10<=4?1:2]}`;
const escape = (text: string) => text.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
export function initJourney(map: L.Map, setInstantly: (change: ()=>void)=>void, leaveOverview: ()=>void, panelToggled: ()=>void, openPlace: (place: Place)=>void, changed: (reset: boolean)=>void) {
  let year=0,month=0,region: Region|'all'='all',tripId='',showFlights=true,showGround=true,showAirports=true,includeReview=false,tab='route',selected='';
  const layer=L.featureGroup().addTo(map);
  const lineLayers=new Map<string,L.Polyline[]>();
  const airportLayer=L.featureGroup().addTo(map);
  // Lines that come back into view are drawn last, so lift the chosen route above them again.
  const nearLines=new NearView(map,layer,()=>lineLayers.get(selected)?.forEach(line=>{if(layer.hasLayer(line))line.bringToFront();})),nearAirports=new NearView(map,airportLayer);
  function addLines(id: string,lines: L.Polyline[]) {lineLayers.set(id,lines);for(const line of lines) nearLines.add(line);}
  let filteredFlights: Flight[]=[], filteredLegs: GroundLeg[]=[];
  let routeBounds=L.latLngBounds([]);
  const shell=document.createElement('aside');shell.className='route-panel';shell.id='route-panel';shell.setAttribute('aria-label','Маршруты за всё время');
  shell.innerHTML=`<div class="route-panel-heading"><h2>Маршруты</h2><button id="close-routes" aria-label="Скрыть маршруты" type="button">×</button></div><div class="route-filters"><label class="year-filter">Год<select id="year-filter"><option value="0">За всё время</option>${availableYears.map(y=>`<option value="${y}">${y}</option>`).join('')}</select></label><label>Месяц<select id="month-filter"><option value="0">Весь год</option>${months.map((m,i)=>`<option value="${i+1}">${m}</option>`).join('')}</select></label><label>Регион<select id="region-filter"><option value="all">Все регионы</option>${['Европа','Азия','Америка','Африка','Океания'].map(r=>`<option>${r}</option>`).join('')}</select></label><button type="button" id="reset-filters">Сбросить</button></div>`;
  const strip=document.createElement('div');strip.className='journey-strip';
  strip.innerHTML=`<label class="trip-filter"><span>Поездка</span><select id="trip-filter"><option value="">Все маршруты</option>${trips.map(t=>`<option value="${t.id}">${t.name} · ${t.from.slice(0,4)}${t.to.slice(0,4)!==t.from.slice(0,4)?'–'+t.to.slice(0,4):''}</option>`).join('')}</select></label><div class="layer-switches" role="group" aria-label="Слои маршрута"><label><input type="checkbox" id="show-flights" checked><i class="line-key flight-key"></i>Перелёты</label><label><input type="checkbox" id="show-ground" checked><i class="line-key ground-key"></i>Связи мест</label><label><input type="checkbox" id="show-airports" checked><i class="airport-key"></i>Аэропорты</label><label><input type="checkbox" id="show-review">Предположения</label></div>`;
  shell.append(strip);
  const panel=document.createElement('section');panel.className='itinerary-section';
  panel.innerHTML=`<div class="itinerary-heading"><h2>Хронология</h2><span id="itinerary-range"></span></div><div class="itinerary-tabs" role="group" aria-label="Содержимое хронологии"><button data-itinerary-tab="route" aria-pressed="true">Маршрут</button><button data-itinerary-tab="places" aria-pressed="false">Места</button></div><p class="itinerary-help" id="itinerary-help"></p><div class="itinerary-list" id="itinerary-list"></div><details class="quality-details"><summary>Что ещё требует уточнения</summary><p>Гродно в апреле и Ташкент в феврале 2026 года требуют перепроверки. Скачанные картинки и конфликтующие геометки (например, псковская крепость с меткой Озерков) не создают посещений. Дни визитов на Северный Кипр, в Хюэ, Хойан, Халонг и Ниньбинь пока не установлены.</p><p>История местоположений покрывает 3 октября – 31 декабря 2026 года. У неё есть пропуски и ошибки определения транспорта. До октября порядок наземных остановок восстановлен только там, где известны даты фото.</p></details>`;
  const coverage=document.createElement('p');coverage.className='source-coverage';coverage.textContent='Flighty: 2016–2026. Фото: подтверждения с 2018. Telegram: личные рассказы. Хронология: октябрь–декабрь 2026. Аэропорт не означает посещение города. Даты и времена в Flighty заполнены не для всех рейсов.';shell.append(coverage);
  const gaps=document.createElement('details');gaps.className='quality-details';gaps.id='flight-gaps';
  shell.append(panel);shell.append(gaps);document.querySelector('#view-map')!.append(shell);
  const toggle=document.createElement('button');toggle.className='route-toggle-button';toggle.type='button';toggle.textContent='Маршруты';toggle.setAttribute('aria-controls','route-panel');toggle.setAttribute('aria-expanded','true');document.querySelector('#view-map')!.append(toggle);
  const pointsOnly=document.createElement('label');pointsOnly.className='points-only';pointsOnly.innerHTML='<input type="checkbox" role="switch" id="points-only">Только точки';toggle.after(pointsOnly);
  // Popups open clear of the buttons in the corner and of the panel.
  const popupSpace={autoPanPaddingTopLeft:L.point(10,70),autoPanPaddingBottomRight:L.point(10,40)};
  function showPanel(show: boolean){shell.hidden=!show;popupSpace.autoPanPaddingTopLeft.y=window.innerHeight>500?118:70;popupSpace.autoPanPaddingBottomRight.x=show&&window.innerWidth>720?380:10;toggle.setAttribute('aria-expanded',String(show));}
  const narrowPanel=window.matchMedia('(max-width:720px),(max-height:500px)');showPanel(!narrowPanel.matches);narrowPanel.addEventListener('change',()=>showPanel(!narrowPanel.matches));
  toggle.addEventListener('click',()=>{showPanel(shell.hidden);panelToggled();});shell.querySelector('#close-routes')!.addEventListener('click',()=>{showPanel(false);panelToggled();});
  const footer=document.createElement('div');footer.className='map-route-footer';footer.innerHTML='<span id="route-summary"></span><span>Линии схематичны · точный трек не записан</span>';shell.append(footer);
  const tripSelect=strip.querySelector<HTMLSelectElement>('#trip-filter')!;
  const list=panel.querySelector<HTMLDivElement>('#itinerary-list')!;
  tripSelect.addEventListener('change',()=>{tripId=tripSelect.value;if(tripId)(shell.querySelector('#year-filter') as HTMLSelectElement).value=currentTrip()!.from.slice(0,4)===currentTrip()!.to.slice(0,4)?currentTrip()!.from.slice(0,4):'0';selected='';shell.scrollTop=0;list.scrollTop=0;changed(true);});
  shell.querySelector('#year-filter')!.addEventListener('change',()=>{tripId='';tripSelect.value='';selected='';shell.scrollTop=0;changed(true);});
  shell.querySelector('#month-filter')!.addEventListener('change',()=>changed(false));
  shell.querySelector('#region-filter')!.addEventListener('change',()=>changed(false));
  shell.querySelector('#reset-filters')!.addEventListener('click',()=>{(shell.querySelector('#year-filter') as HTMLSelectElement).value='0';includeReview=false;strip.querySelector<HTMLInputElement>('#show-review')!.checked=false;tripId='';tripSelect.value='';selected='';changed(true);});
  // «Только точки» is a shortcut for both line layers, so it always agrees with their checkboxes.
  const flightsBox=strip.querySelector<HTMLInputElement>('#show-flights')!,groundBox=strip.querySelector<HTMLInputElement>('#show-ground')!,pointsOnlyBox=pointsOnly.querySelector('input')!;
  let linesBefore={flights:true,ground:true};
  function showLines(flightsOn: boolean,groundOn: boolean) {
    showFlights=flightsBox.checked=flightsOn;showGround=groundBox.checked=groundOn;pointsOnlyBox.checked=!flightsOn&&!groundOn;
    draw();
  }
  pointsOnlyBox.addEventListener('change',()=>{
    if(pointsOnlyBox.checked){linesBefore={flights:showFlights,ground:showGround};showLines(false,false);}
    else showLines(linesBefore.flights,linesBefore.ground);
  });
  for(const box of [flightsBox,groundBox]) box.addEventListener('change',()=>{linesBefore={flights:true,ground:true};showLines(flightsBox.checked,groundBox.checked);});
  strip.querySelector<HTMLInputElement>('#show-airports')!.addEventListener('change',e=>{showAirports=(e.target as HTMLInputElement).checked;draw();});
  panel.querySelectorAll<HTMLButtonElement>('[data-itinerary-tab]').forEach(b=>b.addEventListener('click',()=>{tab=b.dataset.itineraryTab!;panel.querySelectorAll('[data-itinerary-tab]').forEach(x=>x.setAttribute('aria-pressed',String((x as HTMLElement).dataset.itineraryTab===tab)));renderList();}));
  strip.querySelector<HTMLInputElement>('#show-review')!.addEventListener('change',e=>{includeReview=(e.target as HTMLInputElement).checked;changed(false);});
  const currentTrip=()=>trips.find(t=>t.id===tripId);
  function withinTrip(from: string,to=from) {const t=currentTrip();return !t || inWindow(from,to,t.from,t.to);}
  function matchesPlace(p: Place) {return placeYearMatches(p,year) && (includeReview || p.id!=='grodno') && (!tripId || currentTrip()!.places.includes(p.id));}
  function matchingDates(p: Place) {return (stopDates[p.id]||[]).filter(d=>stopYearMatches(d,year)&&monthMatches(d.from,d.to||d.from,month,year)&&withinTrip(d.from,d.to||d.from));}
  function matchedPlaces() { return places.filter(p=>placeMonthMatches(p,month,year)&&(region==='all'||p.region===region)&&matchesPlace(p)); }
  function routePopup(title: string, date: string, text: string, source: string) {
    return `<div class="route-popup"><h3>${escape(title)}</h3><p class="route-popup-date">${escape(date)}</p><p>${escape(text)}</p><small>${escape(source)}</small></div>`;
  }
  /** Highlights the route; `fit` also brings it into view with its popup. */
  function selectRoute(id: string,fit=true) {
    selected=id;
    for(const [key,lines] of lineLayers) for(const line of lines) {line.setStyle({weight:key===id?4.5:2.2,opacity:key===id?1:.58,color:key===id?'#db8749':key.startsWith('flight')?'#3c85bd':'#218b78'});if(key===id&&layer.hasLayer(line))line.bringToFront();}
    panel.querySelectorAll('[data-route]').forEach(x=>x.setAttribute('aria-pressed',String((x as HTMLElement).dataset.route===id)));
    const lines=lineLayers.get(id);
    if(!fit||!lines?.length) return;
    const flight=filteredFlights.find(f=>f.id===id),leg=filteredLegs.find(l=>l.id===id);
    // Longitudes run on past ±180°, so a Pacific flight is framed as one piece instead of the whole world.
    const points=flight?flightPath(airports[flight.from].coords,airports[flightDestination(flight)].coords):leg?[node(leg.from).coords,node(leg.to).coords]:[];
    if(!points.length) return;
    const middle=flight?latlng(points[Math.floor(points.length/2)]):L.latLngBounds(points.map(latlng)).getCenter();
    if(narrowPanel.matches) showPanel(false); // It would cover the route.
    leaveOverview();
    setInstantly(()=>{map.fitBounds(L.latLngBounds(points.map(latlng)),{paddingTopLeft:[35,40],paddingBottomRight:[window.innerWidth>720&&!shell.hidden?410:35,50],maxZoom:10,animate:false});lines[0].openPopup(middle);});
  }
  function draw() {
    map.closePopup();
    nearLines.clear();nearAirports.clear();lineLayers.clear();routeBounds=L.latLngBounds([]);
    const airportCodes=new Set<string>();
    filteredFlights=flights.filter(f=>!f.canceled&&flightYearMatches(f,year)&&monthMatches(f.date,flightArrivalDate(f),month,year)&&withinTrip(f.date,flightArrivalDate(f))&&(region==='all'||airports[f.from].region===region||airports[flightDestination(f)].region===region));
    filteredLegs=groundLegs.filter(l=>(!year||Number(l.date.slice(0,4))===year)&&monthMatches(l.date,l.endDate||l.date,month,year)&&withinTrip(l.date,l.endDate||l.date)&&(region==='all'||node(l.from).region===region||node(l.to).region===region));
    if(showFlights) for(const f of filteredFlights) {
      airportCodes.add(airports[f.from].canonicalCode);airportCodes.add(airports[flightDestination(f)].canonicalCode);
      routeBounds.extend(latlng(airports[f.from].coords)).extend(latlng(airports[flightDestination(f)].coords));
      const title=`${airports[f.from].city} → ${airports[flightDestination(f)].city}`;
      const popup=routePopup(title,shortDate(f.date),`${f.from} → ${flightDestination(f)} · ${f.flight}. План исходной записи: ${f.from} ${f.scheduledDeparture.slice(11,16)||"время не указано"} → ${f.to} ${f.scheduledArrival.slice(11,16)||"время не указано"} (местное время аэропортов).${f.divertedTo?` В Flighty отмечен уход на ${f.divertedTo}; время прилёта туда не установлено.`:""}`, 'Flighty · геодезическая дуга между аэропортами, не фактическая траектория полёта');
      const path=flightPath(airports[f.from].coords,airports[flightDestination(f)].coords);
      const lines=[0,-360,360,-720,720].map(shift=>L.polyline(path.map(c=>[c[1],c[0]+shift] as L.LatLngTuple),{smoothFactor:.2,color:'#3c85bd',weight:2.2,opacity:.58,className:'flight-route'}).bindTooltip(`${shortDate(f.date)} · ${f.from} → ${flightDestination(f)}`).bindPopup(popup,{maxWidth:300,...popupSpace}).on('click',()=>selectRoute(f.id,false)));
      addLines(f.id,lines);
    }
    if(showGround) for(const l of filteredLegs) {
      const a=node(l.from),b=node(l.to);routeBounds.extend(latlng(a.coords)).extend(latlng(b.coords));
      const title=`${a.name} → ${b.name}`;
      const lines=[0,-360,360,-720,720].map(shift=>L.polyline([[a.coords[1],a.coords[0]+shift],[b.coords[1],b.coords[0]+shift]],{color:'#218b78',weight:2.2,opacity:.7,dashArray:l.source==='history'?'7 5':'2 7',className:'ground-route'}).bindTooltip(`${shortDate(l.date)} · ${title}`).bindPopup(routePopup(title,shortDate(l.date)+(l.endDate?' – '+shortDate(l.endDate):''),l.note,`${l.source==='history'?'История местоположений':l.source==='telegram'?'Личный рассказ в Telegram':'Датированные фотографии'} · ${l.mode}`),{maxWidth:300,...popupSpace}).on('click',()=>selectRoute(l.id,false)));
      addLines(l.id,lines);
    }
    // Airports remain useful when the flight-line layer is switched off.
    filteredFlights.forEach(f=>{airportCodes.add(airports[f.from].canonicalCode);airportCodes.add(airports[flightDestination(f)].canonicalCode);});
    if(showAirports) for(const code of airportCodes) {
      const a=airports[code];routeBounds.extend(latlng(a.coords));
      const records=filteredFlights.filter(f=>airports[f.from].canonicalCode===code||airports[flightDestination(f)].canonicalCode===code);
      const missingArrivals=records.filter(f=>airports[flightDestination(f)].canonicalCode===code&&(!f.scheduledArrival||!!f.divertedTo)).length;
      const description=(a.transferOnly?'Пересадка по последовательности рейсов. Посещение города не подтверждено.':'Аэропорт из журнала перелётов. Наличие рейса не подтверждает выход в город.')+(missingArrivals?' Для '+missingArrivals+' прилётов точная дата не заполнена; вместо неё показана дата записи Flighty.':'');
      const icon=L.divIcon({className:'airport-pin'+(a.transferOnly?' transfer-pin':''),html:'<span></span>',iconSize:[16,16],iconAnchor:[8,8]});
      for(const shift of [0,-360,360,-720,720]) nearAirports.add(L.marker([a.coords[1],a.coords[0]+shift],{icon,title:`${code} · ${a.city}`,alt:`Аэропорт ${code}, ${a.city}`,keyboard:shift===0}).bindTooltip(`${code} · ${a.city}`).bindPopup(routePopup(`${a.city} · ${code}`,[...new Set(records.flatMap(f=>[...(airports[f.from].canonicalCode===code?[f.date]:[]),...(airports[flightDestination(f)].canonicalCode===code?[flightArrivalDate(f)]:[])]))].sort().slice(0,12).map(shortDate).join(', ')+(records.length>12?' · всего '+records.length+' рейсов':''),description,'Координаты аэропорта: OurAirports · '+a.name),{maxWidth:280,...popupSpace}));
    }
    const summary=document.querySelector('#route-summary')!;
    const canceled=flights.filter(f=>f.canceled&&flightYearMatches(f,year)&&monthMatches(f.date,f.date,month,year)).length;
    summary.textContent=`${counted(filteredFlights.length,['перелёт','перелёта','перелётов'])} · ${counted(airportCodes.size,['аэропорт','аэропорта','аэропортов'])} · ${counted(filteredLegs.length,['связь мест','связи мест','связей мест'])}${canceled?' · отменённых скрыто: '+canceled:''}`;
    const holes=flightGaps.filter(g=>(!year||g.after.startsWith(String(year))||g.before.startsWith(String(year)))&&monthMatches(g.after,g.before,month,year)&&withinTrip(g.after,g.before)&&(region==='all'||airports[g.from].region===region||airports[g.to].region===region));
    gaps.innerHTML=`<summary>Пробелы журнала: ${holes.length}</summary><p>Между следующими рейсами меняется аэропорт. Это может быть наземная поездка или отсутствующий рейс; соединительные линии не добавлены.</p>${holes.map(g=>`<p>${shortDate(g.after)} → ${shortDate(g.before)}: ${escape(airports[g.from].city)} (${g.from}) → ${escape(airports[g.to].city)} (${g.to})</p>`).join('')}`;
    document.querySelector('#itinerary-range')!.textContent=currentTrip()?`${shortDate(currentTrip()!.from)} – ${shortDate(currentTrip()!.to)}`:month?`${months[month-1]}${year?' '+year:' · все годы'}`:year?String(year):'2016–2026';
    renderList();if(selected) selectRoute(selected,false);
  }
  function renderList() {
    list.replaceChildren();
    document.querySelector('#itinerary-help')!.textContent=tab==='route'?'Выберите участок, чтобы приблизить его на карте. Стрелки в списке задают направление.':'Даты по фото и истории; интервалы перелётов задают границы поездки. Маркеры городов ориентировочные.';
    if(tab==='route') {
      const items=[...filteredFlights.map((f,i)=>({id:f.id,date:f.date,endDate:flightArrivalDate(f),title:`${airports[f.from].city} → ${airports[flightDestination(f)].city}`,meta:`${f.from} → ${flightDestination(f)} · ${f.flight}`,source:f.divertedTo?'Flighty · уход на '+f.divertedTo:'Flighty',kind:'flight',order:i,enabled:showFlights})),...filteredLegs.map((l,i)=>({id:l.id,date:l.date,endDate:l.endDate||l.date,title:`${node(l.from).name} → ${node(l.to).name}`,meta:l.mode,source:l.source==='history'?'История · связь точек':l.source==='telegram'?'Telegram · связь точек':'Фото · связь точек',kind:'ground',order:1000+i,enabled:showGround}))].sort((a,b)=>a.date.localeCompare(b.date)||a.order-b.order);
      let lastMonth='';
      for(const item of items) {
        const key=item.date.slice(0,7);if(key!==lastMonth) {const h=document.createElement('h3');h.className='timeline-month';h.textContent=months[Number(item.date.slice(5,7))-1]+' '+item.date.slice(0,4);list.append(h);lastMonth=key;}
        const b=document.createElement('button');b.type='button';b.className=`timeline-item ${item.kind}`;b.dataset.route=item.id;b.setAttribute('aria-pressed',String(item.id===selected));b.disabled=!item.enabled;
        b.innerHTML=`<span class="timeline-symbol" aria-hidden="true">${item.kind==='flight'?'✈':'↝'}</span><span><time>${filteredLegs.find(l=>l.id===item.id)?.precision==='window'?'Окно: ':''}${shortDate(item.date)}${item.endDate!==item.date?' – '+shortDate(item.endDate):''}</time><strong>${escape(item.title)}</strong><span class="timeline-meta">${escape(item.meta)}</span><small>${item.source}</small></span>`;
        b.addEventListener('click',()=>selectRoute(item.id));list.append(b);
      }
      if(!items.length) list.innerHTML='<p class="itinerary-empty">Для этого периода нет подходящих перелётов или связей мест. Отменённые рейсы на карту не нанесены.</p>';
    } else {
      const order=(dates: ReturnType<typeof matchingDates>)=>{const d=dates[0];const time=d?.label.match(/\b(\d{1,2}:\d{2})\b/)?.[1];return (d?.from||'2026-99')+'T'+(time?.padStart(5,'0')||'99:99');};
      const sorted=matchedPlaces().map(p=>({p,dates:matchingDates(p)})).sort((a,b)=>order(a.dates).localeCompare(order(b.dates))||a.p.name.localeCompare(b.p.name,'ru'));
      for(const {p,dates} of sorted) {
        const b=document.createElement('button');b.type='button';b.className='timeline-place';b.innerHTML=`<span class="place-dot" aria-hidden="true"></span><span><strong>${escape(p.name)}</strong><span>${dates.length?dates.map(d=>escape(d.label)+(d.uncertain?' · ?':'')).join('<br>'):p.months.map(m=>months[m-1]).join(', ')+' · день и порядок не уточнены'}</span><small>${dates.length?dates.map(d=>escape(d.source)).join('<br>'):p.evidence==='gps'?'Геометки фото':p.evidence==='confirmed'?'Подтверждено владельцем':'Визуальное распознавание фото'}</small></span>`;b.addEventListener('click',()=>openPlace(p));list.append(b);
      }
      if(!sorted.length) list.innerHTML='<p class="itinerary-empty">В этой выборке есть только аэропорты. Они не включены в статистику посещённых городов.</p>';
    }
  }
  return {
    update(m: number,r: Region|'all',y=0) {year=y;month=m;region=r;(shell.querySelector('#year-filter') as HTMLSelectElement).value=String(y);for(const option of tripSelect.options){const t=trips.find(t=>t.id===option.value);option.disabled=!!t&&!!year&&!inWindow(t.from,t.to,`${year}-01-01`,`${year}-12-31`);}(shell.querySelector('#month-filter') as HTMLSelectElement).value=String(m);(shell.querySelector('#region-filter') as HTMLSelectElement).value=r;draw();},
    openAirport(code: string) {if(!showAirports){showAirports=true;strip.querySelector<HTMLInputElement>('#show-airports')!.checked=true;draw();}const a=airports[airports[code].canonicalCode];const marker=nearAirports.all().find(m=>m instanceof L.Marker&&m.options.title===`${a.code} · ${a.city}`) as L.Marker|undefined;if(narrowPanel.matches)showPanel(false);leaveOverview();setInstantly(()=>{map.setView([a.coords[1],a.coords[0]],9,{animate:false});marker?.openPopup();});},
    placeMatches: matchesPlace,
    monthsFor(p: Place) { const t=currentTrip();return p.months.filter(m=>!t||monthMatches(t.from,t.to,m,year)); },
    reset() {tripId='';tripSelect.value='';selected='';},
    bounds:()=>routeBounds,
    hasTrip:()=>!!tripId,
  };
}
