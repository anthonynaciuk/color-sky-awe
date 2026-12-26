import {S,U,phone,state,wait,end,tools} from './lib.mjs';
const {b,c,g}=await phone();const{step,go}=tools(g);
await go();await wait(2000);S.log=[];
S.dir='/tmp/site_bbb';await go();await wait(800);await step('new code out');
S.dir='/tmp/site_ccc';await go();await wait(800);await step('only data changed');
S.mode='portal';await go();await wait(300);await step('wifi login page');
S.dir='/tmp/site_aaa';S.mode='hang';await go();await wait(300);await step('one bar, nothing answers');
S.mode='on';S.log=[];await g.evaluate(()=>dispatchEvent(new Event('online')));await wait(1500);await step('signal back 1.5 s');await wait(9000);await step('page left alone 11 s');
await end(b);
