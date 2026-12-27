"""Comprueba la separación firmada y contactos de las superficies que leen GLTFLoader y Ara.

Ejecutar en Blender después de motores.mts --capas con las mismas opciones --lirio y --rapido.
Las distancias están en mm.
El galón está tejido en la misma cuadrícula que la falda. El forro es otra malla.
"""
from pathlib import Path
import sys
import json
import numpy as np
from mathutils.bvhtree import BVHTree

# Reutilizar la misma prueba estricta en GLB, CPU de Ara y fotogramas intermedios.
sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "diagnostico"))
from cordon import self_crossings


args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
if len(set(args)) != len(args) or set(args) - {"--rapido", "--lirio"}:
    raise ValueError("Uso: blender ... --python capas.py -- [--lirio] [--rapido]")
quick = "--rapido" in args
folder = Path(__file__).resolve().parents[1] / "comprobaciones"
if "--lirio" in args:
    folder = folder / "lirio"
stem = "capas-rapido" if quick else "capas"
p = folder / stem
faces = [np.fromfile(p / f"faces-{k}", dtype="<u4").reshape(-1, 3).tolist() for k in range(6)]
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


def self_pairs(points, index):
    # Recorrer la malla completa, incluidas las vueltas y las costuras UV.
    # El contacto por una arista no es un cruce de los interiores.
    triangles = points.astype(np.float64)[faces[index]]
    return len(self_crossings(triangles)[0])


def measure(frame, mode, legs, gloves):
    shell, cloth = read(frame, mode, 0)
    points, lining = read(frame, mode, 1)
    cord_points, cord = read(frame, mode, 4)
    _, embroidery = read(frame, mode, 5)
    distances = np.array([cloth.find_nearest(v)[3] for v in points])
    stockings = np.array([legs.find_nearest(v)[3] for v in points])
    radial = signed_space(cloth, points)
    return {
        "lining_points": len(points),
        "cloth_self_pairs": self_pairs(shell, 0),
        "lining_self_pairs": self_pairs(points, 1),
        "under_0_2mm": int(np.count_nonzero(distances < 0.2)),
        "min_mm": round(float(distances.min()), 3),
        "median_mm": round(float(np.median(distances)), 3),
        "signed_radial_min_mm": round(float(radial.min()), 3),
        "stocking_min_mm": round(float(stockings.min()), 3),
        "cord_points": len(cord_points),
        "cord_min_mm": round(min(cloth.find_nearest(v)[3] for v in cord_points), 3),
        "cord_cloth_pairs": len(cord.overlap(cloth)),
        "cord_lining_pairs": len(cord.overlap(lining)),
        "cord_glove_pairs": len(cord.overlap(gloves)),
        "embroidery_cloth_pairs": len(embroidery.overlap(cloth)),
        "embroidery_lining_pairs": len(embroidery.overlap(lining)),
        "cloth_lining_pairs": len(cloth.overlap(lining)),
        "cloth_stocking_pairs": len(cloth.overlap(legs)),
        "lining_stocking_pairs": len(lining.overlap(legs)),
        "cloth_glove_pairs": len(cloth.overlap(gloves)),
        "lining_glove_pairs": len(lining.overlap(gloves)),
    }


rows = []
# Conservar el último informe válido si falla una medida o un umbral.
pending = folder / f"{stem}-fallo.json"
try:
    for i, pose in enumerate(poses):
        _, stockings = read(i, "glb", 2)
        _, hands = read(i, "glb", 3)
        row = {"clip": pose["clip"], "frame": pose["frame"], "time": round(pose["frame"] / 30, 5)}
        for mode in (["glb", "adjusted", "full"] if pose["full"] else ["glb", "adjusted"]):
            row[mode] = measure(i, mode, stockings, hands)
        rows.append(row)
        if pose["full"]:
            print(row, flush=True)
finally:
    report = {"sha256": frames["sha256"], "triangles": [len(f) for f in faces], "rays_per_pose": len(ring), "rows": rows}
    pending.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")

assert len(rows) == len({(r["clip"], r["frame"]) for r in rows}) == (7 if quick else 219), pending
for mode in ("glb", "adjusted"):
    print(folder.name, mode, "poses", len(rows), "distancias mínimas y cruces máximos")
    values = [r[mode] for r in rows]
    for k in values[0]:
        if k.endswith(("_pairs", "_mm")):
            print(k, (max if k.endswith("_pairs") else min)(r[k] for r in values))
    if not quick:
        for row, r in zip(rows, values):
            detail = (pending, row["clip"], row["frame"], mode, r)
            assert r["lining_points"] == 2376 and r["cord_points"] > 4800 and r["cord_min_mm"] > .2, detail
            assert r["signed_radial_min_mm"] > .2 and r["min_mm"] > .2 and r["under_0_2mm"] == 0, detail
            assert not any(r[k] for k in r if k.endswith("_pairs")), detail
pending.replace(folder / f"{stem}.json")
