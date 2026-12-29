// Picks the region (?region=revelstoke in the link, else the last one used on this device, else Alaska) and, in Alaska,
// the area (?area=fairbanks, else the last one), fills the place menu at the top, then loads that region's data and the app in order.
// The menu lists every place, however many there are: a region's areas, or the region itself when it has none.
window.REGION = (() => {
  const KEY = 'aurora.region.v1', AKEY = 'aurora.area.v1', all = window.REGIONS, q = new URLSearchParams(location.search);
  const ok = k => k && Object.prototype.hasOwnProperty.call(all, k);
  let k = (q.get('region') || '').toLowerCase(), saved = null;
  try { saved = localStorage.getItem(KEY); } catch (e) {}
  if (!ok(k)) k = ok(saved) ? saved : 'alaska';
  try { localStorage.setItem(KEY, k); } catch (e) {}
  let area = null;
  if (all[k].areas) {
    let a = q.get('area'); try { a ||= localStorage.getItem(AKEY); } catch (e) {}
    area = (all[k].areas.find(x => x.id === a) || all[k].areas[0]).id;
  }
  const sel = document.getElementById('region'), groups = {};
  for (const id in all) {
    const g = all[id].group || all[id].name;
    if (!groups[g]) { groups[g] = document.createElement('optgroup'); groups[g].label = g; sel.appendChild(groups[g]); }
    for (const a of all[id].areas || [null]) { const o = document.createElement('option'); o.value = a ? id + '/' + a.id : id; o.textContent = o.dataset.name = a ? a.town : all[id].name; groups[g].appendChild(o); }
  }
  window.showPlace = a => { area = a || area; sel.value = area ? k + '/' + area : k; document.getElementById('regionname').textContent = sel.selectedOptions[0].dataset.name; };   // app.js: the map moved to another area
  showPlace();
  sel.addEventListener('change', () => {
    const [r, a] = sel.value.split('/');
    if (r === k && window.goArea) { window.goArea(a); return; }      // app.js moves the map
    try { localStorage.setItem(KEY, r); if (a) localStorage.setItem(AKEY, a); } catch (e) {}
    q.set('region', r); if (a) q.set('area', a); else q.delete('area'); location.href = location.pathname + '?' + q + location.hash;
  });
  window.addEventListener('pageshow', () => showPlace());            // back button: show the place that is on screen
  const v = (document.currentScript.src.split('?')[1] || '');
  window.APPV = v ? '?' + v : '';
  for (const f of [all[k].dir + 'grids.js?' + v, 'data/groups.js?' + v, 'data/kp.js?' + v, all[k].dir + 'places.js?' + v, 'moon.js?' + v, 'rate.js?' + v, 'tour.js?' + v, 'sun.js?' + v, 'near.js?' + v, 'spot-alerts.js?' + v, 'saved.js?' + v, 'plan.js?' + v, 'card.js?' + v, 'app.js?' + v, 'alerts-ui.js?' + v]) {
    const s = document.createElement('script'); s.src = f; s.async = false; if (/grids\.js/.test(f)) s.onerror = () => window.Offline.missing(all[k].name, ok); document.body.appendChild(s);
  }
  return Object.assign({ id: k, startArea: area }, all[k]);
})();
