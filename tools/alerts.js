// Phone alerts through ntfy.sh. Runs in GitHub Actions after the site is refreshed (refresh-and-publish.yml). No packages needed.
//   node tools/alerts.js plan <site folder> <plan.json>   rates tonight for every place with the app's own code (rate.js)
//   node tools/alerts.js send <plan.json>                 sends what qualifies, once per night
// Rules: one decision a night for each place, made by the first refresh with fresh data between 3:50 and 7 PM Alaska time.
// Old or missing data: nothing is decided and nothing is sent. The log on the branch alert-log (sent.json) is written BEFORE
// sending, so a second or late run never sends the same alert again; if a send may or may not have gone out, it isn't repeated.
// Tests use test.json there. Testing: SIM='{"cloud":5,"kp":6}' and TEST_TOPIC=<prefix> send made-up nights to throwaway topics only (alerts-test.yml).
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), zlib = require('zlib');
const H = 3600e3, SITE = 'https://anthonynaciuk.github.io/color-sky-awe/', NTFY = 'https://ntfy.sh/';
const OPEN = 15 * 60 + 50, CLOSE = 19 * 60;                      // minutes of the day in Anchorage
const MAX = 245;                                                 // messages a night: ntfy takes 250 a day from one address, area alerts go first
const TEST = process.env.TEST_TOPIC || '', SIM = TEST && process.env.SIM ? JSON.parse(process.env.SIM) : {};
if (TEST && !/^cstest-[\w-]{4,}$/.test(TEST)) throw new Error('a test topic must start with cstest-');
const say = (...a) => console.log(...a);

function alaska(ms) {                                            // {day: '2026-12-25', min: minutes since midnight} in Anchorage
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Anchorage', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(ms).map(x => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, min: +p.hour * 60 + +p.minute };
}
const inWindow = ms => { const { min } = alaska(ms); return min >= OPEN && min < CLOSE; };

function grayPng(buf) {                                          // 8-bit gray PNG (what refresh.py writes) -> {w, h, px}
  let p = 8, w, h; const idat = [];
  while (p < buf.length) {
    const n = buf.readUInt32BE(p), type = buf.toString('latin1', p + 4, p + 8), d = buf.subarray(p + 8, p + 8 + n);
    if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); if (d[8] !== 8 || d[9] !== 0 || d[12] !== 0) throw new Error('cloud picture: not 8-bit gray'); }
    if (type === 'IDAT') idat.push(d);
    p += n + 12;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat)), px = new Uint8Array(w * h);
  if (raw.length !== (w + 1) * h) throw new Error('cloud picture: wrong size');
  for (let y = 0; y < h; y++) {
    const f = raw[y * (w + 1)], s = y * (w + 1) + 1, o = y * w;
    for (let x = 0; x < w; x++) {
      const a = x ? px[o + x - 1] : 0, b = y ? px[o + x - w] : 0, c = x && y ? px[o + x - w - 1] : 0;
      let q = 0; if (f === 1) q = a; else if (f === 2) q = b; else if (f === 3) q = (a + b) >> 1;
      else if (f === 4) { const t = a + b - c, da = Math.abs(t - a), db = Math.abs(t - b), dc = Math.abs(t - c); q = da <= db && da <= dc ? a : db <= dc ? b : c; }
      px[o + x] = raw[s + x] + q;
    }
  }
  return { w, h, px };
}

function loadRegion(site, id, regions, now) {                    // the app's data and rating code for one region
  const RG = Object.assign({ id }, regions[id]), box = { atob, console }; box.window = box; vm.createContext(box);
  for (const f of [RG.dir + 'grids.js', 'data/kp.js', RG.dir + 'places.js', 'moon.js', 'rate.js', 'data/groups.js', 'spot-alerts.js']) vm.runInContext(fs.readFileSync(path.join(site, f), 'utf8'), box, { filename: f });
  if (SIM.moon === 'dark') box.Moon.altitude = () => -10;
  const G = box.GRIDS, R = box.Rater(RG, G, box.KP, box.SPOTS, box.Moon, { cloud: SIM.cloud, kp: SIM.kp });
  const img = grayPng(fs.readFileSync(path.join(site, RG.dir, 'clouds.png'))), n = G.grid.w * G.grid.h;
  if (img.w !== G.grid.w || img.px.length !== n * G.frames.length) throw new Error('cloud picture and frame times differ');
  R.setFrames(G.frames.map((t, f) => ({ t: Date.parse(t), a: img.px.subarray(f * n, (f + 1) * n) })));
  return { RG, G, R, KP: box.KP, Alerts: box.Alerts, SpotAlerts: box.SpotAlerts, SPOTS: box.SPOTS };
}

