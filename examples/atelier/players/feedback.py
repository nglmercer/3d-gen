"""Reduce WebGL2 transform feedback from Ara in Blender's Python, without rendering."""
import hashlib
import json
import sys
from pathlib import Path

import numpy as np
import bpy
from mathutils.bvhtree import BVHTree

HERE = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
sys.path.insert(0, str(HERE.parent / 'diagnostico'))
from cordon import self_crossings

WORK = HERE / 'work/v2'
SPEC = json.loads((WORK / 'cases.json').read_text())
NAMES = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
FRAMES = [('Idle', 10), ('Wave', 15), ('Walk', 0), ('Walk', 8), ('Walk', 24)]
FRAMES.extend(('Run', f) for f in ([12, 21] if SPEC['draft'] else range(22)))
FRAMES.append(('Reference', 0))
OTHERS = ['Skin', 'Briefs', 'Shoes', 'Gloves']


def geometry(tri):
    """Index only vertices actually used. Keep triangle order for comparing the sets of pairs."""
    ids, remap = np.unique(tri, return_inverse=True)
    faces = remap.reshape(-1, 3).tolist()

    def tree(vertices):
        return BVHTree.FromPolygons(vertices[ids].tolist(), faces, all_triangles=True, epsilon=0)
    return tree


def layer_check(glb, dress, panel):
    # The GPU output uses the original vertex IDs. Read UVs from this exact GLB
    # and verify the mapping against the indices actually drawn in the builder.
    raw = glb.read_bytes()
    n = int.from_bytes(raw[12:16], 'little')
    doc = json.loads(raw[20:20 + n])
    primitive = next(p for p in doc['meshes'][0]['primitives'] if doc['materials'][p['material']]['name'] == 'Dress')

    def attribute(name, width):
        a = doc['accessors'][primitive['attributes'][name]]
        view = doc['bufferViews'][a['bufferView']]
        assert a['componentType'] == 5126 and view.get('byteStride', 4 * width) == 4 * width
        start = 28 + n + view.get('byteOffset', 0) + a.get('byteOffset', 0)
        return np.frombuffer(raw, '<f4', a['count'] * width, start).reshape(-1, width)

    uv = attribute('TEXCOORD_0', 2)
    x, y = np.floor(uv[dress[:, 0]] * 16).astype(int).T
    tiles = np.where((y >= 12) & (x < 8), 82, x + y * 16)
    assert np.array_equal(dress[tiles == 82], panel)
    lining = dress[tiles == 105]
    ids = np.unique(lining)
    height = attribute('POSITION', 3)[ids, 1]
    ring = height > height.max() - .044
    assert len(ids) > 1000 and ring.sum() > 180
    shell_tree, lining_tree = geometry(panel), geometry(lining)

    def spacing(xyz):
        # Use the same millimetre scale and moving 44 mm ring as src/capas.py.
        # Both layer positions here come from the transform feedback buffer.
        points = xyz * 1000
        shell = shell_tree(points)
        gap = np.asarray([shell.find_nearest(p)[3] for p in points[ids]])
        pinned = points[ids[ring]]
        centre = pinned.mean(axis=0)
        radii = pinned - centre
        rays = [shell.ray_cast(centre, direction, 600)[3] for direction in radii]
        assert all(r is not None for r in rays)
        radial = np.asarray(rays) - np.linalg.norm(radii, axis=1)
        precise = points.astype(np.float64)
        return dict(pairs=len(shell.overlap(lining_tree(points))), under02mm=int((gap < .2).sum()),
                    shellSelfPairs=len(self_crossings(precise[panel])[0]),
                    liningSelfPairs=len(self_crossings(precise[lining])[0]),
                    minMm=round(float(gap.min()), 5), medianMm=round(float(np.median(gap)), 5),
                    signedMinMm=round(float(radial.min()), 5))
    return spacing, dict(liningVertices=len(ids), liningTriangles=len(lining), upperRingVertices=int(ring.sum()))


def inspect(case):
    key = case['key']
    prefix = key + '.feedback.'
    data = json.loads((WORK / (prefix + 'json')).read_text())
    assert case['sha256'] == data['sha256'] == hashlib.sha256((WORK / (key + '.glb')).read_bytes()).hexdigest()
    assert [(row['clip'], row['frame']) for row in data['traces']] == FRAMES
    indices = np.fromfile(WORK / (prefix + 'indices'), dtype='<u4')
    hang = np.fromfile(WORK / (prefix + 'hang'), dtype='<f4')
    assert len(hang) == data['vertexCount']
    # The probe stores the readbacks of each material at its original IDs.
    # Verify that no later draw could have overwritten a different material.
    spans = sorted((g['first'], g['first'] + g['count']) for g in data['groups'])
    assert all(last <= start for (_, last), (start, _) in zip(spans, spans[1:]))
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
    spacing, dimensions = layer_check(WORK / (key + '.glb'), cloth, panel)
    data.update(dimensions)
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
        clip, f = result['clip'], result['frame']
        raw = np.fromfile(WORK / (prefix + clip + str(f)), dtype='<f4').reshape(len(hang), 6)
        assert np.isfinite(raw).all()
        before, after = raw[:, :3], raw[:, 3:]
        result['layers'] = dict(before=spacing(before), after=spacing(after))
        if traces:
            i = SPEC['frames'].index([clip, f])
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
        print(key, clip, f, result['movementMaxMm'], result['clothMaxMm'], intersections, flush=True)
    data.update(blender=bpy.app.version_string, triangles={name: len(tri) for name, tri in groups.items()},
                outerTriangles=len(panel), testedTriangles=len(cloth), testedVertices=len(cloth_ids))
    del data['groups']
    return data


out = {c['key']: inspect(c) for c in SPEC['cases'] if not NAMES or c['key'] in NAMES}
assert out
dest = WORK if SPEC['draft'] or NAMES else HERE / 'v2'
(dest / 'feedback.json').write_text(json.dumps(out, indent=2, allow_nan=False) + '\n')
