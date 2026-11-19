#!/usr/bin/env python3
"""Build a dated, source-linked South Africa atlas.
Run fetch generator, then OSM generator, then this script. Requires shapely/scipy.
"""
import json,csv,zipfile,unicodedata,re,math,collections,hashlib
from pathlib import Path
from shapely.geometry import shape,mapping,Point
from shapely.ops import unary_union
from shapely import STRtree,make_valid
from shapely.prepared import prep
R=Path(__file__).resolve().parents[1]/'data/south-africa';RAW=R/'raw';DATE='2026-11-03'
CENSUS='https://www.statssa.gov.za/?page_id=3955';CENSUS22='https://census.statssa.gov.za/assets/documents/2022/Census_2022_Municipal_factsheet-Web.pdf';LANG='https://dpmegis.dpme.gov.za/arcgis/rest/services/Population/MapServer/38'
def read(n):return json.loads((RAW/n).read_text())
def write(n,d):(R/n).write_text(json.dumps(d,ensure_ascii=False,separators=(',',':'))+'\n')
def norm(s):return re.sub('[^a-z0-9]','',unicodedata.normalize('NFKD',s or '').encode('ascii','ignore').decode().lower())
def km(a,b):
 x,y=math.radians(a[0]),math.radians(b[0]);return 6371*2*math.asin(min(1,math.sqrt(math.sin((x-y)/2)**2+math.cos(x)*math.cos(y)*math.sin(math.radians(a[1]-b[1])/2)**2)))
provs=read('provinces2011.geojson')['features'];pg=[make_valid(shape(f['geometry'])) for f in provs];ptree=STRtree(pg)
country=make_valid(unary_union(pg)).simplify(.001,preserve_topology=True);cp=prep(country)
def inside(lat,lon):return cp.covers(Point(lon,lat))
def province(lat,lon):
 p=Point(lon,lat)
 for i in ptree.query(p):
  if pg[i].covers(p):return provs[i]['properties']['PROVINCE_N']
 return 'Unknown'
lang_defs={'afrikaans':('afr','Afrikaans','#f1dccf'),'english':('eng','English','#d9e5f2'),'isindebele':('nbl','isiNdebele','#e3dcf2'),'isixhosa':('xho','isiXhosa','#d9eadc'),'isizulu':('zul','isiZulu','#f1e8c9'),'sepedi':('nso','Sepedi','#e4e9c9'),'sesotho':('sot','Sesotho','#f0dce6'),'setswana':('tsn','Setswana','#d7e9e8'),'siswati':('ssw','siSwati','#dbe6d4'),'tshivenda':('ven','Tshivenda','#e8dbd3'),'xitsonga':('tso','Xi'+'tsonga','#dfddf0')}
groups={v[0]:{'label':v[1],'color':v[2]} for v in lang_defs.values()};groups['unknown']={'label':'Unknown / no matched census area','color':'#e8e9e7'}
lf=[f for f in read('language2011.geojson')['features'] if f.get('geometry')];lg=[make_valid(shape(f['geometry'])) for f in lf];ltree=STRtree(lg)
for i,f in enumerate(lf):
 a=f['properties'];counts={k.casefold():float(v or 0) for k,v in a.items() if k.casefold() in lang_defs};key=max(counts,key=counts.get) if counts and max(counts.values())>0 else None
 f['properties']={'id':a['MN_MDB_C'],'name':a['MN_NAME'],'province':a['PR_NAME'],'language':lang_defs[key][0] if key else 'unknown','dominantLabel':lang_defs[key][1] if key else None,'share':round(counts[key]/sum(counts.values())*100,1) if key else None,'year':'2011','source':LANG}
 f['geometry']=mapping(lg[i].simplify(.0008,preserve_topology=True))
def municipality(lat,lon):
 p=Point(lon,lat)
 for i in ltree.query(p):
  if lg[i].covers(p):return lf[i]['properties']
 return None
def language(m,main=None):
 if not m:return {'code':'unknown','label':None,'scope':'Unknown','source':None,'note':'No municipal census language context matched this point.'}
 note=f"{m['name']}: {m['dominantLabel']} was the largest named home-language group in 2011 ({m['share']}% of named-language responses). This historical municipal context does not say every resident speaks that language; other languages and multilingual households are present."
 if main and main.get('variable'):
  vals=[v for v in main['variable']['values'] if v['label'].casefold() in lang_defs]
  if vals:note+=f" The matched main place {main['name']} has {max(vals,key=lambda x:x['value'])['label']} as its largest named first-language group, whose smaller geographic scope can differ from the municipal background."
 return {'code':m['language'],'label':m['dominantLabel'],'scope':'Predominant municipal home-language context, Census 2011','source':LANG,'note':note}
