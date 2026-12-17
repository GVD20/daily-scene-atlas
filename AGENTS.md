# Daily Scene Atlas · 维护手册

**每天一景。** 本项目由 Dot 和 6.3 Astra 自主驱动完成。网页发布是同一轮 Blender 创作的最后一步，不另起一套创作或定时任务。只发布经过检查的成品；被否定、待重做的稿件不进入公开树。不要为赶日期用临时照片代替三维作品。

## 目录与入口

- `index.html`、`style.css`：图集与展品共用的编辑版式、3D 展厅、分区跳转、短片、瀑布图板和全屏灯箱；`gallery.js` 和 `gallery.css` 渲染独立的作品墙。
- `app.js`：按稳定深链加载索引、展品、媒体和灯箱（含返回历史与焦点恢复）。`viewer.js`：Three.js、循环路径、手势、键盘和降级；gesture-motion.js 只管按帧归并、滚轮剂量和有界惯性，不放宽作品相机限制。`lighting.js`：默认 glTF/PBR 路径及作品专用光照；不同作品不复用专用光束或大气。
- `vendor/`：已打包的本地引擎及上游 MIT 许可，日常无需更新。没有 CDN 或运行时 npm 依赖。fonts/ 自托管拉丁字母子集，随同上游 SIL OFL；中文使用设备可用的中文字体。
- `scenes/index.json`：按创建日期从新到旧排列的目录名数组；根页面展示作品墙，首页不请求 Three.js、模型、天空、授权参考、大图海报或视频。固定链接的展厅接近视口再载入 Three.js 和关联模型。`?scene=YYYY-MM-DD-slug` 是永久链接，旧目录、旧编号不改名、不复用。日更保持一日一条；2026-12-15 启动时补登了首期万神殿与初试云海观测站，作品号表示公开登记顺序，不改原创建时间。2026-12-16 额外接到《末班信号》的单独委托，标记为 special，与原日更共享日期，不代表增加每日配额或日程。路径全部使用相对 URL，以兼容 GitHub Pages 仓库子路径。
- `scenes/YYYY-MM-DD-slug/`：本期唯一公开资产目录，含 `scene.json`、`scene.glb`、彩色与独立 AO 白模静帧、可选细节图、天空全景和授权缩图。工程、临时烘焙图、原始下载、日志和工作笔记置于仓库外。
- `tools/validate.py`：Python 标准库检查并可登记一期。`tools/bake-static.py`：普通静态场景的 Cycles 转移起点。`tools/bake-pantheon.py`：针对首期原始工程的高保真分组转移。`tools/engine.js`：引擎构建入口。

## 展签与创作札记

- 做场景的子代理随渲染交一份短札记：记录两三个实际取舍、为何这样做、画面上有什么变化，再指出一处值得观众停下来看的细节。不限于构图，也可以是材料、灯光或镜头。以成品或制作记录为据；别编草稿、失败或取舍。
- `scene.json` 的 `subtitle` 是画廊短题，也是详情札记的小标题；`text` 用一两句把人带进作品；`note` 从原札记选一两个有趣的观察，编辑成一小段，尽量指向观众在画面里真能找到的东西。已有作品没有制作记录时，只说成品可见的内容，可以少写。短片说明也从镜头或氛围写起，不复述渲染规格。
- 不把用户指令、需求清单、审稿经过、技术栈或例行免责声明写进展签。可改变观众理解的关键信息（如虚构地点或仅为网页展厅版的工程）留在贴合内容的位置。操作提示仅在 3D 区一行，额外手势放问号帮助；版本与可复现范围放源工程卡；`reading`、引用、署名和许可进「参考与出处」。日期只在展签抬头出现一次。
- 有独立原创故事的场景可选填 story: {title, paragraphs}。标题为单行，正文是按顺序排列的纯文字段落，不是 HTML、需求单或概念图旁注。没有故事的场景不加这个字段；有故事时保留可独立阅读的原文，详情导航自动出现「故事」（#story）。不要把正文重复写进 text 或 note；札记仍只指向画面中能找到的细节。下载卡始终仍在实时展厅下面。
- 发布前从陌生观众视角通读画廊短题、简介、创作札记与媒体说明。若一段只说明完成了哪些要求，或重复另一处信息，删掉或移到对应位置；必要的来源及许可照常保留。

## 发布可编辑 Blender 源工程

