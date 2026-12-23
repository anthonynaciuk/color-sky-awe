// Aurora viewing pilot. Plain script, no build step.
// Data: window.GRIDS (clouds + darkness), window.KP, window.SPOTS/ROADS/TOWNS, window.Moon.
{
const G = window.GRIDS, GW = G.grid.w, GH = G.grid.h;
const [X0, Y0, X1, Y1] = G.bbox;
const MW = 1000, MH = 1548;                 // map raster size (terrain.jpg / light.png)
const HOURS = ['6 PM','7 PM','8 PM','9 PM','10 PM','11 PM','12 AM','1 AM'];
const NIGHTS = G.nights || [           // written hourly by tools/refresh.py; fallback = first snapshot
  { id:'n1', label:'Tonight', day:'Tue Dec 22', start: Date.UTC(2026,11,23,3) },
  { id:'n2', label:'Tomorrow', day:'Wed Dec 23', start: Date.UTC(2026,11,24,3) }
];
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

// ---------- state ----------
let S = { tab:'map', night:0, hour:3, goal:'see', spot:null };
try { const g = localStorage.getItem('aurora.goal'); if (g) S.goal = g; } catch(e) {}

// ---------- grids ----------
const bytes = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0));
const FR = {}; for (const k in G.clouds) FR[k] = bytes(G.clouds[k]);
const DARK = bytes(G.dark);
const cloudCache = {};
function cloudGrid(n, h) {               // hourly cloud % grid, linear between 3-hourly NWS frames
  const key = n + '_' + h; if (cloudCache[key]) return cloudCache[key];
  const id = NIGHTS[n].id, f = ['03','06','09','12'].map(t => FR[id + '_' + t]);
  const i = Math.min(2, Math.floor(h / 3)), w = (h - i * 3) / 3, a = f[i], b = f[i + 1];
  const out = new Float32Array(GW * GH);
  for (let j = 0; j < out.length; j++) out[j] = a[j] * (1 - w) + b[j] * w;
  return cloudCache[key] = out;
}
function sample(arr, fx, fy) {           // bilinear, fx/fy 0..1 across the map
  const x = Math.max(0, Math.min(GW - 1.001, fx * GW - 0.5)), y = Math.max(0, Math.min(GH - 1.001, fy * GH - 0.5));
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, k = j * GW + i;
  return arr[k] * (1 - u) * (1 - v) + arr[k + 1] * u * (1 - v) + arr[k + GW] * (1 - u) * v + arr[k + GW + 1] * u * v;
}
function merc(lat, lon) {
  const X = lon * 20037508.34 / 180, Y = Math.log(Math.tan((90 + lat) * Math.PI / 360)) * 6378137;
  return [(X - X0) / (X1 - X0), (Y1 - Y) / (Y1 - Y0)];
}

