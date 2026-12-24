"""Compact shared image encoder for weak localization and outline segmentation."""
import torch
from torch import nn
from torch.nn import functional as F
from torchvision.models import mobilenet_v3_small, MobileNet_V3_Small_Weights


def conv(c, d, k=1):
    return nn.Sequential(nn.Conv2d(c, d, k, padding=k//2, bias=False),
                         nn.BatchNorm2d(d), nn.ReLU())


class TongueNet(nn.Module):
    def __init__(self, init=None):
        super().__init__()
        base = mobilenet_v3_small(weights=MobileNet_V3_Small_Weights.DEFAULT if init == 'imagenet' else None)
        if init and init != 'imagenet':
            base.load_state_dict(torch.load(init, weights_only=True, map_location='cpu'))
        self.encoder = base.features
        self.reduce = conv(576, 64)
        self.lateral = conv(48, 32)
        self.local = conv(96, 48, 3)
        self.shallow = conv(24, 16)
        self.dense = nn.Sequential(conv(64, 32, 3), nn.Conv2d(32, 3, 1))
        self.head = nn.Sequential(nn.Dropout(0.25), nn.Linear(576, 2))
        for key, vals in [('mean', [.485,.456,.406]), ('std', [.229,.224,.225])]:
            self.register_buffer(key, torch.tensor(vals).reshape(1,3,1,1))

    def forward(self, x):
        x = (x - self.mean) / self.std
        for i, block in enumerate(self.encoder):
            x = block(x)
            if i == 3:
                low = self.shallow(x)
            if i == 8:
                mid = self.lateral(x)
        emb = x.mean((2, 3))
        y = self.local(torch.cat([mid, F.interpolate(self.reduce(x), scale_factor=2)], 1))
        m = self.dense(torch.cat([low, F.interpolate(y, scale_factor=2)], 1))
        return self.head(emb), F.interpolate(m, scale_factor=2, mode='bilinear', align_corners=False), emb
