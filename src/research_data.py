"""Read pinned scientific data files. Never run downloaded programs or unpickle globals."""
from pathlib import Path
import hashlib
import io
import json
import pickle
import pickletools
import re
import zipfile
import xml.etree.ElementTree as ET
from urllib.request import urlopen

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'data/research'
FILES = {
  "PMC3626250mirror.xml": [
    "https://pmc-oa-opendata.s3.amazonaws.com/PMC3626250.1/PMC3626250.1.xml",
    "b98dfbf9b551f6913d7fdb6f8686bc0d9ef1b8ec5f3b014dfc886f7afd18b1c2"
  ],
  "cardioEM-4CH/LICENSE": [
    "https://raw.githubusercontent.com/MatteoSalvador/cardioEM-4CH/ba20ac9cff1fa0a7ab3f6911b68631b8deba57aa/LICENSE",
    "df12b7964453f7ad1b3681fd3398d07890172e5381f2b4651c90f1bb62c77e6d"
  ],
  "cardioEM-4CH/train.py": [
    "https://raw.githubusercontent.com/MatteoSalvador/cardioEM-4CH/ba20ac9cff1fa0a7ab3f6911b68631b8deba57aa/train.py",
    "c781c2270f4ff7ec94aed77b16e4a0a29e73b11ee15f10ad4cf8ceeebdbe570a"
  ],
  "cardioEM-4CH/utilities.py": [
    "https://raw.githubusercontent.com/MatteoSalvador/cardioEM-4CH/ba20ac9cff1fa0a7ab3f6911b68631b8deba57aa/utilities.py",
    "77ef18f9cc4bf40554e5bd6cd1c2e5f571d0aadaaa1c0a88dcf1fcd85bd860cd"
  ],
  "cardioEM-4CH/ANNs/rhs_13neur_3lay_8states_0.023L2reg_0.0285dtbase_paper/model.h5": [
    "https://raw.githubusercontent.com/MatteoSalvador/cardioEM-4CH/ba20ac9cff1fa0a7ab3f6911b68631b8deba57aa/ANNs/rhs_13neur_3lay_8states_0.023L2reg_0.0285dtbase_paper/model.h5",
    "4b8c431eade50874358b6830731da4a76335229833db5cc31021e0c156a9e8c9"
  ],
  "cardioEM-4CH/data/dataset.zip": [
    "https://raw.githubusercontent.com/MatteoSalvador/cardioEM-4CH/ba20ac9cff1fa0a7ab3f6911b68631b8deba57aa/data/dataset.zip",
    "37fbcd3456ce11617170b0d9440d0408b08db3ab146d3b637bc00825a153894e"
  ],
  "cardioEM-4CH/GSA/SA_salib_2_execution.py": [
    "https://raw.githubusercontent.com/MatteoSalvador/cardioEM-4CH/ba20ac9cff1fa0a7ab3f6911b68631b8deba57aa/GSA/SA_salib_2_execution.py",
    "d60bb83918cfaec10c550a98bbb2e44e8294216e44058c7ff4aaf2b5e31ed11d"
  ],
  "cardioEM-4CH/params/estimation_Tall.json": [
    "https://raw.githubusercontent.com/MatteoSalvador/cardioEM-4CH/ba20ac9cff1fa0a7ab3f6911b68631b8deba57aa/params/estimation_Tall.json",
    "db1ef83a1da6be267361d6f18295de2ffde944b09519f824478d7b03d22d827e"
  ],
  "cardioEM-4CH/PE/PE.py": [
    "https://raw.githubusercontent.com/MatteoSalvador/cardioEM-4CH/ba20ac9cff1fa0a7ab3f6911b68631b8deba57aa/PE/PE.py",
    "e94a39d7626cd9de6837dc4ab8f0261bbd8e62a95352bca119b807f267246011"
  ],
  "EPfitting_GPE/GPE_GSA/GPE_GSA_plot.py": [
    "https://raw.githubusercontent.com/cdttk/EPfitting_GPE/c28329e96d0d7b8c1464fb6febd2e811bff3a87b/GPE_GSA/GPE_GSA_plot.py",
    "0be18d2a27e0717bd24ff4bd53081e78e63996542ff54baec28449f416490bb1"
  ],
  "EPfitting_GPE/GPE_GSA/training_data_forQTc.csv": [
    "https://raw.githubusercontent.com/cdttk/EPfitting_GPE/c28329e96d0d7b8c1464fb6febd2e811bff3a87b/GPE_GSA/training_data_forQTc.csv",
    "8cd341a39584e62dee3d5a71a1d97aa1823f466a4e032fdde518a0e9180b3cd1"
  ],
  "HCA_Heart_ver2/RNA/3_CCS_characterisation/CCS_IC-GPCR_DEGs-ExpGenes.ipynb": [
    "https://raw.githubusercontent.com/Teichlab/HCA_Heart_ver2/d645b4fb7780df58e0261d7365c07e28c29fd94d/RNA/3_CCS_characterisation/CCS_IC-GPCR_DEGs-ExpGenes.ipynb",
    "34f9f1c0719fc90f265813036f84e8a51e358b1d727559b3420351e71e8f2409"
  ],
  "drug2cell/LICENSE": [
    "https://raw.githubusercontent.com/Teichlab/drug2cell/a786c632fc521b94f597e452e2f09c45fd451640/LICENSE",
    "388549a2b812f88d065607e060a43244df38ad9778d7ca6f01627c787a2cdc71"
  ],
  "drug2cell/drug2cell/drug-target_dicts.pkl": [
    "https://raw.githubusercontent.com/Teichlab/drug2cell/a786c632fc521b94f597e452e2f09c45fd451640/drug2cell/drug-target_dicts.pkl",
    "4a53e3e1dec08b339fafd5b055f2b51f8e4b201d153efa94153f97cc47bc9158"
  ],
  "drug2cell/drug2cell/__init__.py": [
    "https://raw.githubusercontent.com/Teichlab/drug2cell/a786c632fc521b94f597e452e2f09c45fd451640/drug2cell/__init__.py",
    "5e122dec166cd3b81fa33fe7c5691208747857f4c3953d272de28cfcbce852a5"
  ],
  "dwbm/common/lib/oneTimeStepConstraints.m": [
    "https://raw.githubusercontent.com/ThieleLab/dwbm/96e90a10f0a421515d15cbd347ecc1c2951f20a3/common/lib/oneTimeStepConstraints.m",
    "7141984fb403465788e5c8b83771eafcc627a538a48eba99287c31a8d24f38f6"
  ],
  "dwbm/common/lib/vecBuilder.m": [
    "https://raw.githubusercontent.com/ThieleLab/dwbm/96e90a10f0a421515d15cbd347ecc1c2951f20a3/common/lib/vecBuilder.m",
    "bdd352d737d02fae8f931090cd47ecff916745c144c513e45c97ad1fee721065"
  ],
  "dreamerv3/dreamerv3/agent.py": [
    "https://raw.githubusercontent.com/danijar/dreamerv3/e01491fad6434b2245a3b8ca201dd7faedcc458c/dreamerv3/agent.py",
    "adce8e4274bc098c218bf9a20fd3327545f0ad7d850b5fe328597382e91b5269"
  ],
  "dreamerv3/dreamerv3/rssm.py": [
    "https://raw.githubusercontent.com/danijar/dreamerv3/e01491fad6434b2245a3b8ca201dd7faedcc458c/dreamerv3/rssm.py",
    "d6d50166914e94fb8bd17a5d5dbda9d42cdd37b85819bb1e9fff3a64d4ad2eb6"
  ],
  "ecg.csv": [
    "https://physionet.org/files/ecgrdvq/1.0.0/SCR-002.Clinical.Data.csv",
    "821e378357a19b96094854f2cbd3be626fdc30960537f2879d332c62f6b7554c"
  ],
  "combo.csv": [
    "https://physionet.org/files/ecgdmmld/1.0.0/SCR-003.Clinical.Data.csv",
    "9451c8f5fa80d49732db26e0808ab5691c133af7b261170c804accf91c2701bf"
  ],
  "herb.xml": [
    "https://www.ebi.ac.uk/europepmc/webservices/rest/PMC6268586/fullTextXML",
    "97e18d37720a0299415c10541bc1dc6d3cb72e80660b2d2daf602ce75aa31864"
  ]
}

