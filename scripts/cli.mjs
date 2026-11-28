#!/usr/bin/env node
// face-engine 命令行：在角色站目录里用 npx face-engine <命令>（或 npm run fe -- <命令>）
const COMMANDS = {
  doctor: ['./doctor.mjs', '体检：环境（Node、npm、网络）和角色站进度（模型、烘焙、表情挑选、音乐、配色）'],
  inspect: ['./inspect.mjs', '模型概况：材质、表情、骨骼的名字'],
  measure: ['./measure.mjs', '量脸部标志点，给 model.face 一个起点'],
  palette: ['./palette.mjs', '从图片或模型贴图取色；用 3 个颜色生成 theme.js'],
  new: ['./new.mjs', '从模板新建一个角色站'],
  deploy: ['./deploy.mjs', '构建并上传到 Cloudflare Pages'],
};

function parse(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { args._.push(a); continue; }
    const [k, v] = a.slice(2).split('=');
    args[k] = v ?? (argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true);
  }
  return args;
}

const [cmd, ...rest] = process.argv.slice(2);
if (!COMMANDS[cmd]) {
  console.log('用法：face-engine <命令> [参数]');
  for (const [k, [, d]] of Object.entries(COMMANDS)) console.log(`  ${k.padEnd(8)} ${d}`);
  process.exit(cmd ? 1 : 0);
}
try {
  const mod = await import(COMMANDS[cmd][0]);
  await mod.run(parse(rest));
} catch (e) {
  console.error(`✗ ${e.message}`);
  process.exit(1);
}
