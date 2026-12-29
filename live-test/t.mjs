import * as pw from 'playwright';const br=process.env.BR,b=br==='webkit'?await pw.webkit.launch():await pw.chromium.launch({channel:'chrome'});
const m=()=>[...document.querySelectorAll('#ticks button')].map(x=>{const r=document.createRange();r.selectNodeContents(x);const t=r.getBoundingClientRect(),q=x.getBoundingClientRect();return{t:x.textContent,box:[+q.left.toFixed(1),+q.right.toFixed(1)],text:[+t.left.toFixed(1),+t.right.toFixed(1)]}}).slice(0,3);
for(const w of [384,360]){const c=await b.newContext({viewport:{width:w,height:684},deviceScaleFactor:3,isMobile:true,hasTouch:true});await c.addInitScript("try{localStorage.setItem('aurora.tour.v1','1')}catch(e){}");const g=await c.newPage();await g.clock.setFixedTime(new Date('2026-12-29T14:43:00Z'));await g.goto('https://anthonynaciuk.github.io/color-sky-awe/#map');await g.waitForSelector('#top3 .card',{state:'attached'});
for(const s of [500,6000]){await g.waitForTimeout(s);console.log('M',w,s,await g.textContent('#fresh'),JSON.stringify(await g.evaluate(m)))}
if(w===384)console.log('SHOT '+(await (await g.$('.slider')).screenshot({type:'jpeg',quality:60})).toString('base64'))}
process.exit(0)
