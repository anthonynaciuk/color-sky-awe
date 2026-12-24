# Works out viewing spots, roads and towns for the regions in data/regions.js. Writes data/<region>/places.js.
# Spots are public places on OpenStreetMap (lots, rest areas, boat launches, viewpoints, picnic sites) close to a main
# paved road, rated by darkness (NASA lights, half from the whole sky, half from the glow to the north) and by how
# much of the northern sky hills (AWS Terrain Tiles) and trees (ESA WorldCover, taken as 18 m tall) hide.
# Needs: numpy, scipy, pillow, rasterio. Usage: python tools/build_places.py <site folder> <folder with OSM json.gz + *_glow.npy> <work folder>
import sys, os, re, json, gzip, math, concurrent.futures as cf
import numpy as np
import rasterio
from scipy.ndimage import map_coordinates
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from region_common import *
from build_terrain import dem
root, raw, work = sys.argv[1:4]
os.environ.update(AWS_NO_SIGN_REQUEST='YES', GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', GDAL_HTTP_MULTIRANGE='YES', VSI_CACHE='TRUE')
TREE = 18.0; AZ = np.radians(np.arange(-45, 46, 7.5))
SKY = lambda g: np.clip((np.log10(np.maximum(g, 1e-7)) - math.log10(0.012)) / (math.log10(0.5) - math.log10(0.012)), 0, 1)
KIND = [('highway', 'rest_area', 'Rest area'), ('leisure', 'slipway', 'Boat launch'), ('tourism', 'viewpoint', 'Viewpoint'), ('highway', 'trailhead', 'Trailhead'),
        ('tourism', 'picnic_site', 'Picnic area'), ('natural', 'beach', 'Beach'), ('leisure', 'beach_resort', 'Beach'), ('amenity', 'parking', 'Parking lot')]
SKIP = re.compile(r'\bCamp\b|Farm|Petro|Golf|Resort|Athletic|Generating|Brake Check|Chain|Church|School|Hospital|Bostock|Cemetery', re.I)   # private, lit, trucks only or winter permit parking
NEARTOWN = {'city': 3, 'town': 2.5, 'village': 0.8, 'hamlet': 0.4}   # km: street lights, and usually someone's street
SPACING = {'revelstoke': 2.5, 'edmonton': 5}

def treeview(la, lo):                                # north horizon from trees, best standing place within 70 m
    T = (int(math.floor(la / 3) * 3), int(math.floor(lo / 3) * 3)); c = math.cos(math.radians(la)); N, M = 90, 80
    u = '/vsicurl/https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N%02dW%03d_Map.tif' % (T[0], -T[1])
    dy, dx = 10 / 111320.0, 10 / 111320.0 / c        # 10 m steps
    with rasterio.open(u) as s:
        w = rasterio.windows.from_bounds(lo - M * dx, la - 10 * dy, lo + M * dx, la + N * dy, s.transform)
        a = s.read(1, window=w, out_shape=(N + 10, 2 * M), boundless=True, fill_value=0)
    a = a[::-1]                                       # row 10 = the place itself, going north
    best = (90.0, None)
    d = np.arange(1, 75)
    for j in range(3, 18):
        for i in range(M - 7, M + 8):
            if (j - 10) ** 2 + (i - M) ** 2 > 49 or a[j, i] in (10, 80): continue
            J = np.clip(np.round(j + np.outer(np.cos(AZ), d)).astype(int), 0, N + 9); I = np.clip(np.round(i + np.outer(np.sin(AZ), d)).astype(int), 0, 2 * M - 1)
            ang = np.where(a[J, I] == 10, np.degrees(np.arctan2(TREE, d * 10.0)), 0).max(1)
            if ang.mean() < best[0]: best = (ang.mean(), ang)
    return best[1] if best[1] is not None else np.full(len(AZ), 60.0)

for k, r in load(root).items():
    b = r['bbox']; La, Lo = r['center']
    P = json.load(gzip.open('%s/%s_pois.json.gz' % (raw, k)))['elements']; W = json.load(gzip.open('%s/%s_roads.json.gz' % (raw, k)))['elements']
    glow = np.load('%s/%s_glow.npy' % (raw, k)).astype(float)
    frac = lambda la, lo: ((merc(la, lo)[0] - b[0]) / (b[2] - b[0]), (b[3] - merc(la, lo)[1]) / (b[3] - b[1]))
    for e in P: e['la'], e['lo'] = e.get('lat', e.get('center', {}).get('lat')), e.get('lon', e.get('center', {}).get('lon'))
    P = [e for e in P if e['la'] is not None]
    # road segments to measure how close a place is to a main road
    seg = []
    for w in W:
        t = w['tags']
        if t.get('access') in ('private', 'no') or t.get('surface') in ('gravel', 'unpaved', 'dirt', 'ground', 'compacted', 'fine_gravel') and k == 'revelstoke': continue
        if 'Meadows in the Sky' in t.get('name', '') or t.get('seasonal') == 'yes': continue
        lab = t.get('name') if not t.get('ref') else 'Highway ' + re.sub(r'^[A-Z]+ ', '', t['ref'].split(';')[0])
        g = w['geometry']; seg += [(p['lat'], p['lon'], q['lat'], q['lon'], lab or 'a side road') for p, q in zip(g, g[1:])]
    S = np.array([s[:4] for s in seg]); ky, kx = 111.32, 111.32 * r['cos']
    def road(la, lo):
        ax, ay, bx, by = (S[:, 1] - lo) * kx, (S[:, 0] - la) * ky, (S[:, 3] - lo) * kx, (S[:, 2] - la) * ky; ux, uy = bx - ax, by - ay
        q = np.clip(-(ax * ux + ay * uy) / np.maximum(ux * ux + uy * uy, 1e-9), 0, 1); d = np.hypot(ax + q * ux, ay + q * uy); i = int(d.argmin()); return float(d[i]), seg[i][4]
    named = [e for e in P if e['tags'].get('name') and (e['tags'].get('leisure') in ('park', 'nature_reserve') or e['tags'].get('tourism') in ('camp_site', 'picnic_site', 'viewpoint') or e['tags'].get('highway') in ('rest_area', 'trailhead') or e['tags'].get('natural') == 'water' or e['tags'].get('boundary') in ('national_park', 'protected_area'))]
    NL = np.array([[e['la'], e['lo']] for e in named])
    BAD = ('private', 'no', 'customers', 'permit', 'permissive;customers', 'residents', 'employees', 'military', 'delivery', 'emergency')
    latin = lambda t: re.sub(r'[^\x00-\u024f]+', '', t.get('name:en') or t['name']).strip()
    PL = [(latin(e['tags']), e['la'], e['lo'], e['tags']['place']) for e in P if e['tags'].get('place') in NEARTOWN and e['tags'].get('name')]
    cand = []
    for e in P:
        t = e['tags']; kind = next((lab for a, v, lab in KIND if t.get(a) == v), None)
        rec = kind is None and t.get('leisure') in ('park', 'nature_reserve') and 'Recreation Site' in t.get('name', '')      # BC rec sites are small: their middle is the lot
        if not (kind or rec) or t.get('access') in BAD or t.get('parking') in ('underground', 'multi-storey', 'street_side', 'lane') or t.get('amenity') == 'school': continue
        dist = float(dist_km(La, Lo, e['la'], e['lo']))
        if dist > r['radiusKm']: continue
        fx, fy = frac(e['la'], e['lo']); g = [float(map_coordinates(q, [[fy * MH - .5], [fx * MW - .5]], order=1, mode='nearest')[0]) for q in glow]
        dark = 1 - float(SKY(0.5 * g[0] + 0.5 * g[1]))                          # half the whole sky, half the northern quarter
        if dark < 0.4: continue
        own = np.clip((math.log10(max(g[2], 1e-6)) + 1.4) / 1.4, 0, 1); dark *= 1 - 0.2 * own                # street lights right there
        if dark < 0.4 or kind not in ('Rest area', 'Viewpoint', 'Boat launch') and any(float(dist_km(e['la'], e['lo'], *q[1:3])) < NEARTOWN[q[3]] for q in PL): continue
        rd, rn = road(e['la'], e['lo'])
        if rd > (0.5 if k == 'revelstoke' else 0.8): continue
        nm = t.get('name'); d = dist_km(e['la'], e['lo'], NL[:, 0], NL[:, 1])
        if not nm:
            o = d + np.array([0.35 if q['tags'].get('natural') == 'water' else 0.5 if q['tags'].get('tourism') == 'camp_site' else 0 for q in named]); i = int(o.argmin())
            lim = 1.6 if named[i]['tags'].get('natural') == 'water' else 0.9
            if d[i] < lim: nm = named[i]['tags']['name']
            elif kind == 'Rest area': nm = 'Rest area on ' + rn
            else: continue
        if SKIP.search(nm): continue
        if ' - ' in nm: nm = re.sub(r' Site$', '', nm.split(' - ')[-1])
        nm = re.sub(r' (Recreation Site|Campground)$', '', nm) if re.search('Launch|Lake|Creek|Falls', nm) else nm
        if kind == 'Boat launch' and 'launch' not in nm.lower(): nm += ' boat launch'
        near = min(PL, key=lambda q: float(dist_km(e['la'], e['lo'], q[1], q[2])) + (12 if q[3] == 'hamlet' else 0))[0]
        nm = nm[0].upper() + nm[1:]
        if near not in nm: nm += ', near ' + near
        cand.append(dict(name=nm, kind=kind or 'Recreation site', lat=e['la'], lon=e['lo'], dark=dark, road=rn, rd=rd, km=dist, osm='%s/%s' % (e['type'], e['id'])))
    print(k, len(P), 'places,', len(cand), 'candidates')
    # hills: horizon angle from the elevation grid, out to 40 km
    m = 45000 / r['cos']; E, eb = dem([b[0] - m, b[1], b[2] + m, b[3] + m], r['demZoom']); px = (eb[2] - eb[0]) / E.shape[1]
    D = np.concatenate([np.arange(150, 3000, 60), np.arange(3000, 40000, 200)])
    def hills(c):
        x, y = merc(c['lat'], c['lon']); s = 1 / math.cos(math.radians(c['lat'])); at = lambda X, Y: map_coordinates(E, [(eb[3] - Y) / px - .5, (X - eb[0]) / px - .5], order=1, mode='nearest')
        e0 = float(at(np.array([x]), np.array([y]))[0]); z = at(x + np.outer(np.sin(AZ), D) * s, y + np.outer(np.cos(AZ), D) * s)
        return np.clip(np.degrees(np.arctan2(z - e0 - 2 - D ** 2 / 12742000 * 0.87, D)), 0, None).max(1)
    for c in cand: c['h'] = hills(c)
    with cf.ThreadPoolExecutor(16) as ex:
        for c, tv in zip(cand, ex.map(lambda c: treeview(c['lat'], c['lon']), cand)): c['t'] = tv
    for c in cand:
        c['hz'] = float(np.maximum(c['h'], c['t']).mean()); c['view'] = float(np.clip(1 - (c['hz'] - 5) / 30, 0.1, 1)); c['q'] = c['dark'] * c['view']
    cand.sort(key=lambda c: -c['q'] - (0.04 if c['kind'] in ('Rest area', 'Boat launch', 'Viewpoint') else 0) - (0.03 if c['rd'] < .3 else 0))
    keep, names = [], {}
    for c in cand:
        if c['view'] < 0.5: continue
        if any(float(dist_km(c['lat'], c['lon'], o['lat'], o['lon'])) < (SPACING[k] if o['km'] > 20 or k == 'revelstoke' else 4) for o in keep): continue
        if c['name'] in names: continue
        names[c['name']] = 1; keep.append(c)
    json.dump([{q: v for q, v in c.items() if q not in 'ht'} for c in cand], open('%s/%s_cand.json' % (work, k), 'w'))
    for c in keep[:60]: print('  %-46s %-15s dark %.2f hz %4.1f (hills %4.1f trees %4.1f) view %.2f q %.2f  %3.0f km  %.2f km off %s  %.4f,%.4f' % (c['name'][:46], c['kind'], c['dark'], c['hz'], c['h'].mean(), c['t'].mean(), c['view'], c['q'], c['km'], c['rd'], c['road'], c['lat'], c['lon']))
    r['keep'] = keep
    spots = [dict(id='s%d' % i, name=c['name'], lat=round(c['lat'], 5), lon=round(c['lon'], 5), note='%s off %s' % (c['kind'], c['road']) if c['road'] not in c['name'] else c['kind'], dark=round(c['dark'], 3), view=round(c['view'], 2), hz=round(c['hz'], 1)) for i, c in enumerate(keep[:60])]
    # roads for the map: main classes, simplified; towns: biggest first
    def simp(p, tol):                                 # Douglas-Peucker in km
        if len(p) < 3: return p
        a, q = np.array(p[0]), np.array(p[-1]); v = (np.array(p) - a) * [ky, kx]; u = (q - a) * [ky, kx]; L = np.hypot(*u)
        d = np.abs(v[:, 0] * u[1] - v[:, 1] * u[0]) / L if L > 1e-9 else np.hypot(v[:, 0], v[:, 1]); i = int(d.argmax())
        return simp(p[:i + 1], tol)[:-1] + simp(p[i:], tol) if d[i] > tol else [p[0], p[-1]]
    cls = ('motorway', 'trunk', 'primary', 'secondary') + (('tertiary',) if k == 'revelstoke' else ())
    lines = [[(p['lat'], p['lon']) for p in w['geometry']] for w in W if w['tags']['highway'] in cls and (w['tags']['highway'] != 'secondary' or w['tags'].get('ref') or k == 'revelstoke')]   # numbered highways, not city streets
    ends = {}                                         # join ways end to end, so the file stays small
    out = []
    while lines:
        L = lines.pop(); out.append(L)
    joined = True; pool = {}
    for L in out: pool.setdefault(L[0], []).append(L)
    used, res = set(), []
    for L in out:
        if id(L) in used: continue
        used.add(id(L)); cur = list(L)
        while True:
            n = next((q for q in pool.get(cur[-1], []) if id(q) not in used), None)
            if n is None: break
            used.add(id(n)); cur += n[1:]
        res.append(cur)
    tol = r['radiusKm'] / 700
    roads = [[[round(a, 4), round(o, 4)] for a, o in simp(L, tol)] for L in res]
    rank = {'city': 0, 'town': 1, 'village': 2, 'hamlet': 3}
    T = [(rank[e['tags']['place']], float(dist_km(La, Lo, e['la'], e['lo'])), e) for e in P if e['tags'].get('place') in rank and e['tags'].get('name')]
    pop = lambda e: int(re.sub(r'\D', '', e['tags'].get('population', '')) or 0)
    T.sort(key=lambda t: (t[0], -pop(t[2]), t[1])); T = [t for t in T if k == 'revelstoke' or t[0] <= 1 or (t[0] == 2 and t[1] > 45)]
    towns = [[latin(e['tags']), round(e['la'], 4), round(e['lo'], 4)] for _, _, e in T[:40]]
    open(r['path'] + 'places.js', 'w').write('// Written by tools/build_places.py. Roads, towns and places: (c) OpenStreetMap contributors, ODbL.\n// Spots are computed suggestions, not checked in person.\nwindow.SPOTS = [\n  ' + ',\n  '.join(json.dumps(s, ensure_ascii=False) for s in spots) + '\n];\nwindow.TOWNS = ' + json.dumps(towns, ensure_ascii=False) + ';\nwindow.ROADS = ' + json.dumps(roads, separators=(',', ':')) + ';\n')
    print(' ', len(spots), 'spots', len(roads), 'roads', len(towns), 'towns', os.path.getsize(r['path'] + 'places.js'), 'bytes')
