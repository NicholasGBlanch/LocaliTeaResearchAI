"""Build country pack from attributed downloaded sources; no population estimates.
Run build_argentina_download.py, build_argentina_osm.py, then this script.
"""
from pathlib import Path
import json,csv,zipfile,unicodedata,math,collections,hashlib
from shapely.geometry import shape,mapping,Point
from shapely import STRtree,make_valid
from shapely.ops import unary_union
from shapely.prepared import prep
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'data/argentina';RAW=OUT/'raw';DATE='2026-11-03'
POP='https://www.indec.gob.ar/ftp/cuadros/poblacion/c2022_tp_gobierno_local_c1.csv'
GEO='https://apis.datos.gob.ar/georef/api/localidades.json';GOV='https://apis.datos.gob.ar/georef/api/v2.0/gobiernos-locales.geojson';LOC='https://apis.datos.gob.ar/georef/api/v2.0/localidades-censales.geojson';PROV='https://apis.datos.gob.ar/georef/api/provincias.geojson'
OSM='https://download.geofabrik.de/south-america/argentina.html';GN='https://download.geonames.org/export/dump/AR.zip';NE='https://github.com/nvkelso/natural-earth-vector/tree/v5.1.2/geojson'
SPANISH='https://www.cancilleria.gob.ar/es/iniciativas/paba/argentina';CORRIENTES='https://www.ign.gob.ar/content/la-fuerza-de-la-lengua-guaran%C3%AD';CHACO='https://digesto.legislaturachaco.gob.ar/Documentos/Ley/VistaPublicaLey/136314'
AIR='https://ourairports.com/data/';OPERATOR='https://www.aeropuertosargentina.com/en';MINISTRY='https://servicios.transporte.gob.ar/gobierno_abierto/descargar.php?t=estaciones&d=estaciones'
def read(n):return json.loads((RAW/n).read_text())
def dump(n,o):(OUT/n).write_text(json.dumps(o,ensure_ascii=False,separators=(',',':')))
def fc(f):return {'type':'FeatureCollection','features':f}
def norm(v):
 s=''.join(c for c in unicodedata.normalize('NFKD',str(v)).lower() if not unicodedata.combining(c));s=''.join(c for c in s if c.isalnum());return {'ciudadautonomadebuenosaires':'buenosaires','ciudaddebuenosaires':'buenosaires','capitalfederal':'buenosaires'}.get(s,s)
def km(a,b):
 x,y=map(math.radians,[a[0],b[0]]);return 6371*2*math.asin(min(1,math.sqrt(math.sin((y-x)/2)**2+math.cos(x)*math.cos(y)*math.sin(math.radians(b[1]-a[1])/2)**2)))
def geom(f):
 g=shape(f['geometry'])
 try:return make_valid(g)
 except Exception:return g.buffer(0)
country=unary_union([geom(f)for f in read('natural-earth-countries.geojson')['features']if f['properties'].get('ADM0_A3')=='ARG']).simplify(.0005,preserve_topology=True);inside=prep(country.buffer(.035));country_prep=prep(country)
dump('country.geojson',fc([{'type':'Feature','properties':{'name':'Argentina','source':NE,'version':'5.1.2','boundaryConvention':'Natural Earth de facto, consistent with the world overview'},'geometry':mapping(country)}]))
provs=[];pg=[]
for f in read('provincias.geojson')['features']:
 g=geom(f).intersection(country)
 if not g.is_empty:provs.append(f);pg.append(g)
ptree=STRtree(pg)
def province(lon,lat):
 p=Point(lon,lat)
 for i in ptree.query(p):
  if pg[int(i)].covers(p):return provs[int(i)]['properties']
 return provs[int(ptree.nearest(p))]['properties']
groups={'es':{'label':'Spanish — national language context','color':'#f1dccf'},'es_gn':{'label':'Spanish + Guaraní — Corrientes official context','color':'#d9e5f2'},'es_qom_moqoit_wichi':{'label':'Spanish + Qom, Moqoit & Wichí — Chaco official context','color':'#d9eadc'},'unknown':{'label':'Unknown','color':'#e8e9e7'}}
def language(prov):
 code='es_gn'if prov=='18'else'es_qom_moqoit_wichi'if prov=='22'else'es'
 return {'code':code,'label':{'es':'Spanish','es_gn':'Spanish & Guaraní','es_qom_moqoit_wichi':'Spanish, Qom, Moqoit & Wichí'}[code],'scope':'national / provincial administrative context','source':CORRIENTES if prov=='18'else CHACO if prov=='22'else SPANISH,'note':'National / provincial language context, not an exclusive spoken-language boundary or a settlement-level language survey. Other Indigenous, immigrant and community languages are present; exact local spoken-language shares are Unknown.'}