# Official 2022 numbers are contextual only; never put a metro total on villages.
text=(RAW/'census2022.txt').read_text();section=text.split('\nDemographics\n',1)[1].split('\nEducation\n',1)[0];pop22={};cur=None;provnames={f['properties']['PROVINCE_N'] for f in provs}
for line in section.splitlines():
 if len(line)<66:continue
 name=line[:40].strip();a=line[40:53].replace(' ','').strip();b=line[53:66].replace(' ','').strip()
 if not(a.isdigit() and b.isdigit()):continue
 if name in provnames:cur=name
 if cur:
  name=name.split(' : ',1)[-1];pop22[(norm(cur),norm(name))]={'value':int(b),'date':'2022','scope':'Whole municipality (administrative context only)','source':CENSUS22,'name':name,'note':'Official revised Census 2022 municipal factsheet (including its Mbombela/Thaba Chweu erratum). This whole municipal area is not the individual town and is not included in settlement population slider counts.'}
cf=[f for f in read('municipal2019.geojson')['features'] if f.get('geometry') and f['properties'].get('DATE')];cg=[make_valid(shape(f['geometry'])) for f in cf];ctree=STRtree(cg)
def context(lat,lon):
 p=Point(lon,lat)
 for i in ctree.query(p):
  if cg[i].covers(p):
   a=cf[i]['properties'];return pop22.get((norm(a['PROVINCE']),norm(a['LocalMunicipality'])))
 return None
allmain=read('mainplaces2011.json')['places'];assert len(allmain)==len({m['code'] for m in allmain});assert all(m['type']['name']=='mainplace' for m in allmain)
main=[m for m in allmain if m.get('bbox') and m.get('name') and not re.search(r'\bNU\b|Non[- ]Urban',m['name'],re.I)];bycode={m['code']:m for m in main};index=collections.defaultdict(list)
for m in main:index[norm(m['name'])].append(m)
for m in main:
 if m['name']=='Port Elizaberth':
  for alias in ['Port Elizabeth','Gqeberha']:index[norm(alias)].append(m)
mg={}
for m in read('major2011.json').values():
 if m['code'] not in bycode or not m.get('geom'):continue
 g=json.loads(m['geom']) if isinstance(m['geom'],str) else m['geom'];mg[m['code']]=make_valid(shape(g))
places=[];names=collections.defaultdict(list);used=set()
def matching(variants,lat,lon):
 choices=[]
 for name in variants:
  for m in index.get(norm(name),[]):
   if m['code'] in used:continue
   b=m['bbox'];dist=km((lat,lon),((b[1]+b[3])/2,(b[0]+b[2])/2))
   if not(b[0]-.01<=lon<=b[2]+.01 and b[1]-.01<=lat<=b[3]+.01 or dist<2):continue
   if m['code'] in mg and not mg[m['code']].buffer(.0005).covers(Point(lon,lat)):continue
   choices.append((dist,m))
 return min(choices,key=lambda x:x[0])[1] if choices else None
def csource(code):return 'https://census2011.frith.dev/place/'+str(code)
def popfact(m):return {'value':m['population'] if m else None,'date':'2011-10-09' if m else None,'scope':'Census main place' if m else 'Settlement','source':csource(m['code']) if m else None,'note':'Statistics South Africa Census 2011 main-place population, independently processed by Adrian Frith. This is a dated census-town/settlement geography, not a current estimate or the whole metro/municipal population.' if m else 'A separate matched census count was not established. Undated GeoNames and OSM population attributes are not treated as current census figures.'}
def add(id,name,lat,lon,variants,category,sources,main=None,pointnote=None):
 if main:used.add(main['code']);sources.append({'label':'Stats SA Census 2011, processed by Adrian Frith','url':csource(main['code'])})
 prov=province(lat,lon);m=municipality(lat,lon);p={'id':id,'name':name,'lat':lat,'lon':lon,'admin1':prov,'admin1Name':prov,'municipalityId':'STATSSA2011:'+main['code'] if main else None,'municipalityName':main['parent']['name'] if main and main.get('parent') else (m['name'] if m else None),'category':category,'aliases':list(dict.fromkeys(x for x in variants if x and x!=name))[:30],'population':popfact(main),'language':language(m,main),'foundation':None,'sources':sources}
 if main:p['crossCheck']='Name/location matched to independently processed Stats SA Census 2011 main-place geography.'
 if pointnote:p['population']['note']+=' '+pointnote
 x=context(lat,lon)
 if x:p['administrativePopulation']=x
 places.append(p)
 for v in [name,*p['aliases']]:names[norm(v)].append(p)
 return p
