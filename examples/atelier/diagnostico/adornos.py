"""Galón y tachuela de cada hombro sobre el raso de Camelia, en el GLB deformado.

Desde examples/atelier, con NumPy y los módulos de diagnostico/
  python3 -B diagnostico/adornos.py nuevo.glb --base modelo/Atelier.glb --salida adornos.json
  blender -b --factory-startup --python-exit-code 1 -P diagnostico/adornos.py -- nuevo.glb --todo

Las medidas 3D incluyen el dorso de la tachuela. Las vistas muestran qué parte
de la silueta de cada adorno queda expuesta en el conjunto raso, galón y tachuela
de su hombro. Un cruce en la costura, por sí solo, no determina un defecto.
"""
import argparse
import hashlib
import json
from pathlib import Path
import sys

import numpy as np

HERE = Path(__file__).resolve().parent
DIAG = HERE if (HERE / "patron.py").is_file() else HERE.parents[2] / "examples/atelier/diagnostico"
sys.path.insert(0, str(DIAG))
from cordon import candidates, crossings, normal, spread
from faldones import hierarchy
from patron import Model, check, mm


SHOULDERS = ((34, 37, 38), (42, 45, 46))  # raso, galón, tachuela
PEAKS = {"Reference": [0], "Wave": [9, 14, 18, 22, 28, 32, 37, 41], "Run": [0, 12, 21]}
VIEWS = (0, 37, 90, 180)
PIXEL = 0.5  # mm
TOUCH = 0.1  # mm
# Centroides de los cuatro subtriángulos iguales al unir puntos medios.
SAMPLES = np.array([[4, 1, 1], [1, 4, 1], [1, 1, 4], [2, 2, 2]]) / 6


def assembly(model):
    prim, attrs, ids, faces = model.part("Dress")
    tiles = (np.floor(16 * attrs["TEXCOORD_0"]) @ [1, 16]).astype(int)
    labels = tiles[faces[:, 0]]
    wanted = np.isin(labels, SHOULDERS)
    check((tiles[faces[wanted]] == labels[wanted, None]).all(), "Una cara cruza celdas del atlas")
    used, inverse = np.unique(faces[wanted], return_inverse=True)
    piece = (prim, {k: a[used] for k, a in attrs.items()}, ids[used], inverse.reshape(-1, 3))
    panels = {p: piece[3][labels[wanted] == p] for shoulder in SHOULDERS for p in shoulder}
    check(all(len(f) for f in panels.values()), "Faltan piezas de la hombrera en Dress")
    # En enlace, la proyección horizontal neta del raso mira hacia arriba.
    # Fijar su orientación una vez para que acompañe al brazo al levantarlo.
    orientation = {}
    for satin, _, _ in SHOULDERS:
        tri = piece[1]["POSITION"][panels[satin]]
        orientation[satin] = np.sign(normal(tri)[:, 1].sum())
        check(orientation[satin] != 0, "El raso carece de orientación en enlace")
    return piece, panels, orientation


def dot(a, b):
    return np.einsum("ij,ij->i", a, b)


def nearest(points, xyz, faces, orientation):
    """Distancia al raso, positiva al exterior. Separar bordes libres y signos ambiguos."""
    # La esquina más lejana de cualquier caja ocupada da una cota superior
    # de la distancia mínima. Descartar solo cajas enteramente más lejanas.
    i = np.arange(len(points))
    j = np.zeros_like(i)
    for low, high in reversed(hierarchy(xyz, faces)[:-1]):
        i, j = np.repeat(i, 2), np.repeat(j * 2, 2)
        j[1::2] += 1
        lo, hi = low[j] - points[i], high[j] - points[i]
        near = np.maximum(0, np.maximum(lo, -hi))
        far = np.maximum(-lo, hi)
        limit = np.full(len(points), np.inf)
        valid = np.isfinite(lo[:, 0])
        np.minimum.at(limit, i[valid], dot(far[valid], far[valid]))
        use = valid & (dot(near, near) <= limit[i])
        i, j = i[use], j[use]

    # Proyección sobre la cara o sobre cada uno de los tres segmentos finitos.
    a, b, c = xyz[faces[j]].transpose(1, 0, 2)
    ab, ac, ap = b - a, c - a, points[i] - a
    n = np.cross(ab, ac)
    n2 = dot(n, n)
    check((n2 > 0).all(), "Triángulo de raso degenerado")
    s, t = dot(n, np.cross(ap, ac)), dot(n, np.cross(ab, ap))
    interior = (s >= 0) & (t >= 0) & (s + t <= n2)
    side = orientation * dot(ap, n) / np.sqrt(n2)
    d2 = np.where(interior, side**2, np.inf)
    for start, edge in ((a, ab), (a, ac), (b, c - b)):
        d = points[i] - start
        residual = d - np.clip(dot(d, edge) / dot(edge, edge), 0, 1)[:, None] * edge
        d2 = np.minimum(d2, dot(residual, residual))

    best = np.full(len(points), np.inf)
    np.minimum.at(best, i, d2)
    check(np.isfinite(best).all(), "Muestra sin cara de raso")
    hit = d2 <= best[i] + 1e-9
    # En una arista compartida, exigir acuerdo de las caras más próximas.
    # Una proyección exterior a una sola cara puede rebasar el borde libre.
    count = np.bincount(i[hit], minlength=len(points))
    inside = np.bincount(i[hit & interior], minlength=len(points))
    positive = np.bincount(i[hit & (side > 0)], minlength=len(points))
    unclear = ((inside == 0) & (count == 1)) | ((positive > 0) & (positive < count))
    gap = np.where(positive > 0, 1, -1) * np.sqrt(best)
    gap[unclear & (best > TOUCH**2)] = np.nan
    return gap


