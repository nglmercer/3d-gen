"""Cruces interiores de la lazada, los faldones y los bordados contra la falda de Camelia.

Desde examples/atelier con Python 3 y NumPy. No escribe modelos.
  python3 -B diagnostico/cordon.py modelo/Atelier.glb
  python3 -B diagnostico/cordon.py variante.glb --base modelo/Atelier.glb --todo --json > cordon.json
La prueba rápida incluye Reference, Run 12 y 21 y Walk 9. --todo recorre además 203 claves
de movimiento, incluida la clave fraccionaria del cierre de Walk. Se evalúa el GLB sin
corrección de visor. Las tangencias y el contacto coplanario no cuentan como cruces.
Con --auto --validar se exige también que ni el paño ni el forro se atraviesen
a sí mismos o entre sí. Se incluyen las caras que comparten un vértice.
"""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

from axilas import pose
from manga import Uniform, check


SHELL = (82, 105)
# 145 está cosido al cinturón y atraviesa el paño también en la pose de enlace.
# Informar aparte sobre ese anclaje y los faldones y medir las partes libres sin excepciones.
EMBROIDERY = tuple(range(116, 133))
CORD = tuple(range(146, 156))
GRID = {82: (418, 56), 105: (198, 7)}  # columnas y principio de la vuelta
ORNAMENTS = (*range(106, 116), *EMBROIDERY, 145, *CORD)
EPS = 1e-6  # milímetros
CELL = 8.0   # milímetros


def boxes(tri):
    return tri.min(axis=1), tri.max(axis=1)


def spread(start, lengths):
    """Expandir intervalos [start, start+lengths) sin bucles por elemento."""
    ends = lengths.cumsum()
    owner = np.repeat(np.arange(len(lengths)), lengths)
    index = np.arange(ends[-1]) + (start + lengths - ends)[owner]
    return owner, index


def bins(low, high):
    """Enumerar todas las celdas que ocupa cada caja, también en los bordes."""
    width = high - low + 1
    nx, ny, nz = width.T
    owner, j = spread(0, nx * ny * nz)
    y, x = np.divmod(j, nx[owner])
    z, y = np.divmod(y, ny[owner])
    a, b, c = low[owner].T
    # Coordenadas de la cuadrícula, con signo. Rango máximo verificado en candidates.
    return owner, (a+x) + 4096*((b+y) + 4096*(c+z))


def candidates(a, b):
    """Intersecciones de cajas. Retener cada par sólo en la primera celda común."""
    lo, hi = boxes(a)
    bl, bh = boxes(b)
    low, high = np.floor(lo/CELL).astype(np.int64), np.floor(hi/CELL).astype(np.int64)
    bot, top = np.floor(bl/CELL).astype(np.int64), np.floor(bh/CELL).astype(np.int64)
    check(all(np.max(np.abs(q)) < 2048 for q in (low, high, bot, top)), "Modelo fuera de escala")
    i, key = bins(low, high)
    j, other = bins(bot, top)
    order = np.argsort(key)
    sorted_keys = key[order]
    start = np.searchsorted(sorted_keys, other)
    end = np.searchsorted(sorted_keys, other, side="right")
    left, right = spread(start, end-start)
    ia, ib = i[order[right]], j[left]
    keep = np.ones(len(ia), dtype=bool)
    cell = np.zeros(len(ia), dtype=np.int64)
    for axis in (2, 1, 0):
        keep &= (lo[ia, axis] <= bh[ib, axis]) & (hi[ia, axis] >= bl[ib, axis])
        cell = 4096*cell + np.maximum(low[ia, axis], bot[ib, axis])
    keep &= cell == other[left]
    return ia[keep], ib[keep]


def normal(tri):
    return np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])


def slice_intervals(tri, distances, axis):
    """Cortar cada triángulo por el plano opuesto y proyectar en la recta común."""
    ticks = np.einsum("ijk,ik->ij", tri, axis)
    nxt = [1, 2, 0]
    other = distances[:, nxt]
    crosses = (distances > 0) != (other > 0)
    pos = np.divide(ticks*other - ticks[:, nxt]*distances, other-distances, where=crosses,
                    out=np.zeros_like(distances))
    return np.min(pos, axis=1, initial=np.inf, where=crosses), np.max(pos, axis=1, initial=-np.inf, where=crosses)


