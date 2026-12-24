# Cloud refresh for the regions in data/regions.js (Revelstoke, Edmonton). Runs in GitHub Actions with refresh.py.
# Source: Environment and Climate Change Canada, MSC Datamart, total cloud cover. Finest model first:
#   HRDPS 2.5 km to 48 h, RDPS 10 km to 84 h, GDPS 15 km, every 3 hours, after that (marked rough in the app).
# Licence: https://eccc-msc.github.io/open-data/licence/readme_en (commercial use allowed, source must be named).
# Only night hours are fetched. If the live site already has the newest model runs, its files are reused.
# Writes data/<region>/clouds.png (one frame per hour, stacked) and the frame times in data/<region>/grids.js.
# Needs: numpy, scipy, pygrib, pillow.  Usage: python tools/refresh_canada.py <site folder>
import sys, os, re, io, json, time, datetime as dt, urllib.request, concurrent.futures as cf
from zoneinfo import ZoneInfo
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from region_common import *

ROOT = sys.argv[1] if len(sys.argv) > 1 else '.'
LIVE = 'https://anthonynaciuk.github.io/color-sky-awe/'
UA = {'User-Agent': 'color-sky-awe-pilot/1.0'}
NOW = dt.datetime.now(dt.timezone.utc).replace(tzinfo=None, microsecond=0)
HOUR = dt.timedelta(hours=1)
MODELS = [  # name, folder, file name after the run time, last hour, smoothing in km
    ('HRDPS', 'model_hrdps/continental/2.5km', 'MSC_HRDPS_TCDC_Sfc_RLatLon0.0225', 48, 2.5),
    ('RDPS', 'model_rdps/10km', 'MSC_RDPS_TotalCloudCover_Sfc_RLatLon0.09', 84, 0),
    ('GDPS', 'model_gdps/15km', 'MSC_GDPS_TotalCloudCover_Sfc_LatLon0.15', 240, 0)]

def get(url, timeout=60, tries=3):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r: return r.read()
        except Exception:
            if i == tries - 1: raise
            time.sleep(2 + 3 * i)

def url(folder, stem, run, h):
    day = 'today' if run.date() == NOW.date() else run.strftime('%Y%m%d') + '/WXO-DD'
    return 'https://dd.weather.gc.ca/%s/%s/%02d/%03d/%s_%s_PT%03dH.grib2' % (day, folder, run.hour, h, run.strftime('%Y%m%dT%HZ'), stem, h)

def newest(folder, stem, last):                      # newest run whose last file is already there
    run = NOW.replace(minute=0, second=0); run -= dt.timedelta(hours=run.hour % 6)
    for _ in range(7):
        try:
            with urllib.request.urlopen(urllib.request.Request(url(folder, stem, run, last), headers=UA, method='HEAD'), timeout=30) as r:
                if int(r.headers.get('Content-Length', 0)) > 10000: return run
        except Exception: pass
        run -= 6 * HOUR
    return None

def read_grids(path_or_bytes):
    s = path_or_bytes.decode() if isinstance(path_or_bytes, bytes) else open(path_or_bytes).read()
    return json.loads(s[s.index('=') + 1:].strip().rstrip(';'))

def save(r, G, png):
    open(r['path'] + 'clouds.png', 'wb').write(png)
    open(r['path'] + 'grids.js', 'w').write('window.GRIDS=' + json.dumps(G, separators=(',', ':')) + ';\n')

FIELDS = ('frames', 'roughFrom', 'cloudsIssued', 'cloudRuns')
def from_live(regs, runs=None):                      # reuse what is published. runs=None: take it whatever its age
    got = {}
    for k, r in regs.items():
        L = read_grids(get(LIVE + r['dir'] + 'grids.js')); G = read_grids(r['path'] + 'grids.js')
        if L['bbox'] != G['bbox'] or L['grid'] != G['grid'] or not L.get('frames'): return False
        if runs and L.get('cloudRuns') != runs: return False
        png = get(LIVE + r['dir'] + 'clouds.png')
        if Image.open(io.BytesIO(png)).size != (r['gw'], r['gh'] * len(L['frames'])): return False
        G.update({f: L.get(f) for f in FIELDS}, updated=NOW.strftime('%Y-%m-%dT%H:%M:%SZ') if runs else L.get('updated')); got[k] = (r, G, png)
    for a in got.values(): save(*a)
    return True

