"""Mide la manga y la cinta del hombro derecho de Camelia en Atelier.glb.

Ejecutar con Python 3 y NumPy desde el kit: python3 diagnostico/manga.py
Lee exclusivamente modelo/Atelier.glb y regenera diagnostico/manga.json.
Trabaja en las claves originales de Idle y Wave, incluido el cierre del bucle.
LBS reproduce la deformación del archivo. DQS y los dos ensayos del codo
son alternativas numéricas en memoria. No generan una malla ni una animación.
"""
import argparse
import hashlib
import json
from pathlib import Path
import struct

import numpy as np


HERE = Path(__file__).resolve().parent
MODEL = HERE.parent / "modelo" / "Atelier.glb"
# Atlas de src/patron.py. Los grupos se numeran en orden, a partir de cero.
ATLAS, SLEEVE, STRAP = 16, 157, 37
# 107 cortes de 72 puntos desde el hombro. El corte 60 corresponde a h=320.
RING = 60
ELBOW = (54, 66)
PUFF = (80, 98)
MIN_EDGE = .001  # metros


def check(condition, message):
    if not condition:
        raise ValueError(message)


class Uniform:
    """Lector del esquema que produce el exportador GLB de Ara para Camelia."""

    def __init__(self, raw):
        magic, version, size, n, tag = struct.unpack_from("<4sIII4s", raw)
        check((magic, version, size, tag) == (b"glTF", 2, len(raw), b"JSON"), "Cabecera GLB")
        self.doc = doc = json.loads(raw[20:20+n])
        length, tag = struct.unpack_from("<I4s", raw, 20+n)
        self.data = memoryview(raw)[28+n:]
        check(tag == b"BIN\0" and length == len(self.data), "Bloque binario")
        check(len(doc["skins"]) == len(doc["meshes"]) == 1, "Se esperaba una sola malla y rig")
        mesh = doc["meshes"][0]
        parts = [p for p in mesh["primitives"] if doc["materials"][p["material"]]["name"] == "Dress"]
        check(len(parts) == 1 and parts[0].get("mode", 4) == 4, "Falta Dress triangulado")
        dress = parts[0]
        attrs = dress["attributes"]
        check("JOINTS_1" not in attrs, "Se necesitan más de cuatro influencias")
        self.xyz = self.read(attrs["POSITION"]).astype(float)
        self.joints = self.read(attrs["JOINTS_0"])
        self.weights = self.read(attrs["WEIGHTS_0"]).astype(float)
        tri = self.read(dress["indices"]).reshape(-1, 3)
        uv = np.floor(ATLAS*self.read(attrs["TEXCOORD_0"])).astype(int)
        # Misma convención que src/panel.mjs. El bloque inferior izquierdo
        # del atlas de Camelia v2 es un solo panel para los pliegues de falda.
        self.panel = np.where((uv[:, 1] >= 12) & (uv[:, 0] < 8), 82, uv[:, 0] + ATLAS*uv[:, 1])
        tile = self.panel[tri]
        check(np.all(tile == tile[:, :1]), "Un triángulo cruza dos celdas del atlas")
        self.sleeve = tri[tile[:, 0] == SLEEVE]
        self.strap = tri[tile[:, 0] == STRAP]
        check(len(self.sleeve) == 15264 and np.unique(self.strap).size == 336,
              "Han cambiado el atlas o las piezas del patrón")
        check(self.xyz[self.sleeve, 0].max() < 0 and self.xyz[self.strap, 0].max() < 0,
              "Las piezas deben corresponder al brazo derecho")
        points = np.unique(tri)
        w = self.weights[points]
        check(w.min() >= 0 and np.abs(w.sum(1)-1).max() < 1e-5, "Pesos de Dress incorrectos")

        # La auditoría de las sisas también requiere reproducir la piel que queda
        # bajo la tela. Evitar comparar sólo las matrices si esa zona tiene morphs.
        skin_parts = [p for p in mesh["primitives"] if doc["materials"][p["material"]]["name"] == "Skin"]
        check(len(skin_parts) == 1 and skin_parts[0]["attributes"]["POSITION"] == attrs["POSITION"],
              "Skin y Dress no comparten las posiciones")
        inspected = np.union1d(points, self.read(skin_parts[0]["indices"]))
        self.targets = len(dress.get("targets", []))
        for target in dress.get("targets", []):
            if "POSITION" not in target:
                continue
            spec = doc["accessors"][target["POSITION"]]
            check("bufferView" not in spec and "sparse" in spec, "Morph de posición no disperso")
            sparse = spec["sparse"]
            moved = self.array(sparse["indices"], sparse["count"], 1).ravel()
            check(not np.isin(moved, inspected).any(), "Skin o Dress tienen un morph de posición que hay que evaluar")

        skin = doc["skins"][0]
        self.nodes = doc["nodes"]
        self.bones = skin["joints"]
        self.names = [self.nodes[i]["name"] for i in self.bones]
        self.base = self.read(skin["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1)
        self.parent = {k: i for i, node in enumerate(self.nodes) for k in node.get("children", [])}
        for i, node in enumerate(self.nodes):
            check("scale" not in node and "matrix" not in node, "DQS requiere huesos rígidos")
            check(self.parent.get(i, -1) < i, "Se esperaba el padre antes que cada hijo")

    def array(self, spec, count, cols):
        view = self.doc["bufferViews"][spec["bufferView"]]
        check("byteStride" not in view and not spec.get("normalized"), "Accesor no contiguo o normalizado")
        dtype = {5126: "<f4", 5125: "<u4", 5123: "<u2", 5121: "u1"}[spec["componentType"]]
        offset = view.get("byteOffset", 0) + spec.get("byteOffset", 0)
        return np.frombuffer(self.data, dtype, count*cols, offset).reshape(count, cols)

    def read(self, index):
        spec = self.doc["accessors"][index]
        check("sparse" not in spec, "Se esperaba un accesor denso")
        cols = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}[spec["type"]]
        return self.array(spec, spec["count"], cols)

    def matrices(self, name=None):
        """Matriz global animada de cada hueso multiplicada por su inversa de enlace."""
        tracks = {}
        times = [0.]
        if name:
            clip = next(a for a in self.doc["animations"] if a["name"] == name)
            samplers = clip["samplers"]
            clocks = {s["input"] for s in samplers}
            check(len(clocks) == 1, "Se necesita interpolación entre pistas con relojes distintos")
            times = self.read(clocks.pop()).ravel()
            for channel in clip["channels"]:
                sampler = samplers[channel["sampler"]]
                target = channel["target"]
                if target["path"] == "weights":
                    continue  # Se verificó arriba que ningún morph afecta a Dress.
                check(target["path"] in ("translation", "rotation") and
                      sampler.get("interpolation", "LINEAR") == "LINEAR", "Pista no admitida")
                tracks[target["node"], target["path"]] = self.read(sampler["output"]).astype(float)

        for k, t in enumerate(times):
            world = []
            for i, node in enumerate(self.nodes):
                def value(key, default):
                    track = tracks.get((i, key))
                    return track[k] if track is not None else node.get(key, default)

                x, y, z, w = value("rotation", (0., 0., 0., 1.))
                tx, ty, tz = value("translation", (0., 0., 0.))
                local = np.array([
                    [1-2*y*y-2*z*z, 2*x*y-2*z*w, 2*x*z+2*y*w, tx],
                    [2*x*y+2*z*w, 1-2*x*x-2*z*z, 2*y*z-2*x*w, ty],
                    [2*x*z-2*y*w, 2*y*z+2*x*w, 1-2*x*x-2*y*y, tz],
                    [0., 0., 0., 1.],
                ])
                world.append(world[self.parent[i]] @ local if i in self.parent else local)
            yield float(t), np.array(world)[self.bones] @ self.base


def rings(model, sleeve=None):
    """Reunir las tres islas UV y avanzar desde el borde superior por las costuras."""
    sleeve = model.sleeve if sleeve is None else sleeve
    ids = np.unique(sleeve)
    xyz, keep, index = np.unique(model.xyz[ids], axis=0, return_index=True, return_inverse=True)
    index = index.ravel()
    ix = ids[keep]
    check(len(ix) == 7704 and np.array_equal(model.joints[ids], model.joints[ix[index]]) and
          np.array_equal(model.weights[ids], model.weights[ix[index]]), "Costura abierta o pesos distintos")
    lookup = np.full(len(model.xyz), -1, int)
    lookup[ids] = index
    triangles = lookup[sleeve]
    # Cada cuadrilátero se exportó como (a,b,c), (a,c,d). Excluir las
    # diagonales del grafo permite recorrer un solo corte en cada paso.
    pairs = triangles.reshape(-1, 2, 3)
    check(np.array_equal(pairs[:, 0, 0], pairs[:, 1, 0]) and
          np.array_equal(pairs[:, 0, 2], pairs[:, 1, 1]), "Triangulación desconocida")
    adjacent = [set() for _ in ix]
    for quad in np.column_stack((pairs[:, 0], pairs[:, 1, 2])):
        for a, b in zip(quad, quad[[1, 2, 3, 0]]):
            adjacent[a].add(b)
            adjacent[b].add(a)
    # En la pose de enlace el extremo proximal es el más cercano al plano
    # medio incluso al cambiar de estatura o de proporciones corporales.
    ends = sorted((i for i, row in enumerate(adjacent) if len(row) == 3), key=lambda i: abs(xyz[i, 0]))
    check(len(ends) == 144 and abs(xyz[ends[71], 0]) < abs(xyz[ends[72], 0]), "Bordes de manga ambiguos")
    belt = set(ends[:72])
    seen, order = set(), []
    while belt:
        check(len(belt) == 72, "El anillo de la manga no tiene 72 puntos")
        loop = [min(belt)]
        while len(loop) < len(belt):
            loop.append(min((adjacent[loop[-1]] & belt) - set(loop)))
        check(loop[0] in adjacent[loop[-1]], "Anillo no cerrado")
        order.append(loop)
        seen.update(belt)
        belt = set().union(*(adjacent[i] for i in belt)) - seen
    check(len(order) == 107, "Número inesperado de anillos")
    return ix, triangles, np.array(order)


def edges(points, tri):
    """Aristas de triangulación sin repeticiones, de más de un milímetro en reposo."""
    links = np.vstack([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]])
    links = np.unique(np.sort(links, axis=1), axis=0)
    lengths = np.linalg.norm(points[links[:, 0]]-points[links[:, 1]], axis=1)
    useful = lengths > MIN_EDGE
    i, j = links[useful].T
    check(len(i) > 0, "Faltan aristas para calcular el estiramiento")
    return i, j, lengths[useful]


