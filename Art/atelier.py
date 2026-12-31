"""Blender mesh helpers. X is east, Y is north, Z is elevation. Colours are authored in sRGB."""
from functools import lru_cache
from math import cos, pi, sin, tau
from mathutils import Vector, Matrix
import numpy as np
import bpy


@lru_cache(None)
def colour(value):
    if isinstance(value, tuple):
        return value
    # The alpha channel is a mask for the player's livery, never translucency.
    alpha = 0.0 if value.startswith('@') else 1.0
    value = value.lstrip('@#')
    rgb = tuple(int(value[i:i+2], 16) / 255 for i in (0, 2, 4))
    return (*[pow((x + .055) / 1.055, 2.4) if x > .04045 else x / 12.92 for x in rgb], alpha)


def tint(c, v):
    r, g, b, a = colour(c)
    return min(r*v, 1), min(g*v, 1), min(b*v, 1), a


def mix(a, b, t):
    return tuple(x + (y-x)*t for x, y in zip(colour(a), colour(b)))


def rot(theta):
    return Matrix.Rotation(theta, 3, 'Z')


def band(cx, cy, z, rx, ry, n, a=0):
    return [(cx + rx*cos(a+tau*i/n), cy + ry*sin(a+tau*i/n), z) for i in range(n)]


def rim(x,y,z,w,d,cut=0):
    u=w*.5; v=d*.5
    if cut:
        return [(x+xx,y+yy,z) for xx,yy in ((-u+cut,-v),(u-cut,-v),(u,-v+cut),(u,v-cut),(u-cut,v),(-u+cut,v),(-u,v-cut),(-u,-v+cut))]
    return [(x-u,y-v,z),(x+u,y-v,z),(x+u,y+v,z),(x-u,y+v,z)]


class Mesh:
    def __init__(self):
        self.vertices=[]
        self.faces=[]
        self.colours=[]

    def face(self, pts, color):
        start=len(self.vertices)
        self.vertices.extend(pts)
        self.pol(tuple(range(start,start+len(pts))),color)

    def pol(self, inds, color):
        self.faces.append(inds)
        self.colours.append(colour(color))

    def add(self, piece, at=(0,0,0), scale=1, angle=0, shading=1):
        offset=len(self.vertices)
        matrix=rot(angle)
        if isinstance(scale, (int,float)):
            matrix=matrix*scale
        else:
            matrix=matrix @ Matrix.Diagonal(Vector(scale))
        center=Vector(at)
        self.vertices.extend(tuple(center+matrix@Vector(v)) for v in piece.vertices)
        self.faces.extend(tuple(offset+i for i in f) for f in piece.faces)
        if shading == 1:
            self.colours.extend(piece.colours)
        else:
            self.colours.extend(tint(c,shading) for c in piece.colours)

    def loft(self, rings, colors, cap=True, bottom=True, facets=False):
        n=len(rings[0]); start=len(self.vertices)
        for level,ring in enumerate(rings):
            assert len(ring)==n
            self.vertices.extend(ring)
            idx=start+n*level
            if level==0:
                if bottom: self.pol(tuple(reversed(range(idx,idx+n))), colors[0])
                continue
            for i in range(n):
                a=idx+i; b=idx+(i+1)%n
                col=colors[level-1]
                if facets:
                    self.pol((a-n,b-n,b),col)
                    self.pol((a-n,b,a),tint(col,1.04 if (i+level)%2 else .94))
                else:
                    self.pol((a-n,b-n,b,a),col)
        if cap: self.pol(tuple(range(idx,idx+n)),colors[-1])

    def box(self,x,y,z,w,d,h,c,top=None,cut=0):
        self.loft([rim(x,y,z-h/2,w,d,cut),rim(x,y,z+h/2,w,d,cut)], [c,top or c])

    def cone(self,x,y,z,r,R,h,c,n=10,top=None,aspect=1):
        self.loft([band(x,y,z-h*.5,r,r*aspect,n),band(x,y,z+h*.5,R,R*aspect,n)], [c,top or c])

    def oval(self,x,y,z,w,d,h,c,n=9):
        self.loft([band(x,y,z+h*v,w*k,d*k,n) for k,v in ((.49,-.86),(.92,-.35),(1,.16),(.75,.67),(.36,.95))],
                  [tint(c,.65),tint(c,.88),c,tint(c,1.08),tint(c,1.15)])

    def beam(self,a,b,r,c,end=None,n=6):
        x=Vector(a); y=Vector(b); unit=(y-x).normalized()
        p=unit.orthogonal().normalized(); q=unit.cross(p)
        ring=[p*cos(i*tau/n)+q*sin(i*tau/n) for i in range(n)]
        self.loft([[tuple(x+r*d) for d in ring],[tuple(y+(r if end is None else end)*d) for d in ring]],[c,c])

    def ribbon(self,points,width,c,vertical=False):
        idx=len(self.vertices)
        for i,pt in enumerate(points):
            d=Vector(points[min(len(points)-1,i+1)])-Vector(points[max(0,i-1)])
            delta=Vector((0,0,1)) if vertical else Vector((-d.y,d.x,0)).normalized()
            delta*=width*.5
            self.vertices.extend([tuple(Vector(pt)-delta),tuple(Vector(pt)+delta)])
            if i:
                j=idx+i*2
                self.pol((j-2,j,j+1,j-1),c)

    def build(self,name,collection,material):
        me=bpy.data.meshes.new(name)
        me.from_pydata(self.vertices,[],self.faces)
        me.materials.append(material)
        attr=me.color_attributes.new(name='Pigment',type='FLOAT_COLOR',domain='CORNER')
        counts=np.array([len(face) for face in self.faces],dtype=np.int32)
        rgba=np.repeat(np.array(self.colours,dtype=np.float32),counts,axis=0).reshape(-1)
        assert len(rgba)==4*len(me.loops)
        attr.data.foreach_set('color',rgba)
        me.color_attributes.active_color=attr
        me.update()
        obj=bpy.data.objects.new(name,me)
        collection.objects.link(obj)
        return obj


def paint():
    material=bpy.data.materials.new('Mineral pigment • 朱砂与石青')
    material.use_nodes=True
    graph=material.node_tree
    v=graph.nodes.new('ShaderNodeVertexColor');v.layer_name='Pigment';v.location=(-570,200)
    surface=graph.nodes.get('Principled BSDF');surface.inputs['Roughness'].default_value=.84
    graph.links.new(v.outputs['Color'],surface.inputs['Base Color'])
    return material
