"""Aster · patronaje, confección y bordados de la orden del lucero.

Las superficies se trazan en unidades de la hoja de personaje. El color se
pinta en los vértices para que las luces de cada paño permanezcan en el tejido.
"""
from math import sin, cos, pi, tau, exp, sqrt, asin, atan2
from mathutils import Vector
from atelier import mesh, line, ball, mix, shade

INK='171425'
BLACK='110f1b'
SEAM='261e32'
SCARLET='ac313c'

def sat(t): return min(1.,max(0.,t))
def ease(t):
    u=sat(t)
    return u*u*(3.-2*u)
def lerp(a,b,t): return (1-t)*a+t*b
def fade(x,c,w): return exp(-((x-c)/w)**2)
def seq(n,lo=0.,hi=1.): return [lerp(lo,hi,i/n) for i in range(n+1)]
def circle(n): return [tau*i/n for i in range(n)]
def offset(p,x=0,y=0,h=0): return p[0]+x,p[1]+y,p[2]+h
def grad(x,stops):
    for i in range(1,len(stops)):
        a,b=stops[i-1],stops[i]
        if x<=b[0]: return mix(a[1],b[1],(x-a[0])/(b[0]-a[0]))
    return stops[-1][1]

def curve(knots,s):
    """Interpolación cúbica por tramos con tangentes suaves en las uniones."""
    if s<=knots[0][0]: return knots[0][1:]
    if s>=knots[-1][0]: return knots[-1][1:]
    for i in range(1,len(knots)):
        a,b=knots[i-1],knots[i]
        if s<=b[0]:
            prev=knots[max(0,i-2)]
            post=knots[min(len(knots)-1,i+1)]
            d=b[0]-a[0]
            t=(s-a[0])/d
            return [lerp(u,v,ease(t))+d*t*(1-t)*((1-t)*(v-x)/(b[0]-prev[0])-t*(y-u)/(post[0]-a[0]))
                    for x,u,v,y in zip(prev[1:],a[1:],b[1:],post[1:])]

def grid(label,us,vs,paint,loop=False,seal=False):
    verts=[]; colors=[]; faces=[]
    n=len(us)
    for v in vs:
        for u in us:
            p,c=paint(u,v)
            verts.append(p); colors.append(c)
        k=len(verts)-2*n
        if k>=0:
            for i in range(n if loop else n-1):
                j=(i+1)%n
                faces.append((k+i,k+j,k+n+j,k+n+i))
    if seal:
        faces.extend([tuple(reversed(range(n))),tuple(range(len(verts)-n,len(verts)))])
    return mesh(label,verts,faces,colors=colors)

def border(label,points,color=INK,width=.55,closed=False,sides=5):
    return line(label,points,color,width,sides,closed,steps=1)

def gild(t,l=1):
    return shade(grad(t,[(0,'422635'),(.1,'9a633c'),(.25,'d49954'),
                         (.5,'fbcc78'),(.68,'ffecac'),(.77,'fff7d3'),
                         (.87,'db9c4d'),(1,'643b29')]),l)

def goldlight(a):
    return .91+.08*cos(3*a+.9)+.09*sin(7*a-.4)+.07*fade(sin(4*a),0,.35)

def tube(label,spine,radius,paint=None,n=10,loops=False,twist=0.,phase=0):
    """Marco transportado a lo largo del cordón, con o sin torsión helicoidal."""
    vs=[]; faces=[]; cs=[]; last=None; distance=0.
    coords=[Vector(p[:3]) for p in spine]
    count=len(coords)
    for i,p in enumerate(coords):
        prev=coords[(i-1)%count] if i or loops else p
        post=coords[(i+1)%count] if i+1<count or loops else p
        tan=(post-prev).normalized()
        if i: distance+=(p-prev).length
        if last is None or abs(tan.dot(last))>.96: last=tan.orthogonal().normalized()
        normal=(last-last.dot(tan)*tan).normalized()
        binormal=tan.cross(normal)
        last=normal
        r=spine[i][3] if len(spine[i])>3 else radius
        for k in range(n):
            a=k*tau/n
            direction=normal*cos(a)+binormal*sin(a)
            turn=a*2+twist*distance+phase
            rad=r if not twist else r*(1+.087*sin(turn))
            vs.append(p+rad*direction)
            if paint: c=paint(direction,turn,distance,i)
            else:
                light=.5-.18*direction.x-.24*direction.y-.35*direction.z
                c=gild(sat(light),.92+.065*sin(.39*distance))
            cs.append(c)
            if i or loops:
                f=((i-1)%count)*n
                j=(k+1)%n
                faces.append((f+k,f+j,i*n+j,i*n+k))
    if not loops:
        faces.extend([tuple(reversed(range(n))),tuple(range(len(vs)-n,len(vs)))])
    return mesh(label,vs,faces,colors=cs)

def button(name,pos,r,normal=(0,-1,0)):
    """Botón de latón con cerquillo oscuro, bisel y lente convexa."""
    axis=Vector(normal).normalized()
    right=axis.cross(Vector((0,0,1))).normalized()
    base=Vector(pos)
    up=axis.cross(right)
    def paint(a,v):
        u,z,c=v
        d=cos(a)*right+sin(a)*up
        p=base+r*(z*axis+u*d)
        if c=='cab':
            f=sat(.48-.26*cos(a)*u+.4*sin(a)*u+.15*(1-u))
            color=grad(f,[(0,'84502d'),(.32,'c18245'),(.53,'f2bc65'),(.76,'ffe19b'),(.89,'fffdc9'),(1,'ffefaf')])
        else: color=shade(c,.91+.1*sin(a)+.08*cos(3*a))
        return p,color
    grid(name,circle(14),[(.85,-.23,BLACK),(1.,.04,BLACK),(.96,.23,'4f322f'),
                          (.81,.36,'fcd892'),(.73,.37,'96613a'),(.64,.48,'cab'),
                          (.35,.62,'cab'),(.11,.67,'cab')],paint,True,True)
    ball(name+' · destello',base+r*(.61*axis+.29*up+.21*right),(.16*r,.14*r,.15*r),'fff9cf',8,5)

def spark(name,map_xy,x,h,r,n=8,stretch=1.,angle=0):
    """Estrella metálica, alternando facetas pulidas y en sombra."""
    def vertex(k,scale):
        a=k*pi/n+angle
        rr=(1. if k%4==0 else .73 if k%2==0 else .22) if n>4 else (1 if k%2==0 else .23)
        return (x+rr*r*scale*sin(a),h-rr*r*scale*cos(a)*stretch)
    vs=[]; fs=[]; cs=[]
    for k in range(2*n):
        x0,h0=vertex(k,1.)
        x1,h1=vertex(k+1,1.)
        a,b=vertex(k,1.075)
        c,d=vertex(k+1,1.075)
        lo,hi=(('b37439','f6c977') if k%2==0 else ('ffe29c','fff2c7'))
        j=len(vs)
        vs.extend([map_xy(a,b,.18),map_xy(c,d,.18),map_xy(x1,h1,.47),map_xy(x0,h0,.47),
                   map_xy(x0,h0,.47),map_xy(x1,h1,.47),map_xy(x,h,min(2.17,r*.32)),
                   map_xy(a,b,-1.24),map_xy(c,d,-1.24)])
        cs.extend(['513137','513137',lo,lo,lo,hi,hi,INK,INK])
        fs.extend([(j,j+1,j+2,j+3),(j+4,j+5,j+6),(j+1,j,j+7,j+8)])
    mesh(name,vs,fs,colors=cs,smooth=False)

