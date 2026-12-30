# Aurora viewing pilot (about 25% of tier 1)

Plain HTML, CSS and JavaScript. No build step. Open index.html in Chrome to run it.

Files
- First screen: header, map, legend and time slider fit any phone without scrolling. The map takes the height the rest leaves (.first in style.css).
- index.html, style.css: layout and look (map style 12: weighted cloud hatching, blue clear-pocket outlines, yellow light glow on black terrain).
- app.js: everything the app does: scores, 5-step outlook, map drawing, hour slider, spot sheet, space weather.
- rate.js: how a night is rated (score, verdict), shared by the app and the alerts. alerts-ui.js: the Alerts tab.
- boot.js: picks the region and loads its data. tour.js: first-time walkthrough. moon.js: moon phase and height (SunCalc formulas, BSD license).
- sun.js, sun.css: top of the Space weather page, see Live solar wind and news.
- nws.js: web worker that reads the NWS cloud forecast (GRIB2) straight from NOAA's public AWS copy and averages it with data/ecmwf.json, see Fresh data.
- data/grids.js: Alaska's grid size, map bounds, cloud frame times and the darkness grid (base64 bytes).
- data/clouds.png: cloud cover frames, average of NWS and ECMWF, 200x332 each, stacked top to bottom (written by the refresh). data/ecmwf.json: the ECMWF half alone, only read by nws.js and the next refresh.
- data/kp.js: NOAA SWPC Kp snapshot. app.js also tries a live refresh.
- plan.js: share a spot and hour, see Share the plan.
- card.js: someone's aurora photo as a picture for a social media story, see Photo card.
- saved.js: saved spots and their alert switch. spot-alerts.js: what a spot alert says, shared with the alerts.
- sw.js, offline.js, offline.css: works without signal, see Without signal.
- near.js: Near me, distances by road worked out on the phone. data/net.js: the road network for it.
- data/places.js: spots, towns, roads. data/terrain.webp, data/light.webp: map pictures, web mercator, bounds in grids.js.
- tools/: refresh.py (with ecmwf.py) and refresh_canada.py run in GitHub Actions, wait_until_four.py times them. The build_*.py tools and process.py (first pilot) made the fixed map data.

Alaska score = 100 x (1 - cloud/100) x darkness x how open the view north is.

## Darkness and dark spots (Alaska)

- tools/glow.py works out how bright the sky is from a place: NASA night lights out to 140 km, falling off with d^-2.5 and haze, lights to the north
  counting most, and mountains hiding part of the glow behind them. Small towns and lit businesses add a little light of their own.
  Downtown Anchorage = 0, no city light = 1. tools/build_dark_alaska.py makes the darkness grid and the light picture from it.
- tools/build_spots_alaska.py picks the spots: mapped pullouts, public lots and side roads outside towns (about a mile past the small ones),
  with a dark sky and an open view north. Not: roads and lots tagged private or for customers, residential streets, bases, roads closed in winter,
  highway stretches with no pullout. Nobody has checked the spots in person.
- Towns are only names on the map. Tapping one, or using your location, shows how it is there and the nearest place that is darker.
- Names, miles and minutes go by road (tools/net.py, OpenStreetMap, everyday speeds). A straight line would lead across Knik Arm.
- Near me: the position stays in the page's memory. It is never sent or stored. ?here=61.32,-149.57 pretends to be somewhere.
- The Revelstoke and Edmonton maps still ignore mountains when they work out city glow.

## Alaska map

59.4 to 66.2 N, 151.8 to 142.7 W: the first Southcentral box doubled to the north and to the east, same detail (about 2.5 km cells).
- Areas (data/regions.js, "areas"): Anchorage, Denali, Fairbanks, Glennallen, Valdez. The verdict and lists are about the area in the middle of the map. ?area=fairbanks opens one directly.
  The menu at the top lists every area and region, so more places never need more room on the screen. It also shows the area the map is on.
- Names of the nights (nightName in rate.js): until 3 AM the running night is Tonight. From 3 AM the evening ahead is Tonight and the rest of the running night is This morning. Used by the slider, Spots, Space weather and shared plans.
- Kp levels ("goodKp" and "bands"): the lowest Kp that can rate Good. 4 in the south, 3 from Cantwell and Glennallen north, 2 from Nenana and Delta Junction north. Right at that Kp only under a perfect sky ("sky" in regions.js, 20% cloud or less). Each is one number in regions.js.
- To rebuild: tools/build_alaska.py (terrain), tools/build_places_alaska.py (roads and towns), then tools/build_dark_alaska.py and tools/build_spots_alaska.py.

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

