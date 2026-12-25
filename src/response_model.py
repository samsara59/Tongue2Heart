"""Action-conditioned ECG and exposure forecasting. Only nonidentifying means leave training."""
import copy
import warnings

import numpy as np
import pandas as pd
import torch
from torch import nn
from sklearn.gaussian_process import GaussianProcessRegressor
from sklearn.gaussian_process.kernels import Matern, WhiteKernel
from sklearn.exceptions import ConvergenceWarning
from research_data import DATA

SIGNALS = ['QT','RR','QRS','PR']
SEED = 2026


def episodes(study):
    raw = pd.read_csv(DATA/(study+'.csv')).rename(columns={'EXTRT':'TRTA'})
    raw[SIGNALS] = raw[SIGNALS].where(raw[SIGNALS] > 0)
    arms = sorted(raw.TRTA.unique())
    # Keep different compounds and concentration units in separate channels.
    if study == 'ecg':
        cols = []
        for arm in arms:
            if arm == 'Placebo':
                continue
            match = raw.TRTA == arm
            assert raw.loc[match, 'PCSTRESU'].dropna().nunique()==1
            raw[arm] = raw.PCSTRESN.where(match)
            cols.append(arm)
    else:
        cols = ['DOF','LIDO','MEXI','MOXI','DILT']
    times = np.sort(raw.TPT.unique())
    grouped = raw.groupby(['RANDID','TRTA','TPT'])[SIGNALS+cols].median()
    records, people, actions = [], [], []
    for (person, arm), frame in grouped.groupby(level=[0,1]):
        v = frame.droplevel([0,1]).reindex(times).to_numpy()
        if np.isfinite(v[0,:4]).all():
            records.append(v)
            people.append(person)
            actions.append(arms.index(arm))
    people = np.array(people)
    ids = np.random.default_rng(SEED).permutation(np.unique(people))
    folds = [np.flatnonzero(np.isin(people,subset)) for subset in np.split(ids,[13,17])]
    assert not any(set(people[i]) & set(people[j]) for i,j in [(folds[0],folds[2]),(folds[1],folds[2]),(folds[0],folds[1])])
    return np.array(records), np.array(actions), folds, times, arms, cols, len(raw)


class Dynamics(nn.Module):
    """Compact deterministic recurrent model. It feeds its own predictions back at every step."""
    def __init__(self,n,arms):
        super().__init__()
        self.initial = nn.Linear(4,32)
        self.step = nn.GRUCell(n+arms+2,32)
        self.decode = nn.Linear(32,n)
        self.arms = arms
        self.n = n

    def forward(self, base, actions, clock):
        hidden = self.initial(base).tanh()
        state = base.new_zeros(len(base),self.n)
        action = nn.functional.one_hot(actions,self.arms).float()
        seq = []
        for i, t in enumerate(clock):
            hidden = self.step(torch.cat([state,action,t.expand(len(base),-1)],1),hidden)
            state = self.decode(hidden)
            seq.append(state)
        return torch.stack(seq,1)


def gp_fit(a,t,y,train):
    # A Matérn 3/2 surrogate as in the EPfitting_GPE workflow. No example labels or settings imported.
    out = []
    for arm in np.unique(a):
        group = train[a[train]==arm]
        model = GaussianProcessRegressor(kernel=Matern(nu=1.5)+WhiteKernel(), normalize_y=True,random_state=SEED)
        with warnings.catch_warnings():
            warnings.simplefilter('ignore',ConvergenceWarning)
            model.fit(t[:,None],np.nanmean(y[group,:,0],axis=0))
        out.append(model.predict(t[:,None]))
    return np.array(out)


def blind_policy(model,base,clock,truth,actions,folds):
    """One-step contextual bandit. Its only action is guessing a blinded trial label."""
    train,val,test = folds
    n = model.arms
    with torch.no_grad():
        # Imagine every study arm at each training baseline. Bootstrap errors from training only.
        roll = model(base[train].repeat_interleave(n,0),torch.arange(n).repeat(len(train)),clock)[:,:,:4]
        residuals = torch.nan_to_num(truth[train,:,:4]-model(base[train],actions[train],clock)[:,:,:4])
    policy = nn.Sequential(nn.Flatten(),nn.Linear(4*len(clock),32),nn.Tanh(),nn.Linear(32,n))
    optimizer = torch.optim.Adam(policy.parameters(),lr=0.003)
    real = torch.nan_to_num(truth[:,:,:4])
    best, best_state = -1,None
    for itr in range(320):
        idx = torch.randint(len(roll),(128,))
        imagined = roll[idx] + residuals[torch.randint(len(train),(len(idx),))]
        # Use both real and imagined training trajectories; no exposure, ID or arm input.
        rows = torch.as_tensor(train)[torch.randint(len(train),(128,))]
        obs = torch.cat((imagined,real[rows]))
        target = torch.cat((idx % n,actions[rows]))
        dist = torch.distributions.Categorical(logits=policy(obs))
        pick = dist.sample()
        reward = (pick==target).float()
        loss = -(dist.log_prob(pick)*(reward-reward.mean())).mean()
        optimizer.zero_grad()
        loss.backward()
        optimizer.step()
        if itr%10==0:
            with torch.no_grad():
                hits = (policy(real[val]).argmax(1)==actions[val]).sum().item()
                if hits>best:
                    best,best_state = hits,copy.deepcopy(policy.state_dict())
    policy.load_state_dict(best_state)
    with torch.no_grad():
        pred = policy(real[test]).argmax(1)
        counts = torch.bincount(actions[test]*n+pred,minlength=n*n).view(n,n)
    return policy,dict(hits=int(counts.trace()), count=len(test),matrix=counts.tolist(),
                       majority=int((actions[test]==actions[train].mode().values).sum()))


