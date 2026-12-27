"""Patrón de mangas de Aster adaptado al molde femenino de Ara.

La posición y las secciones se calculan en el sistema de Ara (Y arriba,
Z hacia el frente), en milímetros a partir de los huesos del molde. La
conversión a metros y ejes de Blender sólo tiene lugar al crear cada pieza.
"""
from math import cos, sin, pi
import json

import bmesh
import bpy
from mathutils import Vector

import atelier as a
import brazos as pattern


# Fila de lámina, avance desde la sisa, radios del corte y descentrado
# sobre los ejes lateral y frontal. El avance se interpola entre las tres
# articulaciones. La última fila del puño cae sobre la muñeca.
_PROFILE = [
    (177, -57, 8, 9, 0, 0), (182, -46, 30, 32, 0, 0),
    (188, -27, 48, 53, 0, 0), (196, -6, 55, 61, 0, 0),
    (207, 20, 58, 64, 0, 0), (216, 40, 56.8, 60.5, 1, -.4),
    (225, 60, 53, 56, 1.5, -.9), (243, 95, 50.6, 52.6, .5, -1.2),
    (259, 125, 47.7, 51, -1, -1.8), (276, 156, 46.7, 50.8, -2.7, -2.5),
    (291, 184, 46.2, 50.7, -3.8, -3.3), (304, 207, 46.7, 51.5, -4.1, -4.6),
    (319, 234, 49, 54.4, -4.8, -5.2), (333, 258, 54.1, 57.5, -6.1, -3.9),
    (349, 285, 61, 63.3, -8.1, -3.1), (362, 307, 65.7, 66.3, -10, -2.6),
    (370, 321, 66.6, 66.7, -10.5, -2.7),
    (381, 339, 63.2, 63.2, -9.1, -3),
    (390, 354, 57.1, 57.6, -6.4, -3),
    (396, 363, 49.5, 50.3, -3.9, -3),
    (401, 371, 41.3, 41.8, -1.3, -3),
    (405, 377, 35.6, 36, -.3, -2.8),
    (409, 383, 34, 34.4, 0, -2.6),
    (413, 388, 33.9, 34.1, 0, -2.55),
]


class _Arm:
    """Marco de barrido ligado al brazo, con transición curva bajo el codo."""

    def __init__(self, joints, side):
        self.side = side
        suffix = '.L____head' if side > 0 else '.R____head'

        def head(name):
            x, y, z = joints[name + suffix]
            return Vector((x * side, y, z)) * 1000

        self.shoulder = head('upperarm01')
        self.elbow = head('lowerarm01')
        self.wrist = head('wrist')
        self.upper = (self.elbow - self.shoulder).normalized()
        self.fore = (self.wrist - self.elbow).normalized()
        self.humerus = (self.elbow - self.shoulder).length
        self.radius = (self.wrist - self.elbow).length
        self.length = self.humerus + self.radius

    def frame(self, d):
        # Tramo de Bézier tangente a los dos ejes óseos. La transición
        # amplia permite doblar la seda sin pinzar la cara interna del codo.
        half = 72.
        u = d - self.humerus
        t = pattern._clamp((u + half) / (2 * half))
        normal = self.upper.lerp(self.fore, t).normalized()
        if -half < u < half:
            center = self.elbow + half * (t*t*self.fore - (1-t)**2*self.upper)
        else:
            center = self.elbow + u * normal
        lateral = Vector((-normal.y, normal.x, 0.)).normalized()
        front = normal.cross(lateral)
        return center, normal, lateral, front

    def project(self, p):
        """Punto de Ara, en mm, a las coordenadas admitidas por atelier."""
        q = p / (1000*a.SCALE)
        return (q.x*self.side, -q.z, 1000.-q.y)

    def ring(self, h):
        d, rx, ry, x, y = pattern._spline(_PROFILE, h)
        if d < 234:
            d *= self.humerus / 234.
        else:
            d = self.humerus + (d-234.) * self.radius / 214.5
        c, n, l, f = self.frame(d)
        # Seda recogida bajo la capa. El volumen se concentra en el antebrazo.
        taper=.692+.177*pattern._ease((h-270)/94)+.131*pattern._ease((h-361)/48)
        # Rebajar la copa interior debajo del hombro sin mover el codo.
        # El tejido de la manga vuelve al volumen de la ilustración en la salida.
        ajuste=1-pattern._ease((h-210)/47)
        c -= Vector((9., 10., 0.))*ajuste
        c.y -= 11*(1-pattern._ease((h-178)/21))
        # Salida de la manga por dentro del vivo inferior de la esclavina.
        sisa=pattern._ease((h-182)/40)*(1-pattern._ease((h-239)/57))
        c -= Vector((18., 29., 0.))*sisa
        taper *= 1-.237*ajuste
        # Recoger el exceso de vuelo en la parte baja sin encoger la fila del codo.
        taper *= 1-.092*pattern._ease((h-325)/45)*(1-pattern._ease((h-385)/19))
        return c + l*x + f*y, n, l, f, rx*taper, ry*taper

    def silk(self, h, angle, ring):
        c, n, l, f, rx, ry = ring
        gain = 1.78
        local, tint = pattern._silk_point(self.side, h, angle, (0, 0, rx/gain, ry/gain, 0))
        x, y, z = local[0]*self.side, -local[1], local[2]
        p = c + gain*(x*l + y*f + (z-h)*n)
        # Proyectar el frunce del dibujo en el borde curvo de la bocamanga.
        row = z - pattern._spline(pattern._SILK, h)[-1] * x
        return self.project(p), tint, row