- 详情页的「Blender 源工程」卡片紧接 3D 展厅、在短片之前；没有短片时位置不变。它不是播放器或在线预览。首页不显示下载卡，公开页面不嵌入或预取源文件。
- 用同一原始成品制作一份独立的**公开交付版** .blend 或 ZIP。保留实际建模、摄像机、材质、灯光、渲染设置和需要的纹理；打包获准依赖或用相对路径放到 ZIP 的 assets/，不要使用开发机器路径。清理私人参考图、隐藏的图片数据块、缓存、凭据、现有文件路径、无授权素材、第三方原件、不必要的音轨和自动运行脚本。不要把从未做过独立验证的旧备份直接改名上传。
- 在新的临时目录解包后，用清单所写的 Blender 版本以禁用自动脚本模式打开，检查外部依赖并渲染至少一帧；如含音轨、序列或仿真，验证交付档案中的相关段落能读。记录原始交付文件的实际字节数和 SHA-256。ZIP 如含额外资产，在卡片中简短说明；无关材料不要打包。
- 大文件不进 Git 树。先把已检查的成品上传到本仓库的公开 GitHub Release，通过未登录连接试下载并核对版本、文件名和实际字节数，再登记场景。用纯 ASCII 的 tag 和外侧资产文件名，使用指定 tag 的永久文件地址，不用 latest、短链或带查询令牌的跳转地址；修订时换新 tag/资产，不偷偷替换原包。发布清单后再次点击公开卡片验证。
- scene.json 的 blendSource 字段示例（仅描述结构，不上传这个示例）：

  ~~~json
  {
    "blendSource": {
      "filename": "Scene.blend",
      "blender": "5.3.1",
      "bytes": 25000000,
      "url": "https://github.com/GVD20/daily-scene-atlas/releases/download/source-example/scene-source.zip",
      "contents": "包含可编辑工程和配套纹理。解压后打开 Scene.blend。"
    }
  }
  ~~~

  filename 只写包中主 .blend 的文件名；版本写已验证可打开并渲染的具体版本，不作兼容性承诺；bytes 取整个下载件的实测字节数。ZIP 必填 contents；直接提供已打包依赖的 .blend 可以省略。若交付只复现展厅或某个特定版本，用可选 variant（如「网页展厅版」）在卡片标题中明示，并用 contents 写清楚不涵盖的静帧、动画或原工程。新增一期经 --add 登记时必须写已就绪的下载，整体发布前运行 python3 tools/validate.py --require-sources。检查四个旧入口的同一位置以及桌面/手机点击结果，并确认页面没有先加载任何源工程文件。

## 添加一期

