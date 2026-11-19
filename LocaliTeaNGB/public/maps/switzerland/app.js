import {installJourneyOverlay} from './journey-overlay.js';
import {loadCountry,createCountryLayers,toFeatureCollection} from './country-adapter.js';

const C=window.AtlasCore,$=id=>document.getElementById(id),nf=new Intl.NumberFormat('en-CH');
const nameOrder=new Intl.Collator('en',{sensitivity:'base',numeric:true});
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches,CH_BOUNDS=[[45.81,5.95],[47.81,10.5]],PAGE_SIZE=8;
let country,db,places=[],eligible=[],majorPlaces=[],clusterIndex,countryLayers,selected=null,urbanLoaded=false,page=0,searchTimer,drawQueued=false,hitTargets=[];
let airportLayer,railwayLayer,stationLayer,railwayPromise,rangeTimer;
const map=L.map('map',{zoomControl:false,minZoom:4,maxZoom:19,zoomSnap:.25,preferCanvas:true});
map.attributionControl.setPrefix(false);
map.attributionControl.addAttribution('Boundaries © <a href="https://www.swisstopo.admin.ch/" target="_blank" rel="noopener">swisstopo</a> · Language areas © FSO');
L.control.zoom({position:'topright'}).addTo(map);L.control.scale({position:'bottomleft',imperial:false,maxWidth:100}).addTo(map);
map.fitBounds(CH_BOUNDS,{paddingTopLeft:[30,85],paddingBottomRight:[35,145],animate:false});
installJourneyOverlay(L,map);
map.createPane('railways').style.zIndex=340;map.createPane('stations').style.zIndex=410;
const canvas=document.createElement('canvas');canvas.className='atlas-markers';canvas.setAttribute('aria-hidden','true');$('map').appendChild(canvas);const ctx=canvas.getContext('2d');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function link(url,label,cls=''){const safe=C.safeUrl(url);return safe?`<a href="${esc(safe)}" target="_blank" rel="noopener noreferrer" class="${cls}">${esc(label)}</a>`:'';}
function toast(message){$('toast').textContent=message;$('toast').hidden=false;clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('toast').hidden=true,5000);}
function filters(){return {query:$('search').value,minPopulation:Number($('minPopulation').value),maxPopulation:Number($('maxPopulation').value),showUnknown:$('unknownFilter').checked,canton:$('cantonFilter').value,language:$('languageFilter').value,urban:$('urbanFilter').checked,travel:$('travelFilter').checked?document.querySelector('input[name="travelMode"]:checked').value:'off'};}
function updateRange(changed){
  let min=Number($('minPopulation').value),max=Number($('maxPopulation').value);
  min=Number.isFinite(min)?Math.min(499999,Math.max(0,Math.round(min))):0;
  max=Number.isFinite(max)?Math.min(500000,Math.max(1,Math.round(max))):500000;
  if(min>=max){if(changed==='max')max=Math.min(500000,min+1);else min=Math.max(0,max-1);}
  $('minPopulation').value=min;$('maxPopulation').value=max;$('minSlider').value=min;$('maxSlider').value=max;
  $('rangeFill').style.left=min/5000+'%';$('rangeFill').style.right=(100-max/5000)+'%';
  $('minSlider').setAttribute('aria-valuetext','Above '+nf.format(min));$('maxSlider').setAttribute('aria-valuetext','Below '+nf.format(max));
  document.querySelectorAll('[data-min]').forEach(b=>b.classList.toggle('active',Number(b.dataset.min)===min&&max===500000&&!$('unknownFilter').checked));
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
  const f=filters();eligible=places.filter(p=>C.matches(p,f));
  if(selected&&!eligible.some(p=>p.id===selected.id))closePlace(false);
  majorPlaces=eligible.filter(p=>p.population.value>100000);
  // Major cities stay individual at every zoom, including the opening view.
  clusterIndex=new Supercluster({radius:35,maxZoom:18}).load(eligible.filter(p=>!(p.population.value>100000)).map(p=>({type:'Feature',properties:{i:p.index},geometry:{type:'Point',coordinates:[p.lon,p.lat]}})));
  countryLayers.setVisiblePlaces(eligible);page=0;renderResults();scheduleDraw();
  const unknown=eligible.filter(p=>p.population.value===null).length;
  $('mapStatus').textContent=nf.format(eligible.length)+' places'+(unknown?' · '+nf.format(unknown)+' unknown population':'');
  $('mapHelp').textContent=eligible.length===6&&f.minPopulation===100000&&f.maxPopulation===500000&&f.travel==='off'&&!f.query?'Six cities over 100,000. Adjust the range to explore more.':'Click a place for its population, languages, history and transport access.';
}
function renderResults(){
  const query=$('search').value,results=[...eligible].sort((a,b)=>(query?C.score(a,query)-C.score(b,query):0)||(b.population.value??-1)-(a.population.value??-1)||nameOrder.compare(a.name,b.name));
  const pages=Math.max(1,Math.ceil(results.length/PAGE_SIZE));page=Math.min(page,pages-1);
  $('resultsTitle').textContent=nf.format(results.length)+' matching '+(results.length===1?'place':'places');$('pagination').hidden=results.length<=PAGE_SIZE;
  $('pageLabel').textContent=`${page*PAGE_SIZE+1}–${Math.min((page+1)*PAGE_SIZE,results.length)} of ${nf.format(results.length)}`;$('prevPage').disabled=page===0;$('nextPage').disabled=page>=pages-1;
  const shown=results.slice(page*PAGE_SIZE,(page+1)*PAGE_SIZE);
  $('resultList').innerHTML=shown.length?shown.map(p=>`<button class="place-result ${selected?.id===p.id?'selected':''}" data-place="${p.index}"><span class="result-dot"></span><span class="result-text"><span class="result-name">${esc(p.name)}</span><span class="result-meta">${esc(db.meta.cantons[p.canton])} · ${esc(p.canton)}</span></span><span class="result-population">${p.population.value===null?'Unknown':nf.format(p.population.value)}</span></button>`).join(''):`<div class="empty-state">No places match these filters.<br>Search works within your population and travel settings.${query?'<br><button class="text-button" data-expand-population>Search all population records</button>':''}</div>`;
  $('resultList').querySelectorAll('[data-place]').forEach(b=>b.addEventListener('click',()=>openPlace(places[Number(b.dataset.place)])));
  $('resultList').querySelector('[data-expand-population]')?.addEventListener('click',()=>{$('minPopulation').value=0;$('maxPopulation').value=500000;$('unknownFilter').checked=true;updateRange();rebuild();});
}
function pickAt(point,padding=5){return hitTargets.filter(h=>Math.hypot(h.x-point.x,h.y-point.y)<=h.r+padding).sort((a,b)=>Math.hypot(a.x-point.x,a.y-point.y)-Math.hypot(b.x-point.x,b.y-point.y));}
function showCoincident(list,latlng){const div=document.createElement('div');div.className='coincident-places';const title=document.createElement('p');title.textContent='Choose a place at this location';div.appendChild(title);for(const p of list){const b=document.createElement('button');b.textContent=p.name+' ('+p.canton+')';b.onclick=()=>{map.closePopup();openPlace(p);};div.appendChild(b);}L.popup({maxWidth:280}).setLatLng(latlng).setContent(div).openOn(map);}
map.on('click',e=>{const hits=pickAt(e.containerPoint);if(!hits.length)return;const f=hits[0].f;if(f.properties.cluster){const zoom=clusterIndex.getClusterExpansionZoom(f.properties.cluster_id);if(zoom>map.getZoom()&&map.getZoom()<19)map.flyTo([f.geometry.coordinates[1],f.geometry.coordinates[0]],Math.min(zoom,19),{animate:!reduced,duration:.45});else showCoincident(clusterIndex.getLeaves(f.properties.cluster_id,Infinity).map(x=>places[x.properties.i]),e.latlng);}else{const near=hits.filter(h=>!h.f.properties.cluster&&Math.hypot(h.x-hits[0].x,h.y-hits[0].y)<7);if(near.length>1)showCoincident(near.map(h=>places[h.f.properties.i]),e.latlng);else openPlace(places[f.properties.i]);}});
map.on('mousemove',e=>{const h=pickAt(e.containerPoint,3)[0];$('map').style.cursor=h?'pointer':'';$('map').title=h?(h.f.properties.cluster?nf.format(h.f.properties.point_count)+' places. Click to zoom.':places[h.f.properties.i].name):'';});
map.on('move zoom resize',scheduleDraw);map.on('zoomend',syncStationLayer);
function factCard(label,value,note,source){return `<div class="fact"><div class="fact-label">${esc(label)}</div><strong class="fact-value ${value===null?'unknown-value':''}">${value===null?'Unknown':esc(value)}</strong>${note?`<p class="fact-note">${esc(note)}</p>`:''}${source?link(source,'View source','fact-source'):''}</div>`;}
function openPlace(p,{fromHash=false,animate=true}={}){
  if(!p||!eligible.some(x=>x.id===p.id))return;
  selected=p;map.closePopup();setControls(false);
  const f=C.facts(p,db),m=f.municipality,q=f.entity,t=p.transport,pop=p.population,foundation=f.foundation;
  const historic=[];if(q?.firstMention?.date)historic.push(`<dt>First written record</dt><dd>${link('https://www.wikidata.org/wiki/'+p.q+'#P1249',q.firstMention.date)}</dd>`);if(!foundation&&q?.inception?.date)historic.push(`<dt>Recorded entity inception</dt><dd>${link('https://www.wikidata.org/wiki/'+p.q+'#P571',q.inception.date)}</dd>`);
  const sources=[p.id.startsWith('SN:')?link(db.meta.sources.settlements,'swisstopo'):null,p.gn[0]?link('https://www.geonames.org/'+p.gn[0],'GeoNames'):null,p.osm[0]?link('https://www.openstreetmap.org/'+p.osm[0],'OpenStreetMap'):null,p.q?link('https://www.wikidata.org/wiki/'+p.q,'Wikidata'):null].filter(Boolean);
  $('placePanel').innerHTML=`<div class="place-top"><p class="eyebrow">${esc(db.meta.categories[p.category].toUpperCase())} / ${esc(p.canton)}</p><button id="closePlace" class="close-place" aria-label="Close place information">✕</button><h2 tabindex="-1">${esc(p.name)}</h2><p class="place-subtitle">${esc(db.meta.cantons[p.canton])}, Switzerland</p><a class="trip-research-button" href="${esc(window.atlasTripResearchUrl(p))}" target="_top"><span>Plan a trip here</span><span aria-hidden="true">↗</span></a></div><p class="place-description">${esc(q?.description||`A named locality in ${m?.name||'Unknown municipality'}.`)}</p><div class="facts">${factCard(pop.label,pop.value===null?null:nf.format(pop.value),pop.note,pop.source)}${factCard('Local language context',f.language.value,f.language.note,f.language.source)}${factCard('Founding date',foundation?.date||null,foundation?'Verified named town foundation; date qualifiers retained.':'A verified founding date was not found.',foundation?.source)}</div>
  <section class="info-section"><h3>Travel access at this location</h3><div class="transport-card ${t.rail?'yes':''}"><strong>${t.rail?'✓ Train station within 2 km':'No passenger train station within 2 km'}</strong><p>${esc(t.station?.name||'Unknown')} · <span class="distance">${t.railKm===null?'Unknown':t.railKm.toFixed(2)+' km'}</span></p>${link(country.access.stationSource,'Passenger station source','fact-source')}</div><div class="transport-card ${t.air?'yes':''}"><strong>${t.air?'✓ International airport within 50 km':'No qualifying international airport within 50 km'}</strong><p>${esc(t.airport?.name||'Unknown')}${t.airport?' ('+esc(t.airport.iata)+')':''} · <span class="distance">${t.airKm===null?'Unknown':t.airKm.toFixed(2)+' km'}</span></p>${t.airport?link(t.airport.sourceUrl,'Airport service source','fact-source'):''}</div><p>Great-circle distances from the mapped settlement point. The train test uses active passenger train and rack-railway stops. Proximity does not establish a direct service, a walkable route, or travel time.</p></section>
  ${foundation?`<section class="info-section"><h3>About this foundation date</h3><p>${esc(foundation.note)}</p></section>`:''}<section class="info-section"><h3>Place information</h3><dl><dt>Municipality</dt><dd>${esc(m?.name||'Unknown')}</dd><dt>Canton</dt><dd>${esc(db.meta.cantons[p.canton])}</dd><dt>Source population band</dt><dd>${esc(db.meta.bands[p.band]||'Unknown')}</dd><dt>Coordinates</dt><dd>${p.lat.toFixed(5)}° N<br>${p.lon.toFixed(5)}° E</dd>${historic.join('')}<dt>City boundary</dt><dd>${pop.scope==='municipality'&&pop.value>50000?'Official municipality outline':'Not drawn; threshold over 50,000'}</dd></dl>${p.aliases?`<p><strong>Other recorded names:</strong> ${esc(p.aliases)}</p>`:''}${historic.length?'<p>A first written record or entity inception is separate from a verified founding date.</p>':''}</section>
  ${m?.population&&pop.scope!=='municipality'?`<section class="info-section"><h3>Municipality context</h3><p><strong>${esc(m.population.name)}: ${nf.format(m.population.value)} residents.</strong> Entire source municipality, 31 December 2025; source geography 6 April 2025. This total is not assigned to this individual locality.</p></section>`:''}<section class="info-section"><h3>Location &amp; sources</h3><ul class="source-links">${sources.map(s=>'<li>'+s+'</li>').join('')}</ul><p>Unknown means this detail could not be established from the available sources.</p></section><div class="place-actions">${link(C.swissMapUrl(p),'Open Swiss map ↗')}<button id="copyPlaceLink">Copy place link</button></div>`;
  $('placePanel').style.setProperty('--place-color',C.PASTELS[p.language]);$('placePanel').hidden=false;$('placePanel').scrollTop=0;document.body.classList.add('details-open');
  $('closePlace').onclick=()=>closePlace();$('copyPlaceLink').onclick=async()=>{try{await navigator.clipboard.writeText(window.atlasShareUrl?.() || location.href);toast('Place link copied.');}catch{toast('Copy this page’s address to keep the place link.');}};
  if(!fromHash)history.replaceState(null,'','#place='+encodeURIComponent(p.id));
  const zoom=Math.min(19,Math.max(map.getZoom(),p.population.value>50000?11:14));if(animate&&!reduced)map.flyTo([p.lat,p.lon],zoom,{duration:.5});else map.setView([p.lat,p.lon],zoom,{animate:false});
  setTimeout(()=>{if(selected?.id!==p.id)return;const size=map.getSize();map.panInside([p.lat,p.lon],{paddingTopLeft:[35,75],paddingBottomRight:innerWidth<=800?[35,Math.min($('placePanel').offsetHeight+20,size.y*.68)]:[$('placePanel').offsetWidth+40,130],animate:!reduced});scheduleDraw();},animate&&!reduced?550:30);renderResults();
}
function closePlace(render=true){selected=null;$('placePanel').hidden=true;document.body.classList.remove('details-open');history.replaceState(null,'',location.pathname+location.search);scheduleDraw();if(render&&db)renderResults();}
function setControls(open){document.body.classList.toggle('controls-open',open);$('toggleControls').setAttribute('aria-expanded',String(open));}
function resetFilters(){clearTimeout(searchTimer);$('search').value='';$('minPopulation').value=100000;$('maxPopulation').value=500000;$('unknownFilter').checked=false;$('travelFilter').checked=false;$('travelModes').disabled=true;document.querySelector('input[name="travelMode"][value="either"]').checked=true;$('cantonFilter').value='';$('languageFilter').value='';$('urbanFilter').checked=false;updateRange();rebuild();}
function buildAirportLayer(){
  airportLayer=L.layerGroup(country.access.airports.map(a=>L.marker([a.lat,a.lon],{icon:L.divIcon({className:'airport-marker',html:`<span class="airport-badge ${a.eligibleForAccess?'':'seasonal'}"><span class="plane" aria-hidden="true">✈</span>${esc(a.iata)}</span>`,iconSize:[56,27],iconAnchor:[28,13]}),title:a.name,alt:a.name+' ('+a.iata+')',keyboard:true}).bindPopup(`<div class="airport-popup"><h3>${esc(a.name)}</h3><p>${esc(a.iata)} / ${esc(a.icao)} · ${esc({CH:'Switzerland',FR:'France',IT:'Italy',DE:'Germany'}[a.country]||a.country)}</p><p class="status ${a.eligibleForAccess?'':'seasonal'}">${esc(a.availability)}</p><p>${esc(a.serviceNote)}</p><p>Checked ${esc(a.checkedDate)}. ${a.country!=='CH'?'A nearby cross-border airport serving Swiss places.':''}</p>${link(a.sourceUrl,'Airport service evidence ↗')}<br>${link(a.coordinateSourceUrl,'Coordinate source ↗')}</div>`,{maxWidth:290})));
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
  const m=country.manifest,s=m.coverage,known=places.slice(0,35042).filter(p=>p.population.value!==null).length;
  return `<div class="coverage-grid"><div><strong>${nf.format(s.settlements)}</strong><span>main settlement records</span></div><div><strong>${nf.format(known)}</strong><span>with a positive population value</span></div><div><strong>${nf.format(s.stations)}</strong><span>passenger railway stops</span></div></div><p>A blank vector map: no road map, satellite imagery or background place labels. All six matched cities above 100,000 residents are shown individually on opening. Other named places appear as the population range changes. Dense groups cluster for readability.</p><h3>Population &amp; city boundaries</h3><p>The slider is strict: population must be greater than the minimum and less than the maximum. Unknown populations are excluded unless you explicitly add them with the separate checkbox; they cannot be evaluated against the range. ${link(m.sources.population,'FSO municipality totals')} cover permanent residents on 31 December 2025, using municipal geography dated 6 April 2025. These totals are attached to matched municipality names, not copied to each hamlet. Other dated place values come from Wikidata; positive GeoNames counts may have an unknown reference year and can be old.</p><p>${link(m.sources.boundaries,'Official swissBOUNDARIES3D outlines')} are drawn only for visible cities whose matched municipality has over 50,000 residents. The ten available outlines describe municipalities as of 1 January 2026, including countryside. They are not built-up urban-area borders. The population and boundary geography dates differ and are shown here explicitly.</p><h3>Language colors</h3><p>${link(m.sources.languages,'FSO HR_SPRGEB2020')} supplies each municipality’s predominant national-language area, aligned to the 2026 register. Dissolved municipal polygons create the four pastel regions. A color does not imply that only one language is spoken; multilingual communities are simplified by the predominant-area classification. Biel/Bienne and Evilard’s verified official German–French bilingual status appears in their place details. Unclassified communal areas are gray; lake areas remain neutral.</p><h3>What the travel filter tests</h3><p><strong>Either:</strong> passenger railway stop within 2 km <em>or</em> a qualifying international airport within 50 km. <strong>Both:</strong> both conditions must hold. Population, canton, language and search conditions still apply. These are great-circle distances from original named-place points, not municipal centroids, roads, walking distances, journey times or a proof of direct connections.</p><p>${link(m.sources.stations,'FOT/DiDok passenger service points via SBB')} were retrieved from the 23 October 2026 registry and filtered to records valid on 24 October 2026 with a passenger stop, timetable flag and TRAIN or RACK_RAILWAY mode. Bus-only, tram-only, freight-only and funicular-only records do not qualify. The optional station dots are visible from zoom 11.</p><h3>Airports</h3><p>Nine Swiss and nearby foreign passenger airports have sourced evidence in this snapshot. Eight qualify for the air-access calculation. Sion is shown as a dashed seasonal airport, but its verified 2026 passenger season has ended; it does not qualify for the air-access calculation. Basel EuroAirport is physically in France. Malpensa, Linate and Friedrichshafen are included because they fall within 50 km of at least one Swiss settlement. This is a conservative sourced set, not a claim to include every international-entry private airfield. Airport markers link to service and coordinate sources, checked 24 October 2026. Flight schedules can change.</p><h3>Train lines</h3><p>The line overlay uses ${link(m.sources.railways,'the FOT railway infrastructure network')}. The source geometry is dated <strong>${esc(m.dataDates.railwayGeometry)}</strong>; its downloadable asset was refreshed in 2025. It covers standard-gauge, narrow-gauge, rack and tram infrastructure and may include freight sections. It is not a live route planner or a current passenger timetable. Rail access is calculated separately from the newer passenger-station registry.</p><h3>Settlement inventory &amp; history</h3><p>All ${nf.format(s.settlements)} records from the compiled list are retained at their original coordinates, with ${nf.format(s.urbanParts)} optional urban locality records. ${link(db.meta.sources.settlements,'swisstopo swissNAMES3D')} is supplemented with corroborated GeoNames and OpenStreetMap places. This includes hamlets, farmsteads and seasonal localities, and cannot guarantee every informal name. Specifically verified founding dates preserve traditional or approximate qualifiers. First written mention and administrative inception remain separate; missing details read <strong>Unknown</strong>.</p><h3>Attribution &amp; reuse</h3><p>Place records and boundaries © swisstopo; population and language areas © FSO; rail infrastructure and DiDok data © FOT / SBB. GeoNames CC BY 4.0; OpenStreetMap contributors ODbL 1.0; Wikidata structured values CC0; OurAirports coordinate points public domain. Leaflet and Supercluster licenses are included with the app. Settlement compilation: 14 October 2026; transport enrichment: 24 October 2026.</p>`;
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
document.querySelectorAll('[data-min]').forEach(b=>b.onclick=()=>{$('minPopulation').value=b.dataset.min;$('maxPopulation').value=500000;$('unknownFilter').checked=false;updateRange();rebuild();});
for(const id of ['unknownFilter','cantonFilter','languageFilter'])$(id).onchange=()=>{updateRange();rebuild();};
$('travelFilter').onchange=()=>{$('travelModes').disabled=!$('travelFilter').checked;rebuild();};document.querySelectorAll('input[name="travelMode"]').forEach(r=>r.onchange=rebuild);
$('airportsLayer').onchange=()=>{if(!airportLayer)buildAirportLayer();if($('airportsLayer').checked)airportLayer.addTo(map);else map.removeLayer(airportLayer);};$('railwaysLayer').onchange=toggleRailways;
$('urbanFilter').onchange=async()=>{if($('urbanFilter').checked&&!urbanLoaded){$('urbanFilter').disabled=true;try{const rows=await country.loadUrbanParts(),start=places.length;places.push(...rows.map((r,i)=>C.prepare(C.unpack(r,db,start+i),db,country.access)));urbanLoaded=true;}catch(e){$('urbanFilter').checked=false;toast('Urban locality data could not load.');}finally{$('urbanFilter').disabled=false;}}rebuild();};
$('clearFilters').onclick=resetFilters;$('prevPage').onclick=()=>{page--;renderResults();};$('nextPage').onclick=()=>{page++;renderResults();};$('resetView').onclick=()=>{closePlace();map.fitBounds(CH_BOUNDS,{paddingTopLeft:[30,85],paddingBottomRight:[35,145],animate:!reduced});};$('toggleControls').onclick=()=>setControls(!document.body.classList.contains('controls-open'));
for(const id of ['aboutButton','coverageLink','legendInfo'])$(id).onclick=showAbout;$('closeAbout').onclick=()=>$('aboutDialog').close();$('aboutDialog').onclick=e=>{if(e.target===$('aboutDialog'))$('aboutDialog').close();};
document.addEventListener('keydown',e=>{if(e.key==='/'&&!['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName)&&!$('aboutDialog').open){e.preventDefault();setControls(true);$('search').focus();}if(e.key==='Escape'&&!$('aboutDialog').open){if(selected)closePlace();setControls(false);}});addEventListener('resize',()=>{map.invalidateSize({animate:false});scheduleDraw();});
async function load(){
  try{
    country=await loadCountry();db=country.atlas;places=db.rows.map((r,i)=>C.prepare(C.unpack(r,db,i),db,country.access));countryLayers=createCountryLayers(L,map,country,C);
    for(const [code,name]of Object.entries(db.meta.cantons))$('cantonFilter').add(new Option(name+' ('+code+')',code));
    for(const id of ['search','minPopulation','maxPopulation','minSlider','maxSlider','unknownFilter','airportsLayer','railwaysLayer','travelFilter','cantonFilter','languageFilter','urbanFilter'])$(id).disabled=false;
    updateRange();rebuild();$('aboutContent').innerHTML=aboutContent();
    const id=new URLSearchParams(location.hash.slice(1)).get('place');if(id){let p=places.find(p=>p.id===id);if(!p){const rows=await country.loadUrbanParts(),start=places.length;places.push(...rows.map((r,i)=>C.prepare(C.unpack(r,db,start+i),db,country.access)));urbanLoaded=true;p=places.find(p=>p.id===id);if(p)$('urbanFilter').checked=true;}if(p){$('minPopulation').value=0;$('maxPopulation').value=500000;$('unknownFilter').checked=p.population.value===null;updateRange();rebuild();openPlace(p,{fromHash:true,animate:false});}else toast('That place is not in this atlas snapshot.');}
    window.SwissSettlementAtlas={countryCode:'CH',get manifest(){return country.manifest;},get map(){return map;},get filters(){return filters();},getVisiblePlacesGeoJSON:()=>toFeatureCollection(eligible,C),getAllLoadedPlacesGeoJSON:()=>toFeatureCollection(places,C),getVisibleBoundaryIds:()=>[...C.boundaryMunicipalities(eligible)]};
  }catch(error){console.error(error);$('fatalMessage').textContent=error.message;$('fatalError').hidden=false;$('mapStatus').textContent='Data unavailable';$('resultList').innerHTML='<p class="empty-state">The country data could not load.</p>';}
}
document.fonts.ready.then(scheduleDraw);
load();
