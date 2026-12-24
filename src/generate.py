"""Sample a synthetic whole-heart OBJ locally using the published ONNX files."""
from pathlib import Path
import argparse
import json
from itertools import combinations

import numpy as np
import onnxruntime as ort
from PIL import Image, ImageOps
import torch

from observations import channels, crop_maps
from wholeheart import ASSETS, decoder, NAMES
from spatial import ORIENTATIONS, features, decode_fields


def infer(name, **inputs):
    session = ort.InferenceSession(str(ASSETS/(name+'.onnx')),providers=['CPUExecutionProvider'])
    return dict(zip((o.name for o in session.get_outputs()),session.run(None,inputs)))


def condition(path):
    with Image.open(path) as img:
        rgb = ImageOps.exif_transpose(img).convert('RGB').resize((224,224),Image.Resampling.LANCZOS)
    x = np.asarray(rgb,dtype=np.float32).transpose(2,0,1)[None]/255
    seg = infer('outline',image=x)['silhouette']
    maps = infer('tongue',image=x)['maps']
    obs = crop_maps(channels(*(torch.from_numpy(a) for a in (x,seg,maps)))[0].numpy())
    if obs is None:
        raise ValueError('Insufficient tongue foreground')
    return obs[None]


def sample(seed):
    # Seed zero is reserved for the deterministic conditional estimate.
    if seed==0:
        return np.zeros((1,4),np.float32)
    # Same deterministic draws as the viewer.
    def uniform():
        nonlocal seed
        seed = (1664525*seed+1013904223) % 2**32
        return (seed+.5)/2**32
    return np.array([[np.sqrt(-2*np.log(uniform()))*np.cos(2*np.pi*uniform())
                      for _ in range(4)]],dtype=np.float32)


def generate(image,seed,out,direction='auto'):
    maps = condition(image)
    local = features(maps)
    reference = infer('directions',local=local,noise=sample(0))
    scores = reference['rmse'][0]
    best = ORIENTATIONS[int(scores.argmin())]
    print('Zero-noise geometric RMSE',dict(zip(ORIENTATIONS,scores.tolist())),'choice',best)
    weights = (infer('directions',local=local,noise=sample(seed)) if seed else reference)['weights'][0]
    xyz,faces,modes,labels = decoder()
    meshes = xyz+decode_fields(weights)
    if direction=='auto':
        direction = best
    for label,vertices in zip(ORIENTATIONS,meshes):
        if direction in ('all',label):
            path = out.with_name(out.stem+'-'+label+'.obj') if direction=='all' else out
            write_obj(path,seed,label,vertices,faces,labels)
    if direction=='all':
        differences = []
        for a,b in combinations(range(4),2):
            d = np.linalg.norm(meshes[a]-meshes[b],axis=1)
            parts = {name:float(d[labels==i].mean()) for i,name in enumerate(NAMES)}
            differences.append(dict(pair=ORIENTATIONS[a]+ORIENTATIONS[b],meanMM=float(d.mean()),
                                    peakMM=float(d.max()),structuresMM=parts))
            print(differences[-1]['pair'],round(float(d.mean()),3),'mm',max(parts,key=parts.get))
        out.with_name(out.stem+'-comparison.json').write_text(json.dumps(
            dict(seed=seed,differences=differences,zero_noise_choice=best,
                 zero_noise_rmse=dict(zip(ORIENTATIONS,scores.tolist()))),indent=2),encoding='utf-8')


def write_obj(out,seed,label,vertices,faces,labels):
    if not np.isfinite(vertices).all():
        raise ValueError('Invalid mesh')
    out.parent.mkdir(exist_ok=True,parents=True)
    with out.open('w',encoding='ascii') as f:
        f.write('# Synthetic whole heart in centered mm, seed %s, direction %s\n'%(seed,label))
        f.write('# OpenHeart-SSM | https://github.com/BraveDistribution/openheart-ssm | MIT\n')
        f.write('# Copyright (c) 2026 Matej Gazda, Technical University of Kosice\n')
        np.savetxt(f,vertices,fmt='v %.6f %.6f %.6f')
        for i,name in enumerate(NAMES):
            f.write('o '+name+'\n')
            np.savetxt(f,faces[labels[faces[:,0]]==i]+1,fmt='f %d %d %d')
    print(out,len(vertices),'vertices',len(faces),'faces')


if __name__=='__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('image',type=Path)
    parser.add_argument('--seed',type=int,default=0)
    parser.add_argument('--out',type=Path)
    parser.add_argument('--direction',choices=('auto','all',*ORIENTATIONS),default='auto')
    opts = parser.parse_args()
    generate(opts.image,opts.seed,opts.out or Path('models/generated')/('sample-%s.obj'%opts.seed),opts.direction)
