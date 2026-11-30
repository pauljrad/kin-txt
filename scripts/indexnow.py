import json, subprocess, urllib.request, urllib.error, time, sys
from pathlib import Path
origin='https://kin-txt.com'
key='9d7c6b1a4f824e39a5c028d3b6e17f42'
before=sys.argv[1] if len(sys.argv)>1 else ''
if before and set(before)!={'0'}:
 files=subprocess.check_output(['git','diff','--name-only',before,'HEAD'],text=True).splitlines()
else:
 files=[str(p) for p in Path('content/guides').glob('*.json')]
urls=sorted({origin+'/blog/'+Path(f).stem for f in files if f.startswith('content/guides/') and f.endswith('.json')})
if not urls:
 print('No changed guides; no IndexNow submission needed');sys.exit(0)
urls.append(origin+'/blog')
for attempt in range(4):
 try:
  with urllib.request.urlopen(origin+'/'+key+'.txt',timeout=20) as r:
   if r.read().decode().strip()!=key: raise ValueError('Live ownership key not deployed')
  req=urllib.request.Request('https://api.indexnow.org/indexnow',data=json.dumps({'host':'kin-txt.com','key':key,'keyLocation':origin+'/'+key+'.txt','urlList':urls}).encode(),headers={'Content-Type':'application/json; charset=utf-8'},method='POST')
  with urllib.request.urlopen(req,timeout=30) as r:
   print('IndexNow response',r.status,'URLs',urls)
   if r.status not in (200,202): raise ValueError('Unexpected response')
  break
 except Exception as e:
  print('IndexNow attempt',attempt+1,repr(e),flush=True)
  if attempt==3: raise
  time.sleep(60)