with zipfile.ZipFile(RAW/'ZA.zip') as z:
 for row in z.open('ZA.txt'):
  g=row.decode().rstrip('\n').split('\t')
  if g[6]!='P' or g[7] not in ['PPL','PPLA','PPLA2','PPLA3','PPLA4','PPLC','PPLL','PPLF','STLMT']:continue
  lat,lon=float(g[4]),float(g[5])
  if not inside(lat,lon):continue
  aliases=[g[2],*g[3].split(',')];dupe=next((p for p in names.get(norm(g[1]),[]) if km((lat,lon),(p['lat'],p['lon']))<.25),None)
  if dupe:dupe['sources'].append({'label':'Additional GeoNames record','url':'https://www.geonames.org/'+g[0]});continue
  m=matching([g[1],*aliases],lat,lon);add('GN:'+g[0],g[1],lat,lon,aliases,'City / administrative center' if g[7].startswith('PPLA') or g[7]=='PPLC' else 'Village / permanent locality',[{'label':'GeoNames source record','url':'https://www.geonames.org/'+g[0]}],m)
print('GeoNames',len(places),'matched census',len(used),flush=True)
linked=0;added=0
for o in read('osm-places.json'):
 lat,lon=o['lat'],o['lon']
 if not inside(lat,lon):continue
 t=o['tags'];variants=[t['name']]+[t[k] for k in ['name:en','old_name','alt_name','name:af'] if t.get(k)];matches=[]
 for v in variants:
  for p in names.get(norm(v),[]):
   dist=km((lat,lon),(p['lat'],p['lon']))
   if dist<3:matches.append((dist,p))
 source={'label':'OpenStreetMap place','url':'https://www.openstreetmap.org/node/'+o['id']}
 if matches:
  p=min(matches,key=lambda x:x[0])[1];p['sources'].append(source);p['aliases']=list(dict.fromkeys(p['aliases']+[v for v in variants if v!=p['name']]))[:40];p['crossCheck']='Name/location independently linked across GeoNames and OpenStreetMap'+(' and Stats SA Census 2011.' if p['municipalityId'] else '.');linked+=1
 else:add('OSM:node/'+o['id'],t['name'],lat,lon,variants[1:],t['place'].replace('_',' ').title(),[source],matching(variants,lat,lon));added+=1
bounds=[]
for code,g in mg.items():
 m=bycode[code];key='STATSSA2011:'+code
 if code not in used:
  pt=g.representative_point();add(key,{'Port Elizaberth':'Gqeberha'}.get(m['name'],m['name']),pt.y,pt.x,[m['name']],'Census main place',[],m,'Where no independent named-place point was matched, this marker is a representative point inside the actual census polygon.')
 bounds.append({'type':'Feature','properties':{'municipalityId':key,'name':{'Port Elizaberth':'Gqeberha'}.get(m['name'],m['name']),'label':'Census 2011 main-place outline','source':csource(code),'populationScope':'Census main place, not whole municipality','date':'2011-10-09','population':m['population']},'geometry':mapping(g.simplify(.0002,preserve_topology=True))})
foundations={'johannesburg':('1886','Named mining settlement established after the discovery of gold; not the first human occupation of this area.','https://joburg.org.za/about_/Pages/About%20the%20City/About%20Joburg/Brief-History.aspx'),'pretoria':('1855','Formal establishment of Pretoria as a town; not the creation of the later Tshwane metropolitan municipality.','https://www.statssa.gov.za/?id=11366&page_id=4286'),'capetown':('1652','Establishment of the VOC colonial refreshment settlement. Indigenous Khoikhoi and San presence long predates this event.','https://resource.capetown.gov.za/documentcentre/Documents/Graphics%20and%20educational%20material/Enviroworks_Jul11.pdf'),'bloemfontein':('1846','Colonial outpost/town founding; not the beginning of human settlement in the area.','https://nationalmuseum.co.za/exhibition/bloemfontein-mangaung-history/')}
for p in places:
 if p['municipalityId']=='STATSSA2011:299007':p['aliases']=list(dict.fromkeys(p['aliases']+[p['name'],'Port Elizabeth','Port Elizaberth']));p['name']='Gqeberha'
 x=foundations.get(norm(p['name']))
 if x and p['population']['value'] is not None:p['foundation']={'date':x[0],'note':x[1],'source':x[2]}
