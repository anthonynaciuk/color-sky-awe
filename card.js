// Photo card: someone's own aurora photo as a picture for a social media story (1080 x 1920), with a small caption: place, date, Kp, and the app it was
// found with. Everything happens on the phone: the photo is read, cropped and drawn here and never sent. What gets shared is a new picture, so nothing
// hidden in the photo file (where it was taken, which camera) goes along, and no text or link either.
// The caption is the person's own: place, date and Kp can each be changed or left empty, and an empty one is left off. Date comes from the photo. Kp is
// filled in only when the app has the Kp of the very hours the photo was taken in, never tonight's for an older photo.
window.Card = (() => {
  const W = 1080, H = 1920, PAD = 72, TOP = 250, LOW = 1550, H_MS = 36e5;       // stories cover about the top 250 and the bottom 340 pixels with their own buttons
  const NAME = document.querySelector('h1').textContent;                       // the app's name, from the top of the page
  const ICON = '<svg width="34" height="34" viewBox="0 0 18 18" aria-hidden="true"><path d="M1.500 3.500h15v11h-15zM1.500 12l4.200-4.200 3.600 3.600 2.200-2.200 5 4" fill="none" stroke="currentColor" stroke-width=".9" stroke-linejoin="round"/><circle cx="12.300" cy="6.300" r="1.200" fill="none" stroke="currentColor" stroke-width=".9"/></svg>';
  let A = null, cur = null, turn = 0, timer = 0;                               // cur: the card on screen {pic, whole, z, x, y, place, date, kp, guess, file}
  const $ = id => document.getElementById(id), font = (w, px) => `${w} ${px}px Inter, system-ui, sans-serif`, clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h); return c; };

  // ---------- the photo ----------
  // When it was taken, as the camera wrote it down: {day: '2026-12-29', ms: UTC time}. null when the file doesn't say.
  async function taken(file) {
    try {
      const v = new DataView(await file.slice(0, 262144).arrayBuffer()); if (v.getUint16(0) !== 0xffd8) return null;
      let p = 2; for (; p + 10 < v.byteLength; p += 2 + v.getUint16(p + 2)) { if (v.getUint8(p) !== 0xff) return null; if (v.getUint16(p) === 0xffe1 && v.getUint32(p + 4) === 0x45786966) break; }
      const T = p + 10, le = v.getUint16(T) === 0x4949, u2 = o => v.getUint16(T + o, le), u4 = o => v.getUint32(T + o, le);
      const find = (dir, tag) => { for (let i = 0, n = u2(dir); i < n; i++) { const e = dir + 2 + 12 * i; if (u2(e) === tag) return e; } return 0; };
      const words = e => { const n = u4(e + 4), o = n > 4 ? u4(e + 8) : e + 8; let s = ''; for (let i = 0; i < n - 1; i++) s += String.fromCharCode(v.getUint8(T + o + i)); return s; };
      const ex = find(u4(4), 0x8769); if (!ex) return null; const dir = u4(ex + 8), d = find(dir, 0x9003); if (!d) return null;
      const m = words(d).match(/^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d)/); if (!m || +m[1] < 1990) return null;
      const wall = Date.UTC(m[1], m[2] - 1, m[3], m[4], m[5]), z = find(dir, 0x9011), o = z && words(z).match(/^([+-])(\d\d):(\d\d)/);
      return { day: m.slice(1, 4).join('-'), ms: o ? wall - (o[1] === '-' ? -1 : 1) * (+o[2] * 60 + +o[3]) * 6e4 : A.toUTC(wall) };      // no time zone in the photo: the one of the map
    } catch (e) { return null; }
  }
  async function load(file) {                                                 // the picture, upright, at most 3000 pixels on its long side
    const url = URL.createObjectURL(file), im = new Image();
    try {
      await new Promise((ok, no) => { im.onload = ok; im.onerror = no; im.src = url; });
      const k = Math.min(1, 3000 / Math.max(im.naturalWidth, im.naturalHeight)), c = canvas(im.naturalWidth * k, im.naturalHeight * k), x = c.getContext('2d');
      x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height); return c;
    } finally { URL.revokeObjectURL(url); }
  }
  async function choose(file) {
    const me = cur, no = ++turn; if (!file || !me) return; me.say = ''; me.file = null;
    let pic, t; try { [pic, t] = await Promise.all([load(file), taken(file)]); } catch (e) { if (cur === me && no === turn) { me.say = "This browser can't open that file. Try a JPEG."; render(); } return; }
    if (cur !== me || no !== turn) return;
    const k = t && A.kpThen(t.ms);                                            // {kp, sure} for a night the app still knows
    Object.assign(me, { pic, whole: pic.width >= pic.height, z: 1, x: 0.5, y: 0.5, date: t ? t.day : '', kp: k ? String(k.kp) : '', guess: !!k && !k.sure, auto: !!k, place: k ? A.place() : '' });
    render(); try { await Promise.all([400, 500, 600].map(w => document.fonts.load(font(w, 40)))); } catch (e) {} if (cur === me) paint();
  }

  // ---------- the card ----------
  function draw(c, s) {
    const { pic } = s, w = pic.width, h = pic.height; c.imageSmoothingQuality = 'high'; c.textBaseline = 'alphabetic'; c.fillStyle = '#07090b'; c.fillRect(0, 0, W, H);
    const date = /^\d{4}-\d\d-\d\d$/.test(s.date) ? new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' }).format(Date.parse(s.date + 'T12:00Z')) : '', place = s.place.trim(), kp = s.kp === '' ? null : +s.kp;
    const above = (place ? 62 : 0) + (date ? 50 : 0) || (kp !== null ? 62 : 0), tall = above + (above ? 88 : 30);     // the caption's height
    let y;                                                                    // the caption's top
    if (s.whole) {
      const k = Math.min(W / w, (LOW - TOP - tall - 44) / h), pw = w * k, ph = h * k; y = TOP + (LOW - TOP - ph - 44 - tall) / 2 + ph + 44;
      const a = canvas(20, 36), b = canvas(90, 160), q = Math.max(20 / w, 36 / h); let x = a.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(pic, (20 - w * q) / 2, (36 - h * q) / 2, w * q, h * q);   // behind it: its own colors, blurred and dark
      x = b.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(a, 0, 0, 90, 160); c.globalAlpha = 0.3; c.drawImage(b, 0, 0, W, H); c.globalAlpha = 1;
      c.drawImage(pic, (W - pw) / 2, y - 44 - ph, pw, ph);
    } else {
      const k = Math.max(W / w, H / h) * s.z; c.drawImage(pic, (W - w * k) * s.x, (H - h * k) * s.y, w * k, h * k); y = LOW - tall;
      const g = c.createLinearGradient(0, y - 260, 0, LOW - 20); g.addColorStop(0, 'rgba(5,7,9,0)'); g.addColorStop(0.55, 'rgba(5,7,9,.45)'); g.addColorStop(1, 'rgba(5,7,9,.72)'); c.fillStyle = g; c.fillRect(0, y - 260, W, H);
    }
    const text = (t, x, yy, f, col) => { c.font = f; c.fillStyle = col; c.fillText(t, x, yy); return c.measureText(t).width; }; let room = W - 2 * PAD;
    if (kp !== null) {                                                        // the Kp in an outlined box, in the app's color for it
      const t = 'Kp ' + kp; c.font = font(600, 38); const bw = c.measureText(t).width + 40, x = W - PAD - bw; room -= bw + 32;
      c.fillStyle = 'rgba(7,9,11,.55)'; c.strokeStyle = A.kpColor(kp); c.lineWidth = 2.5; c.beginPath(); c.rect(x, y + 1, bw, 60); c.fill(); c.stroke(); text(t, x + 20, y + 45, font(600, 38), A.kpColor(kp));
    }
    if (place) { let px = 48; do c.font = font(600, px); while (c.measureText(place).width > room && (px -= 2) > 24); text(place, PAD, y + 44, font(600, px), '#f2f5f8'); }
    if (date) text(date, PAD, y + (place ? 98 : 40), font(400, 34), 'rgba(230,234,238,.85)');
    if (above) { c.fillStyle = 'rgba(230,234,238,.35)'; c.fillRect(PAD, y + above + 20, W - 2 * PAD, 1.5); }
    const by = text('Found with ', PAD, y + tall - 6, font(400, 32), 'rgba(230,234,238,.75)'); text(NAME, PAD + by, y + tall - 6, font(600, 32), '#f2f5f8');
  }

  // ---------- the sheet ----------
  const can = () => { try { return !!navigator.canShare && navigator.canShare({ files: [new File(['x'], 'a.jpg', { type: 'image/jpeg' })] }); } catch (e) { return false; } };
  const PICK = '<input type="file" accept="image/*" id="photofile" hidden>';
  function render() {
    const s = cur;
    if (!s.pic) { A.body(`<div class="photo">${PICK}<button class="photopick" data-photo="pick">${ICON}<b>Choose a photo</b></button><p class="muted" role="status">${A.esc(s.say || 'It stays on your phone until you share the card.')}</p></div>`); return; }
    A.body(`<div class="photo">${PICK}<div class="photorow"><canvas id="photocard" width="${W}" height="${H}" tabindex="0" role="img" aria-label="Your card. In Fill, drag or use the arrow keys to move the photo"></canvas>
      <div class="photoset"><div class="seg full" role="group" aria-label="Photo size"><button data-photo="fill">Fill</button><button data-photo="whole">Whole</button></div>
        <label>Place<input id="ph-place" type="text" maxlength="40" autocomplete="off" value="${A.esc(s.place)}"></label>
        <label>Date<input id="ph-date" type="date" value="${A.esc(s.date)}"></label>
        <label>Kp<select id="ph-kp"><option value="">None</option>${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(k => `<option${String(k) === s.kp ? ' selected' : ''}>${k}</option>`).join('')}</select></label>
        <button class="photonew" data-photo="pick">Other photo</button></div></div>
      <p class="muted" id="ph-say" role="status"></p>
      <div class="acts">${can() ? '<button class="btn" data-photo="share">Share</button><button class="btn ghost" data-photo="save">Save</button>' : '<button class="btn" data-photo="save">Save</button>'}</div></div>`);
    paint();
  }
  function paint() {
    const s = cur, cv = $('photocard'); if (!s || !cv) return; draw(cv.getContext('2d'), s);
    for (const [k, on] of [['fill', !s.whole], ['whole', s.whole]]) { const b = document.querySelector(`[data-photo="${k}"]`); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }
    cv.classList.toggle('fixed', s.whole);
    $('ph-say').textContent = s.say || (s.guess && s.kp !== '' ? `Kp ${s.kp} is that night's forecast, not measured yet.` : s.whole ? 'Leave a box empty to leave it off.' : 'Drag to move, pinch to zoom.');
    s.file = null; clearTimeout(timer); timer = setTimeout(make, 250);        // the file is made ahead of the tap: Safari only opens its share menu right after one
  }
  const make = () => new Promise(ok => { const s = cur, cv = $('photocard'); clearTimeout(timer); if (!s || !cv) return ok(null); cv.toBlob(b => { ok(b && (s.file = new File([b], 'aurora' + (s.date ? '-' + s.date : '') + '.jpg', { type: 'image/jpeg' }))); }, 'image/jpeg', 0.92); });
  function save(f) { const a = document.createElement('a'), u = URL.createObjectURL(f); a.href = u; a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 6e4); }
  async function send() {
    const f = cur.file || await make(); if (!f) return;
    try { await navigator.share({ files: [f] }); } catch (e) { if (e.name !== 'AbortError') save(f); }                         // only the picture: no text, no link
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-photo]'); if (!b) return; const k = b.dataset.photo;
    if (k === 'open') { A.show(); cur = { pic: null }; render(); return; }
    if (!cur) return;
    if (k === 'pick') $('photofile').click(); else if (k === 'share') send(); else if (k === 'save') (cur.file ? Promise.resolve(cur.file) : make()).then(f => f && save(f));
    else { cur.whole = k === 'whole'; paint(); }
  });
  document.addEventListener('change', e => { if (e.target.id === 'photofile') choose(e.target.files[0]); });
  document.addEventListener('input', e => { const k = { 'ph-place': 'place', 'ph-date': 'date', 'ph-kp': 'kp' }[e.target.id]; if (k && cur) { cur[k] = e.target.value; if (k === 'kp') cur.auto = cur.guess = false; else if (k === 'date' && cur.auto) { cur.auto = cur.guess = false; cur.kp = $('ph-kp').value = ''; } paint(); } });
  // move and zoom the photo inside the card. x and y say which part shows: 0 its left or top edge, 1 its right or bottom edge
  const P = new Map(); let gap = 0;
  const over = () => { const { pic, z } = cur, k = Math.max(W / pic.width, H / pic.height) * z; return [pic.width * k - W, pic.height * k - H]; };
  function move(dx, dy) { const [ox, oy] = over(); if (ox > 0.5) cur.x = clamp(cur.x - dx / ox, 0, 1); if (oy > 0.5) cur.y = clamp(cur.y - dy / oy, 0, 1); }
  function zoom(f, px, py) {                                                  // keeps the point under the fingers where it is
    const [ax, ay] = over(), z = clamp(cur.z * f, 1, 4), r = z / cur.z, lx = -ax * cur.x, ly = -ay * cur.y; cur.z = z; const [ox, oy] = over();
    cur.x = ox > 0.5 ? clamp((px - (px - lx) * r) / -ox, 0, 1) : 0.5; cur.y = oy > 0.5 ? clamp((py - (py - ly) * r) / -oy, 0, 1) : 0.5;
  }
  const on = e => e.target.id === 'photocard' && cur && cur.pic && !cur.whole, scale = () => W / $('photocard').getBoundingClientRect().width;
  const spot = (x, y) => { const r = $('photocard').getBoundingClientRect(), k = W / r.width; return [(x - r.left) * k, (y - r.top) * k]; };
  document.addEventListener('pointerdown', e => { if (!on(e)) return; e.target.setPointerCapture(e.pointerId); P.set(e.pointerId, [e.clientX, e.clientY]); gap = 0; });
  document.addEventListener('pointermove', e => {
    if (!P.has(e.pointerId) || !on(e)) return; const was = P.get(e.pointerId); P.set(e.pointerId, [e.clientX, e.clientY]);
    if (P.size === 1) move((e.clientX - was[0]) * scale(), (e.clientY - was[1]) * scale());
    else { const [a, b] = [...P.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap) zoom(d / gap, ...spot((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)); gap = d; }
    paint();
  });
  for (const t of ['pointerup', 'pointercancel']) document.addEventListener(t, e => { P.delete(e.pointerId); gap = 0; });
  document.addEventListener('wheel', e => { if (on(e)) { e.preventDefault(); zoom(Math.exp(-e.deltaY * 0.0015), ...spot(e.clientX, e.clientY)); paint(); } }, { passive: false });
  document.addEventListener('keydown', e => { const d = { ArrowLeft: [40, 0], ArrowRight: [-40, 0], ArrowUp: [0, 40], ArrowDown: [0, -40] }[e.key]; if (d && on(e)) { e.preventDefault(); move(...d); paint(); } });
  return { init: a => { A = a; }, busy: () => !!cur, closed: () => { cur = null; turn++; clearTimeout(timer); P.clear(); } };
})();
