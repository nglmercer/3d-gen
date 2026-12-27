"""Estudio de mangas, puños y guantes de Aster. Coordenadas del taller."""
from math import pi, sin, cos, exp, atan2, asin
from mathutils import Vector
from atelier import mesh, line, mix, shade, sample

TAU = 2*pi
INK = '262036'
BROWN = '6c5150'


def _clamp(t):
    return max(0., min(1., t))


def _ease(t):
    u = _clamp(t)
    return u*u*(3.-2.*u)


def _interp(a, b, t):
    return a + (b-a)*t


def _spline(table, h):
    """Interpolación cúbica con puntos de control no equidistantes."""
    if h <= table[0][0]:
        return table[0][1:]
    if h >= table[-1][0]:
        return table[-1][1:]
    i = next(j for j in range(len(table)-1) if table[j+1][0] >= h)
    a,b,c,d = (table[max(0,min(len(table)-1,i+j))] for j in (-1,0,1,2))
    delta = c[0]-b[0]
    t = (h-b[0])/delta
    t2 = t*t
    return tuple(B + (C-B)*t2*(3.-2.*t) +
                 (C-A)*delta/(c[0]-a[0])*t*(1.-t)*(1.-t) -
                 (D-B)*delta/(d[0]-b[0])*t2*(1.-t)
                 for A,B,C,D in zip(a[1:],b[1:],c[1:],d[1:]))


def _join(faces, a, b, close=True):
    for j in range(len(a) if close else len(a)-1):
        k = (j+1) % len(a)
        faces.append((a[j], a[k], b[k], b[j]))


def _mirror(v, s):
    return (v[0]*s,v[1],v[2])


def _sided(name, s):
    return name + (' · Izq' if s > 0 else ' · Der')


# Altura, centro lateral y sagital, radios, inclinación hacia la muñeca.
_SILK = [
    (177,61.5,7,3.8,4.22,0), (181,62.2,7,10.,11.,0), (188,64.2,7,16,17.85,0),
    (196,65.8,7,19.2,20.4,0), (220,75,8,22,24,0), (238,78,9.4,21.65,23.7,0),
    (251,79.3,11.8,21.5,23.0,0), (267,81.0,15.5,21.65,23.3,0),
    (286,85.6,19.9,22.2,23.55,0), (301,89.5,22.8,22.3,24.2,0),
    (315,94.8,25.2,23.6,25.2,0), (330,101.1,27.4,26.45,28.3,0),
    (348,108.2,30.2,30.9,33.4,0), (361,113.55,31,34.0,36,0),
    (368,115.45,31.3,34.35,36.2,.008), (378,116.4,31.35,32.35,34.1,.038),
    (386,117.6,31.4,29.8,31.4,.113), (394,119.4,31.35,25.65,27.3,.219),
    (399.5,121.55,31.2,20.5,22.,.334), (405,123.2,31,15.7,16.8,.428),
    (409,124.9,31,14,14.8,.428), (413,126.65,31,12.2,13.6,.428),
]

# Islas de tela. Cada fila limita las u de una costura a la otra en la
# lámina, sin incluir contornos, piel, forro, metal o fondo blanco.
_FRONT_L = [
    (239,294,304),(246,294,309),(255,287,314),(263,283,318),
    (270,282,320),(285,286,325),(300,291,330),(315,295,336),
    (330,298,346),(345,301,357),(358,305,365),(366,306,368),
    (374,307,366),(386,309,363),(395,313,359),(398,316,352),
    (403,321,337),(407,327,330)]
_FRONT_R = [
    (239,142,150),(246,138,152),(255,131,156),(263,126,161),
    (270,122,161),(285,116,157),(300,111,152),(315,103,147),
    (330,94,143),(345,83,139),(358,73,137),(366,68,137),
    (374,68,136),(386,72,133),(395,75,128),(398,78,125),
    (403,96,120),(407,104,112)]
_BACK_L = [
    (243,1223,1230),(250,1212,1231),(260,1197,1233),(266,1193,1232),
    (280,1188,1228),(300,1182,1222),(320,1176,1217),(335,1166,1213),
    (350,1155,1210),(360,1148,1209),(368,1145,1208),(381,1147,1207),
    (392,1149,1202),(398,1151,1198),(404,1166,1192),(407,1173,1187)]
