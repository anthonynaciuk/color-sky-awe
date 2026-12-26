A='Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Mobile Safari/537.36'
I='Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1'
g=page(A)
go(g,'kp=5&sim=clear','spots');g.click('[data-order=saved]');g.wait_for_timeout(200);shot(g,'01empty')
g.click('[data-order=best]');names=[]
for k in (0,2,3):
  g.locator('#spotlist .card').nth(k).click();g.wait_for_timeout(200);names.append(g.inner_text('#sheetbody h2'));
  if k==0: shot(g,'02sheet-unsaved')
  g.click('[data-save]');g.wait_for_timeout(200)
  if k==0:
    shot(g,'03sheet-saved');g.click('[data-spot-alert=good]');g.wait_for_timeout(200);shot(g,'04alert-on');log.append(g.get_attribute('[data-heard]','href'));g.click('[data-spot-alert=exceptional]');g.wait_for_timeout(150);log.append('no remove note yet: '+str(g.locator('.warn').count()));g.click('[data-spot-alert=good]');g.evaluate("document.querySelector('[data-heard]').removeAttribute('href');document.querySelector('[data-heard]').click()");g.wait_for_timeout(1100);shot(g,'04b-heard')
    g.click('[data-spot-alert=exceptional]');g.wait_for_timeout(200);shot(g,'05alert-change');g.click('[data-spot-alert=good]')
  g.click('#sheetclose')
log.append(names);g.click('[data-order=saved]');g.wait_for_timeout(300);shot(g,'06saved-list')
log.append(g.evaluate("localStorage.getItem('aurora.saved.v1')"))
g.click('[data-tab=map]');g.wait_for_timeout(900);shot(g,'07map')
g.click('[data-tab=alerts]');g.wait_for_timeout(200);shot(g,'08alerts-area');g.click('[data-al-side=spots]');g.wait_for_timeout(200);shot(g,'09alerts-spots')
g.click('[data-open-saved="0"]');g.wait_for_timeout(300);log.append('open from alerts tab: '+g.inner_text('#sheetbody h2'));g.click('#sheetclose')
# spots computed again: shifted a little with new ids, and one gone
g.evaluate("""()=>{const j=JSON.parse(localStorage['aurora.saved.v1']);j.spots[0].lat+=0.008;j.spots[0].id='old1';j.spots[1].lat+=0.05;j.spots[1].lon+=0.12;j.spots[1].id='a3';j.spots.push({region:'edmonton',id:'zz',name:'15 km N of Stony Plain',road:'Muir Lake',kind:'Lot',lat:53.62815,lon:-113.95645,dark:.6,view:.5});localStorage['aurora.saved.v1']=JSON.stringify(j)}""")
go(g,'kp=5&sim=clear&saved','spots');shot(g,'10moved');log.append(g.evaluate("JSON.stringify(Saved.list().map(s=>[s.id,s.name,s.lat,!!s.gone]))"))
g.locator('#spotlist .card').last.click();g.wait_for_timeout(300);shot(g,'11one');g.click('#sheetclose')
g.click('[data-goregion=edmonton]');g.wait_for_timeout(2500);shot(g,'12edmonton');log.append(g.url)
i=page(I);go(i,'kp=6&sim=clear&near=portage','spots');shot(i,'13iphone-from-alert');i.locator('#spotlist .card').first.click();i.click('[data-save]');i.click('[data-spot-alert=good]');i.wait_for_timeout(200);shot(i,'14iphone-alert')
i.click('[data-save]');i.wait_for_timeout(200);shot(i,'15iphone-unsaved')
go(i,'kp=6&sim=clear','spots');i.locator('#spotlist .card').nth(1).click();i.wait_for_timeout(300);i.evaluate("document.querySelector('.acts')?.scrollIntoView({block:'end'})");shot(i,'17with-plan');log.append('plan buttons '+str(i.locator('.acts .btn').count()))
T=page(A);go(T,'kp=5&sim=clear');T.evaluate("localStorage.removeItem('aurora.tour.v1')")
# broken storage
b2=page(A);b2.add_init_script("Storage.prototype.setItem=()=>{throw new Error('full')}");go(b2,'kp=5&sim=clear','spots');b2.locator('#spotlist .card').first.click();b2.click('[data-save]');b2.wait_for_timeout(200);shot(b2,'16nostorage')
t=page(A);t.add_init_script("try{localStorage.setItem('aurora.saved.v1','{\"spots\":[null,{\"x\":1}],\"on\":5}')}catch(e){}");go(t,'kp=5&sim=clear','spots');log.append('junk ok '+str(t.locator('#spotlist .card').count()))
