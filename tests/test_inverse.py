import hashlib
import json
from pathlib import Path
import sys
import unittest

import numpy as np
import torch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'src'))
from generate import infer,sample
from inverse import Generator, MODES, CAP
from observations import crop_maps
from ventricles import ASSETS,decoder


class TestInverse(unittest.TestCase):
    def test_inverse(self):
        torch.manual_seed(25)
        net = Generator().eval()
        for layer in net.flow:
            torch.nn.init.normal_(layer.predict[-1].weight,std=.04)
        x = torch.randn(30,MODES)
        z,_ = net.transform(x)
        torch.testing.assert_close(net.reverse(z),x,rtol=1e-5,atol=1e-5)
        torch.testing.assert_close((-z).square(),z.square())

    def test_public_generator(self):
        self.assertIsNone(crop_maps(np.zeros((4,56,56))))
        source = np.zeros((4,56,56),np.float32)
        source[0,11:47,15:44] = 1
        source[1:,11:47,15:44] = .15
        maps = np.stack([crop_maps(source)]*4)
        maps[3,3,7:13,:6] = .92
        noise = np.vstack([sample(k) for k in (42,42,43,42)])
        w = infer('inverse',maps=maps,noise=noise)['weights']
        self.assertEqual(w.shape,(4,20))
        self.assertTrue((np.abs(w)<=CAP).all())
        np.testing.assert_allclose(w[0],w[1],atol=1e-6)
        for i in (2,3):
            self.assertGreater(np.linalg.norm(w[i]-w[0]),.01)

    def test_optional_scallop_condition(self):
        base = np.zeros((3,20),np.float32)
        scores = np.array([[0.],[.2],[.8]],np.float32)
        result = infer('condition',base=base,score=scores)
        weights, radii = result['adjusted'],result['radius']
        np.testing.assert_allclose(weights[0],base[0],atol=1e-6)
        self.assertGreater(radii[2,1],radii[1,1])
        xyz,_,modes,labels = decoder()
        points = (xyz+modes@weights[2])[labels==2].astype('float64')
        actual = np.sqrt(np.square(points-points.mean(0)).sum(1).mean())
        self.assertAlmostEqual(actual,float(radii[2,1]),places=4)

    def test_mesh_contract(self):
        report = json.loads((ASSETS/'inverse.json').read_text())
        for path,key in [('ventricles.bin','shape_sha256'),('inverse.onnx','sha256')]:
            self.assertEqual(hashlib.sha256((ASSETS/path).read_bytes()).hexdigest(),report[key])
        xyz,f,m,labels = decoder()
        self.assertEqual(len(f),199902)
        self.assertLess(f.max(),len(xyz))
        self.assertTrue(np.isfinite(m).all())
        self.assertEqual(set(labels),{1,2,3,4,5})
        self.assertTrue(np.all(np.linalg.norm(m.reshape(-1,MODES),axis=0)>0))
        self.assertEqual(len(report['counts']['train']),6)
        self.assertEqual(sum(report['counts']['test'].values()),report['test']['n'])
        self.assertLess(report['test']['mesh_cycle_mae'],.001)


if __name__=='__main__':
    unittest.main()
