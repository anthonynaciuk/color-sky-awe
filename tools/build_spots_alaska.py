# Works out dark places to stop for the whole Alaska map and writes them as window.SPOTS in data/places.js: mapped pullouts and public lots
# along the roads, and stretches of side road, outside towns. The aim is a dark sky with an open view north, not a famous place.
# Darkness comes from tools/glow.py (mountains included), the view north from hills (AWS Terrain Tiles) and trees (ESA WorldCover).
# Left out: roads and lots tagged private or for customers, military land, roads that aren't plowed all winter, anything close to a town.
# Nobody has checked these in person, and the map data doesn't know every private road.
# Usage: python tools/build_spots_alaska.py <site folder> <folder with roads.json.gz, pois.json.gz and the NASA pictures> <work folder>
import sys, os, io, re, json, gzip, math, time, urllib.request, collections, concurrent.futures as cf
import numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
root, raw, work = sys.argv[1:4]
from region_common import merc, dist_km
from spot_common import treeview, AZ, KIND
import net
from glow import Sky, pix, R0, HALF, X0, X1, Y0, Y1
js = lambda p: json.loads((lambda s: s[s.index('=') + 1:].strip().rstrip(';'))(open(p).read()))
P = json.load(gzip.open(raw + '/pois.json.gz')); Rd = json.load(gzip.open(raw + '/roads.json.gz')); AREAS = js(root + '/data/regions.js')['alaska']['areas']
BAD = ('private', 'no', 'customers', 'permit', 'residents', 'employees', 'military', 'delivery', 'emergency', 'destination', 'agricultural', 'forestry')
CLOSED = re.compile(r'Denali Highway|McCarthy|Taylor Highway|Top of the World|Denali Park Road|Nabesna|Kantishna|Copper River Highway|Boundary Spur|Winter Trail|Ice Road|Palmer Creek|Archangel|Craigie Creek|Exit Glacier|Herman Leirer|'
    r'Burma Road|Nome Creek|U\.?S\.? Creek|Quarry Road|Eureka-Rampart|Harrison Creek|Porcupine Creek|Portage Creek Road|Mastodon|Deadwood|Skyline Road|Old Murphy Dome|Shaw Creek Road|Johnson Road|Old Dalton|Ketchem|Relay Ridge|Sheridan Glacier|Alaganik|Power Creek|Whitshed|Crow Creek|Mineral Creek|Red Mountain|Jakolof|Fryingpan|Himalaya|Pedro Dome|Nizina|Shotgun|Denali Hwy|Taylor Hwy|Tofty|Spit', re.I)   # closed or not plowed for part of the winter
PRIVATE = re.compile(r'\bMine\b|Mining|Produc|Oil ?Field|Oilwell|Oil Well|Pipeline|Transmitter|Tower|Access|Haul|Controlled|Trail\b|Tribal|Landfill|Dump|Logging|Timber|Airport|Airstrip|Runway|Range|Escape|Comsat|Alascom|Levee|Prison|Corrections|Farm Road|Village|Selo|Basargin|Ferry Crossing|Swan Lake Road|Tetlin|Frontage|Driveway|Gravel Pit|Campground Road', re.I)   # industry, village, base or not a public road
BASE = [(61.215, 61.36, -149.86, -149.60), (64.80, 64.86, -147.72, -147.40), (64.60, 64.75, -147.25, -146.70), (63.75, 63.98, -146.4, -145.70), (64.28, 64.34, -149.3, -149.1)]   # JBER, Wainwright, Eielson, Greely, Clear
NOPLACE = re.compile(r'Fort |Eielson|Range Control|Clear Space|Pump Station|Universit|Museum|Visitor|Fred Meyer|Walmart|Safeway|Hotel|Lodge|Inn\b|\bRV\b|Transfer|Dump|Landfill|Weigh|Shooting|Gun|Ferry|Harbor|Cruise|Clinic|Library|Store|Office|Station|Terminal|Dredge|Mine\b|Skiland|Birch Hill|Softball|Education|Sled Dog|'
    r'\bCamp\b|Farm|Petro|Golf|Resort|Athletic|Church|School|Hospital|Cemetery|Airport|Airstrip|Permit|Employee|Staff|Tesoro|Holiday|Gas\b|Cafe|Restaurant|Brew|Roadhouse|Apartments|Village|Tour|Railroad|Depot|Memorial|Fairground|Raceway|Speedway|Correction|Helicopter|Air Service', re.I)
