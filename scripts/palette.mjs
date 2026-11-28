// 取色 / 配色：
//   face-engine palette <图片或模型.pmx> […]  [--materials 髪,目,服]   从图片（立绘、贴图）或模型某几个材质的贴图里取主色
//   face-engine palette --colors '#a1,#b2,#c3' --write <角色 id>       用 3 个颜色（主色、辅色、点缀色）生成 src/characters/<id>/theme.js
// 取色结果用来拼 2~3 套候选配色写进 presentation.palettes，用户在 ?studio 里挑，挑好再 --write。
import { existsSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import sharp from 'sharp';
import { readPmx } from './lib/pmx.mjs';
import { deriveTheme, dominantColors, usablePixel } from '../src/ui/palette.js';

async function sample(file, max = 40000) {
  const { data, info } = await sharp(file).ensureAlpha().resize({ width: 512, height: 512, fit: 'inside', withoutEnlargement: true }).raw().toBuffer({ resolveWithObject: true });
  const px = [];
  const step = Math.max(1, Math.floor((info.width * info.height) / max));
  for (let i = 0; i < info.width * info.height; i += step) {
    const o = i * 4;
    if (usablePixel(data[o], data[o + 1], data[o + 2], data[o + 3])) px.push([data[o], data[o + 1], data[o + 2]]);
  }
  return px;
}

/** 模型里某几个材质（名字包含给的关键字）的贴图路径 */
function textures(pmxFile, keys) {
  const pmx = readPmx(pmxFile);
  const dir = dirname(pmxFile);
  const out = [];
  for (const m of pmx.materials) {
    if (keys.length && !keys.some((k) => m.name.includes(k))) continue;
    const t = pmx.textures[m.textureIndex];
    if (!t) continue;
    const f = join(dir, t.replaceAll('\\', '/'));
    if (existsSync(f) && !out.some((x) => x.file === f)) out.push({ file: f, material: m.name });
  }
  return out;
}

function themeJs({ colors, theme }) {
  const v = (x) => (Array.isArray(x) ? `[${x.join(', ')}]` : `'${x}'`);
  return `/*
 * 配色（由 face-engine palette --colors '${colors.join(',')}' 生成，可以手改）
 * 主色 / 辅色 / 点缀色：${colors.join(' / ')}
 * css 的每个键对应引擎 src/ui/style.css 里的一个 CSS 变量（驼峰 → --kebab-case）；[r, g, b] 是带透明度用的底色。
 */
export default {
  css: {
${Object.entries(theme.css).map(([k, x]) => `    ${k}: ${v(x)},`).join('\n')}
  },
  /** 模型描边颜色（0..1） */
  outline: ${JSON.stringify(theme.outline)},
};
`;
}

export async function run(args) {
  if (args.colors) {
    const colors = String(args.colors).split(',').map((c) => c.trim()).filter(Boolean);
    if (!colors.every((c) => /^#[0-9a-f]{6}$/i.test(c))) throw new Error('--colors 要写成 #rrggbb，用逗号隔开，如 #e488ad,#7a5cc4,#f2d27a');
    const theme = deriveTheme(colors);
    if (args.write) {
      const dir = resolve('src/characters', String(args.write));
      if (!existsSync(dir)) throw new Error(`没有 ${dir}，在角色站目录里运行`);
      writeFileSync(join(dir, 'theme.js'), themeJs({ colors, theme }));
      console.log(`✓ 已写入 src/characters/${args.write}/theme.js`);
    } else console.log(themeJs({ colors, theme }));
    return;
  }

  const inputs = args._;
  if (!inputs.length) {
    console.log("用法：face-engine palette <图片…|模型.pmx> [--materials 髪,目]   或   face-engine palette --colors '#主,#辅,#点缀' [--write <id>]");
    process.exit(1);
  }
  const keys = args.materials ? String(args.materials).split(',') : [];
  const files = inputs.flatMap((f) => (/\.pmx$/i.test(f) ? textures(f, keys) : [{ file: f }]));
  if (!files.length) throw new Error('没找到贴图：检查 --materials 的关键字（以 inspect 输出的材质名为准）');
  for (const { file, material } of files) {
    const colors = dominantColors(await sample(file), 8).slice(0, 5);
    console.log(`${material ? `[${material}] ` : ''}${file}`);
    console.log(`  ${colors.map((c) => `${c.hex}（${Math.round(c.share * 100)}%）`).join('  ') || '（没有能用的颜色）'}`);
  }
  console.log("\n挑 3 个颜色（主色 = 发色，辅色 = 瞳色或服装，点缀色 = 饰品），拼 2~3 套写进 presentation.palettes，给用户在 ?studio 里挑。");
}
