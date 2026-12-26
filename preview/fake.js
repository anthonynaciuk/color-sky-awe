// test copy of the site with a made-up sky: node fake.js <repo> <out> [seed] [mean cloud]
const fs=require('fs'),path=require('path'),zlib=require('zlib'),vm=require('vm');const [,,repo,out,seed='3',mean='48']=process.argv;
fs.rmSync(out,{recursive:true,force:true});fs.mkdirSync(out,{recursive:true});
for(const f of fs.readdirSync(repo))if(/\.(js|css|html)$/.test(f))fs.copyFileSync(path.join(repo,f),path.join(out,f));fs.cpSync(path.join(repo,'data'),path.join(out,'data'),{recursive:true});
let r=+seed*7919+1;const rnd=()=>(r=(r*1103515245+12345)%2147483648)/2147483648;
const T=new Uint32Array(256).map((_,n)=>{for(let k=0;k<8;k++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n});const crc=b=>{let c=~0;for(const x of b)c=T[(c^x)&255]^(c>>>8);return ~c>>>0};
const ch=(t,d)=>{const h=Buffer.alloc(4);h.writeUInt32BE(d.length);const b=Buffer.concat([Buffer.from(t,'latin1'),d]),e=Buffer.alloc(4);e.writeUInt32BE(crc(b));return Buffer.concat([h,b,e])};
const now=Math.floor(Date.now()/36e5)*36e5,iso=t=>new Date(t).toISOString().slice(0,19)+'Z',N=100;
for(const d of ['data','data/revelstoke','data/edmonton']){const f=path.join(out,d,'grids.js'),b={};b.window=b;vm.runInNewContext(fs.readFileSync(f,'utf8'),b);const G=b.GRIDS,w=G.grid.w,h=G.grid.h;
 const W=[...Array(7)].map(()=>[rnd()*.09-.045,rnd()*.09-.045,rnd()*6.3,rnd()*.5]);const raw=Buffer.alloc((w+1)*h*N);
 for(let k=0;k<N;k++)for(let y=0;y<h;y++)for(let x=0;x<w;x++){let v=0;for(const [a,c,p,s] of W)v+=Math.sin(a*x+c*y+p+s*k*.4);raw[(k*h+y)*(w+1)+1+x]=Math.max(0,Math.min(100,+mean+24*v))}
 const ih=Buffer.alloc(13);ih.writeUInt32BE(w,0);ih.writeUInt32BE(h*N,4);ih[8]=8;fs.writeFileSync(path.join(out,d,'clouds.png'),Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),ch('IHDR',ih),ch('IDAT',zlib.deflateSync(raw)),ch('IEND',Buffer.alloc(0))]));
 G.frames=[...Array(N)].map((_,k)=>iso(now+k*36e5));G.cloudsIssued=G.updated=iso(now);delete G.clouds;fs.writeFileSync(f,'window.GRIDS='+JSON.stringify(G)+';')}
const base=now-(new Date(now).getUTCHours()%3)*36e5;fs.writeFileSync(path.join(out,'data/kp.js'),'window.KP='+JSON.stringify({fetched:iso(now),rows:[...Array(48)].map((_,k)=>[iso(base+(k-8)*108e5).slice(0,16),[2,3,4,4.3,5,3][(k+4)%6],'p'])})+';');fs.writeFileSync(path.join(out,'data/updated.json'),JSON.stringify({updated:iso(now)}));