def crossings(a, b):
    """Un cruce exige puntos a los dos lados de cada plano y un segmento común interior."""
    na, nb = normal(a), normal(b)
    da = np.einsum("ijk,ik->ij", a - b[:, :1], nb)
    db = np.einsum("ijk,ik->ij", b - a[:, :1], na)
    def cuts(d, n):
        tol = EPS * np.linalg.norm(n, axis=1)
        return (d.min(1) < -tol) & (d.max(1) > tol)
    ids = np.flatnonzero(cuts(da, nb) & cuts(db, na))
    axis = np.cross(na[ids], nb[ids])
    lengths = np.linalg.norm(axis, axis=1)
    axis /= np.maximum(lengths[:, None], 1e-30)
    a0, a1 = slice_intervals(a[ids], da[ids], axis)
    b0, b1 = slice_intervals(b[ids], db[ids], axis)
    gap = np.minimum(a1, b1) - np.maximum(a0, b0)
    return ids[gap > EPS]


def self_crossings(tri):
    """Jerarquía binaria por caras contiguas de la malla, con una sola visita por par."""
    count = len(tri)
    n = 1 << (count-1).bit_length()
    low = np.full((n, 3), np.inf)
    high = np.full((n, 3), -np.inf)
    low[:count], high[:count] = boxes(tri)
    levels = []
    while len(low) > 1:
        levels.append((low, high))
        low = np.minimum(low[::2], low[1::2])
        high = np.maximum(high[::2], high[1::2])
    i = j = np.zeros(1, dtype=np.int32)
    for low, high in reversed(levels):
        x = np.repeat(i*2, 4).reshape(-1, 4)
        y = np.repeat(j*2, 4).reshape(-1, 4)
        x[:, 2:] += 1
        y[:, 1::2] += 1
        x, y = x.ravel(), y.ravel()
        keep = x <= y
        for axis in (0, 1, 2):
            keep &= (low[x, axis] <= high[y, axis]) & (low[y, axis] <= high[x, axis])
        i, j = x[keep], y[keep]
    # También se comprueban pliegues contiguos. El contacto por la arista común
    # no puede atravesar estrictamente los planos de las dos caras.
    ordered = i < j
    i, j = i[ordered], j[ordered]
    hits = []
    for start in range(0, len(i), 32768):
        window = slice(start, start + 32768)
        hits.extend((start + crossings(tri[i[window]], tri[j[window]])).tolist())
    return i[hits], j[hits]


def self_report(triangles, vertices, panel):
    """Separa pliegues locales, contacto de la vuelta y costuras compartidas."""
    return classify(*self_crossings(triangles), vertices, panel)


def classify(i, j, vertices, panel):
    width, turn = GRID[panel]
    share = (vertices[i, :, None] == vertices[j, None, :]).any(axis=(1, 2))
    isolated = int((~share).sum())
    # Las caras de los dos paneles proceden de cuadrículas de cuadriláteros.
    # Separar cara contra vuelta e indicar la distancia entre filas del propio frente.
    a, b = i // (2*width), j // (2*width)
    return {"pares": len(i), "sin_vertice_comun": isolated,
            "frente_vuelta": int(((a < turn) & (b >= turn)).sum()),
            "vuelta_vuelta": int((a >= turn).sum()),
            "frente_frente": int((b < turn).sum()),
            "frente_distante": int(((b < turn) & (b-a > 4)).sum())}


