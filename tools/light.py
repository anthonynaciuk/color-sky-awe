# Rebuild the light layer from NASA VIIRS (GIBS WMS): Black Marble 2016 for skyglow, City Lights 2012 for small towns: data/light.png (map glow) and the darkness grid
# in data/grids.js. Runs in GitHub Actions only when asked (commit message with [light], or manual run with light=true).
# Two parts: skyglow (lights spread with a Walker-like d^-2.5 falloff, drives the score) and local glow
# (each lit town's own lights, log-scaled, so small places like Moose Pass and Whittier still show).
# Needs: numpy, pillow.  Usage: python tools/light.py <site folder>
import sys, os, io, json, math, urllib.request
import numpy as np
from PIL import Image

ROOT = sys.argv[1] if len(sys.argv) > 1 else '.'
DATA = os.path.join(ROOT, 'data')
s = open(os.path.join(DATA, 'grids.js')).read().strip()
G = json.loads(s[s.index('=') + 1:].rstrip(';'))
X0, Y0, X1, Y1 = G['bbox']; GW, GH = G['grid']['w'], G['grid']['h']
W, H = 1000, 1548                                   # same as terrain.jpg
def wms(layer, time):
    url = ('https://gibs.earthdata.nasa.gov/wms/epsg3857/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0'
           '&LAYERS=%s&STYLES=&CRS=EPSG:3857&BBOX=%d,%d,%d,%d&WIDTH=%d&HEIGHT=%d&FORMAT=image/png&TIME=%s'
           % (layer, X0, Y0, X1, Y1, W, H, time))
    raw = urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'color-sky-awe-pilot/1.0'}), timeout=180).read()
    return np.asarray(Image.open(io.BytesIO(raw)).convert('RGB')).astype(float)
# Skyglow (and the score's darkness) from Black Marble 2016: bright towns only, as tuned in the first pilot.
a = wms('VIIRS_Black_Marble', '2016-01-01')
r, g, b = a[..., 0], a[..., 1], a[..., 2]
Y = 0.3 * r + 0.59 * g + 0.11 * b
w = np.clip((r - 0.85 * b) / (0.15 * b + 1), 0, 1)
L = (np.where(Y > 40, Y * w, 0) / 255.0) ** 2.2      # undo display gamma, roughly linear radiance
# Local glow (display only) from City Lights 2012, which keeps small towns: lights are warm, background blue-gray, r under ~28
c = wms('VIIRS_CityLights_2012', '2012-01-01')
Lr = np.clip(c[..., 0] - 28, 0, None) / 227.0 * np.clip((c[..., 0] - c[..., 2] + 30) / 60, 0, 1)
print('lit px: black marble', int((L > 0).sum()), 'city lights', int((Lr > 0.02).sum()))

px_km = (X1 - X0) / W / 1000 * math.cos(math.radians(61.1))
def fftconv(A, K):
    sh = (A.shape[0] + K.shape[0], A.shape[1] + K.shape[1])
    C = np.fft.irfft2(np.fft.rfft2(A, sh) * np.fft.rfft2(K, sh), sh)
    o = K.shape[0] // 2; return C[o:o + A.shape[0], o:o + A.shape[1]]
n = int(140 / px_km) + 1
yy, xx = np.mgrid[-n:n + 1, -n:n + 1]; d = np.hypot(xx, yy) * px_km
k = (d + 1.5) ** -2.5; k[d > 140] = 0
glow = np.maximum(fftconv(L, k), 0); glow /= glow.max()
lg = np.log10(np.maximum(glow, 1e-7))
sky = np.clip((lg - math.log10(0.012)) / (math.log10(0.5) - math.log10(0.012)), 0, 1)   # 0 dark .. 1 washed out
al_sky = np.clip((lg - math.log10(0.0015)) / (math.log10(0.5) - math.log10(0.0015)), 0, 1) ** 1.25
# local glow: each town's own lights (display only, gamma-encoded so small towns still show), blurred ~1 km
n2 = int(3 / px_km); y2, x2 = np.mgrid[-n2:n2 + 1, -n2:n2 + 1]; k2 = np.exp(-(np.hypot(x2, y2) * px_km / 1.0) ** 2); k2 /= k2.max()
loc = np.maximum(fftconv(Lr, k2), 0); loc /= np.percentile(loc[loc > 0], 99.5)
ll = np.log10(np.maximum(loc, 1e-6))
al_loc = np.clip((ll + 2.4) / 2.4, 0, 1) ** 0.8 * 0.6
al = np.maximum(al_sky, al_loc)
img = np.zeros((H, W, 4), np.uint8)
img[..., 0] = 255; img[..., 1] = (190 + 60 * al).astype(np.uint8); img[..., 2] = (60 + 150 * al ** 4).astype(np.uint8)
img[..., 3] = (al * 245).astype(np.uint8)
Image.fromarray(img, 'RGBA').save(os.path.join(DATA, 'light.png'), optimize=True)
dark = np.asarray(Image.fromarray((1 - sky).astype(np.float32)).resize((GW, GH), Image.BILINEAR))
G['dark'] = __import__('base64').b64encode(np.clip(np.round(dark * 250), 0, 255).astype(np.uint8).tobytes()).decode()
open(os.path.join(DATA, 'grids.js'), 'w').write('window.GRIDS=' + json.dumps(G, separators=(',', ':')) + ';\n')

def at(arr, lat, lon, rad=0):
    Xm = lon * 20037508.34 / 180; Ym = math.log(math.tan((90 + lat) * math.pi / 360)) * 6378137
    i = int((Xm - X0) / (X1 - X0) * W); j = int((Y1 - Ym) / (Y1 - Y0) * H)
    return float(arr[max(0, j - rad):j + rad + 1, max(0, i - rad):i + rad + 1].max())
for nm, la, lo in [('Anchorage', 61.217, -149.89), ('Wasilla', 61.581, -149.44), ('Talkeetna', 62.323, -150.113),
                   ('Willow', 61.747, -150.037), ('Girdwood', 60.961, -149.166), ('Whittier', 60.773, -148.684),
                   ('Moose Pass', 60.488, -149.369), ('Hope', 60.920, -149.640), ('Cooper Landing', 60.490, -149.83),
                   ('Seward', 60.104, -149.44), ('Hatcher Pass', 61.776, -149.335), ('Eklutna Lake', 61.41, -149.135), ('Sheep Mtn', 61.812, -147.505)]:
    print('%-15s lit %.4f  local alpha %.2f  sky alpha %.2f  dark %.2f' % (nm, at(Lr, la, lo, 4), at(al_loc, la, lo, 4), at(al_sky, la, lo), 1 - at(sky, la, lo)))
print('light.png', os.path.getsize(os.path.join(DATA, 'light.png')), 'bytes')
