"""Fixed spatial support for the four unpaired whole-heart experiments.

Coordinates are in the input image and in an anterior view of the mean mesh.
No anatomical landmark or patient-level correspondence is assumed.
"""
import numpy as np
from wholeheart import decoder, MODES, ASSETS

R, C = 4, 6
K = R*C
FEATURES = 12
ORIENTATIONS = ('A','B','C','D')
# A is unchanged, B reverses vertical, C horizontal, D both.
grid = np.arange(K).reshape(R,C)
PERM = np.stack([grid, grid[::-1], grid[:,::-1], grid[::-1,::-1]]).reshape(4,K).copy()


def coordinates(masks):
    n = masks.shape[-1]
    u = np.arange(n,dtype='float32')
    ymin = np.where(masks.any(-1),u,n).min(-1)
    ymax = np.where(masks.any(-1),u,-1).max(-1)
    xmin = np.where(masks,u,n).min(-1)
    xmax = np.where(masks,u,-1).max(-1)
    col = np.floor(C*(u+.5-xmin[...,None])/np.maximum(1,xmax-xmin+1)[...,None])
    row = np.floor(R*(u+.5-ymin[:,None])/np.maximum(1,ymax-ymin+1)[:,None])
    return np.where(masks,row[...,None]*C+col,-1).astype(np.int32)


def features(maps,reference=None):
    """Aggregate local moments. A masked probe retains the original chart."""
    if len(maps)>256:
        return np.concatenate([features(maps[j:j+256],None if reference is None else reference[j:j+256])
                               for j in range(0,len(maps),256)])
    masks = (maps if reference is None else reference)[:,0]>.5
    cell = coordinates(masks)
    img,y,x = np.where(cell>=0)
    ids = img*K+cell[img,y,x]
    fg,texture,crack,tooth = maps[img,:,y,x].T
    xx,yy = (x+.5)/28-.5,(y+.5)/28-.5
    count = np.bincount(ids,minlength=len(maps)*K)
    def avg(value):
        v = np.bincount(ids,value,minlength=len(count))/count.clip(min=1)
        return v.reshape(len(maps),K)
    values = [xx*fg,yy*fg,fg,texture,crack,tooth,texture**2,crack**2,tooth**2,
              yy*crack,xx*tooth,fg*np.abs(xx)]
    out = np.stack([avg(v) for v in values],-1)
    # Foreground area retains information in each cell beyond its centroid.
    out[:,:,2] *= count.reshape(-1,K)/32
    return out.astype('float32')


def chart(xyz):
    """Piecewise smooth weights in the mean projection, constant across samples.

    The outer columns have no support in the central half, and the middle
    columns have no support in the two outer quarters. A transition band
    avoids a seam. Vertical coordinates increase from superior to inferior.
    """
    x,y = xyz[:,:2].astype('float64').T
    v = np.clip((y.max()-y)/np.ptp(y),0,1)
    rows = np.linspace(0,1,61)
    extents = np.array([np.quantile(x[np.abs(v-r)<.055],[.01,.99]) for r in rows])
    low,high = (np.interp(v,rows,a) for a in extents.T)
    u = np.clip((x-low)/(high-low),0,1)
    def blend(q,n):
        t = np.clip(q*n-.5,0,n-1)
        a = np.maximum(1-np.abs(t[:,None]-np.arange(n)),0)
        return a*a*(3-2*a)
    gates = (blend(v,R)[:,:,None]*blend(u,C)[:,None,:]).reshape(-1,K)
    np.testing.assert_allclose(gates.sum(1),1.,atol=1e-6)
    assert np.all(gates.sum(0)>5)
    return gates.astype('float32'),u,v


def prepare_chart():
    xyz,faces,modes,labels = decoder()
    gates,u,v = chart(xyz)
    # Store only the four nonzero weights per vertex.
    idx = np.argsort(-gates,axis=1)[:,:4].astype('u1')
    weights = np.take_along_axis(gates,idx,axis=1).astype('<f4')
    path = ASSETS/'spatial.bin'
    path.write_bytes(idx.tobytes()+weights.tobytes())
    return modes,gates


def decode_fields(weights,modes=None,gates=None):
    if modes is None or gates is None:
        xyz,_,modes,_ = decoder()
        gates = chart(xyz)[0]
    return np.einsum('vcd,...vd->...vc',modes,gates@weights)


def shape_operators(modes,gates):
    # Mean signed horizontal displacement per chart cell, for candidate
    # scoring. CT geometry is measured relative to the training mean.
    avg = gates.T/gates.sum(0)[:,None]
    radial = np.where(np.arange(K)%C < C//2,-1.,1.).astype('float32')
    pooled = avg*radial[:,None]
    obs = pooled@modes[:,0,:]
    sd = np.linalg.norm(obs,axis=1).clip(min=1e-5)
    ct = obs/sd[:,None]
    op = np.einsum('iv,vj,vd->ijd',pooled/sd[:,None],gates,modes[:,0,:],optimize=True)
    # Each local code predicts a CT displacement, with higher weight on
    # shape modes that actually move that patch.
    gram = np.stack([(modes.reshape(-1,MODES).T*np.repeat(g,3))@modes.reshape(-1,MODES)
                     for g in avg])
    gram /= np.trace(gram,axis1=1,axis2=2)[:,None,None]
    return ct,op.astype('float32'),gram.astype('float32')
