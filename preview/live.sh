# tonight's live forecast, rated by the code that is live now and by this branch
set -e; git fetch -q --depth 1 origin main; rm -rf /tmp/m /tmp/n; git worktree add -q /tmp/m FETCH_HEAD; mkdir /tmp/n; cp -r *.js data tools /tmp/n/
for d in data data/revelstoke data/edmonton; do curl -sSf "https://anthonynaciuk.github.io/color-sky-awe/$d/clouds.png" -o /tmp/c.png; cp /tmp/c.png /tmp/m/$d/clouds.png; cp /tmp/c.png /tmp/n/$d/clouds.png; curl -sSf "https://anthonynaciuk.github.io/color-sky-awe/$d/grids.js" -o /tmp/m/$d/grids.js
python - "$d" <<'P'
import sys,json
r=lambda f:json.loads((lambda s:s[s.index('=')+1:].strip().rstrip(';'))(open(f).read()));d=sys.argv[1];L=r('/tmp/m/%s/grids.js'%d);N=r('/tmp/n/%s/grids.js'%d);N.update({k:L[k] for k in('frames','cloudsIssued','updated')});open('/tmp/n/%s/grids.js'%d,'w').write('window.GRIDS='+json.dumps(N)+';')
P
done
curl -sSf https://anthonynaciuk.github.io/color-sky-awe/data/kp.js | tee /tmp/m/data/kp.js > /tmp/n/data/kp.js
node preview/oldnew.js /tmp/m /tmp/n > preview/live.txt
node -e "const {plan}=require('./tools/alerts.js');for(const s of ['/tmp/m','/tmp/n']){console.log(s);const P=plan(s,'/tmp/p.json');console.log(P.places.map(p=>p.id+': '+[...new Set(p.alerts.map(a=>a.message))].join(' / ')).join('\n'))}" >> preview/live.txt
