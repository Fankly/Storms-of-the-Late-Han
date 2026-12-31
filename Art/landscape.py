"""Build one north-up relief from the playable Atlas. The roads use the same endpoints as C#."""
from pathlib import Path
from math import atan2, pi, sin, cos, hypot
import random
import re
import numpy as np
from atelier import Mesh, tint, mix, colour, band
from architecture import hall, bridge, skiff, road_gate
from miniatures import pine, wood

ROOT=Path(__file__).resolve().parents[1]
SOURCE=(ROOT/'Game/Core/Geography.cs').read_text()
SITES={int(i):(float(x),float(y)) for i,x,y in re.findall(r'new Site\((\d+), "[^"]+", "[^"]+", "[^"]+", ([-.\d]+)f?, ([-.\d]+)f?\)',SOURCE)}
ROADS={int(i):(int(a),int(b),land,float(t or .5)) for i,a,b,land,t in re.findall(r'new Road\((\d+), (\d+), (\d+), "[^"]+"(?:, Land\.(\w+))?(?:, (\.\d+)f)?\)',SOURCE)}
assert len(SITES)==len(ROADS)==9


def point(road,t):
    a,b,_,_=ROADS[road];x,y=SITES[a];u,v=SITES[b]
    return x+t*(u-x),y+t*(v-y)


def spline(pts):
    a=[pts[0],*pts,pts[-1]];points=[]
    for i in range(1,len(a)-2):
        p,q,r,s=[np.array(t) for t in a[i-1:i+3]]
        count=max(6,int(hypot(*(r-q))*5))
        for j in range(count):
            t=j/count
            points.append(tuple(.5*(2*q+(-p+r)*t+(2*p-5*q+4*r-s)*t*t+(-p+3*q-3*r+s)*t*t*t)))
    points.append(pts[-1]);return points


def channels():
    return [(spline(pts),width) for width,pts in [
        (.81,[(-21,8.3),(-13,8.8),(-10,7.4),(-8.3,6.8),(-7.1,7.1),(-4.8,6.05),(-1.9,6.65),(-.21,6.83),point(10,.54),(3.24,5.72),(4.39,6.04),(6.52,5.92),(8,6.6),point(7,.46),(11.2,6.14),(12.5,6.98),(13.5,6.75),(15.6,7.26),(19.9,6.14)]),
        (.493,[(5.96,5.91),(6.81,5.15),point(28,.5),(6.54,2.42),(6.85,1.95),(9.3,.8),(13,-.27),(14.5,-2.8),(20,-3.55)]),
        (.285,[(-20,5.8),(-14.5,5.65),(-10,5.1),(-7.8,5.37),(-6.2,5.14),(-3.19,5.3),(-2.5,6.5)]),
        (.45,[(-21,1),(-15,.27),(-13,-1.5),(-10.8,-2.54),(-9.55,-2.18),(-8.12,-2.51),(-6.7,-3.46),(-4.2,-4.4),(-3.1,-6.6),(-4,-10)]),
        (.312,[(.25,22),(.42,16.86),(1.21,14.3),(1.87,12.94),(2.04,11.1),(1.86,9.82),(2.39,8.29),(2.38,6.76),(3,5.8)]),
        (.241,[(17,18),(15,15),(13.21,13.69),(12.31,12),(10.31,11.4),(8.7,11.85),(7.5,11),(6.8,9.72),(6.6,8.95)])]]


