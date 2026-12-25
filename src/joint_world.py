"""A shared recurrent body/organ graph with cohort-specific observations."""
import copy
import json
from pathlib import Path

import numpy as np
import torch
from torch import nn

from response_model import SEED, blind_policy
from world_streams import WIDTH, NODES, views
from organ_learning import FACTORIAL

HIDDEN=32


class BodyWorld(nn.Module):
    def __init__(self,vocabulary,outputs,node_features):
        super().__init__()
        self.initial=nn.Linear(WIDTH,HIDDEN)
        self.structure=nn.Linear(node_features,HIDDEN)
        self.material=nn.Sequential(nn.Linear(vocabulary,HIDDEN,bias=False),nn.Tanh())
        self.context=nn.Sequential(nn.Linear(2*HIDDEN,HIDDEN),nn.Tanh())
        # All domains update the exact same recurrent tensors.
        self.body=nn.GRUCell(HIDDEN*3+2,HIDDEN)
        self.organ=nn.GRUCell(HIDDEN*3,HIDDEN)
        self.readout=nn.ModuleDict({k:nn.Linear(HIDDEN,d) for k,d in outputs.items()})
        self.feedback=nn.ModuleDict({k:nn.Linear(d,HIDDEN,bias=False) for k,d in outputs.items()})

    def forward(self,name,base,location,ingredients,clock,prior=None,*,cut=False):
        n,k=location.shape[:2]
        body=self.initial(base).tanh()
        # A permutation-invariant set, not a fixed slot for each presumed medicinal role.
        mix=self.material(ingredients).sum(1)
        pos=self.structure(location).tanh()
        cue=self.context(torch.cat([pos,mix[:,None,:].expand(-1,k,-1)],-1))
        nodes=pos
        response=torch.zeros_like(pos)
        trace=[]
        for t,step in enumerate(clock):
            # The same global state collects messages from all organs in this trajectory.
            # cut is used only for a feedback ablation, never as a user-adjustable coefficient.
            msg=nodes.mean(1)
            result=response.mean(1)
            if cut and t:
                msg=torch.zeros_like(msg)
                result=torch.zeros_like(result)
            body=self.body(torch.cat((mix,msg,result,step.expand(n,-1)),1),body)
            drive=torch.cat((body[:,None].expand(-1,k,-1),cue,response),2)
            nodes=self.organ(drive.flatten(0,1),nodes.flatten(0,1)).view(n,k,-1)
            values=self.readout[name](nodes)
            # Physical/GP trajectories are predicted from initial conditions and the study
            # protocol. The graph learns residuals; corrected observations feed the next step.
            if prior is not None:
                values=values+prior[:,t]
            trace.append(values)
            response=self.feedback[name](values)
        return torch.stack(trace,1)


def observation_loss(out,target):
    # No label is manufactured for an unobserved organ or missing time point.
    mask=target.isfinite()
    if not mask.any():
        raise ValueError('No observed endpoint')
    return (out[mask]-target[mask]).square().mean()


def physical(v,outputs):
    raw=outputs.detach().numpy()*v.sd+v.mu
    return np.exp(raw) if v.name in ('rabbit','tissue') else raw


def optimize(sets,model,limit=140):
    opt=torch.optim.AdamW(model.parameters(),lr=.005)
    rng=np.random.default_rng(SEED)
    best=float('inf')
    no_gain=0
    for step in range(limit):
        opt.zero_grad(set_to_none=True)
        losses=[]
        for v in sets:
            tr=v.folds[0]
            # The two clinical folds and all small views use complete training folds.
            train=tr if v.name!='heart' else rng.choice(tr,64,replace=False)
            args,target=v.batch(train)
            losses.append(observation_loss(model(v.name,*args),target))
        # One backward pass and one optimizer update jointly across the available views.
        objective=torch.stack(losses).mean()
        if not objective.isfinite():
            raise ValueError('Non-finite loss')
        objective.backward()
        opt.step()
        with torch.no_grad():
            scores=[]
            for v in sets:
                args,target=v.batch(v.folds[1])
                scores.append(observation_loss(model(v.name,*args),target))
            val=torch.stack(scores).mean().item()
        if val<best:
            best,epoch,weights,no_gain=val,step+1,copy.deepcopy(model.state_dict()),0
        else:
            no_gain+=1
        if no_gain>=24:
            break
    model.load_state_dict(weights)
    return epoch,best


