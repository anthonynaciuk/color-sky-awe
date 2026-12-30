# local test copy of the site with made-up clouds
import json,re,datetime as dt,numpy as np,os,shutil,sys
from PIL import Image
from scipy.ndimage import gaussian_filter
src='.';dst='/tmp/site';shutil.rmtree(dst,ignore_errors=True);os.makedirs(dst)
os.system(f'cp -r {src}/index.html {src}/*.js {src}/*.css {src}/data {dst}/')
import os as _o
now=(dt.datetime.fromisoformat(_o.environ['NOW']) if 'NOW' in _o.environ else dt.datetime.now(dt.timezone.utc)).replace(minute=0,second=0,microsecond=0);iso=lambda t:t.strftime('%Y-%m-%dT%H:%M:%SZ')
rng=np.random.default_rng(int(sys.argv[1]) if len(sys.argv)>1 else 3)
for d in ('data','data/revelstoke','data/edmonton'):
  s=open(f'{dst}/{d}/grids.js').read();G=json.loads(s[s.index('=')+1:].strip().rstrip(';'));w,h=G['grid']['w'],G['grid']['h'];n=100
  a=gaussian_filter(rng.standard_normal((h+60,w+n)),14);a=(a-a.mean())/a.std()
  fr=[np.clip(48+42*a[30:30+h,k:k+w],0,100) for k in range(n)]
  Image.fromarray(np.vstack(fr).astype(np.uint8)).save(f'{dst}/{d}/clouds.png')
  G.update(frames=[iso(now+dt.timedelta(hours=k)) for k in range(n)],cloudsIssued=iso(now),updated=iso(now));G.pop('clouds',None)
  open(f'{dst}/{d}/grids.js','w').write('window.GRIDS='+json.dumps(G)+';')
rows=[[(now-dt.timedelta(hours=now.hour%3)+dt.timedelta(hours=3*k)).strftime('%Y-%m-%dT%H:%M'),[2,3,4,4.3,5,3][k%6],'p'] for k in range(-8,40)]
open(dst+'/data/kp.js','w').write('window.KP='+json.dumps({'fetched':iso(now),'rows':rows})+';');json.dump({'updated':iso(now)},open(dst+'/data/updated.json','w'))
