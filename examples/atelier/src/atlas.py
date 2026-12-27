"""Desarrollo en plano para pintar cada zona de la seda por separado."""
import base64
import zlib

import numpy as np


def _grid(m, cols, rows, closed):
    ids=np.empty(len(m.loops), np.int32)
    m.loops.foreach_get('vertex_index',ids)
    assert len(m.vertices)==cols*rows
    col,row=ids%cols, ids//cols
    if closed:
        # Cortar sólo por el primer pliegue. Las dos UV del borde coinciden
        # en posición y color pero ya no hay triángulos cruzando todo el mapa.
        c=col.reshape(-1,4)
        c[(c==0)&(c.max(axis=1)==cols-1)[:,None]]=cols
    return col,row


def _paint(k, col, row, rgb, xs, ys, x0, y0, w, h):
    height,width=len(ys),len(xs)
    assert col.min()==0 and row.min()==0 and col.max()==width-1 and row.max()==height-1
    # Al unir dos paños idénticos puede variar el pincel de la esquina.
    # Promediar solo las muestras que pertenecen al mismo punto del patrón.
    index=row*width+col
    count=np.bincount(index,minlength=width*height)
    assert count.min()>0
    dye=np.stack([np.bincount(index,weights=c)/count for c in rgb.T],axis=-1).reshape(height,width,3)

    def expand(a, samples, length, axis):
        t=np.interp(np.arange(length),samples,np.arange(len(samples)))
        left=t.astype(int)
        right=np.minimum(left+1,len(samples)-1)
        weight=(t-left).reshape((-1,1,1) if axis==0 else (1,-1,1))
        return np.take(a,left,axis=axis)*(1-weight)+np.take(a,right,axis=axis)*weight

    # Centros de texel y sangrado hasta el borde del bloque para los mipmaps.
    image=expand(expand(dye,xs,w,1),ys,h,0)
    u=(np.arange(w)-xs[0])/(xs[-1]-xs[0])
    v=(np.arange(h)[:,None]-ys[0])/(ys[-1]-ys[0])
    if k==82:
        # Sombra corta de la cinturilla y un acento por cada tabla.
        shade=.159*np.exp(-((v-.035)/.055)**2)
        shade=shade+.037*np.exp(-((v-.415-.165*np.cos(2*np.pi*22*u))/.028)**2)
        # La parte metida de cada tabla oscurece también los dos galones.
        # Se repite por pliegue, incluso a ambos lados del corte UV.
        fold = (u*22+.37)%1-.37
        shade+=0.132*np.exp(-((fold+.119)/.079)**2)*np.clip(v*4.,0,1)
        shade-=0.034*np.exp(-((fold-.412)/.074)**2)*np.clip(v*4.,0,1)
    elif k in (157,163):
        # La luz rasante se apaga por debajo de la esclavina.
        shade=.163*np.exp(-((v-.273-.033*np.cos(2*np.pi*u))/.085)**2)
    else:
        shade=.086*np.exp(-((v-.22)/.072)**2)
    image*=1-np.array([1.,.94,.70])*shade[:,:,None]
    if k in (157,163):
        # Vista azul en la raíz de la manga. Cubre más bajo el brazo que
        # en la copa y funde la sombra de la costura con la seda.
        angle=2*np.pi*u
        seam=v*106 - 15 - 7*np.cos(angle) + np.sin(angle)
        t=np.clip((1.5-seam)/2.5,0,1)
        weight=(t*t*(3-2*t))[:,:,None]
        blue=1-.055*np.cos(2*angle)-.085*np.exp(-((seam+1)**2)/7)
        lining=(np.array([38,34,57])/255)*blue[:,:,None]
        shade=.24*np.exp(-((seam-3)**2)/35)
        image*=1-np.array([1.,1.,.8])*shade[:,:,None]
        image=weight*lining+(1-weight)*image
    buf=np.clip(np.rint(image*255),0,255).astype('uint8').tobytes()
    pixels={'id':k,'x':x0,'y':y0,'w':w,'h':h,'rgb':base64.b64encode(zlib.compress(buf,9)).decode('ascii')}
    uv=(np.stack((xs[col]+x0,ys[row]+y0),axis=1)+.5)/2048.
    return uv,pixels


def paint_panel(k,m,rgb):
    if k==82:
        assert m.name.startswith('Falda')
        col,row=_grid(m,418,62,True)
        xs=np.arange(419)*2+94
        ys=np.r_[np.arange(36)*10,350+5*np.arange(1,27)]+16
        # Las cuatro últimas filas de la mitad izquierda están reservadas al vuelo.
        return _paint(k,col,row,rgb,xs,ys,0,1536,1024,512)
    if k in (34,42):
        assert m.name.startswith('Esclavina')
        col,row=_grid(m,96,25,False)
        xs,ys=16+np.arange(96),16+4*np.arange(25)
    elif k in (157,163):
        assert m.name.startswith('Seda')
        xy=np.empty((len(m.loops),2),np.float32)
        m.uv_layers['Patrón'].uv.foreach_get('vector',xy.ravel())
        col,row=np.rint(xy.T).astype(int)
        xs,ys=27+np.arange(73),10+np.arange(107)
    else:
        return None
    return _paint(k,col,row,rgb,xs,ys,(k%16)*128,(k//16)*128,128,128)