// ---------- scores ----------
function kpAt(ms) {
  let v = null; for (const r of KP.rows) { const t = Date.parse(r[0] + ':00Z'); if (t <= ms) v = r[1]; }
  return v ?? 0;
}
const hourMs = (n, h) => NIGHTS[n].start + h * 3600e3;
function pointAt(n, h, lat, lon) {
  const [fx, fy] = merc(lat, lon);
  const cloud = sample(cloudGrid(n, h), fx, fy), dark = sample(DARK, fx, fy) / 250;
  const clear = Math.max(0, 1 - cloud / 100);
  const ms = hourMs(n, h), kp = kpAt(ms);
  const alt = Moon.altitude(new Date(ms), lat, lon), ill = Moon.illumination(new Date(ms)).fraction;
  const moonBright = alt > 0 ? ill * Math.min(1, Math.sin(alt * Math.PI / 180) * 2.5) : 0;
  return { cloud, dark, score: Math.round(100 * clear * dark), kp, moonAlt: alt, moonIll: ill, moonBright };
}
const STEPS = ["Won't see it", 'Long shot', 'Fair', 'Good', 'Exceptional'];
const ADVICE = {
  see:   ['Stay home tonight.', "Only if you're already out somewhere dark.", 'Worth a short drive to the best nearby spot.', 'Go. Pick the top spot within your drive time.', 'Drop everything and go to the darkest clear spot you can reach.'],
  photo: ['No shot tonight.', 'Not worth a print-quality trip.', 'Fine for scouting or practice. Keep it close.', 'Worth the drive for a keeper.', 'Once-a-season night. Drive to the best spot.']
};
function outlook(p, goal) {
  const k = Math.max(0, Math.min(9, Math.round(p.kp)));
  const kpf = goal === 'photo' ? [0.1,0.18,0.3,0.5,0.68,0.85,0.95,1,1,1][k] : [0.2,0.3,0.45,0.65,0.8,0.92,1,1,1,1][k];
  const v = kpf * (p.score / 100) * (1 - (goal === 'photo' ? 0.45 : 0.2) * p.moonBright);
  const i = v < 0.12 ? 0 : v < 0.3 ? 1 : v < 0.5 ? 2 : v < 0.72 ? 3 : 4;
  return { i, word: STEPS[i], advice: ADVICE[goal][i] };
}
function kpClass(kp) { const k = Math.round(kp); return k <= 2 ? 'kp-low' : k <= 4 ? 'kp-mid' : k === 5 ? 'kp-storm' : 'kp-big'; }
function glowWord(d) { return d > 0.9 ? 'Very dark' : d > 0.7 ? 'Dark' : d > 0.45 ? 'Some glow' : d > 0.2 ? 'Bright glow' : 'Washed out'; }
function miFromAnc(lat, lon) {
  const r = Math.PI / 180, a = 61.217 * r, b = lat * r, dl = (lon + 149.89) * r;
  const d = Math.acos(Math.min(1, Math.sin(a) * Math.sin(b) + Math.cos(a) * Math.cos(b) * Math.cos(dl))) * 3958.8;
  return Math.round(d);
}
function bestHour(n, s) {
  let best = null;
  for (let h = 0; h < 8; h++) { const p = pointAt(n, h, s.lat, s.lon); if (!best || p.score > best.p.score) best = { h, p }; }
  return best;
}
function nightKp(n) { let m = 0; for (let h = 0; h < 8; h++) m = Math.max(m, kpAt(hourMs(n, h))); return m; }
function kpWords(kp) {
  return kp < 2 ? 'Quiet. At most a faint glow low in the north from very dark spots.'
    : kp < 3 ? 'Low activity. A faint arc low on the northern horizon is possible from dark spots. Cameras see more than eyes.'
    : kp < 4 ? 'Active. A visible arc in the north that can surge overhead in bursts.'
    : kp < 5 ? 'Very active. Bright, moving aurora likely overhead from Southcentral if it clears.'
    : 'Storm level (G1 or higher). Bright aurora overhead and toward the south. Worth a drive if you can find clear sky.';
}

// ---------- map ----------
const cv = $('map'), ctx = cv.getContext('2d');
const base = document.createElement('canvas'); base.width = MW; base.height = MH;
const imgT = new Image(), imgL = new Image(); let loaded = 0;
const overlayCache = {};
let view = { s: 1, tx: 0, ty: 0 }, dpr = 1, cw = 0, ch = 0;