def _sleeve(arm):
    """Construir tres islas de UV y unirlas en una sola manga."""
    s = arm.side
    steps = 72
    panels = [(0, -18, 11), (1, 11, 25), (2, 25, 54)]
    heights = ([177,179,181,184,188,194,199,204,209,214,218] +
               list(range(222,405,2)) + [405,407,410,413])
    cuts = [(h,arm.ring(h)) for h in heights]
    points, faces, uv, tints, chart = [], [], [], [], []
    borders = {}
    for panel, j0, j1 in panels:
        prev = None
        for i, (h, ring) in enumerate(cuts):
            row = []
            for j in range(j0, j1+1):
                angle = j*2*pi/steps
                p, fac, v = arm.silk(h, angle, ring)
                if j == j0 or j == j1:
                    borders.setdefault((i, j%steps), []).append(len(points))
                row.append(len(points))
                points.append(p)
                chart.append((j+18, i))
                uv.append(pattern._silk_uv(panel, s, v, angle))
                tints.append(a.shade('ffffff', fac))
            if prev is not None:
                pattern._join(faces, prev, row, False)
            prev = row

    for (_, j), pair in borders.items():
        if j == 3*steps//4:
            continue
        for k in range(4):
            left, right = pair[0]-k, pair[1]+k
            weight = 1.-pattern._ease(k/4.)
            light = [pattern._texel(*uv[i]) for i in (left,right)]
            target = tuple(min(x,y) for x,y in zip(*light))
            for i, c in zip((left, right), light):
                tints[i] = tuple(t*pattern._interp(1., u/max(.01,x), weight)
                                 for t,x,u in zip(tints[i], c, target))

    obj = a.mesh(pattern._sided('Seda · manga abullonada',s), points, faces,
                 uv=uv, colors=tints)
    # Conservar el punto de costura por esquina aun al soldar las islas
    # originales. La primera capa sigue leyendo el estampado de la lámina.
    layer = obj.data.uv_layers.new(name='Patrón')
    for k, loop in enumerate(obj.data.loops):
        layer.uv[k].vector = chart[loop.vertex_index]
    obj.data.uv_layers.active_index = 0
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    # Al soldar, mantener los pigmentos en las esquinas de cada patrón.
    source = bm.verts.layers.color['Tinta']
    colors = bm.loops.layers.color.new('Pincel')
    for v in bm.verts:
        for lp in v.link_loops:
            lp[colors] = v[source]
    bm.verts.layers.color.remove(source)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-7)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.color_attributes['Pincel'].name = 'Tinta'
    obj.data.color_attributes.active_color = obj.data.color_attributes['Tinta']
    obj.data.update()
    for j in (-18,18):
        edge = []
        for h, ring in cuts:
            p, _, _ = arm.silk(h, j*2*pi/steps, ring)
            edge.append((*p, .34 + .09*pattern._ease((h-330)/50)))
        seam = a.line(pattern._sided('Manga · costura',s), edge, '836861', sides=5, steps=1)
        # Tapar el hilo también donde entra en la vista de la copa.
        color = seam.data.color_attributes.new(name='Tinta', type='BYTE_COLOR', domain='POINT')
        begin = 22 if j < 0 else 8
        for k, point in enumerate(color.data):
            t = pattern._ease((k//5 - begin) / 3)
            point.color_srgb = (*a.mix('262239', '836861', t), 1.)


def _cuff(arm):
    """Conservar el galón, las vueltas y los botones del patrón original."""
    objs = (a.OUTPUT or bpy.context.scene.collection).objects
    before = set(objs)
    pattern._cuff(arm.side)
    c, n, l, f = arm.frame(arm.length)
    for ob in set(objs) - before:
        for v in ob.data.vertices:
            # Recuperar posición axial y radial del patrón torneado.
            q = v.co / a.SCALE
            p = Vector((q.x*arm.side, q.y, 1000.-q.z)) - pattern._WRIST
            u = p.dot(pattern._AX)
            x, y = p.dot(pattern._LAT), p.dot(pattern._FW)
            r = (x*x + y*y)**.5
            # La abertura salva los huesos de la muñeca sin ensanchar
            # el labio exterior del puño. El eje sigue el antebrazo.
            t = pattern._clamp(u/43.27)
            dist = (u-43.27)*1.595 - 1.8
            depth = -2.8*(1-t)
            radius = 32.2 + (r-17.)*(1.85 if r>17 else 1.02) + 3.6*(1-t)
            out = c + dist*n + depth*f + radius/r*(x*l + y*f)
            v.co = (out.x*arm.side/1000., -out.z/1000., out.y/1000.)
        ob.data.update()


def build():
    mold = json.loads((a.ROOT/'pack'/'molde'/'mujer.json').read_text())
    for side in (-1, 1):
        arm = _Arm(mold['joints'], side)
        _sleeve(arm)
        _cuff(arm)
