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
        # Asentar el borde de la vista dentro de la capa. Mantener el
        # contorno inferior y toda la costura posterior de la sisa.
        vista = _suelta((Y-1210)/75)*_suelta((np.abs(X)-71)/64)
        X *= 1-.058*vista
        Z = 14+(Z-14)*(1-.165*vista)
        # Holgura local bajo la clavícula al rotar el brazo hacia arriba.
        sisa_frente = np.exp(-((np.abs(X)-155)/28)**2 - ((Y-1250)/34)**2)
        Z += 22*sisa_frente*_suelta((Z-40)/30)
    # En perfil el delantero cae recto. Recoger el vuelo de la espalda
    # gradualmente, dejando margen para los glúteos y el muslo flexionado.
    vuelo = _suelta((h-352)/62)
    Z += vuelo*(5-.145*np.minimum(0, Z+10))
    X *= 1-.016*_suelta((h-401)/88)
    # Ajustar la diagonal del vuelo. Las tablas, su vuelta, la enagua y el
    # bordado comparten esta sección. Se conservan los dos radios principales.
    # La mitad trasera deja libre la vuelta de la enagua al caminar.
    atras = _suelta((6-Z)/55)
    Z += 12*vuelo*(1-.9*atras)
    trasero = Z-32
    diagonal = 2*X*trasero/(X**2+trasero**2+1)
    borde = _suelta((h-365)/85)
    margen = 1-atras*(1-.85*_suelta((h-452)/49))
    entalle = .132*borde*margen*((diagonal**2+.004)**.64-.004**.64)
    X *= 1-entalle
    Z -= trasero*entalle
    if nombre.startswith(('Falda · paño de la luna', 'Bordado ·')):
        # Mantener puntadas, cantos y nudos encima de las tablas. En la
        # cintura el paño entra debajo del jubón y recupera menos vuelo.
        holgura = 2.4+6*(1-_suelta((h-351)/35))+3.8*np.exp(-((h-397)/34)**2)
        radial = np.hypot(X,Z-centro)
        X += holgura*X/radial
        Z += holgura*(Z-centro)/radial
    if nombre.startswith('Broche'):
        X = 2.37*x
        Y += .62*(169-h)+1.53
        # Centrar el engaste delante de la gola. La punta inferior
        # oculta el arranque del nudo también de perfil.
        Z += 6.8+7.8*_suelta((h-164)/15)
    if nombre.startswith(('Corbatín · cola', 'Corbatín · filete')):
        # Pasar por encima del pecho y soltar las puntas hacia delante.
        Z += 29.8*_suelta((h-231)/28)
    elif nombre.startswith('Corbatín'):
        Z -= 6.91*_suelta((188-h)/19)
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
        # Una esclavina corta debe caer sobre la parte alta del brazo.
        # El extremo de la copa se recoge unas tallas y el forro lo acompaña.
        borde=_suelta((np.abs(x)-41)/64)
        X *= 1-.21*borde
        Z = 12+(Z-12)*(1-.177*borde)
        Y += (12-22*_suelta((h-197)/48))*borde
        # Alargar el frente de la gola sin doblar el faldón de la espalda.
        Y -= 4*_suelta((h-152)/18)*_suelta((201-h)/26)
        # Darle al remate exterior una caída recta sobre el brazo.
        caída = _suelta((np.abs(x)-47)/41)*_suelta((h-198)/36)
        Y -= 6*caída
        # Holgura para el delantero de la sisa cuando la clavícula gira.
        Z += 31*np.exp(-((Y-1256)/55)**2-((np.abs(X)-161)/61)**2)*_suelta((Z-39)/49)
        # Redondear la base trasera de la gola sobre los omóplatos.
        Z -= 12*np.exp(-((np.abs(X)-88)/40)**2 - ((Y-1330)/27)**2)*_suelta((-Z-17)/24)
        # Guiar el galón con dos quiebros cortos, uno a cada lado del brazo.
        ala = np.abs(x)
        sesgo = _suelta((h-192)/23)
        frente = _suelta((7-y)/15)
        Y -= 7*np.exp(-((ala-81)/12)**2)*frente*sesgo
        Y += 18*np.exp(-((ala-82)/17)**2)*_suelta((y-21)/17)*sesgo
        Y += 16*_suelta((ala-88)/29)*_suelta((h-212)/33)
        Z -= .29*(Z-12)*_suelta((ala-67)/33)*_suelta((h-180)/40)*frente
        Z -= 5*_suelta((h-180)/15)*np.exp(-((ala-43)/10)**2)*frente
        # Meter el ribete posterior en la costura de la gola. Durante la zancada
        # la clavícula lo levanta más que al raso de la esclavina.
        if nombre.startswith('Gola · solapa'):
            Y -= 16*_suelta(y/12)
    motivo = nombre.startswith(('Espalda · rosa', 'Espalda · lucero', 'Espalda · hilo de plata'))
    if motivo or nombre.startswith(('Esclavina', 'Hombrera')):
        # En la espalda recoger también el forro y el bordado sobre los omóplatos.
        recogido = _suelta((h-168)/58)*_suelta((y-6)/31)
        Z -= (.13+.26*_suelta((np.abs(x)-9)/37))*(Z-12)*recogido
        if motivo:
            Z -= 1.0
        if nombre.startswith('Esclavina · forro petróleo'):
            X *= .986
            Y -= 2.3
            Z = 12+(Z-12)*.954
            # Dejar hueco en la curva posterior durante la torsión de la marcha.
            Z += 3.5*_suelta((-Z-85)/45)*np.exp(-((np.abs(X)-100)/65)**2)
    return np.stack((X,-Z,Y), axis=1)*.001


