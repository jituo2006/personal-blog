"""给「眼中星空」开头加上逐渐变长的星体光迹。

用法：python3 add_star_streaks.py 输入.mp4 输出.mp4
依赖：ffmpeg、numpy、opencv-python。输入须为 1920x1080、24fps。

T/R/CX/CY 是逐帧量出来的瞳孔位置（时间、半径、圆心），只适用于这一条视频，
换素材时要重新量。光迹只画在瞳孔范围内，所以不会盖到虹膜和少女的脸。
"""
import cv2,numpy as np,subprocess as sp,sys
src,dst=sys.argv[1:3]
W,H,FPS=1920,1080,24
rd=sp.Popen(['ffmpeg','-v','error','-i',src,'-f','rawvideo','-pix_fmt','bgr24','-'],stdout=sp.PIPE)
wr=sp.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','bgr24','-s',f'{W}x{H}','-r',str(FPS),'-i','-','-c:v','libx264','-crf','15','-preset','medium','-pix_fmt','yuv420p','-movflags','+faststart',dst],stdin=sp.PIPE)
k=1920/523
T=[0,.667,.833,1,1.167,1.333,1.5,1.667,1.833,2.0]
R=[1500,1150,900,735,605,485,367,250,147,75]
CX=[960,930,245*k,244*k,247*k,255*k,262*k,267*k,272*k,278*k]; CY=[540,540,540,540,540,532,532,503,505,450]
rng=np.random.default_rng(7); N=1500
ang=rng.uniform(0,2*np.pi,N); rad=np.sqrt(rng.uniform(.004,1,N))*3.2; X=rad*np.cos(ang)*1.3; Y=rad*np.sin(ang)
Z0=rng.uniform(0,9,N); br=rng.uniform(.25,1,N)**2; tint=np.stack([np.ones(N),rng.uniform(.86,1,N),rng.uniform(.75,1,N)],1)
ts=np.linspace(0,2.2,2201)
sp_=np.interp(ts,[0,.12,.5,1.1,1.6,2.2],[.15,.5,3.2,7.0,6.0,3]) ; cum=np.concatenate([[0],np.cumsum(sp_)*(ts[1])])
pos=lambda t:np.interp(t,ts,cum[:-1])
yy,xx=np.mgrid[0:H,0:W].astype(np.float32)
i=0
while True:
    b=rd.stdout.read(W*H*3)
    if len(b)<W*H*3: break
    im=np.frombuffer(b,np.uint8).reshape(H,W,3); t=i/FPS; i+=1
    if 0.04<t<1.85:
        c=(np.interp(t,T,CX),np.interp(t,T,CY)); r=np.interp(t,T,R); s=r/1150 if r<1150 else 1
        d=np.sqrt((xx-c[0])**2+(yy-c[1])**2); m=np.clip((r*.97-d)/(r*.16),0,1)[...,None]
        amt=np.interp(t,[0,.15,.6,1.1,1.5,1.85],[0,.1,.75,1,.7,0])
        f=im.astype(np.float32); acc=np.zeros_like(f); n=14
        for j in range(n):
            z=1+.075*amt*j/(n-1); M=np.float32([[z,0,c[0]*(1-z)],[0,z,c[1]*(1-z)]])
            acc+=cv2.warpAffine(f,M,(W,H),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_REFLECT)
        blur=acc/n*1.12
        lay=np.zeros((H,W,3),np.float32)
        z1=(Z0+pos(t))%9+.25; dz=pos(t)-pos(max(0,t-.032)); z0=z1-dz
        ok=(z0>.2)
        f0=900*s
        p1=np.stack([c[0]+f0*X/z1,c[1]+f0*Y/z1],1); p0=np.stack([c[0]+f0*X/np.maximum(z0,.2),c[1]+f0*Y/np.maximum(z0,.2)],1)
        for q in np.nonzero(ok)[0]:
            a,e=p1[q],p0[q]
            if not (-200<a[0]<W+200 and -200<a[1]<H+200): continue
            L=np.hypot(*(e-a))
            if L>420*s: e=a+(e-a)*420*s/L; L=420*s
            I=br[q]*min(1,2.6/z1[q])*np.clip((9.25-z1[q])/2,0,1)*(1/(1+L/160))
            th=1 if z1[q]>1.6 else 2
            cv2.line(lay,tuple(int(v*8) for v in a),tuple(int(v*8) for v in e),tuple(float(v)*255*I for v in tint[q]),th,cv2.LINE_AA,3)
        lay=lay+cv2.GaussianBlur(lay,(0,0),4)*.6
        eff=f*(1-min(1,amt*1.1))+blur*min(1,amt*1.1)
        eff=255-(255-np.clip(eff,0,255))*(255-np.clip(lay*amt,0,255))/255
        im=np.uint8(np.clip(f*(1-m)+eff*m,0,255))
    wr.stdin.write(im.tobytes())
wr.stdin.close(); wr.wait(); print(i)
