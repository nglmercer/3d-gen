"""Medir el uniforme Camelia antes del ajuste, en el GLB y al bajar los brazos.

Desde Aster o examples/atelier, con Python 3 y NumPy, sin abrir Blender:

    python3 diagnostico/patron.py
    python3 diagnostico/patron.py --comprobar

El primer comando escribe patron.json junto al programa. El segundo repite las
mediciones sin escribir. No se necesitan la imagen de referencia ni el visor.
Las piezas y el atlas corresponden a esta versión del patronaje de Camelia.
"""
import argparse
import hashlib
import json
from pathlib import Path
import struct

import numpy as np


ROOT = Path(__file__).resolve().parents[1]
REPORT = Path(__file__).with_suffix('.json')
SOURCE = 'pack/origen/uniforme.obj'
BODY = 'pack/molde/mujer.obj'
MODEL = 'modelo/Atelier.glb'
FRAME, FPS = 10, 30
SECTIONS = (632.4, 644.4, 659.4, 681.4, 695.4)
STAGES = ('obj', 'glb_reposo', 'glb_idle_10')
# src/patron.py convierte el número de cada o part_NNN en una celda UV.
PANELS = {
    'capa_con_ribete_y_forro': [34, 35, 36, 42, 43, 44],
    'gola': [53, 59],
    'borde_superior_cuello': [57, 63],
    'cinturon': [133],
    'falda_exterior': [82],
    'enagua': [105],
    'pechera': [11],
    'manga_derecha': [157],
    'manga_izquierda': [163],
}


def check(ok, message):
    if not ok:
        raise ValueError(message)


def obj(path, body=False):
    """Leer posiciones en mm y las caras usadas en los cortes del patrón."""
    points, ids, faces = [], [], {}
    part = 0 if body else None
    with path.open(encoding='utf-8') as stream:
        for line in stream:
            if not body and line.startswith('o part_'):
                part = int(line.split('_')[1])
            elif line.startswith('v '):
                points.append(tuple(map(float, line.split()[1:4])))
                ids.append(part)
            elif line.startswith('f ') and (body or part in (82, 105, 133)):
                face = [int(x.split('/')[0])-1 for x in line.split()[1:]]
                check(len(face) == 4 and min(face) >= 0, 'El corte requiere los cuadriláteros originales.')
                faces.setdefault(part, []).append(face)
    xyz = np.asarray(points)*1000
    return xyz, np.asarray(ids), {k: xyz[v] for k, v in faces.items()}