# Altura, semiancho, frente, espalda y plano de la costura lateral.
BODY=[
 (157,20,-11,27,8),(166,28,-17,32,7),(178,58,-28,40,6),
 (190,65,-38,40,4),(201,65,-46,39,2),(215,64,-60,38,-1),
 (227,63,-70.2,37,-4),(237,63,-73,36,-6),(247,61,-72,35,-8),
 (256,58,-69,34,-10),(264,54.5,-65,32,-12),(280,51,-61,31,-14),
 (289,49,-60,31,-14),(294,50.5,-61,32,-14),(299,47,-60,31,-14),
 (302,44,-58,29.2,-15),(306,43.2,-57.2,27.7,-15),
 (313,43.9,-57,28,-15),(318,44,-57,29,-15)]
BIB=[(177,16),(189,25),(202,34),(217,41),(229,43),(237,42.5),
     (249,38),(258,33),(264,31),(277,27.6),(296,25),(305,24)]

def torso(a,h,pad=0):
    w,f,b,s=curve(BODY,h)
    c=cos(a); x=w*sin(a)
    if c>0:
        # La pechera salva el pliegue entre dos volúmenes, bajo la tela.
        roundness=fade(h,234,21)
        y=s-(s-f)*(c**.88)
        y+=roundness*(5.3*fade(x,0,13)-3.3*fade(abs(x),24,14))*c
    else:
        y=s+(b-s)*(-c)**.88
    dr=(.8*sin(9*a+h*.054)+.42*sin(14*a-h*.072))*fade(h,291,15)
    return x+(dr+pad)*sin(a), y-(dr+pad)*c,h

def front(x,h,pad=0):
    a=asin(max(-.999,min(.999,x/curve(BODY,h)[0])))
    return x,torso(a,h)[1]-pad,h

def bib_edge(h): return curve(BIB,h)[0]

def white_cloth(u,h,d=0.):
    edge=bib_edge(h)
    x=u*(edge-1.)
    dr=.42*cos(5.5*pi*u)+.13*sin(11*pi*u+.024*h)+.2*fade(abs(x),4.4,.99)
    p=front(x,h,1.88+dr+d)
    return p

def shadow_edge(x,h):
    # Proyectar las dos rupturas tonales en curvas diferentes, sin alterar
    # ni el contorno ni la costura de la blusa.
    a=abs(x)
    upper=4.4*fade(a,29.,15.)-5.1*fade(a,0,17.)-6.2*ease((a-43.)/18.)
    lower=2.4*fade(a,19.,13.)-8.6*ease((a-35.)/23.)
    return h+upper*fade(h,233,17.)+lower*fade(h,260,15.)

def jacket():
    def paint(a,h):
        r=abs(sin(a)); c=cos(a)
        hp=lerp(h,shadow_edge(curve(BODY,h)[0]*r,h),ease((c+.11)*3.))
        p=torso(a,hp)
        tint=grad(h,[(158,'262033'),(190,'272338'),(201,'1e1c2d'),(212,'49425c'),
                     (227,'615872'),(233,'574f66'),(234,'403951'),(249,'2c293f'),
                     (259,'252336'),(261,'211e30'),(264,'393550'),(278,'3c3850'),
                     (290,'353046'),(296,'2f2e43'),(299,'201d2b'),(318,INK)])
        back=grad(hp,[(207,'37324b'),(237,'2b283b'),(261,'37334e'),(281,'3c3855'),
                      (289,'37354c'),(293,'454057'),(297,'2c2940'),(302,'201b2c')])
        tint=mix(tint,back,ease((-c+.29)*1.98))
        dr=.95+.11*cos(8*a+.018*h)-.18*fade(c,0,.31)+.047*sin(17*a-.011*h)
        dr+=.18*fade(h,222,7)*fade(r,.79,.11)*ease(c*3)
        dr-=.21*ease((-c+.16)*2.7)*fade(h,244-r*20,22)
        dr-=.24*fade(h,298+1.45*sin(9*a),2.3)
        dr+=.125*fade(h,292+3*sin(7*a),1.8)
        dr-=.18*fade(h,288-4.5*sin(5*a),1.6)*fade(r,.75,.17)
        dr+=.11*fade(h,276-11.*sin(9*a+.8),2.8)*fade(r,.71,.21)
        return p,shade(tint,dr)
    hs=sorted(set(seq(61,157,318)+[189,201,213,223,233,234,257,261,264,292,296,298,299,300,302]))
    grid('Levita · cuerpo',circle(76),hs,paint,True,True)
    # Pinzas, curvatura de costadillo y costura longitudinal de la espalda.
    for sign in (-1,1):
        border('Costadillos',[torso(sign*(1.42+.11*cos(.053*(h-259))),h,.38) for h in seq(29,204,301)],SEAM,.6)
        border('Costura de la sisa',[torso(sign*(.93+.32*fade(h,226,26)),h,.46) for h in seq(26,202,299)],'282438',.44)
        rear=[torso(sign*(pi-.46-.11*fade(h,225,35)+.04*fade(h,283,13)),h,.79) for h in seq(31,212,308)]
        border('Espalda · vivo oscuro',rear,INK,1.07)
        tube('Espalda · hilo de oro',[(x,y+.63,h) for x,y,h in rear],.63,n=6)
    border('Espalda · centro',[torso(pi,h,.37) for h in seq(24,227,306)],INK,.54)
    grid('Jubón · talle',circle(72),[298,299.4,300.5,301,303,305,307],
         lambda a,h:(torso(a,h,1.1-.95*ease((h-300)/5)),shade(grad(h,[(298,BLACK),(299,'574d60'),(301,'2c2a40'),(306,'221f33')]),goldlight(a))),True)

    def bib(u,h):
        x,y,z=white_cloth(u,shadow_edge(u*(bib_edge(h)-1),h))
        high=grad(h,[(177,'a9806a'),(192,'b39580'),(201,'e7d6c6'),(212,'fcf2e6'),
                    (224,'fff6ec'),(233,'fff4e9'),(235.2,'ecdbcf'),(248,'ddcdc6'),
                    (255,'d2bfb7'),(263,'f9f0e6'),(281,'f4e7dc'),(293,'eddecf'),
                    (296,'c7afa0'),(298,'a88a82')])
        color=mix(high,'ba9d96',.36*fade(abs(u),.91,.063)+.29*fade(abs(u),.21,.05))
        color=mix(color,'ffead8',.25*fade(abs(u),.51,.10))
        shadeamount=.986+.023*cos(5.5*pi*u)+.019*sin(11*pi*u+.024*h)
        shadeamount-=.083*fade(abs(u)+.0027*(h-205),.69,.024)
        shadeamount+=.039*fade(abs(u)+.0027*(h-205),.738,.045)
        # Los pliegues muy someros de la pechera recogen una segunda luz,
        # y las dos colas de seda le dejan una sombra estrecha.
        ridge=.528+.063*sin(.105*h+u*.82)
        shadeamount-=.106*fade(abs(u),ridge,.086)*fade(h,215.,29.)
        shadeamount+=.052*fade(abs(u),ridge+.067,.056)*fade(h,218.,34.)
        shadeamount-=.08*fade(abs(u),.18+.0118*(h-217),.17)*fade(h,237.,13.)
        shadeamount-=.073*fade(abs(u),.86-.0015*(h-214),.05)*fade(h,262.,26.)
        shadeamount-=.095*fade(h,293.1-4*cos(7*u+.8),2.8)
        # Sombra de contacto en la tapeta, entre las dos colas del corbatín.
        color=mix(color,'562438',.81*fade(x,0,2.55)*ease((h-180)/8)*ease((229-h)/6))
        return (x,y,z),shade(color,shadeamount)
    rows=sorted(set(seq(42,179,298)+[229,233,234.2,235.2,253,257,260,263,293,296]))
    grid('Pechera · marfil',seq(58,-1,1),rows,bib)
    for s in (-1,1):
        # Tira azul superpuesta a ambos lados, con ojales de latón.
        def placket(t,h):
            w=lerp(1.55,12.8,ease((h-246)/23))
            x=s*(bib_edge(h)-.55-w*t)
            p=front(x,h,2.95+.65*sin(pi*t))
            col=grad(t,[(0,INK),(.13,'534d69'),(.33,'3f3c53'),(.84,'2c2941'),(1,INK)])
            return p,shade(col,.93+.084*cos(.19*h))
        grid('Refuerzo de ojales',seq(7),seq(22,246,300),placket)
        def piping(t,h):
            x=s*(bib_edge(h)+t*3.9-1.8)
            p=front(x,h,3.6+.36*sin(pi*t))
            c=grad(t,[(0,'3a2827'),(.11,'97623c'),(.24,'d6a461'),(.58,'fae5ac'),
                      (.85,'e4bd7f'),(.92,'8f5c38'),(1,'302030')])
            return p,shade(c,.88+.13*fade(h,220,21)+.084*sin(.16*h+s))
        grid('Vivos · costados',[0,.1,.24,.58,.84,.92,1],rows,piping)
        border('Pliegue', [white_cloth(s*(.37+.011*sin(h*.13)),h,.21) for h in seq(32,196,296)],'ae948d',.33)
        border('Tapeta · pespunte', [white_cloth(s*3.9/(bib_edge(h)-1),h,.25) for h in seq(42,193,297)],'ab968c',.38)
        border('Tapeta · satén',[white_cloth(s*5.3/(bib_edge(h)-1),h,.37) for h in seq(34,193,294)],'ffeedf',.56)
        for h in (264.8,286.5):
            x=s*(bib_edge(h)-6.5)
            button('Botón · casaca',front(x,h,4.2),5,(s*.32,-1,-.09))
    for h in (253,278):
        button('Perla · pechera',front(0,h,2.95),3.38)

