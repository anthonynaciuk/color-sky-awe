// How a night is rated: clouds, darkness, moon and Kp in, a score and a verdict out. Shared by the app (app.js) and by the
// alerts (tools/alerts.js, run in GitHub Actions), so an alert and the app can't disagree. No page access in here.
// window.Rater(region, grids, kp, spots, moon, test) returns the functions for one region; give it cloud frames with setFrames.
window.Rater = (RG, G, KP, SPOTS, Moon, TEST = {}) => {
const GW = G.grid.w, GH = G.grid.h, [X0, Y0, X1, Y1] = G.bbox;
const NEW = !!RG.radiusKm, GOOD = RG.goodKp, AREAS = RG.areas || null;   // NEW: a radius around a town, with computed spots
const H_MS = 3600e3;
const { clear: CLEAR, perfect: PERFECT } = RG.sky || { clear: 25, perfect: 15 };   // cloud % that counts as clear (no hatching, outline allowed) and as a perfect sky. Alaska's: README, "Clouds in Alaska"
const DARK = Uint8Array.from(atob(G.dark), c => c.charCodeAt(0));
const fmt = o => new Intl.DateTimeFormat('en-US', Object.assign({ timeZone: RG.tz }, o));
const F_H23 = fmt({ hour: 'numeric', hourCycle: 'h23' }), F_KEY = fmt({ year: 'numeric', month: '2-digit', day: '2-digit' });
let FRAMES = [];                            // [{t, a: Uint8Array}] sorted by time
const areaOf = s => s.area || (AREAS ? AREAS[0].id : null);

// lowest Kp that can rate Good at a place. Bands run north to south; a band covers everything north of its line,
// and past the ends of the line its last latitude holds.
function goodAt(lat, lon) {
  for (const b of RG.bands || []) {
    const [[la, lo], [lb, lp]] = b.line, w = Math.max(0, Math.min(1, (lon - lo) / (lp - lo)));
    if (lat >= la + (lb - la) * w) return b.goodKp;
  }
  return GOOD;
}

// ---------- clouds and grids ----------
const cloudCache = new Map();
function cloudAt(ms) {                      // cloud % grid at a time, linear between forecast frames
  if (cloudCache.has(ms)) return cloudCache.get(ms);
  if (TEST.cloud != null) { const o = new Float32Array(GW * GH).fill(TEST.cloud); cloudCache.set(ms, o); return o; }
  const i = FRAMES.findIndex(f => f.t >= ms);
  let a, b, w = 0;
  if (i === 0) a = b = FRAMES[0];
  else if (i < 0) a = b = FRAMES[FRAMES.length - 1];
  else { a = FRAMES[i - 1]; b = FRAMES[i]; w = (ms - a.t) / (b.t - a.t); }
  const out = new Float32Array(GW * GH);
  for (let j = 0; j < out.length; j++) out[j] = a.a[j] * (1 - w) + b.a[j] * w;
  if (cloudCache.size > 40) cloudCache.delete(cloudCache.keys().next().value);
  cloudCache.set(ms, out); return out;
}
function sample(arr, fx, fy) {              // bilinear, fx/fy 0..1 across the map
  const x = Math.max(0, Math.min(GW - 1.001, fx * GW - 0.5)), y = Math.max(0, Math.min(GH - 1.001, fy * GH - 0.5));
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, k = j * GW + i;
  return arr[k] * (1 - u) * (1 - v) + arr[k + 1] * u * (1 - v) + arr[k + GW] * (1 - u) * v + arr[k + GW + 1] * u * v;
}
function merc(lat, lon) {
  const X = lon * 20037508.34 / 180, Y = Math.log(Math.tan((90 + lat) * Math.PI / 360)) * 6378137;
  return [(X - X0) / (X1 - X0), (Y1 - Y) / (Y1 - Y0)];
}

// ---------- timeline: night hours (5 PM to 7 AM local time) for up to 5 nights ----------
function timeline(at = Date.now()) {
  const now = Math.floor(at / H_MS) * H_MS, last = Math.max(FRAMES[FRAMES.length - 1].t, now + 20 * H_MS), SL = [], NIGHTS = [];
  for (let t = now; t <= Math.min(last, now + 6 * 24 * H_MS); t += H_MS) {
    const h = +F_H23.format(t); if (h > 7 && h < 17) continue;
    const key = F_KEY.format(t - 12 * H_MS);
    let nt = NIGHTS[NIGHTS.length - 1];
    if (!nt || nt.key !== key) { if (NIGHTS.length === 5) break; nt = { key, first: SL.length, eve: t - 12 * H_MS }; NIGHTS.push(nt); }
    nt.last = SL.length; SL.push({ t, n: NIGHTS.length - 1 });
  }
  return { SL, NIGHTS };
}

// ---------- scores ----------
const KPR = (KP.rows || []).map(r => ({ t: Date.parse(r[0] + ':00Z'), kp: r[1], type: r[2] })).sort((a, b) => a.t - b.t);
function kpRow(ms) { let v = null; for (const r of KPR) { if (r.t <= ms) v = r; else break; } return v || KPR[0] || { kp: 0, type: 'o' }; }
const kpAt = ms => TEST.kp ?? kpRow(ms).kp;
// 0 in daylight and bright twilight (sun above -6 degrees), 1 once it is properly dark (below -12)
const nightAt = ms => NEW ? Math.max(0, Math.min(1, (-Moon.sunAltitude(new Date(ms), RG.center[0], RG.center[1]) - 6) / 6)) : 1;
const north = lat => 1000 / Math.cos(lat * Math.PI / 180) / (Y1 - Y0);     // one km north, as a share of the map height
function pointAt(ms, lat, lon, s) {
  const [fx, fy] = merc(lat, lon), cg = cloudAt(ms), comp = !!s && s.view !== undefined, view = comp ? s.view : 1, N = north(lat);
  // computed spots: the aurora sits to the north, so clouds 8 and 16 km north count too
  const cloud = comp ? 0.5 * sample(cg, fx, fy) + 0.3 * sample(cg, fx, fy - 8 * N) + 0.2 * sample(cg, fx, fy - 16 * N) : sample(cg, fx, fy);
  const dark = (s && s.dark !== undefined ? s.dark : sample(DARK, fx, fy) / 250) * nightAt(ms);
  const clear = Math.max(0, 1 - cloud / 100), kp = kpAt(ms);
  const alt = Moon.altitude(new Date(ms), lat, lon), ill = Moon.illumination(new Date(ms)).fraction;
  const moonBright = alt > 0 ? ill * Math.min(1, Math.sin(alt * Math.PI / 180) * 2.5) : 0;
  return { ms, cloud, dark, view, score: Math.round(100 * clear * dark * view), kp, good: goodAt(lat, lon), moonAlt: alt, moonIll: ill, moonBright };
}
const STEPS = ["Won't see it", 'Long shot', 'Fair', 'Good', 'Exceptional'];
const ADVICE = {
  see:   ['Stay home.', "Only if you're already somewhere dark.", 'Worth a short drive.', 'Go to the best spot in your drive time.', 'Drop everything and go.'],
  photo: ['No shot.', 'Not worth a print-quality trip.', 'Fine for practice. Keep it close.', 'Worth the drive for a keeper.', 'Once-a-season night. Drive to the best spot.']
};
function outlook(p, goal = 'see') {
  const k = Math.max(0, Math.min(9, Math.round(p.kp)));
  if (NEW) return outlookNew(p, goal, k);
  const kk = Math.min(9, k + Math.max(0, 3 - p.good));   // where Good starts at Kp 2, each Kp counts one step more
  const kpf = goal === 'photo' ? [0.1,0.18,0.3,0.5,0.68,0.85,0.95,1,1,1][kk] : [0.2,0.3,0.45,0.65,0.8,0.92,1,1,1,1][kk];
  const v = goal === 'photo' ? kpf * (p.score / 100) * (1 - 0.45 * p.moonBright)
    : kpf * Math.max(0, 1 - p.cloud / 100) * (0.5 + 0.5 * p.dark) * (0.5 + 0.5 * p.view) * (1 - 0.2 * p.moonBright);   // clouds and weak aurora decide; light and moon only soften
  let i = v < 0.12 ? 0 : v < 0.3 ? 1 : v < 0.5 ? 2 : v < 0.72 ? 3 : 4;
  const fine = p.cloud <= PERFECT;
  if (k < p.good || (k === p.good && !fine)) i = Math.min(i, 2);   // Good starts at the band's Kp, and right at that Kp only under a perfect sky,
  else if (goal !== 'photo' && fine && p.dark >= 0.7 && p.view >= 0.5) i = Math.max(i, 3);   // where a bright moon doesn't take it away
  if (goal !== 'photo') {                   // Exceptional needs strong aurora: Kp 4 and below top out at Good,
    const perfect = p.cloud <= PERFECT && p.dark >= 0.9 && p.moonBright < 0.25;   // Kp 5-6 need a perfect night, Kp 7+ as scored
    if (k <= 4 || (k <= 6 && !perfect)) i = Math.min(i, 3);
  }
  return { i, word: STEPS[i], advice: ADVICE[goal][i] };
}
// Regions farther south need a higher Kp. Good: at least the region's Kp (Edmonton 4, Revelstoke 5) and clear sky
// at a dark spot with an open view north; below that Kp never better than Fair. Exceptional: one Kp higher on a perfect night.
function outlookNew(p, goal, k) {
  const kpf = [0.1, 0.2, 0.3, 0.45, 0.65, 0.8, 0.92, 1][Math.max(0, Math.min(7, k - GOOD + 4))], clear = Math.max(0, 1 - p.cloud / 100);
  const v = goal === 'photo' ? kpf * (p.score / 100) * (1 - 0.45 * p.moonBright)
    : kpf * clear * (0.5 + 0.5 * p.dark) * (0.5 + 0.5 * p.view) * (1 - 0.2 * p.moonBright);
  let i = v < 0.12 ? 0 : v < 0.24 ? 1 : v < 0.5 ? 2 : v < 0.72 ? 3 : 4;
  const spot = p.cloud < CLEAR && p.dark >= 0.5 && p.view >= 0.5;                                  // a clear, dark hole that opens north
  const perfect = p.cloud <= 15 && p.dark >= 0.85 && p.view >= 0.7 && p.moonBright < 0.25;
  if (goal !== 'photo' && k >= GOOD && spot) i = Math.max(i, 3);
  if (k < GOOD || !spot) i = Math.min(i, 2);
  if (k <= GOOD || (k <= GOOD + 3 && !perfect)) i = Math.min(i, 3);
  if (goal !== 'photo' && k > GOOD && perfect) i = 4;
  return { i, word: STEPS[i], advice: ADVICE[goal][i] };
}

function milesFrom(la, lo, lat, lon) {
  const r = Math.PI / 180, a = la * r, b = lat * r, dl = (lon - lo) * r;
  return Math.acos(Math.min(1, Math.sin(a) * Math.sin(b) + Math.cos(a) * Math.cos(b) * Math.cos(dl))) * 3958.8;
}
// highest score first. Computed spots: nearer to the area's town wins a near tie (one point per 13 km, by road where known), and in an area that spans
// two Kp bands a spot whose level isn't reached drops behind
const worth = (s, p) => p.score - (s.view === undefined ? 0 : (s.km ?? milesFrom(...(AREAS ? AREAS.find(a => a.id === areaOf(s)).at : RG.center), s.lat, s.lon) * 1.609344) / 13)
  - (NEW ? 0 : 10 * Math.max(0, p.good - Math.round(p.kp)));
// every spot of an area (or of the whole region) at one hour, best first. The first one carries the verdict on top of the app.
const ranked = (ms, area) => SPOTS.filter(s => !area || areaOf(s) === area.id).map(s => ({ s, p: pointAt(ms, s.lat, s.lon, s) })).sort((a, b) => worth(b.s, b.p) - worth(a.s, a.p));
return { DARK, CLEAR, PERFECT, setFrames: f => { FRAMES = f; cloudCache.clear(); }, frames: () => FRAMES, goodAt, cloudAt, sample, merc, timeline, KPR, kpRow, kpAt, nightAt, pointAt, outlook, STEPS, milesFrom, areaOf, worth, ranked };
};

