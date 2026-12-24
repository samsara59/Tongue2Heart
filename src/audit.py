"""Test the unpaired generator on held-out images, without patient-level claims."""
import hashlib
import json
import torch
import numpy as np

from inverse import load, from_disk, NOISE, ROOT, ASSETS, CAP, round6
from wholeheart import decoder, NAMES, SOURCE, BINARY


@torch.no_grad()
def audit():
    torch.set_num_threads(4)
    device = 'cuda' if torch.cuda.is_available() else 'cpu'
    model = load()
    torch.manual_seed(127)
    photos,src = from_disk('test')
    noise = torch.randn(len(photos),NOISE)
    w = model(photos,noise)
    fresh = model(photos,torch.randn_like(noise))
    # Rotate within each dataset to avoid a simple between-source contrast.
    ix = torch.arange(len(src))
    for k in src.unique():
        ix[src==k] = ix[src==k].roll(1)
    other = model(photos[ix],noise)
    xyz,faces,modes,labels = decoder()
    matrix = torch.from_numpy(modes.reshape(-1,modes.shape[2])).to(device)
    base = torch.from_numpy(xyz.flatten()).to(device)
    def movement(dw):
        def measure(batch):
            field = (batch.to(device)@matrix.T).reshape(len(batch),-1,3)
            return torch.linalg.vector_norm(field,dim=2).mean(1)
        return torch.cat([measure(part) for part in dw.split(24)]).cpu()
    # Decode in browser precision, project every vertex back to coefficients
    # and invert the flow. This round-trip checks numerical fidelity only.
    inv = torch.linalg.solve(matrix.T@matrix,matrix.T)
    recovered = []
    for part in w.split(24):
        generated = base+part.to(device)@matrix.T
        recovered.append(((generated-base)@inv.T).cpu())
    weights = torch.cat(recovered)
    features = torch.cat([model.features(photos),noise],1)
    back = model.reverse(CAP*torch.atanh(weights/CAP))
    report = json.loads((ROOT/'inverse.json').read_text())
    assert torch.isfinite(back).all() and (weights-w).abs().max()<.002
    # Compare actual decoded displacements separately for all structures.
    per_structure = {}
    for i,name in enumerate(NAMES):
        block = matrix.view(len(xyz),3,-1)[torch.from_numpy(labels==i).to(device)].reshape(-1,w.shape[1])
        per_structure[name] = round6(torch.cat([
            torch.linalg.vector_norm((b.to(device)@block.T).view(len(b),-1,3),dim=2).mean(1)
            for b in (w-other).split(64)]).mean())
    assert min(per_structure.values())>0
    # Check the sign of a response without imposing any ordering on it.
    less = photos.clone()
    less[:,3] *= .5
    half = model(less,noise)
    def radius(weights):
        result = []
        for b in weights.split(32):
            p = (base+b.to(device)@matrix.T).reshape(len(b),-1,3)
            result.append((p-p.mean(1,keepdim=True)).square().sum(2).mean(1).sqrt())
        return torch.cat(result)
    effect = radius(w)-radius(half)
    report['test'].update(per_structure_image_change_mm=per_structure,
        scallop_full_minus_half_mm=round6(effect.mean()),
        scallop_positive_count=int((effect>0).sum()),scallop_negative_count=int((effect<0).sum()),
        image_change_mm=round6(movement(w-other).mean()),
        noise_change_mm=round6(movement(w-fresh).mean()),
        mesh_cycle_mae=float((back-features).abs().mean()),
        mesh_weight_max_error=float((w-weights).abs().max()),
        channel_ablation_mm={name:round6(movement(w-model(photos*(torch.arange(4)[None,:,None,None]!=i),noise)).mean())
            for i,name in enumerate(['shape','texture','fissure','scallop'])})
    report.update(origin=SOURCE,
        shape_sha256=hashlib.sha256(BINARY.read_bytes()).hexdigest(),
        vertices=len(xyz),triangles=len(faces))
    print(report['test'])
    (ASSETS/'inverse.json').write_bytes((json.dumps(report,indent=2)+'\n').encode())


if __name__=='__main__':
    audit()
