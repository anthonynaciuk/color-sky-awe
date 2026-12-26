import http from 'http'; import fs from 'fs'; import path from 'path'; import {createRequire} from 'module';
const rq=createRequire(process.cwd()+'/x.js'); const PW=rq('playwright'),WK=process.env.BR==='webkit';
export const S={dir:'/tmp/site_aaa',mode:'on',log:[],delay:0,slowre:null};
const T={html:'text/html',js:'text/javascript',css:'text/css',png:'image/png',jpg:'image/jpeg',webp:'image/webp',json:'application/json',woff2:'font/woff2'};
const srv=http.createServer((q,r)=>{const u=new URL(q.url,'http://x');let p=u.pathname.replace('/csa/','');if(p===''||p==='/')p='index.html';
 if(S.mode==='off'){q.socket.destroy();return} if(S.mode==='hang'){S.log.push('HANG '+p);return}
 if(S.mode==='portal'){r.setHeader('content-type','text/html');r.end('<html lang="en">login please');return}
 const f=path.join(S.dir,p);const go=()=>{if(S.mode==='off'){q.socket.destroy();return} if(!fs.existsSync(f)){S.log.push('404 '+p);r.statusCode=404;r.end();return}
 const b=fs.readFileSync(f);S.log.push(p+' '+b.length);r.setHeader('content-type',T[p.split('.').pop()]||'text/plain');r.setHeader('cache-control','max-age=600');r.end(b)};
 if(S.slowre&&S.slowre.test(p))setTimeout(go,S.delay);else go()});
await new Promise(k=>srv.listen(+process.env.PORT||8123,k));
export const U=`http://localhost:${+process.env.PORT||8123}/csa/`;
export async function phone(ctxo={}){const b=await (WK?PW.webkit:PW.chromium).launch(WK?{}:{channel:'chrome',args:['--no-sandbox','--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost']});
 const c=await b.newContext(WK?PW.devices['iPhone 15']:{viewport:{width:390,height:780},deviceScaleFactor:2,hasTouch:true,isMobile:true,...ctxo});
 await c.addInitScript("try{localStorage.setItem('aurora.tour.v1','1')}catch(e){}");
 
 if(WK&&!process.env.NR)await c.route(u=>u.hostname!=='localhost',r=>r.abort());
 const g=await c.newPage();S.err=[];g.on('pageerror',e=>S.err.push('ERR '+e.message));g.on('console',m=>{if(m.type()==='error'&&!/ERR_FAILED|ERR_EMPTY|ERR_NAME|CORS|Failed to load/.test(m.text()))S.err.push(m.text())});
 return {b,c,g}}
export const state=g=>g.evaluate(async()=>{const box=await caches.open('aurora-files-v1');const ks=await box.keys();const l=await box.match(location.origin+'/csa/_kept/list');const L=l&&await l.json();let n=0;for(const k of ks)n+=(await (await box.match(k)).arrayBuffer()).byteLength;const el=document.getElementById('offage');
 return{build:document.documentElement.dataset.build,saved:document.documentElement.dataset.saved,copy:L&&L.build,v:L&&L.v,regions:L&&L.regions,entries:ks.length,MB:+(n/1e6).toFixed(2),strip:el&&!el.hidden?el.innerText:null,verdict:document.getElementById('outlook').innerText.replace(/\n/g,' ').slice(-110),fresh:document.getElementById('fresh').innerText,appv:window.APPV}});
export const wait=ms=>new Promise(k=>setTimeout(k,ms));
export const end=async b=>{await b.close();srv.close();process.exit(0)};

export const tools=(g)=>{let t0;const step=async n=>{const s=await state(g).catch(e=>({ERR:e.message}));s.newcode=await g.evaluate(()=>window.NEWCODE||0).catch(()=>'?');delete s.verdict;console.log('\n#',n,JSON.stringify(s));console.log('  req:',S.log.join(', ').replace(/data\//g,'')||'-',S.err.length?'ERRORS '+S.err.join(' | '):'');S.log=[];S.err=[]};
const go=async(q='')=>{await g.goto('about:blank');t0=Date.now();await g.goto(U+q+'#map').catch(e=>console.log('goto',e.message.slice(0,80)));await g.waitForFunction(()=>document.getElementById('fresh')?.innerText,null,{timeout:15000}).catch(()=>{});console.log('  up after',Date.now()-t0,'ms')};return{step,go}};
