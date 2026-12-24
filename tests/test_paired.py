from pathlib import Path
import sys
import unittest
from tempfile import TemporaryDirectory

import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'src'))
from paired import fit,predict,check_splits


class TestPaired(unittest.TestCase):
    def test_known_relationship(self):
        rng=np.random.default_rng(42)
        x=rng.normal(size=(80,4))
        v=(x@rng.normal(size=(4,24))).reshape(80,8,3)
        faces=np.array([[0,1,2],[2,3,0]])
        state=fit(x[:60],v[:60],faces,4,1e-5)
        np.testing.assert_allclose(predict(state,x[60:]),v[60:],atol=1e-5)
        with self.assertRaises(ValueError):
            fit(x,v,faces+99)

    def test_leak_rejected(self):
        with TemporaryDirectory() as tmp:
            a=Path(tmp)/'a'
            a.write_bytes(b'placeholder')
            row=dict(subject_id='1',split='train',mesh=a,image=a)
            with self.assertRaisesRegex(ValueError,'subject'):
                check_splits([row,dict(row,split='test')])
            with self.assertRaisesRegex(ValueError,'Duplicate'):
                check_splits([row,dict(row,split='test',subject_id='2')])


if __name__=='__main__':
    unittest.main()
