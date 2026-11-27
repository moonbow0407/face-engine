/*
 * 性格层：开放的动作、反应节奏、表情表、彩蛋。这一层决定"像不像她"。
 */
import expressions from './expressions.js';
import honeyLemon from 'face-engine/charts/honeyLemon.js'; // 无版权 BGM 的谱面，音频放 public/music/honey-lemon-350ml.mp3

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
    cup: { shy: [0.5, 1.6], enjoy: [2.0, 3.2] },
    dizzy: { energy: 1.2 },
    afterglow: { minHold: 0.6 },
    sulk: true,
    // angry: { combo: 5 },
  },

  expressions,

  eggs: { chance: 0, list: [] },
};
