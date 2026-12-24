"""Compare four constrained, unpaired generators with fixed seeds and splits."""
import argparse
import hashlib
import json
from pathlib import Path
import time
import numpy as np
import torch
from torch import nn
from wholeheart import DATA, ASSETS, MODES
from training_cache import INVERSE_CACHE
from spatial import (PERM, ORIENTATIONS, R, C, K, FEATURES, features, prepare_chart,
                     shape_operators)

OUT = Path('models/directions')
ENTROPY = .14
SEED = 42


def proxy(x):
    # Sign relative to the middle of the photograph. Standardize on train
    # separately within each cell to compare changes, not absolute sizes.
    side = torch.where(torch.arange(K,device=x.device)%C<C//2,-1.,1.)
    return x[:,:,0]*side


@torch.no_grad()
def transport(source,target,codes):
    """Entropic coupling of two empirical distributions. No subject labels."""
    cost = torch.cdist(source,target).square()/K
    kernel = torch.exp(-(cost-cost.amin(1,keepdim=True))/ENTROPY)
    v = torch.ones(len(target),device=target.device)
    for _ in range(80):
        u = 1/(kernel@v).clamp_min(1e-30)
        v = (len(source)/len(target))/(kernel.T@u).clamp_min(1e-30)
    plan = kernel*v
    plan /= plan.sum(1,keepdim=True)
    err = float((plan.sum(0)/len(source)-1/len(target)).abs().sum())
    assert err<.001 and torch.isfinite(plan).all()
    return plan@codes, float((plan*cost).sum()/len(source)),err


class LocalNetwork(nn.Module):
    """One small generator per orientation. No reduction across chart cells."""
    def __init__(self,mean,sd,perm):
        super().__init__()
        self.register_buffer('mean',mean)
        self.register_buffer('sd',sd)
        self.register_buffer('perm',perm)
        self.register_buffer('location',torch.eye(K,device=mean.device))
        self.net = nn.Sequential(nn.Linear(FEATURES+K,64),nn.SiLU(),
                                 nn.Linear(64,64),nn.SiLU(),nn.Linear(64,MODES))
        self.register_buffer('noise_basis',torch.zeros(4,MODES,device=mean.device))

    def forward(self,local,noise):
        values = ((local-self.mean)/self.sd).clamp(-3,3).index_select(1,self.perm)
        loc = self.location.unsqueeze(0).expand(values.size(0),-1,-1)
        mu = self.net(torch.cat([values,loc],2))
        return 2.5*torch.tanh((mu+(noise@self.noise_basis)[:,None,:])/2.5)


class Four(nn.Module):
    def __init__(self,nets,center,spread,op):
        super().__init__()
        self.nets = nn.ModuleList(nets)
        self.register_buffer('center',center)
        self.register_buffer('spread',spread)
        self.register_buffer('operator',op.flatten(1).T.contiguous())
        self.register_buffer('side',torch.where(torch.arange(K)%C<C//2,-1.,1.))

    def forward(self,local,noise):
        weights = torch.stack([net(local,noise) for net in self.nets],1)
        profile = ((local[:,:,0]*self.side-self.center)/self.spread).clamp(-3,3)
        target = torch.stack([profile.index_select(1,net.perm) for net in self.nets],1)
        error = weights.flatten(2)@self.operator-target
        return weights,error.square().mean(2).sqrt()


def fit(args):
    start = time.perf_counter()
    torch.set_num_threads(4)
    torch.manual_seed(SEED)
    device = 'cuda' if torch.cuda.is_available() else 'cpu'
    OUT.mkdir(parents=True,exist_ok=True)
    def tensor(a):
        return torch.as_tensor(a,dtype=torch.float32,device=device)
    modes,gates = prepare_chart()
    ct,op,gram = [tensor(a) for a in shape_operators(modes,gates)]
    codes = tensor(np.load(DATA/'scores.npy'))
    assert codes.shape==(383,MODES)
    target = codes@ct.T
    sets = []
    for split in ('train','val','test'):
        with np.load(INVERSE_CACHE/(split+'.npz')) as d:
            sets.append(tensor(features(d['maps'])))
    train,val,test = sets
    mean,sd = train.mean(0),train.std(0).clamp_min(.005)
    raw = proxy(train)
    center,spread = raw.mean(0),raw.std(0).clamp_min(.01)
    def profile(m,perm):
        return ((proxy(m)-center)/spread).clamp(-3,3)[:,perm]
    def project(w):
        return w.flatten(1)@op.flatten(1).T
    def loss_per_image(pred,ref):
        return (project(pred)-ref).square().mean(1)
    nets,reports,errors = [],[],[]
    for label,order in zip(ORIENTATIONS,PERM):
        torch.manual_seed(SEED)
        perm = torch.tensor(order,device=device)
        net = LocalNetwork(mean,sd,perm).to(device)
        if args.resume:
            saved = torch.load(OUT/(label+'.pt'),map_location=device,weights_only=True)
            if not torch.equal(saved['perm'],perm):
                raise ValueError('Orientation mismatch for '+label)
            # Keep normalization, chart and CT residuals tied to this training set.
            net.net.load_state_dict({k[4:]:v for k,v in saved.items() if k.startswith('net.')})
        ref = profile(train,perm)
        y,cost,err = transport(ref,target,codes)
        # A shared random draw uses the residual variance in the four leading
        # CT modes, pooled over train. No subject-level pair is created.
        residual = (codes.var(0,unbiased=False)-y.var(0,unbiased=False)).clamp_min(0).sqrt()
        net.noise_basis[:,:4].copy_(torch.diag(residual[:4]))
        optimizer = torch.optim.AdamW(net.parameters(),lr=.0004 if args.resume else .004,weight_decay=.002)
        scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer,args.epochs,eta_min=.00015)
        valid = profile(val,perm)
        best = float('inf')
        if args.resume:
            with torch.no_grad():
                w = net(val,val.new_zeros(len(val),4))
                best = float(loss_per_image(w,valid).mean().sqrt())
            selected = 0
            torch.save(net.state_dict(),OUT/(label+'.pt'))
        history = []
        for epoch in range(1,args.epochs+1):
            net.train()
            for ids in torch.randperm(len(train),device=device).split(384):
                optimizer.zero_grad(set_to_none=True)
                w = net(train[ids],train.new_zeros(len(ids),4))
                delta = w-y[ids,None,:]
                metric = torch.bmm(delta.transpose(0,1),gram).transpose(0,1)
                shape = (delta*metric).sum(2).mean()
                # CT displacement fidelity and projected location consistency.
                loss = shape+.2*delta.square().mean()+.44*loss_per_image(w,ref[ids]).mean()
                grid = w.reshape(-1,R,C,MODES)
                loss = loss+.08*(grid.diff(dim=1).square().mean()+grid.diff(dim=2).square().mean())
                loss.backward()
                optimizer.step()
            scheduler.step()
            with torch.no_grad():
                w = net(val,val.new_zeros(len(val),4))
                score = float(loss_per_image(w,valid).mean().sqrt())
            history.append(round(score,7))
            if score<best:
                selected,best=epoch,score
                torch.save(net.state_dict(),OUT/(label+'.pt'))
        net.load_state_dict(torch.load(OUT/(label+'.pt'),map_location=device,weights_only=True))
        net.eval()
        with torch.no_grad():
            heldout = loss_per_image(net(test,test.new_zeros(len(test),4)),profile(test,perm))
        reports.append(dict(id=label,vertical='reverse' if order[0]>=C else 'same',
            horizontal='reverse' if order[0]%C else 'same',epoch=selected,
            transport_cost=round(cost,6),marginal_l1=round(err,8),
            val=round(best,6),test=round(float(heldout.mean().sqrt()),6)))
        errors.append(heldout.cpu().numpy())
        print(reports[-1],round(time.perf_counter()-start,2),flush=True)
        (OUT/(label+'-history.json')).write_text(json.dumps(history))
        nets.append(net)
    winner = int(np.argmin([a['val'] for a in reports]))
    # Direction fixed by validation before comparing paired errors on test.
    rng = np.random.default_rng(SEED)
    indices = rng.integers(len(test),size=(1000,len(test)))
    draws = [np.sqrt(e[indices].mean(1)) for e in errors]
    for row,boot in zip(reports,draws):
        row['test_minus_selected_ci95'] = np.quantile(boot-draws[winner],[.025,.975]).round(6).tolist()
    both = Four(nets,center,spread,op).cpu().eval()
    with torch.no_grad():
        _,scores = both(test.cpu(),torch.zeros(len(test),4))
        torch.testing.assert_close(scores.square(),torch.tensor(np.stack(errors,1)),rtol=.001,atol=.0001)
        choices = scores.argmin(1).bincount(minlength=4).tolist()
    inputs = test[:11].cpu(),torch.randn(11,4)
    path = OUT/'directions.onnx'
    torch.onnx.export(both,(inputs[0][:1],inputs[1][:1]),path,opset_version=17,
        input_names=['local','noise'],output_names=['weights','rmse'],
        dynamic_axes={k:{0:'batch'} for k in ('local','noise','weights','rmse')})
    import onnxruntime as ort
    runner=ort.InferenceSession(str(path),providers=['CPUExecutionProvider'])
    out=runner.run(None,dict(local=inputs[0].numpy(),noise=inputs[1].numpy()))
    diff=max(float(abs(a-b.detach().numpy()).max()) for a,b in zip(out,both(*inputs)))
    assert diff<.0001
    report = dict(task='Unpaired geometric hypotheses. Scores are proxy errors, not cardiac accuracy.',
        metric='RMSE of standardized horizontal cell-centroid offsets at zero noise',
        selected=ORIENTATIONS[winner],test_photo_choices=choices,models=reports,seed=SEED,epochs=args.epochs,entropy=ENTROPY,
        tongue_counts=[len(x) for x in sets],ct_train=len(codes),grid=[R,C],
        seconds=round(time.perf_counter()-start,2),max_onnx_error=diff,
        sha256=hashlib.sha256(path.read_bytes()).hexdigest(),
        reference_sha256=hashlib.sha256((ASSETS/'reference-p95.bin').read_bytes()).hexdigest(),
        spatial_sha256=hashlib.sha256((ASSETS/'spatial.bin').read_bytes()).hexdigest())
    (ASSETS/path.name).write_bytes(path.read_bytes())
    (ASSETS/'directions.json').write_bytes((json.dumps(report,indent=2)+'\n').encode())
    print('Validation selection',report['selected'],report['seconds'],'seconds',flush=True)


if __name__=='__main__':
    p = argparse.ArgumentParser()
    p.add_argument('--epochs',type=int,default=40)
    p.add_argument('--resume',action='store_true')
    fit(p.parse_args())
