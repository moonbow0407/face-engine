/*
 * 候选表情 → 表情表。
 * 不会写表情表的时候用这个：每个"时刻"（戳、拉、刚捧住……）准备几个候选表情，用户在 ?studio 里挑，
 * 挑选结果存在角色目录的 picks.json。引擎按情绪信号把挑中的表情淡入淡出，物理反应（嘴角被扯开、嘴被挤）自动加上。
 *
 *   // personality.js
 *   import reactions from './reactions.js';
 *   import picks from './picks.json';
 *   expressions: fromReactions(reactions, picks),
 *
 *   // reactions.js：时刻 → { 候选 key: { label, morphs: { 语义名: 强度 } } }
 *   export default { poke: { a: { label: '弯眼笑', morphs: { eyeSmile: 1, mouthCornerUpL: 0.4 } }, b: { … } }, … };
 *
 *   // picks.json：时刻 → { main: 招牌, variant: 偶尔出现的变体（可省略）, note: 用户的意见 }
 */

/** 所有时刻：key → [名字, 怎么触发]。顺序就是工作台里的顺序 */
export const MOMENTS = {
  poke: ['戳脸', '戳一下的瞬间，之后慢慢淡出'],
  pull: ['拉脸', '单手、双手拉住的时候'],
  cup: ['刚捧住', '双手捧脸的头一秒（惊讶）'],
  shy: ['捧一会儿', '捧住 1 秒左右（害羞）'],
  enjoy: ['捧久了', '捧住 2~3 秒以后（享受），松手后也会停留一会儿'],
  dizzy: ['揉晕了', '捧着脸使劲揉'],
  angry: ['连戳生气', '连着戳 5 下以上'],
  sulk: ['生闷气', '拉久了松手'],
  rhythm: ['音游长按', '音游里长按音符的时候'],
};

const isEye = (k) => /^(eye|wink|blink)/.test(k);
const pickKey = (pick) => (typeof pick === 'string' ? { main: pick } : pick ?? {});

/**
 * @param {object} reactions 时刻 → 候选表情
 * @param {object} picks     时刻 → { main, variant, note }（没挑的时刻用第一个候选）
 * @param {object} [opts]
 * @param {(p, add) => void} [opts.extra] 额外的手写反应，接在后面执行
 * @returns 表情表函数；附带 .studio = { reactions, picks, preview }，供工作台读写
 */
export function fromReactions(reactions = {}, picks = {}, { extra } = {}) {
  const studio = { reactions, picks: structuredClone(picks), preview: null };

  /** 某个时刻当前用哪个候选 */
  function option(moment, useVariant) {
    const list = reactions[moment];
    if (!list) return null;
    const { main, variant } = pickKey(studio.picks[moment]);
    const key = (useVariant && variant) || main;
    return list[key] ?? Object.values(list)[0] ?? null;
  }

  function expressions(p, add) {
    const put = (morphs, w) => {
      if (!morphs || w <= 0.001) return;
      for (const [k, v] of Object.entries(morphs)) add(k, v * w * (isEye(k) ? p.open : 1));
    };

    // 工作台预览：只显示选中的那一个候选
    if (studio.preview) {
      put(reactions[studio.preview.moment]?.[studio.preview.key]?.morphs, 1);
      return;
    }

    const { h, rh } = p;
    // 物理反应：被拉的一侧嘴角扯开，被托住时嘴被挤
    add('mouthWideL', p.left * 0.5 * (1 - rh));
    add('mouthWideR', p.right * 0.5 * (1 - rh));
    add('mouthNarrow', 0.6 * p.es.mouth * (1 - 0.7 * h) * (1 - p.enjoy));

    const variant = p.roll >= 0.7 && !p.rhythmActive; // 每次动作 30% 的机会用变体；音游里只用招牌
    const listEgg = p.egg && p.egg.kind === 'pull' ? p.eggFade : 0; // 拉脸彩蛋出现时，让出拉脸表情
    const weights = {
      poke: (p.rhythmActive ? p.pokeFace : Math.max(p.pokeFace, 0.45 * p.pokeAfter)) * (1 - p.mad),
      pull: h * (1 - rh) * (1 - listEgg),
      cup: p.pullSides === 0 ? p.es.surprise : 0,
      shy: p.shy,
      enjoy: Math.max(p.enjoy * (1 - p.dizzy), p.afterglow),
      dizzy: p.dizzy,
      angry: p.mad,
      sulk: p.sulk,
      rhythm: rh,
    };
    for (const [m, w] of Object.entries(weights)) put(option(m, variant && m !== 'rhythm')?.morphs, w);

    if (p.egg) put(p.egg.morphs, p.eggFade);
    extra?.(p, add);
  }

  expressions.studio = studio;
  return expressions;
}