# Las tres filas de control de la esclavina ciñen la gola, apoyan
# en la copa de la manga y se abren como una campana en el vuelo inferior.
# estación, ángulo del cuello, cresta (x,y,h), contorno (x,y,h).
CAP=[
 (0,0,0,-25,169,0,-39,183),
 (1,.23,11,-24,169,15,-39,187),
 (2,.46,25,-22,169.5,29,-38.5,191),
 (3,.70,43,-20,171,44,-35,201),
 (4,.97,55,-16.5,172,58,-26,214),
 (5,1.17,61,-13.5,173,64,-21,219),
 (6,1.30,65,-9,174,77,-19.3,222),
 (7,1.38,67,-6.5,174.5,86,-18,225),
 (8,1.44,70,-3.5,175,91,-16.5,234),
 (9,1.53,72,1,175,102,-11,241),
 (10,1.61,74,9,176,108,0,247),
 (11,1.73,74,17,176,110,18,255),
 (12,1.86,71,25,175,107,31,248),
 (13,2.,66,31,174.5,100,42,242),
 (14,2.11,60,34,174,82,48,238),
 (15,2.22,55,37,172,71,50,233),
 (16,2.32,48,39,171,63,54,223),
 (17,2.54,37,41,170,47,57,230),
 (18,2.84,18,42.5,169,24,60,239),
 (19,pi,0,43,169,0,61,249)]
def cape(s,u,v,pad=0):
    a,xx,yy,hh,x,y,h=curve(CAP,u)
    if v<=0:
        tx,ty,th=neck(1,a,.88,.18)
        t=v+1
        xx,yy,hh=lerp(tx,xx,t),lerp(ty,yy,t),lerp(th,hh,t)
        x,y,h=xx,yy,hh
        bulge=1.4*sin(pi*t)
        h-=.72*sin(pi*t)
    else:
        x,y,h=lerp(xx,x,v),lerp(yy,y,v),lerp(hh,h,v)
        bulge=sin(pi*v)*(2.5+1.65*cos(2.8*u+v)+.75*sin(4.4*u-v))
        bulge+=5.3*fade(u,10.5,2.5)*sin(pi*v)
        bulge+=3.*fade(u,7.,2.3)*sin(pi*v)
        bulge+=2.4*fade(u,13.,1.22)*sin(pi*v)
    out=atan2(x*.42,y*-1+7)
    if u<6: out*=.65
    if u>15: out=pi-(pi-out)*.66
    x+=sin(out)*bulge
    y-=cos(out)*bulge
    if v>-.72 and u<5.65 and x<curve(BODY,h)[0]:
        f=front(x,h,2.9)[1]
        y=min(y,f)
    if v>-.72 and u>15.5 and x<curve(BODY,h)[0]:
        r=torso(pi-asin(x/curve(BODY,h)[0]),h,2.5)[1]
        y=max(y,r)
    return (s*(x+pad*sin(out)),y-pad*cos(out),h)