def verified(path, digest):
    return path.exists() and hashlib.sha256(path.read_bytes()).hexdigest() == digest


def prepare(fetch=False):
    for name, (url, digest) in FILES.items():
        target = DATA / name
        if not target.exists() and fetch:
            with urlopen(url, timeout=150) as r:
                raw = r.read()
            if hashlib.sha256(raw).hexdigest() != digest:
                raise ValueError('Upstream content changed, audit before use: ' + name)
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(raw)
        if not verified(target, digest):
            raise ValueError('Missing or modified input: ' + name + ' (use --fetch for missing inputs)')


def cardiac():
    """Extract three contiguous numeric buffers as data only, no pickle execution."""
    with zipfile.ZipFile(DATA / 'cardioEM-4CH/data/dataset.zip') as z:
        buf = z.read('simulations.pkl')
    arrays = [arg for op, arg, _ in pickletools.genops(buf) if op.name == 'BYTEARRAY8']
    del buf
    if len(arrays) != 3:
        raise ValueError('Unexpected dataset layout')
    times = np.frombuffer(arrays[0], '<f4')
    x = np.frombuffer(arrays[1], '<f8').reshape(405, 3417, 45)
    y = np.frombuffer(arrays[2], '<f8').reshape(405, 3417, 8)
    if not np.array_equal(times, np.arange(3417)):
        raise ValueError('Unexpected time grid')
    return times, x, y


