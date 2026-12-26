import {S,U,phone,state,wait,end} from './lib.mjs';
const {b,c,g}=await phone();S.dir='/tmp/site_bbb';await g.goto(U);await wait(1500);
console.log(await g.evaluate(async()=>{const n=GRIDS.grid.w*GRIDS.grid.h,t0=Math.floor(Date.now()/36e5)*36e5;
 const im=new Image();im.src='data/clouds.png?v=q';await im.decode();const cv=document.createElement('canvas');cv.width=im.width;cv.height=im.height;const x=cv.getContext('2d');x.drawImage(im,0,0);const px=x.getImageData(0,0,cv.width,cv.height).data;
 const frames=[...Array(90)].map((_,k)=>({t:t0+k*36e5,a:Uint8Array.from({length:n},(_,i)=>px[(k*n+i)*4]>>1)}));const t=performance.now();await Offline.keepClouds({frames,issued:Date.now()},Date.now());
 Offline.keepKp(new Date().toISOString(),[...Array(40)].map((_,k)=>({t:t0-6*36e5+k*3*36e5,kp:7,type:'p'})));
 const r=await (await caches.open('aurora-clouds-v1')).match('clouds-alaska');const back=await Offline.clouds(0);return [Math.round(performance.now()-t)+' ms',(await r.arrayBuffer()).byteLength,back.frames.every((f,k)=>f.a.every((v,i)=>v===frames[k].a[i]))]}));
S.mode='off';await g.goto('about:blank');await g.goto(U+'#map');await wait(1500);const s=await state(g);console.log(s.strip,s.fresh,s.verdict,await g.evaluate(()=>document.getElementById('kpchip').innerText+' | '+document.getElementById('kpsrc').innerText),S.err);
await end(b);
