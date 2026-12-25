# The road network as a small graph, so distances to spots are by road and not across the water. Used by build_spots_alaska.py (names)
# and written to <region>/net.js for the app ("Near me"). 
# Usage, for a radius region: python tools/net.py <roads.json.gz> <region folder> [main]   (also names its spots by the nearest town; main leaves small roads out)
import sys, json, gzip, math, heapq, collections
MPH = {'motorway': 62, 'trunk': 52, 'primary': 42, 'secondary': 38, 'tertiary': 30, 'unclassified': 27}   # everyday speeds, not limits
NO = ('private', 'no', 'military')
def km(a, b):
    x = (b[1] - a[1]) * math.cos(math.radians((a[0] + b[0]) / 2)); return 111.32 * math.hypot(x, b[0] - a[0])
def ways(f):                                           # both raw formats: [{t, g}] and Overpass elements
    R = json.load(gzip.open(f))
    return R if isinstance(R, list) else [{'t': e['tags'], 'g': [[p['lat'], p['lon']] for p in e['geometry']]} for e in R['elements'] if 'geometry' in e]
def mend(G):                                           # the map has small gaps: tie loose pieces of road to the big one across up to 5 km
    import numpy as np; from scipy.spatial import cKDTree
    left, parts = set(G), []
    while left:
        st = [left.pop()]; c = list(st)
        while st:
            for q in G[st.pop()]:
                if q in left: left.remove(q); st.append(q); c.append(q)
        parts.append(c)
    parts.sort(key=len, reverse=True); M = parts[0]; xy = lambda P: np.array([(a * 111.32, b * 111.32 * math.cos(math.radians(a))) for a, b in P])
    rest = [c for c in parts[1:] if len(c) > 5]
    for gap in (.3, .3, 1.5, 1.5, 5, 5):
        T, keep = cKDTree(xy(M)), []
        for c in rest:
            d, i = T.query(xy(c)); j = int(d.argmin())
            if d[j] < gap: p, q = c[j], M[i[j]]; e = (float(d[j]) * 1.2, float(d[j]) * 1.2 / 1.609344 / 30 * 60); G[p][q] = G[q][p] = e; keep += c
        rest = [c for c in rest if c[0] not in set(keep)]; M = M + keep
def graph(W, seed, skip=lambda w: False, step=1.5):
    G = collections.defaultdict(dict)                  # point -> {point: (km, minutes)}
    for w in W:
        h = w['t']['highway'].replace('_link', '')
        if h not in MPH or w['t'].get('access') in NO or skip(w): continue
        g = [tuple(round(v, 5) for v in p) for p in w['g']]
        for p, q in zip(g, g[1:]):
            if p == q: continue
            d = km(p, q); e = (d, d / 1.609344 / MPH[h] * 60)
            if q not in G[p] or e[1] < G[p][q][1]: G[p][q] = G[q][p] = e
    mend(G)
    s = min(G, key=lambda p: km(p, seed)); seen, st = {s}, [s]    # only what hangs together with the seed town
    while st:
        for q in G[st.pop()]:
            if q not in seen: seen.add(q); st.append(q)
    G = {p: dict(e) for p, e in G.items() if p in seen}
    for p in list(G):                                  # take out points in the middle of a road, but keep one every step km
        if len(G[p]) != 2: continue
        (a, x), (b, y) = G[p].items(); d = x[0] + y[0]
        if d > step or b in G[a]: continue
        G[a][b] = G[b][a] = (d, x[1] + y[1]); del G[a][p], G[b][p], G[p]
    return G
def reach(G, src):                                     # km by road from a point to everywhere, plus the way to the road
    s = min(G, key=lambda p: km(p, src)); D = {s: km(s, src) * 1.3}; H = [(D[s], s)]
    while H:
        d, p = heapq.heappop(H)
        if d > D[p]: continue
        for q, e in G[p].items():
            if d + e[0] < D.get(q, 1e9): D[q] = d + e[0]; heapq.heappush(H, (D[q], q))
    return D
