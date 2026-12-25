// The Alerts tab: pick a place and what sets the alert off, then it shows the ntfy topic to subscribe to.
// The picks and topic names come from rate.js (window.Alerts); the alerts are sent by tools/alerts.js.
{
const A = window.Alerts, RS = window.REGIONS, KEY = 'aurora.alert.v1', $ = id => document.getElementById(id);
const PL = A.places(RS), esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const android = /Android/i.test(navigator.userAgent), ios = /iPhone|iPad|iPod/i.test(navigator.userAgent) || /Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1;
let P = { rating: 'good', kp: 0 }, picked = false;
try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && PL.some(p => p.id === s.place) && (s.rating === '' || A.RATINGS[s.rating]) && (!s.kp || A.KPS.includes(s.kp))) { P = s; picked = true; } } catch (e) {}
function here() {                           // until they pick one: the area on the map
  let a = null; if (window.REGION.areas) try { a = localStorage.getItem('aurora.area.v1'); } catch (e) {}
  return (PL.find(p => p.region === window.REGION.id && p.id === a) || PL.find(p => p.region === window.REGION.id)).id;
}
const btn = (k, v, label, on) => `<button data-al-${k}="${v}" class="${on ? 'on' : ''}" aria-pressed="${on}">${esc(label)}</button>`;
const cap = s => s[0].toUpperCase() + s.slice(1);
function when(p) {                          // 4 PM in Alaska, on the clock of that place
  const f = (tz, o) => new Intl.DateTimeFormat('en-US', { timeZone: tz, ...o }); let t = Math.floor(Date.now() / 36e5) * 36e5;
  while (f('America/Anchorage', { hour: 'numeric', hourCycle: 'h23' }).format(t) !== '16') t += 36e5;
  return f(RS[p.region].tz, { hour: 'numeric' }).format(t).replace(/\s/g, ' ');
}
function render() {
  if (!picked) P.place = here();
  const p = PL.find(x => x.id === P.place), { rating, kp } = P, any = rating || kp;
  $('al-place').innerHTML = PL.map(x => btn('place', x.id, x.town, x.id === P.place)).join('');
  $('al-rating').innerHTML = btn('rating', '', 'Off', !rating) + Object.keys(A.RATINGS).map(r => btn('rating', r, cap(r), r === rating)).join('');
  $('al-kp').innerHTML = btn('kp', 0, 'Off', !kp) + A.KPS.map(k => btn('kp', k, k < 9 ? k + '+' : '9', k === kp)).join('');
  const rate = rating === 'good' ? 'rates Good or better' : 'rates Exceptional', lev = kp < 9 ? `Kp ${kp} or more` : 'Kp 9';
  $('al-say').textContent = !any ? 'Pick a rating, a Kp level, or both.'
    : rating && kp ? `Goes off when tonight ${rate} and has ${lev} in the same hour.`
    : rating ? `Goes off when tonight ${rate} near ${p.town}.` : `Goes off when tonight has ${lev}, even under cloud. The alert says so.`;
  $('al-eg').textContent = !any ? '' : `Around ${when(p)}, at most one a night. It reads like: “` + A.text({ word: cap(rating || 'good'), i: 3, kp: kp || 5, cloud: 80 }, P, 0) + '”';
  $('al-how').hidden = !any; if (!any) return;
  const t = A.topic(p.id, rating, kp);
  $('al-topic').textContent = t; $('al-copy').textContent = 'Copy';
  $('al-open').hidden = ios; $('al-open').href = android ? `ntfy://ntfy.sh/${t}?display=${encodeURIComponent('Aurora ' + p.town)}` : `https://ntfy.sh/${t}`;
  $('al-open').textContent = android ? 'Open in ntfy' : 'Open in browser';
  $('al-step').textContent = android ? 'Tap Open in ntfy. That subscribes you.' : ios ? 'Copy this name. In ntfy tap +, paste it, and subscribe.' : 'On an iPhone, tap + in ntfy and paste this name. On Android, open this page there.';
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-al-place],[data-al-rating],[data-al-kp],#al-copy,[data-tab="alerts"]'); if (!b) return;
  if (b.id === 'al-copy') {
    const done = () => { $('al-copy').textContent = 'Copied'; }, sel = () => { const r = document.createRange(); r.selectNodeContents($('al-topic')); const s = getSelection(); s.removeAllRanges(); s.addRange(r); };
    if (navigator.clipboard) navigator.clipboard.writeText($('al-topic').textContent).then(done, sel); else sel();
    return;
  }
  if (!b.dataset.tab) {
    const d = b.dataset; if ('alPlace' in d) P.place = d.alPlace; if ('alRating' in d) P.rating = d.alRating; if ('alKp' in d) P.kp = +d.alKp;
    picked = true; try { localStorage.setItem(KEY, JSON.stringify(P)); } catch (e) {}
  }
  render();
});
render();
}
