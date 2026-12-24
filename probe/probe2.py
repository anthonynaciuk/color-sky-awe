import urllib.request, urllib.parse, json, gzip, time
UA={'User-Agent':'color-sky-awe-pilot/1.0'}
q='[out:json][timeout:120];(way[highway~"^(motorway|trunk|primary|secondary|tertiary)$"](around:62790,50.998,-118.196););out tags geom qt;'
for i in range(5):
    try:
        b=urllib.request.urlopen(urllib.request.Request('https://overpass-api.de/api/interpreter',data=urllib.parse.urlencode({'data':q}).encode(),headers=UA),timeout=150).read()
        print(len(b),len(json.loads(b)['elements'])); gzip.open('probe/revelstoke_roads.json.gz','wb').write(b); break
    except Exception as e: print(e); time.sleep(20)
