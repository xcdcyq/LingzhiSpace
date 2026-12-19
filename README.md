# 灵质空间 · 无限｜Three.js 立体灵境

![桌面端全景：晨雾中的悬空栖灵屿](screenshots/desktop-panorama.png)

以工作区中的两张设定参考图为氛围依据，以 `mesh_textured_pbr.glb` 的造型为蓝图，用 Three.js 制作的《罗小黑战记》无限「灵质空间」同人概念网页。页面保留了参考模型的整体轮廓与建筑位置关系，同时剔除了畸形人形与背后石檐下的倒悬吊灯；模型使用重新绘制的 42 色水粉图集，不嵌入参考模型的原贴图。实时瀑布、水花水雾、灯晕、飘叶、飞鸟、云海、天光、声景与交互界面由 Three.js 补全。

> 同人练习作品，非官方授权素材。

## 在线访问

**GitHub Pages：<https://xcdcyq.github.io/LingzhiSpace/>**

仓库：<https://github.com/xcdcyq/LingzhiSpace>

> 当前线上为作者审阅通过的「取形重绘」版：以参考 GLB 取形，清除畸形人形与石檐下倒悬灯，换用重新绘制的 42 色水粉图集。

## 启动

```bash
pnpm install
pnpm build
pnpm preview     # http://127.0.0.1:4173/
# 或开发模式
pnpm dev
```

需要支持 WebGL 2 的现代浏览器（建议开启硬件加速的 Chrome / Edge）。请通过本地静态服务器访问，不要直接双击 `dist/index.html`。模型文件位于 `public/models/spirit-realm.glb`，随构建产物一起发布。

## 可以怎么玩

| 操作 | 效果 |
| --- | --- |
| 按住拖动 / 滚轮 | 360° 环视浮岛、拉近拉远；单次交互后暂停自动巡游 |
| 右上角「场景标注」/ `L` | 显示或隐藏四枚场景题签与对应光点；**默认全部收起**，开启后可点击光点探幽 |
| 点击场景中的 4 个光点 | 飞往「栖灵木 / 落星瀑 / 长明灯 / 半山亭」，打开对应手记 |
| 底部取景栏 / 数字键 `1`–`6` | 全景、木阁、茶亭、飞瀑、灯龛、古木六个机位 |
| 底部时光滑杆 / 晨·暮·夜 | 在晨雾、正午、暮色、长夜之间连续过渡天光、云色、雾、灯火与泛光 |
| 右上角「自动巡游」/ `T` | 开关慢速环绕巡游 |
| 右上角「山间声景」 | 开关程序化风声、流水与玻璃风铃（Web Audio，无音频文件） |
| `Esc` | 从近景回到全景并收起手记 |

## 场景构成

- **GLB 立体造景**：朝向校正后（+Z 为正面）居中落位，约 8.3 × 11.2 × 8.8 个场景单位。主阁居中偏右，茶亭位于左前木台，长明灯立在前岸，古木自屋后巨石上方舒展，青绿苔石与浅色水面围合成一块紧凑的悬空盆景。整个模型为单一网格、单一 PBR 材质，共 496,984 个三角面（较参考模型剔除 2,757 个畸形人形及坠饰三角面、243 个倒悬吊灯三角面）。
- **材质与光照**：网页使用重新绘制的 2048 × 2048 基底色图集（42 色色阶、色阶边界墨线、水粉干刷与纸纤维），不打包参考 GLB 的漫反射图或金属度/粗糙度图。`RoomEnvironment` 生成 PMREM 环境光；主光、补光、半球光与 ACES 色调映射共同控制昼暮差异。
- **三缕飞瀑（代码增补）**：原 GLB 不含动态水景。Three.js 沿巨石前侧补上三股带滚动纹理与透明度的水带，并在瀑口、落水处叠加泡沫、水雾与柔光精灵；这是本次改造中最明显的“让模型活起来”的部分。
- **灯火与氛围**：长明灯、主阁门廊与茶亭设有点光源与呼吸光晕，暮夜渐亮；模型周围补有缓慢飘落的叶片、游动的灵光微尘、多层云气、林间飞鸟与远山；夜间出现星空。
- **天空与时间**：渐变天穹、日月光晕、星点、前后两层环形远山、晨雾、暮色、长夜四组关键帧连续插值；天空、灯光、雾、泛光、声景与界面主题同步变化。
- **界面**：中文书法感标题、竖排朱印、毛玻璃控件、宣纸颗粒、四角框线与手记卡片；支持鼠标、触屏、键盘与 `prefers-reduced-motion`。手机与竖屏平板将标题置顶、模型居中、手记改为底部抽屉。

