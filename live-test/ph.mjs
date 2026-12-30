import {serve,errs,SZ} from './lib.mjs'; import * as PW from 'playwright'; const launch=()=>PW.webkit.launch(); import fs from 'fs';
const port=+(process.env.P||8401),z=process.env.Z||'tony',s=await serve('/tmp/site',port),b=await launch();let bad=0;const ok=(n,v)=>{if(!v)bad++;console.log(v?'ok  ':'FAIL',n)};
const D=process.env.OUT||'/tmp/pw/out',PH=process.env.PH||'/tmp/ph';fs.mkdirSync(D,{recursive:true});
const c=await b.newContext({...SZ[z],hasTouch:true,isMobile:true,serviceWorkers:'block',acceptDownloads:true});
await c.addInitScript(`try{localStorage.setItem('aurora.tour.v1','1')}catch(e){};window.__s=[];Object.defineProperty(navigator,'canShare',{value:d=>!!d.files,configurable:true});Object.defineProperty(navigator,'share',{value:async d=>{const f=d.files[0];window.__s.push({n:f.name,t:f.type,k:Object.keys(d).join(),b:[...new Uint8Array(await f.arrayBuffer())]})},configurable:true});`);
const g=await c.newPage();g.on('pageerror',e=>errs.push(e.message));const sent=[];g.on('request',r=>{if(r.method()!=='GET')sent.push(r.url())});
await g.route(/swpc\.noaa\.gov/,r=>r.abort());await g.goto(`http://localhost:${port}/?sim=clear#map`);await g.waitForSelector('#top3 .card',{timeout:20000});await g.waitForTimeout(300);
await g.screenshot({path:`${D}/${z}-1map.png`});
const fit=()=>g.evaluate(()=>{const e=document.querySelector('.sheetin');return [e.scrollHeight-e.clientHeight,document.documentElement.scrollWidth-innerWidth,...[...e.querySelectorAll('input[type=date],select,button')].map(x=>x.scrollWidth-x.clientWidth)]});
const val=()=>g.evaluate(()=>[document.querySelector('#ph-place').value,document.querySelector('#ph-date').value,document.querySelector('#ph-kp').value,document.querySelector('#ph-say').textContent,document.querySelector('.photoset .on').textContent]);
const put=async f=>{await g.setInputFiles('#photofile',`${PH}/${f}`);await g.waitForFunction(()=>document.querySelector('#photocard')||/can't/.test(document.querySelector('.photo .muted').textContent));await g.waitForTimeout(700)};
const pix=(x,y)=>g.evaluate(([x,y])=>[...document.querySelector('#photocard').getContext('2d').getImageData(x,y,1,1).data],[x,y]);
await g.click('#cardbtn');ok('choose fits '+await fit(),(await fit()).every(x=>x<=1));await g.screenshot({path:`${D}/${z}-2choose.png`});
await put('broken.heic');ok('broken file says so',await g.evaluate(()=>!document.querySelector('#photocard')));
const day=ms=>new Date(ms-9*36e5).toISOString().slice(0,10),now=Date.now();
await put('tonight.jpg');let v=await val();console.log(JSON.stringify(v));const kp=await g.evaluate(t=>{const r=[...window.KP.rows].filter(r=>r[2]!=='l'&&Date.parse(r[0]+':00Z')<=t).pop();return String(Math.round(r[1]))},now-20*6e4);
ok('tonight: area, date, that hour\'s Kp '+kp,/Anchorage, Alaska/.test(v[0])&&v[1]===day(now-20*6e4)&&v[2]===kp&&v[4]==='Fill');ok('photo sheet fits '+await fit(),(await fit()).every(x=>x<=1));await g.screenshot({path:`${D}/${z}-3tonight.png`});
await g.click('[data-photo=share]');await g.waitForFunction(()=>window.__s.length);let S=(await g.evaluate(()=>window.__s))[0];const B=Buffer.from(S.b);fs.writeFileSync(`${D}/${z}-tonight.jpg`,B);
ok(`shared only the picture ${S.n} ${S.t} ${S.k} ${B.length>>10} KB`,S.k==='files'&&/^aurora-20\d\d-\d\d-\d\d\.jpg$/.test(S.n));ok('no hidden data in it',!B.includes('Exif')&&!B.includes('GPS')&&!B.includes('http'));
// moving and zooming
const bx=await (await g.$('#photocard')).boundingBox(),p0=await pix(200,900);await g.mouse.move(bx.x+80,bx.y+100);await g.mouse.down();await g.mouse.move(bx.x+20,bx.y+100,{steps:4});await g.mouse.up();ok('drag moves it',JSON.stringify(p0)!==JSON.stringify(await pix(200,900)));
await g.evaluate(()=>{const e=document.querySelector('#photocard'),r=e.getBoundingClientRect();e.setPointerCapture=()=>{};const f=(t,i,x)=>e.dispatchEvent(new PointerEvent(t,{pointerId:i,clientX:r.left+x,clientY:r.top+120,bubbles:true}));f('pointerdown',1,70);f('pointerdown',2,100);f('pointermove',2,102);f('pointermove',2,160);f('pointerup',1,70);f('pointerup',2,160)});await g.screenshot({path:`${D}/${z}-zoom.png`});
for(let i=0;i<30;i++)await g.evaluate(()=>{const e=document.querySelector('#photocard'),r=e.getBoundingClientRect();e.dispatchEvent(new WheelEvent('wheel',{deltaY:300,clientX:r.left+5,clientY:r.top+5,bubbles:true,cancelable:true}))});
ok('zoomed all the way out it still fills the card',(await pix(2,2))[2]>8&&(await pix(1077,2))[2]>8);
await put('nozone.jpg');v=await val();ok('no time zone in the photo: the map\'s '+v,v[1]===day(now-20*6e4)&&v[2]===kp);
await put('old-wide.jpg');v=await val();ok('old photo: date only, whole '+JSON.stringify(v),v[0]===''&&v[1]==='2025-11-12'&&v[2]===''&&v[4]==='Whole');
await g.fill('#ph-place','Portage Lake, Alaska');await g.selectOption('#ph-kp','8');await g.waitForTimeout(400);ok('whole fits '+await fit(),(await fit()).every(x=>x<=1));await g.screenshot({path:`${D}/${z}-4wide.png`});
await g.evaluate(()=>window.__s=[]);await g.click('[data-photo=share]');await g.waitForFunction(()=>window.__s.length);S=(await g.evaluate(()=>window.__s))[0];fs.writeFileSync(`${D}/${z}-wide.jpg`,Buffer.from(S.b));
await put('phone.jpg');await g.waitForTimeout(400);await g.evaluate(()=>window.__s=[]);await g.click('[data-photo=share]');await g.waitForFunction(()=>window.__s.length);S=(await g.evaluate(()=>window.__s))[0];fs.writeFileSync(`${D}/${z}-dateonly.jpg`,Buffer.from(S.b));
await put('turned.jpg');v=await val();ok('sideways file stands upright '+JSON.stringify(v),v[4]==='Fill'&&v[1]===day(now-26*36e5));
await put('tonight.jpg');await g.fill('#ph-date','2026-12-01');v=await val();ok('other date by hand drops the Kp '+JSON.stringify(v),v[2]===''&&v[1]==='2026-12-01');
await put('noinfo.png');v=await val();ok('no information: nothing filled in '+JSON.stringify(v),!v[0]&&!v[1]&&!v[2]);await g.fill('#ph-place','A very long place name for a card, 40 let');await g.selectOption('#ph-kp','9');await g.waitForTimeout(300);
const [d]=await Promise.all([g.waitForEvent('download'),g.click('[data-photo=save]')]);ok('saved '+d.suggestedFilename(),d.suggestedFilename()==='aurora.jpg');await d.saveAs(`${D}/${z}-long.jpg`);
ok('page would not reload under it',await g.evaluate(()=>Card.busy()));await g.click('#sheetclose');ok('closed',await g.evaluate(()=>document.querySelector('#sheet').hidden&&!Card.busy()));
// with NOAA's list of the past week: measured values, also for a photo from five days ago
await g.route(/services\.swpc\.noaa\.gov.*forecast\.json/,r=>{const t0=Math.floor(Date.now()/108e5)*108e5,L=[];for(let i=-56;i<24;i++)L.push({time_tag:new Date(t0+i*108e5).toISOString().slice(0,19),kp:i<=0?(i===0?5.33:6.67):3,observed:i<0?'observed':i===0?'estimated':'predicted'});r.fulfill({json:L,headers:{'access-control-allow-origin':'*'}})});
await g.goto('about:blank');await g.goto(`http://localhost:${port}/?sim=clear#map`);await g.waitForSelector('#top3 .card');await g.waitForFunction(()=>window.KP.live);await g.click('#cardbtn');
await put('fivedays.jpg');v=await val();ok('five days old: measured Kp '+JSON.stringify(v),v[2]==='7'&&/Anchorage/.test(v[0])&&!/forecast/.test(v[3]));await g.screenshot({path:`${D}/${z}-5measured.png`});
await g.evaluate(()=>window.__s=[]);await g.click('[data-photo=share]');await g.waitForFunction(()=>window.__s.length);S=(await g.evaluate(()=>window.__s))[0];fs.writeFileSync(`${D}/${z}-strong.jpg`,Buffer.from(S.b));
await put('old-wide.jpg');v=await val();ok('last year stays empty '+v[2],v[2]===''&&v[0]==='');await g.click('#sheetclose');
await g.click('#top3 .card');await g.waitForSelector('[data-share]');ok('plan sharing still there',!await g.$('#photocard'));ok('nothing uploaded '+sent,!sent.length);ok('errors '+errs,!errs.length);
const sm=await b.newPage();if(z==='tony'){for(const n of ['3tonight.png','strong.jpg']){const u='data:image/'+(n.endsWith('png')?'png':'jpeg')+';base64,'+fs.readFileSync(`${D}/${z}-${n}`).toString('base64');const o=await sm.evaluate(async u=>{const i=new Image();i.src=u;await i.decode();const c=document.createElement('canvas');c.width=400;c.height=400*i.height/i.width;c.getContext('2d').drawImage(i,0,0,c.width,c.height);return c.toDataURL('image/jpeg',.7).split(',')[1]},u);console.log('PIC:'+o+':END')}
const L=await (await fetch('https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json')).json();console.log('NOAA',L.length,JSON.stringify(L.slice(0,2)),JSON.stringify(L.filter(x=>x.observed!=='observed'&&x[2]!=='observed').slice(0,2)))}
await b.close();s.close();process.exit(bad?1:0);
