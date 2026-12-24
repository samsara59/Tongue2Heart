"""Build local condition maps from all six RGB sources. No heart or point targets."""
import json
import numpy as np
import torch
import torch.nn.functional as F
from atlas_data import CACHE, OUT, SOURCES, SPLITS, TongueNet
from refine import Outline, read, minibatch
from training_cache import INVERSE_CACHE

SIZE = 28


def crop_maps(maps):
    # Match web/generate.js. Preserve aspect ratio in the 224x224 network input.
    y, x = np.where(maps[0])
    if not .055 * 56**2 <= len(y) <= .94 * 56**2 or min(np.ptp(x), np.ptp(y)) < 6:
        return None
    s = max(np.ptp(x), np.ptp(y)) + 1
    t = ((np.arange(SIZE) + .5) / SIZE - .5) * s
    xx = np.floor((x.min()+x.max()+1)*.5 + t).astype(int)
    yy = np.floor((y.min()+y.max()+1)*.5 + t).astype(int)
    out = maps[:, yy.clip(0,55)[:,None], xx.clip(0,55)]
    out[:, (yy<0)|(yy>=56), :] = 0
    out[:, :, (xx<0)|(xx>=56)] = 0
    return out


def channels(images, segmentation, response):
    gray = (images*images.new_tensor([.299,.587,.114])[None,:,None,None]).sum(1,keepdim=True)
    dx = F.pad((gray[:,:,:,1:]-gray[:,:,:,:-1]).abs(),(0,1,0,0))
    dy = F.pad((gray[:,:,1:]-gray[:,:,:-1]).abs(),(0,0,0,1))
    texture = (F.avg_pool2d(dx+dy,4)*12).clamp(0,1)
    fg = (segmentation>0).float()
    return torch.cat([fg,texture*fg,torch.sigmoid(response[:,:2]/2)*fg],1)


def load_models(device):
    body = TongueNet()
    body.load_state_dict(torch.load('models/fusion/best.pt',map_location='cpu',weights_only=True))
    outline = Outline()
    outline.load_state_dict(torch.load(OUT/'outline.pt',map_location='cpu',weights_only=True))
    return body.eval().to(device), outline.eval().to(device)


@torch.no_grad()
def build():
    torch.set_num_threads(4)
    device = 'cuda' if torch.cuda.is_available() else 'cpu'
    body, outline = load_models(device)
    INVERSE_CACHE.mkdir(exist_ok=True,parents=True)
    stats = {}
    for key in SPLITS:
        x, _, src = read(key)
        with np.load(CACHE/(key+'.npz')) as d:
            tmc = torch.from_numpy(d['x'][~d['mask']])
        src = torch.cat([src,torch.zeros(len(tmc),dtype=src.dtype)])
        x = torch.cat([x, tmc])
        del tmc
        rows, labels = [], []
        for ids in torch.arange(len(x)).split(80):
            image = minibatch(x,ids,device)
            maps = channels(image,outline(image),body(image)[1]).cpu().numpy()
            for m,k in zip(maps,src[ids].tolist()):
                obs = crop_maps(m)
                if obs is not None:
                    rows.append(obs)
                    labels.append(k)
        stats[key] = {k:labels.count(i) for i,k in enumerate(SOURCES)}
        print(key, len(rows), 'excluded',len(x)-len(rows),stats[key],flush=True)
        np.savez_compressed(INVERSE_CACHE/(key+'.npz'),maps=np.stack(rows),src=np.array(labels))
        del x,rows
    (INVERSE_CACHE/'counts.json').write_text(json.dumps(stats,indent=2))


if __name__=='__main__':
    build()
