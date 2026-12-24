"""Sample a synthetic biventricular OBJ locally using the published ONNX files."""
from pathlib import Path
import argparse

import numpy as np
import onnxruntime as ort
from PIL import Image, ImageOps
import torch

from observations import channels, crop_maps
from ventricles import ASSETS, decoder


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


def generate(image,seed,out,assume_size=False):
    maps = condition(image)
    base = infer('inverse',maps=maps,noise=sample(seed))['weights']
    score = np.sort(maps[0,3].flatten())[-40:].mean().reshape(1,1)
    comparison = infer('condition',base=base,score=score)
    coefficients = (comparison['adjusted'] if assume_size else base)[0]
    print('Synthetic epicardial RMS radii (base, hypothesis), mm',comparison['radius'][0])
    xyz,faces,modes,_ = decoder()
    vertices = xyz+modes@coefficients
    if not np.isfinite(vertices).all():
        raise ValueError('Invalid mesh')
    out.parent.mkdir(exist_ok=True,parents=True)
    with out.open('w',encoding='ascii') as f:
        f.write('# Synthetic biventricular sample in centered mm, seed %s\n'%seed)
        f.write('# Positive scalloping-size hypothesis enabled: %s\n'%assume_size)
        f.write('# Schuler and Loewe, 2021. Rotated, truncated and resampled.\n')
        f.write('# https://doi.org/10.5281/zenodo.4506463 https://creativecommons.org/licenses/by/4.0/\n')
        np.savetxt(f,vertices,fmt='v %.6f %.6f %.6f')
        np.savetxt(f,faces+1,fmt='f %d %d %d')
    print(out,len(vertices),'vertices',len(faces),'faces')


if __name__=='__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('image',type=Path)
    parser.add_argument('--seed',type=int,default=42)
    parser.add_argument('--out',type=Path)
    parser.add_argument('--assume-size',action='store_true',help='Apply the experimental positive ordering')
    opts = parser.parse_args()
    generate(opts.image,opts.seed,opts.out or Path('models/generated')/('sample-%s.obj'%opts.seed),opts.assume_size)
