"""Comprueba la separación firmada y contactos de las superficies que leen GLTFLoader y Ara.

Ejecutar en Blender después de motores.mts --capas. Las distancias están en mm.
El galón está tejido en la misma cuadrícula que la falda. El forro es otra malla.
"""
from pathlib import Path
import sys
import json
import numpy as np
from mathutils.bvhtree import BVHTree

folder = Path(__file__).resolve().parents[1] / "comprobaciones"
if "--lirio" in sys.argv:
    folder = folder / "lirio"
p = folder / "capas"
faces = [np.fromfile(p / f"faces-{k}", dtype="<u4").reshape(-1, 3).tolist() for k in range(4)]
frames = json.loads((p / "frames.json").read_text())
poses = frames["rows"]
rest = np.fromfile(p / "rest-1", dtype="<f4").reshape(-1, 3)
# Puntos del canesú por encima del festón. Se seleccionan una sola vez en reposo.
ring = np.flatnonzero(rest[:, 1] > rest[:, 1].max() - .044)
assert len(ring) >= 180


def read(frame, mode, i):
    coords = np.fromfile(p / f"{frame}-{mode}-{i}", dtype="<f4").reshape(-1, 3) * 1000
    assert np.isfinite(coords).all()
    return coords, BVHTree.FromPolygons(coords.tolist(), faces[i], all_triangles=True)


def signed_space(cloth, lining):
    """Radio de la primera cara del paño, menos el radio del forro por el mismo rayo.

    El origen acompaña al canesú y el rayo atraviesa un punto del forro en movimiento.
    No depende del sentido de las normales en pliegues, galones ni dobladillos.
    """
    points = lining[ring]
    center = points.mean(axis=0)
    delta = points - center
    lengths = np.linalg.norm(delta, axis=1)
    hits = [cloth.ray_cast(center, line, 600)[3] for line in delta]
    assert all(v is not None for v in hits), "El paño no cubre el canesú"
    return np.asarray(hits) - lengths


def measure(frame, mode, legs, gloves):
    _, cloth = read(frame, mode, 0)
    points, lining = read(frame, mode, 1)
    distances = np.array([cloth.find_nearest(v)[3] for v in points])
    stockings = np.array([legs.find_nearest(v)[3] for v in points])
    radial = signed_space(cloth, points)
    return {
        "lining_points": len(points),
        "under_0_2mm": int(np.count_nonzero(distances < 0.2)),
        "min_mm": round(float(distances.min()), 3),
        "median_mm": round(float(np.median(distances)), 3),
        "signed_radial_min_mm": round(float(radial.min()), 3),
        "stocking_min_mm": round(float(stockings.min()), 3),
        "cloth_lining_pairs": len(cloth.overlap(lining)),
        "cloth_stocking_pairs": len(cloth.overlap(legs)),
        "lining_stocking_pairs": len(lining.overlap(legs)),
        "cloth_glove_pairs": len(cloth.overlap(gloves)),
        "lining_glove_pairs": len(lining.overlap(gloves)),
    }


rows = []
for i, pose in enumerate(poses):
    _, stockings = read(i, "glb", 2)
    _, hands = read(i, "glb", 3)
    row = {"clip": pose["clip"], "frame": pose["frame"], "time": round(pose["frame"] / 30, 5)}
    for mode in (["glb", "adjusted", "full"] if pose["full"] else ["glb", "adjusted"]):
        row[mode] = measure(i, mode, stockings, hands)
    rows.append(row)
    if pose["full"]:
        print(row, flush=True)

quick = "--rapido" in sys.argv
report = {"sha256": frames["sha256"], "triangles": [len(f) for f in faces], "rays_per_pose": len(ring), "rows": rows}
(folder / ("capas-rapido.json" if quick else "capas.json")).write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
assert len(rows) == (7 if quick else 219)
for mode in ("glb", "adjusted"):
    print(folder.name, mode, "poses", len(rows), "distancias mínimas y cruces máximos")
    values = [r[mode] for r in rows]
    for k in values[0]:
        if k.endswith(("_pairs", "_mm")):
            print(k, (max if k.endswith("_pairs") else min)(r[k] for r in values))
    if not quick:
        for r in values:
            assert r["signed_radial_min_mm"] > .2 and r["min_mm"] > .2 and r["under_0_2mm"] == 0
            assert not any(r[k] for k in r if k.endswith("_pairs")), r
