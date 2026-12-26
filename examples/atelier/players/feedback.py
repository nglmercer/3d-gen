"""Reduce WebGL2 transform feedback from Ara in Blender's Python, without rendering."""
import hashlib
import json
import sys
from pathlib import Path

import numpy as np
import bpy
from mathutils.bvhtree import BVHTree

HERE = Path(__file__).resolve().parent
WORK = HERE / 'work/v2'
SPEC = json.loads((WORK / 'cases.json').read_text())
NAMES = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
FRAMES = [12, 21] if SPEC['draft'] else list(range(22))
OTHERS = ['Skin', 'Briefs', 'Shoes', 'Gloves']


def geometry(tri):
    """Index only vertices actually used. Keep triangle order for comparing the sets of pairs."""
    ids, remap = np.unique(tri, return_inverse=True)
    faces = remap.reshape(-1, 3).tolist()

    def tree(vertices):
        return BVHTree.FromPolygons(vertices[ids].tolist(), faces, all_triangles=True, epsilon=0)
    return tree


def inspect(case):
    key = case['key']
    prefix = key + '.feedback.'
    data = json.loads((WORK / (prefix + 'json')).read_text())
    assert case['sha256'] == data['sha256'] == hashlib.sha256((WORK / (key + '.glb')).read_bytes()).hexdigest()
    assert [row['frame'] for row in data['traces']] == FRAMES
    indices = np.fromfile(WORK / (prefix + 'indices'), dtype='<u4')
    hang = np.fromfile(WORK / (prefix + 'hang'), dtype='<f4')
    assert len(hang) == data['vertexCount']
    groups = {g['name']: indices[g['start']:g['start'] + g['indices']].reshape(-1, 3) for g in data['groups']}
    ids = np.fromfile(WORK / (key + '.ids'), dtype='<u4')
    assert len(ids) == case['vertices'] == data['panelVertices']
    traces = {}
    # A draft may be probed before the larger cross-player study. In the final
    # study, compare against its independently rendered and loaded examples too.
    if not SPEC['draft']:
        for name in ('builder', 'raw', 'three'):
            source = 'builder' if name == 'raw' else name
            check = json.loads((WORK / (key + '.' + source + '.json')).read_text())
            assert check['sha256'] == data['sha256']
            traces[name] = np.fromfile(WORK / (key + '.' + name), dtype='<f4').reshape(len(SPEC['frames']), -1, 3)
            assert traces[name].shape[1] == len(ids) + 6
    panel = ids[np.fromfile(WORK / (key + '.tri'), dtype='<u4').reshape(-1, 3)]
    cloth = groups['Dress']
    # Include non-moving neighbours on the outer panel as well as every other
    # triangle in Dress with at least one vertex eligible for SkirtLegs.
    is_panel = np.isin(cloth[:, 0], ids)
    assert np.array_equal(cloth[is_panel], panel)
    active = np.any(hang[cloth] > .001, axis=1)
    cloth = np.vstack((panel, cloth[active & ~is_panel]))
    fitted = geometry(cloth)
    parts = {name: geometry(groups[name]) for name in OTHERS}
    cloth_ids = np.unique(cloth)
    for result in data['traces']:
        f = result['frame']
        raw = np.fromfile(WORK / (prefix + 'frame' + str(f)), dtype='<f4').reshape(len(hang), 6)
        assert np.isfinite(raw).all()
        before, after = raw[:, :3], raw[:, 3:]
        if traces:
            i = SPEC['frames'].index(['Run', f])
            for name, points in [('raw', before), ('builder', after), ('three', before), ('threeFinal', after)]:
                target = traces['three' if name == 'threeFinal' else name][i, :-6]
                result[name + 'TraceMaxMm'] = float(1000 * np.linalg.norm(points[ids] - target, axis=1).max())
        delta = 1000 * np.linalg.norm(after[cloth_ids] - before[cloth_ids], axis=1)
        assert abs(result['movementMaxMm'] - 1000 * np.linalg.norm(after[ids] - before[ids], axis=1).max()) < .0001
        result['pointsOver1mm'] = int((delta > 1).sum())
        result['maxAllMm'] = float(delta.max())
        # Distinguish a translated triangle from a reversal of its orientation.
        # Ignore triangles below 0.01 square millimetres in this diagnostic.
        def normals(points):
            a, b, c = points[cloth].transpose(1, 0, 2)
            return np.cross(b - a, c - a)
        n0, n1 = normals(before), normals(after)
        area0 = np.linalg.norm(n0, axis=1) > 2e-8
        area1 = np.linalg.norm(n1, axis=1) > 2e-8
        result['turnedOver90'] = int(np.sum(area0 & area1 & (np.einsum('ij,ij->i', n0, n1) < 0)))
        result['fellBelowAreaCutoff'] = int(np.sum(area0 & ~area1))
        # The other materials are validated below before reusing their BVH.
        trees = fitted(before), fitted(after)
        intersections = {}
        for name, build in parts.items():
            other = np.unique(groups[name])
            assert np.array_equal(before[other], after[other])
            obstacle = build(after)
            a, b = [set(tree.overlap(obstacle)) for tree in trees]
            if a or b:
                intersections[name] = {
                    'before': len(a), 'after': len(b), 'new': len(b - a), 'removed': len(a - b),
                    'outerBefore': sum(i < len(panel) for i, _ in a),
                    'outerAfter': sum(i < len(panel) for i, _ in b),
                    'outerNew': sum(i < len(panel) for i, _ in b - a),
                    'examplesAfter': sorted(b)[:3],
                }
        result['contacts'] = intersections
        print(key, f, result['movementMaxMm'], result['clothMaxMm'], intersections, flush=True)
    data.update(blender=bpy.app.version_string, triangles={name: len(tri) for name, tri in groups.items()},
                outerTriangles=len(panel), testedTriangles=len(cloth), testedVertices=len(cloth_ids))
    del data['groups']
    return data


out = {c['key']: inspect(c) for c in SPEC['cases'] if not NAMES or c['key'] in NAMES}
assert out
dest = WORK if SPEC['draft'] or NAMES else HERE / 'v2'
(dest / 'feedback.json').write_text(json.dumps(out, indent=2, allow_nan=False) + '\n')
