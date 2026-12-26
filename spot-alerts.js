// Alerts for saved spots. Shared by the app (saved.js) and the sender (tools/alerts.js), so both work out the same thing. No page access.
// ntfy allows 250 messages a day and nobody can see who listens, so 250 spots can't each have their own alert. Instead the spots
// are in small fixed groups (data/groups.js). A group's alert goes off when at least one of its spots reaches the rating, and names which.
window.SpotAlerts = (() => {
  const A = window.Alerts, GR = window.GROUPS || {};
  const km = (a, b) => 111.32 * Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos((a.lat + b.lat) * Math.PI / 360));
  const groups = region => (GR[region] || []).map(([id, name, lat, lon]) => ({ id, name, lat, lon }));
  const groupOf = (region, s) => groups(region).reduce((a, g) => !a || km(s, g) < km(s, a) ? g : a, null);
  const topic = (id, rating, prefix = A.PREFIX) => [prefix, 'near', id, rating].join('-');
  // a spot's best hour among these: rating first, then score. Hours with the sun less than 9.6 degrees down don't count, as in Alerts.hours
  function best(R, s, slots) {
    let b = null;
    for (const { t } of slots) {
      if ((-window.Moon.sunAltitude(new Date(t), s.lat, s.lon) - 6) / 6 < 0.6) continue;
      const p = R.pointAt(t, s.lat, s.lon, s), i = R.outlook(p).i;
      if (!b || i > b.i || i === b.i && p.score > b.p.score) b = { t, p, i };
    }
    return b;
  }
  // list: [{name, i}] of every spot in the group, best first. '' when none reaches the rating
  function text(list, rating) {
    const names = L => L.map(x => x.name).join(', '), E = list.filter(x => x.i >= 4), O = rating === 'good' ? list.filter(x => x.i === 3) : [], yes = [...E, ...O];
    if (!yes.length) return '';
    if (E.length && O.length) return `Exceptional tonight: ${names(E)}. Good: ${names(O)}.`;
    const w = (E.length ? 'Exceptional' : 'Good') + ' tonight', no = list.filter(x => !yes.includes(x));
    return list.length > 1 && !no.length ? `${w} at all ${list.length} spots.` : yes.length > 3 && no.length <= 2 ? `${w}, except ${names(no)}.` : `${w}: ${names(yes)}.`;
  }
  // tonight's alerts for one region: [{id, name, alerts: [{rating, message, top}]}], top is the best spot with its hour
  function plan(R, region, spots, slots) {
    const L = groups(region).map(g => ({ g, all: [] })), at = Object.fromEntries(L.map(x => [x.g.id, x]));
    for (const s of spots) { const b = best(R, s, slots); at[groupOf(region, s).id].all.push({ name: s.name, s, i: b ? b.i : 0, t: b && b.t, score: b ? b.p.score : 0 }); }
    return L.map(({ g, all }) => {
      for (const x of all) if (x.s.road && all.some(y => y !== x && y.s.name === x.s.name)) x.name = `${x.s.name} (${x.s.road})`;   // two spots with one name
      all.sort((a, b) => b.i - a.i || b.score - a.score);
      return { ...g, alerts: Object.keys(A.RATINGS).map(rating => ({ rating, message: text(all, rating), top: all[0] })).filter(a => a.message) };
    });
  }
  return { km, groups, groupOf, topic, best, text, plan };
})();