_BACK_R = [
    (243,1353,1359),(250,1351,1368),(260,1348,1382),(266,1347,1386),
    (280,1350,1389),(300,1355,1394),(320,1361,1402),(335,1366,1414),
    (350,1370,1424),(360,1372,1434),(368,1373,1437),(381,1374,1435),
    (392,1380,1432),(398,1386,1430),(404,1394,1415),(407,1399,1410)]
_SIDE = [(257,924,965),(277,925,966),(319,928,972),(340,926,982),
         (365,922,990),(383,923,987),(393,931,981),(396,940,969)]


def _silk_uv(panel, s, h, angle):
    if panel == 1:
        tab, pos = _SIDE, -cos(angle)
    elif panel == 2:
        tab, pos = (_BACK_L if s>0 else _BACK_R), -s*sin(angle)
    else:
        tab, pos = (_FRONT_L if s>0 else _FRONT_R), s*sin(angle)
    if panel != 1:
        # Compensar la compresión de una proyección cilíndrica en la sisa.
        k=.40*_ease(-sin(angle))
        pos=_interp(pos,asin(pos)*.55,k)
    if panel==1 and h<285:
        h+=13.*_ease((285-h)/39.)
    if h < 264:
        h += (14.-3.*sin(angle) + 1.6*cos(5.*angle))*_ease((266-h)/46.)
    row = max(tab[0][0], min(h, tab[-1][0]))
    low, high = _spline(tab, row)
    return _interp(low,high,.5+.5*pos), row


def _dart(t, center, width):
    delta = atan2(sin(t-center),cos(t-center))
    return exp(-(delta/width)**2)


def _silk_point(s, h, a, section):
    x,y,rx,ry,rake = section
    # Bajo el canesú las caídas del raso se abren, giran por el codo
    # y convergen en los frunces del puño.
    u = _ease((h-258)/94)
    w = _ease((h-214)/40) * (1-_ease((h-365)/37))
    pressure = _ease((h-330)/40) * (1-_ease((h-386)/24))
    valley = (
        2.1*_dart(a,.5-1.24*u,.18) + 1.27*_dart(a,-.47+.17*u,.175) +
        1.95*_dart(a,.83-.51*u,.16) + 1.1*_dart(a,1.48+.35*u,.19) +
        1.45*_dart(a,2.06+.33*u,.25) + 2.3*_dart(a,2.94+.51*u,.17) +
        1.53*_dart(a,3.8-.22*u,.21) + 1.31*_dart(a,-1.7+.2*u,.19))
    compression = a + .085*sin(a*3.+s*.34) + .16*sin((h-344)/24+a*2.)
    pleats = .78*cos(9*compression+.9) - 1.22*cos(6*compression+.2) + .4*cos(15*compression)
    relief = w*(.52-valley+.54*cos(5*a+u*1.6)) + pressure*pleats
    xoff = sin(a)*(rx+relief)
    drape = pressure*(1.24*cos(5*a+.43) + .68*sin(7*a+.62))
    z = h-rake*xoff+drape
    edge = 220+21*max(0,sin(a))+11*max(0,-cos(a))
    fac = 1-.115*(1-_ease((h-edge)/16))-.15*_ease((h-392)/14)
    fac *= 1-.035*w*valley + .03*pressure*pleats
    fac *= 1-.045*_dart(a,-pi/2,.78)
    return (s*(x+xoff),y-cos(a)*(ry+relief),z), fac


def _texel(u,v):
    """Misma lectura bilineal que la textura de la escena en Blender."""
    x,y=int(u),int(v)
    top=mix(sample(x,y),sample(x+1,y),u-x)
    bottom=mix(sample(x,y+1),sample(x+1,y+1),u-x)
    return mix(top,bottom,v-y)


