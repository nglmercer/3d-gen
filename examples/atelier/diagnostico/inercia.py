"""Aislar la inercia del bajo de Camelia en dos GLB de control, sin renderizar.

Desde la raíz del repositorio, con Node, tsx y NumPy:
  python3 -B examples/atelier/diagnostico/inercia.py examples/atelier/modelo/Atelier.glb
  python3 -B examples/atelier/diagnostico/inercia.py examples/atelier/modelo/Lirio.glb --guardar out/lirio

--guardar crea una carpeta nueva con los controles y el informe. El original se abre en lectura.

Cada control mantiene el personaje, atlas, UV, pesos y claves del cuerpo. El instantáneo
conserva el apoyo de los muslos y omite el historial de muelle. El fijo conserva el
giro de enlace respecto a la pelvis. Los tres casos usan las mismas marcas de tiempo
del GLB a 30 Hz, incluida la última clave fraccionaria de Walk, sin ajustes del visor.

El retardo estima el tiempo adicional para volver a la mitad del recorrido angular
desde el máximo del soporte. Se interpola en los segmentos de bajada de cada sector
con al menos 5° de amplitud. La velocidad del cierre compara las pendientes a ambos
lados del bucle. Una orientación continua admite un cambio de velocidad.

Las distancias y razones de estiramiento toman aristas de más de 1 mm del panel 82
con ambos extremos en sus últimos 117 mm en reposo. Los cruces cuentan parejas de
triángulos de toda la falda exterior y las medias en cuatro poses, excluyendo tangencias.
"""
import argparse
from collections import Counter
from hashlib import sha256
import json
from pathlib import Path
import subprocess

import numpy as np
from axilas import pose
from cordon import candidates, crossings
from manga import Uniform, edges, check

NAMES = [f"Hem{k:02d}" for k in range(1, 17)]
MODES = ("original", "instantaneo", "fijo")
GAITS = ("Walk", "Run")


def controls(src, model):
    """Los únicos bytes que pueden cambiar son las claves de las 16 rotaciones locales."""
    joints = [dict(name=model.names[i], rotation=model.nodes[b]["rotation"],
                   translation=model.nodes[b]["translation"], parent=model.bones.index(model.parent[b])
                   if model.parent[b] in model.bones else -1) for i, b in enumerate(model.bones)]
    clocks, slots, frames, used = {}, [], [], set()
    tracks = Counter()
    for clip in model.doc["animations"]:
        samplers = clip["samplers"]
        time_ids = {s["input"] for s in samplers}
        check(len(time_ids) == 1, "Relojes de animación diferentes")
        time = model.read(time_ids.pop()).ravel().astype(float)
        check(np.allclose(time[:-1], np.arange(len(time)-1)/30, atol=1e-6, rtol=0)
              and time[-1] > time[-2], "Se esperaba una muestra por fotograma a 30 Hz")
        check(clip["name"] not in clocks, "Clip repetido")
        clocks[clip["name"]] = time
        tracks.update(samplers[c["sampler"]]["output"] for c in clip["channels"])
        outputs = {model.nodes[c["target"]["node"]]["name"]: samplers[c["sampler"]]["output"]
                   for c in clip["channels"] if c["target"]["path"] == "rotation"}
        check(len(outputs) == len(model.bones) and len(set(outputs.values())) == len(outputs),
              "Rotaciones ausentes o compartidas")
        frames.extend(np.stack([model.read(outputs[s+"UpLeg"]) for s in ("Left", "Right")], axis=1).tolist())
        for name in NAMES:
            out = outputs[name]
            acc = model.doc["accessors"][out]
            view = acc["bufferView"]
            check(view not in used and sum(a.get("bufferView") == view for a in model.doc["accessors"]) == 1,
                  "Vista del bajo compartida")
            check(acc["componentType"] == 5126 and model.read(out).shape == (len(time), 4), "Falta un cuaternión")
            used.add(view)
            slots.append(out)
    check(set(clocks) == {"Idle", "Walk", "Run", "Wave", "Reference"}, "Se necesitan los cinco clips de Camelia")
    check(all(tracks[slot] == 1 for slot in slots), "Pista compartida con otro canal")
    script = Path(__file__).resolve().with_suffix(".mts")
    proc = subprocess.run(["node", "--import", "tsx", str(script)], cwd=script.parents[3], text=True,
                          input=json.dumps(dict(joints=joints, frames=frames)), stdout=subprocess.PIPE, check=True)
    instant = np.asarray(json.loads(proc.stdout))
    bind = np.array([joints[model.names.index(n)]["rotation"] for n in NAMES])
    check(instant.shape == (len(frames), 16, 4), "Control incompleto")
    spans = sorted((v.get("byteOffset", 0), v["byteLength"], i) for i, v in enumerate(model.doc["bufferViews"]))
    check(all(a+n <= b for (a,n,_), (b,_,_) in zip(spans, spans[1:])), "Vistas solapadas")
    result = [model]
    for fixed in (False, True):
        data = bytearray(src)
        sample = Uniform(data)
        start = 0
        for i, size in enumerate(map(len, clocks.values())):
            for k, slot in enumerate(slots[16*i:16*(i+1)]):
                sample.read(slot)[:] = bind[k] if fixed else instant[start:start+size, k]
            start += size
        cursor = 0
        for a, n, i in spans:
            if i in used:
                p = len(src) - len(sample.data) + a
                check(data[cursor:p] == src[cursor:p], "Cambio ajeno a las pistas del bajo")
                cursor = p+n
        check(data[cursor:] == src[cursor:] and data != src, "Control incorrecto")
        result.append(sample)
    return result, clocks, slots


