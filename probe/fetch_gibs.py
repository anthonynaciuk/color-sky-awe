import os; os.makedirs('probe/ak',exist_ok=True)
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