def area(loop):
    """Magnitud del vector de área en mm². No presupone un plano de cámara."""
    p = loop - loop.mean(axis=0)
    return 5e5*np.linalg.norm(np.cross(p, np.roll(p, -1, axis=0)).sum(axis=0))


def band(tri, order, limits):
    """Volumen algebraico absoluto en cm³ de una banda cerrada solo para la medida."""
    lo, hi = limits
    belt = order[lo:hi+1]
    patch = tri[np.isin(tri, belt).all(axis=1)]
    check(len(patch) == (hi-lo)*72*2, "Faltan triángulos en la banda")
    # Orientar los abanicos de cierre en sentido opuesto al borde libre.
    caps = []
    for loop in (order[lo], order[hi]):
        a, b = loop[:2]
        follows = np.any((patch == a) & (np.roll(patch, -1, axis=1) == b))
        caps.append(loop[::-1] if follows else loop)

    def measure(xyz):
        origin = xyz[belt].mean(axis=(0, 1))
        a, b, c = (xyz[patch[:, i]] - origin for i in range(3))
        total = np.sum(np.cross(a, b)*c)
        for loop in caps:
            p = xyz[loop] - origin
            total += np.sum(np.cross(p, np.roll(p, -1, axis=0))*p.mean(axis=0))
        return abs(total)/6 * 1e6

    return measure