def angle(q, r):
    """Distancia angular en grados. q y −q describen el mismo giro."""
    a, b = (p / np.linalg.norm(p, axis=-1, keepdims=True) for p in (q, r))
    b = np.where((a*b).sum(-1, keepdims=True) < 0, -b, b)
    return 4*np.degrees(np.arctan2(np.linalg.norm(a-b, axis=-1), np.linalg.norm(a+b, axis=-1)))


def delay(t, dynamic, instant):
    """Primera bajada por la mitad de la amplitud desde el pico de apoyo de cada sector activo."""
    clock = np.r_[t, t[-1]+t[1:]]
    values = []
    for k, (a, b) in enumerate(zip(dynamic.T, instant.T)):
        if np.ptp(b) < 5:
            continue
        start = b[:-1].argmax()
        half = (b.min()+b.max())/2

        def falling(signal):
            u = np.r_[signal, signal[1:]]
            for i in range(start, start+len(t)-1):
                if u[i] >= half > u[i+1]:
                    return clock[i] + (half-u[i])*(clock[i+1]-clock[i])/(u[i+1]-u[i])
            raise ValueError("Sin retorno del sector " + NAMES[k])

        values.append(1000*(falling(a)-falling(b)))
    check(values and min(values) > -.001, "El paño se adelanta al soporte al descender")
    return dict(sectores=len(values), minimo_ms=min(values), mediana_ms=np.median(values),
                maximo_ms=max(values), mediana_pct_ciclo=.1*np.median(values)/t[-1])


def surface(model, tri):
    ids, local = np.unique(tri, return_inverse=True)
    deform = pose(model, ids)
    return lambda m: deform(m)[local.reshape(-1, 3)]*1000


def count_pairs(a, b):
    keep = ((a.min(axis=1) <= b.max(axis=(0,1))) & (a.max(axis=1) >= b.min(axis=(0,1)))).all(axis=1)
    if not keep.any():
        return 0
    a = a[keep]
    i, j = candidates(a, b)
    return len(crossings(a[i], b[j]))