NEAR = {'city': 4, 'town': 1.6, 'village': 1.6, 'hamlet': 1.0}        # km from the middle of a settlement: about a mile past the little ones
off = lambda la, lo: (la < 60.95 and lo > -147.2) or la < 59.45 or la > 66.15 or lo < -151.75 or (la < 60.02 and lo > -149.7) or (la > 60.9 and la < 61.3 and lo < -150.1) or (la < 62 and lo > -144.35) or (63.3 < la < 63.8 and lo < -149.25) or (62.9 < la < 63.45 and -148.6 < lo < -145.75) or (60.77 < la < 60.80 and -148.86 < lo < -148.70 and lo > -148.835) or any(a < la < b and c < lo < d for a, b, c, d in BASE)   # no road to it, or a base
HATCHER = lambda la, lo: 61.70 < la < 61.80 and -149.76 < lo < -149.304            # the summit stretch, closed in winter
PETERS = lambda la, lo: lo < -150.62 and la < 62.7                                                                                # Petersville Road past the winter parking lot
MAIN = ('motorway', 'trunk', 'primary', 'secondary')
HWY = {'AK-1': 'Glenn Hwy', 'AK-2': None, 'AK-3': 'Parks Hwy', 'AK-4': 'Richardson Hwy', 'AK-6': 'Steese Hwy', 'AK-10': 'Edgerton Hwy', 'AK-11': 'Dalton Hwy', 'AK-9': 'Seward Hwy', 'AK-8': 'Denali Hwy', 'AK-5': 'Taylor Hwy'}
def label(t):
    n = t.get('name') or HWY.get((t.get('ref') or '').split(';')[0].replace(' ', '-')) or ''
    n = re.sub(r'George Parks Highway', 'Parks Hwy', n); n = re.sub(r'^(North|South|East|West) (?=\w+.* )', '', n)
    return n.replace('Highway', 'Hwy').replace(' Road', ' Rd').replace(' Avenue', ' Ave').replace(' Street', ' St').replace(' Drive', ' Dr').replace('Willow Fishhook Rd', 'Hatcher Pass Rd')
seg, side = [], []
for w in Rd:
    t = w['t']; nm = label(t); full = nm + ' ' + (t.get('name') or '') + ' ' + (t.get('alt_name') or '')
    if t.get('access') in BAD or t.get('motor_vehicle') in BAD or t.get('seasonal') or t.get('winter_service') == 'no' or t.get('tunnel') or CLOSED.search(full): continue
    if not nm and t['highway'] not in MAIN: continue
    ok = t['highway'] in ('unclassified', 'tertiary') and not PRIVATE.search(full) and nm and t.get('oneway') != 'yes' and t.get('bridge') != 'yes' and t.get('lit') != 'yes' and re.search(r'(Road|Rd|Highway|Hwy|Loop|Parkway)$', nm)   # not the streets people live on
    for p, q in zip(w['g'], w['g'][1:]):
        if off(*p) or HATCHER(*p) or PETERS(*p) and 'Petersville' in full: continue
        seg.append((*p, *q, nm, t['highway'] in MAIN))
        if ok:
            L = float(dist_km(*p, *q)); n = max(1, round(L / .5))
            side += [(p[0] + (q[0] - p[0]) * (k + .5) / n, p[1] + (q[1] - p[1]) * (k + .5) / n, nm) for k in range(n)]
S = np.array([s[:4] for s in seg])
def road(la, lo):
    kx = 111.32 * math.cos(math.radians(la)); ax, ay, bx, by = (S[:, 1] - lo) * kx, (S[:, 0] - la) * 111.32, (S[:, 3] - lo) * kx, (S[:, 2] - la) * 111.32; ux, uy = bx - ax, by - ay
    q = np.clip(-(ax * ux + ay * uy) / np.maximum(ux * ux + uy * uy, 1e-9), 0, 1); d = np.hypot(ax + q * ux, ay + q * uy); i = int(d.argmin()); return float(d[i]), seg[i][4], seg[i][5]
