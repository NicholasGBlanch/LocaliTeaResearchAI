'use client';
import { useCallback, useRef, useState } from 'react';
import type { AgentResult } from '@/lib/research-agent/types';
import {ALL_MODES,MODE_KEYS} from '@/lib/research-agent/travel-modes';
import type {AllowedModes} from '@/lib/research-agent/travel-modes';
import type { MapDestination } from '@/lib/research-agent/map-destination';
import JourneyMap from './journey-map';
import type { JourneySegment, Mode, Preference } from '@/lib/research-agent/journey-types';
import {
  saveTravelMemory,
  loadTravelMemory,
  clearTravelMemory
} from '@/lib/research-agent/memory';
import styles from './journey-planner.module.css';

const modes: { mode:Mode; name:string; symbol:string; description:string }[] = [
  {mode:'air',name:'Air transport',symbol:'01',description:'Nearby airports and dated flight searches'},
  {mode:'train',name:'Train transport',symbol:'02',description:'Rail connections and ticket links'},
  {mode:'bus',name:'Bus transport',symbol:'03',description:'Local buses and connections after rail'},
  {mode:'car',name:'Car rides',symbol:'04',description:'Taxi or private-car suggestions for gaps'},
  {mode:'walk',name:'Walking',symbol:'05',description:'Short walks and station transfers'},
  {mode:'public',name:'Other public transport',symbol:'06',description:'Trams, boats and links needing a timetable check'},
];
const preferenceLabels = {fastest:'Fastest',fewest_transfers:'Fewest transfers',cheapest:'Cheapest'};
export function formatDuration(minutes:number|null):string {
  if(minutes===null)return 'Time not verified';
  const rounded=Math.max(0,Math.round(minutes));
  return `${Math.floor(rounded/60)?`${Math.floor(rounded/60)}h `:''}${rounded%60}m`;
}
function localTime(value?:string):string|undefined {
  // Keep the source's local clock and date; never silently convert it to the viewer's zone.
  const match=value?.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::\d{2})?(.*)$/);
  return match?`${match[1]} · ${match[2]} ${match[3]||''}`:value;
}
function Segment({segment,step,onMap,selected}:{segment:JourneySegment;step:number;onMap:()=>void;selected:boolean}) {
  return <article id={`journey-leg-${segment.id}`} className={`${styles.leg} ${selected?styles.selectedLeg:''}`}>
    <div className={styles.legTop}><span>{segment.alternative?'Alternative':`Step ${step}`}</span><span className={styles.status}>{({timetable:'Timetable result',estimate:'Estimate',search:'Search option',unavailable:'Not verified'})[segment.status]}</span></div>
    <h4>{segment.from} <span aria-label="to">→</span> {segment.to}</h4>
    <p className={styles.service}>{segment.service}</p>
    <div className={styles.duration}>{formatDuration(segment.durationMinutes)}</div>
    {segment.departure&&<p className={styles.times}>Departs {localTime(segment.departure)}<br />Arrives {localTime(segment.arrival)}</p>}
    <div className={styles.links}>{segment.links.map(link=><a key={link.url+link.label} href={link.url} target="_blank" rel="noreferrer">{link.label} ↗</a>)}</div>
    <button type="button" className={styles.showOnMap} onClick={onMap}>Show on map</button>
    <details className={styles.notes}><summary>Details and assumptions</summary><ul>{segment.notes.map(note=><li key={note}>{note}</li>)}</ul>{segment.source&&<a href={segment.source} target="_blank" rel="noreferrer">View source ↗</a>}</details>
  </article>;
}
function download(name:string,text:string,type:string) {
  const url=URL.createObjectURL(new Blob([text],{type}));const link=document.createElement('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export default function JourneyPlanner({ initialDestination = null }: { initialDestination?: MapDestination | null }) {
  const [origin,setOrigin]=useState('');const [destination,setDestination]=useState(initialDestination?.name ?? '');const [date,setDate]=useState('');const [preference,setPreference]=useState<Preference|''>('');const [consent,setConsent]=useState(false);
  const [mapSelection,setMapSelection]=useState(initialDestination);
  const unsupportedDestination=!!mapSelection && mapSelection.countryCode !== 'CH';
  const [allowed,setAllowed]=useState<AllowedModes>({...ALL_MODES});
  const [selectedId,setSelectedId]=useState<string|null>(null);
  const [changed,setChanged]=useState(false);
  const [result,setResult]=useState<AgentResult|null>(null);const [error,setError]=useState('');const [busy,setBusy]=useState(false);
  const controller=useRef<AbortController|null>(null);

  const [memoryMessage,setMemoryMessage]=useState('');
  const [memoryEvents,setMemoryEvents]=useState<
    { operation:string; at:string; success:boolean }[]
  >([]);

  const [runMemoryEvents,setRunMemoryEvents]=useState<
    { operation:string; at:string; success:boolean }[]
  >([]);

  function recordMemory(operation:string,success:boolean) {
    setMemoryEvents(previous=>[
      ...previous.slice(-19),
      {operation,at:new Date().toISOString(),success}
    ]);
  }
  function clearRoute(){if(result)setChanged(true);setResult(null);setError('');setSelectedId(null);}
  const selectLeg=useCallback((id:string)=>{setSelectedId(id);document.getElementById('journey-leg-'+id)?.scrollIntoView({behavior:'smooth',block:'nearest'});},[]);
  function savePreferences() {
    if (!origin.trim() || !preference) {
      setMemoryMessage(
        'Enter a starting city and route preference first.'
      );
      recordMemory('save',false);
      return;
    }

    try {
      const saved=saveTravelMemory(
        window.localStorage,
        {origin,preference,modes:allowed},
        true
      );

      recordMemory('save',saved.ok);

      setMemoryMessage(
        saved.ok
          ? 'Travel preferences saved to this browser.'
          : saved.error
      );
    } catch {
      recordMemory('save',false);
      setMemoryMessage('Browser storage is unavailable.');
    }
  }

  function loadPreferences() {
    try {
      const loaded=loadTravelMemory(
        window.localStorage,
        true
      );

      recordMemory('load',loaded.ok);

      if (!loaded.ok) {
        setMemoryMessage(loaded.error);
        return;
      }

      if (!loaded.memory) {
        setMemoryMessage('No saved preferences found.');
        return;
      }

      setOrigin(loaded.memory.origin);
      setPreference(loaded.memory.preference);
      setAllowed({...loaded.memory.modes});

      clearRoute();

      setMemoryMessage(
        'Saved preferences loaded. You can edit them before researching.'
      );
    } catch {
      recordMemory('load',false);
      setMemoryMessage('Browser storage is unavailable.');
    }
  }

  function clearPreferences() {
    try {
      const cleared=clearTravelMemory(
        window.localStorage,
        true
      );

      recordMemory('clear',cleared.ok);

      setMemoryMessage(
        cleared.ok
          ? 'Saved preferences cleared.'
          : cleared.error
      );
    } catch {
      recordMemory('clear',false);
      setMemoryMessage('Browser storage is unavailable.');
    }
  }

  async function submit(event:React.FormEvent) {
    event.preventDefault();if(busy||unsupportedDestination||!preference||!MODE_KEYS.some(m=>allowed[m]))return;setChanged(false);setBusy(true);setError('');setResult(null);controller.current=new AbortController();
    setRunMemoryEvents(memoryEvents.map(event=>({...event})));
    setMemoryEvents([]);

    const request={origin:origin.trim(),destination:destination.trim(),date,preference,modes:allowed};
    const prompt=`Plan my one-way journey for one adult to Switzerland. Use plan_swiss_journey with these exact traveler choices: ${JSON.stringify(request)}. Research air search links, trains, bus/public routes, then car or short walking gaps, using only enabled modes. Never use a disabled method. Return the structured plan through the tool; do not claim live flight availability or verified lowest fares.`;
    try {
      const response=await fetch('/api/research-agent/run',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({prompt,allowExternalRequests:consent,journey:request}),signal:controller.current.signal});
      const data=await response.json();if(data.trace)setResult(data);
      if(!response.ok)setError(data.error||'The journey could not be researched.');
      else if(!data.journey)setError(data.answer||'No route cards were returned. Please check the locations and try again.');
    } catch(problem) {setError(problem instanceof Error&&problem.name==='AbortError'?'Search cancelled. Any model request already sent may still be billed.':'Could not reach the planner. Check your connection and server, then retry.');}
    finally {setBusy(false);controller.current=null;}
  }
  function exportTrace() {
    if (!result) return null;

    return {
      ...result.trace,
      browserMemory: {
        source: 'client-reported',
        storage: 'localStorage',
        operations: runMemoryEvents
      }
    };
  }

  function traceMarkdown() {
    if(!result)return;
    download(`LocaliTea-journey-${result.trace.runId}.md`,['# LocaliTea Journey Execution Trace','',`Run: ${result.trace.runId}`,`Mode: ${result.trace.mode}`,`Status: ${result.trace.status}`,'',...result.trace.events.flatMap(e=>[`## ${e.sequence}. ${e.type}`,e.at,'','```json',JSON.stringify(e.data,null,2),'```','']),'## Browser memory activity (client-reported)','','```json',JSON.stringify(runMemoryEvents,null,2),'```','','## Final response','',result.answer||result.error||'(No final response)'].join('\n'),'text/markdown');
  }
  const plan=result?.journey;
  return <section aria-labelledby="journey-title" className={styles.planner}>
    <div className={styles.formCard}>
      <div className={styles.formHeading}><div><span className={styles.overline}>YOUR NEXT JOURNEY</span><h2 id="journey-title">From your city to Switzerland.</h2></div><span className={styles.country}>Switzerland destinations</span></div>
      <form onSubmit={submit}>
        <div className={styles.fields}>
          <label>Starting city and country<input required maxLength={120} value={origin} onChange={e=>{setOrigin(e.target.value);clearRoute();}} placeholder="e.g. Wappingers Falls, United States" disabled={busy} autoComplete="off" /></label>
          <label>Destination city or town<input required maxLength={120} value={destination} onChange={e=>{setDestination(e.target.value);setMapSelection(null);clearRoute();}} placeholder="e.g. Interlaken" disabled={busy} autoComplete="off" aria-describedby="destination-note" aria-invalid={unsupportedDestination || undefined} /><span id="destination-note">{mapSelection ? `Selected on the map: ${mapSelection.name}, ${mapSelection.countryName}.` : 'Switzerland only for now.'}</span></label>
          <label>Starting date<input type="date" required value={date} onChange={e=>{setDate(e.target.value);clearRoute();}} disabled={busy}/><span>Departure date in your starting city.</span></label>
          <label>What matters most?<select required value={preference} onChange={e=>{setPreference(e.target.value as Preference);clearRoute();}} disabled={busy}><option value="" disabled>Choose a preference</option><option value="fastest">Fastest journey</option><option value="fewest_transfers">Fewest transfers</option><option value="cheapest">Cheapest journey</option></select><span>Fares may need checking on ticket sites.</span></label>
        </div>
        {unsupportedDestination && <p className={styles.error} role="status">Trip research currently supports destinations in Switzerland. {mapSelection?.name} is in {mapSelection?.countryName}; choose a Swiss destination to research a route.</p>}
        <fieldset className={styles.modeField} disabled={busy}><legend>Which methods can be used?</legend><div className={styles.modeToggles}>{modes.map(m=><label key={m.mode} className={`${styles.modeToggle} ${allowed[m.mode]?styles.modeEnabled:''}`}><input type="checkbox" role="switch" checked={allowed[m.mode]} onChange={e=>{setAllowed({...allowed,[m.mode]:e.target.checked});clearRoute();}}/><span>{m.name}</span><small>{allowed[m.mode]?'On':'Off'}</small></label>)}</div><p>Off means never use it. If the enabled methods cannot cover the trip, LocaliTea will show the gap.</p>{!MODE_KEYS.some(m=>allowed[m])&&<p role="alert">Enable at least one transport method.</p>}</fieldset>
        <fieldset
          className={styles.modeField}
          disabled={busy}
        >
          <legend>Remember my preferences</legend>

          <p>
            Save your starting city and transport preferences
            in this browser for future journeys.
          </p>

          <div className={styles.exports}>
            <button
              type="button"
              onClick={savePreferences}
            >
              Save preferences
            </button>

            <button
              type="button"
              onClick={loadPreferences}
            >
              Load preferences
            </button>

            <button
              type="button"
              onClick={clearPreferences}
            >
              Clear preferences
            </button>
          </div>

          {memoryMessage&&(
            <p role="status">{memoryMessage}</p>
          )}

          {memoryEvents.length>0&&(
            <details>
              <summary>Memory activity</summary>
              <pre>
                {JSON.stringify(memoryEvents,null,2)}
              </pre>
            </details>
          )}
        </fieldset>

        <label className={styles.consent}><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)} disabled={busy}/><span>Allow LocaliTea to send these city-level trip details to the AI and public route sources. One-way, one adult; no tickets are purchased.</span></label>
        <div className={styles.formFooter}><p>Air options → trains → buses and local transit → car or walking gaps</p><button type="submit" disabled={busy||unsupportedDestination||!consent||!MODE_KEYS.some(m=>allowed[m])}>{busy?'Researching your route…':'Find my route'} <span aria-hidden="true">↗</span></button>{busy&&<button type="button" className={styles.cancel} onClick={()=>controller.current?.abort()}>Cancel</button>}</div>
      </form>
    </div>
    <div aria-live="polite">{changed&&!busy&&<p className={styles.context}>Your trip choices changed. Find my route again to recalculate the itinerary and map.</p>}{busy&&<p className={styles.loading} role="status">Checking locations and transport options. This can take up to 100 seconds.</p>}{error&&<p role="alert" className={styles.error}>{error}</p>}</div>
    {!plan&&!busy&&!error&&<div className={styles.preview}><h3>Your journey, organized.</h3><p>Enter your cities and departure date to see separate cards for flights, trains, buses and car transfers, with walking and local transit where needed.</p><div>{modes.slice(0,4).map(m=><span key={m.mode}>{m.name}</span>)}</div></div>}
    {plan&&<>
      <div className={styles.resultHeader}><div><span className={styles.overline}>YOUR ROUTE RESEARCH</span><h2>{plan.title}</h2><p>{plan.date} · {preferenceLabels[plan.preference]} · One way · One adult</p></div><div className={styles.total}><span>{plan.duration.complete?'Estimated travel time':'Partial travel time'}</span><strong>{plan.duration.minutes>0?formatDuration(plan.duration.minutes):'Time not verified'}</strong><small>{plan.duration.label}</small></div></div>
      <p className={styles.context}>{plan.summary} {plan.status==='draft'?'Flights are search options, not confirmed services.':plan.status==='incomplete'||plan.status==='unavailable'?'Some legs still need verification.':''}</p>
      <p className={styles.timing}>Swiss timetable examples are for {plan.date}, from 12:00 local time. {plan.status!=='ground_route'?'Recheck them for your actual flight arrival date and time before booking.':'Choose the departure that fits your day on the ticket site.'}</p>
      <div className={styles.journeyLine} aria-label="Journey sequence">{plan.segments.filter(s=>!s.alternative).map((s,i)=><span key={s.id}><b>{i+1}</b> {s.from} → {s.to}</span>)}</div>
      {plan.gaps.length>0&&<section className={styles.gaps} aria-label="Unresolved journey legs"><h3>{plan.status==='unavailable'?'No route found with these methods':'Unresolved journey legs'}</h3>{plan.gaps.map((gap,i)=><p key={i}><strong>{gap.from} → {gap.to}</strong><br/>{gap.reason}</p>)}</section>}
      <div className={styles.routeLayout}>
      <div className={styles.cards}>{modes.filter(m=>plan.allowedModes[m.mode]&&(['air','train','bus','car'].includes(m.mode)||plan.segments.some(s=>s.mode===m.mode))).map(m=>{
        const legs=plan.segments.map((s,i)=>({s,i})).filter(({s})=>s.mode===m.mode);
        return <section className={styles.card} key={m.mode} aria-labelledby={`mode-${m.mode}`}><div className={styles.cardHeading}><span>{m.symbol}</span><div><h3 id={`mode-${m.mode}`}>{m.name}</h3><p>{m.description}</p></div></div>
          {legs.length?legs.map(({s,i})=><Segment key={s.id} segment={s} step={i+1} selected={selectedId===s.id} onMap={()=>setSelectedId(s.id)}/>):<p className={styles.noLeg}>{m.mode==='air'?(plan.flightSearches.length?'No flight is needed in the selected ground route. Alternative flight searches are below.':'No flight is needed for this domestic public-transport route.'):plan.status==='incomplete'||plan.status==='unavailable'?'No leg of this type has been verified. Check the transport links before booking.':'No separate leg of this type appears in the selected route.'}</p>}
          {!legs.length&&(m.mode==='train'||m.mode==='bus')&&<a href="https://www.sbb.ch/en/buy" target="_blank" rel="noreferrer" className={styles.simpleLink}>Check SBB tickets and timetables ↗</a>}
        </section>;
      })}</div>
      {plan.map&&<JourneyMap data={plan.map} selectedId={selectedId} onSelect={selectLeg}/>}
      </div>
      {plan.flightSearches.length>0&&<details className={styles.more}><summary>Compare flight searches and nearby airports</summary><p>No live availability or prices have been checked. Estimated times assume a nonstop flight; the searched route may require stops.</p><div className={styles.flightList}>{plan.flightSearches.map(f=><a key={f.fromCode+f.toCode} href={f.url} target="_blank" rel="noreferrer"><strong>{f.fromCode} → {f.toCode}</strong><span>{f.fromName} → {f.toName}</span><span>Indicative airborne time {formatDuration(f.estimatedMinutes)} · Search tickets ↗</span></a>)}</div></details>}
      <details className={styles.more}><summary>Timing, prices and assumptions</summary><ul>{plan.warnings.map(w=><li key={w}>{w}</li>)}</ul><p>There is no verified total fare. Ticket prices, flight availability, ride availability and traffic need checking before booking.</p></details>
      <details className={styles.more}><summary>Sources and research order</summary><ol>{plan.research.map(r=><li key={r.phase}><strong>{r.phase}</strong> · {r.status.replaceAll('_',' ')}<p>{r.detail}</p></li>)}</ol><div className={styles.sourceList}>{plan.sources.map(s=><a key={s.url} href={s.url} target="_blank" rel="noreferrer">{s.label} ↗</a>)}</div><p>Researched {plan.createdAt}. Road data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>. <a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noreferrer">Improve the map</a>.</p></details>
    </>}
    {result&&<details className={styles.more}><summary>Agent trace and downloads</summary><p>Run {result.trace.runId} · {result.trace.mode} · {result.trace.status}. Review before sharing: the export includes your trip details.</p><div className={styles.exports}><button type="button" onClick={traceMarkdown}>Download trace (.md)</button><button type="button" onClick={()=>download(`LocaliTea-journey-${result.trace.runId}.json`,JSON.stringify(exportTrace(),null,2),'application/json')}>Download JSON</button></div><pre>{JSON.stringify(exportTrace(),null,2)}</pre></details>}
  </section>;
}
