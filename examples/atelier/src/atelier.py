"""Geometría, materiales pintados y proyecciones del estudio de Aster."""
from pathlib import Path
from math import sin, cos, pi
from functools import lru_cache
import bpy
import bmesh
from mathutils import Vector
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
REF = ROOT / "referencias" / "Aster.png"
SCALE = 0.00169
OUTPUT = None

def group(name, parent=None):
    global OUTPUT
    OUTPUT = bpy.data.collections.new(name)
    (parent or bpy.context.scene.collection).children.link(OUTPUT)
    return OUTPUT

def clear():
    bpy.data.batch_remove(ids=list(bpy.data.objects))
    bpy.data.orphans_purge(do_recursive=True)
    _pixels.cache_clear()
    _image.cache_clear()
    _material.cache_clear()

def xyz(p):
    return (p[0]*SCALE,p[1]*SCALE,(1000-p[2])*SCALE)

@lru_cache(maxsize=4096)
def _hex(s):
    s = s.strip('#')
    if len(s)==3: s=''.join(t*2 for t in s)
    return tuple(int(s[i:i+2],16)/255.0 for i in (0,2,4))

def rgb(v):
    return _hex(v) if isinstance(v,str) else v[:3]

def linear(c):
    return tuple(float(max(0,t)/12.92 if t<0.04045 else ((t+0.055)/1.055)**2.4) for t in rgb(c))

def mix(c1,c2,t):
    t = min(1, max(0,t))
    return tuple(x+(y-x)*t for x,y in zip(rgb(c1),rgb(c2)))

def shade(c,factor):
    return tuple(min(1,max(0,t*factor)) for t in rgb(c))

@lru_cache(maxsize=16)
def _image(ref):
    path = ROOT / 'referencias' / ref
    img=bpy.data.images.load(str(path),check_existing=True)
    img.colorspace_settings.name='sRGB'
    if not img.packed_file: img.pack()
    img.filepath='//../referencias/'+path.name
    for packed in img.packed_files:
        packed.filepath=img.filepath
    return img

@lru_cache(maxsize=8)
def _pixels(ref):
    im=_image(ref)
    w,h=im.size[:]
    arr=np.empty(w*h*4,dtype=np.float32)
    im.pixels.foreach_get(arr)
    return arr.reshape(h,w,4)[::-1,:,:3]

def sample(u,v,ref='Aster.png'):
    a=_pixels(ref)
    return tuple(float(v) for v in a[max(0,min(a.shape[0]-1,round(v))),max(0,min(a.shape[1]-1,round(u)))])

@lru_cache(maxsize=2048)
def _material(color, ref, attr):
    label = '· '.join([Path(ref).stem] if ref else [])
    if not label: label='Pigmento'
    if attr: label += ' · Degradado'
    elif color!=(1,1,1):
        label += ' · '+''.join('%02X'%min(255,max(0,round(v*255))) for v in color)
    mat=bpy.data.materials.new(label)
    mat.diffuse_color=(*linear(color),1)
    mat.use_nodes=True
    tree=mat.node_tree
    nodes=tree.nodes
    nodes.clear()
    out=nodes.new('ShaderNodeOutputMaterial')
    out.location=(350,0)
    shader=nodes.new('ShaderNodeEmission')
    shader.location=(90,0)
    shader.inputs[0].default_value=(*linear(color),1)
    tree.links.new(shader.outputs[0],out.inputs[0])
    socket = None
    if ref:
        tex=nodes.new('ShaderNodeTexImage')
        tex.image=_image(ref)
        tex.location=(-690,240)
        tex.interpolation='Linear'
        tex.extension='EXTEND'
        socket=tex.outputs[0]
        nodes.active=tex
    mult=None
    if attr:
        col=nodes.new('ShaderNodeVertexColor')
        col.layer_name='Tinta'
        col.location=(-655,-130)
        mult=col.outputs[0]
    if socket and (mult or color!=(1,1,1)):
        n=nodes.new('ShaderNodeMixRGB')
        n.blend_type='MULTIPLY'
        n.inputs[0].default_value=1.0
        n.location=(-215,35)
        tree.links.new(socket,n.inputs[1])
        if mult: tree.links.new(mult,n.inputs[2])
        else: n.inputs[2].default_value=(*linear(color),1)
        socket=n.outputs[0]
    if not socket: socket=mult
    if socket: tree.links.new(socket,shader.inputs[0])
    if ref: mat['patron']=Path(ref).name
    return mat

