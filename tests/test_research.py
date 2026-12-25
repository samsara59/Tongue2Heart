"""No real subject records or synthetic training targets are written to the site."""
import unittest
from pathlib import Path
import tempfile
import sys
import pandas as pd

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'src'))
from research_data import DATA, FILES
from organ_learning import private_assay, ARMS, ASSAYS


class ResearchTests(unittest.TestCase):
    def test_controls(self):
        rows = []
        for group in range(6):
            for arm in ARMS:
                base=dict(group=group, A='ds', B='schisandra', C='white', structure='MYO',vertex=2309,
                          time=1,environment='unit_test',initial=group+1,arm=arm)
                rows.append(dict(**base,**{k:group+len(arm) for k in ASSAYS}))
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/'fixture.csv'
            def run(data):
                pd.DataFrame(data).to_csv(path,index=False)
                return private_assay(path,Path(tmp))
            result=run(rows)
            self.assertEqual(result['groups'],6)
            self.assertEqual(result['observed']['interaction']['bound'],0)
            self.assertEqual(result['observed']['B']['bound'],1)
            for bad in (rows[1:],rows+[rows[0]],[dict(r,vertex=0) for r in rows],
                        [dict(r,A='fu') for r in rows]):
                with self.assertRaises(ValueError):
                    run(bad)

    @unittest.skipUnless(all((DATA/f).is_file() for f in FILES),'public cache absent')
    def test_sources(self):
        from research_data import prepare, atlas, organs
        from response_model import episodes
        prepare()
        self.assertEqual(len(organs()),60)
        self.assertEqual(len(atlas()['states']),6)
        for name in ('combo','ecg'):
            y,a,folds,t,arms,channels,rows=episodes(name)
            self.assertEqual(len(arms),5)
            self.assertEqual(sum(map(len,folds)),len(y))
            self.assertEqual(len(t),y.shape[1])
            self.assertTrue(all(set(a[fold])==set(range(5)) for fold in folds))
