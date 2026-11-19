#!/usr/bin/env python3
"""Belgium atlas generator. Cached downloads; --download refreshes public inputs.
Official Statbel values are transparently redistributed from a pinned reproducible
repository because the Statbel source endpoint returned a browser challenge.
No OSM place query is required; NGI named sections supply independent checks.
"""
from pathlib import Path
import argparse,collections,csv,hashlib,json,math,re,unicodedata,urllib.request,zipfile
from concurrent.futures import ThreadPoolExecutor
R=Path(__file__).resolve().parents[1]/'data/belgium';RAW=R/'raw';RAW.mkdir(parents=True,exist_ok=True)
DATE='2026-11-03';CHECKED='2026-11-02'
POP='https://statbel.fgov.be/en/themes/population/structure-population'
MIRROR='https://github.com/bmesuere/belgium-topojson'
MUNI='https://www.odwb.be/explore/dataset/communesgemeente-belgium/'
SECTIONS='https://data.opendatasoft.com/explore/dataset/georef-belgium-submunicipality-millesime@public/'
LANG='https://pdg.be/en/desktopdefault.aspx/tabid-3986/7167_read-41451'
RAIL='https://opendata.infrabel.be/explore/dataset/geosporen/'
PASSENGER='https://opendata.infrabel.be/explore/dataset/station_to_station/'
IRAIL='https://github.com/iRail/stations'
URLS={
'geonames.zip':'https://download.geonames.org/export/dump/BE.zip',
'municipalities.geojson':'https://www.odwb.be/api/explore/v2.1/catalog/datasets/communesgemeente-belgium/exports/geojson?lang=en',
'municipal-topo.json':'https://raw.githubusercontent.com/bmesuere/belgium-topojson/39689529c11b8ec9dafef27801b5f635dd3c33bb/belgium.json',
'municipal-readme.md':'https://raw.githubusercontent.com/bmesuere/belgium-topojson/39689529c11b8ec9dafef27801b5f635dd3c33bb/readme.md',
'geosporen.geojson':'https://opendata.infrabel.be/api/explore/v2.1/catalog/datasets/geosporen/exports/geojson',
'stationlinks.geojson':'https://opendata.infrabel.be/api/explore/v2.1/catalog/datasets/station_to_station/exports/geojson',
'stations.csv':'https://raw.githubusercontent.com/iRail/stations/3ceeae3eb82eff0a4e7c90d2fb851d5bee27581b/stations.csv',
'airports.csv':'https://raw.githubusercontent.com/datasets/airport-codes/master/data/airport-codes.csv',
'submunicipalities.geojson':'https://data.opendatasoft.com/api/explore/v2.1/catalog/datasets/georef-belgium-submunicipality-millesime%40public/exports/geojson',
}
a=argparse.ArgumentParser();a.add_argument('--download',action='store_true');args=a.parse_args()
def download(item):
 name,url=item;p=RAW/name
 if p.exists() and not args.download:return
 print('Download',name,flush=True)
 with urllib.request.urlopen(url,timeout=180) as response:b=response.read()
 tmp=p.with_suffix(p.suffix+'.part');tmp.write_bytes(b);tmp.replace(p);print('Downloaded',name,len(b),flush=True)
with ThreadPoolExecutor(max_workers=6) as pool:list(pool.map(download,URLS.items()))
from shapely.geometry import shape,mapping,Point,LineString,MultiLineString
from shapely import make_valid
from shapely.ops import unary_union
from shapely.strtree import STRtree

def read(n):return json.loads((RAW/n).read_text())
def save(n,v):
 p=R/n;t=p.with_suffix(p.suffix+'.part');t.write_text(json.dumps(v,ensure_ascii=False,separators=(',',':'))+'\n');t.replace(p)
def norm(s):return re.sub('[^a-z0-9]','',unicodedata.normalize('NFKD',str(s)).encode('ascii','ignore').decode().lower())
def rounded(v):
 if isinstance(v,float):return round(v,6)
 if isinstance(v,(list,tuple)):return [rounded(x) for x in v]
 if isinstance(v,dict):return {k:rounded(x) for k,x in v.items()}
 return v
