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
from wholeheart import ASSETS,decoder,NAMES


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
        w = infer('whole-flow',maps=maps,noise=noise)['weights']
        self.assertEqual(w.shape,(4,32))
        self.assertTrue((np.abs(w)<=CAP).all())
        np.testing.assert_allclose(w[0],w[1],atol=1e-6)
        for i in (2,3):
            self.assertGreater(np.linalg.norm(w[i]-w[0]),.01)

    def test_whole_heart(self):
        report=json.loads((ASSETS/'whole-heart.json').read_text())
        self.assertEqual((report['train'],report['external']),(383,58))
        self.assertEqual(set(report['structures']),set(NAMES))
        self.assertLess(report['overall']['projection_mm'],report['overall']['mean_only_mm'])
        xyz,faces,modes,labels=decoder()
        self.assertEqual(len(xyz),11571)
        for i,name in enumerate(NAMES):
            self.assertGreater(np.linalg.norm(modes[labels==i]),0,name)
            self.assertTrue(np.all(labels[faces[labels[faces[:,0]]==i]]==i))
        self.assertEqual(sum(p['vertices'] for p in report['structures'].values()),len(xyz))

    def test_mesh_contract(self):
        report = json.loads((ASSETS/'inverse.json').read_text())
        for path,key in [('whole-heart.bin','shape_sha256'),('whole-flow.onnx','sha256')]:
            self.assertEqual(hashlib.sha256((ASSETS/path).read_bytes()).hexdigest(),report[key])
        xyz,f,m,labels = decoder()
        self.assertEqual(len(f),23080)
        self.assertLess(f.max(),len(xyz))
        self.assertTrue(np.isfinite(m).all())
        self.assertEqual(set(labels),set(range(11)))
        self.assertTrue(np.all(np.linalg.norm(m.reshape(-1,MODES),axis=0)>0))
        self.assertEqual(len(report['counts']['train']),6)
        self.assertEqual(sum(report['counts']['test'].values()),report['test']['n'])
        self.assertLess(report['test']['mesh_cycle_mae'],.001)


if __name__=='__main__':
    unittest.main()
