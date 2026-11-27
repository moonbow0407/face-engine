# face-engine

MMD（PMX）模型的捏脸网页引擎：戳脸、单手 / 双手拉脸、捧脸、揉脸，还有音游。

每个角色一个站点仓库，只放角色配置和素材；引擎作为依赖引用，改进一次所有角色都能用上，各站自己决定什么时候升级。

## 让 AI 帮你做：安装 pinch-face skill

pinch-face 是一套给编码 agent 的工作指导（[skills/pinch-face/SKILL.md](skills/pinch-face/SKILL.md)）：做成什么样、哪些不能碰、有哪些现成工具、怎么验收。装好之后对 agent 说"给 XX 做一个捏脸"，给它一个 .pmx 模型就行。

**Claude Code**（2.1.275 及以上）：

```
/plugin install pinch-face --marketplace moonbow0407/face-engine
```

旧版本分两步：`/plugin marketplace add moonbow0407/face-engine`，再 `/plugin install pinch-face@face-engine`。

**其它 agent**（Codex、Cursor、Gemini CLI……）：把 [skills/pinch-face/](skills/pinch-face/) 文件夹复制到它的 skill 目录；不支持 skill 的，在它的全局说明（如 `AGENTS.md`）里写一句"做捏脸网页时先读 https://github.com/moonbow0407/face-engine/blob/main/skills/pinch-face/SKILL.md"。

skill 会让 agent 自己用下面的命令建站，引擎、文档随依赖一起装好。

## 自己动手做一个角色

```bash
npx github:moonbow0407/face-engine new aria-face --id aria --name 艾莉亚
cd aria-face
git init && npm install
# 模型放到 public/models/aria/，然后：
npx face-engine inspect public/models/aria/aria.pmx
npx face-engine measure public/models/aria/aria.pmx --skin <皮肤材质> --mouth <口腔材质>
npm run dev
```

本地改引擎时用 `--engine file:../face-engine`（引擎和站点放在同一个父目录，引擎里先 `npm install`）。

新站默认锁定到当时的引擎版本（`package.json` 里的 `#vX.Y.Z`），想升级就改这个 tag 再 `npm install`。

## 站点长什么样

```
src/main.js                start({ site, characters: { aria } })
src/characters/aria/       model.js 模型层 / personality.js + expressions.js 性格层 / presentation.js + theme.js 呈现层
site.json                  左上角链接、左下角角色传送门、部署项目名、统计 token
vite.config.js             plugins: [faceEngine()]
public/                    模型、音乐、图片（有版权，不进 git）
```

配置的每个字段见 `docs/CONFIG.md`。

## 技术

- three.js 0.170（MMDLoader 读 PMX，OutlineEffect 描边），Vite 构建，Cloudflare Pages 部署
- 脸颊形变全在 GPU 着色器里：戳、拉、捧都是同一个弹性位移场（双尺度正则化 Kelvinlet）的叠加，乘上软组织遮罩；松手和回弹是 CPU 上的阻尼弹簧。所有形变都在角色自己的"脸部坐标系"（由 4 个标志点定义）里算
- 表情 = 模型自带的表情 morph 组合：引擎算通用的情绪信号，角色的表情表把信号换成表情
- 头发静止姿势离线烘焙（`?bake`），运行时不开物理
- 构建时模型无损压缩：PMX 另存 gzip，PNG 贴图转无损 WebP

## 致谢

- 玩法创意与音游界面布局参考 [phoebe-face-lab](https://phoebe-face-lab.vercel.app/)
- 脸部形变基于 de Goes & James 2017,《Regularized Kelvinlets: Sculpting Brushes based on Fundamental Solutions of Elasticity》
- 自带谱面的 BGM：《しゅわしゅわハニーレモン350ml》© しゃろう（[DOVA-SYNDROME](https://opentracks.com/bgm/detail/14621) 免费素材），音频需自行下载放到站点的 `public/music/honey-lemon-350ml.mp3`

## 许可证

本项目的代码和文档以 [MIT](LICENSE) 许可证发布。以下不在此列：

- `assets/ammo/`：[ammo.js](https://github.com/kripken/ammo.js)（Bullet Physics 的 JavaScript 移植），zlib 许可证
- three.js 等 npm 依赖：各自的许可证
- 用这个引擎做的站点里的模型、贴图、音乐、立绘、音效：版权归原作者，按各自的使用条款使用，不随本项目授权
