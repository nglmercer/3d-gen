"""Contactos entre las superficies de la esclavina, las mangas y la levita en el GLB.

Desde 3d-gen, blender -b --factory-startup --python-exit-code 1 --python examples/atelier/diagnostico/capa.py
Los controles numéricos usan las claves lineales, sin depender de la teselación del importador.
"""
from pathlib import Path
import hashlib
import json
import sys

from mathutils.bvhtree import BVHTree
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from patron import Model

PANELS = {
    "cape": [34, 42],
    "braid": [35, 43],
    "facing": [36, 44],
    "sleeve": [157, 158, 159, 163, 164, 165],
    "bodice": [0],
    # Colas con sus dos filetes. Las alas se cosen al nudo y el engaste al
    # cuello. Revisar el paño libre contra levita, pechera, botones y capa.
    "bib": list(range(1, 34)),
    "tailA": [65, 66],
    "tailB": [71, 72],
    "wings": [67, 68, 69, 70, 73, 74, 75, 76],
}
TESTS = [("cape", "sleeve"), ("braid", "sleeve"), ("facing", "sleeve"),
         ("cape", "facing"), ("cape", "bodice"), ("tailA", "tailB")]
TESTS.extend((part, layer) for part in ("tailA", "tailB", "wings")
             for layer in ("bodice", "bib", "cape", "braid", "facing"))


def assembly(model):
    """Recortar sólo por componente de patrón. No descartar triángulos de las costuras."""
    prim, attrs, ids, faces = model.part('Dress')
    tile = (np.floor(attrs["TEXCOORD_0"]*16) @ [1, 16]).astype(int)
    labels = tile[faces[:, 0]]
    active = np.isin(labels, [v for values in PANELS.values() for v in values])
    use, out = np.unique(faces[active], return_inverse=True)
    triangles = out.reshape(-1, 3)
    s = {key: values[use] for key, values in attrs.items()}
    piece = (prim, s, ids[use], triangles)
    tables = {}
    for name, tiles in PANELS.items():
        tri = triangles[np.isin(labels[active], tiles)]
        vertices, inverse = np.unique(tri, return_inverse=True)
        assert len(tri) and len(vertices)
        tables[name] = (vertices, inverse.reshape(-1, 3).tolist(), tri)
    return piece, tables


def contacts(pos, tables):
    bvh = {key: BVHTree.FromPolygons(pos[idx].tolist(), faces, all_triangles=True)
           for key, (idx, faces, _) in tables.items()}
    return {a+"_"+b: bvh[a].overlap(bvh[b]) for a, b in TESTS}


def run(path, quick):
    model = Model(path)
    piece, tables = assembly(model)
    rows = []
    bounds = {}
    samples = [("Bind", 0), ("Reference", 0)]
    for clip, n, frames in (("Idle", 97, [10]), ("Walk", 33, [9, 25]),
                            ("Run", 23, [0, 12, 21]), ("Wave", 49, [9, 14, 18, 22, 28, 32, 37, 41])):
        samples.extend((clip, frame) for frame in (frames if quick else range(n)))
    if not quick:
        samples.append(("Walk", 32.25))  # Clave exacta del cierre del bucle a 1,075 s.
    for clip, frame in samples:
        pos = model.deform(piece, model.pose(clip != "Bind", clip, frame))
        checks = contacts(pos, tables)
        counts = {key: len(v) for key, v in checks.items()}
        rows.append({"clip": clip, "frame": frame, **counts})
        for key, hits in checks.items():
            if not hits:
                continue
            tri = tables[key.split('_')[0]][2]
            xyz = piece[1]['POSITION'][tri[np.asarray(hits)[:, 0]]].reshape(-1, 3)*1000
            xyz[:, 0] = abs(xyz[:, 0])
            bounds.setdefault(key, []).extend([xyz.min(0), xyz.max(0)])
            if quick or "--contactos" in sys.argv:
                print(path.stem, clip, frame, key, len(hits), xyz.min(0).round(1),
                      xyz.max(0).round(1), flush=True)
    ranges = {key: np.array([np.min(val, axis=0), np.max(val, axis=0)], dtype=float).round(2).tolist()
              for key, val in bounds.items()}
    peak = {a+"_"+b: max(r[a+"_"+b] for r in rows) for a, b in TESTS}
    print(path.stem, len(rows), 'poses, máximos', peak, 'región de enlace (mm)', ranges, flush=True)
    return {"sha256": hashlib.sha256(model.raw).hexdigest(), "triangles": {k: len(v[1]) for k, v in tables.items()},
            "peak_pairs": peak, "bind_bounds_mm_abs_x": ranges, "rows": rows}


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else []
    quick = "--rapido" in args
    paths = [Path(v) for v in args if v.endswith(".glb")]
    results = {p.stem: run(p, quick) for p in paths or
               [HERE.parent/"modelo"/(n+".glb") for n in ("Atelier", "Lirio")]}
    if not quick and not paths:
        (HERE/"capa.json").write_text(json.dumps(results, indent=2, ensure_ascii=False)+"\n", encoding="utf-8")
        for name, report in results.items():
            for key, pairs in report["peak_pairs"].items():
                assert pairs == 0, (name, key, pairs)
