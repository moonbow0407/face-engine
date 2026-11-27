/*
 * 模型层。名字一律以 `npm run fe -- inspect <pmx>` 的输出为准，不要编。
 * 起点数值：`npm run fe -- measure <pmx> --skin <皮肤材质> --mouth <口腔材质>`。
 */
import hairRest from './hairRest.json';

export default {
  file: '/models/__ID__/__ID__.pmx', // TODO
  bytes: 0, // 模型文件大小，服务器不给 content-length 时估算加载进度
  // texDir: 'tex',               // 贴图目录的真实名字（大小写敏感）

  /** 脸部标志点（绑定姿态的模型坐标），形变和点击都在它定义的坐标系里算（引擎 src/rig/faceFrame.js） */
  face: { halfWidth: 1, mouthY: 0, noseZ: 0, cheek: [0.45, 0.18, 0] }, // TODO measure

  /** 前发避让：往外拉超过 slack（半脸宽单位）才推开垂在脸颊前的发丝 */
  hairAvoid: { slack: 0.105, knee: 0.029, follow: 0.8 },

  /** 镜头取景（模型坐标）：wide = 半身全景，close = 脸部特写 */
  camera: {
    wideY: 0, wideYPortrait: 0, closeY: 0, // TODO 大致是嘴高 ± 一点
    wideHeight: 6.4, wideWidth: 4.6, wideWidthPortrait: 3.1, closeHeight: 1.9, closeWidth: 1.7,
  },

  materials: {
    skin: [], // 会被拉、戳、泛红的皮肤
    hitTest: [], // 点击检测用的材质（一般就是脸）
    mouth: [], // 口腔、牙齿、舌头：跟皮肤一起形变
    followPoke: [], // 贴在脸上的独立材质（眼白、瞳孔、睫毛、眉毛、鼻子）：跟皮肤一起形变，免得露出来
    hairOnCheek: [], // 垂在脸颊前的发丝：快穿模时被推开
    symbol: null, // 漫画符号贴片材质（UV 表情做的符号），没有就 null
    noOutline: [], // 会变形或是贴纸的材质不画描边
  },

  bones: {
    head: '頭',
    neck: '首',
    eyes: ['右目', '左目'],
    /** 手臂放下：[骨骼名, x, y, z]（弧度，YXZ 顺序）。A 字型模型一般这样 */
    restPose: [['左腕', 0, 0, -0.62], ['右腕', 0, 0, 0.62], ['左ひじ', 0, -0.25, 0], ['右ひじ', 0, 0.25, 0]],
  },

  /** 头发静止姿势：开发服务器上打开 ?bake 自动写入 */
  hairRest,

  /** 语义名 → 模型表情名。表情表只用语义名；常用语义名见引擎的 docs/CONFIG.md */
  morphs: {
    blink: 'まばたき',
  },

  // instantMorphs: [],   // 半开半合难看、只用 0/1 的表情（语义名）
  // symbolSpots: [],     // UV 漫画符号的位置表情名
  // vertexSymbols: {},   // 顶点表情做的漫画符号（见 docs/CONFIG.md）
};
