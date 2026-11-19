from pathlib import Path
import json,math,hashlib,shutil,sys
import numpy as np
from scipy.spatial import cKDTree
r=Path(__file__).resolve().parents[1]
required=['manifest.json','settlements.json','country.geojson','languages.geojson','city-boundaries.geojson','railways.geojson','access.json']
def load(p):return json.loads(p.read_text())
def sphere(lat,lon):
 lat,lon=np.radians(lat),np.radians(lon);return np.stack([np.cos(lat)*np.cos(lon),np.cos(lat)*np.sin(lon),np.sin(lat)],axis=-1)
def nearest(places,points):
 if not points:return np.full(len(places),-1,dtype=int),[None]*len(places)
 tree=cKDTree(sphere(np.array([p['lat'] for p in points]),np.array([p['lon'] for p in points])));chord,idx=tree.query(sphere(np.array([p['lat'] for p in places]),np.array([p['lon'] for p in places])))
 return idx,[round(float(n),4) for n in 2*6371.0088*np.arcsin(np.clip(chord/2,0,1))]
summary=load(r/'data-validation.json') if (r/'data-validation.json').exists() else {}
for slug,code in [('argentina','AR'),('belgium','BE'),('south-africa','ZA')]:
 if len(sys.argv)>1 and slug not in sys.argv[1:]:continue
 src=r/'data'/slug
 for name in required:assert (src/name).is_file(),str(src/name)
 manifest=load(src/'manifest.json');assert manifest['code']==code
 places=load(src/'settlements.json')['places'];access=load(src/'access.json');assert len(places)>1000
 assert len({p['id'] for p in places})==len(places),slug+' duplicateIDs'
 for p in places:
  assert p['name'].strip() and -85<=p['lat']<=85 and -180<=p['lon']<=180,(slug,p['id'])
  value=p['population']['value'];assert value is None or isinstance(value,(int,float)) and value>=0,(slug,p['id'])
  assert value is None or p['population'].get('source'),(slug,p['id'],'unsourcedpopulation')
  assert p['language'].get('code','unknown') in manifest['languageGroups'],(slug,p['id'],'unknownlanguagekey')
  assert p.get('sources'),(slug,p['id'],'noprovenance')
 for a in access['airports']:assert a['displayCategory'] in ['international','domestic'] and a.get('sourceUrl'),a
 for s in access['stations']:assert s.get('sourceUrl') and s.get('evidence'),s
 rails=load(src/'railways.geojson');boundaries=load(src/'city-boundaries.geojson');assert rails['features'] and boundaries['features']
 ri,rk=nearest(places,access['stations']);indices={t:[i for i,a in enumerate(access['airports']) if a['displayCategory']==t] for t in ['international','domestic']}
 ai,ak=nearest(places,[access['airports'][i] for i in indices['international']]);di,dk=nearest(places,[access['airports'][i] for i in indices['domestic']])
 access['places']={p['id']:[int(ri[i]),rk[i],indices['international'][ai[i]] if ai[i]>=0 else -1,ak[i],indices['domestic'][di[i]] if di[i]>=0 else -1,dk[i]] for i,p in enumerate(places)}
 access.update(airThresholdKm=50,railThresholdKm=2,distanceMethod='Great-circle distance from named-place points; Earth mean radius6371.0088km; separate nearest passenger station/international airport/domestic airport.')
 dest=r/'update/public/maps'/slug/'data';dest.mkdir(parents=True,exist_ok=True)
 for name in required:(dest/name).write_text(json.dumps(access if name=='access.json' else load(src/name),ensure_ascii=False,separators=(',',':'))+'\n')
 if (src/'research.md').exists():shutil.copy2(src/'research.md',dest/'sources-and-coverage.md')
 known=[p for p in places if p['population']['value'] is not None];large=[p for p in known if p['population']['value']>100000]
 summary[slug]={'settlements':len(places),'populationKnown':len(known),'initialCities':len(large),'outlines':len(boundaries['features']),'railwayFeatures':len(rails['features']),'passengerStops':len(access['stations']),'airports':len(access['airports']),'internationalAirports':len(indices['international']),'domesticAirports':len(indices['domestic']),'sourceChecks':manifest.get('coverage',{}),'files':{name:{'bytes':(dest/name).stat().st_size,'sha256':hashlib.sha256((dest/name).read_bytes()).hexdigest()} for name in required}}
(r/'data-validation.json').write_text(json.dumps(summary,indent=2));print(json.dumps({k:{x:y for x,y in v.items() if x not in ['files','sourceChecks']} for k,v in summary.items()},indent=2))
