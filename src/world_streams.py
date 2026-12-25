"""Keep incompatible cohorts apart while exposing common time, material and organ axes."""
from dataclasses import dataclass
from functools import lru_cache
import json
import subprocess

import numpy as np
import torch

from heart_replay import ORDER, specialist
from organ_learning import assay_rows, catalog, paired_exposure, ORGANS, METRICS
from research_data import ROOT, atlas, cardiac, compound_targets, organs
from response_model import episodes, SEED, gp_fit

NODES = ['Blood','Heart','Liver','Lung','Kidney','Spleen','Brain',*ORDER,'Site']
DOMAINS = ['human','numeric','rabbit','rat','assay']
WIDTH = 64
FEATURES = ('id','part','family','process','nature','odor','taste','tox','meridian','form','trend','guide','astringency')


@lru_cache(maxsize=1)
def anatomy():
    buf = (ROOT/'web/assets/whole-heart.bin').read_bytes()
    n = int(np.frombuffer(buf,dtype='<u4',count=1)[0])
    v = np.frombuffer(buf,dtype='<f4',offset=16,count=n*3).reshape(-1,3)
    labels = np.frombuffer(buf[-n:],dtype='u1')
    parts = json.loads(subprocess.check_output(['node','--input-type=module','-e',
        "import {parts} from './web/anatomy.js';console.log(JSON.stringify(parts))"],cwd=ROOT))
    return (v-v.mean(0))/v.std(0), labels, parts


def node_features(nodes,reference):
    xyz,labels,parts = anatomy()
    rows = np.zeros((len(nodes),len(NODES)+3+len(parts)+5))
    for i,name in enumerate(nodes):
        rows[i,NODES.index(name)]=1
        if name in ORDER:
            col=parts.index(name)
            rows[i,len(NODES):len(NODES)+3]=xyz[labels==col].mean(0)
            rows[i,len(NODES)+3+col]=1
            # Only use the broad cell class, never assign a measured cell to a vertex.
            cell='Atrial Cardiomyocyte' if name in ['LA','RA'] else 'Ventricular Cardiomyocyte'
            rows[i,-5:]=[p[reference['states'].index(cell)] for p in reference['profiles'].values()]
    return rows


def clock(times):
    t=np.array(times,dtype=float)
    return np.c_[t,np.diff(t,prepend=0)]


@dataclass
class View:
    name: str
    domain: str
    nodes: list
    initial: np.ndarray
    drugs: list
    t: np.ndarray
    values: np.ndarray
    folds: list
    info: dict
    site: object=None
    prior: object=None

    def build(self,vocab,reference):
        y=self.values
        n,steps,num_nodes,channels=y.shape
        train,val,test=self.folds
        assert len(np.unique(np.concatenate(self.folds)))==n and sum(map(len,self.folds))==n
        assert len(self.drugs)==n and len(self.nodes)==num_nodes and len(self.t)==steps
        # Do not infer distributions from validation people, simulated cases or held-out treatments.
        stats=y[train]
        if not np.isfinite(stats).any(axis=(0,1,2)).all():
            raise ValueError('No training observation for an output in '+self.name)
        self.mu=np.nanmean(stats,axis=(0,1,2))
        self.sd=np.nanstd(stats,axis=(0,1,2))
        self.sd[self.sd==0]=1
        z=(y-self.mu)/self.sd
        # A temporal view contains unique subjects or condition blocks; no cross-view row join.
        self.base_mu=self.initial[train].mean(0)
        self.base_sd=self.initial[train].std(0)
        self.base_sd[self.base_sd==0]=1
        base=np.zeros((n,WIDTH))
        dim=self.initial.shape[1]
        base[:,:dim]=(self.initial-self.base_mu)/self.base_sd
        base[:,WIDTH-len(DOMAINS)+DOMAINS.index(self.domain)]=1
        self.time_scale=np.maximum(abs(self.t).max(0),1)
        locations=np.broadcast_to(node_features(self.nodes,reference),(n,num_nodes,len(NODES)+3+len(anatomy()[2])+5)).copy()
        if self.site is not None:
            xyz,labels,parts=anatomy()
            idx=self.nodes.index('Site')
            locations[:,idx,len(NODES):len(NODES)+3]=xyz[self.site]
            locations[np.arange(n),idx,len(NODES)+3+labels[self.site]]=1
        items=np.zeros((n,3,len(vocab)))
        for i,regimen in enumerate(self.drugs):
            for slot,features in enumerate(regimen):
                for tag in features:
                    if tag in vocab:
                        items[i,slot,vocab[tag]]=1
        # A zero correction baseline in standardized units if a specialist does not exist.
        prior=np.zeros_like(y) if self.prior is None else np.nan_to_num((self.prior-self.mu)/self.sd)
        self.inputs=tuple(torch.as_tensor(v,dtype=torch.float32) for v in (base,locations,items,self.t/self.time_scale,prior))
        self.target=torch.as_tensor(z,dtype=torch.float32)

    def batch(self,idx):
        b,l,d,t,p=self.inputs
        return (b[idx],l[idx],d[idx],t,p[idx]),self.target[idx]