def audit_gradient(v,model):
    args,target=v.batch(v.folds[0][:12])
    loss=observation_loss(model(v.name,*args),target)
    # Both parameters must receive a nonzero gradient from each cohort individually.
    gradients=torch.autograd.grad(loss,(model.body.weight_ih,model.organ.weight_ih))
    norms=[g.norm().item() for g in gradients]
    if not all(np.isfinite(x) and x>0 for x in norms):
        raise ValueError('Disconnected stream: '+v.name)
    return norms


class TrialAdapter:
    """Use the existing blinded policy with the joint generator instead of independent simulators."""
    def __init__(self,v,model):
        self.model,self.v=model,v
        self.arms=len(v.info['arms'])
        # Select each arm's intervention encoding from the training fold only.
        self.index=[next(i for i in v.folds[0] if v.info['a'][i]==arm) for arm in range(self.arms)]

    def __call__(self,base,actions,clock):
        _,loc,items,_,prior=self.v.inputs
        return self.model(self.v.name,base,loc[:1].expand(len(base),-1,-1),
                          items[self.index][actions],clock,prior[self.index][actions])[:,:,0,:4]


def clinical_report(model,v,pred):
    tested=v.folds[2]
    actions=v.info['a']
    target=v.values[tested,:,0,:4]
    group_curves=[]
    for k in range(len(v.info['arms'])):
        selection=actions[tested]==k
        estimated=pred[selection,:,0,:4].mean(0)
        group_curves.append(estimated.T.round(3).tolist())
    mae=np.nanmean(abs(pred[:,:,0,:4]-target),axis=(0,1))
    return dict(mae=mae.round(3).tolist(),curves=group_curves,
                unchanged=np.nanmean(abs(target),axis=(0,1)).round(3).tolist())


def factorial_contrasts(arms,samples):
    """Signed, per-endpoint effects. Roles are not assigned to ingredients."""
    y={a:samples[i] for a,i in arms.items()}
    effects=[y['AB']-y['A'],y['AC']-y['A'],y['ABC']-y['AB']-y['AC']+y['A']]
    labels=['AB-A','AC-A','ABC-AB-AC+A']
    if set(arms)==set(FACTORIAL):
        # Average each material's contrast over all four backgrounds.
        for letter in 'ABC':
            pairs=[]
            for other in FACTORIAL:
                if letter in other:
                    continue
                plus=''.join(sorted(letter+('' if other=='none' else other)))
                pairs.append(y[plus]-y[other])
            effects.append(np.mean(pairs,axis=0))
            labels.append(letter+' marginal')
        effects.append(y['ABC']-y['AB']-y['AC']-y['BC']+y['A']+y['B']+y['C']-y['none'])
        labels.append('ABC three-way')
    return labels,np.stack(effects).round(6).tolist()


def site_report(v,pred):
    # Only previously represented material sets, sites and environments are eligible.
    def block(i):
        person,a,b,c,structure,vertex,env,arm=v.info['keys'][i]
        return (a,b,c,structure,vertex,str(env))
    support={block(i) for i in v.folds[0]}
    matched={}
    for row,i in enumerate(v.folds[2]):
        if block(i) in support:
            matched.setdefault(v.info['keys'][i][:-1],{})[v.info['keys'][i][-1]]=row
    details=[]
    labels=[]
    actual=v.values[v.folds[2]]
    for key,arms in matched.items():
        labels,observed=factorial_contrasts(arms,actual)
        _,forecast=factorial_contrasts(arms,pred)
        details.append(dict(materials=list(key[1:4]),structure=key[4],vertex=int(key[5]),environment=str(key[6]),
                            observed=observed,forecast=forecast,
                            arms={arm:pred[j].round(6).tolist() for arm,j in arms.items()}))
    return dict(times=v.t[:,0].tolist(),axes=labels,
                channels=[['bound','released'],['outside','response'],['target','deficit']],
                controls=details,status='observed_blocks' if details else 'unsupported',
                tested=len({v.info['keys'][i][:-1] for i in v.folds[2]}))


