"""Unpaired inverse problem. A change of variables between two latent spaces.

The heart prior is standard normal in SSM coordinates. The density objective
does not identify the orientation of this space or a biological relationship.
"""
from pathlib import Path
import argparse
import hashlib
import json
import time

import numpy as np
import torch
from torch import nn
from wholeheart import MODES, ASSETS, DATA
from training_cache import INVERSE_CACHE

ROOT = Path('models/inverse')
PER_MAP = 7
DIM = 4 * PER_MAP
NOISE = MODES - DIM
CAP = 2.5


class Features(nn.Module):
    """Training-only principal scores per spatial channel."""
    def __init__(self):
        super().__init__()
        self.register_buffer('center',torch.zeros(4,784))
        self.register_buffer('basis',torch.zeros(4,784,PER_MAP))

    def fit(self,maps):
        x = maps.flatten(2)
        self.center.copy_(x.mean(0))
        for c in range(4):
            a = (x[:,c]-self.center[c]).double()
            values,vectors = torch.linalg.eigh((a.T@a)/(len(a)-1))
            self.basis[c].copy_(vectors[:,-PER_MAP:]/values[-PER_MAP:].clamp_min(1e-10).sqrt())

    def forward(self,maps):
        x = maps.flatten(2)-self.center
        return (x.unsqueeze(-1)*self.basis).sum(2).flatten(1)


