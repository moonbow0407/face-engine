# AGENTS.md

捏捏__NAME__：__NAME__的捏脸网页，基于 face-engine（three.js + MMD）。

- 用 pinch-face skill 做的话：进度在 `.pinch-face/progress.md`，先读它，从没打勾的步骤接着做，每一步的关卡都要等用户确认。
- 引擎在 `node_modules/face-engine`（或它链接到的本地目录），参考它的 `docs/GUIDE.md`（目标、工具、验收）和 `docs/CONFIG.md`（配置）。不要改引擎。
- 表情：候选在 `src/characters/__ID__/reactions.js`，用户在 `?studio` 里挑，结果在 `picks.json`（不要手改）。用户的反馈在 `feedback/`。
- 本站只放角色配置（`src/characters/__ID__/`）、`site.json` 和素材。素材有版权，不进 git。
- 常用命令：`npm run dev`、`npm run build`、`npm run fe -- inspect|measure|deploy …`。
- 代码注释和文档用中文。提交、推送、部署只在用户要求时做。
