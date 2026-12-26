# Aurora viewing pilot (about 25% of tier 1)

Plain HTML, CSS and JavaScript. No build step. Open index.html in Chrome to run it.

Files
- index.html, style.css: layout and look (map style 12: weighted cloud hatching, blue clear-pocket outlines, yellow light glow on black terrain).
- app.js: everything the app does: scores, 5-step outlook, map drawing, hour slider, spot sheet, space weather.
- rate.js: how a night is rated (score, verdict), shared by the app and the alerts. alerts-ui.js: the Alerts tab.
- boot.js: picks the region and loads its data. tour.js: first-time walkthrough. moon.js: moon phase and height (SunCalc formulas, BSD license).
- sun.js, sun.css: top of the Space weather page, see Live solar wind and news.
- nws.js: web worker that reads the NWS cloud forecast (GRIB2) straight from NOAA's public AWS copy and averages it with data/ecmwf.json, see Fresh data.
- data/grids.js: Alaska's grid size, map bounds, cloud frame times and the darkness grid (base64 bytes).
- data/clouds.png: cloud cover frames, average of NWS and ECMWF, 200x332 each, stacked top to bottom (written by the refresh). data/ecmwf.json: the ECMWF half alone, only read by nws.js and the next refresh.
- data/kp.js: NOAA SWPC Kp snapshot. app.js also tries a live refresh.
- data/places.js: spots, towns, roads. data/terrain.webp, data/light.webp: map pictures, web mercator, bounds in grids.js.
- tools/: refresh.py (with ecmwf.py) and refresh_canada.py run in GitHub Actions, wait_until_four.py times them. The build_*.py tools and process.py (first pilot) made the fixed map data.

Alaska score = 100 x (1 - cloud/100) x darkness, times how open the view north is for computed spots. Darkness comes from VIIRS
night lights spread with a d^-2.5 falloff, so clear sky past the road at Hatcher Pass = 100 and downtown Anchorage = 0.

## Alaska map

59.4 to 66.2 N, 151.8 to 142.7 W: the first Southcentral box doubled to the north and to the east, same detail (about 2.5 km cells).
- Areas (data/regions.js, "areas"): Anchorage, Denali, Fairbanks, Glennallen, Valdez. The verdict and lists are about the area in the middle of the map. ?area=fairbanks opens one directly.
- Kp levels ("goodKp" and "bands"): the lowest Kp that can rate Good. 4 in the south, 3 from Cantwell and Glennallen north, 2 from Nenana and Delta Junction north. Right at that Kp only under a perfect sky ("sky" in regions.js, 20% cloud or less). Each is one number in regions.js.
- Spots in the Anchorage area are hand-picked. The rest are computed (tools/build_places_alaska.py, OpenStreetMap, ODbL), not checked in person. Roads that aren't plowed all winter (Denali Highway, McCarthy Road, Taylor Highway and others) get no spots.
- To rebuild: tools/build_alaska.py (terrain, light, darkness), then tools/build_places_alaska.py.

## Clouds in Alaska

The average of two forecasts: the National Weather Service (NDFD) and ECMWF (IFS open data, tools/ecmwf.py). The NWS alone smooths Alaska into
30 to 60% cloud, and with "clear" at under 25% the app hid most clear windows.
- Checked against the cloud masks of two satellites (NOAA-20 and NOAA-21, one night pass each, about 1 to 5 AM) on 91 nights, Sep 26 to Dec 25 2026,
  with the forecasts a 4 PM refresh would have had. A place is clear when under 25% of the pixels within 7 km are cloud.
- NWS under 25% (the old rule): found 34% of the clear places, and 40% of its clear calls were at least half open. Average under 40% (now): 55% and 42%.
- Counting only cloud thick enough to hide aurora (infrared emissivity 0.5 and up), the same calls were open 57% (old) and 56% (now) of the time.
- Most of the gain is the cutoff. Averaging adds a little on top: about 4 points more right calls than the NWS alone at the same number of clear calls,
  and about none by the thick-cloud count. The night ahead is better than nights 2 and 3.
- "sky" in regions.js: clear 40, perfect 20 (15 before). Each was picked as the loosest value that holds up about as often as the old one, and checked on nights left out of the pick.
- Limits: one autumn, no ground reports, passes after 1 AM, and satellites see some cloud over cold snow that isn't there.
- If ECMWF can't be reached, the copy that is online is used until its run is 36 hours old, then the NWS alone, times 1.13 (same rarity as the average).

## Fresh data

Goal: data from just before 4 AM and 4 PM Alaska time, every day. GitHub starts scheduled runs hours late, so:
1. on-time.yml asks to start hours ahead, sleeps until 3:54, then starts refresh-and-publish.yml. NWS puts out a new file at about ten to the hour.
2. refresh-and-publish.yml also has its own schedule for refreshes in between, and passes each scheduled start on to on-time.yml.
3. If both miss, the app sees that its Alaska data is from before the last 4 o'clock and reads the clouds straight from NOAA (nws.js, about 5 MB) and averages them with the ECMWF half already online. Kp is always read live. Revelstoke and Edmonton have no such fallback.
Test it: run on-time.yml by hand with test_minutes, or open the app with ?direct.
If a source is down, the clouds that are already online stay up with their own age. US data is public domain. ECMWF's is CC BY 4.0: commercial use is fine, but ECMWF has to be named (credits on the Space weather page).

## Alerts

One short phone alert around 4 PM Alaska time through ntfy.sh, a free notification service. People pick a place and a rating (Good, Exceptional), a Kp level (4 to 9), or both, in the Alerts tab, and subscribe to that pick's topic: colorsky-8r4t-<place>-<pick>. rate.js holds the picks, topic names and wording.
- refresh-and-publish.yml rates tonight (tools/alerts.js plan) with the app's own rate.js, publishes the site, then sends. A tap opens the app on that place and hour.
- Rating plus Kp: both in the same hour. Kp alone goes off under cloud too, and says so. Only dark hours of tonight count.
- Decided once a night per place, by the first refresh with fresh data between 3:50 and 7 PM Alaska time. Later or stale: no alert.
- Never twice: each alert is written to sent.json on the branch alert-log before it is sent. Don't delete that branch, without it nothing is sent.
- Topics are public. Anyone who knows the name can read it or post to it. Reserving names needs a paid ntfy plan.
- ntfy's free limits: 250 messages a day per internet address, a burst of 60, then one per 5 seconds.
- Test with alerts-test.yml (made-up night, throwaway topics). phone-test.yml sends one message marked Test to one real topic, outside the log.

## Live solar wind and news

sun.js reads everything in the browser from NOAA's Space Weather Prediction Center (services.swpc.noaa.gov, public domain, no key). About 10 KB per visit, solar wind every 2 minutes, news every 10. It never changes a rating.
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