def evaluate(model,v):
    tr,va,te=v.folds
    args,target=v.batch(te)
    with torch.no_grad():
        z=model(v.name,*args)
        no_return=model(v.name,*args,cut=True)
        scale_error=lambda a:round(observation_loss(a,target).item()**.5,5)
        report=dict(split=[len(tr),len(va),len(te)],nodes=v.nodes,steps=len(v.t),
                    rmse=scale_error(z),meanBaseline=scale_error(torch.zeros_like(z)),
                    noReturn=scale_error(no_return) if len(v.t)>1 else None)
        pred=physical(v,z)
    if v.domain=='human':
        report.update(clinical_report(model,v,pred))
    elif v.name=='heart':
        error=np.abs(v.values[te]-pred).mean((0,1))
        baseline=np.abs(v.values[te]-v.prior[te]).mean((0,1))
        report.update(ms=v.info['ms'].tolist(),ids=te.tolist(),mae=error.round(4).tolist(),specialist=baseline.round(4).tolist(),
                      forecast=pred.transpose(0,2,3,1).round(4).tolist())
    elif v.name=='tissue':
        report.update(groups=te.tolist(),forecast=pred[:,0].transpose(0,2,1).round(5).tolist())
    elif v.name=='rabbit':
        report.update(track=int(te[0]),forecast=pred[0,:,:,0].round(5).tolist())
    elif v.name=='assay':
        report.update(site_report(v,pred))
    report['gradients']=audit_gradient(v,model)
    return report


def train_world(directory,assay=None,limit=140):
    torch.manual_seed(SEED)
    torch.set_num_threads(2)
    sets,vocabulary=views(assay)
    outputs={v.name:v.values.shape[-1] for v in sets}
    dim=sets[0].inputs[1].shape[-1]
    model=BodyWorld(len(vocabulary),outputs,dim)
    initial=copy.deepcopy(model)
    epoch,val=optimize(sets,model,limit)
    report=dict(version=1,epoch=epoch,validation=val,streams={},linkedSites=0)
    checkpoint=dict(version=1,weights=model.state_dict(),vocabulary=vocabulary,outputs=outputs,
                    nodeFeatures=dim,nodeOrder=NODES,normalization={},actors={})
    for v in sets:
        metrics=evaluate(model,v)
        # Matched control: same initialization, architecture and split, no other domains.
        isolated=copy.deepcopy(initial)
        solo_epoch,_=optimize([v],isolated,limit)
        with torch.no_grad():
            batch,target=v.batch(v.folds[2])
            metrics['isolated']=round(observation_loss(isolated(v.name,*batch),target).item()**.5,5)
            metrics['isolatedEpoch']=solo_epoch
        print('world',v.name,metrics['rmse'],'isolated',metrics['isolated'],flush=True)
        if v.domain=='human':
            adapter=TrialAdapter(v,model)
            actor,blind=blind_policy(adapter,v.inputs[0],v.inputs[3],v.target[:,:,0,:4],
                                     torch.as_tensor(v.info['a']),v.folds)
            metrics['blind']=blind
            checkpoint['actors'][v.name]=actor.state_dict()
        checkpoint['normalization'][v.name]={k:torch.tensor(getattr(v,k)) for k in
                                           ['mu','sd','base_mu','base_sd','time_scale']}
        if v.name=='assay':
            report['linkedSites']=len(set(r['vertex'] for r in metrics['controls']))
            checkpoint['environment']=v.info['environment']
        report['streams'][v.name]=metrics
    if not assay:
        report['assay']=None
    directory=Path(directory)
    directory.mkdir(parents=True,exist_ok=True)
    torch.save(checkpoint,directory/'world.pt')
    (directory/'world.json').write_text(json.dumps(report,ensure_ascii=False,allow_nan=False,indent=2),encoding='utf8')
    return report


def load_world(directory):
    """Load the shared transition and all of its observation heads from a trusted local run."""
    file=Path(directory)/'world.pt'
    state=torch.load(file,map_location='cpu',weights_only=True)
    if state['version']!=1 or state['nodeOrder']!=NODES:
        raise ValueError('Incompatible body node layout')
    model=BodyWorld(len(state['vocabulary']),state['outputs'],state['nodeFeatures'])
    model.load_state_dict(state['weights'])
    return model.eval(),state
