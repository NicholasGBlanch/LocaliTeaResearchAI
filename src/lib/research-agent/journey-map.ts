import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {clipToCountry,flightEntry,pointInCountry,thinLine} from './map-geometry';
import type {Polygon} from './map-geometry';
import {railPath} from './rail-network';
import type {Coordinate,JourneyMap,JourneyPlan,MapFeature,Point,Mode} from './journey-types';
let pending:Promise<{polygons:Polygon[];stations:Map<string,Point>}>|undefined;
const normalized=(s:string)=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
async function assets(){
  if(!pending)pending=(async()=>{
    const directory=path.join(process.cwd(),'public/maps/switzerland/data');
    const [outline,access]=await Promise.all(['country.geojson','access.json'].map(async f=>JSON.parse(await readFile(path.join(directory,f),'utf8'))));
    const polygons:Polygon[]=outline.features.flatMap((f:{geometry:{type:string;coordinates:Polygon|Polygon[]}})=>f.geometry.type==='Polygon'?[f.geometry.coordinates as Polygon]:f.geometry.type==='MultiPolygon'?f.geometry.coordinates as Polygon[]:[]);
    const stations=new Map<string,Point>();
    for(const s of access.stations)stations.set(normalized(s.name),{latitude:s.lat,longitude:s.lon});
    return {polygons,stations};
  })().catch(error=>{pending=undefined;throw error;});
  return pending;
}
const coordinate=(p:Point):Coordinate=>[p.longitude,p.latitude];
type RoadLookup=(a:Point,b:Point,walking:boolean)=>Promise<{minutes:number;coordinates:Coordinate[]}|null>;
export async function buildJourneyMap(plan:JourneyPlan,road:RoadLookup):Promise<JourneyMap>{
  const features:MapFeature[]=[];
  try{
    const {polygons,stations}=await assets();let roadLookups=0;
    const addPoint=(point:Coordinate,properties:MapFeature['properties'],force=false)=>{if(force||pointInCountry(point,polygons))features.push({type:'Feature',properties,geometry:{type:'Point',coordinates:point}});};
    for(let i=0;i<plan.segments.length;i++){
      const s=plan.segments[i];if(s.alternative||!plan.allowedModes[s.mode])continue;
      s.fromPoint??=stations.get(normalized(s.from));s.toPoint??=stations.get(normalized(s.to));
      if(!s.fromPoint||!s.toPoint)continue;
      const from=coordinate(s.fromPoint),to=coordinate(s.toPoint);
      if(s.mode==='train'&&!s.geometry){
        const matched=await railPath(from,to);
        if(matched)s.geometry={coordinates:matched,quality:'rail_network',source:'/maps/switzerland/data/railways.geojson'};
      }
      if(!s.geometry&&['bus','car','walk'].includes(s.mode)&&roadLookups<2&&(pointInCountry(from,polygons)||pointInCountry(to,polygons))){
        roadLookups++;const result=await road(s.fromPoint,s.toPoint,s.mode==='walk');
        if(result&&result.coordinates.length>1)s.geometry={coordinates:result.coordinates,quality:s.mode==='bus'?'road_estimate':'routed',source:'https://routing.openstreetmap.de/'};
      }
      const quality=s.mode==='air'?'flight_entry':s.geometry?.quality??'approximate';
      const properties={segmentId:s.id,mode:s.mode,label:`${s.from} → ${s.to}`,step:i+1,quality,source:s.geometry?.source??s.source};
      const lines=s.mode==='air'?[flightEntry(from,to)]:clipToCountry(s.geometry?.coordinates.length?s.geometry.coordinates:[from,to],polygons);
      for(const line of lines)if(line.length>1)features.push({type:'Feature',properties,geometry:{type:'LineString',coordinates:thinLine(line)}});
      addPoint(from,{...properties,label:s.from});addPoint(to,{...properties,label:s.to},s.mode==='air');
      if(quality==='rail_network')s.notes.push('Map follows a shortest path on the existing FOT rail-infrastructure snapshot. It is approximate and does not verify the train’s exact track.');
      if(quality==='road_estimate')s.notes.push('Map uses a road path between bus stops, not a verified bus-service shape.');
      if(quality==='approximate')s.notes.push('Map link is approximate: detailed route geometry was unavailable.');
    }
    const last=plan.segments.at(-1);
    addPoint(coordinate(plan.destination),{segmentId:'destination',mode:last?.mode??(Object.keys(plan.allowedModes).find(key=>plan.allowedModes[key as Mode]) as Mode),label:`${plan.destination.name} · destination`,step:0,quality:'destination'});
    plan.warnings.push(
      'Only Swiss ground-route sections are plotted.' +
      (plan.segments.some(s=>s.mode==='air')
        ?' Incoming flight lines show a short approximate approach from outside the map.'
        :'') +
      ' Dashed lines are approximate; solid lines use returned road/walking geometry.'
    );
  }catch{plan.warnings.push('The existing Swiss map assets could not be loaded; route cards remain available.');}
  return {type:'FeatureCollection',features};
}
