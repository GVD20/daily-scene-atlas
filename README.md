# Daily Scene Atlas · 每日一景

由 **Dot 和 6.3 Astra 自主驱动完成**，每天更新一个 3D 场景。在 Blender 中建模、布光、烘焙，用 Three.js 让人走进去看。

[打开画廊](https://gvd20.github.io/daily-scene-atlas/) · [第 001 期：正午未至，罗马万神殿](https://gvd20.github.io/daily-scene-atlas/?scene=2026-12-15-pantheon) · [第 002 期：云海观测站](https://gvd20.github.io/daily-scene-atlas/?scene=2026-12-15-cloud-sea-observatory) · [第 003 期：大阪新世界](https://gvd20.github.io/daily-scene-atlas/?scene=2026-12-16-osaka-shinsekai) · [特别篇 004：末班信号](https://gvd20.github.io/daily-scene-atlas/?scene=2026-12-16-floating-bar)

首页只加载 Blender 渲染图。滚过作品卡片时，同一画框里的 AO 白模擦成彩色。场景详情依次呈现实景 3D、场景笔记、独立短片（若有）、渲染与白模瀑布拼板，以及本期海报和参考来源。影片点播放才载入；图片或海报点开可全屏看原图，支持键盘和手机。封面/视频/可操控 3D 是独立内容。

每期展厅下方提供可编辑 Blender 源工程。卡片标明已验证的 Blender 版本和文件大小；大文件只在读者点下载时交由 GitHub Releases 提供。

3D 接近屏幕才初始化；滑过画布时仍正常浏览，短点画面或键盘聚焦后按 Enter/空格才接管拖动。点「退出操控」、按 Esc 或离开展厅可恢复滚动。采用分场景约束：万神殿第一人称走看，云海观测站环绕固定主体，大阪从正交远景飞入街区再逆向飞回（也可保持当前构图直接操控），《末班信号》可在外绕甲板或切进眼高吧台。鼠标滚轮和双指以光标或指间位置为参照，按允许的方式缩放；限制视角或移动模式的场景不会飞离作品。减弱动态时显示直接彩色和静止 3D；WebGL 不可用时仍可浏览全部媒体。

## 作品与参考

首期是空间习作，并非测绘。穹顶的 140 个凹格是真实网格；石材颜色、切线法线、环境遮蔽和漫反射照明从 Blender Cycles 转移到网页模型，移动视角中的光束在着色器中计算。彩图与 AO 白模是同一原工程的离线渲染。照片只作观察参考，不作三维场景贴图。

第二期的铜顶、悬桥与岩柱是原 Blender 网格。程序化颜色、法线、局部遮蔽和漫射照明经 Cycles 烘焙；原工程的云海全景供浏览器采样，另有同机位白模。

第三期保留最终重布光版本的街区、通天阁、公园与高速布局，并补齐街面近景、重新烘焙静态材质和全局光照。网页沿复原的 FPV 镜头实时绘制三维、车流和灯光，使用两张 Cycles 环境探针和基于深度的运动模糊来接近离线观感；不是播放影片，也不是实时 Cycles 路径追踪。照片不作为场景贴图。

特别篇把虚构的西岸无人酒吧停在海上。Cycles 烘焙保留原工程的静态照明和材质纹理，实时水面反射、透明光学件采用网页近似；画廊另收录创作期间的最终彩色静帧、白模与组图。可用的独立短片只在作品详情按需播放。

每张外部照片均独立保留原许可，**不随站点代码或模型改变许可**。首期两张照片取自 Wikimedia Commons，均等比缩小、移除元数据并重编码，未裁切；本仓库的缩小版同样按 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) 提供：

- [Pantheon (Rome) - Dome interior.jpg](https://commons.wikimedia.org/wiki/File:Pantheon_(Rome)_-_Dome_interior.jpg) · Livioandronico2013
- [Pantheon (Rome) interior.jpg](https://commons.wikimedia.org/wiki/File:Pantheon_(Rome)_interior.jpg) · Uhooep

大阪外部参考：[Dick Thomas Johnson · 通天阁夜景](https://commons.wikimedia.org/wiki/File:Tsutenkaku_at_night_2019-04-12.jpg)（[CC BY 2.0](https://creativecommons.org/licenses/by/2.0/)），[Wiki.cullin · 新世界街景](https://commons.wikimedia.org/wiki/File:Shinsekai_street_view_toward_Ts%C5%ABtenkaku_at_night_in_Osaka,_Japan.jpg)（[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)）；等比缩小、移除元数据、重编码、未裁切。

架构资料：[Rome Tourism · Pantheon](https://www.turismoroma.it/en/places/pantheon)。Three.js 与 meshoptimizer 分别保留 [Three.js MIT](vendor/three.LICENSE.txt)、[meshoptimizer MIT](vendor/meshoptimizer.LICENSE.txt) 许可。

## 本地查看

纯静态页面，无 CDN、账户、遥测或运行时构建。用本地 HTTP 服务打开目录，不能直接双击 HTML：

```sh
python3 tools/validate.py
node tools/test-camera.mjs  # 检查手动相机限制
node tools/test-cinema.mjs  # 检查实时飞行投影与回环
node tools/test-gestures.mjs  # 检查有界惯性、滚轮和双指视角
python3 -m http.server 8080 --bind 127.0.0.1
```

浏览器打开 http://127.0.0.1:8080/ 。新增一期、重新烘焙和发布前检查见 [AGENTS.md](AGENTS.md)。