class Model:
    """Lector para el GLB binario de Ara con un solo esqueleto y malla indexada."""
    def __init__(self, path):
        self.raw = path.read_bytes()
        magic, version, size, n, kind = struct.unpack_from('<4sIII4s', self.raw)
        check((magic, version, size, kind) == (b'glTF', 2, len(self.raw), b'JSON'), 'Se esperaba glTF 2 binario.')
        self.doc = json.loads(self.raw[20:20+n])
        self.offset = 28+n
        check(self.raw[24+n:28+n] == b'BIN\0', 'Falta el bloque binario del GLB.')
        self.mesh, = self.doc['meshes']
        self.skin, = self.doc['skins']
        self.bones = [self.doc['nodes'][i]['name'] for i in self.skin['joints']]

    def read(self, idx):
        a = self.doc['accessors'][idx]
        cols = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}[a['type']]
        types = {5121: 'u1', 5123: '<u2', 5125: '<u4', 5126: '<f4'}

        def block(desc, rows, columns, component):
            view = self.doc['bufferViews'][desc['bufferView']]
            offset = self.offset+view.get('byteOffset', 0)+desc.get('byteOffset', 0)
            dt = np.dtype(types[component])
            stride = view.get('byteStride', columns*dt.itemsize)
            return np.ndarray((rows, columns), dtype=dt, buffer=self.raw, offset=offset,
                              strides=(stride, dt.itemsize))

        check(not a.get('normalized'), 'Este lector espera pesos en coma flotante.')
        if 'bufferView' in a:
            data = block(a, a['count'], cols, a['componentType'])
        else:
            data = np.zeros((a['count'], cols), dtype=types[a['componentType']])
        if 'sparse' in a:
            s = a['sparse']
            keys = block(s['indices'], s['count'], 1, s['indices']['componentType'])
            data = data.copy()
            data[keys.ravel()] = block(s['values'], s['count'], cols, a['componentType'])
        return data

    def part(self, material):
        prim, = (p for p in self.mesh['primitives']
                 if self.doc['materials'][p['material']]['name'] == material)
        check(prim.get('mode', 4) == 4, 'Se esperaban triángulos.')
        faces = self.read(prim['indices']).ravel()
        ids, inverse = np.unique(faces, return_inverse=True)
        attrs = {name: self.read(i)[ids] for name, i in prim['attributes'].items() if name != 'NORMAL'}
        return prim, attrs, ids, inverse.reshape(-1, 3)

    def pose(self, idle=True, name='Idle', frame=FRAME):
        """Usar una clave exacta del clip y las matrices inversas de enlace del GLB."""
        nodes = [n.copy() for n in self.doc['nodes']]
        morphs = self.mesh.get('weights', [])
        if idle:
            clip, = (a for a in self.doc['animations'] if a['name'] == name)
            for c in clip['channels']:
                s = clip['samplers'][c['sampler']]
                times = self.read(s['input']).ravel()
                idx = np.argmin(abs(times-frame/FPS))
                check(abs(times[idx]-frame/FPS) < 5e-5 and s.get('interpolation', 'LINEAR') == 'LINEAR',
                      f'Falta una clave lineal en {name}@{frame} a 30 Hz.')
                value = self.read(s['output']).reshape(len(times), -1)[idx]
                t = c['target']
                if t['path'] == 'weights':
                    morphs = value
                else:
                    nodes[t['node']][t['path']] = value

        world = {}

        def visit(i, parent):
            node = nodes[i]
            check('matrix' not in node, 'Se esperaban transformaciones locales TRS.')
            x, y, z, w = map(float, node.get('rotation', (0, 0, 0, 1)))
            local = np.eye(4)
            local[:3, :3] = [
                [1-2*(y*y+z*z), 2*(x*y-w*z), 2*(x*z+w*y)],
                [2*(x*y+w*z), 1-2*(x*x+z*z), 2*(y*z-w*x)],
                [2*(x*z-w*y), 2*(y*z+w*x), 1-2*(x*x+y*y)],
            ]
            local[:3, :3] *= node.get('scale', (1, 1, 1))
            local[:3, 3] = node.get('translation', (0, 0, 0))
            world[i] = parent @ local
            for child in node.get('children', []):
                visit(child, world[i])

        for i in self.doc['scenes'][self.doc.get('scene', 0)]['nodes']:
            visit(i, np.eye(4))
        inv = self.read(self.skin['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1)
        return np.stack([world[i] for i in self.skin['joints']]) @ inv, morphs

    def deform(self, piece, pose):
        prim, a, ids, _ = piece
        matrices, morphs = pose
        pos = a['POSITION'].astype(float)
        for i, w in enumerate(morphs):
            if w:
                pos += w*self.read(prim['targets'][i]['POSITION'])[ids]
        points = np.c_[pos, np.ones(len(pos))][:, :, None]
        result = np.zeros_like(pos)
        for joint, weight in zip(a['JOINTS_0'].T, a['WEIGHTS_0'].T):
            result += (matrices[joint] @ points)[:, :3, 0]*weight[:, None]
        return result*1000


def section(tri, y):
    """Intersección de los triángulos con un plano horizontal en milímetros."""
    tri = tri[(tri[:, :, 1].min(1) < y) & (tri[:, :, 1].max(1) >= y)]
    a, b = tri.reshape(-1, 3), np.roll(tri, 1, axis=1).reshape(-1, 3)
    keep = (a[:, 1] < y) != (b[:, 1] < y)
    a, b = a[keep], b[keep]
    p = a+(b-a)*((y-a[:, 1])/(b[:, 1]-a[:, 1]))[:, None]
    return p[:, ::2].reshape(-1, 2, 2)


def split(quads, other=False):
    order = [1, 2, 3, 1, 3, 0] if other else [0, 1, 2, 0, 2, 3]
    return quads[:, order].reshape(-1, 3, 3)


def crossings(a, b, hits=None):
    """Contar cruces estrictos en XZ, excluyendo tangencias y extremos comunes."""
    def det(p, q):
        return p[:, 0]*q[:, 1]-p[:, 1]*q[:, 0]

    lo, hi = b.min(1), b.max(1)
    count = 0
    for start in range(0, len(a), 128):
        batch = a[start:start+128]
        candidates = ((batch.min(1)[:, None] <= hi) & (batch.max(1)[:, None] >= lo)).all(2)
        i, j = np.where(candidates)
        p, q = batch[i].transpose(1, 0, 2)
        r, s = b[j].transpose(1, 0, 2)
        across_a = det(q-p, r-p)*det(q-p, s-p) < 0
        across_b = det(s-r, p-r)*det(s-r, q-r) < 0
        valid = across_a & across_b
        count += int(np.count_nonzero(valid))
        if hits is not None and valid.any():
            # Intersección p+t(q-p) del primer segmento con el segundo.
            edge = (q-p)[valid]
            span = (s-r)[valid]
            t = det((r-p)[valid], span)/det(edge, span)
            hits.extend(p[valid]+t[:, None]*edge)
    return count


def mm(x):
    return round(float(x), 3)


def dimensions(points):
    width, height, depth = np.ptp(points, axis=0)
    return dict(ancho=mm(width), alto=mm(height), fondo=mm(depth),
                y_min=mm(points[:, 1].min()), y_max=mm(points[:, 1].max()))


def cut_segments(tris, y, center=False):
    segments = section(tris, y)
    if center:
        # Excluir los antebrazos y manos a ambos lados del tronco.
        segments = segments[np.max(np.abs(segments[:, :, 0]), axis=1) < 200]
    check(len(segments), f'Sección vacía a Y={y} mm.')
    return segments


def cut_size(tris, y, center=False):
    segments = cut_segments(tris, y, center)
    width, depth = np.ptp(segments.reshape(-1, 2), axis=0)
    return dict(ancho=mm(width), fondo=mm(depth))


def mean_weights(model, attrs, mask):
    joints, weights = attrs['JOINTS_0'][mask], attrs['WEIGHTS_0'][mask].astype(float)
    values = np.bincount(joints.ravel(), weights.ravel(), minlength=len(model.bones))/len(joints)
    check(abs(values.sum()-1) < 1e-5, 'Pesos no normalizados.')
    bones = {b: float(w) for b, w in zip(model.bones, values) if w}
    return dict(vertices=len(joints), por_hueso={k: round(v, 6) for k, v in bones.items()},
                brazos=round(sum(bones.get(side+'Arm', 0) for side in ('Left', 'Right')), 6),
                hombros=round(sum(bones.get(side+'Shoulder', 0) for side in ('Left', 'Right')), 6))


def closest_pair(a, b):
    """Extremo y proyección más cercanos en contornos sin cruces estrictos, en milímetros."""
    def one(lines, targets):
        points = np.unique(lines.reshape(-1, 2), axis=0)
        start, end = targets.transpose(1, 0, 2)
        edge = end-start
        squared = np.maximum(np.einsum('ij,ij->i', edge, edge), 1e-16)
        best, pair = float('inf'), None
        for k in range(0, len(points), 64):
            sample = points[k:k+64, None]
            t = np.clip(np.einsum('ijk,jk->ij', sample-start, edge)/squared, 0, 1)
            projected = start + t[:, :, None]*edge
            delta = sample-projected
            d2 = np.einsum('ijk,ijk->ij', delta, delta)
            i, j = np.unravel_index(np.argmin(d2), d2.shape)
            if d2[i, j] < best:
                best = d2[i, j]
                pair = [sample[i, 0], projected[i, j]]
        return float(np.sqrt(best)), pair
    ab, forward = one(a, b)
    ba, backward = one(b, a)
    return (ab, forward) if ab <= ba else (ba, backward[::-1])


def drawing(stage, y, a, b, hits=None, nearest=None):
    """Copia para inspección en pantalla, en centésimas de mm. Medir siempre antes de redondear."""
    def compact(rows):
        return np.rint(np.asarray(rows)*100).astype(int).ravel().tolist()

    item = dict(stage=stage, y=mm(y), outer=compact(a), inner=compact(b),
                hits=compact(hits) if hits is not None else None)
    if nearest is not None:
        item.update(gap=mm(nearest[0]), pair=compact(nearest[1]))
    return item


def audit(plots):
    source, number, quads = obj(ROOT/SOURCE)
    _, _, body = obj(ROOT/BODY, body=True)
    model = Model(ROOT/MODEL)
    dress, skin = model.part('Dress'), model.part('Skin')
    _, attrs, _, faces = dress
    u, v = (attrs['TEXCOORD_0']*16).astype(int).T
    tiles = np.where((v>=12)&(u<8),82,u+16*v)
    check(np.array_equal(np.unique(tiles), np.unique(number)), 'Las celdas UV ya no coinciden con el OBJ.')
    check(np.all(tiles[faces] == tiles[faces[:, :1]]), 'Un triángulo usa más de una celda UV.')
    rest = attrs['POSITION'].astype(float)*1000
    guide = model.deform(dress, model.pose(True, "Reference", 0))
    idle = model.pose(True)
    posed = model.deform(dress, idle)
    error = np.max(abs(model.deform(dress, model.pose(False))-rest))
    check(error < .001, 'El enlace del esqueleto difiere de POSITION en más de 0,001 mm.')
    stages = {'obj': (source, number), 'glb_reposo': (rest, tiles), 'glb_idle_10': (posed, tiles)}
    measures, ratios = {}, {}
    for stage, (points, ids) in stages.items():
        values = {name: dimensions(points[np.isin(ids, panels)]) for name, panels in PANELS.items()}
        measures[stage] = values
        ratios[stage] = round(values['falda_exterior']['ancho']/values['cinturon']['ancho'], 4)

    # Proyección real del uniforme en las mismas cámaras ortográficas. Incluye el bajo
    # que el guante puede tapar en tres cuartos. Conservar también la medida fotográfica.
    projection = {}
    for angle in (0, 37, 90, 180):
        t = np.deg2rad(angle)
        horizontal = guide[:, 0]*np.cos(t)-guide[:, 2]*np.sin(t)
        projection[str(angle)] = {
            name: mm(np.ptp(horizontal[np.isin(tiles, panels)]))
            for name, panels in PANELS.items()
        }
    # La misma sección del molde desnudo y del cuero en el patrón sin tacón.
    waist = dict(y=1014, molde=cut_size(split(body[0]), 1014, center=True),
                 cinturon_obj=cut_size(split(quads[133]), 1014))
    plots['waist'] = [drawing('obj', 1014, cut_segments(split(quads[133]), 1014),
                              cut_segments(split(body[0]), 1014, center=True))]
    plots['neck'] = []
    plots['skirt'] = []
    # Al nivel de la gola, medir por separado el contorno de la piel exportada.
    skin_rest = skin[1]['POSITION'].astype(float)*1000
    skin_idle = model.deform(skin, idle)
    collar_faces = faces[np.isin(tiles[faces[:, 0]], PANELS['gola'])]
    neck = {'y': 1420}
    for stage, points, dermis in zip(STAGES[1:], (rest, posed), (skin_rest, skin_idle)):
        neck[stage] = dict(piel=cut_size(dermis[skin[3]], 1420, center=True),
                           gola=cut_size(points[collar_faces], 1420))
        plots['neck'].append(drawing(stage, 1420, cut_segments(points[collar_faces], 1420),
                                     cut_segments(dermis[skin[3]], 1420, center=True)))

    cape = np.isin(tiles, [34, 42]) & (np.abs(rest[:, 0]) > 155)
    rim = np.isin(tiles, PANELS['borde_superior_cuello'])
    weights = dict(capa_lateral=mean_weights(model, attrs, cape),
                   borde_superior_cuello=mean_weights(model, attrs, rim))

    # La cintura y el bajo cambian de nivel de forma independiente al estilizar.
    # Referir las alturas a la extensión vertical de la enagua de cada etapa.
    def extent(points, ids):
        y = points[ids == 105, 1]
        return y.min(), np.ptp(y)
    floor, span = extent(source, number)
    shifts = {k: extent(*p)[0]-floor for k,p in stages.items()}
    tested = []
    for stage, (points, _) in stages.items():
        for alternate in ((False, True) if stage == 'obj' else (False,)):
            if stage == 'obj':
                outer, inner = (split(quads[k], alternate) for k in (82, 105))
                source_id = 'obj_diagonal_13' if alternate else 'obj_diagonal_02'
            else:
                outer, inner = (points[faces[tiles[faces[:, 0]] == k]] for k in (82, 105))
                source_id = stage
            heights = [floor+shifts[stage]+(y-floor)*extent(*stages[stage])[1]/span for y in SECTIONS]
            counts, minima = [], []
            for y in heights:
                a, b = section(outer, y), section(inner, y)
                check(len(a) and len(b), 'Corte fuera de la falda o de la enagua.')
                hits = []
                counts.append(crossings(a, b, hits))
                check(len(hits) == counts[-1], 'El dibujo omite cruces.')
                check(counts[-1] == 0, f'Cruce del forro con el vuelo en {source_id}, y={y:.2f}')
                nearest = closest_pair(a, b)
                check(nearest[0] > .2, f'Separación insuficiente en {source_id}, y={y:.2f}')
                minima.append(mm(nearest[0]))
                if not alternate:
                    plots['skirt'].append(drawing(stage, y, a, b, hits, nearest))
            tested.append(dict(etapa=source_id, y=[mm(y) for y in heights], cruces=counts, separacion_mm=minima))

    return {
        'unidades': 'Milímetros. X lateral, Y altura, Z hacia delante. Pesos y razones adimensionales.',
        'pose': {'clip': 'Idle', 'fotograma': FRAME, 'hz': FPS, 'tiempo_s': round(FRAME/FPS, 7),
                 'error_maximo_por_coordenada_en_reposo_mm': round(float(error), 7)},
        'sha256': {s: hashlib.sha256((ROOT/s).read_bytes()).hexdigest() for s in (SOURCE, BODY, MODEL)},
        'piezas_obj_y_celdas_uv_16x16': PANELS,
        'dimensiones_mm': measures,
        'razon_ancho_falda_cinturon': ratios,
        'proyeccion_reference_mm': projection,
        'seccion_cintura_mm': waist,
        'seccion_cuello_mm': neck,
        'pesos_medios_por_vertice': weights,
        'cortes_falda_enagua': tested,
        'metodo_y_limites': [
            'Las dimensiones son extensiones de los vértices por eje. Incluyen partes ocultas.',
            'El OBJ está sobre el molde sin tacón. El GLB lleva calzado y se mide sin la corrección opcional del visor.',
            'La cintura y el cuello se miden en plano horizontal. Se excluyen brazos fuera de los 200 mm centrales por lado.',
            'La capa lateral usa solo las piezas 34 y 42, con |X| mayor de 155 mm en reposo.',
            'Los cortes cuentan pares de segmentos con cruce estricto. Se prueban ambas diagonales de los cuadriláteros del OBJ.',
            'Los planos GLB usan la misma fracción de la altura de la enagua que cada corte OBJ.',
            'Los cortes no siguen los mismos puntos textiles al moverse. No miden visibilidad ni pares de triángulos en 3D.',
        ],
    }


def main():
    parser = argparse.ArgumentParser(description='Auditar el patrón de Camelia con Python y NumPy.')
    parser.add_argument('--comprobar', action='store_true', help='Comparar con patron.json sin sobrescribirlo.')
    args = parser.parse_args()
    missing = [s for s in (SOURCE, BODY, MODEL) if not (ROOT/s).is_file()]
    if missing:
        parser.error('Faltan '+', '.join(missing)+'\n'
                     'Para reconstruir los archivos, desde la raíz de 3d-gen con los recursos instalados,\n'
                     'usa D=examples/atelier o D=../Anime3D/Aster si trabajas con el kit local.\n'
                     'Estos comandos regeneran los moldes, los patrones y el GLB respectivamente.\n'
                     'Guarda primero los cambios manuales que quieras conservar.\n'
                     '  node --import tsx "$D/src/moldes.mts"\n'
                     '  blender -b --factory-startup --python-exit-code 1 --python "$D/src/patron.py"\n'
                     '  node --import tsx "$D/src/ara.mts"')
    plots = {}
    report = audit(plots)
    data_file = REPORT.with_name('secciones.js')
    data = 'window.asterCuts='+json.dumps(plots, separators=(',', ':'), allow_nan=False)+';\n'
    print('Anchuras en mm                 OBJ     GLB base    Idle@10')
    for name in PANELS:
        values = [report['dimensiones_mm'][s][name]['ancho'] for s in STAGES]
        print(f'{name:25s}'+''.join(f'{w:10.2f}' for w in values))
    for row in report['cortes_falda_enagua']:
        print('Cruces', row['etapa'], row['cruces'])
    if args.comprobar:
        if not REPORT.is_file():
            parser.error('Falta patron.json. Ejecuta el programa sin --comprobar para generarlo.')
        old = json.loads(REPORT.read_text(encoding='utf-8'))
        same = old.pop('sha256') == report.pop('sha256')
        if old != report:
            raise SystemExit('Las mediciones actuales difieren de patron.json.')
        if not data_file.is_file() or data_file.read_text(encoding='utf-8') != data:
            raise SystemExit('Los cortes actuales difieren de secciones.js.')
        print('Mediciones y archivos idénticos.' if same else 'Mismas mediciones, distinta huella de archivo.')
    else:
        REPORT.write_text(json.dumps(report, ensure_ascii=False, indent=2, allow_nan=False)+'\n', encoding='utf-8')
        data_file.write_text(data, encoding='utf-8')
        print('Informe guardado en diagnostico/patron.json y diagnostico/secciones.js.')


if __name__ == '__main__':
    main()
