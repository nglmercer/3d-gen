"""Cruces del bajo de Camelia con faldones, mangas y guantes en el GLB animado.

Desde examples/atelier con NumPy, con las mismas dependencias que cordon.py.
  python3 -B diagnostico/faldones.py modelo/Atelier.glb
  python3 -B diagnostico/faldones.py modelo/Lirio.glb --todo --validar --json

La prueba breve muestrea las seis poses que cubren vuelo, saludo y reposo.
--todo evalúa Reference y las 203 claves animadas originales, sin corrección
de visor. No comprueba interpolaciones, tangencias ni contactos coplanarios.
La costura de 116 se mide en los 25 vértices de su borde superior, buscando
el punto más cercano en cualquier cara del faldón 111. El límite de 2 mm
es una tolerancia de ajuste del patrón y no una simulación del grosor.
"""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path

import numpy as np

from axilas import pose
from cordon import EPS, crossings
from manga import Uniform, check


SHELL = (82, 105, *range(116, 133))
TAILS = tuple(range(106, 116))
SLEEVES = tuple(range(157, 169))
TESTS = {"Reference": [0], "Run": [12, 21], "Walk": [9], "Wave": [0], "Idle": [29]}
# 418 columnas de cuadriláteros. Las dos primeras filas entran bajo el cinturón.
# Solo se trata aparte la unión de 106–115 con 82, nunca un roce de los brazos.
WAIST = 2 * 2 * 418
SEAM_MM = 2.0


def seam_distance(points, triangles):
    """Distancia euclídea de cada punto a la superficie triangular, en mm."""
    def dot(a, b):
        return np.einsum("...i,...i->...", a, b)

    # La distancia a un vértice conocido acota la búsqueda. Las cajas más
    # lejanas no pueden contener la cara más próxima al punto.
    delta = points[:, None] - triangles[None, :, 0]
    upper = dot(delta, delta).min(axis=1)
    lo, hi = triangles.min(axis=1), triangles.max(axis=1)
    delta = np.maximum(0, np.maximum(lo - points[:, None], points[:, None] - hi))
    i, j = np.nonzero(dot(delta, delta) <= upper[:, None])
    p = points[i]
    a, b, c = triangles[j].transpose(1, 0, 2)
    ab, ac, ap = b-a, c-a, p-a
    normal = np.cross(ab, ac)
    norm2 = dot(normal, normal)
    check(np.all(norm2 > 0), "Cara degenerada en la costura del faldón")
    # Proyección interior sobre el plano o punto más cercano de una arista.
    s = dot(normal, np.cross(ap, ac))
    t = dot(normal, np.cross(ab, ap))
    inside = (s >= 0) & (t >= 0) & (s+t <= norm2)
    best = np.where(inside, dot(ap, normal)**2 / norm2, np.inf)
    for start, edge in ((a, ab), (a, ac), (b, c-b)):
        d = p-start
        u = np.clip(dot(d, edge) / dot(edge, edge), 0, 1)
        residual = d - u[:, None]*edge
        best = np.minimum(best, dot(residual, residual))
    distances = np.full(len(points), np.inf)
    np.minimum.at(distances, i, best)
    check(np.isfinite(distances).all(), "Distancia de costura no finita")
    return np.sqrt(distances)


def hierarchy(xyz, faces):
    """Cajas anidadas en orden de las caras del patrón, de hojas a raíz."""
    a, b, c = xyz[faces.T]
    n = 1 << (len(faces) - 1).bit_length()
    lo = np.full((n, 3), np.inf)
    hi = np.full((n, 3), -np.inf)
    lo[:len(faces)] = np.minimum(np.minimum(a, b), c)
    hi[:len(faces)] = np.maximum(np.maximum(a, b), c)
    levels = []
    while len(lo) > 1:
        levels.append((lo, hi))
        lo = np.minimum(lo[::2], lo[1::2])
        hi = np.maximum(hi[::2], hi[1::2])
    levels.append((lo, hi))
    return levels


def nearby(first, second):
    """Descender en ambas jerarquías descartando ramas disjuntas."""
    i = j = np.zeros(1, dtype=np.int32)
    for step in range(max(len(first), len(second))-1, -1, -1):
        if step+1 < len(first):
            i = np.repeat(2*i, 2)
            i[1::2] += 1
            j = np.repeat(j, 2)
        if step+1 < len(second):
            j = np.repeat(2*j, 2)
            j[1::2] += 1
            i = np.repeat(i, 2)
        low, high = first[min(step, len(first)-1)]
        bottom, top = second[min(step, len(second)-1)]
        keep = np.ones(len(i), bool)
        for d in (0, 1, 2):
            keep &= (low[i, d] <= top[j, d]) & (high[i, d] >= bottom[j, d])
        i, j = i[keep], j[keep]
        if not len(i):
            break
    return i, j


