import {S,U,phone,state,wait,end} from './lib.mjs';
const {b,c,g}=await phone();S.dir='/tmp/site_bbb';await g.goto(U);await wait(1500);S.mode='off';
const at=new Date(Math.floor(Date.now()/36e5)*36e5+30*36e5);const q=await g.evaluate(()=>{const s=SPOTS.find(s=>/Portage/.test(s.name))||SPOTS[0];return s.lat.toFixed(4)+','+s.lon.toFixed(4)});
const L=U+`?spot=${q}&at=${at.toISOString().slice(0,16)}Z&region=alaska&area=anchorage`;await g.close();
for(const [n,h] of [['pl0',0],['pl29',28],['pl100',110]]){const p=await c.newPage();p.on('pageerror',e=>console.log('ERR',e.message));await p.clock.install({time:Date.now()+h*36e5});await p.goto(L);await wait(1500);console.log(n,(await p.evaluate(()=>document.querySelector('.sheetin').innerText)).replace(/\n/g,' / ').slice(0,200));await p.screenshot({path:n+'.png'});await p.close()}
await end(b);
