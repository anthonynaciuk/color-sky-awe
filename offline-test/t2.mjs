import {S,U,phone,state,wait,end,tools} from './lib.mjs';
const {b,c,g}=await phone();const{step,go}=tools(g);
await go();await wait(2000);
S.dir='/tmp/site_bbb';S.slowre=/clouds/;S.delay=13000;const p=go();await wait(11500);await p;await step('clouds take 13 s: at 11.5 s');await wait(9000);await step('9 s later');
S.dir='/tmp/site_ccc';S.slowre=/app.js|grids/;S.delay=60000;const q=go();await wait(11500);await q;await step('grids never comes: at 11.5 s');
S.slowre=null;await c.setOffline(true);await wait(300);await step('signal lost with page open');await c.setOffline(false);await wait(1500);await step('and back');
await end(b);