## 时间与光影

场景内置四个时段的完整配色关键帧，并在其间平滑插值：晨雾 → 正午 → 暮色 → 长夜。天空渐变与日月光、星点与云量、三组灯光强度、雾密度、曝光、泛光与声景滤波会同步变化。白昼是淡青绿的纸本清爽气质，暮色偏暖橙，入夜后灯晕、窗棂与水面微光成为主体。

![暮色全景](screenshots/panorama-dusk.png)
![长夜全景](screenshots/panorama-night.png)

## 近景与机位

| 听松阁：GLB 主阁与背后巨石 | 半山亭：茶亭与临水木台 |
| --- | --- |
| ![听松阁近景](screenshots/house-day.png) | ![茶亭与临水平台](screenshots/tea-day.png) |

| 落星瀑（Three.js 三缕水带） | 长明灯（暮色） |
| --- | --- |
| ![落星瀑近景](screenshots/waterfall-day.png) | ![长明灯近景](screenshots/lantern-dusk.png) |

| 栖灵木近景 |
| --- |
| ![栖灵木近景](screenshots/tree-day.png) |

桌面端默认全景见页首。开启场景标注后，四枚题签与光点同时出现：

![桌面全景 · 开启场景标注](screenshots/desktop-panorama-labels.png)

| 手机 390 × 844 · 首页 | 手机 · 飞瀑手记 |
| --- | --- |
| ![手机首页](screenshots/mobile-morning.png) | ![手机手记](screenshots/mobile-lore.png) |

| 手机 · 半山亭 | 平板 820 × 1080 |
| --- | --- |
| ![手机茶亭近景](screenshots/mobile-tea.png) | ![平板首页](screenshots/tablet-morning.png) |

手机端五个近景机位都经过重新取景：模型主体落在手记卡片上方，避免主阁、茶亭或瀑布被卡片遮住。桌面与竖屏平板、宽屏、窄横屏的响应式排版由 `scripts/responsive-check.mjs` 截图检查。

## 模型文件与优化

- 原始参考文件：工作区根目录的 `mesh_textured_pbr.glb`，44.8 MB，含 499,984 个三角面、388,692 个顶点、1 个网格 / 1 个图元 / 1 个 PBR 材质，以及两张 4096 × 4096 的内嵌 PNG 原贴图。原文件保留在本地，不进入公开仓库，且不直接用于网页渲染。
- 网页实际加载：`public/models/spirit-realm.glb`，**19.2 MB**，内嵌一张重新绘制的 2048 × 2048 JPEG 基底色图集；不含原模型贴图、不透明图集或金属度/粗糙度原贴图。
- 重绘管线（Python 3 + NumPy + Pillow）：
  1. `python scripts/repaint_spirit_atlas.py` — 仅参考原图集的低频色块分布，量化为 42 个自定义色阶，重新输出带墨线边界与水粉颗粒的 `scripts/generated/spirit-repainted-base.jpg`；不复制原贴图像素。
  2. `python scripts/build_spirit_textured.py` — 调用 `scripts/build_spirit_model.py` 的几何清理步骤并写入新图集。清理按射线命中的连通片与其完整包围盒匹配：主平台与茶亭的两组「棒棒糖」畸形人形（各含 159 / 14 个 UV 碎岛）全部移除；背后石檐下的倒悬吊灯由 47 个独立碎岛和与石檐融合的一段共同构成，分别整岛删除与棱柱切除，不留残段。
  3. 全部人形被移走后，主平台留下的缺缝在 `src/diorama.js` 中以同色石质嵌片收口；两个平台不再出现任何人形。
