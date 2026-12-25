"""Joint optimization with separate cohorts, plus the original single-task baselines."""
import argparse
from pathlib import Path
import json
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'src'))
import torch
from research_data import FILES, atlas, prepare
from organ_learning import distribution, private_assay, paired_exposure
from heart_replay import replay
from response_model import fit
from joint_world import train_world


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--fetch',action='store_true',help='download missing pinned public sources')
    parser.add_argument('--assay',type=Path,help='jointly fit a matched assay and the public domains, private output only')
    args=parser.parse_args()
    output=ROOT/'models/research'
    prepare(args.fetch)
    output.mkdir(parents=True,exist_ok=True)
    torch.set_num_threads(2)
    if args.assay:
        private=output/'private'
        private_assay(args.assay,private)
        study=train_world(private,args.assay)
        print('Local matched vertices',study['linkedSites'],'report',private/'world.json')
        return
    data=dict(version=4,world=train_world(output),heart=replay(),atlas=atlas(),tissue=distribution(output),paired=paired_exposure(),
              trials=[fit(name,output) for name in ['combo','ecg']],
              sources={k:v[1] for k,v in FILES.items()},assay=None)
    for t in data['trials']:
        print(t['study'],t['winners'],t['selectedMae'],t['blind']['hits'],t['blind']['count'])
    print('cardioEM',data['heart']['mae'],'Tissue',data['tissue']['mae'],data['tissue']['baseline'])
    text=json.dumps(data,ensure_ascii=False,allow_nan=False,separators=(',',':'))
    # Only precomputed aggregate outcomes and public numerical heart simulations.
    (ROOT/'web/herbs/results.js').write_text('export const results = '+text+';\n',encoding='utf-8')


if __name__=='__main__':
    main()