// ---------- what people call a night ----------
// A night runs from the evening into the next morning. Someone still up at 1 AM calls it tonight. From 3 AM on, tonight is the evening ahead,
// and what is left of the running night is this morning. eve: any time on the evening's date.
window.nightName = (eve, tz, now = Date.now()) => {
  const day = t => { const p = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(t).split('-'); return Date.UTC(p[0], p[1] - 1, p[2]) / 864e5; };
  return { '-1': 'This morning', 0: 'Tonight', 1: 'Tomorrow' }[day(eve) - day(now - 3 * 36e5)] || null;   // null: say the weekday
};

// ---------- alerts: what people can pick, the ntfy topic for each pick, and what an alert says ----------
// Anyone can read this file, and anyone who knows a topic name can read it or post to it on ntfy.sh.
window.Alerts = (() => {
  const RATINGS = { good: 3, exceptional: 4 }, KPS = [4, 5, 6, 7, 8, 9], PREFIX = 'colorsky-8r4t';   // changing PREFIX cuts everybody off
  const name = (rating, kp) => [rating, kp && 'kp' + kp].filter(Boolean).join('-');
  // all picks: a rating, a Kp level, or both (20 of them)
  const PICKS = [...Object.keys(RATINGS).map(rating => ({ rating, kp: 0 })), ...KPS.map(kp => ({ rating: '', kp })), ...Object.keys(RATINGS).flatMap(rating => KPS.map(kp => ({ rating, kp })))];
  const topic = (area, rating, kp, prefix = PREFIX) => [prefix, area, name(rating, kp)].join('-');
  // places an alert can be about: Alaska's areas, and each radius region as a whole
  const places = regions => Object.entries(regions).flatMap(([region, r]) => r.areas ? r.areas.map(area => ({ id: area.id, region, town: area.town, area, good: area.goodKp })) : [{ id: region, region, town: r.town, area: null }]);
  // the hours of tonight, each with the verdict the app shows for it. Hours with the sun less than 9.6 degrees down don't count.
  function hours(R, RG, area, SL) {
    const [la, lo] = area ? area.at : RG.center, low = t => -Moon.sunAltitude(new Date(t), la, lo);
    return SL.filter(x => x.n === 0 && (low(x.t) - 6) / 6 >= 0.6).map(({ t }) => {
      const list = R.ranked(t, area), top = list[0], o = R.outlook(top.p);
      return { t, i: o.i, word: o.word, kp: Math.max(0, Math.min(9, Math.round(top.p.kp))), score: top.p.score, cloud: Math.min(...list.map(x => x.p.cloud)), clear: R.CLEAR, spot: top.s.name };
    });
  }
  // the best hour that meets the pick (rating and Kp in the same hour), or null: no alert tonight
  const match = (hrs, { rating, kp }) => hrs.filter(h => (!rating || h.i >= RATINGS[rating]) && (!kp || h.kp >= kp))
    .reduce((a, b) => !a || b.i - a.i > 0 || b.i === a.i && (b.kp > a.kp || b.kp === a.kp && b.score > a.score) ? b : a, null);
  // as few words as possible
  const text = (h, { rating, kp }, townGood) => rating ? `${h.word} tonight${kp ? ', Kp ' + h.kp : ''}.`
    : `Kp ${h.kp} tonight, ${h.cloud >= 60 ? 'but cloudy' : h.kp < townGood ? 'but weak here' : h.cloud >= (h.clear || 25) ? 'some cloud' : 'clear'}.`;
  return { RATINGS, KPS, PICKS, PREFIX, name, topic, places, hours, match, text };
})();