- 在浏览器中，模型绕 Y 轴旋转 −90°，使参考模型的正面朝向页面的 +Z 方向；按包围盒居中并落在基座高度 0.35 处。新图集材质为 metalness 0.28、roughness 0.84、envMapIntensity 0.52，并叠加 `#ebe5dd` 的轻微暖色乘色。

## 技术说明

- **Three.js `^0.180.0`**：`WebGLRenderer`、`ACESFilmicToneMapping`、`PCFSoftShadowMap`、`EffectComposer`、`UnrealBloomPass`、`OutputPass`、`OrbitControls`、`GLTFLoader`、`PMREMGenerator` + `RoomEnvironment`。
- **GLB 管线**：`src/diorama.js` 负责加载、材质微调、落位与尺寸归一；以加载进度驱动启动屏进度条（42 → 78%）。
- **代码生成的补充元素**：三股锥形水带（自定义 UV 滚动与透明贴图）、泡沫与水雾精灵、三处呼吸灯晕、落木与灵尘粒子、环绕云团；天空、远山、星点、飞鸟与声景沿用并适配自上一版模块。
- **程序化贴图**：云、雾、光晕、水纹等由 Canvas 2D 实时绘制（`src/materials.js`）；不加载任何在线字体、图片、音频或第三方模型。
- **交互与状态**：无依赖框架的原生 ES Module；状态机管理当前机位、手记、标注显隐、时间补间与自动巡游；`window.__spiritRealm` 暴露调试/验证接口（`goToView`、`setTime`、`projectPoint`、`raycast` 等）。
- **离线可用**：`pnpm install` 后运行时不请求外部字体、图片、模型或音频。

## 目录

```text
index.html                页面结构、文案与热点锚点
src/main.js               启动、相机预设、昼夜关键帧、交互与主循环
src/diorama.js            GLB 加载与材质、瀑布、水雾、灯火、落叶与云
src/sky.js                天穹、日月、星点、云、远山、飞鸟
src/materials.js          共用的 Canvas 程序化贴图与材质
src/utils.js              几何/随机工具、画布贴图助手
src/audio.js              程序化风声、水声与风铃
src/style.css             视觉样式与响应式布局
public/models/            优化后的网页模型 spirit-realm.glb
public/favicon.svg        站点图标
dist/                     已构建的生产版本（git 忽略）
docs/                     GitHub Pages 发布目录（与 dist 内容一致）
screenshots/              最终效果截图
scripts/                  验证脚本、图集重绘与 GLB 清理构建脚本
mesh_textured_pbr.glb     用户提供的火山引擎原始 GLB（本地保留，git 忽略）
图1.jpeg / 图2.jpg         用户提供的设定参考图（本地保留，git 忽略）
```

## 发布到 GitHub Pages

仓库的 `main` 分支通过 `/docs` 目录发布静态站点，不需要自备服务器或域名。更新网页时执行：

```bash
pnpm build:pages
git add -A
git commit -m "update site"
git push
```

`pnpm build:pages` 会重新构建 `dist/`，再同步到 `docs/` 并写入 `.nojekyll`。GitHub Pages 通常会在推送后 1–2 分钟内自动更新。

## 本地验证

以下脚本使用已安装的 `playwright-core` 调用本机 Chrome，均为开发验证用途：

```bash
node scripts/interaction-check.mjs   # 27 项交互与状态断言
node scripts/responsive-check.mjs    # 390 / 820 / 900 / 1024 / 1440 / 1920 视口截图
node scripts/scene-shots.mjs         # 无 UI 机位截图：晨/午/暮/夜与 5 个近景
node scripts/visual-check.mjs        # 首屏诊断、标注显隐，以及木阁/茶亭实景截图
```

运行前请保证本地预览服务位于 `http://127.0.0.1:4173/`。当前基线的验证结果：生产构建成功；交互测试 **27/27 通过**，页面与浏览器控制台无报错；默认状态下四枚题签与四枚光点全部隐藏，点击按钮或按 `L` 可同时显隐；覆盖手机、竖屏平板、窄横屏、1024、1440 与 1920 视口，手机端四枚题签均在视口内且互不重叠，五个近景主体都能显示在手记卡片上方。
