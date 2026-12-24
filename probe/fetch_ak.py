# temporary: raw inputs for the bigger Alaska map
import gzip, json, math, time, sys, urllib.parse, urllib.request
UA={'User-Agent':'color-sky-awe-pilot/1.0'}
R=6378137.0; Y=lambda la: math.log(math.tan(math.pi/4+math.radians(la)/2))*R
X0,Y0,X1o,Y1o=-16898299,8267349,-16391795,9051378
CELL=(Y1o-Y0)/155; GH=332; X1=X0+2*(X1o-X0); Y1=round(Y0+GH*CELL)
print('bbox',X0,Y0,X1,Y1)
def get(u,data=None,t=280): return urllib.request.urlopen(urllib.request.Request(u,data=data,headers=UA),timeout=t).read()
for layer,day in (('VIIRS_Black_Marble','2016-01-01'),('VIIRS_CityLights_2012','2012-01-01')):
    u=('https://gibs.earthdata.nasa.gov/wms/epsg3857/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&LAYERS=%s&STYLES=&CRS=EPSG:3857&BBOX=%d,%d,%d,%d&WIDTH=2000&HEIGHT=3316&FORMAT=image/png&TIME=%s'%(layer,X0,Y0,X1,Y1,day))
    for i in range(4):
        try:
            b=get(u); open('probe/ak/%s.png'%layer,'wb').write(b); print(layer,len(b)); break
        except Exception as e: print(layer,e); time.sleep(15)
f=['[amenity=parking]','[highway~"^(rest_area|services|trailhead)$"]','[information~"trailhead|board"][tourism]','[leisure~"^(slipway|park|nature_reserve|beach_resort)$"]','[natural=beach]',
   '[tourism~"^(viewpoint|picnic_site|camp_site)$"]','[boundary~"national_park|protected_area"]','[place~"^(city|town|village|hamlet)$"]','[natural=water][name]']
boxes={'north':'(62.75,-151.8,66.2,-142.7)','east':'(59.4,-147.35,62.75,-142.7)'}
for k,bb in boxes.items():
    qs={'roads':'[out:json][timeout:250];(way[highway~"^(motorway|trunk|primary|secondary|tertiary|unclassified)$"]%s;);out tags geom qt;'%bb,
        'pois':'[out:json][timeout:250];(%s);out tags center qt;'%''.join('nwr%s%s;'%(x,bb) for x in f)}
    for nm,q in qs.items():
        for i in range(5):
            try:
                b=get('https://overpass-api.de/api/interpreter',urllib.parse.urlencode({'data':q}).encode()); print(k,nm,len(json.loads(b)['elements'])); gzip.open('probe/ak/%s_%s.json.gz'%(k,nm),'wb').write(b); break
            except Exception as e: print(k,nm,e); time.sleep(25)
