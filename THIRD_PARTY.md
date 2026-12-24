# 数据、模型和第三方组件

- 首屏演示照片 [Lingua Plicata.jpg](https://commons.wikimedia.org/wiki/File:Lingua_Plicata.jpg) 由 Evcimik 于 2011 年公开发布，[CC0](https://creativecommons.org/publicdomain/zero/1.0/)。保留原始文件，截图在页面中叠加候选点。照片没有配对的心脏影像。
- 当前生成器使用 Steffen Schuler、Axel Loewe 的 [Biventricular statistical shape model of the human heart adapted for computer simulations](https://doi.org/10.5281/zenodo.4506463)，2021，[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。基于 Bai 等的模型，取心室表面及前 20 个主成分，重新居中、旋转、量化、配色并生成新样本。原模型右心室壁厚固定。
- 历史版心脏几何来自 Kristen Browne 和 Heidi Schlehlein，2024，[3D Reference Organ for Heart, Male v1.3](https://doi.org/10.48539/HBM564.WKNG.249)，HuBMAP Human Reference Atlas，[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。[原始 GLB](https://cdn.humanatlas.io/digital-objects/ref-organ/heart-male/v1.3/assets/3d-vh-m-heart.glb) 与 [HRA 发布清单](https://github.com/hubmapconsortium/hra-kg/tree/main/digital-objects/ref-organ/heart-male/v1.3/raw) 一致。旧版网页和截图使用重新居中、缩放、配色和形变的版本。OBJ 导出包含来源与许可。
- 舌体掩膜来自 [Mark-CHAE / SM-Tongue Public Original512](https://huggingface.co/datasets/Mark-CHAE/SM-Tongue-Public-Original512)，[CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/)。训练使用图像与二值掩膜，未分发原图。网页提供由此微调的模型，限非商业研究演示。
- 裂纹和齿痕框来自 Gao Longfei 等，[TMC-Tongue](https://doi.org/10.5061/dryad.1c59zw48r)，Dryad。按本地 COCO 类名核对类别 7 和 8。使用时请查阅数据发布页。训练数据未包含在仓库。
- [TonguExpert](https://www.biosino.org/TonguExpert/)、[BioHit](https://github.com/BioHit/TongeImageDataset)、[Tongue2021](https://github.com/xiaohuomiao12/datasets) 和本地 Tongueset3 图像及掩膜用于轮廓模型与特征学习。Tongueset3 的上游许可和原始发布地址尚未独立核实。原始图像及标注均不再分发。复用训练数据或衍生成果前请核实相应权限。
- [MobileNetV3-Small 初始化权重](https://download.pytorch.org/models/mobilenet_v3_small-047dcff4.pth) 来自 torchvision。训练后移除原分类头、新增多任务层并导出 ONNX。[torchvision 软件许可](web/vendor/torchvision.LICENSE.txt) 适用于其代码。原始训练数据及预训练权重的适用条款需独立确认。
- 网页内含 [Three.js r169](https://github.com/mrdoob/three.js/tree/r169)，[MIT](web/vendor/three.LICENSE.txt)。OrbitControls 改为相对导入。
- 网页内含 [ONNX Runtime Web 1.22.0](https://github.com/microsoft/onnxruntime/tree/v1.22.0)，[MIT](web/vendor/onnxruntime.LICENSE.txt)，[依赖许可声明](web/vendor/onnxruntime.NOTICES.txt)。
- 参考 [visionECG](https://github.com/ImperialCollegeLondon/visionECG)，未复用该项目代码和模型。所列数据提供方没有对本项目的映射假设作出背书。
