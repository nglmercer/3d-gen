"""Blender. Construir las prendas en el molde y transferir sus degradados a islas UV de paleta."""
import json
import sys
import math
import importlib
from pathlib import Path

import bpy
import numpy as np

sys.path.insert(0,str(Path(__file__).resolve().parent))
import atelier as a
from atlas import paint_panel

def pigments(m):
    """Color sRGB en cada esquina, con las costuras de la seda en islas distintas."""
    ids = np.empty(len(m.loops),dtype=np.int32)
    m.loops.foreach_get('vertex_index',ids)
    tint = m.color_attributes.get('Tinta')
    if tint is None:
        c = np.asarray(m.materials[0].diffuse_color[:3])
        c = np.where(c<=.0031308,12.92*c,1.055*c**(1/2.4)-.055)
        return np.tile(c,(len(ids),1))
    rgba = np.empty((len(tint.data),4),np.float32)
    tint.data.foreach_get('color_srgb',rgba.ravel())
    c = rgba[ids,:3] if tint.domain=='POINT' else rgba[:,:3].copy()
    if m.uv_layers.active:
        # Las mangas tienen patrón pintado además del color por esquina.
        uv = np.empty((len(ids),2),np.float32)
        m.uv_layers.active.uv.foreach_get('vector',uv.ravel())
        tex = a._pixels(m.materials[0]['patron'])
        h,w=tex.shape[:2]
        x,y=uv[:,0]*w-.5,(1-uv[:,1])*h-.5
        i,j=np.floor(x).astype(int),np.floor(y).astype(int)
        x,y=(x-i)[:,None],(y-j)[:,None]
        upper=tex[j,i]*(1-x)+tex[j,i+1]*x
        lower=tex[j+1,i]*(1-x)+tex[j+1,i+1]*x
        c*=(upper*(1-y)+lower*y)
    return c.astype(np.float64)

def chart(c):
    """Dos ejes de color por pieza. Las superficies que solo varían en brillo usan una única rampa."""
    # El signo de un autovector es arbitrario. BLAS diferentes pueden
    # invertir una isla o rotar el eje sin variación en una rampa plana.
    # Fijar el signo por la componente dominante y anular el eje inactivo.
    c = np.round(c, 7)
    mean = c.mean(axis=0)
    axis = np.linalg.eigh((c-mean).T@(c-mean))[1][:,::-1][:,:2].copy()
    for column in axis.T:
        if column[np.argmax(np.round(np.abs(column), 10))] < 0:
            column *= -1
    t = (c-mean)@axis
    lo = t.min(axis=0)
    step = t.max(axis=0)-lo
    flat = step < .0002
    uv = (t-lo)/np.where(flat, 1., step)
    uv[:,flat] = .5
    base = mean + np.where(flat, 0., lo)@axis.T
    du,dv = axis.T*np.where(flat, 0., step)[:,None]
    err = np.abs(base+uv[:,0,None]*du+uv[:,1,None]*dv-c)
    return np.round(uv, 9),[np.round(k, 10).tolist() for k in (base,du,dv)],255*err.mean()

def obj(path,parts):
    cells = max(2,2**math.ceil(math.log2(math.sqrt(len(parts)))))
    spatial = path.stem=='uniforme'
    if spatial:
        assert cells == 16 and len(parts) <= 192
    plan = {'rows':cells,'tile':128 if spatial else 64,'ramps':[],'panels':[]}
    lines=['# Aster · Ara. Metres, +Y up, +Z front.']
    start=1
    texels={}
    error=0
    for k,ob in enumerate(parts):
        m=ob.data
        colors=pigments(m)
        local,gradient,delta=chart(colors)
        plan['ramps'].append(gradient)
        panel=paint_panel(k,m,colors) if spatial else None
        if panel is not None:
            uv,tex=panel
            plan['panels'].append(tex)
        else:
            error+=delta*len(m.vertices)
            uv=(np.array([k%cells,k//cells])+.31+.38*local)/cells
        lines.append('o part_%03d'%k)
        for v in m.vertices:
            x,y,z=ob.matrix_world@v.co
            lines.append('v %.6f %.6f %.6f'%(x,z,-y))
        material=[]
        for u,v in uv:
            key='vt %.6f %.6f'%(u,1.-v)
            if key not in texels:
                texels[key]=len(texels)+1
                lines.append(key)
            material.append(texels[key])
        for p in m.polygons:
            tokens=['%d/%d'%(start+vi,material[li]) for vi,li in zip(p.vertices,p.loop_indices)]
            lines.append('f '+' '.join(tokens))
        start+=len(m.vertices)
    if spatial:
        assert [p['id'] for p in plan['panels']]==[34,42,82,157,163]
    path.write_text('\n'.join(lines)+'\n')
    assert 0<start-1<=120000 and path.stat().st_size<=12000000
    path.with_suffix('.ramps.json').write_text(json.dumps(plan))
    print(f'{path.stem}: {len(parts)} parts, {start-1} vertices, {len(texels)} UVs, {path.stat().st_size} bytes, mean RGB error {error/(start-1):.3f} / 255')

def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    target=a.ROOT/'pack'/'origen'
    target.mkdir(parents=True, exist_ok=True)
    layers={'uniforme':['vestido_ara','mangas_ara'],'botines':['botas_ara','medias_ara']}
    args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
    for name in args or layers:
        col=a.group(name)
        for layer in layers[name]:
            importlib.import_module(layer).build()
        bpy.context.view_layer.update()
        obj(target/(name+'.obj'),list(col.objects))
    if not args:
        bpy.context.preferences.filepaths.save_version=0
        bpy.ops.wm.save_as_mainfile(filepath=str(a.ROOT/'pack'/'Patrones.blend'))

if __name__=='__main__':
    main()
