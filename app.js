// Aurora viewing pilot. Plain script, no build step.
// Data: window.GRIDS (frame times + darkness), data/clouds.png (hourly NWS cloud frames), window.KP,
// window.SPOTS/ROADS/TOWNS, window.Moon.
// window.REGION (boot.js) says which region is on screen. Alaska is one wide map with several areas (Anchorage,
// Fairbanks and so on) and Kp levels by latitude band; regions with a radiusKm (Revelstoke, Edmonton) are a circle
// around a town with one Kp level, km, and Environment Canada clouds.
{
const G = window.GRIDS, GW = G.grid.w, GH = G.grid.h;
const [X0, Y0, X1, Y1] = G.bbox;
const RG = window.REGION, NEW = !!RG.radiusKm;   // NEW: a radius around a town, with computed spots
const GOOD = RG.goodKp;                     // lowest Kp that can rate Good here (Alaska: south of the bands)
const MW = GW * 10, MH = NEW ? 1160 : Math.round(1548 / 155 * GH);   // map units (the map pictures are stretched to this)
const H_MS = 3600e3, TZ = RG.tz;
const CLEAR = 25;                           // cloud % below which a spot counts as clear (no hatching, outline allowed)
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const fmt = (o) => new Intl.DateTimeFormat('en-US', Object.assign({ timeZone: TZ }, o));
const F_HOUR = fmt({ hour: 'numeric' }), F_H23 = fmt({ hour: 'numeric', hourCycle: 'h23' });
const F_DAY = fmt({ weekday: 'short', month: 'short', day: 'numeric' }), F_WD = fmt({ weekday: 'short' }), F_KEY = fmt({ year: 'numeric', month: '2-digit', day: '2-digit' });
const hourLabel = ms => F_HOUR.format(ms).replace(/\s/g, ' ');
const dayLabel = ms => F_DAY.format(ms).replace(',', '');

// ---------- test overrides: ?sim=clear or ?sim=cloudy, ?kp=6 ----------
const Q = new URLSearchParams(location.search), SIM = Q.get('sim'), KPO = Q.has('kp') ? +Q.get('kp') : null;
const CLO = Q.has('cloud') ? +Q.get('cloud') : SIM === 'clear' ? 5 : SIM === 'cloudy' ? 85 : null, MOO = Q.get('moon');   // ?cloud=30, ?moon=full|dark
if (MOO === 'full' || MOO === 'dark') {
  const ill = Moon.illumination, alt = Moon.altitude;
  Moon.illumination = d => MOO === 'full' ? { fraction: 1, phase: 0.5 } : ill(d);
  Moon.altitude = (d, la, lo) => MOO === 'full' ? Math.max(35, alt(d, la, lo)) : -10;
}

// ---------- state ----------
let S = { tab: 'map', slot: 0, spot: null };

// ---------- Alaska's areas and Kp bands ----------
const AREAS = RG.areas || null, AKEY = 'aurora.area.v1';
let AREA = null;                            // the area the verdict and lists are about; follows the map
if (AREAS) {
  let k = Q.get('area'); try { k ||= localStorage.getItem(AKEY); } catch (e) {}
  AREA = AREAS.find(a => a.id === k) || AREAS[0];
}
const HERE = () => AREA || RG;              // town, center
const areaOf = s => s.area || (AREAS ? AREAS[0].id : null);
const areaSpots = () => AREA ? SPOTS.filter(s => areaOf(s) === AREA.id) : SPOTS;
// lowest Kp that can rate Good at a place. Bands run north to south; a band covers everything north of its line,
// and past the ends of the line its last latitude holds.
function goodAt(lat, lon) {
  for (const b of RG.bands || []) {
    const [[la, lo], [lb, lp]] = b.line, w = Math.max(0, Math.min(1, (lon - lo) / (lp - lo)));
    if (lat >= la + (lb - la) * w) return b.goodKp;
  }
  return GOOD;
}

// ---------- grids ----------
const bytes = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0));
const DARK = bytes(G.dark);
let FRAMES = [];                            // [{t, a: Uint8Array}] sorted by time
function legacyFrames() {                   // first snapshot format: 2 nights x 4 frames in G.clouds
  const starts = { n1: Date.UTC(2026, 11, 23, 3), n2: Date.UTC(2026, 11, 24, 3) };
  return Object.keys(G.clouds).map(k => ({ t: starts[k.slice(0, 2)] + (+k.slice(3) - 3) * H_MS, a: bytes(G.clouds[k]) })).sort((a, b) => a.t - b.t);
}
function framesFromPng(img) {
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const x = c.getContext('2d'); x.drawImage(img, 0, 0);
  const px = x.getImageData(0, 0, c.width, c.height).data, n = GW * GH;
  return G.frames.map((t, f) => { const a = new Uint8Array(n); for (let i = 0; i < n; i++) a[i] = px[(f * n + i) * 4]; return { t: Date.parse(t), a }; });
}
const cloudCache = new Map();
function cloudAt(ms) {                      // cloud % grid at a time, linear between forecast frames
  if (cloudCache.has(ms)) return cloudCache.get(ms);
  if (CLO !== null) { const o = new Float32Array(GW * GH).fill(CLO); cloudCache.set(ms, o); return o; }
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
let SL = [], NIGHTS = [];
const nightDefault = nt => Math.min(nt.last, nt.first + Math.max(0, 22 - Math.max(17, +F_H23.format(SL[nt.first].t))));  // 10 PM
function buildTimeline() {
  const now = Math.floor(Date.now() / H_MS) * H_MS;
  const last = Math.max(FRAMES[FRAMES.length - 1].t, now + 20 * H_MS);
  SL = []; NIGHTS = [];
  for (let t = now; t <= Math.min(last, now + 6 * 24 * H_MS); t += H_MS) {
    const h = +F_H23.format(t); if (h > 7 && h < 17) continue;
    const key = F_KEY.format(t - 12 * H_MS);
    let nt = NIGHTS[NIGHTS.length - 1];
    if (!nt || nt.key !== key) { if (NIGHTS.length === 5) break; nt = { key, first: SL.length, eve: t - 12 * H_MS }; NIGHTS.push(nt); }
    nt.last = SL.length; SL.push({ t, n: NIGHTS.length - 1 });
  }
  NIGHTS.forEach((nt, i) => { nt.label = i === 0 ? 'Tonight' : i === 1 ? 'Tomorrow' : F_WD.format(nt.eve); nt.day = dayLabel(nt.eve); nt.full = i < 2 ? nt.label + ', ' + nt.day : nt.day; });
  const h0 = +F_H23.format(SL[0].t);
  S.slot = (h0 >= 21 || h0 <= 7) ? 0 : nightDefault(NIGHTS[0]);
}

// ---------- scores ----------
const KPR = (window.KP.rows || []).map(r => ({ t: Date.parse(r[0] + ':00Z'), kp: r[1], type: r[2] })).sort((a, b) => a.t - b.t);
function kpRow(ms) { let v = null; for (const r of KPR) { if (r.t <= ms) v = r; else break; } return v || KPR[0] || { kp: 0, type: 'o' }; }
const kpAt = ms => KPO ?? kpRow(ms).kp;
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
const PERFECT = 15;                         // cloud % that still counts as a perfect sky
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
const KPC = ['kp-low', 'kp-mid', 'kp-storm', 'kp-big', 'kp-huge'];
const KPCOL = ['#8FAE97', '#3DDC84', '#FF5FD2', '#A66BFF', '#8A5CFF'];
const KPWORD = ['quiet', 'active', 'strong', 'very strong', 'extreme'];
const kpLevel = kp => { const k = Math.round(kp); return k <= 2 || NEW && k < GOOD ? 0 : k <= 4 ? 1 : k === 5 ? 2 : k === 6 ? 3 : 4; };
const areaGood = () => AREA ? AREA.goodKp ?? goodAt(...AREA.at) : GOOD;     // the level at the area's town
const kpWord = (kp, good = areaGood()) => { const k = Math.round(kp); return k < good && (NEW || k > 2) ? 'weak here' : k >= good && k <= 2 ? 'enough here' : KPWORD[kpLevel(kp)]; };
const kpClass = kp => KPC[kpLevel(kp)];
function glowWord(d) { return d > 0.9 ? 'Very dark' : d > 0.7 ? 'Dark' : d > 0.45 ? 'Some glow' : d > 0.2 ? 'Bright glow' : 'Washed out'; }
function viewWord(h) { return h < 8 ? 'Open north' : h < 14 ? 'Mostly open north' : h < 22 ? 'Partly blocked north' : 'North blocked'; }
function moonNote(p) { return p.moonBright > 0.6 ? ' Bright moon hides faint aurora.' : ''; }
function moonWords(p) {
  const pct = Math.round(p.moonIll * 100);
  if (p.moonAlt <= 0) return `Moon is down (${pct}% lit), so the sky stays dark.`;
  return p.moonBright > 0.6 ? `Moon is ${pct}% lit and up, so faint aurora washes out. Strong displays still show.`
    : p.moonBright > 0.25 ? `Moon is ${pct}% lit and low, a little brightening.` : `Moon is up but thin (${pct}% lit).`;
}
function milesFrom(la, lo, lat, lon) {
  const r = Math.PI / 180, a = la * r, b = lat * r, dl = (lon - lo) * r;
  return Math.acos(Math.min(1, Math.sin(a) * Math.sin(b) + Math.cos(a) * Math.cos(b) * Math.cos(dl))) * 3958.8;
}
const distWords = s => NEW ? `${Math.round(milesFrom(RG.center[0], RG.center[1], s.lat, s.lon) * 1.609344)} km from ${RG.town}` : (a => `${Math.round(milesFrom(...a.at, s.lat, s.lon))} mi from ${a.town}`)(AREAS.find(a => a.id === areaOf(s)));
const isRough = ms => !!G.roughFrom && ms > Date.parse(G.roughFrom);   // nights that only the coarser model covers
const nightSlots = n => SL.slice(NIGHTS[n].first, NIGHTS[n].last + 1);
function bestSlot(n, s) {
  let best = null;                          // computed regions: the hour with the best rating (aurora counts too), then the best score
  for (const sl of nightSlots(n)) { const p = pointAt(sl.t, s.lat, s.lon, s), i = NEW ? outlook(p).i : 0; if (!best || i > best.i || i === best.i && p.score > best.p.score) best = { t: sl.t, p, i }; }
  return best;
}
function nightKp(n) { let m = 0; for (const sl of nightSlots(n)) m = Math.max(m, kpAt(sl.t)); return m; }
// highest score first. Computed spots: nearer wins a near tie (one point per 13 km), and in an area that spans
// two Kp bands a spot whose level isn't reached drops behind
const worth = (s, p) => p.score - (s.view === undefined ? 0 : milesFrom(...(AREA ? AREAS.find(a => a.id === areaOf(s)).at : RG.center), s.lat, s.lon) * 1.609344 / 13)
  - (NEW ? 0 : 10 * Math.max(0, p.good - Math.round(p.kp)));
function kpWords(kp) {
  if (NEW) {
    const d = Math.round(kp) - GOOD, T = RG.town;
    return d <= -3 ? `Too quiet for ${T}.`
      : d === -2 ? `Low for ${T}. At most, a camera may catch a faint glow low in the north.`
      : d === -1 ? `Just short of the Kp ${GOOD} that ${T} needs. A faint arc low in the north is possible from dark spots.`
      : d === 0 ? `Enough for ${T}. Aurora can show in the north and surge higher in bursts.`
      : d === 1 ? `Strong for ${T}. Bright, moving aurora is likely if it clears.`
      : 'Storm. Rare, bright aurora can fill the sky. Go if anywhere is clear.';
  }
  const g = areaGood();
  if (g < 4) {                              // Alaska's two northern bands
    const k = Math.round(kp), T = AREA.town;
    return k < g - 1 ? `Quiet, even for ${T}. At most a faint band low in the north from very dark spots.`
      : k < g ? `Just short of the Kp ${g} that ${T} needs. A faint arc in the north is possible from dark spots.`
      : k === g ? `Enough for ${T} under a perfectly clear sky. A visible arc that can surge overhead.`
      : k < 5 ? `Active for ${T}. Bright, moving aurora likely overhead if it clears.`
      : k < 6 ? 'Strong (G1 storm). Bright aurora overhead and toward the south. Go if you can find clear sky.'
      : 'Storm (G2 or higher). Rare, bright, colorful aurora across the whole sky. Go if anywhere is clear.';
  }
  return kp < 2 ? 'Quiet. At most a faint glow low in the north from very dark spots.'
    : kp < 3 ? 'Low activity. A faint arc low on the northern horizon is possible from dark spots. Cameras see more than eyes.'
    : Math.round(kp) < 4 ? `Active, but just short of the Kp 4 that ${AREA.town} needs. An arc in the north that can surge in bursts.`
    : kp < 5 ? 'Very active. Bright, moving aurora likely overhead if it clears.'
    : kp < 6 ? 'Strong (G1 storm). Bright aurora overhead and toward the south. Worth a drive if you can find clear sky.'
    : 'Storm (G2 or higher). Rare, bright, colorful aurora across the whole sky. Go if anywhere is clear.';
}

// ---------- map ----------
const cv = $('map'), ctx = cv.getContext('2d');
const imgT = new Image(), imgL = new Image(); let ready = false;
const overlayCache = new Map();
let view = { s: 1, tx: 0, ty: 0 }, dpr = 1, cw = 0, ch = 0;

function toMap(lat, lon) { const [fx, fy] = merc(lat, lon); return [fx * MW, fy * MH]; }
let brightPath = null, brightTags = [];     // orange dashes around the brightest city sky (darkness under 0.2)
function buildBright() {
  const f = 3, w = GW * f, hh = GH * f, T = 0.2, sx = MW / w, sy = MH / hh, q = new Float32Array(w * hh);
  for (let j = 0; j < hh; j++) for (let i = 0; i < w; i++) q[j * w + i] = sample(DARK, (i + 0.5) / w, (j + 0.5) / hh) / 250;
  const segs = [], lerp = (a, b) => (T - a) / (b - a);
  for (let j = 0; j < hh - 1; j++) for (let i = 0; i < w - 1; i++) {
    const a = q[j*w+i], b = q[j*w+i+1], c = q[(j+1)*w+i+1], d = q[(j+1)*w+i];
    const e = []; if ((a < T) !== (b < T)) e.push([i + lerp(a, b), j]); if ((b < T) !== (c < T)) e.push([i + 1, j + lerp(b, c)]);
    if ((d < T) !== (c < T)) e.push([i + lerp(d, c), j + 1]); if ((a < T) !== (d < T)) e.push([i, j + lerp(a, d)]);
    for (let m = 0; m + 1 < e.length; m += 2) segs.push([e[m], e[m + 1]]);
  }
  // join the short pieces into whole loops, so the dash pattern runs along the line instead of restarting
  const key = p => p[0].toFixed(3) + ',' + p[1].toFixed(3), adj = new Map(), used = new Uint8Array(segs.length);
  segs.forEach((sg, i) => sg.forEach(p => { const k = key(p); if (!adj.has(k)) adj.set(k, []); adj.get(k).push(i); }));
  brightPath = new Path2D(); brightTags = [];
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue; used[i] = 1;
    const L = [segs[i][0], segs[i][1]]; let cur = segs[i][1];
    for (;;) { const n = (adj.get(key(cur)) || []).find(x => !used[x]); if (n === undefined) break; used[n] = 1; const sg = segs[n]; cur = key(sg[0]) === key(cur) ? sg[1] : sg[0]; L.push(cur); }
    const P = L.map(([x, y]) => [(x + .5) * sx, (y + .5) * sy]);
    let per = 0; for (let k = 1; k < P.length; k++) per += Math.hypot(P[k][0] - P[k-1][0], P[k][1] - P[k-1][1]);
    if (per < 60) continue;                 // skip specks smaller than about 10 km around
    P.forEach(([x, y], k) => k ? brightPath.lineTo(x, y) : brightPath.moveTo(x, y)); brightPath.closePath();
    const by = g => P.reduce((a, b) => (g(b) < g(a) ? b : a));
    brightTags.push([[by(p => p[1]), 0, -15], [by(p => -p[1]), 0, 15], [by(p => -p[0]), 36, 0], [by(p => p[0]), -36, 0]]);   // just outside its top, bottom, right, left
  }
}
let roadPath = null;                        // roads in map pixels, built once
function buildRoads() { roadPath = new Path2D(); for (const r of ROADS) r.forEach(([la, lo], i) => { const [x, y] = toMap(la, lo); i ? roadPath.lineTo(x, y) : roadPath.moveTo(x, y); }); }
// Cloud hatching and clear-sky outlines, drawn in square tiles and only where the map is on screen, so a big map costs
// a phone no more than a small one. Zoomed far out (L = 2) the pattern doubles in size, so it doesn't turn to mush.
const TILE = 500;
function overlayTile(ms, L, ti, tj) {
  const id = ms + '|' + L + '|' + ti + '|' + tj;
  if (overlayCache.has(id)) { const c = overlayCache.get(id); overlayCache.delete(id); overlayCache.set(id, c); return c; }
  const c = document.createElement('canvas'); c.width = c.height = TILE; const o = c.getContext('2d'), U = TILE * L;
  const ax = ti * U, ay = tj * U; o.setTransform(1 / L, 0, 0, 1 / L, -ax / L, -ay / L);
  const cg = cloudAt(ms), sp = 12 * L, st = 6 * L, buckets = {};
  const add = (w, x0, y0, x1, y1) => { const k = (Math.round(w * 4) / 4).toFixed(2); (buckets[k] ||= new Path2D()).moveTo(x0, y0); buckets[k].lineTo(x1, y1); };
  const t0 = Math.floor(ay / st) * st - st, t1 = Math.min(MH, ay + U + st);
  for (const dir of [1, -1]) {
    const lo = ax - st - (dir === 1 ? t1 : -t0), hi = ax + U + st - (dir === 1 ? t0 : -t1);
    for (let k = Math.floor(lo / sp) * sp; k < hi; k += sp) {
      for (let t = Math.max(0, t0); t < t1; t += st) {
        const xa = k + dir * t, xb = k + dir * (t + st), xm = (xa + xb) / 2, ym = t + st / 2;
        if (xm < Math.max(0, ax - st) || xm > Math.min(MW, ax + U + st)) continue;
        const cl = sample(cg, xm / MW, ym / MH);
        if (dir === 1 && cl >= CLEAR) add(0.5 + 2.8 * Math.pow((cl - CLEAR) / (100 - CLEAR), 1.1), xa, t, xb, t + st);
        if (dir === -1 && cl >= 60) add(0.4 + 1.8 * ((cl - 60) / 40), xa, t, xb, t + st);
      }
    }
  }
  o.strokeStyle = 'rgba(236,241,247,0.4)'; o.lineCap = 'butt';
  for (const k in buckets) { o.lineWidth = +k * L; o.stroke(buckets[k]); }
  // clear-and-dark pockets: outline only where cloud < CLEAR (so never over hatching) and darkness >= 0.5
  const f = 2, w = GW * f, hh = GH * f, sx = MW / w, sy = MH / hh, i0 = Math.max(0, Math.floor(ax / sx) - 2), j0 = Math.max(0, Math.floor(ay / sy) - 2);
  const nw = Math.min(w, Math.ceil((ax + U) / sx) + 2) - i0, nh = Math.min(hh, Math.ceil((ay + U) / sy) + 2) - j0, q = new Float32Array(Math.max(0, nw * nh));
  for (let j = 0; j < nh; j++) for (let i = 0; i < nw; i++) {
    const fx = (i0 + i + 0.5) / w, fy = (j0 + j + 0.5) / hh;
    q[j * nw + i] = Math.min((CLEAR - 2 - sample(cg, fx, fy)) / CLEAR, (sample(DARK, fx, fy) / 250 - 0.5) / 0.5);
  }
  const T = 0, P = new Path2D();
  const lerp = (a, b) => (T - a) / (b - a);
  for (let j = 0; j < nh - 1; j++) for (let i = 0; i < nw - 1; i++) {
    const a = q[j*nw+i], b = q[j*nw+i+1], c2 = q[(j+1)*nw+i+1], d = q[(j+1)*nw+i];
    const idx = (a >= T) | (b >= T) << 1 | (c2 >= T) << 2 | (d >= T) << 3;
    if (idx === 0 || idx === 15) continue;
    const pts = [];
    if ((a >= T) !== (b >= T)) pts.push([i + lerp(a, b), j]);
    if ((b >= T) !== (c2 >= T)) pts.push([i + 1, j + lerp(b, c2)]);
    if ((d >= T) !== (c2 >= T)) pts.push([i + lerp(d, c2), j + 1]);
    if ((a >= T) !== (d >= T)) pts.push([i, j + lerp(a, d)]);
    if (sample(DARK, (i0 + i + 1) / w, (j0 + j + 1) / hh) / 250 < 0.6) continue;   // city edge: the orange dashes mark it instead
    for (let m = 0; m + 1 < pts.length; m += 2) { P.moveTo((i0 + pts[m][0] + .5) * sx, (j0 + pts[m][1] + .5) * sy); P.lineTo((i0 + pts[m+1][0] + .5) * sx, (j0 + pts[m+1][1] + .5) * sy); }
  }
  o.strokeStyle = 'rgba(143,211,255,0.95)'; o.lineWidth = 2.4 * L; o.stroke(P);
  if (overlayCache.size >= 36) overlayCache.delete(overlayCache.keys().next().value);
  overlayCache.set(id, c); return c;
}
function drawOverlay(ms) {                  // tile edges are rounded to whole screen pixels, so no seams show
  const L = !NEW && view.s < 0.6 * ref() ? 2 : 1, U = TILE * L, k = dpr * view.s, X = i => Math.round(i * U * k + dpr * view.tx), Y = j => Math.round(j * U * k + dpr * view.ty);
  const i0 = Math.max(0, Math.floor(-view.tx / view.s / U)), j0 = Math.max(0, Math.floor(-view.ty / view.s / U));
  const i1 = Math.min(Math.ceil(MW / U), Math.ceil((cw - view.tx) / view.s / U)), j1 = Math.min(Math.ceil(MH / U), Math.ceil((ch - view.ty) / view.s / U));
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
  for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) ctx.drawImage(overlayTile(ms, L, i, j), X(i), Y(j), X(i + 1) - X(i), Y(j + 1) - Y(j));
  ctx.restore();
}
function resize() {
  const r = cv.parentElement.getBoundingClientRect(); if (!r.width || !r.height) return;
  dpr = Math.min(2, window.devicePixelRatio || 1);
  const first = !cw; cw = r.width; ch = r.height;
  cv.width = cw * dpr; cv.height = ch * dpr; cv.style.width = cw + 'px'; cv.style.height = ch + 'px';
  if (first) fitView(); clamp(); draw();
}
const cover = () => Math.max(cw / MW, ch / MH);                    // smallest scale: the map still fills the screen
const ref = () => NEW ? cover() : Math.max(cw / 1000, ch / 1548);  // Alaska: the scale at which the first, Southcentral-only map filled it
function fitView() {                        // start on the area last used (Anchorage + Mat-Su at first), or on the whole circle for a radius region
  goTo(HERE().center);
}
function goTo([lat, lon]) {
  view.s = ref() * (NEW ? 1 : 1.35);
  const [x, y] = toMap(lat, lon);
  view.tx = cw / 2 - x * view.s; view.ty = ch / 2 - y * view.s; clamp();
}
function clamp() {
  view.s = Math.max(cover(), Math.min(ref() * 6, view.s));
  view.tx = Math.min(0, Math.max(cw - MW * view.s, view.tx)); view.ty = Math.min(0, Math.max(ch - MH * view.s, view.ty));
}
function setArea(a) {
  if (!AREA || a.id === AREA.id) return false;
  AREA = a; try { localStorage.setItem(AKEY, a.id); } catch (e) {}
  renderTop(); renderSpots(); renderSpace(); markArea(); requestAnimationFrame(updateBar); return true;
}
const markArea = () => document.querySelectorAll('[data-area]').forEach(b => b.classList.toggle('on', !!AREA && b.dataset.area === AREA.id));
function followMap() {                      // after a pan or zoom, the verdict moves to the area in the middle of the map
  if (!AREAS || view.s < 0.8 * ref()) return;                      // zoomed far out: keep the area
  const u = (cw / 2 - view.tx) / view.s, v = (ch / 2 - view.ty) / view.s;
  const near = a => { const [x, y] = toMap(...a.center); return Math.hypot(x - u, y - v); };
  if (setArea(AREAS.reduce((a, b) => near(b) < near(a) ? b : a))) draw();
}
let pins = [], raf = 0, tmr = 0;
function draw() {
  if (!ready || !cw || S.tab !== 'map') return;
  const ms = SL[S.slot].t, now = performance.now();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = '#050607'; ctx.fillRect(0, 0, cw, ch);
  ctx.setTransform(dpr * view.s, 0, 0, dpr * view.s, dpr * view.tx, dpr * view.ty);
  ctx.imageSmoothingQuality = 'high';
  // terrain, then cloud hatching, then light glow and roads on top so clouds never hide them
  ctx.drawImage(imgT, 0, 0, MW, MH); drawOverlay(ms);
  ctx.globalCompositeOperation = 'screen'; ctx.drawImage(imgL, 0, 0, MW, MH); ctx.globalCompositeOperation = 'source-over';
  ctx.strokeStyle = 'rgba(110,140,168,0.95)'; ctx.lineWidth = Math.max(2, 1 / view.s); ctx.lineJoin = 'round'; ctx.stroke(roadPath);
  ctx.save(); ctx.strokeStyle = '#ff8a3d'; ctx.lineWidth = 2.5 / view.s; ctx.setLineDash([7 / view.s, 5 / view.s]); ctx.stroke(brightPath); ctx.restore();
  if (NEW) {                                // edge of the area the spots come from
    const [x, y] = toMap(...RG.center), r = MW / 2 / 1.1;
    ctx.strokeStyle = 'rgba(230,234,238,0.28)'; ctx.lineWidth = 1 / view.s; ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI); ctx.stroke();
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.font = '500 11px Inter, system-ui, sans-serif'; ctx.textBaseline = 'middle';
  pins = []; let pulsing = false;
  const boxes = [{ x: cw - 56, y: 0, w: 56, h: 100 }];             // zoom buttons
  const free = b => !boxes.some(o => b.x < o.x + o.w && b.x + b.w > o.x && b.y < o.y + o.h && b.y + b.h > o.y);
  const ranked = SPOTS.map(s => ({ s, p: pointAt(ms, s.lat, s.lon, s) })).sort((a, b) => worth(b.s, b.p) - worth(a.s, a.p));
  const shown = [], wide = !NEW && view.s < ref();
  const tagBoxes = brightTags.map(cands => cands.flatMap(([[x, y], dx, dy]) => [1, 2].map(k => { const sx = x * view.s + view.tx + dx * k, sy = y * view.s + view.ty + dy * k; return { x: sx - 30, y: sy - 8, w: 60, h: 16, sx, sy }; }))
    .filter(b => b.x > 0 && b.y > 0 && b.x + b.w < cw && b.y + b.h < ch));
  for (const { s, p } of ranked) {                                    // badges first: they never move
    const [x, y] = toMap(s.lat, s.lon), sx = x * view.s + view.tx, sy = y * view.s + view.ty;
    if (sx < -20 || sy < -20 || sx > cw + 20 || sy > ch + 20) continue;
    const label = String(p.score), bw = label.length * 7 + 10;
    if ((NEW || wide || s.view !== undefined) && (shown.length >= (NEW ? 12 : 30) || shown.some(o => Math.abs(o.sx - sx) < 38 && Math.abs(o.sy - sy) < 26))) continue;   // many computed spots: best ones first, no pile-ups
    boxes.push({ x: sx - bw / 2 - 2, y: sy - 11, w: bw + 4, h: 22 }); shown.push({ s, p, sx, sy, bw, label });
  }
  for (const b of shown) {
    const { s, p, sx, sy, bw, label } = b, lv = kpLevel(p.kp), col = KPCOL[lv], faint = p.score < 40 || (NEW ? lv === 0 : Math.round(p.kp) < p.good);
    ctx.globalAlpha = faint ? 0.5 : 1;
    if (lv >= 3 && !faint) {                // Kp 6: slow pulse. Kp 7+: faster and stronger
      pulsing = true;
      const per = lv === 3 ? 2400 : 1200, ph = REDUCED ? 0.5 : (Math.sin(now / per * 2 * Math.PI) + 1) / 2;
      ctx.save(); ctx.shadowColor = col; ctx.shadowBlur = (lv === 3 ? 6 : 10) + ph * (lv === 3 ? 8 : 16);
      ctx.strokeStyle = col; ctx.lineWidth = 1.5; roundRect(sx - bw / 2, sy - 9, bw, 18, 4); ctx.stroke(); ctx.restore();
    }
    ctx.fillStyle = 'rgba(8,10,12,0.88)'; ctx.strokeStyle = col; ctx.lineWidth = 1;
    roundRect(sx - bw / 2, sy - 9, bw, 18, 4); ctx.fill(); ctx.stroke();
    ctx.fillStyle = col; ctx.textAlign = 'center'; ctx.font = '600 11px Inter, system-ui, sans-serif'; ctx.fillText(label, sx, sy + 0.5);
    ctx.globalAlpha = 1; pins.push({ s, x: sx, y: sy });
  }
  if (!wide) for (const cands of tagBoxes) {
    const b = cands.find(free); if (!b) continue; boxes.push(b);
    ctx.fillStyle = 'rgba(8,10,12,0.9)'; ctx.strokeStyle = '#ff8a3d'; ctx.lineWidth = 1; roundRect(b.x, b.y, b.w, b.h, 4); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffb07a'; ctx.textAlign = 'center'; ctx.font = '500 10px Inter, system-ui, sans-serif'; ctx.fillText('Too bright', b.sx, b.sy + 0.5);
  }
  ctx.font = '500 11px Inter, system-ui, sans-serif'; ctx.textAlign = 'left';
  const place = (t, sx, sy, cands, fill) => {                       // first spot where the label fits, else skip it
    const w = ctx.measureText(t).width + 4, h = 14;
    for (const [dx, dy, al] of cands) {
      const x = al === 'c' ? sx + dx - w / 2 : al === 'r' ? sx + dx - w : sx + dx, b = { x, y: sy + dy - h / 2, w, h };
      if (b.x < 0 || b.x + w > cw || b.y < 0 || b.y + h > ch || !free(b)) continue;
      boxes.push(b); halo(t, x + 2, sy + dy, fill); return true;
    }
    return false;
  };
  const far = view.s <= 1.6 * ref();
  for (const [nm, la, lo, minor] of NEW && far ? TOWNS.slice(0, 14) : TOWNS) {
    if (minor && view.s < minor * ref()) continue;                 // small places wait until you zoom in
    const [x, y] = toMap(la, lo), sx = x * view.s + view.tx, sy = y * view.s + view.ty;
    if (sx < -40 || sy < -10 || sx > cw + 40 || sy > ch + 10) continue;
    place(nm, sx, sy, [[0, 14, 'c'], [0, -14, 'c'], [8, 0, 'l'], [-8, 0, 'r'], [0, 26, 'c'], [0, -26, 'c'], [20, 0, 'l'], [-20, 0, 'r']], 'rgba(230,234,238,0.75)');
  }
  if (NEW) {
    const [x, y] = toMap(...RG.center), r = MW / 2 / 1.1 * view.s, sx = x * view.s + view.tx, sy = y * view.s + view.ty;
    place(Math.round(RG.radiusKm) + ' km', sx, sy + r, [[0, -9, 'c'], [60, -13, 'c'], [-60, -13, 'c']], 'rgba(230,234,238,0.55)');
  }
  const zoomed = view.s > 1.6 * ref();
  if (!wide) shown.forEach((b, rank) => { if (rank < 5 || zoomed) place(b.s.name.split(',')[0], b.sx, b.sy, [[b.bw / 2 + 4, 0, 'l'], [-b.bw / 2 - 4, 0, 'r']], '#FFFFFF'); });
  cancelAnimationFrame(raf); clearTimeout(tmr);
  if (pulsing && !REDUCED) tmr = setTimeout(() => { raf = requestAnimationFrame(draw); }, 50);
}
function halo(t, x, y, fill) { ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.strokeText(t, x, y); ctx.fillStyle = fill; ctx.fillText(t, x, y); }
function roundRect(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

// pan, pinch and wheel zoom
const ptrs = new Map(); let moved = 0, pinch0 = null;
cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; pinch0 = null; });
cv.addEventListener('pointermove', e => {
  if (!ptrs.has(e.pointerId)) return;
  const prev = ptrs.get(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]);
  if (ptrs.size === 1) { view.tx += e.clientX - prev[0]; view.ty += e.clientY - prev[1]; moved += Math.abs(e.clientX - prev[0]) + Math.abs(e.clientY - prev[1]); }
  else if (ptrs.size === 2) {
    const [a, b] = [...ptrs.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), r = cv.getBoundingClientRect();
    const mx = (a[0] + b[0]) / 2 - r.left, my = (a[1] + b[1]) / 2 - r.top;
    if (pinch0) zoomAt(mx, my, d / pinch0); pinch0 = d; moved = 99;
  }
  clamp(); draw();
});
const up = e => {
  if (ptrs.size === 1 && moved < 6) {
    const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    const hit = pins.find(p => Math.hypot(p.x - x, p.y - y) < 18); if (hit) openSpot(hit.s.id);
  }
  ptrs.delete(e.pointerId); pinch0 = null;
  if (!ptrs.size && moved >= 6) followMap();
};
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', e => { ptrs.delete(e.pointerId); pinch0 = null; });
cv.addEventListener('wheel', e => { e.preventDefault(); const r = cv.getBoundingClientRect(); zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.0015)); clamp(); draw(); followMap(); }, { passive: false });
function zoomAt(x, y, f) { const s2 = view.s * f; view.tx = x - (x - view.tx) * (s2 / view.s); view.ty = y - (y - view.ty) * (s2 / view.s); view.s = s2; }
$('zin').onclick = () => { zoomAt(cw / 2, ch / 2, 1.4); clamp(); draw(); followMap(); };
$('zout').onclick = () => { zoomAt(cw / 2, ch / 2, 1 / 1.4); clamp(); draw(); followMap(); };