def _sleeve(s):
    vs,fs,uv,tints=[],[],[],[]
    # División por costuras para que las pinceladas no se estiren
    # sobre el canto exterior del brazo.
    steps = 96
    sections = [(0,-24,15),(1,15,33),(2,33,72)]
    heights = [177,179,181,184,188,194,199,204,209,214,218] + list(range(222,347,2)) + list(range(348,406,2)) + [405,407,410,413]
    borders = {}
    for panel,j0,j1 in sections:
        prev = None
        for i,h in enumerate(heights):
            sec = _spline(_SILK,h)
            row = []
            for j in range(j0,j1+1):
                a = j*TAU/steps
                p, fac = _silk_point(s,h,a,sec)
                coord = _silk_uv(panel,s,p[2],a)
                if j in (j0,j1):
                    borders.setdefault((i,j%steps),[]).append(len(vs))
                row.append(len(vs))
                vs.append(p)
                uv.append(coord)
                tints.append(shade('ffffff',fac))
            if prev is not None:
                _join(fs,prev,row,False)
            prev=row
    # Igualar el valor de la seda en los bordes de islas.
    for (_,j), pair in borders.items():
        if j == steps*3//4: continue
        for k in range(5):
            ia,ib=pair[0]-k,pair[1]+k
            weight=1.-_ease(k/5.)
            light=[_texel(*uv[i]) for i in (ia,ib)]
            target=tuple(min(a,b) for a,b in zip(*light))
            for i,c in zip((ia,ib),light):
                tints[i]=tuple(t*_interp(1.,u/max(.01,x),weight) for t,x,u in zip(tints[i],c,target))
    obj=mesh(_sided('Seda · manga abullonada',s),vs,fs,uv=uv,colors=tints)
    # La textura conserva sus islas por esquina. Soldar los patrones
    # asegura una superficie continua entre los tres paños.
    import bmesh
    bm=bmesh.new()
    bm.from_mesh(obj.data)
    # Conservar el matiz de cada patrón por esquina al soldar la costura.
    point=bm.verts.layers.color['Tinta']
    loops=bm.loops.layers.color.new('Pincel')
    for v in bm.verts:
        for lp in v.link_loops:
            lp[loops]=v[point]
    bm.verts.layers.color.remove(point)
    bmesh.ops.remove_doubles(bm,verts=bm.verts[:],dist=1e-7)
    ends=bmesh.ops.holes_fill(bm,edges=[e for e in bm.edges if e.is_boundary],sides=steps)
    layer=bm.loops.layers.uv.active
    for f in ends['faces']:
        coord=f.loops[0][layer].uv.copy()
        for lp in f.loops:
            lp[layer].uv=coord
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces[:])
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.color_attributes['Pincel'].name='Tinta'
    obj.data.color_attributes.active_color=obj.data.color_attributes['Tinta']
    obj.data.update()
    for j in (-24,24):
        edge=[]
        for h in heights:
            p,_ = _silk_point(s,h,j*TAU/steps,_spline(_SILK,h))
            edge.append((*p,.34+.09*_ease((h-330)/50)))
        line(_sided('Manga · costura',s),edge,'836861',sides=5,steps=1)


# Marco ortonormal local del puño. El contorno sigue el eje del antebrazo.
_AX=Vector((.391,0,.9204)).normalized()
_LAT=Vector((_AX.z,0,-_AX.x))
_FW=Vector((0,-1,0))
_WRIST=Vector((123.65,31,406.6))


def _radial(a):
    return _LAT*sin(a) + _FW*cos(a)


def _metal(t):
    val = .58+.23*cos(2*t-1.4)+.24*cos(4*t+1.0)
    col = mix('a76535','ffda81',val)
    return mix(col,'fff9d0',.84*abs(cos(3*t-.8))**18)


def _rim(a):
    # Cortes en arco del satén en torno al antebrazo.
    return -3.08*cos(a)**2+.51*sin(2.*a)


