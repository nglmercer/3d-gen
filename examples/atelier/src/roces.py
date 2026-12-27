"""Cruces de la tela móvil con otras piezas del GLB ya animado, sin el visor.

Desde examples/atelier, con Blender 5.3
blender -b --factory-startup --python-exit-code 1 --python src/roces.py -- modelo/Aster-fisica.glb [comprobaciones/roces.json]
"""
import hashlib
import json
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils.bvhtree import BVHTree

args = sys.argv[sys.argv.index('--') + 1:]
path = Path(args[0]).resolve()
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 60
bpy.ops.import_scene.gltf(filepath=str(path))
obj = next(o for o in scene.objects if o.type == 'MESH' and o.data.shape_keys)
mesh, rig = obj.data, obj.find_armature()


def read(data, field, columns, dtype=np.float32):
    values = np.empty(len(data) * columns, dtype)
    data.foreach_get(field, values)
    return values.reshape(-1, columns)


def surface(faces):
    ids, local = np.unique(faces.ravel(), return_inverse=True)
    triangles = local.reshape(-1, 3).tolist()
    return lambda p: BVHTree.FromPolygons(p[ids].tolist(), triangles, all_triangles=True)


# Seleccionar por pesos importados. Una esquina móvil basta para probar el triángulo entero.
assert len(mesh.loops) == 3 * len(mesh.polygons)
tri = read(mesh.loops, 'vertex_index', 1, np.int32).reshape(-1, 3)
material = read(mesh.polygons, 'material_index', 1, np.int32).ravel()
dress = material == mesh.materials.find('Dress')
u, v = read(mesh.uv_layers.active.data, 'uv', 2)[::3].T
tile = np.floor(16 * u) + 16 * np.floor(16 * (1 - v))
pieces = {'Cape': dress & (tile >= 34) & (tile <= 52),
          'BowRight': dress & np.isin(tile, [65, 66]), 'BowLeft': dress & np.isin(tile, [71, 72])}
whole = {key: surface(tri[mask]) for key, mask in pieces.items()}
outside = tri[~np.logical_or.reduce(list(pieces.values()))]
groups = {g.index: g.name for g in obj.vertex_groups if g.name.startswith('Cloth')}
vertices = {name: [] for name in groups.values()}
for vertex in mesh.vertices:
    for w in vertex.groups:
        if w.group in groups and w.weight > 0:
            vertices[groups[w.group]].append(vertex.index)
assert set(vertices) == {'ClothCapeBack', 'ClothCapeRight', 'ClothCapeLeft', 'ClothBowRight', 'ClothBowLeft'}
active = np.concatenate(list(vertices.values()))
assert len(np.unique(active)) == len(active)
corners = np.unique(tri[np.isin(tri, active).any(axis=1)])
moving = {}
for name, ids in vertices.items():
    mask = np.isin(tri, ids).any(axis=1)
    owner = next(key for key in pieces if name.startswith('Cloth' + key))
    assert ids and pieces[owner][mask].all(), name
    moving[name] = (owner, surface(tri[mask]))


def check(clip, frame):
    scene.frame_set(int(frame), subframe=frame - int(frame))
    evaluated = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
    p = read(evaluated.data.vertices, 'co', 3) * 1000
    assert np.isfinite(p).all()
    trees = {k: build(p) for k, build in whole.items()}
    # Descartar sólo triángulos enteros fuera de la banda de la tela móvil.
    # Verificar más abajo que cada mínimo está dentro del margen de búsqueda.
    z = p[corners, 2]
    below, above = p[:, 2] < z.min() - 50, p[:, 2] > z.max() + 50
    near = outside[~(below[outside].all(axis=1) | above[outside].all(axis=1))]
    trees['other'] = surface(near)(p)
    gaps, crossings = {}, 0
    for name, (owner, build) in moving.items():
        # El forro, la tela y los adornos cosidos se prueban juntos. Se excluyen
        # los contactos internos de cada pieza, incluidas sus costuras.
        garment = build(p)
        others = [tree for key, tree in trees.items() if key != owner]
        pairs = sum(len(garment.overlap(tree)) for tree in others)
        crossings += pairs
        assert pairs == 0, (clip, frame, name, pairs)
        points = p[vertices[name]].tolist()
        gap = min(tree.find_nearest(point)[3] for tree in others for point in points)
        assert 0.2 < gap < 50, (clip, frame, name, gap)
        gaps[name] = gap
    return crossings, gaps


report = {'sha256': hashlib.sha256(path.read_bytes()).hexdigest(),
          'vertices': {name: len(ids) for name, ids in vertices.items()}, 'clips': {}}
for clip, count in dict(Idle=97, Walk=34, Run=23, Wave=49, Reference=1, Breeze=289).items():
    action = bpy.data.actions[clip]
    for target in (mesh.shape_keys, rig):
        anim = target.animation_data_create()
        anim.use_nla = False
        anim.action = action
        anim.action_slot = next(s for s in action.slots if s.target_id_type == target.id_type)
    # Conservar el final fraccionario de Walk y la última clave de Run.
    curves = action.layers[0].strips[0].channelbag(rig.animation_data.action_slot).fcurves
    times = sorted({float(k.co.x) for c in curves for k in c.keyframe_points})
    if clip == 'Reference':
        times = times[:1]
    assert len(times) == count, (clip, len(times))
    pairs, samples = zip(*(check(clip, t) for t in times))
    gaps = {name: round(min(d[name] for d in samples), 3) for name in vertices}
    report['clips'][clip] = {'samples': len(samples), 'crossing_pairs': sum(pairs), 'vertex_gap_min_mm': gaps}
    print(clip, count, gaps, flush=True)

if len(args) > 1:
    assert Path(args[1]).suffix == '.json'
    Path(args[1]).write_text(json.dumps(report, indent=2) + '\n', encoding='utf-8')
