# The light and darkness parts are now made by tools/build_dark_alaska.py, which knows about mountains; run this one with "terrain" only.
# Builds the map pictures and the darkness grid for Alaska: data/terrain.webp, data/light.webp, and grid, bbox and dark in data/grids.js.
# The map is the first pilot's box (59.4 to 62.8 N, 151.8 to 147.25 W) doubled to the north and to the east, at the same detail.
# Same recipe as tools/process.py (terrain) and the first light layer. The NASA pictures come from GIBS WMS (see tools/build_light.py),
# VIIRS_Black_Marble 2016-01-01 and VIIRS_CityLights_2012 2012-01-01, for the bounds below at 2000x3316. Inside the first box, light and darkness are the old values, untouched.
# Needs: numpy, scipy, pillow.  Usage: python tools/build_alaska.py <site folder> <folder with the two NASA pictures> <folder with the old light.png and grids.js> <work folder>
import sys, os, json, math, base64, urllib.request, concurrent.futures as cf
import numpy as np
from PIL import Image
from scipy.signal import fftconvolve
root, raw, old, work = sys.argv[1:5]; os.makedirs(work, exist_ok=True)
R0 = 6378137.0; HALF = math.pi * R0
OX0, OY0, OX1, OY1 = -16898299, 8267349, -16391795, 9051378; OGW, OGH, OW, OH = 100, 155, 1000, 1548
GW, GH = 200, 332                                     # 66.2 N, 142.7 W: twice the degrees each way
X0, Y0 = OX0, OY0; X1 = OX0 + 2 * (OX1 - OX0); Y1 = round(OY0 + GH * (OY1 - OY0) / OGH)
W, H = 2000, round(OH / OGH * GH)                     # 3316
lat_px = np.degrees(2 * np.arctan(np.exp((Y1 - (np.arange(H) + .5) / H * (Y1 - Y0)) / R0)) - math.pi / 2)
ramp = np.clip((lat_px - 62.8) / 0.6, 0, 1)           # the old box used one scale (61.1 N) throughout; ease into the true one north of it
cosl = (1 - ramp) * math.cos(math.radians(61.1)) + ramp * np.cos(np.radians(lat_px))
def load(p):
    s = open(p).read(); return json.loads(s[s.index('=') + 1:].strip().rstrip(';'))

def terrain():
    z = 9; n = 2 ** z; tx = lambda X: (X + HALF) / (2 * HALF) * n; ty = lambda Y: (HALF - Y) / (2 * HALF) * n
    xa, xb, ya, yb = int(tx(X0)), int(tx(X1)), int(ty(Y1)), int(ty(Y0))
    def tile(j):
        f = '%s/ak_%d_%d.png' % (work, *j)
        if not os.path.exists(f): b = urllib.request.urlopen('https://s3.amazonaws.com/elevation-tiles-prod/terrarium/%d/%d/%d.png' % (z, *j), timeout=60).read(); open(f, 'wb').write(b)
        t = np.asarray(Image.open(f).convert('RGB')).astype(np.float32); return t[..., 0] * 256 + t[..., 1] + t[..., 2] / 256 - 32768
    jobs = [(x, y) for x in range(xa, xb + 1) for y in range(ya, yb + 1)]
    with cf.ThreadPoolExecutor(12) as ex: T = dict(zip(jobs, ex.map(tile, jobs)))
    m = np.block([[T[(x, y)] for x in range(xa, xb + 1)] for y in range(ya, yb + 1)])
    e = np.asarray(Image.fromarray(m).crop(((tx(X0) - xa) * 256, (ty(Y1) - ya) * 256, (tx(X1) - xa) * 256, (ty(Y0) - ya) * 256)).resize((W, H), Image.BILINEAR))
    np.save(work + '/ak_elev.npy', e)
    gy, gx = np.gradient(e); cell = (X1 - X0) / W * cosl[:, None]; gy, gx = gy / cell, gx / cell
    az, alt = math.radians(315), math.radians(40); slope = np.arctan(np.hypot(gx, gy)); aspect = np.arctan2(-gx, gy)
    hs = np.clip(np.sin(alt) * np.cos(slope) + np.cos(alt) * np.sin(slope) * np.cos(az - aspect), 0, 1)
    land = e > 1; v = np.where(land, 5 + 52 * hs ** 2.2, 2)
    fr = (e / 500) % 1; edge = (np.minimum(fr, 1 - fr) < 0.012 * np.maximum(1, np.hypot(gx, gy) * 30)) & land & (e > 250); v = np.where(edge, v + 11, v)
    v = np.where(land, v + 26, v)                     # process.py lifts all land by 26; keep that look
    rgb = np.stack([v, v * 1.02, v * 1.08 + np.where(land, 0, 6)], -1)
    Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8)).save(root + '/data/terrain.webp', quality=84, method=6)
    print('terrain', (W, H), os.path.getsize(root + '/data/terrain.webp'))

