"""Han-inspired ceramic roofs, raised galleries, towers, passes and plank bridges."""
from math import pi, sin, cos
import random
from atelier import Mesh, rim, band, tint

INK='253840'; DARK='342F2C'; CLAY='A54225'; RED='C2462C'; TILE='30545D'; BRASS='E0AF5E'
GILT='FFD992'; RAMMED='B48960'; STONE='A0917A'; IVORY='F2D097'; WOOD='743F28'


def roof(m, x,y,z,w,d,h, color=TILE, rich=True):
    # Swept hipped roof. Multiple strips give both ridgelines and the curl at each eave.
    def line(u,v):
        return (x+u*w*.5*(1-.53*v), y, z+h*(v**1.45 + (.3-.21*v)*abs(u)**4))
    def pt(u,v,side):
        a,_,c=line(u,v)
        return a,y+side*(1-v)*d*.5,c
    n=8 if rich else 4
    for sign in (-1,1):
        levels=5 if rich else 3
        for i in range(n):
            u=i*2/n-1; t=(i+1)*2/n-1
            for j in range(levels):
                v=j/levels; v1=(j+1)/levels
                f=[pt(u,v,sign),pt(t,v,sign),pt(t,v1,sign),pt(u,v1,sign)]
                m.face(f if sign<0 else f[::-1],tint(color,1.28 if j==0 else .88+(i%3)*.07))
            a=pt(u,0,sign); b=pt(t,0,sign)
            m.face([a,b,(b[0],b[1],b[2]-h*.17),(a[0],a[1],a[2]-h*.17)],INK)
            if rich:
                m.beam(a,b,w*.009,BRASS,n=4)
                if i%2==0:
                    for j in range(2):
                        m.beam(pt(u,j*.5,sign),pt(u,(j+1)*.5,sign),w*.006,'568086',n=4)
    for end in (-1,1):
        for side in (-1,1):
            for j in range(4):
                a=pt(end,j/4,side); b=pt(end,(j+1)/4,side)
                p=(x+end*w*.5, y, z)
                m.face([a,p,b] if end*side>0 else [a,b,p],tint(color,.9))
                m.beam(a,b,w*.012,BRASS if rich else color,n=4)
        ridge=pt(end,1,1)
        if rich:
            m.beam(ridge,(ridge[0]+end*w*.046,y,ridge[2]+h*.22),w*.022,BRASS,w*.004)
    m.beam(pt(-1,1,1),pt(1,1,1),w*.021,BRASS if rich else INK)
    m.box(x,y,z-.035*h,w*.79,d*.78,h*.23,CLAY if rich else WOOD)


def hall(w=1,d=.7,storeys=2,rich=True,color=TILE):
    m=Mesh(); h=w*.18
    m.loft([rim(0,0,0,w*.87,d*.9),rim(0,0,h*.5,w*.81,d*.83)],[STONE,IVORY]);z=h*.5
    for i in range(storeys):
        mx=w*(1-i*.18); my=d*(1-i*.18)
        m.box(0,0,z+h*.48,mx*.70,my*.67,h,INK if rich else IVORY)
        for k in (-1,1):
            for j in range(5 if rich else 3):
                x=(j/(4 if rich else 2)-.5)*mx*.72
                m.box(x,k*my*.355,z+h*.5,mx*.05,my*.075,h*1.1,RED if rich else WOOD)
                if rich and j<4:
                    m.box(x+mx*.09,k*my*.343,z+h*.57,mx*.105,.018*w,h*.5,IVORY)
            if rich:
                m.box(k*mx*.36,0,z+h*.5,mx*.044,my*.08,h,RED)
        m.box(0,0,z+h*.96,mx*.86,my*.81,h*.19,CLAY)
        roof(m,0,0,z+h*1.15,mx,my,h*1.29,color,rich)
        z+=h*1.87
    return m


def wall(length=1,width=.25,height=.3,gate=False, detail=True):
    m=Mesh()
    for sign in ([-1,1] if gate else [0]):
        span=length*(.292 if gate else 1); x=sign*length*.354
        m.loft([rim(x,0,0,span,width),rim(x,0,height*.86,span,width*.74),rim(x,0,height,span,width*.82)],['94785D','C6AD85',IVORY])
        count=max(2,round(span/height*2.3))
        for i in range(count):
            m.box(x+span*((i+.5)/count-.5),-width*.30,height*1.08,span/count*.58,width*.22,height*.21,'C5AA7D',IVORY)
        if detail:
            for i in range(1,count,3):
                m.box(x+span*(i/count-.5),-width*.48,height*.38,span/count*.6,width*.18,height*.8,'8F7758')
    if gate:
        m.box(0,0,height*.89,length*.48,width*.88,height*.23,WOOD,IVORY)
        for sign in (-1,1):
            m.box(sign*length*.211,0,height*.45,length*.05,width*.91,height*.9,RED)
        if detail:m.add(hall(length*.62,width*1.56,1), (0,0,height*.98))
    return m


