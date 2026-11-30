"""Capture the actual development reader, never a recreated UI."""
import argparse,json,subprocess,tempfile,hashlib,re
from pathlib import Path
from playwright.sync_api import sync_playwright
p=argparse.ArgumentParser()
p.add_argument('campaign');p.add_argument('--out',required=True);p.add_argument('--url',default='http://localhost:8080/studio-capture.html')
a=p.parse_args(); c=json.loads(Path(a.campaign).read_text()); out=Path(a.out);out.mkdir(parents=True,exist_ok=True)
word=c['word_text'].strip(); page=c['page_text'].strip()
for t in (word,page):
 if not re.match(r'^[A-Z]',t) or not re.search(r'[.!?]$',t): raise ValueError('Complete sentences required')
if word==page: raise ValueError('Page must continue, not repeat Word')
manifest={'topic':c['topic'],'captures':{}}
with sync_playwright() as pw:
 browser=pw.chromium.launch(headless=True)
 for mode,content in [('word',word),('page',page)]:
  context=browser.new_context(viewport={'width':470,'height':480},device_scale_factor=2)
  tab=context.new_page(); tab.add_init_script("sessionStorage.setItem('studio-capture', "+json.dumps(json.dumps({'mode':mode,'text':content}))+")")
  tab.clock.install()
  tab.clock.pause_at(tab.evaluate('Date.now()')+100)
  tab.goto(a.url); tab.locator('[data-studio-index]').wait_for()
  tab.evaluate("document.fonts.ready")
  root=tab.locator('[data-studio-index]')
  if root.get_attribute('data-studio-index')!='0': raise RuntimeError('Capture missed sentence start')
  frames=0; seen=set(); last=-1
  target=out/(mode+'.mp4')
  with tempfile.TemporaryDirectory() as td:
   for n in range(600):
    idx=int(root.get_attribute('data-studio-index'))
    if idx<last or idx>last+1: raise RuntimeError('Skipped or reversed word')
    if mode=='page':
     check=tab.evaluate("""() => {const w=[...document.querySelectorAll('[data-reader-word]')]; const v=document.querySelector('.page-reader-viewport').getBoundingClientRect(); return {text:w.map(x=>x.textContent).join(' '),fits:w.every(x=>{const r=x.getBoundingClientRect();return r.top>=v.top-1&&r.bottom<=v.bottom+1&&r.left>=v.left-1&&r.right<=v.right+1})}}""")
     if check['text']!=' '.join(content.split()) or not check['fits']: raise RuntimeError('Page content mismatch or clipping')
    if root.get_attribute('data-studio-playing')!='true': break
    seen.add(idx);last=idx
    tab.screenshot(path=str(Path(td)/f'{n:05d}.png'));frames+=1
    tab.clock.run_for(1000/30)
   if len(seen)!=len(content.split()) or frames==0: raise RuntimeError('Incomplete sentence playback')
   subprocess.run(['ffmpeg','-v','error','-y','-framerate','30','-i',td+'/%05d.png','-c:v','libx264','-crf','16','-pix_fmt','yuv420p',str(target)],check=True)
  manifest['captures'][mode]={'text':content,'frames':frames,'indices':sorted(seen),'sha256':hashlib.sha256(target.read_bytes()).hexdigest()}
  context.close()
 browser.close()
(out/'capture-manifest.json').write_text(json.dumps(manifest,indent=2))
