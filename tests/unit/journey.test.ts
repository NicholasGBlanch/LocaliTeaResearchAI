import { test } from 'node:test';
import assert from 'node:assert/strict';
import { journeySchema, planSwissJourney, flightLink, nearestAirports } from '@/lib/research-agent/journey';
import { runResearchAgent } from '@/lib/research-agent/agent';
import { executeTool } from '@/lib/research-agent/tools';
import type { City, JourneyPlan } from '@/lib/research-agent/journey-types';

const day='2030-05-20';
const origin:City={name:'Wappingers Falls',country:'United States',countryCode:'US',latitude:41.5965,longitude:-73.91097,timezone:'America/New_York'};
const swiss:City={name:'Zurich',country:'Switzerland',countryCode:'CH',latitude:47.36667,longitude:8.55,timezone:'Europe/Zurich'};
const destination:City={name:'Interlaken',country:'Switzerland',countryCode:'CH',latitude:46.68387,longitude:7.86638,timezone:'Europe/Zurich'};
function location(c:City){return {name:c.name,country:c.country,country_code:c.countryCode,latitude:c.latitude,longitude:c.longitude,timezone:c.timezone};}
function connection(start:string,end:string,category='IR',transfers=0){
 const from={station:{name:'Departure station',coordinate:{x:swiss.latitude,y:swiss.longitude}},departure:`${day}T${start}:00+02:00`};
 const to={station:{name:'Interlaken Ost',coordinate:{x:destination.latitude,y:destination.longitude}},arrival:`${day}T${end}:00+02:00`};
 return {from,to,transfers,sections:[{departure:from,arrival:to,journey:{name:category+' 123',category,operator:'Fixture Rail'}}]};
}
const request={origin:'Wappingers Falls, United States',destination:'Interlaken',date:day,preference:'fastest' as const};
function fixture(options:{domestic?:boolean;empty?:boolean;bus?:boolean;slowDirect?:boolean;failTransit?:boolean;foreignDestination?:boolean}={}) {
 const calls:string[]=[];
 const fetcher:typeof fetch=async (url)=>{
  const value=new URL(String(url));calls.push(value.toString());
  if(value.hostname==='geocoding-api.open-meteo.com'){
   const dest=value.searchParams.get('countryCode')==='CH';
   return Response.json({results:[location(dest?(options.foreignDestination?{...destination,country:'France',countryCode:'FR'}:destination):options.domestic?swiss:origin)]});
  }
  if(value.hostname==='transport.opendata.ch'){
   if(options.failTransit)return new Response('Fixture timeout',{status:503});
   if(options.empty)return Response.json({connections:[]});
   if(options.bus&&value.searchParams.getAll('transportations[]').length===1&&value.searchParams.get('transportations[]')==='train')return Response.json({connections:[]});
   const first=connection('12:00','13:00',options.bus?'BUS':'IR',2);
   return Response.json({connections:options.slowDirect?[first,connection('12:00','13:30','IR',0)]:[first]});
  }
  if(value.hostname==='routing.openstreetmap.de')return Response.json({code:'Ok',routes:[{duration:1800}]});
  throw new Error('Unexpected fixture URL '+url);
 };
 return {fetcher,calls};
}

test('required preference, real date and three trip fields are validated',()=>{
 assert.equal(journeySchema.safeParse({...request,preference:undefined}).success,false);
 assert.equal(journeySchema.safeParse({...request,date:'2030-02-30'}).success,false);
 assert.equal(journeySchema.safeParse({...request,origin:''}).success,false);
 assert.equal(journeySchema.safeParse({...request,preference:'anything'}).success,false);
 assert.equal(journeySchema.safeParse(request).success,true);
});

test('worldwide airports and dated flight links do not pretend to be live offers',()=>{
 const airports=nearestAirports(origin);
 assert.ok(airports.length>0);assert.equal(airports[0].countryCode,'US');
 const url=new URL(flightLink('JFK','ZRH',day));assert.equal(url.hostname,'www.google.com');assert.match(url.searchParams.get('q')!,/2030-05-20/);
 assert.ok(nearestAirports({...origin,name:'Tokyo',countryCode:'JP',latitude:35.6762,longitude:139.6503}).length>0);
});