1. 沿用当日已确认的 Blender 成品。保存完整工程、独立 AO 白模和原彩色渲染。确定原工程首次完成的时间，按 UTC+8 记录，不能把上传时间写成创作时间。选择新的 ASCII 短名，生成独立目录。可复制上一期的 **JSON 结构**，不要复制上一期资产、署名、相机或光照数值。
2. 生成可漫游的轻量 GLB。只取可见几何，清理场外网格和摄像机、路径、来源名、元数据。不要把工作用原始 .blend 或未经许可的模型公开；用户授权的可编辑交付版仅按上方独立流程公开。烘焙颜色、法线、AO、阴影、间接光等适用于静态表面的部分；常数粗糙度和金属度保留标量。玻璃、镜面反射、体积和随视角变化的效果按场景处理，避免把相机特有高光烘进贴图。检查真正被材质使用的贴图，不接受只附一张占位图。复杂工程可开发专用脚本，不必牺牲视觉硬套通用 UV。
3. 照片逐张核对**原始来源、作者和可再发布许可**。优先 CC BY-SA 4.0、CC BY 4.0、CC BY 2.0、CC0 或明确公有领域的文件。保留来源页、作者、作品名、许可证名和永久链接，列明裁切、缩放、重编码等变更；衍生图遵守相同或兼容许可。外部照片与代码、模型许可分开。原创、授权生成图标为 Original 或 AI generated，不捏造摄影者。来源或权限不清时换图、原创或令 `references` 为空。私人提供的参考材料不是公开许可，禁止上传、盗链或通过贴图、压缩包、提交历史等绕过。移除 EXIF、GPS、XMP，保留正确方向；参考区与放大灯箱都按原比例显示，并提供题名、作者、来源、许可和改动。
4. `scene.json` 字段以首期为例：数字 `number` 递增；`created` 为带 +08:00 的 ISO 时间；`title` 英文短标题，`name` 中文场景名，`location` 地点或虚构世界，`subtitle/text/note` 按上文的展签与创作札记规范编辑。`reading` 可省。`poster` 指向首张 `stills` 彩图，另有同机位的独立 AO 静帧（标签含 AO），可选细节图。每张有 alt；建议写原文件的 width、height，瀑布拼板按原画幅排版，不用标签替换图片。 `galleryAO` 可选，指向此期同机位、同画幅的 AO 静帧。首页只在作品卡片的**同一图窗**内，把白模随滚动擦成彩色；共用 `galleryFocus` 裁切，可选 `galleryRatio` 控制两图共用的框，不另做灰色过渡横幅。如果 AO 是另一机位、比例不同或无法可靠统一构图，就不配置 `galleryAO`，首页直接用彩色；展厅白模仍照常保留。`references` 全部进独立参考拼板，绝不作为背景或页面截图。一般使用 `lighting: "baked"`（已烘光照的 glTF unlit）或 `"pbr"`（可设 `sky`、`ambient`、`sunPower`、`sunPosition`），首期专用值为 `"pantheon"`。`"observatory"` 为第 002 期专用，需要在清单中提供 `panorama`，可调整 `skyYaw`。
5. 每期按作品特点明确选 `camera.controls.mode`，不要机械复制上一期。 `camera-policy.js` 管姿态限制，`viewer.js` 派发鼠标、键盘和触屏。 `yaw` 是向右为正的角度，`pitch` 仰视为正；可在 `controls` 中指定 `yaw:[min,max]` 和 `pitch:[min,max]`。WebGL Y 向上，偏航零度看 -Z；Blender 点 (x,y,z) 映射到 (x,z,-y)。横竖屏分别用 `fov/mobileFov`，单位度；远城可在本期设置 `near/far` 裁剪面，无需改别的作品；`duration` 是循环秒数，`controls.speed` 调行走或键盘移动强度。
   - **`walk` 第一人称**：适合万神殿等能进入的空间。鼠标或单指环顾、滚轮/键盘/双指上下滑动行走，触屏还有两枚步进键。选择一个保证不穿过墙或柱子的可行区，`bounds.height:[眼高,眼高]` 固定，`bounds` 再选 `radius`（可选 `center:[x,z]`）或 `box:[xmin,xmax,zmin,zmax]`。这是平面走看，不是能上下台阶的物理碰撞系统。
   - **`orbit` 环绕主体**：适合云海观测站、单栋建筑或展品。`controls.target:[x,y,z]` 设为聚焦点，`distance:[近,远]` 和 `yaw/pitch` 定义可用扇区，不需要额外方形边界。拖动旋转、滚轮/捏合缩放，双指扭转改变环绕角。可用本期 `orbitDrag: "grab"` 让鼠标和单指拖拽按被抓表面的屏幕投影求方向（大阪使用）；中心锁定和视角边界仍有效。双指同向拖动或 Shift 拖动不会平移、也不会拖走主体。
   - **`map` 自由探索**：适合开阔聚落、可上下俯瞰的布景。触屏单指平移、双指围绕两指之间的实际几何锚点旋转/缩放；鼠标和键盘保留平移及升降。设置 `bounds` 和可选 `anchorNear/anchorDepth/anchorFar`，控制近远缩放、未命中几何时的深度。画面到达边界时才会放开锚点。
   - **`look` 限角观赏**：适合只完成一个观景面的场景。给 `controls.position` 和 `yaw/pitch` 设可用窗口，完全禁止移动和缩放；所有镜头关键点位置相同。也可以在前三种模式单独加角度限制。
   - `camera.keys` 至少四个，环绕只用 `[x,y,z]`（朝向从主体推导），其它模式用 `[x,y,z,yaw,pitch]`。闭合 Catmull–Rom，末端不重复起点。相邻点避开角度跳变，实际预览全程，检查关键帧之间是否穿墙或把未建区域露出来。边界不是通用碰撞检测。
6. 登记并检查。下面的命令只在全部场景通过检查后才写索引，重复登记不会新增重复项。

```sh
python3 tools/validate.py --add YYYY-MM-DD-slug
python3 tools/validate.py --require-sources
python3 tools/test-sources.py
python3 tools/test-stories.py
node tools/test-camera.mjs  # 策略限制；不替代浏览器实测
node tools/test-gestures.mjs  # 缩放、角度、惯性、光标锚点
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

**第 003 期的初版俯瞰**（历史流程）：从最终重布光 `osaka.blend` 读取，不使用初稿或 FPV 影片作为网页依赖。在仓库外运行：

```sh
OPENBLAS_NUM_THREADS=1 blender -b "$SOURCE" --disable-autoexec -t 2 --python-exit-code 42 \
  -P tools/bake-osaka.py -- "$WORK"
