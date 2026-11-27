# 角色配置参考

一个角色 = 站点里 `src/characters/<id>/` 下的三层配置。模板（`face-engine new` 生成的）里每个文件都有注释，这里讲每个字段做什么、常见写法，以及为什么这么写。都是参考，不是规定。

## 模型层 `model.js`

| 字段 | 做什么 |
| --- | --- |
| `file`、`bytes` | 模型路径（`public/` 下），文件大小（服务器不给 content-length 时估算进度） |
| `texDir` | 贴图目录在磁盘上的真实名字（大小写敏感，部署到 Linux 才会暴露问题） |
| `face` | 脸部标志点：`halfWidth` 头部半宽、`mouthY` 嘴角高度、`noseZ` 鼻尖深度、`cheek` 脸颊点。定义脸部坐标系：原点 (0, 嘴角高, 鼻尖深)，单位 = 半脸宽。起点用 `face-engine measure` 量 |
| `hairAvoid` | 前发避让：`slack` 拉超过这么多（半脸宽单位）才推开发丝，`knee` 过渡宽度，`follow` 跟随比例 |
| `camera` | 取景（模型坐标）：`wide*` 半身全景，`close*` 脸部特写，`*Portrait` 竖屏 |
| `materials.skin` | 会被拉、戳、泛红的皮肤 |
| `materials.hitTest` | 点击检测用的材质（一般只有脸） |
| `materials.mouth` | 口腔、牙齿、舌头：跟皮肤一起形变 |
| `materials.followPoke` | 贴在脸上的独立材质（眼白、瞳孔、高光、睫毛、眉毛、鼻子、脸上的线条）：跟皮肤用同一个形变场，免得皮肤动了它们露出来或悬空 |
| `materials.hairOnCheek` | 垂在脸颊前的发丝（常叫 前发 / 前髪 / Bangs）：快穿模时整段让开 |
| `materials.symbol` | UV 表情做的漫画符号贴片所在的材质，没有就 `null` |
| `materials.noOutline` | 不画描边的材质：会变形的（皮肤、口腔）和贴纸类的 |
| `bones` | `head`、`neck`、`eyes`；`restPose` 把 A 字型模型的手臂放下来 |
| `hairRest` | 头发静止姿势，开发服务器上 `?bake` 自动生成 |
| `morphs` | 语义名 → 模型表情名。表情表只用语义名，换模型只改这里；模型没有的表情删掉或不写，会自动跳过 |
| `instantMorphs` | 不做平滑、只用 0/1 的表情（语义名），给半开半合时难看的表情用 |
| `symbolSpots` | UV 漫画符号的位置表情名（模型往往有"符号在右 / 左 / 上"几个位置表情） |
| `vertexSymbols` | 顶点表情做的漫画符号：`{ material, list: { 语义名: { at, scale, tint, clip } } }`。`at` 是绑定姿态坐标，`clip` 裁掉贴图集里漏进来的相邻图案 |

常用语义名：`blink` `browDown` `browUp` `browTrouble(L/R)` `eyeSurprise` `eyeHalf` `eyeSmile` `eyeRelaxL/R` `wink` `winkR` `mouthNarrow` `mouthCornerUp(L/R)` `mouthCornerDown` `mouthWideL/R` `mouthForward` `mouthWedge` `mouthTriangle` `mouthOpen` `mouthO` `tongue` `grin` `smileSoft` `shy` `pout` `serious`。语义名可以自己加，只要表情表和 `morphs` 对得上。MMD 模型常见的对应：まばたき、困る、じと目、笑い、なごみ、ウィンク、口角上げ、口横広げ、口前、∧、▲、あ、お、ぺろっ、にやり、にこり、照れ、真面目。**同名表情在不同模型上可能长得完全不一样，映射前逐个看**（`?allmorphs` + `__face.debug.raw`）。

## 性格层 `personality.js`

