# ECMWF's total cloud cover over Alaska, the second opinion next to the National Weather Service. Used by refresh.py.
# Source: ECMWF open data (CC BY 4.0, commercial use allowed, ECMWF must be named), IFS, 0.25 degree, every 3 hours to 144 h.
# A run is out 6.5 to 7.5 hours after its start time. Only the cloud part of each file is fetched, about 0.5 MB per step.
import json, time, random, base64, datetime as dt, urllib.request, urllib.error, concurrent.futures as cf
import numpy as np

HOSTS = ['https://storage.googleapis.com/ecmwf-open-data', 'https://ecmwf-forecasts.s3.amazonaws.com']
NORTH, WEST, STEP, H, W = 67.0, -153.0, 0.25, 33, 49          # rows go south, columns go east
LAST = 144

def get(url, span=None, tries=6):                             # Amazon's copy often answers 503 (too many readers), so wait and ask again
    req = urllib.request.Request(url, headers={'User-Agent': 'color-sky-awe-pilot/1.0', **({'Range': 'bytes=%d-%d' % span} if span else {})})
    for i in range(tries):
        try:
            with urllib.request.urlopen(req, timeout=40) as r:
                if span and r.status != 206: raise RuntimeError('no byte range')
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code in (403, 404) or i == tries - 1: raise
        except Exception:
            if i == tries - 1: raise
        time.sleep(random.uniform(0.5, 1.5) * 2 ** i)

def base(host, run, h): return '%s/%s/ifs/0p25/oper/%s0000-%dh-oper-fc' % (host, run.strftime('%Y%m%d/%Hz'), run.strftime('%Y%m%d%H'), h)

def newest(now):                                              # (host, run) of the newest run that is complete
    run = now.replace(minute=0, second=0, microsecond=0); run -= dt.timedelta(hours=run.hour % 6)
    for k in range(6):
        for host in HOSTS:
            try: get(base(host, run, LAST) + '.index', tries=4); return host, run
            except Exception: pass
        run -= dt.timedelta(hours=6)
    raise RuntimeError('ECMWF: no run found')

def step(host, run, h):
    import pygrib
    for line in get(base(host, run, h) + '.index').decode().splitlines():
        j = json.loads(line)
        if j['param'] != 'tcc': continue
        g = pygrib.fromstring(get(base(host, run, h) + '.grib2', (j['_offset'], j['_offset'] + j['_length'] - 1)))
        t = run + dt.timedelta(hours=h)
        if g.validDate != t: raise RuntimeError('ECMWF: wrong time in the file')
        v = np.ma.filled(g.values.astype(float), np.nan); la, lo = g.latlons()
        if v.shape != (721, 1440) or abs(la[0, 0] - 90) > 1e-6: raise RuntimeError('ECMWF: unexpected grid')
        r0 = round((90 - NORTH) / STEP); c0 = round(((WEST - lo[0, 0]) % 360) / STEP)
        v = v[r0:r0 + H, c0:c0 + W] * 100                     # the file counts from 0 to 1
        if not np.isfinite(v).all() or v.min() < -1 or v.max() > 101: raise RuntimeError('ECMWF: values out of range')
        return t, np.clip(np.round(v), 0, 100).astype(np.uint8)
    raise RuntimeError('ECMWF: no cloud cover at %d h' % h)

def step_any(host, run, h):                                   # the other copy if the first one gives up
    try: return step(host, run, h)
    except Exception:
        for other in HOSTS:
            if other != host:
                try: return step(other, run, h)
                except Exception: pass
        raise

def fetch(now):                                               # {run, times, frames: H x W arrays of cloud %}
    host, run = newest(now); h0 = max(0, int((now - run).total_seconds() // 3600 // 3 * 3) - 3)
    with cf.ThreadPoolExecutor(6) as ex: got = list(ex.map(lambda h: step_any(host, run, h), range(h0, LAST + 1, 3)))
    return {'run': run, 'times': [t for t, _ in got], 'frames': [a for _, a in got]}

def at(E, t, lat, lon):                                       # cloud % at a time and at points, or None outside the forecast
    T = E['times']
    if t < T[0] or t > T[-1]: return None
    i = max(k for k, x in enumerate(T) if x <= t); j = min(i + 1, len(T) - 1)
    w = 0 if i == j else (t - T[i]) / (T[j] - T[i])
    a = E['frames'][i] * (1 - w) + E['frames'][j] * w
    y, x = np.clip((NORTH - lat) / STEP, 0, H - 1.001), np.clip((lon - WEST) / STEP, 0, W - 1.001)
    r, c = np.floor(y).astype(int), np.floor(x).astype(int); u, v = x - c, y - r
    return (a[r, c] * (1 - u) + a[r, c + 1] * u) * (1 - v) + (a[r + 1, c] * (1 - u) + a[r + 1, c + 1] * u) * v

ISO = '%Y-%m-%dT%H:%MZ'
def pack(E):                                                  # data/ecmwf.json: the backup in nws.js and the next refresh read it
    return {'run': E['run'].strftime(ISO), 'north': NORTH, 'west': WEST, 'step': STEP, 'w': W, 'h': H,
            'times': [t.strftime(ISO) for t in E['times']], 'cloud': base64.b64encode(np.stack(E['frames']).tobytes()).decode()}
def unpack(j):
    if (j['north'], j['west'], j['step'], j['w'], j['h']) != (NORTH, WEST, STEP, W, H): raise RuntimeError('ECMWF: another grid')
    a = np.frombuffer(base64.b64decode(j['cloud']), np.uint8).reshape(-1, H, W)
    return {'run': dt.datetime.strptime(j['run'], ISO), 'times': [dt.datetime.strptime(t, ISO) for t in j['times']], 'frames': list(a)}
