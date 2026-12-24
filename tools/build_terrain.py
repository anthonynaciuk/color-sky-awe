# Terrain picture for the regions in data/regions.js: shaded relief (AWS Terrain Tiles) with lakes and rivers
# (ESA WorldCover 2021, class 80). Same look as Alaska's terrain.jpg. Also saves a wider elevation grid for the spot finder.
# Needs: numpy, scipy, pillow, rasterio.  Usage: python tools/build_terrain.py <site folder> <work folder> [region]
import sys, os, io, math, urllib.request, concurrent.futures as cf
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
import rasterio
from rasterio.warp import reproject, Resampling
from rasterio.transform import from_bounds
sys.path.insert(0, os.path.dirname(__file__)); from region_common import *

root, work = sys.argv[1], sys.argv[-1] if __name__ != '__main__' else sys.argv[2]; os.makedirs(work, exist_ok=True)
S = 1.5; TW, TH = int(MW * S), int(MH * S)

def tile(z, x, y):
    f = '%s/dem_%d_%d_%d.png' % (work, z, x, y)
    if not os.path.exists(f):
        b = urllib.request.urlopen('https://s3.amazonaws.com/elevation-tiles-prod/terrarium/%d/%d/%d.png' % (z, x, y), timeout=60).read(); open(f, 'wb').write(b)
    t = np.asarray(Image.open(f).convert('RGB')).astype(np.float32); return t[..., 0] * 256 + t[..., 1] + t[..., 2] / 256 - 32768

def dem(bbox, z):                                     # mosaic cropped to bbox, plus its exact bounds
    W = 2 * math.pi * R0; n = 2 ** z; f = lambda v: (v + W / 2) / W * n; g = lambda v: (W / 2 - v) / W * n
    xa, xb, ya, yb = int(f(bbox[0])), int(f(bbox[2])), int(g(bbox[3])), int(g(bbox[1]))
    jobs = [(x, y) for x in range(xa, xb + 1) for y in range(ya, yb + 1)]
    with cf.ThreadPoolExecutor(12) as ex: T = dict(zip(jobs, ex.map(lambda j: tile(z, *j), jobs)))
    m = np.block([[T[(x, y)] for x in range(xa, xb + 1)] for y in range(ya, yb + 1)])
    k = lambda v: v / n * W
    return m, [k(xa) - W / 2, W / 2 - k(yb + 1), k(xb + 1) - W / 2, W / 2 - k(ya)]

def water(bbox):
    os.environ.update(AWS_NO_SIGN_REQUEST='YES', GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR')
    (la0, lo0), (la1, lo1) = unmerc(bbox[0], bbox[1]), unmerc(bbox[2], bbox[3])
    dst = np.zeros((TH, TW), np.float32); T = from_bounds(*bbox, TW, TH)
    for la in range(int(math.floor(la0 / 3) * 3), int(math.ceil(la1)), 3):
        for lo in range(int(math.floor(lo0 / 3) * 3), int(math.ceil(lo1)), 3):
            u = '/vsicurl/https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N%02dW%03d_Map.tif' % (la, -lo)
            with rasterio.open(u) as src:
                f = src.overviews(1); lev = 1                          # 40 m overview is plenty here
                w = rasterio.windows.from_bounds(max(lo0, lo), max(la0, la), min(lo1, lo + 3), min(la1, la + 3), src.transform)
                h2, w2 = int(w.height / 4), int(w.width / 4)
                a = src.read(1, window=w, out_shape=(h2, w2)); t = src.window_transform(w) * rasterio.Affine.scale(w.width / w2, w.height / h2)
            tmp = np.zeros_like(dst); reproject((a == 80).astype(np.float32), tmp, src_transform=t, src_crs='EPSG:4326', dst_transform=T, dst_crs='EPSG:3857', resampling=Resampling.average)
            dst = np.maximum(dst, tmp)
    return dst

if __name__ == '__main__':
    for k, r in load(root).items():
        if len(sys.argv) > 3 and sys.argv[3] != k: continue
        os.makedirs(r['path'], exist_ok=True); b = r['bbox']
        e, eb = dem(b, r['demZoom'])
        e = np.asarray(Image.fromarray(e).transform((TW, TH), Image.AFFINE, ((b[2]-b[0])/TW/((eb[2]-eb[0])/e.shape[1]), 0, (b[0]-eb[0])/((eb[2]-eb[0])/e.shape[1]), 0, (b[3]-b[1])/TH/((eb[3]-eb[1])/e.shape[0]), (eb[3]-b[3])/((eb[3]-eb[1])/e.shape[0])), Image.BILINEAR))
        if r['relief'] > 1: e = gaussian_filter(e, 1.5)
        cell = (b[2] - b[0]) / TW * r['cos']; gy, gx = np.gradient(e * r['relief'], cell)
        az, alt = math.radians(315), math.radians(40); slope = np.arctan(np.hypot(gx, gy)); asp = np.arctan2(-gx, gy)
        hs = np.clip(np.sin(alt) * np.cos(slope) + np.cos(alt) * np.sin(slope) * np.cos(az - asp), 0, 1)
        v = 14 + 92 * hs ** 2.2                               # same gray as Alaska's map on flat ground
        C = r['contour']; fr = (e / C) % 1; g0 = np.hypot(*np.gradient(e)) / C                    # contour about one pixel wide
        v = np.where(np.minimum(fr, 1 - fr) < np.maximum(0.6 * g0, 1e-6), v + 9, v)
        wt = water(b); rgb = np.stack([v, v * 1.02, v * 1.08 + 1], -1)
        lake = np.array([4, 9, 14.]); rgb = rgb * (1 - wt[..., None]) + lake * wt[..., None]
        edge = np.abs(wt - gaussian_filter(wt, 1.2)); rgb += (edge * 90)[..., None] * np.array([.5, .75, 1])
        Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8)).save(r['path'] + 'terrain.jpg', quality=82)
        print(k, b, 'elev', int(e.min()), int(e.max()), 'water %.3f' % wt.mean(), os.path.getsize(r['path'] + 'terrain.jpg'))
