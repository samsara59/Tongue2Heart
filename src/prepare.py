"""Build a compact uint8 cache without extracting or modifying source archives."""
import argparse
import hashlib
import io
import json
import tarfile
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

SIZE = 224
MAP = SIZE // 4
SPLITS = ("train", "val", "test")


def decode(raw, gray=False):
    image = cv2.imdecode(np.frombuffer(raw, np.uint8), 0 if gray else 1 | cv2.IMREAD_IGNORE_ORIENTATION)
    if image is None:
        with Image.open(io.BytesIO(raw)) as img:
            image = np.asarray(img.convert("L" if gray else "RGB"))
            if not gray:
                image = image[:, :, ::-1]
    if gray:
        return (cv2.resize(image, (MAP, MAP), interpolation=cv2.INTER_NEAREST) > 0).astype(np.uint8)
    return cv2.resize(image, (SIZE, SIZE), interpolation=cv2.INTER_AREA)[:, :, ::-1].copy()


def prepare(root, dest):
    cv2.setNumThreads(1)
    dest.mkdir(exist_ok=True, parents=True)
    tmc = next((root / 'shezhenv3-coco').rglob('train.json')).parents[2]
    archive = next((root / 'SM_Tongue').glob('*.tar.gz'))
    h = hashlib.sha256()
    with archive.open('rb') as f:
        for block in iter(lambda: f.read(1024 * 1024), b''):
            h.update(block)
    if h.hexdigest() != Path(str(archive) + '.sha256').read_text().split()[0]:
        raise ValueError('SM-Tongue checksum mismatch')
    pairs = defaultdict(dict)
    print('Reading SM-Tongue', flush=True)
    with tarfile.open(archive, 'r|gz') as tar:
        for member in tar:
            path = Path(member.name)
            kind = path.parent.name
            if member.isfile() and kind in ('images', 'masks') and len(path.parts) == 3:
                pairs[path.stem][kind] = decode(tar.extractfile(member).read(), kind == 'masks')
    assert len(pairs) == 2155 and all(len(p) == 2 for p in pairs.values())
    for pair in pairs.values():
        if not 0 < pair['masks'].mean() < 1:
            raise ValueError("Invalid mask")
    split_ids = np.split(np.random.default_rng(42).permutation(sorted(pairs)), [1724, 1939])
    stats = {}
    seen = set()
    for split, keys in zip(SPLITS, split_ids):
        folder = tmc / split
        data = json.loads((folder / 'annotations' / (split + '.json')).read_bytes())
        labels = {c['id']: c['name'] for c in data['categories']}
        assert [labels[i] for i in (7, 8)] == ['liewenshe', 'chihenshe']
        boxes = defaultdict(list)
        for a in data['annotations']:
            if a['category_id'] in (7, 8):
                boxes[a['image_id']].append((a['category_id'] - 7, a['bbox']))

        def process(row):
            raw = (folder / 'images' / row['file_name']).read_bytes()
            try:
                image = decode(raw)
            except (OSError, ValueError, cv2.error):
                print('Unreadable image id', row['id'], flush=True)
                return None, None
            target = np.zeros((3, MAP, MAP), np.uint8)
            for k, (x, y, w, h) in boxes[row['id']]:
                x1, x2 = np.clip([int(x * MAP / row['width']), int(np.ceil((x + w) * MAP / row['width']))], 0, MAP)
                y1, y2 = np.clip([int(y * MAP / row['height']), int(np.ceil((y + h) * MAP / row['height']))], 0, MAP)
                target[k, y1:y2, x1:x2] = 1
            return image, target

        print('Reading', split, flush=True)
        images, targets, types = [], [], []
        def add(im, target, is_mask):
            fingerprint = hashlib.sha256(im.tobytes()).digest()
            if fingerprint in seen:
                return
            seen.add(fingerprint)
            images.append(im)
            targets.append(target)
            types.append(is_mask)

        invalid = 0
        with ThreadPoolExecutor(6) as pool:
            for image, target in pool.map(process, data['images']):
                if image is None:
                    invalid += 1
                    continue
                add(image, target, False)
        for key in keys:
            target = np.zeros((3, MAP, MAP), np.uint8)
            target[2] = pairs[key]['masks']
            add(pairs[key]['images'], target, True)
        masks = np.array(types)
        y = np.stack(targets)
        np.savez(dest / (split + '.npz'), x=np.stack(images), y=y, mask=masks)
        stats[split] = dict(tmc=int((~masks).sum()), sm=int(masks.sum()),
                            unreadable=invalid,
                            removed_equal_pixels=len(keys) + len(data['images']) - len(images) - invalid,
                            positives=y[:, :2].max((2, 3)).sum(0).tolist())
        print(split, stats[split], flush=True)
    (dest / 'data_summary.json').write_text(json.dumps(stats, indent=2))


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('--root', type=Path, default=Path('data/public'))
    p.add_argument('--cache', type=Path, default=Path('data/processed'))
    opts = p.parse_args()
    prepare(opts.root, opts.cache)
