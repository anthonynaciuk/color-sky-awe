# Light layer for the regions in data/regions.js, from the same NASA night-light pictures as Alaska's (the first light layer (tools/build_alaska.py)).
# Lights up to 140 km outside the map count too, and brightness is measured against downtown Anchorage, so a small
# town looks small. Writes light.png, the darkness grid (grids.js) and north.npy .
# Needs: numpy, scipy, pillow.  Usage: python tools/build_light.py <site folder> <folder with or for the raw pictures>
import sys, os, io, json, math, base64, urllib.request
import numpy as np
from PIL import Image
from scipy.signal import fftconvolve
from scipy.ndimage import map_coordinates, gaussian_filter
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from region_common import *
root, raw = sys.argv[1], sys.argv[2]; os.makedirs(raw, exist_ok=True)
AK = [-16898299, 8267349, -16391795, 9051378]
PAD = 145.0

def picture(name, layer, day, box, w, h):
    f = '%s/%s_%s.png' % (raw, name, layer)
    if not os.path.exists(f):
        u = ('https://gibs.earthdata.nasa.gov/wms/epsg3857/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&LAYERS=%s&STYLES=&CRS=EPSG:3857'
             '&BBOX=%d,%d,%d,%d&WIDTH=%d&HEIGHT=%d&FORMAT=image/png&TIME=%s' % ((layer,) + tuple(box) + (w, h, day)))
        open(f, 'wb').write(urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'color-sky-awe-pilot/1.0'}), timeout=180).read())
    return np.asarray(Image.open(f).convert('RGB')).astype(float)

def radiance(a):                                      # same steps as the first light layer (tools/build_alaska.py)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]; Y = 0.3 * r + 0.59 * g + 0.11 * b
    return (np.where(Y > 40, Y * np.clip((r - 0.85 * b) / (0.15 * b + 1), 0, 1), 0) / 255.0) ** 2.2
def kernel(km, sector=False):
    n = int(140 / km) + 1; yy, xx = np.mgrid[-n:n + 1, -n:n + 1]; d = np.hypot(xx, yy) * km
    k = (d + 1.5) ** -2.5; k[d > 140] = 0
    if sector:                                        # lights within 45 degrees of north. Convolution flips: a light north of us sits at +y offset
        k = k * (yy > 0) * (np.abs(xx) <= yy); k *= 4
    return k * km * km                                # per square km, so pictures of different sharpness compare
if __name__ == '__main__':
    a = radiance(picture('alaska', 'VIIRS_Black_Marble', '2016-01-01', AK, 1000, 1548)); km = (AK[2] - AK[0]) / 1000 / 1000 * math.cos(math.radians(61.1))
    REF = fftconvolve(a, kernel(km), 'same').max(); print('reference (Anchorage)', REF, 'px km', km)
    SKY = lambda g: np.clip((np.log10(np.maximum(g, 1e-7)) - math.log10(0.012)) / (math.log10(0.5) - math.log10(0.012)), 0, 1)
    for k, r in load(root).items():
        x, y = (r['bbox'][0] + r['bbox'][2]) / 2, (r['bbox'][1] + r['bbox'][3]) / 2
        p = (r['radiusKm'] * 1.25 + PAD) * 1000 / r['cos']; n = int(2 * p * r['cos'] / 500); box = [x - p, y - p, x + p, y + p]; km = 2 * p / n / 1000 * r['cos']
        L = radiance(picture(k, 'VIIRS_Black_Marble', '2016-01-01', box, n, n)); c = picture(k, 'VIIRS_CityLights_2012', '2012-01-01', box, n, n)
        glow = np.maximum(fftconvolve(L, kernel(km), 'same'), 0) / REF; north = np.maximum(fftconvolve(L, kernel(km, True), 'same'), 0) / REF
        def crop(A, w, h, order=1):
            b = r['bbox']; X = b[0] + (np.arange(w) + .5) / w * (b[2] - b[0]); Y = b[3] - (np.arange(h) + .5) / h * (b[3] - b[1])
            return map_coordinates(A, np.meshgrid((box[3] - Y) / (2 * p) * n - .5, (X - box[0]) / (2 * p) * n - .5, indexing='ij'), order=order, mode='nearest')
        # local glow of each town's own lights, display only
        Lr = np.clip(c[..., 0] - 28, 0, None) / 227.0 * np.clip((c[..., 0] - c[..., 2] + 30) / 60, 0, 1)
        loc = gaussian_filter(Lr, 1.1 / km) / 0.95
        g, l = np.maximum(crop(glow, MW, MH), 1e-7), np.maximum(crop(loc, MW, MH), 1e-6)
        al_sky = np.clip((np.log10(g) - math.log10(0.0015)) / (math.log10(0.5) - math.log10(0.0015)), 0, 1) ** 1.25
        al = np.maximum(al_sky, np.clip((np.log10(l) + 1.5) / 1.5, 0, 1) * 0.42)                 # softer than Alaska's: the prairie has a village every few km
        img = np.zeros((MH, MW, 4), np.uint8); img[..., 0] = 255; img[..., 1] = 190 + 60 * al; img[..., 2] = 60 + 150 * al ** 4; img[..., 3] = al * 245
        Image.fromarray(img, 'RGBA').save(r['path'] + 'light.png', optimize=True)
        dark = 1 - SKY(crop(glow, r['gw'], r['gh']))
        np.save('%s/%s_glow.npy' % (raw, k), np.stack([crop(glow, MW, MH), crop(north, MW, MH), crop(loc, MW, MH)]).astype(np.float32))
        f = r['path'] + 'grids.js'; G = {}
        if os.path.exists(f): s = open(f).read(); G = json.loads(s[s.index('=') + 1:].strip().rstrip(';'))
        G.update(grid={'w': r['gw'], 'h': r['gh']}, bbox=r['bbox'], dark=base64.b64encode(np.round(dark * 250).astype(np.uint8).tobytes()).decode())
        open(f, 'w').write('window.GRIDS=' + json.dumps(G, separators=(',', ':')) + ';\n')
        la, lo = r['center']; mx_, my_ = merc(la, lo); b = r['bbox']; i, j = int((mx_ - b[0]) / (b[2] - b[0]) * MW), int((b[3] - my_) / (b[3] - b[1]) * MH)
        gg = crop(glow, MW, MH); print(k, 'town glow %.4f dark %.2f; map dark min %.2f median %.2f' % (gg[j, i], 1 - SKY(gg[j, i]), dark.min(), np.median(dark)))
        for d in (10, 20, 30, 45): 
            q = int(d / (r['radiusKm'] * 2.2) * MW); print('  %d km N/S/E/W dark' % d, [round(float(1 - SKY(gg[max(0,min(MH-1,j + u * q)), max(0,min(MW-1,i + v * q))])), 2) for u, v in ((-1, 0), (1, 0), (0, 1), (0, -1))])