def coat():
    us=seq(95,0,19)
    for s in (-1,1):
        def fabric(u,v):
            x,y,h=cape(s,u,v)
            c=grad(h,[(157,'30283f'),(164,'312d41'),(175,'4e4964'),(180,'48435e'),
                     (193,'403b57'),(219,'3f3957'),(247,'38344c')])
            light=.985+.031*sin(2*u+3*v)+.030*cos(u*3.8+v)-.021*sin(u*6.8-.8*v)
            # Sombra de la cinta sobre el raso y pliegue plano de la espalda.
            light-=.15*fade(u,3.49+.77*(.78-v),.28)*ease((v+.08)*5)*ease((.96-v)*6)
            light-=.11*fade(u,17.72-.86*v,.28)*fade(v,.37,.49)
            light+=.077*fade(u,18.15-.95*v,.32)*fade(v,.43,.4)
            light+=.076*fade(v,-.08,.19)
            light+=.10*fade(u,6+v*1.2,.41)
            light-=.16*fade(u,5.65+.78*v,.23)
            light-=.185*fade(u,9.5+.62*v,.55)
            light+=.06*fade(u,11+.7*v,.58)
            light-=.22*fade(u,14.4+.65*v,.49)
            light-=.14*fade(u,18.5-.34*v,.31)
            light+=.064*fade(u,17.9-.62*v,.48)
            light-=.17*ease((v-.85)*6)
            if u<=2.8:light-=.13*ease((h-167)*.14)
            return (x,y,h),shade(c,light)
        grid('Esclavina · raso',us,seq(6,-1,0)+seq(18)[1:],fabric)
        # Dobladillo replegado con galón independiente y línea de tinta.
        vs=[(-1.8,0,INK),(-1.17,0,'201e32'),(-.38,.39,'242139'),(.03,.38,BLACK),
            (.83,.58,'282335'),(1.82,.73,'31293d'),(2.27,.86,'4e3331'),
            (2.71,.99,'976438'),(3.36,1.12,'e2ad69'),(5.1,1.18,'fae0a0'),
            (5.97,1.07,'cf9e60'),(6.36,.99,'332238'),(7.16,.71,'343047'),(8.31,.36,'3b3751')]
        def hem(u,row):
            dh,r,col=row
            v=1-dh/max(15,curve(CAP,u)[-1]-curve(CAP,u)[3])
            p=cape(s,u,v,r)
            p=offset(p,h=.32)
            return p,shade(col,.95+.092*cos(u*1.35)+.055*sin(u*3.1))
        grid('Esclavina · doble vivo',us,vs,hem)
        # Forro, que asoma en las comisuras sobre la manga.
        def lining(u,t):
            # Volver por dentro de la misma superficie. Una cuerda recta
            # entre los dos cantos podría asomar a través de la curvatura.
            x,y,h=cape(s,u,1.017-.32*t,-.59-.65*t)
            h+=1.4+2.8*ease((u-8.1)*.52)*ease((15.7-u)*.63)*sin(pi*t)
            col=grad(t,[(0,BLACK),(.11,'11202c'),(.4,'184052'),(.72,'0b2632'),(1,'0d131f')])
            return (x,y,h),shade(col,.86+.1*cos(1.75*u))
        grid('Esclavina · forro petróleo',us,seq(7),lining)
        # La cinta nace debajo de la tachuela, separada del vivo inferior.
        # Abrir la diagonal hacia el hombro antes de rodear la copa.
        marks=[(0,3.38,.762),(1,3.54,.575),(2,3.94,.345),(3,4.94,.117),
               (4,6.8,-.022),(5,9.64,-.025),(6,11.93,-.017),(7,13.83,.07),
               (8,14.77,.19),(9,15.32,.44),(10,15.71,.72),(11,15.99,.999)]
        def strap(t,w):
            u,v=curve(marks,w)
            slope=ease((w-2.5)*.52)*ease((8.8-w)*.58)
            du=t*(.161+.37*fade(w,2.94,.92)+.076*fade(w,9,2.3))*(1-slope)*(1 if w<5 else -1)
            dv=t*(.054*slope-.022*(1-slope))
            # Dar relieve sobre el delantero. La cinta vuelve a su altura
            # original al pasar la cresta, donde se ve de perfil.
            p=cape(s,u+du,v+dv,.77+.36*cos(t*pi*.5)+.43*(1-ease((w-2.5)/1.7)))
            col=grad(t,[(-1,BLACK),(-.8,'674033'),(-.6,'daa366'),(-.2,'f5d593'),
                        (.21,'fff0b7'),(.58,'eac080'),(.76,'825336'),(1,INK)])
            return offset(p,h=-slope*.26),shade(col,.99+.055*cos(2.33*w))
        grid('Hombrera · galón',[-1,-.8,-.6,-.2,.21,.58,.76,1],seq(41,0,11),strap)
        button('Hombrera · tachuela',cape(s,3.42,.715,2.24),5.48,(s*.62,-1,-.12))
        button('Hombrera · pasador',cape(s,12.95,.77,.94),3.6,(s,.51,-.37))
    def compass(x,h,d):
        s=1 if x>0 else -1
        lo,hi=16.0,19.
        for _ in range(11):
            u=(lo+hi)*.5
            row=curve(CAP,u)
            v=(h-row[3])/(row[-1]-row[3])
            if abs(cape(1,u,v)[0])<abs(x):hi=u
            else:lo=u
        return x,cape(s,u,v)[1]+d+.42,h
    spark('Espalda · rosa de los vientos',compass,0,202,23.5,8,1.08)
    spark('Espalda · lucero menor',compass,0,234,4.4,4,1.16)
    tube('Espalda · hilo de plata',[compass(0,h,.2) for h in seq(9,215,232)],.62,n=7)

def neck(s,a,t,pad=0):
    top=143.0+.56*cos(a)+1.85*fade(a,0,.71)+3.95*fade(a,0,.137)
    end=159.25+5.75*max(0,cos(a))+.4*sin(a*2)
    h=lerp(top,end,t)
    r=22.88-.78*fade(t,.52,.33)+2.08*ease((t-.73)*4)
    angle=a+.064*(1-t)*fade(a,0,.12)
    drape=3.19*ease((h-154)/9)*fade(a,0,.51)
    return (s*(r+pad)*sin(angle),8-(r-.16+pad)*cos(angle)-drape,h)

def collar():
    for s in (-1,1):
        us=seq(48,0,pi)
        rows=[(0,.35,INK),(.043,.48,'5d3626'),(.086,.68,'d39347'),
              (.135,.8,'ffdf8d'),(.171,.7,'ffd279'),(.19,.49,'a77749'),
              (.206,.26,'271931'),(.24,.12,'302b40'),(.44,.12,'3d3855'),
              (.68,.19,'393552'),(.84,.21,'342e48'),(.93,.36,'271f37'),
              (.97,.51,'171426'),(1,.61,'241f35')]
        def velvet(a,row):
            t,p,c=row
            l=.92+.11*cos(3*a+.6)+.044*sin(9*a)+.095*sin(2*a)
            if t<.2:l=goldlight(a)
            return neck(s,a,t,p),shade(c,l)
        grid('Gola · cuello militar',us,rows,velvet)
        grid('Gola · vista interior',us,[(0,0,INK),(-.97,0,'75523a'),(-1.4,.06,'432c32'),*[(-1.91,t,INK) for t in (.14,.23,.35,.46,.59,.7,.8,.91,1)]],
             lambda a,v:(neck(s,a,v[1],v[0]),v[2]))
        # Filete vertical inclinado, con encuentro redondeado en el pico.
        def fold(t,v):
            a=.134*t
            x,y,h=neck(s,a,v,.74+.39*sin(t*pi))
            lip=max(0,h-157)
            y-=.12*lip+.051*lip**2
            return (x+s*.81*v,y,h),gild(t,1.03+.09*cos(4*v))
        grid('Gola · presilla',seq(9),seq(17,.06,.99),fold)
        border('Gola · ribete interior',[fold(0,t)[0] for t in seq(13)],INK,.43)
        border('Gola · cuello alto',[neck(s,a,.02,.43) for a in us],INK,.52)
        border('Gola · solapa', [cape(s,u,-.937,.33) for u in seq(64,0,19)],'211b34',.67)

