// Picks the region (?region=revelstoke in the link, else the last one used on this device, else Alaska),
// fills the region picker, then loads that region's data and the app in order.
window.REGION = (() => {
  const KEY = 'aurora.region.v1', all = window.REGIONS, q = new URLSearchParams(location.search);
  const ok = k => k && Object.prototype.hasOwnProperty.call(all, k);
  let k = (q.get('region') || '').toLowerCase(), saved = null;
  try { saved = localStorage.getItem(KEY); } catch (e) {}
  if (!ok(k)) k = ok(saved) ? saved : 'alaska';
  try { localStorage.setItem(KEY, k); } catch (e) {}
  const sel = document.getElementById('region');
  for (const id in all) { const o = document.createElement('option'); o.value = id; o.textContent = all[id].name; o.selected = id === k; sel.appendChild(o); }
  document.getElementById('regionname').textContent = all[k].name;
  sel.addEventListener('change', () => {
    try { localStorage.setItem(KEY, sel.value); } catch (e) {}
    q.set('region', sel.value); location.href = location.pathname + '?' + q + location.hash;
  });
  window.addEventListener('pageshow', () => { sel.value = k; });     // back button: show the region that is on screen
  const v = (document.currentScript.src.split('?')[1] || '');
  window.APPV = v ? '?' + v : '';
<<<<<<< HEAD
  for (const f of [all[k].dir + 'grids.js?' + v, 'data/kp.js?' + v, all[k].dir + 'places.js?' + v, 'moon.js?' + v, 'rate.js?' + v, 'tour.js?' + v, 'sun.js?' + v, 'near.js?' + v, 'plan.js?' + v, 'app.js?' + v, 'alerts-ui.js?' + v]) {
=======
  for (const f of [all[k].dir + 'grids.js?' + v, 'data/groups.js?' + v, 'data/kp.js?' + v, all[k].dir + 'places.js?' + v, 'moon.js?' + v, 'rate.js?' + v, 'tour.js?' + v, 'sun.js?' + v, 'near.js?' + v, 'spot-alerts.js?' + v, 'saved.js?' + v, 'plan.js?' + v, 'app.js?' + v, 'alerts-ui.js?' + v]) {
>>>>>>> origin/next
    const s = document.createElement('script'); s.src = f; s.async = false; if (/grids\.js/.test(f)) s.onerror = () => window.Offline.missing(all[k].name, ok); document.body.appendChild(s);
  }
  return Object.assign({ id: k }, all[k]);
})();