def refresh(regs):
    import pygrib
    from scipy.spatial import Delaunay
    from scipy.interpolate import LinearNDInterpolator
    from scipy.ndimage import gaussian_filter
    runs = {m[0]: newest(m[1], m[2], m[3]) for m in MODELS}
    if not runs['GDPS'] or not (runs['HRDPS'] or runs['RDPS']): raise RuntimeError('no complete model runs: %s' % runs)
    tag = ' '.join('%s %s' % (n, t.strftime('%d%HZ')) for n, t in runs.items() if t)
    try:
        if from_live(regs, tag): print('Canada clouds: live site already has', tag); return
    except Exception as e: print('Canada clouds: nothing to reuse (%s)' % e)

    zones = [ZoneInfo(r['tz']) for r in regs.values()]
    night = lambda t, wide=0: any((h := t.replace(tzinfo=dt.timezone.utc).astimezone(z).hour) >= 16 - wide or h <= 8 + wide for z in zones)
    jobs, t, end = [], NOW.replace(minute=0, second=0) - HOUR, NOW + dt.timedelta(hours=128)
    while t <= end:
        for i, (n, folder, stem, last, sm) in enumerate(MODELS):
            h = int((t - runs[n]) / HOUR) if runs[n] else -1
            if 1 <= h <= last:
                if (h % 3 == 0 and night(t, 3)) if n == 'GDPS' else night(t): jobs.append((t, i, h))
                break
        t += HOUR
    def fetch(j):
        t, i, h = j; n, folder, stem, last, sm = MODELS[i]
        for i2 in range(i, len(MODELS)):              # a missing file falls back to the next model
            n, folder, stem, last, sm = MODELS[i2]
            if not runs[n]: continue
            try: return t, i2, get(url(folder, stem, runs[n], int((t - runs[n]) / HOUR)))
            except Exception as e: err = e
        print('missing', t, err); return None
    with cf.ThreadPoolExecutor(8) as ex: got = [g for g in ex.map(fetch, jobs) if g]
    print('Canada clouds: %s, %d of %d hours, %.0f MB' % (tag, len(got), len(jobs), sum(len(g[2]) for g in got) / 1e6))
    if len(got) < 0.8 * len(jobs): raise RuntimeError('too many missing hours')

    target = {}
    for k, r in regs.items():
        b = r['bbox']; X = b[0] + (np.arange(r['gw']) + .5) / r['gw'] * (b[2] - b[0]); Y = b[3] - (np.arange(r['gh']) + .5) / r['gh'] * (b[3] - b[1])
        target[k] = np.meshgrid(X, Y)
    tri, frames = {}, {k: [] for k in regs}
    for t, i, raw in got:
        g = pygrib.fromstring(raw); v = np.ma.filled(g.values.astype(float), np.nan)
        assert g.validDate == t, (g.validDate, t)
        for k, r in regs.items():
            if (i, k) not in tri:
                la, lo = g.latlons(); lo = (lo + 180) % 360 - 180; x, y = merc(np.clip(la, -85, 85), lo); b = r['bbox']; m = 40000 / r['cos']
                idx = np.nonzero(((x > b[0] - m) & (x < b[2] + m) & (y > b[1] - m) & (y < b[3] + m)).ravel())[0]
                tri[i, k] = (idx, Delaunay(np.c_[x.ravel()[idx], y.ravel()[idx]]))
            idx, T = tri[i, k]; f = LinearNDInterpolator(T, v.ravel()[idx])(target[k][0], target[k][1])
            if np.isnan(f).any(): raise RuntimeError('holes in %s %s %s' % (MODELS[i][0], t, k))
            cell = (r['bbox'][2] - r['bbox'][0]) / r['gw'] / 1000 * r['cos']
            if MODELS[i][4]: f = gaussian_filter(f, MODELS[i][4] / cell, mode='nearest')
            frames[k].append(np.clip(np.round(f), 0, 100).astype(np.uint8))
    rough = [t for t, i, _ in got if i == 2]
    first = runs['HRDPS'] or runs['RDPS']
    for k, r in regs.items():
        o = io.BytesIO(); Image.fromarray(np.vstack(frames[k])).save(o, 'PNG', optimize=True); G = read_grids(r['path'] + 'grids.js')
        G.update(frames=[t.strftime('%Y-%m-%dT%H:%MZ') for t, _, _ in got], roughFrom=(rough[0] - HOUR).strftime('%Y-%m-%dT%H:%MZ') if rough else None,
                 cloudsIssued=first.strftime('%Y-%m-%dT%H:%M:%SZ'), cloudRuns=tag, updated=NOW.strftime('%Y-%m-%dT%H:%M:%SZ'))
        save(r, G, o.getvalue())
        by = {}
        for (t, i, _), f in zip(got, frames[k]): by.setdefault((MODELS[i][0], t.strftime('%d')), []).append(f.mean())
        print(' ', k, len(frames[k]), 'frames,', len(o.getvalue()), 'bytes; mean cover', {' '.join(a): round(float(np.mean(b))) for a, b in by.items()})

if __name__ == '__main__':
    regs = load(ROOT)
    try: refresh(regs)
    except Exception as e:
        print('Canada cloud refresh failed:', repr(e))
        try: print('kept the live site\'s clouds:', from_live(regs))
        except Exception as e2: print('and the live copy could not be read, keeping the committed files:', repr(e2))
        sys.exit(1)
