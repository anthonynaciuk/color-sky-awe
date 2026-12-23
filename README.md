# Aurora viewing pilot (about 25% of tier 1)

Plain HTML, CSS and JavaScript. No build step. Open index.html in Chrome to run it.

Files
- index.html, style.css: layout and look (map style 12: weighted cloud hatching, blue clear-pocket outlines, yellow light glow on black terrain).
- app.js: everything the app does: scores, 5-step outlook, map drawing, hour slider, spot sheet, space weather.
- moon.js: moon phase and height (SunCalc formulas, BSD license).
- data/grids.js: cloud cover (8 NWS frames, 3-hourly, 100x155 grid) and darkness grid, base64 bytes.
- data/kp.js: NOAA SWPC Kp snapshot. app.js also tries a live refresh.
- data/places.js: spots, towns, roads (approximate, hand-entered).
- data/terrain.jpg, data/light.png: map rasters, web mercator, bbox in grids.js.
- tools/process.py: how the first data files were made (needs numpy and Pillow).
- tools/refresh.py: hourly refresh of data/kp.js and the cloud frames in data/grids.js (needs numpy, scipy, pygrib).
- .github/workflows/refresh-and-publish.yml: runs refresh.py every hour and publishes the site to GitHub Pages.

Score = 100 x (1 - cloud/100) x darkness. Darkness comes from VIIRS night lights spread with a d^-2.5 falloff,
so clear sky past the road at Hatcher Pass = 100 and downtown Anchorage = 0.

Hourly refresh: GitHub Actions downloads NOAA SWPC Kp and the NWS NDFD Alaska sky cover forecast (GRIB2),
rewrites data/kp.js and data/grids.js, and publishes to GitHub Pages. If a source is down, the last good data stays up.
All refreshed data is US Government public domain, fine for commercial use.