class Coupling(nn.Module):
    def __init__(self):
        super().__init__()
        self.register_buffer('rotation',torch.linalg.qr(torch.randn(MODES,MODES)).Q)
        self.predict = nn.Sequential(nn.Linear(MODES//2,80),nn.SiLU(),
                                     nn.Linear(80,80),nn.SiLU(),nn.Linear(80,MODES))
        nn.init.zeros_(self.predict[-1].weight)
        nn.init.zeros_(self.predict[-1].bias)

    def affine(self,a):
        s,t = self.predict(a).chunk(2,1)
        return .75*torch.tanh(s), t

    def forward(self,x):
        a,b = (x@self.rotation).chunk(2,1)
        s,t = self.affine(a)
        return torch.cat((a,b*torch.exp(s)+t),1),s.sum(1)

    def reverse(self,y):
        a,b = y.chunk(2,1)
        s,t = self.affine(a)
        return torch.cat((a,(b-t)*torch.exp(-s)),1)@self.rotation.T


class Generator(nn.Module):
    def __init__(self):
        super().__init__()
        self.features = Features()
        self.flow = nn.ModuleList(Coupling() for _ in range(10))

    def transform(self,x):
        ld = 0.
        for layer in self.flow:
            x,s = layer(x)
            ld = ld+s
        return x, ld

    def nll(self,x):
        z,ld = self.transform(x)
        return (.5*z.square().sum(1)-ld)/MODES

    def reverse(self,z):
        for layer in reversed(self.flow):
            z = layer.reverse(z)
        return z

    def forward(self,maps,noise):
        z,_ = self.transform(torch.cat([self.features(maps),noise],1))
        return CAP*torch.tanh(z/CAP)


def from_disk(key):
    with np.load(INVERSE_CACHE/(key+'.npz')) as d:
        return torch.from_numpy(d['maps']),torch.from_numpy(d['src'])


def load():
    net = Generator()
    net.load_state_dict(torch.load(ROOT/'whole.pt',map_location='cpu',weights_only=True))
    return net.eval()


def round6(t):
    return round(float(t),6)


def distribution_loss(z,hearts):
    """Sliced Wasserstein on real training CT coefficients, with no assigned pairs."""
    directions = torch.nn.functional.normalize(torch.randn(MODES,32,device=z.device),dim=0)
    directions = torch.cat((torch.eye(MODES,device=z.device),directions),1)
    idx = torch.randint(len(hearts),(len(z),),device=z.device)
    a = (CAP*torch.tanh(z/CAP))@directions
    b = hearts[idx]@directions
    return (a.sort(dim=0).values-b.sort(dim=0).values).square().mean()


def train(args):
    ROOT.mkdir(exist_ok=True,parents=True)
    torch.manual_seed(args.seed)
    torch.set_num_threads(4)
    start = time.perf_counter()
    device = 'cuda' if torch.cuda.is_available() else 'cpu'
    hearts = torch.from_numpy(np.load(DATA/'scores.npy')).to(device)
    assert hearts.shape==(383,MODES)
    net = load() if args.resume else Generator()
    train_x,_ = from_disk('train')
    valid,_ = from_disk('val')
    if not args.resume:
        net.features.fit(train_x)
    x = torch.cat([net.features(q) for q in train_x.split(256)]).to(device)
    val = torch.cat((net.features(valid),torch.randn(len(valid),NOISE)),1).to(device)
    del train_x,valid
    net.to(device)
    opt = torch.optim.AdamW(net.parameters(),lr=.00025 if args.resume else .0015,weight_decay=.002)
    decay = torch.optim.lr_scheduler.CosineAnnealingLR(opt,args.epochs,eta_min=.000025)
    history = []
    best = float('inf')
    if args.resume:
        best = net.nll(val).mean().item()
    selected = 0
    for epoch in range(1,args.epochs+1):
        net.train()
        for ids in torch.randperm(len(x),device=device).split(512):
            obs = x[ids] + .01*torch.randn_like(x[ids])
            obs = torch.cat((obs,torch.randn(len(ids),NOISE,device=device)),1)
            opt.zero_grad(set_to_none=True)
            z,ld = net.transform(obs)
            likelihood = (.5*z.square().sum(1)-ld).mean()/MODES
            loss = likelihood+.5*distribution_loss(z,hearts)
            loss.backward()
            torch.nn.utils.clip_grad_norm_(net.parameters(),5)
            opt.step()
        decay.step()
        net.eval()
        with torch.no_grad():
            score = net.nll(val).mean().item()
        if not np.isfinite(score):
            raise ValueError('Unstable likelihood')
        history.append(round6(score))
        if score < best:
            torch.save(net.state_dict(),ROOT/'whole.pt')
            selected,best = epoch,score
        if epoch%5==0 or epoch==1:
            print(epoch,'val NLL/dim',history[-1],round(time.perf_counter()-start,2),flush=True)
    report = dict(heart_train=len(hearts),sliced_wasserstein_weight=.5,seed=args.seed,resume=args.resume,selected_epoch=selected,validation_nll=history,
                  seconds=round(time.perf_counter()-start,2),device=device,
                  parameters=sum(p.numel() for p in net.parameters()))
    (ROOT/'fit.json').write_text(json.dumps(report,indent=2))


@torch.no_grad()
def export():
    import onnxruntime as ort
    torch.manual_seed(53)
    torch.set_num_threads(4)
    net = load()
    test,src = from_disk('test')
    noise = torch.randn(len(test),NOISE)
    inp = torch.cat([net.features(test),noise],1)
    z,ld = net.transform(inp)
    weights = net(test,noise)
    recovery = net.reverse(CAP*torch.atanh(weights/CAP))
    assert (inp-recovery).abs().max()<.002
    path = ROOT/'whole-flow.onnx'
    torch.onnx.export(net,(test[:1],noise[:1]),path,opset_version=17,
                      input_names=['maps','noise'],output_names=['weights'],
                      dynamic_axes={k:{0:'batch'} for k in ('maps','noise','weights')})
    ortnet = ort.InferenceSession(str(path),providers=['CPUExecutionProvider'])
    out = ortnet.run(None,{'maps':test.numpy(),'noise':noise.numpy()})[0]
    np.testing.assert_allclose(out,weights.numpy(),atol=1e-4,rtol=1e-4)
    report = json.loads((ROOT/'fit.json').read_text())
    report.update(task='Unpaired whole-heart fitting with CT coefficient distribution matching. No joint tongue-heart observations.',
                  dimensions=[DIM,NOISE,MODES],counts=json.loads((INVERSE_CACHE/'counts.json').read_text()),
                  sha256=hashlib.sha256(path.read_bytes()).hexdigest(),
                  test=dict(n=len(test),nll_per_dim=round6(net.nll(inp).mean()),
                    whitened_gaussian_baseline=round6(.5*inp.square().mean()),
                    latent_cycle_mae=float((inp-recovery).abs().mean()),
                    latent_cycle_max=float((inp-recovery).abs().max()),
                    onnx_max=float(np.abs(out-weights.numpy()).max()),
                    mean_abs_z_mean=round6(z.mean(0).abs().mean()),
                    mean_z_std=round6(z.std(0).mean())))
    (ROOT/'inverse.json').write_text(json.dumps(report,indent=2))
    (ASSETS/path.name).write_bytes(path.read_bytes())
    print(report['test'])


if __name__=='__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--epochs',type=int,default=45)
    parser.add_argument('--resume',action='store_true')
    parser.add_argument('--export-only',action='store_true')
    parser.add_argument('--seed',type=int,default=42)
    opts = parser.parse_args()
    if not opts.export_only:
        train(opts)
    export()
