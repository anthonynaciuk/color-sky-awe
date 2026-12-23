# Build the pilot's data: clouds (NWS NDFD sky cover frames), light (NASA VIIRS Black Marble), terrain (AWS Terrarium)
import numpy as np, math, io, os, json, base64, urllib.request
from PIL import Image, ImageFilter
R='/home/user/raw/'; OUT='/home/user/aurora/src/data/'
X0,Y0,X1,Y1=-16898299,8267349,-16391795,9051378; W,H=500,774
def blur(a,s):
    if s<=0: return a
    n=int(3*s)+1; x=np.arange(-n,n+1); k=np.exp(-x*x/(2*s*s)); k/=k.sum()
    a=np.apply_along_axis(lambda r: np.convolve(np.pad(r,n,mode='edge'),k,'valid'),1,a)
    return np.apply_along_axis(lambda r: np.convolve(np.pad(r,n,mode='edge'),k,'valid'),0,a)
def cover(img):
    a=np.asarray(img).astype(float); r,g,b=a[...,0],a[...,1],a[...,2]
    gray=a.mean(2); blu=b-r
    c=np.interp(gray,[132,142,161,170],[100,93,75,68])
    cb=np.interp(b,[163,189,255],[75,66,45])
    cs=np.clip(45-np.maximum(0,190-r)*1.5,0,45)
    c=np.where(blu>=4,np.where(b>=254,cs,cb),c)
    return np.clip(blur(c,2.5),0,100)
GW,GH=100,155
def down(a): return np.asarray(Image.fromarray(a.astype(np.float32)).resize((GW,GH),Image.BILINEAR))
frames={}
for n in ['n1_03','n1_06','n1_09','n1_12','n2_03','n2_06','n2_09','n2_12']:
    frames[n]=down(cover(Image.open(R+'frames/%s.png'%n).convert('RGB')))
# --- light: VIIRS Black Marble 2016 (visual composite) -> upward light proxy -> skyglow
a=np.asarray(Image.open(R+'frames/light.png').convert('RGB')).astype(float)
r,g,b=a[...,0],a[...,1],a[...,2]; Y=0.3*r+0.59*g+0.11*b
w=np.clip((r-0.85*b)/(0.15*b+1),0,1); L=np.where(Y>40,Y*w,0)/255.0
L=L**2.2  # undo display gamma -> roughly linear radiance
# Walker-like falloff kernel, distances in true km (mercator px ~0.49 km at 61N)
px_km=(X1-X0)/W/1000*math.cos(math.radians(61.1))
n=260; yy,xx=np.mgrid[-n:n+1,-n:n+1]; d=np.hypot(xx,yy)*px_km
k=(d+1.5)**-2.5; k[d>140]=0
def fftconv(A,K):
    sh=(A.shape[0]+K.shape[0],A.shape[1]+K.shape[1])
    F=np.fft.rfft2(A,sh)*np.fft.rfft2(K,sh); C=np.fft.irfft2(F,sh)
    o=K.shape[0]//2; return C[o:o+A.shape[0],o:o+A.shape[1]]