## Without signal

After one visit with signal the app opens with none: map, spots, roads, Near me, and the last forecast with its age.
- sw.js (a service worker) keeps one whole copy on the phone: the shared files plus each region that was opened. Alaska takes about 1.6 MB, a new forecast about 0.6 MB of that.
- tools/offline_list.js writes files.json, a list of every published file with its fingerprint, on each publish. A new file is covered by being in the site; there is no list to keep by hand. Don't load scripts, styles or fonts from other sites: those are missing without signal.
- New code and data still show on the next open: files.json is asked for first, uncached, and only files that changed are downloaded. If the site doesn't answer in 4 seconds, or the new files take over 9, the copy opens and the page switches by itself once the rest is in.
- The copy is replaced as a whole or not at all, so cloud pictures and their times always belong together.
- offline.js shows the strip under the verdict: no signal, or a forecast over 13 hours old. Amber from 13 hours, red from 24, and then the verdict loses its color. The hours stop where the forecast ends; after that only the dark spots are left.
- It also keeps the clouds and Kp the app read itself from NWS and NOAA, so the last forecast someone saw is the one they get.
- Live only: solar wind, solar news, a region that was never opened, alerts sign-up.
- Phones may clear it: Safari does after about a week without a visit.
- Safari: in the very tab that opened the app for the first time, going back to it later can skip the copy. A reload, a new tab or a shared link uses it.
- Off switch: publish files.json as {"off":true} and every phone drops its copy on the next open.

## Alerts

One short phone alert around 4 PM Alaska time through ntfy.sh, a free notification service. People pick a place and a rating (Good, Exceptional), a Kp level (4 to 9), or both, in the Alerts tab, and subscribe to that pick's topic: colorsky-8r4t-<place>-<pick>. rate.js holds the picks, topic names and wording.
- refresh-and-publish.yml rates tonight (tools/alerts.js plan) with the app's own rate.js, publishes the site, then sends. A tap opens the app on that place and hour.
- Rating plus Kp: both in the same hour. Kp alone goes off under cloud too, and says so. Only dark hours of tonight count.
- Decided once a night per place, by the first refresh with fresh data between 3:50 and 7 PM Alaska time. Later or stale: no alert.
- Never twice: each alert is written to sent.json on the branch alert-log before it is sent. Don't delete that branch, without it nothing is sent.
- Topics are public. Anyone who knows the name can read it or post to it. Reserving names needs a paid ntfy plan.
- ntfy's free limits: 250 messages a day per internet address, a burst of 60, then one per 5 seconds.
- Test with alerts-test.yml (made-up night, throwaway topics). phone-test.yml sends one message marked Test to one real topic, outside the log.

## Saved spots and their alerts

saved.js keeps the saved spots in the browser (localStorage 'aurora.saved.v1'), nowhere else. No account, nothing is sent. Another browser or phone doesn't have them.
- A saved spot is matched by place, not by id: at the start it takes the nearest spot within 1.5 km. If there is none, the saved copy stays in the list, marked "Off the map now".
- Alerts: the spots are in 61 fixed groups (data/groups.js, tools/build_groups.js, up to 8 spots, about 60 km across). One topic per group and rating: colorsky-8r4t-near-<group>-good or -exceptional. It goes off when a spot of the group reaches the rating, and names the ones that do (spot-alerts.js, shared by the app and tools/alerts.js).
- Why groups: ntfy takes 250 messages a day from one address, and nobody can see who listens. ntfy.sh also refuses posts from other web pages, so the app can't tell the sender what somebody saved. A channel for each person, or Kp picks for a spot, would need a small server.
- Never change or remove a group id: people listen to topics named after it. After new spots, run tools/build_groups.js; it only adds.
- Any number of people can listen. The messages grow with places: a perfectly clear night everywhere takes about 77 at Kp 4, 219 at Kp 7, 241 at Kp 8. At Kp 9 it would pass MAX (245 in tools/alerts.js): area alerts go first and the last groups are left out, with a line in the run's log.
- Links: ?near=<group> (from an alert) and ?saved open the Saved list, ?saved=lat,lon a saved spot.

