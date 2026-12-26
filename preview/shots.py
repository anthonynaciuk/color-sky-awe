import subprocess,sys,time,json,re
from playwright.sync_api import sync_playwright
srv=subprocess.Popen([sys.executable,'-m','http.server','8123','-d','/tmp/site'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL);time.sleep(1)
U='http://localhost:8123/index.html?';log=[]
SHARE="window.__sent=[];navigator.share=async d=>{window.__sent.push(d);if(window.__fail)throw Object.assign(new Error('x'),{name:window.__fail})};"
with sync_playwright() as p:
  b=p.chromium.launch(channel='chrome')
  def ctx(tour=True,share=True,w=390,h=780,**k):
    c=b.new_context(viewport={'width':w,'height':h},device_scale_factor=2,has_touch=True,is_mobile=True,**k)
    if tour:c.add_init_script("try{localStorage.setItem('aurora.tour.v1','1')}catch(e){}")
    if share:c.add_init_script(SHARE)
    c.route('**/services.swpc.noaa.gov/**',lambda r:r.abort())
    g=c.new_page();g.on('pageerror',lambda e:log.append('ERR '+str(e)[:400]));g.on('console',lambda m:log.append(m.type+' '+m.text[:200]) if m.type=='error' and 'ERR_FAILED' not in m.text else None)
    return g
  def go(g,q,h='',wait=2200):
    g.goto('about:blank');g.goto(q if q.startswith('http') else U+q+h);g.wait_for_timeout(wait)
  def shot(g,n):g.screenshot(path='preview/%s.png'%n)
  def say(k,v):log.append('%s: %s'%(k,json.dumps(v,ensure_ascii=False)))
  try:exec(open('preview/steps.py').read())
  except Exception as e:
    import traceback;log.append('FAIL '+traceback.format_exc()[-900:])
  b.close()
srv.terminate();open('preview/log.txt','w').write('\n'.join(map(str,log)))