function toMap(lat, lon) { const [fx, fy] = merc(lat, lon); return [fx * MW, fy * MH]; }
function drawBase() {
  const b = base.getContext('2d');
  b.drawImage(imgT, 0, 0, MW, MH);
  b.globalCompositeOperation = 'screen'; b.drawImage(imgL, 0, 0, MW, MH); b.globalCompositeOperation = 'source-over';
  b.strokeStyle = 'rgba(95,122,147,0.95)'; b.lineWidth = 2; b.lineJoin = 'round';
  for (const r of ROADS) { b.beginPath(); r.forEach(([la, lo], i) => { const [x, y] = toMap(la, lo); i ? b.lineTo(x, y) : b.moveTo(x, y); }); b.stroke(); }
}
function overlay(n, h) {
  const key = n + '_' + h; if (overlayCache[key]) return overlayCache[key];
  const c = document.createElement('canvas'); c.width = MW; c.height = MH; const o = c.getContext('2d');
  const cg = cloudGrid(n, h), sp = 12, st = 6, buckets = {};
  const add = (w, x0, y0, x1, y1) => { const k = (Math.round(w * 4) / 4).toFixed(2); (buckets[k] ||= new Path2D()).moveTo(x0, y0); buckets[k].lineTo(x1, y1); };
  for (const dir of [1, -1]) {
    for (let k = -MH; k < MW + MH; k += sp) {
      for (let t = 0; t < MH; t += st) {
        const xa = k + dir * t, xb = k + dir * (t + st), xm = (xa + xb) / 2, ym = t + st / 2;
        if (xm < 0 || xm > MW) continue;
        const cl = sample(cg, xm / MW, ym / MH);
        if (dir === 1 && cl >= 18) add(0.5 + 2.8 * Math.pow((cl - 18) / 82, 1.1), xa, t, xb, t + st);
        if (dir === -1 && cl >= 60) add(0.4 + 1.8 * ((cl - 60) / 40), xa, t, xb, t + st);
      }
    }
  }
  o.strokeStyle = 'rgba(236,241,247,0.4)'; o.lineCap = 'butt';
  for (const k in buckets) { o.lineWidth = +k; o.stroke(buckets[k]); }
  // clear-and-dark pockets: outline where viewing score >= 50 (marching squares on an upsampled grid)
  const f = 2, w = GW * f, hh = GH * f, q = new Float32Array(w * hh);
  for (let j = 0; j < hh; j++) for (let i = 0; i < w; i++) {
    const fx = (i + 0.5) / w, fy = (j + 0.5) / hh;
    q[j * w + i] = (1 - sample(cg, fx, fy) / 100) * sample(DARK, fx, fy) / 250;
  }
  const T = 0.5, sx = MW / w, sy = MH / hh, P = new Path2D();
  const lerp = (a, b) => (T - a) / (b - a);
  for (let j = 0; j < hh - 1; j++) for (let i = 0; i < w - 1; i++) {
    const a = q[j*w+i], b = q[j*w+i+1], c2 = q[(j+1)*w+i+1], d = q[(j+1)*w+i];
    const idx = (a >= T) | (b >= T) << 1 | (c2 >= T) << 2 | (d >= T) << 3;
    if (idx === 0 || idx === 15) continue;
    const pts = [];
    if ((a >= T) !== (b >= T)) pts.push([i + lerp(a, b), j]);
    if ((b >= T) !== (c2 >= T)) pts.push([i + 1, j + lerp(b, c2)]);
    if ((d >= T) !== (c2 >= T)) pts.push([i + lerp(d, c2), j + 1]);
    if ((a >= T) !== (d >= T)) pts.push([i, j + lerp(a, d)]);
    for (let m = 0; m + 1 < pts.length; m += 2) { P.moveTo((pts[m][0] + .5) * sx, (pts[m][1] + .5) * sy); P.lineTo((pts[m+1][0] + .5) * sx, (pts[m+1][1] + .5) * sy); }
  }
  o.strokeStyle = 'rgba(143,211,255,0.95)'; o.lineWidth = 2.4; o.stroke(P);
  return overlayCache[key] = c;
}
function resize() {
  const r = cv.parentElement.getBoundingClientRect(); dpr = Math.min(2, window.devicePixelRatio || 1);
  const first = !cw; cw = r.width; ch = r.height;
  cv.width = cw * dpr; cv.height = ch * dpr; cv.style.width = cw + 'px'; cv.style.height = ch + 'px';
  if (first) fitView(); draw();
}
function fitView() {                      // start on Anchorage + Mat-Su
  view.s = Math.max(cw / MW, ch / MH) * 1.35;
  const [x, y] = toMap(61.5, -149.5);
  view.tx = cw / 2 - x * view.s; view.ty = ch / 2 - y * view.s; clamp();
}
function clamp() {
  const minS = Math.max(cw / MW, ch / MH); view.s = Math.max(minS, Math.min(minS * 6, view.s));
  view.tx = Math.min(0, Math.max(cw - MW * view.s, view.tx)); view.ty = Math.min(0, Math.max(ch - MH * view.s, view.ty));
}
let pins = [];
function draw() {
  if (loaded < 2 || !cw) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = '#050607'; ctx.fillRect(0, 0, cw, ch);
  ctx.setTransform(dpr * view.s, 0, 0, dpr * view.s, dpr * view.tx, dpr * view.ty);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(base, 0, 0); ctx.drawImage(overlay(S.night, S.hour), 0, 0);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.font = '500 11px Inter, system-ui, sans-serif'; ctx.textBaseline = 'middle';
  for (const [nm, la, lo] of TOWNS) {
    const [x, y] = toMap(la, lo), sx = x * view.s + view.tx, sy = y * view.s + view.ty;
    if (sx < -40 || sy < -10 || sx > cw + 40 || sy > ch + 10) continue;
    ctx.textAlign = 'center'; halo(nm, sx, sy + 14, 'rgba(230,234,238,0.7)'); ctx.textAlign = 'left';
  }
  pins = [];
  const ranked = SPOTS.map(s => ({ s, p: pointAt(S.night, S.hour, s.lat, s.lon) })).sort((a, b) => b.p.score - a.p.score);
  ranked.forEach(({ s, p }, rank) => {
    const [x, y] = toMap(s.lat, s.lon), sx = x * view.s + view.tx, sy = y * view.s + view.ty;
    if (sx < -20 || sy < -20 || sx > cw + 20 || sy > ch + 20) return;
    const col = { 'kp-low':'#8FAE97', 'kp-mid':'#3DDC84', 'kp-storm':'#FF5A5F', 'kp-big':'#B48CFF' }[kpClass(p.kp)];
    const label = String(p.score), bw = label.length * 7 + 10;
    ctx.fillStyle = 'rgba(8,10,12,0.85)'; ctx.strokeStyle = col; ctx.lineWidth = 1;
    roundRect(sx - bw / 2, sy - 9, bw, 18, 4); ctx.fill(); ctx.stroke();
    ctx.fillStyle = col; ctx.textAlign = 'center'; ctx.font = '600 11px Inter, system-ui, sans-serif'; ctx.fillText(label, sx, sy + 0.5);
    ctx.textAlign = 'left'; ctx.font = '500 11px Inter, system-ui, sans-serif';
    if (rank < 4 || view.s > 1.6 * Math.max(cw / MW, ch / MH)) halo(s.name.split(',')[0], sx + bw / 2 + 5, sy, '#FFFFFF');
    pins.push({ s, x: sx, y: sy });
  });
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
};
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', e => { ptrs.delete(e.pointerId); pinch0 = null; });
cv.addEventListener('wheel', e => { e.preventDefault(); const r = cv.getBoundingClientRect(); zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.0015)); clamp(); draw(); }, { passive: false });
function zoomAt(x, y, f) { const s2 = view.s * f; view.tx = x - (x - view.tx) * (s2 / view.s); view.ty = y - (y - view.ty) * (s2 / view.s); view.s = s2; }
$('zin').onclick = () => { zoomAt(cw / 2, ch / 2, 1.4); clamp(); draw(); };
$('zout').onclick = () => { zoomAt(cw / 2, ch / 2, 1 / 1.4); clamp(); draw(); };