function stale({ RG, G, R, KP }, SL, now) {                      // why this data can't be used for an alert, or ''
  const age = t => (now - Date.parse(t || 0)) / H, last = SL.filter(x => x.n === 0).pop().t, fr = R.frames();
  if (!(age(G.updated) < 3)) return 'clouds were not refreshed';
  if (!(age(G.cloudsIssued) < (RG.radiusKm ? 18 : 7))) return 'cloud forecast is old';
  if (!(age(KP.fetched) < 3)) return 'Kp was not refreshed';
  if (fr[0].t > SL[0].t + 3 * H || fr[fr.length - 1].t < last) return 'cloud forecast does not cover tonight';
  if (R.kpRow(last).type === 'l' || R.KPR.filter(r => r.type !== 'l').pop().t + 3 * H <= last) return 'Kp forecast does not cover tonight';
  return '';
}

function plan(site, out, now = Date.now()) {
  const box = {}; box.window = box; vm.createContext(box); vm.runInContext(fs.readFileSync(path.join(site, 'data/regions.js'), 'utf8'), box);
  const P = { made: now, night: alaska(now).day, places: [] }, near = [];
  for (const id of Object.keys(box.REGIONS)) {
    let L, SL; try { L = loadRegion(site, id, box.REGIONS, now); SL = L.R.timeline(now).SL; } catch (e) { say(id, 'skipped:', e.message); continue; }
    const old = TEST ? '' : stale(L, SL, now); if (old) { say(id, 'skipped:', old); continue; }
    const { Alerts: A, R, RG } = L;
    for (const pl of A.places({ [id]: RG })) {
      if (TEST && !['anchorage', 'revelstoke'].includes(pl.id)) continue;       // tests stay small
      const hrs = A.hours(R, RG, pl.area, SL), good = pl.area ? pl.good ?? R.goodAt(...pl.area.at) : RG.goodKp, alerts = [];
      for (const pick of A.PICKS) {
        const h = A.match(hrs, pick); if (!h) continue;
        const q = new URLSearchParams({ region: id, ...(pl.area && { area: pl.id }), at: new Date(h.t).toISOString().slice(0, 16) + 'Z' });
        alerts.push({ topic: A.topic(pl.id, pick.rating, pick.kp, TEST || undefined), title: 'Aurora, ' + pl.town, message: A.text(h, pick, good), click: SITE + '?' + q });
      }
      const top = hrs.reduce((a, b) => !a || b.i > a.i ? b : a, null);
      say(`${pl.town}: ${top ? `${top.word} at best, Kp up to ${Math.max(...hrs.map(h => h.kp))}, clearest spot ${Math.round(Math.min(...hrs.map(h => h.cloud)))}% cloud` : 'no dark hours'}, ${alerts.length} of ${A.PICKS.length} picks qualify`);
      P.places.push({ id: pl.id, alerts });
    }
    // alerts for saved spots (spot-alerts.js): one per group of spots and rating, with the names of the spots that reach it
    const { SpotAlerts: SA, SPOTS } = L, slots = SL.filter(x => x.n === 0);
    for (const g of SA.plan(R, id, SPOTS, slots)) {
      if (TEST && !['portage', 'revelstoke-town'].includes(g.id)) continue;
      near.push({ id: 'near-' + g.id, alerts: g.alerts.map(a => {
        const q = new URLSearchParams({ region: id, ...(a.top.s.area && { area: a.top.s.area }), at: new Date(a.top.t).toISOString().slice(0, 16) + 'Z', near: g.id });
        return { topic: SA.topic(g.id, a.rating, TEST || undefined), title: 'Aurora, ' + g.name, message: a.message, click: SITE + '?' + q + '#spots' };
      }) });
    }
  }
  // saved spots come after all areas, and stop where ntfy's day would be over
  let n = P.places.reduce((a, p) => a + p.alerts.length, 0); const areas = n;
  for (const g of near) { if (n + g.alerts.length > MAX) { say('over', MAX, 'messages, left out:', g.id); continue; } n += g.alerts.length; P.places.push(g); }
  say(`${areas} area alerts, ${n - areas} for saved spots`);
  fs.writeFileSync(out, JSON.stringify(P, null, 1));
  return P;
}