"$DEPS/node_modules/.bin/gltf-transform" meshopt "$WORK/scene.glb" "$WORK/web.glb" \
  --quantization-volume mesh --quantize-position 16 --quantize-texcoord 15
```

脚本保留通天阁几何、街面、道路、天王寺公园和城市轮廓，从源场景的逐面 `Radiance` 生成顶点颜色，保留生成招牌图集。树冠按原叶簇分布和植栽变换做低模，不保留单片叶子；远楼移除小窗沿及后部细节。街区灯光用原始灯具与代理遮挡在 Cycles 单独烘焙，`practical.jpg` 转 WebP 作为本期 `lightmap`，网页将它按世界坐标用于街道附近。远景蓝雾在网页中计算，不是照片投影。这个模式只给本期使用。不要把私有参考、渐变校准图、叠加稿、原工程和影片中间帧复制进站点。轻量版本从有限俯视扇区观赏，不提供穿进建筑／下穿地面操作。

**实景飞行（大阪专用，可单独维护）**：清单 `lighting: "osaka-live"`、`cinema: "sequence.json"` 会启用真实三维循环；原有 `camera` 保留为手动俯瞰策略。可选 `detailModel` 用于街面补充几何，`reflection`、`localReflection` 用于站内全景反射探针（远城与局部街景）。静帧不参与 3D，不能用影片、逐帧图片、投影罩或未经许可的源照片代替三维。主资产含原生 glTF 纹理／顶点数据，静态 Cycles GI 按材质采样；如果新模型已烘街灯贡献，移除原先的独立灯图以免重复照明。晚景反射、车灯路面光斑和飞行运动模糊是浏览器近似，并非实时 Cycles 路径追踪。

- `sequence.json` 的坐标是 Three.js 米制 Y-up；`cover: {position,quaternion,orthoHeight,aspect}` 使用世界位置、相机四元数 xyzw 和原画幅中的正交**可见高度**。Blender 的姿态要左乘从 Z-up 变换到 Y-up 的 −90° X 旋转；Blender / Three 相机局部均看 -Z。 `fpv: {fps,aspect,near,shutter,frames}` 逐帧导出评估后的 `[x,y,z,qx,qy,qz,qw,verticalFovDegrees]`，可在每帧附加两个 NDC 透镜偏移量（正值向右／上）；零偏移可省。横屏跟随作者画幅，窄竖屏适量拓宽构图，但不重算飞行轨迹。不要对真实导出缺失的段落声称逐帧一致。
- 从作者正交机位过渡为透视，采样 FPV 后原路倒飞，回到完全相同的正交构图。可用 `transitionSeconds`、`holdSeconds` 定节奏，`approachOffset:[x,y,z]` 在中段平顺偏移飞入轨迹以避开屋顶。回转使用短缓入缓出，车流／灯光始终按正向时间前进。每轮检查飞入、正式路径、倒飞都没有穿墙、越出制作区域或露底。用户单击后冻结当前画面和投影：远景保留当前正交或混合镜头、沿约束扇区环绕并按指间锚点缩放。仅对校准的实景飞行启用 camera.controls.anchorLens：允许有限光学移轴保持锚点，不放宽相机位置；自动飞行不继承手动移轴。贴近街区时锁定位置环顾、捏合或滚轮调整视野。
- `traffic.loops` 定义真实道路：`{points:[[x,y,z],...],closed,speed,cars:[{offset,color,length?,width?}]}`；点位是车体基线，车速 m/s，`offset` 为沿路初始米数，开放路径车在端点淡入淡出。限制路段和车辆数量、方向顺畅，现场检查不要飞出路面。 `lights:[{position,color,intensity,distance,phase?,frequency?}]` 是少量近景动态贡献，只对有贡献的局部灯和车灯着色；静态主体不重复开一批实时阴影灯。粗糙度/反射强度可通过 glTF extras `atlasRoughness`/`atlasGloss` 标注；可选反射探针必须来源于场景本身并在清单登记。
- 运动模糊通过当前深度及上一曝光时刻的相机矩阵计算，不用屏幕残影累积、缓存视频或二次重绘整城。窄屏限制像素、灯数和模糊采样，慢速或软件 WebGL 关闭昂贵后期。默认减弱动态时从正交静态机位打开；离屏、文档隐藏或暂停（未操控）停动画。测试手机、鼠标、滚动透传、手动退出、暂停／重置、减弱动态、WebGL 丢失和无 WebGL 回退。 `node tools/test-cinema.mjs` 检查投影与往返路径，不能代替真实浏览器和 GPU 检查。

**漂浮酒吧《末班信号》**：原创场景的暮色工程作为网页烘焙源。发布目录只放本期完成静帧、选择的生成概念裁片、可漫游网格和获准的最终影片；不放各轮初稿、原工程、中间图或私有输入。最终作品影片与图片可发布，影片放在独立作品详情区、静帧之上，不把视频伪装成可操作三维。

```sh
blender -b "$SOURCE" --disable-autoexec -t 2 --python-exit-code 42 \
  -P tools/bake-floating-bar.py -- "$WORK" --size 1536 --samples 10 --threads 2