TOWN = [(e['t']['name'], *e['c'], e['t']['place']) for e in P if e['t'].get('place') in NEAR and e['t'].get('name')]
tl = np.array([t[1:3] for t in TOWN]); tr = np.array([NEAR[t[3]] for t in TOWN])
BIG = np.array([t[1:3] for t in TOWN if t[3] in ('city', 'town')])
def clear_of_towns(la, lo): return bool((dist_km(la, lo, tl[:, 0], tl[:, 1]) > tr).all())

cand = []
for e in P:                                            # mapped places to stop
    t = e['t']; la, lo = e['c']; kind = next((lab for a, v, lab in KIND if t.get(a) == v), None)
    if not kind or kind in ('Beach',) or t.get('access') in BAD or t.get('parking') in ('underground', 'multi-storey', 'street_side', 'lane', 'carports') or t.get('lit') == 'yes' or t.get('seasonal') == 'summer' or off(la, lo) or HATCHER(la, lo): continue
    nm = t.get('name') or ''
    if NOPLACE.search(nm) or NOPLACE.search(t.get('operator', '')) or CLOSED.search(nm) or not clear_of_towns(la, lo): continue
    d, rn, main = road(la, lo)
    lay = t.get('parking') == 'layby'
    if d > (0.35 if kind == 'Parking lot' and not nm else 2.5 if kind in ('Trailhead', 'Boat launch') or nm and kind == 'Parking lot' else 0.15 if kind == 'Viewpoint' else 0.6): continue
    if kind == 'Parking lot' and not nm and not lay and not (main and d < .12) and t.get('surface') in ('asphalt', 'paved', None) and t.get('access') != 'yes': continue   # an unnamed lot off a side road is usually somebody's
    if lay or kind == 'Parking lot' and not nm and d < .06: kind = 'Pullout'
    elif kind == 'Parking lot': kind = 'Lot'
    nm = re.sub(r' State Recreation Site| State Recreation Area| Campground| Parking( Lot| Area)?$| Trailhead Parking| Trailhead$|^Parking( Lot)?$| Pullout$| Boat Launch$| \(overflow parking\)$', '', nm, flags=re.I).strip()
    cand.append(dict(la=la, lo=lo, kind=kind, own=nm[:34], road=rn or 'side road', main=main))
print('mapped places', len(cand)); n0 = len(cand)
for la, lo, nm in side:
    if clear_of_towns(la, lo) and dist_km(la, lo, BIG[:, 0], BIG[:, 1]).min() < 45: cand.append(dict(la=la, lo=lo, kind='Side road', own='', road=nm, main=False))
print('side road points', len(cand) - n0)
sky = Sky(raw, work, P); d, _ = sky.at(*pix([c['la'] for c in cand], [c['lo'] for c in cand]))
for c, v in zip(cand, d): c['dark'] = float(v)
PREF = {'Pullout': .08, 'Rest area': .06, 'Lot': .06, 'Trailhead': .05, 'Viewpoint': .06, 'Boat launch': .04, 'Picnic area': .03, 'Side road': 0}
cand = [c for c in cand if c['dark'] >= .4]
cand.sort(key=lambda c: -c['dark'] - PREF[c['kind']]); cell = collections.Counter(); pool = []
for c in cand:                                         # a few of the darkest from every 3 km square go on to the slow part
    k = (round(c['la'] * 111.3 / 3), round(c['lo'] * 111.3 * .46 / 3))
    if cell[k] < 4: cell[k] += 1; pool.append(c)