dump('languages.geojson',fc([{'type':'Feature','properties':{'name':f['properties']['nombre'],'language':language(f['properties']['id'])['code'],'source':language(f['properties']['id'])['source'],'scope':'national / provincial language context'},'geometry':mapping(g.simplify(.0008,preserve_topology=True))}for f,g in zip(provs,pg)]))
places=[];names=collections.defaultdict(list);cross=set()
def index(p):
 places.append(p)
 for n in [p['name'],*p['aliases']]:
  k=norm(n)
  if k:names[k].append(p)
 return p
def find(name,lat,lon,aliases=(),limit=7):
 seen=set();c=[]
 for n in [name,*aliases]:
  for p in names.get(norm(n),[]):
   if p['id']in seen:continue
   seen.add(p['id']);d=km((lat,lon),(p['lat'],p['lon']))
   if d<=limit:c.append((d,p))
 return min(c,key=lambda a:a[0])[1]if c else None
def source(p,label,url):
 if not any(x['url']==url for x in p['sources']):p['sources'].append({'label':label,'url':url})
def unknown_population():return {'value':None,'date':None,'scope':'settlement','source':None,'note':'A separate settlement population was not established. Surrounding administrative totals are not copied to this locality.'}
def newplace(id,name,lat,lon,category,aliases,sources):
 pr=province(lon,lat);return {'id':id,'name':name,'lat':lat,'lon':lon,'admin1':pr['id'],'admin1Name':pr['nombre'],'municipalityId':None,'category':category,'aliases':aliases,'population':unknown_population(),'language':language(pr['id']),'foundation':None,'sources':sources,'crossCheck':None}
with zipfile.ZipFile(RAW/'AR.zip')as z:
 for line in z.read('AR.txt').decode().splitlines():
  r=line.split('\t')
  if r[6]!='P'or r[7]not in {'PPL','PPLC','PPLA','PPLA2','PPLA3','PPLA4','PPLL'}:continue
  lat,lon=float(r[4]),float(r[5])
  if lat< -60 or not inside.covers(Point(lon,lat)):continue
  url='https://www.geonames.org/'+r[0];aliases=[s for s in dict.fromkeys([r[2],*r[3].split(',')])if s and s!=r[1]][:32]
  p=newplace('AR:GN:'+r[0],r[1],lat,lon,'City / administrative center'if r[7]not in {'PPL','PPLL'}else'Village / permanent locality',aliases,[{'label':'GeoNames place record','url':url}]);value=int(r[14]or 0)or None
  if value is not None:p['population']={'value':value,'date':None,'scope':'GeoNames reported locality count; statistical extent Unknown','source':url,'note':'Reported GeoNames count. Population reference year and precise boundary are Unknown; the record modification date '+r[18]+' is not the population year.'}
  index(p)
geo=read('georef-localidades.json')['localidades'];localities=read('georef-localidades-censales.json')['localidades_censales'];gov_places=collections.defaultdict(list);lc_places=collections.defaultdict(list);official_added=0;official_ids=set();official_record_by_id={}
for record in [*geo,*localities]:
 lat,lon=record['centroide']['lat'],record['centroide']['lon']
 if lat is None or lon is None or not inside.covers(Point(lon,lat)):continue
 p=official_record_by_id.get(record['id'])or find(record['nombre'],lat,lon)
 url='https://apis.datos.gob.ar/georef/api/'+('localidades'if 'localidad_censal'in record else'localidades-censales')+'?id='+record['id']
 if p:
  cross.add(p['id']);p['crossCheck']='Name and nearby position independently matched to the official Georef / INDEC locality inventory.'
  if record['nombre']!=p['name']and record['nombre']not in p['aliases']:p['aliases'].append(record['nombre'])
  source(p,'Official Georef / INDEC locality',url)
 else:p=index(newplace('AR:GEOREF:'+record['id'],record['nombre'],lat,lon,'Official '+record.get('categoria','locality').lower(),[],[{'label':'Official Georef / INDEC locality','url':url}]));official_added+=1
 official_record_by_id[record['id']]=p
 if 'localidad_censal'not in record and p['id'].startswith('AR:GEOREF:'):
  if p['name']!=record['nombre']:
   if p['name']not in p['aliases']:p['aliases'].append(p['name'])
   p['name']=record['nombre'];names[norm(p['name'])].append(p)
  p['lat']=lat;p['lon']=lon
 official_ids.add(p['id']);lcid=record.get('localidad_censal',{}).get('id')or record['id'];lc_places[lcid].append(p)
 gid=record.get('gobierno_local',{}).get('id')
 if gid:gov_places[gid].append(p)
