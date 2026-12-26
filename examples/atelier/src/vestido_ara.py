"""Adaptación tridimensional del patronaje de Aster al molde femenino de Ara.

Las estaciones de patronaje se expresan en mm, en el sistema nativo de Ara.
Cada estación conserva la posición de las costuras y las diferencias de altura
entre el tejido principal, los galones, los bordados y los botones.
"""
import json

import bmesh
import bpy
import numpy as np

import atelier
import vestuario as patron


# Fila de la lámina, altura de Ara, mm por píxel lateral, origen de profundidad
# de la lámina y de Ara, escalas de delantero y espalda, radio en mm y corrección
# de curvatura de la sección. El entalle se desplaza hacia delante en la cintura.
_CORTES = np.array([
    (141, 1358.7, 3.32,   8.,    17, 2.65, 2.64,  75, .40),
    (150, 1347.4, 3.94,   8.,    17, 2.72, 2.78,  87, .43),
    (157, 1338.6, 4.29,   8.,    17, 2.72, 2.89, 103, .47),
    (165, 1328.8, 3.74,   7.,    17, 2.81, 2.87, 117, .44),
    (175, 1311.7, 2.92,   6.,    19, 2.48, 2.79, 147, .47),
    (190, 1283.6, 2.67,   4.,    21, 2.34, 2.67, 173, .54),
    (201, 1252.7, 2.66,   2.,    22, 2.23, 2.66, 172, .57),
    (215, 1216.0, 2.65,  -1.,    26, 2.08, 2.49, 170, .56),
    (227, 1184.1, 2.58,  -4.,    29, 2.04, 2.26, 163, .54),
    (237, 1167.0, 2.53,  -6.,    33, 2.07, 2.14, 159, .55),
    (247, 1148.8, 2.51,  -8.,    36, 2.02, 2.04, 153, .50),
    (256, 1131.1, 2.49, -10.,    41, 1.98, 1.98, 145, .44),
    (264, 1114.2, 2.54, -12.,    49, 1.98, 2.07, 139, .39),
    (280, 1082.7, 2.62, -14.,    55, 2.13, 2.00, 134, .35),
    (289, 1064.3, 2.68, -14.,    57, 2.11, 2.00, 131, .35),
    (302, 1040.2, 2.88, -15.,    57, 2.15, 2.12, 127, .35),
    (315, 1014.0, 2.97, -15.5,   56, 2.18, 2.18, 129, .35),
    (326,  993.0, 2.95, -15.65,  54, 2.28, 2.28, 139, .35),
    (338,  969.8, 2.81, -14.65,  50, 2.26, 2.26, 157, .35),
    (353,  940.2, 2.66, -12.65,  44, 2.17, 2.17, 170, .35),
    (375,  900.0, 2.51,  -9.95,  30, 2.17, 2.17, 187, .34),
    (393,  866.2, 2.44,  -8.34,  21, 2.15, 2.15, 200, .31),
    (418,  818.0, 2.35,  -6.74,  19, 2.05, 2.05, 218, .25),
    (443,  769.0, 2.29,  -5.2,   19, 2.00, 2.00, 234, .19),
    (475,  710.8, 2.24,  -3.5,   21, 1.97, 1.97, 255, .11),
    (499,  663.0, 2.22,  -2.6,   20, 1.98, 1.98, 270, .08),
    (526,  610.0, 2.23,  -2.55,  20, 2.02, 2.02, 282, .07),
])


def _suelta(t):
    u = np.clip(t, 0, 1)
    return u*u*(3-2*u)


def _curvar(valor, cota, radio):
    """Redondear el encuentro de dos superficies tangentes sin formar un pico."""
    margen = np.maximum(0, radio-np.abs(valor-cota))
    return np.minimum(valor,cota)-margen*margen/(4*radio)


def _perfil(h):
    """Interpolar las secciones de la prenda con tangentes continuas."""
    perfil = _CORTES[:, 1:]
    cortes = _CORTES[:, 0]
    i = np.clip(np.searchsorted(cortes, h)-1, 0, len(cortes)-2)
    j = i+1
    tangentes = np.gradient(perfil, cortes, axis=0)
    delta = (cortes[j]-cortes[i])[:, None]
    t = (h-cortes[i])[:, None]/delta
    u = _suelta(t)
    valores = ((1-u)*perfil[i] + u*perfil[j] +
               delta*t*(1-t)*((1-t)*tangentes[i]-t*tangentes[j]))
    return valores.T


