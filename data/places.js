// Viewing spots and main roads. Coordinates are approximate (hand-entered for the pilot).
// Full app: spots curated by Tony; roads from OpenStreetMap (ODbL, attribution required).
window.SPOTS = [
  {id:"hatcher",  name:"Hatcher Pass, upper road", lat:61.776, lon:-149.335, note:"Past the gate area above Independence Mine"},
  {id:"eklutna",  name:"Eklutna Lake",             lat:61.410, lon:-149.135, note:"Lake lot, open view north and east"},
  {id:"knik",     name:"Knik River Road",          lat:61.515, lon:-148.930, note:"Pullouts past Jim Creek"},
  {id:"willow",   name:"Willow",                   lat:61.747, lon:-150.037, note:"Parks Highway pullouts"},
  {id:"talkeetna",name:"Talkeetna riverfront",     lat:62.323, lon:-150.113, note:"Wide view of the river and range"},
  {id:"bigLake",  name:"Big Lake",                 lat:61.521, lon:-149.955, note:"Lake shore, low horizon"},
  {id:"chickaloon",name:"Glenn Hwy at Chickaloon", lat:61.795, lon:-148.460, note:"River flats pullouts"},
  {id:"sheepMtn", name:"Sheep Mountain area",      lat:61.812, lon:-147.505, note:"Glenn Highway, very dark"},
  {id:"arctic",   name:"Arctic Valley Road",       lat:61.247, lon:-149.536, note:"Closest dark-ish spot to town"},
  {id:"glenAlps", name:"Glen Alps trailhead",      lat:61.104, lon:-149.684, note:"Above town, faces the city glow"},
  {id:"turnagain",name:"Turnagain Pass",           lat:60.785, lon:-149.184, note:"Seward Highway lots"},
  {id:"hope",     name:"Hope",                     lat:60.920, lon:-149.640, note:"Turnagain Arm shore"},
  {id:"skilak",   name:"Skilak Lake Road",         lat:60.440, lon:-150.330, note:"Kenai NWR pullouts"},
  {id:"anchorage",name:"Anchorage (for comparison)",lat:61.217,lon:-149.890, note:"Downtown, washed out"}
];
window.TOWNS = [["Anchorage",61.217,-149.89],["Wasilla",61.581,-149.44],["Palmer",61.6,-149.11],["Talkeetna",62.323,-150.113],["Soldotna",60.487,-151.06],["Seward",60.104,-149.44],["Homer",59.643,-151.548],["Whittier",60.773,-148.684],["Moose Pass",60.488,-149.369],["Girdwood",60.961,-149.166]];
window.ROADS = [
  // Glenn Highway
  [[61.217,-149.89],[61.23,-149.73],[61.32,-149.57],[61.46,-149.36],[61.55,-149.2],[61.6,-149.11],[61.71,-148.89],[61.795,-148.46],[61.80,-148.0],[61.812,-147.505],[61.9,-147.3]],
  // Parks Highway
  [[61.55,-149.2],[61.581,-149.44],[61.575,-149.8],[61.63,-149.82],[61.747,-150.037],[61.95,-150.07],[62.10,-150.07],[62.31,-150.23],[62.5,-150.17],[62.74,-150.08],[62.8,-150.0]],
  // Talkeetna Spur
  [[62.10,-150.07],[62.2,-150.08],[62.323,-150.113]],
  // Hatcher Pass Road
  [[61.6,-149.11],[61.66,-149.15],[61.72,-149.2],[61.776,-149.28],[61.776,-149.335],[61.77,-149.45],[61.74,-149.75],[61.747,-150.037]],
  // Knik River Road
  [[61.55,-149.03],[61.515,-148.93],[61.48,-148.78]],
  // Eklutna Lake Road
  [[61.46,-149.36],[61.44,-149.25],[61.41,-149.135]],
  // Seward Highway
  [[61.217,-149.89],[61.03,-149.80],[60.97,-149.45],[60.94,-149.17],[60.84,-148.98],[60.80,-149.06],[60.785,-149.184],[60.71,-149.31],[60.73,-149.42],[60.63,-149.50],[60.53,-149.55],[60.49,-149.37],[60.25,-149.38],[60.104,-149.44]],
  // Hope Highway
  [[60.73,-149.42],[60.83,-149.52],[60.92,-149.64]],
  // Sterling Highway
  [[60.53,-149.55],[60.49,-149.83],[60.52,-150.2],[60.54,-150.77],[60.487,-151.06],[60.33,-151.27],[60.05,-151.66],[59.8,-151.75]],
  // Skilak Lake Road
  [[60.52,-150.2],[60.44,-150.33],[60.48,-150.55]]
];