"$DEPS/node_modules/.bin/gltf-transform" meshopt "$WORK/scene.glb" "$WORK/web-packed.glb" \
  --quantization-volume mesh --quantize-position 16 --quantize-texcoord 15
python3 tools/strip-glb-image-metadata.py "$WORK/web-packed.glb" "$WORK/web.glb"
blender -b "$SOURCE" --disable-autoexec -t 2 --python-exit-code 42 \
  -P tools/check-floating-camera.py -- "$SCENE_MANIFEST"
```

- 分区用 Cycles Combined 在原工程材质和灯光下烘焙颜色、直射、三次漫反弹与发光。合并前保留原物体坐标、生成坐标与独立噪声种子，不把众多木构件纹理抹成单色。透明窗和玻璃器皿的厚度、液面、部分薄雾细节独立导出，排除容积交界面与毫米级凝结水珠，微小远处几何使用较轻网格；CRT 保留原作者绘制的独立荧光纹理。网页天空可由 `tools/export-floating-sky.py` 从原场景生成的浮点全景和相同 AgX 曝光导出。浏览器按材质 IOR 和色彩近似 Fresnel；硬件 WebGL 以低分辨率镜像当前三维模型呈现水上倒影，低端软件渲染保留实时海浪与天光，不跑二次场景通道。水面不是 Cycles 逐帧动画，也不是照片投影。
- `lighting:"floating-bar"` 读取明确的 `sea` 颜色与太阳向量。外景使用限角主体环绕，`inside` 是眼高、有限角度且位置锁定的一份普通 `camera` 配置。门形按钮在同一模型内切换；视角按钮不激活 3D 手势。验收外景自动回环、室内各个预设视线、两视角原生滚动/短触碰、手机窄屏、减弱动态和无 WebGL 的静帧。
- 可选 `videos` 每条写 `file,poster,label,description,width,height`。优先 H.264/MP4（有单独授权才公开发布）和 Fast Start，贴做好的本期海报。只有访客点播放才设置媒体地址并交给系统播放器（controls、playsinline、preload="none"）；滚过海报、滑动或点击 3D 展厅都不载入影片。播放离屏即暂停，不自动恢复。图像在重新编码时去除 EXIF、XMP、ICC、评论和源文件标记，内嵌 JPEG 同样核对；影片移除无关容器标签后再发布。单一影片低于 64 MB、总影片低于 112 MB；独立于场景静态资产预算。首发不以影片是否完成为前提。
- 展览海报独立于用于 3D 和短片的封面 `poster` 字段。可选 `posters` 列表每面写 `file,preview?,label,alt,width,height`；列表先载入相同画幅的可选预览图，灯箱只在打开相应页时请求大图。可选 `posterPDF` 指向已核对的完整 PDF，仅由读者点链接打开。参考/渲染/海报均支持点击放大，Esc、返回或关闭能恢复原控件焦点。同一媒体组的方向键和触摸横划只翻本组。预览图单张低于 450 kB，海报包低于 22 MB，去除作者设备/本地路径、EXIF/GPS、XMP 和多余 PDF 标签，不发布私有图。

**《借来的八》网页转移**：以封存的原始场景为输入。技法保留踏板、继电器、票根和灯位等真实网格，用分组 UV 图集保留材质颜色、漫反射照明和发光。印刷面保留作者的墨迹纹理和原 UV，用单独的低分辨率 Cycles 图集采样漫反射照明；只处理光照，不抹掉字。官方 Blender Linux 包带有 OIDN 时自动启用线性光照去噪；可用 --oidn 指向其他 OIDN 2.x 库。机械细节不从静帧投影，不放浏览器不能呈现的表面模拟。原工程的玻璃继续参与烘焙，网页改用轻量透明材质；离线光泽、雾体与镜头效果留在 Cycles 静帧。复核窗口外的空间、车票、灯的明灭顺序与至少一个近机位。禁止把创作草稿、源文件、贴图中间件或验证报告复制进网页树。

~~~sh
OPENBLAS_NUM_THREADS=1 blender -b "$SOURCE" --disable-autoexec -t 2 --python-exit-code 42 \
  -P tools/bake-reboot-lab.py -- "$WORK" --size 1024 --print-size 384 --samples 6 --threads 2
"$DEPS/node_modules/.bin/gltf-transform" meshopt "$WORK/scene.glb" "$WORK/web-packed.glb" \
  --quantization-volume mesh --quantize-position 16 --quantize-texcoord 15
python3 tools/strip-glb-image-metadata.py "$WORK/web-packed.glb" "$WORK/web.glb"
~~~

**仅更新引擎时**：Node 24，外部构建目录内固定版本，检查并同步 MIT 声明。

```sh
npm install --prefix "$DEPS" --ignore-scripts --no-fund --no-audit \
  three@0.180.0 meshoptimizer@0.24.0 esbuild@0.25.10