osm_added=0
for o in read('osm-places.json'):
 if not inside.covers(Point(o['lon'],o['lat'])):continue
 aliases=[o['tags'].get(k,'')for k in ['name:es','name:en','official_name','alt_name']];aliases=[s for s in aliases if s];p=find(o['name'],o['lat'],o['lon'],aliases,3);url='https://www.openstreetmap.org/'+o['id']
 if p:
  cross.add(p['id']);source(p,'OpenStreetMap permanent place',url);p['crossCheck']='Name and nearby position independently matched to OpenStreetMap'+(' and official Georef.'if p['id']in official_ids else'.')
 else:p=index(newplace('AR:OSM:'+o['id'],o['name'],o['lat'],o['lon'],'Mapped '+o['tags']['place'],aliases,[{'label':'OpenStreetMap permanent place','url':url}]));osm_added+=1
pop_rows=list(csv.DictReader((RAW/'c2022-population.csv').open(encoding='utf-8-sig'),delimiter=';'));pops={r['CODGL'].zfill(6):int(r['Pob'].replace('.',''))for r in pop_rows if r['Pob'].replace('.','').isdigit()};boundaries=[];assigned=set();gov_matches=0
for f in read('gobiernos-locales.geojson')['features']:
 pr=f['properties'];gid=pr['id'];value=pops.get(gid)
 if value is None or gid.startswith('02'):continue
 g=geom(f);c=[p for p in gov_places.get(gid,[])if p['id']not in assigned and norm(p['name'])==norm(pr['nombre'])]
 c.extend(p for p in names.get(norm(pr['nombre']),[])if p['id']not in assigned and p['admin1']==pr['provincia']['id']and g.buffer(.01).covers(Point(p['lon'],p['lat'])))
 if not c:continue
 p=max({x['id']:x for x in c}.values(),key=lambda x:(x['population']['value']or 0,len(x['sources'])));assigned.add(p['id']);gov_matches+=1;p['municipalityId']='AR:GOV:'+gid;p['category']='Municipal / local-government population center'
 p['population']={'value':value,'date':'2022-05-18','scope':'administrative','source':POP,'note':'INDEC 2022 total for government '+pr['nombre']+' ('+gid+'), including rural residents and other settlements. Assigned once to its matching named population center. This is not a built-up city-only or metropolitan count. Table revised 2026-06-03.'};source(p,'INDEC 2022 population by government',POP);source(p,'Official Georef government geography',GOV)
 if value>50000:
  clipped=g.intersection(country)
  if not clipped.is_empty:boundaries.append({'type':'Feature','properties':{'municipalityId':p['municipalityId'],'name':pr['nombre'],'source':GOV,'populationScope':'Full local-government territory; not a built-up footprint','boundaryLabel':'Georef local-government administrative outline'},'geometry':mapping(clipped.simplify(.0003,preserve_topology=True))})
caba=[v for k,v in pops.items()if k.startswith('02')];p=find('Buenos Aires',-34.61,-58.38,limit=30)
if p and caba:
 p['population']={'value':sum(caba),'date':'2022-05-18','scope':'administrative','source':POP,'note':'Autonomous City of Buenos Aires: sum of its 15 disjoint commune totals in the INDEC 2022 government table. Excludes surrounding metropolitan municipalities.'};p['municipalityId']='AR:CABA';assigned.add(p['id']);gov_matches+=1
 f=next(f for f in provs if f['properties']['id']=='02');boundaries.append({'type':'Feature','properties':{'municipalityId':'AR:CABA','name':'Ciudad Autónoma de Buenos Aires','source':PROV,'populationScope':'Autonomous-city administrative territory','boundaryLabel':'Autonomous-city boundary'},'geometry':f['geometry']})
loc_matches=0
for f in read('localidades-censales.geojson')['features']:
 pr=f['properties'];c=[p for p in lc_places.get(pr['id'],[])if p['municipalityId']is None and(p['population']['value']or 0)>50000 and norm(p['name'])==norm(pr['nombre'])]
 if not c:continue
 g=geom(f);c=[p for p in c if g.buffer(.02).covers(Point(p['lon'],p['lat']))]
 if not c:continue
 p=max(c,key=lambda x:x['population']['value']);p['municipalityId']='AR:LOC:'+pr['id'];clipped=g.intersection(country)
 if clipped.is_empty:continue
 loc_matches+=1;boundaries.append({'type':'Feature','properties':{'municipalityId':p['municipalityId'],'name':pr['nombre'],'source':LOC,'populationScope':'Official census-locality polygon; GeoNames population year and extent are Unknown','boundaryLabel':'Georef census-locality outline'},'geometry':mapping(clipped.simplify(.0002,preserve_topology=True))})
