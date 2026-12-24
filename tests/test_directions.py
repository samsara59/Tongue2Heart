"""Exercise all 24 source cells against all four exported generators."""
import hashlib
import json
from pathlib import Path
import sys
import unittest

import numpy as np

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'src'))
from generate import infer, sample, condition
from spatial import (K, PERM, ORIENTATIONS, coordinates, chart, features, decode_fields,
                     shape_operators)
from wholeheart import ASSETS, decoder


class TestDirections(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        xyz,_,cls.modes,cls.labels = decoder()
        cls.gates,cls.u,cls.v = chart(xyz)

    def test_assets(self):
        report = json.loads((ASSETS/'directions.json').read_text())
        for key,name in [('sha256','directions.onnx'),('spatial_sha256','spatial.bin'),
                         ('reference_sha256','reference-p95.bin')]:
            self.assertEqual(hashlib.sha256((ASSETS/name).read_bytes()).hexdigest(),report[key])
        self.assertEqual(sum(report['test_photo_choices']),report['tongue_counts'][2])
        p95=np.fromfile(ASSETS/'reference-p95.bin',dtype='<f4')
        self.assertEqual(p95.shape,(len(self.u),))
        self.assertTrue((p95>0).all())
        self.assertEqual([r['id'] for r in report['models']],list(ORIENTATIONS))
        self.assertEqual(report['selected'],min(report['models'],key=lambda r:r['val'])['id'])
        self.assertTrue(all(r['marginal_l1']<.001 for r in report['models']))
        raw = (ASSETS/'spatial.bin').read_bytes()
        n = len(self.u)
        self.assertEqual(len(raw),20*n)
        ids = np.frombuffer(raw,dtype='u1',count=4*n).reshape(n,4)
        weights = np.frombuffer(raw,dtype='<f4',offset=4*n).reshape(n,4)
        restored = np.zeros_like(self.gates)
        np.put_along_axis(restored,ids,weights,axis=1)
        np.testing.assert_array_equal(restored,self.gates)

    def test_all_directions_locality(self):
        # The fixed chart is computed before masking, exactly as in the browser.
        maps = np.ones((K+1,4,28,28),dtype=np.float32)
        maps[:,1:] *= .3
        reference = maps.copy()
        cells = coordinates(reference[:1,0]>.5)[0]
        for i in range(K):
            maps[i+1,:,cells==i] = 0
        local = features(maps,reference)
        w = infer('directions',local=local,noise=sample(42).repeat(K+1,axis=0))['weights']
        self.assertEqual(w.shape,(K+1,4,K,32))
        self.assertTrue(np.isfinite(w).all())
        for i in range(K):
            row,col = divmod(i,6)
            for d in range(4):
                target = (3-row if d%2 else row)*6+(5-col if d>=2 else col)
                self.assertEqual(PERM[d,i],target)
                delta = w[i+1,d]-w[0,d]
                nonzero = np.flatnonzero(np.abs(delta).max(1)>1e-6)
                np.testing.assert_array_equal(nonzero,[target])
                response = (self.modes@delta[target])*self.gates[:,target,None]
                self.assertGreater(np.linalg.norm(response),.0001)
                half = (self.u>=.25)&(self.u<=.75)
                if col in (2,3):
                    self.assertFalse(response[~half].any())
                if col in (0,5):
                    self.assertFalse(response[half].any())
                if target%6 in (0,5):
                    self.assertFalse(response[self.u>=.5 if target%6==0 else self.u<.5].any())
                if target//6 in (0,3):
                    self.assertFalse(response[self.v>=.5 if target//6==0 else self.v<.5].any())

    def test_sample_and_scoring(self):
        x = features(condition(ASSETS/'example.jpg'))
        noise = np.vstack([sample(k) for k in (42,42,43)])
        outputs = infer('directions',local=x.repeat(3,axis=0),noise=noise)
        w = outputs['weights']
        self.assertTrue(np.isfinite(outputs['rmse']).all())
        self.assertEqual(outputs['rmse'].shape,(3,4))
        np.testing.assert_array_equal(sample(0),np.zeros((1,4)))
        np.testing.assert_allclose(w[0],w[1],atol=1e-6)
        fields = decode_fields(w[0],self.modes,self.gates)
        _,op,_ = shape_operators(self.modes,self.gates)
        # Check the fast training operator on the decoded vertex coordinates.
        avg = self.gates.T/self.gates.sum(0)[:,None]
        sd = np.linalg.norm(avg@self.modes[:,0,:],axis=1)
        projected = (fields[:,:,0]@avg.T)*np.where(np.arange(K)%6<3,-1,1)/sd
        np.testing.assert_allclose(projected,w[0].reshape(4,-1)@op.reshape(K,-1).T,atol=1e-5)
        for i in range(4):
            self.assertGreater(np.linalg.norm(w[0,i]-w[2,i]),.01)
            for k in range(11):
                self.assertTrue(np.any(fields[i,self.labels==k]))
            for j in range(i):
                self.assertGreater(np.linalg.norm(fields[i]-fields[j]),.01)


if __name__=='__main__':
    unittest.main()