def surface(tri, gap):
    weights = np.repeat(np.linalg.norm(normal(tri), axis=1) / 8, 4)
    total = weights.sum()
    check(total > 0, "Adorno sin superficie")
    buried = weights[gap < -TOUCH].sum()
    return {"area_mm2": mm(total), "exterior_mm2": mm(weights[gap > TOUCH].sum()),
            "contacto_mm2": mm(weights[np.abs(gap) <= TOUCH].sum()),
            "incierta_mm2": mm(weights[np.isnan(gap)].sum()), "soterrada_mm2": mm(buried),
            "soterrada_pct": mm(100 * buried / total),
            "profundidad_max_mm": mm(-np.min(gap[gap < -TOUCH], initial=0))}


def depth(tri, size):
    """Profundidad máxima por píxel ortográfico. Conservar las dos caras de Dress."""
    lo = np.maximum(0, np.ceil(tri[:, :, :2].min(1)).astype(int))
    hi = np.minimum(size - 1, np.floor(tri[:, :, :2].max(1)).astype(int))
    span = np.maximum(0, hi - lo + 1)
    i, pixel = spread(0, span.prod(1))
    y, x = np.divmod(pixel, span[i, 0])
    x, y = x + lo[i, 0], y + lo[i, 1]
    a, b, c = tri.transpose(1, 0, 2)
    u, v = b - a, c - a
    det = u[:, 0] * v[:, 1] - u[:, 1] * v[:, 0]
    valid = abs(det) > 1e-10
    det[~valid] = 1
    dx, dy = x - a[i, 0], y - a[i, 1]
    s = (dx * v[i, 1] - dy * v[i, 0]) / det[i]
    t = (dy * u[i, 0] - dx * u[i, 1]) / det[i]
    hit = valid[i] & (s >= -1e-8) & (t >= -1e-8) & (s + t <= 1 + 1e-8)
    k = i[hit]
    z = a[k, 2] + s[hit] * u[k, 2] + t[hit] * v[k, 2]
    result = np.full(size.prod(), -np.inf)
    np.maximum.at(result, (x + y * size[0])[hit], z)
    return result


def visibility(own, cloth, other):
    use = np.isfinite(own)
    front = np.maximum(cloth[use], other[use])
    delta = own[use] - front
    hidden = delta < -TOUCH
    satin = hidden & (cloth[use] >= other[use])
    def area(mask):
        return mm(np.count_nonzero(mask) * PIXEL**2)
    return {"silueta_mm2": area(use), "visible_mm2": area(delta > TOUCH),
            "coincidente_mm2": area(abs(delta) <= TOUCH), "tapada_raso_mm2": area(satin),
            "tapada_otro_adorno_mm2": area(hidden & ~satin)}


def shoulder(xyz, panels, group, orientation):
    satin, trim, stud = group
    cloth, ribbon, button = (xyz[panels[k]] for k in group)
    both = np.concatenate((ribbon, button))
    i, j = candidates(cloth, both)
    hits = j[crossings(cloth[i], both[j])]
    points = (SAMPLES @ both).reshape(-1, 3)
    gap = nearest(points, xyz, panels[satin], orientation)
    split = len(ribbon) * len(SAMPLES)
    result = {trim: surface(ribbon, gap[:split]), stud: surface(button, gap[split:])}
    for k, count in ((trim, np.sum(hits < len(ribbon))), (stud, np.sum(hits >= len(ribbon)))):
        result[k].update(raso=satin, pares_cruzados=int(count), vistas={})

    for view in VIEWS:
        angle = np.deg2rad(view if satin == 42 else -view)
        c, s = np.cos(angle), np.sin(angle)
        screen = xyz @ np.array([[c / PIXEL, 0, s], [0, 1 / PIXEL, 0], [-s / PIXEL, 0, c]])
        xy = screen[np.concatenate((panels[trim], panels[stud])).ravel(), :2]
        origin = np.floor(xy.min(0))
        size = (np.ceil(xy.max(0)) - origin + 1).astype(int)
        screen[:, :2] -= origin
        fabric, braid, tack = (depth(screen[panels[k]], size) for k in group)
        result[trim]["vistas"][view] = visibility(braid, fabric, tack)
        result[stud]["vistas"][view] = visibility(tack, fabric, braid)
    return result


