# Aurora viewing pilot (about 25% of tier 1)

Plain HTML, CSS and JavaScript. No build step. Open index.html in Chrome to run it.

Files
- index.html, style.css: layout and look (map style 12: weighted cloud hatching, blue clear-pocket outlines, yellow light glow on black terrain).
- app.js: everything the app does: scores, 5-step outlook, map drawing, hour slider, spot sheet, space weather.
- boot.js: picks the region and loads its data. tour.js: first-time walkthrough. moon.js: moon phase and height (SunCalc formulas, BSD license).
- data/sun.js, data/sun.css (in data/ because the publish step copies that folder whole): top of the Space weather page, see Live solar wind and news.
- nws.js: web worker that reads the NWS cloud forecast (GRIB2) straight from NOAA's public AWS copy, see Fresh data.
- data/grids.js: Alaska's grid size, map bounds, cloud frame times and the darkness grid (base64 bytes).
- data/clouds.png: NWS cloud cover frames, 200x332 each, stacked top to bottom (written by the refresh).
- data/kp.js: NOAA SWPC Kp snapshot. app.js also tries a live refresh.
- data/places.js: spots, towns, roads. data/terrain.webp, data/light.webp: map pictures, web mercator, bounds in grids.js.
- tools/: refresh.py and refresh_canada.py run in GitHub Actions, wait_until_four.py times them. The build_*.py tools and process.py (first pilot) made the fixed map data.

Alaska score = 100 x (1 - cloud/100) x darkness, times how open the view north is for computed spots. Darkness comes from VIIRS
night lights spread with a d^-2.5 falloff, so clear sky past the road at Hatcher Pass = 100 and downtown Anchorage = 0.

## Alaska map

59.4 to 66.2 N, 151.8 to 142.7 W: the first Southcentral box doubled to the north and to the east, same detail (about 2.5 km cells).
- Areas (data/regions.js, "areas"): Anchorage, Denali, Fairbanks, Glennallen, Valdez. The verdict and lists are about the area in the middle of the map. ?area=fairbanks opens one directly.
- Kp levels ("goodKp" and "bands"): the lowest Kp that can rate Good. 4 in the south, 3 from Cantwell and Glennallen north, 2 from Nenana and Delta Junction north. Right at that Kp only under 15% cloud. Each is one number in regions.js.
- Spots in the Anchorage area are hand-picked. The rest are computed (tools/build_places_alaska.py, OpenStreetMap, ODbL), not checked in person. Roads that aren't plowed all winter (Denali Highway, McCarthy Road, Taylor Highway and others) get no spots.
- To rebuild: tools/build_alaska.py (terrain, light, darkness), then tools/build_places_alaska.py.

## Fresh data

Goal: data from just before 4 AM and 4 PM Alaska time, every day. GitHub starts scheduled runs hours late, so:
1. on-time.yml asks to start hours ahead, sleeps until 3:54, then starts refresh-and-publish.yml. NWS puts out a new file at about ten to the hour.
2. refresh-and-publish.yml also has its own schedule for refreshes in between, and passes each scheduled start on to on-time.yml.
3. If both miss, the app sees that its Alaska data is from before the last 4 o'clock and reads the clouds straight from NOAA (nws.js, about 5 MB). Kp is always read live. Revelstoke and Edmonton have no such fallback.
Test it: run on-time.yml by hand with test_minutes, or open the app with ?direct.
If a source is down, the clouds that are already online stay up with their own age. All US data is public domain, fine for commercial use.

## Live solar wind and news

data/sun.js reads everything in the browser from NOAA's Space Weather Prediction Center (services.swpc.noaa.gov, public domain, no key). About 10 KB per visit, solar wind every 2 minutes, news every 10. It never changes a rating.
- Right now: products/geospace/propagated-solar-wind-1-hour.json has the last hour measured upstream and when each minute reaches Earth. Strength is the Kp that wind can drive, Newell et al. 2008: 0.05 + 2.244e-4 v^(4/3) B^(2/3) sin^(8/3)(clock angle / 2) + 2.844e-6 n^(1/2) v^2. "Enough" is within 0.5 of the Kp where Good starts there. A change of 0.7 between what is landing and what is on its way is "picking up" or "easing off". No call when the reading is over 20 minutes old.
- It only says go look when the sun is 6 degrees or more below the horizon and the clearest spot has under 60% cloud.
- News: storm warnings, watches and sudden impulses from products/alerts.json, coronal hole streams and eruptions from fixed rules over text/discussion.txt, flares M1 and up, and the next Kp 4+ day in the 27-day outlook. What the rules can't read is left out, and NOAA's own text is one tap away.
- Test it: ?sun=quiet, short, rising, active, storm, easing, stale or dead (labeled as sample data).

## Regions

data/regions.js lists the areas. Open one directly with ?region=revelstoke, ?region=edmonton or ?region=alaska; boot.js remembers the last one on the device.
Alaska keeps its files in data/. Areas with a radiusKm keep theirs in data/<region>/ and work differently:
- Clouds: tools/refresh_canada.py, Environment and Climate Change Canada (HRDPS, then RDPS, then GDPS). Its licence allows commercial use and asks for the source to be named.
- Spots: computed by tools/build_places.py from OpenStreetMap places (ODbL), darkness, and hills and trees to the north. Not checked in person.
- Score = clear sky (overhead and to the north) x darkness x open view north.
- Clocks: BC and Alberta stopped changing clocks in 2026 (UTC-7 and UTC-6 all year), so tz is a fixed offset (Etc/GMT+7 means UTC-7). A phone with old time zone data would otherwise be an hour off in winter.
- Ratings (these areas): goodKp is the lowest Kp that can be Good, and only with under 25% cloud at a dark spot that opens north. Exceptional needs one Kp more and a perfect night.

To add an area: add it to data/regions.js, then run tools/fetch_osm.py, tools/build_terrain.py, tools/build_light.py and tools/build_places.py once.
