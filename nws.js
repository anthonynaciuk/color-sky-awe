// Web worker: reads the newest National Weather Service cloud forecast for Alaska straight from NOAA's public copy on AWS.
// app.js starts it only when the site's own copy is from before the last 4 AM or 4 PM Alaska time (GitHub's timer can run late).
// It is averaged with ECMWF's forecast from the site's last refresh (data/ecmwf.json, a run half a day older is still good).
// In: {w, h, bbox}. Out: {frames: [{t, a}], issued, ecmwf: run or null} with cloud % per map cell, same math as tools/refresh.py.
// NDFD files are GRIB2: polar stereographic grid, complex packing with spatial differencing (template 5.3).
const FILES = ['VP.001-003', 'VP.004-007'].map(v => 'https://noaa-ndfd-pds.s3.amazonaws.com/opnl/AR.alaska/' + v + '/ds.sky.bin');
function unpack(b, s5, s7, n) {              // section 5 and 7 offsets -> Float32Array of values in file order, NaN = missing
  const dv = new DataView(b.buffer, b.byteOffset), sm = (o, k) => { let v = b[o] & 127; for (let i = 1; i < k; i++) v = v * 256 + b[o + i]; return b[o] & 128 ? -v : v; };
  if (dv.getUint16(s5 + 9) !== 3) throw new Error('packing');
  const R = dv.getFloat32(s5 + 11), E = 2 ** sm(s5 + 15, 2), D = 10 ** -sm(s5 + 17, 2), nb = b[s5 + 19], miss = b[s5 + 22];
  const NG = dv.getUint32(s5 + 31), w0 = b[s5 + 35], wb = b[s5 + 36], l0 = dv.getUint32(s5 + 37), li = b[s5 + 41], ll = dv.getUint32(s5 + 42), lb = b[s5 + 46], ord = b[s5 + 47], no = b[s5 + 48];
  let p = s7 + 5, acc = 0, have = 0;
  const bits = k => { while (have < k) { acc = ((acc & 0xffffff) << 8 | b[p++]) >>> 0; have += 8; } have -= k; return (acc >>> have) & ((1 << k) - 1); };   // up to 24 bits
  const align = () => { have = 0; };
  const g = []; for (let i = 0; i <= ord; i++) { g.push(sm(p, no)); p += no; }
  const min = g[ord], refs = new Float64Array(NG), wid = new Uint8Array(NG), len = new Uint32Array(NG);
  for (let i = 0; i < NG; i++) refs[i] = bits(nb); align();
  for (let i = 0; i < NG; i++) wid[i] = w0 + bits(wb); align();
  for (let i = 0; i < NG; i++) len[i] = l0 + li * bits(lb); align(); len[NG - 1] = ll;
  const out = new Float32Array(n), M = -1e9, top = 2 ** nb - 1; let k = 0, c = 0, a1 = 0, a2 = 0;
  for (let i = 0; i < NG; i++) {
    const w = wid[i], r = refs[i], mw = 2 ** w - 1;
    for (let j = 0; j < len[i]; j++) {
      let v;
      if (!w) v = miss && r >= top - (miss > 1 ? 1 : 0) ? M : r;
      else { const x = bits(w); v = miss && (x === mw || miss > 1 && x === mw - 1) ? M : r + x; }
      if (v === M) { out[k++] = NaN; continue; }
      if (c < ord) v = g[c]; else v += min + (ord === 2 ? 2 * a1 - a2 : ord === 1 ? a1 : 0);
      a2 = a1; a1 = v; c++; out[k++] = (R + v * E) * D;
    }
  }
  return out;
}
function cells(b, s3, G) {                   // for each map cell the nearest forecast point, from the grid's own projection
  const dv = new DataView(b.buffer, b.byteOffset), rad = Math.PI / 180, T = dv.getUint16(s3 + 12);
  if (T !== 20) throw new Error('projection');
  const nx = dv.getUint32(s3 + 30), ny = dv.getUint32(s3 + 34), la1 = dv.getInt32(s3 + 38) / 1e6 * rad, lo1 = dv.getUint32(s3 + 42) / 1e6 * rad;
  const lad = dv.getUint32(s3 + 47) / 1e6 * rad, lov = dv.getUint32(s3 + 51) / 1e6 * rad, dx = dv.getUint32(s3 + 55) / 1e3, dy = dv.getUint32(s3 + 59) / 1e3, scan = b[s3 + 64];
  const Re = b[s3 + 14] === 1 ? dv.getUint32(s3 + 16) / 10 ** b[s3 + 15] : 6371229, k = Re * (1 + Math.sin(lad));
  const xy = (la, lo) => { const r = k * Math.tan(Math.PI / 4 - la / 2); return [r * Math.sin(lo - lov), -r * Math.cos(lo - lov)]; };
  const [x0, y0] = xy(la1, lo1), idx = new Int32Array(G.w * G.h), [X0, Y0, X1, Y1] = G.bbox;
  for (let j = 0; j < G.h; j++) {
    const la = 2 * Math.atan(Math.exp((Y1 - (j + 0.5) / G.h * (Y1 - Y0)) / 6378137)) - Math.PI / 2;
    for (let i = 0; i < G.w; i++) { const [x, y] = xy(la, (X0 + (i + 0.5) / G.w * (X1 - X0)) / 6378137), u = Math.round((x - x0) / dx), v = Math.round((y - y0) / dy); idx[j * G.w + i] = u > 0 && v > 0 && u < nx - 1 && v < ny - 1 ? v * nx + u : -1; }
  }
  return { idx, nx, ny, snake: !!(scan & 16) };
}
const NWS_ALONE = 1.13, H = 36e5;            // same as in tools/refresh.py
async function ecmwf(G) {                    // (time) -> cloud % per map cell, null outside the forecast
  const r = await fetch('data/ecmwf.json', { cache: 'no-cache' }); if (!r.ok) throw new Error(r.status);
  const E = await r.json(), run = Date.parse(E.run); if (Date.now() - run > 36 * H) throw new Error('old');
  const c = Uint8Array.from(atob(E.cloud), x => x.charCodeAt(0)), T = E.times.map(Date.parse), n = E.w * E.h, [X0, Y0, X1, Y1] = G.bbox;
  const lim = (v, hi) => Math.max(0, Math.min(hi - 1.001, v)), xs = [], ys = [];
  for (let i = 0; i < G.w; i++) xs.push(lim(((X0 + (i + 0.5) / G.w * (X1 - X0)) / 20037508.34 * 180 - E.west) / E.step, E.w));
  for (let j = 0; j < G.h; j++) ys.push(lim((E.north - (2 * Math.atan(Math.exp((Y1 - (j + 0.5) / G.h * (Y1 - Y0)) / 6378137)) * 180 / Math.PI - 90)) / E.step, E.h));
  const at = t => {
    if (t < T[0] || t > T[T.length - 1]) return null;
    let i = 0; while (i + 1 < T.length && T[i + 1] <= t) i++;
    const k = Math.min(i + 1, T.length - 1), w = i === k ? 0 : (t - T[i]) / (T[k] - T[i]), g = p => c[i * n + p] * (1 - w) + c[k * n + p] * w, out = new Float32Array(G.w * G.h);
    for (let j = 0; j < G.h; j++) for (let m = 0; m < G.w; m++) {
      const y = Math.floor(ys[j]), x = Math.floor(xs[m]), v = ys[j] - y, u = xs[m] - x, p = y * E.w + x;
      out[j * G.w + m] = (g(p) * (1 - u) + g(p + 1) * u) * (1 - v) + (g(p + E.w) * (1 - u) + g(p + E.w + 1) * u) * v;
    }
    return out;
  };
  return { run: E.run, T, at };
}
async function load(G) {
  const seen = new Map(), second = ecmwf(G).catch(() => null); let issued = null;
  for (let f = 0; f < FILES.length; f++) {
    let b;
    try { const r = await fetch(FILES[f], { cache: 'no-cache' }); if (!r.ok) throw new Error(r.status); b = new Uint8Array(await r.arrayBuffer()); } catch (e) { if (!f) throw e; continue; }
    const dv = new DataView(b.buffer); let C = null;
    for (let p = 0; p + 16 < b.length;) {
      if (dv.getUint32(p) !== 0x47524942) { p++; continue; }           // "GRIB"
      const end = p + dv.getUint32(p + 8) * 2 ** 32 + dv.getUint32(p + 12), at = {}; let q = p + 16;
      while (q < end - 4) { at[b[q + 4]] = q; q += dv.getUint32(q); }
      const s1 = at[1], ref = Date.UTC(dv.getUint16(s1 + 12), b[s1 + 14] - 1, b[s1 + 15], b[s1 + 16], b[s1 + 17]), s4 = at[4];
      const unit = { 0: 6e4, 1: 36e5, 2: 864e5 }[b[s4 + 17]], t = ref + dv.getUint32(s4 + 18) * unit;
      if (!f && !issued) issued = ref;
      if (!seen.has(t) && unit) {
        C ||= cells(b, at[3], G);
        const v = unpack(b, at[5], at[7], C.nx * C.ny), a = new Float32Array(G.w * G.h), pos = (y, x) => y * C.nx + (C.snake && y & 1 ? C.nx - 1 - x : x);
        for (let i = 0; i < a.length; i++) {
          let s = 0, n = 0; const y = Math.floor(C.idx[i] / C.nx), x = C.idx[i] % C.nx;
          if (C.idx[i] >= 0) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const z = v[pos(y + dy, x + dx)]; if (z === z) { s += z; n++; } }
          a[i] = n ? s / n : 50;
        }
        seen.set(t, a);
      }
      p = end;
    }
  }
  const N = [...seen].filter(([t]) => t >= Date.now() - 6 * H).sort((a, b) => a[0] - b[0]);
  if (N.length < 6) throw new Error('too few frames');
  const E = await second, last = N[N.length - 1][0], times = new Set(N.map(x => x[0]));
  if (E) for (const t of E.T) if (t > N[0][0] && t < last) times.add(t);      // a frame every 3 hours after day 3 too
  const frames = [...times].sort((a, b) => a - b).filter(t => t <= Date.now() + 150 * H).map(t => {
    let i = 0; while (i + 1 < N.length && N[i + 1][0] <= t) i++;
    const k = Math.min(i + 1, N.length - 1), w = i === k ? 0 : (t - N[i][0]) / (N[k][0] - N[i][0]), e = E && E.at(t), a = new Uint8Array(G.w * G.h);
    for (let p = 0; p < a.length; p++) { const f = N[i][1][p] * (1 - w) + N[k][1][p] * w; a[p] = Math.max(0, Math.min(100, Math.round(e ? (f + e[p]) / 2 : f * NWS_ALONE))); }
    return { t, a };
  });
  return { frames, issued, ecmwf: E ? E.run : null };
}
if (typeof WorkerGlobalScope !== 'undefined') onmessage = e => load(e.data).then(r => postMessage(r), err => postMessage({ error: String(err) }));