// ---------- panels ----------
function cloudIcon(c) {                     // cloud outline, filled more as cover grows
  const a = (0.15 + 0.85 * Math.min(1, c / 100)).toFixed(2);
  return `<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 12.5h7.2a2.8 2.8 0 0 0 .3-5.6A3.8 3.8 0 0 0 4.7 6.2 3.2 3.2 0 0 0 4.5 12.5z" fill="rgba(226,232,238,${a})" stroke="#c9d1d9" stroke-width=".8"/></svg>`;
}
function moonIcon(f, phase, up, bright) {   // lit part by phase (waxing lit on the right), glow by how bright it is in the sky
  const r = 7, c = 8, waxing = phase < 0.5, rx = r * Math.abs(1 - 2 * f), gib = f > 0.5;
  const s1 = waxing ? 1 : 0, s2 = waxing ? (gib ? 1 : 0) : (gib ? 0 : 1);
  const lit = f < 0.02 ? '' : f > 0.98 ? `<circle cx="${c}" cy="${c}" r="${r}" fill="#f4ecd2"/>`
    : `<path d="M${c},${c - r} A${r},${r} 0 0 ${s1} ${c},${c + r} A${rx.toFixed(2)},${r} 0 0 ${s2} ${c},${c - r}Z" fill="#f4ecd2"/>`;
  const glow = up ? `filter:drop-shadow(0 0 ${(1 + 6 * bright).toFixed(1)}px rgba(255,240,200,${(0.2 + 0.7 * bright).toFixed(2)}))` : 'opacity:.55';
  return `<svg width="16" height="16" viewBox="0 0 16 16" style="${glow}" aria-hidden="true"><circle cx="${c}" cy="${c}" r="${r}" fill="#2b3138" stroke="#4a525c" stroke-width=".6"/>${lit}</svg>`;
}
function setupSlider() {
  const el = $('hour'); el.max = SL.length - 1; el.value = S.slot;
  const span = Math.max(1, SL.length - 1);
  $('ticks').innerHTML = NIGHTS.map((nt, i) => `<button data-night="${i}" style="left:${(nt.first + nt.last) / 2 / span * 100}%">${esc(nt.label)}</button>`).join('')
    + NIGHTS.slice(1).map(nt => `<i style="left:${(nt.first - 0.5) / span * 100}%"></i>`).join('');
}
function renderTop() {
  const sl = SL[S.slot], ms = sl.t, nt = NIGHTS[sl.n], kph = kpAt(ms), lv = kpLevel(kph);
  const ill = Moon.illumination(new Date(ms)), alt = Moon.altitude(new Date(ms), ...HERE().center);
  $('kpchip').className = 'chip ' + KPC[lv];
  $('kpchip').textContent = 'Kp ' + Math.round(kph) + ' ' + kpWord(kph);
  $('kpchip').title = 'Kp ' + kph.toFixed(1) + ' at ' + hourLabel(ms) + (NEW ? ', same across the region' : `. Good starts at Kp ${areaGood()} around ${AREA.town}`);
  const mb = alt > 0 ? ill.fraction * Math.min(1, Math.sin(alt * Math.PI / 180) * 2.5) : 0;
  const mv = alt <= 0 ? ['Moon down', 'good', 'g'] : mb > 0.6 ? ['Bright moon', 'ok', 'o'] : mb > 0.25 ? ['Some moonlight', 'ok', 'o'] : ['Dim moon', 'good', 'g'];
  $('moonchip').className = 'chip moon m' + mv[2];
  $('moonchip').title = Math.round(ill.fraction * 100) + '% lit, ' + (alt > 0 ? Math.round(alt) + '° up' : 'below the horizon') + ' at ' + hourLabel(ms);
  $('moonchip').innerHTML = moonIcon(ill.fraction, ill.phase, alt > 0, mb) + `<span>${mv[0]}</span><em>${mv[1]}</em>`;
  $('hourlabel').innerHTML = esc(hourLabel(ms) + ' · ' + nt.full) + (NEW && Date.now() - Date.parse(G.cloudsIssued) > 30 * H_MS ? ' <em>old cloud data</em>' : isRough(ms) ? ' <em>rough clouds</em>' : '');
  document.querySelectorAll('[data-night]').forEach(b => b.classList.toggle('on', +b.dataset.night === sl.n));
  const ranked = areaSpots().filter(s => s.id !== 'anchorage').map(s => ({ s, p: pointAt(ms, s.lat, s.lon, s) })).sort((a, b) => worth(b.s, b.p) - worth(a.s, a.p));
  const top = ranked[0], o = outlook(top.p);
  $('outlook').innerHTML = `<div class="steps">${STEPS.map((w, i) => `<span class="${i === o.i ? 'on s' + i : ''}">${esc(w)}</span>`).join('')}</div>
    <p><b>${esc(o.word)}.</b> ${esc(o.advice)} Best${AREA ? ' near ' + esc(AREA.town) : ''}: ${esc(top.s.name.split(',')[0])} (${top.p.score}).</p>`;
  $('top3').innerHTML = ranked.slice(0, 3).map(({ s, p }) => card(s, p, hourLabel(ms))).join('');
  // cloud card: clouds at the clearest spot right now
  const cmin = Math.min(...ranked.map(r => r.p.cloud)), cv = cmin < CLEAR ? ['Clear spots', 'good', 'g'] : cmin < 60 ? ['Some cloud', 'ok', 'o'] : ['Cloudy', 'bad', 'b'];
  $('cloudchip').className = 'chip moon m' + cv[2];
  $('cloudchip').title = 'Clearest spot ' + Math.round(cmin) + '% cloud at ' + hourLabel(ms);
  $('cloudchip').innerHTML = cloudIcon(cmin) + `<span>${cv[0]}</span><em>${cv[1]}</em>`;
  // main problem: only clouds or a quiet aurora stop a night. Moon and city light are a heads-up.
  const clearest = ranked.reduce((a, b) => (a.p.cloud <= b.p.cloud ? a : b)), round5 = x => Math.max(0, Math.floor(x / 5) * 5);
  const notes = [];
  if (mb > 0.6) notes.push(Math.round(ill.fraction * 100) >= 95 ? 'Full moon' : 'Bright moon');
  notes.push('city lights');
  const tip = notes.join(' and ') + ', so head somewhere darker.';
  let pr, cls;
  if (nightAt(ms) < 0.6) { pr = '<b>Main problem: not dark yet.</b> Aurora shows once twilight is gone.'; cls = 'bad'; if (+F_H23.format(ms) < 12) pr = '<b>Main problem: getting light.</b> Morning twilight hides aurora.'; }
  else if (cmin >= 60) { pr = `<b>Main problem: clouds.</b> Every spot${AREA ? ' near ' + esc(AREA.town) : ''} is ${round5(cmin)}% cloud or more.`; cls = 'bad'; }
  else if (NEW && Math.round(kph) < GOOD) { pr = `<b>Main problem: aurora too weak here</b> (Kp ${Math.round(kph)}). ${esc(RG.town)} needs about Kp ${GOOD}.`; cls = 'bad'; }
  else if (!NEW && Math.round(kph) < top.p.good) { pr = Math.round(kph) <= 2 ? `<b>Main problem: quiet aurora</b> (Kp ${Math.round(kph)}). ${top.p.good < 4 ? esc(AREA.town) + ' needs Kp ' + top.p.good + '.' : "Clear sky alone won't show much."}` : `<b>Main problem: aurora a bit weak</b> (Kp ${Math.round(kph)}). Good starts at Kp ${top.p.good} here.`; cls = 'bad'; }
  else if (cmin >= CLEAR) { pr = `<b>Some cloud.</b> Clearest: ${esc(clearest.s.name.split(',')[0])}, ${Math.round(clearest.p.cloud)}%. ${notes.length > 1 ? notes[0] + ' too.' : ''}`; cls = 'ok'; }
  else { pr = `<b>Clear skies.</b> ${tip[0].toUpperCase() + tip.slice(1)} Best: ${esc(top.s.name.split(',')[0])}.`; cls = 'good'; }
  $('problem').className = 'problem ' + cls; $('problem').innerHTML = pr;
}
function card(s, p, when) {
  const o = outlook(p), faint = p.score < 40 ? ' faint' : '';
  return `<button class="card ${kpClass(p.kp)}${faint}" data-spot="${esc(s.id)}">
    <span class="score">${p.score}</span>
    <span class="txt"><b>${esc(s.name)}</b><small>${esc(when)} · ${Math.round(p.cloud)}% cloud · ${esc(nightAt(p.ms) < 0.6 ? 'Twilight' : glowWord(p.dark))}${s.hz !== undefined ? ' · ' + esc(viewWord(s.hz)) : ''} · ${esc(distWords(s))}</small></span>
    <span class="word">${esc(o.word)}</span></button>`;
}
function renderSpots() {
  const n = SL[S.slot].n;
  const list = areaSpots().map(s => ({ s, b: bestSlot(n, s) })).sort((a, b) => b.b.i - a.b.i || worth(b.s, b.b.p) - worth(a.s, a.b.p));
  $('spotlist').innerHTML = list.slice(0, 15).map(({ s, b }) => card(s, b.p, 'Best ' + hourLabel(b.t))).join('');
  $('spotnights').innerHTML = NIGHTS.map((nt, i) => `<button data-night="${i}" class="${i === n ? 'on' : ''}">${esc(nt.label)}</button>`).join('');
  $('spotsub').textContent = NIGHTS[n].full + '. Ranked by each spot\'s best hour between 5 PM and 7 AM.' + (NEW ? ' Best rating first; nearer spots win a near tie.' : '') + (list.length > 15 ? ' Top 15 of ' + list.length + '.' : '');
  $('computednote').hidden = !AREA || !list.some(x => x.s.view !== undefined);
}
function openSpot(id) {
  const s = SPOTS.find(x => x.id === id); if (!s) return; S.spot = id;
  const sl = SL[S.slot], slots = nightSlots(sl.n), pts = slots.map(x => pointAt(x.t, s.lat, s.lon, s)), p = pointAt(sl.t, s.lat, s.lon, s);
  const og = outlook(p), op = outlook(p, 'photo');
  const moon = p.moonAlt > 0 ? `${Math.round(p.moonIll * 100)}% lit, ${Math.round(p.moonAlt)}° up` : `${Math.round(p.moonIll * 100)}% lit, below the horizon`;
  $('sheetbody').innerHTML = `
    <h2>${esc(s.name)}</h2><p class="muted">${esc(s.note)} · ${esc(distWords(s))}, straight line</p>${s.view !== undefined ? '<p class="muted">Computed suggestion, not checked in person. Check that it is open and plowed before you go.</p>' : ''}
    <div class="big ${kpClass(p.kp)}${p.score < 40 ? ' faint' : ''}"><span class="score">${p.score}</span><span><b>${esc(og.word)} at ${esc(hourLabel(sl.t))}</b><small>${esc(og.advice)}</small></span></div>
    <div class="bars" style="grid-template-columns:repeat(${pts.length},minmax(0,1fr))">${pts.map((q, i) => `<button class="bar ${kpClass(q.kp)} ${slots[i].t === sl.t ? 'sel' : ''}" data-slot="${NIGHTS[sl.n].first + i}" aria-label="${hourLabel(slots[i].t)} score ${q.score}">
      <i style="height:${Math.max(4, q.score)}%"></i><em>${q.score}</em><small>${hourLabel(slots[i].t).replace(/ (AM|PM)/, '')}</small></button>`).join('')}</div>
    <dl><dt>Clouds</dt><dd>${Math.round(p.cloud)}% (${NEW ? 'overhead and to the north, Environment Canada' + (isRough(sl.t) ? ', rough this far out' : '') : (s.view !== undefined ? 'overhead and to the north, ' : '') + 'NWS forecast'})</dd><dt>Sky glow</dt><dd>${esc(nightAt(p.ms) < 0.6 ? 'Twilight' : glowWord(p.dark))} (darkness ${Math.round(p.dark * 100)})</dd>${s.hz !== undefined ? `<dt>View north</dt><dd>${esc(viewWord(s.hz))}. ${s.hz < 2 ? 'Clear almost to the horizon.' : `Hills and trees hide about the lowest ${Math.round(s.hz)}°.`}</dd>` : ''}
    <dt>Moon</dt><dd>${moon}</dd><dt>Kp</dt><dd>${p.kp.toFixed(1)} ${kpWord(p.kp, p.good)}, Good needs about Kp ${p.good} here${NEW ? '' : ' and a clear sky'}</dd>
    <dt>For photos</dt><dd>${esc(op.word)}. ${esc(op.advice)}</dd></dl>
    <a class="btn" href="https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lon}" target="_blank" rel="noopener">Directions in Google Maps</a>`;
  $('sheet').hidden = false;
}
function renderSpace() {
  const rows = KPR.filter(r => r.type !== 'l');
  $('kpbars').style.gridTemplateColumns = `repeat(${rows.length},minmax(0,1fr))`;
  $('kpbars').innerHTML = rows.map(r => {
    const hr = +F_H23.format(r.t), lab = hr < 3 ? F_WD.format(r.t) : '';
    return `<div class="kb ${kpClass(r.kp)} ${r.type === 'p' ? 'pred' : ''}" title="${esc(dayLabel(r.t) + ' ' + hourLabel(r.t))} ${NEW ? RG.tzName : 'Alaska time'}, Kp ${r.kp}"><i style="height:${Math.max(3, r.kp / 9 * 100)}%"></i><small>${lab}</small></div>`;
  }).join('');
  $('spacetext').innerHTML = NIGHTS.map((nt, n) => {
    const kp = nightKp(n), far = nightSlots(n).every(sl => kpRow(sl.t).type === 'l');
    return `<div class="card ${kpClass(kp)} static"><span class="score">${Math.round(kp)}</span><span class="txt"><b>${esc(nt.full)} · Kp ${kp.toFixed(1)} ${kpWord(kp)}</b><small>${esc(kpWords(kp))}${far ? ' Long-range outlook, low confidence.' : ''}</small></span></div>`;
  }).join('');
  const ak = t => new Date(t).toLocaleString('en-US', { timeZone: TZ, dateStyle: 'medium', timeStyle: 'short' });
  if (AREA) $('kpnote').textContent = `Around ${AREA.town}, Good starts at Kp ${areaGood()}.`;
  $('kpsrc').textContent = (KP.live ? 'Kp live from NOAA SWPC, ' : 'Kp from NOAA SWPC, ') + ak(KP.fetched) + ' ' + (NEW ? RG.tzName : 'Alaska time') + '.' +
    (G.cloudsIssued ? (NEW ? ' Clouds: Environment Canada forecast from ' : ' Clouds: National Weather Service forecast issued ') + ak(G.cloudsIssued) + '.' : '') + ' Data refreshes by 4 AM and 4 PM Alaska time, and a few times in between.';
  renderFresh();
  if (window.Sun) Sun.show($('sun'), S.tab === 'space', { town: HERE().town, need: areaGood(), at: AREA ? AREA.at : RG.center, tz: TZ, kp: KPR, sky: skyNow });   // data/sun.js: live solar wind and news, never touches a rating
}
function skyNow(ms) {                       // the clearest spot of the area now, null when the cloud forecast doesn't cover it
  ms = Math.floor(ms / 6e5) * 6e5;
  if (!FRAMES.length || ms > FRAMES[FRAMES.length - 1].t) return null;
  const b = areaSpots().filter(s => s.id !== 'anchorage').map(s => ({ s, c: pointAt(ms, s.lat, s.lon, s).cloud })).reduce((a, x) => (x.c < a.c ? x : a));
  return { cloud: b.c, name: b.s.name.split(',')[0] };
}
function renderAll() {
  document.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === S.tab));
  document.querySelectorAll('section.view').forEach(v => v.hidden = v.id !== 'v-' + S.tab);
  $('hour').value = S.slot;
  renderTop(); renderSpots(); renderSpace();
  if (S.tab === 'map') requestAnimationFrame(resize);
  if (S.spot && !$('sheet').hidden) openSpot(S.spot);
  requestAnimationFrame(updateBar);
}

