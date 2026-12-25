"""NumPy inference port of cardioEM-4CH (Salvador & Regazzoni, MIT).
See docs/cardioEM-LICENSE.md. Reproduce the published scaling, including its global extrema.
"""
import h5py
import numpy as np
from research_data import DATA, cardiac

ORDER = ['LA','LV','RA','RV']


def specialist(time,x,y,ids):
    """Fixed pre-trained dynamics, independent of the new graph's optimization."""
    lo = np.r_[y.min((0,1)),x.min((0,1))]
    hi = np.r_[y.max((0,1)),x.max((0,1))]
    start = int(time[-1]-854)
    hist = np.zeros((len(ids),len(time)-start,8))
    hist[:,0] = y[ids,start]
    with h5py.File(next(DATA.glob('cardioEM-4CH/ANNs/*/model.h5'))) as file:
        layers = []
        for key in ('dense','dense_1','dense_2','dense_3'):
            g = file[key][key]
            layers.append((g['kernel:0'][...],g['bias:0'][...]))
    for i in range(len(hist[0])-1):
        inp = np.c_[hist[:,i], x[ids,start+i]]
        v = (2*inp-hi-lo)/(hi-lo)
        for w,b in layers[:-1]:
            v = np.tanh(v@w+b)
        w,b = layers[-1]
        speed = (lo[:8]+hi[:8]+(hi[:8]-lo[:8])*(v@w+b))/2
        hist[:,i+1] = hist[:,i]+speed / 28.5
    assert np.isfinite(hist).all()
    return hist


def replay():
    time,x,y = cardiac()
    # Original train.py split, last 854 ms. Test references are numerical simulations.
    ids = [262,365,230,10,33]
    train = np.setdiff1d(np.arange(len(y)), ids)
    start = int(time[-1]-854)
    ref = y[ids,start:]
    hist = specialist(time,x,y,ids)
    # Overlay one upstream test case at a time. Keep extrema in the original units.
    samples = np.unique(np.r_[np.arange(0,855,7),854])
    def traces(a):
        return a[:,samples].transpose(0,2,1).round(4).tolist()
    return dict(order=ORDER, ids=ids, train=len(train), time=samples.tolist(),
                reference=traces(ref), prediction=traces(hist),
                mae=abs(hist[:,1:]-ref[:,1:]).mean((0,1)).round(4).tolist(),
                meanMae=abs(y[train,start+1:].mean(0)-ref[:,1:]).mean((0,1)).round(4).tolist(),
                normalization='upstream-global-extrema')