print('to look at', len(pool))
DIR = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
D = np.concatenate([np.arange(150, 3000, 60), np.arange(3000, 40000, 200)])
def relief():                                          # elevation of the whole map at about 75 m (AWS Terrain Tiles, zoom 10)
    f = work + '/elev10.npy'; T = 2 * math.pi * R0 / 1024; xa, xb = int((X0 + HALF) / T), int((X1 + HALF) / T); ya, yb = int((HALF - Y1 - 90000) / T), int((HALF - Y0) / T); box = (xa * T - HALF, HALF - ya * T, T / 256)
    if os.path.exists(f): return np.load(f, mmap_mode='r'), box
    def tile(j): t = np.asarray(Image.open(io.BytesIO(urllib.request.urlopen('https://s3.amazonaws.com/elevation-tiles-prod/terrarium/10/%d/%d.png' % j, timeout=60).read())).convert('RGB')).astype(np.int32); return j, t[..., 0] * 256 + t[..., 1] - 32768
    E = np.zeros(((yb - ya + 1) * 256, (xb - xa + 1) * 256), np.int16)
    with cf.ThreadPoolExecutor(32) as ex:
        for (x, y), t in ex.map(tile, [(x, y) for x in range(xa, xb + 1) for y in range(ya, yb + 1)]): E[(y - ya) * 256:(y - ya + 1) * 256, (x - xa) * 256:(x - xa + 1) * 256] = t
    np.save(f, E); return E, box
def hills(c):                                          # horizon angle to the north, out to 40 km
    x, y = merc(c['la'], c['lo']); s = 1 / math.cos(math.radians(c['la'])); X, Y = x + np.outer(np.sin(AZ), D) * s, y + np.outer(np.cos(AZ), D) * s
    at = lambda X, Y: map_coordinates(REL[0], [np.atleast_1d((REL[1][1] - Y) / REL[1][2] - .5), np.atleast_1d((X - REL[1][0]) / REL[1][2] - .5)], order=1, mode='nearest', output=np.float32)
    return np.clip(np.degrees(np.arctan2(at(X, Y) - float(at(x, y)[0]) - 2 - D ** 2 / 12742000 * .87, D)), 0, None).max(1)
def look(c):
    c['hz'] = float(np.maximum(hills(c), treeview(c['la'], c['lo'])).mean()); c['view'] = float(np.clip(1 - (c['hz'] - 5) / 30, .1, 1))