def gem():
    # Engaste romboidal de 6 biseles, tabla y ocho facetas de turmalina.
    coords=[(0,-1),(.92,-.09),(1,0),(.92,.09),(0,1),(-.92,.09),(-1,0),(-.92,-.09)]
    def mount(x,h,r,z):
        hh=h*9.92*r
        return x*8.68*r,-29.65-.94*hh-z,168.7+hh
    def bezel(k,v):
        r,z,c=v
        return mount(*coords[k],r,z),shade(c,1.-.137*sin(k*pi/4+.92))
    grid('Broche · cerco de oro',list(range(8)),[(.91,-6.2,INK),(1.141,-1.4,'221823'),(1.09,0,'58322d'),
         (.98,1.03,'e2a656'),(.89,1.38,'fff3b4'),(.751,1.44,'fab950'),
         (.69,1.53,'7a482b'),(.66,1.33,'103640')],bezel,True)
    vs=[]; cs=[]; fs=[]
    for i,col in enumerate(['004652','097387','19a0ad','2de1db','11919c','0a677d','177687','066069']):
        b=len(vs)
        vs.extend([mount(*coords[i],.656,1.7),mount(*coords[(i+1)%8],.656,1.7),mount(0,0,1,4.86)])
        cs.extend([col,shade(col,1.1),shade(col,1.42)])
        fs.append((b,b+1,b+2))
    mesh('Broche · aguamarina',vs,fs,colors=cs,smooth=False)
    mesh('Broche · reflejo',[(-.13,-28.23,164.4),(-1.68,-33.01,168.13),(-.24,-34.64,168.7),(.61,-34.17,168.54)],[(0,1,2,3)],
         colors=['319da2','a0ffff','edffff','49d4dd'])
    ball('Broche · brillo',(-.81,-33.91,168.08),.66,'fffcdd',9,6)

# Patrón de la falda. El segundo radio controla el fondo y el último
# campo el desplazamiento de la cintura respecto de los tobillos.
SKIRT=[(311,43,42,-15.5),(319,44.6,43,-15.55),(326,47.7,44.2,-15.65),
       (338,55.8,46.5,-14.65),(353,64,50.8,-12.65),(375,74.35,57.5,-9.95),
       (393,82,64.5,-8.34),(418,92.8,72.5,-6.74),(443,102,79.6,-5.2),
       (475,113.5,87.25,-3.5),(499,121.5,93.5,-2.6),(526,126,95.5,-2.55)]
# El primer campo gobierna el pigmento y el dibujo del bajo. Así la pintura
# puede volver sobre el quiebre sin cruzar el tejido.
PLEAT=[
 (0.,-6.2,0.335),(-.041,-3.04,0.69),(-.06,-.07,0.9),(-.057,1.6,0.97),
 (-.045,2.39,0.997),(-.014,2.53,1.009),(.022,2.5,1.037),(.096,2.27,1.05),
 (.2,2.08,1.038),(.34,1.66,0.998),(.45,1.43,0.995),(.60,1.25,1.02),
 (.72,1.28,1.02),(.821,1.52,1.01),(.89,1.96,0.99),(.92,2.09,0.96),
 (.94,2.12,0.951),(.951,1.46,0.88),(.982,-3.36,0.66)]
COUNT=22
# Recorrido real de la tabla, de valle a valle. El lado en sombra forma una V
# profunda y la cara iluminada tiene un quiebre breve antes de abrirse.
FOLD=(0.,.042,.075,.095,.114,.136,.159,.21,.30,.41,.53,.64,.74,.801,
      .836,.856,.876,.903,.957)

def fold_angle(i,j,t):
    # Las dos tablas comparten el mismo fondo, incluso en la costura del atlas.
    def seam(k):
        return .025*sin(k*3.64)*tau/COUNT+.008*sin(t*pi*.84+k*1.31)+.0018*sin(k*2+t*pi*2)
    q=FOLD[j]
    return (i+.058+q)*tau/COUNT+lerp(seam(i),seam((i+1)%COUNT),q)

def skirt(a,h,d=0):
    w,b,y=curve(SKIRT,h)
    return ((w+d)*sin(a),y-(b+d)*cos(a),h)
def length(a):
    return 517.5-20.7*sin(a)**2-1.6*cos(a)+.63*cos(5*a)-1.26*sin(3*a+.55)
def hemrows():
    # Distancias respecto del bajo. Los dos galones son parte de la misma
    # topología que el paño, de modo que siguen sus entrantes.
    return [(31,0,None),(27.42,0,'403b57'),(26.7,.04,'2e2233'),
            (26.15,.24,'966945'),(25.44,.4,'f4d38d'),(23,.48,'eac078'),
            (22.3,.36,'ba8b55'),(21.91,.12,'452837'),(21.24,0,'493f57'),
            (17.69,0,'3d3556'),(17.03,.04,'432b36'),(16.6,.2,'9d6948'),
            (15.82,.38,'f4d498'),(14.25,.48,'eac180'),(11.7,.41,'e3b574'),
            (11.13,.21,'93683d'),(10.6,0,'362333'),(10.12,0,'3a3552'),
            (4,0,'453c5d'),(1.5,0,'3b344e'),(.74,-.21,'211c33'),(0,-.68,'141225')]
def skirtbase():
    rows=[(-1,t,None) for t in seq(35)[:-1]]+hemrows()+[(.14,-2,'0e121e'),(2,-3,'111722'),
                 (13,-3.8,'191c2b'),(27,-4.1,'17222f'),(41,-4.5,'192b39')]
    def paint(key,row):
        i,j=key
        u,delta,brightness=PLEAT[j]
        base=(i+.164+.025*sin(i*3.64)+u)*tau/COUNT
        hem=length(base)+.52*sin(i*2.52)+.41*(.42-u)+delta*.15
        dr,pad,c=row
        if dr<0:
            t=pad
            h=lerp(317,hem-31,t); pad=0
        else:
            h=hem-dr
        t=sat((h-319)/181)
        a=base+.008*sin(t*pi*.84+i*1.31)+.0018*sin(i*2+t*pi*2)
        ripple=(.28*sin(4.13*i+u*2.8+h*.04)+.31*sin(t*4* pi+i*2))*sin(t*pi)
        p=skirt(fold_angle(i,j,t),h,pad+ripple+delta*(.15+.85*t**.72)-1.4*ease((326-h)/7))
        b=0.961+.047*sin(i*4.32)+.036*cos(i*2.2+.9*t)+.048*cos(a*8+t*1.5)
        if c is None:
            c=grad(t,[(0,'272337'),(.045,'39334e'),(.117,'55516c'),(.283,'494460'),(.39,'464160'),
                      (.73,'423c5e'),(.86,'433e5b'),(1,'4c4564')])
            # Trazos oblicuos del brillo en el raso. La posición de la
            # pincelada cambia de un pliegue al siguiente.
            b+=.105*fade(t,.242+u*.29,.066)*sin(i*2.13+2.17)
            b-=.119*fade(t,.534-u*.27,.049)*sin(i*4.34+1.3)
            b+=.084*fade(t,.311+u*.44,.13)*cos(.72+i)
            b-=.085*fade(t,.841-u*.145,.11)
            b-=.109*fade(u,.945-.22*t,.085)*fade(t,.436,.25)
            b+=.078*fade(t,.544-u*.283+.11*cos(i*2.7),.041)*sin(u*pi)
            b*=1-.16*fade(t,.052,.045)
        else:
            b+=.067*cos(4.5*a+.72*u)*fade(dr,17,12)
        atten=.96+.04*ease((h-318)/113)
        return p,shade(c,b*lerp(1,brightness,atten))
    grid('Falda · veintidós tablas',[(i,j) for i in range(COUNT) for j in range(len(PLEAT))],rows,paint,True)
    for i in range(COUNT):
        pts=[]
        for row in rows:
            p=paint((i,4),row)[0]
            a=atan2(p[0],-p[1]-4.)
            r=(.32+.18*ease((p[2]-335)/110))*(.08+.92*ease((p[2]-327)/12))
            pts.append((*offset(p,.09*sin(a),-.09*cos(a)),r))
            if row[0]==0:break
        border('Falda · línea de quiebre',pts,'1c192c',.49,sides=4)
    # Canesú interior oscuro y festón de tafetán, cosido debajo del vuelo.
    def lining(a,ratio):
        wave=sin(22*a-.2)
        t=ratio[0]
        end=length(a)+5.3+1.89*wave+1.28*sin(11*a+1.7)-1.16*sin(a)**2
        h=lerp(456,end,t)
        # Cota interior de las 22 tablas, incluido el retorno del galón.
        # Compartimos su patrón polar. El frunce solo puede entrar más, nunca
        # salir y cortar el retorno de una tabla al animar la rodilla.
        deep=min(fold[1] for fold in PLEAT)
        turn=min(pad for dr,pad,_ in rows if dr>=0)
        envelope=deep*(.15+.85*sat((h-319)/181)**.72)+turn-.86
        depth=envelope-2.55-1.28*(1-wave)*(.30+.70*t)-.48*(1+cos(44*a-.63))
        x,y,h=skirt(a,h,depth+min(0,ratio[1]))
        col=ratio[2]
        k=.94+.338*wave+.36*cos(22*a+.86)-.19*fade(sin(a),0,.35)
        return (x,y,h),shade(col,k)
    # En las últimas cuatro filas, recoger la vuelta hacia dentro en cada
    # estación. Acortarla para que no atraviese la cara vista al cambiar de talla.
    grid('Falda · enagua de tafetán',circle(198),
         [(0,3,'111526'),(.47,1,'101e2b'),(.71,0,'0f2630'),(.82,0,'1a3842'),
          (.94,0,'254d59'),(.975,0,'2c5965'),(.99,-.2,'214858'),
          (1,-.83,'080f1d'),(.994,-1.83,'0a141f'),(.955,-2.44,'1c3742'),
          (.9,-2.9,'132c3b'),(.84,-3.2,'131627')],lining,True)

