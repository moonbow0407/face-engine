# AGENTS.md

捏捏__NAME__：__NAME__的捏脸网页，基于 face-engine（three.js + MMD）。

- 引擎在 `node_modules/face-engine`（或它链接到的本地目录）。做角色、改效果前先读引擎的 `AGENTS.md` 和 `skills/pinch-face/SKILL.md`。
- 本站只放角色配置（`src/characters/__ID__/`）、`site.json` 和素材。素材有版权，不进 git。
- 常用命令：`npm run dev`、`npm run build`、`npm run fe -- inspect|measure|deploy …`。
- 代码注释和文档用中文。提交、推送、部署只在用户要求时做。