// ---------- panels ----------
function renderTop() {
  const n = S.night, kp = nightKp(n), ms = hourMs(n, S.hour), kph = kpAt(ms);
  const ill = Moon.illumination(new Date(ms)), alt = Moon.altitude(new Date(ms), 61.5, -149.5);
  $('kpchip').className = 'chip ' + kpClass(kph);
  $('kpchip').textContent = 'Kp ' + kph.toFixed(1) + ' at ' + HOURS[S.hour] + ' · same regionwide';
  $('moonchip').textContent = 'Moon ' + Math.round(ill.fraction * 100) + '% lit, ' + (alt > 0 ? 'up ' + Math.round(alt) + '°' : 'below the horizon');
  $('hourlabel').textContent = HOURS[S.hour] + ' · ' + NIGHTS[n].day;
  const ranked = SPOTS.filter(s => s.id !== 'anchorage').map(s => ({ s, p: pointAt(n, S.hour, s.lat, s.lon) })).sort((a, b) => b.p.score - a.p.score);
  const top = ranked[0], o = outlook(top.p, S.goal);
  $('outlook').innerHTML = `<div class="steps">${STEPS.map((w, i) => `<span class="${i === o.i ? 'on' : ''}">${esc(w)}</span>`).join('')}</div>
    <p><b>${esc(o.word)}.</b> ${esc(o.advice)} Best right now: ${esc(top.s.name)}, score ${top.p.score}. Peak Kp tonight ${kp.toFixed(1)}.</p>`;
  $('top3').innerHTML = ranked.slice(0, 3).map(({ s, p }) => card(s, p, HOURS[S.hour])).join('');
}
function card(s, p, when) {
  const o = outlook(p, S.goal);
  return `<button class="card ${kpClass(p.kp)}" data-spot="${esc(s.id)}">
    <span class="score">${p.score}</span>
    <span class="txt"><b>${esc(s.name)}</b><small>${esc(when)} · ${Math.round(p.cloud)}% cloud · ${esc(glowWord(p.dark))} · ${miFromAnc(s.lat, s.lon)} mi from Anchorage</small></span>
    <span class="word">${esc(o.word)}</span></button>`;
}
function renderSpots() {
  const n = S.night;
  const list = SPOTS.map(s => ({ s, b: bestHour(n, s) })).sort((a, b) => b.b.p.score - a.b.p.score);
  $('spotlist').innerHTML = list.map(({ s, b }) => card(s, b.p, 'Best ' + HOURS[b.h])).join('');
  $('spotsub').textContent = NIGHTS[n].label + ', ' + NIGHTS[n].day + '. Ranked by best hour between 6 PM and 1 AM.';
}
function openSpot(id) {
  const s = SPOTS.find(x => x.id === id); if (!s) return; S.spot = id;
  const n = S.night, pts = HOURS.map((_, h) => pointAt(n, h, s.lat, s.lon)), p = pts[S.hour];
  const og = outlook(p, S.goal), oo = outlook(p, S.goal === 'see' ? 'photo' : 'see');
  const moon = p.moonAlt > 0 ? `${Math.round(p.moonIll * 100)}% lit, ${Math.round(p.moonAlt)}° up` : `${Math.round(p.moonIll * 100)}% lit, below the horizon`;
  $('sheetbody').innerHTML = `
    <h2>${esc(s.name)}</h2><p class="muted">${esc(s.note)} · ${miFromAnc(s.lat, s.lon)} mi from Anchorage, straight line</p>
    <div class="big ${kpClass(p.kp)}"><span class="score">${p.score}</span><span><b>${esc(og.word)}</b><small>${esc(og.advice)}</small></span></div>
    <div class="bars">${pts.map((q, h) => `<button class="bar ${kpClass(q.kp)} ${h === S.hour ? 'sel' : ''}" data-hour="${h}" aria-label="${HOURS[h]} score ${q.score}">
      <i style="height:${Math.max(4, q.score)}%"></i><em>${q.score}</em><small>${HOURS[h].replace(' ', '')}</small></button>`).join('')}</div>
    <dl><dt>Clouds</dt><dd>${Math.round(p.cloud)}% (NWS forecast)</dd><dt>Sky glow</dt><dd>${esc(glowWord(p.dark))} (darkness ${Math.round(p.dark * 100)})</dd>
    <dt>Moon</dt><dd>${moon}</dd><dt>Kp</dt><dd>${p.kp.toFixed(1)}, same across the region</dd>
    <dt>${S.goal === 'see' ? 'For photos' : 'Just to see it'}</dt><dd>${esc(oo.word)}. ${esc(oo.advice)}</dd></dl>
    <a class="btn" href="https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lon}" target="_blank" rel="noopener">Directions in Google Maps</a>`;
  $('sheet').hidden = false;
}
function renderSpace() {
  const rows = KP.rows, now = Date.parse(KP.fetched);
  $('kpbars').innerHTML = rows.map(r => {
    const t = Date.parse(r[0] + ':00Z'), d = new Date(t - 9 * 3600e3), hr = d.getUTCHours();
    const lab = hr === 0 ? ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][d.getUTCDay()] : '';
    return `<div class="kb ${kpClass(r[1])} ${r[2] === 'p' ? 'pred' : ''}" title="${esc(r[0])} UTC Kp ${r[1]}"><i style="height:${Math.max(3, r[1] / 9 * 100)}%"></i><small>${lab}</small></div>`;
  }).join('');
  $('spacetext').innerHTML = NIGHTS.map((nt, n) => {
    const kp = nightKp(n);
    return `<div class="card ${kpClass(kp)} static"><span class="score">${kp.toFixed(1)}</span><span class="txt"><b>${esc(nt.label)}, ${esc(nt.day)}, 6 PM to 1 AM</b><small>${esc(kpWords(kp))}</small></span></div>`;
  }).join('');
  $('kpsrc').textContent = (KP.live ? 'Live from NOAA SWPC, ' : 'NOAA SWPC snapshot, ') + new Date(KP.fetched).toLocaleString('en-US', { timeZone: 'America/Anchorage', dateStyle: 'medium', timeStyle: 'short' }) + ' Alaska time.';
}
function renderAll() {
  document.querySelectorAll('[data-night]').forEach(b => b.classList.toggle('on', +b.dataset.night === S.night));
  document.querySelectorAll('[data-goal]').forEach(b => b.classList.toggle('on', b.dataset.goal === S.goal));
  document.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === S.tab));
  document.querySelectorAll('section.view').forEach(v => v.hidden = v.id !== 'v-' + S.tab);
  $('hour').value = S.hour;
  renderTop(); renderSpots(); renderSpace();
  if (S.tab === 'map') requestAnimationFrame(() => { if (!cw) resize(); else draw(); });
  if (S.spot && !$('sheet').hidden) openSpot(S.spot);
  window.claude?.hot?.snapshot?.(() => S);
}

