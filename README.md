# Tongue2Heart

[打开生成器](https://samsara59.github.io/Tongue2Heart/) · [全心形状验证](web/assets/whole-heart.json) · [逆变换实验](web/assets/inverse.json) · [识别结果](reports/metrics.json) · [数据和许可](THIRD_PARTY.md) · [配对研究](docs/paired.md)

输入一张舌照，生成可旋转、可导出的三维全心网格。同一张图可以采样多次。网页在本地浏览器执行 ONNX 推理，图像不会发送到服务器。

**无配对生成实验。** 六套舌象数据用于学习舌面特征分布，心脏几何来自独立的群体统计模型。模型同时生成四个心腔、心肌、左心耳和主要血管。未单独建模瓣膜、冠状动脉及心动周期。没有同一人的舌照与心脏影像，不能验证本人心脏结构、齿痕与缺陷的对应或疾病风险。限非商业研究演示。

![公开舌照与生成的全心模型](docs/preview.png)

## 在网页上做对照

1. 打开网页时，程序直接分析 [Evcimik 发布的 CC0 舌照](https://commons.wikimedia.org/wiki/File:Lingua_Plicata.jpg)，显示生成结果。清除照片后退回手绘示意图。选择照片后，模型在本地重新提取轮廓、纹理、裂纹与齿痕特征。点「换一个样本」保留这些输入，改变随机数。点「人群均值」查看公共形状模型的中心。
2. 点齿痕或裂纹编号，清零 28 × 28 特征图上以该点为中心、半径 3 格内的对应通道。选「五区」或「自由选点」时清零同一范围的全部四个通道。模型使用相同随机数再生成一次。补标齿痕只改变实验位置，不能凭空制造响应。
3. 热图显示两次完整生成之间的逐顶点欧氏距离，红色表示本次相对变化大。列表给出变化最大处和距离。多个点可能落在同一区域。虚线表示背向视角，内膜可切换半透明查看。选点后可以查看 11 个结构各自的平均位移。使用「查看结构」可以单独显示任意一个结构。遮挡可能产生训练分布之外的输入，这些结果仅描述模型敏感性。
4. 下载 OBJ 得到当前滑块位置的全部 11 个结构，各自有独立分组。参数 JSON 和全网格响应 JSON 按完整生成结果计算，使用居中旋转后的毫米坐标和从 0 起的顶点序号。参数可能泄露压缩特征，请和原图一样妥善保管。

## 全心结构和验证

[OpenHeart-SSM](https://github.com/BraveDistribution/openheart-ssm) 提供带顶点对应的 CT 网格。使用其归档版数据，含早期的心腔修复处理。每个对象平移至顶点重心，使用仅由训练集拟合的参考进行刚体对齐，保留大小。把 11 个结构的坐标拼接后，在全部 383 个训练网格上联合拟合主成分，前 32 个模式解释了 86.44% 的训练坐标变异。量化后的模型含 11,571 个顶点、23,080 个三角面。

| 网格分组 | 结构 |
|---|---|
| LV、RV、LA、RA | 左心室、右心室、左心房、右心房 |
| MYO、LAA | 心肌、左心耳 |
| AO、PA、PV | 主动脉、肺动脉、肺静脉 |
| SVC、IVC | 上腔静脉、下腔静脉 |

在 58 个独立 CARE2026 网格上，使用每个网格所有顶点做最小二乘投影，平均顶点距离为 2.48 mm，单用均值形状为 5.96 mm。[逐结构结果](web/assets/whole-heart.json)衡量心脏形状压缩能力。测试时输入了完整心脏坐标，不能用这些结果评价从舌照生成本人心脏的准确度。这个实验也没有复现原论文的缺失结构补全任务。

## 齿痕只作为可选假设

训练不再包含齿痕与大小的排序约束。网页中「检验齿痕大小假设」默认关闭。开启后保持其他输入及随机数不变，将齿痕响应图减半，再单独生成一次。该实验只增加对照数值，原网格及 OBJ 不变。全心尺度为所有结构顶点到共同重心的均方根距离，受采样密度影响，无法测量本人心脏大小。

1,505 张留出舌照中，原始响应相对减半响应有 1,091 次生成尺度更大、414 次更小，平均差为 +0.288 mm。这里改变的是模型输入，不能据此推断人体中的相关性或因果关系。

## 网络实际学习的内容

借鉴 [visionECG](https://www.medrxiv.org/content/10.64898/2026.09.01.26360987v1.full) 将观测编码与形状解码分开的思路。该研究使用 71,132 人的配对心电与心脏磁共振数据，参考网格由磁共振重建。本项目独立实现可逆归一化流，未使用 visionECG 权重或 TunnelingNet。另对照了 [TorchCFM](https://github.com/atong01/conditional-flow-matching) 和 [OTC-Flow](https://github.com/yunhaoli24/OTC-Flow) 的条件生成思路。训练不依赖舌面与心脏间的配准、人工分区配对或预设凹陷。

- 两个 MobileNetV3-Small 模型提供舌体掩膜和弱监督局部响应。取正方形裁剪后得到轮廓、灰度梯度、裂纹和齿痕四张空间图。每通道在训练集拟合 7 个白化主成分，得到 28 维舌象特征。
- 加入 4 维独立高斯随机数，经过 10 个带正交混合的仿射耦合层。训练时使用标准高斯负对数似然与雅可比修正，再加入权重 0.5 的切片 Wasserstein 距离，比较生成系数和独立 CT 训练样本的系数分布。投影方向包含 32 个坐标轴及每批 32 个随机方向。通过 2.5 × tanh(z / 2.5) 限制极端系数。
- 用 32 个联合系数同时生成全部 11 个结构。没有把心房或血管作为静态附件。未验证所有样本的自相交、接口连续性或生理可行性。
- 从生成网格减去均值，经最小二乘投影、反双曲正切和逆向耦合层，还原 28 个压缩特征和 4 个随机数。像素到特征的压缩不可逆。网页输出只用于研究，不作为配对训练的心脏标签。

### 本机实验

| 来源 | 逆生成训练 | 验证 | 留出测试 |
|---|---:|---:|---:|
| TMC-Tongue | 5,210 | 276 | 542 |
| SM-Tongue | 1,565 | 185 | 184 |
| TonguExpert | 4,833 | 561 | 598 |
| Tongueset3 | 795 | 92 | 107 |
| BioHit | 239 | 29 | 31 |
| Tongue2021 | 306 | 33 | 43 |
| 合计 | 12,948 | 1,176 | 1,505 |

前两套沿用识别任务的图像划分，后四套按缩放后 RGB 哈希去重并固定分组。五套掩膜来源还经过轮廓筛选与去重。生成实验统一取识别器预测的轮廓，按面积和边界范围过滤。没有完整受试者编号，无法排除同一人多张照片或近重复图像跨集合。

RTX 3060 Laptop 上，使用已缓存特征训练 55 轮约 114 秒，按验证集似然选第 50 轮。计时不包括特征提取、掩膜微调和导出。换照片时使用同一个随机输入做成对比较，取全部顶点距离的平均值，再求图像平均。

| 留出测试条件 | 结果 |
|---|---:|
| 同一数据集内换照片，保持随机输入 | 5.452 mm |
| 固定照片，换随机输入 | 2.344 mm |
| 从网格反推压缩特征和随机数的平均绝对误差 | 1.07 × 10⁻⁶ |

**分布相似无法确定个体之间的对应。** 上表量化生成器行为和数值精度。要验证真实关联，需要独立配对数据或经过验证的前向机制。

## 本地运行和复训

在仓库根目录执行命令，访问 [本地网页](http://127.0.0.1:8877/)。只对本机提供 web 目录。使用支持 WebGL 2 和 WebAssembly SIMD 的浏览器。

```bash
python -m http.server 8877 --bind 127.0.0.1 --directory web
```

命令行支持从本地照片生成 OBJ。使用 Python 3.10 和适配设备的 PyTorch 2.7.1。默认输出到 models/generated，照片和生成结果留在本机。浏览器和 Pillow 的缩放插值可能造成差异。

```bash
python -m pip install -r requirements.txt
python src/generate.py data/private/photo.jpg --seed 42
```

训练前从 [OpenHeart-SSM 的 Pre-computed meshes and displacements](https://github.com/BraveDistribution/openheart-ssm#pre-computed-meshes-and-displacements) 获取 openheart_release_full.zip，保存为 data/whole/cohort.zip。脚本核对归档校验和，仅读取其中的数组与结构清单。已备齐六套舌象数据和心脏归档后，Windows 可以直接运行以下命令。加 `-WarmStart -Epochs 5` 可在本机已有的逆生成权重上继续训练。改换数据或识别器时用 `-Rebuild` 更新六套特征缓存并重新拟合主成分，保留原有两套数据的基础识别器。输出写到同一实验路径，保留对照时请另存。

```powershell
./scripts/learn_inverse.ps1 -Python python -Epochs 55
```

首次复现先准备下文两套基础数据。其余四套放在 data/public 下，依次为 TonguExpert 的原始 zip、Tongueset3 的 img 和 gt、BioHit/raw/TongeImageDataset 的 dataset 和 groundtruth/mask、Tongue2021/repository 中带内嵌原图的标注 zip。仅使用能从标注读取图像的 400 份 Tongue2021 记录。公开仓库不包含训练图、图像缓存或个人网格。

```bash
python src/atlas_data.py
python src/refine.py --epochs 6
python src/observations.py
python src/wholeheart.py
python src/inverse.py --epochs 55
python src/audit.py
```

只运行网页和命令行生成时无需下载训练数据。五套带掩膜来源的 972 张留出图上，轮廓分支平均 Dice 从 0.823 提升到 0.968，详见[轮廓报告](web/assets/outline.json)。TMC 训练图子集使用原识别器的预测作为辅助监督。原有齿痕和裂纹检测头保持不变。

### 基础识别器训练

使用 Python 3.10，建议在独立环境安装与设备兼容的 PyTorch 2.7.1 / torchvision 0.22.1，再执行下列命令。数据和预训练权重首次需要联网获取。已包含浏览器模型，查看演示无需重新训练。

1. 从 [TMC-Tongue](https://doi.org/10.5061/dryad.1c59zw48r) 获取 COCO 版，解压到 data/public/shezhenv3-coco。可保留一层或多层嵌套目录，需包含 train、val、test，分别有 images 和 annotations/同名.json。
2. 从 [SM-Tongue](https://huggingface.co/datasets/Mark-CHAE/SM-Tongue-Public-Original512) 将原始 .tar.gz 和 .tar.gz.sha256 放在 data/public/SM_Tongue，保留原文件名。这两套数据用于基础识别器训练。

```bash
python -m pip install -r requirements.txt
python src/prepare.py
python src/train.py --epochs 10 --batch 48
python src/export.py
```

Windows 也可以使用 `./scripts/finetune.ps1 -Python python -Epochs 10`。指定 `-Rebuild` 重建缓存，`-WarmStart` 从本地 models/fusion/best.pt 继续微调。重新运行会覆盖同一输出路径，保留历史实验时请用 Python 脚本的 --out 和 --model 指定目录。网页更新仅在重新部署后生效。

### 基础识别器实验记录

MobileNetV3-Small 从 ImageNet 权重开始，冻结前三个模块。共享编码器输出 576 维表征、两个图像级分数、两张粗定位图和一张舌体掩膜。训练时针对每张图实际可用的标注计算损失。对 TMC 的检测框进行栅格化，SM 只监督分割，输入 RGB 224 × 224。分割无需用户提供掩膜。纹理与暗线骨架由浏览器计算，候选分叉数对曝光、纹理和噪声敏感。

| 数据 | 训练 | 验证 | 测试 |
|---|---:|---:|---:|
| TMC-Tongue | 5399 | 283 | 552 |
| SM-Tongue | 1657 | 194 | 193 |

TMC 沿用发布划分，SM 按固定种子 42 随机划分。依训练、验证、测试顺序对缩放后的图像像素精确去重，保留最先出现的记录。共剔除 594 张重复图和 2 张无法解码的图。[清单](reports/data_summary.json) 不含身份信息。不能排除近重复、同一受试者多张图片、弱标注缺失或跨设备差异。

RTX 3060 Laptop 6 GB 实测 10 轮训练及评估约 137 秒，计时不含数据预处理和模型导出。按验证集两项 AUROC 与 Dice 之和选第 6 轮。下表是单次留出测试，无法评价三维重建。

| 舌象任务 | AUROC | 平均精确率 AP | 响应峰落入标注框的阳性图比例 |
|---|---:|---:|---:|
| 裂纹，187 张阳性 | 0.893 | 0.840 | 0.791 |
| 齿痕，43 张阳性 | 0.753 | 0.260 | 0.605 |

SM 舌体分割平均 Dice 为 0.965。分数未校准。齿痕识别仍有明显误差，检测框不能证明单个齿痕的数量、深度或位置。无逐点配对真值，未测量心脏顶点精度。网页的基础图像质量检查也无法可靠排除非舌象图像。

## 验证与发布

- `python -m unittest discover -s tests` 检查可逆性、生成敏感性、网格一致性与配对回归。
- 另装 Playwright 和 Chromium 或 Edge 后执行 `python tests/browser.py`。可通过 `--photo 路径` 在回环地址测试本地照片。测试不对线上网站传送照片。
- 网页使用相对地址，不依赖外部 CDN。GitHub Pages 从 gh-pages 分支根目录提供 web 子树。请勿将任何个人数据或配对模型放进 web。