// ---------- scroll indicator (phone browsers hide native scroll bars) ----------
const mainEl = $('main'), bar = $('sbar');
let barTh = 0;
function updateBar() {
  const h = mainEl.clientHeight, sh = mainEl.scrollHeight;
  if (sh <= h + 2) { bar.style.opacity = 0; bar.style.pointerEvents = 'none'; return; }
  barTh = Math.max(44, h * h / sh); bar.style.height = barTh + 'px';
  bar.style.transform = `translateY(${(h - barTh) * mainEl.scrollTop / (sh - h)}px)`; bar.style.opacity = 1; bar.style.pointerEvents = 'auto';
}
let drag = null;                            // the thumb is grabbable: drag it to scroll the page
bar.addEventListener('pointerdown', e => { bar.setPointerCapture(e.pointerId); drag = { y: e.clientY, top: mainEl.scrollTop }; bar.classList.add('on'); e.preventDefault(); });
bar.addEventListener('pointermove', e => {
  if (!drag) return; const h = mainEl.clientHeight, sh = mainEl.scrollHeight;
  mainEl.scrollTop = drag.top + (e.clientY - drag.y) * (sh - h) / Math.max(1, h - barTh);
});
const endDrag = () => { drag = null; bar.classList.remove('on'); };
bar.addEventListener('pointerup', endDrag); bar.addEventListener('pointercancel', endDrag);
mainEl.addEventListener('scroll', updateBar, { passive: true });

