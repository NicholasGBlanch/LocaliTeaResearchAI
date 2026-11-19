from pathlib import Path
import urllib.request,json,concurrent.futures,time,subprocess,requests
R=Path(__file__).resolve().parents[1]/'data/south-africa/raw';R.mkdir(parents=True,exist_ok=True)
URLS={
'ZA.zip':'https://download.geonames.org/export/dump/ZA.zip',
'airports.csv':'https://davidmegginson.github.io/ourairports-data/airports.csv',
'south-africa.osm.pbf':'https://download.geofabrik.de/africa/south-africa-latest.osm.pbf',
'language2011.geojson':'https://dpmegis.dpme.gov.za/arcgis/rest/services/Population/MapServer/38/query?where=1%3D1&outFields=*&returnGeometry=true&outSR=4326&f=geojson&maxAllowableOffset=0.001',
'provinces2011.geojson':'https://dpmegis.dpme.gov.za/arcgis/rest/services/Population/MapServer/37/query?where=1%3D1&outFields=*&returnGeometry=true&outSR=4326&f=geojson&maxAllowableOffset=0.001',
'municipal2019.geojson':'https://dpmegis.dpme.gov.za/arcgis/rest/services/Census2022/MapServer/0/query?where=1%3D1&outFields=*&returnGeometry=true&outSR=4326&f=geojson&maxAllowableOffset=0.001',
'census2022.pdf':'https://census.statssa.gov.za/assets/documents/2022/Census_2022_Municipal_factsheet-Web.pdf'}
def get(item):
 n,u=item;p=R/n
 if p.exists() and p.stat().st_size>1000:return n,'cached'
 for retry in range(3):
  try:
   with urllib.request.urlopen(u,timeout=180) as src,p.with_suffix(p.suffix+'.part').open('wb') as dst:
    while b:=src.read(2**20):dst.write(b)
   p.with_suffix(p.suffix+'.part').replace(p);return n,p.stat().st_size
  except Exception as e:
   if retry==2:raise
for out in concurrent.futures.ThreadPoolExecutor(7).map(get,URLS.items()):print(out,flush=True)
subprocess.run(['pdftotext','-layout',str(R/'census2022.pdf'),str(R/'census2022.txt')],check=True)
def gql(q):
 for retry in range(3):
  try:
   response=requests.post('https://census-api.frith.dev/graphql',json={'query':q},timeout=120)
   response.raise_for_status();d=response.json()
   if 'errors' in d:raise ValueError(str(d['errors']))
   return d['data']
  except Exception:
   if retry==2:raise
p=R/'mainplaces2011.json'
if not p.exists():
 d=gql('{places(type:"mainplace"){code name type{name} population bbox province{code name} parent{code name} variable(variableId:"3"){values{label value}}}}');p.write_text(json.dumps(d,ensure_ascii=False));print('mainplaces',len(d['places']),flush=True)
a=json.loads(p.read_text())['places'];assert all(x['type']['name']=='mainplace' for x in a);assert len(a)==len({x['code'] for x in a})
p=R/'major2011.json'
if not p.exists():
 s=[x for x in a if (x['population'] or 0)>50000];chunks=[s[i:i+20] for i in range(0,len(s),20)]
 def fetchgeom(chunk):return gql('{'+''.join('p'+x['code']+':place(code:"'+x['code']+'"){code name geom}' for x in chunk)+'}')
 d={}
 for o in concurrent.futures.ThreadPoolExecutor(3).map(fetchgeom,chunks):d.update(o);print('major geometries',len(d),flush=True)
 p.write_text(json.dumps(d,ensure_ascii=False))
print('Source fetch complete',flush=True)