def run(path, clips):
    model = Model(path)
    piece, panels, normals = assembly(model)
    rows = []
    for clip, frames in clips.items():
        for frame in frames:
            xyz = model.deform(piece, model.pose(True, clip, frame))
            parts = {}
            for group in SHOULDERS:
                parts.update(shoulder(xyz, panels, group, normals[group[0]]))
            rows.append({"clip": clip, "cuadro": frame, "piezas": parts})
    return {"archivo": path.name, "sha256": hashlib.sha256(model.raw).hexdigest(),
            "triangulos": {k: len(f) for k, f in panels.items()}, "poses": rows}


def compare(current, base):
    for row, previous in zip(current["poses"], base["poses"]):
        for panel, part in row["piezas"].items():
            old = previous["piezas"][panel]
            part["cambio"] = {
                "area_mm2": mm(part["area_mm2"] - old["area_mm2"]),
                "soterrada_mm2": mm(part["soterrada_mm2"] - old["soterrada_mm2"]),
                "soterrada_pp": mm(part["soterrada_pct"] - old["soterrada_pct"]),
                "visible_mm2": {v: mm(part["vistas"][v]["visible_mm2"] - old["vistas"][v]["visible_mm2"])
                                for v in VIEWS}}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("modelo", type=Path)
    parser.add_argument("--base", type=Path, help="GLB anterior del mismo cuerpo")
    parser.add_argument("--todo", action="store_true", help="Reference y todas las claves de Wave y Run")
    parser.add_argument("--salida", type=Path, help="Escribir el informe detallado en .json")
    parser.add_argument("--json", action="store_true", help="Imprimir el informe en lugar de la tabla")
    args = parser.parse_args(sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else None)
    if args.salida and args.salida.suffix.lower() != ".json":
        parser.error("--salida requiere un archivo .json")
    clips = {"Reference": [0], "Wave": range(49), "Run": range(23)} if args.todo else PEAKS
    report = {
        "metodo": {"pixel_mm": PIXEL, "tolerancia_mm": TOUCH, "muestras_por_triangulo": len(SAMPLES),
                   "paneles_raso_galon_tachuela": {"derecho": SHOULDERS[0], "izquierdo": SHOULDERS[1]},
                   "superficie": "Distancia local al raso en 3D, incluido el dorso de la tachuela.",
                   "vistas": "Áreas proyectadas en mm². Grados desde el frente hacia el hombro de cada lado. "
                             "Sólo se incluyen el raso, el galón y la tachuela del mismo hombro.",
                   "cruces": "Pares con cruce interior estricto, sin tangencias ni caras coplanarias.",
                   "cambio": "Actual menos base en la misma pose. pp indica puntos porcentuales."},
        "actual": run(args.modelo, clips)}
    if args.base:
        report["base"] = run(args.base, clips)
        compare(report["actual"], report["base"])
    data = json.dumps(report, indent=2, ensure_ascii=False, allow_nan=False)
    if args.salida:
        args.salida.write_text(data + "\n", encoding="utf-8")
    if args.json:
        print(data)
        return
    print("Pose          Pieza Cruces  Área mm²  Bajo raso %    Visible mm² a 0°, 37°, 90°, 180°"
          + ("   Δ bajo pp   Δ frente mm²" if args.base else ""))
    for row in report["actual"]["poses"]:
        label = f'{row["clip"]}@{row["cuadro"]}'
        for panel, p in row["piezas"].items():
            visible = "".join(f'{p["vistas"][v]["visible_mm2"]:9.1f}' for v in VIEWS)
            change = p.get("cambio")
            delta = f'{change["soterrada_pp"]:+11.2f}{change["visible_mm2"][0]:+14.1f}' if change else ""
            print(f'{label:13s}{panel:5d}{p["pares_cruzados"]:7d}{p["area_mm2"]:10.1f}'
                  f'{p["soterrada_pct"]:13.2f}   {visible}{delta}')


if __name__ == "__main__":
    main()