// ---------- events ----------
function setSlot(i) { S.slot = Math.max(0, Math.min(SL.length - 1, i)); $('hour').value = S.slot; renderTop(); draw(); if (S.spot && !$('sheet').hidden) openSpot(S.spot); }
document.addEventListener('click', e => {
  const t = e.target.closest('[data-area],[data-night],[data-tab],[data-spot],[data-slot],#sheetclose');
  if (!t) return;
  if (t.id === 'sheetclose') { $('sheet').hidden = true; S.spot = null; return; }
  if (t.dataset.area) { setArea(AREAS.find(a => a.id === t.dataset.area)); goTo(AREA.center); S.tab === 'map' && draw(); return; }
  if (t.dataset.night) { setSlot(nightDefault(NIGHTS[+t.dataset.night])); renderSpots(); return; }
  if (t.dataset.tab) { S.tab = t.dataset.tab; history.replaceState(null, '', '#' + S.tab); mainEl.scrollTop = 0; renderAll(); return; }
  if (t.dataset.slot) { setSlot(+t.dataset.slot); return; }
  if (t.dataset.spot) openSpot(t.dataset.spot);
});
$('hour').addEventListener('input', e => setSlot(+e.target.value));
$('hour').addEventListener('change', () => renderSpots());
$('sheet').addEventListener('click', e => { if (e.target.id === 'sheet') { $('sheet').hidden = true; S.spot = null; } });
document.addEventListener('keydown', e => { if (e.key === 'Escape') { $('sheet').hidden = true; S.spot = null; } });
new ResizeObserver(() => { if (S.tab === 'map' && ready) resize(); updateBar(); }).observe(mainEl);