def city(grand):
    rng=random.Random(92 if grand else 21);m=Mesh()
    m.loft([rim(0,0,-.04,2,1.53,.16),rim(0,0,.045,1.94,1.49,.14)],['827564','D7BD87'])
    for i in range(4):
        a=i*pi/2; length=(1.68 if i%2==0 else 1.25); offset=(.62 if i%2==0 else .84)
        m.add(wall(length*.971,.165,.197 if grand else .158,i==0), (sin(a)*offset,-cos(a)*offset,.03),1,a)
    for x in (-.824,.824):
        for y in (-.61,.61):
            m.loft([rim(x,y,.035,.245,.245),rim(x,y,.28,.21,.21)],[RAMMED,IVORY])
            m.add(hall(.324,.29,1,False), (x,y,.274))
    for xx in (-.56,.56):
        for yy in (-.32,0,.32):
            m.add(hall(.30,.241,1,False,rng.choice(['4B6563','784434','32545C'])),(xx,yy,.05))
    m.add(hall(.857 if grand else .749,.655 if grand else .58,3 if grand else 2), (0,.13,.058))
    for sign in (-1,1):
        m.add(hall(.23,.184,1,False), (sign*.25,-.325,.05))
        m.box(sign*.172,-.457,.087,.037,.321,.092,RED,GILT)
    for i in range(3):
        m.box(0,-.13-i*.073,.134-i*.022,.362,.088,.035,'D5B58C')
    return m


def standard():
    m=Mesh(); m.beam((0,0,0),(0,0,1.12),.021,WOOD,.016)
    m.cone(0,0,1.161,.043,.003,.114,BRASS,6)
    def flagpt(t,v):return (.013+t*.531, sin(t*7+v*.4)*.078,1.053-.465*v-.041*sin(t*3)+.046*t**5*sin(v*pi))
    for i in range(10):
        for j in range(6):
            u=i/10;v=j/6
            m.face([flagpt(u,v),flagpt(u,v+1/6),flagpt(u+.1,v+1/6),flagpt(u+.1,v)],BRASS if j in (0,5) else '@F3F3F3')
    for v in (.03,.33,.87):
        m.face([flagpt(1,v),flagpt(1,v+.1),(.781,.047,1.014-v*.5)],'@DDDDDD')
    return m


def bridge(full):
    m=Mesh(); n=14 if full else 7
    for i in range(n):
        y=(i+.5)/n-.5; z=(.015+.103*cos(y*pi)) if full else .053
        m.box(0,y,z,.62 if full else .86,.995/n,.074,'794321','C88C50' if i%2 else 'DBA262')
        for s in (-1,1):
            x=s*(.29 if full else .421)
            if i % 3 == 0:
                m.box(x,y,z-.086,.054,.054,.47,WOOD,BRASS)
            if i>0:m.beam((x,y-1/n,prev+.129),(x,y,z+.129),.019,CLAY,n=5)
        prev=z
    return m


def skiff():
    m=Mesh()
    m.loft([band(0,0,0,.214,.048,10),band(0,0,.077,.325,.085,10)], [WOOD,'E6B174'])
    m.box(-.022,0,.123,.2,.124,.078,'B87437')
    m.box(-.022,0,.176,.24,.144,.033,TILE)
    m.beam((.071,0,.09),(.071,0,.457),.009,WOOD)
    for i in range(4):
        z=.204+i*.055;x=.203-i*.014
        m.face([(.074,0,z),(x,0,z),(x-.014,0,z+.052),(.074,0,z+.052)],'FFE1A2')
    return m


def road_gate():
    m=Mesh()
    for s in (-1,1):
        m.loft([rim(s*.497,0,0,.52,.453),rim(s*.438,0,.405,.394,.358)], [STONE,IVORY])
        m.box(s*.235,0,.234,.1,.37,.46,CLAY)
    m.box(0,0,.44,1.15,.413,.166,WOOD)
    m.add(hall(1.15,.58,1),(0,0,.5))
    return m