print('places/boundaries',len(places),len(bounds),flush=True)
rail=[]
for f in read('osm-rails.json'):
 g=shape(f['geometry'])
 if cp.covers(g):out=g
 elif cp.intersects(g):out=g.intersection(country)
 else:continue
 if out.is_empty or out.geom_type not in ['LineString','MultiLineString']:continue
 f['geometry']=mapping(out.simplify(.00008,preserve_topology=True));rail.append(f)
rfeatures=[f for f in rail if f['properties'].get('passengerRouteMember')];rg=[shape(f['geometry']) for f in rfeatures];rtree=STRtree(rg);stations=[]
for s in read('osm-stations.json'):
 if not inside(s['lat'],s['lon']):continue
 p=Point(s['lon'],s['lat']);line=rg[int(rtree.nearest(p))];near=line.interpolate(line.project(p));dist=km((s['lat'],s['lon']),(near.y,near.x))
 if not s['routeMember'] and not s['gautrain'] and dist>.35:continue
 if any(norm(q['name'])==norm(s['tags']['name']) and km((q['lat'],q['lon']),(s['lat'],s['lon']))<.4 for q in stations):continue
 stations.append({'id':'OSM:node/'+s['id'],'name':s['tags']['name'],'lat':s['lat'],'lon':s['lon'],'sourceUrl':'https://www.openstreetmap.org/node/'+s['id'],'evidence':'Mapped Gautrain/Metrorail/PRASA commuter station: route membership or station representation within 350 m of a positively mapped commuter route. This representation-matching distance is separate from the 2 km town-to-station threshold. Not a live timetable; PRASA corridors/stations may be interrupted or under restoration.','evidenceDate':DATE,'passengerRouteDistanceKm':round(dist,3)})
approved={'JNB','CPT','DUR','HLA','MQP','PTG','UTN','BFN','PLZ','ELS','GRJ','KIM','HDS','PZB','RCB','SIS','SZK','UTT','MGH'};international={'JNB','CPT','DUR','HLA','MQP','PTG','UTN','BFN','PLZ'};airports=[]
with (RAW/'airports.csv').open() as src:
 for a in csv.DictReader(src):
  if a['iso_country']!='ZA' or a['scheduled_service']!='yes' or a['iata_code'] not in approved:continue
  lat,lon=float(a['latitude_deg']),float(a['longitude_deg'])
  if not inside(lat,lon):continue
  url='https://www.airports.co.za/about-us/airports-company/company-profile' if a['iata_code'] in {'JNB','CPT','DUR','UTN','BFN','PLZ','ELS','GRJ','KIM'} else ('https://lanseria.co.za/passenger/flights/airlines/' if a['iata_code']=='HLA' else 'https://www.cemair.co.za/Destinations.html?Destination=Margate' if a['iata_code']=='MGH' else 'https://www.emirates.com/us/english/travel-partners/south-africa-airlink/')
  airports.append({'id':a['ident'],'name':a['name'],'lat':lat,'lon':lon,'iata':a['iata_code'],'icao':a['gps_code'],'displayCategory':'international' if a['iata_code'] in international else 'domestic','sourceUrl':url,'coordinateSourceUrl':'https://ourairports.com/airports/'+a['ident']+'/','serviceNote':'Scheduled passenger service flag from OurAirports corroborated by ACSA, the airport operator or published airline destinations. International means designated international airport, not a guarantee of international flights today. Uncorroborated historical scheduled-service flags at Mahikeng, Mkuze and Phalaborwa are excluded.','evidenceDate':DATE})
notes=[
 'Primary population counts and city outlines are Census 2011 MAIN PLACES, not current estimates. These historical town/settlement geometries are consistently labeled; newer 2022 whole-municipality totals are secondary context only and never replace or duplicate settlement slider counts.',
 'Language pastels show the largest named home-language group per 2011 municipality, using official census counts and historical boundaries. Many people speak other languages; no exclusive/current language border is implied. The separately matched census main-place language can differ from its municipal background and is explained in place notes.',
 'Broad GeoNames/OSM city, town, village, hamlet and isolated-dwelling coverage; source-classified populated-place sections, historical/abandoned entities and census residual NU non-urban territories are excluded. Not a guarantee of every settlement or present-day occupation. Unmatched population and founding facts remain Unknown.',
 'Large census main places omitted by named-point gazetteers are added inside their actual census polygons. The marker note identifies representative-point placement. The 2011 spelling Port Elizaberth is displayed as Gqeberha with old-name aliases.',
 'Mainland South Africa coverage preserves the Lesotho hole. Prince Edward Islands and temporary research stations are outside this permanent town/village inventory.',
 'Rail lines include freight infrastructure. Passenger filtering requires a positively mapped commuter station/route, never proximity to an arbitrary rail line. OSM is not a live timetable; interrupted or unrestored PRASA stops may remain mapped. Check the operator before travel.',
 'Airport categories describe designation plus scheduled passenger evidence, not a current international destination list. Distances are reference-point proximity, not travel time or a guaranteed connection.',
 'Stats SA data require acknowledgment; its published terms restrict selling original or processed data without permission. Census processing is independent. GeoNames CC BY 4.0; OpenStreetMap ODbL; OurAirports public domain.']
