# How bright the night sky is from a place, with mountains in the way. Used by build_dark_alaska.py and build_spots_alaska.py.
# From each place it walks out to 140 km in 72 directions and adds up the lights on the way (NASA VIIRS, falling off with d^-2.5 and haze).
# The highest ridge passed so far hides part of the glow behind it: a town's light dome stands about 4 km high, so the farther
# the town, the lower its dome and the more of it a ridge takes away. Lights to the north count most, because that is where people look.
# Needs: numpy, scipy, pillow, numba.
import os, json, math, urllib.request, concurrent.futures as cf
import numpy as np, numba as nb
from PIL import Image
from scipy.ndimage import uniform_filter, gaussian_filter, map_coordinates
R0 = 6378137.0; HALF = math.pi * R0
X0, Y0, X1, Y1 = -16898299, 8267349, -15885291, 9946689      # the Alaska map (data/grids.js)
W, H, NAZ = 2000, 3316, 72                                     # working pictures, about 240 m a pixel
PX = (X1 - X0) / W / 1000
DOME, HAZE, SMALL = 4.0, 40.0, 0.02                            # km, km, weight of the faint-lights picture
LOW, HIGH, TOWN = -2.2, -0.3, 0.5                              # log10 of glow against downtown Anchorage: fully dark, washed out; how much a town's own lights take away
AZ = np.radians(np.arange(NAZ) * 360 / NAZ); NORTH = 0.1 + ((1 + np.cos(AZ)) / 2) ** 3; NORTH /= NORTH.mean()

def pix(la, lo):
    la, lo = np.asarray(la, float), np.asarray(lo, float)
    return (np.radians(lo) * R0 - X0) / (X1 - X0) * W - .5, (Y1 - np.log(np.tan(np.pi / 4 + np.radians(la) / 2)) * R0) / (Y1 - Y0) * H - .5
def coslat(ys): return np.cos(2 * np.arctan(np.exp((Y1 - (np.asarray(ys) + .5) / H * (Y1 - Y0)) / R0)) - np.pi / 2)

def elevation(work):                                           # AWS Terrain Tiles, zoom 9
    f = work + '/elev9.npy'
    if os.path.exists(f): return np.load(f)
    os.makedirs(work, exist_ok=True)
    z = 9; n = 2 ** z; tx = lambda X: (X + HALF) / (2 * HALF) * n; ty = lambda Y: (HALF - Y) / (2 * HALF) * n
    xa, xb, ya, yb = int(tx(X0)), int(tx(X1)), int(ty(Y1)), int(ty(Y0)); jobs = [(x, y) for x in range(xa, xb + 1) for y in range(ya, yb + 1)]
    def tile(j):
        g = '%s/t9_%d_%d.png' % (work, *j)
        if not os.path.exists(g):
            b = urllib.request.urlopen('https://s3.amazonaws.com/elevation-tiles-prod/terrarium/%d/%d/%d.png' % (z, *j), timeout=60).read(); open(g, 'wb').write(b)
        t = np.asarray(Image.open(g).convert('RGB')).astype(np.float32); return t[..., 0] * 256 + t[..., 1] + t[..., 2] / 256 - 32768
    with cf.ThreadPoolExecutor(12) as ex: T = dict(zip(jobs, ex.map(tile, jobs)))
    m = np.block([[T[(x, y)] for x in range(xa, xb + 1)] for y in range(ya, yb + 1)])
    e = np.asarray(Image.fromarray(m).crop(((tx(X0) - xa) * 256, (ty(Y1) - ya) * 256, (tx(X1) - xa) * 256, (ty(Y0) - ya) * 256)).resize((W, H), Image.BILINEAR))
    e = np.maximum(e, 0).astype(np.float32); np.save(f, e); return e

def lights(raw):                                               # bright towns from Black Marble 2016, small ones from City Lights 2012
    pic = lambda l: np.asarray(Image.open('%s/%s.png' % (raw, l)).convert('RGB')).astype(float)
    a = pic('VIIRS_Black_Marble'); r, g, b = a[..., 0], a[..., 1], a[..., 2]; Y = 0.3 * r + 0.59 * g + 0.11 * b
    L = (np.where(Y > 40, Y * np.clip((r - 0.85 * b) / (0.15 * b + 1), 0, 1), 0) / 255.0) ** 2.2
    c = pic('VIIRS_CityLights_2012'); S = np.clip(c[..., 0] - 28, 0, None) / 227.0 * np.clip((c[..., 0] - c[..., 2] + 30) / 60, 0, 1)
    return np.maximum(L, SMALL * S ** 2), S

