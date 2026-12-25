// One fake alert to one real topic, or a look at which topics have recent messages. See .github/workflows/phone-test.yml.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), root = path.join(__dirname, '..');
const box = { atob }; box.window = box; vm.createContext(box);
for (const f of ['data/regions.js', 'rate.js']) vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), box);
const A = box.Alerts, { MODE, PLACE, PICK, TEXT } = process.env, pl = A.places(box.REGIONS).find(p => p.id === PLACE);
if (!pl) throw new Error('no such place');
const names = A.PICKS.map(p => A.name(p.rating, p.kp));
async function find() {
  for (const n of names) {
    const r = await fetch(`https://ntfy.sh/${A.PREFIX}-${PLACE}-${n}/json?poll=1&since=all`), lines = (await r.text()).trim().split('\n').filter(Boolean);
    console.log(n + ':', r.ok ? lines.length + ' messages' : 'HTTP ' + r.status);
    for (const l of lines) { const m = JSON.parse(l); if (m.event === 'message') console.log('  ', new Date(m.time * 1000).toISOString(), JSON.stringify({ title: m.title, message: m.message })); }
    await new Promise(f => setTimeout(f, 300));
  }
}
async function send() {
  if (!names.includes(PICK)) throw new Error('no such pick');
  const now = new Date(), day = new Intl.DateTimeFormat('en-US', { timeZone: box.REGIONS[pl.region].tz, hour: 'numeric', hourCycle: 'h23' });
  let t = Math.floor(now / 36e5) * 36e5; while (+day.format(t) !== 22) t += 36e5;          // a tap opens 10 PM tonight
  const q = new URLSearchParams({ region: pl.region, ...(pl.area && { area: pl.id }), at: new Date(t).toISOString().slice(0, 16) + 'Z' });
  const r = await fetch('https://ntfy.sh/', { method: 'POST', signal: AbortSignal.timeout(20000), body: JSON.stringify({ topic: `${A.PREFIX}-${PLACE}-${PICK}`, title: 'Aurora, ' + pl.town, message: 'Test: ' + TEXT, click: 'https://anthonynaciuk.github.io/color-sky-awe/?' + q, sequence_id: 'test-' + now.getTime() }) });
  console.log('ntfy answered', r.status, await r.text()); if (!r.ok) process.exit(1);
}
(MODE === 'send' ? send() : find()).catch(e => { console.error(e); process.exit(1); });
