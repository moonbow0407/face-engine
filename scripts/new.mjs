// 新建一个角色站：face-engine new <目录> --id <英文 id> --name <中文名> [--engine <依赖写法>]
//   --engine 默认锁定到当前引擎版本：github:moonbow0407/face-engine#v<version>；本地改引擎时用 file:../face-engine
import { cpSync, existsSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TEMPLATE = join(ROOT, 'template');
const { version } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));

function walk(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? [p, ...walk(p)] : [p];
  });
}

export function run(args) {
  const dir = args._[0];
  const { id, name } = args;
  const engine = args.engine ?? `github:moonbow0407/face-engine#v${version}`;
  if (!dir || !id || !name) {
    console.log('用法：face-engine new <目录> --id <英文 id，如 aria> --name <中文名> [--engine file:../face-engine]');
    process.exit(1);
  }
  if (!/^[a-z][a-z0-9-]*$/.test(id)) throw new Error('id 只能用小写字母、数字和 -，并以字母开头');
  if (existsSync(dir) && readdirSync(dir).length) throw new Error(`${dir} 已存在且不为空`);

  cpSync(TEMPLATE, dir, { recursive: true });
  // 先改文件内容，再从深到浅改名（__ID__ 目录）
  const paths = walk(dir);
  for (const p of paths.filter((x) => statSync(x).isFile())) {
    const s = readFileSync(p, 'utf8');
    const t = s.replaceAll('__ID__', id).replaceAll('__NAME__', name).replaceAll('__ENGINE__', engine);
    if (t !== s) writeFileSync(p, t);
  }
  for (const p of paths.filter((x) => x.includes('__ID__')).sort((a, b) => b.length - a.length)) {
    const base = p.slice(p.lastIndexOf('__ID__'));
    if (!/[\\/]/.test(base)) renameSync(p, p.slice(0, -base.length) + base.replaceAll('__ID__', id));
  }
  // npm 安装时会丢掉名为 .gitignore 的文件，所以模板里存成 gitignore
  renameSync(join(dir, 'gitignore'), join(dir, '.gitignore'));
  console.log(`已建好 ${dir}。接下来：cd ${dir} && git init && npm install`);
  console.log(`模型放到 public/models/${id}/，然后 npm run fe -- inspect public/models/${id}/<模型>.pmx`);
}