def scene(model):
    primitives = model.doc["meshes"][0]["primitives"]
    mats = model.doc["materials"]
    def material(p):
        return mats[p["material"]]["name"]
    dress = next(p for p in primitives if material(p) == "Dress")
    shared = dress["attributes"]
    faces = model.read(dress["indices"]).reshape(-1, 3)
    labels = model.panel[faces[:, 0]]
    groups = {k: faces[labels == k] for k in SHELL + TAILS + SLEEVES}
    check(all(len(f) for f in groups.values()), "Faltan paneles de Camelia")
    check(len(groups[82]) == 2 * 418 * 61, "Ha cambiado la cuadrícula del panel 82")

    # La manga es parte de Dress. Los guantes son una primitiva independiente
    # y deben usar las mismas matrices y los mismos índices globales.
    gloves = [p for p in primitives if material(p) == "Gloves"]
    check(len(gloves) == 1, "Se esperaba un par de guantes")
    glove = gloves[0]
    check(all(glove["attributes"][k] == shared[k] for k in ("POSITION", "JOINTS_0", "WEIGHTS_0"))
          and glove.get("mode", 4) == 4, "Los guantes no comparten el rig del vestido")
    groups["guantes"] = model.read(glove["indices"]).reshape(-1, 3)
    check(len(groups["guantes"]) > 0, "Guantes sin caras")
    for target in glove.get("targets", []):
        if "POSITION" in target:
            spec = model.doc["accessors"][target["POSITION"]]
            check("bufferView" not in spec and "sparse" in spec, "Morph de guante no disperso")
            sparse = spec["sparse"]
            moved = model.array(sparse["indices"], sparse["count"], 1).ravel()
            check(not np.isin(moved, groups["guantes"]).any(), "Hay que evaluar el morph del guante")

    parts = (SHELL, TAILS, (*SLEEVES, "guantes"))
    ids = np.unique(np.vstack(list(groups.values())))
    reduced = np.empty(len(model.xyz), dtype=int)
    reduced[ids] = np.arange(len(ids))
    # La primera banda tiene 24 cuadriláteros. Solo su borde superior
    # queda fuera de las bandas siguientes, incluso al renumerar vértices.
    top = np.setdiff1d(groups[116][:48], groups[116][48:])
    check(len(top) == 25 and model.xyz[top, 1].min() > model.xyz[groups[116][48:], 1].max(),
          "Cambió el borde superior del paño 116")
    edge, flap = reduced[top], reduced[groups[111]]
    meshes = [reduced[np.vstack([groups[k] for k in part])] for part in parts]
    names = [np.repeat([str(k) for k in part], [len(groups[k]) for k in part]) for part in parts]
    deform = pose(model, ids)

    def sample(matrices, with_gap=False):
        xyz = deform(matrices) * 1000
        bounds = [hierarchy(xyz, faces) for faces in meshes]
        hits, seams = Counter(), Counter()
        for a, b in ((0, 1), (0, 2), (1, 2)):
            i, j = nearby(bounds[a], bounds[b])
            valid = crossings(xyz[meshes[a][i]], xyz[meshes[b][j]])
            for u, v in zip(i[valid], j[valid]):
                key = f"{names[a][u]}-{names[b][v]}"
                # SHELL comienza por 82, en orden de filas. Exponer el número
                # de contactos en la costura por separado en cada fotograma.
                counts = seams if a == 0 and b == 1 and u < WAIST else hits
                counts[key] += 1
        if with_gap:
            gap = seam_distance(xyz[edge], xyz[flap])
            return dict(hits), dict(seams), [float(gap.min()), float(gap.max())]
        return dict(hits), dict(seams)
    return sample


def run(path, all_frames):
    raw = path.read_bytes()
    model = Uniform(raw)
    sample = scene(model)
    rows = []
    for clip, quick in TESTS.items():
        for t, matrices in model.matrices(clip):
            frame = round(30*t, 2)
            if clip == "Reference" and frame > 0:
                break
            if all_frames or frame in quick:
                hits, seams, gap = sample(matrices, with_gap=True)
                rows.append({"clip": clip, "cuadro": frame, "pares": hits, "sujecion": seams,
                             "costura_111_116_mm": gap})
    check(len(rows) == (204 if all_frames else 6), "Número de muestras inesperado")
    maxima = Counter()
    for row in rows:
        maxima |= Counter(row["pares"])
    gap = [min(row["costura_111_116_mm"][0] for row in rows),
           max(row["costura_111_116_mm"][1] for row in rows)]
    return {"archivo": path.name, "sha256": hashlib.sha256(raw).hexdigest(),
            "costura_111_116_mm": gap, "limite_costura_mm": SEAM_MM,
            "muestras": len(rows), "maximos": dict(maxima), "poses": rows}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("modelo", type=Path)
    parser.add_argument("--todo", action="store_true", help="203 claves animadas y Reference")
    parser.add_argument("--validar", action="store_true",
                        help="Exigir cero cruces libres y separación positiva de hasta 2 mm en la costura")
    parser.add_argument("--json", action="store_true", help="Informe JSON por salida estándar")
    args = parser.parse_args()
    report = run(args.modelo, args.todo)
    if args.json:
        print(json.dumps(report, indent=2, ensure_ascii=False))
    else:
        print(report["archivo"], report["sha256"])
        for row in report["poses"]:
            if row["pares"] or not args.todo:
                print(row["clip"], row["cuadro"], row["pares"] or "sin cruces libres",
                      "sujeción", sum(row["sujecion"].values()))
        print(report["muestras"], "poses. Máximos fuera de la sujeción", report["maximos"])
        print("Distancia 111–116 en mm", np.round(report["costura_111_116_mm"], 4))
    if args.validar:
        near, far = report["costura_111_116_mm"]
        if not EPS < near <= far <= SEAM_MM:
            raise SystemExit(f"Costura 111–116 fuera de tolerancia ({near:.4f} a {far:.4f} mm)")
        if report["maximos"]:
            raise SystemExit(1)


if __name__ == "__main__":
    main()
