"""Optional, weakly supervised scallop condition. No subject-level measurements.

Learn a change in shape *coefficients* from an ordinal hypothesis. Never scale
the surface directly. The sign of the ranking is an input to the experiment.
"""
import json
import hashlib
from pathlib import Path
import numpy as np
import torch
from torch import nn
from scipy.stats import spearmanr

from inverse import load, from_disk, ROOT, ASSETS, NOISE, CAP, round6
from ventricles import decoder, MODES


def radius_matrix():
    """Compute exact mean squared radius of the epicardium as a quadratic form."""
    xyz,_,basis,classes = decoder()
    a = np.concatenate((xyz[:,:,None],basis),axis=2)[classes==2].astype('float64')
    a -= a.mean(0,keepdims=True)
    b = a.reshape(-1,MODES+1)
    return torch.tensor((b.T@b)/len(a),dtype=torch.float32)


def radius(w,matrix):
    x = torch.cat([torch.ones_like(w[:,:1]),w],1)
    return ((x@matrix)*x).sum(1).sqrt()


def evidence(maps):
    return maps[:,3].flatten(1).topk(40,dim=1).values.mean(1,keepdim=True)


class Condition(nn.Module):
    def __init__(self,matrix):
        super().__init__()
        self.register_buffer('matrix',matrix)
        self.mlp = nn.Sequential(nn.Linear(MODES+2,64),nn.SiLU(),nn.Linear(64,64),nn.SiLU(),
                                 nn.Linear(64,MODES))
        nn.init.zeros_(self.mlp[-1].weight)
        nn.init.zeros_(self.mlp[-1].bias)

    def adjusted(self,w,s):
        # Identical zero-evidence anchor, with all size dependence in the learned network.
        def f(x):
            return self.mlp(torch.cat([w,x,x*x],1))
        return (w+f(s)-f(torch.zeros_like(s))).clamp(-CAP,CAP)

    def forward(self,w,s):
        v = self.adjusted(w,s)
        return v,torch.stack([radius(w,self.matrix),radius(v,self.matrix)],dim=1)


@torch.no_grad()
def data(base,split):
    x,_ = from_disk(split)
    parts = [base(chunk,torch.randn(len(chunk),NOISE)) for chunk in x.split(256)]
    return torch.cat(parts),evidence(x)


def rank_loss(net,w,s,t,margin):
    a,b = net.adjusted(w,s),net.adjusted(w,t)
    dy = radius(a,net.matrix)-radius(b,net.matrix)
    delta = (s-t).flatten()
    # A weak order constraint plus a penalty on changes to the prior.
    violation = (margin*delta.abs()-dy*delta.sign()).relu()
    return (violation/margin).square().mean()+.02*((a-w).square()+(b-w).square()).sum(1).mean()


def train():
    torch.manual_seed(117)
    torch.set_num_threads(4)
    base = load()
    x,c = data(base,'train')
    vx,vc = data(base,'val')
    vt = vc.roll(97,0)
    net = Condition(radius_matrix())
    # One full 0-to-1 contrast has a margin of 1/3 reference SD. This is an
    # experimental hyperparameter, not a claimed anatomical difference.
    margin = radius(x,net.matrix).std()/3
    opt = torch.optim.AdamW(net.parameters(),lr=.003)
    best = float('inf')
    for epoch in range(1,31):
        shuffled = c[torch.randperm(len(x))]
        for ids in torch.randperm(len(x)).split(384):
            opt.zero_grad(set_to_none=True)
            loss = rank_loss(net,x[ids],c[ids],shuffled[ids],margin)
            loss.backward()
            opt.step()
        with torch.no_grad():
            val = float(rank_loss(net,vx,vc,vt,margin))
        if val<best:
            best = val
            torch.save(net.state_dict(),ROOT/'condition.pt')
            selected = epoch
    net.load_state_dict(torch.load(ROOT/'condition.pt',weights_only=True))
    net.eval()
    w,s = data(base,'test')
    with torch.no_grad():
        v,r = net(w,s)
        contrasts = [net(w,torch.full_like(s,value))[1][:,1] for value in (.2,.8)]
        effect = contrasts[1]-contrasts[0]
        pairs = torch.randperm(len(s))
        test = dict(n=len(w),mean_change_mm=round6((r[:,1]-r[:,0]).mean()),
                    strong_vs_weak_mm=round6(effect.mean()),
                    positive_fraction=round6((effect>0).float().mean()),
                    observed_response_spearman_base=round6(spearmanr(s.flatten(),r[:,0]).statistic),
                    observed_response_spearman_hypothesis=round6(spearmanr(s.flatten(),r[:,1]).statistic),
                    observed_response_spearman_permuted=round6(spearmanr(s.flatten(),net(w,s[pairs])[1][:,1]).statistic))
    path = ROOT/'condition.onnx'
    torch.onnx.export(net,(w[:2],s[:2]),path,input_names=['base','score'],
                      output_names=['adjusted','radius'],opset_version=17,
                      dynamic_axes={k:{0:'batch'} for k in ['base','score','adjusted','radius']})
    import onnxruntime as ort
    ortnet = ort.InferenceSession(str(path),providers=['CPUExecutionProvider'])
    a,b = ortnet.run(None,{'base':w.numpy(),'score':s.numpy()})
    np.testing.assert_allclose(a,v.numpy(),atol=1e-5,rtol=1e-5)
    np.testing.assert_allclose(b,r.numpy(),atol=1e-4,rtol=1e-5)
    report = dict(task='Hypothesis only. Positive scallop-size ordering is imposed, not identified.',
                  proxy='RMS distance of epicardial vertices from centroid, mm. Not chamber volume.',
                  evidence='Mean of 40 largest values in the cropped 28x28 scallop response map',
                  train=len(x),validation=len(vx),selected_epoch=selected,
                  rank_margin_mm=round6(margin),test=test,
                  sha256=hashlib.sha256(path.read_bytes()).hexdigest())
    print(report)
    (ASSETS/'condition.json').write_text(json.dumps(report,indent=2))
    (ASSETS/'condition.onnx').write_bytes(path.read_bytes())


if __name__=='__main__':
    train()
