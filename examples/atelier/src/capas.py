"""Compara la misma falda de Camelia con dos correcciones de Ara. Requiere motores.mts --capas."""
from pathlib import Path
import json
import numpy as np
from mathutils.bvhtree import BVHTree

p = Path(__file__).resolve().parents[1] / "comprobaciones" / "capas"
faces = [np.fromfile(p / f"faces-{k}", dtype=np.uint32).reshape(-1, 3).tolist() for k in range(3)]


def read(frame, mode, i):
    coords = np.fromfile(p / f"{frame}-{mode}-{i}", dtype=np.float32).reshape(-1, 3)
    return coords, BVHTree.FromPolygons(coords.tolist(), faces[i], all_triangles=True)


def measure(frame, mode, legs):
    _, cloth = read(frame, mode, 0)
    points, lining = read(frame, mode, 1)
    distances = np.array([cloth.find_nearest(v)[3] for v in points])
    return {
        "lining_points": len(points),
        "under_0_2mm": int(np.count_nonzero(distances < 0.0002)),
        "median_mm": round(float(np.median(distances)) * 1000, 3),
        "cloth_lining_pairs": len(cloth.overlap(lining)),
        "cloth_stocking_pairs": len(cloth.overlap(legs)),
        "lining_stocking_pairs": len(lining.overlap(legs)),
    }


rows = []
for frame in range(23):
    _, stockings = read(frame, "leg", 2)
    row = {"clip": "Run", "frame": frame, "time": round(frame / 30, 5)}
    for mode in ("full", "adjusted"):
        row[mode] = measure(frame, mode, stockings)
    rows.append(row)
    if frame in (12, 21):
        print(row, flush=True)

report = {"triangles": [len(f) for f in faces], "rows": rows}
(p.parent / "capas.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
for f in (12, 21):
    assert rows[f]["adjusted"]["under_0_2mm"] < rows[f]["full"]["under_0_2mm"] / 2
print("Cruces máximos de falda y medias en la carrera",
      max(r["adjusted"]["cloth_stocking_pairs"] + r["adjusted"]["lining_stocking_pairs"] for r in rows))
