/*
 * 候选表情：每个时刻准备 2~4 个明显不同的候选，用户在 ?studio 里挑（结果存在 picks.json，不要手改那个文件）。
 *   候选 = { label: '一眼能懂的名字', morphs: { 语义名: 强度 } }
 * 语义名要在 model.js 的 morphs 里有映射；强度一般 0.2~1。眼部表情（eye… / wink…）会自动配合眨眼。
 * 拉脸时嘴角被扯开、捧脸时嘴被挤这些物理反应引擎自动加，这里只写"她的反应"。
 * 某个时刻不想要：留空 {}（揉晕、连戳生气、生闷气还要在 personality.js 的 behavior 里打开）。
 */
export default {
  poke: {
    // a: { label: '弯眼笑', morphs: { eyeSmile: 1, mouthCornerUpL: 0.4, mouthCornerUpR: 0.4 } },
    // b: { label: '吓一跳', morphs: { eyeSurprise: 0.7, browUp: 0.5, mouthO: 0.3 } },
    // c: { label: '嫌弃半眼', morphs: { eyeHalf: 0.5, browDown: 0.4, mouthCornerDown: 0.3 } },
  },
  pull: {},
  cup: {},
  shy: {},
  enjoy: {},
  dizzy: {},
  angry: {},
  sulk: {},
  rhythm: {},
};
