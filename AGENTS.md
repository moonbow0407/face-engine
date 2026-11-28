# AGENTS.md

给编码 agent 的说明（任何模型、任何工具通用）。

## 这是什么

face-engine：MMD（PMX）模型的捏脸网页引擎，戳脸、拉脸、捧脸、音游。three.js + Vite。
每个角色是一个独立的站点仓库，站点只放角色配置、`site.json` 和素材，引擎作为 npm 依赖引用（也可以整个搬进站点里改）。

- **做角色 / 调角色**：给普通玩家做，用 [pinch-face skill](https://github.com/moonbow0407/pinch-face) 的流程；自己做，读 `docs/GUIDE.md`（目标、红线、工具箱、验收），参考 `docs/CONFIG.md` 和 `docs/LESSONS.md`。
- **改引擎**：读下面的"改引擎"。

## 目录

```
src/          引擎（与角色无关）
  start.js      入口 start({ site, characters })：加载 → 装配 → 主循环；window.__face 调试对象
  characters.js 选角色、补默认值
  core/         渲染舞台、加载、模型准备、骨骼姿势
  rig/          脸部坐标系、弹性位移场（Kelvinlet）、着色器、弹簧、点击检测、漫画符号
  interaction/  输入、交互状态、拉扯物理
  expression/   情绪信号（signals.js）、表情驱动、头部动作与眨眼；reactions.js 候选表情 → 表情表
  rhythm/       音游；charts/ 谱面；autoChart.js 自动估 BPM、排谱面
  audio/ ui/    音效（pullSynth.js 合成的拉脸音效）；工具栏、主题、页面骨架（shell.html）、站点链接；
                开发服务器上才有的：studio.js 表情工作台、feedback.js 反馈按钮、chartTool.js 自动谱面页
  debugDrive.js 验收用的假手（__face.drive）
vite.js       Vite 插件 faceEngine()：注入页面骨架、开发时的 ammo 与 ?bake 写回、构建后压缩模型
scripts/      命令行 face-engine：new / doctor / inspect / measure / palette / deploy
template/     新角色站的模板（face-engine new 用）
docs/         GUIDE.md 做角色的指南与验收，CONFIG.md 配置参考，LESSONS.md 经验
assets/ammo/  物理引擎（只在 ?bake 烘焙头发时用）
```

## 改引擎

1. 把角色站和引擎放在同一个父目录，站点的 `package.json` 里写 `"face-engine": "file:../face-engine"`，`npm install`。引擎自己也要 `npm install` 一次（命令行工具要用 three）。这样站点直接用你改的引擎，热更新也有效。
2. 改完在每个引用引擎的角色站里 `npm run build`，再开 `npm run dev` 按 `docs/GUIDE.md` 的"验收"过一遍。效果不能变差。
   pinch-face skill（另一个仓库）用到的命令、开发页（`doctor`、`palette`、`?studio`、`?chart`、反馈按钮）改了用法的话，同步改 skill 的步骤文件。
3. 新增的配置项要有默认值（不配置时行为不变），在 `template/` 的对应文件和 `docs/CONFIG.md` 里写上。
4. 发版：改 `package.json` 的 `version`，提交后打 tag `vX.Y.Z` 并推送 tag（版本号和 tag 要一致：`face-engine new` 按 `version` 锁定新站的引擎版本）。已有的站把依赖改成 `"face-engine": "github:moonbow0407/face-engine#vX.Y.Z"` 再 `npm install` 就升级了。

## 约定

- 代码注释和文档用中文。
- 单个源文件尽量不超过约 300 行。
- 角色专属的名字（材质、骨骼、表情名）不出现在引擎里。
- 提交、推送、发版、部署只在用户要求时做。
