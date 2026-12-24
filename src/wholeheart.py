"""Fit a joint 11-structure PCA from the OpenHeart-SSM archival CT cohort."""
from pathlib import Path
import hashlib
import io
import json
import zipfile
import numpy as np

DATA = Path('data/whole')
ASSETS = Path('web/assets')
SOURCE = 'https://github.com/BraveDistribution/openheart-ssm'
SHA = '814445e9ffa28457e98210d3c3a1d2b7117bc593311bca13f5bef2bae5bf1aa7'
NAMES = ('LV','MYO','RV','LA','RA','AO','PA','LAA','PV','SVC','IVC')
MODES = 32
BINARY = ASSETS/'whole-heart.bin'
ROTATE = np.array([[-1.,0.,0.],[0.,0.,1.],[0.,1.,0.]])


def align(x,reference):
    """Remove translation and rigid pose only. Preserve scale and handedness."""
    x = x-x.mean(axis=1,keepdims=True)
    u,_,vh = np.linalg.svd(x.transpose(0,2,1)@reference)
    u[:,:,-1] *= np.sign(np.linalg.det(u@vh))[:,None]
    return x@(u@vh)


def read():
    archive = DATA/'cohort.zip'
    if not archive.exists():
        raise FileNotFoundError('Place openheart_release_full.zip at data/whole/cohort.zip. See README.')
    if hashlib.sha256(archive.read_bytes()).hexdigest()!=SHA:
        raise ValueError('Unexpected OpenHeart-SSM release. Check the data version.')
    with zipfile.ZipFile(archive) as z:
        def array(key):
            return np.load(io.BytesIO(z.read(key)),allow_pickle=False)
        a = 'template_assets/'
        meta = json.loads(z.read(a+'manifest.json'))
        assert tuple(meta['structure_order'])==NAMES
        template = array(a+'template_vertices.npy')@ROTATE.T
        labels,faces = [],[]
        for i,key in enumerate(NAMES):
            count = meta['counts'][key]
            f = array(a+key+'_faces.npy')
            assert f.min()>=0 and f.max()<count and f.shape[1]==3
            faces.append(f+len(labels))
            labels.extend([i]*count)
        assert len(labels)==len(template)
        def cohort(folder,num):
            files = sorted(name for name in z.namelist()
                if name.startswith('displacements/'+folder+'/') and name.endswith('/displacement.npy'))
            assert len(files)==num
            clouds = template+np.stack([array(name) for name in files])@ROTATE.T
            assert np.isfinite(clouds).all()
            return clouds
        training = cohort('train_383',383)
        external = cohort('care2026_58',58)
    ref = template-template.mean(0)
    for _ in range(4):
        ref = align(training,ref).mean(0)
    return align(training,ref),align(external,ref),np.concatenate(faces).astype('<u4'),np.array(labels,'u1')


def build():
    train,external,faces,labels = read()
    n,v,_ = train.shape
    mean = train.mean(0)
    # Pointwise population reference, not a clinical threshold. No individual
    # scan or shape coefficient is published.
    distance = np.linalg.norm(train-mean,axis=2)
    p95 = np.quantile(distance,.95,axis=0).astype('<f4')
    assert (p95>0).all()
    (ASSETS/'reference-p95.bin').write_bytes(p95.tobytes())
    x = (train-mean).reshape(n,-1)
    eigen,u = np.linalg.eigh((x@x.T)/(n-1))
    basis = (x.T@u[:,::-1][:,:MODES])/np.sqrt(n-1)
    variance = eigen[::-1][:MODES]
    scores = (x@basis)/variance
    np.testing.assert_allclose(np.cov(scores.T),np.eye(MODES),atol=1e-6)
    # Individual CT coordinates and coefficients never enter web/.
    np.save(DATA/'scores.npy',scores.astype('float32'))
    scale = np.max(abs(basis),axis=0)/32760.
    quant = np.rint(basis/scale).astype('<i2')
    with BINARY.open('wb') as f:
        for block in [np.array([v,len(faces),MODES,3],'<u4'),mean.astype('<f4'),faces,
                      scale.astype('<f4'),quant,labels]:
            f.write(block.tobytes())
    # Independent external shapes: project their entire mesh, never tongue observations.
    center,_,modes,_ = decoder()
    matrix = modes.astype('float64').reshape(3*v,-1)
    delta = (external-center).reshape(len(external),-1)
    coeff = np.linalg.solve(matrix.T@matrix,matrix.T@delta.T).T
    residual = (delta-coeff@matrix.T).reshape(external.shape)
    dist = np.linalg.norm(residual,axis=2)
    baseline = np.linalg.norm(external-center,axis=2)
    def summary(mask):
        return dict(vertices=int(mask.sum()),faces=int(mask[faces[:,0]].sum()),
                    mean_only_mm=round(float(baseline[:,mask].mean()),4),
                    projection_mm=round(float(dist[:,mask].mean()),4))
    report = dict(source=SOURCE,archive_sha256=SHA,version='archived chamber-derived repair',
                  task='CT-only projection. Uses all coordinates of each held-out mesh.',
                  train=n,external=len(external),modes=MODES,variance_fraction=round(float(variance.sum()/eigen.sum()),6),
                  overall=summary(labels>=0),
                  structures={key:summary(labels==i) for i,key in enumerate(NAMES)},
                  sha256=hashlib.sha256(BINARY.read_bytes()).hexdigest())
    (ASSETS/'whole-heart.json').write_bytes((json.dumps(report,indent=2)+'\n').encode())
    print(report)


def decoder():
    with BINARY.open('rb') as f:
        def read(dtype,n):
            return np.fromfile(f,dtype,count=n)
        n,t,d,version = (int(x) for x in read('<u4',4))
        if (n,t,d,version)!=(11571,23080,MODES,3):
            raise ValueError('Unknown whole-heart layout')
        xyz = read('<f4',3*n).reshape(n,3)
        faces = read('<u4',3*t).reshape(t,3)
        scale = read('<f4',d)
        modes = read('<i2',n*3*d).reshape(n,3,d)*scale
        labels = read('u1',n)
        assert len(labels)==n and not f.read() and set(labels)==set(range(11))
        assert np.all(labels[faces]==labels[faces[:,0:1]])
    return xyz,faces,modes,labels


if __name__=='__main__':
    build()
