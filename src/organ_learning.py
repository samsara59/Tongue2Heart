"""Fit tissue profiles and optional local, matched A/B/C assays. No prescription or dose output."""
import json
from pathlib import Path
import subprocess
import xml.etree.ElementTree as ET

import numpy as np
import pandas as pd
from sklearn.feature_extraction import DictVectorizer
from sklearn.linear_model import RidgeCV
from sklearn.model_selection import GroupKFold

from research_data import ROOT, DATA, organs

ORGANS = ['Heart','Liver','Spleen','Lung','Kidney']
METRICS = ['Tmax','Cmax','AUC','MRT']
ARMS = ['A','AB','AC','ABC']
FACTORIAL = ['none','A','B','C','AB','AC','BC','ABC']
ASSAYS = ['deficit','bound','released','target','outside','response']


def regress(x, y):
    # Numerical grid only. GCV estimates regularization separately for every output.
    return RidgeCV(alphas=np.logspace(-6,6,25),alpha_per_target=True).fit(x,y)


def distribution(directory):
    df = pd.DataFrame(organs(),columns=['compound','process','organ',*METRICS])
    wide = df.pivot(index=['compound','process'],columns='organ',values=METRICS)
    wide = wide.reindex(columns=pd.MultiIndex.from_product([METRICS,ORGANS]))
    design = pd.get_dummies(wide.index.to_frame(index=False)).to_numpy(float)
    y = wide.to_numpy()
    if not (np.isfinite(y).all() and (y>0).all()):
        raise ValueError('Unexpected tissue measurements')
    # Leave all organs of the same constituent/preparation out together.
    predicted = np.zeros_like(y)
    baseline = np.zeros_like(y)
    conditional = np.zeros_like(y)
    for i in range(len(y)):
        keep = np.arange(len(y))!=i
        model = regress(design[keep],np.log(y[keep]))
        predicted[i] = np.exp(model.predict(design[i:i+1]))[0]
        baseline[i] = np.mean(y[keep],axis=0)
        # Alternative question: if four organs were assayed, can we infer the fifth?
        # Hide every output of the target organ in the held-out preparation.
        for organ in range(len(ORGANS)):
            hidden = np.arange(y.shape[1]) % len(ORGANS)==organ
            inputs = np.c_[design,np.log(y[:,~hidden])]
            model = regress(inputs[keep],np.log(y[keep][:,hidden]))
            conditional[i,hidden] = np.exp(model.predict(inputs[i:i+1]))[0]
    model = regress(design,np.log(y))
    np.savez(directory/'tissue.npz',coef=model.coef_,intercept=model.intercept_,alpha=model.alpha_,
             columns=pd.get_dummies(wide.index.to_frame(index=False)).columns.to_numpy(str))
    def reshape(a):
        return a.reshape(-1,len(METRICS),len(ORGANS)).round(4).tolist()
    def mean_error(a):
        return np.abs(a-y).reshape(-1,len(METRICS),len(ORGANS)).mean((0,2)).round(4).tolist()
    return dict(groups=wide.index.tolist(),metrics=METRICS,organs=ORGANS,reported=reshape(y),
                forecast=reshape(predicted),mae=mean_error(predicted),baseline=mean_error(baseline),
                conditional=reshape(conditional),conditionalMae=mean_error(conditional))


def catalog():
    js = "import {herbs} from './web/herbs/catalog.js';console.log(JSON.stringify(herbs))"
    data = subprocess.check_output(['node','--input-type=module','-e',js],cwd=ROOT)
    return {row['id']:row for row in json.loads(data)}


def paired_exposure():
    """Compare group means of tissue:plasma ratios, with a whole time point left out."""
    table = ET.parse(DATA/'PMC3626250mirror.xml').find(".//table-wrap[@id='tab5']")
    names = ['Heart','Liver','Brain','Lung','Kidney','Plasma']
    times,rows = [],[]
    for tr in table.findall('.//tr')[3:]:
        cells = [''.join(x.itertext()).strip() for x in tr]
        if not cells or not any(cells):
            continue
        if len(cells)==8:
            times.append(float(cells.pop(0)))
        if not cells[0].startswith(names[len(rows)%6]):
            raise ValueError('Changed tissue order')
        rows.append([float(s.split('±')[0]) for s in cells[1:]])
    assert times==[.5,1.,3.]
    # time, organ incl plasma, study arm, analyte
    raw = np.array(rows).reshape(3,6,2,3)
    if not (raw>0).all():
        raise ValueError('Invalid tissue value')
    ratio = raw[:,:5]/raw[:,5:]
    contrast = np.log(ratio[:,:,1]/ratio[:,:,0])
    # Learn the typical log contrast for each organ-analyte pair from other times.
    predictions = np.stack([np.delete(contrast,i,axis=0).mean(0) for i in range(3)])
    return dict(times=times,organs=names,compounds=['NGR1','GRg1','GRe'],raw=raw.tolist(),
                fold=np.exp(contrast).round(5).tolist(),forecast=np.exp(predictions).round(5).tolist(),
                mae=round(float(np.mean(abs(predictions-contrast))),4),
                noChange=round(float(np.mean(abs(contrast))),4))