def coattails():
    for s in (-1,1):
        def point(u,t,d=0):
            a=lerp(.609+.057*t,2.49+.175*t,u)
            h=lerp(318,380+8.5*sin(pi*u)-3.9*u+1.44*sin(3.9*pi*u+.6),t)
            # Sacar la tela de debajo del cinturón al borde de la primera tabla.
            rise=2.+1.9*ease(t)-4.1*ease((325-h)/6.)
            ripple=(1.08*sin(3.23*u+.4)+1.02*sin(15*u+.22))*sin(t*pi)
            # El faldón izquierdo monta sobre el paño bordado. Darle holgura
            # en la costura de la cintura y en el vuelo sobre la cadera.
            flap=0.
            if s>0:
                lift=.84+1.2*fade(h,324,3.6)+2.46*ease((h-338)/42)
                flap=lift*ease((h-319)/4)*ease((.32-u)/.14)
            # Una vuelta corta conserva el filo sin hundirlo en los pliegues.
            dr=rise+ripple+flap+(d*.36 if d<0 else d)
            return skirt(s*a,h,dr)
        def paint(u,v):
            t,depth,c=v
            p=point(u,t,depth)
            front_seam=sat(u*5)*sat((1-u)*4)
            light=(.92+.087*sin(6.3*u)+.065*sin(14*u+.6*t)+.086*cos(16*u))*lerp(.76,1.,sat(.31+9*front_seam))
            if c is None:
                c=grad(t,[(0,'221e30'),(.127,'302d42'),(.355,'49435d'),(.76,'403957'),(.90,'3c354e')])
                light+=.14*fade(u,.182*t,.027)
                light-=.21*fade(u,.64-.103*t,.055)
                light+=.14*fade(u,.6-.11*t,.032)
            return p,shade(c,light)
        us=sorted(seq(30)+[.009,.981,.992])
        rows=[(t,0,None) for t in seq(11,0,.865)]+[(.89,.02,'251b26'),(.90,.31,'ae7640'),
          (.915,.46,'fce09c'),(.944,.44,'e4b870'),(.96,.31,'926039'),(.965,.17,'211a2b'),
          (.985,0,'272238'),(1,-.32,'121322'),(.994,-1.1,INK),(.96,-2.5,'211e32')]
        grid('Faldón del jubón',us,rows,paint)
        for rear in (False,True):
            def piping(w,v):
                u=(1.-w if rear else w)
                c=gild(w/.047,.97+.09*sin(v*4))
                p=point(u,v,.63+.22*sin(w*64))
                return p,c
            grid('Faldón · galón lateral',seq(7,0,.047),seq(21,.04,.965),piping)
            border('Faldón · costura', [point(1. if rear else 0,t,.02) for t in seq(22)],INK,.61)

# Paño bordado sobre la tabla izquierda. Se traza el bastidor en coordenadas
# propias y luego se proyectan todos los hilos sobre el volumen del vuelo.
def pennant(u,h,d=0):
    t=sat((h-325)/170)
    theta=lerp(.672-.223*t,.914+.135*t,u)
    r=2.1+2.1*ease(t)+1.15*sin(pi*u+.6)*sin(pi*t)+d-3.7*ease((374-h)/35.)
    return skirt(theta,h,r)
def pennant_end(u):
    return 507.-10.65*ease(u*1.98)-3.7*u+.58*sin(7*u)
def embroidery():
    def paint(u,row):
        dist,pad,c=row
        end=pennant_end(u)
        if dist<0: h=lerp(324,end-31,pad); pad=0
        else:h=end-dist*(.765+.235*ease((dist-27.)/4))
        p=pennant(u,h,pad)
        light=.97+.052*cos(u*7+.5)-.089*fade(u,.116,.053)+.073*fade(u,.23,.13)
        if c is None:
            c=grad(h,[(324,'272238'),(355,'423b51'),(392,'433d58'),(431,'48405d'),(487,'493f5e')])
            light+=.092*fade(h,373+u*51,25)
        return p,shade(c,light)
    grid('Falda · paño de la luna',seq(24),[(-1,t,None) for t in seq(12)[:-1]]+hemrows(),paint)
    for u in (0,1):
        border('Bordado · canto',[pennant(u,h,.16) for h in seq(29,379,pennant_end(u))],INK,.67)
    def selvedge(u,h):
        v=1-(.5+u*2.86)/(.244*(h-318)+13)
        return pennant(v,h,.62),gild(u,.95+.12*cos(h*.145))
    grid('Bordado · festón',seq(6),seq(32,378,489),selvedge)
    def stitch(x,h,d=.8):
        u=(x-51.)/52.
        return pennant(u,h,1.01+d)
    spark('Bordado · estrella polar',stitch,76,437.5,13.3,8,.98,-.11)
    spark('Bordado · estrella guía',stitch,58.4,454,5.25,4,1.34,-.165)
    # Creciente: la cara interna y la externa se encuentran en dos puntas.
    def crescent(u,v):
        a=lerp(-1.25,2.68,v)
        b=lerp(-.85,2.09,v)
        x0=80.4+10.42*cos(a)
        h0=456.2+9.96*sin(a)
        cut=4.36*max(.001,sin(pi*v))**1.15
        x1=x0-cut*cos(b+.24)
        h1=h0-cut*sin(b+.24)
        return stitch(lerp(x0,x1,u),lerp(h0,h1,u),1.2+.49*sin(pi*u)),gild(.12+.77*u,.88+.13*sin(a*2))
    grid('Bordado · media luna',seq(6),seq(30,.005,.996),crescent)
    # Hilván filigranado y pequeños nudos en relieve.
    def flourish(t):
        return curve([(0,53,480),(1,59,473.9),(2,69,471.4),
                      (3,79,471.5),(4,88,470),(5,94,465)],t)
    tube('Bordado · filigrana',[(*stitch(*flourish(t),.89),.16+.84*sin(pi*t/5)**.75) for t in seq(36,.002,4.998)],.64,n=7)
    for x,h,r in [(59,471,.73),(62,468,1.),(66.4,466,.63),(71,462,.49),
                  (81,471,.55),(90,457,.63),(91,470,.62),(56,477,.49),(63,443,.36)]:
        ball('Bordado · nudo de oro',stitch(x,h,1.2),r,'f9da8f',7,4)

