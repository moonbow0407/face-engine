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
expressions: fromReactions(reactions, picks), // 表情：候选 + 用户挑的（见下）；也可以换成手写的表情表函数
eggs: {                                        // 彩蛋：拉脸时偶尔冒出漫画符号 + 表情
  chance: 0.3,
  list: [{ symbol: 'UV 表情名', spot: '位置表情名', at: [x, y, z], scale: 0.5, tint: [r, g, b], morphs: { 语义名: 值 } }],
  angry: { … },                                // 连戳生气
  dizzy: { … },                                // 揉晕
},
```

上面的 `limit` / `push` 是调好的默认手感，拉到上限前发会不会露底因模型而异，验收时看。

### 候选表情 `reactions.js` + `picks.json`（模板默认）

不写表情表也能做：每个"时刻"准备 2~4 个候选表情，用户在开发服务器上打开 `?studio` 挑，挑的结果工作台自动写进 `picks.json`（不要手改）。

```js
// reactions.js
export default {
  poke: { a: { label: '弯眼笑', morphs: { eyeSmile: 1, mouthCornerUpL: 0.4, mouthCornerUpR: 0.4 } }, b: { … } },
  pull: { … }, cup: { … }, shy: { … }, enjoy: { … }, dizzy: { … }, angry: { … }, sulk: { … }, rhythm: { … },
};
// picks.json
{ "poke": { "main": "a", "variant": "c", "note": "希望再害羞一点" }, "palette": "b" }
```

| 时刻 | 什么时候出现（按哪个信号淡入淡出） |
| --- | --- |
| `poke` 戳脸 | 戳的瞬间，之后余韵慢慢淡出（`pokeFace`、`pokeAfter`）；连戳生气时让出 |
| `pull` 拉脸 | 单手、双手拉住（`h`）；音游长按、拉脸彩蛋出现时让出 |
| `cup` 刚捧住 | 捧住的头一秒（`es.surprise`） |
| `shy` 捧一会儿 | `shy` |
| `enjoy` 捧久了 | `enjoy`，松手后的余韵 `afterglow` 也用它 |
| `dizzy` 揉晕了 | `dizzy`（要 `behavior.dizzy`） |
| `angry` 连戳生气 | `mad`（要 `behavior.angry`） |
| `sulk` 生闷气 | `sulk`（要 `behavior.sulk`） |
| `rhythm` 音游长按 | `rh` |

- `main` 是招牌（每次都是它），`variant` 是变体（每次动作 30% 的机会，音游里不出），没挑的时刻用第一个候选。
- 物理反应（被拉一侧嘴角扯开、被托住时嘴被挤）引擎自动加，候选里只写"她的反应"。眼部表情（`eye…`、`wink…`）自动乘睁眼程度，和眨眼不打架。
- 候选之间要**明显不同**（不同情绪，而不是同一个表情强度差一点），用户才挑得出来。`label` 写一眼能懂的话（"弯眼笑""吓一跳"），不写模型里的表情名。
- 揉晕、生气的漫画符号还是放在 `eggs.dizzy` / `eggs.angry`，那里只放符号，表情写在候选里。
- 想加更细的反应：`fromReactions(reactions, picks, { extra: (p, add) => { … } })`，`extra` 的写法同下面的表情表。

### 手写表情表（进阶）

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
- `palettes`：候选配色 `{ key: { label, colors: [主, 辅, 点缀] } }`，用户在 `?studio` 里挑（存进 `picks.json` 的 `palette`）。颜色用 `face-engine palette <模型.pmx>` 从贴图里取；挑好后 `face-engine palette --colors '…' --write <id>` 生成 `theme.js`

## 站点 `site.json`

- `defaultCharacter`：默认角色 id
- `links`：左上角的链接按钮 `{ label, title, href, icon }`，`icon` 可选 `github` / `bilibili` / `origin` / `link`
- `portals`：左下角角色传送门，每项 `{ label, title, color, icon, tag }` 再加下面二选一：
  - `char: '<id>'`：同一个站里的另一个角色，在本页切换，网址是 `/<id>`；当前角色自动高亮。一个站放多个角色时用（`src/main.js` 里 `start({ characters: { a, b, c } })`）
  - `href`：别的网站，新标签页打开；`current: true` 表示就是本站
- `portalExtras`：带 `icon` / `tag` 的项（致谢、原站链接）放哪。`'dock'`（默认）和角色一起放在左下角；`'toolbar'` 挪到左上角，和 `links` 的图标放在一起，左下角只留角色，角色多时不会太长
- `cloudflare`：`pagesProject` 部署的项目名，`analyticsToken` Web Analytics 的 token（留空不加统计）

选角色的顺序：`?char=<id>` → 网址路径第一段 `/<id>` → `defaultCharacter` → 第一个。Cloudflare Pages 没有 `404.html` 时会把 `/<id>` 交给 `index.html`，不用额外配置。

## 音游曲目

`actions.rhythm.song` 是一个谱面对象（结构见引擎 `src/rhythm/charts/honeyLemon.js`）。

- 默认曲目：`face-engine/charts/honeyLemon.js`，音频要自己下载（OpenTracks 免费素材，见引擎 README），放到 `public/music/honey-lemon-350ml.mp3`
- 换歌：音频放进 `public/music/`，开发服务器上打开 `?chart=/music/歌.mp3&title=歌名&credit=署名`（可加 `&level=normal`），自动估 BPM、排谱面，写进角色目录的 `chart.js`；面板上"听一下对不对拍"检查节拍器和歌是否对齐。然后 `import song from './chart.js'`
- 拉脸音效：`public/sfx/pull-tension|rub|release.wav`，没有就用引擎合成的

## 开发服务器上的工具

| 地址 | 做什么 |
| --- | --- |
| `?studio` | 表情工作台：挑候选表情、候选配色，写意见 |
| `?chart=/music/…` | 自动谱面 |
| `?bake` | 烘焙头发静止姿势 |
| 右下角"反馈"（或按 F） | 写一句哪里不对，连同截图和当时的状态存进站点的 `feedback/`（`<时间>.json` + 截图）。`?nofeedback` 隐藏按钮 |
