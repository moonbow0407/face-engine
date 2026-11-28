// 体检：环境（Node、npm、git、网络）+ 角色站的进度（模型、头发烘焙、表情挑选、音乐、配色）。
// 用法：face-engine doctor [--offline] [--json]
// 在角色站目录里运行看站点进度；在别处运行只看环境。✗ 必须处理，⚠ 建议处理，· 只是告知。
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { MOMENTS } from '../src/expression/reactions.js';

const out = [];
const ok = (msg) => out.push(['✓', msg]);
const warn = (msg, fix) => out.push(['⚠', msg, fix]);
const bad = (msg, fix) => out.push(['✗', msg, fix]);
const info = (msg) => out.push(['·', msg]);

function cmd(name, args) {
  const r = spawnSync([name, ...args].join(' '), { encoding: 'utf8', shell: true }); // 参数都是写死的
  return r.status === 0 ? r.stdout.trim() : null;
}

async function reachable(url) {
  try {
    const r = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(6000) });
    return r.status < 500;
  } catch { return false; }
}

async function environment(offline) {
  const major = +process.versions.node.split('.')[0];
  if (major >= 20) ok(`Node ${process.versions.node}`);
  else bad(`Node ${process.versions.node} 太旧`, '到 https://nodejs.org 装 LTS 版（20 或更新），装完重开终端');
  const npm = cmd('npm', ['-v']);
  if (npm) ok(`npm ${npm}`); else bad('找不到 npm', 'npm 随 Node 一起装，重装 Node 并勾选"添加到 PATH"');
  const git = cmd('git', ['--version']);
  if (git) ok(git); else warn('没装 git（不影响做站，只是没法存版本、发 GitHub）', '需要时到 https://git-scm.com 安装');
  if (offline) return;
  const registry = cmd('npm', ['config', 'get', 'registry']) ?? 'https://registry.npmjs.org/';
  if (await reachable(registry)) ok(`npm 源能连上（${registry}）`);
  else bad(`npm 源连不上（${registry}）`, '国内可以换镜像：npm config set registry https://registry.npmmirror.com');
  if (await reachable('https://github.com')) ok('GitHub 能连上');
  else warn('GitHub 连不上：从 GitHub 装引擎会失败', '开代理后重试，或请作者把引擎发布到 npm 后改用 npm 安装');
}

const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : null);
const json = (f) => { try { return JSON.parse(read(f)); } catch { return null; } };

function site() {
  const pkg = json('package.json');
  if (!pkg?.dependencies?.['face-engine']) { info('当前目录不是角色站（package.json 里没有 face-engine），只检查了环境'); return; }
  info(`角色站 ${pkg.name}，引擎 ${pkg.dependencies['face-engine']}`);
  if (existsSync('node_modules/face-engine')) ok('依赖已安装'); else bad('依赖没装', 'npm install');

  const chars = existsSync('src/characters') ? readdirSync('src/characters').filter((d) => statSync(join('src/characters', d)).isDirectory()) : [];
  if (!chars.length) bad('src/characters/ 里没有角色');
  for (const id of chars) character(id);
  const fb = existsSync('feedback') ? readdirSync('feedback').filter((f) => f.endsWith('.json')) : [];
  if (fb.length) info(`feedback/ 里有 ${fb.length} 条反馈`);
}

