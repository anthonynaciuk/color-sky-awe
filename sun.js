// Space weather page: the "right now" line and solar news in plain words. Everything is read live from NOAA's Space
// Weather Prediction Center (public domain, open to browsers), nothing is stored on the site and nothing here changes a rating.
// app.js calls Sun.show() with the place on screen. The plain English comes from fixed rules over NOAA's data; where NOAA's
// free text can't be read safely the item is left out and the original is one tap away.
// Try it: ?sun=quiet|short|rising|active|storm|easing|stale|dead shows sample data, labeled as such.
const Sun = (() => {
const B = 'https://services.swpc.noaa.gov/', MIN = 6e4, HOUR = 36e5, DAY = 864e5;
const FEEDS = {
  wind: 'products/geospace/propagated-solar-wind-1-hour.json',   // last hour measured upstream, with the time each minute reaches Earth
  ground: 'json/planetary_k_index_1m.json', power: 'text/aurora-nowcast-hemi-power.txt',
  alerts: 'products/alerts.json', talk: 'text/discussion.txt', flares: 'json/goes/primary/xray-flares-7-day.json', outlook: 'text/27-day-outlook.txt'
};
const LIVE = ['wind', 'ground', 'power'], NEWS = ['alerts', 'talk', 'flares', 'outlook'];
const STALE = 20;                            // minutes: older solar wind than this gets no "right now" call
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const utc = s => { const m = String(s).match(/(\d{4})-(\d\d)-(\d\d)[T _](\d\d):(\d\d)(?::(\d\d))?/); return m ? Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)) : NaN; };
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;

// ---------- right now ----------
// Kp that this solar wind drives, Newell et al. 2008: coupling (speed, sideways field, how far it points south) plus a pressure term
function windKp(rows) {
  const c = mean(rows.map(r => Math.pow(r.v, 4 / 3) * Math.pow(Math.hypot(r.by, r.bz), 2 / 3) * Math.pow(Math.sin(Math.abs(Math.atan2(r.by, r.bz)) / 2), 8 / 3)));
  const p = mean(rows.map(r => Math.sqrt(Math.max(0, r.n)) * r.v * r.v));
  return Math.max(0, Math.min(9, 0.05 + 2.244e-4 * c + 2.844e-6 * p));
}
function readWind(j) {
  const h = j[0], num = x => x === null || x === '' ? NaN : +x;
  const R = j.slice(1).map(r => { const o = Object.fromEntries(h.map((k, i) => [k, r[i]])); return { t: utc(o.time_tag), at: utc(o.propagated_time_tag), v: num(o.speed), n: num(o.density), by: num(o.by), bz: num(o.bz), bt: num(o.bt) }; })
    .filter(r => [r.t, r.v, r.n, r.by, r.bz].every(Number.isFinite) && r.v > 150 && r.v < 3000).map(r => Number.isFinite(r.at) ? r : Object.assign(r, { at: r.t + 1.5e6 / r.v * 1000 })).sort((a, b) => a.t - b.t);
  let soonest = Infinity;                    // fast wind overtakes slow wind ahead of it: slow minutes that would land later than newer ones are dropped
  return R.reverse().filter(r => { const ok = r.at <= soonest + 3 * MIN; soonest = Math.min(soonest, r.at); return ok; }).reverse();
}
function readGround(j) { const x = Array.isArray(j) ? j[j.length - 1] : null; return x && Number.isFinite(+x.estimated_kp) ? { t: utc(x.time_tag), kp: +x.estimated_kp } : null; }
function readPower(s) { const m = [...s.matchAll(/^(\d{4}-\d\d-\d\d_\d\d:\d\d)\s+\S+\s+(\d+)/gm)].pop(); return m ? { t: utc(m[1]), gw: +m[2] } : null; }
// The state of the aurora for a place that needs Kp `need`: what reaches Earth now against what is measured upstream and still on its way
function judge(rows, ground, need, now) {
  if (!rows || !rows.length) return { state: 'none' };
  const last = rows[rows.length - 1], age = Math.max(0, Math.round((now - last.t) / MIN));
  if (age > STALE || rows.length < 12) return { state: 'stale', age, few: age <= STALE };
  let here = rows.filter(r => r.at <= now), next = rows.filter(r => r.at > now);
  if (here.length < 10) here = rows.slice(0, 20);
  if (next.length < 10) next = rows.slice(-15);
  const a = windKp(here), b = windKp(next), g = ground && now - ground.t < 30 * MIN ? ground.kp : null;
  const nowOk = a >= need - 0.5 || g !== null && g >= need - 0.5, nextOk = b >= need - 0.5, d = b - a;
  const state = nextOk ? (!nowOk || d >= 0.7 ? 'rising' : d <= -0.7 ? 'fading' : b >= Math.max(5, need) ? 'strong' : 'on')
    : nowOk ? 'easing' : d >= 0.7 && b >= need - 1.5 ? 'building' : b >= need - 1.5 ? 'short' : 'quiet';
  return { state, age, a, b, g, arrives: Math.max(...rows.slice(-5).map(r => r.at)) };
}
const HEAD = { rising: ['Picking up.', 'Look within the hour.'], strong: ['Strong right now.', 'Go look.'], on: ['Active right now.', 'Good time to look.'], fading: ['Active, but easing off.', 'Look soon.'],
  easing: ['Easing off.', 'It can come back in bursts.'], building: ['Building.', 'Check again in an hour.'], short: ['Not quite there right now.', ''], quiet: ['Quiet right now.', ''] };