def study(path, save):
    src = path.read_bytes()
    model = Uniform(src)
    models, clocks, slots = controls(src, model)
    groups = model.doc["meshes"][0]["primitives"]

    def faces(material):
        group = next(g for g in groups if model.doc["materials"][g["material"]]["name"] == material)
        return model.read(group["indices"]).reshape(-1, 3)

    tri, shoes = faces("Dress"), faces("Shoes")
    shell = tri[model.panel[tri[:, 0]] == 82]
    cloth = surface(model, shell)
    legs = surface(model, shoes[model.xyz[shoes, 1].max(axis=1) > .44])
    a, b, length = edges(model.xyz, shell)
    keep = np.maximum(model.xyz[a, 1], model.xyz[b, 1]) < model.xyz[shell, 1].min()+.117
    ids, links = np.unique([a[keep], b[keep]], return_inverse=True)
    a, b = links.reshape(2, -1)
    length = length[keep]
    deform = pose(model, ids)
    clips = {}
    for i, (clip, t) in enumerate(clocks.items()):
        rot = np.array([[m.read(s) for s in slots[16*i:16*(i+1)]] for m in models], dtype=float).transpose(0, 2, 1, 3)
        # La pista fija es el enlace redondeado a la misma precisión de las otras dos.
        angles = angle(rot, rot[2])
        lead = angles[0]-angles[1]
        check(lead.min() > -1e-4 and lead.max() <= np.degrees(.08)+1e-4
              and np.max(np.abs(lead-angle(rot[0], rot[1]))) < 1e-4, "El giro no corresponde al soporte de Ara")
        key, sector = np.unravel_index(lead.argmax(), lead.shape)
        stats = dict(claves=len(t), duracion_s=t[-1], sobre_apoyo_grados=lead[key, sector],
                     sector=NAMES[sector], pico_s=t[key])
        if clip in GAITS:
            stats["retardo_retorno"] = delay(t, angles[0], angles[1])
        stretch, shifts = [], []
        contacts = {mode: {} for mode in MODES}
        for f, row in enumerate(zip(*(m.matrices(clip) for m in models), strict=True)):
            xyz = np.stack([deform(m) for _, m in row])
            stretch.append((np.linalg.norm(xyz[:, a]-xyz[:, b], axis=-1)/length).max(axis=1))
            shifts.append(1000*np.linalg.norm(xyz[1:]-xyz[0], axis=-1).max(axis=1))
            if f in {"Run": (12, 21), "Walk": (9, 24)}.get(clip, ()):
                for mode, (_, m) in zip(MODES, row):
                    contacts[mode][f] = count_pairs(cloth(m), legs(m))
        peaks = np.max(stretch, axis=0)
        for k, mode in enumerate(MODES):
            result = dict(apertura_grados=angles[k].max(), estiramiento_max=peaks[k])
            if k:
                d = np.array(shifts)[:, k-1]
                result.update(distancia_max_original_mm=d.max(), distancia_pico_s=t[d.argmax()])
                if clip == "Run":
                    result.update(a_040_mm=d[12], a_070_mm=d[21])
            if clip in GAITS:
                speed = np.diff(angles[k], axis=0)/np.diff(t)[:, None]
                result.update(cierre_grados=angle(rot[k, 0], rot[k, -1]).max(),
                              pares_con_medias_por_cuadro=contacts[mode],
                              velocidad_pico_grados_s=np.abs(speed).max(),
                              salto_velocidad_cierre_grados_s=np.abs(speed[0]-speed[-1]).max())
            stats[mode] = result
        clips[clip] = stats
    hashes = {name: sha256(m.data.obj).hexdigest() for name, m in zip(MODES, models)}
    check(len(set(hashes.values())) == 3, "Los tres controles deben ser distintos")
    changed = {mode: sum(model.read(s).tobytes() != m.read(s).tobytes() for s in slots)
               for mode, m in zip(MODES[1:], models[1:])}
    report = dict(archivo=path.name, sha256=hashes, pistas_reemplazables=len(slots),
                  pistas_modificadas=changed, aristas=len(length), clips=clips)

    def rounded(value):
        if isinstance(value, dict):
            return {key: rounded(number) for key, number in value.items()}
        return round(float(value), 6) if isinstance(value, float) else value

    text = json.dumps(rounded(report), ensure_ascii=False, indent=2, allow_nan=False)+"\n"
    if save:
        save.mkdir(parents=True)
        for mode, m in zip(MODES[1:], models[1:]):
            (save/(mode+".glb")).write_bytes(m.data.obj)
        (save/"inercia.json").write_text(text, encoding="utf8")
    print(text, end="")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("glb", type=Path)
    p.add_argument("--guardar", type=Path)
    args = p.parse_args()
    study(args.glb, args.guardar)
