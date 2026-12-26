# Data refresh for the aurora pilot. Runs in GitHub Actions.
# Rewrites data/kp.js (NOAA SWPC Kp 3-day forecast + 27-day outlook), data/clouds.png (the average of the NWS NDFD Alaska
# sky cover and ECMWF's cloud cover, one frame every 3 hours stacked top to bottom), the frame times in data/grids.js and
# data/ecmwf.json (the ECMWF half alone, for the backup in nws.js). Why the average: README, "Clouds in Alaska".
# NOAA's data is public domain. ECMWF's is CC BY 4.0: commercial use allowed, ECMWF must be named (index.html, credits).
# The darkness grid and the map rasters are kept as they are (see tools/process.py for how they were made).
# Needs: numpy, scipy, pygrib, pillow.  Usage: python tools/refresh.py <site folder>
import sys, os, json, math, base64, urllib.request, datetime as dt
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import ecmwf

ROOT = sys.argv[1] if len(sys.argv) > 1 else '.'
DATA = os.path.join(ROOT, 'data')
UA = {'User-Agent': 'color-sky-awe-pilot/1.0'}
KP_URL = 'https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json'
# the same files in two places: NOAA's public copy on AWS (new file every hour at about :50), then the NWS server
SKY_HOSTS = ['https://noaa-ndfd-pds.s3.amazonaws.com/opnl/', 'https://tgftp.nws.noaa.gov/SL.us008001/ST.opnl/DF.gr2/DC.ndfd/']
SKY_FILES = ['AR.alaska/VP.001-003/ds.sky.bin', 'AR.alaska/VP.004-007/ds.sky.bin']
OUTLOOK_URL = 'https://services.swpc.noaa.gov/text/27-day-outlook.txt'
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
    # beyond the 3-day forecast: daily largest Kp from the 27-day outlook (type 'l'), one row per UTC day
    try:
        import re
        last = dt.datetime.fromisoformat(rows[-1][0]) + dt.timedelta(hours=3)
        n = 0
        for line in get(OUTLOOK_URL).decode('ascii', 'replace').splitlines():
            m = re.match(r'^(\d{4}) (\w{3}) (\d{2})\s+\d+\s+\d+\s+(\d+)\s*$', line)
            if not m: continue
            d = dt.datetime.strptime('%s %s %s' % m.group(1, 2, 3), '%Y %b %d')
            if d >= last and d <= NOW + dt.timedelta(days=8):
                rows.append([d.strftime('%Y-%m-%dT%H:%M'), float(m.group(4)), 'l']); n += 1
        print('Kp outlook: %d daily rows' % n)
    except Exception as e:
        print('Kp outlook skipped:', e)
    lines = ',\n    '.join(json.dumps(r) for r in rows)
    txt = ('// NOAA SWPC planetary Kp, observed + 3-day forecast (3-hour bins, UTC start times).\n'
           '// Source: %s  (US Government, public domain)\n'
           '// Rows: [UTC start, Kp, o=observed e=estimated p=predicted l=27-day outlook daily max]. Written by tools/refresh.py.\n'
           'window.KP = {\n  fetched: "%s",\n  rows: [\n    %s\n  ]\n};\n') % (KP_URL, NOW.strftime('%Y-%m-%dT%H:%M:%SZ'), lines)
    open(os.path.join(DATA, 'kp.js'), 'w').write(txt)
    print('Kp ok: %d rows, max %.2f' % (len(rows), max(r[1] for r in rows)))


def load_grids():
    s = open(os.path.join(DATA, 'grids.js')).read().strip()
    s = s[s.index('=') + 1:].rstrip(';')
    return json.loads(s)


NWS_ALONE = 1.13        # where only the NWS has a forecast: its numbers run lower than the average for the same sky. Same in nws.js

def second_opinion():                                 # ECMWF: the newest run, else the one that is online now, else None
    try: E = ecmwf.fetch(NOW); how = 'new'
    except Exception as e:
        print('ECMWF skipped:', e)
        try: E = ecmwf.unpack(json.loads(get(LIVE + 'ecmwf.json'))); how = 'the one online now'
        except Exception as e2: print('and no earlier copy:', e2); return None
        if NOW - E['run'] > dt.timedelta(hours=36): print('and the copy online is too old:', E['run']); return None
    print('ECMWF: run %s to %s (%s)' % (E['run'], E['times'][-1], how)); return E


