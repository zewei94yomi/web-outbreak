# 第七港区 · 角色网格和动作来源

## 网格

下列静态 GLB 原作由 Mint 模型库按 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) 发布。每个链接指向模型详情和下载页。

| 本地网格 | 原始静态模型 |
| --- | --- |
| assault.glb | [Special Forces Soldier](https://mint.gg/free-3d-models/special-forces-soldier) |
| medic.glb | [Female Soldier in Camouflage](https://mint.gg/free-3d-models/female-soldier-in-camouflage) |
| engineer.glb | [Army Soldier in Desert Camouflage](https://mint.gg/free-3d-models/army-soldier-in-desert-camouflage) |
| guard.glb | [Post Apocalyptic Survivor](https://mint.gg/free-3d-models/post-apocalyptic-survivor) |
| walker.glb | [Realistic Zombie Man](https://mint.gg/free-3d-models/realistic-zombie-man) |
| clerk.glb | [Zombie Office Worker](https://mint.gg/free-3d-models/zombie-office-worker) |
| carrier.glb | [Shambling Zombie Character](https://mint.gg/free-3d-models/shambling-zombie-character) |
| fiend.glb | [Scary Monster Creature](https://mint.gg/free-3d-models/scary-monster-creature) |

本项目按各模型的体型校正朝向和比例，制作了 17 关节骨架、蒙皮权重和尸群用简化索引，转换了颜色、法线及材质贴图。武器与首领弱点等附件由运行时代码绘制。游戏包中没有使用 Mint 的预制骨架或动画。

如需重新生成，在工具环境安装 meshoptimizer 1.3.0 和 sharp 0.35.6。用上述各链接路径的最后一段加 .glb 作为原文件名，在仓库根目录运行 `node tools/skin-models.mjs 原模型目录`。正常运行游戏不需要安装这两个包。

## 动作捕捉

走、跑及匍匐使用 [Open Motion Project, ACCAD / The Ohio State University](https://accad.osu.edu/research/motion-lab/mocap-system-and-data) 的 [Male2_bvh.zip](https://accad.osu.edu/sites/accad.osu.edu/files/Male2_bvh.zip) 中的 Male2_B3_Walk、Male2_C3_Run 和 Male2_A11_Crawl，按 [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) 署名使用。

感染者步态使用 [CMU Graphics Lab Motion Capture Database](http://mocap.cs.cmu.edu/) 的 104_41 ZombieWalk。The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217. [使用条款](http://mocap.cs.cmu.edu/faqs.php) 允许用于游戏，禁止单独转售原始或转换后的动捕数据。[BVH 格式转换](https://raw.githubusercontent.com/una-dinosauria/cmu-mocap/master/READMEFIRST.txt)由 Bruce Hahne (cgspeed) 制作，[镜像文件](https://raw.githubusercontent.com/una-dinosauria/cmu-mocap/master/data/104/104_41.bvh)由 una-dinosauria 提供。

tools/convert-motion.py 求解上述四段动捕的关节坐标，转换坐标系、移除水平位移、混合循环接缝、重采样并量化，输出到 public/motion-capture.js。游戏中按步幅驱动循环并混合瞄准、持枪、跪倒、击退等程序动作。署名与来源也随离线版内嵌在动作数据中。
