import base64,gzip,json, pathlib, re, zipfile, shutil, subprocess, tempfile, os, xml.etree.ElementTree as E
from pathlib import Path
root=Path(__file__).resolve().parent
parts=json.loads((root/'parts.json').read_text())
p=json.loads(gzip.decompress(base64.b64decode(''.join((root/n).read_text() for n in parts))))
out=root/'_site';out.mkdir(exist_ok=True)
for f in ['index.html','parts.json','preview.jpg']:shutil.copy(root/f,out/f)
shutil.copytree(root/'pack',out/'pack',dirs_exist_ok=True)
assets=p['assets']
def expand(s):
 for k,v in assets.items():s=s.replace(k,v)
 return s
def write(n,data,binary=False):
 x=out/n;x.parent.mkdir(parents=True,exist_ok=True)
 if binary:x.write_bytes(data)
 else:x.write_text(data)
for r in p['records']:write(r['path'],expand(r['svg']))
for n,s in p['extra'].items():
 s=expand(s)
 if n.endswith('.png'):write(n,base64.b64decode(s.split(',',1)[1]),True)
 else:write(n,s)
for idx,data in enumerate(re.findall(r'base64,([A-Za-z0-9+/=]+)',p['fontCSS'])):
 write('الخطوط/NotoSansArabic-'+('Regular' if idx==0 else 'Bold')+'.ttf',base64.b64decode(data),True)
jobs=[]
for r in p['records']:
 f=out/r['path'];rwidth=int(E.parse(f).getroot().get('viewBox').split()[2])
 jobs.append((f,out/r['png'],rwidth))
 if r['pdf']:jobs.append((f,out/r['pdf'],None))
def render(j):
 f,d,w=j;d.parent.mkdir(parents=True,exist_ok=True)
 args=['inkscape',str(f),'--export-filename='+str(d)]
 if w:args+=['--export-width='+str(w)]
 # Isolate the profile and renderer. Ubuntu hosted runners have aborted with concurrent Inkscape instances.
 with tempfile.TemporaryDirectory(prefix='inkscape-profile-') as profile:
  env=dict(os.environ,INKSCAPE_PROFILE_DIR=profile,GSETTINGS_BACKEND='memory')
  subprocess.run(args,check=True,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,timeout=180,env=env)
 assert d.stat().st_size>0
for i,j in enumerate(jobs,1):
 try:render(j)
 except subprocess.CalledProcessError as e:
  print(e.stdout.decode(errors='replace'),flush=True);raise
 if i%10==0:print('Rendered',i,'/',len(jobs),flush=True)
assert len(list((out/'القوالب').rglob('*.svg')))==60
assert len(list((out/'المعاينات').glob('*.png')))==60
assert len(list((out/'الطباعة').glob('*.pdf')))==25
assert len(list((out/'الإطارات').glob('frame_*.png')))==21
# A portable offline editor for the downloaded archive (no fetch/file:// restrictions).
page=(out/'index.html').read_text()
start=page.index("let data=[],assets={},fontCSS='';")
end=page.index("const $=",start)
inline='const data='+json.dumps(p['records'],ensure_ascii=False).replace('</','<\\/')+',assets='+json.dumps(p['assets'])+',fontCSS='+json.dumps(p['fontCSS'])+'; const st=document.createElement("style");st.textContent=fontCSS;document.head.append(st);'
page=page[:start]+inline+page[end:]
page=page.replace("$('filter').onchange=cards;", "$('filter').onchange=cards;cards();$('loadStatus').textContent='جاهز للعمل دون إنترنت';$('zipLink').style.display='none';")
page=page.replace("$('pdf').onclick=async e=>{e.preventDefault();const r=await fetch(x.pdf,{method:'HEAD'});if(r.ok){location.href=x.pdf}else{$('status').textContent='ملف PDF قيد التجهيز. حمّل SVG للطباعة أو استخدم الحزمة الكاملة بعد النشر.'}}", "$('pdf').onclick=null")
(out/'الكتالوج.html').write_text(page)
(out/'downloads').mkdir(exist_ok=True)
zpath=out/'downloads'/'الحزمة_الإعلامية_60_المحسنة_V2.zip'
with zipfile.ZipFile(zpath,'w',zipfile.ZIP_DEFLATED,compresslevel=5) as z:
 for f in out.rglob('*'):
  if f.is_file() and 'downloads' not in f.relative_to(out).parts:z.write(f,'الحزمة_الإعلامية_60_V2/'+f.relative_to(out).as_posix())
with zipfile.ZipFile(zpath) as z:assert z.testzip() is None
print('Ready:',len(jobs),'rendered files, archive',zpath.stat().st_size)

# Stage the independent local-browser media restoration tool; do not add it to the catalog ZIP.
restore=out/'restore';restore.mkdir(exist_ok=True)
for name in ['index.html','app.js']:
 shutil.copy(root/'restore'/name, restore/name)
subprocess.run(['node',str(root/'restore'/'check.cjs')],check=True)