def dual_quaternions(matrices, joints, weights, src):
    """Mezcla normalizada de cuaterniones duales según Kavan et al. (2008).

    Referencia: https://users.cs.utah.edu/~ladislav/kavan08geometric/kavan08geometric.html
    Solo para rotaciones y traslaciones. Se usan los mismos pesos que en LBS.
    """
    # El autovector de mayor autovalor de K da la rotación en orden x,y,z,w.
    # Esta forma evita dividir por la traza cuando la rotación ronda 180°.
    (a, b, c), (d, e, f), (g, h, i) = matrices[:, :3, :3].transpose(1, 2, 0)
    k = np.array([
        [a-e-i, b+d, c+g, h-f],
        [b+d, e-a-i, f+h, c-g],
        [c+g, f+h, i-a-e, d-b],
        [h-f, c-g, d-b, a+e+i],
    ]).transpose(2, 0, 1)
    real = np.linalg.eigh(k)[1][:, :, -1]
    t = matrices[:, :3, 3]
    dual = .5*np.column_stack((t*real[:, 3:] + np.cross(t, real[:, :3]),
                               -np.sum(t*real[:, :3], axis=1)))
    # Alinear los signos con la influencia dominante antes de mezclar.
    q = real[joints]
    anchor = q[np.arange(len(joints)), np.argmax(weights, axis=1)]
    same = np.sum(q*anchor[:, None, :], axis=2) >= 0.
    signed = np.where(same, weights, -weights)
    r = np.einsum("ijk,ij->ik", q, signed)
    v = np.einsum("ijk,ij->ik", dual[joints], signed)
    scale = np.linalg.norm(r, axis=1, keepdims=True)
    check(scale.min() > 1e-8, "Mezcla de rotaciones degenerada")
    r /= scale
    v /= scale
    v -= np.sum(r*v, axis=1, keepdims=True)*r
    axis, w = r[:, :3], r[:, 3:]
    shift = 2*(w*v[:, :3] - v[:, 3:]*axis + np.cross(axis, v[:, :3]))
    return src + 2*np.cross(axis, np.cross(axis, src) + w*src) + shift