def same_except_weights(model, original):
    """Comparar los dos GLB byte a byte salvo los dos flujos de skinning."""
    source = Uniform(original)
    check(source.doc == model.doc and len(source.data) == len(model.data), "Cambió la estructura del GLB")
    check(original[:-len(source.data)] == model.data.obj[:-len(model.data)], "Cambió la cabecera del GLB")
    doc = model.doc
    attrib = doc["meshes"][0]["primitives"][0]["attributes"]
    allowed = []
    for key in ("JOINTS_0", "WEIGHTS_0"):
        accessor = doc["accessors"][attrib[key]]
        view = doc["bufferViews"][accessor["bufferView"]]
        offset = view.get("byteOffset", 0)
        check(view["byteLength"] == model.read(attrib[key]).nbytes and not accessor.get("byteOffset"),
              f"Bloque no exclusivo de {key}")
        allowed.append((offset, offset + view["byteLength"]))
    last = 0
    for start, end in sorted(allowed):
        check(model.data[last:start] == source.data[last:start], "Diferencia ajena a los pesos")
        last = end
    check(model.data[last:] == source.data[last:], "Diferencia después de los pesos")
    changed = ((source.joints != model.joints) | (source.weights != model.weights)).any(axis=1)
    return {"sha256": hashlib.sha256(original).hexdigest(), "vertices_modificados": int(changed.sum())}


def scene(model, panels, auto, locate):
    primitives = model.doc["meshes"][0]["primitives"]
    dress = next(p for p in primitives if model.doc["materials"][p["material"]]["name"] == "Dress")
    faces = model.read(dress["indices"]).reshape(-1, 3)
    tile = model.panel[faces[:, 0]]
    used = np.isin(tile, [*SHELL, *panels])
    tiles = tile[used]
    check(set(tiles) == set(SHELL + panels), "Faltan piezas del patrón")
    ids, inverse = np.unique(faces[used], return_inverse=True)
    deform = pose(model, ids)
    grid = np.isin(tiles, SHELL)
    cloth, decorations = (inverse.reshape(-1, 3)[group] for group in (grid, ~grid))
    layer, number = tiles[grid], tiles[~grid]

    if auto:
        # En una costura UV puede haber dos índices de la misma posición.
        _, welded = np.unique(model.xyz[ids], axis=0, return_inverse=True)
        common = welded.ravel()[cloth]
        # Una sola jerarquía de cajas cubre ambos paneles y los cruces mutuos.
        # Conservar la numeración local para distinguir el frente de la vuelta.
        local = np.empty(len(layer), dtype=int)
        for k in SHELL:
            local[layer == k] = np.arange((layer == k).sum())

    if locate:
        rows = np.empty(len(layer), dtype=int)
        for panel, (width, _) in GRID.items():
            rows[layer == panel] = np.arange((layer == panel).sum()) // (2*width)

    def sample(matrices):
        xyz = deform(matrices) * 1000
        a, b = xyz[cloth], xyz[decorations]
        hits, own, zones = {}, {}, {}
        if auto:
            i, j = self_crossings(a)
            for k in SHELL:
                mask = (layer[i] == k) & (layer[j] == k)
                own[str(k)] = classify(local[i[mask]], local[j[mask]], common[layer == k], k)
            mixed = layer[i] != layer[j]
            if mixed.any():
                hits["82-105"] = int(mixed.sum())
                if locate:
                    for k in SHELL:
                        idx = np.where(layer[i] == k, i, j)[mixed]
                        bands = rows[idx]
                        zones.setdefault("82-105", {})[f"filas_{k}"] = [int(bands.min()), int(bands.max())]
        lo, hi = boxes(a)
        keep = ((lo <= b.max((0, 1))) & (hi >= b.min((0, 1)))).all(axis=1)
        if not keep.any():
            return hits, own, zones
        a = a[keep]
        i, j = candidates(a, b)
        hit = crossings(a[i], b[j])
        first, second = np.flatnonzero(keep)[i[hit]], j[hit]
        pairs = np.stack((layer[first], number[second]), axis=1)
        labels, counts = np.unique(pairs, axis=0, return_counts=True)
        if locate:
            for u, v in labels:
                mask = (pairs == [u, v]).all(1)
                bands = rows[first[mask]]
                y = b[second[mask], :, 1]
                zones[f"{u}-{v}"] = {"filas_falda": [int(bands.min()), int(bands.max())],
                                     "altura_adorno_mm": [round(float(y.min()), 1), round(float(y.max()), 1)]}
        hits.update({f"{u}-{v}": int(count) for (u, v), count in zip(labels, counts)})
        return hits, own, zones
    return sample


