"""Fixtures test wiring, not efficacy. No synthetic output leaves the temporary folder."""
from pathlib import Path
from tempfile import TemporaryDirectory
import sys
import unittest

import numpy as np
import pandas as pd
import torch

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'src'))
from research_data import DATA, FILES, atlas
from joint_world import BodyWorld, factorial_contrasts, audit_gradient, optimize, evaluate, load_world, train_world
from world_streams import experimental, anatomy
from organ_learning import ASSAYS, FACTORIAL, private_assay


class JointTests(unittest.TestCase):
    def test_contrast(self):
        arms={arm:i for i,arm in enumerate(FACTORIAL)}
        data=np.array([sum(x in key for x in 'ABC')+2*(key=='ABC') for key in FACTORIAL])
        labels,values=factorial_contrasts(arms,data)
        self.assertEqual(len(labels),7)
        self.assertEqual(values[-1],2)
        self.assertEqual(values[-2],1.5)
        self.assertEqual(values[:3],[1,1,2])

    def test_information_path(self):
        torch.manual_seed(8)
        model=BodyWorld(6,{'study':2},31)
        baseline=torch.randn(1,64)
        location=torch.randn(1,3,31,requires_grad=True)
        materials=torch.randn(1,3,6,requires_grad=True)
        clock=torch.tensor([[.1,.1],[.5,.4],[1.,.5]])
        def run(d,cut=False):
            return model('study',baseline,location,d,clock,cut=cut)
        y=run(materials)
        # A permutation must not determine which ingredient appears effective.
        torch.testing.assert_close(y,run(materials[:,[1,2,0]]))
        self.assertFalse(torch.allclose(y,run(torch.zeros_like(materials))))
        torch.testing.assert_close(y[:,0],run(materials,True)[:,0])
        self.assertFalse(torch.allclose(y[:,1:],run(materials,True)[:,1:]))
        pos,mix=torch.autograd.grad(y[0,-1,2,0],(location,materials))
        self.assertTrue((pos.norm(dim=2)>0).all())
        self.assertTrue((mix.norm(dim=2)>0).all())
        prior=torch.zeros_like(y)
        prior[:,0,0]=1
        corrected=model('study',baseline,location,materials,clock,prior)
        self.assertFalse(torch.allclose(corrected[:,-1,2],y[:,-1,2]))

    @unittest.skipUnless(all((DATA/f).is_file() for f in FILES),'public cache absent')
    def test_eight_conditions(self):
        torch.manual_seed(7)
        xyz,labels,parts=anatomy()
        ids=np.flatnonzero(labels==parts.index('MYO'))[[0,-1]]
        rows=[]
        for g in range(6):
            for v in ids:
                for t in [1,2,3]:
                    for arm in FACTORIAL:
                        row=dict(group=g,A='ds',B='white',C='roots',structure='MYO',vertex=v,
                                 time=t,environment='fixture',initial=1,arm=arm)
                        row.update({k:g+t+xyz[v,0]+int('B' in arm) for k in ASSAYS})
                        rows.append(row)
        with TemporaryDirectory() as tmp:
            p=Path(tmp)/'mock.csv'
            pd.DataFrame(rows).to_csv(p,index=False)
            private_assay(p,Path(tmp))
            v=experimental(p)
            vocab=sorted({tag for d in v.drugs for item in d for tag in item})
            v.build({s:i for i,s in enumerate(vocab)},atlas())
            split=[set(v.info['keys'][i][0] for i in fold) for fold in v.folds]
            self.assertEqual(sum(map(len,split)),6)
            self.assertEqual(len(set.union(*split)),6)
            m=BodyWorld(len(vocab),{'assay':2},v.inputs[1].size(-1))
            optimize([v],m,3)
            out=evaluate(m,v)
            self.assertEqual(len(out['axes']),7)
            self.assertEqual({r['vertex'] for r in out['controls']},set(ids))
            self.assertTrue(all(x>0 for x in audit_gradient(v,m)))
            for record in out['controls']:
                self.assertEqual(len(record['forecast']),7)
                self.assertEqual(record['observed'][0][0][0][0],1)
            # Run the complete private branch with all other cohorts and check its saved weights.
            public=ROOT/'web/herbs/results.js'
            before=public.read_bytes()
            study=train_world(Path(tmp)/'private',p,limit=2)
            self.assertEqual(public.read_bytes(),before)
            self.assertEqual(study['linkedSites'],2)
            network,saved=load_world(Path(tmp)/'private')
            self.assertEqual(len(network.readout),6)
            v.build({s:i for i,s in enumerate(saved['vocabulary'])},atlas())
            replay=evaluate(network,v)
            self.assertEqual(replay['controls'],study['streams']['assay']['controls'])
            pd.DataFrame(rows[1:]).to_csv(p,index=False)
            with self.assertRaises(ValueError):
                experimental(p)