for name,lat,lon,date,url,note in [
 ('Buenos Aires',-34.61,-58.38,'1580-06-11','https://buenosaires.gob.ar/gcaba_historico/noticias/11-de-junio-fundacion-de-buenos-aires','Second Spanish foundation / refoundation by Juan de Garay. An earlier Spanish settlement was established by Pedro de Mendoza in 1536 and later abandoned. Neither date is the beginning of Indigenous habitation.'),
 ('Córdoba',-31.42,-64.18,'1573-07-06','https://turismo.cordoba.gob.ar/turismo-cordoba-capital/breve-historia-de-cordoba-capital/','Colonial city foundation by Jerónimo Luis de Cabrera; earlier Indigenous habitation is not dated by this event.'),
 ('Mendoza',-32.89,-68.84,'1561-03-02','https://www.mendoza.edu.ar/2-de-marzo-fundacion-de-la-ciudad-de-mendoza/','Colonial city foundation by Pedro del Castillo; not the beginning of habitation of the Huarpe region.'),
 ('La Plata',-34.92,-57.95,'1882-11-19','https://turismo.laplata.gob.ar/la-ciudad.html','Formal foundation of the planned provincial capital; not earliest habitation in the surrounding territory.')]:
 p=find(name,lat,lon,limit=20)
 if p:p['foundation']={'date':date,'source':url,'note':note}
rails=[]
for f in read('osm-railways.geojson')['features']:
 g=shape(f['geometry'])
 if not country_prep.intersects(g):continue
 inter=g if country_prep.covers(g)else g.intersection(country)
 if inter.is_empty or inter.geom_type not in {'LineString','MultiLineString'}:continue
 f['geometry']=mapping(inter.simplify(.00012,preserve_topology=True));rails.append(f)
stations=[s for s in read('osm-stations.json')if inside.covers(Point(s['lon'],s['lat']))];station_index=collections.defaultdict(list)
for row in csv.DictReader((RAW/'stations.csv').open(encoding='utf-8-sig'),delimiter=';'):
 try:station_index[norm(row['estacion'])].append((float(row['latitud']),float(row['longitud'])))
 except(ValueError,KeyError):continue
station_cross=0
for s in stations:
 if any(km((s['lat'],s['lon']),a)<=.5 for a in station_index.get(norm(s['name']),[])):
  station_cross+=1;s['coordinateSourceUrl']=s['sourceUrl'];s['sourceUrl']=MINISTRY;s['evidence']+='; name/position also matched to SOFSE Ministry of Transport inventory, December 2018. Historical inventory does not establish a current timetable.'
airports=[]
for a in csv.DictReader((RAW/'airports.csv').open(encoding='utf-8-sig')):
 if a['iso_country']!='AR'or a['scheduled_service']!='yes'or a['type']not in {'large_airport','medium_airport','small_airport'}:continue
 lat,lon=float(a['latitude_deg']),float(a['longitude_deg'])
 if not inside.covers(Point(lon,lat)):continue
 intl='internacional'in a['name'].lower()or'international'in a['name'].lower()or a['iata_code']=='AEP'
 airports.append({'id':a['ident'],'name':a['name'],'lat':lat,'lon':lon,'iata':a['iata_code']or'Unknown','icao':a['gps_code']if len(a['gps_code'])==4 else'Unknown','displayCategory':'international'if intl else'domestic','sourceUrl':'https://www.argentina.gob.ar/caba/llegar'if a['iata_code']=='AEP'else OPERATOR,'coordinateSourceUrl':'https://ourairports.com/airports/'+a['ident']+'/','serviceNote':'OurAirports scheduled_service=yes snapshot. '+('International designation/name or documented Aeroparque international service. 'if intl else'Domestic/regional grouping; an international designation was not established in this source. ')+'This is not proof of a current international route. Check operator schedules and availability.','evidenceDate':DATE})