def feature(g,p,t=.00008):return {'type':'Feature','properties':p,'geometry':rounded(mapping(make_valid(g).simplify(t,preserve_topology=True)))}
def fc(fs):return {'type':'FeatureCollection','features':fs}
pg=read('municipal-topo.json')['objects']['municipalities']['geometries'];pops={str(x['properties']['nis']):int(x['properties']['population']) for x in pg}
mfs=read('municipalities.geojson')['features'];assert len(pops)==565 and sum(pops.values())==11867634;assert set(pops)=={f['properties']['mun_code'][0] for f in mfs}
munis=[]
for f in mfs:
 p=f['properties'];code=p['mun_code'][0];legal=p['mun_off_language'][0]
 lang='nl_fr' if legal=='NL-FR' else 'de' if legal.startswith('DE') else 'nl' if legal.startswith('NL') else 'fr'
 names=list(dict.fromkeys((p.get('mun_name_nl') or [])+(p.get('mun_name_fr') or [])+(p.get('mun_name_de') or [])))
 preferred=(p.get('mun_name_de') if lang=='de' else p.get('mun_name_nl') if lang=='nl' else p.get('mun_name_fr'))[0]
 province=(p.get('prov_code') or ['04000'])[0]
 provinceName=(p.get('prov_name_nl') if lang=='nl' else p.get('prov_name_de') if lang=='de' else p.get('prov_name_fr')) or ['Brussels-Capital Region']
 munis.append({'code':code,'id':'BE:'+code,'name':preferred,'names':[preferred]+names,'geometry':make_valid(shape(f['geometry'])),'province':province,'provinceName':provinceName[0],'language':lang,'legal':legal,'population':pops[code]})
assert sum(m['language']=='de' for m in munis)==9;assert sum(m['language']=='nl_fr' for m in munis)==19
geoms=[m['geometry'] for m in munis];tree=STRtree(geoms);muniByCode={m['code']:m for m in munis}
def jurisdiction(lon,lat):
 p=Point(lon,lat)
 for i in tree.query(p):
  if geoms[i].covers(p):return munis[int(i)]
 i=int(tree.nearest(p));return munis[i] if geoms[i].distance(p)<.008 else None
LANGS={'nl':{'label':'Dutch language area','color':'#f1dccf'},'fr':{'label':'French language area','color':'#d9e5f2'},'de':{'label':'German language area','color':'#d9eadc'},'nl_fr':{'label':'Brussels: Dutch & French (bilingual)','color':'#e8ddf0'},'unknown':{'label':'Unknown','color':'#e8e9e7'}}
def language(m):
 extra=' Additional language-facility arrangements do not change the legal language area.' if m['legal'] not in ['NL','FR','NL-FR'] else ''
 return {'code':m['language'],'label':LANGS[m['language']]['label'],'scope':'legal administrative language area','source':LANG,'note':'Legal language-region context, not a survey of what every resident speaks. Other languages may be present.'+extra}
places=[];excluded=collections.Counter()
with zipfile.ZipFile(RAW/'geonames.zip') as z:
 for line in z.read('BE.txt').decode().splitlines():
  q=line.split('\t')
  if q[6]!='P':continue
  if q[7] not in ['PPL','PPLC','PPLA','PPLA2','PPLA3','PPLA4','PPLA5','PPLL','PPLX']:excluded[q[7]]+=1;continue
  lat,lon=float(q[4]),float(q[5]);m=jurisdiction(lon,lat)
  if not m:excluded['outside-matched-country-outline']+=1;continue
  names=[q[1],q[2]]+q[3].split(',')
  if q[7]=='PPLX' and not ({norm(x) for x in names}&{norm(x) for x in m['names']}):excluded['PPLX']+=1;continue
  aliases=[x for x in dict.fromkeys([q[2]]+q[3].split(',')) if x and x!=q[1]][:32];count=int(q[14]) if q[14].isdigit() and int(q[14])>0 else None;url='https://www.geonames.org/'+q[0]
  places.append({'id':'GN:'+q[0],'name':q[1],'lat':lat,'lon':lon,'admin1':m['province'],'admin1Name':m['provinceName'],'municipalityId':m['id'],'municipalityName':m['name'],'category':'City / administrative center' if q[7] not in ['PPL','PPLL','PPLX'] else 'Village / permanent locality','aliases':aliases,'population':{'value':count,'date':None,'scope':'reported gazetteer population' if count else 'place','source':url if count else None,'note':'GeoNames reported population; reference date and precise geographic scope Unknown. The record-modification date is not a census date.' if count else 'A separate settlement-specific population was not established.'},'language':language(m),'foundation':None,'sources':[{'label':'GeoNames gazetteer record','url':url},{'label':'NGI municipal boundary context via ODWB','url':MUNI}],'_municipality':m['code'],'_norms':{norm(x) for x in [q[1]]+aliases},'_pop':count or 0,'_class':q[7]})
