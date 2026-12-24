# Aurora viewing pilot (about 25% of tier 1)

Plain HTML, CSS and JavaScript. No build step. Open index.html in Chrome to run it.

Files
- index.html, style.css: layout and look (map style 12: weighted cloud hatching, blue clear-pocket outlines, yellow light glow on black terrain).
- app.js: everything the app does: scores, 5-step outlook, map drawing, hour slider, spot sheet, space weather.
- moon.js: moon phase and height (SunCalc formulas, BSD license).
- data/grids.js: grid size, map bounds, cloud frame times and the darkness grid (base64 bytes).
- data/clouds.png: NWS cloud cover frames, 100x155 each, stacked top to bottom (written by the hourly job).
- data/kp.js: NOAA SWPC Kp snapshot. app.js also tries a live refresh.
- data/places.js: spots, towns, roads (approximate, hand-entered).
- data/terrain.jpg, data/light.png: map rasters, web mercator, bbox in grids.js.
- tools/process.py: how the first data files were made (needs numpy and Pillow).
- tools/refresh.py: hourly refresh of data/kp.js, data/clouds.png (hourly cloud frames for about a week) and frame times in data/grids.js (needs numpy, scipy, pygrib, pillow).
- tools/light.py: rebuilds data/light.png and the darkness grid from NASA VIIRS. Runs only when a commit message has [light] or on a manual run with light on.
- .github/workflows/refresh-and-publish.yml: runs refresh.py every hour and publishes the site to GitHub Pages.

Score = 100 x (1 - cloud/100) x darkness. Darkness comes from VIIRS night lights spread with a d^-2.5 falloff,
so clear sky past the road at Hatcher Pass = 100 and downtown Anchorage = 0.

Hourly refresh: GitHub Actions downloads NOAA SWPC Kp and the NWS NDFD Alaska sky cover forecast (GRIB2),
rewrites data/kp.js and data/grids.js, and publishes to GitHub Pages. If a source is down, the last good data stays up.
All refreshed data is US Government public domain, fine for commercial use.

## Regions

data/regions.js lists the areas. Open one directly with ?region=revelstoke, ?region=edmonton or ?region=alaska; boot.js remembers the last one on the device.
Alaska keeps its files in data/. Areas with a radiusKm keep theirs in data/<region>/ and work differently:
- Clouds: tools/refresh_canada.py, Environment and Climate Change Canada (HRDPS, then RDPS, then GDPS). Its licence allows commercial use and asks for the source to be named.
- Spots: computed by tools/build_places.py from OpenStreetMap places (ODbL), darkness, and hills and trees to the north. Not checked in person.
- Score = clear sky (overhead and to the north) x darkness x open view north.
- Clocks: BC and Alberta stopped changing clocks in 2026 (UTC-7 and UTC-6 all year), so tz is a fixed offset (Etc/GMT+7 means UTC-7). A phone with old time zone data would otherwise be an hour off in winter.
- Ratings: goodKp is the lowest Kp that can be Good, and only with under 25% cloud at a dark spot that opens north. Exceptional needs one Kp more and a perfect night.

To add an area: add it to data/regions.js, then run tools/fetch_osm.py, tools/build_terrain.py, tools/build_light.py and tools/build_places.py once.
