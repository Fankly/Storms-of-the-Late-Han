"""Infantry in lamellar armour, a mounted lancer and a bowman. Facing south (-Y)."""
from math import pi, sin, cos
import random
from atelier import Mesh, rim, band, tint
from architecture import INK, DARK, CLAY, RED, TILE, BRASS, GILT, WOOD, IVORY

ARMOR='334855'; SHINE='6B8994'; SKIN='E9AF74'; LEATHER='6C432F'; HAIR='261F1F'; CLOTH='@F3F3F3'


def horse():
    m=Mesh();brown='9A4B28'; tan='D98549'
    for i,side in enumerate((-1,1)):
        for j,fore in enumerate((-1,1)):
            x=side*.101; y=.208*fore
            dy=(-.09 if i==j else .056)*fore
            knee=(x*1.1,y+dy,.183);foot=(x*1.16,y+dy*1.6,.046)
            m.beam((x,y,.401),knee,.078,brown,.043,7)
            m.beam(knee,foot,.046,'75391F',.029)
            m.cone(*foot,.054,.044,.079,HAIR,7,aspect=1.2)
    m.oval(0,0,.375,.182,.372,.159,brown)
    m.oval(0,.217,.389,.172,.179,.164,brown)
    m.beam((0,.323,.414),(.054,.451,.241),.054,HAIR,.071)
    m.beam((.054,.451,.241),(.128,.497,.141),.071,HAIR,.014)
    m.beam((0,-.231,.39),(0,-.341,.727),.162,brown,.093,9)
    m.beam((0,-.165,.484),(0,-.305,.804),.068,HAIR,.04,8)
    m.beam((0,-.354,.733),(0,-.526,.60),.122,brown,.078,9)
    m.oval(0,-.522,.606,.087,.076,.072,LEATHER)
    m.beam((0,-.473,.642),(0,-.484,.63),.097,BRASS,n=9)
    for s in (-1,1):
        m.oval(s*.099,-.415,.719,.024,.028,.026,HAIR)
        m.beam((s*.066,-.358,.791),(s*.087,-.359,.893),.036,brown,.003)
        m.beam((s*.092,-.452,.624),(s*.143,-.07,.611),.012,BRASS,n=4)
        m.box(s*.168,.012,.411,.038,.271,.244,CLOTH,BRASS)
        m.box(s*.168,.012,.307,.05,.284,.043,BRASS)
    m.box(0,.013,.51,.341,.298,.072,LEATHER)
    return m


def fighter(kind):
    mount=kind=='Horse'; bow=kind=='Bow'
    m=horse() if mount else Mesh();z=.55 if mount else .305
    for s in (-1,1):
        hip=(s*.09,0,z+.02)
        knee=(s*(.223 if mount else .104),-.099 if mount else -.052*s,z-.093)
        heel=(s*(.232 if mount else .127),-.044 if mount else -.077*s,z-.236)
        m.beam(hip,knee,.081,CLOTH,.07,7);m.beam(knee,heel,.065,LEATHER,.05,7)
        m.box(heel[0],heel[1]-.025,heel[2]-.023,.112,.17,.085,DARK,cut=.023)
    for v,k,c in ((-.012,1.14,CLOTH),(.042,1.08,BRASS),(.078,1,ARMOR)):
        m.cone(0,0,z+v,.182*k,.157*k,.084,c,10,aspect=.78)
    m.cone(0,0,z+.199,.131,.172,.227,ARMOR,9,aspect=.79)
    for j in range(4):
        m.cone(0,0,z+.132+j*.042,.155+j*.009,.151+j*.009,.014,BRASS if j==0 else SHINE,10,aspect=.75)
    m.box(0,-.134,z+.161,.066,.034,.062,BRASS)
    m.cone(0,0,z+.303,.147,.102,.061,CLOTH,9)
    # A fastened mantle and two independent shoulders keep the silhouettes readable at 48 px.
    for s in (-1,1):
        hand=(s*.227,-.165,z+.136) if not bow else ((.216,-.252,z+.235) if s>0 else (-.11,-.157,z+.319))
        elbow=(s*.246,-.025,z+.169)
        m.beam((s*.123,0,z+.258),elbow,.076,CLOTH,.068)
        m.beam(elbow,hand,.059,ARMOR,.045)
        m.oval(*hand,.05,.051,.049,SKIN)
        m.cone(s*.17,0,z+.268,.11,.075,.077,BRASS,8)
        m.oval(s*.17,0,z+.304,.087,.096,.058,ARMOR)
    m.oval(0,-.02,z+.419,.132,.115,.148,SKIN,10)
    m.oval(0,-.099,z+.357,.081,.047,.074,HAIR)
    for s in (-1,1):
        m.beam((s*.024,-.136,z+.437),(s*.083,-.111,z+.452),.012,HAIR)
        m.oval(s*.056,-.125,z+.415,.012,.008,.014,HAIR)
        m.box(s*.126,-.01,z+.418,.038,.155,.142,ARMOR)
    m.oval(0,.008,z+.504,.165,.152,.121,ARMOR)
    m.cone(0,-.011,z+.49,.184,.153,.037,BRASS,10)
    m.cone(0,-.012,z+.509,.172,.162,.024,INK,10)
    m.cone(0,0,z+.624,.055,.041,.073,BRASS,7)
    m.beam((0,0,z+.644),(.036,.118,z+.779),.034,CLOTH,.073)
    m.beam((.036,.118,z+.779),(.015,.268,z+.724),.073,CLOTH,.009)
    if bow:
        a=(.266,-.251,z-.041); b=(.266,-.251,z+.545)
        points=[(.253,-.226-.131*sin(i*pi/8),z-.05+i*.074) for i in range(9)]
        for p,q in zip(points,points[1:]):m.beam(p,q,.024,BRASS,n=5)
        for p in (points[0],points[-1]):m.beam(p,(-.107,-.157,z+.328),.007,IVORY,n=4)
        m.beam((-.24,.123,z+.014),(-.192,.12,z+.416),.067,LEATHER)
        for i in range(3):m.beam((-.21+i*.031,.12,z+.385),(-.22+i*.047,.135,z+.56),.011,IVORY)
    else:
        # Shield and gilded spear socket for the foot guard. The lancer carries a longer angled shaft.
        if not mount:
            for h,r,c in ((-.206,.214,BRASS),(-.216,.177,CLOTH),(-.229,.057,GILT)):
                m.beam((-.192,h,z+.137),(-.192,h-.027,z+.137),r,c,n=10)
        start=(.196,-.038,z-.267); tip=(.309,-.537 if mount else -.361,z+.706)
        m.beam(start,tip,.02,WOOD,n=7)
        m.beam(tip,(.329,tip[1]-.037,z+.769),.06,RED,.046)
        m.beam((.329,tip[1]-.037,z+.769),(.351,tip[1]-.104,z+.978),.059,'D1DEDC',.002,4)
    return m


