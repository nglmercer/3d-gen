"""Construir una escena editable con el GLB sin volver a modelar la cara o la ropa.

Ejecutar con Blender 5.3 en segundo plano. Sin argumentos guarda modelo/Aster.blend.
Con -- --fotogramas <carpeta> [inicio] [fin] renderiza la prueba de movimiento a 24 fps.
"""
import math
import json
import sys
import os
from pathlib import Path

import bpy
from mathutils import Vector
sys.path.insert(0, str(Path(__file__).resolve().parent))
from comprobar_malla import triangulos_glb

BASE = Path(__file__).resolve().parents[1]
ARGS = sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
FOTOGRAMAS = '--fotogramas' in ARGS
FISICA = '--fisica' in ARGS
source = 'Aster-fisica' if FISICA else 'Atelier'
target = 'Aster-fisica' if FISICA else 'Aster'
joints = json.loads((BASE/'modelo'/'Aster-fisica.json').read_text())['joints'] if FISICA else 89
bpy.ops.wm.read_factory_settings(use_empty=True)
s = bpy.context.scene
s.name = 'Aster · Camelia'
s.render.engine = 'CYCLES'
s.cycles.samples = 24
s.cycles.max_bounces = 3
s.cycles.diffuse_bounces = 1
s.cycles.transparent_max_bounces = 8
s.cycles.use_denoising = True
s.render.resolution_percentage = 100
s.render.image_settings.file_format = 'PNG'
s.render.image_settings.color_mode = 'RGB'
s.render.resolution_x, s.render.resolution_y = 1000, 1250
s.render.fps = 30
s.view_settings.view_transform = 'Standard'
s.world = bpy.data.worlds.new('Luz de estudio')
s.world.use_nodes = True
world = s.world.node_tree
env = world.nodes.get('Background')
env.inputs[0].default_value = (.62, .65, .73, 1.)
ray = world.nodes.new('ShaderNodeLightPath')
bg = world.nodes.new('ShaderNodeBackground')
bg.inputs[0].default_value = (.889, .872, .847, 1.)
mix = world.nodes.new('ShaderNodeMixShader')
world.links.new(ray.outputs['Is Camera Ray'], mix.inputs[0])
world.links.new(env.outputs[0], mix.inputs[1])
world.links.new(bg.outputs[0], mix.inputs[2])
world.links.new(mix.outputs[0], world.nodes.get('World Output').inputs[0])

bpy.ops.import_scene.gltf(filepath=str(BASE / 'modelo' / (source+'.glb')))
def visible_obj(tipo):
    return next(o for o in s.objects if o.type == tipo and not any(c.name == 'glTF_not_exported' for c in o.users_collection))

body, rig = visible_obj('MESH'), visible_obj('ARMATURE')
keys = body.data.shape_keys
assert len(keys.key_blocks) == 35 and len(rig.data.bones) == joints
if FISICA:
    assert 'Breeze' in bpy.data.actions
assert all(action in bpy.data.actions for action in ('Idle','Walk','Run','Wave','Reference'))
assert len(body.data.polygons) == triangulos_glb(), len(body.data.polygons)
# El importador crea un pequeño objeto auxiliar para las formas de los huesos.
for ob in s.objects:
    if any(c.name == 'glTF_not_exported' for c in ob.users_collection):
        ob.hide_render = True

stage = bpy.data.collections.new('Cámara y luces')
s.collection.children.link(stage)
def add(label, kind):
    o = bpy.data.objects.new(label, kind)
    stage.objects.link(o)
    return o

camera = add('Cámara', bpy.data.cameras.new('Ortográfica'))
camera.data.type = 'ORTHO'
camera.data.clip_start = .02
s.camera = camera
def frame(angle=0, z=.84, size=1.81, pitch=0., pan=0.):
    a, b = math.radians(angle), math.radians(pitch)
    # Arco real en el espacio. El plano focal atraviesa el eje de la columna.
    aim = Vector((math.cos(a)*pan, math.sin(a)*pan, z))
    camera.location = aim + 4.5*Vector((math.sin(a)*math.cos(b),-math.cos(a)*math.cos(b),math.sin(b)))
    camera.rotation_euler = (aim-camera.location).to_track_quat('-Z','Y').to_euler()
    camera.data.ortho_scale = size
frame()
for name, direction, power in [('Principal',(.4,1,-.7),2.1),('Recorte',(-.6,-.3,-.65),1.15)]:
    sun = add(name, bpy.data.lights.new(name, type='SUN'))
    sun.data.energy = power
    sun.data.angle = math.radians(26)
    sun.rotation_euler = Vector(direction).to_track_quat('-Z','Y').to_euler()

def clip(name):
    action = bpy.data.actions[name]
    for ob in (rig, keys):
        data = ob.animation_data_create()
        data.use_nla = False
        data.action = action
        slot = next((v for v in action.slots if v.target_id_type == ob.id_type), None)
        if slot:
            data.action_slot = slot
        else:
            data.action = None
    s.frame_start = 0
    s.frame_end = round(action.frame_range[1])

def sample(time):
    n = math.floor(time)
    s.frame_set(n, subframe=time-n)
    bpy.context.view_layer.update()

