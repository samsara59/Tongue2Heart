"""Local-only baseline for future subject-paired, registered heart meshes.

All point sets must have homologous vertices in the same frame and units.
Never include paired data or the fitted decoder in the public website.
"""
import argparse
import csv
import hashlib
import json
from pathlib import Path

import numpy as np
import onnxruntime as ort
from PIL import Image, ImageOps
from sklearn.decomposition import PCA
from sklearn.linear_model import Ridge


def features(session, path):
    with Image.open(path) as img:
        rgb = ImageOps.exif_transpose(img).convert('RGB').resize((224,224),Image.Resampling.BOX)
    x = np.asarray(rgb, dtype=np.float32).transpose(2,0,1)[None] / 255
    if not np.isfinite(x).all():
        raise ValueError('Invalid image')
    return session.run(['embedding'], {'image': x})[0][0]


def check_splits(rows):
    subjects, images, meshes = set(), set(), set()
    for row in rows:
        sid = row['subject_id'].strip()
        if not sid or row['split'] not in ('train', 'test'):
            raise ValueError('Require subject_id and train or test')
        if sid in subjects:
            raise ValueError('Use one pair per unique subject')
        subjects.add(sid)
        for key, seen in [('image', images), ('mesh', meshes)]:
            digest = hashlib.sha256(Path(row[key]).read_bytes()).digest()
            if digest in seen:
                raise ValueError('Duplicate ' + key)
            seen.add(digest)
    if sum(r['split']=='train' for r in rows)<3 or not any(r['split']=='test' for r in rows):
        raise ValueError('Need at least 3 training subjects and a held-out test set')


def fit(x, vertices, faces, modes=16, alpha=100.):
    if vertices.ndim!=3 or vertices.shape[-1]!=3 or not np.isfinite(vertices).all():
        raise ValueError('Expected N x V x 3 corresponding coordinates')
    if faces.dtype.kind not in 'iu' or faces.ndim!=2 or faces.shape[1]!=3 or not faces.size or (
        faces.min()<0 or faces.max()>=vertices.shape[1]):
        raise ValueError('Expected zero-based triangular faces')
    y = vertices.reshape(len(vertices),-1)
    if y.var(0).max() == 0:
        raise ValueError('No shape variation')
    pca = PCA(n_components=min(modes, len(y)-1, y.shape[1]), random_state=42, svd_solver='randomized')
    latent = pca.fit_transform(y)
    mu = x.mean(0)
    std = np.maximum(x.std(0),1e-4)
    reg = Ridge(alpha=alpha).fit((x-mu)/std,latent)
    return dict(mu=mu,std=std,w=reg.coef_,bias=reg.intercept_,mean=pca.mean_,basis=pca.components_,faces=faces)


def predict(state, x):
    latent = ((x-state['mu']) / state['std']) @ state['w'].T + state['bias']
    return (latent @ state['basis'] + state['mean']).reshape(len(x),-1,3)


def load_mesh(path):
    with np.load(path,allow_pickle=False) as a:
        return a['vertices'].astype(np.float32),a['faces']


def main():
    p = argparse.ArgumentParser()
    action = p.add_mutually_exclusive_group(required=True)
    action.add_argument('--fit',type=Path,help='CSV of one registered mesh and tongue image per subject')
    action.add_argument('--predict',type=Path,help='Single tongue image')
    p.add_argument('--encoder',type=Path,default=Path('web/assets/tongue.onnx'))
    p.add_argument('--folder',type=Path,default=Path('models/paired'))
    p.add_argument('--modes',type=int,default=16)
    p.add_argument('--alpha',type=float,default=100.)
    args = p.parse_args()
    if args.folder.resolve().is_relative_to(Path('web').resolve()):
        p.error('Keep paired models outside web/')
    args.folder.mkdir(exist_ok=True,parents=True)
    checkpoint=args.folder/'decoder.npz'
    digest=hashlib.sha256(args.encoder.read_bytes()).hexdigest()
    session=ort.InferenceSession(str(args.encoder),providers=['CPUExecutionProvider'])
    if args.fit:
        with args.fit.open(encoding='utf-8-sig',newline='') as f:
            rows=list(csv.DictReader(f))
        for r in rows:
            for k in ('image','mesh'):
                r[k]=args.fit.parent/r[k]
        check_splits(rows)
        x=np.stack([features(session,r['image']) for r in rows])
        items=[load_mesh(r['mesh']) for r in rows]
        faces=items[0][1]
        if any(not np.array_equal(faces,tri) for _,tri in items):
            raise ValueError('Incompatible mesh connectivity')
        v=np.stack([verts for verts,_ in items])
        if not np.isfinite(v).all():
            raise ValueError('Invalid mesh')
        train=np.array([r['split']=='train' for r in rows])
        state=fit(x[train],v[train],faces,args.modes,args.alpha)
        pred=predict(state,x[~train])
        def error(vertices):
            return float(np.linalg.norm(vertices-v[~train],axis=-1).mean())
        result=dict(n_train=int(train.sum()),n_test=int((~train).sum()),mean_vertex_error=error(pred),
                    training_mean_baseline=error(state['mean'].reshape(-1,3)))
        print(result)
        (args.folder/'evaluation.json').write_text(json.dumps(result,indent=2))
        np.savez_compressed(checkpoint,**state,encoder_sha256=digest)
    else:
        with np.load(checkpoint,allow_pickle=False) as state:
            if digest != str(state['encoder_sha256']):
                raise ValueError('Encoder changed. Refit the paired decoder.')
            mesh=predict(state,features(session,args.predict)[None])[0]
            with (args.folder/'prediction.obj').open('w',encoding='ascii') as f:
                f.write('# Unvalidated research prediction\n')
                np.savetxt(f,mesh,fmt='v %.7g %.7g %.7g')
                np.savetxt(f,state['faces']+1,fmt='f %d %d %d')


if __name__ == '__main__':
    main()
