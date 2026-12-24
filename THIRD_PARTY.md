# 数据、模型和第三方组件

- 心脏几何来自 Kristen Browne 和 Heidi Schlehlein，2024，[3D Reference Organ for Heart, Male v1.3](https://doi.org/10.48539/HBM564.WKNG.249)，HuBMAP Human Reference Atlas，[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。[原始 GLB](https://cdn.humanatlas.io/digital-objects/ref-organ/heart-male/v1.3/assets/3d-vh-m-heart.glb) 与 [HRA 发布清单](https://github.com/hubmapconsortium/hra-kg/tree/main/digital-objects/ref-organ/heart-male/v1.3/raw) 一致。网页和截图使用重新居中、缩放、配色和形变的版本。OBJ 导出包含来源与许可。
- 舌体掩膜来自 [Mark-CHAE / SM-Tongue Public Original512](https://huggingface.co/datasets/Mark-CHAE/SM-Tongue-Public-Original512)，[CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/)。训练使用图像与二值掩膜，未分发原图。网页提供由此微调的模型，限非商业研究演示。
- 裂纹和齿痕框来自 Gao Longfei 等，[TMC-Tongue](https://doi.org/10.5061/dryad.1c59zw48r)，Dryad。按本地 COCO 类名核对类别 7 和 8。使用时请查阅数据发布页。训练数据未包含在仓库。
- [MobileNetV3-Small 初始化权重](https://download.pytorch.org/models/mobilenet_v3_small-047dcff4.pth) 来自 torchvision。训练后移除原分类头、新增多任务层并导出 ONNX。[torchvision 软件许可](web/vendor/torchvision.LICENSE.txt) 适用于其代码。原始训练数据及预训练权重的适用条款需独立确认。
- 网页内含 [Three.js r169](https://github.com/mrdoob/three.js/tree/r169)，[MIT](web/vendor/three.LICENSE.txt)。OrbitControls 改为相对导入。
- 网页内含 [ONNX Runtime Web 1.22.0](https://github.com/microsoft/onnxruntime/tree/v1.22.0)，[MIT](web/vendor/onnxruntime.LICENSE.txt)，[依赖许可声明](web/vendor/onnxruntime.NOTICES.txt)。
- 参考 [visionECG](https://github.com/ImperialCollegeLondon/visionECG)，未复用该项目代码和模型。所列数据提供方没有对本项目的映射假设作出背书。