def pine(seed=1):
    rand=random.Random(seed); m=Mesh()
    m.cone(0,0,.19,.049,.022,.401,WOOD,5)
    green=rand.choice(['21574D','306557','2C594C','325F58','4C7454'])
    for i in range(3):
        r=.267-i*.053;z=.191+i*.19
        m.loft([band(0,0,z,r*.68,r*.68,7,i),band(0,0,z+.041,r,r,7,i),band(.025,0,z+.351,r*.077,r*.077,7,i)],
               [tint(green,.62),tint(green,.85+i*.32),tint(green,1.38)],bottom=False)
    return m


def wood(seed=1):
    rand=random.Random(seed);m=Mesh();c=rand.choice(['D8782F','C94B21','E6A339','DAB03B','9FBE64','8EAB4E'])
    m.cone(0,0,.253,.042,.018,.518,WOOD,6)
    for j in range(4):
        x=.162*cos(j*2) if j<3 else 0; y=.162*sin(j*2) if j<3 else 0
        z=.395+.073*j
        m.beam((0,0,.236),(x,y,z),.026,WOOD,n=4)
        m.loft([band(x,y,z-.121,.12,.092,6,j),band(x,y,z,.219,.215,6,j+.4),band(x,y,z+.16,.105,.101,6,j)],
               [tint(c,.71),tint(c,.93+j*.058),tint(c,1.24)])
    return m


def crag(seed=1):
    m=Mesh();rng=random.Random(seed)
    for x,y,h,r in ((0,.06,.87,.38),(-.259,-.153,.498,.233),(.294,-.085,.592,.164)):
        rings=[]
        for z,w in ((-.1,1),(.22,.91),(.71,.55),(1,.212)):
            rings.append([(u+rng.uniform(-.05,.05),v+rng.uniform(-.04,.04),H+rng.uniform(-.035,.035)) for u,v,H in band(x+.069*z,y+.049*z,h*z,r*w,r*w,7)])
        m.loft(rings,['425954','69766A','97A08A','B2B498'],facets=True)
    return m


def dais():
    m=Mesh();
    m.loft([band(0,0,z,r,r,32) for z,r in ((0,.343),(.017,.373),(.043,.373),(.073,.343),(.08,.311))],
           [INK,'@F3F3F3',BRASS,'@F3F3F3','@ACBCC0'])
    return m


def tile():
    m=Mesh()
    m.loft([rim(0,0,z,w,w,.026) for z,w in ((-.26,.99),(-.032,.99),(0,.951))],['8F7855','E3D6AD','@FFFFFF'])
    return m
