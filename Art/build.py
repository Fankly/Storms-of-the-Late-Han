"""Run in Blender background mode. Generates a layered source scene plus two Unity FBXs."""
import sys
from pathlib import Path
import math
import bpy
from mathutils import Vector

HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE))
from atelier import Mesh,paint
from architecture import city,bridge,hall,wall,standard,road_gate
from miniatures import fighter,pine,wood,crag,tile,dais
from landscape import SITES,world

OUT=HERE.parent/'Client/Assets/Resources/Han/Models'
OUT.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version=0
scene=bpy.context.scene
material=paint()


def group(name):
    c=bpy.data.collections.new(name);scene.collection.children.link(c);return c


def export(name,meshes,layer):
    bpy.ops.object.select_all(action='DESELECT');objects={}
    for key,piece in meshes.items():
        obj=piece.build(key,layer,material); obj.select_set(True); objects[key]=obj
        print('Built %-14s %7d faces' % (key,len(piece.faces)),flush=True)
    bpy.ops.export_scene.fbx(filepath=str(OUT/(name+'.fbx')),check_existing=False,use_selection=True,
        axis_forward='-Z',axis_up='Y',apply_unit_scale=True,apply_scale_options='FBX_SCALE_UNITS',
        bake_space_transform=True,object_types={'MESH'},bake_anim=False,use_triangles=True,
        colors_type='SRGB',mesh_smooth_type='OFF',use_custom_props=False)
    return objects


def glass(name,x,y,z,size,layer):
    cam=bpy.data.cameras.new(name);obj=bpy.data.objects.new(name,cam);layer.objects.link(obj)
    cam.type='ORTHO';cam.ortho_scale=size
    obj.location=(x,y-35,z+34);obj.rotation_euler=(Vector((x,y,z))-obj.location).to_track_quat('-Z','Y').to_euler()
    return obj


def build():
    src=group('01 — 山河 · Relief');pieces=group('02 — 陈列 · Miniatures');towns=group('03 — 城邑 · Settlement instances');rig=group('04 — 光与镜头 · Studio')
    meshes=dict(Capital=city(True),Town=city(False),Flag=standard(),Hall=hall(),Keep=road_gate(),
                Rampart=wall(.99,.743,.431),Gate=wall(.99,.462,.49,True),Bridge=bridge(False),Pine=pine(3),
                Maple=wood(4),Rock=crag(15),Dais=dais(),Tile=tile(),Foot=fighter('Foot'),Horse=fighter('Horse'),Bow=fighter('Bow'))
    kit=export('Miniatures',meshes,pieces)
    for i,obj in enumerate(kit.values()):obj.location=(((i%5)-2)*2.73,30-(i//5)*2,0)
    if '--kit' in sys.argv:return
    export('Atlas',world(),src)
    for n,(x,y) in SITES.items():
        for typ,dx,dy in [('Capital' if n in (1,3,12,16) else 'Town',0,0),('Flag',.52,.27)]:
            obj=kit[typ].copy();obj.name='N%02d '%n+typ;obj.location=(x+dx,y+dy,.064);towns.objects.link(obj)
    lamp=bpy.data.lights.new('斜阳','SUN');lamp.energy=2.36;lamp.angle=.134;lamp.color=(1,.882,.67)
    sun=bpy.data.objects.new('Sun',lamp);rig.objects.link(sun);sun.rotation_euler=(.432,-.556,-.421)
    scene.world=bpy.data.worlds.new('Jade sky');scene.world.color=(.59,.724,.83)
    scene.camera=glass('天下',0,6.3,.28,27.9,rig);glass('造物',0,27,.45,14,rig)
    scene.render.resolution_x=1560;scene.render.resolution_y=980;scene.render.resolution_percentage=100
    scene.render.engine='CYCLES';scene.cycles.samples=5;scene.cycles.use_denoising=True
    scene.view_settings.view_transform='AgX'
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type=='VIEW_3D':
                space=area.spaces.active;space.shading.color_type='VERTEX';space.shading.show_cavity=True
                space.region_3d.view_perspective='CAMERA';space.overlay.show_overlays=False
    bpy.ops.object.select_all(action='DESELECT')
    bpy.ops.wm.save_as_mainfile(filepath=str(HERE/'LateHan.blend'),compress=True)
    if '--render' in sys.argv:
        directory=HERE.parent/'Builds/Checks';directory.mkdir(parents=True,exist_ok=True)
        for name in ('天下','造物'):
            scene.camera=bpy.data.objects[name]
            scene.render.filepath=str(directory/(name+'.png'));bpy.ops.render.render(write_still=True)


if __name__=='__main__':build()
