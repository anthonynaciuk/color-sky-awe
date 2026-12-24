import urllib.request, urllib.parse, re, json, math, time, gzip, datetime as dt
UA={'User-Agent':'color-sky-awe-pilot/1.0'}
def get(u,data=None,t=200):
    return urllib.request.urlopen(urllib.request.Request(u,data=data,headers=UA),timeout=t).read()
def ls(u):
    try:
        h=get(u).decode('utf8','replace'); return re.findall(r'href="([^"?/][^"]*)"',h)
    except Exception as e: print('ERR',u,e); return []
B='https://dd.weather.gc.ca/today/'
for m in ['model_hrdps/continental/2.5km/','model_rdps/10km/','model_gem_global/15km/grib2/lat_lon/','model_gdps/','model_gdps/15km/']:
    l=ls(B+m); print(m,l[:20])
    for hh in l:
        s=ls(B+m+hh); print('  ',hh,len(s),s[:2],s[-2:])
        if s:
            for f in (s[0],s[-1]):
                fs=[x for x in ls(B+m+hh+f) if re.search('TCDC|Cloud',x,re.I)]; print('     ',f,fs[:8])
                for x in fs[:3]:
                    r=urllib.request.urlopen(urllib.request.Request(B+m+hh+f+x,headers=UA,method='HEAD')); print('       size',r.headers['Content-Length'])
C={'revelstoke':(50.998,-118.196,48.3),'edmonton':(53.546,-113.494,96.6)}
R0=6378137
def mx(lat,lon): return lon*math.pi/180*R0, math.log(math.tan((90+lat)*math.pi/360))*R0
for k,(la,lo,r) in C.items():
    c=math.cos(math.radians(la)); x,y=mx(la,lo); p=(r*1.25+145)*1000/c; n=int(2*p*c/500)
    for lay,t in [('VIIRS_Black_Marble','2016-01-01'),('VIIRS_CityLights_2012','2012-01-01')]:
        u='https://gibs.earthdata.nasa.gov/wms/epsg3857/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&LAYERS=%s&STYLES=&CRS=EPSG:3857&BBOX=%d,%d,%d,%d&WIDTH=%d&HEIGHT=%d&FORMAT=image/png&TIME=%s'%(lay,x-p,y-p,x+p,y+p,n,n,t)
        try: b=get(u); open('probe/%s_%s.png'%(k,lay),'wb').write(b); print(k,lay,len(b),n)
        except Exception as e: print('ERR gibs',k,lay,e)
    a='(around:%d,%f,%f)'%(r*1000,la,lo)
    q1='[out:json][timeout:170];(way[highway~"^(motorway|trunk|primary|secondary|tertiary)$"]%s;);out tags geom qt;'%('(around:%d,%f,%f)'%(r*1300,la,lo))
    q2='''[out:json][timeout:170];(nwr[amenity=parking]%s;nwr[highway~"^(rest_area|services|trailhead)$"]%s;nwr[information~"trailhead|board"][tourism]%s;nwr[leisure~"^(slipway|park|nature_reserve|beach_resort)$"]%s;nwr[natural=beach]%s;nwr[tourism~"^(viewpoint|picnic_site|camp_site)$"]%s;nwr[boundary~"national_park|protected_area"]%s;node[place~"^(city|town|village|hamlet)$"]%s;nwr[natural=water][name]%s;);out tags center qt;'''%((a,)*9)
    for nm,q in [('roads',q1),('pois',q2)]:
        for h in ['https://overpass-api.de/api/interpreter','https://overpass.kumi.systems/api/interpreter','https://overpass-api.de/api/interpreter']:
            try:
                b=get(h,urllib.parse.urlencode({'data':q}).encode(),240); j=json.loads(b); print(k,nm,len(b),len(j['elements']),h)
                gzip.open('probe/%s_%s.json.gz'%(k,nm),'wb').write(b); break
            except Exception as e: print('ERR osm',k,nm,h,e); time.sleep(15)
