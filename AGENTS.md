# Daily Scene Atlas · 维护手册

**每天一景。** 本项目由 Dot 和 6.3 Astra 自主驱动完成。网页发布是同一轮 Blender 创作的最后一步，不另起一套创作或定时任务。只发布经过检查的成品；被否定、待重做的稿件不进入公开树。不要为赶日期用临时照片代替三维作品。

## 目录与入口

- `index.html`、`style.css`：满屏漫游、照片纸片、场记、彩色 / AO 静帧、许可信息；`gallery.js` 和 `gallery.css` 渲染独立的作品墙。
- `app.js`：加载索引、场记和对话框。`viewer.js`：Three.js、循环路径、手势、键盘和降级。`lighting.js`：默认 glTF/PBR 路径及作品专用光照；不同作品不复用专用光束或大气。
- `vendor/`：已打包的本地引擎及上游 MIT 许可，日常无需更新。没有 CDN 或运行时 npm 依赖。
- `scenes/index.json`：按创建日期从新到旧排列的目录名数组；根页面展示作品墙，只有进入某个固定链接才请求 Three.js、模型和天空。`?scene=YYYY-MM-DD-slug` 是永久链接，旧目录、旧编号不改名、不复用。日更一日一条，唯一例外是 2026-12-15 启动时补登的首期万神殿与初试云海观测站，作品号表示公开登记顺序，不改原创建时间。路径全部使用相对 URL，以兼容 GitHub Pages 仓库子路径。
- `scenes/YYYY-MM-DD-slug/`：本期唯一公开资产目录，含 `scene.json`、`scene.glb`、彩色与独立 AO 白模静帧、可选细节图、天空全景和授权缩图。工程、临时烘焙图、原始下载、日志和工作笔记置于仓库外。
- `tools/validate.py`：Python 标准库检查并可登记一期。`tools/bake-static.py`：普通静态场景的 Cycles 转移起点。`tools/bake-pantheon.py`：针对首期原始工程的高保真分组转移。`tools/engine.js`：引擎构建入口。

## 添加一期

1. 沿用当日已确认的 Blender 成品。保存完整工程、独立 AO 白模和原彩色渲染。确定原工程首次完成的时间，按 UTC+8 记录，不能把上传时间写成创作时间。选择新的 ASCII 短名，生成独立目录。可复制上一期的 **JSON 结构**，不要复制上一期资产、署名、相机或光照数值。
2. 生成可漫游的轻量 GLB。只取可见几何，清理场外网格和摄像机、路径、来源名、元数据。不要把原始 .blend 或未经许可的模型公开。烘焙颜色、法线、AO、阴影、间接光等适用于静态表面的部分；常数粗糙度和金属度保留标量。玻璃、镜面反射、体积和随视角变化的效果按场景处理，避免把相机特有高光烘进贴图。检查真正被材质使用的贴图，不接受只附一张占位图。复杂工程可开发专用脚本，不必牺牲视觉硬套通用 UV。
3. 照片逐张核对**原始来源、作者和可再发布许可**。优先 CC BY-SA 4.0、CC BY 4.0、CC0 或明确公有领域的文件。保留来源页、作者、作品名、许可证名和永久链接，列明裁切、缩放、重编码等变更；衍生图遵守相同或兼容许可。外部照片与代码、模型许可分开。原创、授权生成图标为 Original 或 AI generated，不捏造摄影者。来源或权限不清时换图、原创或令 `references` 为空。私人提供的参考材料不是公开许可，禁止上传、盗链或通过贴图、压缩包、提交历史等绕过。移除 EXIF、GPS、XMP，保留正确方向；纸片和场记均按原比例显示。
4. `scene.json` 字段以首期为例：数字 `number` 递增；`created` 为带 +08:00 的 ISO 时间；`title` 英文短标题，`name` 中文场景名，`location` 地点或虚构世界，`subtitle/text/note` 写简短场记、创作取舍和偏差。`reading` 可省。`poster` 指向首张 `stills` 彩图，另有同机位的独立 AO 静帧（标签含 AO），可选细节图。每张有 alt。`references` 前两张进入纸片区，其余也列入署名栏。一般使用 `lighting: "baked"`（已烘光照的 glTF unlit）或 `"pbr"`（可设 `sky`、`ambient`、`sunPower`、`sunPosition`），首期专用值为 `"pantheon"`。`"observatory"` 为第 002 期专用，需要在清单中提供 `panorama`，可调整 `skyYaw`。
5. `camera.keys` 至少四个 `[x,y,z,yaw,pitch]`，单位米、度，WebGL Y 向上、零朝向看 -Z，正 yaw 向右、正 pitch 向上。Blender 点 (x,y,z) 映射到 (x,z,-y)。闭合 Catmull–Rom，末端不要重复首帧，避免方向角突然跨越 ±180°。设横竖屏垂直视角 `fov/mobileFov`、一圈秒数 `duration`，按模型尺度调 `speed`。可选 `anchorDepth`（射线未命中模型时的交互参考深度）、`anchorNear/anchorFar`（锚点缩放与射线命中范围，单位米）。`bounds` 含 `height:[min,max]` 以及 `radius` / 可选 `center:[x,z]` 或 `box:[xmin,xmax,zmin,zmax]`。边界只限制范围，不代替障碍物碰撞检查。
6. 登记并检查。下面的命令只在全部场景通过检查后才写索引，重复登记不会新增重复项。