def assay_rows(path):
    """Validate the same experimental blocks for the local baseline and the joint model."""
    df = pd.read_csv(path,keep_default_na=False)
    keys = ['group','A','B','C','structure','vertex','time','environment','initial']
    if not set(keys+['arm',*ASSAYS]).issubset(df):
        raise ValueError('Missing assay columns')
    for key in ['group','structure','environment']:
        if df[key].astype(str).str.strip().eq('').any():
            raise ValueError('Empty key: '+key)
    expected=FACTORIAL if 'none' in set(df.arm) else ARMS
    if df.empty or not df.groupby(keys,dropna=False).arm.apply(lambda x:sorted(x)==sorted(expected)).all():
        raise ValueError('Require matched A, AB, AC, ABC or the full eight-condition design')
    if any(len(set(r))!=3 for r in df[['A','B','C']].itertuples(index=False,name=None)):
        raise ValueError('Separate the three material identities')
    subjects = df.group.nunique()
    if subjects<4:
        raise ValueError('Need independent groups for holdout')
    raw = (ROOT/'web/assets/whole-heart.bin').read_bytes()
    n, = np.frombuffer(raw,dtype='<u4',count=1)
    vertices = np.frombuffer(raw,offset=16,count=3*int(n),dtype='<f4').reshape(-1,3)
    labels = np.frombuffer(raw[-int(n):],dtype='u1')
    names = json.loads(subprocess.check_output(['node','--input-type=module','-e',
        "import {parts} from './web/anatomy.js';console.log(JSON.stringify(parts))"],cwd=ROOT))
    materials = catalog()
    rows = []
    for row in df.itertuples():
        v = int(row.vertex)
        if v!=row.vertex or not 0<=v<n or names[labels[v]]!=row.structure:
            raise ValueError('Check vertex and anatomical label')
        features = dict(arm=row.arm,structure=row.structure,environment=str(row.environment),
                        initial=float(row.initial),time=float(row.time))
        for axis,value in zip('xyz',vertices[v]):
            features[axis]=float(value)
        for role in (row.arm if row.arm!='none' else ''):
            h = materials[getattr(row,role)]
            if h.get('risk'):
                raise ValueError('Toxicity-only record excluded')
            for field in ['id','family','part','process','nature','odor','taste','tox','meridian','form','trend','guide','astringency']:
                features[role+'.'+field] = h.get(field,'?')
            features[role+'.site'] = h['id']+'@'+row.structure
        rows.append(features)
    for col in ['initial','time',*ASSAYS]:
        if not np.isfinite(df[col].astype(float)).all():
            raise ValueError('Non-finite measurement')
    return df,rows


def private_assay(path,directory):
    """Rows represent independently measured conditions. Do not infer missing arms.
    The result is local; neither subject identifiers nor model outputs enter web/."""
    df,rows=assay_rows(path)
    subjects=df.group.nunique()
    keys = ['group','A','B','C','structure','vertex','time','environment','initial']
    y = df[ASSAYS].to_numpy(float)
    pred,base = np.empty_like(y),np.empty_like(y)
    def fit(ix):
        vec = DictVectorizer(sparse=False)
        x = vec.fit_transform([rows[i] for i in ix])
        return vec,regress(x,y[ix])
    for tr,te in GroupKFold(min(5,subjects)).split(rows,groups=df.group):
        vec,model=fit(tr)
        pred[te]=model.predict(vec.transform([rows[i] for i in te]))
        base[te]=y[tr].mean(axis=0)
    directory.mkdir(parents=True,exist_ok=True)
    vec,model=fit(range(len(rows)))
    np.savez(directory/'assay.npz',coef=model.coef_,intercept=model.intercept_,alpha=model.alpha_,
             columns=np.array(vec.feature_names_))
    def report(v):
        return dict(zip(ASSAYS,np.mean(np.abs(y-v),axis=0).tolist()))
    # Hold-out differences, estimated within each block. No treatment ranking.
    def contrasts(values):
        table = df[keys+['arm']].copy()
        table[ASSAYS]=values
        groups=table.pivot(index=keys,columns='arm',values=ASSAYS)
        a,ab,ac,abc=[groups.xs(k,axis=1,level='arm') for k in ARMS]
        return {k:v.mean().to_dict() for k,v in
                {'B':ab-a,'C':ac-a,'interaction':abc-ab-ac+a}.items()}
    result = dict(groups=subjects,mae=report(pred),baseline=report(base),kind='local_assay_only',
                  observed=contrasts(y),predicted=contrasts(pred))
    (directory/'evaluation.json').write_text(json.dumps(result,indent=2))
    return result