document.addEventListener('visibilitychange', () => { if (!document.hidden && ready) { overlayCache.clear(); draw(); checkFresh(); } });
window.addEventListener('pageshow', () => { if (ready) { overlayCache.clear(); draw(); } });

// ---------- how fresh the data is ----------
// The site is rebuilt just before 4 AM and 4 PM Alaska time. If GitHub's timer runs late, Alaska's clouds come straight
// from the National Weather Service instead (nws.js), so nobody plans on a forecast from before the last 4 o'clock.
let G_UPDATED = Date.parse(G.updated || 0), direct = null, working = false;
const F_AK = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Anchorage', hour: 'numeric', hourCycle: 'h23' });
function lastFour(now = Date.now()) { let t = Math.floor(now / H_MS) * H_MS; while (![4, 16].includes(+F_AK.format(t))) t -= H_MS; return t; }
const behind = () => G_UPDATED < lastFour() - 20 * 6e4;
function renderFresh() {
  const at = direct || G_UPDATED, el = $('fresh'); if (!at) return;
  const mins = Math.max(0, Math.round((Date.now() - at) / 6e4)), ago = mins < 60 ? mins + ' min ago' : Math.round(mins / 60) + ' h ago';
  const same = F_KEY.format(at) === F_KEY.format(Date.now());
  const tm = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' }).format(at);
  el.textContent = working ? 'Getting the newest cloud forecast...' : `Forecast updated ${same ? 'today' : F_WD.format(at)} ${tm} ${NEW ? RG.tzName : 'Alaska time'} (${ago})`;
  el.classList.toggle('old', !working && mins > 13 * 60);
}
function goDirect() {
  if (NEW || working || !window.Worker) return;
  working = true; renderFresh();
  const w = new Worker('nws.js' + (window.APPV || '')), end = () => { working = false; w.terminate(); clearTimeout(tm); renderFresh(); }, tm = setTimeout(end, 9e4);
  w.onerror = end;
  w.onmessage = e => {
    const r = e.data;
    if (r.frames && r.issued >= Date.parse(G.cloudsIssued || 0)) {
      const t = SL.length ? SL[S.slot].t : null;
      FRAMES = r.frames; G.cloudsIssued = new Date(r.issued).toISOString(); G_UPDATED = direct = Date.now();
      cloudCache.clear(); overlayCache.clear(); buildTimeline();
      if (t !== null) { const i = SL.findIndex(x => x.t >= t); if (i >= 0) S.slot = i; }
      setupSlider(); if (!ready) begin(); else renderAll();
    }
    end();
  };
  w.postMessage({ w: GW, h: GH, bbox: G.bbox });
}
let lastCheck = Date.now();
function checkFresh() {                     // the page comes back on screen, or stays open: newer data may be out
  renderFresh();
  if (document.hidden || Date.now() - lastCheck < 5 * 6e4) return; lastCheck = Date.now();
  fetch('data/updated.json?' + lastCheck, { cache: 'no-store' }).then(r => r.json()).then(j => {
    let tried = null; try { tried = sessionStorage.getItem('aurora.reload'); } catch (e) { tried = j.updated; }
    if (Date.parse(j.updated) > G_UPDATED + 10 * 6e4 && tried !== j.updated && !document.getElementById('tour')) { sessionStorage.setItem('aurora.reload', j.updated); location.reload(); }   // once per update
    else if (behind()) goDirect();
  }).catch(() => { if (behind()) goDirect(); });
}
setInterval(checkFresh, 6 * 6e4);

