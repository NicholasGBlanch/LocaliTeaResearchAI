"""C++ key-prefiltered OSM extraction. Run after build_south_africa_fetch.py."""
import osmium,json,re,time
from pathlib import Path
R=Path(__file__).resolve().parents[1]/'data/south-africa/raw';P=R/'south-africa.osm.pbf'
class Routes(osmium.SimpleHandler):
 def __init__(self):super().__init__();self.nodes=set();self.ways=set();self.routes=[]
 def relation(self,r):
  t=dict(r.tags)
  if t.get('type')!='route' or t.get('route') not in ['train','subway','light_rail','tram']:return
  if t.get('service') in ['tourism','tourist','freight','cargo'] or t.get('passenger')=='no':return
  if not re.search(r'gautrain|metrorail|prasa',str(t),re.I):return
  self.routes.append({'id':r.id,**t})
  for m in r.members:
   if m.type=='n':self.nodes.add(m.ref)
   if m.type=='w':self.ways.add(m.ref)
a=Routes();a.apply_file(str(P));print('reviewed passenger routes',len(a.routes),flush=True)
places=[];stations=[];rails=[];factory=osmium.geom.GeoJSONFactory()
# The location handler runs before C++ key filtering, so rail geometries keep
# real nodes without dispatching every untagged node through Python.
processor=osmium.FileProcessor(str(P)).with_locations('sparse_file_array,'+str(R/'node-locations.idx')).with_filter(osmium.filter.KeyFilter('place','railway'))
for o in processor:
 t=dict(o.tags)
 if o.is_node():
  if not o.location.valid():continue
  lat,lon=o.location.lat,o.location.lon
  if not(16<lon<33.1 and -35<lat<-22):continue
  if t.get('place') in ['city','town','village','hamlet','isolated_dwelling'] and t.get('name') and not any(k in t for k in ['abandoned:place','disused:place','historic:place']):places.append({'id':str(o.id),'lat':lat,'lon':lon,'tags':t})
  if t.get('railway') in ['station','halt'] and t.get('name') and t.get('passenger')!='no' and t.get('disused')!='yes' and t.get('abandoned')!='yes':stations.append({'id':str(o.id),'lat':lat,'lon':lon,'tags':t,'routeMember':o.id in a.nodes,'gautrain':bool(re.search('Gautrain',str(t),re.I))})
 elif o.is_way():
  if t.get('railway') not in ['rail','light_rail','subway','tram','monorail'] or t.get('service') in ['yard','siding','spur','crossover'] or t.get('abandoned')=='yes' or t.get('disused')=='yes':continue
  try:rails.append({'type':'Feature','properties':{'id':'osm:way/'+str(o.id),'railway':t['railway'],'name':t.get('name',''),'passengerRouteMember':o.id in a.ways},'geometry':json.loads(factory.create_linestring(o))})
  except osmium.InvalidLocationError:pass
for name,data in [('osm-places.json',places),('osm-stations.json',stations),('osm-rails.json',rails),('osm-routes.json',a.routes)]: (R/name).write_text(json.dumps(data,ensure_ascii=False,separators=(',',':')))
print('OSM places / station candidates / rail segments',len(places),len(stations),len(rails),flush=True)