## Live solar wind and news

sun.js reads everything in the browser from NOAA's Space Weather Prediction Center (services.swpc.noaa.gov, public domain, no key). About 10 KB per visit, solar wind every 2 minutes, news every 10. It never changes a rating.
- Right now: products/geospace/propagated-solar-wind-1-hour.json has the last hour measured upstream and when each minute reaches Earth. Strength is the Kp that wind can drive, Newell et al. 2008: 0.05 + 2.244e-4 v^(4/3) B^(2/3) sin^(8/3)(clock angle / 2) + 2.844e-6 n^(1/2) v^2. "Enough" is within 0.5 of the Kp where Good starts there. A change of 0.7 between what is landing and what is on its way is "picking up" or "easing off". No call when the reading is over 20 minutes old.
- It only says go look when the sun is 6 degrees or more below the horizon and the clearest spot has under 60% cloud.
- News: storm warnings, watches and sudden impulses from products/alerts.json, coronal hole streams and eruptions from fixed rules over text/discussion.txt, flares M1 and up, and the next Kp 4+ day in the 27-day outlook. What the rules can't read is left out, and NOAA's own text is one tap away.
- Test it: ?sun=quiet, short, rising, active, storm, easing, stale or dead (labeled as sample data).

## Share the plan

plan.js. In a spot, pick an hour and press Share: the phone's share menu gets a short text (night and hour, spot, drive and when to leave from the
area's town) and a link. Where there is no share menu, the text is copied. Nothing is sent by the app itself.
- Link: ?spot=lat,lon&at=2026-12-26T08:00Z&region=...&area=... It holds the spot and the hour, never the sender's position.
- It opens on the plan: the way there on the map, when to leave, when to be there, and the newest forecast for that hour, which can differ from the day it was sent.
- "From me" starts the drive where the reader is. The position stays in the page's memory.
- A link for a past night, or a spot that is no longer in the data, says so. The first-time walkthrough waits until a visit without a plan.

## Photo card

card.js. The picture button on the map takes a photo from the phone and makes a 1080 x 1920 card for a story: the photo, and small under it place, date, Kp and
"Found with" the app's name (the h1 of index.html). Share hands it to the phone's share menu, Save keeps it.
- The photo never leaves the phone by itself: it is read and drawn in the browser. The shared file is a new picture, so the photo's hidden data (GPS, camera) is not in it. No text or link goes along, and the card holds no address.
- Fill crops to the story, drag and pinch to choose the part. Whole shows all of it, on a dark blur of its own colors. Wide photos start in Whole.
- Date comes from the photo (EXIF, JPEG only). Its GPS is never read.
- Kp is the one of the three hours the photo was taken in, as measured by NOAA: about a week back with signal, a day and a half without. If only the forecast for those hours is there, the sheet says so. For older photos Kp and place start empty. They are the person's to fill in.
- Place starts as the area on the map, never a spot, and only for those recent photos.
- Text stays between rows 250 and 1550, clear of the buttons Instagram and others lay over a story.
- The page doesn't reload for new data while the sheet is open, or coming back from the photo picker would lose the photo. Works without signal.

## Regions

data/regions.js lists the areas. Open one directly with ?region=revelstoke, ?region=edmonton or ?region=alaska; boot.js remembers the last one on the device.
Alaska keeps its files in data/. Areas with a radiusKm keep theirs in data/<region>/ and work differently:
- Clouds: tools/refresh_canada.py, Environment and Climate Change Canada (HRDPS, then RDPS, then GDPS). Its licence allows commercial use and asks for the source to be named.
- Spots: computed by tools/build_places.py from OpenStreetMap places (ODbL), darkness, and hills and trees to the north. Not checked in person.
- Score = clear sky (overhead and to the north) x darkness x open view north.
- Clocks: BC and Alberta stopped changing clocks in 2026 (UTC-7 and UTC-6 all year), so tz is a fixed offset (Etc/GMT+7 means UTC-7). A phone with old time zone data would otherwise be an hour off in winter.
- Ratings (these areas): goodKp is the lowest Kp that can be Good, and only with under 25% cloud at a dark spot that opens north. Exceptional needs one Kp more and a perfect night.

To add an area: add it to data/regions.js, then run tools/fetch_osm.py, tools/build_terrain.py, tools/build_light.py and tools/build_places.py once.