E_ = [0.25]
while E_[-1] < 140: E_.append(E_[-1] * 1.1)
E_ = np.array(E_); DS, DD = np.sqrt(E_[1:] * E_[:-1]), np.diff(E_)
SIZES = np.array([1, 3, 5, 9, 17, 33])                         # averaging windows: wider far away, so no light slips between two directions
LV = np.array([[int(np.abs(SIZES - max(1, d * 2 * math.pi / NAZ / (PX * c))).argmin()) for c in (.48, .42)] for d in DS])

@nb.njit(parallel=True, fastmath=True)
def walk(xs, ys, z0, cl, E, P, LV, DS, DD, PX, DOME, HAZE):
    n = len(xs); out = np.zeros((n, 72), np.float32); H, W = E.shape
    for i in nb.prange(n):
        for a in range(72):
            th = 2 * math.pi * a / 72; sx, sy, hz, tot = math.sin(th), -math.cos(th), 0.0, 0.0
            for s in range(len(DS)):
                d = DS[s]; q = d / (PX * cl[i]); x, y = xs[i] + sx * q, ys[i] + sy * q
                if x < 0 or y < 0 or x >= W - 1 or y >= H - 1: break
                lum = P[LV[s, 0] if cl[i] > .45 else LV[s, 1], int(y + .5), int(x + .5)]
                if lum > 0: tot += lum * math.exp(-hz / max(1.0, math.degrees(math.atan(DOME / d)))) * (d + 1.5) ** -2.5 * math.exp(-d / HAZE) * d * DD[s]
                jx, jy = int(x), int(y); fx, fy = x - jx, y - jy
                e = (E[jy, jx] * (1 - fx) + E[jy, jx + 1] * fx) * (1 - fy) + (E[jy + 1, jx] * (1 - fx) + E[jy + 1, jx + 1] * fx) * fy
                hz = max(hz, math.degrees(math.atan2(e - z0[i] - 2 - d * d / 12742 * 870, d * 1000)))
            out[i, a] = tot
    return out

class Sky:
    def __init__(s, raw, work, places):                        # places: OpenStreetMap entries {'t': tags, 'c': [lat, lon]}
        s.E = elevation(work); L, s.S = lights(raw); s.P = np.stack([uniform_filter(L, q, mode='constant') if q > 1 else L for q in SIZES]).astype(np.float32)
        s.own = np.clip(gaussian_filter(s.S, 0.6 / (PX * .48)) / .8, 0, 1)
        R = {'city': (3, 1), 'town': (1.5, .7), 'village': (1.2, .65), 'hamlet': (.8, .6)}   # km, strength: every settlement has some lights, seen by the satellite or not
        s.src = [(e['c'][0], e['c'][1], *R[e['t']['place']]) for e in places if e['t'].get('place') in R and e['t'].get('name')]
        s.src += [(e['c'][0], e['c'][1], .6, .8) for e in places if e['t'].get('amenity') == 'parking' and e['t'].get('access') == 'customers' or e['t'].get('lit') == 'yes']   # businesses and lit lots
        s.ref = s.walk(*pix([61.217, 61.19], [-149.89, -149.87])).sum(1).max()
    def walk(s, xs, ys):
        xs, ys = np.asarray(xs, float), np.asarray(ys, float); z0 = map_coordinates(s.E, [ys, xs], order=1, mode='nearest').astype(float)
        return walk(xs, ys, z0, coslat(ys), s.E, s.P, LV, DS, DD, PX, DOME, HAZE)
    def town(s, xs, ys):                                       # 0 to 1: how much you stand in a settlement's own light
        xs, ys = np.asarray(xs, float), np.asarray(ys, float); o = map_coordinates(s.own, [ys, xs], order=1, mode='nearest'); cl = coslat(ys); order = np.argsort(ys); sy = ys[order]
        for la, lo, r, a in s.src:
            px, py = pix(la, lo); w = 3 * r / (PX * .4); i = order[np.searchsorted(sy, py - w):np.searchsorted(sy, py + w)]
            i = i[np.abs(xs[i] - px) < w]
            if len(i): o[i] = np.maximum(o[i], a * np.exp(-((np.hypot(xs[i] - px, ys[i] - py) * PX * cl[i]) / r) ** 2))
        return o
    def at(s, xs, ys):                                         # darkness 0 (downtown Anchorage) to 1 (as dark as it gets), and the glow all round
        A = s.walk(xs, ys); lg = np.log10(np.maximum((A * NORTH).sum(1) / s.ref, 1e-9))
        return (1 - np.clip((lg - LOW) / (HIGH - LOW), 0, 1)) * (1 - TOWN * s.town(xs, ys)), A.sum(1) / s.ref
