/* Country data adapter: no map, document, server, credentials, or global bounds. */
export const COUNTRY_CODE='MN';
export async function loadCountry(baseUrl=new URL('./data/',import.meta.url)){
  const read=async name=>{const r=await fetch(new URL(name,baseUrl));if(!r.ok)throw new Error('Could not load '+name+' ('+r.status+').');return r.json();};
  const manifest=await read('country-manifest.json');
  if(manifest.id!==COUNTRY_CODE||manifest.crs!=='EPSG:4326')throw new Error('Unsupported country data contract.');
  const [atlas,outline,languages,cityBoundaries,access]=await Promise.all(['settlements','outline','languages','cityBoundaries','access'].map(k=>read(manifest.resources[k])));
  return {manifest,atlas,outline,languages,cityBoundaries,access,loadRailways:()=>read(manifest.resources.railways)};
}
export function toFeatureCollection(places,core){return {type:'FeatureCollection',features:places.map(p=>core.placeFeature(p))};}
export function createCountryLayers(L,map,data,core){
  for(const [name,zIndex]of [['countryFill',200],['countryBorder',300],['cityBorders',370]])if(!map.getPane(name))map.createPane(name).style.zIndex=zIndex;
  const languageLayer=L.geoJSON(data.languages,{pane:'countryFill',interactive:false,style:f=>({stroke:false,fillColor:core.PASTELS[f.properties.language]||core.PASTELS.unknown,fillOpacity:1})}).addTo(map);
  const outlineLayer=L.geoJSON(data.outline,{pane:'countryBorder',interactive:false,style:{color:'#a0a69c',weight:1.25,fill:false,opacity:.85}}).addTo(map);
  const boundaryLayer=L.geoJSON(null,{pane:'cityBorders',interactive:false,style:{color:'#836957',weight:1.65,opacity:.85,fill:false}}).addTo(map);
  return {languageLayer,outlineLayer,boundaryLayer,setVisiblePlaces(places){const ids=core.boundaryMunicipalities(places);boundaryLayer.clearLayers();boundaryLayer.addData({type:'FeatureCollection',features:data.cityBoundaries.features.filter(f=>ids.has(f.properties.municipalityId))});},remove(){map.removeLayer(languageLayer);map.removeLayer(outlineLayer);map.removeLayer(boundaryLayer);}};
}
