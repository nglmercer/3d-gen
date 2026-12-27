"""Aster · medias de seda y botines de piel.

Coordenadas de la lámina en (x, y, h). La horma emplea coordenadas locales
(u hacia fuera, v hacia el talón). Los reflejos siguen la superficie de cada
pieza en lugar de la cámara.
"""
from bisect import bisect_right
from math import cos, sin, exp, pi, tau, copysign, radians, floor, ceil
from mathutils import Vector
from atelier import mesh, line, ball, mix, shade


def _clamp(t):
    return min(1., max(0., t))


def _s(a, b, v):
    t = _clamp((v - a) / (b - a))
    return t*t*(3-2*t)


def _gauss(v, mid, radius):
    return exp(-((v-mid)/radius)**2)


def _dist(a, b=0):
    return (a-b+pi) % tau - pi


def _light(a, b, w):
    return exp(-(_dist(a, b)/w)**2)


def _lerp(a, b, t):
    return a + (b-a)*t


def _cubic(anchors, t, cyclic=False):
    """Catmull–Rom de separación uniforme, con prolongación en los extremos."""
    n = len(anchors)
    i = floor(t)
    f = t-i

    def get(k):
        if cyclic:
            return anchors[k % n]
        if k < 0 or k >= n:
            a, b = (0, 1) if k < 0 else (-1, -2)
            return tuple(2*p-q for p, q in zip(anchors[a], anchors[b]))
        return anchors[k]

    return tuple(b+.5*f*(c-a+f*(2*a-5*b+4*c-d+f*(3*(b-c)-a+d)))
                 for a, b, c, d in zip(*(get(i+k) for k in (-1, 0, 1, 2))))


def _profile(table, h):
    """PCHIP para no sobrepasar las medidas en rodillas, tobillos y tacón."""
    i = max(0, min(len(table)-2, bisect_right([p[0] for p in table], h)-1))
    p, q = table[i:i+2]
    d = q[0]-p[0]
    t = _clamp((h-p[0])/d)
    out = []
    for j in range(1, len(p)):
        delta = (q[j]-p[j])/d

        def tan(k, other):
            if k < 0 or k >= len(table):
                return delta
            g = (table[k][j]-other[j]) / (table[k][0]-other[0])
            return 2*g*delta/(g+delta) if delta*g > 0 else 0.

        m0, m1 = tan(i-1, p), tan(i+2, q)
        out.append(p[j] + (q[j]-p[j])*t*t*(3-2*t) +
                   d*t*(1-t)*((1-t)*m0-t*m1))
    return out


