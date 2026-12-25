# Aurora viewing pilot (about 25% of tier 1)

Plain HTML, CSS and JavaScript. No build step. Open index.html in Chrome to run it.

Files
- index.html, style.css: layout and look (map style 12: weighted cloud hatching, blue clear-pocket outlines, yellow light glow on black terrain).
- app.js: everything the app does: scores, 5-step outlook, map drawing, hour slider, spot sheet, space weather.
- rate.js: how a night is rated (score, verdict), shared by the app and the alerts. alerts-ui.js: the Alerts tab.
- boot.js: picks the region and loads its data. tour.js: first-time walkthrough. moon.js: moon phase and height (SunCalc formulas, BSD license).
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

## Alerts

One short phone alert around 4 PM Alaska time through ntfy.sh, a free notification service. People pick a place and a rating (Good, Exceptional), a Kp level (4 to 9), or both, in the Alerts tab, and subscribe to that pick's topic: colorsky-8r4t-<place>-<pick>. rate.js holds the picks, topic names and wording.
- refresh-and-publish.yml rates tonight (tools/alerts.js plan) with the app's own rate.js, publishes the site, then sends. A tap opens the app on that place and hour.
- Rating plus Kp: both in the same hour. Kp alone goes off under cloud too, and says so. Only dark hours of tonight count.
- Decided once a night per place, by the first refresh with fresh data between 3:50 and 7 PM Alaska time. Later or stale: no alert.
- Never twice: each alert is written to sent.json on the branch alert-log before it is sent. Don't delete that branch, without it nothing is sent.
- Topics are public. Anyone who knows the name can read it or post to it. Reserving names needs a paid ntfy plan.
- ntfy's free limits: 250 messages a day per internet address, a burst of 60, then one per 5 seconds.
- Test with alerts-test.yml (made-up night, throwaway topics).

## Regions

data/regions.js lists the areas. Open one directly with ?region=revelstoke, ?region=edmonton or ?region=alaska; boot.js remembers the last one on the device.
Alaska keeps its files in data/. Areas with a radiusKm keep theirs in data/<region>/ and work differently:
- Clouds: tools/refresh_canada.py, Environment and Climate Change Canada (HRDPS, then RDPS, then GDPS). Its licence allows commercial use and asks for the source to be named.
- Spots: computed by tools/build_places.py from OpenStreetMap places (ODbL), darkness, and hills and trees to the north. Not checked in person.
- Score = clear sky (overhead and to the north) x darkness x open view north.
- Clocks: BC and Alberta stopped changing clocks in 2026 (UTC-7 and UTC-6 all year), so tz is a fixed offset (Etc/GMT+7 means UTC-7). A phone with old time zone data would otherwise be an hour off in winter.
- Ratings (these areas): goodKp is the lowest Kp that can be Good, and only with under 25% cloud at a dark spot that opens north. Exceptional needs one Kp more and a perfect night.

To add an area: add it to data/regions.js, then run tools/fetch_osm.py, tools/build_terrain.py, tools/build_light.py and tools/build_places.py once.
