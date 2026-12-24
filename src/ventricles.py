"""Schuler & Loewe (2021), Zenodo 4506463, CC BY 4.0. Read only this VTP layout."""
import base64
import hashlib
from pathlib import Path
import xml.etree.ElementTree as ET
import zlib

import numpy as np
from scipy.io import loadmat

DATA = Path('data/heart')
ASSETS = Path('web/assets')
MODES = 20


def surface():
    root = ET.parse(DATA/'heart_sur.vtp').getroot()
    encoded = root.find('AppendedData').text.strip()[1:]
    def read(path, dtype):
        offset = int(root.find('.//'+path).get('offset'))
        n = int(np.frombuffer(base64.b64decode(encoded[offset:offset+16]),'<u4')[0])
        header = 4*((4*(n+3)+2)//3)
        sizes = np.frombuffer(base64.b64decode(encoded[offset:offset+header]),'<u4')[3:]
        start = offset+header
        data = base64.b64decode(encoded[start:start+4*((int(sizes.sum())+2)//3)])
        assert len(data) == sizes.sum()
        chunks = []
        i = 0
        for size in sizes.tolist():
            chunks.append(zlib.decompress(data[i:i+size]))
            i += size
        return np.frombuffer(b''.join(chunks),dtype)
    xyz = read('Points/DataArray','<f4').reshape(-1,3)
    labels = read('PointData/DataArray','u1')
    faces = read('Polys/DataArray','<i8').reshape(-1,3).astype('<u4')
    assert xyz.shape==(99953,3) and faces.shape==(199902,3)
    assert faces.max()<len(xyz) and set(labels)==set(range(1,6))
    return xyz,faces,labels

CHECKS = {'heart_sur.vtp':'11069c64928db9faf60d34ffe916b73d',
          'pc_sur.mat':'b8c6e996f5c39e3b0b749b4632465ed3',
          'var.mat':'f4c9729fd034a42ebd8f06c2d1a3e8b6'}


def obtain():
    import urllib.request
    DATA.mkdir(exist_ok=True,parents=True)
    for name,md5 in CHECKS.items():
        path = DATA/name
        if not path.exists():
            url = 'https://zenodo.org/records/4506463/files/'+name+'?download=1'
            with urllib.request.urlopen(url,timeout=180) as r:
                data = r.read()
            if hashlib.md5(data).hexdigest()!=md5:
                raise ValueError('Unexpected Zenodo response for '+name)
            path.write_bytes(data)
        if hashlib.md5(path.read_bytes()).hexdigest()!=md5:
            raise ValueError('Source file mismatch '+name)


def build():
    from scipy.spatial import cKDTree
    obtain()
    xyz,faces,labels = surface()
    std = np.sqrt(loadmat(DATA/'var.mat')['var'].ravel()[:MODES])
    raw = loadmat(DATA/'pc_sur.mat')
    pc = next(v for k,v in raw.items() if not k.startswith('_'))
    print('source PC layout',pc.shape)
    # In the flattened matrix only the correct storage order gives smooth
    # displacements on adjacent vertices. Assert a clear separation.
    if pc.shape==(100,3*len(xyz)):
        pc = pc.T
    if pc.shape==(len(xyz)*3,100):
        pc = pc[:,:MODES]
        choices = [pc.reshape(len(xyz),3,MODES),pc.reshape(3,len(xyz),MODES).transpose(1,0,2)]
        edge = faces[::25,:2]
        errors = [np.mean((m[edge[:,0]]-m[edge[:,1]])**2) for m in choices]
        print('neighbor differences',errors)
        assert min(errors)*5<max(errors)
        pc = choices[np.argmin(errors)]
    else:
        assert sorted(pc.shape)==[3,100,len(xyz)]
        pc = pc.transpose([pc.shape.index(i) for i in (len(xyz),3,100)])[:,:,:MODES]
    pc = pc*std
    # Display frame is right-handed, in millimetres. Rotate the surface and
    # every statistical mode together. Colors blend exterior by cavity proximity.
    rotation = np.array([[-1,0,0],[0,0,1],[0,1,0]],dtype=np.float32)
    mean = (xyz-(xyz.min(0)+xyz.max(0))*.5)@rotation.T
    modes = np.einsum('ij,njk->nik',rotation,pc)
    lv,rv = (cKDTree(mean[labels==k]).query(mean)[0] for k in [3,4])
    color = np.rint(255*np.clip(.5+(rv-lv)/10,0,1)).astype('u1')
    scale = np.max(abs(modes),axis=(0,1))/32760.
    basis = np.rint(modes/scale).astype('<i2')
    print('RMS displacement per SD (mm)',np.sqrt((modes**2).sum(1).mean(0)))
    assert np.isfinite(modes).all() and np.all(scale>0)
    assert ((mean[faces[:,0]]-mean[faces[:,1]])**2).sum(1).mean()<3
    assert np.sqrt(np.mean((modes[faces[::20,0]]-modes[faces[::20,1]])**2))<.15
    path = ASSETS/'ventricles.bin'
    with path.open('wb') as writer:
        for block in [np.array([len(xyz),len(faces),MODES,1],'<u4'),mean.astype('<f4'),
                      faces,scale.astype('<f4'),basis,labels,color]:
            writer.write(block.tobytes())
    print(path,path.stat().st_size,hashlib.sha256(path.read_bytes()).hexdigest())


def decoder():
    file = ASSETS/'ventricles.bin'
    with file.open('rb') as f:
        def read(dtype,n):
            return np.fromfile(f,dtype,count=n)
        n,t,d,version = (int(x) for x in read('<u4',4))
        assert (n,t,d,version)==(99953,199902,MODES,1)
        xyz = read('<f4',3*n).reshape(n,3)
        faces = read('<u4',3*t).reshape(t,3)
        scale = read('<f4',d)
        modes = read('<i2',n*3*d).reshape(n,3,d)*scale
        classes = read('u1',n)
        assert len(read('u1',n))==n and f.read()==b''
    return xyz,faces,modes,classes


if __name__=='__main__':
    build()