def fit(study,output):
    torch.manual_seed(SEED)
    raw, a, folds, times, arms, channels, rows = episodes(study)
    tr,va,te = folds
    initial = raw[:,0,:4].copy()
    y = raw[:,1:].copy()
    y[:,:,:4] -= initial[:,None,:]
    mu,sigma = np.nanmean(y[tr],axis=(0,1)),np.nanstd(y[tr],axis=(0,1))
    b0,bs = initial[tr].mean(0),initial[tr].std(0)
    assert (sigma>0).all() and (bs>0).all()
    base = torch.tensor((initial-b0)/bs,dtype=torch.float32)
    clock = torch.tensor(np.stack([times[1:],np.diff(times)],axis=-1)/times.max(),dtype=torch.float32)
    target = torch.tensor((y-mu)/sigma,dtype=torch.float32)
    actions = torch.tensor(a)
    model = Dynamics(y.shape[-1],len(arms))
    opt = torch.optim.Adam(model.parameters(),lr=.01)
    best = float('inf')
    def mse(p,t):
        mask = torch.isfinite(t)
        return (p[mask]-t[mask]).square().mean()
    for epoch in range(301):
        pred = model(base[tr],actions[tr],clock)
        loss = mse(pred,target[tr])
        opt.zero_grad()
        loss.backward()
        opt.step()
        with torch.no_grad():
            err = mse(model(base[va],actions[va],clock),target[va]).item()
            if err < best:
                best,weights,n_epochs = err,copy.deepcopy(model.state_dict()),epoch+1
        if epoch+1-n_epochs>45:
            break
    model.load_state_dict(weights)
    with torch.no_grad():
        pred = model(base,actions,clock).numpy()*sigma+mu
    actor,blind = blind_policy(model,base,clock,target,actions,folds)
    gpt = gp_fit(a,times[1:],y,tr)
    def mae(x):
        return np.nanmean(np.abs(x-y[te,:,:4]),axis=(0,1)).round(3).tolist()
    series=[]
    for i,name in enumerate(arms):
        group = te[a[te]==i]
        assert len(group)
        def curve(data):
            means = pd.DataFrame(data[group,:,:4].reshape(-1,4),index=np.tile(times[1:],len(group))).groupby(level=0).mean()
            return [[None if pd.isna(v) else round(v,3) for v in arr] for arr in means.to_numpy().T]
        exposure=[]
        for j,channel in enumerate(channels,4):
            mask=np.isfinite(y[group,:,j])
            if not mask.any():
                continue
            def z_curve(arr):
                return [round(float((v[m].mean()-mu[j])/sigma[j]),3) if m.any() else None
                        for v,m in zip(arr[group,:,j].T,mask.T)]
            exposure.append(dict(channel=str(channel),observed=z_curve(y),predicted=z_curve(pred)))
        series.append(dict(name=name,count=len(group),observed=curve(y),forecast=curve(pred),
                           gp=gpt[i].round(3).tolist(),exposure=exposure))
    # Choose each output on the validation people only. Always report all rivals.
    gp = gpt[a]
    candidates = {'GRU':pred[:,:,:4], 'baseline':np.zeros_like(pred[:,:,:4])}
    winners,selected = [],[]
    for j in range(4):
        options = {key:val[:,:,j] for key,val in candidates.items()}
        if j==0:
            options['GP'] = gp
        champion = min(options,key=lambda k:np.nanmean(abs(options[k][va]-y[va,:,j])))
        winners.append(champion)
        selected.append(options[champion])
    output.mkdir(parents=True,exist_ok=True)
    torch.save(dict(model=weights,policy=actor.state_dict(),clock=clock,arms=list(map(str,arms)),
                    mean=torch.tensor(mu),std=torch.tensor(sigma),b0=torch.tensor(b0),bs=torch.tensor(bs),
                    channels=list(map(str,channels))),output/(study+'.pt'))
    # Means over real measured samples only. No cross-compound unit conversions.
    return dict(study=study,rows=rows,people=[13,4,5],visits=list(map(len,folds)),epochs=n_epochs,
                winners=winners,selectedMae=mae(np.stack(selected,axis=2)[te]),
                times=times[1:].tolist(),signals=SIGNALS,series=series,blind=blind,mae=mae(pred[te,:,:4]),
                baseline=mae(0),gpMae=round(float(np.nanmean(abs(gpt[a[te]]-y[te,:,0]))),3),
                exposureErrorSD=round(float(np.nanmean(abs((pred[te,:,4:]-y[te,:,4:])/sigma[4:]))),3))