def _galon(puntos):
    """Ajustar el ancho del galón sobre la copa y las dos caídas del hombro."""
    cintas = puntos.reshape(42, 8, 3)
    centro = (cintas[:, 3] + cintas[:, 4]) * .5
    tangente = np.gradient(centro, axis=0)
    def unidad(x):
        return x / np.maximum(np.linalg.norm(x, axis=1, keepdims=True), 1e-8)
    tangente = unidad(tangente)
    lado = cintas[:, -1] - cintas[:, 0]
    lado = unidad(lado - np.sum(lado*tangente, axis=1, keepdims=True)*tangente)
    # Alinear las secciones con el paño y conservar el relieve del bordado.
    w = np.array([-1,-.8,-.6,-.2,.21,.58,.76,1])[None,:,None]
    # El entalle ilustrado estrecha la cinta al caer por delante y detrás
    # del hombro. Conservar el ancho en la cresta para mantener el perfil.
    tramo = np.linspace(0, 11, len(cintas))
    cresta = _suelta((tramo-2.65)/1.75)*_suelta((8.45-tramo)/1.8)
    semiancho = .00543-.00120*cresta
    base = centro[:,None,:] + semiancho[:,None,None]*lado[:,None,:]*w
    return base.reshape(-1, 3)


def _aberturas(malla, costura):
    """Conservar la vista de tela bajo las dos sisas al levantar los brazos."""
    bm = bmesh.new()
    bm.from_mesh(malla)
    # La vista sube en la espalda para que, al levantarse la esclavina,
    # la abertura entre ésta y el cuello siga cubierta desde abajo.
    def limite(v):
        if costura:
            return 1.216
        return 1.315 + .024 * patron.ease((v.co.y-.008)/.032)
    fuera = [v for v in bm.verts if v.co.z > limite(v)]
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
    cantos = {}
    for obj in objetos:
        if obj in existentes:
            continue
        malla = obj.data
        puntos = np.empty(3*len(malla.vertices), dtype=np.float32)
        malla.vertices.foreach_get('co', puntos)
        nuevos = _ajustar(puntos.reshape(-1,3), obj.name, hombro)
        if obj.name.startswith('Esclavina · doble vivo'):
            cantos[np.sign(nuevos[:, 0].mean())] = nuevos[:96].copy()
        if obj.name.startswith('Esclavina · forro petróleo'):
            # Volver desde el vivo exterior para no abrir dos puntas bajo la copa.
            ala = np.sign(nuevos[:, 0].mean())
            vista = nuevos.reshape(8,96,3)
            costura = _suelta((np.abs(cantos[ala][:, 0])-.112)/.045)[:,None]
            espalda = _suelta((cantos[ala][:, 1]-.030)/.028)[:,None]
            vista[0] += .966*np.maximum(costura,espalda)*(cantos[ala]-vista[0])
            # La vuelta de la espalda se recoge por debajo del pico de la capa.
            t = np.linspace(0,1,len(vista))[:,None]
            doblez = espalda.T*_suelta((.133-np.abs(vista[:,:,0]))/.074)*np.sin(.8*np.pi*t)
            vista[:,:,1] -= .021*doblez
            vista[:,:,2] -= .012*doblez
        if obj.name.startswith('Hombrera · galón'):
            nuevos = _galon(nuevos)
        malla.vertices.foreach_set('co', np.ascontiguousarray(nuevos, dtype=np.float32).ravel())
        if obj.name.startswith(('Levita · cuerpo','Costadillos')):
            _aberturas(malla, obj.name.startswith('Costadillos'))
        malla.update()
