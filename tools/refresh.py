# Hourly data refresh for the aurora pilot. Runs in GitHub Actions.
# Rewrites data/kp.js (NOAA SWPC Kp) and the cloud frames in data/grids.js (NWS NDFD Alaska sky cover).
# Both sources are US Government works: public domain, commercial use allowed.
# The darkness grid and the map rasters are kept as they are (see tools/process.py for how they were made).
# Needs: numpy, scipy, pygrib.  Usage: python tools/refresh.py <site folder>
import sys, os, json, math, base64, urllib.request, datetime as dt
import numpy as np

ROOT = sys.argv[1] if len(sys.argv) > 1 else '.'
DATA = os.path.join(ROOT, 'data')
UA = {'User-Agent': 'color-sky-awe-pilot/1.0'}
KP_URL = 'https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json'
SKY_URL = 'https://tgftp.nws.noaa.gov/SL.us008001/ST.opnl/DF.gr2/DC.ndfd/AR.alaska/VP.001-003/ds.sky.bin'
NOW = dt.datetime.now(dt.timezone.utc).replace(tzinfo=None)


def get(url, timeout=120):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def refresh_kp():
    j = json.loads(get(KP_URL))
    rows = []
    if j and isinstance(j[0], list):          # older format: header row then lists
        head = j[0]; j = [dict(zip(head, r)) for r in j[1:]]
    for x in j:
        t = str(x.get('time_tag', ''))[:16].replace(' ', 'T')
        if not t or x.get('kp') in (None, ''):
            continue
        obs = str(x.get('observed', ''))
        rows.append([t, round(float(x['kp']), 2), 'p' if obs == 'predicted' else 'e' if obs == 'estimated' else 'o'])
    cut = NOW - dt.timedelta(hours=36)
    rows = [r for r in rows if dt.datetime.fromisoformat(r[0]) >= cut]
    if len(rows) < 8:
        raise RuntimeError('Kp: too few rows (%d)' % len(rows))
    lines = ',\n    '.join(json.dumps(r) for r in rows)
    txt = ('// NOAA SWPC planetary Kp, observed + 3-day forecast (3-hour bins, UTC start times).\n'
           '// Source: %s  (US Government, public domain)\n'
           '// Written by tools/refresh.py. The app also tries a live refresh in the browser.\n'
           'window.KP = {\n  fetched: "%s",\n  rows: [\n    %s\n  ]\n};\n') % (KP_URL, NOW.strftime('%Y-%m-%dT%H:%M:%SZ'), lines)
    open(os.path.join(DATA, 'kp.js'), 'w').write(txt)
    print('Kp ok: %d rows, max %.2f' % (len(rows), max(r[1] for r in rows)))


def load_grids():
    s = open(os.path.join(DATA, 'grids.js')).read().strip()
    s = s[s.index('=') + 1:].rstrip(';')
    return json.loads(s)


def nights():
    ak = NOW - dt.timedelta(hours=9)                 # AKST (Alaska is UTC-9 in winter, UTC-8 in summer)
    base = ak.date() if ak.hour >= 6 else ak.date() - dt.timedelta(days=1)
    out = []
    for i, label in enumerate(['Tonight', 'Tomorrow']):
        d = base + dt.timedelta(days=i)
        start = dt.datetime(d.year, d.month, d.day) + dt.timedelta(days=1, hours=3)  # 6 PM AKST = 03Z next day
        out.append({'id': 'n%d' % (i + 1), 'label': label, 'day': d.strftime('%a %b ') + str(d.day),
                    'start': int(start.replace(tzinfo=dt.timezone.utc).timestamp() * 1000), '_t': start})
    return out


