# 数据、模型和第三方组件

第二步的公开研究按 [方法与数据说明](docs/herbs.md) 和 [固定来源清单](src/research_data.py) 分别核查。cardioEM-4CH 数值推演移植遵守[作者 MIT 许可](docs/cardioEM-LICENSE.md)。两个 PhysioNet 试验按 ODC-By 1.0 使用，网页只输出汇总数据。组织数据为 [Dou 等](https://doi.org/10.3390/molecules17010951) 与 [Wang 等](https://doi.org/10.1155/2013/706723) 的动物研究表格，经提取与统计变换，均采用 [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)。[Drug2Cell 专门条款](https://github.com/Teichlab/drug2cell/blob/main/LICENSE) 仅支持相应非商业研究。作者程序、原始个体记录、靶点字典和上游权重均不打入网页。公开发布前应独立核对各来源的再分发范围。

- 首屏演示照片 [Lingua Plicata.jpg](https://commons.wikimedia.org/wiki/File:Lingua_Plicata.jpg) 由 Evcimik 于 2011 年公开发布，[CC0](https://creativecommons.org/publicdomain/zero/1.0/)。保留原始文件，截图在页面中叠加候选点。照片没有配对的心脏影像。
- 全心形状模型在 [OpenHeart-SSM](https://github.com/BraveDistribution/openheart-ssm) 的公开归档上重新拟合。感谢 Matej Gazda 和 Technical University of Košice，[MIT 许可](web/vendor/openheart-ssm.LICENSE.txt)。数据包 README 标明训练来源为 TotalSegmentator，外部验证来源为 CARE2026。所用归档为 chamber-derived repair 版本。仅发布联合主成分、聚合测试和网格拓扑，未分发单例 CT 网格、位移场或影像。
- 旧版双心室实验使用 [Schuler 和 Loewe 的模型](https://zenodo.org/records/4506463)，[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。已从当前生成流程中移除。
- 历史版心脏几何来自 Kristen Browne 和 Heidi Schlehlein，2024，[3D Reference Organ for Heart, Male v1.3](https://doi.org/10.48539/HBM564.WKNG.249)，HuBMAP Human Reference Atlas，[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。[原始 GLB](https://cdn.humanatlas.io/digital-objects/ref-organ/heart-male/v1.3/assets/3d-vh-m-heart.glb) 与 [HRA 发布清单](https://github.com/hubmapconsortium/hra-kg/tree/main/digital-objects/ref-organ/heart-male/v1.3/raw) 一致。旧版网页和截图使用重新居中、缩放、配色和形变的版本。OBJ 导出包含来源与许可。
- 舌体掩膜来自 [Mark-CHAE / SM-Tongue Public Original512](https://huggingface.co/datasets/Mark-CHAE/SM-Tongue-Public-Original512)，[CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/)。训练使用图像与二值掩膜，未分发原图。网页提供由此微调的模型，限非商业研究演示。
- 裂纹和齿痕框来自 Gao Longfei 等，[TMC-Tongue](https://doi.org/10.5061/dryad.1c59zw48r)，Dryad。按本地 COCO 类名核对类别 7 和 8。使用时请查阅数据发布页。训练数据未包含在仓库。
- [TonguExpert](https://www.biosino.org/TonguExpert/)、[BioHit](https://github.com/BioHit/TongeImageDataset)、[Tongue2021](https://github.com/xiaohuomiao12/datasets) 和本地 Tongueset3 图像及掩膜用于轮廓模型与特征学习。Tongueset3 的上游许可和原始发布地址尚未独立核实。原始图像及标注均不再分发。复用训练数据或衍生成果前请核实相应权限。
- [MobileNetV3-Small 初始化权重](https://download.pytorch.org/models/mobilenet_v3_small-047dcff4.pth) 来自 torchvision。训练后移除原分类头、新增多任务层并导出 ONNX。[torchvision 软件许可](web/vendor/torchvision.LICENSE.txt) 适用于其代码。原始训练数据及预训练权重的适用条款需独立确认。
- 网页内含 [Three.js r169](https://github.com/mrdoob/three.js/tree/r169)，[MIT](web/vendor/three.LICENSE.txt)。OrbitControls 改为相对导入。
- 网页内含 [ONNX Runtime Web 1.22.0](https://github.com/microsoft/onnxruntime/tree/v1.22.0)，[MIT](web/vendor/onnxruntime.LICENSE.txt)，[依赖许可声明](web/vendor/onnxruntime.NOTICES.txt)。
- 参考 [visionECG](https://github.com/ImperialCollegeLondon/visionECG)，未复用该项目代码和模型。所列数据提供方没有对本项目的映射假设作出背书。
