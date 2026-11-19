export async function loadCountry(baseUrl){
 const read=async name=>{const response=await fetch(new URL(name,baseUrl));if(!response.ok)throw Error('Could not load '+name+' ('+response.status+').');return response.json();};
 const manifest=await read('manifest.json');if(manifest.code!==document.body.dataset.country)throw Error('Country data does not match this page.');
 const [atlas,outline,languages,cityBoundaries,access]=await Promise.all(['settlements.json','country.geojson','languages.geojson','city-boundaries.geojson','access.json'].map(read));
 atlas.meta={cantons:Object.fromEntries(atlas.places.map(p=>[p.admin1,p.admin1Name])),languageGroups:manifest.languageGroups};
 for(const[code,g]of Object.entries(manifest.languageGroups)){window.AtlasCore.PASTELS[code]=g.color;window.AtlasCore.LANGUAGE_NAMES[code]=g.label;}
 manifest.coverage.initialCities=atlas.places.filter(p=>p.population.value>100000&&p.population.value<20000000).length;
 return {manifest,atlas,outline,languages,cityBoundaries,access,loadRailways:()=>read('railways.geojson')};
}
export function toFeatureCollection(places,core){return {type:'FeatureCollection',features:places.map(p=>core.placeFeature(p,document.body.dataset.country))};}
export function createCountryLayers(L,map,data,core){
 for(const[name,z]of[['countryFill',200],['countryBorder',300],['cityBorders',370]])if(!map.getPane(name))map.createPane(name).style.zIndex=z;
 const base=L.geoJSON(data.outline,{pane:'countryFill',interactive:false,style:{stroke:false,fillColor:'#e8e9e7',fillOpacity:1}}).addTo(map);
 const languages=L.geoJSON(data.languages,{pane:'countryFill',interactive:false,style:f=>({stroke:false,fillColor:core.PASTELS[f.properties.language]||core.PASTELS.unknown,fillOpacity:1})}).addTo(map);
 const outline=L.geoJSON(data.outline,{pane:'countryBorder',interactive:false,style:{color:'#a0a69c',weight:1.25,fill:false,opacity:.85}}).addTo(map);
 const boundaries=L.geoJSON(null,{pane:'cityBorders',interactive:false,style:{color:'#836957',weight:1.65,opacity:.85,fill:false}}).addTo(map);
 return {setVisiblePlaces(places){const ids=core.boundaryMunicipalities(places);boundaries.clearLayers();boundaries.addData({type:'FeatureCollection',features:data.cityBoundaries.features.filter(f=>ids.has(String(f.properties.municipalityId)))});},remove(){for(const layer of[base,languages,outline,boundaries])map.removeLayer(layer);}};
}
