// Saved spots: kept in this browser only (localStorage), and which spot alerts are switched on here.
// A spot is remembered by where it is, not by its id, because ids change when the spots are computed again: at the start each
// saved spot is matched to the nearest one on the map within 1.5 km. If none is left there, the saved copy stays in the list.
window.Saved = (() => {
  const KEY = 'aurora.saved.v1', SA = window.SpotAlerts, RID = window.REGION.id, $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const android = /Android/i.test(navigator.userAgent), ios = /iPhone|iPad|iPod/i.test(navigator.userAgent) || /Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1;
  const FIELDS = ['id', 'area', 'name', 'kind', 'road', 'lat', 'lon', 'dark', 'view', 'hz', 'km'], copy = s => Object.fromEntries(FIELDS.filter(f => s[f] !== undefined).map(f => [f, s[f]]));
  const RATINGS = { good: 'Good', exceptional: 'Exceptional' };
  let D = { spots: [], on: {}, heard: [] }, kept = true, left = null;      // on: {group id: rating}; heard: channels opened in ntfy; left: the one to remove there after a change
  function read() {
    try {
      const j = JSON.parse(localStorage.getItem(KEY)); if (!j || !Array.isArray(j.spots)) return;
      D = { spots: j.spots.filter(s => s && window.REGIONS[s.region] && isFinite(s.lat) && isFinite(s.lon) && s.name), on: {}, heard: Array.isArray(j.heard) ? j.heard.filter(t => typeof t === 'string') : [] };
      for (const g in j.on || {}) if (RATINGS[j.on[g]]) D.on[g] = j.on[g];
    } catch (e) {}
    const seen = new Set();
    D.spots = D.spots.map(s => {
      if (s.region !== RID) return s;
      const n = window.SPOTS.reduce((a, x) => { const d = SA.km(s, x); return d <= 1.5 && (!a || d < a.d) ? { x, d } : a; }, null);
      return n ? { region: RID, ...copy(n.x) } : { ...s, id: 'gone-' + s.lat + ',' + s.lon, gone: true };
    }).filter(s => { const k = s.region + s.lat + ',' + s.lon; return !seen.has(k) && seen.add(k); });
  }
  function write() { try { localStorage.setItem(KEY, JSON.stringify(D)); kept = true; } catch (e) { kept = false; } }
  read();
  window.addEventListener('storage', e => { if (e.key === KEY) { read(); again(); } });

  const same = (a, b) => a.lat === b.lat && a.lon === b.lon, group = s => SA.groupOf(s.region || RID, s);
  const has = s => D.spots.some(x => x.region === RID && same(x, s)), alertOf = s => D.on[group(s).id] || '';
  const list = () => D.spots.filter(s => s.region === RID).map(s => window.SPOTS.find(x => x.id === s.id) || s);   // the map's own object where there is one
  const star = on => `<svg class="star${on ? ' on' : ''}" width="15" height="15" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.6l1.95 4 4.35.62-3.15 3.1.75 4.38L8 11.63 4.1 13.7l.75-4.38L1.7 6.22l4.35-.62z"/></svg>`;
  const bell = on => `<svg class="bell${on ? ' on' : ''}" width="14" height="15" viewBox="0 0 14 15" aria-hidden="true"><path d="M7 1.4a3.9 3.9 0 0 0-3.9 3.9c0 3.6-1.5 4.7-1.5 5.4h10.8c0-.7-1.5-1.8-1.5-5.4A3.9 3.9 0 0 0 7 1.4zM5.7 12.9a1.4 1.4 0 0 0 2.6 0"/></svg>`;
  const mark = s => has(s) ? `<span class="saved" role="img" aria-label="Saved${alertOf(s) ? ', alert on' : ''}">${star(true)}${alertOf(s) ? bell(true) : ''}</span>` : '';

  // ---------- in a spot's sheet ----------
  function four() {                         // 4 PM in Alaska, on this region's clock
    const h = (tz, o) => new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', ...o }); let t = Math.floor(Date.now() / 36e5) * 36e5;
    while (h('America/Anchorage', { hourCycle: 'h23' }).format(t) !== '16') t += 36e5;
    return h(window.REGION.tz).format(t).replace(/\s/g, ' ');
  }
  const channel = (g, r) => ({ topic: SA.topic(g.id, r), label: `Aurora, ${g.name}, ${RATINGS[r]}` });
  function button(s) { const on = has(s); return `<button class="savebtn${on ? ' on' : ''}" data-save aria-pressed="${on}">${star(on)}${on ? 'Saved' : 'Save'}</button>`; }
  function sheet(s) {                       // the alert row, once the spot is saved
    const old = left && left.g === group(s).id ? `<small class="warn">Now remove “${esc(android ? left.label : left.topic)}” in ntfy, or it keeps coming.</small>` : '';
    if (!has(s)) return old && `<div class="alertbox">${old}</div>`;
    const g = group(s), r = alertOf(s), n = window.SPOTS.filter(x => group(x).id === g.id).length, c = r && channel(g, r), done = !!c && D.heard.includes(c.topic);
    const seg = [['', 'Off'], ...Object.entries(RATINGS)].map(([v, t]) => `<button data-spot-alert="${v}" class="${v === r ? 'on' : ''}" aria-pressed="${v === r}">${t}</button>`).join('');
    return `<div class="alertbox">
      <div class="alertrow">${bell(!!r)}<div class="seg full" role="group" aria-label="Alert for this spot">${seg}</div></div>
      ${kept ? '' : '<small class="warn">This browser won\'t keep it.</small>'}
      ${s.gone ? '<small class="warn">Off the map now. Alerts no longer name it.</small>' : ''}
      ${r ? `<p class="note"><b>Aurora, ${esc(g.name)}</b>${esc(SA.text([{ name: s.name, i: r === 'good' ? 3 : 4 }, { name: '', i: 0 }], r))}</p>
        <small>Around ${four()}.${n > 1 ? ` One alert for the ${n} spots around here, naming the ones that reach it.` : ''}</small>
        ${ios ? '' : `<a class="${done ? 'btn ghost' : 'btn'}" data-heard="${c.topic}" target="_blank" rel="noopener" href="${android ? `ntfy://ntfy.sh/${c.topic}?display=${encodeURIComponent(c.label)}` : 'https://ntfy.sh/' + c.topic}">${android ? (done ? 'Open in ntfy' : 'Open in ntfy to finish') : 'Open in browser'}</a>`}
        ${android ? '' : `<div class="topic"><code>${c.topic}</code><button data-copy="${c.topic}">Copy</button></div><small>In ntfy, tap + and paste this name.</small>`}
        ${D.heard.length ? '' : '<small>Needs the free ntfy app: <a href="https://apps.apple.com/us/app/ntfy/id1625396347" target="_blank" rel="noopener">iPhone</a>, <a href="https://play.google.com/store/apps/details?id=io.heckel.ntfy" target="_blank" rel="noopener">Android</a>.</small>'}` : ''}
      ${old}
    </div>`;
  }

  // ---------- Alerts tab: Area or Saved spots ----------
  let side = 'area';
  function tab() {
    for (const b of document.querySelectorAll('[data-al-side]')) { b.classList.toggle('on', b.dataset.alSide === side); b.setAttribute('aria-pressed', b.dataset.alSide === side); }
    $('al-area').hidden = side !== 'area'; $('al-spots').hidden = side === 'area';
    $('al-spotlist').innerHTML = D.spots.length ? D.spots.map((s, i) => `<button class="row1" data-open-saved="${i}">${bell(!!alertOf(s))}<span><b>${esc(s.name)}</b><small>${esc([s.region === RID ? '' : window.REGIONS[s.region].name, s.road].filter(Boolean).join(' · '))}</small></span><em>${RATINGS[alertOf(s)] || 'Off'}</em></button>`).join('')
      : `<p class="empty">${star(false)}Save a spot first: open one, tap Save.</p>`;
  }
  // rows for spots saved in another region: a tap switches the map
  const elsewhere = () => Object.keys(window.REGIONS).filter(r => r !== RID && D.spots.some(s => s.region === r)).map(r => `<button class="row1" data-goregion="${r}">${star(true)}<span><b>${esc(window.REGIONS[r].name)}</b></span><em>${D.spots.filter(s => s.region === r).length}</em></button>`).join('');

  function again() { tab(); window.appRefresh && window.appRefresh(); }
  function toRegion(r, spot) { const q = new URLSearchParams(location.search); for (const k of ['area', 'at', 'near', 'spot']) q.delete(k); q.set('region', r); q.set('saved', spot ? spot.lat + ',' + spot.lon : '1'); location.href = location.pathname + '?' + q + '#spots'; }
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-save],[data-spot-alert],[data-heard],[data-copy],[data-al-side],[data-open-saved],[data-goregion]'); if (!t) return;
    const d = t.dataset, s = window.spotOpen && window.spotOpen();
    if ('alSide' in d) { side = d.alSide; tab(); return; }
    if ('openSaved' in d) { const x = D.spots[+d.openSaved]; if (x.region === RID) window.openSpot(x.id); else toRegion(x.region, x); return; }
    if ('goregion' in d) { toRegion(d.goregion); return; }
    if (!s) return;
    const g = group(s).id, r = D.on[g];
    const off = () => { if (r) { const c = channel(group(s), r); if (D.heard.includes(c.topic)) left = { g, ...c }; delete D.on[g]; } };
    const hear = t => { if (!D.heard.includes(t)) D.heard.push(t); };
    if ('save' in d) {
      if (has(s)) {                         // the alert goes with the last saved spot of its group
        D.spots = D.spots.filter(x => !(x.region === RID && same(x, s)));
        if (!D.spots.some(x => x.region === RID && group(x).id === g)) off();
      } else { D.spots.unshift({ region: RID, ...copy(s) }); navigator.storage?.persist?.().catch(() => {}); }
    } else if ('spotAlert' in d) {
      if (d.spotAlert === (r || '')) return;
      off(); if (d.spotAlert) { D.on[g] = d.spotAlert; if (left && left.topic === SA.topic(g, d.spotAlert)) left = null; }
    } else if ('heard' in d) hear(d.heard);
    else if ('copy' in d) { hear(d.copy); navigator.clipboard?.writeText(d.copy).then(() => { const b = document.querySelector('[data-copy]'); if (b) b.textContent = 'Copied'; }, () => {}); }
    write(); if ('heard' in d) setTimeout(again, 800); else again();   // let the link open before its button is drawn again
  });
  return { has, list, mark, button, sheet, tab, elsewhere, get: id => D.spots.find(s => s.id === id && s.region === RID), star, any: () => D.spots.length > 0, left: () => left };
})();
