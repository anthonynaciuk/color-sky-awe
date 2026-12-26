// Puts the dark spots into small groups for the spot alerts and writes data/groups.js.  node tools/build_groups.js
// One group = one alert channel per rating, so a night stays inside ntfy's 250 messages (see README, Spot alerts).
// Groups that exist STAY: their id is part of a channel name people listen to. Spots go to the nearest group, so new or moved
// spots need no new groups. Run it again only after spots appeared far (over 45 km) from every group; it then only adds.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), root = path.join(__dirname, '..'), OUT = path.join(root, 'data/groups.js');
const SPAN = 60, MAX = 7, FAR = 45;                              // km across, spots in a new group, km from the nearest group that counts as far
const run = (box, f) => fs.existsSync(f) && vm.runInContext(fs.readFileSync(f, 'utf8'), box);
const box = {}; box.window = box; vm.createContext(box); run(box, path.join(root, 'data/regions.js')); run(box, OUT);
const km = (a, b) => 111.32 * Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos((a.lat + b.lat) * Math.PI / 360));
const most = L => { const n = {}; for (const x of L) n[x] = (n[x] || 0) + 1; return Object.keys(n).sort((a, b) => n[b] - n[a]); };
const slug = s => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const all = {}, have = box.GROUPS || {};
for (const id in box.REGIONS) {
  run(box, path.join(root, box.REGIONS[id].dir, 'places.js'));
  const G = all[id] = (have[id] || []).map(g => [...g]), used = new Set(Object.values(all).flat().map(g => g[0]));
  let C = box.SPOTS.filter(s => !G.some(g => km(s, { lat: g[2], lon: g[3] }) <= FAR)).map(s => [s]);
  for (;;) {                                                     // join the closest two until none fit together
    let b = null;
    for (let i = 1; i < C.length; i++) for (let j = 0; j < i; j++) if (C[i].length + C[j].length <= MAX) {
      let m = 0; for (const x of C[i]) for (const y of C[j]) m = Math.max(m, km(x, y));
      if (m <= SPAN && (!b || m < b[0])) b = [m, i, j];
    }
    if (!b) break; C[b[2]].push(...C[b[1]]); C.splice(b[1], 1);
  }
  for (const c of C) {
    const mid = c.reduce((a, b) => { const f = x => Math.max(...c.map(y => km(x, y))); return f(b) < f(a) ? b : a; });
    const town = most(c.map(s => (s.name.match(/ of (.+)$/) || [, s.name])[1]))[0], roads = most(c.map(s => s.road).filter(Boolean));
    let name = town, k = slug(name);
    if (used.has(k)) { name = `${town}, ${mid.road || roads[0]}`; k = slug(name); }
    for (let n = 2, base = k; used.has(k); n++) k = base + '-' + n;
    used.add(k); G.push([k, name, +mid.lat.toFixed(4), +mid.lon.toFixed(4)]);
  }
  console.log(id, box.SPOTS.length, 'spots,', G.length, 'groups');
}
fs.writeFileSync(OUT, '// Spot alert groups: [id, name, lat, lon]. tools/build_groups.js. Never change or remove an id: people listen to channels named after it.\nwindow.GROUPS = {\n'
  + Object.entries(all).map(([r, L]) => `  ${JSON.stringify(r)}: [\n${L.map(g => '    ' + JSON.stringify(g)).join(',\n')}\n  ]`).join(',\n') + '\n};\n');
