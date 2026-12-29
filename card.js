// Share card: the night as a picture for a social media story (1080 x 1920). It looks north from the area: the app's own map lies on the
// ground, tilted, with the sky over it. The aurora is a drawing, not a photo: its color and size follow the Kp, and clouds are the map's hatching.
// The picture is made on the phone. Nothing leaves it until someone picks an app in the phone's own share menu, and then only the picture goes, no link.
// It names the area and the hour. A spot is on it only while "Show the spot" is on. Where the phone is never is.
window.Card = (() => {
  const W = 1080, H = 1920, PAD = 80, SKY = 900;                             // SKY: the row where the ground starts
  const HEAD = 290, FOOT = 1545;                                             // stories cover about the top 250 and the bottom 340 pixels with their own buttons
  const NAME = document.querySelector('h1').textContent;                     // the app's name, from the top of the page
  const INK = '#e6eaee';
  const STEP = ['#a3acb5', '#c9b27a', '#8fd3ff', '#5cf0a0', '#7dffbf'];      // the verdict's colors, as in the app
  let A = null, cur = null, turn = 0;                                        // cur: the card on screen {s, t, show, file}
  const font = (w, px) => `${w} ${px}px Inter, system-ui, sans-serif`;
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.ceil(w); c.height = Math.ceil(h); return c; };
  // the same night always gives the same picture
  function dice(text) { let h = 2166136261; for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return () => { h = Math.imul(h ^ h >>> 15, 2246822507) + 0x9e3779b9 | 0; return ((h ^ h >>> 13) >>> 0) / 4294967296; }; }
  function wave(rnd, n = 256) { const v = Float32Array.from({ length: n }, rnd); return x => { x = (x % n + n) % n; const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return v[i] * (1 - u) + v[(i + 1) % n] * u; }; }

  // ---------- the ground: the flat map, laid row by row on a plane that runs away to the north ----------
  const EYE = -330, S0 = 1.75, K = (H - EYE) / (0.9 * S0), MID = 1290, R = 3000;   // vanishing row, pixels per map unit at the bottom edge, how flat the plane lies, the row of the area's town, the bend of the horizon
  function ground(c, at, ms) {
    const D = 1.25, [mx, my] = A.toMap(...at), depth = y => (y - EYE) / (H - EYE);
    const bot = my + K * (1 / depth(MID) - 1), v = y => bot - K * (1 / depth(y) - 1), half = y => W / 2 / (S0 * depth(y));
    const y0 = SKY, top = Math.max(0, v(y0)), low = Math.min(A.MH, bot), wide = Math.min(A.MW, 2 * half(y0)), cx = clamp(mx, half(H), A.MW - half(H)), x0 = clamp(cx - wide / 2, 0, A.MW - wide);
    const flat = canvas(wide * D, (low - top) * D), f = flat.getContext('2d'), FW = flat.width, FH = flat.height;
    A.paint(f, { s: D, tx: -x0 * D, ty: -top * D, w: FW, h: FH, dpr: 1 }, ms, () => {      // sharper relief than on the app's map: twice as bright, then times itself
      const copy = canvas(FW, FH), o = copy.getContext('2d'); f.save(); f.setTransform(1, 0, 0, 1, 0, 0); o.globalCompositeOperation = 'copy';
      for (const how of ['lighter', 'multiply']) { o.drawImage(flat, 0, 0); f.globalCompositeOperation = how; f.drawImage(copy, 0, 0); }
      f.restore();
    });
    f.setTransform(1, 0, 0, 1, 0, 0);
    f.globalCompositeOperation = 'destination-out';       // the map's own edges fade out
    const fade = (x1, y1, x2, y2) => { const g = f.createLinearGradient(x1, y1, x2, y2); g.addColorStop(0, '#000'); g.addColorStop(1, 'rgba(0,0,0,0)'); f.fillStyle = g; f.fillRect(0, 0, FW, FH); }, E = 230 * D;
    if (x0 < 1) fade(0, 0, E, 0); if (x0 + wide > A.MW - 1) fade(FW, 0, FW - E, 0); if (top < 1) fade(0, 0, 0, E); if (low > A.MH - 1) fade(0, FH, 0, FH - E);
    c.save(); c.beginPath(); c.arc(W / 2, SKY + R, R, 0, 7); c.clip();
    c.fillStyle = '#07090c'; c.fillRect(0, SKY, W, H); c.imageSmoothingQuality = 'high';
    for (let y = y0; y < H; y++) {
      const a = v(y), b = v(y + 1), h = half(y); if (a < 0 || b > A.MH) continue;
      const l = Math.max(cx - h, x0), r = Math.min(cx + h, x0 + wide), k = S0 * depth(y);
      c.drawImage(flat, (l - x0) * D, (a - top) * D, (r - l) * D, Math.max(0.6, (b - a) * D), W / 2 + (l - cx) * k, y, (r - l) * k, 1);
    }
    const far = c.createRadialGradient(W / 2, SKY + R, R - 330, W / 2, SKY + R, R); far.addColorStop(0, 'rgba(10,15,21,0)'); far.addColorStop(1, 'rgba(10,15,21,.86)'); c.fillStyle = far; c.fillRect(0, SKY, W, 420);   // haze toward the horizon
    c.restore();
    return (lat, lon) => { const [x, u] = A.toMap(lat, lon), d = 1 / (1 + (bot - u) / K); return { x: W / 2 + (x - cx) * S0 * d, y: EYE + d * (H - EYE), d }; };
  }

  // ---------- the sky ----------
  const LIGHT = [                                                            // from the lower edge up, for each Kp step of the app (dull green, green, pink, purple, violet)
    [[190, 214, 196], [143, 174, 151], [110, 150, 135]],
    [[205, 255, 220], [61, 220, 132], [40, 150, 130]],
    [[200, 255, 215], [80, 225, 140], [255, 95, 210]],
    [[205, 255, 215], [90, 215, 150], [166, 107, 255]],
    [[255, 150, 215], [110, 225, 160], [150, 92, 255]]
  ];
  function aurora(rnd, lv, power) {                                          // power 0..1: how much of it there is
    const w = W / 2, h = SKY / 2 + 40, cv = canvas(w, h), c = cv.getContext('2d'); if (power <= 0.02) return cv;
    const bar = canvas(1, 256), b = bar.getContext('2d'), g = b.createLinearGradient(0, 256, 0, 0), [lo, mi, hi] = LIGHT[lv], col = (v, a) => `rgba(${v},${a})`;
    for (const [p, v, a] of [[0, lo, 0], [0.04, lo, 0.6], [0.13, mi, 1], [0.4, mi, 0.52], [0.64, hi, 0.42], [1, hi, 0]]) g.addColorStop(p, col(v, a));
    b.fillStyle = g; b.fillRect(0, 0, 1, 256);
    c.globalCompositeOperation = 'lighter';
    const n = Math.round(2 + 3 * power), ray = wave(rnd), fold = wave(rnd), tall = wave(rnd), soft = wave(rnd);
    for (let k = 0; k < n; k++) {
      const far = 1 - k / Math.max(1, n - 1), y = h * (0.95 - 0.52 * (1 - far) * (0.45 + 0.55 * power)), size = h * (0.2 + 0.62 * power) * (1 - 0.45 * far), p1 = rnd() * 99, p2 = rnd() * 99, p3 = rnd() * 99, lean = (rnd() - 0.5) * 90;
      const N = 1500, step = (w + 180) / N; let last = -90;
      for (let i = 0; i < N; i++) {
        const t = i / N, x = -90 + t * (w + 180) + (fold(p1 + t * 5) - 0.5) * 130 * (1 - 0.4 * far) + (fold(p2 + t * 15) - 0.5) * 12;
        const base = y + (fold(p3 + t * 4) - 0.5) * 120 * (1 - 0.6 * far) + lean * (t - 0.5), up = size * (0.45 + 0.85 * tall(p1 + t * 11)) * (0.8 + 0.35 * ray(p2 + t * 120));
        c.globalAlpha = clamp((0.05 + 0.17 * power) * clamp(Math.abs(x - last) / step, 0.03, 1) * Math.pow(soft(p3 + t * 6), 1.3) * (0.45 + 0.75 * ray(p1 + t * 170)) * Math.min(1, t * 6, (1 - t) * 6));
        c.drawImage(bar, x - 1.5, base - up, 3, up); last = x;
      }
    }
    return cv;
  }
  function sky(c, rnd, { lv, power, see, cloud, dusk }) {
    let g = c.createLinearGradient(0, 0, 0, SKY + 130); g.addColorStop(0, '#04060a'); g.addColorStop(0.7, '#0a1018'); g.addColorStop(1, dusk ? '#33415a' : '#141d26'); c.fillStyle = g; c.fillRect(0, 0, W, H);
    for (let i = 0; i < 260; i++) { const x = rnd() * W, y = Math.pow(rnd(), 1.2) * SKY, r = 0.7 + 1.5 * Math.pow(rnd(), 4); c.globalAlpha = (0.15 + 0.6 * rnd()) * (0.15 + 0.85 * see) * (dusk ? 0.3 : 1); c.fillStyle = '#dfe8f2'; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); }
    c.globalAlpha = 0.12 + 0.88 * see; c.globalCompositeOperation = 'screen'; c.imageSmoothingQuality = 'high';
    c.drawImage(aurora(rnd, lv, power), 0, 0, W, SKY + 80);
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
    // clouds: the map's hatching, thicker lines for more cloud, crossed from 60%
    const patch = wave(rnd), drift = wave(rnd), at = (x, y) => cloud + 62 * (0.6 * patch(x / 210 + y / 420) + 0.4 * drift(y / 130 - x / 500) - 0.5), sp = 26, st = 13, B = {};
    const add = (w, a, b2, x, y) => { const k = (Math.round(w * 2) / 2).toFixed(1); (B[k] ||= new Path2D()).moveTo(a, b2); B[k].lineTo(x, y); };
    for (const dir of [1, -1]) for (let k = -SKY; k < W + SKY; k += sp) for (let t = 0; t < SKY + 40; t += st) {
      const xa = dir === 1 ? k + t : k - t, xb = xa + dir * st; if (xb < -st || xb > W + st) continue;
      const cl = clamp(at(xa, t), 0, 100), edge = clamp((SKY + 40 - t) / 200) * clamp(t / 120);
      if (dir === 1 && cl >= A.CLEAR) add((1 + 5.5 * Math.pow((cl - A.CLEAR) / (100 - A.CLEAR), 1.1)) * edge, xa, t, xb, t + st);
      if (dir === -1 && cl >= 60) add((0.8 + 3.4 * (cl - 60) / 40) * edge, xa, t, xb, t + st);
    }
    c.strokeStyle = 'rgba(236,241,247,.26)'; for (const k in B) if (+k) { c.lineWidth = +k; c.stroke(B[k]); }
  }

  // ---------- the card ----------
  const CLOUD = 'M4.5 12.5h7.2a2.8 2.8 0 0 0 .3-5.6A3.8 3.8 0 0 0 4.7 6.2 3.2 3.2 0 0 0 4.5 12.5z';
  function draw(s, ms) {                                                     // s: the spot to show, or null for the area alone
    const cv = canvas(W, H), c = cv.getContext('2d'), n = A.night(s, ms), i = n.o.i, rnd = dice(n.place + n.day);
    sky(c, rnd, n);
    const to = ground(c, n.center, ms);
    const [, m] = LIGHT[n.lv], glow = 0.12 + 0.6 * n.power * n.see;          // the thin line of light along the horizon, and a little of the aurora's light on the ground
    let g = c.createRadialGradient(W / 2, SKY + R, R - 420, W / 2, SKY + R, R + 150); g.addColorStop(0, `rgba(${m},0)`); g.addColorStop(420 / 570, `rgba(${m},${(0.32 * glow).toFixed(3)})`); g.addColorStop(1, `rgba(${m},0)`);
    c.globalCompositeOperation = 'screen'; c.fillStyle = g; c.fillRect(0, SKY - 160, W, 640);
    for (const [w, al] of [[16, 0.1], [7, 0.2], [2.5, 0.6]]) { c.beginPath(); c.arc(W / 2, SKY + R, R, -2, -1); c.lineWidth = w; c.strokeStyle = `rgba(${m},${(al * glow * 1.5).toFixed(3)})`; c.stroke(); }
    c.globalCompositeOperation = 'source-over';
    const shade = (y0, y1, a0, a1) => { g = c.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, `rgba(5,7,9,${a0})`); g.addColorStop(1, `rgba(5,7,9,${a1})`); c.fillStyle = g; c.fillRect(0, Math.min(y0, y1), W, Math.abs(y1 - y0)); };
    shade(0, 420, 0.5, 0.3); shade(420, 760, 0.3, 0); c.save(); c.scale(1, 0.42); g = c.createRadialGradient(260, 1090, 60, 260, 1090, 820); g.addColorStop(0, 'rgba(5,7,9,.6)'); g.addColorStop(1, 'rgba(5,7,9,0)'); c.fillStyle = g; c.fillRect(0, 0, W, 2000); c.restore(); shade(FOOT - 330, FOOT - 90, 0, 0.88); c.fillStyle = 'rgba(5,7,9,.88)'; c.fillRect(0, FOOT - 90, W, H);
    c.textBaseline = 'alphabetic'; c.lineJoin = 'round';
    const text = (t, x, y, f, col, al = 'left') => { c.font = f; c.textAlign = al; c.fillStyle = col; c.fillText(t, x, y); return c.measureText(t).width; };
    const fit = (t, w, px, max) => { do c.font = font(w, px); while (c.measureText(t).width > max && (px -= 2) > 20); return font(w, px); };
    // town names and the spot
    const halo = (t, x, y, f, col) => { c.font = f; c.textAlign = 'center'; c.lineWidth = 7; c.strokeStyle = 'rgba(0,0,0,.85)'; c.strokeText(t, x, y); c.fillStyle = col; c.fillText(t, x, y); };
    let named = 0; const boxes = [], free = b => b.x > 24 && b.x + b.w < W - 24 && b.y > SKY + 70 && b.y + b.h < FOOT - 190 && !boxes.some(o => b.x < o.x + o.w && b.x + b.w > o.x && b.y < o.y + o.h && b.y + b.h > o.y);
    if (s) {
      const p = to(s.lat, s.lon); boxes.push({ x: p.x - 40, y: p.y - 40, w: 80, h: 80 });
      c.beginPath(); c.arc(p.x, p.y, 12, 0, 7); c.fillStyle = '#8fd3ff'; c.fill(); c.beginPath(); c.arc(p.x, p.y, 25, 0, 7); c.lineWidth = 3; c.strokeStyle = '#8fd3ff'; c.stroke();
    }
    for (const [nm, la, lo] of n.towns) {
      const p = to(la, lo), px = Math.round(25 + 14 * p.d); c.font = font(500, px); const w = c.measureText(nm).width + 26, b = { x: p.x - w / 2, y: p.y - px, w, h: px * 1.8 };
      if (free(b) && named++ < 5) { boxes.push(b); halo(nm, p.x, p.y + px * 0.35, font(500, px), 'rgba(230,234,238,.85)'); }
    }
    // the verdict
    text(n.place, PAD, HEAD + 40, fit(n.place, 500, 46, W - 2 * PAD), INK); const tint = n.old ? STEP[0] : STEP[i];   // a forecast over a day old: no color, as in the app
    c.save(); if (i > 2 && !n.old) { c.shadowColor = tint; c.shadowBlur = i > 3 ? 60 : 34; } text(n.o.word, PAD - 6, HEAD + 196, fit(n.o.word, 600, 158, W - 2 * PAD), tint); c.restore();
    for (let k = 0; k < 5; k++) { c.fillStyle = k === i ? tint : 'rgba(230,234,238,.22)'; c.fillRect(PAD + k * 122, HEAD + 246, 110, 5); }
    text(n.hour, PAD, HEAD + 330, font(600, 46), INK); c.font = font(600, 46); const hw = c.measureText(n.hour).width; text(n.day, PAD + hw + 22, HEAD + 330, font(400, 46), '#c3ccd5');
    // Kp, clouds, moon
    const y = FOOT - 78, F = n.facts, pre = f => f.cloud !== undefined ? 58 : f.moon ? 62 : 0; c.font = font(500, 36);
    const wide = F.map(f => pre(f) + c.measureText(f.word).width), gap = Math.min(110, (W - 2 * PAD - wide.reduce((a, b) => a + b)) / 2); let fx = PAD;
    F.forEach(({ word, col, cloud, moon }, k) => {
      let x = fx; fx += wide[k] + gap;
      if (cloud !== undefined) { c.save(); c.translate(x - 4, y - 40); c.scale(3, 3); const p = new Path2D(CLOUD); c.fillStyle = `rgba(226,232,238,${(0.15 + 0.85 * Math.min(1, cloud / 100)).toFixed(2)})`; c.fill(p); c.lineWidth = 0.8; c.strokeStyle = '#c9d1d9'; c.stroke(p); c.restore(); x += 58; }
      if (moon) { c.save(); c.translate(x, y - 38); c.scale(3, 3); c.globalAlpha = moon.up ? 1 : 0.55; c.beginPath(); c.arc(8, 8, 7, 0, 7); c.fillStyle = '#2b3138'; c.fill(); c.lineWidth = 0.6; c.strokeStyle = '#4a525c'; c.stroke(); if (moon.lit) { c.fillStyle = '#f4ecd2'; c.fill(new Path2D(moon.lit)); } c.restore(); x += 62; }
      text(word, x, y, font(500, 36), col);
    });
    c.fillStyle = 'rgba(230,234,238,.16)'; c.fillRect(PAD, FOOT - 42, W - 2 * PAD, 2);
    text(NAME, PAD, FOOT + 18, font(600, 38), INK);
    if (n.age) text(n.age, W - PAD, FOOT + 18, font(400, 30), '#d9a441', 'right');
    text(n.credit, PAD, FOOT + 68, fit(n.credit, 400, 22, W - 2 * PAD), 'rgba(154,165,176,.8)');
    return cv;
  }

  // ---------- the sheet: the picture, the switch, share or save ----------
  const can = f => { try { return !!navigator.canShare && navigator.canShare({ files: [f] }); } catch (e) { return false; } };
  async function make() {                                                    // the file is ready before the tap: Safari only opens its share menu right after one
    const me = cur, no = ++turn, show = me.show;
    await new Promise(k => setTimeout(k, 30));                               // the sheet first, then the drawing
    try { await Promise.all([400, 500, 600].map(w => document.fonts.load(font(w, 40)))); } catch (e) {}
    if (cur !== me || no !== turn) return;
    const blob = await new Promise(k => draw(show ? me.s : null, me.t).toBlob(k, 'image/jpeg', 0.94)); if (cur !== me || no !== turn) return;
    free(); me.file = new File([blob], A.file(me.t), { type: 'image/jpeg' }); me.url = URL.createObjectURL(blob); render();
  }
  const free = () => { if (cur && cur.url) { URL.revokeObjectURL(cur.url); cur.url = cur.file = null; } };
  function render() {
    const { s, show, url, file } = cur, share = file && can(file);
    A.body(`<div class="story"><div class="storypic">${url ? `<img src="${url}" alt="The picture: ${A.esc(A.say(show ? s : null, cur.t))}">` : ''}</div>
      ${s ? `<button class="switch" role="switch" aria-checked="${show}" data-card="spot"><i></i>Show the spot</button>` : ''}
      <p class="muted">${s && show ? 'Anyone who sees it can find ' + A.esc(s.name) + '.' : 'Shows the area, not your spot or where you are.'}</p>
      <div class="acts">${file && !share ? '' : `<button class="btn" data-card="share" ${file ? '' : 'disabled'}>Share</button>`}<button class="btn${share || !file ? ' ghost' : ''}" data-card="save" ${file ? '' : 'disabled'}>Save</button></div></div>`);
  }
  function open(s, t) { closed(); cur = { s, t, show: false, file: null, url: null }; render(); A.show(); make(); }
  function closed() { free(); cur = null; turn++; }
  function save() { const a = document.createElement('a'); a.href = cur.url; a.download = cur.file.name; document.body.appendChild(a); a.click(); a.remove(); }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-card]'); if (!b) return; const k = b.dataset.card;
    if (k === 'open') { const x = A.pick(b.dataset.id); open(x.s, x.t); return; }
    if (!cur) return;
    if (k === 'spot') { cur.show = !cur.show; free(); render(); document.querySelector('[data-card="spot"]').focus(); make(); }
    else if (k === 'save') save();
    else navigator.share({ files: [cur.file] }).catch(e => { if (e.name !== 'AbortError' && cur && cur.file) save(); });   // only the picture: no text, no link
  });
  return { init: a => { A = a; }, draw, closed, about: (s, t) => A.night(s, t), t: () => A.pick().t };
})();
