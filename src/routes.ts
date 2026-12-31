import L from 'leaflet';
import './routes.css';
import { places, months, type Place, type Region } from './data';
import { airports, flights, groundLegs, trips, stopDates, node, shortDate, monthMatches, inWindow, flightPath, type Flight, type GroundLeg } from './journey';

const latlng = (coords: [number,number]): L.LatLngTuple => [coords[1],coords[0]];
const escape = (text: string) => text.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
export function initJourney(map: L.Map, setInstantly: (change: ()=>void)=>void, leaveOverview: ()=>void, panelToggled: ()=>void, openPlace: (place: Place)=>void, changed: (reset: boolean)=>void) {
  let month=0,region: Region|'all'='all',tripId='',showFlights=true,showGround=true,showAirports=true,includeReview=false,tab='route',selected='';
  const layer=L.featureGroup().addTo(map);
  const lineLayers=new Map<string,L.Polyline[]>();
  const airportLayer=L.featureGroup().addTo(map);
  let filteredFlights: Flight[]=[], filteredLegs: GroundLeg[]=[];
  let routeBounds=L.latLngBounds([]);
  const shell=document.createElement('aside');shell.className='route-panel';shell.id='route-panel';shell.setAttribute('aria-label','Маршруты 2026');
  shell.innerHTML=`<div class="route-panel-heading"><h2>Маршруты 2026</h2><button id="close-routes" aria-label="Скрыть маршруты" type="button">×</button></div><div class="route-filters"><label>Месяц<select id="month-filter"><option value="0">Весь год</option>${months.map((m,i)=>`<option value="${i+1}">${m}</option>`).join('')}</select></label><label>Регион<select id="region-filter"><option value="all">Все регионы</option>${['Европа','Азия','Америка','Африка'].map(r=>`<option>${r}</option>`).join('')}</select></label><button type="button" id="reset-filters">Сбросить</button></div>`;
  const strip=document.createElement('div');strip.className='journey-strip';
  strip.innerHTML=`<label class="trip-filter"><span>Поездка</span><select id="trip-filter"><option value="">Все поездки за год</option>${trips.map(t=>`<option value="${t.id}">${t.name}</option>`).join('')}</select></label><div class="layer-switches" role="group" aria-label="Слои маршрута"><label><input type="checkbox" id="show-flights" checked><i class="line-key flight-key"></i>Перелёты</label><label><input type="checkbox" id="show-ground" checked><i class="line-key ground-key"></i>Связи мест</label><label><input type="checkbox" id="show-airports" checked><i class="airport-key"></i>Аэропорты</label><label><input type="checkbox" id="show-review">Предположения</label></div>`;
  shell.append(strip);
  const panel=document.createElement('section');panel.className='itinerary-section';
  panel.innerHTML=`<div class="itinerary-heading"><h2>Хронология</h2><span id="itinerary-range"></span></div><div class="itinerary-tabs" role="group" aria-label="Содержимое хронологии"><button data-itinerary-tab="route" aria-pressed="true">Маршрут</button><button data-itinerary-tab="places" aria-pressed="false">Места</button></div><p class="itinerary-help" id="itinerary-help"></p><div class="itinerary-list" id="itinerary-list"></div><details class="quality-details"><summary>Что ещё требует уточнения</summary><p>Гродно в апреле и Ташкент в феврале были распознаны визуально и требуют перепроверки. Дни визитов на Северный Кипр, в Хюэ, Хойан, Халонг и Ниньбинь пока не установлены.</p><p>История местоположений покрывает 3 октября – 31 декабря. У неё есть пропуски и ошибки определения транспорта. До октября порядок наземных остановок восстановлен только там, где известны даты фото.</p></details>`;
  shell.append(panel);document.querySelector('#view-map')!.append(shell);
  const toggle=document.createElement('button');toggle.className='route-toggle-button';toggle.type='button';toggle.textContent='Маршруты';toggle.setAttribute('aria-controls','route-panel');toggle.setAttribute('aria-expanded','true');document.querySelector('#view-map')!.append(toggle);
  // Popups open clear of the buttons in the corner and of the panel.
  const popupSpace={autoPanPaddingTopLeft:L.point(10,70),autoPanPaddingBottomRight:L.point(10,40)};
  function showPanel(show: boolean){shell.hidden=!show;popupSpace.autoPanPaddingBottomRight.x=show&&window.innerWidth>720?380:10;toggle.setAttribute('aria-expanded',String(show));}
  const narrowPanel=window.matchMedia('(max-width:720px),(max-height:500px)');showPanel(!narrowPanel.matches);narrowPanel.addEventListener('change',()=>showPanel(!narrowPanel.matches));
  toggle.addEventListener('click',()=>{showPanel(shell.hidden);panelToggled();});shell.querySelector('#close-routes')!.addEventListener('click',()=>{showPanel(false);panelToggled();});
  const footer=document.createElement('div');footer.className='map-route-footer';footer.innerHTML='<span id="route-summary"></span><span>Линии схематичны · точный трек не записан</span>';shell.append(footer);
  const tripSelect=strip.querySelector<HTMLSelectElement>('#trip-filter')!;
  const list=panel.querySelector<HTMLDivElement>('#itinerary-list')!;
  tripSelect.addEventListener('change',()=>{tripId=tripSelect.value;selected='';shell.scrollTop=0;list.scrollTop=0;changed(true);});
  shell.querySelector('#month-filter')!.addEventListener('change',()=>changed(false));
  shell.querySelector('#region-filter')!.addEventListener('change',()=>changed(false));
  shell.querySelector('#reset-filters')!.addEventListener('click',()=>{includeReview=false;strip.querySelector<HTMLInputElement>('#show-review')!.checked=false;tripId='';tripSelect.value='';selected='';changed(true);});
  strip.querySelector<HTMLInputElement>('#show-flights')!.addEventListener('change',e=>{showFlights=(e.target as HTMLInputElement).checked;draw();});
  strip.querySelector<HTMLInputElement>('#show-ground')!.addEventListener('change',e=>{showGround=(e.target as HTMLInputElement).checked;draw();});
  strip.querySelector<HTMLInputElement>('#show-airports')!.addEventListener('change',e=>{showAirports=(e.target as HTMLInputElement).checked;draw();});
  panel.querySelectorAll<HTMLButtonElement>('[data-itinerary-tab]').forEach(b=>b.addEventListener('click',()=>{tab=b.dataset.itineraryTab!;panel.querySelectorAll('[data-itinerary-tab]').forEach(x=>x.setAttribute('aria-pressed',String((x as HTMLElement).dataset.itineraryTab===tab)));renderList();}));
  strip.querySelector<HTMLInputElement>('#show-review')!.addEventListener('change',e=>{includeReview=(e.target as HTMLInputElement).checked;changed(false);});
  const currentTrip=()=>trips.find(t=>t.id===tripId);
  function withinTrip(from: string,to=from) {const t=currentTrip();return !t || inWindow(from,to,t.from,t.to);}
  function matchesPlace(p: Place) {return (includeReview || p.id!=='grodno') && (!tripId || currentTrip()!.places.includes(p.id));}
  function matchingDates(p: Place) {return (stopDates[p.id]||[]).filter(d=>monthMatches(d.from,d.to||d.from,month)&&withinTrip(d.from,d.to||d.from));}
  function matchedPlaces() { return places.filter(p=>(!month||p.months.includes(month))&&(region==='all'||p.region===region)&&matchesPlace(p)); }
  function routePopup(title: string, date: string, text: string, source: string) {
    return `<div class="route-popup"><h3>${escape(title)}</h3><p class="route-popup-date">${escape(date)}</p><p>${escape(text)}</p><small>${escape(source)}</small></div>`;
  }
  /** Highlights the route; `fit` also brings it into view with its popup. */
  function selectRoute(id: string,fit=true) {
    selected=id;
    for(const [key,lines] of lineLayers) for(const line of lines) {line.setStyle({weight:key===id?4.5:2.2,opacity:key===id?1:.58,color:key===id?'#db8749':key.startsWith('flight')?'#3c85bd':'#218b78'});if(key===id)line.bringToFront();}
    panel.querySelectorAll('[data-route]').forEach(x=>x.setAttribute('aria-pressed',String((x as HTMLElement).dataset.route===id)));
    const lines=lineLayers.get(id);
    if(!fit||!lines?.length) return;
    const flight=filteredFlights.find(f=>f.id===id),leg=filteredLegs.find(l=>l.id===id);
    // Longitudes run on past ±180°, so a Pacific flight is framed as one piece instead of the whole world.
    const points=flight?flightPath(airports[flight.from].coords,airports[flight.to].coords):leg?[node(leg.from).coords,node(leg.to).coords]:[];
    if(!points.length) return;
    const middle=flight?latlng(points[Math.floor(points.length/2)]):L.latLngBounds(points.map(latlng)).getCenter();
    if(narrowPanel.matches) showPanel(false); // It would cover the route.
    leaveOverview();
    setInstantly(()=>{map.fitBounds(L.latLngBounds(points.map(latlng)),{paddingTopLeft:[35,40],paddingBottomRight:[window.innerWidth>720&&!shell.hidden?410:35,50],maxZoom:10,animate:false});lines[0].openPopup(middle);});
  }
  function draw() {
    map.closePopup();
    layer.clearLayers();airportLayer.clearLayers();lineLayers.clear();routeBounds=L.latLngBounds([]);
    const airportCodes=new Set<string>();
    filteredFlights=flights.filter(f=>!f.canceled&&monthMatches(f.date,f.scheduledArrival?.slice(0,10)||f.date,month)&&withinTrip(f.date,f.scheduledArrival?.slice(0,10)||f.date)&&(region==='all'||airports[f.from].region===region||airports[f.to].region===region));
    filteredLegs=groundLegs.filter(l=>monthMatches(l.date,l.endDate||l.date,month)&&withinTrip(l.date,l.endDate||l.date)&&(region==='all'||node(l.from).region===region||node(l.to).region===region));
    if(showFlights) for(const f of filteredFlights) {
      airportCodes.add(f.from);airportCodes.add(f.to);
      routeBounds.extend(latlng(airports[f.from].coords)).extend(latlng(airports[f.to].coords));
      const title=`${airports[f.from].city} → ${airports[f.to].city}`;
      const popup=routePopup(title,shortDate(f.date),`${f.from} → ${f.to} · ${f.flight}. ${f.scheduledDeparture.slice(11,16)} → ${f.scheduledArrival.slice(11,16)} — плановое местное время аэропортов.`, 'Flighty · геодезическая дуга между аэропортами, не фактическая траектория полёта');
      const lines=[0,-360,360,-720,720].map(shift=>L.polyline(flightPath(airports[f.from].coords,airports[f.to].coords).map(c=>[c[1],c[0]+shift] as L.LatLngTuple),{smoothFactor:.2,color:'#3c85bd',weight:2.2,opacity:.58,className:'flight-route'}).bindTooltip(`${shortDate(f.date)} · ${f.from} → ${f.to}`).bindPopup(popup,{maxWidth:300,...popupSpace}).on('click',()=>selectRoute(f.id,false)).addTo(layer));
      lineLayers.set(f.id,lines);
    }
    if(showGround) for(const l of filteredLegs) {
      const a=node(l.from),b=node(l.to);routeBounds.extend(latlng(a.coords)).extend(latlng(b.coords));
      const title=`${a.name} → ${b.name}`;
      const lines=[0,-360,360,-720,720].map(shift=>L.polyline([[a.coords[1],a.coords[0]+shift],[b.coords[1],b.coords[0]+shift]],{color:'#218b78',weight:2.2,opacity:.7,dashArray:l.source==='history'?'7 5':'2 7',className:'ground-route'}).bindTooltip(`${shortDate(l.date)} · ${title}`).bindPopup(routePopup(title,shortDate(l.date)+(l.endDate?' – '+shortDate(l.endDate):''),l.note,`${l.source==='history'?'История местоположений':'Датированные фотографии'} · ${l.mode}`),{maxWidth:300,...popupSpace}).on('click',()=>selectRoute(l.id,false)).addTo(layer));
      lineLayers.set(l.id,lines);
    }
    // Airports remain useful when the flight-line layer is switched off.
    filteredFlights.forEach(f=>{airportCodes.add(f.from);airportCodes.add(f.to);});
    if(showAirports) for(const code of airportCodes) {
      const a=airports[code];routeBounds.extend(latlng(a.coords));
      const records=filteredFlights.filter(f=>f.from===code||f.to===code);
      const description=a.transferOnly?'Пересадка по последовательности рейсов. Посещение города не подтверждено.':'Аэропорт из журнала перелётов. Наличие рейса не подтверждает выход в город.';
      const icon=L.divIcon({className:'airport-pin'+(a.transferOnly?' transfer-pin':''),html:'<span></span>',iconSize:[16,16],iconAnchor:[8,8]});
      for(const shift of [0,-360,360,-720,720]) L.marker([a.coords[1],a.coords[0]+shift],{icon,title:`${code} · ${a.city}`,alt:`Аэропорт ${code}, ${a.city}`,keyboard:shift===0}).bindTooltip(`${code} · ${a.city}`).bindPopup(routePopup(`${a.city} · ${code}`,records.map(f=>shortDate(f.date)).filter((v,i,a)=>a.indexOf(v)===i).join(', '),description,'Координаты аэропорта: OurAirports · '+a.name),{maxWidth:280,...popupSpace}).addTo(airportLayer);
    }
    const summary=document.querySelector('#route-summary')!;
    summary.textContent=`${filteredFlights.length} перелётов · ${filteredLegs.length} связей мест`;
    document.querySelector('#itinerary-range')!.textContent=currentTrip()?`${shortDate(currentTrip()!.from)} – ${shortDate(currentTrip()!.to)}`:month?`${months[month-1]} 2026`:'2026';
    renderList();if(selected) selectRoute(selected,false);
  }
  function renderList() {
    list.replaceChildren();
    document.querySelector('#itinerary-help')!.textContent=tab==='route'?'Выберите участок, чтобы приблизить его на карте. Стрелки в списке задают направление.':'Даты по фото и истории; интервалы перелётов задают границы поездки. Маркеры городов ориентировочные.';
    if(tab==='route') {
      const items=[...filteredFlights.map((f,i)=>({id:f.id,date:f.date,endDate:f.scheduledArrival.slice(0,10),title:`${airports[f.from].city} → ${airports[f.to].city}`,meta:`${f.from} → ${f.to} · ${f.flight}`,source:'Flighty',kind:'flight',order:i,enabled:showFlights})),...filteredLegs.map((l,i)=>({id:l.id,date:l.date,endDate:l.endDate||l.date,title:`${node(l.from).name} → ${node(l.to).name}`,meta:l.mode,source:l.source==='history'?'История · связь точек':'Фото · связь точек',kind:'ground',order:100+i,enabled:showGround}))].sort((a,b)=>a.date.localeCompare(b.date)||a.order-b.order);
      let lastMonth='';
      for(const item of items) {
        const key=item.date.slice(0,7);if(key!==lastMonth) {const h=document.createElement('h3');h.className='timeline-month';h.textContent=months[Number(item.date.slice(5,7))-1];list.append(h);lastMonth=key;}
        const b=document.createElement('button');b.type='button';b.className=`timeline-item ${item.kind}`;b.dataset.route=item.id;b.setAttribute('aria-pressed',String(item.id===selected));b.disabled=!item.enabled;
        b.innerHTML=`<span class="timeline-symbol" aria-hidden="true">${item.kind==='flight'?'✈':'↝'}</span><span><time>${shortDate(item.date)}${item.endDate!==item.date?' – '+shortDate(item.endDate):''}</time><strong>${escape(item.title)}</strong><span class="timeline-meta">${escape(item.meta)}</span><small>${item.source}</small></span>`;
        b.addEventListener('click',()=>selectRoute(item.id));list.append(b);
      }
      if(!items.length) list.innerHTML='<p class="itinerary-empty">Для выбранной поездки пока известны только места. Откройте вкладку «Места»: их порядок ещё не установлен.</p>';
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
    update(m: number,r: Region|'all') {month=m;region=r;(shell.querySelector('#month-filter') as HTMLSelectElement).value=String(m);(shell.querySelector('#region-filter') as HTMLSelectElement).value=r;draw();},
    placeMatches: matchesPlace,
    monthsFor(p: Place) { const t=currentTrip();return p.months.filter(m=>!t||monthMatches(t.from,t.to,m)); },
    reset() {tripId='';tripSelect.value='';selected='';},
    bounds:()=>routeBounds,
    hasTrip:()=>!!tripId,
  };
}
