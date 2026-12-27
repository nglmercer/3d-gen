"""Auditoría bilateral de Camelia animada. Python 3 y NumPy, sin Blender.

Leer un GLB con el patrón de Camelia y las pistas de Ara. Para comprobar la
elevación simultánea elegir el GLB de ensayo con Cheer y usar --validar.
No se escribe ni modifica el modelo.
"""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

from manga import ELBOW, MODEL, PUFF, RING, Uniform, area, band, check, edges, rings


def pose(model, ids):
    """Preparar LBS de los puntos necesarios, sin duplicar los de costura."""
    src = np.column_stack((model.xyz[ids], np.ones(len(ids))))
    joints, weights = model.joints[ids], model.weights[ids]
    return lambda m: sum(np.einsum('ijk,ik->ij', m[joints[:, k], :3], src) * weights[:, k, None]
                         for k in range(4))


def distances(points, triangles, direction, levels):
    """Profundidad de la prenda o de la piel en una columna de rayos paralelos.

    Cámara ortográfica en el plano vertical de cada dirección. La primera
    coordenada es el desplazamiento horizontal respecto de la columna, la
    segunda es la altura en el plano de origen de los rayos y la tercera,
    la profundidad horizontal hacia la cámara. Sólo los triángulos que cruzan
    la columna requieren coordenadas baricéntricas.
    """
    dx, slope, dz = direction
    x, y, z = points.T
    depth = dx*x + dz*z
    screen = dz*x - dx*z
    a, b, c = triangles.T
    left = screen < 0
    crosses = (left[a] != left[b]) | (left[b] != left[c])
    a, b, c = (k[crosses] for k in (a, b, c))
    h = y - slope*depth
    u, v = screen[b] - screen[a], screen[c] - screen[a]
    p, q = h[b] - h[a], h[c] - h[a]
    den = u*q - v*p
    den[np.abs(den) < 1e-12] = np.inf
    t = levels[:, None] - h[a]
    r = (-screen[a]*q - v*t) / den
    s = (u*t + screen[a]*p) / den
    hit = (r >= -1e-8) & (s >= -1e-8) & (r+s <= 1+1e-8) & np.isfinite(den)
    d = depth[a] + r*(depth[b]-depth[a]) + s*(depth[c]-depth[a])
    return np.max(d, axis=1, where=hit, initial=0.)


def coverage(model, dress, skin, side):
    """Medir cobertura sobre una línea vertical interior, desde el lado de la sisa."""
    chest = model.names.index("Spine2")
    arm = model.names.index(side + "Arm")
    x, y, z = np.linalg.inv(model.base[arm])[:3, 3]
    sign, width = np.sign(x), abs(x)
    def column(start, levels, angles, tilts):
        rays = [(sign*np.cos(a), np.tan(e), np.sin(a))
                for a in np.deg2rad(angles) for e in np.deg2rad(tilts)]
        return np.array(start), levels, rays
    # Recorrer desde las costillas hasta la clavícula. Una segunda pasada cada
    # 1 % de la semianchura de hombros detecta cruces pequeños al elevar ambos
    # brazos. Vigilar también el cuello mirando desde atrás y abajo.
    probes = {
        "axila": column([.64*x, y, z], np.linspace(-.68, .16, 17), [-55, -30, 0, 30, 55], [-20, 0]),
        "sisa_frontal": column([.64*x, y, z], np.linspace(-.23, .02, 26), np.arange(41, 58, 2), [0]),
        "cuello": column([.18*x, y, z-.35*width], np.linspace(.20, .45, 14), [-55, -35, -20], [-25, -15]),
    }
    parts = []
    for tri in (dress, skin):
        # Incluir el antebrazo entero. En Cheer pasa por delante de la sisa.
        use = (model.xyz[tri, 0]*sign >= 0).any(axis=1)
        ids, indices = np.unique(tri[use], return_inverse=True)
        parts.append((pose(model, ids), indices.reshape(-1, 3)))

    def sample(m):
        # Deshacer el giro del pecho para seguir mirando a la misma sisa al correr.
        def local(skinning):
            return (skinning(m) - m[chest, :3, 3]) @ m[chest, :3, :3]
        layers = [(local(f), tri) for f, tri in parts]
        counts = {"sin_tela": 0, "piel_visible": 0}
        for zone, (origin, levels, rays) in probes.items():
            relative = [((pts - origin)/width, tri) for pts, tri in layers]
            missing = visible = 0
            for d in rays:
                cloth, body = [distances(pts, tri, d, levels) for pts, tri in relative]
                missing += int(np.count_nonzero(cloth == 0))
                visible += int(np.count_nonzero((body > 0) & (body >= cloth)))
            counts["sin_tela_" + zone] = missing
            counts["piel_visible_" + zone] = visible
            counts["sin_tela"] += missing
            counts["piel_visible"] += visible
        return counts
    return {k: len(rays)*len(levels) for k, (_, levels, rays) in probes.items()}, sample


