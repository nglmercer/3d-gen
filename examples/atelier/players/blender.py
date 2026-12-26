"""Evaluate the actual Blender glTF import. Never saves or modifies a .blend."""
import hashlib
import json
import math
import sys
from pathlib import Path
from time import perf_counter

import bpy
import numpy as np
from mathutils import Vector
from mathutils.kdtree import KDTree

HERE = Path(__file__).resolve().parent
args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
v2 = '--v2' in args
WORK = HERE / ('work/v2' if v2 else 'work')
SHOTS = (WORK if v2 else HERE) / 'shots'
SHOTS.mkdir(exist_ok=True)
spec = json.loads((WORK / 'cases.json').read_text())


def xyz(points):
    """Blender (X, -Z, Y) to glTF coordinates, in metres."""
    return np.asarray(points)[..., [0, 2, 1]] * np.array([1, 1, -1], dtype=np.float32)


def positions(mesh):
    p = np.empty(3 * len(mesh.vertices), dtype=np.float32)
    mesh.vertices.foreach_get('co', p)
    return xyz(p.reshape(-1, 3))


def match_vertices(mesh, material, reference):
    # glTF imports may split vertices on seams and reorder them by primitive.
    loops = np.empty(len(mesh.loops), dtype=np.int32)
    mesh.loops.foreach_get('vertex_index', loops)
    materials = np.empty(len(mesh.polygons), dtype=np.int32)
    mesh.polygons.foreach_get('material_index', materials)
    indices = np.unique(loops.reshape(-1, 3)[materials == mesh.materials.find(material)])
    assert len(indices)
    rest = positions(mesh)
    tree = KDTree(len(indices))
    for idx in indices:
        tree.insert(rest[idx], int(idx))
    tree.balance()
    keep = np.array([tree.find(p)[1] for p in reference])
    err = np.linalg.norm(rest[keep] - reference, axis=1).max()
    assert err < 1e-6, (material, err)
    return keep, float(err * 1000)


def camera_and_lights(scene, camera):
    def add(kind):
        obj = bpy.data.objects.new(kind.name, kind)
        scene.collection.objects.link(obj)
        return obj

    cam = add(bpy.data.cameras.new('Study'))
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = camera['span']
    a = math.radians(camera['yaw'])
    aim = Vector((0, 0, camera['centerY']))
    cam.location = aim + camera['distance'] * Vector((math.sin(a), -math.cos(a), 0))
    cam.rotation_euler = (aim - cam.location).to_track_quat('-Z', 'Y').to_euler()
    scene.camera = cam
    scene.render.resolution_x = camera['width']
    scene.render.resolution_y = camera['height']
    scene.render.resolution_percentage = 100
    scene.render.engine = 'CYCLES'
    scene.render.threads_mode = 'FIXED'
    scene.render.threads = 1
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 1 if spec.get('draft') else 6
    scene.cycles.max_bounces = 1
    scene.cycles.use_denoising = not spec.get('draft')
    scene.view_settings.view_transform = 'Standard'
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGB'
    scene.world = bpy.data.worlds.new('Studio')
    scene.world.color = (0.009, 0.009, 0.011)
    for direction, power in [((-2, 3, -4), 3.4), ((2.5, -3, -3), 1.8), ((1, 4, 0), 1.1)]:
        light = add(bpy.data.lights.new('Key', type='SUN'))
        light.data.energy = power
        light.data.angle = 0.08
        light.rotation_euler = Vector(direction).to_track_quat('-Z', 'Y').to_euler()


def run(case):
    key = case['key']
    glb = WORK / (key + '.glb')
    assert hashlib.sha256(glb.read_bytes()).hexdigest() == case['sha256']
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = 30
    t0 = perf_counter()
    bpy.ops.import_scene.gltf(filepath=str(glb))
    imported = 1000 * (perf_counter() - t0)
    obj = next(o for o in scene.objects if o.type == 'MESH' and o.data.shape_keys)
    rig = obj.find_armature()
    keys = obj.data.shape_keys
    assert set(rig.data.bones.keys()) == set(case['bones'])
    assert keys.key_blocks.keys()[1:] == case['targets']
    assert sorted(bpy.data.actions.keys()) == sorted(spec['clips'])
    assert np.allclose(np.array(obj.matrix_world), np.eye(4))
    rest = np.fromfile(WORK / (key + '.rest'), dtype='<f4').reshape(-1, 3)
    ids, error = match_vertices(obj.data, case['material'], rest)
    camera_and_lights(scene, spec['camera'])
    current = None
    timings, renders = [], {}
    with (WORK / (key + '.blender')).open('wb') as fp:
        for name, frame in spec['frames']:
            if current != name:
                action = bpy.data.actions[name]
                for ref in (rig, keys):
                    data = ref.animation_data_create()
                    data.use_nla = False
                    data.action = action
                    data.action_slot = next(s for s in action.slots if s.target_id_type == ref.id_type)
                current = name
            t0 = perf_counter()
            scene.frame_set(frame)
            posed = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
            timings.append((perf_counter() - t0) * 1000)
            assert np.allclose(np.array(posed.matrix_world), np.eye(4))
            positions(posed.data)[ids].astype('<f4').tofile(fp)
            xyz([rig.matrix_world @ rig.pose.bones[j].head for j in case['joints']]).astype('<f4').tofile(fp)
            if (name == 'Run' and frame in (12, 21)) or name == 'Reference':
                tag = 'reference' if name == 'Reference' else frame
                scene.render.filepath = str(SHOTS / f'{key}-blender-{tag}.png')
                t0 = perf_counter()
                bpy.ops.render.render(write_still=True)
                renders[tag] = round((perf_counter() - t0) * 1000, 2)
    result = dict(version=bpy.app.version_string, loadMs=round(imported, 2), restErrorMm=error,
                  frameMs=[round(t, 3) for t in timings], rendersMs=renders, sha256=case['sha256'])
    (WORK / (key + '.blender.json')).write_text(json.dumps(result))
    print('OK', key, imported, renders, flush=True)


def compare_loads():
    # Same order as GLTFLoader. Clear all Blender data blocks between imports.
    order = [[0, 1, 2, 3], [0, 1, 3, 2], [1, 2, 0, 3], [2, 3, 1, 0], [3, 0, 2, 1]]
    loads = []
    for i, row in enumerate(order):
        for index in row:
            item = spec['files'][index]
            key = item['key']
            path = WORK / (key + '.glb')
            assert hashlib.sha256(path.read_bytes()).hexdigest() == item['sha256']
            bpy.ops.wm.read_factory_settings(use_empty=True)
            bpy.context.scene.render.fps = 30
            start = perf_counter()
            bpy.ops.import_scene.gltf(filepath=str(path))
            duration = round((perf_counter() - start) * 1000, 2)
            assert sorted(bpy.data.actions.keys()) == sorted(item['clips'])
            loads.append(dict(key=key, sha256=item['sha256'], passIndex=i, loadMs=duration))
    (WORK / 'blender-cost.json').write_text(json.dumps(dict(loads=loads)))


if __name__ == '__main__':
    selected = [arg for arg in args if not arg.startswith('--')]
    if v2 and not selected:
        compare_loads()
    for item in spec['cases']:
        if not selected or item['key'] in selected:
            run(item)
