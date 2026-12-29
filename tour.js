// First-time walkthrough: a short series of tips with arrows. Some steps wait until the user does the thing
// (drag the slider, tap a night, open a spot, switch tabs). Shown once; the ? button replays it.
window.Tour = (() => {
  const KEY = 'aurora.tour.v1';
  const R = window.REGION, N = !!R.radiusKm;
  const STEPS = [
    { t: 'Welcome', p: 'This app shows where around ' + (N ? R.town : 'Alaska') + ' you can see the aurora, hour by hour. Quick tour, about 40 seconds.' },
    { sel: '#outlook', t: 'The verdict', p: "From Won't see it to Exceptional, for the best spot at the time you pick. The line under it says what to do and what the moon is doing." },
    { sel: '#kpchip', t: 'Aurora strength', p: N ? `${R.town} needs about Kp ${R.goodKp} for a good night. Below that it reads weak here. Pink is strong, purple is a storm.` : 'Fairbanks needs only Kp 2 for a good night, Glennallen Kp 3 and Anchorage Kp 4. Green is active, pink is strong, purple is a storm.' },
    { sel: '#moonchip', t: 'The moon', p: 'The icon shows the phase and glows when the moon is bright in the sky. Green means dark sky. Amber means a bright moon washes out faint aurora, but you can still see it.' },
    { sel: '#cloudchip', t: 'Clouds', p: 'How cloudy the clearest spot is at the time you pick. Clouds are the most common reason you won\'t see aurora.' },
    { sel: '#problem', t: 'Main problem', p: 'This line names what is in the way right now: clouds or a quiet aurora. A bright moon or city light is a heads-up, with a darker place to go.' },
    { sel: '.mapwrap', t: 'The map', p: 'Hatching is cloud: thicker lines, more cloud. Yellow is light pollution. A blue outline is clear, dark sky. Orange dashes mark bright city sky: strong aurora still shows there, but darker is better. Each number is a dark spot\'s score, 0 to 100. Towns are only names: tap one to see where it gets darker nearby.' + (N ? ' Spots are worked out from dark sky and open views north, not checked in person.' : '') },
    { sel: '.region', t: 'Your area', p: 'Pick another place here' + (N ? '.' : ', or drag the map. The verdict and the best spots follow the area you are looking at.') },
    { sel: '#locate', t: 'Near you', p: 'Tap this for the dark spots closest to you. Your location stays on your phone.' },
    { sel: '#hour', ev: 'input', t: 'Pick a time', p: 'The map, scores and verdict follow the slider, from 5 PM to 7 AM each night. Below it you can see when the forecast was last updated.', d: 'Drag the slider to go on.' },
    { sel: '#ticks [data-night="1"]', ev: 'click', t: 'Pick a night', p: 'These jump to 10 PM on that night.', d: t => `Tap ${t.textContent} to go on.` },
    { sel: '#top3 .card', ev: 'click', t: 'Spot details', p: 'The best three spots for that hour are listed under the map.', d: 'Tap the top spot to see its hours, moon and directions.' },
    { sel: '#sheetclose', ev: 'click', t: 'Hour by hour', p: 'Each bar is one hour that night. Tap a bar to move the time there. Save keeps the spot on this phone, and can alert you.', d: 'Tap Close to go on.' },
    { sel: 'nav [data-tab="spots"]', ev: 'click', t: 'All spots', p: 'Dark spots, best first or nearest first.', d: 'Tap Spots to go on.' },
    { sel: 'nav [data-tab="space"]', ev: 'click', t: 'Space weather', p: 'Space weather has the aurora forecast night by night, in plain words.', d: 'Tap Space weather to go on.' },
    { sel: 'nav [data-tab="alerts"]', t: 'Alerts', p: 'Get one phone alert around 4 PM Alaska time, only on nights that reach the rating or Kp you pick.' },
    { sel: '#help', t: "That's it", p: 'Tap ? anytime to see this tour again.', last: true },
  ];
  let i = -1, root = null, waiting = false;
  const $ = s => document.querySelector(s);
  function el(tag, cls, parent) { const e = document.createElement(tag); if (cls) e.className = cls; parent.appendChild(e); return e; }
  function done() {
    try { localStorage.setItem(KEY, '1'); } catch (e) {}
    root?.remove(); root = null; i = -1;
    document.removeEventListener('click', onAct, true); document.removeEventListener('input', onAct, true);
    window.removeEventListener('resize', layout); $('#main')?.removeEventListener('scroll', layout);
    $('nav [data-tab="map"]')?.click();
  }
  function onAct(e) {
    const st = STEPS[i]; if (!st || !st.ev || waiting || e.type !== st.ev) return;
    if (!e.target.closest || !e.target.closest(st.sel)) return;
    waiting = true; setTimeout(() => { waiting = false; go(i + 1); }, e.type === 'input' ? 600 : 350);
  }
  function go(n) {
    i = n; if (i >= STEPS.length) return done();
    const st = STEPS[i], t = st.sel && $(st.sel);
    if (st.sel && !t) return go(i + 1);              // target missing (e.g. only one night): skip that step
    if (t && $('#main').contains(t)) { const r = t.getBoundingClientRect(), m = $('#main').getBoundingClientRect(); if (r.top < m.top || r.bottom > m.bottom) t.scrollIntoView({ block: 'center', behavior: 'instant' }); }
    root.querySelector('.tip').innerHTML = `<b>${st.t}</b><p>${st.p}</p>${st.d ? `<p class="do">${typeof st.d === 'function' ? st.d(t) : st.d}</p>` : ''}
      <div class="nav"><button class="skip">${st.last ? '' : 'Skip tour'}</button><span>${i + 1} of ${STEPS.length}</span>${st.ev ? '<span></span>' : `<button class="next">${st.last ? 'Done' : 'Next'}</button>`}</div>`;
    root.querySelector('.skip').onclick = done;
    const nx = root.querySelector('.next'); if (nx) nx.onclick = () => go(i + 1);
    requestAnimationFrame(layout);
  }
  function layout() {
    if (!root) return;
    const st = STEPS[i], t = st.sel && $(st.sel), W = innerWidth, H = innerHeight, pad = 6;
    const [top, bot, lef, rig, mid] = root.querySelectorAll('.blk'), ring = root.querySelector('.ring'), tip = root.querySelector('.tip'), ar = root.querySelector('.arrow');
    const set = (e, x, y, w, h) => Object.assign(e.style, { left: x + 'px', top: y + 'px', width: Math.max(0, w) + 'px', height: Math.max(0, h) + 'px', display: 'block' });
    if (!t) {
      set(top, 0, 0, W, H); [bot, lef, rig, mid].forEach(e => e.style.display = 'none'); ring.style.display = ar.style.display = 'none';
      Object.assign(tip.style, { top: H / 2 - 70 + 'px', bottom: 'auto' }); return;
    }
    const r = t.getBoundingClientRect(), x0 = Math.max(0, r.left - pad), y0 = Math.max(0, r.top - pad), x1 = Math.min(W, r.right + pad), y1 = Math.min(H, r.bottom + pad);
    set(top, 0, 0, W, y0); set(bot, 0, y1, W, H - y1); set(lef, 0, y0, x0, y1 - y0); set(rig, x1, y0, W - x1, y1 - y0);
    if (st.ev) mid.style.display = 'none'; else set(mid, x0, y0, x1 - x0, y1 - y0);   // info steps: look, don't touch
    mid.style.background = 'transparent'; set(ring, x0, y0, x1 - x0, y1 - y0);
    const below = (y0 + y1) / 2 < H * 0.5, ax = Math.min(W - 24, Math.max(12, (x0 + x1) / 2 - 9));
    ar.style.display = 'block'; ar.className = 'arrow ' + (below ? 'up' : 'down'); ar.style.left = ax + 'px';
    if (below) { Object.assign(tip.style, { top: y1 + 16 + 'px', bottom: 'auto' }); ar.style.top = y1 - 2 + 'px'; }
    else { Object.assign(tip.style, { top: 'auto', bottom: H - y0 + 16 + 'px' }); ar.style.top = y0 - 16 + 'px'; }
    const th = tip.offsetHeight;                      // a tall target, like the map, leaves no room beside it: the tip goes over its edge
    if (below && y1 + 16 + th > H - 8) { tip.style.top = Math.max(8, H - 8 - th) + 'px'; ar.style.display = 'none'; }
    else if (!below && y0 - 16 - th < 8) { Object.assign(tip.style, { top: '8px', bottom: 'auto' }); ar.style.display = 'none'; }
  }
  function start() {
    if (root) return;
    root = document.createElement('div'); root.id = 'tour'; document.body.appendChild(root);
    for (let k = 0; k < 5; k++) el('div', 'blk', root);
    el('div', 'ring', root); el('div', 'arrow', root); el('div', 'tip', root).setAttribute('role', 'dialog');
    document.addEventListener('click', onAct, true); document.addEventListener('input', onAct, true);
    window.addEventListener('resize', layout); $('#main')?.addEventListener('scroll', layout, { passive: true });
    $('nav [data-tab="map"]')?.click();
    go(0);
  }
  function maybeStart() { let seen = false; try { seen = !!localStorage.getItem(KEY); } catch (e) {} if (!seen) setTimeout(start, 400); }
  document.addEventListener('click', e => { if (e.target.closest && e.target.closest('#help') && !root) start(); });
  return { start, maybeStart };
})();
