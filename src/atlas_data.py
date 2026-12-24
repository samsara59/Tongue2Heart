"""Construct silhouette examples. RGB, subject keys and per-image outputs stay local."""
from pathlib import Path
from collections import Counter
import base64
import hashlib
import json
import zipfile
import cv2
import numpy as np
import torch
from model import TongueNet
from prepare import decode, SPLITS
from training_cache import ATLAS_CACHE

ROOT = Path('data/public')
CACHE = Path('data/processed')
OUT = Path('models/atlas')
SOURCES = ['TMC', 'SM-Tongue', 'TonguExpert', 'Tongueset3', 'BioHit', 'Tongue2021']
N = 56


def extras():
    with zipfile.ZipFile(next((ROOT / 'TonguExpert').glob('*.zip'))) as z:
        for key in sorted(z.namelist()):
            if key.startswith('TongueImage/Raw/') and key.lower().endswith('.jpg'):
                yield 2, z.read(key), z.read(key.replace('Raw/', 'Mask/'))
    for i, folder, img, mask, ext in [
        (3, 'Tongueset3', 'img', 'gt', '.png'),
        (4, 'BioHit/raw/TongeImageDataset', 'dataset', 'groundtruth/mask', '.bmp')]:
        for file in sorted((ROOT / folder / img).glob('*')):
            if file.suffix.lower() in ('.jpg','.bmp'):
                yield i, file.read_bytes(), (ROOT / folder / mask / (file.stem + ext)).read_bytes()
    for archive in sorted((ROOT/'Tongue2021/repository').glob('*.zip')):
        with zipfile.ZipFile(archive) as z:
            for key in sorted(z.namelist()):
                if not key.endswith('.json'):
                    continue
                d = json.loads(z.read(key))
                fg = np.zeros((d['imageHeight'],d['imageWidth']), np.uint8)
                for shape in d['shapes']:
                    if shape['label']=='tongue':
                        cv2.fillPoly(fg, [np.rint(shape['points']).astype(np.int32)], 1)
                yield 5, base64.b64decode(d['imageData']), fg


def canonical(mask):
    # Same tight crop + center-sampled nearest interpolation as browser.
    y, x = np.where(mask)
    if len(y)<.035*N*N or len(y)>.965*N*N or np.ptp(x)<6 or np.ptp(y)<6:
        return None
    grid=(np.arange(N)+.5)/N
    return mask[(y.min()+grid[:,None]*(np.ptp(y)+1)).astype(int),
                (x.min()+grid[None,:]*(np.ptp(x)+1)).astype(int)].astype(np.uint8)


def prepare():
    cv2.setNumThreads(1)
    torch.set_num_threads(4)
    ATLAS_CACHE.mkdir(exist_ok=True,parents=True)
    device='cuda' if torch.cuda.is_available() else 'cpu'
    net=TongueNet()
    net.load_state_dict(torch.load('models/fusion/best.pt',map_location='cpu',weights_only=True))
    net.eval().to(device)
    images=set()
    records=[]
    examples={}
    stats={k:Counter() for k in SOURCES}

    @torch.no_grad()
    def infer(batch):
        x=torch.from_numpy(np.stack(batch)).to(device).permute(0,3,1,2).float()/255
        return (net(x)[1][:,2]>0).cpu().numpy()

    def collect(idx,split,fg,pred,image):
        s=stats[SOURCES[idx]]
        m=canonical(fg)
        if m is None:
            s['invalid_mask']+=1
            return
        p=canonical(pred)
        if p is None:
            s['no_predicted_mask']+=1
        records.append((idx,split,m,np.zeros_like(m) if p is None else p))
        if idx!=0:
            examples[len(records)-1]=(image.copy(),np.asarray(fg,dtype=np.uint8).copy())

    for split,key in enumerate(SPLITS):
        with np.load(CACHE / (key+'.npz')) as d:
            x,mask,y=d['x'],d['mask'],d['y']
            for j in range(0,len(x),96):
                for k,p in enumerate(infer(x[j:j+96]),j):
                    images.add(hashlib.sha256(x[k].tobytes()).digest())
                    idx=int(mask[k])
                    stats[SOURCES[idx]]['input']+=1
                    collect(idx,split,y[k,2] if mask[k] else p,p,x[k])
            del x,mask,y
        print(key,len(records),flush=True)

    def flush(batch):
        if not batch:
            return
        for (idx,split,image,fg),pred in zip(batch,infer([b[2] for b in batch])):
            collect(idx,split,fg,pred,image)
        batch.clear()

    batch=[]
    for idx,raw,mask in extras():
        s=stats[SOURCES[idx]]
        s['input']+=1
        im=decode(raw)
        h=hashlib.sha256(im.tobytes()).digest()
        if h in images:
            s['duplicate_image']+=1
            continue
        images.add(h)
        if isinstance(mask,bytes):
            mask=cv2.imdecode(np.frombuffer(mask,np.uint8),cv2.IMREAD_GRAYSCALE)
        fg=cv2.resize(mask,(N,N),interpolation=cv2.INTER_NEAREST)
        fg=(fg>fg.max()*.5)
        split=0 if h[0]<205 else (1 if h[0]<230 else 2)
        batch.append((idx,split,im,fg))
        if len(batch)==96:
            flush(batch)
        if s['input']%1000==0: print(SOURCES[idx],s,flush=True)
    flush(batch)
    shapes=set()
    # Original train images seen by the encoder never enter validation/test.
    for split,key in enumerate(SPLITS):
        accepted=[]
        rgb=[]
        for rid,(idx,k,m,p) in enumerate(records):
            if k!=split:
                continue
            h=m.tobytes()
            if h in shapes:
                stats[SOURCES[idx]]['duplicate_shape']+=1
                continue
            shapes.add(h)
            accepted.append((idx,m,p))
            if idx!=0:
                rgb.append(examples[rid])
            stats[SOURCES[idx]][key]+=1
        src,mask,pred=map(np.stack,zip(*accepted))
        assert set(src)==set(range(6))
        np.savez_compressed(ATLAS_CACHE/(key+'.npz'),src=src,mask=mask,pred=pred)
        images_rgb,masks=map(np.stack,zip(*rgb))
        np.savez_compressed(ATLAS_CACHE/(key+'_labeled.npz'),x=images_rgb,y=masks,src=src[src!=0])
        del images_rgb,masks
    (ATLAS_CACHE/'sources.json').write_text(json.dumps(stats,indent=2))
    print(stats)


if __name__=='__main__':
    prepare()
