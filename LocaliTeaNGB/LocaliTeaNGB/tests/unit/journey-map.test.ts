import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {planSwissJourney} from '@/lib/research-agent/journey';
import {ALL_MODES} from '@/lib/research-agent/travel-modes';
import {clipToCountry,flightEntry,pointInCountry} from '@/lib/research-agent/map-geometry';
import {railPath} from '@/lib/research-agent/rail-network';
import {runResearchAgent} from '@/lib/research-agent/agent';
import type {JourneyPlan,Coordinate} from '@/lib/research-agent/journey-types';
import {installJourneyOverlay} from '../../public/maps/switzerland/journey-overlay.js';

const date='2030-05-20';
const swiss={name:'Zurich',country:'Switzerland',country_code:'CH',latitude:47.36667,longitude:8.55,timezone:'Europe/Zurich'};
const interlaken={name:'Interlaken',country:'Switzerland',country_code:'CH',latitude:46.68387,longitude:7.86638,timezone:'Europe/Zurich'};
const abroad={name:'New York',country:'United States',country_code:'US',latitude:40.71,longitude:-74.0,timezone:'America/New_York'};
const base={origin:'Zurich, Switzerland',destination:'Interlaken',date,preference:'fastest' as const};
function fixture({international=false,category='IR',walk=false}={}){
 const calls:URL[]=[];
 const fetcher:typeof fetch=async value=>{
  const u=new URL(String(value));calls.push(u);
  if(u.hostname==='geocoding-api.open-meteo.com')return Response.json({results:[u.searchParams.get('countryCode')==='CH'?interlaken:international?abroad:swiss]});
  if(u.hostname==='routing.openstreetmap.de')return Response.json({code:'Ok',routes:[{duration:600,geometry:{type:'LineString',coordinates:[[8.55,47.36667],[8.3,47.1],[7.86638,46.68387]]}}]});
  if(u.hostname==='transport.opendata.ch'){
   const from={station:{name:'Zürich HB',coordinate:{x:47.378,y:8.54}},departure:`${date}T12:00:00+02:00`};
   const to={station:{name:'Interlaken West',coordinate:{x:interlaken.latitude,y:interlaken.longitude}},arrival:`${date}T13:00:00+02:00`};
   const footTo={station:{name:'Interlaken centre',coordinate:{x:46.68,y:7.87}},arrival:`${date}T13:10:00+02:00`};
   const sections=[{departure:from,arrival:to,journey:{category,name:'Fixture '+category}}];
   const payload:{from:typeof from;to:typeof to;transfers:number;sections:unknown[]}={from,to,transfers:0,sections};
   if(walk){payload.to=footTo;payload.sections.push({departure:{...to,departure:`${date}T13:00:00+02:00`},arrival:footTo,journey:null,walk:{duration:600}});}
   return Response.json({connections:[payload]});
  }
  throw new Error('Unexpected fixture source');
 };
 return {fetcher,calls};
}

test('flights off blocks all flight legs and links; a transatlantic gap is explicit',async()=>{
 const {fetcher}=fixture({international:true});const result=await planSwissJourney({...base,origin:'New York, United States',modes:{...ALL_MODES,air:false}},fetcher);
 const p=result.data as JourneyPlan;assert.equal(result.ok,true);assert.equal(p.flightSearches.length,0);assert.equal(p.segments.some(s=>s.mode==='air'),false);assert.equal(p.status,'unavailable');assert.ok(p.gaps.length);
});

test('source cannot smuggle in disabled trains, buses or other public transport',async()=>{
 for(const [category,disabled]of [['IR','train'],['BUS','bus'],['TRAM','public']] as const){
  const {fetcher}=fixture({category});const modes={...ALL_MODES,air:false,car:false,walk:false,[disabled]:false};
  const result=await planSwissJourney({...base,modes},fetcher);const p=result.data as JourneyPlan;
  assert.equal(result.ok,true);assert.ok(p.segments.every(s=>modes[s.mode]));assert.equal(p.segments.some(s=>s.mode===disabled),false);assert.ok(p.gaps.length);
 }
});

test('car off never creates a private-ride fallback for an unverified origin transfer',async()=>{
 const {fetcher}=fixture({international:true});const modes={...ALL_MODES,car:false,walk:false};
 const result=await planSwissJourney({...base,origin:'New York, United States',modes},fetcher);const p=result.data as JourneyPlan;
 assert.equal(p.segments.some(s=>s.mode==='car'||s.mode==='walk'),false);assert.ok(p.gaps.some(g=>g.from==='New York'));assert.equal(p.duration.complete,false);
});

test('walking off leaves gaps or uses an enabled car without silently adding a walk',async()=>{
 for(const car of [false,true]){
  const {fetcher}=fixture({walk:true});const modes={...ALL_MODES,air:false,walk:false,car};
  const result=await planSwissJourney({...base,modes},fetcher);const p=result.data as JourneyPlan;
  assert.ok(p.segments.some(s=>s.mode==='train'));assert.equal(p.segments.some(s=>s.mode==='walk'),false);
  if(!car)assert.ok(p.gaps.length>0);else assert.ok(p.segments.some(s=>s.mode==='car'));
 }
});

test('all modes off is rejected before source access',async()=>{
 const modes=Object.fromEntries(Object.keys(ALL_MODES).map(k=>[k,false]));
 const result=await planSwissJourney({...base,modes},async()=>{throw new Error('No network permitted');});
 assert.equal(result.ok,false);assert.equal(result.code,'INVALID_JOURNEY');
});

