"""Comprueba la falda de Camelia en el GLB. 30 Hz, sin sombreado ni correcciones del visor.

blender -b --factory-startup --python-exit-code 1 --python src/caida.py -- modelo/Atelier.glb [prueba.json] [--rapido]
"""
import sys
import json
import hashlib
from pathlib import Path

import bpy
import numpy as np
from mathutils.bvhtree import BVHTree
sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'diagnostico'))
from patron import Model

args = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 30
bpy.ops.import_scene.gltf(filepath=str(Path(args[0]).resolve()))
obj = next(o for o in scene.objects if o.type == 'MESH' and o.data.shape_keys)
rig = obj.find_armature()
mesh = obj.data
names = [m.name for m in mesh.materials]
n = len(mesh.vertices)
def read(data, key, size, dtype=np.float32):
    out = np.empty(len(data)*size, dtype=dtype)
    data.foreach_get(key, out)
    return out.reshape(-1,size)

def coords(m):
    xyz = read(m.vertices, 'co', 3)
    w = np.array(obj.matrix_world)
    return xyz @ w[:3,:3].T + w[:3,3]

rest = coords(mesh)
assert abs(rest[:,2].max()-1.68) < .08
assert len(mesh.loops) == len(mesh.polygons)*3
tri = read(mesh.loops, 'vertex_index', 1, np.int32).reshape(-1,3)
mats = read(mesh.polygons, 'material_index', 1, np.int32).ravel()
uv = read(mesh.uv_layers.active.data, 'uv', 2)[::3]
# El patrón crea un atlas de 16x16. El pliegue exterior y la enagua tienen celdas propias.
tiles = (16*uv[:,0]).astype(int) + 16*(16*(1-uv[:,1])).astype(int)
tiles[(tiles >= 192) & (tiles % 16 < 8)] = 82
dress = mats == names.index('Dress')
outer = tri[dress & (tiles == 82)]
inner = tri[dress & (tiles == 105)]
legs = tri[(mats == names.index('Shoes')) & (rest[tri,2].max(axis=1) > .44)]
assert len(outer)>25000 and len(inner)>2000 and len(legs)>100
# La importación de Blender vuelve a evaluar la postura de reposo según
# los pesos. Un error inferior a un micrómetro decide de qué lado de la
# cota de 117 mm cae una arista. Seleccionar y medir el reposo en POSITION
# como GLTFLoader, sin sustituir los resultados animados de Blender.
def glb_rest(path, imported):
    model = Model(path)
    _, attrs, _, faces = model.part('Dress')
    vertices = attrs['POSITION'].astype(np.float64)[:, [0, 2, 1]]
    vertices[:, 1] *= -1
    # Verificar la correspondencia de todas las esquinas de este material
    # sin presuponer que el importador conserva los índices de los vértices.
    source = vertices[faces]
    target = tri[dress]
    assert source.shape == imported[target].shape
    error = float(np.abs(source-imported[target]).max())
    assert error < 1e-6, f'Revisar correspondencia de esquinas, error {error:g} m'
    result = imported.astype(np.float64)
    result[target] = source
    assert np.array_equal(result[target], source), 'El importador fusionó posiciones distintas'
    return result, error

rest, deviation = glb_rest(Path(args[0]), rest)
edges = np.unique(np.sort(np.concatenate([outer[:,[0,1]],outer[:,[1,2]],outer[:,[2,0]]]),axis=1),axis=0)
length = lambda points,ab: np.linalg.norm(points[ab[:,0]]-points[ab[:,1]], axis=1)
limit = rest[outer, 2].min() + .117
edges = edges[(rest[edges,2].max(axis=1)<limit) & (length(rest,edges)>.001)]
before = length(rest,edges)
dz = lambda points: points[edges[:,0],2]-points[edges[:,1],2]
dz0=dz(rest)
assert len(edges)>5000
def part(indices):
    ix, reindex = np.unique(indices.ravel(),return_inverse=True)
    faces = reindex.reshape(-1,3).tolist()
    return lambda points: BVHTree.FromPolygons(points[ix].tolist(),faces,all_triangles=True)
gloves = tri[mats == names.index('Gloves')]
leg_bvh, fabric_bvh, lining_bvh, glove_bvh = map(part, [legs, outer, inner, gloves])
inner_ix = np.unique(inner.ravel())

def check(clip, f):
    scene.frame_set(int(f), subframe=f-int(f))
    ob = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
    now = coords(ob.data)
    ratio = length(now,edges)/before
    delta = np.abs(dz(now)-dz0)
    worst = edges[np.argmax(ratio)]
    legs_now, cloth, lining, hands = leg_bvh(now), fabric_bvh(now), lining_bvh(now), glove_bvh(now)
    distances = np.array([cloth.find_nearest(p)[3] for p in now[inner_ix]])
    return dict(clip=clip,frame=f,t=round(f/30,4),
        stretch_max=round(float(ratio.max()),3),
        stretch_p99=round(float(np.quantile(ratio,.99)),3),
        extra_vertical_mm=round(float(delta.max()*1000),2),
        outer_pairs=len(legs_now.overlap(cloth)), lining_pairs=len(legs_now.overlap(lining)),
        cloth_lining_pairs=len(cloth.overlap(lining)),
        glove_pairs=len(hands.overlap(cloth)) + len(hands.overlap(lining)),
        gap_min_mm=round(float(distances.min()*1000), 3),
        worst_edge_mm=np.round(rest[worst].astype(float)*1000,2).tolist())

rows=[]
for name in ('Run','Walk','Idle','Wave'):
    action = bpy.data.actions[name]
    for ref in (rig,mesh.shape_keys):
        anim=ref.animation_data_create()
        anim.use_nla=False
        anim.action=action
        slot=next((s for s in action.slots if s.target_id_type == ref.id_type),None)
        if slot:
            anim.action_slot=slot
        else:
            anim.action=None
    times=range(round(action.frame_range[1])+1)
    if name == 'Walk':
        times = [*times, 32.25]  # 1,075 s, última clave fuera de la cuadrícula de 30 Hz.
    if '--rapido' in args:
        times={'Run':[0,3,6,9,12,15,18,21], 'Walk':[2,9,18,25], 'Idle':[10], 'Wave':[32]}[name]
    batch=[check(name,f) for f in times]
    rows+=batch
    print('MAX',name,len(times),'frames',*(f'{k}={max(r[k] for r in batch)}' for k in list(batch[0])[3:-1]),flush=True)
    if name=='Run':
        for v in batch:
            if v['frame'] in [12,21]:
                print('RUN',v,flush=True)
result={'sha256':hashlib.sha256(Path(args[0]).read_bytes()).hexdigest(), 'limit':float(limit),'rest_import_max_m':deviation,'edges':len(edges),'outer_faces':len(outer),'lining_faces':len(inner),'leg_faces':len(legs),'rows':rows}
if len(args)>1 and not args[1].startswith('--'):
    Path(args[1]).write_text(json.dumps(result,indent=2)+'\n')