test('international plan includes air, rail, origin car gap and booking links with stated estimates',async()=>{
 const {fetcher,calls}=fixture();const result=await planSwissJourney(request,fetcher);
 assert.equal(result.ok,true);const plan=result.data as JourneyPlan;
 assert.equal(plan.destination.countryCode,'CH');assert.equal(plan.date,day);assert.equal(plan.preference,'fastest');
 assert.equal(plan.status,'draft');assert.ok(plan.segments.some(s=>s.mode==='air'));assert.ok(plan.segments.some(s=>s.mode==='train'));assert.ok(plan.segments.some(s=>s.mode==='car'));
 const air=plan.segments.find(s=>s.mode==='air')!;assert.equal(air.status,'estimate');assert.match(air.notes.join(' '),/not confirmed/);
 assert.ok(plan.segments.some(s=>s.links.some(l=>l.url==='https://www.sbb.ch/en/buy')));
 assert.ok(plan.duration.minutes>210);assert.ok(plan.flightSearches.length>0);
 assert.equal(plan.research.length,4);
 const firstMixed=calls.findIndex(c=>c.includes('transport.opendata.ch')&&new URL(c).searchParams.getAll('transportations[]').length>1);
 assert.ok(firstMixed>calls.findIndex(c=>new URL(c).searchParams.get('transportations[]')==='train'));
 assert.ok(calls.some(c=>new URL(c).searchParams.get('countryCode')==='CH'));
});

test('domestic trip uses public ground transport and never inserts a flight or unnecessary car',async()=>{
 const {fetcher}=fixture({domestic:true});
 const result=await planSwissJourney({...request,origin:'Zurich, Switzerland'},fetcher);const plan=result.data as JourneyPlan;
 assert.equal(result.ok,true);assert.equal(plan.flightSearches.length,0);assert.equal(plan.status,'ground_route');
 assert.equal(plan.segments.some(s=>s.mode==='air'||s.mode==='car'),false);assert.equal(plan.segments[0].mode,'train');
 assert.equal(plan.duration.minutes,60);
});

test('bus/public queries fill a missing rail option and are displayed as buses',async()=>{
 const {fetcher}=fixture({domestic:true,bus:true});
 const result=await planSwissJourney({...request,origin:'Zurich, Switzerland'},fetcher);const plan=result.data as JourneyPlan;
 assert.equal(result.ok,true);assert.ok(plan.segments.some(s=>s.mode==='bus'));
 assert.ok(plan.segments.every(s=>s.mode!=='car'));
});

test('fewest-transfers preference can select a slower verified connection',async()=>{
 const {fetcher}=fixture({domestic:true,slowDirect:true});
 const result=await planSwissJourney({...request,origin:'Zurich, Switzerland',preference:'fewest_transfers'},fetcher);
 const plan=result.data as JourneyPlan;assert.equal(plan.duration.minutes,90);
});

test('cheapest preference never invents fares or labels an unpriced route cheapest',async()=>{
 const {fetcher}=fixture({domestic:true});const result=await planSwissJourney({...request,preference:'cheapest',origin:'Zurich, Switzerland'},fetcher);const plan=result.data as JourneyPlan;
 assert.ok(plan.warnings.some(w=>w.includes('No route is certified cheapest')));
 assert.equal('price' in plan,false);
});

test('non-Swiss destination is rejected before any route request',async()=>{
 const {fetcher,calls}=fixture({foreignDestination:true});const result=await planSwissJourney(request,fetcher);
 assert.equal(result.ok,false);assert.equal(result.code,'LOCATION_NEEDS_ATTENTION');
 assert.equal(calls.some(c=>c.includes('transport.opendata.ch')),false);
});

