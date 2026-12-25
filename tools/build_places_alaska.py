# Its spots are replaced by tools/build_spots_alaska.py; the roads and towns are still from here.
# Adds computed viewing spots, roads and towns to Alaska's data/places.js for everything outside the first Southcentral box.
# The hand-picked spots, roads and towns inside that box stay as they are. Same method as build_places.py: public places
# on OpenStreetMap near a road that is plowed in winter, rated by darkness (half the whole sky, half the glow to the north)
# and by how much of the northern sky hills and trees hide.
# Needs: numpy, scipy, pillow, rasterio.
# Usage: python tools/build_places_alaska.py <site folder> <folder with roads.json.gz, pois.json.gz> <old places.js> <work folder with ak_glow.npy>
import sys, os, re, json, gzip, math, concurrent.futures as cf
import numpy as np
from scipy.ndimage import map_coordinates
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from region_common import *
root, raw, old, work = sys.argv[1:5]           # build_terrain takes the last argument as its tile cache
from build_terrain import dem
from spot_common import *
js = lambda p: json.loads((lambda s: s[s.index('=') + 1:].strip().rstrip(';'))(open(p).read()))
WANT = {'Fairbanks': 0, 'Valdez': 0, 'Glennallen': 0, 'Tok': 0, 'Delta Junction': 0, 'Healy': 0, 'Cantwell': .8, 'Nenana': .8, 'North Pole': 1.1, 'Cordova': .8, 'McCarthy': .8, 'Chitina': 1, 'Copper Center': 1.2, 'Paxson': .8, 'Central': .8, 'Circle': .8, 'Livengood': .8,
        'Ester': 1.6, 'Fox': 1.6, 'Gakona': 1.2, 'Chistochina': 1, 'Mentasta Lake': 1.2, 'Dot Lake': 1.1, 'Anderson': 1.3, 'Manley Hot Springs': .8, 'Tatitlek': 1.3, 'Kenny Lake': 1.3, 'Tazlina': 1.6}
FIX = {'Chickaloon-Knik-Nelchina Trail System': 'Eureka trailhead', "Denali's Fault. Scenic overlook": "Denali's Fault overlook", 'Boat Launch': 'Yukon River boat launch'}
RG = js(root + '/data/regions.js')['alaska']; b = js(root + '/data/grids.js')['bbox']; H, W = 3316, 2000
OLD = [-16898299, 8267349, -16391795, 9051378]
AREAS = [a for a in RG['areas'] if a['id'] != 'anchorage']
CLOSED = re.compile(r'Denali Highway|McCarthy|Taylor Highway|Top of the World|Denali Park Road|Edgerton Cutoff Trail|Nabesna|Petersville|Kantishna|Copper River Highway|Boundary Spur|Winter Trail|Ice Road', re.I)   # not plowed all winter, or not on the road system
MAIN = ('motorway', 'trunk', 'primary', 'secondary')
OKROAD = re.compile(r'Chena Hot Springs|Elliott|Steese|Richardson|Glenn|Parks|Tok Cut|Alaska Hwy|Alaska Highway|Edgerton|Dayville|Dalton|Murphy Dome|Old Nenana|Mineral Creek|Airport Road, Valdez|Chena Pump|Chena Ridge|Badger|Farmers Loop|Goldstream|Salcha|Harding|Quartz Lake|Tanana Loop|Clearwater|Jack Warren|Eielson Farm|Repp|Nordale|Lake Louise', re.I)
NOPLACE = re.compile(r'Fort Wainwright|Eielson|Range Control|Clear Space|Clear Air|Pump Station|University|Museum|Visitor|Fred Meyer|Walmart|Safeway|Hotel|Lodge|Inn\b|RV|Transfer|Dump|Landfill|Weigh|Shooting|Gun|Ferry|Harbor|Cruise|Clinic|Library|Store|Office|Station|Terminal|Gold Dredge|Mine\b|Ski (Area|Land)|Skiland|Birch Hill|Softball|Education|Sled Dog', re.I)

