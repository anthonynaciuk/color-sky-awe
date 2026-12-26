// The page's side of working without signal (sw.js keeps the files and serves them).
// - The strip under the verdict: shows when there is no signal or the forecast is over 13 hours old, with its age.
// - Asks sw.js to bring the copy on the phone up to date after each start, and reloads when a newer one came in late.
// - Keeps what the app read itself from the Weather Service and NOAA, so the last forecast someone saw is the one they get.
window.Offline = (() => {
  const E = document.documentElement, sw = 'serviceWorker' in navigator ? navigator.serviceWorker : null, H = 36e5;
  const old = !!E.dataset.saved;            // this page is the copy from the phone, because the site didn't answer
  const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  let signal = navigator.onLine !== false && !old, kept = false, at = 0, touched = 0, waiting = false;
  const self = { onchange: null };
  const set = on => { if (on === signal) return; signal = on; regions(); if (self.onchange) self.onchange(on); };
  addEventListener('offline', () => set(false));
  addEventListener('online', () => { update(); if (self.onchange) self.onchange(true); });     // one bar may still not be enough: the site has to answer first

  // ---------- the copy ----------
  function update() {
    if (!sw || !window.REGION) return;
    sw.ready.then(r => r.active.postMessage({ type: 'update', region: REGION.id, urls: performance.getEntriesByType('resource').map(x => x.name).filter(u => u.startsWith(location.origin)) }));
  }
  if (sw && isSecureContext) {
    sw.addEventListener('message', e => {
      const m = e.data || {}; if (m.type === 'reload') return location.reload();
      if (m.type !== 'update') return;
<<<<<<< HEAD
      if (m.saved) write('aurora.saved.v1', m.regions); else if (m.why === 'space') write('aurora.saved.v1', []);
=======
      if (m.saved) write('aurora.offline.v1', m.regions); else if (m.why === 'space') write('aurora.offline.v1', []);
>>>>>>> origin/next
      kept = !!m.saved; set(m.signal); regions(); if (at) self.show(at);
      if (old && m.saved && m.build !== E.dataset.build && !waiting) { waiting = true; whenIdle(() => location.reload()); }   // the newer forecast arrived after all
    });
    sw.startMessages();
    addEventListener('load', () => sw.register('sw.js').then(() => {
      update(); if (navigator.userAgentData && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});   // ask Chrome not to clear it. Firefox would show a question, so not there
    }, () => {}));
  }
  for (const t of ['pointerdown', 'input', 'keydown']) addEventListener(t, () => { touched = Date.now(); }, true);
  function whenIdle(f) {                    // not under someone's fingers
    const s = document.getElementById('sheet'); if (Date.now() - touched > 8000 && (!s || s.hidden) && !document.getElementById('tour')) f(); else setTimeout(whenIdle, 2000, f);
  }
  function regions() {                      // without signal, only regions that are on the phone can be picked
<<<<<<< HEAD
    const have = read('aurora.saved.v1') || [], sel = document.getElementById('region');
=======
    const have = read('aurora.offline.v1') || [], sel = document.getElementById('region');
>>>>>>> origin/next
    if (sel && window.REGION) for (const o of sel.options) { const no = !signal && !have.includes(o.value) && o.value !== REGION.id; o.disabled = no; o.textContent = REGIONS[o.value].name + (no ? ', not saved' : ''); }
  }

  // ---------- the strip ----------
  const NOSIG = '<svg width="16" height="14" viewBox="0 0 16 14" aria-hidden="true"><path d="M2 13v-2M6 13V8.500M10 13V5.500M14 13V2.500" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" opacity=".45"/><path d="M1.500 1l13 12" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
  const CLOCK = '<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><circle cx="7" cy="7" r="6" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M7 3.500V7l2.500 1.500" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>';
  self.show = t => {
    at = t; const h = Math.max(0, Date.now() - t) / H, lv = h < 13 ? 0 : h < 24 ? 1 : 2; let el = document.getElementById('offage');
    E.dataset.age = lv;
    if (!el) { el = document.createElement('div'); el.id = 'offage'; el.setAttribute('role', 'status'); document.querySelector('header').after(el); }
    el.hidden = signal && !lv;
    const long = h < 1 ? Math.round(h * 60) + ' min' : h < 48 ? Math.round(h) + ' h' : Math.round(h / 24) + ' days';
    const s = `${signal ? CLOCK : NOSIG}<span>${signal ? 'Old forecast' : 'No signal'}</span><b>${signal ? '' : 'Forecast '}${long} old</b><i style="width:${Math.min(100, h / 48 * 100).toFixed(1)}%"></i>`;
    if (el._s !== s) { el._s = s; el.innerHTML = s; }
    let sh = document.getElementById('sheetage'); if (!sh) { sh = document.createElement('span'); sh.id = 'sheetage'; document.getElementById('sheetclose').before(sh); }   // a spot or a plan covers the strip, so it says it too
    sh.innerHTML = el.hidden ? '' : `${signal ? CLOCK : NOSIG}<b>Forecast ${long} old</b>`;
    const f = document.getElementById('fresh');
    if (f) f.querySelector('.offline-ok')?.remove();
    if (f && kept) f.insertAdjacentHTML('beforeend', '<span class="offline-ok"><svg width="11" height="11" viewBox="0 0 11 11" aria-hidden="true"><path d="M1.500 6l2.700 2.700L9.500 2.500" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>Works offline</span>');
  };
  self.signal = () => signal;
  self.old = () => E.dataset.age === '2';   // over a day
  self.heard = ok => { const was = signal; signal = ok; if (was !== ok) regions(); if (ok && (!was || !kept)) update(); };       // app.js asked the site for news
  self.missing = (name, ok) => {            // boot.js: this region's files didn't come
<<<<<<< HEAD
    const have = (read('aurora.saved.v1') || []).filter(r => ok(r) && r !== REGION.id), el = document.getElementById('outlook');
=======
    const have = (read('aurora.offline.v1') || []).filter(r => ok(r) && r !== REGION.id), el = document.getElementById('outlook');
>>>>>>> origin/next
    if (have.length) try { localStorage.setItem('aurora.region.v1', have[0]); } catch (e) {}      // the next start opens one that works
    el.innerHTML = `<p><b>${name} isn't on this phone yet.</b> Open it once with signal.</p>` + have.map(r => `<button class="goback" data-goto="${r}">${REGIONS[r].name}</button>`).join(' ');
    el.onclick = e => { const r = e.target.dataset.goto; if (r) location.href = location.pathname + '?region=' + r; };
  };

  // ---------- forecasts the app read itself ----------
  self.keepKp = (fetched, rows) => write('aurora.kp.v1', { fetched, rows: rows.map(r => [new Date(r.t).toISOString().slice(0, 16), r.kp, r.type]) });
  self.kp = K => { const k = read('aurora.kp.v1'); if (K && k && Array.isArray(k.rows) && k.rows.length > 7 && Date.parse(k.fetched) > Date.parse(K.fetched)) { K.fetched = k.fetched; K.rows = k.rows; } };
  const BOX = 'aurora-clouds-v1', META = 'aurora.clouds.v1', pipe = (b, s) => new Response(new Blob([b]).stream().pipeThrough(s));
  self.keepClouds = async ({ frames, issued }, when) => {        // hourly pictures change little, so keep the differences, squeezed
    try {
      const n = frames[0].a.length, b = new Uint8Array(n * frames.length); frames.forEach((f, k) => { for (let i = 0; i < n; i++) b[k * n + i] = f.a[i] - (k ? frames[k - 1].a[i] : 0); });
      const z = await pipe(b, new CompressionStream('gzip')).arrayBuffer(); await (await caches.open(BOX)).put('clouds-' + REGION.id, new Response(z));
      write(META, { region: REGION.id, issued, at: when, n, t: frames.map(f => f.t) });
    } catch (e) {}
  };
  self.clouds = async updated => {          // null unless they are newer than the site's own copy
    const m = read(META); if (!m || m.region !== REGION.id || !(m.at > updated)) return null;
    try {
      const r = await (await caches.open(BOX)).match('clouds-' + REGION.id), b = new Uint8Array(await pipe(await r.arrayBuffer(), new DecompressionStream('gzip')).arrayBuffer());
      if (b.length !== m.n * m.t.length) return null;
      for (let i = m.n; i < b.length; i++) b[i] += b[i - m.n];
      return { issued: m.issued, at: m.at, frames: m.t.map((t, k) => ({ t, a: b.subarray(k * m.n, (k + 1) * m.n) })) };
    } catch (e) { return null; }
  };
  return self;
})();