manifest={'code':'ZA','name':'South Africa','slug':'south-africa','bounds':list(country.bounds),'maxPopulation':20000000,'languageGroups':groups,'administrativeLabel':'Province','languageDescription':'Largest named municipal home-language group, Census 2011 (historical boundaries, multilingual population)','notes':notes,'sources':[
 {'label':'Statistics South Africa Census 2011 products and definitions','url':CENSUS,'date':'2011-10-09'},
 {'label':'Stats SA Census 2011 main places, independently processed by Adrian Frith','url':'https://census2011.frith.dev/','date':'2011-10-09'},
 {'label':'Official DPME Census 2011 municipal boundaries and home-language counts','url':LANG,'date':'2011'},
 {'label':'Stats SA revised Census 2022 Municipal factsheet; contextual municipality totals only','url':CENSUS22,'date':'2022'},
 {'label':'GeoNames South Africa country gazetteer','url':'https://download.geonames.org/export/dump/ZA.zip','date':DATE,'license':'CC BY 4.0'},
 {'label':'OpenStreetMap South Africa via Geofabrik','url':'https://download.geofabrik.de/africa/south-africa.html','date':DATE,'license':'ODbL 1.0'},
 {'label':'OurAirports public-domain coordinates','url':'https://ourairports.com/data/','date':DATE,'license':'Public domain'},
 {'label':'Gautrain official station and route planner','url':'https://www.gautrain.co.za/routes','date':DATE},
 {'label':'PRASA official train schedules','url':'https://www.prasa.com/train-schedules/','date':DATE},
 {'label':'Western Cape Government corroborates PRASA timetable updates','url':'https://www.westerncape.gov.za/article/minister-sileku-welcomes-updated-prasa-western-cape-train-timetables','date':'2026-06-11'},
 {'label':'ACSA principal passenger airport network','url':'https://www.airports.co.za/about-us/airports-company/company-profile','date':DATE},
 {'label':'Official Emirates/Airlink codeshare destinations','url':'https://www.emirates.com/us/english/travel-partners/south-africa-airlink/','date':DATE},
 {'label':'Lanseria passenger airlines','url':'https://lanseria.co.za/passenger/flights/airlines/','date':DATE},
 {'label':'CemAir Margate passenger service','url':'https://www.cemair.co.za/Destinations.html?Destination=Margate','date':DATE}],
 'coverage':{'settlements':len(places),'populationKnown':sum(p['population']['value'] is not None for p in places),'initialCities':sum((p['population']['value'] or 0)>100000 for p in places),'cityBoundaries':len(bounds),'languageAreas':len(lf),'airports':len(airports),'internationalAirports':sum(a['displayCategory']=='international' for a in airports),'domesticAirports':sum(a['displayCategory']=='domestic' for a in airports),'stations':len(stations),'railwaySegments':len(rail),'osmLinkedRecords':linked,'osmAddedRecords':added,'verifiedFoundations':sum(p['foundation'] is not None for p in places),'census2022AdministrativeContexts':sum('administrativePopulation' in p for p in places)}}
for n,d in [('manifest.json',manifest),('settlements.json',{'places':places}),('country.geojson',{'type':'FeatureCollection','features':[{'type':'Feature','properties':{'name':'South Africa','source':'https://dpmegis.dpme.gov.za/arcgis/rest/services/Population/MapServer/37','geography':'Census 2011 mainland province union'},'geometry':mapping(country)}]}),('languages.geojson',{'type':'FeatureCollection','features':lf}),('city-boundaries.geojson',{'type':'FeatureCollection','features':bounds}),('railways.geojson',{'type':'FeatureCollection','features':rail}),('access.json',{'airports':airports,'stations':stations,'notes':notes[5:7]})]:write(n,d)
assert len(places)==len({p['id'] for p in places});assert len(used)==sum(p['municipalityId'] is not None for p in places)
assert all(p['population']['date']=='2011-10-09' for p in places if p['population']['value'] is not None)
print('COMPLETE',json.dumps(manifest['coverage']), '2022 rows',len(pop22),flush=True)