cache = work + '/views.json'; V = json.load(open(cache)) if os.path.exists(cache) else {}; key = lambda c: '%.4f,%.4f' % (c['la'], c['lo'])
todo = [c for c in pool if key(c) not in V]
REL = relief()
def job(c): look(c); return key(c), c['hz'], c['view']
if __name__ == '__main__':
    with cf.ThreadPoolExecutor(24) as ex:
        for n, (k, hz, v) in enumerate(ex.map(job, todo)):
            V[k] = [hz, v]
            if n % 200 == 0: json.dump(V, open(cache, 'w'))
    json.dump(V, open(cache, 'w'))
    for c in pool: c['hz'], c['view'] = V[key(c)]
    pool = [c for c in pool if c['view'] >= .5]
    pool.sort(key=lambda c: -c['dark'] * c['view'] - PREF[c['kind']]); keep = []
    for c in pool:                                     # keep them spread out: closer together near the towns, where most people start
        near = min(float(dist_km(c['la'], c['lo'], *q)) for q in ((61.4, -149.5), (64.84, -147.72), (61.13, -146.0)))
        gap = 3.5 if near < 60 else 6 if near < 140 else 9
        if all(float(dist_km(c['la'], c['lo'], o['la'], o['lo'])) >= gap for o in keep): keep.append(c)
    # name each one after the nearest well-known place by road
    G = net.graph([w for w in Rd if w['t'].get('access') not in net.NO], (61.217, -149.89)); WEIGHT = {'city': 3.2, 'town': 2.4, 'village': 1.4, 'hamlet': 1.0}
    MORE = {'Glennallen': 2.4, 'Cantwell': 2, 'Trapper Creek': 1.8, 'Moose Pass': 1.8, 'Cooper Landing': 1.8, 'Chickaloon': 1.4, 'Sutton': 1.4, 'Kenny Lake': 1.4, 'Paxson': 1.6, 'Fox': 1.4, 'Eklutna': 1.4, 'Hope': 1.6, 'Talkeetna': 2, 'Whittier': .7}
    USE = {'Kenny Lake', 'Gakona', 'Copper Center', 'Chitina', 'Nelchina', 'Mendeltna', 'Mentasta Lake', 'Chistochina', 'Tanacross', 'Dot Lake', 'Big Delta', 'Harding Lake', 'Pleasant Valley', 'Livengood', 'Central', 'Circle', 'Manley Hot Springs', 'Ester', 'Chatanika', 'Butte', 'Birchwood', 'Indian', 'Point MacKenzie', 'Kasilof', 'Clam Gulch', 'Happy Valley', 'Nikiski', 'Nikolaevsk', 'Funny River', 'Fritz Creek', 'Tonsina', 'Moose Creek', *MORE}
    SKIPV = {'Woodrow', 'Bear Creek', 'Kalifornsky', 'Steele Creek', 'Chena Ridge', 'Farmers Loop', 'Badger', 'College', 'Houston', 'Seldovia', 'Chenega', 'Cordova'}
    MARK = [('Hatcher Pass', 61.772, -149.30, 1.6), ('Turnagain Pass', 60.787, -149.19, 1.8), ('Thompson Pass', 61.129, -145.735, 1.8), ('Portage', 60.837, -148.98, 1.6), ('Glacier View', 61.80, -147.80, 1.4), ('Yukon River bridge', 65.875, -149.72, 1.6), ('Eureka', 61.94, -147.17, 1), ('Eagle River', 61.321, -149.567, 1.8)]
    NAMES = [(n, la, lo, MORE.get(n, WEIGHT[k])) for n, la, lo, k in TOWN if (n in USE or k != 'hamlet' and n not in SKIPV) and not (n == 'Chickaloon' and la > 64)] + MARK
    for c in keep: c.update(lat=c.pop('la'), lon=c.pop('lo'))
    net.name(G, NAMES, keep, 'mi'); keep = [c for c in keep if c['name']]
    inold = lambda la, lo: la < 62.8 and lo < -147.25; out = []; home = {a['id']: net.reach(G, a['at']) for a in AREAS}; nodes = list(G)
    for c in keep:
        la, lo = c['lat'], c['lon']
        a = AREAS[0] if inold(la, lo) else min(AREAS[1:], key=lambda a: float(dist_km(la, lo, *a['at'])) - (25 if a['id'] == 'glennallen' else 0) + (999 if a['id'] == 'denali' and lo > -148 else 0) - (60 if a['id'] == 'fairbanks' and lo > -146.2 and la > 63.45 and lo < -145 else 0))
        p = min(nodes, key=lambda p: net.km(p, (la, lo)))
        out.append(dict(area=a['id'], name=c['name'], kind=c['kind'], road=(c['own'] or c['road']).split(';')[0], lat=round(la, 5), lon=round(lo, 5), dark=round(c['dark'], 3), view=round(c['view'], 2), hz=round(c['hz'], 1), km=round(home[a['id']][p])))   # km: by road from the area's town
    net.write(net.prune(G, [(c['lat'], c['lon']) for c in out]), root + '/data/net.js')
    order = [a['id'] for a in AREAS]; out.sort(key=lambda c: (order.index(c['area']), -c['lat']))
    out = [dict(id='a%d' % i, **c) for i, c in enumerate(out)]
    s = open(root + '/data/places.js').read(); i, j = s.index('window.SPOTS'), s.index('window.TOWNS')
    head = ('// Spots: tools/build_spots_alaska.py. Roads and towns: tools/build_places_alaska.py and, around Anchorage, by hand.\n// From OpenStreetMap ((c) OpenStreetMap contributors, ODbL). The spots are computed, nobody has checked them in person.\n')
    open(root + '/data/places.js', 'w').write(head + 'window.SPOTS = [\n  ' + ',\n  '.join(json.dumps(x, ensure_ascii=False) for x in out) + '\n];\n' + s[j:])
    print(len(out), collections.Counter(c['area'] for c in out), collections.Counter(c['kind'] for c in out))