def light():
    pic = lambda l: np.asarray(Image.open('%s/%s.png' % (raw, l)).convert('RGB')).astype(float)
    a = pic('VIIRS_Black_Marble'); r, g, b = a[..., 0], a[..., 1], a[..., 2]; Y = 0.3 * r + 0.59 * g + 0.11 * b
    L = (np.where(Y > 40, Y * np.clip((r - 0.85 * b) / (0.15 * b + 1), 0, 1), 0) / 255.0) ** 2.2
    c = pic('VIIRS_CityLights_2012'); Lr = np.clip(c[..., 0] - 28, 0, None) / 227.0 * np.clip((c[..., 0] - c[..., 2] + 30) / 60, 0, 1)
    px = (X1 - X0) / W / 1000; box = (slice(H - OH, H), slice(0, OW))
    def glow_at(cs):                                  # lights spread d^-2.5, for the map scale at one latitude
        km = px * cs; n = int(140 / km) + 1; yy, xx = np.mgrid[-n:n + 1, -n:n + 1]; d = np.hypot(xx, yy) * km
        k = (d + 1.5) ** -2.5; k[d > 140] = 0; return np.maximum(fftconvolve(L, k, 'same'), 0) * (cs / math.cos(math.radians(61.1))) ** 2, fftconvolve(L, k * (yy > 0) * (np.abs(xx) <= yy) * 4, 'same') * (cs / math.cos(math.radians(61.1))) ** 2
    lats = [61.1, 63.5, 65.0, 66.2]; G = [glow_at(math.cos(math.radians(q))) for q in lats]
    def mix(i):
        out = np.zeros((H, W)); pos = np.interp(lat_px, lats, range(len(lats))); pos = np.where(lat_px < 62.8, 0, pos * ramp)
        for q in range(len(lats)): out += np.clip(1 - np.abs(pos - q), 0, 1)[:, None] * G[q][i]
        return np.maximum(out, 0)
    glow, north = mix(0), mix(1); ref = glow.max(); glow /= ref; north /= ref
    lg = np.log10(np.maximum(glow, 1e-7)); q = lambda lo: math.log10(lo)
    sky = np.clip((lg - q(0.012)) / (q(0.5) - q(0.012)), 0, 1); al_sky = np.clip((lg - q(0.0015)) / (q(0.5) - q(0.0015)), 0, 1) ** 1.25
    km = px * math.cos(math.radians(61.1)); n2 = int(3 / km); y2, x2 = np.mgrid[-n2:n2 + 1, -n2:n2 + 1]; k2 = np.exp(-(np.hypot(x2, y2) * km) ** 2)
    loc = np.maximum(fftconvolve(Lr, k2 / k2.max(), 'same'), 0); lo = loc[box]; loc /= np.percentile(lo[lo > 1e-9], 99.5)
    al_loc = np.clip((np.log10(np.maximum(loc, 1e-6)) + 2.4) / 2.4, 0, 1) ** 0.8 * 0.6; al = np.maximum(al_sky, al_loc)
    img = np.zeros((H, W, 4), np.uint8); img[..., 0] = 255; img[..., 1] = 190 + 60 * al; img[..., 2] = 60 + 150 * al ** 4; img[..., 3] = al * 245
    o = np.asarray(Image.open(old + '/light.png').convert('RGBA')); mine = img[box].astype(int)
    print('old box: glow opacity differs by mean %.2f, max %d of 255' % (np.abs(mine[..., 3] - o[..., 3]).mean(), np.abs(mine[..., 3] - o[..., 3].astype(int)).max()))
    img[box] = o; img[img[..., 3] == 0] = 0           # see-through pixels all alike: smaller file
    Image.fromarray(img, 'RGBA').save(root + '/data/light.webp', lossless=True, method=6)
    dark = np.clip(np.round(np.asarray(Image.fromarray((1 - sky).astype(np.float32)).resize((GW, GH), Image.BILINEAR)) * 250), 0, 250).astype(np.uint8).copy()
    O = load(old + '/grids.js'); od = np.frombuffer(base64.b64decode(O['dark']), np.uint8).reshape(OGH, OGW)
    print('old box: darkness differs by max', np.abs(dark[GH - OGH:, :OGW].astype(int) - od).max(), 'of 250'); dark[GH - OGH:, :OGW] = od
    json_ = {'grid': {'w': GW, 'h': GH}, 'bbox': [X0, Y0, X1, Y1], 'dark': base64.b64encode(dark.tobytes()).decode()}
    open(root + '/data/grids.js', 'w').write('window.GRIDS=' + json.dumps(json_, separators=(',', ':')) + ';\n')
    np.save(work + '/ak_glow.npy', np.stack([glow, north, loc]).astype(np.float32))
    print('light', os.path.getsize(root + '/data/light.webp'))
    def at(A, la, lo): return float(A[int((Y1 - math.log(math.tan(math.pi / 4 + math.radians(la) / 2)) * R0) / (Y1 - Y0) * H), int((math.radians(lo) * R0 - X0) / (X1 - X0) * W)])
    for nm, la, lo_ in [('Anchorage', 61.217, -149.89), ('Fairbanks', 64.84, -147.72), ('North Pole', 64.75, -147.35), ('Eielson', 64.67, -147.07), ('Ester', 64.85, -148.01), ('Nenana', 64.56, -149.09), ('Healy', 63.86, -148.97), ('Delta Jct', 64.04, -145.73), ('Tok', 63.34, -142.99), ('Glennallen', 62.11, -145.55), ('Valdez', 61.13, -146.35), ('Cordova', 60.54, -145.76), ('Chena Hot Springs', 65.05, -146.06), ('McCarthy', 61.43, -142.92)]:
        print('  %-18s dark %.2f  town light %.2f' % (nm, 1 - at(sky, la, lo_), at(al_loc, la, lo_)))

if 'light' not in sys.argv[5:]: terrain()
if 'terrain' not in sys.argv[5:]: light()