const GO = ['rising', 'strong', 'on', 'fading'];
function words(j, c) {                       // c: { town, need, sun (degrees), dark (when it gets dark, or null), cloud, spot, clock }
  if (j.state === 'none') return { cls: 'off', head: 'No live reading right now.', sub: "NOAA's solar wind feed isn't loading. The ratings still work." };
  if (j.state === 'stale') return { cls: 'off', head: 'No live reading right now.', sub: j.few ? "NOAA's satellite data has gaps. The ratings still work." : `NOAA's last solar wind reading is ${ago(j.age)} old. The ratings still work.` };
  const [h, tail] = HEAD[j.state], go = GO.includes(j.state), light = c.sun > -6, shut = c.cloud !== null && c.cloud >= 60;
  const later = light ? (c.dark ? ` Dark enough around ${c.clock(c.dark)}.` : " It doesn't get dark tonight.") : '';
  if (go && light) return { cls: 'wait', head: h, sub: `But it's too light in ${c.town} to see it.${later}` };
  if (go && shut) return { cls: 'wait', head: h, sub: `But it's cloudy around ${c.town}. Clearest spot is ${Math.floor(c.cloud / 5) * 5}% cloud. Go if you see stars.` };
  if (go) return { cls: 'go', head: h + ' ' + tail, sub: (j.state === 'fading' ? `Still enough for ${c.town}.` : `Enough for ${c.town}.`) + (c.spot ? ` Clearest now: ${c.spot}, ${Math.round(c.cloud)}% cloud.` : '') };
  const sub = light ? (c.dark ? `Check again after dark, around ${c.clock(c.dark)}.` : "It doesn't get dark tonight anyway.")
    : { easing: `Dropping below what ${c.town} needs.`, building: `Still short of what ${c.town} needs.`, short: shut ? `And it's cloudy around ${c.town}.` : 'A faint glow low in the north is possible from somewhere dark.', quiet: `Not much for ${c.town} in the next half hour.` }[j.state];
  return { cls: j.state === 'easing' && !light && !shut ? 'wait' : 'mild', head: h + (tail && !light && !(shut && j.state === 'building') ? ' ' + tail : ''), sub };
}
const ago = m => m < 60 ? m + ' min' : m < 48 * 60 ? Math.round(m / 60) + ' h' : Math.round(m / 1440) + ' days';