glow=np.maximum(fftconv(L,k),0)
ref=glow.max(); glow=glow/ref
np.save(R+'glow.npy',glow)
lg=np.log10(np.maximum(glow,1e-6))
sky=np.clip((lg-math.log10(0.012))/(math.log10(0.5)-math.log10(0.012)),0,1)  # 0 dark .. 1 washed out
al=np.clip((lg-math.log10(0.0015))/(math.log10(0.5)-math.log10(0.0015)),0,1)**1.25
img=np.zeros((H,W,4),np.uint8)
col=np.stack([255*np.ones_like(al), 190+60*al, 60+150*al**4],-1)
img[...,:3]=col.astype(np.uint8); img[...,3]=(al*245).astype(np.uint8)
Image.fromarray(img,'RGBA').resize((W*2,H*2),Image.BICUBIC).save(OUT+'light.png',optimize=True)
dark=down(1-sky)
# --- terrain from AWS Terrarium z9
z=9
def tx(lon): return (lon+180)/360*2**z
def ty(lat): lr=math.radians(lat); return (1-math.log(math.tan(lr)+1/math.cos(lr))/math.pi)/2*2**z
lon0,lon1=X0/20037508.34*180,X1/20037508.34*180
def lat_of(Yv): return math.degrees(2*math.atan(math.exp(Yv/6378137))-math.pi/2)
la1,la0=lat_of(Y1),lat_of(Y0)
xa,xb=int(tx(lon0)),int(tx(lon1)); ya,yb=int(ty(la1)),int(ty(la0))
os.makedirs(R+'tiles',exist_ok=True)
mos=np.zeros(((yb-ya+1)*256,(xb-xa+1)*256))
for x in range(xa,xb+1):
    for y in range(ya,yb+1):
        f=R+'tiles/%d_%d.png'%(x,y)
        if not os.path.exists(f):
            urllib.request.urlretrieve('https://s3.amazonaws.com/elevation-tiles-prod/terrarium/%d/%d/%d.png'%(z,x,y),f)
        t=np.asarray(Image.open(f).convert('RGB')).astype(float)
        mos[(y-ya)*256:(y-ya+1)*256,(x-xa)*256:(x-xa+1)*256]=t[...,0]*256+t[...,1]+t[...,2]/256-32768
# our bbox in tile pixel coords (both web mercator -> linear crop)
TW,TH=W*2,H*2
px0=(tx(lon0)-xa)*256; px1=(tx(lon1)-xa)*256; py0=(ty(la1)-ya)*256; py1=(ty(la0)-ya)*256
e=np.asarray(Image.fromarray(mos.astype(np.float32)).crop((px0,py0,px1,py1)).resize((TW,TH),Image.BILINEAR))
cell=(X1-X0)/TW*math.cos(math.radians(61.1))
gy,gx=np.gradient(e,cell)
az,alt=math.radians(315),math.radians(40)
slope=np.arctan(np.hypot(gx,gy)); aspect=np.arctan2(-gx,gy)
hs=np.sin(alt)*np.cos(slope)+np.cos(alt)*np.sin(slope)*np.cos(az-aspect)
hs=np.clip(hs,0,1)
land=e>1
v=np.where(land, 5+52*hs**2.2, 2)
# faint 500 m contours
fr=(e/500)%1; edge=(np.minimum(fr,1-fr)<0.012*np.maximum(1,np.hypot(gx,gy)*30))&land&(e>250)
v=np.where(edge,v+11,v)
coast=land^np.asarray(Image.fromarray(land.astype(np.uint8)*255).filter(ImageFilter.MinFilter(3)))>0
v=np.where(coast&land,v+26,v)
rgb=np.stack([v,v*1.02,v*1.08+np.where(land,0,6)],-1)
Image.fromarray(np.clip(rgb,0,255).astype(np.uint8)).save(OUT+'terrain.jpg',quality=84)
# --- pack grids into data.js
def b64(a): return base64.b64encode(np.clip(np.round(a),0,255).astype(np.uint8).tobytes()).decode()
snap={'grid':{'w':GW,'h':GH},'bbox':[X0,Y0,X1,Y1],
 'clouds':{k:b64(v) for k,v in frames.items()},
 'dark':b64(dark*250)}
json.dump(snap,open(R+'grids.json','w'))
print('ok', {k:round(float(v.mean()),1) for k,v in frames.items()})
# report darkness at some places
def at(lat,lon):
    Xm=lon*20037508.34/180; Ym=math.log(math.tan((90+lat)*math.pi/360))*6378137
    i=int((Xm-X0)/(X1-X0)*W); j=int((Y1-Ym)/(Y1-Y0)*H); return round(float(1-sky[j,i]),3)
for nm,la,lo in [('Anch dt',61.217,-149.89),('Glen Alps',61.1035,-149.6835),('Hatcher',61.775,-149.31),('Wasilla',61.58,-149.44),('Talkeetna',62.323,-150.113),('Willow',61.747,-150.037),('Eklutna L',61.41,-149.135)]:
    print(nm,at(la,lo))
