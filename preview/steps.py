def tap(name):
  p=g.evaluate("""n=>{const c=document.getElementById('map').getBoundingClientRect();return window.__tp?null:[c.x,c.y,c.width,c.height]}""",name);return p
go('kp=4&area=anchorage')
b=g.evaluate("()=>{const c=document.getElementById('map').getBoundingClientRect();return [c.x,c.y,c.width,c.height]}")
# tap the word Anchorage, found on the first pictures at about (139,460) of 390 wide
g.touchscreen.tap(139,461);g.wait_for_timeout(1200);shot('01town')
g.touchscreen.tap(125,342);g.wait_for_timeout(900);shot('02willow')
g.click('#strip .go');g.wait_for_timeout(500);shot('03sheet')
go('kp=4&here=62.323,-150.113','spots');g.click('[data-order=near]');g.wait_for_timeout(1200);shot('04near')
go('sim=cloudy&kp=5&here=61.217,-149.89');g.click('#locate');g.wait_for_timeout(1200);shot('05cloudy')
go('kp=3&area=fairbanks');shot('06fbx')
go('sim=clear&kp=6&area=valdez');shot('07valdez')
go('','space');shot('08space')
c2=b_=None
g.evaluate("localStorage.removeItem('aurora.tour.v1')")
go('kp=4');g.click('#help');g.wait_for_timeout(300)
for i in range(7): g.click('#tour .next');g.wait_for_timeout(250)
shot('09tour');g.click('#tour .next');g.wait_for_timeout(300);shot('10tour2')
