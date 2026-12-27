"""Botines de Aster sobre el molde femenino de Ara para un tacón de 55 mm.

La capellada, los cercos y los herrajes proceden de la misma horma que en
el estudio de vestuario. Aquí se adapta esa superficie a las secciones del
molde tacon55.obj. El paquete sólo necesita el par de botines.
"""
from functools import lru_cache
from math import pi
import bmesh
import bpy
import atelier
from piernas import _Boot, _profile, _s, _gauss


# Cota en la horma, elevación, centro X del tobillo, fondo Z y escalas de la
# sección transversal (mm). El plano del suelo corresponde a la cota 1000.
_SECCIONES = [
    (863, 232.0, 163.8, 20.7, 2.10, 1.92),
    (875, 210.0, 164.7, 21.3, 2.06, 1.90),
    (889, 186.0, 165.8, 22.6, 2.01, 1.95),
    (899, 169.0, 166.0, 24.7, 1.99, 1.96),
    (910, 150.0, 165.8, 27.5, 1.94, 1.94),
    (919, 134.0, 165.9, 29.8, 1.86, 2.00),
    (931, 113.0, 167.7, 26.7, 1.82, 2.04),
    (940,  95.0, 169.1, 25.3, 1.83, 2.02),
    (949,  75.0, 170.2, 24.7, 1.91, 2.00),
    (955,  60.0, 171.1, 24.7, 1.96, 2.00),
    (960,  51.5, 171.8, 24.7, 2.00, 2.00),
    (967,  41.0, 172.0, 24.7, 2.00, 2.00),
    (975,  30.0, 172.0, 24.7, 2.00, 2.00),
    (983,  20.0, 172.0, 24.7, 2.00, 2.00),
    (992,   9.5, 172.0, 24.7, 2.00, 2.00),
    (1000,  0.0, 172.0, 24.7, 2.00, 2.00),
]


@lru_cache(maxsize=4096)
def _seccion(h):
    return _profile(_SECCIONES, h)


class _BotinAra(_Boot):
    def world(self, local):
        u, v, h = local
        y, x0, centro, ancho, fondo = _seccion(h)
        # El empeine del molde sube por delante del eje de la tibia. La
        # puntera se prolonga y gira al interior hasta cubrir el dedo mayor.
        z = centro - v*fondo + 8*_s(30,73,-v)
        pala = _s(934,963,h)
        x0 += pala*(.56*_gauss(z,42,31) - 9.1*_s(66,133,z) + 4.3*_s(145,182,z))
        ancho += pala*(.47*_s(8,62,z) - .35*_s(77,133,z) - .06*_s(132,170,z))
        y += 3.7*_gauss(z,86,38)*_gauss(h,958,13)*_s(995,983,h)
        # Elevar la pala por encima del cerco. La pendiente anterior también
        # engrosaba la franja de latón al pasar por los lados de la puntera.
        y += 9*_s(77,166,z)*_s(13,30,y)*_s(76,29,y)
        x = self.side*(x0 + ancho*u)
        # atelier.mesh convierte a metros al construir la malla. De Ara,
        # con Y arriba y frente +Z, se pasa a Blender mediante (x,-z,y).
        unidad = 1000*atelier.SCALE
        return x/unidad, -z/unidad, 1000-y/unidad

    def upper(self):
        antes = set(bpy.data.objects)
        super().upper()
        obj, = set(bpy.data.objects) - antes
        # La caña se deja abierta por el borde interior del ribete. El
        # algoritmo de ajuste conserva así la piel de la pierna en la boca.
        bm = bmesh.new()
        try:
            bm.from_mesh(obj.data)
            tapa, = [f for f in bm.faces if len(f.verts)==len(self.angles)]
            bm.faces.remove(tapa)
            bm.to_mesh(obj.data)
            obj.data.update()
        finally:
            bm.free()

    def _belt(self, a, z, b=0, metal=False):
        # Subir unos 6 mm la correa y estrecharla junto con sus herrajes.
        return super()._belt(a, .88*z - 3.4, b, metal)

    def _buckle(self, x, z, b):
        # El molde de Ara amplía el fondo del tobillo. Acortar el arco del
        # marco y abombar solo la cara vista, conservando el asiento y ojales.
        a = pi/2 + x/23.5
        relieve = (.61 + .95*_s(0, 1, b))*_gauss(x, 0, 5)
        return self._belt(a, z, b + 1.19 + relieve, metal=True)

    def heel(self):
        antes = set(bpy.data.objects)
        super().heel()
        obj, = set(bpy.data.objects) - antes
        # Reflejo violeta en el cuero. La tapa de goma y la unión con la
        # suela conservan la sombra oscura del tacón original.
        tintas = obj.data.color_attributes['Tinta'].data
        for vert, tinta in zip(obj.data.vertices, tintas):
            altura = 1000*vert.co.z
            luz = .16*_s(4, 11, altura)*_s(56, 42, altura)
            tinta.color_srgb = (*atelier.mix(tinta.color_srgb, '74728d', luz), 1.)


def build():
    """Par de zapatos para el slot feet, body female, heel 0.055."""
    for signo, lado in ((1, "Izq"), (-1, "Der")):
        _BotinAra(signo, lado).build()
