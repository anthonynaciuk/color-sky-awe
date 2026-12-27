import { chromium, webkit, devices } from 'playwright';
const L = 'https://anthonynaciuk.github.io/color-sky-awe/', W = process.env.BR === 'webkit', b = W ? await webkit.launch() : await chromium.launch({ channel: 'chrome' });
const phone = async (o = {}) => { const c = await b.newContext({ ...devices[W ? 'iPhone 15' : 'Pixel 7'], ...o }); await c.addInitScript("try{localStorage.setItem('aurora.tour.v1','1')}catch(e){}"); const g = await c.newPage(); g.errs = []; g.on('pageerror', e => g.errs.push(e.message)); return [c, g]; };
const wait = ms => new Promise(r => setTimeout(r, ms)), one = s => (s || '').replace(/\s+/g, ' ').trim(), T = {};
const up = (g, u) => g.goto(u).then(() => g.waitForFunction(() => document.querySelector('[data-spot]') || document.getElementById('plan')?.innerText, null, { timeout: 25000 }));
const test = async (n, f) => { try { console.log(`OK ${n}:`, JSON.stringify(await f())); } catch (e) { console.log(`FAIL ${n}:`, e.message.slice(0, 400)); } };
const txt = (g, s) => g.evaluate(s => document.querySelector(s)?.innerText, s).then(one);
let plan;
await Promise.all([
  (async () => { const [c, g] = await phone();
    await test('files.json', async () => { const r = await (await c.request.get(L + 'files.json')).json(); return { n: Object.keys(r.files).length, off: r.off, ecmwfListed: 'data/ecmwf.json' in r.files, regions: r.regions }; });
    await test('open + dark road card', async () => { await up(g, L + '?region=alaska&area=anchorage'); await wait(5000); await g.click('nav [data-tab=spots]'); await wait(500); const card = await txt(g, '#spotlist [data-spot]'); await g.click('#spotlist [data-spot]'); await wait(1200); return { card, sheet: (await txt(g, '#sheetbody')).slice(0, 420), errs: g.errs }; });
    await test('share', async () => { await g.evaluate(() => { window.__s = []; navigator.share = async d => { window.__s.push(d); }; }); await g.click('[data-share]'); await wait(800); const s = (await g.evaluate(() => window.__s))[0]; plan = s.url; return s; });
    await test('save', async () => { await g.click('[data-save]'); await wait(400); const st = await txt(g, '[data-save]'); await g.click('#sheetclose'); await g.click('[data-order=saved]'); await wait(500); return { button: st, list: (await txt(g, '#spotlist')).slice(0, 160) }; });
    await test('no signal, second visit', async () => { await g.reload(); await wait(6000); const copy = await g.evaluate(async () => { const x = await caches.open('aurora-files-v1'); return (await x.keys()).length; }); await c.setOffline(true); await g.goto('about:blank'); await up(g, L + '?region=alaska&area=anchorage'); await wait(2000); const map = await txt(g, '#outlook'), strip = await txt(g, '#offage'), fresh = await txt(g, '#fresh'); await g.click('nav [data-tab=spots]'); await wait(400); await g.click('[data-order=saved]'); await wait(400); const saved = (await txt(g, '#spotlist')).slice(0, 120); return { filesKept: copy, map, strip, fresh, saved, errs: g.errs }; });
    await test('no signal, plan link', async () => { await g.goto('about:blank'); await g.goto(plan); await wait(4000); return (await g.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ').slice(0, 300); });
    await test('signal back', async () => { await c.setOffline(false); await up(g, L); await wait(2500); return { strip: await txt(g, '#offage'), fresh: await txt(g, '#fresh') }; });
  })(),
  (async () => { const [c, g] = await phone({ geolocation: { latitude: 61.32, longitude: -149.57 }, permissions: ['geolocation'] });
    await test('Near me (made-up place in Eagle River)', async () => { await up(g, L + '?region=alaska'); await wait(2500); await g.click('nav [data-tab=spots]'); await g.click('[data-order=near]'); await wait(3500); return { list: (await txt(g, '#spotlist')).slice(0, 330), sub: await txt(g, '#spotsub'), errs: g.errs }; }); })(),
  ...['revelstoke', 'edmonton'].map(async r => { const [c, g] = await phone();
    await test(r, async () => { await up(g, L + '?region=' + r); await wait(3000); const o = await txt(g, '#outlook p'), p = await txt(g, '#problem'), f = await txt(g, '#fresh'); await g.click('nav [data-tab=spots]'); await wait(500); return { o, p, f, card: await txt(g, '#spotlist [data-spot]'), errs: g.errs }; }); }),
  (async () => { const [c, g] = await phone(); await test('alerts tab', async () => { await up(g, L + '?region=alaska&area=anchorage#alerts'); await wait(2500); return { topic: await txt(g, '#al-topic'), say: await txt(g, '#al-say'), errs: g.errs }; }); })(),
]);
for (let i = 0; i < 1; i++) { const [c, g] = await phone(); await test('plan link opened by a friend', async () => { await g.goto(plan); await wait(6000); return { page: (await g.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ').slice(0, 600), errs: g.errs }; }); }
await b.close(); process.exit(0);