def _cuff(s):
    # Forro / vuelto superior / galón / paño / galón / vuelto inferior.
    profile = [
        (4,14.2,'332843'),(-.12,16.6,'302033'),(-1.3,17.65,INK),
        (-1.35,18.25,INK),(-.62,18.66,INK),(-.42,18.83,.81),
        (.18,19.08,1.16),(1.17,19.15,1.12),(3.02,18.88,.98),
        (3.46,18.74,BROWN),(4.05,18.46,INK),(4.99,18.16,'p'),
        (9.0,17.37,'p'),(18.62,16.5,'p'),(27.86,16,'p'),
        (34.3,16.23,'p'),(36.8,16.52,'p'),(37.47,16.78,INK),
        (37.91,16.9,BROWN),(38.36,17.12,1.18),(39.35,17.3,1.05),
        (41.64,17.64,.96),(42.01,17.59,.82),(42.38,17.44,INK),
        (43.18,17.15,INK),(43.27,14.28,'291f35'),(42.82,13.03,INK),
        (41.4,12.3,'21172c'),(34.1,11.86,'261d34')]
    n=64
    vs,fs,colors=[],[],[]
    prev=None
    for z,r,tint in profile:
        row=[]
        for j in range(n):
            a=j*TAU/n
            p=_WRIST+(z+_rim(a))*_AX+r*_radial(a)
            if tint=='p':
                g = .33+.225*cos(a-.3)+.15*cos(a*3-.8)+.08*cos(5*a+.9)
                c = mix('1e1c31','4e4668',g)
                # Reflejo del satén con un filo suave que acompaña la vuelta.
                hilo = abs(cos(3*a+.19-.011*z))**12
                c = mix(c,'8b7897',.26*hilo)
                c = shade(c,1-.24*exp(-((z-4.)/5.)**2)-.12*exp(-((z-38.)/6.)**2))
            elif isinstance(tint,float):
                c=shade(_metal(a),tint)
            else:
                c=tint
            row.append(len(vs))
            vs.append(_mirror(p,s))
            colors.append(c)
        if prev is not None:
            _join(fs,prev,row)
        else:
            first=row
        prev=row
    _join(fs,prev,first)
    mesh(_sided('Bocamanga · paño y galón',s),vs,fs,colors=colors)
    for z,r in [(11.65,17.1),(29.25,16.1)]:
        _stud(s,z,r)


def _stud(s,z,r):
    a=.917
    axis=_radial(a)
    tangent=_radial(a+pi/2)
    anchor=_WRIST+(z+_rim(a))*_AX+r*axis
    vs,fs,colors=[],[],[]
    prev=None
    # Perfil torneado, botón bombé y canto bruñido.
    for depth,rad,col in [
            (-1.6,4.5,INK),(-.56,5.12,INK),(.0,4.97,'382538'),
            (.13,4.53,'865022'),(.5,4.47,.93),(1.08,4.31,1.02),
            (1.58,3.85,1.12),(1.62,3.46,.92),(1.45,3.11,.61),
            (1.72,2.96,.99),(2.14,2.54,1.1),(2.37,1.49,1.15),(2.51,.46,1.05)]:
        row=[]
        for j in range(24):
            t=j*TAU/24
            p=anchor+axis*depth+rad*(sin(t)*tangent+cos(t)*_AX)
            if isinstance(col,float):
                k = .56 - .48*cos(t-.62)*(rad/4.47)
                c = shade(mix('8a4626','ffdc89',k),col)
                if rad > 3:
                    c = shade(c, .94+.12*cos(3*t))
                    c = mix(c,'fff3bf',.77*abs(cos(t+.71))**12)
                else:
                    c = mix(c,'ffffde',.99*_dart(t,3.59,.85)*exp(-((rad-1.6)/1.6)**2))
            else:
                c=col
            row.append(len(vs))
            vs.append(_mirror(p,s))
            colors.append(c)
        if prev is not None:
            _join(fs,prev,row)
        else:
            fs.append(tuple(row))
        prev=row
    fs.append(tuple(reversed(prev)))
    mesh(_sided('Botón · latón pulido',s),vs,fs,colors=colors)

