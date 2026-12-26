import {S,U,phone,state,wait,end} from './lib.mjs';
S.dir='/tmp/site_aaa';const V=process.env.V;const {b,c,g}=await phone();
const say=async n=>console.log(V,n,await g.evaluate(()=>[document.documentElement.dataset.build||'none',document.documentElement.dataset.saved||'-',document.getElementById('offage')?.innerText.replace(/\n/g,' ')||'']).catch(e=>e.message.slice(0,60)));
await g.goto(U+'#map');await wait(2500);await say('first');
if(V==='reloadhang'){S.mode='hang';await g.reload({timeout:12000}).catch(e=>console.log('  failed',e.message.slice(0,50)));await wait(800);await say('reload, one bar')}
if(V==='reloadoff'){S.mode='off';await g.reload({timeout:12000}).catch(e=>console.log('  failed',e.message.slice(0,50)));await wait(800);await say('reload, no signal')}
if(V==='newcode'){S.dir='/tmp/site_bbb';await g.reload();await wait(800);await say('reload, new code '+await g.evaluate(()=>window.NEWCODE));S.dir='/tmp/site_ccc';await g.goto('about:blank');await g.goto(U+'#map');await wait(800);await say('then a plain open');S.mode='hang';await g.goto('about:blank');await g.goto(U+'#map',{timeout:12000}).catch(e=>console.log('  failed',e.message.slice(0,50)));await wait(800);await say('then one bar')}
if(V==='back'){S.mode='hang';await g.goto('about:blank');await g.goBack({timeout:12000}).catch(e=>console.log('  failed',e.message.slice(0,50)));await wait(800);await say('back button, one bar')}
if(V==='share'){S.mode='hang';await g.goto(U+'?spot=62.4909,-150.2749&at=2026-12-27T08:00Z&region=alaska&area=anchorage',{timeout:12000}).catch(e=>console.log('  failed',e.message.slice(0,50)));await wait(800);await say('plan link in same tab, one bar')}
if(V==='alttab'){S.mode='hang';const q=await c.newPage();await q.goto(U,{timeout:12000}).catch(e=>console.log('  failed',e.message.slice(0,50)));await wait(800);console.log(V,await q.evaluate(()=>[document.documentElement.dataset.build,document.documentElement.dataset.saved,document.getElementById('offage')?.innerText]))}
await end(b);