test('past date and identical cities are rejected',async()=>{
 const {fetcher,calls}=fixture();const result=await planSwissJourney({...request,date:'2000-01-01'},fetcher);
 assert.equal(result.ok,false);assert.equal(result.code,'PAST_DATE');assert.equal(calls.some(c=>c.includes('transport.opendata.ch')),false);
 const same:typeof fetch=async()=>Response.json({results:[location(swiss)]});
 assert.equal((await planSwissJourney({...request,origin:'Zurich',destination:'Zurich'},same)).code,'SAME_CITY');
});

test('empty or failed public timetables remain incomplete rather than invented train services',async()=>{
 for(const setup of [{domestic:true,empty:true},{domestic:true,failTransit:true}]){
  const {fetcher}=fixture(setup);const result=await planSwissJourney({...request,origin:'Zurich, Switzerland',modes:{air:false,train:true,bus:true,public:true,car:false,walk:false}},fetcher);const plan=result.data as JourneyPlan;
  assert.equal(result.ok,true);assert.equal(plan.status,'unavailable');assert.equal(plan.duration.complete,false);
  assert.equal(plan.segments.some(s=>s.mode==='train'&&s.status==='timetable'),false);
  assert.ok(plan.gaps.length>0);
 }
});

test('complete LLM loop exposes server-produced journey cards, not model-invented JSON',async()=>{
 const {fetcher}=fixture({domestic:true});let modelCount=0;
 const approved={...request,origin:'Zurich, Switzerland'};
 const mock:typeof fetch=async(url,init)=>{
  if(String(url).includes('openrouter')){
   modelCount++;const body=JSON.parse(String(init?.body));
   assert.deepEqual(body.tools.map((t:{function:{name:string}})=>t.function.name),['plan_swiss_journey']);
   return Response.json({choices:[{message:modelCount===1?{content:null,tool_calls:[{id:'trip-call',type:'function',function:{name:'plan_swiss_journey',arguments:JSON.stringify(approved)}}]}:{content:'Your route cards are ready. Check the timetable before booking.'}}]});
  }
  return fetcher(url,init);
 };
 const result=await runResearchAgent({prompt:'Plan this trip.',allowExternalRequests:true,journey:approved},{apiKey:'fixture-key',fetch:mock});
 assert.equal(result.trace.status,'completed');assert.equal(result.journey?.kind,'swiss-journey');assert.equal(result.trace.checkpointEvidence,false);assert.equal(modelCount,2);

 const started = result.trace.events.find(
   event => event.type === 'subagent.started'
 );

 const finished = result.trace.events.find(
   event => event.type === 'subagent.finished'
 );

 assert.ok(started, 'Subagent invocation must be recorded');
 assert.ok(finished, 'Subagent result must be recorded');

 assert.ok(
   started.sequence < finished.sequence,
   'Subagent trace events must be in execution order'
 );

 assert.equal(
   (finished.data as { passed: boolean }).passed,
   true
 );

 assert.ok(
   (finished.data as { checksPerformed: number })
     .checksPerformed > 0
 );
});

test('LLM cannot silently change the date or route preference from the approved form',async()=>{
 let calls=0;
 const approved={...request,origin:'Zurich, Switzerland'};
 const mock:typeof fetch=async(url)=>{
  assert.match(String(url),/openrouter/);calls++;
  return Response.json({choices:[{message:calls===1?{content:null,tool_calls:[{id:'bad-trip',type:'function',function:{name:'plan_swiss_journey',arguments:JSON.stringify({...approved,preference:'cheapest'})}}]}:{content:'I need to preserve your chosen preference.'}}]});
 };
 const result=await runResearchAgent({prompt:'Plan this trip.',allowExternalRequests:true,journey:approved},{apiKey:'fixture-key',fetch:mock});
 assert.equal(result.journey,undefined);assert.match(JSON.stringify(result.trace),/TRIP_CONSTRAINT_MISMATCH/);
});

test('journey tool arguments are validated through the actual allowlisted dispatcher',async()=>{
 const result=await executeTool('plan_swiss_journey',{origin:'Zurich',destination:'Bern'},async()=>{throw new Error('Do not fetch');});
 assert.equal(result.ok,false);assert.equal(result.code,'INVALID_JOURNEY');
});
