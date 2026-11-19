from pathlib import Path
import urllib.request,concurrent.futures,hashlib,json,time
r=Path(__file__).resolve().parents[1]/'data/argentina/raw';r.mkdir(parents=True,exist_ok=True)
urls={
'georef-localidades.json':'https://apis.datos.gob.ar/georef/api/localidades.json',
'georef-localidades-censales.json':'https://apis.datos.gob.ar/georef/api/localidades-censales.json',
'provincias.geojson':'https://apis.datos.gob.ar/georef/api/provincias.geojson',
'gobiernos-locales.geojson':'https://apis.datos.gob.ar/georef/api/v2.0/gobiernos-locales.geojson',
'localidades-censales.geojson':'https://apis.datos.gob.ar/georef/api/v2.0/localidades-censales.geojson',
'AR.zip':'https://download.geonames.org/export/dump/AR.zip',
'airports.csv':'https://davidmegginson.github.io/ourairports-data/airports.csv',
'c2022-population.csv':'https://www.indec.gob.ar/ftp/cuadros/poblacion/c2022_tp_gobierno_local_c1.csv',
'natural-earth-countries.geojson':'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_10m_admin_0_countries.geojson',
'stations.csv':'https://servicios.transporte.gob.ar/gobierno_abierto/descargar.php?t=estaciones&d=estaciones',
'argentina-latest.osm.pbf':'https://download.geofabrik.de/south-america/argentina-latest.osm.pbf',
}
def fetch(item):
 name,url=item;p=r/name
 if p.exists() and p.stat().st_size>100:return name,p.stat().st_size
 last=None
 for trial in range(3):
  try:
   req=urllib.request.Request(url,headers={'User-Agent':'LocaliTea-Atlas-source/1.0'})
   h=hashlib.sha256();n=0
   with urllib.request.urlopen(req,timeout=120) as response,p.with_suffix(p.suffix+'.part').open('wb') as f:
    headers=dict(response.headers)
    while True:
     block=response.read(2**20)
     if not block:break
     f.write(block);n+=len(block);h.update(block)
   p.with_suffix(p.suffix+'.part').replace(p)
   (r/(name+'.source.json')).write_text(json.dumps({'url':url,'bytes':n,'sha256':h.hexdigest(),'headers':headers,'retrieved':'2026-11-03'}))
   print(name,n,flush=True);return name,n
  except Exception as e:last=e;print(name,'attempt',trial+1,str(e),flush=True)
 raise last
with concurrent.futures.ThreadPoolExecutor(10) as pool:list(pool.map(fetch,urls.items()))
