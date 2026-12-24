# Shared by the region tools: reads data/regions.js and works out each region's map frame (web mercator).
import json, math, os
import numpy as np
R0 = 6378137.0
MW, MH = 1000, 1160                                  # map units, same as in app.js for regions with a radius

def merc(lat, lon):
    return np.radians(lon) * R0, np.log(np.tan(np.pi / 4 + np.radians(lat) / 2)) * R0

def unmerc(x, y):
    return np.degrees(2 * np.arctan(np.exp(np.asarray(y) / R0)) - np.pi / 2), np.degrees(np.asarray(x) / R0)

def load(root):
    s = open(os.path.join(root, 'data', 'regions.js')).read()
    regs = json.loads(s[s.index('=') + 1:].strip().rstrip(';'))
    out = {}
    for k, r in regs.items():
        if 'radiusKm' not in r: continue             # Alaska keeps its own first-generation data
        la, lo = r['center']; x, y = merc(la, lo); c = math.cos(math.radians(la))
        hx = r['radiusKm'] * 1000 * 1.1 / c; hy = hx * MH / MW
        r = dict(r, key=k, bbox=[round(float(x - hx)), round(float(y - hy)), round(float(x + hx)), round(float(y + hy))], cos=c,
                 gw=r['cells'], gh=round(r['cells'] * MH / MW), path=os.path.join(root, r['dir']))
        out[k] = r
    return out

def dist_km(la1, lo1, la2, lo2):
    a, b = np.radians(la1), np.radians(la2)
    h = np.sin((b - a) / 2) ** 2 + np.cos(a) * np.cos(b) * np.sin(np.radians(np.asarray(lo2) - lo1) / 2) ** 2
    return 2 * 6371.0 * np.arcsin(np.sqrt(h))
