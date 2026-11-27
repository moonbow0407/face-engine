/*
 * face-engine 的 Vite 插件：各站 vite.config.js 里写 plugins: [faceEngine()] 即可。
 *   - 把页面骨架（src/ui/shell.html）注入 index.html 的 <div id="app"></div>
 *   - 开发时：/ammo/* 提供物理引擎（只有 ?bake 烘焙头发时用），?bake 的结果写回 src/characters/<id>/hairRest.json
 *   - 构建后：模型无损压缩（scripts/optimize-models.mjs）
 *   - three 只保留一份（引擎和站点各装一份时也不会重复打包）
 */
import { createReadStream, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { optimizeModels } from './scripts/optimize-models.mjs';

const ENGINE = dirname(fileURLToPath(import.meta.url));
const SHELL = readFileSync(join(ENGINE, 'src/ui/shell.html'), 'utf8').replace(/^<!--[\s\S]*?-->\s*/, '');

export function faceEngine({ port = 5173 } = {}) {
  return [
    {
      name: 'face-engine:config',
      // 命令行 --port 优先（同时开几个站时用）。
      // 引擎不预打包：从 GitHub 装进 node_modules 时也当源码处理（import.meta.env、CSS、热更新和本地链接时一致）
      config: (user) => ({
        resolve: { dedupe: ['three'] },
        optimizeDeps: { exclude: ['face-engine'] },
        build: { target: 'es2022' },
        server: { port: user.server?.port ?? port, strictPort: true, fs: { allow: [ENGINE, resolve(user.root ?? '.')] } },
      }),
    },
    {
      name: 'face-engine:shell',
      transformIndexHtml: {
        order: 'pre',
        handler: (html) => (html.includes('<div id="app"></div>') ? html.replace('<div id="app"></div>', SHELL) : html),
      },
    },
    devServer(),
    optimizeModels(),
  ];
}

function devServer() {
  return {
    name: 'face-engine:dev',
    apply: 'serve',
    configureServer(server) {
      // 物理引擎（ammo.wasm），放在引擎包里，各站不用再带一份
      server.middlewares.use('/ammo', (req, res, next) => {
        const f = normalize(join(ENGINE, 'assets/ammo', new URL(req.url, 'http://x').pathname));
        if (!f.startsWith(join(ENGINE, 'assets/ammo')) || !existsSync(f)) return next();
        res.setHeader('Content-Type', f.endsWith('.wasm') ? 'application/wasm' : 'text/javascript');
        createReadStream(f).pipe(res);
      });
      // ?bake 烘焙完，页面把结果 POST 过来，直接写进角色目录
      server.middlewares.use('/__port/hair-rest', (req, res) => {
        const id = new URL(req.url, 'http://x').searchParams.get('char') ?? '';
        const dir = join(server.config.root, 'src/characters', id);
        if (req.method !== 'POST' || !/^[a-z][a-z0-9-]*$/.test(id) || !existsSync(dir)) {
          res.statusCode = 400;
          return res.end('bad request');
        }
        let body = '';
        req.on('data', (c) => { body += c; });
        req.on('end', () => {
          try {
            const bones = JSON.parse(body);
            writeFileSync(join(dir, 'hairRest.json'), `${JSON.stringify(bones)}\n`);
            res.end(`saved ${Object.keys(bones).length}`);
          } catch (e) {
            res.statusCode = 400;
            res.end(String(e));
          }
        });
      });
    },
  };
}
