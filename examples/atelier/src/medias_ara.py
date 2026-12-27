"""Medias opacas de Aster, sobre la piel del molde femenino con tacones.

Los dos tubos se unen por arriba dentro de la falda. El corte inferior
queda unos centímetros por debajo del borde de los botines. La pieza viaja
con el calzado del pack, en la misma postura y con el mismo tacón de 55 mm.
"""
import json
from math import atan2

import numpy as np

import atelier
from piernas import _s, _silk, _hem, mix, shade


_TOBILLO = 160.0
_CINTURA = 824.0


def _molde():
    """Recuperar la topología de muslos, rodillas, pantorrillas y entrepierna."""
    ruta = atelier.ROOT/'pack'/'molde'/'tacon55'
    modelo = json.loads(ruta.with_suffix('.json').read_text())
    datos = np.asarray(modelo['xyz'])
    regiones = datos[:,0].astype(int)
    xyz = datos[:,1:]*1000
    # El molde une los muslos a unos 782 mm. Conservar el enlace de la
    # región pélvica evita una abertura bajo la falda al separar las piernas.
    incluir = np.isin(regiones, (7,8)) | (
        np.isin(regiones, (2,3,9)) & (xyz[:,1]>80) & (xyz[:,1]<900))
    caras = []
    with ruta.with_suffix('.obj').open() as archivo:
        for linea in archivo:
            if not linea.startswith('f '):
                continue
            f = tuple(int(v.split('/')[0])-1 for v in linea.split()[1:])
            if all(incluir[i] for i in f):
                caras.append(f)
    return xyz, caras


def _subdividir(xyz, caras):
    """Nueve cuadros por cara. Compartir índices a ambos lados de cada borde."""
    ids, puntos, paños = {}, [], []
    for a,b,c,d in caras:
        cuadro = []
        for v in range(4):
            for u in range(4):
                pesos = ((a,(3-u)*(3-v)),(b,u*(3-v)),(c,u*v),(d,(3-u)*v))
                clave = tuple(sorted((i,w) for i,w in pesos if w))
                if clave not in ids:
                    ids[clave] = len(puntos)
                    puntos.append(sum(xyz[i]*w for i,w in clave)/9)
                cuadro.append(ids[clave])
        for j in (0,4,8):
            for i in range(j,j+3):
                paños.append((cuadro[i],cuadro[i+1],cuadro[i+5],cuadro[i+4]))
    return np.asarray(puntos), np.asarray(paños)


def _envolver(xyz, caras):
    """Suavizar el tricot conservando un margen exterior sobre cada rótula."""
    # Cada arista interior aparece en ambos sentidos. Para el promedio,
    # cada vecino aporta el mismo peso en las zonas de topología irregular.
    origen = caras.ravel()
    fin = np.roll(caras,-1,axis=1).ravel()
    valencia = np.bincount(origen)[:,None]

    def media(p):
        return np.stack([np.bincount(origen, v[fin]) for v in p.T],axis=1)/valencia

    p = xyz.copy()
    for _ in range(3):
        p += .55*(media(p)-p)
    delta = p-xyz
    # No recortar el perfil de la pierna donde cambia la densidad de la piel.
    p = xyz + delta/np.maximum(1,np.linalg.norm(delta,axis=1,keepdims=True)/.94)
    a,b,c,d = p[caras].transpose(1,0,2)
    normales = np.cross(c-a,d-b)
    normales /= np.maximum(1.e-8,np.linalg.norm(normales,axis=1,keepdims=True))
    n = np.zeros_like(p)
    for borde in caras.T:
        np.add.at(n,borde,normales)
    for _ in range(2):
        n += media(n)
    n /= np.maximum(1.e-8,np.linalg.norm(n,axis=1,keepdims=True))
    # Ceder en el tobillo para pasar por debajo del forro de la caña.
    margen = np.interp(p[:,1], [160,200,230,310,475,550,725,824],
                       [1.8,2.0,2.5,2.6,2.85,2.75,2.9,2.7])
    # En el pliegue interior del muslo el tejido salva las caras diagonales
    # de la piel. En el puente central desciende en lugar de inflarse hacia
    # la cara opuesta, de modo que los dos lados de la media no se cruzan.
    x,y,_ = p.T
    centro = np.interp(np.abs(x),[23,39],[1,0])*np.interp(y,[765,790],[0,1])
    margen += 2*np.exp(-((y-762)/10)**2-((np.abs(x)-49)/18)**2)
    tejido = p + margen[:,None]*n
    puente = xyz + np.stack((n[:,0]*.45,n[:,1]*.35-2.3,n[:,2]*.35),axis=1)
    return tejido + centro[:,None]*(puente-tejido)