# Cinturón de cuero, remate bruñido y hebilla con esquinas cortadas.
def leather(a,h,pad=0):
    r=46.28+.89*fade(h,324,3.15)+.58*fade(h,307,2.8)
    return ((r+pad)*sin(a),-15.6-(45.27+pad)*cos(a),h+.61*cos(a))
def belt():
    stops=[(304.2,-2,INK),(304.5,-.67,'221b26'),(305.,.14,'171320'),(305.45,.47,'292232'),
           (306.26,.65,'9a8266'),(306.9,.79,'4f4853'),(307.7,.82,'3d3846'),
           (309,.87,'514959'),(310.8,.86,'4e475a'),(314.5,.77,'474154'),
           (319,.85,'423d50'),(322,.79,'3e3649'),(323.6,.74,'242031'),
           (324.33,.67,'5b5058'),(325.01,.51,'7d6246'),(325.63,.22,'2a1f28'),
           (326.47,-.2,'110f17'),(326.88,-1.73,'0c0d13')]
    def panel(a,v):
        h,pad,c=v
        light=.94+.065*cos(a*9+.6)+.053*sin(5.2*a-.4)+.081*cos(1.85*a-.07*h)
        light+=.14*fade(sin(a+.41),0,.207)
        return leather(a,h,pad),shade(c,light)
    grid('Cinturón · cuero granate',circle(82),stops,panel,True)
    for a in (-.91,-.715,.558,1.74,-2.61):
        def keeper(t,h):
            c=grad(t,[(-1,'191523'),(-.82,'261f23'),(-.65,'96826b'),(-.55,'4d4450'),
                (-.27,'645f74'),(.29,'413d51'),(.56,'393247'),(.72,'241d26'),(1,INK)])
            return leather(a+.065*t,h,.95+.88*cos(pi*t/2)),shade(c,.89+.14*fade(h,309,2.55))
        grid('Cinturón · presilla',seq(10,-1,1),seq(10,304,327),keeper)
    # Hebilla biselada, con aguja y sombra de contacto.
    path=[(-8.3,-12.4),(10.2,-12.4),(12.6,-10.3),(12.6,10.3),(10.2,12.4),(-8.3,12.4),(-12.43,5.3),(-12.83,0),(-12.43,-5.3)]
    def latch(x,h,d):
        return x+1.,-63+x*x/116.-d,h+316.88
    def buckle(i,v):
        x0,h0=path[i]; scale,depth,c=v
        p=latch(x0*scale,h0*scale,depth)
        return p,shade(c,.9+.1*cos(.83*i)+.145*sin(2.27*i))
    grid('Cinturón · hebilla',list(range(len(path))),[(1.2,-1.31,BLACK),(1.211,.62,INK),
         (1.142,1.15,'342230'),(1.057,1.42,'9f6839'),(1.,1.81,'f6cc7e'),(.903,2.07,'fff6bb'),
         (.819,2.07,'f4c37c'),(.739,1.34,'b37d48'),(.691,1.,'5c3826'),(.673,.29,INK),(.696,-2.45,BLACK)],
         buckle,True)
    points=[]
    for t in seq(18):
        x=lerp(-12.6,-2.93,t)
        d=1.34+1.07*fade(t,.22,.37)-3.1*ease((t-.76)/.24)
        points.append((*latch(x,.33*sin(t*pi),d),1.31-.63*ease((t-.69)/.26)))
    tube('Hebilla · aguja',points,1.19,n=10)
    for x in (-3.4,9.2):
        a=asin(x/46)
        ball('Cinturón · ojal',leather(a,316.3,1.12),(1.15,.74,1.02),'241e2a',9,6)
    button('Cinturón · remache',leather(.7,309.8,1.05),1.58,(.63,-.78,0))

# Cordón carmesí con trenza, bucles huecos y dos terminales de metal.
def belt_knot():
    def strand(label,keys,r,phase):
        pts=[]; angles=[]
        for k in range(len(keys)-1):
            p=Vector(skirt(*keys[k][1:]))
            q=Vector(skirt(*keys[k+1][1:]))
            steps=max(9,int((q-p).length*1.12)+1)
            for t in seq(steps,k,k+1)[(1 if k else 0):]:
                a,h,d=curve(keys,t)
                pts.append(skirt(a,h,d))
                angles.append(a)
        def braid(n,turn,length,i):
            # Alternan las hebras de seda, iluminadas en la cresta.
            outward=sin(angles[i])*n.x-cos(angles[i])*n.y
            lum=.27+.324*outward-.066*n.x-.122*n.y-.194*n.z+.03*sin(.49*length)
            lum+=.109*sin(turn)-.192*fade(sin(.5*turn+.785),0,.317)
            lum+=.069*fade(sin(.5*turn+.113),0,.21)
            return grad(lum,[(0,'241221'),(.18,'461728'),(.29,'6c1c29'),(.5,'9e2735'),
                             (.75,'da4647'),(.9,'ed6753'),(1.13,'ffae74')])
        tube(label,pts,r,braid,12,twist=1.05,phase=phase)
    strand('Lazada · cinta de anclaje',[(0,.465,322,-1.9),(1,.556,325.3,2.57),
            (2,.685,329.4,5.3),(3,.806,336.6,7.8)],2.24,.3)
    strand('Lazada · vuelta interior',[(0,.849,337,8.1),(1,.666,339.9,9.71),(2,.418,348,10.26),
        (3,.281,354.6,9.18),(4,.326,362.9,8.52),(5,.435,365.2,7.68),
        (6,.566,359.5,6.75),(7,.713,346.8,6.87),(8,.815,337,7.52)],2.91,.74)
    strand('Lazada · vuelta exterior',[(0,.815,336.3,7.7),(1,.994,340.2,9.85),(2,1.166,349.2,10.29),
        (3,1.239,359.1,9.92),(4,1.16,364.9,9.15),(5,1.035,363.,8.13),
        (6,.914,354.6,7.6),(7,.864,344.7,6.41),(8,.812,338.4,6.16)],2.92,1.17)
    for i,a in enumerate((.564,.728)):
        end=401.1+i*2.4
        strand('Lazada · caída',[(0,.779+.064*i,336,7.5),(1,.702+.106*i,352,8.5),
               (2,.629+.126*i,368,7.55),(3,a,end,7.68)],2.39,i)
        cy=skirt(a,end,7.68)
        def ferrule(t,v):
            dh,r,c=v
            v=cy[0]+r*cos(t)+.097*dh,cy[1]+r*sin(t)-.23*dh,end+dh
            top=.86-.13*sin(t)-.15*cos(t)+.083*sin(t*2)
            return v,shade(c,top)
        grid('Lazada · herrete',circle(12),[(-1,2.7,INK),(-.43,3.4,'4a2b23'),
            (.45,3.49,'f6c276'),(1.5,3.49,'ffe1a1'),(2.5,3,'a36839'),(3.7,2.9,'60422b'),
            (4.3,3,'f4ca77'),(8.4,3.05,'ffdf89'),(12.9,3.33,'dca353'),
            (13.9,3.61,'ffea94'),(14.98,3.53,'74432c'),(15.68,2.93,INK)],ferrule,True,True)
    pos=skirt(.803,336,8.6)
    ball('Lazada · corazón',pos,(5.44,4.55,5.63),SCARLET,16,9,
         lambda x,y,h:grad(.3-.22*x-.28*y-.31*h,[(0,'35111d'),(.3,'711a27'),(.55,'c23844'),(1,'ff9170')]))
    for a in (.72,.805,.89):
        def knot(n,t,d,i):
            return shade('b82f3a',.86-.24*n.z-.23*n.y-.18*n.x+.137*cos(2*t))
        tube('Lazada · nudo',[skirt(a-.0017*h,336+h,9.45+3.6*sqrt(max(.01,1-(h/5.1)**2))) for h in seq(10,-5,5)],1.31,knot,8,twist=1.)

