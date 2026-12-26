// Near me: the person's place on the map, and how far each spot is by road. Everything happens on the device: the position is
// never sent, saved or put in a link. The road network (data/<region>/net.js, tools/net.py) loads only when it is needed.
// ?here=61.32,-149.57 pretends to be somewhere, for testing.
window.Near = (() => {
  let net = null, loading = null;
  const km = (a, b, c, d) => { const x = (d - b) * Math.cos((a + c) * Math.PI / 360); return 111.32 * Math.hypot(c - a, x); };
  function load() {
    return loading ||= new Promise(ok => {
      const s = document.createElement('script'); s.src = window.REGION.dir + 'net.js' + (window.APPV || '');
      s.onerror = () => { loading = null; ok(null); };
      s.onload = () => {
        const { n, e } = window.NET, N = n.length / 2, la = new Float64Array(N), lo = new Float64Array(N), adj = Array.from({ length: N }, () => []);
        for (let i = 0, a = 0, b = 0; i < N; i++) { a += n[2 * i]; b += n[2 * i + 1]; la[i] = a / 1e4; lo[i] = b / 1e4; }
        for (let i = 0; i < e.length; i += 4) { const p = e[i], q = p + e[i + 1], d = e[i + 2] / 100, t = e[i + 3] / 100; adj[p].push([q, d, t]); adj[q].push([p, d, t]); }
        window.NET = null; ok(net = { N, la, lo, adj });
      };
      document.body.appendChild(s);
    });
  }
  function snap(lat, lon) { let b = 1e9, j = 0; for (let i = 0; i < net.N; i++) { const d = km(lat, lon, net.la[i], net.lo[i]); if (d < b) { b = d; j = i; } } return [j, b]; }
  // quickest way from a place to every spot: Map(spot id -> {km, min}). Off the network the leg to the road counts at 1.3 times the
  // straight line and 25 mph. Spots that can't be reached by road, or a place far from any road, get {km, min: null}: the straight line.
  async function from(lat, lon, spots) {
    await load(); const out = new Map(), straight = s => ({ km: km(lat, lon, s.lat, s.lon), min: null });
    const [i0, d0] = net ? snap(lat, lon) : [0, 99];
    if (d0 > 12) { for (const s of spots) out.set(s.id, straight(s)); return out; }
    const leg = d => [1.3 * d, 1.3 * d / 40 * 60], T = new Float64Array(net.N).fill(Infinity), D = new Float64Array(net.N), prev = new Int32Array(net.N).fill(-1), heap = [], [k0, t0] = leg(d0);
    const push = (t, i) => { let c = heap.length; heap.push([t, i]); while (c) { const p = (c - 1) >> 1; if (heap[p][0] <= t) break; heap[c] = heap[p]; c = p; } heap[c] = [t, i]; };
    const pop = () => { const top = heap[0], x = heap.pop(), n = heap.length; if (n) { let c = 0; for (;;) { let k = 2 * c + 1; if (k >= n) break; if (k + 1 < n && heap[k + 1][0] < heap[k][0]) k++; if (heap[k][0] >= x[0]) break; heap[c] = heap[k]; c = k; } heap[c] = x; } return top; };
    T[i0] = t0; D[i0] = k0; push(t0, i0);
    while (heap.length) { const [t, i] = pop(); if (t > T[i]) continue; for (const [q, d, m] of net.adj[i]) if (t + m < T[q]) { T[q] = t + m; D[q] = D[i] + d; prev[q] = i; push(T[q], q); } }
    for (const s of spots) {
      const [j, d] = snap(s.lat, s.lon), [k, t] = leg(d), air = km(lat, lon, s.lat, s.lon);
      out.set(s.id, T[j] === Infinity || d > 5 ? straight(s) : air < 1 ? { km: air, min: 1 } : { km: Math.max(air, D[j] + k), min: T[j] + t });
    }
    out.path = s => { let [j] = snap(s.lat, s.lon); if (T[j] === Infinity) return null; const P = []; for (; j >= 0; j = prev[j]) P.push([net.la[j], net.lo[j]]); return P.reverse(); };   // the way there, for the plan's map
    return out;
  }
  function locate() {                       // resolves to [lat, lon], rejects with a short text to show
    const q = (new URLSearchParams(location.search).get('here') || '').split(',').map(Number);
    if (q.length === 2 && q.every(isFinite)) return Promise.resolve(q);
    return new Promise((ok, no) => {
      if (!navigator.geolocation) return no("This browser can't share a location.");
      navigator.geolocation.getCurrentPosition(p => ok([p.coords.latitude, p.coords.longitude]),
        e => no(e.code === 1 ? 'Location is blocked. Allow it for this site in your browser.' : "Couldn't get your location. Try again."), window.Offline && !Offline.signal() ? { maximumAge: 3e5, timeout: 6e4, enableHighAccuracy: true } : { maximumAge: 3e5, timeout: 15e3 });
    });
  }
  return { from, locate, km };
})();
