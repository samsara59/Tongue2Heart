"""Fine-tune on disjoint label sets, select on validation, evaluate once on test."""
import argparse
import json
import time
from pathlib import Path

import numpy as np
import torch
from sklearn.metrics import roc_auc_score, average_precision_score
from torch.nn import functional as F

from model import TongueNet


def batches(data, n, device, augment):
    ids = torch.randperm(len(data['x'])) if augment else torch.arange(len(data['x']))
    for idx in ids.split(n):
        if len(idx) < 2 and augment:
            continue
        x, y, mask = (data[k][idx].to(device) for k in ('x', 'y', 'mask'))
        x = x.permute(0, 3, 1, 2).float() / 255
        y = y.float()
        if augment:
            flip = torch.rand(len(idx), 1, 1, 1, device=device) < 0.5
            x = torch.where(flip, x.flip(3), x)
            y = torch.where(flip, y.flip(3), y)
            x = (x * (0.89 + 0.22 * torch.rand(len(idx), 1, 1, 1, device=device))
                 + 0.06 * (torch.rand(len(idx), 3, 1, 1, device=device) - 0.5)).clamp(0,1)
        yield x, y, mask


def losses(pred, target, mask):
    cls, maps = (z.float() for z in pred[:2])
    t = target[:, :2]
    bce = F.binary_cross_entropy_with_logits
    cls_loss = bce(cls, t.amax((2,3)), reduction='none').mean(1)
    box_loss = (bce(maps[:, :2], t, reduction='none') * (1 + 24 * t)).mean((1,2,3))
    seg, truth = maps[:, 2], target[:, 2]
    p = seg.sigmoid()
    dice = 1 - (2 * (p * truth).sum((1,2)) + 1) / ((p + truth).sum((1,2)) + 1)
    seg_loss = bce(seg, truth, reduction='none').mean((1,2)) + dice
    return ((cls_loss + 0.5 * box_loss) * ~mask).sum() / (~mask).sum().clamp_min(1) + (
        seg_loss * mask).sum() / mask.sum().clamp_min(1)


@torch.no_grad()
def evaluate(net, data, n, device):
    net.eval()
    scores, labels, dices, pointing = [], [], [], []
    for x, y, mask in batches(data, n, device, False):
        logits, maps, _ = net(x)
        scores.append(logits[~mask].sigmoid().cpu())
        labels.append(y[~mask, :2].amax((2, 3)).cpu())
        peaks = maps[~mask, :2].flatten(2).argmax(2, keepdim=True)
        pointing.append(y[~mask, :2].flatten(2).gather(2, peaks).squeeze(2).cpu())
        seg = maps[mask, 2] >= 0
        truth = y[mask, 2]
        dices.append((2 * (seg * truth).sum((1, 2)) / (truth + seg).sum((1, 2)).clamp_min(1)).cpu())
    s, t = torch.cat(scores).numpy(), torch.cat(labels).numpy()
    hit = torch.cat(pointing).numpy()
    return dict(auc=roc_auc_score(t, s, average=None).round(5).tolist(),
                ap=average_precision_score(t, s, average=None).round(5).tolist(),
                peak_in_box=(hit.sum(0) / t.sum(0)).astype(float).round(5).tolist(),
                dice=round(torch.cat(dices).mean().item(), 5))


def read_cache(folder, split):
    with np.load(folder / (split + '.npz')) as a:
        return {k:torch.from_numpy(a[k]) for k in a.files}


def train(args):
    torch.manual_seed(args.seed)
    torch.set_num_threads(4)
    device = 'cuda' if torch.cuda.is_available() else 'cpu'
    print('Device:', device)
    net = TongueNet(None if args.resume else args.init)
    if args.resume:
        net.load_state_dict(torch.load(args.resume, weights_only=True, map_location='cpu'))
    net.to(device, memory_format=torch.channels_last)
    for param in net.encoder[:3].parameters():
        param.requires_grad_(False)
    groups = [{'params':[p for key,p in net.named_parameters() if key.startswith('encoder.') == enc and p.requires_grad],
               'lr':args.lr * (0.2 if enc else 1)} for enc in (True, False)]
    opt = torch.optim.AdamW(groups, weight_decay=0.01)
    schedule = torch.optim.lr_scheduler.CosineAnnealingLR(opt, args.epochs, eta_min=1e-5)
    scaler = torch.amp.GradScaler('cuda', enabled=device == 'cuda')
    cache = read_cache(args.cache, 'train')
    val = read_cache(args.cache, 'val')
    args.out.mkdir(exist_ok=True, parents=True)
    best, history = -1, []
    start = time.time()
    for ep in range(1, args.epochs + 1):
        net.train()
        net.encoder[:3].eval()
        avg = torch.zeros((), device=device)
        for step, (x, y, mask) in enumerate(batches(cache, args.batch, device, True), 1):
            opt.zero_grad(set_to_none=True)
            with torch.autocast(device, enabled=device == 'cuda'):
                pred = net(x)
            loss = losses(pred, y, mask)
            scaler.scale(loss).backward()
            scaler.step(opt)
            scaler.update()
            avg += loss.detach()
        schedule.step()
        stats = evaluate(net, val, args.batch, device)
        print(ep, round(avg.item()/step, 4), stats, round(time.time()-start, 1), flush=True)
        history.append(stats)
        score = sum(stats['auc']) + stats['dice']
        if score > best:
            best, epoch = score, ep
            torch.save(net.state_dict(), args.out / 'best.pt')
    net.load_state_dict(torch.load(args.out / 'best.pt', weights_only=True, map_location=device))
    stats = evaluate(net, read_cache(args.cache, 'test'), args.batch, device)
    report = dict(seed=args.seed, batch=args.batch, learning_rate=args.lr,
                  epochs=args.epochs, selected_epoch=epoch, labels=['fissure','tooth_mark'],
                  validation=history, test=stats, duration_seconds=round(time.time()-start,1),
                  peak_gpu_mb=round(torch.cuda.max_memory_allocated()/1e6) if device=='cuda' else 0)
    print('Held out:', stats)
    (args.out / 'metrics.json').write_text(json.dumps(report, indent=2))


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('--init', default='imagenet')
    p.add_argument('--resume', type=Path, help='Warm start from trained state_dict')
    p.add_argument('--cache', type=Path, default=Path('data/processed'))
    p.add_argument('--out', type=Path, default=Path('models/fusion'))
    p.add_argument('--epochs', type=int, default=10)
    p.add_argument('--batch', type=int, default=48)
    p.add_argument('--lr', type=float, default=0.002)
    p.add_argument('--seed', type=int, default=42)
    train(p.parse_args())
