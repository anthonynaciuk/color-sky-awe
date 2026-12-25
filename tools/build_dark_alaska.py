# Darkness grid (dark in data/grids.js) and light picture (data/light.webp) for Alaska, with mountains blocking city glow (tools/glow.py).
# Usage: python tools/build_dark_alaska.py <site folder> <folder with the two NASA pictures and pois.json.gz> <work folder>
import sys, os, json, gzip, math, base64
import numpy as np
from PIL import Image
from scipy.signal import fftconvolve
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from glow import *
root, raw, work = sys.argv[1:4]
sky = Sky(raw, work, json.load(gzip.open(raw + '/pois.json.gz')))
yy, xx = np.mgrid[.5:H:2, .5:W:2]; d, g = sky.at(xx.ravel(), yy.ravel()); d, g = d.reshape(xx.shape), g.reshape(xx.shape)   # every second pixel
f = root + '/data/grids.js'; s = open(f).read(); G = json.loads(s[s.index('=') + 1:].strip().rstrip(';')); gw, gh = G['grid']['w'], G['grid']['h']
dark = np.asarray(Image.fromarray(d.astype(np.float32)).resize((gw, gh), Image.BOX))
G['dark'] = base64.b64encode(np.round(np.clip(dark, 0, 1) * 250).astype(np.uint8).tobytes()).decode()
# a map cell is 2.5 km wide, wider than a small town: keep the darkness in the middle of each settlement on its own
C = [(e['c'][0], e['c'][1]) for e in json.load(gzip.open(raw + '/pois.json.gz')) if e['t'].get('place') in ('city', 'town', 'village', 'hamlet') and e['t'].get('name')]
t, _ = sky.at(*pix([c[0] for c in C], [c[1] for c in C])); G['towns'] = [[round(la, 3), round(lo, 3), round(float(v), 2)] for (la, lo), v in zip(C, t) if v < .9]
open(f, 'w').write('window.GRIDS=' + json.dumps(G, separators=(',', ':')) + ';\n')
# the picture: sky glow, plus a soft spot on each town's own lights (same look as before)
lg = np.log10(np.maximum(np.asarray(Image.fromarray(g.astype(np.float32)).resize((W, H), Image.BILINEAR)), 1e-7)); lo, hi = math.log10(0.0015), math.log10(0.5)
al = np.clip((lg - lo) / (hi - lo), 0, 1) ** 1.25
km = PX * math.cos(math.radians(61.1)); n = int(3 / km); y2, x2 = np.mgrid[-n:n + 1, -n:n + 1]; k = np.exp(-(np.hypot(x2, y2) * km) ** 2)
loc = np.maximum(fftconvolve(sky.S, k / k.max(), 'same'), 0); box = loc[H - 1548:, :1000]; loc /= np.percentile(box[box > 1e-9], 99.5)
al = np.maximum(al, np.clip((np.log10(np.maximum(loc, 1e-6)) + 2.4) / 2.4, 0, 1) ** 0.8 * 0.6)
img = np.zeros((H, W, 4), np.uint8); img[..., 0] = 255; img[..., 1] = 190 + 60 * al; img[..., 2] = 60 + 150 * al ** 4; img[..., 3] = al * 245
img[img[..., 3] == 0] = 0; Image.fromarray(img, 'RGBA').save(root + '/data/light.webp', lossless=True, method=6)
print('light.webp', os.path.getsize(root + '/data/light.webp'))
