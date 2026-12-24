# Downloads places and main roads from OpenStreetMap (Overpass) for the regions in data/regions.js, for build_places.py.
# Usage: python tools/fetch_osm.py <site folder> <output folder>
import sys, os, gzip, json, time, urllib.parse, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from region_common import *
root, out = sys.argv[1], sys.argv[2]; os.makedirs(out, exist_ok=True)
for k, r in load(root).items():
    a = '(around:%d,%f,%f)' % (r['radiusKm'] * 1000, *r['center']); wide = '(around:%d,%f,%f)' % (r['radiusKm'] * 1300, *r['center'])
    roads = '[out:json][timeout:170];(way[highway~"^(motorway|trunk|primary|secondary|tertiary)$"]%s;);out tags geom qt;' % wide
    f = ['[amenity=parking]', '[highway~"^(rest_area|services|trailhead)$"]', '[information~"trailhead|board"][tourism]', '[leisure~"^(slipway|park|nature_reserve|beach_resort)$"]', '[natural=beach]',
         '[tourism~"^(viewpoint|picnic_site|camp_site)$"]', '[boundary~"national_park|protected_area"]', '[place~"^(city|town|village|hamlet)$"]', '[natural=water][name]']
    pois = '[out:json][timeout:170];(%s);out tags center qt;' % ''.join('nwr%s%s;' % (x, a) for x in f)
    for nm, q in (('roads', roads), ('pois', pois)):
        for i in range(5):
            try:
                req = urllib.request.Request('https://overpass-api.de/api/interpreter', data=urllib.parse.urlencode({'data': q}).encode(), headers={'User-Agent': 'color-sky-awe-pilot/1.0'})
                b = urllib.request.urlopen(req, timeout=240).read(); print(k, nm, len(json.loads(b)['elements'])); gzip.open('%s/%s_%s.json.gz' % (out, k, nm), 'wb').write(b); break
            except Exception as e: print(k, nm, e); time.sleep(20)
