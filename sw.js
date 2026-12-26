// Works without signal: keeps one whole copy of the app and its last forecast on the phone ("the copy") and serves it when
// the site can't be reached. offline.js is the page's side of it. tools/offline_list.js writes files.json, the list of every
// published file with its fingerprint, each time the site is published, so nothing here has to be kept up to date by hand.
//
// How opening the app goes:
// - With signal, files.json is asked for first, never from a cache. Files whose fingerprint is already on the phone come from
//   the phone, all others from the site. So new code and new data show on the next open, and only what changed is downloaded.
// - No answer in 4 seconds, or the new files are not in after 9: the copy opens instead, and the rest goes on loading behind it.
// - The copy is only ever replaced as a whole, so cloud pictures and their times can't come from two different forecasts.
// Off switch, should this ever misbehave: publish files.json as {"off":true}. Every phone then drops its copy on the next open.
const BOX = 'aurora-files-v1', ROOT = new URL('./', self.location).href, WAIT = 4000, LOAD = 9000;
const file = f => ROOT + '_kept/' + f[0], PACK = ROOT + '_kept/list';
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml', woff2: 'font/woff2', txt: 'text/plain; charset=utf-8' };
const open = new Map();                     // page -> {list, until}: the list its files come from, so one page never mixes two versions
const coming = new Map();                   // fingerprint -> download under way
let copy, copyOnly = 0, busy = null;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