# Trayectorias en los centros de las falanges (h, x, y, grosor, semiancho).
# Poses de reposo. Las falanges distales se van doblando hacia la palma.
_DIGITS = [
    [(479,158,20.4,5.45,5.15),(484,160.45,20.1,5.1,5.03),
     (489,162.28,20.4,4.83,4.95),(495,164.15,20.75,4.68,4.7),
     (499,164.95,21.12,4.89,4.62),(501,164.8,21.33,4.68,4.56),
     (507,162.73,21.7,4.27,4.31),(512,160.23,22.15,4.12,4.19),
     (515,158.65,22.28,4.0,4.04),(518,157.49,22.24,3.84,3.89),
     (523.24,155.71,22.15,3.57,3.65),(526.34,155.13,22.15,3.22,3.38),
     (528.34,155.15,22.15,2.54,2.85),(529.85,155.35,22.18,1.2,1.57)],
    [(478.1,159.6,30.6,5.73,5.02),(484,162.3,30.62,5.35,5.1),
     (489,164.73,30.87,5.06,4.88),(497,167.55,31.1,4.85,4.64),
     (501,168.65,31.24,4.95,4.65),(503,168.94,31.36,4.68,4.54),
     (506,168.72,31.38,4.54,4.44),(513.5,167.65,31,4.13,4.13),
     (517,167.23,30.81,4.3,4.16),(520,166.89,30.71,4,3.88),
     (526,166.65,30.43,3.69,3.62),(530,166.89,30.35,3.41,3.27),
     (532.34,167.2,30.27,2.51,2.6),(533.84,167.48,30.2,1.11,1.35)],
    [(479.15,158.1,40.42,5.17,4.67),(484,161.02,40.5,5.03,4.63),
     (490,163,40.82,4.69,4.45),(496,164.7,41,4.41,4.2),
     (500,165.41,40.86,4.57,4.2),(502,165.14,40.76,4.39,4.01),
     (505,163.88,40.38,4.11,3.88),(509,161.65,39.75,3.91,3.79),
     (512,160.03,39.12,3.98,3.89),(515,158.85,38.7,3.64,3.53),
     (520,157.81,38.1,3.26,3.31),(523.7,157.7,37.7,2.56,2.68),
     (525.25,157.9,37.48,1.16,1.36)],
    [(477,154,49.13,4.44,4.0),(482,156.42,49.24,4.17,4.06),
     (488,158.64,49.69,4.09,3.9),(494,159.76,50.0,3.89,3.67),
     (497,159.33,49.62,4,3.71),(499,158.71,49.21,3.69,3.53),
     (502.3,157,48.58,3.46,3.31),(505,154.6,47.86,3.43,3.28),
     (507.1,152.4,47.31,3.47,3.32),(510.7,150.24,46.35,3.06,2.97),
     (513.1,149.42,45.8,2.76,2.71),(515.4,149.18,45.3,2.07,2.02),
     (516.69,149.47,45,1.02,1.01)],
    [(464,143.7,17,6.91,6.75),(467.5,142.6,12.2,6.73,6.49),(472,142.8,12.4,6.59,6.52),
     (476,143.28,13.18,6.38,6.07),(481,144.39,12.79,5.9,5.53),
     (485.15,145.12,12.71,5.42,5.06),(488.14,145.41,12.83,5.43,5.24),
     (490.3,145.51,13.21,5.24,5.05),(494,145.93,13.65,4.94,4.71),
     (498.2,146.56,14.3,4.46,4.25),(501.1,147.13,14.98,3.73,3.55),
     (503.1,147.88,15.49,2.42,2.36),(504.28,148.3,15.74,1.11,1.08)],
]


def _leather(nx,ny,h,finger=-1):
    light = .39+.46*nx-.28*ny+.31*max(0,-nx)**2
    c = mix('1d182b','5c526e',light)
    specular = _clamp(.81*nx-.59*ny)**12
    if finger >= 0:
        p=494 if finger==4 else 506
        k=(499.,501.,500.,496.,487.)[finger]
        c = shade(c,1-.33*exp(-((h-k-2.)/2.4)**2)*max(0,-nx)**.5)
        specular *= .43+.57*cos(h*.33+finger)
        shine = exp(-((h-499+finger*.67)/3.18)**2) + .48*exp(-((h-487)/3.8)**2)
        c = mix(c, 'a396ad', .33*shine*max(.0,nx)**3)
        c = mix(c,'241d30',.84*abs(ny)**8 if finger<4 else .51*abs(nx)**8)
        c = shade(c, .9 + .1*_ease((h-484)/6.))
        c = mix(c,'221d2c',.2*_ease((h-p)/13))
    else:
        c = shade(c,.74+.26*_ease((h-441)/10))
        specular *= .73+.38*sin(h*.38+ny*2.)
    return mix(c,'aca0c7',.46*specular)