// ---------- events ----------
document.addEventListener('click', e => {
  const t = e.target.closest('[data-night],[data-goal],[data-tab],[data-spot],[data-hour],#sheetclose');
  if (!t) return;
  if (t.id === 'sheetclose') { $('sheet').hidden = true; S.spot = null; return; }
  if (t.dataset.night) S.night = +t.dataset.night;
  if (t.dataset.goal) { S.goal = t.dataset.goal; try { localStorage.setItem('aurora.goal', S.goal); } catch(e) {} }
  if (t.dataset.tab) { S.tab = t.dataset.tab; history.replaceState(null, '', '#' + S.tab); }
  if (t.dataset.hour) S.hour = +t.dataset.hour;
  if (t.dataset.spot) { openSpot(t.dataset.spot); }
  renderAll();
});
$('hour').addEventListener('input', e => { S.hour = +e.target.value; renderTop(); draw(); if (S.spot && !$('sheet').hidden) openSpot(S.spot); });
$('sheet').addEventListener('click', e => { if (e.target.id === 'sheet') { $('sheet').hidden = true; S.spot = null; } });
document.addEventListener('keydown', e => { if (e.key === 'Escape') { $('sheet').hidden = true; S.spot = null; } });
new ResizeObserver(() => { if (S.tab === 'map') resize(); }).observe(cv.parentElement);