# Independent names+positions from NGI named sections, not centroid-derived pins.
index=collections.defaultdict(list)
for f in read('submunicipalities.geojson')['features']:
 q=f['properties']
 if q['year']!='2025':continue
 g=make_valid(shape(f['geometry']))
 for n in {norm(x) for x in (q.get('smun_name_nl') or [])+(q.get('smun_name_fr') or [])+(q.get('smun_name_de') or [])}:index[n].append(g)
sectionMatches=0
for p in places:
 point=Point(p['lon'],p['lat'])
 if any(g.covers(point) or g.distance(point)<.002 for n in p['_norms'] for g in index.get(n,[])):
  p['crossCheck']='GeoNames name and position independently match an NGI named submunicipal section (2025 layer). Geographic-name corroboration is not a live occupation survey.';p['sources'].append({'label':'NGI named submunicipal section','url':SECTIONS});sectionMatches+=1
representatives={};unmatched=[]
for m in munis:
 candidates=[p for p in places if p['_municipality']==m['code']];names={norm(x) for x in m['names']};exact=[p for p in candidates if p['_norms']&names]
 if exact:p=max(exact,key=lambda p:(p['_pop'],p['_class'].startswith('PPLA')))
 else:
  components={norm(x.strip()) for n in m['names'] for x in re.split('[-–]',n) if len(x.strip())>3};part=[p for p in candidates if p['_norms']&components]
  if not part:unmatched.append({'code':m['code'],'name':m['name'],'population':m['population']});continue
  p=max(part,key=lambda p:p['_pop'])
 p['population']={'value':m['population'],'date':'2026-01-01','scope':'municipality','source':POP,'note':f"Whole registered municipal population of {m['name']} (NIS {m['code']}), including other settlements and rural residents. Assigned once to this named representative for filtering; not a built-up-area or village-only count. Values redistributed from Statbel by bmesuere/belgium-topojson because the primary download was blocked."}
 p['category']='Municipal population center';p['aliases']=list(dict.fromkeys(p['aliases']+m['names']));p['sources'].append({'label':'Reproducible Statbel 2026 population redistribution','url':MIRROR});p['crossCheck']=p.get('crossCheck','')+' Named point matches current NGI municipal naming (or a complete component of a merged municipal name) and lies within that municipal boundary.';representatives[m['code']]=p
for p in places:
 m=muniByCode[p['_municipality']]
 if not p.get('crossCheck') and p['_norms']&{norm(x) for x in m['names']}:p['crossCheck']='Gazetteer name and position independently match a current NGI/ODWB municipality.'
 if p['name']=='Charleroi' and p['municipalityId']=='BE:52011':
  p['foundation']={'date':'1666-09-03','note':'First stone / formal foundation of the fortress and new town of Charleroi. The pre-existing village of Charnoy was transformed, so this is not the first human settlement of the site. Corroborated by the Walloon government history portal and Belgian State Archives.','source':'https://connaitrelawallonie.wallonie.be/histoire/timeline/3-septembre-1666-creation-de-charleroi'}
  p['sources'].append({'label':'Belgian State Archives: fortress foundation event','url':'https://www.arch.be/index.php?a=2016-09-03-document-exceptionnel-pour-l-histoire-de-charleroi-aux-archives-de-l-etat-a-mons&l=fr&m=actualites&r=toutes-les-actualites'})
outline=unary_union(geoms);languageFeatures=[feature(unary_union([m['geometry'] for m in munis if m['language']==k]),{'language':k,'name':LANGS[k]['label'],'source':LANG,'scope':'legal administrative language area','boundarySource':MUNI}) for k in ['nl','fr','de','nl_fr']]
cityFeatures=[feature(m['geometry'],{'municipalityId':m['id'],'name':m['name'],'label':'2025 municipal administrative outline','source':MUNI,'populationScope':'municipality','population':m['population'],'populationDate':'2026-01-01'}) for m in munis if m['population']>50000 and m['code'] in representatives]
def cleanParts(g):
 if g['type']=='LineString':
  points=[]
  for xy in g['coordinates']:
   if not points or xy!=points[-1]:points.append(xy)
  return [LineString(points)] if len(points)>1 else []
 return [part for pts in g['coordinates'] for part in cleanParts({'type':'LineString','coordinates':pts})]