// ---------- the log on the branch alert-log ----------
const API = `https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}/contents/${TEST ? 'test' : 'sent'}.json`;
const gh = (method, url, body) => fetch(url, { method, headers: { Authorization: 'Bearer ' + process.env.GH_TOKEN, Accept: 'application/vnd.github+json', 'User-Agent': 'color-sky-awe-pilot' }, body: body && JSON.stringify(body) });
async function readLog() {                                       // any trouble here throws, and then nothing is sent
  const r = await gh('GET', API + '?ref=alert-log&t=' + Date.now()); if (!r.ok) throw new Error('log: ' + r.status);
  const j = await r.json(); return { sha: j.sha, log: JSON.parse(Buffer.from(j.content, 'base64').toString()) };
}
async function changeLog(night, edit) {                          // edit(entries of the night) -> value to return. Written only if nobody else wrote meanwhile
  for (let i = 0; i < 4; i++) {
    const { sha, log } = await readLog(), v = edit(log[night] ||= {});
    const keep = Object.fromEntries(Object.entries(log).sort().slice(-60));
    const r = await gh('PUT', API, { message: 'Alerts ' + night, branch: 'alert-log', sha, content: Buffer.from(JSON.stringify(keep, null, 1) + '\n').toString('base64') });
    if (r.ok) return v; if (r.status !== 409 && r.status !== 422) throw new Error('log: ' + r.status);
    await sleep(1500 * (i + 1));
  }
  throw new Error('log: busy');
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
const REFUSED = [400, 401, 403, 404, 413, 429, 500, 503], NOCON = ['ENOTFOUND', 'ECONNREFUSED', 'EAI_AGAIN', 'UND_ERR_CONNECT_TIMEOUT'];
async function post(a, night) {                                  // 'sent', 'refused' (surely not out) or 'unknown'
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(NTFY, { method: 'POST', signal: AbortSignal.timeout(20000), body: JSON.stringify({ topic: a.topic, title: a.title, message: a.message, click: a.click, sequence_id: 'night-' + night }) });
      if (r.ok) return 'sent';
      say(a.topic, 'answered', r.status, (await r.text()).slice(0, 160));
      if (!REFUSED.includes(r.status)) return 'unknown'; if (![429, 500, 503].includes(r.status)) return 'refused';
    } catch (e) { const c = e.cause?.code || e.name; say(a.topic, 'failed:', c); if (!NOCON.includes(c)) return 'unknown'; }
    if (i < 2) await sleep(12000);
  }
  return 'refused';
}

async function send(file, now = Date.now()) {
  const P = JSON.parse(fs.readFileSync(file, 'utf8')), night = P.night + (TEST ? ' ' + TEST : '');
  if (!TEST && (!inWindow(now) || alaska(now).day !== P.night || now - P.made > 90 * 6e4)) return say('outside the alert window, or the plan is old: nothing sent');
  // claim first: per place, what to send. A place that already has an entry for tonight was decided, except topics ntfy refused
  const todo = await changeLog(night, L => P.places.flatMap(pl => {
    const had = L[pl.id]; L[pl.id] ||= {};
    const mine = pl.alerts.filter(a => had ? had[a.topic] === 'refused' : true);
    for (const a of mine) L[pl.id][a.topic] = 'sending';
    return mine.map(a => ({ ...a, place: pl.id }));
  }));
  say(todo.length, 'to send for the night of', night);
  const res = []; let refusedInARow = 0;
  for (const [i, a] of todo.entries()) {                         // ntfy allows a burst of 60, then one per 5 seconds
    if (i) await sleep(i < 50 ? 300 : 5200);
    const r = refusedInARow >= 3 ? 'refused' : await post(a, P.night);
    refusedInARow = r === 'refused' ? refusedInARow + 1 : 0; res.push([a, r]);
  }
  if (res.length) await changeLog(night, L => { for (const [a, r] of res) (L[a.place] ||= {})[a.topic] = r; });
  const count = k => res.filter(x => x[1] === k).length;
  say(`sent ${count('sent')}, refused ${count('refused')}, unknown ${count('unknown')}`);
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, 'left=' + (count('refused') ? 'yes' : 'no') + '\n');
}

if (require.main === module) {
  const [cmd, a, b] = process.argv.slice(2), now = Date.now();
  if (cmd === 'plan') {
    const go = !!TEST || inWindow(now); if (go) plan(a, b, now); else say('not between 3:50 and 7 PM in Alaska: no alerts to plan');
    if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, 'go=' + (go ? 'yes' : 'no') + '\n');
  } else if (cmd === 'send') send(a).catch(e => { console.error(e); process.exit(1); });
  else { console.error('plan <site> <plan.json> | send <plan.json>'); process.exit(2); }
}
module.exports = { plan, send, loadRegion, inWindow, alaska, grayPng, stale };
