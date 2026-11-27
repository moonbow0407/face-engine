// 本地构建后上传到 Cloudflare Pages（模型不进 git，所以不走 Git 自动构建）。任何系统都能跑。
// 用法：face-engine deploy          预览版（临时链接，不影响正式站）
//       face-engine deploy --prod   正式版（<项目名>.pages.dev）
//       --project <名字>            不用 site.json 里的 cloudflare.pagesProject
// 第一次会打开浏览器登录 Cloudflare（请用户自己登录）。
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const LIMIT_FILE = 25 * 1024 * 1024; // Cloudflare Pages 免费版：单文件 25MiB
const LIMIT_COUNT = 20000; // 单次部署文件数

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
}

function sh(cmd, args) {
  const r = spawnSync(cmd, args, { stdio: 'inherit', shell: process.platform === 'win32' });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')} 失败`);
}

export function run(args) {
  const site = JSON.parse(readFileSync('site.json', 'utf8'));
  const project = args.project ?? site.cloudflare?.pagesProject;
  if (!project) throw new Error('site.json 里没有 cloudflare.pagesProject，或用 --project 指定');
  if (!existsSync('public/models')) throw new Error('public/models 不存在，模型缺失会导致线上页面加载失败');

  sh('npm', ['run', 'build']);

  const files = walk('dist').map((f) => ({ f, size: statSync(f).size }));
  const tooBig = files.filter((x) => x.size > LIMIT_FILE);
  for (const x of tooBig) console.log(`超过 25MiB：${x.f}（${(x.size / 2 ** 20).toFixed(1)} MB）`);
  if (tooBig.length) throw new Error('有文件超过 Cloudflare Pages 的单文件上限');
  if (files.length > LIMIT_COUNT) throw new Error(`文件数 ${files.length} 超过 ${LIMIT_COUNT} 上限`);
  console.log(`dist：${files.length} 个文件，${(files.reduce((a, x) => a + x.size, 0) / 2 ** 20).toFixed(1)} MB`);

  // 分支名为 main 时部署到正式环境，其他分支名部署为预览
  sh('npx', ['wrangler', 'pages', 'deploy', 'dist', '--project-name', project, '--branch', args.prod ? 'main' : 'preview', '--commit-dirty=true']);
}