rail=[]
for f in read('geosporen.geojson')['features']:
 if not f.get('geometry') or f['geometry']['type'] not in ['LineString','MultiLineString']:continue
 candidate=feature(shape(f['geometry']),{'source':RAIL,'scope':'national main-line railway geometry; includes freight infrastructure'},.000025);parts=cleanParts(candidate['geometry'])
 if not parts:continue
 candidate['geometry']=mapping(parts[0] if len(parts)==1 else MultiLineString(parts));rail.append(candidate)
passengerCodes=set()
for f in read('stationlinks.geojson')['features']:
 passengerCodes|={'BE'+str(f['properties'][k]).zfill(5) for k in ['stationfrom_id','stationto_id']}
stations=[]
for q in csv.DictReader((RAW/'stations.csv').open()):
 if q['country-code']!='be' or float(q.get('avg_stop_times') or 0)<=0:continue
 lon,lat=float(q['longitude']),float(q['latitude'])
 if not jurisdiction(lon,lat):continue
 verified=q.get('taf-tap-code') in passengerCodes
 stations.append({'id':q['URI'].rsplit('/',1)[-1],'name':q['name'],'lat':lat,'lon':lon,'sourceUrl':IRAIL,'evidence':f"iRail/NMBS-SNCB inventory: positive average scheduled stop count ({float(q['avg_stop_times']):.1f} daily; underlying timetable reference period unspecified). "+('TAF/TAP code also matches an Infrabel passenger-link endpoint.' if verified else 'No match in the dated official Infrabel passenger-link snapshot.'),'evidenceDate':DATE,'officialSourceUrl':PASSENGER if verified else None})
airportPages={'BRU':'https://www.brusselsairport.be/en/passenger/destinations/all-destinations','CRL':'https://www.brussels-charleroi-airport.com/en/destinations','ANR':'https://www.antwerp-airport.com/destinations-antwerp/','OST':'https://www.ostendbruges-airport.com/destinations/'}
airports=[]
for q in csv.DictReader((RAW/'airports.csv').open()):
 if q['iso_country']!='BE' or q['iata_code'] not in airportPages:continue
 lat,lon=map(float,q['coordinates'].split(','));airports.append({'id':q['ident'],'name':q['name'],'lat':lat,'lon':lon,'iata':q['iata_code'],'icao':q.get('icao_code') or q['ident'],'displayCategory':'international','sourceUrl':airportPages[q['iata_code']],'coordinateSourceUrl':'https://ourairports.com/airports/'+q['ident']+'/','serviceNote':'Operator-maintained destination/timetable page advertises international passenger flights. Seasonal schedules can change; verify the travel date with the airline. Classification describes service, not merely customs designation.','evidenceDate':CHECKED,'country':'BE'})
