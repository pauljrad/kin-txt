"""Validate source guides and verify public SEO pages. No external dependencies."""
import argparse, json, re, time, urllib.request, urllib.error, xml.etree.ElementTree as ET
from pathlib import Path
from html.parser import HTMLParser
from difflib import SequenceMatcher
from urllib.parse import urljoin, urlparse
ROOT=Path('content/guides')
ORIGIN='https://kin-txt.com'
class Page(HTMLParser):
 def __init__(self):
  super().__init__(); self.meta=[]; self.links=[]; self.h1=0
 def handle_starttag(self,tag,attrs):
  a=dict(attrs)
  if tag=='meta': self.meta.append(a)
  if tag=='link' or tag=='a': self.links.append(a)
  if tag=='h1': self.h1+=1
def fetch(url):
 req=urllib.request.Request(url,headers={'User-Agent':'KiN-TXT SEO verification/1.0'})
 with urllib.request.urlopen(req,timeout=25) as r:
  return r.read().decode('utf-8'),r.headers,r.geturl()
def require(ok,msg):
 if not ok: raise ValueError(msg)
def load():
 guides={p.stem:json.loads(p.read_text()) for p in ROOT.glob('*.json')}
 require(guides,'No guides')
 for slug,g in guides.items():
  require(re.fullmatch(r'[a-z0-9]+(?:-[a-z0-9]+)*',slug),slug+' invalid slug')
  for k in ['title','description','intro','category','date','sections','sources']: require(g.get(k),slug+' missing '+k)
  for link in g.get('related',[]):
   u=urlparse(urljoin(ORIGIN,link['url']))
   require(u.netloc=='kin-txt.com' and u.path.startswith('/blog/') and u.path.split('/')[-1] in guides,slug+' broken related link '+link['url'])
  for source in g['sources']: require(source['url'].startswith('https://'),slug+' invalid source')
  for other,h in guides.items():
   if other>=slug: continue
   require(SequenceMatcher(None,g['title'].lower(),h['title'].lower()).ratio()<.92,slug+' near duplicate title '+other)
   body=lambda x:' '.join([x['intro']]+[p for s in x['sections'] for p in s['paragraphs']]).lower()
   require(SequenceMatcher(None,body(g),body(h),autojunk=True).ratio()<.85,slug+' near duplicate content '+other)
 return guides
def verify_html(path,html,headers=None):
 p=Page();p.feed(html)
 require(p.h1==1,path+' expected one H1')
 require(not any('noindex' in m.get('content','').lower() for m in p.meta if m.get('name','').lower() in ('robots','googlebot')),path+' meta noindex')
 if headers: require('noindex' not in headers.get('X-Robots-Tag','').lower(),path+' header noindex')
 require(any(l.get('rel')=='canonical' and l.get('href')==ORIGIN+path for l in p.links),path+' incorrect canonical')
 if path!='/blog':
  for mode in ('word','page'): require(any('mode='+mode in l.get('href','') for l in p.links),path+' missing reader mode '+mode)
  require(any(l.get('href')=='/pricing' for l in p.links),path+' missing trial link')
def verify(guides,live):
 paths=['/blog']+['/blog/'+s for s in guides]
 for path in paths:
  if live:
   html,h,url=fetch(ORIGIN+path);require(url.rstrip('/')==(ORIGIN+path).rstrip('/'),path+' unexpected redirect');verify_html(path,html,h)
  else: verify_html(path,(Path('dist')/path.lstrip('/')/'index.html').read_text())
 xml=fetch(ORIGIN+'/blog/sitemap.xml')[0] if live else Path('dist/blog/sitemap.xml').read_text()
 locs={e.text for e in ET.fromstring(xml).iter() if e.tag.endswith('}loc')}
 require({ORIGIN+p for p in paths[1:]}==locs,'Sitemap does not match guide catalogue')
 if live:
  robots=fetch(ORIGIN+'/robots.txt')[0]
  require('Sitemap: '+ORIGIN+'/blog/sitemap.xml' in robots,'Missing blog sitemap in robots')
  require(not re.search(r'(?im)^Disallow:\s*/(?:blog/?|)\s*$',robots),'Robots blocks public guides')
 print('PASS:',len(guides),'guides;', 'live' if live else 'build','canonical, index eligibility, reader links and sitemap verified')
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--live',action='store_true');p.add_argument('--build',action='store_true');p.add_argument('--attempts',type=int,default=1);a=p.parse_args()
 g=load();print('PASS: source validation',len(g),'guides')
 if a.live or a.build:
  for i in range(a.attempts):
   try: verify(g,a.live);break
   except Exception as e:
    print('Attempt',i+1,'failed:',repr(e),flush=True)
    if i+1==a.attempts: raise
    time.sleep(60)
