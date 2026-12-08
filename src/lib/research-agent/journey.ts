import { z } from 'zod';
import airportData from './airports.json';
import { readJsonBounded } from './http';
import { ALL_MODES } from './travel-modes';
import type { AllowedModes } from './travel-modes';
import { buildJourneyMap } from './journey-map';
import type { Coordinate, City, FlightSearch, JourneyPlan, JourneyRequest, JourneySegment, Preference } from './journey-types';
import type { ToolResult } from './types';

const modeSchema=z.object({air:z.boolean(),train:z.boolean(),bus:z.boolean(),public:z.boolean(),car:z.boolean(),walk:z.boolean()}).strict().refine(m=>Object.values(m).some(Boolean),'Enable at least one travel method.');
const query = z.string().trim().min(2).max(120);
export const journeySchema = z.object({
  origin: query, destination: query,
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
    const parsed = new Date(value); return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0,10) === value;
  }),
  preference: z.enum(['fastest', 'fewest_transfers', 'cheapest']),
  modes:modeSchema.optional(),
}).strict();
export const journeyTool = { type: 'function', function: {
  name: 'plan_swiss_journey',
  description: 'Build structured one-way travel cards from a worldwide starting city to a Swiss town on a chosen departure date. Requires the traveler to select fastest, fewest_transfers or cheapest. Enforces all disabled transport modes strictly. Researches flight search links, then rail timetables, mixed bus/public transit, and finally car/walking gaps. Flight links are not live flight offers. Returns grounded data for direct UI rendering.',
  parameters: { type: 'object', properties: {
    origin: { type: 'string', description: 'Starting city and country, e.g. Wappingers Falls, United States' },
    destination: { type: 'string', description: 'Destination city/town in Switzerland only' },
    date: { type: 'string', description: 'Local departure date YYYY-MM-DD' },
    preference: { type: 'string', enum: ['fastest', 'fewest_transfers', 'cheapest'] },
    modes:{type:'object',properties:Object.fromEntries(Object.keys(ALL_MODES).map(key=>[key,{type:'boolean'}])),required:Object.keys(ALL_MODES),additionalProperties:false,description:'Strict allowed methods. Never insert a disabled method, even as an alternative.'},
  }, required: ['origin','destination','date','preference'], additionalProperties: false },
} };
const citySchema = z.object({ name:z.string(), latitude:z.number(), longitude:z.number(), country:z.string(), country_code:z.string(), timezone:z.string().optional(), admin1:z.string().optional() });
const stopSchema = z.object({
  station:z.object({name:z.string().nullable().optional(), coordinate:z.object({x:z.number().nullable(),y:z.number().nullable()}).nullable().optional()}).nullable().optional(),
  departure:z.string().nullable().optional(), arrival:z.string().nullable().optional(),
});
const connectionSchema = z.object({
  from:stopSchema,to:stopSchema,transfers:z.number().optional(),
  sections:z.array(z.object({
    departure:stopSchema,arrival:stopSchema,
    journey:z.object({name:z.string().optional(),category:z.string().optional(),operator:z.string().optional()}).nullable().optional(),
    walk:z.object({duration:z.number().nullable().optional()}).nullable().optional(),
  })).max(50),
});
type Connection = z.infer<typeof connectionSchema>;
type Airport = typeof airportData.airports[number];
type Point = { latitude:number; longitude:number };