def _cortar(p, caras):
    """Bordes horizontales abiertos. Conservar los puntos en común de cada corte."""
    puntos = list(p)
    cortes = {}
    for altura,signo in ((_TOBILLO,1),(_CINTURA,-1)):
        salida = []
        for f in caras:
            nuevos = []
            for j,b in enumerate(f):
                a = f[j-1]
                x,y = puntos[a],puntos[b]
                da,db = signo*(x[1]-altura),signo*(y[1]-altura)
                if da*db<0:
                    clave = (min(a,b),max(a,b))
                    if clave not in cortes:
                        cortes[clave] = len(puntos)
                        puntos.append(x+(y-x)*(da/(da-db)))
                    nuevos.append(cortes[clave])
                if db>=0:
                    nuevos.append(b)
            if len(nuevos)>2:
                salida.append(nuevos)
        caras = salida
    usados = sorted({i for f in caras for i in f})
    indices = {v:i for i,v in enumerate(usados)}
    return np.asarray([puntos[v] for v in usados]), [tuple(indices[i] for i in f) for f in caras]


# Altura y centro de las secciones del molde, radios lateral y sagital, y
# coordenada vertical en la ilustración para el brillo y la sombra de la falda.
_LUZ = np.array([
    (160,166,25,24,31,900), (225,164,21,30,35,866),
    (265,162,18,36,41,831), (310,158,16,44,47,782),
    (360,155,17,52,53,736), (390,153,19,52,54,712),
    (435,148,23,52,53,675), (464,142,31,52,51,656),
    (489,135,43,52,53,643), (510,129,51,53,55,627),
    (555,120,55,54,59,601), (605,114,56,59,66,566),
    (655,109,55,68,75,533), (680,107,56,73,77,517),
    (720,103,55,80,80,492), (760,99,49,83,82,467),
    (824,97,23,86,98,430),
])


def _color(p):
    cx,cz,rx,rz,h = (np.interp(p[:,1],_LUZ[:,0],col) for col in _LUZ.T[1:])
    tintes = []
    for (x,y,z),ux,uz,r,d,cota in zip(p,cx,cz,rx,rz,h):
        a = atan2((abs(x)-ux)/r, (z-uz)/d)
        # La trama del molde no tiene anillos coincidentes con el vuelo.
        # Difuminar el borde de la sombra para que no marque los polígonos.
        lado = 1 if x>0 else -1
        borde = _hem(a)
        if abs(cota-borde)<10:
            luz = _silk(a,max(cota,borde+.52),lado)
            sombra = _silk(a,min(cota,borde-.52),lado)
            color = mix(sombra,luz,_s(borde-10,borde+10,cota))
        else:
            color = _silk(a,cota,lado)
        color = mix(color,'1e1b2e',.81*_s(712,792,y))
        # Oclusión bajo el ribete y tenue luz de borde sobre la abertura.
        color = shade(color, .63+.37*_s(209,235,y))
        tintes.append(color)
    return tintes


def build():
    """Crear las medias en coordenadas Blender (x,-z,y), en metros."""
    p,caras = _subdividir(*_molde())
    p,caras = _cortar(_envolver(p,caras),caras)
    x,y,z = p.T/(1000*atelier.SCALE)
    atelier.mesh('Medias · índigo',np.stack((x,-z,1000-y),axis=1),
                 caras,colors=_color(p),recalc=False)
