// Aurora viewing pilot. Plain script, no build step.
// Data: window.GRIDS (frame times + darkness), data/clouds.png (cloud frames; Alaska: average of NWS and ECMWF), window.KP,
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
const CLO = Q.has('cloud') ? +Q.get('cloud') : SIM === 'clear' ? 5 : SIM === 'cloudy' ? 85 : null, MOO = Q.get('moon'), AT = Date.parse(Q.get('at') || '');   // ?cloud=30, ?moon=full|dark
if (MOO === 'full' || MOO === 'dark') {
  const ill = Moon.illumination, alt = Moon.altitude;
  Moon.illumination = d => MOO === 'full' ? { fraction: 1, phase: 0.5 } : ill(d);
  Moon.altitude = (d, la, lo) => MOO === 'full' ? Math.max(35, alt(d, la, lo)) : -10;
}

// ---------- state ----------
let S = { tab: 'map', slot: 0, spot: null, near: false, saved: Q.has('saved') || Q.has('near'), town: null };   // saved: the Spots tab lists the saved spots
let ME = null;                              // {at: [lat, lon], d: Map(spot id -> {km, min})}, only in memory

// ---------- Alaska's areas and Kp bands ----------
const AREAS = RG.areas || null, AKEY = 'aurora.area.v1';
let AREA = null;                            // the area the verdict and lists are about; follows the map
if (AREAS) AREA = AREAS.find(a => a.id === RG.startArea) || AREAS[0];   // boot.js: from the link, or the last one used
window.areaNow = () => AREA && AREA.id;     // for the Alerts tab
const HERE = () => AREA || RG;              // town, center
const areaSpots = () => AREA ? SPOTS.filter(s => areaOf(s) === AREA.id) : SPOTS;
// ---------- ratings (rate.js, shared with the alerts) ----------
Offline.kp(window.KP);                     // a newer Kp forecast this phone read itself earlier
const RT = window.Rater(RG, G, window.KP, SPOTS, Moon, { cloud: CLO, kp: KPO });
const { DARK, CLEAR, PERFECT, goodAt, cloudAt, sample, merc, KPR, kpRow, kpAt, nightAt, pointAt, outlook, STEPS, milesFrom, areaOf, worth } = RT;

// ---------- cloud frames ----------
const bytes = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0));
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
// ---------- timeline: night hours (5 PM to 7 AM local time) for up to 5 nights ----------
let phase = '';                            // which day it is, and which part of it: the names of the nights change with it
const phaseNow = () => { const h = +F_H23.format(Date.now()); return F_KEY.format(Date.now()) + (h < 3 ? 'a' : h < 8 ? 'b' : 'c'); };
let SL = [], NIGHTS = [], OUT = false;     // OUT: the forecast on this phone has run out
const nightDefault = nt => Math.min(nt.last, nt.first + Math.max(0, 22 - Math.max(17, +F_H23.format(SL[nt.first].t))));  // 10 PM
const jump = nt => +F_H23.format(SL[nt.first].t) <= 7 ? nt.first : nightDefault(nt);                   // a night already past midnight: the hour it is now
function buildTimeline() {
  ({ SL, NIGHTS } = RT.timeline());
  const F = RT.frames(), end = F[F.length - 1].t + H_MS, n = CLO != null ? SL.length : SL.filter(x => x.t <= end).length;   // an old saved forecast stops where it ends
  if (!n) { OUT = true; RT.setFrames([{ t: Date.now(), a: new Uint8Array(GW * GH) }]); }   // nothing left of it: spots by darkness only
  else { SL.length = n; NIGHTS = NIGHTS.filter(nt => nt.first < n); NIGHTS.forEach(nt => { nt.last = Math.min(nt.last, n - 1); }); }
  document.documentElement.classList.toggle('noforecast', OUT);
  phase = phaseNow();
  NIGHTS.forEach(nt => {
    const name = nightName(nt.eve, TZ), am = name === 'This morning';
    nt.name = name; nt.label = am ? 'Morning' : name || F_WD.format(nt.eve);      // label: the short one, under the slider and on Spots
    nt.day = dayLabel(am ? SL[nt.first].t : nt.eve); nt.full = name ? name + ', ' + nt.day : nt.day;
  });
  const h0 = +F_H23.format(SL[0].t);
  S.slot = (h0 >= 21 || h0 <= 7) ? 0 : nightDefault(NIGHTS[0]);
  const at = SL.findIndex(x => x.t === AT); if (at >= 0) S.slot = at;   // opened from an alert: start on its hour
}

