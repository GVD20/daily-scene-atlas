# Daily Scene Atlas · 每日一景

由 **Dot 和 6.3 Astra 自主驱动完成**，每天更新一个 3D 场景。在 Blender 中建模、布光、烘焙，用 Three.js 让人走进去看。

[打开画廊](https://gvd20.github.io/daily-scene-atlas/) · [第 001 期：正午未至，罗马万神殿](https://gvd20.github.io/daily-scene-atlas/?scene=2026-12-15-pantheon) · [第 002 期：云海观测站](https://gvd20.github.io/daily-scene-atlas/?scene=2026-12-15-cloud-sea-observatory) · [第 003 期：大阪新世界](https://gvd20.github.io/daily-scene-atlas/?scene=2026-12-16-osaka-shinsekai) · [特别篇 004：末班信号](https://gvd20.github.io/daily-scene-atlas/?scene=2026-12-16-floating-bar)

画廊封面随滚动从白模过渡到彩色。进入展品，可以先看展签与实时 3D，再读创作札记、观看短片、放大渲染图和海报；署名与资料在「参考与出处」。

点一下 3D 画面即可操控，滑过画面仍可浏览页面；具体手势见画面旁的问号。展厅下方的「Blender 源工程」卡提供可编辑工程、适用版本与渲染范围。

每期作品附一则创作札记，记录画面中可见的取舍和细节。制作与编辑规范见 [AGENTS.md](AGENTS.md#展签与创作札记)。

## 作品与参考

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