def refresh_clouds(G):
    import pygrib
    from scipy.spatial import cKDTree
    path = '/tmp/ds.sky.bin'
    open(path, 'wb').write(get(SKY_URL, 300))
    grbs = pygrib.open(path)
    msgs = []
    lats = lons = None
    issued = None
    for g in grbs:
        if lats is None:
            lats, lons = g.latlons()
        v = np.ma.filled(g.values.astype(float), np.nan)
        msgs.append((g.validDate, v))
        issued = issued or g.analDate
    msgs.sort(key=lambda m: m[0])
    if not msgs:
        raise RuntimeError('clouds: no messages')
    print('clouds: %d messages %s .. %s, issued %s' % (len(msgs), msgs[0][0], msgs[-1][0], issued))

    GW, GH = G['grid']['w'], G['grid']['h']
    X0, Y0, X1, Y1 = G['bbox']
    xs = X0 + (np.arange(GW) + 0.5) / GW * (X1 - X0)
    ys = Y1 - (np.arange(GH) + 0.5) / GH * (Y1 - Y0)
    XX, YY = np.meshgrid(xs, ys)
    tlon = XX / 20037508.34 * 180
    tlat = np.degrees(2 * np.arctan(np.exp(YY / 6378137)) - math.pi / 2)

    def xyz(la, lo):
        la, lo = np.radians(la), np.radians(lo)
        return np.stack([np.cos(la) * np.cos(lo), np.cos(la) * np.sin(lo), np.sin(la)], -1)
    # source points inside a margin around the map only
    m = (lats > tlat.min() - 1) & (lats < tlat.max() + 1) & (lons > tlon.min() - 2) & (lons < tlon.max() + 2)
    idx = np.nonzero(m.ravel())[0]
    tree = cKDTree(xyz(lats.ravel()[idx], lons.ravel()[idx]))
    _, nn = tree.query(xyz(tlat.ravel(), tlon.ravel()), k=9)   # ~3 km source cells, ~5 km map cells
    src = idx[nn]

    def frame(t):
        times = [mm[0] for mm in msgs]
        if t <= times[0]: a = b = 0; w = 0.0
        elif t >= times[-1]: a = b = len(times) - 1; w = 0.0
        else:
            b = next(i for i, x in enumerate(times) if x >= t); a = b - 1
            w = (t - times[a]).total_seconds() / max(1, (times[b] - times[a]).total_seconds())
        off = min(abs((times[a] - t).total_seconds()), abs((times[b] - t).total_seconds())) / 3600
        va, vb = msgs[a][1].ravel()[src], msgs[b][1].ravel()[src]
        v = np.nanmean(va, 1) * (1 - w) + np.nanmean(vb, 1) * w
        v = np.nan_to_num(v, nan=50.0).reshape(GH, GW)
        return np.clip(v, 0, 100), off

    clouds, worst = {}, 0
    nts = nights()
    for nt in nts:
        for h in (0, 3, 6, 9):
            t = nt['_t'] + dt.timedelta(hours=h)
            v, off = frame(t)
            worst = max(worst, off)
            clouds['%s_%02d' % (nt['id'], (3 + h))] = base64.b64encode(np.round(v).astype(np.uint8).tobytes()).decode()
            print('  %s %s mean %.0f%%' % (nt['id'], t, v.mean()))
    if worst > 6:
        print('warning: nearest forecast hour is %.1f h away for some frames' % worst)
    G['clouds'] = clouds
    G['nights'] = [{k: v for k, v in nt.items() if k != '_t'} for nt in nts]
    G['cloudsIssued'] = issued.strftime('%Y-%m-%dT%H:%M:%SZ') if issued else None
    G['updated'] = NOW.strftime('%Y-%m-%dT%H:%M:%SZ')
    open(os.path.join(DATA, 'grids.js'), 'w').write('window.GRIDS=' + json.dumps(G, separators=(',', ':')) + ';\n')


if __name__ == '__main__':
    ok = True
    try:
        refresh_kp()
    except Exception as e:
        ok = False; print('Kp refresh failed, keeping last file:', e)
    try:
        refresh_clouds(load_grids())
    except Exception as e:
        ok = False; print('Cloud refresh failed, keeping last file:', e)
    sys.exit(0 if ok else 1)
