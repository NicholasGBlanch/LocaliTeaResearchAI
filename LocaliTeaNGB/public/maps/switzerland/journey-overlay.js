const COLORS={air:'#3e78bb',train:'#c44b57',bus:'#d28b24',public:'#8465b0',car:'#397e84',walk:'#718269'};
const point=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90;
function valid(data){
  if(data?.type!=='FeatureCollection'||!Array.isArray(data.features)||data.features.length>250)return false;
  let count=0;
  return data.features.every(f=>{
    const p=f?.properties,g=f?.geometry;
    if(!p||!Object.hasOwn(COLORS,p.mode)||typeof p.segmentId!=='string'||p.segmentId.length>150||typeof p.label!=='string'||p.label.length>350||!g)return false;
    if(g.type==='Point'){count++;return point(g.coordinates);}
    if(g.type==='LineString'&&Array.isArray(g.coordinates)&&g.coordinates.length>=2&&g.coordinates.length<=1000){count+=g.coordinates.length;return count<=25000&&g.coordinates.every(point);}
    return false;
  });
}
export function installJourneyOverlay(L,map){
  const isJourneyView=new URLSearchParams(location.search).get('journey')==='1';
  if(isJourneyView)document.body.classList.add('journey-view');
  map.createPane('journey-route').style.zIndex=680;
  map.createPane('journey-points').style.zIndex=690;
  const group=L.layerGroup().addTo(map),layers=new Map();
  const send=message=>{if(parent!==window)parent.postMessage(message,location.origin);};
  const text=value=>{const node=document.createElement('span');node.textContent=value;return node;};
  function fit(){map.invalidateSize({animate:false});map.fitBounds([[45.73,5.72],[47.98,10.6]],{padding:[22,25],animate:false});}
  function select(segmentId){
    const selected=layers.get(segmentId);if(!selected)return;
    const bounds=L.latLngBounds([]);for(const layer of selected){if(layer.getBounds)bounds.extend(layer.getBounds());else if(layer.getLatLng)bounds.extend(layer.getLatLng());}
    if(bounds.isValid())map.fitBounds(bounds,{padding:[45,45],maxZoom:13,animate:false});
  }
  function show(collection){
    group.clearLayers();layers.clear();
    L.geoJSON(collection,{
      pane:'journey-route',
      style:f=>({color:COLORS[f.properties.mode],weight:f.properties.mode==='air'?3.5:5,opacity:.95,dashArray:f.properties.quality==='routed'?null:f.properties.mode==='air'?'10 7':'6 5',lineCap:'round'}),
      pointToLayer:(f,latlng)=>L.circleMarker(latlng,{pane:'journey-points',radius:f.properties.quality==='destination'?7:4.5,color:'#fff',weight:2,fillColor:COLORS[f.properties.mode],fillOpacity:1}),
      onEachFeature:(feature,layer)=>{
        const p=feature.properties;
        layer.bindTooltip(text(`${p.step?`Step ${p.step} · `:''}${p.label}${['approximate','rail_network','road_estimate','flight_entry'].includes(p.quality)?' · approximate path':''}`),{sticky:true});
        layer.on('click',event=>{if(event.originalEvent)L.DomEvent.stopPropagation(event.originalEvent);if(p.segmentId!=='destination')send({type:'atlas:journey-select',segmentId:p.segmentId});});
        const list=layers.get(p.segmentId)||[];list.push(layer);layers.set(p.segmentId,list);
        if(p.mode==='air'&&feature.geometry.type==='LineString'){
          const coords=feature.geometry.coordinates,a=coords[coords.length-2],b=coords[coords.length-1];
          const arrow=document.createElement('span');arrow.className='journey-flight-arrow';arrow.textContent='➤';
          const angle=Math.atan2(-(b[1]-a[1]),(b[0]-a[0])*Math.cos(b[1]*Math.PI/180))*180/Math.PI;arrow.style.transform=`rotate(${angle}deg)`;
          const location=[a[1]+(b[1]-a[1])*.82,a[0]+(b[0]-a[0])*.82];
          L.marker(location,{pane:'journey-points',interactive:false,icon:L.divIcon({className:'journey-arrow-icon',html:arrow,iconSize:[22,22],iconAnchor:[11,11]})}).addTo(group);
        }
      },
    }).addTo(group);
    fit();send({type:'atlas:journey-rendered',featureCount:collection.features.length});
  }
  addEventListener('message',event=>{
    if(event.origin!==location.origin||event.source!==parent||parent===window)return;
    const message=event.data;
    if(message?.type==='atlas:journey:set'&&valid(message.data))show(message.data);
    if(message?.type==='atlas:journey:fit')fit();
    if(message?.type==='atlas:journey:focus'&&typeof message.segmentId==='string')select(message.segmentId);
  });
  if(isJourneyView)requestAnimationFrame(fit);
  send({type:'atlas:journey-ready'});
  return {show,fit,focus:select};
}