def measure(model, side):
    """La misma banda de codo y el mismo galón del diagnóstico inicial, en ambos lados."""
    primitive = model.doc["meshes"][0]["primitives"]
    def part(name):
        p = next(p for p in primitive if model.doc["materials"][p["material"]]["name"] == name)
        return model.read(p["indices"]).reshape(-1, 3)
    tri = part("Dress")
    tile = model.panel[tri[:, 0]]
    sleeve, trim = (157, 37) if side == "Right" else (163, 45)
    ids, panels, order = rings(model, tri[tile == sleeve])
    strap, strip = np.unique(tri[tile == trim], return_inverse=True)
    check(len(strap) == 336, "Falta el galón " + side)
    selected = np.concatenate((ids, strap))
    src = model.xyz[selected]
    skinning = pose(model, selected)
    band_elbow, band_puff = (band(panels, order, region) for region in [ELBOW, PUFF])
    base_area, base_volume, base_puff = area(src[order[RING]]), band_elbow(src), band_puff(src)
    elbow = edges(src, panels[np.isin(panels, order[48:73]).all(axis=1)])
    strap = edges(src, strip.reshape(-1, 3) + len(ids))
    facing = tri[np.isin(tile, [0, *range(sleeve, sleeve+6), *range(trim-3, trim)])]
    count, test = coverage(model, facing, part("Skin"), side)
    arm = model.names.index(side + "Arm")
    forearm = model.names.index(side + "ForeArm")
    hand = model.names.index(side + "Hand")
    heads = np.linalg.inv(model.base)

    def sample(m):
        xyz = skinning(m)
        def stretch(data, percentile):
            a, b, lengths = data
            return float(np.percentile(np.linalg.norm(xyz[a]-xyz[b], axis=1)/lengths, percentile))

        def lift(joint):
            return ((m[joint] @ heads[joint])[1, 3] - (m[arm] @ heads[arm])[1, 3]) * 1000

        return dict(area=area(xyz[order[RING]])/base_area, volumen=band_elbow(xyz)/base_volume,
                    abullonado=band_puff(xyz)/base_puff, codo_p05=stretch(elbow, 5),
                    codo_p95=stretch(elbow, 95), galon_p95=stretch(strap, 95),
                    elevacion_mm=lift(hand), elevacion_codo_mm=lift(forearm), **test(m))
    return count, sample


def confirm_delivery(model, path):
    """Ara añade Cheer al final del GLB, sin reordenar el contenido de la entrega."""
    raw = path.read_bytes()
    delivery = Uniform(raw)
    shared = ["Idle", "Walk", "Run", "Wave", "Reference"]
    check([a["name"] for a in delivery.doc["animations"]] == shared, "Clips de entrega inesperados")
    check([a["name"] for a in model.doc["animations"]] == shared + ["Cheer"], "Se esperaba el ensayo con Cheer")
    # Comparar también las mallas, los materiales y el esqueleto. Las únicas
    # listas que se alargan son las de animaciones y sus datos asociados.
    doc = model.doc.copy()
    for key in ("animations", "accessors", "bufferViews"):
        doc[key] = doc[key][:len(delivery.doc[key])]
    for source in (delivery, model):
        check(source.doc["buffers"] == [{"byteLength": len(source.data)}], "Bloque binario inesperado")
    doc["buffers"] = delivery.doc["buffers"]
    check(doc == delivery.doc, "El ensayo no conserva el JSON del GLB de entrega")
    check(model.data[:len(delivery.data)] == delivery.data, "El ensayo no conserva los datos binarios de la entrega")
    return {"archivo": path.name, "sha256": hashlib.sha256(raw).hexdigest(),
            "clips_compartidos": shared, "bytes_bin_compartidos": len(delivery.data)}