inold = lambda la, lo: (lambda x, y: OLD[0] <= x <= OLD[2] and OLD[1] <= y <= OLD[3])(*merc(la, lo))
Rd = json.load(gzip.open(raw + '/roads.json.gz')); P = json.load(gzip.open(raw + '/pois.json.gz'))
for e in P: e['la'], e['lo'] = e['c']
P = [e for e in P if not inold(e['la'], e['lo'])]
offroad = lambda la, lo: (la < 60.95 and lo > -147.2) or la > 66.15 or (la < 60.9)                          # Cordova and Prince William Sound: no road there
label = lambda t: t.get('name') if not t.get('ref') else {'AK-1': 'Glenn Highway', 'AK-2': None, 'AK-3': 'Parks Highway', 'AK-4': 'Richardson Highway', 'AK-6': 'Steese Highway', 'AK-8': 'Denali Highway', 'AK-10': 'Edgerton Highway', 'AK-11': 'Dalton Highway'}.get(t['ref'].split(';')[0].replace(' ', '-'), None) or t.get('name') or t['ref']
seg = []
for w in Rd:
    t = w['t']; lab = label(t) or ''
    if not lab or t.get('access') in ('private', 'no', 'military') or t.get('seasonal') == 'yes' or t.get('winter_service') == 'no' or CLOSED.search(lab + ' ' + t.get('name', '')): continue
    if t['highway'] not in MAIN and not OKROAD.search(lab): continue
    seg += [(p[0], p[1], q[0], q[1], lab or 'a side road') for p, q in zip(w['g'], w['g'][1:]) if not offroad(*p)]
S = np.array([s[:4] for s in seg]); print(len(seg), 'road pieces')
def road(la, lo):
    ky, kx = 111.32, 111.32 * math.cos(math.radians(la)); ax, ay, bx, by = (S[:, 1] - lo) * kx, (S[:, 0] - la) * ky, (S[:, 3] - lo) * kx, (S[:, 2] - la) * ky; ux, uy = bx - ax, by - ay
    q = np.clip(-(ax * ux + ay * uy) / np.maximum(ux * ux + uy * uy, 1e-9), 0, 1); d = np.hypot(ax + q * ux, ay + q * uy); i = int(d.argmin()); return float(d[i]), seg[i][4]
