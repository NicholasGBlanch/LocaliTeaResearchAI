import {loadCountry,createCountryLayers,toFeatureCollection} from './country-adapter.js';

const C=window.AtlasCore,$=id=>document.getElementById(id),nf=new Intl.NumberFormat('en-US');
const nameOrder=new Intl.Collator('en',{sensitivity:'base',numeric:true});
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches,NATIONAL_BOUNDS=[[41.58,87.73],[52.15,119.94]],PAGE_SIZE=8;
let country,db,places=[],eligible=[],majorPlaces=[],clusterIndex,countryLayers,selected=null,page=0,searchTimer,drawQueued=false,hitTargets=[];
let airportLayer,railwayLayer,stationLayer,railwayPromise,rangeTimer;
const map=L.map('map',{zoomControl:false,minZoom:3,maxZoom:19,zoomSnap:.25,preferCanvas:true});
map.attributionControl.setPrefix(false);
map.attributionControl.addAttribution('Boundaries: NSO / OCHA · Places & rails: © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OSM contributors</a> / GeoNames');
L.control.zoom({position:'topright'}).addTo(map);L.control.scale({position:'bottomleft',imperial:false,maxWidth:100}).addTo(map);
map.fitBounds(NATIONAL_BOUNDS,{paddingTopLeft:[30,85],paddingBottomRight:[35,145],animate:false});
map.createPane('railways').style.zIndex=340;map.createPane('stations').style.zIndex=410;
const canvas=document.createElement('canvas');canvas.className='atlas-markers';canvas.setAttribute('aria-hidden','true');$('map').appendChild(canvas);const ctx=canvas.getContext('2d');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function link(url,label,cls=''){const safe=C.safeUrl(url);return safe?`<a href="${esc(safe)}" target="_blank" rel="noopener noreferrer" class="${cls}">${esc(label)}</a>`:'';}
function toast(message){$('toast').textContent=message;$('toast').hidden=false;clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('toast').hidden=true,5000);}
function filters(){return {query:$('search').value,minPopulation:Number($('minPopulation').value),maxPopulation:Number($('maxPopulation').value),showUnknown:$('unknownFilter').checked,canton:$('cantonFilter').value,language:$('languageFilter').value,airportTypes:{international:$('internationalType').checked,domestic:$('domesticType').checked},travel:$('travelFilter').checked?document.querySelector('input[name="travelMode"]:checked').value:'off'};}
function updateRange(changed){
  let min=Number($('minPopulation').value),max=Number($('maxPopulation').value);
  min=Number.isFinite(min)?Math.min(1999999,Math.max(0,Math.round(min))):0;
  max=Number.isFinite(max)?Math.min(2000000,Math.max(1,Math.round(max))):2000000;
  if(min>=max){if(changed==='max')max=Math.min(2000000,min+1);else min=Math.max(0,max-1);}
  $('minPopulation').value=min;$('maxPopulation').value=max;$('minSlider').value=min;$('maxSlider').value=max;
  $('rangeFill').style.left=min/20000+'%';$('rangeFill').style.right=(100-max/20000)+'%';
  $('minSlider').setAttribute('aria-valuetext','Above '+nf.format(min));$('maxSlider').setAttribute('aria-valuetext','Below '+nf.format(max));
  document.querySelectorAll('[data-min]').forEach(b=>b.classList.toggle('active',Number(b.dataset.min)===min&&max===2000000&&!$('unknownFilter').checked));
}
function scheduleDraw(){if(!drawQueued){drawQueued=true;requestAnimationFrame(()=>{drawQueued=false;draw();});}}
function draw(){
  const size=map.getSize(),dpr=Math.min(devicePixelRatio||1,2);
  if(canvas.width!==Math.round(size.x*dpr)||canvas.height!==Math.round(size.y*dpr)){canvas.width=Math.round(size.x*dpr);canvas.height=Math.round(size.y*dpr);canvas.style.width=size.x+'px';canvas.style.height=size.y+'px';}
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,size.x,size.y);hitTargets=[];
  if(!clusterIndex)return;
  const b=map.getBounds(),features=clusterIndex.getClusters([Math.max(-180,b.getWest()),Math.max(-85,b.getSouth()),Math.min(180,b.getEast()),Math.min(85,b.getNorth())],Math.floor(map.getZoom()));
  for(const p of majorPlaces)if(b.pad(.15).contains([p.lat,p.lon]))features.push({geometry:{coordinates:[p.lon,p.lat]},properties:{i:p.index}});
  const labels=[];
  for(const f of features){
    const pt=map.latLngToContainerPoint([f.geometry.coordinates[1],f.geometry.coordinates[0]]),cluster=!!f.properties.cluster;
    if(pt.x<-40||pt.x>size.x+40||pt.y<-40||pt.y>size.y+40)continue;
    let radius;
    if(cluster){
      const n=f.properties.point_count;radius=n>999?20:n>99?17:14;
      ctx.beginPath();ctx.arc(pt.x,pt.y,radius,0,Math.PI*2);ctx.fillStyle='#ffffffee';ctx.fill();ctx.strokeStyle='#7d9173';ctx.lineWidth=1.3;ctx.stroke();ctx.fillStyle='#647b56';ctx.font='600 10px "DM Sans",sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(n>=1000?(n/1000).toFixed(1)+'k':String(n),pt.x,pt.y+.4);
    }else{
      const p=places[f.properties.i],n=p.population.value;radius=n>100000?5.5:n>50000?4.8:map.getZoom()<10?3.5:4.4;
      ctx.beginPath();ctx.arc(pt.x,pt.y,radius,0,Math.PI*2);ctx.fillStyle=n===null?'#a0aa98':'#5b7350';ctx.fill();ctx.strokeStyle='#fff';ctx.lineWidth=1.6;ctx.stroke();
      if(n>100000||n>50000&&map.getZoom()>=8||map.getZoom()>=12&&eligible.length<100)labels.push({p,pt,radius});
    }
    hitTargets.push({x:pt.x,y:pt.y,r:radius,f});
  }
  const labelBoxes=[];
  labels.sort((a,b)=>(b.p.population.value||0)-(a.p.population.value||0));
  for(const {p,pt,radius}of labels){
    ctx.font='600 11px "DM Sans",sans-serif';const width=Math.max(ctx.measureText(p.name).width,45)+8,height=p.population.value>100000?31:19;
    const choices=[[pt.x+radius+5,pt.y-14],[pt.x-width-radius-5,pt.y-14],[pt.x+radius+5,pt.y+7],[pt.x-width-radius-5,pt.y+7],[pt.x-width/2,pt.y-40],[pt.x-width/2,pt.y+15]];
    const box=choices.map(([x,y])=>({x,y,w:width,h:height})).find(q=>q.x>5&&q.y>5&&q.x+q.w<size.x-5&&q.y+q.h<size.y-5&&!labelBoxes.some(a=>q.x<a.x+a.w+5&&q.x+q.w+5>a.x&&q.y<a.y+a.h+3&&q.y+q.h+3>a.y));
    if(!box)continue;labelBoxes.push(box);ctx.textAlign='left';ctx.textBaseline='top';ctx.lineJoin='round';ctx.lineWidth=3.5;ctx.strokeStyle='#f8faf3ee';ctx.strokeText(p.name,box.x+3,box.y+2);ctx.fillStyle='#657b58';ctx.fillText(p.name,box.x+3,box.y+2);
    if(p.population.value>100000){ctx.font='9px "DM Sans",sans-serif';ctx.lineWidth=3;ctx.strokeText(nf.format(p.population.value),box.x+3,box.y+17);ctx.fillStyle='#94a486';ctx.fillText(nf.format(p.population.value),box.x+3,box.y+17);}
  }
  if(selected){const pt=map.latLngToContainerPoint([selected.lat,selected.lon]);ctx.beginPath();ctx.arc(pt.x,pt.y,11,0,Math.PI*2);ctx.strokeStyle='#a95a4d';ctx.lineWidth=2;ctx.stroke();}
}
function rebuild(){
  if(!db)return;
  const f=filters();for(const p of places)p.transport=C.transportFact(p,country.access,f.airportTypes);eligible=places.filter(p=>C.matches(p,f));
  if(selected&&!eligible.some(p=>p.id===selected.id))closePlace(false);
  majorPlaces=eligible.filter(p=>p.population.value>100000);
  // Major cities stay individual at every zoom, including the opening view.
  clusterIndex=new Supercluster({radius:35,maxZoom:18}).load(eligible.filter(p=>!(p.population.value>100000)).map(p=>({type:'Feature',properties:{i:p.index},geometry:{type:'Point',coordinates:[p.lon,p.lat]}})));
  countryLayers.setVisiblePlaces(eligible);page=0;renderResults();scheduleDraw();
  const unknown=eligible.filter(p=>p.population.value===null).length;
  $('mapStatus').textContent=nf.format(eligible.length)+(eligible.length===1?' place':' places')+(unknown?' · '+nf.format(unknown)+' unknown population':'');
  $('mapHelp').textContent=eligible.length===country.manifest.coverage.initialCities&&f.minPopulation===100000&&f.maxPopulation===2000000&&f.travel==='off'&&!f.query?country.manifest.coverage.initialCities+' cities over 100,000. Adjust the range to explore more.':'Click a place for its population, languages, history and transport access.';
}
function renderResults(){
  const query=$('search').value,results=[...eligible].sort((a,b)=>(query?C.score(a,query)-C.score(b,query):0)||(b.population.value??-1)-(a.population.value??-1)||nameOrder.compare(a.name,b.name));
  const pages=Math.max(1,Math.ceil(results.length/PAGE_SIZE));page=Math.min(page,pages-1);
  $('resultsTitle').textContent=nf.format(results.length)+' matching '+(results.length===1?'place':'places');$('pagination').hidden=results.length<=PAGE_SIZE;
  $('pageLabel').textContent=`${page*PAGE_SIZE+1}–${Math.min((page+1)*PAGE_SIZE,results.length)} of ${nf.format(results.length)}`;$('prevPage').disabled=page===0;$('nextPage').disabled=page>=pages-1;
  const shown=results.slice(page*PAGE_SIZE,(page+1)*PAGE_SIZE);
  $('resultList').innerHTML=shown.length?shown.map(p=>`<button class="place-result ${selected?.id===p.id?'selected':''}" data-place="${p.index}"><span class="result-dot"></span><span class="result-text"><span class="result-name">${esc(p.name)}</span><span class="result-meta">${p.nameMn?esc(p.nameMn)+' · ':''}${esc(db.meta.cantons[p.canton])}</span></span><span class="result-population">${p.population.value===null?'Unknown':nf.format(p.population.value)}</span></button>`).join(''):`<div class="empty-state">No places match these filters.<br>Search works within your population and travel settings.${query?'<br><button class="text-button" data-expand-population>Search all population records</button>':''}</div>`;
  $('resultList').querySelectorAll('[data-place]').forEach(b=>b.addEventListener('click',()=>openPlace(places[Number(b.dataset.place)])));
  $('resultList').querySelector('[data-expand-population]')?.addEventListener('click',()=>{$('minPopulation').value=0;$('maxPopulation').value=2000000;$('unknownFilter').checked=true;updateRange();rebuild();});
}
function pickAt(point,padding=5){return hitTargets.filter(h=>Math.hypot(h.x-point.x,h.y-point.y)<=h.r+padding).sort((a,b)=>Math.hypot(a.x-point.x,a.y-point.y)-Math.hypot(b.x-point.x,b.y-point.y));}
function showCoincident(list,latlng){const div=document.createElement('div');div.className='coincident-places';const title=document.createElement('p');title.textContent='Choose a place at this location';div.appendChild(title);for(const p of list){const b=document.createElement('button');b.textContent=p.name+' ('+p.canton+')';b.onclick=()=>{map.closePopup();openPlace(p);};div.appendChild(b);}L.popup({maxWidth:280}).setLatLng(latlng).setContent(div).openOn(map);}
map.on('click',e=>{const hits=pickAt(e.containerPoint);if(!hits.length)return;const f=hits[0].f;if(f.properties.cluster){const zoom=clusterIndex.getClusterExpansionZoom(f.properties.cluster_id);if(zoom>map.getZoom()&&map.getZoom()<19)map.flyTo([f.geometry.coordinates[1],f.geometry.coordinates[0]],Math.min(zoom,19),{animate:!reduced,duration:.45});else showCoincident(clusterIndex.getLeaves(f.properties.cluster_id,Infinity).map(x=>places[x.properties.i]),e.latlng);}else{const near=hits.filter(h=>!h.f.properties.cluster&&Math.hypot(h.x-hits[0].x,h.y-hits[0].y)<7);if(near.length>1)showCoincident(near.map(h=>places[h.f.properties.i]),e.latlng);else openPlace(places[f.properties.i]);}});
map.on('mousemove',e=>{const h=pickAt(e.containerPoint,3)[0];$('map').style.cursor=h?'pointer':'';$('map').title=h?(h.f.properties.cluster?nf.format(h.f.properties.point_count)+' places. Click to zoom.':places[h.f.properties.i].name):'';});
map.on('move zoom resize',scheduleDraw);map.on('zoomend',syncStationLayer);
function factCard(label,value,note,source){return `<div class="fact"><div class="fact-label">${esc(label)}</div><strong class="fact-value ${value===null?'unknown-value':''}">${value===null?'Unknown':esc(value)}</strong>${note?`<p class="fact-note">${esc(note)}</p>`:''}${source?link(source,'View source','fact-source'):''}</div>`;}
function openPlace(p,{fromHash=false,animate=true,preserveView=false}={}){
  if(!p||!eligible.some(x=>x.id===p.id))return;
  const previousScroll=$('placePanel').scrollTop;
  selected=p;if(!preserveView){map.closePopup();setControls(false);}
  const f=C.facts(p,db),m=f.municipality,t=p.transport,pop=p.population,foundation=f.foundation;
  const sources=[p.gn[0]?link('https://www.geonames.org/'+p.gn[0],'GeoNames'):null,p.osm[0]?link('https://www.openstreetmap.org/'+p.osm[0],'OpenStreetMap'):null,p.q?link('https://www.wikidata.org/wiki/'+p.q,'Wikidata'):null].filter(Boolean);
  const hasBoundary=pop.scope==='administrative'&&pop.value>50000;
  $('placePanel').innerHTML=`<div class="place-top"><p class="eyebrow">${esc(db.meta.categories[p.category].toUpperCase())}</p><button id="closePlace" class="close-place" aria-label="Close place information">✕</button><h2 tabindex="-1">${esc(p.name)}</h2>${p.nameMn?`<p class="native-name" lang="mn">${esc(p.nameMn)}</p>`:''}<p class="place-subtitle">${esc(db.meta.cantons[p.canton])}, Mongolia</p></div><p class="place-description">A mapped permanent settlement${m?.name&&m.name!=='Unknown'?' in '+esc(m.name):''}. ${p.gn.length&&p.osm.length?'Name and location linked across GeoNames and OpenStreetMap.':'The source record is linked below; present-day occupation was not independently surveyed.'}</p><div class="facts">${factCard(pop.label,pop.value===null?null:nf.format(pop.value),pop.note,pop.source)}${factCard('Broad language context',f.language.value,f.language.note,f.language.source)}${factCard('Founding date',foundation?.date||null,foundation?'Qualified historical event; see its explanation below.':'A verified founding date was not found.',foundation?.source)}</div>
  <section class="info-section"><h3>Travel access at this location</h3><div class="transport-card ${t.rail?'yes':''}"><strong>${t.rail?'✓ Passenger rail stop within 2 km':'No qualifying passenger rail stop within 2 km'}</strong><p>${esc(t.station?.name||'Unknown')} · <span class="distance">${t.railKm===null?'Unknown':t.railKm.toFixed(2)+' km'}</span></p><p>${esc(t.station?.evidence||'Service evidence unknown')}</p>${t.station?link(t.station.sourceUrl,'Mapped station source','fact-source'):''}</div><div class="transport-card ${t.air?'yes':''}"><strong>${!t.airport?'No airport category selected':t.air?'✓ Selected airport type within 50 km':'No selected airport type within 50 km'}</strong><p>${esc(t.airport?.name||'Unknown')}${t.airport?' ('+esc(t.airport.iata)+')':''} · <span class="distance">${t.airKm===null?'Unknown':t.airKm.toFixed(2)+' km'}</span></p>${t.airport?link(t.airport.sourceUrl,'Published passenger timetable','fact-source'):''}</div><p>Great-circle distances from this named-place point. A city can fail the 2 km test even when it has a station farther from its center. Mapped passenger evidence and published 2026 flight schedules do not guarantee current service, a walkable route, border entry, or a particular journey.</p></section>
  ${foundation?`<section class="info-section"><h3>About this foundation date</h3><p>${esc(foundation.note)}</p></section>`:''}${f.localLanguageNotes.length?`<section class="info-section"><h3>Documented language communities</h3>${f.localLanguageNotes.map(n=>`<p><strong>${esc(n.label)}.</strong> ${esc(n.note)}</p>${link(n.sourceUrl,'Education ministry / UNESCO source','fact-source')}`).join('')}</section>`:''}<section class="info-section"><h3>Place information</h3><dl><dt>Province / capital</dt><dd>${esc(db.meta.cantons[p.canton])}</dd><dt>Soum / district context</dt><dd>${esc(m?.name||'Unknown')}${m?.nameMn?'<br>'+esc(m.nameMn):''}</dd><dt>NSO unit code</dt><dd>${esc(m?.nsoCode||'Unknown')}</dd><dt>Population reference</dt><dd>${esc(pop.date||'Unknown')}</dd><dt>Coordinates</dt><dd>${p.lat.toFixed(5)}° N<br>${p.lon.toFixed(5)}° E</dd><dt>City boundary</dt><dd>${hasBoundary?'2020 administrative outline':'Not drawn; threshold over 50,000'}</dd></dl>${p.aliases?`<p><strong>Other recorded names:</strong> ${esc(p.aliases.split('; ').slice(0,16).join('; '))}</p>`:''}</section>
  ${m?.population&&pop.scope!=='administrative'?`<section class="info-section"><h3>Administrative context</h3><p><strong>${esc(m.name)}: ${nf.format(m.population.value)} usual residents, 2025.</strong> This covers the entire source administrative area and is not assigned to this individual locality.</p></section>`:''}<section class="info-section"><h3>Location &amp; sources</h3><ul class="source-links">${sources.map(a=>'<li>'+a+'</li>').join('')}</ul><p>Unknown means this detail could not be established. A database classification of a permanent settlement does not guarantee that every historical gazetteer location remains occupied today.</p></section><div class="place-actions">${link(C.externalMapUrl(p),'Open location map ↗')}<button id="copyPlaceLink">Copy place link</button></div>`;
  $('placePanel').style.setProperty('--place-color',C.PASTELS[p.language]);$('placePanel').hidden=false;$('placePanel').scrollTop=preserveView?previousScroll:0;document.body.classList.add('details-open');
  $('closePlace').onclick=()=>closePlace();$('copyPlaceLink').onclick=async()=>{try{await navigator.clipboard.writeText(window.atlasShareUrl?.() || location.href);toast('Place link copied.');}catch{toast('Copy this page’s address to keep the place link.');}};
  if(!fromHash)history.replaceState(null,'','#place='+encodeURIComponent(p.id));
  if(preserveView){renderResults();scheduleDraw();return;}
  const zoom=Math.min(19,Math.max(map.getZoom(),p.population.value>50000?11:14));if(animate&&!reduced)map.flyTo([p.lat,p.lon],zoom,{duration:.5});else map.setView([p.lat,p.lon],zoom,{animate:false});
  setTimeout(()=>{if(selected?.id!==p.id)return;const size=map.getSize();map.panInside([p.lat,p.lon],{paddingTopLeft:[35,75],paddingBottomRight:innerWidth<=800?[35,Math.min($('placePanel').offsetHeight+20,size.y*.68)]:[$('placePanel').offsetWidth+40,130],animate:!reduced});scheduleDraw();},animate&&!reduced?550:30);renderResults();
}

