// Writes files.json into the staged site: every published file with its fingerprint, for sw.js (works without signal).
//   node tools/offline_list.js _site
// data/ecmwf.json is left out: only the backup in nws.js reads it, and that needs signal anyway.
// Nothing to maintain: whatever is in the site is on the list. A phone keeps the shared files and the regions it has opened.
// A file is a region's when it sits in that region's folder. Alaska's folder is data/ itself, so there a file is Alaska's when
// another region has one by the same name (terrain, light, places...), and shared otherwise.
const fs = require('fs'), path = require('path'), crypto = require('crypto'), vm = require('vm');
const site = process.argv[2] || '_site', box = {}; box.window = box;
vm.runInNewContext(fs.readFileSync(path.join(site, 'data/regions.js'), 'utf8'), box);
const R = Object.entries(box.REGIONS).map(([id, r]) => ({ id, dir: r.dir })).sort((a, b) => b.dir.length - a.dir.length);
const all = (d = '') => fs.readdirSync(path.join(site, d), { withFileTypes: true }).flatMap(x => x.isDirectory() ? all(d + x.name + '/') : [d + x.name]).filter(f => !['files.json', 'sw.js', 'data/ecmwf.json'].includes(f) && !f.split('/').pop().startsWith('.')).sort();
const list = all(), stem = (f, dir) => f.slice(dir.length).replace(/\.[^.]*$/, '');
const inside = new Map(R.map(r => [r.id, list.filter(f => f.startsWith(r.dir) && !R.some(o => o !== r && o.dir.length > r.dir.length && f.startsWith(o.dir)))]));
const nested = r => R.some(o => o !== r && o.dir.startsWith(r.dir));
const owner = f => { const r = R.find(r => f.startsWith(r.dir)); if (!r) return; if (!nested(r)) return r.id; return R.some(o => o !== r && inside.get(o.id).some(g => stem(g, o.dir) === stem(f, r.dir))) ? r.id : undefined; };
const files = {}, sum = { shared: 0 };
for (const f of list) {
  const b = fs.readFileSync(path.join(site, f)), o = owner(f), h = crypto.createHash('sha256').update(b).digest('hex').slice(0, 32);
  files[f] = o ? [h, b.length, o] : [h, b.length]; sum[o || 'shared'] = (sum[o || 'shared'] || 0) + b.length;
}
const v = (fs.readFileSync(path.join(site, 'index.html'), 'utf8').match(/boot\.js\?v=([^"]*)/) || [])[1] || '';
const build = crypto.createHash('sha256').update(JSON.stringify(files)).digest('hex').slice(0, 12);
fs.writeFileSync(path.join(site, 'files.json'), JSON.stringify({ v, build, regions: R.map(r => r.id), files }));
console.log(list.length + ' files, kept on a phone: ' + R.map(r => r.id + ' ' + ((sum.shared + (sum[r.id] || 0)) / 1e6).toFixed(2) + ' MB').join(', ') + ' (shared part ' + (sum.shared / 1e6).toFixed(2) + ' MB)');
