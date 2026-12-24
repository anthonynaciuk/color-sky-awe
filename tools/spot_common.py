# Shared by build_places.py (circle regions) and build_places_alaska.py: which places count, and how much trees hide the north.
import os, re, math
import numpy as np
import rasterio
os.environ.update(AWS_NO_SIGN_REQUEST='YES', GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', GDAL_HTTP_MULTIRANGE='YES', VSI_CACHE='TRUE')
TREE = 18.0; AZ = np.radians(np.arange(-45, 46, 7.5))
SKY = lambda g: np.clip((np.log10(np.maximum(g, 1e-7)) - math.log10(0.012)) / (math.log10(0.5) - math.log10(0.012)), 0, 1)
KIND = [('highway', 'rest_area', 'Rest area'), ('leisure', 'slipway', 'Boat launch'), ('tourism', 'viewpoint', 'Viewpoint'), ('highway', 'trailhead', 'Trailhead'),
        ('tourism', 'picnic_site', 'Picnic area'), ('natural', 'beach', 'Beach'), ('leisure', 'beach_resort', 'Beach'), ('amenity', 'parking', 'Parking lot')]
SKIP = re.compile(r'\bCamp\b|Farm|Petro|Golf|Resort|Athletic|Generating|Brake Check|Chain|Church|School|Hospital|Bostock|Cemetery', re.I)   # private, lit, trucks only or winter permit parking
NEARTOWN = {'city': 3, 'town': 2.5, 'village': 0.8, 'hamlet': 0.4}   # km: street lights, and usually someone's street

def treeview(la, lo):                                # north horizon from trees, best standing place within 70 m
    T = (int(math.floor(la / 3) * 3), int(math.floor(lo / 3) * 3)); c = math.cos(math.radians(la)); N, M = 90, 80
    u = '/vsicurl/https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N%02dW%03d_Map.tif' % (T[0], -T[1])
    dy, dx = 10 / 111320.0, 10 / 111320.0 / c        # 10 m steps
    with rasterio.open(u) as s:
        w = rasterio.windows.from_bounds(lo - M * dx, la - 10 * dy, lo + M * dx, la + N * dy, s.transform)
        a = s.read(1, window=w, out_shape=(N + 10, 2 * M), boundless=True, fill_value=0)
    a = a[::-1]                                       # row 10 = the place itself, going north
    best = (90.0, None)
    d = np.arange(1, 75)
    for j in range(3, 18):
        for i in range(M - 7, M + 8):
            if (j - 10) ** 2 + (i - M) ** 2 > 49 or a[j, i] in (10, 80): continue
            J = np.clip(np.round(j + np.outer(np.cos(AZ), d)).astype(int), 0, N + 9); I = np.clip(np.round(i + np.outer(np.sin(AZ), d)).astype(int), 0, 2 * M - 1)
            ang = np.where(a[J, I] == 10, np.degrees(np.arctan2(TREE, d * 10.0)), 0).max(1)
            if ang.mean() < best[0]: best = (ang.mean(), ang)
    return best[1] if best[1] is not None else np.full(len(AZ), 60.0)