def _rings(name, rows, loop=False, cross=()):
    """Une secciones cerradas. Un elemento de una sección es (posición, tinte)."""
    n = len(rows[0])
    pts = [p for r in rows for p, c in r]
    colors = [c for r in rows for p, c in r]
    faces = []
    for k in range(len(rows)-1+int(loop)):
        a, b = n*k, n*((k+1) % len(rows))
        for i in range(n):
            j = (i+1) % n
            faces.append((a+i, a+j, b+j, b+i))
    if not loop:
        for end in (0,-1):
            start = len(pts)-n if end else 0
            if end in cross:
                # Cerrar de un costado al otro, manteniendo el arco de la
                # horma y la suela. Un gran polígono plano cortaría el pie.
                for i in range(n//2):
                    sector = (i,i+1,-i-1,-i)
                    faces.append(tuple(dict.fromkeys(start+j%n for j in sector)))
            else:
                faces.append(tuple(range(start,start+n)))
    return mesh(name, pts, faces, colors=colors)


def _samples(count):
    return [tau*i/count for i in range(count)]


# h, distancia al eje del cuerpo, profundidad, radio transversal y sagital.
# Los centros siguen el eje quebrado cadera-rótula-tobillo en ambas vistas.
_LEG = [
    (433, 44,  6, 30,   33),
    (446, 46,  6, 37,   39),
    (466, 49,  6, 41,   44),
    (486, 50,  2, 41,   44),
    (505, 50, -3, 40.5, 43),
    (522, 51, -6, 38.6, 41),
    (545, 52, -5, 35.6, 39),
    (568, 53, -3, 32.1, 36.3),
    (595, 53, -1, 27.5, 32.6),
    (615, 53,  0, 25.1, 29.9),
    (630, 53.5,1, 24.0, 28),
    (644, 54,  3, 24.1, 27.4),
    (652, 55,  5, 23.8, 26.8),
    (668, 59, 10, 22.8, 26.4),
    (680, 62, 14, 23.6, 27.3),
    (700, 66, 20, 26.0, 29.7),
    (722, 68, 23, 27.7, 30.5),
    (734, 69, 24, 27.7, 29.7),
    (754, 71, 24, 26.0, 28),
    (779, 73, 24, 22.6, 25),
    (804, 75, 24, 19.1, 21.8),
    (834, 78, 24, 16.3, 19.1),
    (865, 79.6,24,14.6, 17.4),
    (880, 79.7,24,14.1, 16),
]


def _hem(a):
    """Cota del borde de la sombra recibida del vuelo de la falda."""
    x = sin(a)
    front = 517 - 17*x + 2*x*x
    rear = 524.9 - 6*x + 15*x*x
    return _lerp(front,rear,_s(.48,-.43,cos(a))) + .45*cos(6*a-.32)


def _silk(a, h, side):
    # El brillo de la seda se estrecha en la tibia. En la cara posterior el
    # rebote es más intenso sobre el gemelo y se corta tras la rodilla.
    thigh = _gauss(h, 519, 55)
    knee = _gauss(h, 636, 21)
    calf = _gauss(h, 729, 49)
    hollow = _gauss(h, 671, 21)
    ankle = _s(772, 860, h)
    base = mix("333242", "2e2d3b", .42*ankle+.67*hollow)
    front = .057 + .113*thigh - .063*knee + .021*side + .044*sin((h-608)/37)
    spread = .406 + .116*thigh - .05*knee
    key = _light(a, front, spread)
    outer = _light(a, pi/2+.08, .42)
    inner = _light(a, -pi/2-.10, .39)
    rear = pi+.012+.06*_gauss(h,699,31)
    back = _light(a, rear, .48+.06*thigh-.085*knee)
    glow = (.08 + .55*thigh + .26*knee + .235*calf - .06*hollow) * key
    glow += (.04+.53*thigh+.21*knee+.39*calf) * outer
    glow += (.04+.30*thigh+.06*knee+.17*calf) * inner
    glow += (.068+.58*_gauss(h,530,70)+.144*knee+.55*_gauss(h,698,44))*back
    glow += _light(a, rear, .11) * (.084*thigh+.066*calf+.034*knee)
    glow += _light(a, front+.02, .147) * (.10*thigh+.047*knee+.034*calf)
    glow += (.168+.044*knee)*_gauss(h, 602, 85)*key
    glow += _light(a,front-.046,.27)*.071*_gauss(h,628,11)
    glow += _light(a,-.32,.21)*.042*_gauss(h,566,36)
    base = mix(base, mix("7b6f88","816c7d",thigh), glow)
    # Brillo de contorno en dos longitudes de onda y oclusión en el hueco de la rodilla.
    blue = .09+.08*ankle+.09*hollow+.06*knee
    base = mix(base, "707399", blue*(_light(a, -.99, .14) + _light(a, 1.0, .13)
                                    + _light(a, 2.20, .14) + .7*_light(a,-2.16,.15)))
    base = mix(base,"242331",.28*_gauss(h,666,13)*_light(a,-.24,.28))
    hem = _hem(a)
    base = mix(base, "191721", .67*(1-_s(hem-.50, hem+.47, h)))
    base = mix(base, "191824", .74*(1-_s(487, 526, h)))
    # Grano ligeramente anisótropo sobre las áreas iluminadas.
    noise = sin(a*357+h*5.07+cos(a*67+h*13.83)*3.5)
    return shade(base, 1+(.008+.018*thigh)*noise)


def _stocking(s, suffix):
    rows = []
    for z in [433,443,454,466,481,493,501,507,512,517,520,521.55,522.45,524,
              526,529,532,535,539,543,548,554,561,*range(568,614,6),
              *range(614,675,4), *range(675,875,7),880]:
        row = []
        for a in _samples(72):
            # El anillo en el límite de la sombra evita dientes en el degradado.
            w = min(_clamp((z-481)/39),_clamp((561-z)/37))
            h = z+w*(_hem(a)-522)
            x, y, r, d = _profile(_LEG, h)
            # Curva exterior del cuádriceps, tendón rotuliano, tibia y gemelos.
            u, v = r*sin(a), -d*cos(a)
            u += 1.25*_gauss(h, 589, 32)*_light(a, 1.27, .55)
            u -= 1.4*_gauss(h, 610, 18)*_light(a, -1.08, .67)
            u -= 1.2*_gauss(h, 644, 19)*_light(a, -1.27, .54)
            u += .72*_gauss(h, 704, 26)*_light(a, 1.56, .7)
            v -= 1.85*_gauss(h, 640, 16)*_light(a, .035, .5)
            v -= 1.25*_gauss(h, 705, 43)*_light(a, -.13, .23)
            v -= .9*_gauss(h, 651, 13)*_light(a, pi, .6)
            v += 1.45*_gauss(h, 716, 37)*_light(a, -2.65, .57)
            v += 1.2*_gauss(h, 735, 29)*_light(a, 2.7, .62)
            row.append(((s*(x+u), y+v, h), _silk(a, h, s)))
        rows.append(row)
    _rings("Media · "+suffix, rows)


def _lining():
    # Prenda interior opaca cerrada bajo el forro. Solo se ve desde abajo.
    rows = []
    for h, w, d in [(430, 76, 41), (442, 83, 46), (455, 85, 47),
                    (463, 84, 46), (467, 83, 45), (469, 81, 44), (470, 78, 43)]:
        row = []
        for a in _samples(36):
            color = mix("191a2a", "2c293c", .45+.35*cos(4*a))
            row.append(((w*sin(a), 5-d*cos(a), h-3*cos(a)**4), color))
        rows.append(row)
    _rings("Forro interior", rows)
    for side in (-1, 1):
        rows = []
        for h, b, c in [(446,.45,"191b2a"),(460,.6,"222137"),(469,1.3,"232338"),
                        (474,1.5,"26243a"),(475,1.3,"39374c"),(476,1.0,"1f1d33"),
                        (477,-1,"151626")]:
            x, y, r, d = _profile(_LEG, h)
            rows.append([((side*(x+(r+b)*sin(a)), y-(d+b)*cos(a), h), c)
                         for a in _samples(36)])
        _rings("Bajo interior", rows)


# Horma. El eje angular recorre puntera (0), costado (π/2) y talón (π).
# Se usan meridianos diferentes en empeine, cuello y base para dar curvatura
# al cuero sin tratar el zapato como una extrusión de su vista lateral.
_FOOT = [
    # anchuras, profundidades y cotas desde la caña hasta el cerco.
    ([0, 4.5, 8.6, 12.16, 14.9, 16.6, 17.2, 16.6, 14.9, 12.16, 8.6, 4.5, 0],
     [-22.5, -21.7, -19.35, -15.6, -10.75, -5.1, 1, 7.1, 12.75, 17.6, 21.35, 23.7, 24.5],
     [920]*13),
    ([0, 4.9, 9.4, 13.4, 16.2, 17.8, 18.3, 17.8, 16.0, 13, 9.4, 4.9, 0],
     [-26.1,-25.3,-22.7,-18.4,-12.8,-6.2,.7,8.0,14.3,19.8,24.2,27,27.9],
     [931,931,931,930.8,930.5,930.2,930,929.6,929,928.6,928.3,928,928]),
    ([0, 5.1, 9.8, 13.7, 16.55, 18.1, 18.7, 18.2, 16.85, 13.9, 10.3, 5.5, 0],
     [-31.2,-30.1,-27.2,-22.1,-15.9,-8,.1,8.4,16.1,22.8,27.7,30.9,31.8],
     [943,943,942.9,942.6,942.3,941.8,941,939.5,937.7,936.5,935.7,935.2,935]),
    ([0,5.8,10.9,14.25,16.3,17.4,18.15,18.75,18.8,16.5,12.5,6.65,0],
     [-37.2,-36.1,-32.5,-27,-19.8,-11.3,-2.3,6.7,15.2,22.9,28.9,32.5,33.7],
     [954,954,953.9,953.6,953,951.8,950,947.7,945.4,943.7,942.7,942.2,942]),
    ([0,6.9,12.45,15.3,16.95,17.75,17.9,17.9,18.5,17.9,14.9,8.4,0],
     [-43.2,-42,-38.3,-32.5,-24.9,-16.2,-6.15,4.1,13.7,22.3,28.3,32.7,34.1],
     [963,963,962.9,962.4,961.3,959.6,957,953.1,950.2,948.4,947.45,947,946.8]),
    ([0,7.4,13.25,16.8,17.97,18.45,18.15,17.5,17.75,18.25,15.7,9.3,0],
     [-49.8,-48.6,-44.4,-38.1,-29.8,-20.25,-10.2,.6,11.5,21,27.85,32,33.4],
     [969.2,969.2,969.1,968.7,967.7,965.8,962.6,958.5,954.1,951.9,950.7,950.1,949.9]),
    ([0,7.9,14.3,18.45,19.3,19.1,18.3,17.15,17.15,17.5,15.6,9.9,0],
     [-61,-59.3,-54.8,-46.9,-37.5,-26.4,-14.7,-2.6,9.2,19,26.9,31.45,32.9],
     [974.2,974.2,974.1,973.8,972.9,971.2,968.4,963,957.2,954.2,952.85,952.1,951.8]),
    ([0,8.2,15.2,20.1,21.3,20.3,18.6,16.85,16.45,16.85,15.6,10.25,0],
     [-69.6,-67.8,-62.5,-53.3,-41.65,-30.1,-18.4,-5.3,6.45,16.65,25.4,30.65,32.5],
     [981,980.9,980.7,980.2,978.9,977.1,973.7,965.3,959.15,955.6,953.8,953.1,952.9]),
    ([0,8.7,15.9,20.9,21.9,21,18.74,16.63,16.1,16.45,15.49,10.45,0],
     [-73.2,-71.1,-65.8,-55.7,-43.4,-31.95,-20.3,-6.75,4.85,15.25,24.3,30.2,32.2],
     [988,987.3,986.3,985.4,983.8,981.5,977.5,967.7,960.9,956.45,954.47,953.9,953.7]),
    ([0,8.7,15.9,20.8,21.75,20.85,18.6,16.45,15.9,16.2,15.3,10.4,0],
     [-73.6,-71.6,-66,-56,-43.7,-32.3,-20.55,-7.1,4.5,15.1,24,30,32],
     [992,991.4,990.0,988.1,986.75,984.4,979.45,969,962.05,957.6,955.7,954.9,954.6]),
]


def _contour(band, a):
    # Reflejar las tangentes a ambos lados asegura una puntera y talón suaves.
    q = (a % tau)*12/pi
    knots = list(zip(*band))
    knots.extend((-u, v, h) for u, v, h in knots[-2:0:-1])
    return _cubic(knots, q, True)


# h, rx, radio frontal, radio trasero.
_SHAFT = [
    (864, 18.6, 22.8, 23.75),
    (874, 17.7, 21.8, 22.9),
    (887, 15.7, 19.5, 20),
    (899, 15.25, 19, 19.5),
    (908, 15.7, 19.75, 20.6),
    (915, 16.6, 21, 22.7),
    (920, 17.2, 22.5, 24.5),
]


def _fold(a, h):
    """Dos pliegues del empeine bajo el ajuste de la correa."""
    q = _dist(a)
    d = h - 911.3 - 2.2*sin(q*3+.4) + 1.15*sin(q*6)
    e = h - 918.9 + 4.1*sin(q*2-.6)
    m = _light(q, -.1, 1.15)
    return m*((.57*_gauss(d, -1.2, 1.6)-.48*_gauss(d, 1, 1.3))
              + .8*_gauss(e, .5, 2.1)-.73*_gauss(e, -1.8, 1.6))


def _shaft(a, h, b=0):
    r, f, t = _profile(_SHAFT, h)
    fold = _fold(a, h)
    b += fold * (1-_s(917,920,h))
    return (r+b)*sin(a), (t-f)*.5-((f+t)*.5+b)*cos(a), h


def _tip(a):
    f = _light(a, 0, 1.04)
    return 866.05 + 6.6*f - 1.95*abs(sin(a))*f + 1.25*_light(a, pi, 1.02)


def _welt(a, v):
    """Reflejo interrumpido de una cinta de latón."""
    gleam = .62+.27*sin(a*5+.2+v*.02)+.2*cos(8*a-.6)
    c = mix("b97c3c", "ffdf82", gleam)
    return mix(c,"fff4bf",.78*_light(a,.045,.34)+.45*_light(a,1.8,.24))


def _leather(a, h, v, side):
    # Dos planos de reflejo, el filo del contrafuerte y el brillo de la puntera.
    p = _dist(a)
    stem = _s(975,949,h)
    crease = _fold(a,h)
    centre = .018*side + .055*sin(h*.067) + .09*crease
    front = _light(a, centre, .29)
    band = _light(a, centre+.046, .127)
    back = _light(a, pi-.03, .245)
    edge = _light(a, 1.43+0.005*(h-930), .17)
    inner = _light(a, -1.45, .24)
    base = mix("2a2838", "403f50", .27+.22*sin(a*3+h*.035)+.22*cos(5*a+.6))
    wash = _s(923, 938, h)*(1-_s(965, 985, h))
    base = mix(base, "47465d", .25*wash + .17*_light(a,1.74,.7))
    top = .12+.72*_s(907, 938,h)
    k = stem * (.30*front + .34*band + .36*back) * (.50+.72*top)
    k += .18*edge+.19*inner + (.23+.09*cos(.12*h))*_light(a,-.99,.16)
    k += .28*_light(a,2.3,.26)*_gauss(h,937,14)
    k += .22*back*_gauss(h,934,9)
    k += .13*_light(a,-2.46,.13)*_gauss(h,936,21)
    k += .16*crease
    c = mix(base, "92869e", k)
    c = shade(c, 1+.14*min(0, crease))
    toe = _s(-38,-59,v)
    c = mix(c, "474157", (.71+.2*cos(p))*toe)
    c = mix(c, "161424", .48*toe*_s(982,993,h))
    # La luz de estudio se refleja en planos quebrados del cuero curvado.
    # Respetar el ángulo polar de la pala mantiene los trazos pegados al pie.
    tall = _gauss(h, 934, 28)
    arc = .76 + .009*(h-930) + .05*sin(h*.2)
    shine = .24*_light(a,arc,.15)*tall + .11*_light(a,arc+.18,.31)*tall
    shine += .22*_light(a,2.07-.007*(h-925),.135)*_gauss(h,931,18)
    shine += .24*_light(a,1.74,.19)*_gauss(h,877,12)
    shine += .27*_light(a,.04,.075)*_gauss(h,882,8)
    shine += .33*_light(a,pi,.095)*_gauss(h,936,12)
    shine += .32*_light(a,-.48-.005*(h-929),.145)*tall
    c = mix(c,"96869f",shine)
    # Una arista de luz clara y otra oscura definen la curva del pliegue.
    seam = h-913.4-2.2*sin(3*p-.6)
    c = mix(c,"241c33",.51*_gauss(seam,1.42,1.1)*_light(a,.24,.71))
    c = mix(c,"ada0b6",.34*_gauss(seam,-.57,1.05)*_light(a,.26,.49))
    c = mix(c, "99889f", toe*.33*_light(a,.10,.43))
    c = mix(c, "ead9df", .62*_gauss(h,986.25,2.25)*_light(a,.115,.11))
    c = mix(c, "b6a0b9", .42*toe*_gauss(h,976,2.1)*_light(a,.42,.43))
    c = mix(c, "b5aec0", .24*toe*_gauss(h,978,3.2)*_light(a,-.5,.32))
    return c


class _Boot:
    def __init__(self, side, suffix):
        self.side = side
        self.label = " · " + suffix
        self.turn = radians(5.3)
        self.angles = _samples(72)
        self.rails = {a:self._rails(a) for a in self.angles}

    def world(self, local):
        u,v,h = local
        # La horma se abre unos grados en la punta siguiendo el eje del pie.
        x = 79.8 + u*cos(self.turn) - v*sin(self.turn)
        y = 24 + u*sin(self.turn) + v*cos(self.turn)
        return self.side*x, y, h

    def _rails(self,a):
        return [_contour(b,a) for b in _FOOT]

    def _vamp(self, a, t):
        rails = self.rails.get(a)
        if rails is None:
            self.rails[a] = rails = self._rails(a)
        u,v,h = _cubic(rails,t)
        fullness = _gauss(v,-55,15)
        # Asimetría entre la pala interior y la exterior.
        u -= .65*fullness*(.65+.35*sin(a)) + .46*_gauss(v,-5,13)*_light(a,-pi/2,.8)
        h += .5*fullness*abs(sin(a))
        # Puntera almendrada. El cerco asciende al rodear los dedos.
        h -= 2.4*_s(6.2,8.9,t)*_s(.01,.78,abs(sin(a)))*_s(-24,-53,v)
        crease = _fold(a,h)*_s(919.6,922.3,h)
        u += crease*sin(a)
        v -= crease*cos(a)
        return u,v,h

    def surface(self,a,t,b=0):
        """Proyectar trazos y puntadas a distancia b de la piel de la bota."""
        if t < 0:
            return _shaft(a,920+t*10,b)
        center = Vector(self._vamp(a,t))
        tangent = Vector(self._vamp(a+.008,t))-Vector(self._vamp(a-.008,t))
        along = Vector(self._vamp(a,t+.012))-Vector(self._vamp(a,t-.012))
        normal = tangent.cross(along).normalized()
        return tuple(center+normal*b)

    def upper(self):
        # El canto vuelve hacia dentro bajo el tobillo, con un ribete gris.
        rows = []
        for k,delta,c in [(11,-3.5,"181626"),(1.4,-1.9,"1e1b29"),
                          (.1,-1.25,"282332"),(-.55,-.4,"242131"),
                          (-.42,.04,"191726"),(.1,.28,"ada4b8"),(.6,.21,"58516a"),
                          (1.15,.05,None),(3,0,None),(7,0,None)]:
            row = []
            for a in self.angles:
                h = _tip(a)+k
                local = _shaft(a,h,delta)
                row.append((self.world(local), c or _leather(a,h,local[1],self.side)))
            rows.append(row)
        for j in range(1,10):
            row = []
            for a in self.angles:
                h = _lerp(_tip(a)+7,905,j/9)
                local = _shaft(a,h)
                row.append((self.world(local),_leather(a,h,local[1],self.side)))
            rows.append(row)
        for h in [*range(906,920),919.6]:
            row = []
            for a in self.angles:
                local = _shaft(a,h)
                row.append((self.world(local),_leather(a,h,local[1],self.side)))
            rows.append(row)
        for j in range(28):
            row = []
            for a in self.angles:
                local = self._vamp(a,j/3)
                row.append((self.world(local),_leather(a,local[2],local[1],self.side)))
            rows.append(row)
        _rings("Botín"+self.label, rows, cross=(-1,))

    def sole(self):
        rows=[]
        for z,b,c in [(-.88,-.76,"1a1726"),(-.79,.05,"151323"),(-.19,.42,"2f2530"),
                      (.05,.63,"97532f"),(.19,.77,"f6d38e"),(.76,.94,"fff2bd"),
                      (1.6,.98,None),(2.5,.96,None),(2.83,.88,"98653e"),
                      (2.94,.87,"251d2c"),(3.4,.92,"171420"),(4.0,1.05,"363043"),
                      (5.1,1.05,"2b2431"),(6.2,.99,"211d2c"),(6.9,.6,"14111d"),
                      (7.3,-.2,"1e1925")]:
            row=[]
            for a in self.angles:
                u,v,h=self._vamp(a,9)
                tread = _s(-73,-53,v)*(1-_s(-49,-15,v))
                h += z * (1-.26*_s(-15,15,v))
                h += _s(2.4,7.3,z)*(2.1*tread - .81*_s(-65,-73,v))
                accent = _welt(a,v) if not c else c
                # El ribete liso se prolonga sin saltos desde la puntera al tacón.
                local = (u+b*sin(a),v-b*cos(a),h)
                row.append((self.world(local),accent))
            rows.append(row)
        # Bajo los metatarsos, una zona de apoyo coplanaria con la tapa del taco.
        for scale,trim,amount in [(.86,.96,.46),(.70,.91,.85),(.53,.865,1)]:
            row=[]
            for a in self.angles:
                u,v,h = self._vamp(a,9)
                foot = (v+21)*trim-21
                target = 1000-.008*min(0,foot+61)**2
                h += 7.4*(1-.26*_s(-15,15,v))
                h += .16*amount + (1-amount)*2.1*_s(-73,-53,v)*(1-_s(-49,-15,v))
                h = _lerp(h,target,amount*(1-_s(-43,-21,foot)))
                local = (u*scale,foot,min(1000,h))
                row.append((self.world(local),mix("24202c","16121e",amount)))
            rows.append(row)
        _rings("Cerco y suela"+self.label, rows, cross=(0,-1))

    def heel(self):
        rows=[]
        for h,r,d,c in [(955,12.85,12.5,"231f2a"),(957.5,13.3,12.6,"1d1a28"),
                        (961,13.3,12.6,None),(965,12.7,12,None),(978,11.2,11.1,None),
                        (991,10.9,10.8,None),(994.9,10.95,10.9,None),
                        (995.3,11,11,"292431"),(995.8,11,11,"534956"),
                        (996.2,10.9,10.9,"2b2631"),(996.5,11.1,11.2,"120f18"),
                        (999.3,11.2,11.2,"1c1921"),(1000,10.5,10.9,"171420")]:
            row=[]
            for a in _samples(48):
                def m(x):
                    return copysign(abs(x)**.59, x)
                u,v = r*m(sin(a)), 19.65 + 1.18*_s(958,991,h) + d*m(-cos(a))
                ht = h + 5.05*(1-_s(954,974,h))*_s(26,4,v)
                paint = mix("2c2839","756879",.05+.66*_light(a,2.4,.3)
                            +.42*_light(a,-2.46,.2)+.23*_light(a,pi,.63)
                            +.35*_light(a,1.8,.4))
                paint = mix(paint,"181622",.55*_light(a,0,1.11))
                paint = mix(paint,"15121d",.66*(1-_s(959,970,ht)))
                row.append((self.world((u,v,ht)),c or paint))
            rows.append(row)
        _rings("Tacón"+self.label,rows)

    def _belt(self,a,z,b=0,metal=False):
        h = 899.45 + 1.4*sin(a) + 1.3*cos(2*a) - .28*sin(3*a) + z
        # La correa dobla su espesor bajo el cierre. Con el marco combado
        # deja ver los dos cantos de latón al girar desde el frente a la nuca.
        vuelta = 1.37*_light(a,pi/2,.36)
        if not metal:
            vuelta += 2.17*_light(a,pi/2,.24)
            vuelta *= _s(-1.1,.38,b)
        return self.world(_shaft(a,h,1.28+b+vuelta))

    def belt(self):
        rows=[]
        for z,b,c in [(-7,-1.55,"1c1827"),(-6.8,-1.1,"14101e"),
                      (-6.15,.14,"161424"),(-5.7,.52,"746e7d"),
                      (-5,.64,"403e54"),(-4.65,.63,None),(0,.61,None),
                      (4.65,.65,None),(5.33,.73,"676177"),(5.77,.51,"8c8297"),
                      (6.14,.08,"171422"),(6.8,-.88,"1b1824"),(7,-1.52,"15131e")]:
            row=[]
            for a in self.angles:
                light = _light(a,.025,.31)+.69*_light(a,pi,.25)+.43*_light(a,-1.1,.17)
                glow = .68*_light(a,1.75,.23)+.49*_light(a,2.54,.13)
                paint=mix("242233","8b7c97",.03+.49*light+.45*glow)
                paint=mix(paint,"25202f",.75*_light(a,pi/2,.24))
                row.append((self._belt(a,z,b),c or paint))
            rows.append(row)
        _rings("Correa"+self.label,rows,loop=True)

    def _buckle(self,x,z,b):
        # El centro de la hebilla cae en el cuarto exterior, ligeramente
        # detrás de la costura de la caña. En planta la pala apunta a 0°.
        a = radians(91) + x/18.65
        return self._belt(a,z,b+1.19+.61*_gauss(x,0,5),metal=True)

    def buckle(self):
        # Marco redondeado de sección biselada. El gradiente simula el reflejo
        # superior en el metal amarillo y el rebote caoba de la suela debajo.
        rows=[]
        for thick,out,lit,base in [(.06,-1.05,0,"251926"),(1.28,-.91,0,"3e2830"),
                                   (1.37,-.1,0,"7b4733"),(1.36,.35,.1,None),
                                   (1.13,.91,.7,None),(.80,1.18,.98,None),
                                   (.22,1.28,.30,None),(-.62,1.18,.04,None),
                                   (-.92,.88,.09,None),(-1.12,.57,0,"9e5938"),
                                   (-1.2,.13,0,"62342c"),(-1.11,-.71,0,"241b24")]:
            row=[]
            coords=[]
            for k,(sx,sz) in enumerate(((1,1),(-1,1),(-1,-1),(1,-1))):
                for i in range(5):
                    d = (k+i/4)*pi/2
                    coords.append((sx*5.70+(1.92+thick)*cos(d),sz*4.51+(1.87+thick)*sin(d)))
                x0,z0 = coords[-1]
                if k%2:
                    coords.extend((x0,z0-sz*9.02*i/4) for i in range(1,4))
                else:
                    coords.extend((x0-sx*11.4*i/7,z0) for i in range(1,7))
            for x,z in coords:
                warm = .56+.21*cos(x*.61+z*.39)+.32*cos(x*.49-z*.23)-.018*z
                color = mix("97552e","ffdf8c",warm)
                color = mix(color,"fff1b4",.92*lit)
                color = mix(color,"fffbe2",.97*_gauss(x,-6.85,1.95)*_gauss(z,-5,2.8))
                row.append((self._buckle(x,z,out),base or color))
            rows.append(row)
        _rings("Hebilla de latón"+self.label,rows,loop=True)
        pin = [self._buckle(x,.05,z) for x,z in [(7.95,.63),(7.23,1.48),(5.96,1.64),
                                                (4.3,1.60),(1.1,1.40),(-1.61,1.13),
                                                (-2.94,.48),(-3.47,-.68)]]
        line("Pasador"+self.label,pin,"cb8046",.61,8,steps=2)
        line("Brillo del pasador"+self.label,
             [(x,y,h-.52,.24) for x,y,h in pin[1:-1]],"fff5b4",steps=2)
        for distance in (-3.5,-12.75,-21.8):
            ball("Ojal"+self.label,self._buckle(distance,.09,-.33),.69,"18131e",seg=9,rings=5)

        # La presilla del extremo libre recoge la correa tras la hebilla.
        rows=[]
        for z,w,b,c in [(-6.39,1.36,-.23,"17121e"),(-6.27,1.73,.42,"191524"),
                        (-5.85,1.92,1.11,"948694"),(-5.35,1.94,1.12,"4d4757"),
                        (3.87,1.92,1.09,"343042"),(5.71,1.90,1.05,"655d75"),
                        (6.31,1.59,.62,"272531"),(6.42,1.48,-.51,"15101c")]:
            row=[]
            for i,(d,o) in enumerate(((-1,.43),(-.93,.84),(-.77,1),(.77,1),
                                       (.93,.84),(1,.43),(.91,-.39),(-.91,-.39))):
                color = mix(c,"161221",.48 if i in (0,5,6,7) else .08)
                row.append((self._buckle(12.24+d*w,z,b+(o-1)*1.3),color))
            rows.append(row)
        _rings("Presilla"+self.label,rows)

    def light_stroke(self,name,shape,tint):
        """Pequeño filete de luz en relieve, cerrado bajo la superficie.

        Las claves indican altura en la horma, ángulo, semiancho y opacidad.
        Los bordes asimétricos dan una lectura de trazo de pincel al reflejo.
        """
        rows = []
        for i,(t0,t1) in enumerate(zip(shape,shape[1:])):
            steps = max(1,ceil((t1[0]-t0[0])/.16))
            for j in range(steps+int(i==len(shape)-2)):
                t,a,w,weight = [_lerp(m,n,j/steps) for m,n in zip(t0,t1)]
                row=[]
                for k,b,alpha in [(-1,.055,.09),(-.50,.12,.48),(.03,.13,.96),
                                  (.57,.11,.70),(.99,.035,.36),(.93,-.23,0),
                                  (0,-.25,0),(-.94,-.23,0)]:
                    theta=a+k*w
                    local=self.surface(theta,t,b)
                    paint=_leather(theta,local[2],local[1],self.side)
                    row.append((self.world(local),mix(paint,tint,weight*alpha)))
                rows.append(row)
        _rings(name+self.label,rows)

    def polish(self):
        # Interrupciones en los pliegues que nacen bajo la correa.
        self.light_stroke("Pliegue",[
            (-1.28,-.18,.01,.0),(-1.16,-.16,.069,.12),(-.98,-.062,.11,.25),
            (-.85,.085,.1,.46),(-.73,.25,.009,.1)],"c7b3c7")
        self.light_stroke("Empeine",[
            (-.56,.37,.012,.01),(-.35,.24,.10,.15),(-.18,.11,.166,.41),
            (.0,.062,.18,.46),(.21,.038,.105,.47),(.39,.006,.088,.24),
            (.87,.003,.106,.19),(1.6,.015,.121,.16),(2.4,.021,.11,.21),
            (3.37,.065,.065,.20),(3.76,.128,.025,.05),(3.92,.19,.01,.0)],"e0cbd7")
        self.light_stroke("Contrafuerte",[
            (-.35,3.108,.016,.04),(.55,3.127,.053,.2),(1.58,3.18,.14,.55),
            (2.16,3.19,.14,.41),(2.58,3.166,.079,.16),(3.06,3.15,.015,.03)],"c8aec5")
        self.light_stroke("Bisel exterior",[
            (.45,.98,.01,.01),(1.31,.77,.059,.17),(2.78,.71,.113,.25),
            (3.6,.58,.09,.18),(4.32,.45,.006,.0)],"c6abc0")
        self.light_stroke("Brillo de la puntera",[
            (7.18,.151,.008,.01),(7.40,.129,.052,.39),(7.7,.104,.071,.74),
            (7.91,.089,.051,.62),(8.1,.086,.035,.27),(8.42,.102,.006,.02)],"fff5f4")

    def stitching(self, pairs):
        """Agrupar las puntadas de una bota en una sola malla de hilo."""
        verts,faces,colors=[],[],[]
        for p0,p1 in pairs:
            a,b=Vector(p0),Vector(p1)
            ax=(b-a).normalized()
            u=ax.orthogonal().normalized()
            v=ax.cross(u)
            start=len(verts)
            for scale,r in [(0,.106),(.18,.18),(.82,.18),(1,.106)]:
                for theta in _samples(5):
                    coords=a.lerp(b,scale)+r*(u*cos(theta)+v*sin(theta))
                    verts.append(coords)
                    colors.append(mix("564041","dfb979",.55-.45*sin(theta)))
            for j in range(3):
                for k in range(5):
                    m=start+5*j+k
                    n=start+5*j+(k+1)%5
                    faces.append((m,n,n+5,m+5))
            for j in (0,15):
                faces.append(tuple(range(start+j,start+j+5)))
        mesh("Pespuntes"+self.label,verts,faces,colors=colors)

    def details(self):
        stitches=[]
        for a,code,var in ((0,"Frente",.21),(pi,"Cierre",.36)):
            path = [self.world(_shaft(a,h,.14)) for h in range(int(_tip(a)+1),899,2)]
            line(code+self.label,path,"1a1825",var,steps=2)
        # Costura del cuarto exterior rematada bajo la hebilla.
        for sgn in (-1,1):
            def side_seam(f,offset=0):
                a=sgn*(_lerp(1.5,1.985,f)+offset)
                return self.world(self.surface(a,_lerp(-1.9,8.82,f),.075))
            path=[side_seam(j/34) for j in range(35)]
            line("Cuarto"+self.label,path,"211b2a",.27,steps=1)
            for j in range(21):
                stitches.append((side_seam((j+.20)/21,.048),side_seam((j+.67)/21,.048)))

        def toe_seam(f,offset=0):
            a = 1.238*f
            t = 4.87+3.87*abs(f)**2.1 + offset
            return self.world(self.surface(a,t,.115))
        path=[toe_seam(i/26) for i in range(-26,27)]
        line("Unión de la pala"+self.label,path,"2c2433",.32,steps=1)
        path=[toe_seam(i/26,-.086) for i in range(-26,27)]
        line("Vivo de la pala"+self.label,path,"685d70",.22,steps=1)
        for i in range(-16,16):
            stitches.append((toe_seam((i+.21)/16,.14),toe_seam((i+.73)/16,.14)))
        self.stitching(stitches)

    def build(self):
        self.upper()
        self.sole()
        self.heel()
        self.belt()
        self.buckle()
        self.polish()
        self.details()


def build():
    _lining()
    for sign,label in ((1,"Izq"),(-1,"Der")):
        _stocking(sign,label)
        _Boot(sign,label).build()
