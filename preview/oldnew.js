// old rating+spots vs new, over made-up skies: how often does the best verdict of the night differ?
const fs=require('fs'),path=require('path'),vm=require('vm');
const {loadRegion}=require('../tools/alerts.js');
const [old,neu]=process.argv.slice(2);const now=Date.parse(process.argv[4]||new Date());let n=0,diff={},ex=[];
const reg=s=>{const b={};b.window=b;vm.createContext(b);vm.runInContext(fs.readFileSync(path.join(s,'data/regions.js'),'utf8'),b);return b.REGIONS};
for(const id of ['alaska','revelstoke','edmonton']){
  const A=loadRegion(old,id,reg(old),now),B=loadRegion(neu,id,reg(neu),now);
  const SL=B.R.timeline(now).SL;
  for(const pl of B.Alerts.places({[id]:B.RG}))for(let night=0;night<4;night++){
    const f=X=>X.Alerts.hours(X.R,X.RG,pl.area,SL.map(x=>({...x,n:x.n===night?0:9}))).reduce((a,h)=>!a||h.i>a.i?h:a,null);
    const a=f(A),b=f(B);if(!a||!b)continue;n++;const k=a.i+'>'+b.i;diff[k]=(diff[k]||0)+1;if(a.i!==b.i)ex.push([pl.id,night,a.word,a.spot,a.cloud|0,b.word,b.spot,b.cloud|0,b.kp].join(' | '));
  }}
console.log(n,JSON.stringify(diff));console.log(ex.slice(0,8).join('\n'));
