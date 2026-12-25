import subprocess,sys,time,json
from playwright.sync_api import sync_playwright
srv=subprocess.Popen([sys.executable,'-m','http.server','8123','-d','/tmp/site'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL);time.sleep(1)
U='http://localhost:8123/index.html?';log=[]
with sync_playwright() as p:
  b=p.chromium.launch(channel='chrome')
  c=b.new_context(viewport={'width':390,'height':780},device_scale_factor=2,has_touch=True,is_mobile=True)
  c.add_init_script("try{localStorage.setItem('aurora.tour.v1','1')}catch(e){}")
  c.route('**/services.swpc.noaa.gov/**',lambda r:r.abort())
  g=c.new_page();g.on('pageerror',lambda e:log.append('ERR '+str(e)[:400]));g.on('console',lambda m:log.append(m.type+' '+m.text[:200]) if m.type=='error' and 'ERR_FAILED' not in m.text else None)
  def go(q,h='map'):
    g.goto('about:blank');g.goto(U+q+'#'+h);g.wait_for_timeout(1800)
  def shot(n,full=False):g.screenshot(path='preview/%s.png'%n,full_page=full)
  exec(open('preview/steps.py').read())
  b.close()
srv.terminate();open('preview/log.txt','w').write('\n'.join(map(str,log)))
