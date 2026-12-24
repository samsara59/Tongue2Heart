"""Improve the upstream silhouette input. Keep the original phenotype head unchanged."""
import argparse
import hashlib
import json
import time

import numpy as np
import torch
from torch import nn
import torch.nn.functional as F
from atlas_data import OUT, CACHE, SOURCES, canonical
from training_cache import ATLAS_CACHE
from pathlib import Path
ASSET = Path('web/assets')


class Outline(nn.Module):
    def __init__(self):
        super().__init__()
        from model import TongueNet
        self.net=TongueNet()
        self.net.load_state_dict(torch.load('models/fusion/best.pt',map_location='cpu',weights_only=True))

    def forward(self,x):
        return self.net(x)[1][:,2:3]


def read(key):
    with np.load(ATLAS_CACHE/(key+'_labeled.npz')) as d:
        return tuple(torch.from_numpy(d[k]) for k in ('x','y','src'))


def minibatch(x,ids,device):
    return x[ids].to(device).permute(0,3,1,2).float()/255


@torch.no_grad()
def predict(model,x,device):
    model.eval()
    return torch.cat([(model(minibatch(x,idx,device))[:,0]>0).cpu()
                     for idx in torch.arange(len(x)).split(64)])


def dice(mask,target):
    return 2*(mask*target).sum((1,2))/(mask+target).sum((1,2)).clamp_min(1)


def main(args):
    OUT.mkdir(exist_ok=True,parents=True)
    start=time.perf_counter()
    torch.manual_seed(42)
    torch.set_num_threads(4)
    device='cuda' if torch.cuda.is_available() else 'cpu'
    net=Outline().to(device,memory_format=torch.channels_last)
    best=0
    history=[]
    vx,vy,_=read('val')
    if not args.evaluate:
        x,y,_=read('train')
        # Distill the frozen model on the original box training domain to reduce drift.
        with np.load(CACHE/'train.npz') as d:
            tmc=torch.from_numpy(d['x'][~d['mask']][::4].copy())
        pseudo=predict(net,tmc,device).byte()
        x=torch.cat((x,tmc))
        y=torch.cat((y,pseudo))
        del tmc
        for p in net.net.encoder[:3].parameters():
            p.requires_grad_(False)
        opt=torch.optim.AdamW(net.parameters(),lr=.00016,weight_decay=.001)
        schedule=torch.optim.lr_scheduler.CosineAnnealingLR(opt,args.epochs,eta_min=.000006)
        scaler=torch.amp.GradScaler('cuda',enabled=device=='cuda')
        for ep in range(1,args.epochs+1):
            net.train()
            net.net.encoder[:3].eval()
            for ids in torch.randperm(len(x)).split(56):
                image=minibatch(x,ids,device)
                fg=y[ids].to(device).float()
                flip=torch.rand(len(ids),1,1,device=device)<.5
                image=torch.where(flip[:,None],image.flip(3),image)
                fg=torch.where(flip,fg.flip(2),fg)
                image=(image*(.88+.24*torch.rand((len(ids),1,1,1),device=device))).clamp(0,1)
                opt.zero_grad(set_to_none=True)
                with torch.autocast(device,enabled=device=='cuda'):
                    logits=net(image)[:,0]
                logits=logits.float()
                loss=F.binary_cross_entropy_with_logits(logits,fg)+1-dice(logits.sigmoid(),fg).mean()
                scaler.scale(loss).backward()
                scaler.step(opt)
                scaler.update()
            schedule.step()
            score=dice(predict(net,vx,device),vy).mean().item()
            history.append(round(score,6))
            print(ep,score,round(time.perf_counter()-start,2),flush=True)
            if score>best:
                best=score
                torch.save(net.state_dict(),OUT/'outline.pt')
        (OUT/'outline_history.json').write_text(json.dumps(history))
    history=json.loads((OUT/'outline_history.json').read_text())
    net.load_state_dict(torch.load(OUT/'outline.pt',map_location=device,weights_only=True))
    x,y,src=read('test')
    result={'val_dice':history,'selected_epoch':int(np.argmax(history)+1),'count':len(y)}
    for name,model in [('original',Outline().to(device)),('refined',net)]:
        pred=predict(model,x,device)
        scores=dice(pred,y).numpy()
        invalid=np.array([canonical(m) is None for m in pred.numpy()])
        def summary(keep):
            return dict(n=int(keep.sum()),dice=round(float(scores[keep].mean()),6),
                        invalid=int(invalid[keep].sum()))
        result[name]=dict(overall=summary(src.numpy()>0),
                          sources={key:summary(src.numpy()==i) for i,key in enumerate(SOURCES) if i})
        print(name,result[name]['overall'])
    net.cpu().eval()
    path=OUT/'outline.onnx'
    example=vx[:1].permute(0,3,1,2).float()/255
    torch.onnx.export(net,example,path,opset_version=17,input_names=['image'],output_names=['silhouette'])
    import onnxruntime as ort
    session=ort.InferenceSession(str(path),providers=['CPUExecutionProvider'])
    a=session.run(None,{'image':example.numpy()})[0]
    np.testing.assert_allclose(a,net(example).detach().numpy(),atol=1e-4,rtol=1e-4)
    result['sha256']=hashlib.sha256(path.read_bytes()).hexdigest()
    (ASSET/'outline.onnx').write_bytes(path.read_bytes())
    (ASSET/'outline.json').write_text(json.dumps(result,indent=2))
    print('export verified',round(time.perf_counter()-start,1))


if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--epochs',type=int,default=6)
    p.add_argument('--evaluate',action='store_true')
    main(p.parse_args())