def alternatives(m, weights, joints, bind, names, src, linear, order):
    """Dos hipótesis locales para la clave 18. No se cambia la cinta del hombro."""
    # Correctivo de forma en el espacio de enlace, antes de aplicar LBS.
    rings_xyz = src[order]
    radial = rings_xyz - rings_xyz.mean(axis=1, keepdims=True)
    falloff = np.exp(-((np.arange(len(order)) - 59.5)/10.)**2)
    delta = np.zeros_like(src)
    delta[order] = .10*falloff[:, None, None]*radial
    rot = np.einsum("ijkl,ij->ikl", m[joints, :3, :3], weights)
    yield "radial_10pct", linear + np.einsum("ijk,ik->ij", rot, delta)

    # Hueso virtual centrado en el codo y orientado a medio camino entre
    # brazo y antebrazo. Se transfiere el doble del menor de ambos pesos.
    arm, fore = names.index("RightArm"), names.index("RightForeArm")
    pivot = np.linalg.inv(bind[fore])[:3, 3]
    placed = m[fore, :3, :3] @ pivot + m[fore, :3, 3]
    average = .5*(m[arm]+m[fore])
    u, _, vt = np.linalg.svd(average[:3, :3])
    halfway = (src-pivot) @ (u @ vt).T + placed
    direct = src @ average[:3, :3].T + average[:3, 3]
    a, b = [(weights*(joints == k)).sum(axis=1) for k in (arm, fore)]
    yield "helper_half_rotation", linear + 2*np.minimum(a, b)[:, None]*(halfway-direct)


