"""Sample a synthetic whole-heart OBJ locally using the published ONNX files."""
from pathlib import Path
import argparse

import numpy as np
import onnxruntime as ort
from PIL import Image, ImageOps
import torch

from observations import channels, crop_maps
from wholeheart import ASSETS, decoder, NAMES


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
    # Same deterministic draws as the viewer.
    def uniform():
        nonlocal seed
        seed = (1664525*seed+1013904223) % 2**32
        return (seed+.5)/2**32
    return np.array([[np.sqrt(-2*np.log(uniform()))*np.cos(2*np.pi*uniform())
                      for _ in range(4)]],dtype=np.float32)


def generate(image,seed,out):
    maps = condition(image)
    coefficients = infer('whole-flow',maps=maps,noise=sample(seed))['weights'][0]
    xyz,faces,modes,labels = decoder()
    vertices = xyz+modes@coefficients
    if not np.isfinite(vertices).all():
        raise ValueError('Invalid mesh')
    out.parent.mkdir(exist_ok=True,parents=True)
    with out.open('w',encoding='ascii') as f:
        f.write('# Synthetic whole heart in centered mm, seed %s\n'%seed)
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
    parser.add_argument('--seed',type=int,default=42)
    parser.add_argument('--out',type=Path)
    opts = parser.parse_args()
    generate(opts.image,opts.seed,opts.out or Path('models/generated')/('sample-%s.obj'%opts.seed))