assert len(airports)==4
coverage={'settlements':len(places),'populationKnown':sum(p['population']['value'] is not None for p in places),'municipalPopulationRepresentatives':len(representatives),'officialMunicipalities':565,'nationalMunicipalPopulationSum':sum(pops.values()),'initialCities':sum((p['population']['value'] or 0)>100000 for p in places),'cityBoundaries':len(cityFeatures),'stations':len(stations),'airports':len(airports),'internationalAirports':4,'domesticAirports':0,'railwaySegments':len(rail),'multiSourceSettlements':sum(bool(p.get('crossCheck')) for p in places),'ngiSectionNameMatches':sectionMatches,'osmNameMatches':0,'osmAddedSettlements':0,'verifiedFoundations':sum(p['foundation'] is not None for p in places),'germanLanguageMunicipalities':9,'bilingualBrusselsMunicipalities':19}
notes=[
'Broad GeoNames permanent-place inventory, not a guarantee that every tiny named locality remains occupied. Explicit historical/abandoned/destroyed/section/farm/religious-community classes are excluded. Only the reported matched names have independent NGI name/position checks.',
'Statbel figures cover entire municipalities. Counts are assigned once to a named municipal representative, not every village. Metropolitan/built-up populations are different. Fifteen composite or ambiguous smaller municipalities retain no invented population-center pin; all are below50k.',
'Primary Statbel download returned browser-verification HTML. The pinned reproducible bmesuere/belgium-topojson redistribution supplies all565 NIS values for 1 January2026. Its sum11,867,634 exactly equals Statbel official national total; all codes match current NGI municipalities. Undated GeoNames reported counts retain Unknown dates.',
'Language shading represents four legal language areas, not a survey of home languages. The9 German municipalities are distinct from French Wallonia;19 Brussels municipalities are Dutch/French bilingual. Minority-language facilities do not change a municipality legal language area.',
'Rail geometry is actual Infrabel main tracks, including freight infrastructure. Access uses separate passenger-station records, not track proximity. The national-rail inventory does not fully cover metro or tram stops. iRail positive stop-count reference periods are unspecified; no live timetable is implied.',
'Four Belgian airports advertise international passenger flights. No verified domestic-only scheduled-passenger airport was identified. Cargo, military, general-aviation and unverified proposed services do not qualify.',
'Liège LGG is excluded: primary promotional pages still show proposed AirBaltic Canary services, but airport-confirmed August2026 cancellation means the planned winter flights cannot be treated as operating. See research.md.',
'Airports abroad are not included, even where a cross-border alternative is within50km. Straight-line distances are not journey/timetable/walking/border-entry guarantees.',
'Charleroi has a sourced qualified fortress/town foundation event on3 September1666. All other founding dates remain Unknown; municipal merger dates are not settlement founding dates.'
]
sources=[{'label':'GeoNames Belgium gazetteer','url':URLS['geonames.zip'],'date':DATE,'license':'CC BY4.0'},{'label':'NGI municipal boundaries via ODWB','url':MUNI,'date':'2025','license':'NGI standard open licence; attribution required'},{'label':'NGI named submunicipal sections','url':SECTIONS,'date':'2025 layer'},{'label':'Statbel registered population','url':POP,'date':'2026-01-01','license':'Statbel open data'},{'label':'Pinned reproducible Statbel2026 redistribution','url':MIRROR+'/tree/39689529c11b8ec9dafef27801b5f635dd3c33bb','date':'2026-08-14 redistribution; counts2026-01-01'},{'label':'German-speaking Community Parliament: four language areas','url':LANG},{'label':'Infrabel main-track geometry','url':RAIL,'date':'data processed2026-06-15; retrieved'+DATE,'license':'CC0'},{'label':'Infrabel passenger-station links','url':PASSENGER,'date':'data processed2023-07-10','license':'CC0'},{'label':'iRail station inventory and positive timetable stop counts','url':IRAIL,'date':'revision2026-08-12; retrieved'+DATE,'license':'CC0'},{'label':'OurAirports coordinates via airport-codes redistribution','url':'https://ourairports.com/data/','date':DATE,'license':'Public domain'}]
manifest={'code':'BE','name':'Belgium','slug':'belgium','bounds':[round(x,6) for x in outline.bounds],'maxPopulation':20000000,'administrativeLabel':'Province / Brussels-Capital','languageGroups':LANGS,'languageDescription':'Legal language areas · Dutch, French, German and bilingual Brussels','notes':notes,'coverage':coverage,'sources':sources,'dataDates':{'settlements':DATE,'population':'2026-01-01','municipalBoundaries':'2025','railways':'Infrabel processed2026-06-15; retrieved'+DATE,'stations':'iRail revision2026-08-12; official station links2023-07-10','airportEvidence':CHECKED}}
for p in places:
 for key in list(p):
  if key.startswith('_'):del p[key]
places.sort(key=lambda p:(-(p['population']['value'] or 0),p['name']))
save('manifest.json',manifest);save('settlements.json',{'places':places});save('country.geojson',fc([feature(outline,{'name':'Belgium','source':MUNI},.00012)]));save('languages.geojson',fc(languageFeatures));save('city-boundaries.geojson',fc(cityFeatures));save('railways.geojson',fc(rail));save('access.json',{'airports':airports,'stations':stations,'notes':notes[4:8]});save('build-validation.json',{'coverage':coverage,'unmatchedMunicipalPopulationUnits':unmatched,'excludedGazetteerClasses':dict(excluded),'inputSha256':{n:hashlib.sha256((RAW/n).read_bytes()).hexdigest() for n in URLS}})
# Structural/geometry validation before declaring dataset complete.
assert len({p['id'] for p in places})==len(places)
for p in places:
 assert p['name'] and isinstance(p['aliases'],list) and math.isfinite(p['lat']) and math.isfinite(p['lon'])
 assert p['language']['code'] in LANGS
for name in ['country.geojson','languages.geojson','city-boundaries.geojson','railways.geojson']:
 for f in json.loads((R/name).read_text())['features']:
  g=shape(f['geometry']);assert g.is_valid and not g.is_empty,name;assert g.bounds[0]>=2 and g.bounds[2]<=7 and g.bounds[1]>=49 and g.bounds[3]<=52,name
assert coverage['initialCities']==10 and coverage['cityBoundaries']==32
print(json.dumps(coverage,indent=2),flush=True);print('Belgium schema and geometry checks passed.',flush=True)
