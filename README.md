# Tongue2Heart

[打开交互网页](https://samsara59.github.io/Tongue2Heart/) · [训练结果](reports/metrics.json) · [数据和许可](THIRD_PARTY.md) · [配对研究](docs/paired.md)

从一张舌照估计舌体轮廓、齿痕、裂纹与纹理，在公开心脏模板上演示可以逐点检查的空间映射假设。网页直接使用本仓库中的 ONNX 模型，推理在浏览器本地执行，无需账号、GPU 或服务器端上传。

**研究原型。未用同一人的舌象和心脏网格配对训练。** 模板上的位置和凹陷都是人为指定的模拟效果。无法据此还原个人心脏、判断结构缺陷或筛查疾病。非商业研究使用。

![手工设置的四个示例点与心脏网格联动](docs/preview.png)

## 看懂每个编号

1. 初次打开时，页面显示手设参数和绘制的舌形示意图。点击任意编号，心脏会转向同号顶点。虚线标记提示方向背向当前视角，标记投影不做遮挡检测。
2. 选择自己的照片。页面在本机运行模型，仅从齿痕粗定位图和轮廓估计候选点。可补标、选中后删除或左右互换。若没有可靠候选，程序不会在该照片上沿用示例点。
3. 切换原始模板和模拟形变，调节形变强度。支持旋转、缩放、线框和隐藏右心室。导出的 OBJ 始终含完整网格，单位为显示坐标。JSON 含每点归一化图像位置、心腔、局部顶点编号、原始及形变 XYZ 和本点位移。请妥善保管导出结果。
4. 默认图左映射到模板右侧，图右映射到模板左侧。以舌体从上到下的相对位置 t 为纵坐标，t < 0.4 选择心房，其余选择心室。在目标外侧选取不同顶点，施加局部高斯衰减位移。表中百分比为该点独立内凹量占模板高度的比例。相邻点位移可叠加。此约定只用来检验可视化流程，缺少生物学验证。

## 本地运行

在仓库根目录执行以下命令，访问 [127.0.0.1:8877](http://127.0.0.1:8877/)。只提供 web 目录，配对照片、模型训练目录不对外提供。使用支持 WebGL 2 和 WebAssembly SIMD 的现代浏览器。

```bash
python -m http.server 8877 --bind 127.0.0.1 --directory web
```

### 微调舌象模型

使用 Python 3.10，建议在独立环境安装与设备兼容的 PyTorch 2.7.1 / torchvision 0.22.1，再执行下列命令。数据和预训练权重首次需要联网获取。已包含浏览器模型，查看演示无需重新训练。

1. 从 [TMC-Tongue](https://doi.org/10.5061/dryad.1c59zw48r) 获取 COCO 版，解压到 data/public/shezhenv3-coco。可保留一层或多层嵌套目录，需包含 train、val、test，分别有 images 和 annotations/同名.json。
2. 从 [SM-Tongue](https://huggingface.co/datasets/Mark-CHAE/SM-Tongue-Public-Original512) 将原始 .tar.gz 和 .tar.gz.sha256 放在 data/public/SM_Tongue，保留原文件名。仅这两套数据参与本次微调。

```bash
python -m pip install -r requirements.txt
python src/prepare.py
python src/train.py --epochs 10 --batch 48
python src/export.py
```

Windows 也可以使用 `./scripts/finetune.ps1 -Python python -Epochs 10`。指定 `-Rebuild` 重建缓存，`-WarmStart` 从本地 models/fusion/best.pt 继续微调。重新运行会覆盖同一输出路径，保留历史实验时请用 Python 脚本的 --out 和 --model 指定目录。网页更新仅在重新部署后生效。

### 实验记录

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

- `python tests/test_paired.py` 使用合成数据检查配对回归和重复数据拦截。
- 另装 Playwright 和 Chromium 或 Edge 后执行 `python tests/browser.py`。可通过 `--photo 路径` 在回环地址测试本地照片。测试不对线上网站传送照片。
- 网页使用相对地址，不依赖外部 CDN。GitHub Pages 从 gh-pages 分支根目录提供 web 子树。请勿将任何个人数据或配对模型放进 web。
- 工程借鉴 [visionECG](https://github.com/ImperialCollegeLondon/visionECG) 将观测编码和形状解码分开的思路。这里没有调用其权重、心电信号或动态流匹配模型。独立的本地脚本使用训练集 PCA 形状空间与岭回归，详见[配对研究说明](docs/paired.md)。
