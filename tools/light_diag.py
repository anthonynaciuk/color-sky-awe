# Diagnostics only: how bright do small towns look in NASA GIBS night-light layers? Prints, writes nothing.
import io, math, urllib.request, numpy as np
from PIL import Image
X0, Y0, X1, Y1 = -16898299, 8267349, -16391795, 9051378; W, H = 1000, 1548
towns = [('Anchorage', 61.217, -149.89), ('Talkeetna', 62.323, -150.113), ('Willow', 61.747, -150.037), ('Girdwood', 60.961, -149.166),
         ('Whittier', 60.773, -148.684), ('Moose Pass', 60.488, -149.369), ('Hope', 60.920, -149.640), ('Cooper Landing', 60.490, -149.83),
         ('Seward', 60.104, -149.44), ('Sutton', 61.711, -148.894), ('Sheep Mtn (dark)', 61.812, -147.505)]
for layer, time in [('VIIRS_Black_Marble', '2016-01-01'), ('VIIRS_CityLights_2012', '2012-01-01'), ('VIIRS_SNPP_DayNightBand_At_Sensor_Radiance', '2026-12-15')]:
    url = ('https://gibs.earthdata.nasa.gov/wms/epsg3857/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&LAYERS=%s&STYLES=&CRS=EPSG:3857'
           '&BBOX=%d,%d,%d,%d&WIDTH=%d&HEIGHT=%d&FORMAT=image/png&TIME=%s' % (layer, X0, Y0, X1, Y1, W, H, time))
    try:
        raw = urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'color-sky-awe-pilot/1.0'}), timeout=180).read()
        a = np.asarray(Image.open(io.BytesIO(raw)).convert('RGB')).astype(float)
    except Exception as e:
        print(layer, 'failed', e); continue
    Y = 0.3 * a[..., 0] + 0.59 * a[..., 1] + 0.11 * a[..., 2]
    print('==', layer, a.shape, 'Y median %.1f p90 %.1f p99 %.1f p99.9 %.1f max %.1f' % tuple([np.median(Y)] + list(np.percentile(Y, [90, 99, 99.9])) + [Y.max()]))
    for nm, la, lo in towns:
        Xm = lo * 20037508.34 / 180; Ym = math.log(math.tan((90 + la) * math.pi / 360)) * 6378137
        i = int((Xm - X0) / (X1 - X0) * W); j = int((Y1 - Ym) / (Y1 - Y0) * H); r = 8
        patch = Y[j - r:j + r + 1, i - r:i + r + 1]; jj, ii = np.unravel_index(patch.argmax(), patch.shape)
        px = a[j - r + jj, i - r + ii]
        print('  %-17s maxY %5.1f  medianY %5.1f  rgb at max %s' % (nm, patch.max(), np.median(patch), px.astype(int).tolist()))
