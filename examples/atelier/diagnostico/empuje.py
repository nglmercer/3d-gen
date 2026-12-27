"""Vuelve a medir los pliegues con cinco intensidades de corrección en una pose fija.

Después de check.sh, desde examples/atelier:
  python3 -B diagnostico/empuje.py
Las posiciones del GLB y del ajuste de Ara proceden de motores.mts. El ajuste del
bajo articulado interpola linealmente un cuarto de la corrección de las piernas.
Para aislar su efecto se escala ese vector, sin cambiar el esqueleto ni la malla.
Los picos de Run también traen una ejecución independiente de la corrección total.
"""
from hashlib import sha256
from pathlib import Path
import json

import numpy as np
from cordon import self_crossings


ROOT = Path(__file__).resolve().parents[1]
POSES = {("Walk", 0), ("Walk", 32.25), ("Run", 12), ("Run", 21)}


def compare(name):
    folder = ROOT / "comprobaciones"
    if name == "Lirio":
        folder /= "lirio"
    source = folder / "capas"
    frames = json.loads((source / "frames.json").read_text())
    assert frames["sha256"] == sha256((ROOT / "modelo" / (name + ".glb")).read_bytes()).hexdigest()
    faces = np.fromfile(source / "faces-0", dtype="<u4").reshape(-1, 3)
    rows = []
    for i, pose in enumerate(frames["rows"]):
        if (pose["clip"], pose["frame"]) not in POSES:
            continue

        def positions(mode):
            data = np.fromfile(source / f"{i}-{mode}-0", dtype="<f4").reshape(-1, 3)
            assert len(data) > faces.max() and np.isfinite(data).all()
            return data.astype(np.float64) * 1000

        raw = positions("glb")
        quarter = positions("adjusted") - raw
        row = {"clip": pose["clip"], "frame": pose["frame"]}
        if pose["full"]:
            error = np.linalg.norm(raw + 4 * quarter - positions("full"), axis=1).max()
            # Redondeo de los buffers float32. Detecta si cambió la mezcla CPU.
            assert error < .001, (name, pose, error)
            row["maxFullErrorMm"] = round(float(error), 7)
        row["maxOffsetMm"] = round(float(np.linalg.norm(quarter, axis=1).max()), 4)
        pairs = {}
        for step in range(5):
            shell = raw + step * quarter
            pairs[str(25 * step)] = len(self_crossings(shell[faces])[0])
        row["selfPairsByPushPercent"] = pairs
        assert pairs["0"] == pairs["25"] == 0, (name, row)
        rows.append(row)
    assert {(r["clip"], r["frame"]) for r in rows} == POSES
    return {"sha256": frames["sha256"], "rows": rows}


if __name__ == "__main__":
    result = {name: compare(name) for name in ("Atelier", "Lirio")}
    print(json.dumps(result, indent=2))