def _smooth_hand(name,s,points,faces,tints):
    """Un paso de Catmull-Clark en la malla cerrada, incluidos los espacios
    interdigitales. Propaga los tonos del cuero con los mismos pesos."""
    from collections import defaultdict
    import numpy as np
    src=np.array([(*p,*c) for p,c in zip(points,tints)])
    centroids=[src[list(f)].mean(axis=0) for f in faces]
    around=defaultdict(list)
    adjacent=defaultdict(list)
    def edge(a,b):
        return (min(a,b),max(a,b))
    for j,f in enumerate(faces):
        for i,b in enumerate(f):
            adjacent[edge(f[i-1],b)].append(j)
            around[b].append((j,f[i-1],f[(i+1)%len(f)]))
    out=[]
    corner={}
    for b,ring in around.items():
        n=len(ring)
        F=sum(centroids[i] for i,_,_ in ring)/n
        E=sum(src[a]+src[c] for _,a,c in ring)/(2*n)
        corner[b]=len(out)
        out.append(((n-2)*src[b]+F+E)/n)
    mid={}
    for (a,b),links in adjacent.items():
        assert len(links)==2, (name,a,b,links)
        mid[(a,b)]=len(out)
        out.append((src[a]+src[b]+centroids[links[0]]+centroids[links[1]])*.25)
    tri=[]
    for j,f in enumerate(faces):
        k=len(out)
        out.append(centroids[j])
        for i,b in enumerate(f):
            tri.append((corner[b],mid[edge(b,f[(i+1)%len(f)])],k,mid[edge(f[i-1],b)]))
    for v in out:
        x,y,h=v[:3]
        edge = (x-_WRIST.x)*_AX.x+(h-_WRIST.z)*_AX.z-43.+2.7*((y-31.)/12.55)**2
        v[3:]*=.53+.47*_ease((edge-.95)/4.72)
        if 465<h<484 and x>154:
            glow = exp(-((h-474)/3.1)**2)*_ease((x-154)/7)
            gleam = cos((y-21)/10*pi)**8
            v[3:] = mix(v[3:],'b6adcc',.245*glow*gleam)
    mesh(_sided(name,s),[_mirror(v,s) for v in out],tri,colors=[v[3:] for v in out])
    # La costura del pulgar y su vivo se ajustan a la superficie suavizada.
    from mathutils.bvhtree import BVHTree
    tree=BVHTree.FromPolygons([v[:3] for v in out],tri)
    for dx, col, width in ((0., '2a2337', .39), (.58,'756c8e',.27)):
        seam=[]
        for j in range(39):
            u=j/38.
            h=441.5+37.2*u
            x=139.13+21.24*u+dx
            p,_,_,_=tree.ray_cast((x,-40,h),(0,1,0))
            if p:
                r=width*_ease((1.-u)*4.)
                seam.append((x*s,p.y-.035,h,r))
        line(_sided('Guante · pespunte',s),seam,col,sides=5,steps=1)


