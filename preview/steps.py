sheet=lambda g:g.inner_text('#sheetbody')
def share(q,h,i,pick=None):   # open the i-th spot of the list, pick an hour, share; returns the message and the link
  g=ctx();go(g,q,h);g.locator('#spotlist .card').nth(i).click();g.wait_for_timeout(1500)
  if pick is not None:g.locator('#sheetbody .bar').nth(pick).click();g.wait_for_timeout(400)
  return g
g=share('kp=5&sim=clear&area=anchorage','#spots',0,6);shot(g,'01-sender');g.click('[data-share]');g.wait_for_timeout(300)
d=g.evaluate('window.__sent[0]');say('message',d);url=d['url']
r=ctx(tour=False);go(r,url+'&kp=5&sim=clear');shot(r,'02-friend');say('friend sees',sheet(r));say('tour hidden',r.query_selector('#tour') is None)
r.click('[data-plan=close]');r.wait_for_timeout(500);shot(r,'03-map-behind');say('sheet closed',r.is_hidden('#sheet'));say('hour',r.inner_text('#hourlabel'))
r=ctx();go(r,url+'&kp=4&cloud=70&here=61.58,-149.44');r.click('[data-plan=me]');r.wait_for_timeout(1500);shot(r,'04-from-me');say('from me',sheet(r))
r=ctx();go(r,url+'&kp=4');shot(r,'05-real-clouds');say('real clouds',sheet(r))
r=ctx();go(r,url+'&here=40,-100');r.click('[data-plan=me]');r.wait_for_timeout(1500);say('off map',sheet(r)[-160:])
# narrow and short phone
r=ctx(w=320,h=568);go(r,url+'&kp=6&sim=clear');shot(r,'06-small');say('overflow',r.evaluate('document.querySelector(".sheetin").scrollWidth-document.querySelector(".sheetin").clientWidth'))
# another area, a later night, other regions
for n,(q,h,i,k) in {'fairbanks':('kp=3&sim=clear&area=fairbanks','#spots',2,8),'valdez':('kp=4&area=valdez','#spots',1,5),'revelstoke':('kp=5&sim=clear&region=revelstoke','#spots',1,6),'edmonton':('kp=4&sim=clear&region=edmonton','#spots',0,7)}.items():
  g=share(q,h,i)
  if n=='valdez':
    g.click('#sheetclose');g.locator('#spotnights button').nth(1).click();g.wait_for_timeout(300);g.locator('#spotlist .card').nth(i).click();g.wait_for_timeout(900)
  g.locator('#sheetbody .bar').nth(k).click();g.wait_for_timeout(300);g.click('[data-share]');g.wait_for_timeout(200);d=g.evaluate('window.__sent[0]');say(n+' message',d)
  r=ctx();go(r,d['url']+'&'+('sim=clear&' if 'sim' in q else '')+q.split('&')[0]);shot(r,'10-'+n);say(n+' sees',sheet(r))
# bad and old links
now=int(time.time()*1000);iso=lambda ms:time.strftime('%Y-%m-%dT%H:00Z',time.gmtime(ms/1000));base=re.sub(r'&at=[^&]*','',url)
for n,l in {'over':base+'&at='+iso(now-30*3600e3),'far':base+'&at='+iso(now+20*86400e3),'gone':re.sub(r'spot=[^&]*','spot=61.0000,-149.0000',url),'junk':U+'spot=abc&at=zzz','script':U+'spot=<img src=x onerror=alert(1)>&at='+iso(now)}.items():
  r=ctx();go(r,l);say(n,[r.is_visible('#sheet'),sheet(r)])
  if n=='over':shot(r,'11-over')
# plan hour just gone, and leaving late, with the clock moved
from datetime import datetime,timezone
at=re.search(r'at=([^&]*)',url).group(1);T0=datetime.strptime(at,'%Y-%m-%dT%H:%MZ').replace(tzinfo=timezone.utc).timestamp()
for n,dt in {'late':-20*60,'gone by':2.2*3600}.items():
  r=ctx();r.clock.install(time=T0+dt);r.goto(url+'&kp=5&sim=clear');r.wait_for_timeout(300);r.clock.run_for(3000);r.wait_for_timeout(2500);shot(r,'12-'+n.replace(' ','-'));say(n,sheet(r))
# no share menu: copied; cancelled share: nothing
g=ctx(share=False,permissions=['clipboard-read','clipboard-write']);go(g,'kp=5&sim=clear','#spots');g.locator('#spotlist .card').nth(0).click();g.wait_for_timeout(1200);g.evaluate('delete Navigator.prototype.share');g.click('[data-share]');g.wait_for_timeout(300);say('button',g.inner_text('[data-share]'));say('clipboard',g.evaluate('navigator.clipboard.readText()'))
g=share('kp=5&sim=clear','#spots',0);g.evaluate("window.__fail='AbortError'");g.click('[data-share]');g.wait_for_timeout(200);say('cancelled',g.inner_text('[data-share]'))
g=ctx();go(g,'kp=5');shot(g,'13-app-as-before')