def bow():
    # Dos puntas de seda con torsión, un borde exterior más largo que el otro.
    for s in (-1,1):
        def ends(u,t,d=0):
            hh,xm,w=curve([(0,183,3.25,2.61),(.11,193,6.45,7.05),
                        (.32,208,11.45,12.36),(.55,225.6,12.96,13.56),
                        (.79,243.1,16.91,6.32),(1,258.2,21.42,.15)],t)
            xc=xm*(1-.138*sin(pi*t))
            x=s*(xc+u*min(w*.949,xc-.401)+.44*sin(pi*t)*sin(u*3.55+8.18*t)*(1-u*u))
            h=hh+u*(1.09+2.26*sin(t*pi))*(1-t)+s*t*1.21
            # El revés se apoya en la camisa y las puntas se separan
            # progresivamente siguiendo la curvatura que toma el lazo.
            y=curve([(0,-45.35),(.12,-48.74),(.29,-60.12),(.45,-71.1),
                     (.6,-79.7),(.73,-81.7),(.88,-82.8),(1,-85.12)],t)[0]
            y-=2.88*ease((t-.49)/.50)
            y+=4.1*u*sin(t*pi*.78)*(1-.96*ease((t-.68)/.32))+.64*s*t
            y+=2.4*sin(pi*(1.25*u+.68*t))*fade(t,.23,.168)
            # Acompañar la curva de la pechera. Mantener la punta libre en perfil.
            paño=front(x,h)[1]
            y=lerp(min(y,paño-5.48),paño-5.73-.82*sin(2.2*u+t)-5.02*ease((t-.75)/.25),ease((t-.22)/.44))
            return x,y-d,h
        def tip(u,t):
            p=ends(u,t)
            c=grad(u,[(-1,'651e26'),(-.9,'8b242d'),(-.41,'b3313a'),(-.29,'cc3e47'),
                      (0,'c93e46'),(.32,'bc343e'),(.76,'aa2d35'),(.98,'6f1f29')])
            light=.74+.243*ease((t-.08)/.26)+.13*fade(t,.47+u*.073,.16)
            light-=.32*fade(u,-.48+.35*t,.19)*fade(t,.23,.23)
            light+=.15*fade(u,.57-.34*t,.128)*fade(t,.37,.31)
            light-=.26*fade(u,.12+.61*t,.18)*fade(t,.138,.181)
            light+=.17*fade(u,.5-.5*t,.144)*fade(t,.28,.124)
            light+=.081*fade(u,-.71+.42*t,.16)*fade(t,.51-.094*u,.13)
            light-=.096*fade(u,.49-.52*t,.14)*fade(t,.71,.13)
            light+=.098*fade(u,.69+.17*t,.085)*fade(t,.75,.19)
            return p,shade(c,light*1.018)
        grid('Corbatín · cola de seda',seq(20,-1,1),seq(33),tip)
        border('Corbatín · filete de seda', [ends(-1,t,.04) for t in seq(25)]+[ends(1,t,.04) for t in seq(25,1,0)],'541a27',.305)
        # Cantos superiores y nervio de las alas frontales.
        def wing(u,t,d=0):
            x0,ww=curve([(0,3.1,2.18),(.3,8,7.34),(.64,14.58,11.76),(.89,18.18,11.82),(1,19.26,7.82)],t)
            x=s*(x0-.73*u*t+.68*sin(pi*u)*t**2)
            h=182.02-1.52*t+u*ww-.67*cos(pi*u)*sin(pi*t)
            y=-44.95+2.37*t+1.59*cos(2*pi*u-.43*t)-1.74*fade(u,.09,.17)-3.05*sin(pi*t)
            y-=.57*(h-181.)+1.84*ease((t-.61)/.39)-2.19*ease((-u-.045)/.955)
            return x,y-d,h
        def loop(u,t):
            k=u+.18*cos(pi*t)+.108*sin(pi*t*1.65)
            c=grad(k,[(-1,'571527'),(-.76,'a52b37'),(-.5,'cc4144'),(-.4,'8f242c'),
                      (-.07,'6b1520'),(.18,'bd3136'),(.36,'e25a52'),(.76,'a62e39'),(1,'5c111b')])
            val=1.064+.108*fade(t,.74,.19)-.09*t**7
            return wing(u,t),shade(c,val)
        grid('Corbatín · ala',seq(17,-1,1),seq(15),loop)
        border('Corbatín · sedal',[wing(-1,t) for t in seq(18)]+[wing(u,1.) for u in seq(10,-.85,1.)]+
               [wing(1,t) for t in seq(18,.95,0)],'4b1522',.7)
        def underside(u,t):
            p=wing(u,t)
            return offset(p,y=max(.35,6*sin(pi*t)*cos(pi*u/2))),shade('631c26',.84+.12*sin(4*u))
        grid('Corbatín · reverso',seq(7,-1,1),seq(9),underside)
        border('Corbatín · reflejo',[(*wing(.337-.122*cos(pi*t)-.103*sin(pi*t*1.65),t,.19),.53*sin((t-.41)*pi/.55)) for t in seq(14,.41,.96)],'f47959',.44)
    ball('Corbatín · nudo',(0,-48.12,182.8),(5.41,5.32,8.88),'a62a30',18,11,
         lambda x,y,h:grad(.43-.22*x-.19*y-.32*h+.12*cos(x*9),[(0,'451826'),(.35,'701122'),(.59,'ad2b34'),(.87,'db5242'),(1,'f7946d')]))

def build():
    jacket()
    coat()
    collar()
    bow()
    gem()
    skirtbase()
    coattails()
    embroidery()
    belt()
    belt_knot()