function closePlace(render=true){selected=null;$('placePanel').hidden=true;document.body.classList.remove('details-open');history.replaceState(null,'',location.pathname+location.search);scheduleDraw();if(render&&db)renderResults();}
function setControls(open){document.body.classList.toggle('controls-open',open);$('toggleControls').setAttribute('aria-expanded',String(open));}
function resetFilters(){clearTimeout(searchTimer);clearTimeout(rangeTimer);$('search').value='';$('minPopulation').value=100000;$('maxPopulation').value=2000000;$('unknownFilter').checked=false;$('travelFilter').checked=false;$('travelModes').disabled=true;document.querySelector('input[name="travelMode"][value="either"]').checked=true;$('cantonFilter').value='';$('languageFilter').value='';$('internationalType').checked=true;$('domesticType').checked=true;updateRange();refreshAirports();rebuild();}
function refreshAirports(){
  if(!country)return;if(airportLayer)map.removeLayer(airportLayer);
  const types=filters().airportTypes,airports=country.access.airports.filter(a=>types[a.displayCategory]);
  airportLayer=L.layerGroup(airports.map(a=>L.marker([a.lat,a.lon],{icon:L.divIcon({className:'airport-marker',html:`<span class="airport-badge ${a.displayCategory==='domestic'?'domestic':''}"><span class="plane" aria-hidden="true">✈</span>${esc(a.iata)}</span>`,iconSize:[56,27],iconAnchor:[28,13]}),title:a.name,alt:a.name+' ('+a.iata+')',keyboard:true}).bindPopup(`<div class="airport-popup"><h3>${esc(a.name)}</h3><p>${esc(a.iata)} / ${esc(a.icao)} · ${a.country==='CN'?'China — border-serving airport':'Mongolia'}</p><p class="status">${a.displayCategory==='international'?'Verified international passenger service':'Domestic/regional passenger service verified'}</p><p>${esc(a.serviceNote)}</p><p><strong>Verified schedule period:</strong> ${esc(a.verifiedSchedulePeriodStart||'Unknown')} – ${esc(a.verifiedSchedulePeriodEnd||'Unknown')}.</p><p>${esc(a.currentNote||'Published service dates are not a live flight guarantee.')} Regional international-service status may be Unknown; the category is not a legal customs designation.</p>${link(a.sourceUrl,'Passenger service evidence ↗')}<br>${link(a.coordinateSourceUrl,'Coordinate source ↗')}</div>`,{maxWidth:300})));
  if($('airportsLayer').checked)airportLayer.addTo(map);
}
async function toggleRailways(){
  if(!$('railwaysLayer').checked){if(railwayLayer)map.removeLayer(railwayLayer);if(stationLayer)map.removeLayer(stationLayer);return;}
  try{
    $('railwaysLayer').disabled=true;
    if(!railwayPromise)railwayPromise=country.loadRailways();
    const geo=await railwayPromise;
    if(!railwayLayer){railwayLayer=L.geoJSON(geo,{pane:'railways',interactive:false,style:{color:'#7a8d9a',weight:1.35,opacity:.65}});stationLayer=L.layerGroup(country.access.stations.map(s=>L.circleMarker([s.lat,s.lon],{pane:'stations',radius:2.3,weight:.8,color:'#fff',fillColor:'#718693',fillOpacity:.85}).bindTooltip(s.name)));}
    if($('railwaysLayer').checked){railwayLayer.addTo(map);syncStationLayer();}
  }catch(e){railwayPromise=null;$('railwaysLayer').checked=false;toast('Train lines could not load. Toggle the box to try again.');console.error(e);}finally{$('railwaysLayer').disabled=false;}
}
function syncStationLayer(){if(!stationLayer)return;if($('railwaysLayer').checked&&map.getZoom()>=11){if(!map.hasLayer(stationLayer))stationLayer.addTo(map);}else if(map.hasLayer(stationLayer))map.removeLayer(stationLayer);}
function aboutContent(){
 const m=country.manifest,s=m.coverage;
 return `<div class="coverage-grid"><div><strong>${nf.format(s.settlements)}</strong><span>mapped permanent-settlement records</span></div><div><strong>${nf.format(s.populationKnown)}</strong><span>with a positive population value</span></div><div><strong>${nf.format(s.stations)}</strong><span>qualifying mapped railway stops</span></div></div><p>A blank vector map of Mongolia. On opening, Ulaanbaatar and Erdenet are shown individually because their matched administrative populations exceed 100,000. Darkhan also has an outline when the range includes its population above 50,000. Lower the range, search, or explicitly add unknown populations to inspect other settlements.</p><h3>Permanent settlements and source coverage</h3><p>The inventory combines ${link(db.meta.sources.settlements,'GeoNames Mongolia records')} with named OpenStreetMap cities, towns, villages, hamlets and isolated dwellings. Historical, abandoned and destroyed GeoNames classes, seasonal tags, tourist camps and administrative areas used as place points were excluded. ${nf.format(s.multiSourceSettlements)} records have matched name-and-location links in both sources. Some remain single-source gazetteer or mapped records: this is not a field survey, proof of current occupation, or a guarantee of every existing settlement. Administrative polygon centroids are never substituted for missing settlement locations.</p><h3>Population scope</h3><p>${link(m.sources.population,'Official NSO usual-resident data')} are for 2025, updated 21 May 2026. ${nf.format(s.officialPopulationSeats)} identified seats receive the matching whole soum/district total; Ulaanbaatar uses the published capital aggregate. Rural areas can be included. Province totals are never assigned to their capital towns. Other positive place counts come from GeoNames and may have unknown reference years. A zero or missing count stays <strong>Unknown</strong>.</p><p>NSO metadata includes newer administrative assignments whose 2025 aggregate totals do not equal the sum of currently listed children. No new aggregate was invented by summing those children. The slider is strict: greater than the minimum and less than the maximum. Unknowns are excluded unless explicitly added with their separate checkbox; their values cannot be evaluated against the range.</p><h3>Large-city outlines</h3><p>${link(m.sources.boundaries,'NSO / OCHA Common Operational Dataset boundaries')} are dated <strong>19 October 2020</strong>. They show the capital administrative area and city-seat soum areas, including countryside, for visible matched places above 50,000. They are not built-up urban footprints or a claim to represent every later administrative reform. The older polygons and 2025 population geography are labeled separately.</p><h3>Language colors are broad context</h3><p>${link(m.sources.language,'Constitution Article 8')} establishes Mongolian as the state official language nationwide. It does not establish each settlement’s mother tongue. Bayan-Ölgii is shaded separately for documented Kazakh and Mongolian regional use, supported by ${link('https://www.macalester.edu/geography/research-barcus/kazakhs/','primary university fieldwork')} and the ${link(m.sources.regionalLanguage,'OSCE’s May 2026 multilingual-school visit')}. The province outline is an administrative proxy, not a surveyed language border. Kazakh is not being labeled a legally official provincial language. Minority-language communities are not exhaustively mapped; sourced Tuvan community notes appear for documented soums.</p><h3>Airport types and air access</h3><p>The international and domestic/regional checkboxes apply to both the airport overlay and the air-access filter, even when the overlay itself is hidden. UBN and nearby Erenhot ERL in China have verified scheduled international passenger evidence. Eight other regional airports have published domestic passenger services; their international-service status is unverified rather than declared false. UBN also has domestic flights but is assigned to the international display category. These are service-based categories, not legal international-entry or customs classifications.</p><p>${link(m.sources.airports,'NCAC’s approved summer 2026 timetable')} verifies regional flights whose published periods end 22–24 October 2026. Winter 2026/27 operation was not independently verified. ${link('https://www.hunnuair.com/en/timetable','Hunnu’s timetable')} verifies international service periods into March 2027. Every airport popup shows the evidence and dates. Air access means a selected-category airport within 50 km, not a guarantee of a flight on a particular day, border entry, ground transport, or a bookable connection. Mining/private and tourist-only airfields and passenger airports without reviewed service evidence are excluded.</p><h3>Railways and the 2 km test</h3><p>Line geometry comes from ${link(m.sources.railways,'OpenStreetMap via Geofabrik')}, dated ${esc(m.dataDates.railways)}. It includes freight infrastructure. Station eligibility requires a positive mapped train/passenger tag, membership as a stop in a passenger route, or a major station corroborated in government railway information. Freight-only, disused and miniature/children’s railways are excluded. Mere proximity to track is insufficient. Station dots appear as you zoom.</p><p>The ${link(m.sources.stations,'railway authority')} links the official ${link('https://eticket.ubtz.mn/schedule','UBTZ timetable')}, which could not be retrieved in this research session. No complete current official passenger-stop register was verified. The map is conservative and may omit real passenger stops. Current stopping services must be checked with the operator.</p><p><strong>Either:</strong> a qualifying station within 2 km <em>or</em> a selected-category airport within 50 km. <strong>Both:</strong> both conditions. All population and other place filters still apply. Distances are great-circle measurements from the mapped named-place point. Large cities can fail a center-based radius test even when infrastructure exists elsewhere in the city.</p><h3>History, attribution and reuse</h3><p>Four city histories have specifically sourced, qualified foundation events. Ulaanbaatar’s 1639 monastic predecessor and permanent move to this site in 1778 are distinguished. Erdenet’s settlement establishment and city-status dates are distinct. Missing dates remain Unknown.</p><p>NSO / OCHA boundaries: CC BY-IGO 3.0. Population: Mongolia NSO open statistics. GeoNames: CC BY 4.0. © OpenStreetMap contributors, ODbL 1.0. OurAirports coordinates: public domain. Evidence checked 24 October 2026. Local Leaflet and Supercluster license files are included.</p>`;
}
function showAbout(){if(!$('aboutDialog').open)$('aboutDialog').showModal();}
$('searchForm').onsubmit=e=>{e.preventDefault();clearTimeout(searchTimer);rebuild();$('resultList').querySelector('[data-place]')?.click();};$('search').oninput=()=>{clearTimeout(searchTimer);searchTimer=setTimeout(rebuild,130);};
for(const key of ['min','max']){
  $(key+'Slider').oninput=()=>{clearTimeout(rangeTimer);$(key+'Population').value=$(key+'Slider').value;updateRange(key);rebuild();};
  const commit=()=>{clearTimeout(rangeTimer);updateRange(key);rebuild();};
  $(key+'Population').oninput=()=>{clearTimeout(rangeTimer);rangeTimer=setTimeout(commit,300);};
  $(key+'Population').onchange=commit;
  $(key+'Population').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();commit();}};
}
document.querySelectorAll('[data-min]').forEach(b=>b.onclick=()=>{$('minPopulation').value=b.dataset.min;$('maxPopulation').value=2000000;$('unknownFilter').checked=false;updateRange();rebuild();});
for(const id of ['unknownFilter','cantonFilter','languageFilter'])$(id).onchange=()=>{updateRange();rebuild();};
$('travelFilter').onchange=()=>{$('travelModes').disabled=!$('travelFilter').checked;rebuild();};document.querySelectorAll('input[name="travelMode"]').forEach(r=>r.onchange=rebuild);
$('airportsLayer').onchange=refreshAirports;for(const id of ['internationalType','domesticType'])$(id).onchange=()=>{refreshAirports();rebuild();if(selected)openPlace(selected,{fromHash:true,preserveView:true});};$('railwaysLayer').onchange=toggleRailways;
$('clearFilters').onclick=resetFilters;$('prevPage').onclick=()=>{page--;renderResults();};$('nextPage').onclick=()=>{page++;renderResults();};$('resetView').onclick=()=>{closePlace();map.fitBounds(NATIONAL_BOUNDS,{paddingTopLeft:[30,85],paddingBottomRight:[35,145],animate:!reduced});};$('toggleControls').onclick=()=>setControls(!document.body.classList.contains('controls-open'));
for(const id of ['aboutButton','coverageLink','legendInfo'])$(id).onclick=showAbout;$('closeAbout').onclick=()=>$('aboutDialog').close();$('aboutDialog').onclick=e=>{if(e.target===$('aboutDialog'))$('aboutDialog').close();};
document.addEventListener('keydown',e=>{if(e.key==='/'&&!['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName)&&!$('aboutDialog').open){e.preventDefault();setControls(true);$('search').focus();}if(e.key==='Escape'&&!$('aboutDialog').open){if(selected)closePlace();setControls(false);}});addEventListener('resize',()=>{map.invalidateSize({animate:false});scheduleDraw();});
async function load(){
 try{
  country=await loadCountry();db=country.atlas;places=db.rows.map((r,i)=>C.prepare(C.unpack(r,db,i),db,country.access));countryLayers=createCountryLayers(L,map,country,C);
  const b=country.manifest.bounds;map.fitBounds([[b[1],b[0]],[b[3],b[2]]],{paddingTopLeft:[35,85],paddingBottomRight:[35,145],animate:false});
  for(const[code,name]of Object.entries(db.meta.cantons))$('cantonFilter').add(new Option(name,code));
  for(const id of ['search','minPopulation','maxPopulation','minSlider','maxSlider','unknownFilter','airportsLayer','railwaysLayer','travelFilter','cantonFilter','languageFilter','internationalType','domesticType'])$(id).disabled=false;
  $('recordCount').textContent=nf.format(places.length)+' permanent-settlement records';updateRange();rebuild();$('aboutContent').innerHTML=aboutContent();
  const id=new URLSearchParams(location.hash.slice(1)).get('place');if(id){const p=places.find(p=>p.id===id);if(p){$('minPopulation').value=0;$('maxPopulation').value=2000000;$('unknownFilter').checked=p.population.value===null;updateRange();rebuild();openPlace(p,{fromHash:true,animate:false});}else toast('That place is not in this atlas snapshot.');}
  window.MongoliaSettlementAtlas={countryCode:'MN',get manifest(){return country.manifest;},get map(){return map;},get filters(){return filters();},getVisiblePlacesGeoJSON:()=>toFeatureCollection(eligible,C),getAllLoadedPlacesGeoJSON:()=>toFeatureCollection(places,C),getVisibleBoundaryIds:()=>[...C.boundaryMunicipalities(eligible)]};
 }catch(error){console.error(error);$('fatalMessage').textContent=error.message;$('fatalError').hidden=false;$('mapStatus').textContent='Data unavailable';$('resultList').innerHTML='<p class="empty-state">The country data could not load.</p>';}
}
document.fonts.ready.then(scheduleDraw);
load();