if __name__ == '__main__':
    glow = np.load(work + '/ak_glow.npy').astype(float)
    named = [e for e in P if e['t'].get('name') and (e['t'].get('leisure') in ('park', 'nature_reserve') or e['t'].get('tourism') in ('camp_site', 'picnic_site', 'viewpoint') or e['t'].get('highway') in ('rest_area', 'trailhead') or e['t'].get('natural') == 'water')]
    NL = np.array([[e['la'], e['lo']] for e in named])
    PL = [(e['t']['name'], e['la'], e['lo'], e['t']['place']) for e in P if e['t'].get('place') in NEARTOWN and e['t'].get('name')]
    BAD = ('private', 'no', 'customers', 'permit', 'residents', 'employees', 'military', 'delivery', 'emergency')
    cand = []
    for e in P:
        t = e['t']; la, lo = e['la'], e['lo']; kind = next((lab for a, v, lab in KIND if t.get(a) == v), None)
        rec = kind is None and (t.get('leisure') in ('park', 'nature_reserve') and re.search(r'Recreation Site|Wayside', t.get('name', '')))
        if not (kind or rec) or t.get('access') in BAD or t.get('parking') in ('underground', 'multi-storey', 'street_side', 'lane') or offroad(la, lo): continue
        rd, rn = road(la, lo)
        if rd > 0.6: continue
        x, y = merc(la, lo); fx, fy = (x - b[0]) / (b[2] - b[0]), (b[3] - y) / (b[3] - b[1])
        g = [float(map_coordinates(q, [[fy * H - .5], [fx * W - .5]], order=1, mode='nearest')[0]) for q in glow]
        dark = 1 - float(SKY(0.5 * g[0] + 0.5 * g[1])); own = np.clip((math.log10(max(g[2], 1e-6)) + 1.4) / 1.4, 0, 1); dark *= 1 - 0.2 * own
        if dark < 0.4 or kind not in ('Rest area', 'Viewpoint', 'Boat launch') and any(float(dist_km(la, lo, *q[1:3])) < NEARTOWN[q[3]] for q in PL): continue
        nm = t.get('name'); d = dist_km(la, lo, NL[:, 0], NL[:, 1])
        if not nm:
            i = int((d + np.array([0.35 if q['t'].get('natural') == 'water' else 0 for q in named])).argmin()); lim = 1.5 if named[i]['t'].get('natural') == 'water' else 0.9
            if d[i] < lim: nm = named[i]['t']['name']
            elif kind in ('Rest area', 'Viewpoint'): nm = kind + ' on ' + rn
            else: continue
        if SKIP.search(nm) or NOPLACE.search(nm) or CLOSED.search(nm): continue
        nm = re.sub(r' State Recreation Site| State Recreation Area| Campground| Parking( Lot)?$| Trailhead Parking', '', nm).strip()
        nm = nm.title() if nm.isupper() else nm
        if re.match(r'Pic(k)?nic Tables', nm): nm = 'Picnic area on ' + rn
        nm = FIX.get(nm, nm); nm = nm[0].upper() + nm[1:]
        nd, near = min((float(dist_km(la, lo, q[1], q[2])), q[0]) for q in PL if q[0] in WANT and q[0] not in ('Cordova', 'Tatitlek'))
        tail = '' if near in nm else ', near ' + near if nd < 34 else '' if rn in nm else ', ' + rn
        a = min(AREAS, key=lambda a: float(dist_km(la, lo, *a['at'])) - (25 if a['id'] == 'glennallen' else 0) + (999 if a['id'] == 'denali' and lo > -148 else 0) - (60 if a['id'] == 'fairbanks' and lo > -146.2 and la > 63.45 and lo < -145 else 0))
        cand.append(dict(name=nm + tail, kind=kind or 'Recreation site', lat=la, lon=lo, dark=float(dark), road=rn, rd=rd, area=a['id'], km=float(dist_km(la, lo, *a['at'])), osm=e['id']))
    print(len(P), 'places,', len(cand), 'candidates', {a['id']: sum(c['area'] == a['id'] for c in cand) for a in AREAS})
    D = np.concatenate([np.arange(150, 3000, 60), np.arange(3000, 40000, 200)]); tiles = {}
    def hills(c):                                     # horizon angle from a local cut of the elevation tiles, out to 40 km north
        x, y = merc(c['lat'], c['lon']); s = 1 / math.cos(math.radians(c['lat'])); m = 42000 * s
        E, eb = dem([x - m * .75, y - 800, x + m * .75, y + m], 10); px = (eb[2] - eb[0]) / E.shape[1]
        at = lambda X, Y: map_coordinates(E, [(eb[3] - Y) / px - .5, (X - eb[0]) / px - .5], order=1, mode='nearest')
        e0 = float(at(np.array([x]), np.array([y]))[0]); z = at(x + np.outer(np.sin(AZ), D) * s, y + np.outer(np.cos(AZ), D) * s)
        return np.clip(np.degrees(np.arctan2(z - e0 - 2 - D ** 2 / 12742000 * 0.87, D)), 0, None).max(1)
    for c in cand: c['h'] = hills(c)
    with cf.ThreadPoolExecutor(16) as ex:
        for c, tv in zip(cand, ex.map(lambda c: treeview(c['lat'], c['lon']), cand)): c['t'] = tv
    for c in cand:
        c['hz'] = float(np.maximum(c['h'], c['t']).mean()); c['view'] = float(np.clip(1 - (c['hz'] - 5) / 30, 0.1, 1)); c['q'] = c['dark'] * c['view']
    cand.sort(key=lambda c: -c['q'] - (0.04 if c['kind'] in ('Rest area', 'Boat launch', 'Viewpoint') else 0) + c['km'] / 1500)
    keep, names, per = [], set(), {}
    for c in cand:
        if c['view'] < 0.5 or c['km'] > 195 or c['name'] in names or per.get(c['area'], 0) >= 18: continue
        gap = 4 if c['km'] < 40 else 9 if c['km'] < 90 else 14
        if any(float(dist_km(c['lat'], c['lon'], o['lat'], o['lon'])) < gap for o in keep): continue
        names.add(c['name']); keep.append(c); per[c['area']] = per.get(c['area'], 0) + 1
    for a in AREAS:
        print(a['id'])
        for c in [c for c in keep if c['area'] == a['id']]: print('  %-52s %-15s dark %.2f hz %4.1f (h %4.1f t %4.1f) view %.2f q %.2f %4.0f km %.2f off %-24s %.4f,%.4f' % (c['name'][:52], c['kind'], c['dark'], c['hz'], c['h'].mean(), c['t'].mean(), c['view'], c['q'], c['km'], c['rd'], c['road'][:24], c['lat'], c['lon']))
    keep.sort(key=lambda c: [a['id'] for a in AREAS].index(c['area']))
    spots = [dict(id='k%d' % i, area=c['area'], name=c['name'], lat=round(c['lat'], 5), lon=round(c['lon'], 5), note='%s off %s' % (c['kind'], c['road']) if c['road'] not in c['name'] else c['kind'], dark=round(c['dark'], 3), view=round(c['view'], 2), hz=round(c['hz'], 1)) for i, c in enumerate(keep)]
    # roads outside the first box, simplified, joined to the hand-drawn ones at its edge
    def simp(p, tol):
        if len(p) < 3: return p
        k = [111.32, 111.32 * math.cos(math.radians(p[0][0]))]; a, q = np.array(p[0]), np.array(p[-1]); v = (np.array(p) - a) * k; u = (q - a) * k; L = np.hypot(*u)
        d = np.abs(v[:, 0] * u[1] - v[:, 1] * u[0]) / L if L > 1e-9 else np.hypot(v[:, 0], v[:, 1]); i = int(d.argmax())
        return simp(p[:i + 1], tol)[:-1] + simp(p[i:], tol) if d[i] > tol else [p[0], p[-1]]
    show = [w for w in Rd if w['t'].get('access') not in ('private', 'no', 'military') and (w['t']['highway'] in MAIN and (w['t'].get('ref') or w['t']['highway'] in ('trunk', 'motorway')) or re.search(r'McCarthy Road|Chena Hot Springs Road|Denali Highway|Nabesna Road|Taylor Highway|Elliott Highway|Steese Highway|Dalton Highway|Manley|Lake Louise Road|Denali Park Road|Edgerton|Dayville|Murphy Dome', w['t'].get('name', '')))]
    lines = []
    for w in show:                                    # cut at the edge of the first box
        cur = []
        for p in w['g']:
            if inold(*p): lines.append(cur); cur = []
            else: cur.append(tuple(p))
        lines.append(cur)
    lines = [l for l in lines if len(l) > 1]; pool = {}
    for l in lines: pool.setdefault(l[0], []).append(l); pool.setdefault(l[-1], []).append(l)
    used, res = set(), []
    for l in lines:
        if id(l) in used: continue
        used.add(id(l)); cur = list(l)
        for _ in range(2):                            # grow at the end, turn round, grow at the other end
            while True:
                n = next((q for q in pool.get(cur[-1], []) if id(q) not in used), None)
                if n is None: break
                used.add(id(n)); cur += n[1:] if n[0] == cur[-1] else n[::-1][1:]
            cur.reverse()
        res.append(cur)
    length = lambda l: float(sum(dist_km(*p, *q) for p, q in zip(l, l[1:])))
    res = [l for l in res if length(l) > 1.5]
    pts = [p for l in res for p in l]
    for la, lo in ([61.9, -147.3], [62.8, -150.0]):   # where the hand-drawn Glenn and Parks Highways stop
        d = dist_km(la, lo, np.array([p[0] for p in pts]), np.array([p[1] for p in pts])); i = int(d.argmin()); print('join', la, lo, '->', pts[i], round(float(d[i]), 1), 'km')
        if d[i] < 12: res.append([(la, lo), pts[i]])
    roads = [[[round(p, 4), round(q, 4)] for p, q in simp(l, 0.25)] for l in res]
    # towns: [name, lat, lon, smallest zoom that shows it (1 = the first map filling the screen)]
    T = []
    for n, z in WANT.items():
        e = next((e for e in P if e['t'].get('place') and e['t'].get('name') == n), None)
        if e: T.append([n, round(e['la'], 4), round(e['lo'], 4)] + ([z] if z else []))
        else: print('no town', n)
    s = open(old).read(); s = s.replace('// Full app: spots curated by Tony; roads from OpenStreetMap (ODbL, attribution required).', '// Entries with an area, and the roads and towns after the marks below, were written by tools/build_places_alaska.py from\n// OpenStreetMap ((c) OpenStreetMap contributors, ODbL). Those spots are computed suggestions, not checked in person.')
    s = s.replace('note:"Downtown, washed out"}\n];', 'note:"Downtown, washed out"},\n  // computed\n  ' + ',\n  '.join(json.dumps(x, ensure_ascii=False) for x in spots) + '\n];')
    for n in ('Palmer', 'Soldotna', 'Whittier', 'Moose Pass', 'Girdwood'): s = re.sub(r'(\["%s",[\d.]+,-[\d.]+)\]' % n, r'\1,%s]' % ('.8' if n == 'Soldotna' else '.95'), s)
    s = re.sub(r'(window\.TOWNS = \[.*?)\];', lambda m: m.group(1) + ',\n  // from OpenStreetMap\n  ' + ','.join(json.dumps(x, ensure_ascii=False) for x in T) + '];', s, count=1, flags=re.S)
    i = s.rindex('\n];'); s = s[:i] + ',\n  // from OpenStreetMap\n  ' + ',\n  '.join(json.dumps(r, separators=(',', ':')) for r in roads) + s[i:]
    open(root + '/data/places.js', 'w').write(s); print(len(spots), 'computed spots,', len(roads), 'roads,', len(T), 'towns,', len(s), 'bytes')