function character(id) {
  const dir = join('src/characters', id);
  const model = read(join(dir, 'model.js')) ?? '';
  const file = model.match(/file:\s*['"]([^'"]+)['"]/)?.[1];
  const p = file && join('public', decodeURI(file));
  if (p && existsSync(p)) ok(`[${id}] 模型 ${file}`);
  else bad(`[${id}] 找不到模型 ${file ?? '（model.js 没写 file）'}`, `把解压出来的整个模型文件夹放进 public/models/${id}/，model.js 的 file 指向里面的 .pmx`);
  const todo = (model.match(/TODO/g) ?? []).length;
  if (todo) warn(`[${id}] model.js 还有 ${todo} 处 TODO`, 'inspect 看名字、measure 量脸，填好');
  const hair = json(join(dir, 'hairRest.json'));
  if (hair && Object.keys(hair).length) ok(`[${id}] 头发已烘焙`); else warn(`[${id}] 头发还没烘焙`, 'npm run dev，打开 http://localhost:5173/?bake');

  const personality = read(join(dir, 'personality.js')) ?? '';
  if (personality.includes('fromReactions')) {
    const reactions = read(join(dir, 'reactions.js')) ?? '';
    const prepared = Object.keys(MOMENTS).filter((m) => new RegExp(`^\\s*${m}\\s*:\\s*\\{\\s*\\w`, 'm').test(reactions));
    const picks = json(join(dir, 'picks.json')) ?? {};
    const picked = prepared.filter((m) => picks[m]?.main);
    const notes = Object.entries(picks).filter(([, v]) => v?.note).map(([m]) => MOMENTS[m]?.[0] ?? m);
    if (!prepared.length) warn(`[${id}] reactions.js 里还没有候选表情`, '每个时刻准备 2~4 个候选');
    else if (picked.length < prepared.length) warn(`[${id}] 表情已选 ${picked.length}/${prepared.length}`, '请用户打开 http://localhost:5173/?studio 挑完');
    else ok(`[${id}] 表情全部选好（${picked.length} 个时刻）`);
    if (notes.length) info(`[${id}] 用户对这些时刻写了意见：${notes.join('、')}（见 picks.json 的 note）`);
  } else info(`[${id}] 表情表是手写的（没用 fromReactions）`);

  // 音乐
  const songs = [...personality.matchAll(/import\s+\w+\s+from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]).filter((s) => /charts\/|chart\.js/.test(s));
  for (const s of songs) {
    const src = s.startsWith('face-engine/charts/') ? read(join('node_modules/face-engine/src/rhythm/charts', s.split('/').pop())) : read(join(dir, s));
    const url = src?.match(/url:\s*['"]([^'"]+)['"]|SONG_URL\s*=\s*['"]([^'"]+)['"]/);
    const u = url?.[1] ?? url?.[2];
    if (!u) continue;
    if (existsSync(join('public', decodeURI(u)))) ok(`[${id}] 音游音乐 ${u}`);
    else bad(`[${id}] 缺音游音乐 public${u}`, /honey-lemon/.test(u)
      ? '默认曲目：到 https://opentracks.com/bgm/detail/14621 下载《しゅわしゅわハニーレモン350ml》，改名放到这里'
      : '把音频放到这个位置，或改 chart.js 的 url');
  }
  const sfx = ['pull-tension', 'pull-rub', 'pull-release'].filter((n) => existsSync(`public/sfx/${n}.wav`));
  info(sfx.length === 3 ? '拉脸音效：用 public/sfx/ 里的采样' : '拉脸音效：用引擎合成的（想换就放 public/sfx/pull-tension|rub|release.wav）');

  const theme = read(join(dir, 'theme.js')) ?? '';
  if (theme.includes("bgTop: '#f3e9ee'") && theme.includes('先放的是一套粉紫的默认配色')) warn(`[${id}] 还是模板的默认配色`, 'face-engine palette 取色，拼几套给用户挑');
}

export async function run(args) {
  await environment(args.offline);
  site();
  if (args.json) { console.log(JSON.stringify(out.map(([k, msg, fix]) => ({ level: { '✓': 'ok', '⚠': 'warn', '✗': 'error', '·': 'info' }[k], msg, fix })), null, 1)); return; }
  for (const [k, msg, fix] of out) console.log(`${k} ${msg}${fix ? `\n    → ${fix}` : ''}`);
  const errors = out.filter(([k]) => k === '✗').length;
  console.log(errors ? `\n有 ${errors} 项必须先处理（✗）。` : '\n没有必须处理的问题。');
  if (errors) process.exitCode = 1;
}