def run():
    raw = MODEL.read_bytes()
    model = Uniform(raw)
    ids, tri, order = rings(model)
    strap, indices = np.unique(model.strap, return_inverse=True)
    indices = indices.reshape(-1, 3) + len(ids)
    selected = np.concatenate((ids, strap))
    src, joints, weights = (x[selected] for x in (model.xyz, model.joints, model.weights))
    elbow = tri[np.isin(tri, order[48:73]).all(axis=1)]
    strap_edges, elbow_edges = edges(src, indices), edges(src, elbow)
    volume = band(tri, order, ELBOW)
    puff_volume = band(tri, order, PUFF)
    base_area, base_volume, base_puff = area(src[order[RING]]), volume(src), puff_volume(src)

    def average_weights(rows):
        totals = np.bincount(joints[rows].ravel(), weights[rows].ravel()) / len(rows)
        return {model.names[i]: round(w, 6) for i, w in enumerate(totals) if w > 1e-6}

    def evaluate(xyz):
        def p95(mesh_edges):
            i, j, rest = mesh_edges
            return np.percentile(np.linalg.norm(xyz[i]-xyz[j], axis=1)/rest, 95)

        return {
            "elbow_area": round(area(xyz[order[RING]])/base_area, 6),
            "elbow_volume": round(volume(xyz)/base_volume, 6),
            "puff_volume": round(puff_volume(xyz)/base_puff, 6),
            "elbow_edge_p95": round(p95(elbow_edges), 6),
            "strap_edge_p95": round(p95(strap_edges), 6),
        }

    bind_error = np.max(np.abs(next(model.matrices())[1] - np.eye(4)))
    check(bind_error < 1e-5, "Las inversas de enlace no reconstruyen el reposo")
    report = {
        "file": "modelo/Atelier.glb",
        "sha256": hashlib.sha256(raw).hexdigest(),
        "method": {
            "reference": "Postura de enlace del GLB. Las medidas por clave son cocientes respecto a ella.",
            "side": "Right",
            "atlas": {"grid": ATLAS, "sleeve": SLEEVE, "shoulder_strap": STRAP},
            "rings": len(order), "points_per_ring": len(order[0]), "zero_based": True,
            "area": f"Norma del vector de área del anillo {RING}.",
            "volume": "Volumen algebraico absoluto con tapas temporales en los centroides de los bordes.",
            "elbow_volume_rings": ELBOW, "puff_volume_rings": PUFF,
            "edge_p95": "P95 de longitud animada / longitud de enlace. Aristas únicas de triángulos > 1 mm.",
            "elbow_edge_rings": [48, 72],
            "limits": [
                "LBS reproduce el GLB. DQS y los dos ensayos locales son cálculos en memoria.",
                "Se evalúan las claves de los clips, sin interpolación entre ellas.",
                "Un pliegue puede cancelar volumen algebraico. No se mide el volumen anatómico.",
                "No se comprueban colisiones, continuidad visual, física ni rendimiento en reproducción.",
            ],
        },
        "bind": {
            "right_sleeve_points": len(ids), "right_strap_points": len(strap),
            "elbow_edges": len(elbow_edges[0]), "strap_edges": len(strap_edges[0]),
            "elbow_area_mm2": round(base_area, 2), "elbow_volume_cm3": round(base_volume, 2),
            "puff_volume_cm3": round(base_puff, 2),
            "elbow_weights": average_weights(order[RING]),
            "strap_weights": average_weights(np.arange(len(ids), len(src))),
            "morph_targets_checked": model.targets, "dress_vertices_moved_by_morphs": 0,
        },
        "checks": {"bind_matrix_max_error": float(bind_error)},
        "summary": {}, "wave_t060": {}, "frames": {},
    }
    rigid = np.max(weights, axis=1) == 1.
    check(rigid.any(), "No hay puntos rígidos para contrastar LBS y DQS")
    homogeneous = np.column_stack((src, np.ones(len(src))))
    rigid_error = 0.
    for name in ("Wave", "Idle"):
        rows = []
        for frame, (t, m) in enumerate(model.matrices(name)):
            blend = np.einsum("ijkl,ij->ikl", m[joints, :3, :], weights)
            lbs = np.einsum("ijk,ik->ij", blend, homogeneous)
            dqs = dual_quaternions(m, joints, weights, src)
            rigid_error = max(rigid_error, float(np.abs(lbs[rigid]-dqs[rigid]).max()))
            result = {"frame": frame, "t_s": round(t, 6), "lbs": evaluate(lbs), "dqs": evaluate(dqs)}
            if name == "Wave" and abs(t-.6) < 1e-6:
                extra = dict(alternatives(m, weights, joints, model.base, model.names, src, lbs, order))
                report["wave_t060"] = {**result, **{key: evaluate(x) for key, x in extra.items()}}
            rows.append(result)

        summary = {"keys": len(rows), "duration_s": rows[-1]["t_s"]}
        for method in ("lbs", "dqs"):
            summary[method] = {}
            for key in rows[0][method]:
                series = [entry[method][key] for entry in rows]
                summary[method][key] = {"min": min(series), "max": max(series)}
        report["summary"][name] = summary
        report["frames"][name] = rows

    check(report["wave_t060"], "Wave carece de la clave de 0,60 s")
    check(rigid_error < 1e-5, "LBS y DQS difieren en puntos de un solo hueso")
    report["checks"]["rigid_max_component_error_m"] = rigid_error
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--comprobar', action='store_true', help='Repetir la medición sin sustituir el informe')
    args = parser.parse_args()
    report = run()
    output = HERE / "manga.json"
    if args.comprobar:
        saved = json.loads(output.read_text(encoding="utf-8"))
        # The round-off of rigid transforms may vary across NumPy builds.
        for key in ('wave_t060', 'summary', 'frames', 'sha256'):
            check(saved.get(key) == report.get(key), f"Diferencia en {key}. Verifica la malla y las versiones.")
        print("Verificado diagnostico/manga.json")
    else:
        output.write_text(json.dumps(report, ensure_ascii=False, indent=2, allow_nan=False)+"\n", encoding="utf-8")
        print("Guardado diagnostico/manga.json")
        print(json.dumps(report["wave_t060"], indent=2))