def editable():
    clip('Breeze' if FISICA else 'Idle')
    sample(0 if FISICA else 10)
    for act in bpy.data.actions:
        act.use_fake_user = True
    bpy.ops.object.select_all(action='DESELECT')
    rig.select_set(True)
    bpy.context.view_layer.objects.active=rig
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type != 'VIEW_3D':
                continue
            v = area.spaces.active
            v.overlay.show_overlays=False
            v.shading.type='MATERIAL'
            v.shading.use_scene_lights=True
            v.shading.use_scene_world=True
            v.region_3d.view_location = (0.,0.,.84)
            v.region_3d.view_distance = 2.8
            v.region_3d.view_perspective='CAMERA'
            v.region_3d.view_camera_zoom=1.
    nota=bpy.data.texts.new('LEEME · Aster')
    nota.write("""Aster · Camelia
Modelo importado de Atelier.glb, generado con la rama feat/anime-style de Ara.
Espacio para reproducir Idle. Teclado numérico 0 para salir de cámara.
En el editor de acciones del esqueleto puedes elegir Reference, Idle, Walk, Run o Wave.
Asigna la misma acción a las claves de forma de la malla si quieres sus gestos sincronizados.
Con la malla seleccionada, Datos > Claves de forma contiene los 34 controles.
Los materiales de la cabeza y del paquete llevan el claro y oscuro en la textura.
La ropa de autor está desglosada en pack/Patrones.blend.
""")
    if FISICA:
        nota.clear()
        nota.write("""Aster · Brisa
Escena importada de Aster-fisica.glb. Espacio reproduce Breeze.
Las acciones también incluyen Walk, Run, Wave, Idle y Reference.
Los huesos Hair, Gem y Cloth llevan curvas de movimiento secundario.
La flor queda fija. Las cadenas comparten el giro de la sujeción.
La acción Reference permite comparar la pose sin movimiento.
Las 34 formas faciales se conservan en la malla. Al cambiar de acción,
elige su homónima en el editor de acciones de las claves de forma.
""")
    bpy.ops.file.pack_all()
    s.render.filepath='//renders/aster-'
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=str(BASE/'modelo'/(target+'.blend')),compress=True,relative_remap=False)
    print('EDITABLE', len(body.data.vertices),len(body.data.polygons),len(rig.data.bones),len(keys.key_blocks)-1,len(bpy.data.actions))

def movie():
    # 14 s. Los tiempos de las acciones del GLB están en fotogramas de 30 Hz.
    args=ARGS[ARGS.index('--fotogramas')+1:]
    out=Path(args[0]).resolve()
    out.mkdir(parents=True,exist_ok=True)
    first=int(args[1]) if len(args)>1 else 0
    last=int(args[2]) if len(args)>2 else 336
    s.render.resolution_x=int(os.environ.get('ANCHO','864'))
    s.render.resolution_y=round(s.render.resolution_x*1.25)
    s.render.use_persistent_data=True
    s.cycles.samples=int(os.environ.get('MUESTRAS','48'))
    s.cycles.use_adaptive_sampling=True
    s.cycles.adaptive_min_samples=min(6, s.cycles.samples)
    s.cycles.adaptive_threshold=.04
    s.cycles.use_animated_seed=False
    s.cycles.sample_clamp_indirect=1.5
    s.cycles.use_denoising=os.environ.get('LIMPIAR','0')=='1'
    s.cycles.max_bounces=1
    s.render.image_settings.compression=12
    # Walk termina en una fracción de fotograma. Usar la duración de cada
    # acción importada evita un salto al repetir el ciclo.
    periods = {a.name: a.frame_range[1] for a in bpy.data.actions}
    prev=''
    def easy(t):
        return t*t*(3-2*t)
    for i in range(first,last):
        file=out/f'{i:04}.png'
        if file.exists() and file.stat().st_size>1024:
            with file.open('rb') as check:
                check.seek(-8,2)
                if check.read(4)==b'IEND':
                    continue
        if i < 72:
            t=i/71
            name='Idle'
            time=4+i*30/24
            frame(-32+67*easy(t),1.482-.04*t,.55+.16*easy(t),1.5)
        elif i < 192:
            t=(i-72)/119
            name='Reference'
            time=0.
            frame(360*easy(t),.846,1.845,2.5)
        elif i < 240:
            t=(i-192)/47
            name='Walk'
            time=((i-192)*30/24+5)%periods['Walk']
            frame(78-48*easy(t),.85,1.86,1.25)
        elif i < 288:
            t=(i-240)/47
            name='Run'
            time=((i-240)*30/24+3)%periods['Run']
            frame(10+57*easy(t),.865,1.91,1.45)
        else:
            t=(i-288)/47
            name='Wave'
            time=min(periods['Wave'], (i-288)*30/24)
            frame(15-16*easy(t),1.241,1.135,1.1,-.057)
        if prev!=name:
            clip(name)
            prev=name
        sample(time)
        s.render.filepath=str(file)
        bpy.ops.render.render(write_still=True)
        if i%12==0:
            print('CAPTURA',i,name,time,flush=True)

if FOTOGRAMAS:
    movie()
else:
    editable()