const KPC = ['kp-low', 'kp-mid', 'kp-storm', 'kp-big', 'kp-huge'];
const KPCOL = ['#8FAE97', '#3DDC84', '#FF5FD2', '#A66BFF', '#8A5CFF'];
const KPWORD = ['quiet', 'active', 'strong', 'very strong', 'extreme'];
const kpLevel = kp => { const k = Math.round(kp); return k <= 2 || NEW && k < GOOD ? 0 : k <= 4 ? 1 : k === 5 ? 2 : k === 6 ? 3 : 4; };
const areaGood = () => goodOf(AREA);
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
const isRough = ms => !!G.roughFrom && ms > Date.parse(G.roughFrom);   // nights that only the coarser model covers
const nightSlots = n => SL.slice(NIGHTS[n].first, NIGHTS[n].last + 1);
function bestSlot(n, s) {
  let best = null;                          // computed regions: the hour with the best rating (aurora counts too), then the best score
  for (const sl of nightSlots(n)) { const p = pointAt(sl.t, s.lat, s.lon, s), i = NEW ? outlook(p).i : 0; if (!best || i > best.i || i === best.i && p.score > best.p.score) best = { t: sl.t, p, i }; }
  return best;
}
function nightKp(n) { let m = 0; for (const sl of nightSlots(n)) m = Math.max(m, kpAt(sl.t)); return m; }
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
  if (OUT) return;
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
  const first = !cw; if (!first) { view.tx += (r.width - cw) / 2; view.ty += (r.height - ch) / 2; }   // what was in the middle stays there
  cw = r.width; ch = r.height;
  cv.width = cw * dpr; cv.height = ch * dpr; cv.style.width = cw + 'px'; cv.style.height = ch + 'px';
  if (first) fitView(); clamp(); draw();
}
const cover = () => Math.max(cw / MW, ch / MH);                    // smallest scale: the map still fills the screen
const ref = () => NEW ? cover() : Math.max(cw / 1000, ch / 1548);  // Alaska: the scale at which the first, Southcentral-only map filled it
function fitView() {                        // start on the area last used (Anchorage + Mat-Su at first), or on the whole circle for a radius region
  goTo(S.at || HERE().center);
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
const markArea = () => { if (AREA) window.showPlace(AREA.id); };
window.goArea = id => { if (!ready) { AREA = AREAS.find(a => a.id === id); markArea(); return; } S.near = S.saved = false; if (!setArea(AREAS.find(a => a.id === id))) renderSpots(); if (cw) goTo(AREA.center); else S.at = AREA.center; draw(); window.areaChanged?.(); };   // the menu at the top
function followMap() {                      // after a pan or zoom, the verdict moves to the area in the middle of the map
  if (!AREAS || view.s < 0.8 * ref()) return;                      // zoomed far out: keep the area
  const u = (cw / 2 - view.tx) / view.s, v = (ch / 2 - view.ty) / view.s;
  const near = a => { const [x, y] = toMap(...a.center); return Math.hypot(x - u, y - v); };
  if (setArea(AREAS.reduce((a, b) => near(b) < near(a) ? b : a))) draw();
}
let pins = [], townPins = [], raf = 0, tmr = 0;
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
  pins = []; townPins = []; let pulsing = false;
  const boxes = [{ x: cw - 56, y: 0, w: 56, h: 184 }];             // the buttons on the map
  const free = b => !boxes.some(o => b.x < o.x + o.w && b.x + b.w > o.x && b.y < o.y + o.h && b.y + b.h > o.y);
  const kept = new Set(Saved.list()), star = s => kept.has(s) ? 1 : 0;   // saved spots first, so the map always shows them
  const ranked = [...new Set([...SPOTS, ...kept])].map(s => ({ s, p: pointAt(ms, s.lat, s.lon, s) })).sort((a, b) => star(b.s) - star(a.s) || worth(b.s, b.p) - worth(a.s, a.p));
  const shown = [], wide = !NEW && view.s < ref();
  const tagBoxes = brightTags.map(cands => cands.flatMap(([[x, y], dx, dy]) => [1, 2].map(k => { const sx = x * view.s + view.tx + dx * k, sy = y * view.s + view.ty + dy * k; return { x: sx - 30, y: sy - 8, w: 60, h: 16, sx, sy }; }))
    .filter(b => b.x > 0 && b.y > 0 && b.x + b.w < cw && b.y + b.h < ch));
  for (const { s, p } of ranked) {                                    // badges first: they never move
    const [x, y] = toMap(s.lat, s.lon), sx = x * view.s + view.tx, sy = y * view.s + view.ty;
    if (sx < -20 || sy < -20 || sx > cw + 20 || sy > ch + 20) continue;
    const label = (kept.has(s) ? '★ ' : '') + p.score, bw = String(p.score).length * 7 + 10 + (kept.has(s) ? 14 : 0);
    if ((NEW || wide || s.view !== undefined) && (shown.length >= (NEW ? 12 : 30) || shown.some(o => Math.abs(o.sx - sx) < 38 && Math.abs(o.sy - sy) < 26))) continue;   // many computed spots: best ones first, no pile-ups
    boxes.push({ x: sx - bw / 2 - 2, y: sy - 11, w: bw + 4, h: 22 }); shown.push({ s, p, sx, sy, bw, label });
  }
  for (const b of shown) {
    if (OUT) { ctx.beginPath(); ctx.arc(b.sx, b.sy, 5, 0, 2 * Math.PI); ctx.fillStyle = '#8fd3ff'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#06121a'; ctx.stroke(); pins.push({ s: b.s, x: b.sx, y: b.sy }); continue; }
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
      boxes.push(b); halo(t, x + 2, sy + dy, fill); return b;
    }
    return false;
  };
  const far = view.s <= 1.6 * ref();
  for (const [nm, la, lo, minor] of NEW && far ? TOWNS.slice(0, 14) : TOWNS) {
    if (minor && view.s < minor * ref()) continue;                 // small places wait until you zoom in
    const [x, y] = toMap(la, lo), sx = x * view.s + view.tx, sy = y * view.s + view.ty;
    if (sx < -40 || sy < -10 || sx > cw + 40 || sy > ch + 10) continue;
    const lb = place(nm, sx, sy, [[0, 14, 'c'], [0, -14, 'c'], [8, 0, 'l'], [-8, 0, 'r'], [0, 26, 'c'], [0, -26, 'c'], [20, 0, 'l'], [-20, 0, 'r']], 'rgba(230,234,238,0.75)');
    if (lb) townPins.push({ nm, la, lo, b: lb });
  }
  if (NEW) {
    const [x, y] = toMap(...RG.center), r = MW / 2 / 1.1 * view.s, sx = x * view.s + view.tx, sy = y * view.s + view.ty;
    place(Math.round(RG.radiusKm) + ' km', sx, sy + r, [[0, -9, 'c'], [60, -13, 'c'], [-60, -13, 'c']], 'rgba(230,234,238,0.55)');
  }
  if (ME) {                                 // you are here
    const [x, y] = toMap(...ME.at), sx = x * view.s + view.tx, sy = y * view.s + view.ty;
    ctx.beginPath(); ctx.arc(sx, sy, 6, 0, 2 * Math.PI); ctx.fillStyle = '#8fd3ff'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#06121a'; ctx.stroke();
    ctx.beginPath(); ctx.arc(sx, sy, 10, 0, 2 * Math.PI); ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(143,211,255,.6)'; ctx.stroke();
  }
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
    else { const t = townPins.find(({ b }) => x > b.x - 8 && x < b.x + b.w + 8 && y > b.y - 9 && y < b.y + b.h + 9); showTown(t || null); }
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
function moonLit(f, phase) {                // the lit part as a path in a 16 x 16 box, '' at new moon
  const r = 7, c = 8, waxing = phase < 0.5, rx = r * Math.abs(1 - 2 * f), gib = f > 0.5, s1 = waxing ? 1 : 0, s2 = waxing ? (gib ? 1 : 0) : (gib ? 0 : 1);
  return f < 0.02 ? '' : f > 0.98 ? 'M1,8a7,7 0 1 0 14,0a7,7 0 1 0 -14,0Z' : `M${c},${c - r} A${r},${r} 0 0 ${s1} ${c},${c + r} A${rx.toFixed(2)},${r} 0 0 ${s2} ${c},${c - r}Z`;
}
function moonIcon(f, phase, up, bright) {   // lit part by phase (waxing lit on the right), glow by how bright it is in the sky
  const r = 7, c = 8, d = moonLit(f, phase), lit = d && `<path d="${d}" fill="#f4ecd2"/>`;
  const glow = up ? `filter:drop-shadow(0 0 ${(1 + 6 * bright).toFixed(1)}px rgba(255,240,200,${(0.2 + 0.7 * bright).toFixed(2)}))` : 'opacity:.55';
  return `<svg width="16" height="16" viewBox="0 0 16 16" style="${glow}" aria-hidden="true"><circle cx="${c}" cy="${c}" r="${r}" fill="#2b3138" stroke="#4a525c" stroke-width=".6"/>${lit}</svg>`;
}
function setupSlider() {
  const el = $('hour'); el.max = SL.length - 1; el.value = S.slot;
  const span = Math.max(1, SL.length - 1);
  $('ticks').innerHTML = NIGHTS.map((nt, i) => `<button data-night="${i}" style="left:${(nt.first + nt.last) / 2 / span * 100}%">${esc(nt.label)}</button>`).join('')
    + NIGHTS.slice(1).map(nt => `<i style="left:${(nt.first - 0.5) / span * 100}%"></i>`).join('');
  placeTicks();
}
function placeTicks() {                     // a night with few hours left has no room for its name: it moves left, the next ones make way
  const box = $('ticks'), w = box.clientWidth, B = [...box.querySelectorAll('button')]; if (!w) return;
  let end = -14;                            // the names may start in the side margin
  for (const b of B) { const n = NIGHTS[+b.dataset.night], half = b.offsetWidth / 2, x = Math.max(end + half, (n.first + n.last) / 2 / Math.max(1, SL.length - 1) * w); b.style.left = x + 'px'; end = x + half; }
}
const goodOf = a => a ? a.goodKp ?? goodAt(...a.at) : GOOD;                 // the level at the area's town
function skyFacts(ms, area, cloud) {        // Kp, moon and clouds in a few words each, for the header and the share card. cloud: % at the clearest spot
  const kp = kpAt(ms), d = new Date(ms), ill = Moon.illumination(d), alt = Moon.altitude(d, ...(area || RG).center), mb = alt > 0 ? ill.fraction * Math.min(1, Math.sin(alt * Math.PI / 180) * 2.5) : 0;
  return { kp, lv: kpLevel(kp), kpText: 'Kp ' + Math.round(kp) + ' ' + kpWord(kp, goodOf(area)), ill, alt, mb,
    moon: alt <= 0 ? ['Moon down', 'good', 'g'] : mb > 0.6 ? ['Bright moon', 'ok', 'o'] : mb > 0.25 ? ['Some moonlight', 'ok', 'o'] : ['Dim moon', 'good', 'g'],
    clouds: cloud < CLEAR ? ['Clear spots', 'good', 'g'] : cloud < 60 ? ['Some cloud', 'ok', 'o'] : ['Cloudy', 'bad', 'b'] };
}
function renderTop() {
  const sl = SL[S.slot], ms = sl.t, nt = NIGHTS[sl.n], ranked = RT.ranked(ms, AREA), cmin = Math.min(...ranked.map(r => r.p.cloud));   // cmin: clouds at the clearest spot
  const { kp: kph, lv, kpText, ill, alt, mb, moon: mv, clouds: cv } = skyFacts(ms, AREA, cmin);
  $('kpchip').className = 'chip ' + KPC[lv];
  $('kpchip').textContent = kpText;
  $('kpchip').title = 'Kp ' + kph.toFixed(1) + ' at ' + hourLabel(ms) + (NEW ? ', same across the region' : `. Good starts at Kp ${areaGood()} around ${AREA.town}`);
  $('moonchip').className = 'chip moon m' + mv[2];
  $('moonchip').title = Math.round(ill.fraction * 100) + '% lit, ' + (alt > 0 ? Math.round(alt) + '° up' : 'below the horizon') + ' at ' + hourLabel(ms);
  $('moonchip').innerHTML = moonIcon(ill.fraction, ill.phase, alt > 0, mb) + `<span>${mv[0]}</span><em>, ${mv[1]}</em>`;
  $('hourlabel').innerHTML = esc(hourLabel(ms) + ' · ' + nt.full) + (NEW && Date.now() - Date.parse(G.cloudsIssued) > 30 * H_MS ? ' <em>old cloud data</em>' : isRough(ms) ? ' <em>rough clouds</em>' : '');
  document.querySelectorAll('[data-night]').forEach(b => b.classList.toggle('on', +b.dataset.night === sl.n));
  const top = ranked[0], o = outlook(top.p);
  $('outlook').innerHTML = `<div class="steps">${STEPS.map((w, i) => `<span class="${i === o.i ? 'on s' + i : ''}">${esc(w)}</span>`).join('')}</div>
    <p>${esc(Offline.old() ? 'Old forecast, so check the sky first.' : o.advice)} Best${AREA ? ' near ' + esc(AREA.town) : ''}: ${esc(top.s.name.split(',')[0])} (${top.p.score}).</p>`;
  $('top3').innerHTML = ranked.slice(0, 3).map(({ s, p }) => card(s, p, hourLabel(ms))).join('');
  $('cloudchip').className = 'chip moon m' + cv[2];
  $('cloudchip').title = 'Clearest spot ' + Math.round(cmin) + '% cloud at ' + hourLabel(ms);
  $('cloudchip').innerHTML = cloudIcon(cmin) + `<span>${cv[0]}</span><em>, ${cv[1]}</em>`;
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
  else { pr = `<b>${!NEW && cmin > PERFECT ? 'Mostly clear' : 'Clear skies'}.</b> ${tip[0].toUpperCase() + tip.slice(1)} Best: ${esc(top.s.name.split(',')[0])}.`; cls = 'good'; }
  if (OUT) { pr = '<b>Forecast ran out.</b> Darkest spots only.'; cls = 'bad'; $('outlook').innerHTML = ''; }
  $('problem').className = 'problem ' + cls; $('problem').innerHTML = pr;
}
// Small pictures that say what words would: yellow cells for city light (none lit = dark), a ridge for what hides the north.
const lampIcon = '<svg width="11" height="14" viewBox="0 0 11 14" aria-hidden="true"><path d="M5.5 1a3.6 3.6 0 0 0-2 6.6c.5.4.7.9.7 1.6h2.6c0-.7.2-1.2.7-1.6a3.6 3.6 0 0 0-2-6.6zM4.2 11h2.6M4.7 12.8h1.6" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round"/></svg>';
function lights(d) {                        // d: darkness 0..1
  const n = Math.max(0, Math.min(5, Math.round((1 - d) * 5 + (d < 0.9 ? 0.2 : -0.2))));
  return `<span class="ic lights" role="img" aria-label="${esc(glowWord(d))}" title="${esc(glowWord(d))}">${lampIcon}${[0, 1, 2, 3, 4].map(i => `<i${i < n ? ' class="on"' : ''}></i>`).join('')}</span>`;
}
const clouds = c => `<span class="ic fc" title="Clouds">${cloudIcon(c)}${Math.round(c)}%</span>`;
const north = hz => hz === undefined ? '' : `<span class="ic" role="img" aria-label="${esc(viewWord(hz))}" title="${esc(viewWord(hz))}"><svg width="22" height="14" viewBox="0 0 22 14" aria-hidden="true"><path d="M0 13.5L5 ${(13 - Math.min(10, hz * 0.45)).toFixed(1)}L9 ${(13 - Math.min(10, hz * 0.3)).toFixed(1)}L15 ${(13 - Math.min(11, hz * 0.55)).toFixed(1)}L22 13.5z" fill="currentColor" opacity=".55"/><path d="M0 13.5h22" stroke="currentColor" stroke-width="1"/></svg>N</span>`;
const KINDS = { 'Pullout': 'M2 11V3h3.2a2.4 2.4 0 0 1 0 4.8H2', 'Side road': 'M4 13L6 1M10 13L8 1M7 3v1.5M7 7v1.5M7 11v1.5', 'Trailhead': 'M1 12L5 4l3 5 1.5-2.5L13 12z', 'Boat launch': 'M1 9h12l-2 3H3zM7 8V2l4 5H7', 'Viewpoint': 'M1 7s2.3-4 6-4 6 4 6 4-2.3 4-6 4-6-4-6-4zM7 5.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3' };
const kindIcon = k => `<svg class="kind" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="${KINDS[k] || KINDS.Pullout}" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const place2 = s => `${kindIcon(s.kind)}${esc(s.kind)}${s.road ? ' · ' + esc(s.road) : ''}`;
const dist = k => NEW ? (k < 9.5 ? Math.max(1, Math.round(k)) : Math.round(k)) + ' km' : Math.max(1, Math.round(k / 1.609344)) + ' mi';
const drive = m => m < 60 ? Math.max(1, Math.round(m < 20 ? m : m / 5 + 0.001) * (m < 20 ? 1 : 5)) + ' min' : (h => Math.floor(h) + ' h' + (h % 1 ? ' ' + (h % 1) * 60 + ' min' : ''))(Math.round(m / 30) / 2);
const away = s => { const d = ME && ME.d.get(s.id); return d ? `<b>${dist(d.km)}</b><small>${d.min === null ? 'straight line' : '~' + drive(d.min)}</small>` : ''; };
function card(s, p, when) {
  const o = outlook(p), faint = p.score < 40 ? ' faint' : '', tw = nightAt(p.ms) < 0.6;
  return `<button class="card ${kpClass(p.kp)}${faint}" data-spot="${esc(s.id)}">
    <span class="score">${p.score}</span>
    <span class="txt"><b>${esc(s.name)}${Saved.mark(s)}</b><small class="kindrow">${place2(s)}</small><span class="icons"><span class="ic fc">${esc(when)}</span>${clouds(p.cloud)}${tw ? '<span class="ic">Twilight</span>' : lights(p.dark)}${north(s.hz)}</span></span>
    <span class="end">${away(s)}<em>${esc(o.word)}</em></span></button>`;
}
// The saved spots of this map, or, after a tap on an alert on a phone that has none saved, the spots that alert is about.
function savedList(n) {
  const g = Q.get('near'), own = Saved.list(), L = own.length || !g ? own : SPOTS.filter(s => SpotAlerts.groupOf(RG.id, s).id === g);
  return L.map(s => ({ s, b: SpotAlerts.best(RT, s, nightSlots(n)) || bestSlot(n, s) })).sort((a, b) => outlook(b.b.p).i - outlook(a.b.p).i || b.b.p.score - a.b.p.score);
}
function renderSpots() {
  const n = SL[S.slot].n, near = S.near && ME && !S.saved;
  const list = S.saved ? savedList(n) : near ? SPOTS.filter(s => ME.d.has(s.id)).map(s => ({ s, d: ME.d.get(s.id) })).sort((a, b) => a.d.km - b.d.km).slice(0, 15).map(({ s }) => ({ s, b: bestSlot(n, s) }))
    : areaSpots().map(s => ({ s, b: bestSlot(n, s) })).sort((a, b) => b.b.i - a.b.i || worth(b.s, b.b.p) - worth(a.s, a.b.p));
  $('spotlist').innerHTML = (near ? strip('You', ...ME.at, ME.d, bestHere(n)) : '') + list.slice(0, S.saved ? 99 : 15).map(({ s, b }) => card(s, b.p, hourLabel(b.t))).join('')
    + (S.saved ? (list.length ? '' : `<p class="empty">${Saved.star(false)}Open a spot and tap Save.</p>`) + Saved.elsewhere() : '');
  $('spotnights').innerHTML = NIGHTS.map((nt, i) => `<button data-night="${i}" class="${i === n ? 'on' : ''}">${esc(nt.label)}</button>`).join('');
  $('spotorder').innerHTML = [['best', 'Best'], ['near', 'Near me'], ['saved', 'Saved']].map(([k, t]) => { const on = k === (S.saved ? 'saved' : S.near ? 'near' : 'best'); return `<button data-order="${k}" class="${on ? 'on' : ''}" aria-pressed="${on}">${t}</button>`; }).join('');
  $('spotsub').textContent = S.say || (S.saved ? '' : near ? 'Nearest first, each at its best hour. Your location stays on this device.' : 'Each at its best hour that night.');
}
// ---------- you, or a town: how it is there, and the nearest place that is darker ----------
const inMap = (la, lo) => { const [x, y] = merc(la, lo); return x > 0 && x < 1 && y > 0 && y < 1; };
const bestHere = n => { let b = null; for (const sl of nightSlots(n)) { const p = pointAt(sl.t, ...ME.at); if (!b || p.score > b.score || !p.score && p.cloud < b.cloud) b = p; } return b.ms; };
function hereDark(la, lo) {                 // darkness where someone stands: the map's cell, or the town they are in when that is brighter
  const [x, y] = merc(la, lo); let d = sample(DARK, x, y) / 250;
  for (const [a, b, v] of G.towns || []) { const k = Near.km(la, lo, a, b); if (k < 2.5) d = Math.min(d, v + (1 - v) * (1 - Math.exp(-((k / 1.2) ** 2)))); }
  return d;
}
function strip(name, la, lo, D, ms) {
  const p = pointAt(ms, la, lo, { dark: hereDark(la, lo) }), k = Math.round(p.kp), here = p.dark;
  const word = OUT ? '' : nightAt(ms) < 0.6 ? 'Twilight' : p.cloud >= 60 ? 'Cloudy' : k < p.good ? 'Faint, if any' : here < 0.2 ? 'Bright ones may show' : 'You might see it here';
  // darker: clearly less light, and not under much more cloud. The quickest to reach wins.
  const far = s => { const d = D.get(s.id); return d.min ?? d.km / 0.8; };
  const R = SPOTS.filter(s => D.has(s.id)).map(s => ({ s, d: D.get(s.id), p: pointAt(ms, s.lat, s.lon, s) })), clear = q => q.p.cloud <= Math.max(CLEAR, p.cloud + 10);
  const pick = lim => { const L = R.filter(q => q.p.dark >= lim); const C = L.filter(clear); return (C.length ? C : L).reduce((a, b) => !a || far(b.s) < far(a.s) ? b : a, null); };
  const q = here >= 0.85 ? null : pick(Math.min(0.9, here + 0.25));
  const cell = (cls, t, pp, w, attr = '') => `<${attr ? 'button' : 'span'} class="side ${cls}" ${attr}><b>${esc(t)}</b><span class="icons">${lights(pp.dark)}${clouds(pp.cloud)}</span><em>${w}</em></${attr ? 'button' : 'span'}>`;
  return `<div class="strip">${cell('here', name, p, esc(q ? word : here >= 0.85 ? (word === 'You might see it here' ? 'Dark here already' : word) : word))}${q ? `<i class="arrow" aria-hidden="true"></i>${cell('go', 'Darker', q.p, `${dist(q.d.km)}${q.d.min === null ? '' : ' · ~' + drive(q.d.min)}`, `data-spot="${esc(q.s.id)}" aria-label="Darker: ${esc(q.s.name)}"`)}` : ''}</div>`;
}
async function showTown(t) {                // tap a town's name on the map
  if (!t) { S.town = null; renderStrip(); return; }
  const D = await Near.from(t.la, t.lo, SPOTS); S.town = { ...t, D }; renderStrip();
}
function renderStrip() {
  const el = $('strip'), ms = SL[S.slot].t;
  el.innerHTML = S.town ? strip(S.town.nm, S.town.la, S.town.lo, S.town.D, ms) : S.showMe && ME ? strip('You', ...ME.at, ME.d, ms) : '';
  el.hidden = !el.innerHTML;
}
async function nearMe(map) {
  S.say = 'Finding you...'; S.near = !map || S.near; renderSpots();
  try {
    const at = await Near.locate();
    if (!inMap(...at)) throw `You are outside this map${Object.keys(window.REGIONS).length > 1 ? '. Pick another region at the top.' : '.'}`;
    ME = { at, d: await Near.from(...at, SPOTS) }; S.say = null; S.town = null; S.showMe = true;
    if (AREAS) setArea(AREAS.reduce((a, b) => milesFrom(...b.at, ...at) < milesFrom(...a.at, ...at) ? b : a));
    if (map) goTo(at);
  } catch (e) { S.say = typeof e === 'string' ? e : "Couldn't get your location. Try again."; if (!ME) S.near = false; if (map) { $('strip').innerHTML = `<div class="strip"><span class="side"><em>${esc(S.say)}</em></span></div>`; $('strip').hidden = false; } }
  const say = S.say; renderSpots(); S.say = null; renderTop(); if (!say) renderStrip(); draw();
}
function closeSheet() { $('sheet').hidden = true; S.spot = null; Plan.closed(); Card.closed(); }
function openSpot(id) {
  const s = SPOTS.find(x => x.id === id) || Saved.get(id); if (!s) return; S.spot = id; Plan.closed(); Card.closed();
  const sl = SL[S.slot], slots = nightSlots(sl.n), pts = slots.map(x => pointAt(x.t, s.lat, s.lon, s)), p = pointAt(sl.t, s.lat, s.lon, s);
  const og = outlook(p), op = outlook(p, 'photo');
  const moon = p.moonAlt > 0 ? `${Math.round(p.moonIll * 100)}% lit, ${Math.round(p.moonAlt)}° up` : `${Math.round(p.moonIll * 100)}% lit, below the horizon`;
  $('sheetbody').innerHTML = `
    <div class="sheethead"><h2>${esc(s.name)}</h2>${Saved.button(s)}</div><p class="muted kindrow">${place2(s)}${ME && ME.d.get(s.id) ? ' · ' + away(s).replace(/<[^>]+>/g, ' ').trim().replace(/\s+/g, ' ') : ''}</p><p class="muted">Picked from map data. Nobody has checked it: is it open, plowed and public? Never stop on the highway itself.</p>
    ${Saved.sheet(s)}
    <div class="big ${kpClass(p.kp)}${p.score < 40 ? ' faint' : ''}"><span class="score">${p.score}</span><span><b>${esc(og.word)} at ${esc(hourLabel(sl.t))}</b><small>${esc(Offline.old() ? 'Old forecast, so check the sky first.' : og.advice)}</small></span></div>
    <div class="bars" style="grid-template-columns:repeat(${pts.length},minmax(0,1fr))">${pts.map((q, i) => `<button class="bar ${kpClass(q.kp)} ${slots[i].t === sl.t ? 'sel' : ''}" data-slot="${NIGHTS[sl.n].first + i}" aria-label="${hourLabel(slots[i].t)} score ${q.score}">
      <i style="height:${Math.max(4, q.score)}%"></i><em>${q.score}</em><small>${hourLabel(slots[i].t).replace(/ (AM|PM)/, '')}</small></button>`).join('')}</div>
    ${Plan.buttons(s, sl.t)}
    <dl><dt class="fc">Clouds</dt><dd class="fc">${Math.round(p.cloud)}% (${NEW ? 'overhead and to the north, Environment Canada' + (isRough(sl.t) ? ', rough this far out' : '') : (s.view !== undefined ? 'overhead and to the north, ' : '') + (G.ecmwfRun ? 'NWS and ECMWF forecasts' : 'NWS forecast')})</dd><dt>Sky glow</dt><dd>${esc(nightAt(p.ms) < 0.6 ? 'Twilight' : glowWord(p.dark))} (darkness ${Math.round(p.dark * 100)})</dd>${s.hz !== undefined ? `<dt>View north</dt><dd>${esc(viewWord(s.hz))}. ${s.hz < 2 ? 'Clear almost to the horizon.' : `Hills and trees hide about the lowest ${Math.round(s.hz)}°.`}</dd>` : ''}
    <dt>Moon</dt><dd>${moon}</dd><dt class="fc">Kp</dt><dd class="fc">${p.kp.toFixed(1)} ${kpWord(p.kp, p.good)}, Good needs about Kp ${p.good} here${NEW ? '' : ' and a clear sky'}</dd>
    <dt class="fc">For photos</dt><dd class="fc">${esc(op.word)}. ${esc(Offline.old() ? '' : op.advice)}</dd></dl>`;
  $('sheet').hidden = false;
}
// for saved.js
window.openSpot = openSpot; window.spotOpen = () => S.spot && !$('sheet').hidden ? SPOTS.find(x => x.id === S.spot) || Saved.get(S.spot) : null;
window.appRefresh = () => { if (!ready) return; renderSpots(); draw(); const el = document.querySelector('.sheetin'), y = el.scrollTop; if (window.spotOpen()) { openSpot(S.spot); el.scrollTop = y; } };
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
    (G.cloudsIssued ? (NEW ? ' Clouds: Environment Canada forecast from ' : G.ecmwfRun ? ' Clouds: average of the National Weather Service and ECMWF forecasts, ' : ' Clouds: National Weather Service forecast issued ') + ak(G.cloudsIssued) + '.' : '') + ' Data refreshes by 4 AM and 4 PM Alaska time, and a few times in between.';
  renderFresh();
  if (window.Sun) Sun.show($('sun'), S.tab === 'space', { town: HERE().town, need: areaGood(), at: AREA ? AREA.at : RG.center, tz: TZ, kp: KPR, sky: skyNow });   // sun.js: live solar wind and news, never touches a rating
}
function skyNow(ms) {                       // the clearest spot of the area now, null when the cloud forecast doesn't cover it
  ms = Math.floor(ms / 6e5) * 6e5;
  const F = RT.frames(); if (!F.length || ms > F[F.length - 1].t) return null;
  const b = areaSpots().map(s => ({ s, c: pointAt(ms, s.lat, s.lon, s).cloud })).reduce((a, x) => (x.c < a.c ? x : a));
  return { cloud: b.c, name: b.s.name.split(',')[0] };
}
function renderAll() {
  document.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === S.tab));
  document.querySelectorAll('section.view').forEach(v => v.hidden = v.id !== 'v-' + S.tab);
  $('hour').value = S.slot;
  renderTop(); renderSpots(); renderSpace(); renderStrip(); Plan.refresh(); Saved.tab();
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
function setSlot(i) { S.slot = Math.max(0, Math.min(SL.length - 1, i)); $('hour').value = S.slot; renderTop(); renderStrip(); draw(); if (S.spot && !$('sheet').hidden) openSpot(S.spot); }
document.addEventListener('click', e => {
  const t = e.target.closest('[data-night],[data-tab],[data-spot],[data-slot],[data-order],#locate,#sheetclose');
  if (!t) return;
  if (t.id === 'sheetclose') { closeSheet(); return; }
  if (t.id === 'locate') { nearMe(true); return; }
  if (t.dataset.order) { S.saved = t.dataset.order === 'saved'; if (t.dataset.order === 'near') nearMe(false); else { S.near = false; renderSpots(); } return; }
  if (t.dataset.night) { setSlot(jump(NIGHTS[+t.dataset.night])); renderSpots(); return; }
  if (t.dataset.tab) { S.tab = t.dataset.tab; history.replaceState(null, '', '#' + S.tab); mainEl.scrollTop = 0; renderAll(); return; }
  if (t.dataset.slot) { setSlot(+t.dataset.slot); return; }
  if (t.dataset.spot) openSpot(t.dataset.spot);
});
$('hour').addEventListener('input', e => setSlot(+e.target.value));
$('hour').addEventListener('change', () => renderSpots());
$('sheet').addEventListener('click', e => { if (e.target.id === 'sheet') closeSheet(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });
const fit = new ResizeObserver(() => { if (S.tab === 'map' && ready) { resize(); placeTicks(); } updateBar(); }); fit.observe(mainEl); fit.observe(cv.parentElement);   // the map takes what the header and the slider leave

document.addEventListener('visibilitychange', () => { if (!document.hidden && ready) { overlayCache.clear(); draw(); checkFresh(); } });
window.addEventListener('pageshow', () => { if (ready) { overlayCache.clear(); draw(); } });

// ---------- how fresh the data is ----------
// The site is rebuilt just before 4 AM and 4 PM Alaska time. If GitHub's timer runs late, Alaska's clouds come straight
// from the National Weather Service instead, averaged with the ECMWF half that is online (nws.js), so nobody plans on a forecast from before the last 4 o'clock.
let G_UPDATED = Date.parse(G.updated || 0), direct = null, working = false;
const F_AK = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Anchorage', hour: 'numeric', hourCycle: 'h23' });
function lastFour(now = Date.now()) { let t = Math.floor(now / H_MS) * H_MS; while (![4, 16].includes(+F_AK.format(t))) t -= H_MS; return t; }
const behind = () => G_UPDATED < lastFour() - 20 * 6e4;
function renderFresh() {
  const at = direct || G_UPDATED, el = $('fresh'); if (!at) return;
  const mins = Math.max(0, Math.round((Date.now() - at) / 6e4)), ago = mins < 60 ? mins + ' min ago' : Math.round(mins / 60) + ' h ago';
  const same = F_KEY.format(at) === F_KEY.format(Date.now());
  const tm = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' }).format(at);
  el.textContent = `Updated ${same ? '' : F_WD.format(at) + ' '}${tm} ${NEW ? RG.tzName : 'Alaska time'} (${ago})${working ? ', getting a newer one...' : ''}`;
  Offline.show(at);                         // offline.js: the strip with the age, when there is no signal or the forecast is old
  el.classList.toggle('old', !working && mins > 13 * 60);
}
function rebuild() {                        // the nights again, on the same hour if it is still ahead
  const t = SL.length ? SL[S.slot].t : null; buildTimeline();
  if (t !== null) { const i = SL.findIndex(x => x.t >= t); if (i >= 0) S.slot = i; }
  setupSlider();
}
function goDirect() {
  if (NEW || working || !window.Worker || navigator.onLine === false) return;
  working = true; renderFresh();
  const w = new Worker('nws.js' + (window.APPV || '')), end = () => { working = false; w.terminate(); clearTimeout(tm); renderFresh(); }, tm = setTimeout(end, 9e4);
  w.onerror = end;
  w.onmessage = e => {
    const r = e.data;
    if (r.frames && r.issued >= Date.parse(G.cloudsIssued || 0)) {
      RT.setFrames(r.frames); G.cloudsIssued = new Date(r.issued).toISOString(); G.ecmwfRun = r.ecmwf; G_UPDATED = direct = Date.now(); Offline.keepClouds(r, direct);
      overlayCache.clear(); rebuild(); if (!ready) begin(); else renderAll();
    }
    end();
  };
  w.postMessage({ w: GW, h: GH, bbox: G.bbox });
}
let lastCheck = Date.now();
function checkFresh() {                     // the page comes back on screen, or stays open: newer data may be out
  renderFresh();
  if (ready && !OUT && !document.hidden && phaseNow() !== phase) { rebuild(); renderAll(); }      // left open past midnight, 3 AM or 8 AM: tonight is another night now
  if (document.hidden || Date.now() - lastCheck < 5 * 6e4) return; lastCheck = Date.now();
  fetch('data/updated.json?' + lastCheck, { cache: 'no-store', signal: AbortSignal.timeout?.(2e4) }).then(r => r.json()).then(j => {
    Offline.heard(true); renderFresh();
    let tried = null; try { tried = sessionStorage.getItem('aurora.reload'); } catch (e) { tried = j.updated; }
    if (Date.parse(j.updated) > G_UPDATED + 10 * 6e4 && tried !== j.updated && !document.getElementById('tour')) { sessionStorage.setItem('aurora.reload', j.updated); location.reload(); }   // once per update
    else if (behind()) goDirect();
  }).catch(() => { Offline.heard(false); renderFresh(); if (behind()) goDirect(); });
}
setInterval(checkFresh, 6 * 6e4);
Offline.onchange = back => { renderFresh(); if (back) { lastCheck = 0; checkFresh(); } };   // signal lost or back

// ---------- share the plan (plan.js) ----------
function paintMap(c, v, ms, relief) {       // terrain, clouds, light glow and roads on another canvas, for the plan's small map and the share card. relief: called once the terrain is down
  const L = v.s < 0.5 ? 2 : 1, U = TILE * L, k = v.dpr * v.s, X = i => Math.round(i * U * k + v.dpr * v.tx), Y = j => Math.round(j * U * k + v.dpr * v.ty);
  const map = () => c.setTransform(k, 0, 0, k, v.dpr * v.tx, v.dpr * v.ty);
  c.imageSmoothingQuality = 'high'; map(); c.drawImage(imgT, 0, 0, MW, MH); if (relief) relief(); c.setTransform(1, 0, 0, 1, 0, 0);
  for (let j = Math.max(0, Math.floor(-v.ty / v.s / U)); j < Math.min(Math.ceil(MH / U), (v.h - v.ty) / v.s / U); j++) for (let i = Math.max(0, Math.floor(-v.tx / v.s / U)); i < Math.min(Math.ceil(MW / U), (v.w - v.tx) / v.s / U); i++) c.drawImage(overlayTile(ms, L, i, j), X(i), Y(j), X(i + 1) - X(i), Y(j + 1) - Y(j));
  map(); c.globalCompositeOperation = 'screen'; c.drawImage(imgL, 0, 0, MW, MH); c.globalCompositeOperation = 'source-over';
  c.strokeStyle = 'rgba(110,140,168,0.95)'; c.lineWidth = Math.max(2, 1 / v.s); c.lineJoin = 'round'; c.stroke(roadPath);
}
Plan.init({
  esc, dist, place: place2, kpClass, toMap, inMap, areaOf, outlook, AREAS, MW, MH, spots: SPOTS, paint: paintMap,
  pointAt: (ms, s) => pointAt(ms, s.lat, s.lon, s), first: () => SL[0].t,
  nightOf: t => { if (OUT) return null; const key = F_KEY.format(t - 12 * H_MS), i = NIGHTS.findIndex(n => n.key === key); return i < 0 || t > SL[NIGHTS[i].last].t ? null : { i, name: NIGHTS[i].name, wd: F_WD.format(NIGHTS[i].eve), full: NIGHTS[i].full }; },
  icons: (s, p) => `${clouds(p.cloud)}${nightAt(p.ms) < 0.6 ? '<span class="ic">Twilight</span>' : lights(p.dark)}${north(s.hz)}<span class="ic">Kp ${Math.round(p.kp)}</span>`,
  body: h => { $('sheetbody').innerHTML = h; }, show: () => { $('sheet').hidden = false; }, hide: closeSheet, center: at => { S.at = at; S.tab = 'map'; renderAll(); }
});

// ---------- share card (card.js) ----------
Card.init({
  esc, toMap, MW, MH, CLEAR, paint: paintMap, body: h => { $('sheetbody').innerHTML = h; }, show: () => { $('sheet').hidden = false; document.querySelector('.sheetin').scrollTop = 0; },
  pick: id => { const s = id ? SPOTS.find(x => x.id === id) || Saved.get(id) : null; S.spot = null; Plan.closed(); return { s, t: SL[S.slot].t }; },   // the hour on the slider
  file: ms => { const [m, d, y] = NIGHTS[SL.find(x => x.t === ms).n].key.split('/'); return `aurora-${y}-${m}-${d}.jpg`; },   // the evening's date
  say: (s, ms) => { const n = Card.about(s, ms); return `${n.o.word}, ${n.place}, ${n.hour}, ${n.day}`; },
  night(s, ms) {                            // what the card says. s: the spot when it is shown, else null: then only the area
    const area = AREAS && s ? AREAS.find(a => a.id === areaOf(s)) : AREA, ranked = RT.ranked(ms, area), p = s ? pointAt(ms, s.lat, s.lon, s) : ranked[0].p;
    const cloud = s ? p.cloud : Math.min(...ranked.map(r => r.p.cloud)), f = skyFacts(ms, area, cloud), nt = NIGHTS[SL.find(x => x.t === ms).n], dark = nightAt(ms), tone = { g: '#3ddc84', o: '#d9a441', b: '#ff7a6b' };
    return { place: s ? s.name : (area || RG).town + ' area', o: outlook(p), hour: hourLabel(ms), day: nt.full, center: area ? area.at : RG.center,
      lv: f.lv, power: Math.max(0.04, Math.min(1, (Math.round(f.kp) - p.good + 3) / 7)), see: Math.max(0, 1 - p.cloud / 100) * dark, cloud: p.cloud, dusk: dark < 0.6,
      towns: TOWNS.filter(t => !t[3]).sort((a, b) => (b[0] === (area || RG).town) - (a[0] === (area || RG).town)),
      facts: [{ word: f.kpText, col: f.lv === 4 ? '#b9a0ff' : KPCOL[f.lv] }, { word: s && f.clouds[2] === 'g' ? 'Clear' : f.clouds[0], col: tone[f.clouds[2]], cloud }, { word: f.moon[0], col: tone[f.moon[2]], moon: { up: f.alt > 0, lit: moonLit(f.ill.fraction, f.ill.phase) } }],
      old: Offline.old(), age: Date.now() - (direct || G_UPDATED) > 13 * H_MS ? 'Forecast from ' + F_WD.format(direct || G_UPDATED) + ' ' + hourLabel(direct || G_UPDATED) : '',
      credit: 'Map © OpenStreetMap contributors. Clouds: ' + (NEW ? 'Environment and Climate Change Canada.' : (G.ecmwfRun ? 'average of NWS and © ECMWF (CC BY 4.0).' : 'NWS.')) };
  }
});

// ---------- start ----------
function regionText() {                     // wording that differs outside Alaska
  if (!NEW) return;
  document.title = 'Aurora viewing pilot: ' + RG.name;
  const src = (u, t) => `<a href="${u}" target="_blank" rel="noopener">${t}</a>`;
  $('scorenote').textContent = `Colors follow the Kp: dull green is too weak for ${RG.town}, ${GOOD <= 4 ? 'green 4, ' : ''}pink 5, purple 6 and up. Faded: under 40.`;
  $('spacenote').textContent = `${RG.town} is farther south than Alaska, so it needs a stronger aurora: about Kp ${GOOD} for a good night. Weaker aurora stays low in the north. Within this map the strength is about the same everywhere, so clouds, city light and an open view north decide where to go.`;
  $('kphead').textContent = 'Kp by 3-hour block, ' + RG.tzName;
  $('credits').innerHTML = `Data: ${src('https://www.swpc.noaa.gov/', 'NOAA SWPC')}. Clouds: Data Source: Environment and Climate Change Canada (${src('https://eccc-msc.github.io/open-data/licence/readme_en', 'licence')}). Roads and places: ${src('https://www.openstreetmap.org/copyright', '© OpenStreetMap contributors')}. ${src('https://earthdata.nasa.gov/', 'NASA VIIRS night lights')}, ${src('https://registry.opendata.aws/terrain-tiles/', 'AWS Terrain Tiles')}. Trees and water: ${src('https://esa-worldcover.org/', '© ESA WorldCover project 2021')}, contains modified Copernicus Sentinel data (CC BY 4.0). Moon math from ${src('https://github.com/mourner/suncalc', 'SunCalc')} (BSD). Not a safety tool: check ${RG.id === 'edmonton' ? src('https://511.alberta.ca/', '511 Alberta') : src('https://www.drivebc.ca/', 'DriveBC')} and the official forecast before you drive.`;
}
function openSaved() {                      // ?saved=lat,lon opens that saved spot (a tap in another region's list)
  const [la, lo] = (Q.get('saved') || '').split(',').map(Number), s = Saved.list().find(x => Math.abs(x.lat - la) < 1e-3 && Math.abs(x.lon - lo) < 1e-3); if (s) openSpot(s.id);
}
function begin() { buildRoads(); buildBright(); ready = true; renderAll(); markArea(); if (Plan.linked) Plan.open(); if ($('sheet').hidden) Tour.maybeStart(); }
function start() {
  regionText();
  const h = location.hash.slice(1); if (['map', 'spots', 'space', 'alerts'].includes(h)) S.tab = h;
  const imgC = new Image(); let n = 0, own = null;     // own: clouds this phone read straight from the Weather Service earlier
  const go = () => {
    if (++n < 4) return;
    try { RT.setFrames(G.frames && imgC.naturalWidth ? framesFromPng(imgC) : legacyFrames()); } catch (e) { RT.setFrames(G.clouds ? legacyFrames() : []); }
    if (own && own.issued > Date.parse(G.cloudsIssued || 0)) { RT.setFrames(own.frames); G.cloudsIssued = new Date(own.issued).toISOString(); G_UPDATED = direct = own.at; }
    if (!RT.frames().length) { $('outlook').textContent = NEW ? 'Cloud data did not load. Try reloading.' : 'Getting the cloud forecast...'; goDirect(); return; }
    renderFresh(); buildTimeline(); setupSlider(); begin(); openSaved(); if (behind() || Q.has('direct')) goDirect();   // ?direct tests the fallback
  };
  imgT.onload = imgL.onload = imgC.onload = go; imgC.onerror = go;
  const v = '?v=' + encodeURIComponent(G.updated || ''); imgT.src = RG.dir + (RG.terrain || 'terrain.jpg') + v; imgL.src = RG.dir + (RG.light || 'light.png') + v;
  if (G.frames) imgC.src = RG.dir + 'clouds.png' + v; else go();
  Offline.clouds(G_UPDATED).then(r => { own = r; }).finally(go);
  // Live Kp refresh where the browser allows it; the hourly job keeps data/kp.js fresh either way.
  fetch('https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json').then(r => r.json()).then(j => {
    if (!Array.isArray(j) || !j.length) return;
    if (Array.isArray(j[0])) { const hd = j[0]; j = j.slice(1).map(r => Object.fromEntries(hd.map((k, i) => [k, r[i]]))); }
    const rows = j.filter(x => x && x.time_tag && x.kp !== null && x.kp !== '').map(x => ({ t: Date.parse(String(x.time_tag).slice(0, 16).replace(' ', 'T') + ':00Z'), kp: +x.kp, type: x.observed === 'predicted' ? 'p' : x.observed === 'estimated' ? 'e' : 'o' }));
    if (rows.length < 8) return;
    const lastT = rows[rows.length - 1].t, longR = KPR.filter(r => r.type === 'l' && r.t > lastT);
    KPR.length = 0; KPR.push(...rows.filter(r => r.t >= Date.now() - 36 * H_MS), ...longR);
    KP.fetched = new Date().toISOString(); KP.live = true; Offline.keepKp(KP.fetched, KPR); if (ready) renderAll();
  }).catch(() => {});
}
start();
}
