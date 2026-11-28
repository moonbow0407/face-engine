/*
 * face-engine：MMD 模型捏脸网页引擎。
 *   import { start } from 'face-engine'            启动页面（各站 src/main.js）
 *   import { faceEngine } from 'face-engine/vite'  Vite 插件（各站 vite.config.js）
 *   import chart from 'face-engine/charts/…'       自带的音游谱面
 *   import { fromReactions } from 'face-engine'     候选表情 → 表情表（用户在 ?studio 里挑）
 */
export { start } from './start.js';
export { DEFAULT_BEHAVIOR } from './characters.js';
export { fromReactions, MOMENTS } from './expression/reactions.js';
export { deriveTheme } from './ui/palette.js';