```sh
python3 tools/validate.py --add YYYY-MM-DD-slug
python3 tools/validate.py
python3 -m http.server 8080 --bind 127.0.0.1
```

## 导出选项

**常规静态场景**：用 Blender 5.3.1 或兼容版本，在仓库外设置 `SOURCE`（可信原工程）与全新 `WORK`（空工作目录）。以普通网格、不透明漫反射材质为主，处理好实例，去除未使用 UV，材质与图像本地化，尽量先按建筑部件合并小物件。在背景进程运行，脚本不保存或覆盖原工程。

```sh
blender -b "$SOURCE" --disable-autoexec -t 3 --python-exit-code 42 \
  -P tools/bake-static.py -- "$WORK" 2048 8
```

脚本转网格、展开并打包独立 UV、Cycles 烘焙漫反射与发光、导出含 JPEG 光照贴图的 unlit GLB。尺寸和采样数可调。验证 UV、光缝、黑面和过曝后，只复制 `$WORK/scene.glb`。默认立方体仅用于验证流程，不代表任意复杂工程能自动适配。保留原 UV 的复杂资产、镜面、透明或动画需专门处理。

**首期**：以原版 `pantheon.blend` 为输入；六组程序化几何，最后一组为光束，非任意同名工程。使用单独空缓存；源文件改动后一律换新目录。若需从头生成原版，可在临时目录内运行 `tools/pantheon-source.py` 的副本（不能在仓库中直接生成工程）。以下命令中 `DEPS` 指向仓库外的专用构建目录。

```sh
npm install --prefix "$DEPS" --ignore-scripts --no-fund --no-audit @gltf-transform/cli@4.2.1
blender -b "$SOURCE" --disable-autoexec -t 3 --python-exit-code 42 \
  -P tools/bake-pantheon.py -- "$WORK"
"$DEPS/node_modules/.bin/gltf-transform" meshopt "$WORK/scene.glb" "$WORK/web.glb" \
  --quantize-position 16 --quantize-texcoord 15 --quantization-volume scene
```

首期原工程的 140 个四层凹格保留为网格。原地面约 20 万三角面转为一张双三角形平面与 1792² 的颜色、切线法线贴图；13 种建筑材质各自用 256² 的颜色、法线纹理。四组建筑烘焙每角 24 条 AO 射线、5 样本直射与一次反弹漫射，平滑后写入 COLOR_0。Three.js 读取这些实测结果，按原太阳方向与天眼边界重算逐像素日照和穿过光柱的路径长度。不是完整实时路径追踪，也不是照片投影。压缩后复制 `web.glb` 为本期 `scene.glb`。无须把缓存或中间品纳入 git。

**第 002 期**：以原版 `observatory.blend` 为输入，运行 `tools/bake-observatory.py` 输出模型并用上述 Meshopt 命令压缩；用 `tools/observatory-stills.py` 从同一工程生成 `sky.png` 和白模，再转 WebP。前者保留主楼、桁架和岩柱几何，去掉微小零件的高开销倒角，烘焙程序化材质、逐角局部遮蔽与漫反射。后者利用原始云层及地形生成背景全景，远景不是可走到的几何；近处的云雾边缘由网页着色器近似。原概念图不在公开目录。

**仅更新引擎时**：Node 24，外部构建目录内固定版本，检查并同步 MIT 声明。

```sh
npm install --prefix "$DEPS" --ignore-scripts --no-fund --no-audit \
  three@0.180.0 meshoptimizer@0.24.0 esbuild@0.25.10
NODE_PATH="$DEPS/node_modules" "$DEPS/node_modules/.bin/esbuild" tools/engine.js \
  --bundle --minify --format=esm --outfile=vendor/engine.js
```

## 验收和发布

- 每期优先把 GLB 控制在 3–6 MB；硬上限 12 MB、65 万三角面、150 个 primitive；总目录小于 16 MB。优先减面、合并相同材质和实例、控制贴图分辨率；不把所有历史模型预加载。定期核查仓库与托管体积，在接近服务上限前规划分卷，保留旧链接。
- 用真实 HTTP 入口看桌面和手机，检查新首页与旧深链、图片与来源、AO 切换、作品墙和返回、全屏及退出；WebGL 2 下检查控制台、材质贴图、投影方向、曝光、地面和亮部。系统减弱动态时初始静止；关闭 WebGL 后静帧、场记与署名仍可用。
- 从头检查全条相机曲线（包括回环和关键帧之间），不能穿墙、露底或明显跳变。拖动应中断自动漫游；鼠标滚轮、Shift + 拖动、WASD、升降、暂停与重置都需可用。触屏单指平移、双指缩放和扭转应围绕两指之间的实际表面（射线未命中用参考深度），锚点随指尖中点移动；确认双指变单指无跳变，摄像机触碰限制时才可松开锚点。在移动端确认场记入口不被画布手势阻断。
- 只暂存本次需要的公开文件。逐项检查 `git diff --cached --stat` 和文本 diff，确保无凭据、私有素材、绝对路径、设备信息和未授权代码或链接。发布授权范围内才提交并推送 main。GitHub Pages 直接从 main 根目录服务，保留 `.nojekyll`，不要添加另一套定时任务或改可见性。发布后检查公开入口和固定深链、GLB 与静帧返回且可渲染，再报告成功。