def run(path, quick, delivery=None):
    raw = path.read_bytes()
    model = Uniform(raw)
    original = confirm_delivery(model, delivery) if delivery is not None else None
    measures = {side: measure(model, side) for side in ("Right", "Left")}
    zones = measures["Right"][0]
    heads = np.linalg.inv(model.base)
    shoulders = [heads[model.names.index(side + "Arm"), :3, 3] for side in measures]
    report = {"archivo": path.name, "sha256": hashlib.sha256(raw).hexdigest(),
              "huesos": len(model.bones), "morfos": model.targets,
              "distancia_hombros_mm": round(float(np.linalg.norm(shoulders[0]-shoulders[1]))*1000, 3),
              "rayos_por_lado_y_clave": sum(zones.values()), "rayos_por_zona": zones, "animaciones": {}}
    if original is not None:
        report["entrega"] = original
    for clip in model.doc["animations"]:
        name = clip["name"]
        if name not in ("Idle", "Walk", "Run", "Wave", "Cheer", "Reference"):
            continue
        times = []
        rows = {side: [] for side in measures}
        for t, matrices in model.matrices(name):
            if quick and not any(abs(t - time) < 1e-4 for time in (0., .166667, .6)):
                continue
            times.append(t)
            for side, (_, sample) in measures.items():
                row = sample(matrices)
                rows[side].append(row)
                if name == "Wave" and side == "Right" and abs(t-.6) < 1e-5:
                    report["wave_060"] = {key: round(float(value), 6) for key, value in row.items()}

        entry = {"claves": len(times)}
        for side, samples in rows.items():
            entry[side] = {}
            for key in samples[0]:
                data = np.array([r[key] for r in samples])
                if key.startswith(("sin_tela", "piel_visible")):
                    value = int(data.sum())
                else:
                    value = [round(float(f(data)), 6) for f in (np.min, np.max)]
                entry[side][key] = value
            failures = [round(t, 6) for t, r in zip(times, samples) if r["sin_tela"] or r["piel_visible"]]
            if failures:
                entry[side]["incidencias_s"] = failures
        if name == "Cheer":
            # El mínimo de ambos lados en la misma clave obliga a que suban a la vez.
            def both(key, frame):
                return round(float(min(samples[frame][key] for samples in rows.values())), 3)
            peak = max(range(len(times)), key=lambda i: both("elevacion_mm", i))
            entry["elevacion_conjunta_mm"] = both("elevacion_mm", peak)
            entry["codos_en_maximo_mm"] = both("elevacion_codo_mm", peak)
            entry["maximo_s"] = round(times[peak], 6)
        report["animaciones"][name] = entry
    report["rayos_totales"] = 2 * sum(zones.values()) * sum(c["claves"] for c in report["animaciones"].values())
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("modelo", nargs="?", default=MODEL, type=Path)
    parser.add_argument("--entrega", type=Path, help="Verificar que el ensayo con Cheer conserva el GLB indicado")
    parser.add_argument("--rapido", action="store_true", help="Sondeo de tres instantes por acción")
    parser.add_argument("--validar", action="store_true", help="Exigir seis clips y umbrales de calidad")
    args = parser.parse_args()
    result = run(args.modelo, args.rapido, args.entrega)
    print(json.dumps(result, indent=2, allow_nan=False))
    if args.validar:
        check(not args.rapido, "Validar requiere todas las claves")
        check(result["morfos"] == 34, "Ha cambiado el juego de expresiones")
        for name in ("Idle", "Walk", "Run", "Wave", "Cheer", "Reference"):
            check(name in result["animaciones"], "Falta la animación " + name)
            for side in ("Right", "Left"):
                row = result["animaciones"][name][side]
                check(row["sin_tela"] == row["piel_visible"] == 0, "Exposición de piel o abertura en " + name + " " + side)
                check(row["galon_p95"][1] < 1.15, "Estiramiento del galón en " + name + " " + side)
                check(row["volumen"][0] > .85 and row["area"][0] > .95, "Volumen insuficiente en " + name + " " + side)
                check(row["codo_p05"][0] > .50 and row["codo_p95"][1] < 1.35, "Pliegue excesivo en " + name + " " + side)
        check(result["animaciones"]["Cheer"]["elevacion_conjunta_mm"] > 100, "Las manos no subieron a la vez")
        check(result["animaciones"]["Cheer"]["codos_en_maximo_mm"] > 0, "Los codos no superaron los hombros")
        wave = result["wave_060"]
        check(wave["area"] > .95 and wave["volumen"] > .86, "Pérdida de volumen en el saludo")
        check(.96 < wave["abullonado"] < 1.04 and wave["codo_p95"] < 1.35, "Deformación del codo")
