import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
const core=require(path.join(process.cwd(),'public/maps/expanded/core.js'));
const read=async(slug:string,file:string)=>JSON.parse(await readFile(path.join('public/maps',slug,'data',file),'utf8'));
const range={minPopulation:100000,maxPopulation:20000000,showUnknown:false,travel:'off',query:'',canton:'',language:''};
test('new population/access filters retain strict ranges and Either/Both semantics',()=>{
 assert.equal(core.populationPasses(100000,range),false);assert.equal(core.populationPasses(100001,range),true);assert.equal(core.populationPasses(20000000,range),false);assert.equal(core.populationPasses(null,range),false);assert.equal(core.populationPasses(null,{...range,showUnknown:true}),true);
 assert.equal(core.travelPasses({air:true,rail:false},'either'),true);assert.equal(core.travelPasses({air:true,rail:false},'both'),false);assert.equal(core.travelPasses({air:true,rail:true},'both'),true);
 const access={railThresholdKm:2,airThresholdKm:50,stations:[{}],airports:[{name:'International'},{name:'Domestic'}],places:{p:[0,2,0,60,1,30]}};
 assert.equal(core.transportFact({id:'p'},access,{international:true,domestic:false}).air,false);assert.equal(core.transportFact({id:'p'},access,{international:false,domestic:true}).air,true);assert.equal(core.transportFact({id:'p'},access,{international:false,domestic:false}).air,false);assert.equal(core.transportFact({id:'p'},access,{international:true,domestic:false}).rail,true);
});
for(const[slug,code]of[['argentina','AR'],['belgium','BE'],['south-africa','ZA']]){
 test(slug+' has complete sourced point, boundary, language and transport data',async()=>{
  const m=await read(slug,'manifest.json'),d=await read(slug,'settlements.json'),a=await read(slug,'access.json');assert.equal(m.code,code);assert.ok(d.places.length>1000);assert.equal(new Set(d.places.map((p:{id:string})=>p.id)).size,d.places.length);
  assert.ok(d.places.some((p:{population:{value:number|null}})=>(p.population.value??0)>100000));
  for(const p of d.places){assert.ok(p.sources.length&&p.name);assert.ok(Number.isFinite(p.lat)&&Number.isFinite(p.lon)&&Math.abs(p.lat)<=85&&Math.abs(p.lon)<=180);assert.ok(p.language.code in m.languageGroups);if(p.population.value!==null)assert.ok(Number.isFinite(p.population.value)&&p.population.source);const row=a.places[p.id];assert.equal(row.length,6);}
  for(const file of['country.geojson','languages.geojson','city-boundaries.geojson','railways.geojson']){const geo=await read(slug,file);assert.equal(geo.type,'FeatureCollection');assert.ok(geo.features.length>0);}
  assert.ok(a.airports.length>0&&a.stations.length>0);assert.equal(a.airThresholdKm,50);assert.equal(a.railThresholdKm,2);
  const languages=await read(slug,'languages.geojson');for(const f of languages.features)assert.ok(f.properties.language in m.languageGroups);
 });
}
test('world map exposes exactly6 available atlases and labels every existing outline',async()=>{
 const world=JSON.parse(await readFile('public/maps/world/world.json','utf8'));assert.deepEqual(Object.keys(world.available).sort(),['AR','BE','BR','CH','MN','ZA']);assert.equal(world.countries.length,251);for(const c of world.countries){assert.ok(c.path&&c.name);assert.ok(Number.isFinite(c.label.x)&&Number.isFinite(c.label.y));}
});