// ---------- start ----------
function start(saved) {
  if (saved && typeof saved === 'object' && 'tab' in saved) S = Object.assign(S, saved);
  const h = location.hash.slice(1); if (['map','spots','space','about'].includes(h)) S.tab = h;
  imgT.onload = imgL.onload = () => { if (++loaded === 2) { drawBase(); draw(); } };
  imgT.src = 'data/terrain.jpg'; imgL.src = 'data/light.png';
  const ak = t => new Date(t).toLocaleString('en-US', { timeZone: 'America/Anchorage', dateStyle: 'medium', timeStyle: 'short' });
  if (G.cloudsIssued && $('cloudsrc')) $('cloudsrc').textContent = 'National Weather Service forecast grid (about 3 km), issued ' + ak(G.cloudsIssued) + ' Alaska time. Every 3 hours, blended to hourly.';
  if (G.updated && $('updsrc')) $('updsrc').textContent = 'Kp and clouds refresh every hour. Last refresh ' + ak(G.updated) + ' Alaska time.';
  renderAll(); resize();
  // Try a live Kp refresh. Blocked inside the Claude page, works from a normal web host.
  fetch('https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json').then(r => r.json()).then(j => {
    if (!Array.isArray(j) || !j.length) return;
    const rows = j.filter(x => x && x.time_tag).map(x => [x.time_tag.slice(0, 16), +x.kp, x.observed === 'predicted' ? 'p' : x.observed === 'estimated' ? 'e' : 'o']).slice(-29);
    if (rows.length) { KP.rows = rows; KP.fetched = new Date().toISOString(); KP.live = true; renderAll(); }
  }).catch(() => {});
}
window.claude?.hot?.ready ? window.claude.hot.ready(start) : start(window.claude?.hot?.data ?? {});
}
