from pathlib import Path
import json,zipfile,hashlib
r=Path(__file__).resolve().parents[1];dest=r/'LocaliTea-country-expansion.zip'
files={str(p.relative_to(r/'update')):p for p in (r/'update').rglob('*') if p.is_file()}
for p in (r/'scripts').glob('*.py'):files['map-data-build/scripts/'+p.name]=p
for name in ['CONTRACT.md','data-validation.json']:
 p=r/name
 if p.exists():files['map-data-build/'+name]=p
with zipfile.ZipFile(dest,'w',zipfile.ZIP_DEFLATED,compresslevel=7) as z:
 for name,p in sorted(files.items()):z.write(p,name)
with zipfile.ZipFile(dest) as z:
 assert z.testzip() is None
 for n in z.namelist():assert z.read(n)==files[n].read_bytes(),n
v={'bytes':dest.stat().st_size,'sha256':hashlib.sha256(dest.read_bytes()).hexdigest(),'files':len(files)};(r/'package-validation.json').write_text(json.dumps(v,indent=2));print(v)
