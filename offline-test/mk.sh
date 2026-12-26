# fresh aaa/bbb/ccc
cd offline-test; bash stage.sh aaa >/dev/null; bash stage.sh bbb >/dev/null
python3 - <<'P'
import json,shutil,subprocess,datetime as dt
from PIL import Image
def newer(d,mins,inv):
    p=f'/tmp/site_{d}/data/grids.js';s=open(p).read();G=json.loads(s[s.index('=')+1:].strip().rstrip(';'))
    t=(dt.datetime.now(dt.timezone.utc)-dt.timedelta(minutes=mins)).strftime('%Y-%m-%dT%H:%M:%SZ');G['updated']=t
    open(p,'w').write('window.GRIDS='+json.dumps(G)+';');json.dump({'updated':t},open(f'/tmp/site_{d}/data/updated.json','w'))
    im=Image.open(f'/tmp/site_{d}/data/clouds.png');im.point(lambda v:max(0,min(100,v+inv))).save(f'/tmp/site_{d}/data/clouds.png')
open('/tmp/site_bbb/app.js','a').write('\nwindow.NEWCODE=1;\n')
newer('aaa',50,0);newer('bbb',30,-3)
shutil.rmtree('/tmp/site_ccc',True);shutil.copytree('/tmp/site_bbb','/tmp/site_ccc');newer('ccc',5,-8)
for d in('aaa','bbb','ccc'):subprocess.run(['node','../tools/offline_list.js',f'/tmp/site_{d}'],capture_output=True)
P