def _ajustar(p, nombre, hombro):
    """Remontar el vuelo de la esclavina sobre el húmero inclinado de Ara."""
    x, y, h = p.T / atelier.SCALE
    h = 1000-h
    altura, ancho, origen, centro, frente, dorso, radio, curva = _perfil(h)
    X = x*ancho
    Y = altura
    profundidad = origen-y
    forma = 1+curva*np.minimum(1, (X/radio)**2)
    Z = centro+profundidad*forma*np.where(profundidad > 0, frente, dorso)
    # La base del cuello del molde crece más hacia las escápulas que
    # hacia la clavícula. La vista interior acompaña esa asimetría.
    cuello = _suelta((np.abs(x)-7)/15)*_suelta((176-h)/16)
    Z -= 17*cuello
    X *= 1+.089*cuello
    Y += 4.1*cuello*_suelta((h-144)/10)
    if nombre.startswith('Gola') and not nombre.startswith('Gola · solapa'):
        # El pie del cuello se queda en el escote. Solo sube el borde superior.
        lift = _suelta((164-h)/20)
        Y += 25*lift-14*_suelta((h-150)/9)
        X *= 1-.085*lift
        Z = 12+(Z-12)*(1-.05*lift)
    if nombre.startswith(('Levita · cuerpo', 'Costadillos')):
        # Dar holgura a la sisa posterior. El extremo de la escápula
        # sobresale ligeramente respecto del cilindro del brazo.
        sisa = np.exp(-((Y-1250)/36)**2)*_suelta((np.abs(X)-121)/34)
        Z -= 12*sisa*_suelta((10-Z)/46)
    if nombre.startswith('Broche'):
        X = 2.02*x
        Y += .48*(169-h)
    if nombre.startswith(('Esclavina', 'Hombrera', 'Gola · solapa')):
        lateral = np.abs(x)-65
        avance = h-195
        peso = _suelta((np.abs(x)-42)/34)*_suelta((h-160)/14)
        Xh = hombro[0]+12+2.23*lateral+.83*avance
        Yh = hombro[1]+21+.99*lateral-2.04*avance
        Zh = hombro[2]+2.99*(7-y)+.10*avance
        cresta = np.exp(-((h-172)/17)**2)
        Y += 15.5*cresta*_suelta((np.abs(x)-18)/23)
        Yh -= 6.3*cresta
        # Suavizar la pendiente entre la base del cuello y la copa.
        union = _suelta((np.abs(x)-23)/51)*_suelta((h-157)/17)
        peso_x = peso + (union-peso)*cresta
        X = X*(1-peso_x)+np.copysign(Xh,x)*peso_x
        Y = Y*(1-peso)+Yh*peso
        Z = Z*(1-peso)+Zh*peso
        # El empalme deja una pendiente continua entre la clavícula y
        # la parte alta del brazo sin una cornisa sobre la costura.
        lateral = np.abs(x)-24
        union = _suelta((182-h)/7)
        Xc = _curvar(np.abs(X),113.5+1.20*lateral,12)
        Yc = _curvar(Y,1343-.18*lateral,6)
        # Evitar que la tela forme una visera en la espalda al ensanchar
        # la gola sobre los trapecios.
        fondo = 88+1.5*(h-158)
        Zc = np.copysign(_curvar(np.abs(Z-13),fondo,25),Z-13)+13
        X += union*(np.copysign(Xc,x)-X)
        Y += union*(Yc-Y)
        Z += union*(Zc-Z)
        # Holgura sobre la cabeza del húmero al dejar caer el brazo.
        Y += 6.8*np.exp(-((Y-1340)/24)**2)*_suelta((np.abs(X)-79)/42)
        if nombre.startswith('Esclavina · forro petróleo'):
            Z -= 4.8*_suelta((Z-57)/32)
    return np.stack((X,-Z,Y), axis=1)*.001


def _aberturas(malla, costura):
    """Cortar las sisas bajo la copa de las mangas y abrir cuello y cintura."""
    bm = bmesh.new()
    bm.from_mesh(malla)
    fuera = []
    for vert in bm.verts:
        x, y, h = vert.co*1000
        if costura:
            eliminar = h>1216
        else:
            lateral = .736*(abs(x)-156) + .677*(h-1271)
            radio = np.hypot(lateral,(y+21)*.90)
            eliminar = (h>1315 or (abs(x)>122 and h>1198 and radio<41))
        if eliminar:
            fuera.append(vert)
    bmesh.ops.delete(bm, geom=fuera, context='VERTS')
    bmesh.ops.delete(bm, geom=[e for e in bm.edges if e.is_wire], context='EDGES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    if not costura:
        for cara in list(bm.faces):
            if len(cara.verts) > 4:
                bm.faces.remove(cara)
    bm.to_mesh(malla)
    bm.free()


def build():
    """Generar el vestido sobre el molde de Ara, en metros y con Z hacia arriba."""
    molde = json.loads((atelier.ROOT/'pack'/'molde'/'mujer.json').read_text())
    hombro = np.asarray(molde['joints']['upperarm01.L____head'])*1000
    objetos = (atelier.OUTPUT or bpy.context.scene.collection).objects
    existentes = set(objetos)
    patron.build()
    patron.grid('Gola · entretela', [-1,1], patron.seq(12,.12,.99),
                lambda s,t: (patron.neck(s,.075,t,-.7), patron.INK))
    for obj in objetos:
        if obj in existentes:
            continue
        malla = obj.data
        puntos = np.empty(3*len(malla.vertices), dtype=np.float32)
        malla.vertices.foreach_get('co', puntos)
        nuevos = _ajustar(puntos.reshape(-1,3), obj.name, hombro)
        malla.vertices.foreach_set('co', np.ascontiguousarray(nuevos, dtype=np.float32).ravel())
        if obj.name.startswith(('Levita · cuerpo','Costadillos')):
            _aberturas(malla, obj.name.startswith('Costadillos'))
        malla.update()
