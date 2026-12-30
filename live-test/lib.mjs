import http from 'http'; import fs from 'fs'; import path from 'path'; import {chromium} from 'playwright';
const T={html:'text/html',js:'text/javascript',css:'text/css',png:'image/png',jpg:'image/jpeg',webp:'image/webp',json:'application/json',woff2:'font/woff2'};
export const serve=(dir,port)=>new Promise(k=>{const s=http.createServer((q,r)=>{let p=new URL(q.url,'http://x').pathname;if(p==='/')p='/index.html';const f=path.join(dir,p);if(!fs.existsSync(f)){r.statusCode=404;return r.end()}r.setHeader('content-type',T[p.split('.').pop()]||'text/plain');r.end(fs.readFileSync(f))});s.listen(port,()=>k(s))});
export const SZ={tony:{viewport:{width:384,height:684},deviceScaleFactor:2.8125},small:{viewport:{width:360,height:560},deviceScaleFactor:2},se:{viewport:{width:375,height:553},deviceScaleFactor:2},iphone:{viewport:{width:393,height:659},deviceScaleFactor:3},tiny:{viewport:{width:320,height:500},deviceScaleFactor:2}};
export const launch=()=>chromium.launch({executablePath:'/tmp/chromium',args:['--no-sandbox','--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost']});
export const errs=[];
export async function page(b,size,{tour=false,now=null}={}){const c=await b.newContext({...SZ[size],hasTouch:true,isMobile:true,serviceWorkers:'block'});if(!tour)await c.addInitScript("try{localStorage.setItem('aurora.tour.v1','1')}catch(e){}");
 const g=await c.newPage();if(now)await g.clock.setFixedTime(new Date(now));g.on('pageerror',e=>errs.push(size+' '+e.message));return g}
export async function go(g,u){await g.goto('about:blank');await g.goto(u);await g.waitForFunction(()=>document.querySelector('#top3 .card'),null,{timeout:20000}).catch(()=>errs.push('no start '+u));await g.waitForTimeout(500)}