// ---------- news ----------
const GN = ['', 'small', 'moderate', 'strong', 'severe', 'extreme'];
const stamp = s => { const m = String(s || '').match(/(\d{4}) (\w{3}) (\d{1,2}) (\d\d)(\d\d) UTC/); return m && MON.includes(m[2]) ? Date.UTC(+m[1], MON.indexOf(m[2]), +m[3], +m[4], +m[5]) : NaN; };
function readAlerts(j) {
  const all = j.map(x => { const m = String(x.message || ''), f = k => (m.match(new RegExp(k + ':\\s*([^\\r\\n]+)')) || [])[1]; return { m, f, code: f('Message Code') || '', no: f('Serial Number'), at: utc(x.issue_datetime) }; }).filter(x => x.at);
  const off = new Set(); for (const x of all) if (/^CANCEL /m.test(x.m)) { off.add(x.code + (x.f('Cancel Serial Number') || '').trim()); x.cancel = true; }
  return all.filter(x => !x.cancel && !off.has(x.code + (x.no || '').trim())).sort((a, b) => b.at - a.at);
}
// which day a day number in NOAA's text means: the one nearest to the issue time
function dayOf(d, mon, issued) {
  const t = new Date(issued); let best = null;
  for (let k = -1; k <= 1; k++) { const x = Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + k, +d), y = new Date(x); if (y.getUTCDate() !== +d || mon && MON[y.getUTCMonth()] !== mon) continue; if (best === null || Math.abs(x - issued) < Math.abs(best - issued)) best = x; }
  return best;
}
function days(s, issued) {                   // [{t, lead}] every "25 Dec", "26-27 Dec" or "Dec 25" with the words just before it
  const out = [], M = MON.join('|'), re = new RegExp(`(\\d{1,2})(?:\\s*(?:-|and|to|\\/)\\s*(\\d{1,2}))?\\s+(${M})\\b|\\b(${M})\\s+(\\d{1,2})\\b`, 'g');
  for (const m of s.matchAll(re)) {
    const mon = m[3] || m[4], lead = s.slice(Math.max(0, m.index - 28), m.index).toLowerCase();
    for (const d of [m[1] || m[5], m[2]]) if (d) { const t = dayOf(d, mon, issued); if (t !== null) out.push({ t, lead }); }
  }
  return out;
}
function readTalk(s) {
  const issued = stamp((s.match(/:Issued:\s*([^\n]+)/) || [])[1]), part = {};
  const body = s.replace(/\r/g, '').split('\n').filter(l => !/^[:#]/.test(l)).join('\n');
  let sec = '', sub = '';
  for (const l of body.split('\n')) {
    const q = l.trim(); if (/^(Solar Activity|Energetic Particles?|Solar Wind|Geospace)$/i.test(q)) { sec = q.toLowerCase().replace(/s$/, ''); sub = ''; continue; }
    if (/^\.\s*24/i.test(q)) { sub = 'past'; continue; } if (/^\.\s*Forecast/i.test(q)) { sub = 'next'; continue; }
    if (sec && sub && q) (part[sec + ' ' + sub] ||= []).push(q);
  }
  for (const k in part) part[k] = part[k].join(' ');
  return Number.isFinite(issued) && part['solar wind next'] ? { issued, part } : null;
}
const lines = s => (s || '').split(/(?<=[.!?])\s+(?=[A-Z])/).filter(Boolean);
const NOT = /^\s*(no|none|without)\b|\bno (other |significant |additional |new |further |obvious |clear )*(earth|cme|transient|recurrent)|\bnot (expected|anticipated|earth|likely|believed|forecast)|\b(miss|missed|unlikely|ruled out|away from earth|behind earth|ahead of earth|farside)\b/i;
function cause(talk, now) {                  // what NOAA's forecasters name as the driver: a coronal hole stream, an eruption, or neither
  const { part, issued } = talk, today = Math.floor(now / DAY) * DAY, out = {};
  const next = [...lines(part['solar wind next']), ...lines(part['geospace next'])], past = lines(part['solar wind past']);
  const isHole = x => /CH[ \/]?HSS|coronal hole|high[- ]speed stream|\bHSS\b/i.test(x), isCme = x => /\bCMEs?\b|coronal mass/i.test(x);
  const holes = next.filter(x => isHole(x) && !NOT.test(x));
  if (holes.length) {
    const on = past.some(x => isHole(x) && !NOT.test(x)), all = holes.flatMap(x => days(x, issued)), end = all.filter(d => /(through|until|thru)( \w+)?( \w+)?\s*$/.test(d.lead)).map(d => d.t), begin = all.filter(d => !/(through|until|thru)( \w+)?( \w+)?\s*$/.test(d.lead)).map(d => d.t).filter(t => t >= today);
    if (on && !(end.length && Math.max(...end) < today)) out.hole = { on: true, end: end.length ? Math.max(...end) : null };
    else if (!on && begin.length) out.hole = { on: false, from: Math.min(...begin) };
  }
  const hit = next.map((x, i) => ({ x, after: next[i + 1] || '' })).filter(o => isCme(o.x) && !NOT.test(o.x) && !/diminish|wan(e|ing)|subsid|linger|effects are expected to continue/i.test(o.x));
  for (const { x, after } of hit) {          // arrival days only: a day after "from", "left" or "erupted" is when it left the Sun
    const d = days(x, issued).filter(o => o.t >= today && !/((from|of|the)( \w+)?|(left|erupted|launched|lifted|occurred|observed)( \w+){0,4})\s*$/.test(o.lead)).map(o => o.t);
    if (!d.length) continue;
    const soft = /chance|possib|\bmay\b|might|could|glanc|\bif\b|weak|confidence|uncertain/i.test(x.replace(/\d+ May|May \d+/g, '').replace(/chance (for|of) (an? )?(isolated |occasional )*(G\d|active|storm)[^,.]*/gi, '')) || /confidence[^.]*\blow|low(er)? confidence|uncertain/i.test(after);
    if (!out.cme || out.cme.soft && !soft) out.cme = { from: Math.min(...d), soft };
  }
  out.none = /\bno (?:\w+ )?earth[- ]directed (?:CMEs?|coronal)/i.test(part['solar activity past'] || '');
  return out;
}
const UTCWD = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' });
const wd = t => UTCWD.format(t).replace(',', '');
// c: { town, need, tz, kp: [{t, kp, type}] }. Returns [{b, s}] most pressing first
function news(D, c, now) {
  const out = [], F = o => new Intl.DateTimeFormat('en-US', Object.assign({ timeZone: c.tz }, o)), key = t => F({ year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);
  const clock = (t, at = '') => {             // "11:40 AM", "at midnight", "Thu at 3 PM" when more than 12 hours off. NOAA ends its warnings at :59
    if (new Date(t).getUTCMinutes() === 59) t += MIN;
    const day = Math.abs(t - now) > 12 * HOUR ? F({ weekday: 'short' }).format(t) + ' ' : '', h = F({ hour: 'numeric', minute: '2-digit' }).format(t).replace(':00', '');
    const w = day + (at ? at + ' ' : '') + (/^12\sAM$/.test(h) ? 'midnight' : h); return at ? w[0].toUpperCase() + w.slice(1) : w;
  };
  const fit = k => k >= c.need ? '' : ` ${c.town} needs about Kp ${c.need}.`;
  if (D.alerts) {
    const A = readAlerts(D.alerts), sud = A.find(x => /^(SUMSUD|MSISUD)$/.test(x.code) && now - x.at < 12 * HOUR);
    if (sud) out.push({ hit: true, b: "Something just hit Earth's magnetic field", s: `${clock(stamp(sud.f('Observed')) || sud.at, 'at')}. Often the front of a solar eruption, and aurora can jump in the hours after.` });
    const warn = {}; for (const x of A) { const k = (x.code.match(/^WARK0?(\d)/) || [])[1]; if (k && !warn[k]) warn[k] = { k: +k, from: stamp(x.f('Valid From')), to: stamp(x.f('Now Valid Until') || x.f('Valid To')), at: x.at }; }
    const w = Object.values(warn).filter(x => x.to >= now && x.k >= 4).sort((a, b) => b.k - a.k)[0];
    if (w) out.push({ b: (w.k >= 5 ? 'Storm warning' : `Kp ${w.k} expected`) + ' until ' + clock(w.to), s: (w.k >= 7 ? `NOAA expects Kp ${w.k} or higher.` : w.k >= 5 ? `NOAA expects about Kp ${w.k}.` : "NOAA's warning is still on.") + fit(w.k) });
    const got = A.map(x => ({ k: +(x.code.match(/^ALTK0?(\d)/) || [])[1], t: stamp(x.f('Threshold Reached')) || x.at })).filter(x => x.k >= 5 && now - x.t < DAY).sort((a, b) => b.k - a.k || b.t - a.t)[0];
    if (got) out.push({ b: `Kp ${got.k} ${now - got.t < 3 * HOUR ? 'reached' : 'earlier'}`, s: `${clock(got.t, 'at')}. A ${GN[got.k - 4]} storm.` });
    const W = A.find(x => /^WATA/.test(x.code));
    if (W) {                                  // a UTC day in NOAA's watch starts in our afternoon or evening, so it is the night that starts the day before
      const L = [...W.m.matchAll(/\b([A-Z][a-z]{2}) (\d{1,2})\s*:\s*G(\d)/g)].map(m => ({ t: dayOf(m[2], m[1], W.at), g: +m[3] })).filter(x => x.t !== null && x.t + 16 * HOUR > now)
        .filter(x => { const r = (c.kp || []).filter(k => k.type !== 'l' && k.t >= x.t && k.t < x.t + DAY && k.t + 3 * HOUR > now); return !r.length || Math.max(...r.map(k => k.kp)) >= 4.5; });   // NOAA's newer Kp forecast has backed off, or that part is over
      if (L.length) { const g = Math.max(...L.map(x => x.g)), n = L.filter(x => x.g === g).map(x => { const eve = x.t - 6 * HOUR, nm = window.nightName(eve, c.tz, now); return nm === 'Tonight' || nm === 'This morning' ? nm.toLowerCase() : F({ weekday: 'short' }).format(eve) + ' night'; });
        out.push({ b: `${GN[g][0].toUpperCase() + GN[g].slice(1)} storm possible ${n.join(' and ')}`, s: `NOAA's watch, G${g}: about Kp ${g + 4}.` + fit(g + 4) }); }
    }
  }
  const talk = D.talk && readTalk(D.talk), old = talk && now - talk.issued > 26 * HOUR;
  if (talk && !old) {
    const q = cause(talk, now);
    const landed = q.cme && q.cme.from <= now && out.some(x => x.hit);
    if (q.cme && !landed) out.push({ b: q.cme.soft ? 'A solar eruption might reach Earth' : 'A solar eruption is due to reach Earth', s: `Around ${wd(q.cme.from)}.${q.cme.soft ? " NOAA isn't sure of it." : ''}` });
    if (q.hole) out.push(q.hole.on ? { b: 'Fast solar wind from a coronal hole', s: `Passing Earth now.${q.hole.end ? ` NOAA expects it through ${wd(q.hole.end)}.` : ''}` }
      : { b: 'Fast solar wind is coming', s: `Around ${wd(q.hole.from)}, from a coronal hole. Aurora usually picks up with it.` });
    if (!q.cme && q.none) out.push({ b: 'No new eruption aimed at Earth', s: "As of NOAA's last forecast." });
  }
  if (Array.isArray(D.flares)) {
    const f = D.flares.filter(x => now - utc(x.max_time) < DAY && /^[MX]/.test(x.max_class || '')).sort((a, b) => b.max_xrlong - a.max_xrlong)[0];
    if (f) out.push({ b: `${f.max_class[0] === 'X' ? 'Big' : 'Medium'} solar flare, ${f.max_class}`, s: `${clock(utc(f.max_time), 'at')}. A flare alone brings no aurora. An eruption with it can, 1 to 3 days later.` });
  }
  if (D.outlook) {
    const min = Math.max(4, c.need), from = Math.max(now + 3 * DAY, ...(c.kp || []).filter(k => k.type !== 'l').map(k => k.t + 3 * HOUR));
    const b = [...D.outlook.matchAll(/^(\d{4}) (\w{3}) (\d\d)\s+\d+\s+\d+\s+(\d+)\s*$/gm)].map(m => ({ t: Date.UTC(+m[1], MON.indexOf(m[2]), +m[3]), k: +m[4] })).find(x => x.t >= from && x.k >= min);
    if (b) out.push({ b: `Next likely bump: around ${wd(b.t)}`, s: `Kp ${b.k} in NOAA's 27-day outlook, a rough guess.` });
  }
  return { items: out, issued: talk ? talk.issued : null, old, talk };
}

// ---------- the page ----------
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let box = null, ctx = null, got = {}, when = {}, busy = {}, on = false, sample = null, open = {};
function load(names, maxAge) {
  if (sample) return;
  for (const k of names) {
    if (busy[k] || Date.now() - (when[k] || 0) < maxAge) continue;
    busy[k] = true; const ab = new AbortController(), tm = setTimeout(() => ab.abort(), 15000);
    fetch(B + FEEDS[k], { signal: ab.signal }).then(r => { if (!r.ok) throw new Error(r.status); return /json$/.test(FEEDS[k]) ? r.json() : r.text(); }).then(v => { got[k] = v; }, () => { got[k] ??= null; })   // a failed refresh keeps the last copy; its age decides
      .finally(() => { clearTimeout(tm); when[k] = Date.now(); busy[k] = false; render(); });
  }
}
const safe = (f, x) => { try { return x ? f(x) : null; } catch (e) { return null; } };
function table(rows, ground, power, j) {
  const r = rows.slice(-10), v = mean(r.map(x => x.v)), bz = mean(r.map(x => x.bz)), bt = mean(r.map(x => x.bt).filter(Number.isFinite)), n = mean(r.map(x => x.n));
  const L = [['Speed', `${Math.round(v)} km/s`, v < 400 ? 'Slow to normal' : v < 500 ? 'A bit fast' : v < 700 ? 'Fast' : 'Very fast'],
    ['Direction (Bz)', `${bz.toFixed(1).replace('-', '−')} nT`, bz > 1 ? 'North: shuts aurora down' : bz > -2 ? 'Near zero: little gets in' : bz > -5 ? 'South: some gets in' : bz > -10 ? 'South: good for aurora' : 'Far south: great for aurora'],
    ['Field strength (Bt)', `${bt.toFixed(1)} nT`, bt < 8 ? 'Normal' : bt < 15 ? 'Raised' : 'Strong'], ['Density', `${n.toFixed(1)} per cm³`, n < 3 ? 'Thin' : n < 10 ? 'Normal' : 'Dense'],
    ['Kp this wind can drive', `${j.a.toFixed(1)} now, ${j.b.toFixed(1)} next`, `${ctx.town} needs about ${ctx.need}`]];
  if (ground && Date.now() - ground.t < HOUR) L.push(['Kp measured on the ground', ground.kp.toFixed(1), 'Last 3 hours']);
  if (power && Date.now() - power.t < HOUR) L.push(['Aurora power, north', `${power.gw} GW`, 'Whole Arctic, NOAA model']);
  return L.map(([a, b, d]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td><td>${esc(d)}</td></tr>`).join('');
}
function render() {
  if (!box || !ctx) return;
  const now = Date.now(), G = sample ? sample(now, ctx) : got, tm = o => new Intl.DateTimeFormat('en-US', Object.assign({ timeZone: ctx.tz }, o));
  const clock = t => tm({ hour: 'numeric', minute: '2-digit' }).format(t);
  let h = '';
  // right now
  if (G.wind === undefined) h += '<div class="now off"><b>Reading the solar wind...</b></div>';
  else {
    const rows = safe(readWind, G.wind), ground = safe(readGround, G.ground), power = safe(readPower, G.power), j = judge(rows, ground, ctx.need, now);
    const sky = ctx.sky(now), sun = Moon.sunAltitude(new Date(now), ctx.at[0], ctx.at[1]); let dark = null;
    if (sun > -6) for (let t = now, up = true; t < now + DAY && dark === null; t += 10 * MIN) { const a = Moon.sunAltitude(new Date(t), ctx.at[0], ctx.at[1]); if (a < -8) dark = t; }
    const w = words(j, { town: ctx.town, need: ctx.need, sun, dark, cloud: sky ? sky.cloud : null, spot: sky ? sky.name : null, clock });
    const live = !['none', 'stale'].includes(j.state);
    h += `<div class="now ${w.cls}"><small>Right now${sample ? ' · SAMPLE DATA' : ''}</small><b>${esc(w.head)}</b><p>${esc(w.sub)}</p>${live ? `<small>Solar wind measured ${j.age} min ago, ${j.arrives > now ? 'reaches' : 'reached'} Earth about ${esc(clock(j.arrives))}.</small>` : ''}</div>`;
    if (live) h += `<details data-k="n"${open.n ? ' open' : ''}><summary>The numbers</summary><table>${table(rows, ground, power, j)}</table><p>10-minute averages from NOAA's satellite about a million miles toward the Sun. This line doesn't change the ratings, which use NOAA's forecast for the whole night.</p></details>`;
  }
  // news
  h += '<h3>Solar news</h3>';
  if (NEWS.some(k => G[k] === undefined)) h += '<p>Loading NOAA\'s forecast...</p>';
  else {
    let N = { items: [] }; const D = Object.assign({}, G);
    try { N = news(D, ctx, now); } catch (e) { for (const k of NEWS) { try { const x = news({ [k]: D[k] }, ctx, now); N.items.push(...x.items); if (k === 'talk') Object.assign(N, { issued: x.issued, old: x.old, talk: x.talk }); } catch (e2) {} } }   // one odd feed must not take the rest down
    const miss = !N.talk || N.old;
    if (N.items.length) h += '<ul class="news">' + N.items.map(x => `<li><b>${esc(x.b)}</b><span>${esc(x.s)}</span></li>`).join('') + '</ul>';
    else if (!miss) h += '<p>Nothing special on the way.</p>';
    if (miss) h += `<p class="amber">${N.old ? "NOAA's forecast text is more than a day old, so it's left out." : "NOAA's forecast text isn't loading right now."}</p>`;
    if (N.talk) h += `<details data-k="t"${open.t ? ' open' : ''}><summary>NOAA's own words</summary>${[['Sun', 'solar activity next'], ['Solar wind', 'solar wind next'], ['Aurora activity', 'geospace next']].filter(x => N.talk.part[x[1]]).map(x => `<p><b>${x[0]}.</b> ${esc(N.talk.part[x[1]])}</p>`).join('')}<p>Days are in UTC.</p></details>`;
    h += `<p>${N.issued ? `From NOAA's forecast of ${esc(tm({ weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(N.issued))}. ` : ''}More: <a href="https://www.spaceweather.gov/products/forecast-discussion" target="_blank" rel="noopener">NOAA forecast</a>, <a href="https://www.solarham.com/" target="_blank" rel="noopener">SolarHam</a></p>`;
  }
  if (h !== box._h) { box._h = h; box.innerHTML = h; }
}
function tick() { if (on && !document.hidden) { load(LIVE, 110e3); load(NEWS, 10 * MIN); render(); } }
function show(el, visible, c) {
  if (!box) {
    box = el; const s = new URLSearchParams(location.search).get('sun'); if (s && SAMPLES[s]) sample = SAMPLES[s];
    box.addEventListener('toggle', e => { const k = e.target.dataset && e.target.dataset.k; if (k) { open[k] = e.target.open; box._h = null; } }, true);
    setInterval(tick, 30e3); document.addEventListener('visibilitychange', tick);
  }
  ctx = c; on = visible; if (on) tick();
}

// ---------- sample data for testing ----------
const iso = t => new Date(t).toISOString().slice(0, 19), U = t => { const d = new Date(t); return `${d.getUTCFullYear()} ${MON[d.getUTCMonth()]} ${String(d.getUTCDate()).padStart(2, '0')} ${iso(t).slice(11, 16).replace(':', '')} UTC`; }, dm = t => { const d = new Date(t); return `${String(d.getUTCDate()).padStart(2, '0')} ${MON[d.getUTCMonth()]}`; };
function make(early, late, o = {}) {         // [speed, by, bz, density] for the first and second half hour
  return now => {
    const lag = (o.lag || 5) * MIN, wind = [['time_tag', 'speed', 'density', 'temperature', 'bx', 'by', 'bz', 'bt', 'vx', 'vy', 'vz', 'propagated_time_tag']];
    for (let i = 55; i >= 0; i--) { const t = Math.floor((now - lag) / MIN) * MIN - i * MIN, w = i >= 25 ? early : late, z = Math.sin(i) * 0.3; wind.push([iso(t) + 'Z', w[0], w[3], 1e5, 1, w[1], w[2] + z, Math.hypot(1, w[1], w[2]), -w[0], 0, 0, iso(t + 1.5e6 / w[0] * 1000) + 'Z']); }
    const msg = (code, no, at, body) => ({ product_id: code, issue_datetime: iso(at).replace('T', ' ') + '.000', message: `Space Weather Message Code: ${code}\r\nSerial Number: ${no}\r\nIssue Time: ${U(at)}\r\n\r\n${body}` }), k = o.k || 0;
    const alerts = k ? [msg('ALTK0' + k, 1, now - HOUR, `ALERT: Geomagnetic K-index of ${k} \nThreshold Reached: ${U(now - HOUR)}\nActive Warning: YES`), msg('WARK0' + k, 2, now - 2 * HOUR, `WARNING: Geomagnetic K-index of ${k} expected \nValid From: ${U(now - 2 * HOUR)}\nValid To: ${U(now + 6 * HOUR)}`)] : [];
    if (o.hit) alerts.push(msg('SUMSUD', 3, now - 3 * HOUR, `SUMMARY: Geomagnetic Sudden Impulse\nObserved: ${U(now - 3 * HOUR)}\nDeviation: 60 nT`));
    return { wind, ground: [{ time_tag: iso(now - 3 * MIN), estimated_kp: o.g || 1 }], power: `${iso(now - 5 * MIN).slice(0, 16).replace('T', '_')}    x    ${o.gw || 12}    10\n`, alerts,
      talk: `:Issued: ${U(now - 4 * HOUR)}\nSolar Activity\n.24 hr Summary...\n${o.hit ? 'An X1.2 flare was observed.' : 'No Earth-directed CMEs were observed.'}\n.Forecast...\nLow levels.\nSolar Wind\n.24 hr Summary...\nNominal.\n.Forecast...\n${o.hit ? `Strong enhancements are expected on ${dm(now + 12 * HOUR)} due to CME arrival.` : o.talk ? o.talk(now) : 'Nominal levels are expected.'}\nGeospace\n.24 hr Summary...\nQuiet.\n.Forecast...\nSee above.\n`,
      flares: o.hit ? [{ max_time: iso(now - 20 * HOUR) + 'Z', max_class: 'X1.2', max_xrlong: 1.2e-4 }] : [], outlook: '' };
  };
}
const Q0 = [330, 2, 1.5, 4], S0 = [420, 3, -3, 5], A0 = [540, 3, -4.2, 4], X0 = [720, 8, -18, 14];
const SAMPLES = { quiet: make(Q0, Q0), short: make(S0, S0, { g: 2.3, gw: 22 }), rising: make(Q0, A0, { g: 1.7, gw: 30, talk: n => `A CH HSS is expected on ${dm(n + DAY)}.` }), active: make(A0, A0, { g: 4.3, gw: 48, k: 5 }), storm: make(X0, X0, { g: 7.3, gw: 140, k: 7, hit: 1 }),
  easing: make(A0, Q0, { g: 4, gw: 35 }), stale: make(A0, A0, { lag: 55 }), dead: () => ({ wind: null, ground: null, power: null, alerts: null, talk: null, flares: null, outlook: null }) };
return { show, _: { windKp, readWind, readGround, readPower, judge, words, readAlerts, readTalk, cause, news, days, SAMPLES } };
})();
if (typeof module !== 'undefined') module.exports = Sun; else window.Sun = Sun;