def _glove(s):
    pts,fs,colors=[],[],[]
    def add(p,c):
        idx=len(pts)
        pts.append(p)
        colors.append(c)
        return idx

    # Superior de la muñeca y arco metacarpiano. Dorso y palma se
    # conectan por dos flancos y dejan la comisura para el pulgar.
    palm=[]
    for j,(h,x,y,rx,ry) in enumerate([
            (431,133.66,31,9.4,11.4),(441,137.9,31,9.55,12.36),
            (454,143.58,31.2,10.18,14.13),(463,148.27,31.58,11.55,17.45),
            (472.9,152.25,32.2,10.5,19.8),(476.2,154.85,33.1,8.63,20.12)]):
        row=[]
        for i in range(36):
            side=1 if i<=16 else -1
            if i in (17,35):
                q=1. if i==17 else -1.
                rx1=0.
            else:
                q=((i if i<=16 else 34-i)-8)*.116
                rx1=side*(1-abs(q)**2.68)**.42
            arc = .45*rx1*(j-2)*_ease((j-2)/2)
            px=x+rx1*rx+q*.47-2.18*q*q
            py=y+ry*q
            ph=h-1.52*q*q-arc
            if i>=31 or i==0:
                # Apartar la comisura del pulgar de la base del índice.
                z = 5 if i==0 else i-31
                px+=_ease((j-2)/2)*(1.8,4.6,6.2,5.9,4.8,1.7)[z]
                py+=_ease((j-2)/2)*(1.,3.1,4.6,5.6,5.8,3.4)[z]
            row.append(add((px,py,ph), _leather(rx1,q,ph)))
        if j:
            for i in range(36):
                if 3<=j<=4 and 32<=i<36:
                    continue
                k=(i+1)%36
                fs.append((palm[-1][i],palm[-1][k],row[k],row[i]))
        else:
            fs.append(tuple(row))
        palm.append(row)

    # La base de cada dedo comparte el puente de piel con el vecino.
    edges_y=(15.25,25.45,35.62,45.18,53.28)
    edges_x=(156.84,158.65,159.02,157.3,153.2)
    borders=(477.75,479.9,480.15,480.0,477.94)
    root=[]
    for i in range(36):
        if i in (17,35):
            idx=4 if i==17 else 0
            p=(edges_x[idx],edges_y[idx]+(.78 if idx==4 else -.78),borders[idx]+.7)
            c=_leather(0.,1. if idx else -1.,p[-1])
        else:
            k=i if i<=16 else 34-i
            side=1 if i<=16 else -1
            n=min(3,k//4)
            t=(k-4*n)*.25
            xy=_interp(edges_x[n],edges_x[n+1],t)
            y=_interp(edges_y[n],edges_y[n+1],t)
            r=(5.52,5.72,5.3,4.52)[n]
            h=_interp(borders[n],borders[n+1],t)-sin(t*pi)*1.25
            p=(xy+side*(3.19+(r-3.19)*sin(pi*t)**.81), y,h)
            c=_leather(side,.12*(k-8),h)
            c=shade(c,.7+.32*sin(t*pi))
        root.append(add(p,c))
    _join(fs,palm[-1],root)
    web=[root[35]]
    for k in (1,2,3):
        web.append(add((edges_x[k],edges_y[k],borders[k]+2.26),shade(INK,.86)))
    web.append(root[17])
    starts=[]
    for k in range(4):
        q=4*k
        starts.append([root[q+2],root[q+3],root[q+4],web[k+1],
                       root[30-q],root[31-q],root[32-q],root[33-q],root[34-q],
                       web[k],root[q],root[q+1]])
    starts.append([palm[3][0],palm[4][0],palm[4][35],palm[4][34],palm[4][33],
                   palm[4][32],palm[3][32],palm[2][32],palm[2][33],palm[2][34],
                   palm[2][35],palm[2][0]])
    for f,(digits,prev) in enumerate(zip(_DIGITS,starts)):
        for i in range(1,len(digits)):
            h,x,y,r,b=digits[i]
            v=Vector((x,y,h))
            h0,x0,y0=digits[i-1][:3]
            h1,x1,y1=digits[min(i+1,len(digits)-1)][:3]
            tangent=Vector((x1-x0,y1-y0,h1-h0)).normalized()
            e=Vector((tangent.z,0,-tangent.x)).normalized()
            d=tangent.cross(e)
            row=[]
            for j in range(12):
                a=j*TAU/12
                p=v+(r*cos(a))*e+(b*sin(a))*d
                c=_leather(cos(a),sin(a),h,f)
                if f in (2,3):
                    c=shade(c,.94)
                row.append(add(p,c))
            _join(fs,prev,row)
            prev=row
        fs.append(tuple(row))
    _smooth_hand('Guante · palma y falanges',s,pts,fs,colors)


def build():
    for s in (-1,1):
        _sleeve(s)
        _cuff(s)
        _glove(s)
