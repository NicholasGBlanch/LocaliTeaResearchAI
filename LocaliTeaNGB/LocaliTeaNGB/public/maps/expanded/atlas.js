import {loadCountry,createCountryLayers,toFeatureCollection} from '../expanded/country-adapter.js';

const C=window.AtlasCore,$=id=>document.getElementById(id),nf=new Intl.NumberFormat('en-US');
const nameOrder=new Intl.Collator('en',{sensitivity:'base',numeric:true});
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches,NATIONAL_BOUNDS=JSON.parse(document.body.dataset.bounds),PAGE_SIZE=8;
let country,db,places=[],eligible=[],majorPlaces=[],clusterIndex,countryLayers,selected=null,page=0,searchTimer,drawQueued=false,hitTargets=[];
let airportLayer,railwayLayer,stationLayer,railwayPromise,rangeTimer;
const map=L.map('map',{zoomControl:false,minZoom:2,maxZoom:19,zoomSnap:.25,preferCanvas:true});
map.attributionControl.setPrefix(false);
map.attributionControl.addAttribution('Sources: see coverage · © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> · GeoNames');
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
  min=Number.isFinite(min)?Math.min(19999999,Math.max(0,Math.round(min))):0;
  max=Number.isFinite(max)?Math.min(20000000,Math.max(1,Math.round(max))):20000000;
  if(min>=max){if(changed==='max')max=Math.min(20000000,min+1);else min=Math.max(0,max-1);}
  $('minPopulation').value=min;$('maxPopulation').value=max;$('minSlider').value=min;$('maxSlider').value=max;
  $('rangeFill').style.left=min/200000+'%';$('rangeFill').style.right=(100-max/200000)+'%';
  $('minSlider').setAttribute('aria-valuetext','Above '+nf.format(min));$('maxSlider').setAttribute('aria-valuetext','Below '+nf.format(max));
  document.querySelectorAll('[data-min]').forEach(b=>b.classList.toggle('active',Number(b.dataset.min)===min&&max===20000000&&!$('unknownFilter').checked));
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
  $('mapHelp').textContent=eligible.length===country.manifest.coverage.initialCities&&f.minPopulation===100000&&f.maxPopulation===20000000&&f.travel==='off'&&!f.query?country.manifest.coverage.initialCities+' population centers over 100,000. Adjust the range to explore more.':'Click a place for its population, languages, history and transport access.';
}
function renderResults(){
  const query=$('search').value,results=[...eligible].sort((a,b)=>(query?C.score(a,query)-C.score(b,query):0)||(b.population.value??-1)-(a.population.value??-1)||nameOrder.compare(a.name,b.name));
  const pages=Math.max(1,Math.ceil(results.length/PAGE_SIZE));page=Math.min(page,pages-1);
  $('resultsTitle').textContent=nf.format(results.length)+' matching '+(results.length===1?'place':'places');$('pagination').hidden=results.length<=PAGE_SIZE;
  $('pageLabel').textContent=`${page*PAGE_SIZE+1}–${Math.min((page+1)*PAGE_SIZE,results.length)} of ${nf.format(results.length)}`;$('prevPage').disabled=page===0;$('nextPage').disabled=page>=pages-1;
  const shown=results.slice(page*PAGE_SIZE,(page+1)*PAGE_SIZE);
  $('resultList').innerHTML=shown.length?shown.map(p=>`<button class="place-result ${selected?.id===p.id?'selected':''}" data-place="${p.index}"><span class="result-dot"></span><span class="result-text"><span class="result-name">${esc(p.name)}</span><span class="result-meta">${p.nameMn?esc(p.nameMn)+' · ':''}${esc(db.meta.cantons[p.canton])}</span></span><span class="result-population">${p.population.value===null?'Unknown':nf.format(p.population.value)}</span></button>`).join(''):`<div class="empty-state">No places match these filters.<br>Search works within your population and travel settings.${query?'<br><button class="text-button" data-expand-population>Search all population records</button>':''}</div>`;
  $('resultList').querySelectorAll('[data-place]').forEach(b=>b.addEventListener('click',()=>openPlace(places[Number(b.dataset.place)])));
  $('resultList').querySelector('[data-expand-population]')?.addEventListener('click',()=>{$('minPopulation').value=0;$('maxPopulation').value=20000000;$('unknownFilter').checked=true;updateRange();rebuild();});
}
function pickAt(point,padding=5){return hitTargets.filter(h=>Math.hypot(h.x-point.x,h.y-point.y)<=h.r+padding).sort((a,b)=>Math.hypot(a.x-point.x,a.y-point.y)-Math.hypot(b.x-point.x,b.y-point.y));}
function showCoincident(list,latlng){const div=document.createElement('div');div.className='coincident-places';const title=document.createElement('p');title.textContent='Choose a place at this location';div.appendChild(title);for(const p of list){const b=document.createElement('button');b.textContent=p.name+' ('+p.canton+')';b.onclick=()=>{map.closePopup();openPlace(p);};div.appendChild(b);}L.popup({maxWidth:280}).setLatLng(latlng).setContent(div).openOn(map);}
map.on('click',e=>{const hits=pickAt(e.containerPoint);if(!hits.length)return;const f=hits[0].f;if(f.properties.cluster){const zoom=clusterIndex.getClusterExpansionZoom(f.properties.cluster_id);if(zoom>map.getZoom()&&map.getZoom()<19)map.flyTo([f.geometry.coordinates[1],f.geometry.coordinates[0]],Math.min(zoom,19),{animate:!reduced,duration:.45});else showCoincident(clusterIndex.getLeaves(f.properties.cluster_id,Infinity).map(x=>places[x.properties.i]),e.latlng);}else{const near=hits.filter(h=>!h.f.properties.cluster&&Math.hypot(h.x-hits[0].x,h.y-hits[0].y)<7);if(near.length>1)showCoincident(near.map(h=>places[h.f.properties.i]),e.latlng);else openPlace(places[f.properties.i]);}});
map.on('mousemove',e=>{const h=pickAt(e.containerPoint,3)[0];$('map').style.cursor=h?'pointer':'';$('map').title=h?(h.f.properties.cluster?nf.format(h.f.properties.point_count)+' places. Click to zoom.':places[h.f.properties.i].name):'';});
map.on('move zoom resize',scheduleDraw);map.on('zoomend',syncStationLayer);
function factCard(label,value,note,source){return `<div class="fact"><div class="fact-label">${esc(label)}</div><strong class="fact-value ${value===null?'unknown-value':''}">${value===null?'Unknown':esc(value)}</strong>${note?`<p class="fact-note">${esc(note)}</p>`:''}${source?link(source,'View source','fact-source'):''}</div>`;}
function openPlace(p,{fromHash=false,animate=true,preserveView=false}={}){
 if(!p||!eligible.some(x=>x.id===p.id))return;const previousScroll=$('placePanel').scrollTop;selected=p;if(!preserveView){map.closePopup();setControls(false);}
 const pop=p.population,language=p.languageFact||{},foundation=p.foundation,t=p.transport,admin=p.administrativePopulation;
 const boundary=country.cityBoundaries.features.find(f=>String(f.properties.municipalityId)===String(p.municipalityId||p.id));const hasBoundary=pop.value>50000&&boundary;
 $('placePanel').innerHTML=`<div class="place-top"><p class="eyebrow">${esc(p.category||'Permanent settlement')}</p><button id="closePlace" class="close-place" aria-label="Close place information">✕</button><h2 tabindex="-1">${esc(p.name)}</h2><p class="place-subtitle">${esc(p.admin1Name||'Unknown region')}, ${esc(country.manifest.name)}</p><a class="trip-research-button" href="${esc(window.atlasTripResearchUrl(p))}" target="_top"><span>Plan a trip here</span><span aria-hidden="true">↗</span></a></div>
 <p class="place-description">${esc(p.crossCheck||'A named populated-place record. Gazetteer classification is not an independent survey of present-day occupation.')}</p>
 <div class="facts">${factCard('Population'+(pop.date?' · '+pop.date:''),pop.value==null?null:nf.format(pop.value),'Scope: '+(pop.scope||'Unknown')+'. '+(pop.note||''),pop.source)}${factCard('Language context',language.label||null,language.note,language.source)}${factCard('Founding date',foundation?.date||null,foundation?.note||'A verified founding date was not established.',foundation?.source)}${admin?factCard('Separate administrative context'+(admin.date?' · '+admin.date:''),admin.value==null?null:nf.format(admin.value),(admin.name?admin.name+'. ':'')+'Scope: '+(admin.scope||'Unknown')+'. '+(admin.note||''),admin.source):''}</div>
 <section class="info-section"><h3>Travel access at this location</h3><div class="transport-card ${t.rail?'yes':''}"><strong>${t.rail?'✓ Passenger rail stop within 2 km':'No qualifying passenger rail stop within 2 km'}</strong><p>${esc(t.station?.name||'Unknown')} · ${t.railKm==null?'Unknown':t.railKm.toFixed(2)+' km'}</p><p>${esc(t.station?.evidence||'No matched passenger evidence.')}</p>${t.station?link(t.station.sourceUrl,'Passenger stop source','fact-source'):''}</div>
 <div class="transport-card ${t.air?'yes':''}"><strong>${!t.airport?'No selected-category airport matched':t.air?'✓ Selected airport type within 50 km':'No selected airport type within 50 km'}</strong><p>${esc(t.airport?.name||'Unknown')}${t.airport?.iata?' ('+esc(t.airport.iata)+')':''} · ${t.airKm==null?'Unknown':t.airKm.toFixed(2)+' km'}</p><p>${esc(t.airport?.serviceNote||'')}</p>${t.airport?link(t.airport.sourceUrl,'Airport service evidence','fact-source'):''}</div><p>Great-circle distances from this named-place point. A city may have a station farther from its center and fail the 2 km test. These are saved facility records, not a live timetable, road route, border-entry or connection guarantee.</p></section>
 <section class="info-section"><h3>Place information</h3><dl><dt>${esc(country.manifest.administrativeLabel||'Province / region')}</dt><dd>${esc(p.admin1Name||'Unknown')}</dd><dt>Administrative unit</dt><dd>${esc(p.municipalityName||p.municipalityId||'Unknown')}</dd><dt>Population scope</dt><dd>${esc(pop.scope||'Unknown')}</dd><dt>Population reference</dt><dd>${esc(pop.date||'Unknown')}</dd><dt>Coordinates</dt><dd>${Math.abs(p.lat).toFixed(5)}° ${p.lat<0?'S':'N'}<br>${Math.abs(p.lon).toFixed(5)}° ${p.lon<0?'W':'E'}</dd><dt>City boundary</dt><dd>${hasBoundary?esc(boundary.properties.label||'Sourced administrative/census outline, not a metropolitan footprint'):pop.value>50000?'Unknown: no matched source boundary':'Not drawn; population must be over 50,000'}</dd></dl>${p.aliases?.length?'<p><strong>Other names:</strong> '+esc(p.aliases.slice(0,18).join('; '))+'</p>':''}</section>
 <section class="info-section"><h3>Location &amp; sources</h3><ul class="source-links">${(p.sources||[]).map(s=>'<li>'+link(s.url,s.label)+'</li>').join('')}</ul><p>Unknown means this fact was not established. Figures for different geographic scopes must not be added as though they were separate city populations.</p></section><div class="place-actions">${link(C.externalMapUrl(p),'Open location map ↗')}<button id="copyPlaceLink">Copy place link</button></div>`;
 $('placePanel').style.setProperty('--place-color',C.PASTELS[p.language]||'#e8e9e7');$('placePanel').hidden=false;$('placePanel').scrollTop=preserveView?previousScroll:0;document.body.classList.add('details-open');
 $('closePlace').onclick=()=>closePlace();$('copyPlaceLink').onclick=async()=>{try{await navigator.clipboard.writeText(window.atlasShareUrl?.()||location.href);toast('Place link copied.');}catch{toast('Copy this page’s address to keep the place link.');}};
 if(!fromHash)history.replaceState(null,'','#place='+encodeURIComponent(p.id));window.dispatchEvent(new Event('atlas:placechange'));
 if(!preserveView){const zoom=Math.min(19,Math.max(map.getZoom(),pop.value>50000?11:14));map.setView([p.lat,p.lon],zoom,{animate:animate&&!reduced});setTimeout(()=>{if(selected?.id!==p.id)return;const size=map.getSize();map.panInside([p.lat,p.lon],{paddingTopLeft:[35,75],paddingBottomRight:innerWidth<=800?[35,Math.min($('placePanel').offsetHeight+20,size.y*.68)]:[$('placePanel').offsetWidth+40,130],animate:false});scheduleDraw();},animate&&!reduced?400:20);}renderResults();scheduleDraw();
}