test('LLM cannot re-enable a method disabled in the trip form',async()=>{
 const modes={...ALL_MODES,car:false};let count=0;
 const mock:typeof fetch=async url=>{
  assert.match(String(url),/openrouter/);count++;
  return Response.json({choices:[{message:count===1?{content:null,tool_calls:[{id:'bad-modes',type:'function',function:{name:'plan_swiss_journey',arguments:JSON.stringify({...base,modes:ALL_MODES})}}]}:{content:'The disabled car option must stay off.'}}]});
 };
 const result=await runResearchAgent({prompt:'Plan my trip.',allowExternalRequests:true,journey:{...base,modes}},{apiKey:'fixture-key',fetch:mock});
 assert.equal(result.journey,undefined);assert.match(JSON.stringify(result.trace),/TRIP_CONSTRAINT_MISMATCH/);
});

test('clipping splits outside legs and excludes polygon holes, not just the bounding box',()=>{
 const ring:Coordinate[]=[[0,0],[10,0],[10,10],[0,10],[0,0]],hole:Coordinate[]=[[4,4],[6,4],[6,6],[4,6],[4,4]];
 const pieces=clipToCountry([[-2,5],[12,5]],[[ring,hole]]);
 assert.equal(pieces.length,2);assert.deepEqual(pieces[0],[[0,5],[4,5]]);assert.deepEqual(pieces[1],[[6,5],[10,5]]);
 assert.equal(pointInCountry([5,5],[[ring,hole]]),false);
 assert.equal(clipToCountry([[-3,-3],[-2,-2]],[[ring]]).length,0);
});

test('international flight begins just outside the Swiss view rather than plotting its overseas origin',()=>{
 const line=flightEntry([-74,40.7],[8.5555,47.4581]);
 assert.equal(line.length,2);assert.deepEqual(line[1],[8.5555,47.4581]);assert.ok(line[0][0]>=5.69&&line[0][0]<=10.71);assert.ok(line[0][1]>=45.59&&line[0][1]<=48.06);
 assert.ok(Math.abs(line[0][0]-line[1][0])<6);
});

test('existing rail infrastructure supplies a physical path when its graph connects the stations',async()=>{
 const line=await railPath([7.4391,46.9488],[7.8578,46.6816]);assert.ok(line&&line.length>20);
 assert.equal(await railPath([-74,40],[7.4391,46.9488]),null);
});

test('map output keeps the itinerary IDs and excludes all foreign ground-route pieces',async()=>{
 const {fetcher}=fixture({international:true});const result=await planSwissJourney({...base,origin:'New York, United States'},fetcher);const p=result.data as JourneyPlan;
 const outline=JSON.parse(await readFile('public/maps/switzerland/data/country.geojson','utf8'));const polygon=outline.features[0].geometry.coordinates;
 assert.ok(p.map?.features.some(f=>f.properties.mode==='air'&&f.geometry.type==='LineString'));
 for(const f of p.map!.features){
  assert.ok(f.properties.segmentId==='destination'||p.segments.some(s=>s.id===f.properties.segmentId));
  if(f.properties.mode!=='air'&&f.geometry.type==='LineString'){
   for(let i=1;i<f.geometry.coordinates.length;i++){
    const a:Coordinate=f.geometry.coordinates[i-1],b:Coordinate=f.geometry.coordinates[i];assert.equal(pointInCountry([(a[0]+b[0])/2,(a[1]+b[1])/2],[polygon]),true);
   }
  }
 }
});

test('existing map overlay accepts only its same-origin parent and uses the provided map instance',()=>{
 const keys=['window','parent','location','document','addEventListener','requestAnimationFrame'];
 const old=keys.map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)] as const);
 let receive:((e:unknown)=>void)|undefined;let rendered=0;const messages:unknown[]=[];
 const parent={postMessage:(message:unknown)=>messages.push(message)};
 const layer={bindTooltip:()=>layer,on:()=>layer};const group={addTo:()=>group,clearLayers:()=>undefined};
 try{
  const globals:Record<string,unknown>={window:{},parent,location:{origin:'https://localitea.test',search:'?journey=1'},document:{body:{classList:{add:()=>undefined}},createElement:()=>({textContent:'',style:{}})},addEventListener:(_name:string,fn:(e:unknown)=>void)=>{receive=fn;},requestAnimationFrame:(fn:()=>void)=>fn()};
  for(const [key,value]of Object.entries(globals))Object.defineProperty(globalThis,key,{value,configurable:true});
  const L={layerGroup:()=>group,geoJSON:(collection:{features:unknown[]})=>{rendered+=collection.features.length;return {addTo:()=>layer};},circleMarker:()=>layer};
  const map={createPane:()=>({style:{}}),invalidateSize:()=>undefined,fitBounds:()=>undefined};
  installJourneyOverlay(L,map);
  const data={type:'FeatureCollection',features:[{type:'Feature',properties:{mode:'train',segmentId:'swiss-0',label:'Bern → Interlaken',step:1,quality:'rail_network'},geometry:{type:'LineString',coordinates:[[7.4391,46.9488],[7.8578,46.6816]]}}]};
  receive!({origin:'https://evil.test',source:parent,data:{type:'atlas:journey:set',data}});assert.equal(rendered,0);
  receive!({origin:'https://localitea.test',source:{},data:{type:'atlas:journey:set',data}});assert.equal(rendered,0);
  receive!({origin:'https://localitea.test',source:parent,data:{type:'atlas:journey:set',data}});assert.equal(rendered,1);
  assert.ok(messages.some(m=>(m as {type:string}).type==='atlas:journey-rendered'));
 }finally{for(const [key,descriptor]of old){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else Reflect.deleteProperty(globalThis,key);}}
});