def separation(x,y,points):
    best=np.full_like(x,1e5)
    for (a,b),(u,v) in zip(points,points[1:]):
        dx=u-a; dy=v-b
        t=np.clip(((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy),0,1)
        best=np.minimum(best,(x-a-t*dx)**2+(y-b-t*dy)**2)
    return np.sqrt(best)


class Relief:
    def __init__(self,rivers):
        # Slightly irregular triangulation lets a warm grazing light describe the ridges.
        rng=np.random.default_rng(248)
        nx,ny=274,207
        self.dx=42/(nx-1);self.dy=34/(ny-1)
        x,y=np.meshgrid(np.linspace(-21,21,nx),np.linspace(-10.5,23.5,ny))
        x+=rng.uniform(-.049,.049,size=x.shape);y+=rng.uniform(-.051,.051,size=y.shape)
        roads=np.minimum.reduce([separation(x,y,[SITES[a],SITES[b]]) for a,b,_,_ in ROADS.values()])
        towns=np.minimum.reduce([np.hypot(x-a,y-b) for a,b in SITES.values()])
        river=np.minimum.reduce([separation(x,y,parts[::3]+([parts[-1]] if (len(parts)-1)%3 else []))-width*.63 for parts,width in rivers])
        flat=np.minimum(np.minimum((towns-1.48)*1.45,(roads-.5)*1.62),(river-.03)*1.31)
        flat=np.clip(flat,0,1)
        f=np.sin; g=np.cos
        heights=np.zeros_like(x)
        warp=x+.38*f(2*y+x*.9)+.07*g(y*9+x*2)
        for a,b,w,d,h in [(-15,12,4,3,3),(-11,11,3.5,4.2,3.3),(-9.6,13.8,3,3.1,4.1),(-6.6,12.3,2.8,3.6,3.6),(-4,9.2,1.57,3.2,2.9),(-2.1,11.43,2,3,3.5),(-1.5,15,3.2,2.7,3.6),(.5,9,1.1,1.6,1.6),(4.7,18,5,2.1,2.7),(12.5,16,2.8,3,2.2),(-11.63,2.5,2,1.7,2.3),(-7.11,1.4,2.7,1.64,2.01),(-4,1,3.5,2.3,2.4),(-4,4.13,.89,1.8,1.71),(.82,3.08,1.02,2.3,1.35),(.41,-1.73,4,2,2.57),(3,-2.39,4,2.07,3.1),(10,-2.81,3,2.3,2.27),(12.83,9.02,2,1.55,2.3),(14.44,3.5,1.62,2.1,2.12),(-15,-5,3.8,2.7,2.65),(-9,-6,2.9,2.2,2.4)]:
            heights=np.maximum(heights,h*np.exp(-((warp-a)/w)**2-((y-b)/d)**2))
        ridges=.66+.28*f(x*2.7+y*1.03)*g(y*1.89-x*1.04)+.096*f(x*6.1+y*3.4)+.063*g(y*7-x*5.8)
        heights=(heights*ridges + .064+.042*f(.9*x+2*y)+.037*g(x*2.5-y*.43))*flat
        heights+=rng.uniform(.004,.045,x.shape)*flat
        self.h=heights
        self.towns=towns;self.river=river;self.roads=roads
        pattern=g(x*.67-y*.49)+.38*f(x*1.54+y*2.87)+.29*f(4.9*x+3.6*y)+.116*f(x*11.52)
        color=np.clip(.44+.24*pattern-.22*(y-8)/14-.27*heights,.02,.94)
        a=np.array(colour('719569'));b=np.array(colour('D9C37D'))
        ground=a[None,None,:]*(1-color[:,:,None])+b[None,None,:]*color[:,:,None]
        for k,c in [(np.clip(.77-(river+.12)*1.13,0,1),'81A781'),(np.clip((.75-roads)*.74,0,.49),'DAB77A'),(np.clip(heights*1.47-.15,0,1),'557F62'),(np.clip(heights*1.41-.75,0,1),'53726B'),(np.clip(heights*.71-.804,0,1),'8AA49D'),(np.clip(heights*1.41-3.03,0,1),'F1EACF')]:
            ground=ground*(1-k[:,:,None])+np.array(colour(c))[None,None,:]*k[:,:,None]
        # Face colours are averaged locally, so distant geometry stays quiet behind the flags.
        m=Mesh();m.vertices=list(zip(x.flatten(),y.flatten(),heights.flatten()))
        flatcolor=ground.reshape((-1,4))
        for row in range(ny-1):
            for col in range(nx-1):
                i=row*nx+col; a=i;b=i+1;c=b+nx;d=a+nx
                faces=((a,b,c),(a,c,d)) if (row+col)%2 else ((a,b,d),(b,c,d))
                for f0 in faces:
                    m.faces.append(f0);m.colours.append(tuple((flatcolor[f0[0]]+flatcolor[f0[1]]+flatcolor[f0[2]])/3))
        self.mesh=m

    def sample(self,x,y):
        u=(x+21)/self.dx; v=(y+10.5)/self.dy
        a=int(u); b=int(v);p=u-a;q=v-b
        h=self.h
        height=h[b,a]*(1-p)*(1-q)+h[b,a+1]*p*(1-q)+h[b+1,a]*(1-p)*q+h[b+1,a+1]*p*q
        return height,min(self.roads[b,a]-.32,self.river[b,a]-.099,self.towns[b,a]-1.44)


def water(rivers):
    rng=random.Random(22); m=Mesh();boats=Mesh()
    for index,(pts,w) in enumerate(rivers):
        # Build graduated shallows and short silk-like strokes running with the current.
        points=[(x,y,.019-.0013*index) for x,y in pts]
        for i,(scale,c) in enumerate(((1.32,'E0D39C'),(1.17,'96C3A1'),(1.08,'73BDAB'),(.966,'55ABAA'),(.75,'428D95'),(.47,'3C8390'))):
            m.ribbon([(x,y,z+i*.002) for x,y,z in points],w*scale,c)
        for i in range(len(pts)-4):
            x,y=pts[i];u,v=pts[i+1];a=atan2(v-y,u-x)
            if rng.random()<.55:
                dy=w*rng.uniform(-.5,.5)
                stripe=[(x-sin(a)*dy,y+cos(a)*dy,.034) for x,y in pts[i:i+rng.randint(2,4)]]
                m.ribbon(stripe,rng.uniform(.009,.03),rng.choice(['AFDCCE','B4E0CA','7AC6C1']))
            if w>.4 and i%38==9 and all(hypot(x-p[0],y-p[1])>1.3 for p in (point(r,t) for r,(_,_,_,t) in ROADS.items())):
                boats.add(skiff(),(x,y,.034),.79,a)
    return m,boats


def plant(relief):
    rng=random.Random(4321);m=Mesh();villages=Mesh()
    types=[pine(i) for i in range(6)]+[wood(i) for i in (2,4,6,9,10)]
    for _ in range(335):
        x=rng.uniform(-17.5,17.5);y=rng.uniform(-6.3,18.9)
        if -2<x<11 and 2<y<14 and rng.random()<.22:continue
        typ=rng.randint(0,5) if rng.random()<.73 else rng.randint(6,10)
        for j in range(rng.randint(4,14)):
            u=x+rng.gauss(0,.58);v=y+rng.gauss(0,.496)
            if not (-19<u<19 and -9<v<21):continue
            h,free=relief.sample(u,v)
            if free<.084 or h>1.84:continue
            scale=rng.uniform(.36,.812)*(1 if h<.81 else .817)
            m.add(types[typ if rng.random()>.29 else rng.randint(0,5)],(u,v,h-.059),scale,rng.random()*6.28,rng.uniform(.772,1.142))
    # Narrow contour farms, irrigation strips and farmsteads form human-scale details.
    hut=hall(.35,.27,1,False)
    for u,v in SITES.values():
        for j in range(16):
            a=rng.random()*6.2831;d=rng.uniform(1.6,3.84);x=u+d*cos(a);y=v+d*sin(a)
            h,free=relief.sample(x,y)
            if free<.243 or h>.2:continue
            fields=Mesh();n=rng.randrange(2,4)
            for k in range(n):
                c=rng.choice(['C4A350','A9AA48','DDAD49','CDD160','E6C566','9CAA4D'])
                fields.box(k*.249,0,-.026,.236,.547,.059,'946A3C',c)
                for i in range(3):fields.box(k*.249+(i-1)*.064,0,.014,.023,.506,.019,tint(c,1.17))
            villages.add(fields,(x,y,h+.028),1,a)
            if rng.random()>.54:villages.add(hut,(x-.196,y+.224,h+.033),1,a)
    return m,villages


def routes():
    everything={};points=Mesh()
    for r,(start,end,land,t) in ROADS.items():
        m=Mesh();x,y=SITES[start];u,v=SITES[end];theta=atan2(v-y,u-x)
        pts=[]
        for i in range(49):
            k=i/48;cx=x+(u-x)*k;cy=y+(v-y)*k
            offset=.104*sin(2*pi*k)*sin((k-t)*pi)
            pts.append((cx-sin(theta)*offset,cy+cos(theta)*offset,.048))
        m.ribbon(pts,.243,'93704C');m.ribbon([(a,b,z+.003) for a,b,z in pts],.178,'@FFE3AA')
        for j in range(8,41,4):
            a,b,z=pts[j];m.cone(a,b,z+.011,.047,.047,.013,'@FFFBE4',8)
        x,y=point(r,t)
        if land=='River':points.add(bridge(True),(x,y,.061),(.814,1.43,.95),theta-pi/2)
        elif land=='Pass':
            points.add(road_gate(),(x,y,.045),.774,theta-pi/2)
            if r==49:
                x,y=point(r,.33);points.add(road_gate(),(x,y,.045),.635,theta-pi/2)
        everything['Road%02d'%r]=m
    everything['Landmarks']=points
    return everything


def world():
    rivers=channels();mount=Relief(rivers);sea,boats=water(rivers);forests,fields=plant(mount)
    return dict(Relief=mount.mesh,Water=sea,Sails=boats,Groves=forests,Fields=fields,**routes())
