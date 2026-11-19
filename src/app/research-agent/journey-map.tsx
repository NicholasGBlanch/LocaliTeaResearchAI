'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import type {JourneyMap as JourneyMapData,Mode} from '@/lib/research-agent/journey-types';
import styles from './journey-planner.module.css';
const legend:{mode:Mode;name:string;color:string}[]=[{mode:'air',name:'Flight',color:'#3e78bb'},{mode:'train',name:'Train',color:'#c44b57'},{mode:'bus',name:'Bus',color:'#d28b24'},{mode:'public',name:'Other transit',color:'#8465b0'},{mode:'car',name:'Car',color:'#397e84'},{mode:'walk',name:'Walk',color:'#718269'}];
export default function JourneyMap({data,selectedId,onSelect}:{data:JourneyMapData;selectedId:string|null;onSelect:(id:string)=>void}){
  const frame=useRef<HTMLIFrameElement>(null),container=useRef<HTMLDivElement>(null);
  const [ready,setReady]=useState(false),[expanded,setExpanded]=useState(false);
  const send=useCallback((message:unknown)=>frame.current?.contentWindow?.postMessage(message,window.location.origin),[]);
  const setRoute=useCallback(()=>send({type:'atlas:journey:set',data}),[send,data]);
  useEffect(()=>{
    function receive(event:MessageEvent){
      if(event.origin!==window.location.origin||event.source!==frame.current?.contentWindow)return;
      if(event.data?.type==='atlas:journey-ready')setRoute();
      if(event.data?.type==='atlas:journey-rendered')setReady(true);
      if(event.data?.type==='atlas:journey-select'&&typeof event.data.segmentId==='string')onSelect(event.data.segmentId);
    }
    window.addEventListener('message',receive);setRoute();return()=>window.removeEventListener('message',receive);
  },[setRoute,onSelect]);
  useEffect(()=>{if(ready&&selectedId)send({type:'atlas:journey:focus',segmentId:selectedId});},[ready,selectedId,send]);
  useEffect(()=>{const changed=()=>setExpanded(document.fullscreenElement===container.current);document.addEventListener('fullscreenchange',changed);return()=>document.removeEventListener('fullscreenchange',changed);},[]);
  async function enlarge(){
    if(document.fullscreenElement)await document.exitFullscreen();
    else if(container.current?.requestFullscreen)await container.current.requestFullscreen().catch(()=>undefined);
  }
  return <div className={styles.mapPanel} ref={container}>
    <div className={styles.mapHeading}><div><h3>Your route in Switzerland</h3><p>LocaliTea’s existing Swiss atlas</p></div><div><button type="button" onClick={()=>send({type:'atlas:journey:fit'})}>Fit map</button><button type="button" aria-pressed={expanded} onClick={enlarge}>{expanded?'Exit larger map':'Larger map'}</button></div></div>
    <iframe ref={frame} src="/maps/switzerland/index.html?journey=1" title="Journey plotted on LocaliTea’s Switzerland map" onLoad={setRoute} allowFullScreen className={styles.mapFrame}/>
    {!ready&&<p className={styles.mapLoading} role="status">Loading the Swiss atlas…</p>}
    <div className={styles.mapLegend}>{legend.filter(l=>data.features.some(f=>f.properties.mode===l.mode&&f.geometry.type==='LineString')).map(l=><span key={l.mode}><i style={{background:l.color}}/>{l.name}</span>)}</div>
    <p className={styles.mapNote}>Solid: returned road/walking geometry. Dashed: approximate paths, rail-network matches or incoming flight direction. Only Swiss ground sections are shown.</p>
  </div>;
}