```js
actions: {                                   // 开放的动作，按顺序出现在工具栏
  poke:   { label: '戳脸' },
  single: { label: '单手拉脸', limit: 0.154 }, // limit / push：幅度上限，单位半脸宽
  double: { label: '双手拉脸', limit: 0.098 },
  cup:    { label: '捧脸', push: 0.072 },
  rhythm: { label: '音游', song, limit: 0.246, tap: 'poke' | 'single', hint: '…' },
},
defaultAction: 'poke',
behavior: {
  cup: { shy: [0.5, 1.6], enjoy: [2.0, 3.2] }, // 捧住几秒开始害羞 / 享受
  dizzy: { energy: 1.2 },                      // 揉多少会晕；false = 不会晕
  afterglow: { minHold: 0.6 },                 // 捧够几秒再松手才有余韵
  sulk: true,                                  // 拉久了松手会生闷气
  angry: { combo: 5 },                         // 连戳几下生气（表情、符号在 eggs.angry）
},
expressions,                                   // 表情表，见下
eggs: {                                        // 彩蛋：拉脸时偶尔冒出漫画符号 + 表情
  chance: 0.3,
  list: [{ symbol: 'UV 表情名', spot: '位置表情名', at: [x, y, z], scale: 0.5, tint: [r, g, b], morphs: { 语义名: 值 } }],
  angry: { … },                                // 连戳生气
  dizzy: { … },                                // 揉晕
},
```

上面的 `limit` / `push` 是调好的默认手感，拉到上限前发会不会露底因模型而异，验收时看。

### 表情表 `expressions.js`

```js
export default function expressions(p, add) { add('语义名', 强度); … }
```

同一帧里同一个语义名可以 `add` 多次，会累加。信号 `p`（全在 0..1，定义见引擎 `src/expression/signals.js`）：

| 信号 | 含义 |
| --- | --- |
| `blink`、`open` | 眨眼程度 / 睁眼程度 |
| `h`、`left`、`right` | 拉扯程度；左右脸各被拉多少 |
| `pullSides` | 0 捧 / 1 单手 / 2 双手 |
| `es.mouth`、`es.surprise` | 脸被托住时的嘴型 / 惊讶 |
| `shy`、`enjoy`、`rub`、`dizzy`、`afterglow` | 捧脸各阶段：害羞、享受、正在揉、揉晕、松手余韵 |
| `pokeFace`、`pokeAfter`、`pokes.reactions`、`pokes.smiles` | 戳的瞬间、戳完的余韵（约 2~3 秒）、左右脸各自的反应 |
| `combo`、`mad` | 连戳次数 / 连戳生气程度 |
| `sulk` | 生闷气 |
| `rh`、`rhythmActive` | 音游长按程度 / 是否在音游中 |
| `roll` | 每次动作开始时掷的随机数（0..1），用来选变体 |
| `egg`、`eggFade` | 当前彩蛋及其淡入程度 |

常见写法：

- **物理反应先写**：被拉一侧嘴角拉开（`mouthWideL/R` × `left/right`），被托住嘴被挤（`mouthNarrow`、`mouthForward` × `es.mouth`）。这些和性格无关。
- **眼部表情乘 `open`**：`const eye = (k, v) => add(k, v * p.open);`，否则和眨眼叠在一起变形。
- **招牌 + 变体**：`const variant = p.roll >= 0.7 && !p.rhythmActive;`，每个动作大多数时候是招牌表情，偶尔是变体。音游节奏快，只用招牌。
- **按动作分段**：`const single = p.pullSides === 1 ? p.h : 0;`，每段只管自己的动作，彼此不打架。
- **连戳**：`combo` 2~4 下眉头渐渐为难，到阈值生气（`mad`），生气时收起戳的笑容。
- **余韵**：戳、捧松手之后表情停留一会儿再淡出（`pokeAfter`、`afterglow`），比立刻恢复自然得多。音游里点得密，余韵会让整局都闭着眼，音游中别用。
- **只用 0/1 的表情怎么过渡**：比如眯眼笑放进了 `instantMorphs`，可以先用普通眨眼把眼睛合上，合上的那一刻切成眯眼笑，看起来就是"闭上眼睛笑"。
- **彩蛋**：最后加一行 `if (p.egg) for (const [k, v] of Object.entries(p.egg.morphs ?? {})) add(k, v * p.eggFade);`
- **数值**：一般 0.2~0.9；同时叠的表情越多，每个越小。脸红引擎已经根据拉、捧自动加了，再叠模型的"照れ"常常太浓。

## 呈现层 `presentation.js` + `theme.js`

- `name`；`text`：`title`、`loading`、`textures`、`preparing`、`failed`（不写用通用文案）
- `images`：`loading` 加载图、`finale` 音游结算图、`finaleAlt`（图片放 `public/`）
- `theme.css`：界面配色，每个键对应引擎 `src/ui/style.css` 里的一个 CSS 变量（驼峰 → `--kebab-case`），`[r, g, b]` 是带透明度用的底色；`theme.outline`：模型描边颜色（0..1）
- 配色一般取 3 个：主色（发色）、辅色（瞳色或服装）、点缀色（饰品），背景用主色的很淡的版本
