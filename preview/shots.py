import subprocess,sys,time
from playwright.sync_api import sync_playwright
srv=subprocess.Popen([sys.executable,'-m','http.server','8123','-d','/tmp/site'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL);time.sleep(1)
U='http://localhost:8123/index.html?';log=[]
with sync_playwright() as p:
  b=p.chromium.launch(channel='chrome')
  def page(ua):
    c=b.new_context(viewport={'width':390,'height':780},device_scale_factor=2,has_touch=True,is_mobile=True,user_agent=ua,timezone_id='America/Anchorage')
    c.add_init_script("try{localStorage.setItem('aurora.tour.v1','1')}catch(e){}");c.route('**/services.swpc.noaa.gov/**',lambda r:r.abort())
    g=c.new_page();g.set_default_timeout(8000);g.on('pageerror',lambda e:log.append('ERR '+str(e)[:400]));return g
  def go(g,q,h='map'): g.goto('about:blank');g.goto(U+q+'#'+h);g.wait_for_timeout(1800)
  def shot(g,n): g.screenshot(path='preview/%s.png'%n)
  try: exec(open('preview/steps.py').read())
  except Exception as e: log.append('STOP '+str(e)[:900])
  b.close()
srv.terminate();open('preview/log.txt','w').write('\n'.join(map(str,log)))
