from pathlib import Path
import re,json,shutil
r=Path(__file__).resolve().parents[1];u=r/'update/public/maps';old=r.parent/'chatbot_connect/work/travel-ai-prototype/public/maps/brazil';(u/'expanded').mkdir(parents=True,exist_ok=True)
html=(old/'index.html').read_text();app=(old/'app.js').read_text()
# Preserve the proven marker canvas, clustering, filters and responsive map controls.
app=app.replace("from './country-adapter.js'","from '../expanded/country-adapter.js'")
app=app.replace("NATIONAL_BOUNDS=[[-33.76,-73.99],[5.28,-28.84]]","NATIONAL_BOUNDS=JSON.parse(document.body.dataset.bounds)")
# Accept the original file's exact spelling without assuming its previous bounds.
app=re.sub(r'NATIONAL_BOUNDS=\[\[.*?\]\]',"NATIONAL_BOUNDS=JSON.parse(document.body.dataset.bounds)",app,count=1)
app=app.replace("minZoom:3","minZoom:2")
start=app.index('map.attributionControl.addAttribution(');end=app.index('\n',start)
app=app[:start]+'''map.attributionControl.addAttribution('Sources: see coverage · © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> · GeoNames');'''+app[end:]
start=app.index('function openPlace(');end=app.index('\nfunction closePlace(',start)
app=app[:start]+'''function openPlace(p,{fromHash=false,animate=true,preserveView=false}={}){
 if(!p||!eligible.some(x=>x.id===p.id))return;const previousScroll=$('placePanel').scrollTop;selected=p;if(!preserveView){map.closePopup();setControls(false);}
 const pop=p.population,language=p.languageFact||{},foundation=p.foundation,t=p.transport,admin=p.administrativePopulation;
 const boundary=country.cityBoundaries.features.find(f=>String(f.properties.municipalityId)===String(p.municipalityId||p.id));const hasBoundary=pop.value>50000&&boundary;
 $('placePanel').innerHTML=`<div class="place-top"><p class="eyebrow">${esc(p.category||'Permanent settlement')}</p><button id="closePlace" class="close-place" aria-label="Close place information">✕</button><h2 tabindex="-1">${esc(p.name)}</h2><p class="place-subtitle">${esc(p.admin1Name||'Unknown region')}, ${esc(country.manifest.name)}</p></div>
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
'''+app[end:]
app=app.replace("history.replaceState(null,'',location.pathname+location.search);","history.replaceState(null,'',location.pathname+location.search);window.dispatchEvent(new Event('atlas:placechange'));")
start=app.index('function refreshAirports(){');end=app.index('\nasync function toggleRailways',start)
app=app[:start]+'''function refreshAirports(){
 if(!country)return;if(airportLayer)map.removeLayer(airportLayer);const types=filters().airportTypes;
 airportLayer=L.layerGroup(country.access.airports.filter(a=>types[a.displayCategory]).map(a=>L.marker([a.lat,a.lon],{icon:L.divIcon({className:'airport-marker',html:`<span class="airport-badge ${a.displayCategory==='domestic'?'domestic':''}"><span class="plane" aria-hidden="true">✈</span>${esc(a.iata||a.icao||'AIR')}</span>`,iconSize:[56,27],iconAnchor:[28,13]}),title:a.name,alt:a.name,keyboard:true}).bindPopup(`<div class="airport-popup"><h3>${esc(a.name)}</h3><p>${esc(a.iata||'Unknown')} / ${esc(a.icao||'Unknown')}</p><p class="status">${a.displayCategory==='international'?'International passenger airport':'Domestic / regional passenger airport'}</p><p>${esc(a.serviceNote||'')}</p><p>Evidence date: ${esc(a.evidenceDate||'Unknown')}. Check the operator for current routes and service.</p>${link(a.sourceUrl,'Service evidence ↗')}<br>${link(a.coordinateSourceUrl,'Coordinate source ↗')}</div>`,{maxWidth:300})));
 if($('airportsLayer').checked)airportLayer.addTo(map);
}
'''+app[end:]
start=app.index('function aboutContent(){');end=app.index('\nfunction showAbout',start)
app=app[:start]+'''function aboutContent(){const m=country.manifest,known=places.filter(p=>p.population.value!=null).length;
 return `<div class="coverage-grid"><div><strong>${nf.format(places.length)}</strong><span>settlement records</span></div><div><strong>${nf.format(known)}</strong><span>reported populations</span></div><div><strong>${nf.format(country.access.stations.length)}</strong><span>qualifying passenger stops</span></div></div>
 <h3>Coverage and interpretation</h3>${(m.notes||[]).map(note=>'<p>'+esc(note)+'</p>').join('')}
 <h3>Language colors</h3><p>${esc(m.languageDescription||'Dated language context; not exclusive language territories.')}</p>
 <h3>Population filters and boundaries</h3><p>The population must be strictly greater than the minimum and less than the maximum. Unknown counts require their own checkbox and cannot pass a numeric range. Administrative totals are not copied to every village. Visible matched places over50,000 have sourced administrative/census outlines; these may include rural territory and are not automatically built-up or metropolitan footprints.</p>
 <h3>Transport evidence</h3>${(country.access.notes||[]).map(note=>'<p>'+esc(note)+'</p>').join('')}<p>The rail layer shows real infrastructure geometry. Proximity to a line alone does not establish passenger service; a qualifying stop must be within2 km. Air requires a selected-category passenger airport within50 km. Either and Both continue to obey all population and other filters. Distances are straight-line, not road access, border-entry or a live journey.</p>
 <h3>Sources and release dates</h3><ul>${(m.sources||[]).map(s=>'<li>'+link(s.url,s.label)+(s.date?' · '+esc(s.date):'')+(s.license?' · '+esc(s.license):'')+'</li>').join('')}</ul><p>Founding dates remain Unknown unless an individually sourced historical event is available. Counts and transport records are saved snapshots. GeoNames CC BY4.0; © OpenStreetMap contributors, ODbL; other licenses appear with sources. Leaflet and Supercluster licenses accompany the shared libraries.</p>`;
}
'''+app[end:]
app=app.replace('places=db.rows.map((r,i)=>C.prepare(C.unpack(r,db,i),db,country.access));','places=db.places.map((p,i)=>C.prepare(p,db,country.access,i));')
start=app.index('  for(const[code,name]of Object.entries(db.meta.languageNames))');end=app.index('\n  ',start+3)
app=app[:start]+"  for(const[code,g]of Object.entries(db.meta.languageGroups))$('languageFilter').add(new Option(g.label,code));"+app[end:]
app=app.replace('esc(g.legend)','esc(g.label)').replace("window.BrazilSettlementAtlas={countryCode:'BR'","window.ExpandedSettlementAtlas={get countryCode(){return country.manifest.code;}")
app=app.replace("country=await loadCountry();","country=await loadCountry(new URL('./data/',location.href));")
# Generic engine uses exactly the prior slider endpoints and control IDs.
(u/'expanded/atlas.js').write_text(app)
(u/'expanded/atlas.css').write_bytes((old/'styles.css').read_bytes())
(u/'expanded/theme.css').write_text((old.parent.parent/'styles/theme.css').read_text()+"\n.atlas-page .language-keys{flex-wrap:wrap;max-height:90px;overflow:auto}\n")
for slug,code,name,bounds in [('argentina','AR','Argentina',[[-55.1,-73.6],[-21.8,-53.6]]),('belgium','BE','Belgium',[[49.49,2.54],[51.51,6.41]]),('south-africa','ZA','South Africa',[[-34.83,16.45],[-22.12,32.89]])]:
 d=u/slug;d.mkdir(parents=True,exist_ok=True)
 h=html.replace('BRAZIL, PLACE BY PLACE',name.upper()+', PLACE BY PLACE').replace('Brazil',name).replace('COUNTRY ATLAS <span>BR','COUNTRY ATLAS <span>'+code).replace('aria-hidden="true">BR','aria-hidden="true">'+code)
 h=h.replace('data-atlas="brazil"',f'data-atlas="{slug}" data-country="{code}" data-bounds=\'{json.dumps(bounds)}\'')
 h=h.replace('href="./styles.css"','href="../expanded/atlas.css"').replace('href="/styles/theme.css"','href="../expanded/theme.css"').replace('src="./core.js"','src="../expanded/core.js"').replace('src="./app.js"','src="../expanded/atlas.js"').replace('href="./"','href="./index.html"').replace('href="./favicon.svg"','href="data:,"')
 h=h.replace('State / federal district','Province / region').replace('All states','All regions').replace('Language context · official / coofficial','Language context')
 h=re.sub(r'(<select id="languageFilter".*?>).*?(</select>)',r'\1<option value="">All languages</option>\2',h,flags=re.S)
 h=h.replace('Municipal totals are assigned once to their seats. Smaller localities retain Unknown when no separate count is verified.','Dates and geographic scope appear in each place’s details. Unknown counts require their own checkbox.')
 h=re.sub(r'Types apply to the layer and air-access filter\..*?each airport has dated evidence\.','Types affect both the overlay and access filter. Each airport shows dated service evidence.',h)
 h=h.replace('Rail, metro and trams; passenger stops appear as you zoom','Mapped rail infrastructure; qualifying passenger stops appear as you zoom')
 (d/'index.html').write_text(h)
print('Generated common atlas UI and three country pages')