def refresh_clouds(G):
    import pygrib
    from scipy.spatial import cKDTree
    from PIL import Image
    msgs, seen, lats, lons, issued = [], set(), None, None, None
    for k, name in enumerate(SKY_FILES):
        path = '/tmp/ds.sky.%d.bin' % k; got = False
        for host in SKY_HOSTS:
            try:
                open(path, 'wb').write(get(host + name, 120)); got = True; break
            except Exception as e:
                print('clouds: skipped', host + name, e)
        if not got:
            if k == 0: raise RuntimeError('clouds: no source answered')
            continue
        for g in pygrib.open(path):
            if g.validDate in seen: continue
            if lats is None: lats, lons = g.latlons()
            seen.add(g.validDate)
            msgs.append((g.validDate, np.ma.filled(g.values.astype(float), np.nan)))
            if k == 0: issued = issued or g.analDate
    msgs.sort(key=lambda m: m[0])
    msgs = [m for m in msgs if m[0] >= NOW - dt.timedelta(hours=6)]
    if not msgs:
        raise RuntimeError('clouds: no messages')
    print('clouds: %d frames %s .. %s, issued %s' % (len(msgs), msgs[0][0], msgs[-1][0], issued))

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
    m = (lats > tlat.min() - 1) & (lats < tlat.max() + 1) & (lons > tlon.min() - 2) & (lons < tlon.max() + 2)
    idx = np.nonzero(m.ravel())[0]
    tree = cKDTree(xyz(lats.ravel()[idx], lons.ravel()[idx]))
    _, nn = tree.query(xyz(tlat.ravel(), tlon.ravel()), k=9)   # ~3 km source cells, ~5 km map cells
    src = idx[nn]
    nws = [(t, np.nan_to_num(np.nanmean(v.ravel()[src], 1), nan=50.0).reshape(GH, GW)) for t, v in msgs]
    E = second_opinion()
    times = {t for t, _ in nws}                       # the NWS has a frame every 6 hours after day 3, ECMWF every 3
    if E: times |= {t for t in E['times'] if nws[0][0] < t < nws[-1][0]}
    times = sorted(t for t in times if t <= NOW + dt.timedelta(days=6, hours=6))     # the app shows 5 nights
    stack, both = [], 0
    for t in times:
        i = max(k for k, (x, _) in enumerate(nws) if x <= t); j = min(i + 1, len(nws) - 1)
        w = 0 if i == j else (t - nws[i][0]) / (nws[j][0] - nws[i][0])
        f = nws[i][1] * (1 - w) + nws[j][1] * w
        e = ecmwf.at(E, t, tlat, tlon) if E else None
        f = f * NWS_ALONE if e is None else (f + e) / 2; both += e is not None
        stack.append(np.clip(np.round(f), 0, 100).astype(np.uint8))
    if E: json.dump(ecmwf.pack(E), open(os.path.join(DATA, 'ecmwf.json'), 'w'), separators=(',', ':'))
    print('%d of %d frames are the average of both forecasts' % (both, len(stack)))
    Image.fromarray(np.vstack(stack), 'L').save(os.path.join(DATA, 'clouds.png'), optimize=True)
    G.pop('clouds', None); G.pop('nights', None)
    G['frames'] = [t.strftime('%Y-%m-%dT%H:%MZ') for t in times]
    G['ecmwfRun'] = E['run'].strftime('%Y-%m-%dT%H:%MZ') if E else None
    G['cloudsIssued'] = issued.strftime('%Y-%m-%dT%H:%M:%SZ') if issued else None
    G['updated'] = NOW.strftime('%Y-%m-%dT%H:%M:%SZ')
    open(os.path.join(DATA, 'grids.js'), 'w').write('window.GRIDS=' + json.dumps(G, separators=(',', ':')) + ';\n')
    print('clouds.png: %d frames, %d bytes' % (len(stack), os.path.getsize(os.path.join(DATA, 'clouds.png'))))


LIVE = 'https://anthonynaciuk.github.io/color-sky-awe/data/'
def keep_live(G):                                     # no new forecast: carry over the clouds that are online now, with their own age
    s = get(LIVE + 'grids.js').decode(); L = json.loads(s[s.index('=') + 1:].strip().rstrip(';'))
    if L['bbox'] != G['bbox'] or L['grid'] != G['grid'] or not L.get('frames'): raise RuntimeError('the live copy has another map size')
    open(os.path.join(DATA, 'clouds.png'), 'wb').write(get(LIVE + 'clouds.png'))
    G.update({k: L.get(k) for k in ('frames', 'cloudsIssued', 'updated', 'ecmwfRun')})
    try: open(os.path.join(DATA, 'ecmwf.json'), 'wb').write(get(LIVE + 'ecmwf.json'))
    except Exception as e: print('no ecmwf.json online:', e)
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
        ok = False; print('Cloud refresh failed:', e)
        try: keep_live(load_grids()); print('kept the clouds that are online now')
        except Exception as e2: print('and the live copy could not be used:', e2)
    G = load_grids()                                  # open pages look at this small file to see whether newer data is out
    json.dump({'updated': G.get('updated')}, open(os.path.join(DATA, 'updated.json'), 'w'))
    sys.exit(0 if ok else 1)