class Plain(pickle.Unpickler):
    def find_class(self, module, name):
        raise ValueError('Non-data value in target dictionary')


def atlas():
    # Cell-state expression proportions printed by the authors (execution 96).
    file = next(DATA.glob('HCA_Heart_ver2/**/*.ipynb'))
    cells = json.loads(file.read_text(encoding='utf-8'))['cells']
    cell, = [c for c in cells if ''.join(c['source']).startswith("exp_prop.loc[['ADRB1'")]
    html = ''.join(cell['outputs'][0]['data']['text/html'])
    table = ET.fromstring(html[html.index('<table'):html.index('</table>')+8])
    states = [x.text for x in table.findall('.//thead/tr/th')][1:]
    profiles = {row.find('th').text: [float(x.text) for x in row.findall('td')]
                for row in table.findall('.//tbody/tr')}
    assert len(states) == 6 and len(profiles) == 5
    targets = compound_targets()
    selected = ['DOFETILIDE','LIDOCAINE','MEXILETINE HYDROCHLORIDE','DILTIAZEM',
                'MOXIFLOXACIN','QUINIDINE','RANOLAZINE','VERAPAMIL','ATENOLOL','TIMOLOL']
    audit = {}
    for compound in selected:
        genes = targets.get(compound, set())
        overlap = sorted(genes.intersection(profiles))
        audit[compound] = {'count':len(genes), 'overlap':overlap,
                            'mean':np.mean([profiles[g] for g in overlap], axis=0).tolist() if overlap else None}
    return {'states':states, 'profiles':profiles, 'compounds':audit}


def compound_targets():
    db = Plain(io.BytesIO((DATA/'drug2cell/drug2cell/drug-target_dicts.pkl').read_bytes())).load()
    targets = {}
    for group in db.values():
        for key, genes in group.items():
            targets.setdefault(key.split('|')[-1],set()).update(genes)
    return targets


def organs():
    # Restrict the published animal tissue panel to shared dWBM organ names.
    txt = (DATA/'dwbm/common/lib/oneTimeStepConstraints.m').read_text()
    names = set(re.findall(r"organ\s*=\s*'(\w+)'",txt))
    tables = ET.parse(DATA/'herb.xml').findall('.//table-wrap')[1:]
    data = []
    for compound, tab in zip(['THP','DHC','Protopine'],tables):
        for i, row in enumerate(tab.findall('.//tr')[1:]):
            fields = [''.join(x.itertext()).strip() for x in row]
            if i % 5 == 0:
                organ = fields[0]
            elif organ in names:
                values = [float(s.split('±')[0].strip()) for s in fields[1:]]
                data.append((compound,fields[0],organ,*values))
    assert len(data)==60 and len(set(r[2] for r in data))==5
    return data
