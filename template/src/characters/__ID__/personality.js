/*
 * 性格层：开放的动作、反应节奏、表情。这一层决定"像不像她"。
 * 表情 = reactions.js 里的候选 + 用户在 ?studio 里挑的（picks.json）。想手写更细的反应，用 fromReactions 的 extra，
 * 或者整个换成自己写的表情表函数（写法见引擎 docs/CONFIG.md）。
 */
import { fromReactions } from 'face-engine';
import honeyLemon from 'face-engine/charts/honeyLemon.js'; // 默认曲目的谱面，音频放 public/music/honey-lemon-350ml.mp3
import reactions from './reactions.js';
import picks from './picks.json';

export default {
  /** 开放的动作，按顺序出现在右侧工具栏，不写就不出现。limit / push 是幅度上限，单位半脸宽 */
  actions: {
    poke: { label: '戳脸' },
    single: { label: '单手拉脸', limit: 0.154 },
    double: { label: '双手拉脸', limit: 0.098 },
    cup: { label: '捧脸', push: 0.072 },
    rhythm: { label: '音游', song: honeyLemon, limit: 0.246, hint: '点按 / 空格 = 戳脸 · 长按 = 拉脸' },
  },
  defaultAction: 'poke',

  /** 反应节奏；某项设为 false 就没有这种反应 */
  behavior: {
    cup: { shy: [0.5, 1.6], enjoy: [2.0, 3.2] }, // 捧住几秒开始害羞 / 享受
    dizzy: { energy: 1.2 }, // 揉多少会晕
    afterglow: { minHold: 0.6 }, // 捧够几秒再松手才有余韵
    sulk: true, // 拉久了松手会生闷气
    angry: { combo: 5 }, // 连戳几下生气
  },

  expressions: fromReactions(reactions, picks),

  /** 彩蛋：拉脸时偶尔冒出的漫画符号 + 表情（见 docs/CONFIG.md）；揉晕、生气的符号放在 dizzy / angry 里（只放符号，表情在 reactions.js） */
  eggs: { chance: 0, list: [] },
};