def mesh(name,verts,faces,color='#ffffff',uv=None,colors=None,smooth=True,ref='Aster.png',recalc=True):
    if not len(verts) or not len(faces): raise ValueError('Malla vacía · '+name)
    geo=bpy.data.meshes.new(name)
    geo.from_pydata([xyz(p) for p in verts],[],list(faces))
    geo.update()
    if recalc:
        bm=bmesh.new()
        bm.from_mesh(geo)
        bmesh.ops.recalc_face_normals(bm,faces=bm.faces[:])
        bm.to_mesh(geo)
        bm.free()
    if smooth:
        geo.polygons.foreach_set("use_smooth", np.ones(len(geo.polygons),dtype=np.bool_))
    if uv is not None:
        assert len(uv)==len(verts),name
        img = _image(ref)
        w,h=img.size[:]
        coords=np.array(uv,dtype=np.float32)
        coords[:,0]=(coords[:,0]+.5)/w
        coords[:,1]=1-(coords[:,1]+.5)/h
        layer=geo.uv_layers.new(name='Proyección')
        ids=np.empty(len(geo.loops),np.int32)
        geo.loops.foreach_get('vertex_index',ids)
        layer.uv.foreach_set('vector',coords[ids].ravel())
    if colors is not None:
        assert len(verts)==len(colors),name
        col=geo.color_attributes.new(name='Tinta',type='BYTE_COLOR',domain='POINT')
        values=np.ones((len(colors),4),np.float32)
        values[:,:3]=[rgb(c) for c in colors]
        col.data.foreach_set("color_srgb",values.ravel())
    geo.materials.append(_material((1,1,1) if colors is not None else tuple(rgb(color)), ref if uv is not None else None, colors is not None))
    geo.update()
    obj=bpy.data.objects.new(name,geo)
    (OUTPUT or bpy.context.scene.collection).objects.link(obj)
    return obj

def _path(pts,steps,loop=False):
    n=len(pts)
    def p(i):
        return pts[i%n if loop else max(0,min(i,n-1))]
    out=[]
    for i in range(n if loop else n-1):
        a,b,c,d=[p(i+j) for j in (-1,0,1,2)]
        for j in range(steps):
            t=j/steps
            out.append(tuple(0.5*(2*B+(-A+C)*t+(2*A-5*B+4*C-D)*t*t+(-A+3*B-3*C+D)*t**3) for A,B,C,D in zip(a,b,c,d)))
    if not loop: out.append(pts[-1])
    return out

def line(name,points,color,radius=0.65,sides=6,closed=False,steps=3):
    pts=[(*p[:3], p[3] if len(p)>3 else radius) for p in points]
    if closed and pts[0][:3]==pts[-1][:3]: pts.pop()
    pts=_path(pts,steps,closed)
    centers=[Vector(p[:3]) for p in pts]
    n=len(pts)
    verts=[]
    faces=[]
    normal = None
    for i,(point,center) in enumerate(zip(pts,centers)):
        tangent=centers[(i+1)%n if closed else min(n-1,i+1)] - centers[(i-1)%n if closed else max(0,i-1)]
        if not tangent.length: tangent=Vector((0.,0.,1.))
        tangent.normalize()
        if normal is None or abs(normal.dot(tangent))>0.999:
            normal=tangent.orthogonal().normalized()
        else:
            normal=(normal-tangent*normal.dot(tangent)).normalized()
        bitangent=tangent.cross(normal)
        r=max(.002,point[3])
        for j in range(sides):
            a=2*pi*j/sides
            verts.append(center + r*(normal*cos(a)+bitangent*sin(a)))
        if i or closed:
            for j in range(sides):
                a=((i-1)%n)*sides
                b=i*sides
                k=(j+1)%sides
                faces.append((a+j,b+j,b+k,a+k))
    if not closed:
        faces.append(tuple(range(sides)))
        faces.append(tuple(range(len(verts)-sides,len(verts)))[::-1])
    return mesh(name,verts,faces,color)

def ball(name,center,radii,color,seg=20,rings=12,colors=None):
    if isinstance(radii,(float,int)):radii=(radii,)*3
    verts=[];faces=[];tints=[]
    for i in range(rings+1):
        a=pi*i/rings
        for j in range(seg if i not in (0,rings) else 1):
            b=2*pi*j/seg
            d=(sin(a)*sin(b),-sin(a)*cos(b),-cos(a))
            verts.append(tuple(center[k]+d[k]*radii[k] for k in range(3)))
            if colors is not None:tints.append(colors(*d))
    for i in range(1,rings+1):
        for j in range(seg):
            k=(j+1)%seg
            b=1+seg*(i-1);a=b-seg
            if i==1: faces.append((0,b+j,b+k))
            elif i==rings: faces.append((a+j,b,a+k))
            else: faces.append((a+j,b+j,b+k,a+k))
    return mesh(name,verts,faces,color,colors=tints or None)
