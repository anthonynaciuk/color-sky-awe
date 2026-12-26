// stands in for the log on GitHub, so a test never touches the real one. Everything else (ntfy) is real
const fs=require('fs'),F='/tmp/fakelog.json',real=fetch;
globalThis.fetch=async(u,o={})=>{if(!String(u).startsWith('https://api.github.com/'))return real(u,o);const cur=fs.existsSync(F)?fs.readFileSync(F,'utf8'):'{}';
 if(o.method==='PUT'){fs.writeFileSync(F,Buffer.from(JSON.parse(o.body).content,'base64'));return new Response('{}',{status:200})}return new Response(JSON.stringify({sha:'x',content:Buffer.from(cur).toString('base64')}),{status:200})};
