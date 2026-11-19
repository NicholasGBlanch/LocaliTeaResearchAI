from pathlib import Path
import json,math,hashlib
from shapely.geometry import shape
r=Path(__file__).resolve().parents[1]/'data/argentina'
read=lambda n:json.loads((r/n).read_text())
m=read('manifest.json');places=read('settlements.json')['places'];access=read('access.json')
assert m['code']=='AR' and len(places)>10000
assert len({p['id']for p in places})==len(places)
for p in places:
 assert p['id']and p['name']and math.isfinite(p['lat'])and math.isfinite(p['lon'])
 assert -56<p['lat']< -21 and -74<p['lon']< -53
 assert p['language']['code']in m['languageGroups']
 assert p['population']['value']is None or isinstance(p['population']['value'],int)
 if p['population']['scope']=='administrative':assert p['population']['date']=='2022-05-18'
 if p['population']['scope'].startswith('GeoNames'):assert p['population']['date']is None
for n in ['country.geojson','languages.geojson','city-boundaries.geojson','railways.geojson']:
 for f in read(n)['features']:
  g=shape(f['geometry']);assert not g.is_empty and g.is_valid,n
ids={p['municipalityId']for p in places if(p['population']['value']or 0)>50000}
for f in read('city-boundaries.geojson')['features']:assert f['properties']['municipalityId']in ids
for x in access['airports']:assert x['displayCategory']in {'international','domestic'}
for x in access['stations']:assert x['sourceUrl'].startswith('https://')and x['evidence']
for name in ['Buenos Aires','Córdoba','Rosario','La Plata','Mendoza','Mar del Plata','San Miguel de Tucumán','Salta','Ushuaia']:
 matches=[p for p in places if p['name']==name];assert matches,name
 assert any(p['population']['value']is not None for p in matches),name
print('Argentina validation passed',m['coverage'])
for n in ['manifest.json','settlements.json','country.geojson','languages.geojson','city-boundaries.geojson','railways.geojson','access.json','research.md']:
 p=r/n;print(n,p.stat().st_size,hashlib.sha256(p.read_bytes()).hexdigest())