def prune(G, keep):                                    # drop short dead ends that lead to no spot
    keep = {min(G, key=lambda p: km(p, s)) for s in keep}
    while True:
        L = [p for p in G if len(G[p]) == 1 and p not in keep and next(iter(G[p].values()))[0] < 1.6]
        if not L: return G
        for p in L:
            if p in G and len(G[p]) == 1: q = next(iter(G[p])); del G[q][p], G[p]
def write(G, f):
    N = sorted(G); ix = {p: i for i, p in enumerate(N)}; a, b = 0, 0; nd = []
    for p in N: x, y = round(p[0] * 1e4), round(p[1] * 1e4); nd += [x - a, y - b]; a, b = x, y
    ed = [v for p in N for q, e in G[p].items() if ix[q] > ix[p] for v in (ix[p], ix[q] - ix[p], round(e[0] * 100), round(e[1] * 100))]
    s = '// Road network for distances by road, tools/net.py. From OpenStreetMap ((c) OpenStreetMap contributors, ODbL).\nwindow.NET=' + json.dumps({'n': nd, 'e': ed}, separators=(',', ':')) + ';\n'
    open(f, 'w').write(s); print(f, len(N), 'points', len(ed) // 4, 'pieces', len(s), 'bytes')
def name(G, places, spots, unit):                      # "3 mi NE of Willow": the nearest known place by road. places: (name, lat, lon, weight), a bigger weight reaches farther
    import numpy as np
    R = [(n, reach(G, n[1:3])) for n in places]; P = list(G); N = np.array(P)
    for c in spots:
        la, lo = c['lat'], c['lon']; d = 111.32 * np.hypot(N[:, 0] - la, (N[:, 1] - lo) * math.cos(math.radians(la))); i = int(d.argmin())
        L = [(r[P[i]] + 1.3 * float(d[i]), n) for n, r in R if P[i] in r]
        if d[i] > 4 or not L: c['name'] = None; continue
        far, n = min(L, key=lambda q: q[0] / q[1][3]); b = math.degrees(math.atan2((lo - n[2]) * math.cos(math.radians(la)), la - n[1])); v = far / (1.609344 if unit == 'mi' else 1)
        c['name'] = '%d %s %s of %s' % (round(v), unit, ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][round(b / 45) % 8], n[0]) if v > .8 else 'Near ' + n[0]

if __name__ == '__main__':
    import re
    d = sys.argv[2]; f = d + '/places.js'; s = open(f).read()
    part = lambda k: json.loads(re.search(r'window\.%s = (\[.*?\]);' % k, s, re.S).group(1))
    T, S = part('TOWNS'), part('SPOTS')
    G = graph(ways(sys.argv[1]), T[0][1:3], lambda w: 'main' in sys.argv and w['t']['highway'] in ('tertiary', 'unclassified'), step=2.5)
    out = []
    for c in S:
        if 'kind' not in c:                            # first time: split the old long name into kind and road
            kind = c['note'].split(' off ')[0]; own = c['name'].split(', near ')[0]
            c['kind'] = {'Parking lot': 'Lot', 'Recreation site': 'Lot'}.get(kind, kind)
            own = re.sub(r'^(Rest area|Viewpoint|Picnic area) on ', '', own); own = re.sub(r' (Rest Area|Rest Centre|Boat Launch|Provincial Park|Recreation Site)\b', '', own, flags=re.I)
            c['road'] = own
        c.pop('note', None); out.append(c)
    name(G, [(t[0], t[1], t[2], 1.6 if i == 0 else 1) for i, t in enumerate(T)], out, 'km')
    for c in out: print(c['name'], '|', c['kind'], '|', c['road'], '|', c['dark'])
    out = [{k: c[k] for k in ('id', 'name', 'kind', 'road', 'lat', 'lon', 'dark', 'view', 'hz')} for c in out if c['name'] and c['dark'] >= .45]   # the rest are inside towns
    a = s.index('window.SPOTS'); b = s.index('\n];', a) + 3
    open(f, 'w').write(s[:a] + 'window.SPOTS = [\n  ' + ',\n  '.join(json.dumps(c, ensure_ascii=False) for c in out) + '\n];' + s[b:])
    write(prune(G, [(c['lat'], c['lon']) for c in out]), d + '/net.js')