export function distanceKm(a:Point,b:Point):number {
  const r = Math.PI / 180, dlat=(b.latitude-a.latitude)*r,dlon=(b.longitude-a.longitude)*r;
  const value=Math.sin(dlat/2)**2+Math.cos(a.latitude*r)*Math.cos(b.latitude*r)*Math.sin(dlon/2)**2;
  return 6371*2*Math.atan2(Math.sqrt(value),Math.sqrt(Math.max(0,1-value)));
}
export function flightLink(from:string,to:string,date:string):string {
  return 'https://www.google.com/travel/flights?'+new URLSearchParams({q:`One way flights from ${from} to ${to} on ${date} for 1 adult`,hl:'en'});
}
export function mapLink(from:Point,to:Point,mode:'transit'|'driving'|'walking'):string {
  return 'https://www.google.com/maps/dir/?'+new URLSearchParams({api:'1',origin:`${from.latitude},${from.longitude}`,destination:`${to.latitude},${to.longitude}`,travelmode:mode});
}
export function nearestAirports(origin:City):Airport[] {
  const sameCountry=airportData.airports.filter(a=>a.countryCode===origin.countryCode);
  const nearLarge=sameCountry.filter(a=>a.size==='large_airport' && distanceKm(origin,a)<650);
  const international=nearLarge.filter(a=>/international/i.test(a.name));
  const pool=international.length ? international : nearLarge.length ? nearLarge : sameCountry.length ? sameCountry : airportData.airports;
  return [...pool].sort((a,b)=>distanceKm(origin,a)-distanceKm(origin,b)).slice(0,3);
}
function localDay(timezone?:string):string {
  let parts: Intl.DateTimeFormatPart[];
  try {parts=new Intl.DateTimeFormat('en-CA',{timeZone:timezone||'UTC',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());}
  catch {parts=new Intl.DateTimeFormat('en-CA',{timeZone:'UTC',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());}
  const get=(type:string)=>parts.find(p=>p.type===type)!.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}
async function fetchJson(url:URL,fetcher:typeof fetch,signal:AbortSignal,timeout=5500):Promise<unknown> {
  const response=await fetcher(url.toString(),{signal:AbortSignal.any([signal,AbortSignal.timeout(timeout)]),redirect:'error',cache:'no-store',headers:{Accept:'application/json','User-Agent':'LocaliTeaStudentPrototype/1.2'}});
  if(!response.ok)throw new Error('Source HTTP '+response.status);
  return readJsonBounded(response);
}
async function resolveCity(name:string,countryCode:string|undefined,fetcher:typeof fetch,signal:AbortSignal):Promise<City> {
  const normalize=(v:string)=>v.normalize('NFD').replace(/\p{M}/gu,'').trim().toLowerCase();

  const parts=name.split(',').map(p=>p.trim()).filter(Boolean);
  const namePart=parts[0]||name.trim();
  const qualifiers=parts.slice(1);

  const countryNames=new Intl.DisplayNames(['en'],{type:'region'});
  const matchesCountry=(qualifier:string,code:string,country:string)=>{
    const q=normalize(qualifier);
    return q===normalize(country)||
      q===normalize(code)||
      q===normalize(countryNames.of(code)||'')||
      (code==='US'&&q==='usa')||
      (code==='GB'&&q==='uk');
  };

  const url=new URL('https://geocoding-api.open-meteo.com/v1/search');

  url.search=new URLSearchParams({
    name:namePart,
    count:'5',
    language:'en',
    format:'json',
    ...(countryCode?{countryCode}:{})
  }).toString();

  const data=z.object({
    results:z.array(citySchema).optional()
  }).parse(await fetchJson(url,fetcher,signal));

  let candidates=(data.results||[]).filter(c=>
    (!countryCode||c.country_code===countryCode)&&
    normalize(c.name)===normalize(namePart)
  );

  for(const qualifier of qualifiers){
    if(/^\d{4}$/.test(qualifier)&&countryCode==='CH'){
      const postalUrl=new URL(url);
      postalUrl.searchParams.set('name',qualifier);

      const postalData=z.object({
        results:z.array(citySchema).optional()
      }).parse(await fetchJson(postalUrl,fetcher,signal));

      const postalMatches=(postalData.results||[]).filter(c=>
        c.country_code==='CH'&&
        normalize(c.name)===normalize(namePart)
      );

      const exactPostalMatches=candidates.filter(c=>
        postalMatches.some(p=>distanceKm(c,p)<0.1)
      );

      candidates=exactPostalMatches.length
        ?exactPostalMatches
        :candidates.filter(c=>
          postalMatches.some(p=>distanceKm(c,p)<5)
        );
    }else{
      candidates=candidates.filter(c=>
        matchesCountry(qualifier,c.country_code,c.country)||
        normalize(c.admin1||'')===normalize(qualifier)||
        normalize(c.admin1||'')===normalize('Canton of '+qualifier)
      );
    }
  }

  if(!candidates.length){
    throw new Error(countryCode
      ?'No Swiss destination matched. Enter a city or town in Switzerland.'
      :'Starting city not found. Include its country, for example: Paris, France.');
  }

  const distinct=candidates.filter((candidate,index,all)=>
    !all.slice(0,index).some(previous=>
      previous.country_code===candidate.country_code&&
      distanceKm(previous,candidate)<1
    )
  );

  if(distinct.length>1){
    throw new Error(`Several places match ${namePart}. Add the region or country: ${distinct.map(c=>`${c.name}, ${c.admin1||c.country}`).join('; ')}.`);
  }

  const p=distinct[0];

  return {
    name:p.name,
    country:p.country,
    countryCode:p.country_code,
    latitude:p.latitude,
    longitude:p.longitude,
    timezone:p.timezone,
    region:p.admin1
  };
}

const swissAirports = [
  {code:'ZRH',name:'Zurich Airport',stop:'Zürich Flughafen',latitude:47.4581,longitude:8.5555},
  {code:'GVA',name:'Geneva Airport',stop:'Genève-Aéroport',latitude:46.2381,longitude:6.10895},
  {code:'BSL',name:'Basel EuroAirport (France)',stop:'Basel EuroAirport',latitude:47.59,longitude:7.5299},
];
const europe=new Set(['CH','FR','DE','IT','AT','LI','GB','BE','NL','LU','ES','PT','CZ','PL','HU','SI','SK','HR','DK','SE','NO']);
const transitCache=new Map<string,{at:number;connections:Connection[]}>();
const sbb={label:'Search and buy tickets on SBB',url:'https://www.sbb.ch/en/buy'};
async function connections(from:string,to:City,date:string,railOnly:boolean,fetcher:typeof fetch,signal:AbortSignal,modes:AllowedModes=ALL_MODES):Promise<{connections:Connection[];url:string;error?:string}> {
  const url=new URL('https://transport.opendata.ch/v1/connections');
  const params=new URLSearchParams({from,to:`${to.latitude},${to.longitude}`,date,time:'12:00',limit:'3'});
  const permitted=railOnly?['train']:[...(modes.train?['train']:[]),...(modes.bus?['bus']:[]),...(modes.public?['tram','ship','cableway']:[])];
  if(!permitted.length)return {connections:[],url:url.toString()};
  permitted.forEach(mode=>params.append('transportations[]',mode));url.search=params.toString();
  const cached=fetcher===fetch?transitCache.get(url.toString()):undefined;
  if(cached&&Date.now()-cached.at<120_000)return {connections:[...cached.connections],url:url.toString()};
  try {
    const data=z.object({connections:z.array(connectionSchema)}).parse(await fetchJson(url,fetcher,signal));
    // Reject malformed/reversed times and overly long journeys rather than summing bad timestamps.
    const valid=data.connections.filter(c=>elapsed(c)!==null&&c.sections.length>0&&c.sections.length<=16).slice(0,3);
    if(fetcher===fetch){if(transitCache.size>=128)transitCache.delete(transitCache.keys().next().value!);transitCache.set(url.toString(),{at:Date.now(),connections:valid});}
    return {connections:[...valid],url:url.toString()};
  } catch {return {connections:[],url:url.toString(),error:'Timetable source unavailable or returned an invalid response.'};}
}
function elapsed(c:Connection):number|null {
  const start=Date.parse(c.from.departure||''),end=Date.parse(c.to.arrival||'');
  const minutes=(end-start)/60000;
  return Number.isFinite(minutes)&&minutes>=0&&minutes<60*72?Math.round(minutes):null;
}
function rank(c:Connection,p:Preference):number {return p==='fewest_transfers'?(c.transfers??Math.max(0,c.sections.filter(s=>s.journey).length-1))*10000+(elapsed(c)??10000):(elapsed(c)??10000);}
function categoryMode(category:string):JourneySegment['mode'] {
  const cat=category.toUpperCase();
  if(/^(B|BUS|BN|NFB|TRO|TROLLEYBUS)$/.test(cat))return 'bus';
  if(/^(TRAM|T|M|METRO|FUN|GB|PB|LB|BAT|SHIP|CABLEWAY)$/.test(cat))return 'public';
  if(/^(ICE|IC|IR|RE|R|S|EC|RJ|RJX|TGV|EN|NJ|TER|RB|REG|EX|VAE|PE|RER|S-BAHN|TRAIN|SN|EXT|D)$/.test(cat))return 'train';
  return 'public';
}
function sectionSegments(c:Connection,prefix:string,source:string,endLabel?:string):JourneySegment[] {
  return c.sections.slice(0,16).map((section,i)=>{
    const from=section.departure.station?.name||'Departure stop';
    const to=!section.journey&&i===c.sections.length-1&&endLabel?endLabel:section.arrival.station?.name||'Arrival stop';
    const start=section.departure.departure||undefined,end=section.arrival.arrival||undefined;
    const mins=start&&end?(Date.parse(end)-Date.parse(start))/60000:NaN;
    const mode=section.journey?categoryMode(section.journey.category||''):'walk';
    return {id:`${prefix}-${i}`,mode,from,to,fromPoint:stopPoint(section.departure),toPoint:stopPoint(section.arrival),service:section.journey?.name|| (mode==='walk'?'Walk between stops':'Public transport'),durationMinutes:Number.isFinite(mins)&&mins>=0?Math.round(mins):null,status:'timetable',departure:start,arrival:end,source,
      notes:[...(section.journey?.operator?[`Operator: ${section.journey.operator}`]:[]),'Timetable example for 12:00 Europe/Zurich; recheck against your actual travel date and departure time.'],links:[sbb]};
  });
}
function stopPoint(stop:z.infer<typeof stopSchema>):Point|undefined {
  const p=stop.station?.coordinate;return p?.x!=null&&p.y!=null?{latitude:p.x,longitude:p.y}:undefined;
}
function realSegments(c:Connection,prefix:string,source:string,endLabel?:string):JourneySegment[]{
  return sectionSegments(c,prefix,source,endLabel).filter(s=>s.mode!=='walk'||s.durationMinutes!==0||(s.fromPoint&&s.toPoint&&distanceKm(s.fromPoint,s.toPoint)>0.03));
}
function connectionAllowed(c:Connection,modes:AllowedModes):boolean {
  // Walking sections can become explicit gaps or enabled car replacements.
  // Other disabled transit categories invalidate the whole connection.
  return realSegments(c,'filter','').every(s=>modes[s.mode]||s.mode==='walk');
}
// Public routing demo policy: max one request per second per process.
let roadQueue:Promise<void>=Promise.resolve();
let lastRoadRequest=0;
type RoadRoute={minutes:number;coordinates:Coordinate[]};
const roadCache=new Map<string,{at:number;route:RoadRoute|null}>();
export async function roadRoute(a:Point,b:Point,walking:boolean,fetcher:typeof fetch,signal:AbortSignal):Promise<RoadRoute|null> {
  const coordinates=`${a.longitude},${a.latitude};${b.longitude},${b.latitude}`;
  const url=new URL(`https://routing.openstreetmap.de/${walking?'routed-foot':'routed-car'}/route/v1/${walking?'foot':'driving'}/${coordinates}`);url.search='overview=simplified&geometries=geojson&steps=false';
  const key=url.toString(),cached=fetcher===fetch?roadCache.get(key):undefined;
  if(cached&&Date.now()-cached.at<300_000)return cached.route;
  let release!:()=>void;const previous=roadQueue;roadQueue=new Promise<void>(resolve=>{release=resolve;});
  try {
    await previous;signal.throwIfAborted();
    const delay=Math.max(0,1100-(Date.now()-lastRoadRequest));if(delay)await new Promise<void>(resolve=>setTimeout(resolve,delay));
    signal.throwIfAborted();lastRoadRequest=Date.now();
    const line=z.array(z.tuple([z.number(),z.number()]));
    const data=z.object({code:z.string(),routes:z.array(z.object({duration:z.number().nonnegative(),geometry:z.object({type:z.literal('LineString'),coordinates:line}).optional()})).optional()}).parse(await fetchJson(url,fetcher,signal,4500));
    const first=data.routes?.[0];const route=data.code==='Ok'&&first?{minutes:Math.ceil(first.duration/60),coordinates:first.geometry?.coordinates??[]}:null;
    if(fetcher===fetch){if(roadCache.size>=128)roadCache.delete(roadCache.keys().next().value!);roadCache.set(key,{at:Date.now(),route});}
    return route;
  }catch{return null;}finally{release();}
}
async function gapSegment(fromName:string,a:Point,toName:string,b:Point,id:string,modes:AllowedModes,fetcher:typeof fetch,signal:AbortSignal,wholeTrip=false):Promise<JourneySegment|null>{
  const km=distanceKm(a,b);
  const walking=modes.walk&&(km<=1.2||(!modes.car&&km<=15));
  if(!walking&&!modes.car)return null;
  if(wholeTrip&&!walking&&km>2500)return null;
  const route=await roadRoute(a,b,walking,fetcher,signal);if(!route)return null;
  return {id,mode:walking?'walk':'car',from:fromName,to:toName,fromPoint:a,toPoint:b,service:walking?'Walk if suitable':'Taxi or private car',durationMinutes:route.minutes,status:'estimate',
    geometry:route.coordinates.length>1?{coordinates:route.coordinates,quality:'routed',source:'https://routing.openstreetmap.de/'}:undefined,
    notes:walking?['Walking is enabled. This is a road-network walking estimate; check luggage and accessibility needs.']:['Added only after public-transport checks did not provide an enabled connection.','Driving duration is a road-network estimate without live traffic. Taxi/ride availability and prices are not verified.'],
    links:[{label:walking?'Open walking directions':'Open driving directions',url:mapLink(a,b,walking?'walking':'driving')},...(!walking?[{label:'Check Uber availability',url:'https://www.uber.com/ride/'}]:[])],source:'https://routing.openstreetmap.de/'};
}
export async function planSwissJourney(raw:unknown,fetcher:typeof fetch=fetch,parentSignal?:AbortSignal):Promise<ToolResult>{
  const parsed=journeySchema.safeParse(raw);
  if(!parsed.success)return {ok:false,code:'INVALID_JOURNEY',error:'Provide both cities, a real date, a route preference, and at least one enabled transport method.'};
  const request:JourneyRequest=parsed.data,modes=request.modes??ALL_MODES;
  const signal=AbortSignal.any([AbortSignal.timeout(47_000),...(parentSignal?[parentSignal]:[])]);
  let origin:City,destination:City;
  try{[origin,destination]=await Promise.all([resolveCity(request.origin,undefined,fetcher,signal),resolveCity(request.destination,'CH',fetcher,signal)]);}
  catch(error){return {ok:false,code:'LOCATION_NEEDS_ATTENTION',error:error instanceof Error&&/not found|No Swiss|Several places/.test(error.message)?error.message:'The city lookup source is unavailable. Please retry.'};}
  if(destination.countryCode!=='CH')return {ok:false,code:'SWISS_DESTINATION_REQUIRED',error:'Choose a destination in Switzerland.'};
  if(request.date<localDay(origin.timezone))return {ok:false,code:'PAST_DATE',error:'Choose today or a future departure date in the starting city.'};
  if(distanceKm(origin,destination)<1)return {ok:false,code:'SAME_CITY',error:'Starting city and destination are the same.'};
  const research:JourneyPlan['research']=[],warnings:string[]=[],gaps:JourneyPlan['gaps']=[];
  const airports=nearestAirports(origin),arrivals=[...swissAirports].sort((a,b)=>distanceKm(a,destination)-distanceKm(b,destination)).slice(0,2);
  const flightSearches:FlightSearch[]=[];
  const considerAir=modes.air&&(origin.countryCode!=='CH'||(!modes.train&&!modes.bus&&!modes.public));
  if(considerAir)for(const departure of airports)for(const arrival of arrivals){
    if(departure.code===arrival.code)continue;
    flightSearches.push({fromCode:departure.code,fromName:departure.name,toCode:arrival.code,toName:arrival.name,estimatedMinutes:Math.ceil((distanceKm(departure,arrival)/800*60+45)/5)*5,url:flightLink(departure.code,arrival.code,request.date),primary:false});
  }
  research.push({phase:'1 · Air transport',status:modes.air?'search_links':'disabled',detail:!modes.air?'Flights are disabled; no air searches or air legs were added.':!considerAir?'Domestic route: public ground transport is the starting option.':'Built dated flight searches from nearby airports; no flight schedule, fare or direct availability is verified.'});
  const directCandidate=europe.has(origin.countryCode)&&distanceKm(origin,destination)<1800;
  const hasPublic=modes.train||modes.bus||modes.public;
  const targets=[...(directCandidate&&hasPublic?[{key:'direct',from:`${origin.latitude},${origin.longitude}`,label:origin.name}]:[]),...(flightSearches.length&&hasPublic?arrivals.map(a=>({key:a.code,from:a.stop,label:a.name})):[])];
  const railChecks=modes.train?await Promise.all(targets.map(async t=>({...t,...await connections(t.from,destination,request.date,true,fetcher,signal,modes)}))):[];
  research.push({phase:'2 · Trains',status:!modes.train?'disabled':railChecks.some(r=>r.connections.length)?'checked':'unavailable',detail:!modes.train?'Trains are disabled.':'Checked train timetables; any connection containing a disabled method is excluded.'});
  const mixedChecks=modes.bus||modes.public?await Promise.all(targets.map(async t=>({...t,...await connections(t.from,destination,request.date,false,fetcher,signal,modes)}))):[];
  research.push({phase:'3 · Buses and other public transport',status:!modes.bus&&!modes.public?'disabled':mixedChecks.some(r=>r.connections.length)?'checked':'unavailable',detail:'Queried only permitted public transport categories. Independently validated every returned section against the toggles.'});
  const options=targets.flatMap(target=>[...railChecks,...mixedChecks].filter(c=>c.key===target.key).flatMap(check=>check.connections.filter(c=>connectionAllowed(c,modes)).map(connection=>({target,connection,source:check.url}))));
  const direct=options.filter(o=>o.target.key==='direct').sort((a,b)=>rank(a.connection,request.preference)-rank(b.connection,request.preference))[0];
  const airOptions=options.filter(o=>o.target.key!=='direct').sort((a,b)=>rank(a.connection,request.preference)+(flightSearches.find(f=>f.toCode===a.target.key)?.estimatedMinutes??0)-rank(b.connection,request.preference)-(flightSearches.find(f=>f.toCode===b.target.key)?.estimatedMinutes??0));
  const airOption=airOptions[0],flight=flightSearches.find(f=>f.fromCode===airports[0]?.code&&f.toCode===(airOption?.target.key||arrivals[0].code));
  const airEstimate=(flight?.estimatedMinutes??Infinity)+(airOption?elapsed(airOption.connection)??Infinity:Infinity)+210+Math.ceil(distanceKm(origin,airports[0]||origin)/50*60);
  const useDirect=!!direct&&(origin.countryCode==='CH'||!flight||request.preference==='cheapest'||rank(direct.connection,request.preference)<(request.preference==='fewest_transfers'?30000+airEstimate:airEstimate));
  const selected=useDirect?direct:airOption,segments:JourneySegment[]=[];
  const addGap=async(fromName:string,a:Point,toName:string,b:Point,id:string,wholeTrip=false)=>{
    const leg=await gapSegment(fromName,a,toName,b,id,modes,fetcher,signal,wholeTrip);
    if(leg)segments.push(leg);else gaps.push({from:fromName,to:toName,reason:'No enabled method has a verified route for this leg. Disabled methods were not reintroduced.'});
  };
  const addConnection=async(c:Connection,prefix:string,source:string,endLabel?:string)=>{
    for(const leg of realSegments(c,prefix,source,endLabel)){
      if(modes[leg.mode])segments.push(leg);
      else if(leg.mode==='walk'&&leg.fromPoint&&leg.toPoint)await addGap(leg.from,leg.fromPoint,leg.to,leg.toPoint,leg.id+'-replacement');
      else gaps.push({from:leg.from,to:leg.to,reason:'This connection requires a walking leg, but walking is disabled and no enabled replacement is verified.'});
    }
  };
  if(!useDirect&&flight&&airports[0]){
    flight.primary=true;const departure=airports[0],arrival=swissAirports.find(a=>a.code===flight.toCode)!;
    const originTransit=directCandidate&&hasPublic?await connections(`${origin.latitude},${origin.longitude}`,{...origin,name:departure.name,latitude:departure.latitude,longitude:departure.longitude},request.date,false,fetcher,signal,modes):null;
    const originConnection=originTransit?.connections.filter(c=>connectionAllowed(c,modes)).sort((a,b)=>rank(a,request.preference)-rank(b,request.preference))[0];
    if(originConnection&&originTransit)await addConnection(originConnection,'origin-public',originTransit.url,departure.name);
    else await addGap(origin.name,origin,departure.name,departure,'origin-gap');
    segments.push({id:'flight',mode:'air',from:`${departure.name} (${departure.code})`,to:`${arrival.name} (${arrival.code})`,fromPoint:departure,toPoint:arrival,service:'Find and choose a flight',durationMinutes:flight.estimatedMinutes,status:'estimate',notes:['Indicative nonstop airborne time only; the direct route is not confirmed.','Includes no unknown flight layovers. Separate airport buffers total 3½ hours.','Map line shows only an approximate inbound direction, not a real flight track.'],links:[{label:'Search flights and booking options',url:flight.url}],source:airportData.source});
  }
  if(selected){
    await addConnection(selected.connection,'swiss',selected.source,destination.name+' (town centre)');
    const last=stopPoint(selected.connection.to);
    if(last&&distanceKm(last,destination)>0.2)await addGap(selected.connection.to.station?.name||'Arrival stop',last,destination.name,destination,'last-gap');
  }else if(flight){
    const arrival=swissAirports.find(a=>a.code===flight.toCode)!;await addGap(arrival.name,arrival,destination.name,destination,'swiss-gap');
  }else if(directCandidate){
    await addGap(origin.name,origin,destination.name,destination,'direct-gap',true);
  }else gaps.push({from:origin.name,to:destination.name,reason:'No enabled route could be verified across this journey. Flights remain excluded if switched off.'});
  research.push({phase:'4 · Car and walking gaps',status:modes.car||modes.walk?'checked':'disabled',detail:'Added only enabled methods after public transport research. Missing links are recorded as gaps, not forbidden transport alternatives.'});
  if(request.preference==='cheapest')warnings.push('No route is certified cheapest: fares are unavailable. Compare ticket prices through the supplied links.');
  if(request.preference==='fewest_transfers'&&flight&&!useDirect)warnings.push('Transfer ranking covers verified ground connections; flight stop counts remain unknown.');
  const hasFlight=segments.some(s=>s.mode==='air');
  if(flight?.toCode==='BSL'&&hasFlight)warnings.push('Basel EuroAirport is physically in France. Its landing point is shown, but foreign ground-route sections are clipped off the Swiss map.');
  if(hasFlight)warnings.push('UNCONFIRMED JOURNEY: select and verify a flight before treating these legs as connected. Swiss ground timetables must be recalculated for the actual arrival date and time. Unknown layovers are excluded.');
  warnings.push(`Ground timetables use ${request.date} at 12:00 Europe/Zurich as a reference.${hasFlight?' Recheck your actual flight arrival date and time.':''}`);
  if(gaps.length)warnings.push('The enabled methods do not cover every leg. The selected itinerary contains no disabled transport methods.');
  // Defense in depth: never return a transport leg prohibited by the approved form.
  if(segments.some(s=>!modes[s.mode]))return {ok:false,code:'MODE_CONSTRAINT_VIOLATION',error:'A source returned a disabled method. No itinerary was accepted.'};
  const missing=gaps.length>0||segments.some(s=>s.durationMinutes===null),total=segments.reduce((sum,s)=>sum+(s.durationMinutes||0),0)+(hasFlight?210:0);
  const selectedMins=selected?elapsed(selected.connection):null,parts=selected?realSegments(selected.connection,'sum','').reduce((sum,s)=>sum+(s.durationMinutes||0),0):0;
  const plan:JourneyPlan={kind:'swiss-journey',origin,destination,date:request.date,preference:request.preference,allowedModes:{...modes},gaps,createdAt:new Date().toISOString(),status:!segments.length?'unavailable':missing?'incomplete':hasFlight?'draft':'ground_route',title:`${origin.name} to ${destination.name}`,summary:hasFlight?'An unconfirmed international journey draft. Flight availability and fares are not verified, and Swiss ground timetables are not synchronized with an actual flight arrival.':segments.length?'An enabled ground-transport option.':'No complete route was verified using your enabled methods.',segments,flightSearches,duration:{minutes:total+(selectedMins===null?0:Math.max(0,selectedMins-parts)),complete:!missing&&segments.length>0,label:missing?'Partial duration — unresolved legs are excluded':hasFlight?'Indicative duration only; flights and ground connections are not synchronized. Includes airport buffers but excludes unknown layovers.':'Estimated journey time including known transfer waits'},warnings,research,sources:[{label:'Locations: Open-Meteo / GeoNames',url:'https://open-meteo.com/en/docs/geocoding-api'},{label:'Airports: OurAirports',url:airportData.source},{label:'Swiss timetables: Opendata.ch / opentransportdata.swiss',url:'https://transport.opendata.ch/'},{label:'Road geometry: OSRM / OpenStreetMap',url:'https://routing.openstreetmap.de/about.html'},{label:'Rail geometry: LocaliTea FOT infrastructure snapshot',url:'/maps/switzerland/data/country-manifest.json'}]};
  plan.map=await buildJourneyMap(plan,(a,b,walk)=>roadRoute(a,b,walk,fetcher,signal));
  return {ok:true,source:'https://transport.opendata.ch/',retrievedAt:plan.createdAt,data:plan};
}
