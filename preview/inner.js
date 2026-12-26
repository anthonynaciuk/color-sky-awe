const [,,repo,SITE]=process.argv;const m=require(repo+'/tools/alerts.js'),fs=require('fs'),vm=require('vm');const b={};b.window=b;vm.runInNewContext(fs.readFileSync(SITE+'/data/regions.js','utf8'),b);const out=[];
for(const id in b.REGIONS){const L=m.loadRegion(SITE,id,b.REGIONS,Date.now()),SA=L.SpotAlerts,SL=L.R.timeline().SL.filter(x=>x.n===0),P=SA.plan(L.R,id,L.SPOTS,SL);const gi=s=>SA.groupOf(id,s).id;
 const S=L.SPOTS.map(s=>{const dup=L.SPOTS.some(y=>y!==s&&y.name===s.name&&gi(y)===gi(s));let i=0;for(const x of SL){const q=SA.best(L.R,s,[x]);if(q)i=Math.max(i,q.i)}return{n:s.name+(dup?` (${s.road})`:''),i,g:gi(s)}});out.push({id,P,S})}
fs.writeFileSync(SITE+'.json',JSON.stringify(out));
