import {S,U,phone,state,wait,end} from './lib.mjs';
const H=+process.env.HRS;const {b,c,g}=await phone();S.dir='/tmp/site_bbb';
await g.goto(U+(process.env.Q||''));await wait(1800);S.mode='off';await g.close();
const p=await c.newPage();const err=[];p.on('pageerror',e=>err.push(e.message));await p.clock.install({time:Date.now()+H*36e5});
await p.goto(U+(process.env.Q||'')+'#map');await wait(1500);const s=await state(p);console.log(H,'h',JSON.stringify(s.strip),s.fresh,'|',s.verdict,'| nights',await p.evaluate(()=>[...document.querySelectorAll('#ticks button')].map(x=>x.innerText).join(',')),err);
await p.screenshot({path:`age${H}.png`});await p.click('nav [data-tab=spots]');await wait(400);await p.screenshot({path:`age${H}s.png`});
await p.click('#spotlist .card:nth-child(2)');await wait(400);await p.screenshot({path:`age${H}d.png`});
await end(b);