access={'airports':airports,'stations':stations,'notes':['Scheduled passenger airport status follows the community-maintained OurAirports flag. Operator sources corroborate airport operation, not every current flight. International indicates designation/name or documented Aeroparque international service, not a live international flight feed.','Stations/stop representations require positive mapped passenger-route membership or active subway/tram/light-rail tags. Explicitly tourist-only and freight/industrial services are excluded where tagged. Current operating status can differ from OSM.','Rail overlay includes freight infrastructure. Proximity to a line alone does not qualify for passenger access. Mapped stop representations can include platforms/stop positions for the same physical station.']}
coverage={'settlements':len(places),'populationKnown':sum(p['population']['value']is not None for p in places),'officialPopulationCenters':gov_matches,'multiSourceSettlements':len(cross),'officialLocalitiesAdded':official_added,'osmLocalitiesAdded':osm_added,'initialCities':sum((p['population']['value']or 0)>100000 for p in places),'cityBoundaries':len(boundaries),'officialLocalityBoundaries':loc_matches,'airports':len(airports),'stations':len(stations),'officialStationCrossChecks':station_cross,'railwaySegments':len(rails),'verifiedFoundations':sum(p['foundation']is not None for p in places)}
notes=['This is an inventory of named permanent settlement records, not a present-day occupancy survey or a guarantee of exhaustive coverage. GeoNames abandoned, historical, farm and neighborhood-only classes are excluded; official Georef and positively mapped OSM permanent places extend the baseline.','INDEC 2022 government totals are assigned once to matching named population centers and include rural residents and other settlements. They are not city-only or metropolitan counts. Other GeoNames populations retain reported numbers with population year and extent Unknown.','CABA population is the sum of its 15 disjoint commune totals. Greater Buenos Aires is not added as a second aggregate city population.','Population refers to 2022; Georef boundary files are a separately retrieved release. Administrative reforms may make those geographies differ. Outlines are not claimed to reproduce exact census-year boundaries.','Language colors are national/provincial context and documented alternative-official languages, not exclusive speech territories. Exact local spoken-language shares are Unknown.','City outlines are full government polygons for official administrative counts; other matched >50k reported localities have separately labeled census-locality polygons. These are not automatically built-up or metropolitan footprints.','Some reported places above 50,000 lack an independently matched city outline; no polygon is fabricated. Mixed administrative/locality population scopes can overlap and must not be summed.','The country follows the world map Natural Earth de-facto boundary convention. Antarctic claims and disputed islands are not silently added.','Airport and rail data are dated mapped evidence, not live flights or timetables. Availability filters use point-to-point distance, not road access, border permission or guaranteed journeys.']
sources=[{'label':'INDEC 2022 population by local government','url':POP,'date':'2022-05-18; revised 2026-06-03','license':'INDEC CC BY-SA 4.0, except indicated material'},{'label':'Official Georef / INDEC localities','url':GEO,'date':DATE},{'label':'Official government polygons, Georef / DPE-INDEC','url':GOV,'date':DATE},{'label':'Official census-locality polygons, Georef / INDEC','url':LOC,'date':DATE},{'label':'Official province boundaries, Georef / IGN','url':PROV,'date':DATE},{'label':'GeoNames Argentina','url':GN,'date':DATE,'license':'CC BY 4.0'},{'label':'OSM via Geofabrik Argentina','url':OSM,'date':DATE,'license':'ODbL 1.0'},{'label':'Natural Earth 5.1.2','url':NE,'license':'Public domain'},{'label':'OurAirports','url':AIR,'date':DATE,'license':'Public domain'},{'label':'SOFSE historical station inventory','url':MINISTRY,'date':'2018-12'},{'label':'Trenes Argentinos passenger services','url':'https://www.argentina.gob.ar/transporte/trenes-argentinos/data-room'},{'label':'CNRT passenger statistics','url':'https://www.argentina.gob.ar/transporte/cnrt/estadisticas-ferroviarias'},{'label':'Argentina language context','url':SPANISH},{'label':'Guaraní alternative official language in Corrientes','url':CORRIENTES},{'label':'Qom, Moqoit and Wichí official-language law in Chaco','url':CHACO}]
manifest={'code':'AR','name':'Argentina','slug':'argentina','bounds':list(country.bounds),'maxPopulation':20000000,'languageGroups':groups,'administrativeLabel':'Province / autonomous city','languageDescription':'Spanish national context and documented provincial alternative-official languages; not a surveyed spoken-language boundary.','sources':sources,'notes':notes,'coverage':coverage}
for name,data in [('manifest.json',manifest),('settlements.json',{'places':places}),('city-boundaries.geojson',fc(boundaries)),('railways.geojson',fc(rails)),('access.json',access)]:dump(name,data)
hashes={}
for receipt in RAW.glob('*.source.json'):
 data=json.loads(receipt.read_text());hashes[receipt.name]={key:data[key]for key in ['url','bytes','sha256','retrieved']if key in data}
 hashes[receipt.name]['lastModified']=data.get('headers',{}).get('Last-Modified')
dump('source-hashes.json',hashes)
print(json.dumps(coverage,indent=2),flush=True)