def clinical(study,db):
    raw,a,folds,t,arms,cols,_=episodes(study)
    names={'Mexiletine':'MEXILETINE HYDROCHLORIDE','Verapamil HCL':'VERAPAMIL HYDROCHLORIDE',
           'Quinidine Sulph':'QUINIDINE SULFATE'}
    def drug(x):
        key=names.get(x,x.upper())
        return ['compound='+key]+['target='+g for g in sorted(db.get(key,[]))]
    items=[[drug(x) for x in arms[i].split(' + ') if x!='Placebo'] for i in a]
    # The first four outputs are relative ECG intervals at Heart; exposure channels at Blood.
    obs=np.full((len(a),len(t)-1,2,4+len(cols)),np.nan)
    obs[:,:,0,:4]=raw[:,1:,:4]-raw[:,:1,:4]
    obs[:,:,1,4:]=raw[:,1:,4:]
    prior=np.full_like(obs,np.nan)
    prior[:,:,0,0]=gp_fit(a,t[1:],obs[:,:,0],folds[0])[a]
    return View(study,'human',['Heart','Blood'],raw[:,0,:4],items,clock(t[1:]),obs,folds,
                dict(a=a,arms=arms,cols=cols),prior=prior)


def chambers():
    t,x,y=cardiac()
    ids=np.array([262,365,230,10,33])
    rest=np.random.default_rng(SEED).permutation(np.setdiff1d(np.arange(len(y)),ids))
    # Uniform sample of the last beat including both ends. Start state precedes all targets.
    indexes=np.linspace(len(t)-855,len(t)-1,25).round().astype(int)
    init=np.c_[x[:,indexes[0],2:],y[:,indexes[0]]]
    obs=y[:,indexes[1:]].reshape(len(y),-1,2,4).transpose(0,1,3,2).copy()
    phase=(t[indexes[1:]]-t[indexes[0]])/1000.
    predicted=specialist(t,x,y,np.arange(len(y)))
    prior=predicted[:,indexes[1:]-indexes[0]].reshape(len(y),-1,2,4).transpose(0,1,3,2).copy()
    return View('heart','numeric',ORDER,init,[[] for _ in y],clock(phase),obs,
                [rest[:-40],rest[-40:],ids],dict(ms=(phase*1000).round().astype(int)),prior=prior)


def tissue():
    source=organs()
    groups=list(dict.fromkeys((r[0],r[1]) for r in source))
    lookup={(c,p,n):v for c,p,n,*v in source}
    y=np.array([[lookup[c,p,name] for name in ORGANS] for c,p in groups])
    tags=[[['family=Corydalis','compound='+c,'process='+p]] for c,p in groups]
    # One aggregate observation, not an invented time series.
    return View('tissue','rat',ORGANS,np.zeros((len(y),1)),tags,clock([0]),np.log(y[:,None]),
                [np.array([0,2,3,4,5,7,9,10]),np.array([1,8]),np.array([6,11])],
                dict(groups=groups,metrics=METRICS))


def rabbit():
    ref=paired_exposure()
    values=np.array(ref['raw']).transpose(2,3,0,1).reshape(6,3,6,1)
    sets=[]
    for paired in [False,True]:
        for c in ref['compounds']:
            items=[['family=PanaxNotoginseng','compound='+c]]
            if paired:
                items.append(['compound=Borneol'])
            sets.append(items)
    return View('rabbit','rabbit',ref['organs'][:-1]+['Blood'],np.zeros((6,1)),sets,
                clock(ref['times']),np.log(values),[np.arange(4),np.array([4]),np.array([5])],ref)


def experimental(path):
    df,_=assay_rows(path)
    if (df.time<0).any():
        raise ValueError('Negative experimental time')
    herbs=catalog()
    keys=['group','A','B','C','structure','vertex','environment','arm']
    groups=[];items=[];sites=[];obs=[];initial=[];meta=[]
    times=np.sort(df.time.unique())
    for key,frame in df.groupby(keys,sort=True):
        person,a,b,c,part,v,env,arm=key
        if frame.time.duplicated().any() or len(frame)!=len(times):
            raise ValueError('Each intervention and vertex must have the same time grid')
        if frame.initial.nunique()!=1:
            raise ValueError('An initial value cannot be a future observation')
        groups.append(person)
        sites.append(int(v))
        initial.append([float(frame.initial.iloc[0])])
        # Roles enter through the actual subset only. No learned direction or response is prescribed.
        ingredients=[]
        for letter,ident in zip('ABC',[a,b,c]):
            if letter in arm:
                h=herbs[ident]
                ingredients.append([f+'='+str(h[f]) for f in FEATURES if f in h])
        items.append(ingredients)
        rows=frame.sort_values('time')[['bound','released','outside','response','target','deficit']]
        obs.append(rows.to_numpy(float).reshape(len(times),3,2))
        meta.append((person,a,b,c,part,int(v),env,arm))
    people=np.random.default_rng(SEED).permutation(np.unique(groups))
    size=max(1,len(people)//5)
    folds=[np.flatnonzero(np.isin(groups,subset)) for subset in np.split(people,[-2*size,-size])]
    # Categorical environment fit on training groups only.
    levels=sorted(set(str(meta[i][6]) for i in folds[0]))
    if len(levels)>WIDTH-len(DOMAINS)-1:
        raise ValueError('Too many environment strata')
    x=np.c_[initial,[[float(str(r[6])==e) for e in levels] for r in meta]]
    return View('assay','assay',['Blood','Heart','Site'],x,items,clock(times),np.array(obs),folds,
                dict(keys=meta,environment=levels),np.array(sites))


def views(path=None):
    db=compound_targets()
    all_views=[clinical('combo',db),clinical('ecg',db),chambers(),tissue(),rabbit()]
    if path:
        all_views.append(experimental(path))
    vocab=sorted({tag for v in all_views for i in v.folds[0] for item in v.drugs[i] for tag in item})
    reference=atlas()
    for v in all_views:
        v.build({s:i for i,s in enumerate(vocab)},reference)
    return all_views,vocab
