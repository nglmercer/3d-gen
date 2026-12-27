"""Audit Camelia's two complete surfaces in the OBJ before Ara fits either one.

Run in Blender after src/patron.py. Rows are zero-based and inclusive. Gold and
the turned edge share the shell grid, and the lining is a separate surface.
The marked attachment row receives no exception in the contact test.
"""
import hashlib
import json
from pathlib import Path
import sys

import numpy as np
from mathutils.bvhtree import BVHTree

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
OBJ = ROOT / 'pack/origen/uniforme.obj'
MARKS = ROOT / 'src/costuras.json'


def require(value, message):
    if not value:
        raise ValueError(message)


def grids(source, rules):
    """Recover local indices without welding corners at the texture seam."""
    parts = {key: ([], []) for key in rules}
    name = None
    offset = 0
    count = 0
    for line in source.splitlines():
        if line.startswith('o part_'):
            name = str(int(line.split('_')[1]))
            offset = count
        elif line.startswith('v '):
            count += 1
            if name in parts:
                parts[name][0].append([1000*float(c) for c in line.split()[1:4]])
        elif name in parts and line.startswith('f '):
            parts[name][1].append([int(x.split('/')[0])-1-offset for x in line.split()[1:]])
    for name, (points, quads) in parts.items():
        rule = rules[name]
        nr, nc = rule['rows'], rule['columns']
        require(len(points) == nr*nc and len(quads) == (nr-1)*nc, 'Grid dimensions changed for '+name)
        require(np.isfinite(points).all(), 'Invalid point')
        # Every adjacent row shares the same 360° ring, including the last-to-first fold.
        for i, face in enumerate(quads):
            row, col = divmod(i, nc)
            a = row*nc+col
            b = row*nc+(col+1) % nc
            require(face in ([a,b,b+nc,a+nc], [a,a+nc,b+nc,b]), f'Broken seam in {name} at {i}')
        for start, end in rule['groups'].values():
            require(0 <= start <= end < nr, 'Group outside the grid')
    return parts


def trees(part):
    points, quads = part
    q = np.asarray(quads, dtype=np.int32)
    result = {}
    for code, indices in (('02', (0,1,2,0,2,3)), ('13', (1,2,3,1,3,0))):
        faces = q[:,indices].reshape(-1,3).tolist()
        result[code] = BVHTree.FromPolygons(points, faces, all_triangles=True, epsilon=0)
    return result


def inspect():
    source = OBJ.read_bytes()
    config = MARKS.read_bytes()
    rules = json.loads(config)
    parts = grids(source.decode('utf8'), rules)
    a, b = (trees(parts[name]) for name in ('82', '105'))
    values = []
    for shell, outer in a.items():
        nearest = min(outer.find_nearest(p)[3] for p in parts['105'][0])
        for lining, inside in b.items():
            pairs = len(outer.overlap(inside))
            require(pairs == 0 and nearest > .2, f'Shell/lining {shell}/{lining}: {pairs} contacts, {nearest} mm')
            values.append({'shell': shell, 'lining': lining, 'pairs': pairs,
                           'nearestVertexToShellMm': round(nearest, 3)})
    # Negative control. A segment through the shell must be detected by the same query.
    points, quads = parts['82']
    i, j, k, _ = quads[len(quads)//2]
    x,y,z = np.asarray([points[v] for v in (i,j,k)])
    centre = (x+y+z)/3
    normal = np.cross(y-x,z-x)
    normal /= np.linalg.norm(normal)
    probe = BVHTree.FromPolygons([list(centre-normal),list(centre+normal),list((x+centre)/2)],
                                 [[0,1,2]], all_triangles=True)
    require(len(a['02'].overlap(probe)) > 0, 'BVH missed the crossing probe')
    return {
        'source': hashlib.sha256(source).hexdigest(), 'groups': hashlib.sha256(config).hexdigest(),
        'panels': {k: {**rule, 'triangles': len(parts[k][1])*2} for k,rule in rules.items()},
        'pairsExcluded': 0, 'probeDetected': True, 'beforeFitting': values,
        'method': 'All shell 82 and lining 105 triangles, both diagonals, no seam exceptions. '
                  'Distances sample all lining vertices against the shell. The gold bands belong to 82.'
    }


out = HERE/'costuras.json'
evidence = inspect()
if '--check' in sys.argv:
    require(json.loads(out.read_text()) == evidence, 'Regenerate costuras.json')
else:
    out.write_text(json.dumps(evidence, indent=2, ensure_ascii=False)+'\n')
print(evidence['beforeFitting'])