def run(path, base, all_frames, panels, auto, locate):
    raw = path.read_bytes()
    model = Uniform(raw)
    report = {"archivo": path.name, "sha256": hashlib.sha256(raw).hexdigest(),
              "superficies": SHELL, "paneles": panels, "poses": []}
    if base:
        report["base"] = same_except_weights(model, base.read_bytes())
    sample = scene(model, panels, auto, locate)
    clips = {"Reference": [0], "Run": [12, 21], "Walk": [9], "Idle": [], "Wave": []}
    for clip, quick in clips.items():
        if not quick and not all_frames:
            continue
        for time, matrices in model.matrices(clip):
            frame = round(30*time, 2)
            if clip == "Reference" and frame > 0:
                break
            if all_frames or frame in quick:
                hits, own, zones = sample(matrices)
                report["poses"].append({"clip": clip, "cuadro": frame, "pares": hits})
                if locate:
                    report["poses"][-1]["zonas"] = zones
                if auto:
                    report["poses"][-1]["autocruces"] = own
    rows = report["poses"]
    check(len(rows) == (204 if all_frames else 4), "Número de claves inesperado")
    report["maximos"] = {f"{u}-{v}": max(row["pares"].get(f"{u}-{v}", 0) for row in rows)
                         for u in SHELL for v in panels}
    if auto:
        report["maximos"]["82-105"] = max(row["pares"].get("82-105", 0) for row in rows)
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("modelo", type=Path)
    parser.add_argument("--base", type=Path, help="Control binario salvo JOINTS_0 y WEIGHTS_0")
    parser.add_argument("--todo", action="store_true", help="203 claves animadas y Reference")
    parser.add_argument("--auto", action="store_true", help="Comprobar autocruces de 82 y 105 y cruces entre ambos")
    parser.add_argument("--solo-cordon", action="store_true", help="Sólo la lazada, salvo la cinta de anclaje 145")
    parser.add_argument("--validar", action="store_true",
                        help="Exigir cero cruces de la lazada libre (146–155), del bordado (116–132 salvo --solo-cordon) y de --auto si se activa")
    parser.add_argument("--zonas", action="store_true", help="Filas de paño y rango vertical de las caras afectadas")
    parser.add_argument("--json", action="store_true", help="Informe JSON por salida estándar")
    args = parser.parse_args()
    result = run(args.modelo, args.base, args.todo, CORD if args.solo_cordon else ORNAMENTS, args.auto, args.zonas)
    if args.json:
        print(json.dumps(result, indent=2, ensure_ascii=False))
    else:
        print(result["archivo"], result["sha256"], result.get("base", ""))
        for row in result["poses"]:
            if row["pares"] or not args.todo or args.auto:
                print(row["clip"], row["cuadro"], row["pares"] or "sin cruces")
            if args.zonas and row["zonas"]:
                print("    zonas", row["zonas"])
            if args.auto:
                print("    autocruces", row["autocruces"])
        print(len(result["poses"]), "poses, máximos", {k: v for k, v in result["maximos"].items() if v})
    if args.validar:
        if args.auto:
            for row in result["poses"]:
                for k in SHELL:
                    count = row["autocruces"][str(k)]["pares"]
                    check(count == 0, f'{row["clip"]} {row["cuadro"]}, panel {k} con {count} autocruces')
            check(result["maximos"]["82-105"] == 0, "Cruce entre la falda y el forro")
        for panel in CORD if args.solo_cordon else EMBROIDERY + CORD:
            check(panel in result["paneles"], f"Falta el panel {panel}")
            for layer in SHELL:
                pair = f"{layer}-{panel}"
                check(pair in result["maximos"], f"Falta la medida del par {pair}")
                check(result["maximos"][pair] == 0, f"Cruce entre los paneles {pair}")


if __name__ == "__main__":
    main()
