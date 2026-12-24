"""Export a fixed-size browser model and compare the three outputs with PyTorch."""
import argparse
import hashlib
import json
import shutil
from pathlib import Path
import numpy as np
import torch
import onnxruntime as ort
from model import TongueNet

if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('--model', type=Path, default=Path('models/fusion'))
    p.add_argument('--cache', type=Path, default=Path('data/processed'))
    p.add_argument('--output', type=Path, default=Path('web/assets/tongue.onnx'))
    args = p.parse_args()
    net = TongueNet()
    net.load_state_dict(torch.load(args.model / 'best.pt', weights_only=True, map_location='cpu'))
    net.eval()
    torch.set_num_threads(3)
    x = torch.linspace(0,1,3*224*224).reshape(1,3,224,224)
    args.output.parent.mkdir(exist_ok=True, parents=True)
    temp = args.output.with_suffix('.tmp')
    torch.onnx.export(net, x, temp, opset_version=17, input_names=['image'],
                      output_names=['logits', 'maps', 'embedding'])
    sess = ort.InferenceSession(str(temp), providers=['CPUExecutionProvider'])
    errors = []
    with torch.no_grad(), np.load(args.cache / 'val.npz') as d:
        images = d['x']
        for arr in (images[0], images[len(images)//2], images[-1]):
            sample = torch.from_numpy(arr.copy()).permute(2,0,1)[None].float()/255
            native = net(sample)
            pred = sess.run(None, {'image':sample.numpy()})
            for a,b in zip(native,pred):
                np.testing.assert_allclose(a.numpy(), b, rtol=1e-4, atol=1e-4)
                errors.append(float(np.max(np.abs(a.numpy()-b))))
    del sess
    temp.replace(args.output)
    report = json.loads((args.model / 'metrics.json').read_text())
    report['onnx_sha256'] = hashlib.sha256(args.output.read_bytes()).hexdigest()
    report['onnx_max_abs_error'] = max(errors)
    print('Export verified', report['onnx_sha256'], 'max error', max(errors))
    Path('reports').mkdir(exist_ok=True)
    Path('reports/metrics.json').write_text(json.dumps(report,indent=2))
    shutil.copyfile(args.cache / 'data_summary.json','reports/data_summary.json')
    args.output.with_name('evaluation.json').write_text(json.dumps(dict(
        metrics=report['test'], counts=json.loads(Path('reports/data_summary.json').read_text())['test'],
        selected_epoch=report['selected_epoch']),indent=2))