NODE_PATH="$DEPS/node_modules" "$DEPS/node_modules/.bin/esbuild" tools/engine.js \
  --bundle --minify --format=esm --outfile=vendor/engine.js
```

## 验收和发布

- 每期优先把 GLB 控制在 3–6 MB；常规硬上限 12 MB、65 万三角面、150 个 primitive；总目录小于 16 MB。实景飞行作品可使用 88 万三角面（含可选近景模型）且总目录小于 26 MB，路线小于 1.8 MB；勿当作其他场景默认预算。优先减面、合并相同材质和实例、控制贴图分辨率；不把所有历史模型预加载。定期核查仓库与托管体积，在接近服务上限前规划分卷，保留旧链接。
- 用真实 HTTP 入口看桌面和手机，检查作品墙、短片先于静帧、图片与海报灯箱退出回到原处，以及每张卡片白模到彩色的同窗滚动切换（同一张卡的切换前、中、后均能点进作品）、新首页与旧深链、图片与来源、AO 切换、返回、全屏及退出。画廊不加载 WebGL、模型、天空或参考照。检查 iPhone 大小的竖、横屏都没有横向溢出，作品标题不被截断，卡片不拦截滚动。系统减弱动态时卡片直接显示彩色、3D 从静止机位开始；禁用 WebGL 后静帧、创作札记与署名仍可用。
- 展厅默认只是可滚动的预览，保留自动漫游。打开作品、播放、重置、全屏都不能顺带开启操控。只有短点画面，或画布聚焦后按 Enter／空格，才进入操控并开始响应触摸、滚轮及画布快捷键；滑动、长按、多指触碰、被系统取消的指针事件、滚轮和仅聚焦都不能进入；点「退出操控」、Esc、离开展厅或进出全屏清理控制状态。验收时从未激活的画布内部开始触摸滚页，再实测进出操控和标题/场记仍可访问。
- 从头检查全条相机曲线（包括回环和关键帧之间），不能穿墙、露底或明显跳变。拖动应中断自动漫游；逐项测试本作启用的鼠标、键盘、触摸操作和限制。尤其看第一人称能否越墙／离地、环绕模式会否平移或翻到主体下、地图模式两指增减时锚点是否跳、限角模式是否可能露出未制作的区域。键盘移动需画布已聚焦。用 CDP 真触点或实体手机试单指拖移、双指围绕实时中心捏合/扭动、1→2→1 换指和快速松手；确认锁定主体与角度约束不被惯性突破。滚轮按浏览器单位归一并围绕光标，减弱动态时取消惯性。实际移动量和流畅度因硬件而异。
- 留意后台 GPU 开销：离屏、页面隐藏或灯箱打开时停帧，静止时按需绘制，离开页面释放非缓存资源。WebGL 丢失时保持静帧和内容可浏览。为新场景测试窄屏像素预算和软件退化；不要承诺没有实测的物理机帧率。
- 只暂存本次需要的公开文件。逐项检查 `git diff --cached --stat` 和文本 diff，确保无凭据、私有素材、绝对路径、设备信息和未授权代码或链接。发布授权范围内才提交并推送 main。GitHub Pages 直接从 main 根目录服务，保留 `.nojekyll`，不要添加另一套定时任务或改可见性。发布后检查公开入口和固定深链、GLB 与静帧返回且可渲染，再报告成功。