// ---------- start ----------
function regionText() {                     // wording that differs outside Alaska
  if (AREAS) for (const id of ['areas', 'areas2']) { $(id).hidden = false; $(id).innerHTML = AREAS.map(a => `<button data-area="${a.id}">${esc(a.town)}</button>`).join(''); }
  if (!NEW) return;
  document.title = 'Aurora viewing pilot: ' + RG.name;
  const mi = Math.round(RG.radiusKm / 1.609344), src = (u, t) => `<a href="${u}" target="_blank" rel="noopener">${t}</a>`;
  $('scorenote').innerHTML = `Score is 0 to 100: clear sky, times darkness, times how open the view north is. Color shows Kp: dull green is too weak for ${esc(RG.town)}, ${GOOD <= 4 ? 'green 4, ' : ''}pink 5, purple 6, deep purple 7 and up. Faded cards score under 40. Hatching marks clouds, thicker for more. A blue outline marks clear (under 25% cloud) and dark sky.`;
  $('scorenote').insertAdjacentHTML('afterend', `<p>Spots are worked out by computer from public places on the map within ${Math.round(RG.radiusKm)} km (${mi} mi) of ${esc(RG.town)}: darkness, city glow to the north, and hills or trees to the north. Nobody has checked them in person. Snow, gates and closures can block them in winter, so check first and never stop on the highway.</p>`);
  $('spacenote').textContent = `${RG.town} is farther south than Alaska, so it needs a stronger aurora: about Kp ${GOOD} for a good night. Weaker aurora stays low in the north. Within this map the strength is about the same everywhere, so clouds, city light and an open view north decide where to go.`;
  $('kphead').textContent = 'Kp by 3-hour block, ' + RG.tzName;
  $('credits').innerHTML = `Data: ${src('https://www.swpc.noaa.gov/', 'NOAA SWPC')}. Clouds: Data Source: Environment and Climate Change Canada (${src('https://eccc-msc.github.io/open-data/licence/readme_en', 'licence')}). Roads and places: ${src('https://www.openstreetmap.org/copyright', '© OpenStreetMap contributors')}. ${src('https://earthdata.nasa.gov/', 'NASA VIIRS night lights')}, ${src('https://registry.opendata.aws/terrain-tiles/', 'AWS Terrain Tiles')}. Trees and water: ${src('https://esa-worldcover.org/', '© ESA WorldCover project 2021')}, contains modified Copernicus Sentinel data (CC BY 4.0). Moon math from ${src('https://github.com/mourner/suncalc', 'SunCalc')} (BSD). Not a safety tool: check ${RG.id === 'edmonton' ? src('https://511.alberta.ca/', '511 Alberta') : src('https://www.drivebc.ca/', 'DriveBC')} and the official forecast before you drive.`;
}
function begin() { buildRoads(); buildBright(); ready = true; renderAll(); markArea(); Tour.maybeStart(); }
function start() {
  regionText();
  const h = location.hash.slice(1); if (['map', 'spots', 'space'].includes(h)) S.tab = h;
  const imgC = new Image(); let n = 0;
  const go = () => {
    if (++n < 3) return;
    try { FRAMES = G.frames && imgC.naturalWidth ? framesFromPng(imgC) : legacyFrames(); } catch (e) { FRAMES = G.clouds ? legacyFrames() : []; }
    if (!FRAMES.length) { $('outlook').textContent = NEW ? 'Cloud data did not load. Try reloading.' : 'Getting the cloud forecast...'; goDirect(); return; }
    buildTimeline(); setupSlider(); begin(); if (behind() || Q.has('direct')) goDirect();   // ?direct tests the fallback
  };
  imgT.onload = imgL.onload = imgC.onload = go; imgC.onerror = go;
  const v = '?v=' + encodeURIComponent(G.updated || ''); imgT.src = RG.dir + (RG.terrain || 'terrain.jpg') + v; imgL.src = RG.dir + (RG.light || 'light.png') + v;
  if (G.frames) imgC.src = RG.dir + 'clouds.png' + v; else go();
  // Live Kp refresh where the browser allows it; the hourly job keeps data/kp.js fresh either way.
  fetch('https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json').then(r => r.json()).then(j => {
    if (!Array.isArray(j) || !j.length) return;
    if (Array.isArray(j[0])) { const hd = j[0]; j = j.slice(1).map(r => Object.fromEntries(hd.map((k, i) => [k, r[i]]))); }
    const rows = j.filter(x => x && x.time_tag && x.kp !== null && x.kp !== '').map(x => ({ t: Date.parse(String(x.time_tag).slice(0, 16).replace(' ', 'T') + ':00Z'), kp: +x.kp, type: x.observed === 'predicted' ? 'p' : x.observed === 'estimated' ? 'e' : 'o' }));
    if (rows.length < 8) return;
    const lastT = rows[rows.length - 1].t, longR = KPR.filter(r => r.type === 'l' && r.t > lastT);
    KPR.length = 0; KPR.push(...rows.filter(r => r.t >= Date.now() - 36 * H_MS), ...longR);
    KP.fetched = new Date().toISOString(); KP.live = true; if (ready) renderAll();
  }).catch(() => {});
}
start();
}
