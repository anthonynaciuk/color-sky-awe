const {execFileSync}=require('child_process'),fs=require('fs'),repo=process.argv[2],s=+process.argv[3],SITE='/tmp/t/site'+s;let nights=0,bad=0,groups=0;
execFileSync('node',[__dirname+'/fake.js',repo,SITE,String(s),String([15,35,48,60,30,5][s-1])]);
for(const kp of [null,3,4,5,6,7]){execFileSync('node',[__dirname+'/inner.js',repo,SITE],{env:{...process.env,TEST_TOPIC:'cstest-local0',SIM:JSON.stringify(kp===null?{}:{kp})}});nights++;
 for(const {P,S} of JSON.parse(fs.readFileSync(SITE+'.json')))for(const g of P){groups++;const M=S.filter(x=>x.g===g.id);
  for(const [r,min] of [['good',3],['exceptional',4]]){const a=g.alerts.find(x=>x.rating===r),yes=M.filter(x=>x.i>=min);if(!a!==!yes.length){bad++;console.log('presence',g.id,r);continue}if(!a)continue;const t=a.message;
   for(const x of M){const all=/at all/.test(t),ex=t.includes('except'),named=t.includes(x.n);if((all||(ex?!named:named))!==(x.i>=min)){bad++;console.log('wrong',g.id,r,x,t)}}}}}
console.log('ok',s,{nights,groups,bad});
