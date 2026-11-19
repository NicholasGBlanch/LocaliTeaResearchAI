"""C++ prefiltered extraction: avoids Python callbacks for all untagged nodes."""
from pathlib import Path
import osmium,json
r=Path(__file__).resolve().parents[1]/'data/argentina/raw';file=str(r/'argentina-latest.osm.pbf')
stops=set();tracks=set();routes=[]
for obj in osmium.FileProcessor(file,entities=osmium.osm.RELATION).with_filter(osmium.filter.KeyFilter('route')):
 t=dict(obj.tags)
 if t.get('route') not in {'train','subway','light_rail','tram','monorail'}:continue
 if t.get('passenger')=='no' or t.get('usage') in {'industrial','military','tourism','tourist'} or t.get('service') in {'tourism','tourist','heritage'}:continue
 if t.get('tourism') in {'yes','attraction'} or t.get('state') in {'proposed','inactive','disused'} or t.get('disused')=='yes' or t.get('abandoned')=='yes':continue
 routes.append({'id':obj.id,'name':t.get('name',''),'route':t['route']})
 for m in obj.members:
  if m.type=='n' and (m.role.startswith('stop') or m.role.startswith('platform')):stops.add(m.ref)
  elif m.type=='w':tracks.add(m.ref)
print('Passenger route scan',len(routes),len(stops),flush=True)
places=[];stations=[];rails=[];count=0
for o in osmium.FileProcessor(file,entities=osmium.osm.NODE|osmium.osm.WAY).with_locations().with_filter(osmium.filter.KeyFilter('railway','place','public_transport')):
 t=dict(o.tags)
 if isinstance(o,osmium.osm.Node):
  if not o.location.valid():continue
  lat,lon=o.location.lat,o.location.lon
  if t.get('place') in {'city','town','village','hamlet','isolated_dwelling'} and t.get('name') and t.get('abandoned')!='yes' and t.get('disused')!='yes':places.append({'id':f'node/{o.id}','name':t['name'],'lat':lat,'lon':lon,'tags':t})
  station=t.get('railway') in {'station','halt','tram_stop'} or t.get('public_transport')=='station' or (o.id in stops and t.get('public_transport') in {'platform','stop_position'})
  urban=t.get('subway')=='yes' or t.get('tram')=='yes' or t.get('light_rail')=='yes' or t.get('railway')=='tram_stop'
  if station and (urban or o.id in stops) and t.get('passenger')!='no' and t.get('disused')!='yes' and t.get('abandoned')!='yes' and t.get('usage') not in {'industrial','military','tourism','tourist'} and t.get('tourism') not in {'yes','attraction'}:
   stations.append({'id':f'node/{o.id}','name':t.get('name',f'Mapped stop {o.id}'),'lat':lat,'lon':lon,'sourceUrl':f'https://www.openstreetmap.org/node/{o.id}','evidence':'Active mapped urban-passenger tags' if urban else 'Mapped passenger rail-route stop/platform membership','evidenceDate':'2026-11-03'})
 elif isinstance(o,osmium.osm.Way):
  if t.get('railway') in {'rail','subway','light_rail','tram','monorail'} and t.get('disused')!='yes' and t.get('abandoned')!='yes':
   coords=[[round(n.lon,6),round(n.lat,6)] for n in o.nodes if n.location.valid()]
   if len(coords)>1:rails.append({'type':'Feature','properties':{'id':f'way/{o.id}','railway':t['railway'],'name':t.get('name',''),'passengerRouteMapped':o.id in tracks,'source':f'https://www.openstreetmap.org/way/{o.id}'},'geometry':{'type':'LineString','coordinates':coords}})
 count+=1
 if count%100000==0:print('Relevant objects',count,flush=True)
for name,data in [('osm-places.json',places),('osm-stations.json',stations),('osm-routes.json',routes),('osm-railways.geojson',{'type':'FeatureCollection','features':rails})]: (r/name).write_text(json.dumps(data,ensure_ascii=False,separators=(',',':')))
print('Extracted',len(places),'places',len(stations),'passenger stops',len(rails),'railways',flush=True)
