// Share the plan: a spot and an hour as a short message with a link, and the page that link opens (when to leave, the way there,
// when to be there, how it looks at that hour). app.js hands over what is needed with Plan.init.
// Link: ?spot=62.4909,-150.2749&at=2026-12-26T08:00Z&region=alaska&area=anchorage. The link holds only the spot and the hour. The drive in it
// starts from the area's town, never from the sender's own position, and the forecast is always the newest one, not the one it was sent with.
window.Plan = (() => {
  const Q = new URLSearchParams(location.search), MIN = 6e4, H = 36e5;
  let A = null, cur = null;                   // cur: the plan on screen {s, t, from, r, say}
  const trips = new Map();                    // spot id -> drive from its area's town {km, min, path}
  const linked = Q.has('spot');
  const clock = ms => new Intl.DateTimeFormat('en-US', { timeZone: window.REGION.tz, hour: 'numeric', minute: '2-digit' }).format(ms).replace(/\s/g, ' ').replace(':00', '');
  const mins = m => { m = Math.max(1, m < 20 ? Math.round(m) : m < 60 ? Math.round(m / 5) * 5 : Math.round(m / 10) * 10); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + m % 60 + ' min' : ''); };
  const leaveAt = (t, r) => r && r.min !== null ? Math.floor((t - r.min * MIN) / (5 * MIN)) * 5 * MIN : null;
  const start = s => { const a = A.AREAS && A.AREAS.find(x => x.id === A.areaOf(s)); return a ? { name: a.town, at: a.at } : { name: window.REGION.town, at: window.REGION.center }; };
  async function trip(at, s) { const D = await Near.from(...at, [s]); return Object.assign({ path: D.path ? D.path(s) : null }, D.get(s.id)); }
  async function townTrip(s) { if (!trips.has(s.id)) trips.set(s.id, await trip(start(s).at, s)); return trips.get(s.id); }

  // ---------- sending ----------
  const link = (s, t) => `${location.origin}${location.pathname}?spot=${s.lat.toFixed(4)},${s.lon.toFixed(4)}&at=${new Date(t).toISOString().slice(0, 16)}Z&region=${window.REGION.id}${A.AREAS ? '&area=' + A.areaOf(s) : ''}`;
  function message(s, t) {
    const nt = A.nightOf(t), r = trips.get(s.id), go = leaveAt(t, r), T = start(s).name;
    return [`Aurora ${!nt || nt.name === 'Tonight' ? 'tonight' : nt.name === 'This morning' ? 'this morning' : nt.wd + ' night'}, ${clock(t)}`, `${s.name} (${s.kind.toLowerCase()}${s.road ? ', ' + s.road : ''})`,
      r && (r.min === null ? `${A.dist(r.km)} from ${T}, straight line` : `~${mins(r.min)} from ${T}${go > Date.now() ? ', leave by ' + clock(go) : ''}`),
      'Spot picked from map data, not checked in person'].filter(Boolean).join('\n');
  }
  async function send(b) {
    const s = A.spots.find(x => x.id === b.dataset.share), t = +b.dataset.at, text = message(s, t), url = link(s, t), was = b.textContent;
    if (navigator.share) try { await navigator.share({ title: 'Aurora plan', text, url }); return; } catch (e) { if (e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(text + '\n' + url); b.textContent = 'Copied'; setTimeout(() => { b.textContent = was; }, 2000); }
    catch (e) { const x = document.createElement('textarea'); x.className = 'plantext'; x.readOnly = true; x.rows = 6; x.value = text + '\n' + url; b.parentElement.after(x); x.select(); }
  }
  // the row under the hour bars of a spot
  const buttons = (s, t) => { townTrip(s).catch(() => {}); return `<div class="acts"><button class="btn" data-share="${A.esc(s.id)}" data-at="${t}">Share ${A.esc(clock(t))} plan</button><button class="btn ghost" data-card="open" data-id="${A.esc(s.id)}">Story</button><a class="btn ghost" href="${maps(s)}" target="_blank" rel="noopener">Directions</a></div>`; };
  const maps = s => `https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lon}`;

  // ---------- the page the link opens ----------
  const say = (title, sub) => `<div class="plan"><h2>${A.esc(title)}</h2>${sub ? `<p class="muted">${A.esc(sub)}</p>` : ''}<div class="acts"><button class="btn" data-plan="close">See the map</button></div></div>`;
  function open() {                           // called once, when the map data is ready
    const [la, lo] = Q.get('spot').split(',').map(Number), t = Date.parse(Q.get('at') || '');
    if (![la, lo, t].every(Number.isFinite)) return;
    const near = A.spots.map(s => [Near.km(la, lo, s.lat, s.lon), s]).reduce((a, b) => b[0] < a[0] ? b : a), s = near[0] < 0.3 ? near[1] : null;
    cur = { s, t, from: s && start(s), r: null };
    if (s) { A.center([s.lat, s.lon]); townTrip(s).then(r => { if (cur && cur.s === s && !cur.from.me) { cur.r = r; render(); } }).catch(() => {}); }
    render(); A.show();
  }
  function render() {
    if (!cur) return;
    const { s, t, from, r } = cur, nt = A.nightOf(t);
    if (!s) { A.body(say("That spot isn't on the map anymore")); return; }
    if (!nt) { A.body(say(t < Date.now() ? 'That night is over' : 'No forecast for that night yet', s.name)); return; }
    const past = t + H <= Date.now(), ms = past ? A.first() : t, p = A.pointAt(ms, s), o = A.outlook(p);   // the hour has gone by: show how it is now
    const go = leaveAt(t, r), late = go !== null && go < Date.now(), eta = late ? Date.now() + r.min * MIN : 0;
    A.body(`<div class="plan ${A.kpClass(p.kp)}">
      <div class="planmap"><canvas id="planmap" role="img" aria-label="The way from ${A.esc(from.name)} to the spot"></canvas><b>${A.esc(nt.full)}</b><em class="s${o.i}">${A.esc(o.word)}${past ? ' now' : ''}</em></div>
      <div class="leg">
        <time>${r && r.min !== null ? (late ? 'Now' : A.esc(clock(go))) : ''}</time><i class="a"></i><span><b>${A.esc(from.name)}</b></span>
        <time></time><i class="l"></i><span class="way">${r ? (r.min === null ? A.dist(r.km) + ' straight line' : `~${mins(r.min)}<small>${A.dist(r.km)}</small>`) : '&nbsp;'}</span>
        <time class="at">${A.esc(clock(t))}</time><i class="z"></i><span><b>${A.esc(s.name)}</b><small class="kindrow">${A.place(s)}</small>${eta > t + 10 * MIN ? `<small class="late">There ~${A.esc(clock(Math.ceil(eta / (5 * MIN)) * 5 * MIN))} if you leave now</small>` : ''}</span>
      </div>
      <div class="icons">${A.icons(s, p)}</div>
      <div class="acts"><a class="btn" href="${maps(s)}" target="_blank" rel="noopener">Directions</a>${from.me ? '' : '<button class="btn ghost" data-plan="me">From me</button>'}<button class="btn ghost" data-plan="close">Map</button></div>
      <p class="muted">${A.esc(cur.say || 'Nobody has checked this spot: is it open, plowed and public? Snow makes the drive longer.')}</p></div>`);
    draw(ms);
  }
  function draw(ms) {                         // the way there on the app's own map: terrain, clouds at that hour, light glow, roads
    const cv = document.getElementById('planmap'), { s, from, r } = cur, w = cv.clientWidth, h = cv.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1); if (!w) return;
    cv.width = w * dpr; cv.height = h * dpr;
    const a = A.toMap(...from.at), z = A.toMap(s.lat, s.lon), way = (r && r.path || []).map(q => A.toMap(...q)), P = [a, ...way, z], c = cv.getContext('2d');
    const x0 = Math.min(...P.map(q => q[0])), x1 = Math.max(...P.map(q => q[0])), y0 = Math.min(...P.map(q => q[1])), y1 = Math.max(...P.map(q => q[1]));
    const k = Math.max(w / A.MW, h / A.MH, Math.min((w - 90) / Math.max(1, x1 - x0), (h - 84) / Math.max(1, y1 - y0), 1.6));
    const tx = Math.min(0, Math.max(w - A.MW * k, w / 2 - (x0 + x1) / 2 * k)), ty = Math.min(0, Math.max(h - A.MH * k, h / 2 + 6 - (y0 + y1) / 2 * k));
    A.paint(c, { s: k, tx, ty, w, h, dpr }, ms);
    c.setTransform(dpr, 0, 0, dpr, 0, 0); const at = ([x, y]) => [x * k + tx, y * k + ty];
    c.lineJoin = c.lineCap = 'round';
    for (const [col, lw] of [['rgba(0,0,0,.8)', 5], ['#f4f7fa', 2.2]]) {
      c.strokeStyle = col; c.lineWidth = lw; c.setLineDash(way.length ? [] : [3, 5]); c.beginPath();
      P.forEach((q, i) => c[i ? 'lineTo' : 'moveTo'](...at(q))); if (r) c.stroke();
    }
    c.setLineDash([]);
    const [ax, ay] = at(a), [zx, zy] = at(z);
    c.beginPath(); c.arc(ax, ay, 4.5, 0, 7); c.fillStyle = '#07090b'; c.fill(); c.lineWidth = 1.5; c.strokeStyle = '#8fd3ff'; c.stroke();
    c.beginPath(); c.arc(zx, zy, 5, 0, 7); c.fillStyle = '#8fd3ff'; c.fill(); c.beginPath(); c.arc(zx, zy, 9.5, 0, 7); c.strokeStyle = 'rgba(143,211,255,.7)'; c.stroke();
    c.font = '500 11px Inter, system-ui, sans-serif'; c.textBaseline = 'middle'; const tw = c.measureText(from.name).width, lx = Math.max(6, Math.min(w - tw - 6, ax - tw / 2)), ly = ay + (ay >= zy || ay < 56 ? 15 : -15);   // never under the labels on top
    c.lineWidth = 3; c.strokeStyle = 'rgba(0,0,0,.85)'; c.strokeText(from.name, lx, ly); c.fillStyle = '#e6eaee'; c.fillText(from.name, lx, ly);
  }
  async function me() {
    const p = cur; p.say = 'Finding you...'; render();
    try { const at = await Near.locate(); const r = await trip(at, p.s); Object.assign(p, { from: { name: 'You', at, me: true }, r, say: null }); if (!A.inMap(...at)) { p.from = start(p.s); p.r = await townTrip(p.s); p.say = `You are off this map. The drive shown starts in ${p.from.name}.`; } }
    catch (e) { p.say = typeof e === 'string' ? e : "Couldn't get your location. Try again."; }
    if (cur === p) render();
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-share],[data-plan]'); if (!b) return;
    if (b.dataset.share) send(b); else if (b.dataset.plan === 'me') me(); else A.hide();
  });
  return { init: api => { A = api; }, linked, open, buttons, message, link, refresh: () => { if (cur) render(); }, closed: () => { cur = null; } };
})();
