from pathlib import Path
import json,re,math,base64,io
from PIL import Image,ImageEnhance
r=Path(__file__).resolve().parents[1];u=r/'update/public/maps/world';source=r.parent/'chatbot_connect/work/LocaliTea-ryan-incolor'
world=json.loads((source/'src/lib/world-map/world-data.json').read_text());index=json.loads((source/'src/lib/world-map/country-index.json').read_text());art=json.loads((source/'public/maps/flag-artwork.json').read_text())
available={'BR':'brazil','MN':'mongolia','CH':'switzerland','AR':'argentina','BE':'belgium','ZA':'south-africa'}
(u/'flags').mkdir(exist_ok=True)
def anchor(c):
 polygons=[[(float(x),float(y)) for x,y in re.findall(r'[ML](-?[\d.]+),(-?[\d.]+)',part)] for part in c['path'].split('Z')];best=None;largest=0
 for pts in polygons:
  if len(pts)<3:continue
  area=x=y=0
  for i,a in enumerate(pts):
   b=pts[(i+1)%len(pts)];v=a[0]*b[1]-b[0]*a[1];area+=v;x+=(a[0]+b[0])*v;y+=(a[1]+b[1])*v
  if abs(area)>largest:
   largest=abs(area);best={'x':x/(3*area),'y':y/(3*area),'bounds':[min(p[0] for p in pts),min(p[1] for p in pts),max(p[0] for p in pts),max(p[1] for p in pts)]}
 return best or {'x':sum(c['bounds'][::2])/2,'y':sum(c['bounds'][1::2])/2,'bounds':c['bounds']}
for c in world:
 c['available']=c['id'] in available;c['slug']=available.get(c['id']);c['anchor']=anchor(c);flag=art['flags'].get((c.get('flagId') or '').upper());c['flag']=bool(flag)
 if flag:
  im=Image.open(io.BytesIO(base64.b64decode(flag))).convert('RGB').resize((128,96),Image.Resampling.LANCZOS);im=ImageEnhance.Color(im).enhance(.8 if c['available'] else .13);im=Image.blend(im,Image.new('RGB',im.size,'#fafbf7' if c['available'] else '#e9ece7'),.48 if c['available'] else .6);im.save(u/'flags'/f'{c["id"]}.webp','WEBP',quality=85)
placed=[]
for c in sorted(world,key=lambda c:(not c['available'],-((c['anchor']['bounds'][2]-c['anchor']['bounds'][0])*(c['anchor']['bounds'][3]-c['anchor']['bounds'][1])))):
 a=c['anchor'];font=11 if c['available'] else 9;width=len(c['name'])*font*.52+7;height=font+4;candidates=[(a['x'],a['y'])]+[(a['x']+math.cos(i/24*math.tau)*radius,a['y']+math.sin(i/24*math.tau)*radius*.7) for radius in range(8,241,8) for i in range(24)]
 x,y=next(((x,y) for x,y in candidates if width/2+4<x<1596-width/2 and height<y<750 and not any(abs(q[0]-x)<(q[2]+width)/2 and abs(q[1]-y)<(q[3]+height)/2 for q in placed)),candidates[0]);placed.append((x,y,width,height));c['label']={'x':round(x,2),'y':round(y,2)};c['anchor']={'x':round(a['x'],2),'y':round(a['y'],2),'bounds':[round(n,3) for n in a['bounds']]}
(u/'world.json').write_text(json.dumps({'countries':world,'searchIndex':index,'available':available,'sources':[{'label':'Natural Earth5.1.2','url':'https://github.com/nvkelso/natural-earth-vector/tree/v5.1.2/geojson','license':'Public domain'},{'label':'flag-icons7.3.2','url':'https://github.com/lipis/flag-icons/tree/v7.3.2/flags/4x3','license':'MIT'}]},ensure_ascii=False,separators=(',',':')))
print(len(world),'world entities;',sum(c['flag'] for c in world),'flags;',len(available),'available countries')