function closePlace(render=true){selected=null;$('placePanel').hidden=true;document.body.classList.remove('details-open');history.replaceState(null,'',location.pathname+location.search);window.dispatchEvent(new Event('atlas:placechange'));scheduleDraw();if(render&&db)renderResults();}
function setControls(open){document.body.classList.toggle('controls-open',open);$('toggleControls').setAttribute('aria-expanded',String(open));}
function resetFilters(){clearTimeout(searchTimer);clearTimeout(rangeTimer);$('search').value='';$('minPopulation').value=100000;$('maxPopulation').value=20000000;$('unknownFilter').checked=false;$('travelFilter').checked=false;$('travelModes').disabled=true;document.querySelector('input[name="travelMode"][value="either"]').checked=true;$('cantonFilter').value='';$('languageFilter').value='';$('internationalType').checked=true;$('domesticType').checked=true;updateRange();refreshAirports();rebuild();}
function refreshAirports(){
 if(!country)return;if(airportLayer)map.removeLayer(airportLayer);const types=filters().airportTypes;
 airportLayer=L.layerGroup(country.access.airports.filter(a=>types[a.displayCategory]).map(a=>L.marker([a.lat,a.lon],{icon:L.divIcon({className:'airport-marker',html:`<span class="airport-badge ${a.displayCategory==='domestic'?'domestic':''}"><span class="plane" aria-hidden="true">✈</span>${esc(a.iata||a.icao||'AIR')}</span>`,iconSize:[56,27],iconAnchor:[28,13]}),title:a.name,alt:a.name,keyboard:true}).bindPopup(`<div class="airport-popup"><h3>${esc(a.name)}</h3><p>${esc(a.iata||'Unknown')} / ${esc(a.icao||'Unknown')}</p><p class="status">${a.displayCategory==='international'?'International passenger airport':'Domestic / regional passenger airport'}</p><p>${esc(a.serviceNote||'')}</p><p>Evidence date: ${esc(a.evidenceDate||'Unknown')}. Check the operator for current routes and service.</p>${link(a.sourceUrl,'Service evidence ↗')}<br>${link(a.coordinateSourceUrl,'Coordinate source ↗')}</div>`,{maxWidth:300})));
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
function aboutContent(){const m=country.manifest,known=places.filter(p=>p.population.value!=null).length;
 return `<div class="coverage-grid"><div><strong>${nf.format(places.length)}</strong><span>settlement records</span></div><div><strong>${nf.format(known)}</strong><span>reported populations</span></div><div><strong>${nf.format(country.access.stations.length)}</strong><span>qualifying passenger stops</span></div></div>
 <h3>Coverage and interpretation</h3>${(m.notes||[]).map(note=>'<p>'+esc(note)+'</p>').join('')}
 <h3>Language colors</h3><p>${esc(m.languageDescription||'Dated language context; not exclusive language territories.')}</p>
 <h3>Population filters and boundaries</h3><p>The population must be strictly greater than the minimum and less than the maximum. Unknown counts require their own checkbox and cannot pass a numeric range. Administrative totals are not copied to every village. Visible matched places over50,000 have sourced administrative/census outlines; these may include rural territory and are not automatically built-up or metropolitan footprints.</p>
 <h3>Transport evidence</h3>${(country.access.notes||[]).map(note=>'<p>'+esc(note)+'</p>').join('')}<p>The rail layer shows real infrastructure geometry. Proximity to a line alone does not establish passenger service; a qualifying stop must be within2 km. Air requires a selected-category passenger airport within50 km. Either and Both continue to obey all population and other filters. Distances are straight-line, not road access, border-entry or a live journey.</p>
 <h3>Sources and release dates</h3><ul>${(m.sources||[]).map(s=>'<li>'+link(s.url,s.label)+(s.date?' · '+esc(s.date):'')+(s.license?' · '+esc(s.license):'')+'</li>').join('')}</ul><p>Founding dates remain Unknown unless an individually sourced historical event is available. Counts and transport records are saved snapshots. GeoNames CC BY4.0; © OpenStreetMap contributors, ODbL; other licenses appear with sources. Leaflet and Supercluster licenses accompany the shared libraries.</p>`;
}

function showAbout(){if(!$('aboutDialog').open)$('aboutDialog').showModal();}
$('searchForm').onsubmit=e=>{e.preventDefault();clearTimeout(searchTimer);rebuild();$('resultList').querySelector('[data-place]')?.click();};$('search').oninput=()=>{clearTimeout(searchTimer);searchTimer=setTimeout(rebuild,130);};
for(const key of ['min','max']){
  $(key+'Slider').oninput=()=>{clearTimeout(rangeTimer);$(key+'Population').value=$(key+'Slider').value;updateRange(key);rangeTimer=setTimeout(rebuild,100);};
  const commit=()=>{clearTimeout(rangeTimer);updateRange(key);rebuild();};
  $(key+'Population').oninput=()=>{clearTimeout(rangeTimer);rangeTimer=setTimeout(commit,300);};
  $(key+'Population').onchange=commit;
  $(key+'Population').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();commit();}};
}
document.querySelectorAll('[data-min]').forEach(b=>b.onclick=()=>{$('minPopulation').value=b.dataset.min;$('maxPopulation').value=20000000;$('unknownFilter').checked=false;updateRange();rebuild();});
for(const id of ['unknownFilter','cantonFilter','languageFilter'])$(id).onchange=()=>{updateRange();rebuild();};
$('travelFilter').onchange=()=>{$('travelModes').disabled=!$('travelFilter').checked;rebuild();};document.querySelectorAll('input[name="travelMode"]').forEach(r=>r.onchange=rebuild);
$('airportsLayer').onchange=refreshAirports;for(const id of ['internationalType','domesticType'])$(id).onchange=()=>{refreshAirports();rebuild();if(selected)openPlace(selected,{fromHash:true,preserveView:true});};$('railwaysLayer').onchange=toggleRailways;
$('clearFilters').onclick=resetFilters;$('prevPage').onclick=()=>{page--;renderResults();};$('nextPage').onclick=()=>{page++;renderResults();};$('resetView').onclick=()=>{closePlace();map.fitBounds(NATIONAL_BOUNDS,{paddingTopLeft:[30,85],paddingBottomRight:[35,145],animate:!reduced});};$('toggleControls').onclick=()=>setControls(!document.body.classList.contains('controls-open'));
for(const id of ['aboutButton','coverageLink','legendInfo'])$(id).onclick=showAbout;$('closeAbout').onclick=()=>$('aboutDialog').close();$('aboutDialog').onclick=e=>{if(e.target===$('aboutDialog'))$('aboutDialog').close();};
document.addEventListener('keydown',e=>{if(e.key==='/'&&!['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName)&&!$('aboutDialog').open){e.preventDefault();setControls(true);$('search').focus();}if(e.key==='Escape'&&!$('aboutDialog').open){if(selected)closePlace();setControls(false);}});addEventListener('resize',()=>{map.invalidateSize({animate:false});scheduleDraw();});
async function load(){
 try{
  country=await loadCountry(new URL('./data/',location.href));db=country.atlas;places=db.places.map((p,i)=>C.prepare(p,db,country.access,i));countryLayers=createCountryLayers(L,map,country,C);
  const b=country.manifest.bounds;map.fitBounds([[b[1],b[0]],[b[3],b[2]]],{paddingTopLeft:[35,85],paddingBottomRight:[35,145],animate:false});
  for(const[code,name]of Object.entries(db.meta.cantons))$('cantonFilter').add(new Option(name,code));
  for(const[code,g]of Object.entries(db.meta.languageGroups))$('languageFilter').add(new Option(g.label,code));
  $('languageKeys').innerHTML=Object.entries(db.meta.languageGroups).map(([code,g])=>`<span><i class="swatch" style="background:${esc(g.color)}"></i>${esc(g.label)}</span>`).join('');
  for(const id of ['search','minPopulation','maxPopulation','minSlider','maxSlider','unknownFilter','airportsLayer','railwaysLayer','travelFilter','cantonFilter','languageFilter','internationalType','domesticType'])$(id).disabled=false;
  $('recordCount').textContent=nf.format(places.length)+' permanent-settlement records';updateRange();rebuild();$('aboutContent').innerHTML=aboutContent();
  const id=new URLSearchParams(location.hash.slice(1)).get('place');if(id){const p=places.find(p=>p.id===id);if(p){$('minPopulation').value=0;$('maxPopulation').value=20000000;$('unknownFilter').checked=p.population.value===null;updateRange();rebuild();openPlace(p,{fromHash:true,animate:false});}else toast('That place is not in this atlas snapshot.');}
  window.ExpandedSettlementAtlas={get countryCode(){return country.manifest.code;},get manifest(){return country.manifest;},get map(){return map;},get filters(){return filters();},getVisiblePlacesGeoJSON:()=>toFeatureCollection(eligible,C),getAllLoadedPlacesGeoJSON:()=>toFeatureCollection(places,C),getVisibleBoundaryIds:()=>[...C.boundaryMunicipalities(eligible)]};
 }catch(error){console.error(error);$('fatalMessage').textContent=error.message;$('fatalError').hidden=false;$('mapStatus').textContent='Data unavailable';$('resultList').innerHTML='<p class="empty-state">The country data could not load.</p>';}
}
document.fonts.ready.then(scheduleDraw);
load();