const within = (p, ms) => new Promise((ok, no) => { const t = setTimeout(() => no(new Error('slow')), ms); p.then(v => { clearTimeout(t); ok(v); }, x => { clearTimeout(t); no(x); }); });
const abortAfter = ms => { const a = new AbortController(); setTimeout(() => a.abort(), ms); return a.signal; };
async function download(u, cache) {         // slow is fine, but 20 seconds without a single byte counts as cut off
  const a = new AbortController(); let t; const alive = () => { clearTimeout(t); t = setTimeout(() => a.abort(), 20e3); };
  try {
    alive(); const r = await fetch(u, { cache, signal: a.signal }); if (!r.ok) throw new Error(r.status);
    const bits = [], rd = r.body.getReader(); for (;;) { alive(); const { done, value } = await rd.read(); if (done) break; bits.push(value); }
    return [await new Blob(bits).arrayBuffer(), r.headers.get('Content-Type')];
  } finally { clearTimeout(t); }
}
async function readCopy() {                 // {v, build, files, regions, last} or null
  if (copy === undefined) { const r = await (await caches.open(BOX)).match(PACK); copy = r ? await r.json() : null; }
  return copy;
}
async function readList(ms) {               // what is on the site now. null: this site has no list. Throws without signal (or behind a Wi-Fi login page)
  const r = await fetch(ROOT + 'files.json?' + Date.now(), { cache: 'no-store', signal: abortAfter(ms) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(r.status);
  const l = await r.json(); if (l.off) { await quit(); return null; }
  return l;
}
async function quit() {
  copy = null; for (const k of await caches.keys()) if (k.startsWith('aurora-')) await caches.delete(k);
  self.registration.unregister();
}
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
// One file of a list: from the phone when it has exactly that content, else from the site (and then kept).
async function get(path, f, hint) {
  const box = await caches.open(BOX), kept = await box.match(file(f)); if (kept) return kept;
  if (!coming.has(f[0])) coming.set(f[0], (async () => {
    const tries = [[ROOT + path + '?h=' + f[0].slice(0, 12), 'default'], [ROOT + path + '?h=' + f[0].slice(0, 12), 'reload']];
    if (hint) tries.unshift([hint, 'force-cache']);     // first visit: the page has just loaded it
    let buf, same = false, headers;
    for (const [u, cache] of tries) {
      const [b, type] = await download(u, cache); buf = b; headers = { 'Content-Type': TYPES[path.split('.').pop()] || type || 'application/octet-stream' };
      if (same = hex(await crypto.subtle.digest('SHA-256', buf)).startsWith(f[0])) break;
    }
    if (same) { try { await box.put(file(f), new Response(buf, { headers })); } catch (e) { return { buf, headers, full: true }; } }
    return { buf, headers, other: !same };              // other: the site changed in between. Fine to show, not to keep
  })().finally(() => coming.delete(f[0])));
  const d = await coming.get(f[0]), r = new Response(d.buf.slice(0), { headers: d.headers });
  r.bad = d.full ? 'space' : d.other ? 'changed' : ''; return r;
}

// ---------- opening the app ----------
async function page(e) {
  const c = await readCopy().catch(() => null); if (!c) return fetch(e.request);      // first visit: nothing kept yet
  const from = async (list, saved) => {
    const html = await (await get('index.html', list.files['index.html'])).text();
    for (const k of open.keys()) { if (open.size < 12) break; open.delete(k); }
    const region = new URL(e.request.url).searchParams.get('region') || c.last;
    open.set(e.resultingClientId, { list, until: list === c || !c.regions.includes(region) ? Infinity : Date.now() + LOAD });
    return new Response(html.replace('<html ', `<html data-build="${list.build}"${saved ? ' data-saved="1"' : ''} `), { headers: { 'Content-Type': TYPES.html } });
  };
  let now; if (Date.now() >= copyOnly) try { now = await within(readList(20e3), WAIT); } catch (x) {}
  if (now === null) return fetch(e.request);
  if (now && now.build !== c.build) try { return await within(from(now), WAIT); } catch (x) { now = undefined; }
  return from(c, !now).catch(() => fetch(e.request));
}
async function part(e, path, v) {
  const o = open.get(e.clientId), c = await readCopy().catch(() => null), list = o ? o.list : c && v === c.v ? c : null, f = list && list.files[path];
  if (!f) return fetch(e.request).catch(x => { if (c && c.files[path]) return get(path, c.files[path]); throw x; });
  if (!o || o.until === Infinity) return within(get(path, f), 60e3).catch(() => fetch(e.request));
  try { return await within(get(path, f), Math.max(500, o.until - Date.now())); }
  catch (x) {                               // too slow or cut off halfway: open the copy instead
    copyOnly = Date.now() + 10e3;
    if (e.request.destination === 'script') return new Response('location.reload();', { headers: { 'Content-Type': TYPES.js } });
    const w = await self.clients.get(e.clientId); if (w) w.postMessage({ type: 'reload' });
    return Response.error();
  }
}
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET' || !r.url.startsWith(ROOT) || r.cache === 'no-store') return;
  const u = new URL(r.url), path = u.href.slice(ROOT.length).split(/[?#]/)[0];
  if (r.mode === 'navigate') { if (path === '' || path === 'index.html') e.respondWith(page(e)); return; }
  if (path !== 'files.json' && path !== 'sw.js') e.respondWith(part(e, path, u.searchParams.get('v')));
});

// ---------- keeping the copy up to date ----------
async function update(list, region, urls) {
  const c = await readCopy(), regions = [...new Set([...(c ? c.regions : []), region])].filter(r => list.regions.includes(r));
  const need = Object.entries(list.files).filter(([, f]) => !f[2] || regions.includes(f[2])), done = { signal: true, saved: true, build: list.build, regions, bytes: need.reduce((a, [, f]) => a + f[1], 0) };
  const box = await caches.open(BOX), hint = {}; for (const u of urls || []) if (u.startsWith(ROOT)) hint[u.slice(ROOT.length).split('?')[0]] = u;
  let i = 0, bad = '';
  const work = async () => { while (i < need.length && !bad) { const [p, f] = need[i++]; if (!await box.match(file(f))) bad ||= (await get(p, f, hint[p])).bad; } };
  try { await Promise.all([work(), work(), work()]); } catch (e) { return { signal: false }; }
  if (bad) return { signal: true, saved: false, why: bad };
  const next = { ...list, regions, last: region };
  try { await box.put(PACK, new Response(JSON.stringify(next), { headers: { 'Content-Type': TYPES.json } })); } catch (e) { return { signal: true, saved: false, why: 'space' }; }
  copy = next;
  const keep = new Set([PACK, ...need.map(([, f]) => file(f))]); for (const o of open.values()) if (o.until !== Infinity && Date.now() < o.until + 60e3) for (const f of Object.values(o.list.files)) keep.add(file(f));
  for (const k of await box.keys()) if (!keep.has(k.url)) await box.delete(k);
  return done;
}
self.addEventListener('message', e => {
  const m = e.data || {}; if (m.type !== 'update') return;
  e.waitUntil((async () => {
    let list, r; try { list = await readList(20e3); } catch (x) { r = { signal: false }; }      // before waiting in line, so one lost request holds up nobody
    if (list === null) r = { signal: true };
    if (!r) { while (busy) await busy; busy = update(list, m.region, m.urls).catch(() => ({ signal: true, saved: false })); r = await busy; busy = null; }
    for (const w of await self.clients.matchAll()) w.postMessage({ type: 'update', ...r });
  })());
});
