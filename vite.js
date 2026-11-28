/*
 * face-engine 的 Vite 插件：各站 vite.config.js 里写 plugins: [faceEngine()] 即可。
 *   - 把页面骨架（src/ui/shell.html）注入 index.html 的 <div id="app"></div>
 *   - 开发时：/ammo/* 提供物理引擎（只有 ?bake 烘焙头发时用），?bake 的结果写回 src/characters/<id>/hairRest.json；
 *     ?webmodel / ?compare 用的网页专用模型现场生成（scripts/devWebModels.mjs）；
 *     工作台（?studio）的挑选写回 picks.json，反馈按钮写进 feedback/，自动谱面（?chart）写回 chart.js
 *   - 构建后：PMX 换成网页专用模型（精简 + 贴图有损压缩），原始素材不上传（scripts/optimize-models.mjs）
 *   - three 只保留一份（引擎和站点各装一份时也不会重复打包）
 */
import { createReadStream, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { optimizeModels } from './scripts/optimize-models.mjs';
import { webModelMiddleware } from './scripts/devWebModels.mjs';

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
      // 网页专用模型（地址加 ?webmodel，对比页 ?compare 用），和构建同一套代码
      server.middlewares.use('/__face/web', webModelMiddleware(server));
      const charDir = (req) => {
        const id = new URL(req.url, 'http://x').searchParams.get('char') ?? '';
        const dir = join(server.config.root, 'src/characters', id);
        return /^[a-z][a-z0-9-]*$/.test(id) && existsSync(dir) ? dir : null;
      };
      // ?bake 烘焙完，页面把结果 POST 过来，直接写进角色目录（写文件会让页面整页刷新）
      post(server, '/__port/hair-rest', (req, body) => {
        const dir = charDir(req);
        if (!dir) throw new Error('没有这个角色');
        const bones = JSON.parse(body);
        writeFileSync(join(dir, 'hairRest.json'), `${JSON.stringify(bones)}\n`);
        return `saved ${Object.keys(bones).length}`;
      });
      // 工作台的挑选：写 picks.json，但不让页面刷新（页面上已经是新的了）
      post(server, '/__face/picks', (req, body) => {
        const dir = charDir(req);
        if (!dir) throw new Error('没有这个角色');
        const file = join(dir, 'picks.json');
        quiet.set(normalize(file), Date.now());
        writeFileSync(file, `${JSON.stringify(JSON.parse(body), null, 2)}\n`);
        return 'ok';
      });
      // 反馈：feedback/<时间>.json + 截图
      post(server, '/__face/feedback', (req, body) => {
        const fb = JSON.parse(body);
        const dir = join(server.config.root, 'feedback');
        mkdirSync(dir, { recursive: true });
        const name = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        for (const [k, data] of Object.entries(fb.shots ?? {})) {
          if (!data) { delete fb.shots[k]; continue; }
          writeFileSync(join(dir, `${name}-${k}.jpg`), Buffer.from(data.split(',')[1], 'base64'));
          fb.shots[k] = `${name}-${k}.jpg`;
        }
        writeFileSync(join(dir, `${name}.json`), `${JSON.stringify(fb, null, 2)}\n`);
        return `feedback/${name}.json`;
      });
      // 自动谱面（?chart=/music/xxx.mp3）：写 src/characters/<id>/chart.js
      post(server, '/__face/chart', (req, body) => {
        const dir = charDir(req);
        if (!dir) throw new Error('没有这个角色');
        writeFileSync(join(dir, 'chart.js'), body);
        return `src/characters/${basename(dir)}/chart.js`;
      });
    },
    // picks.json 是工作台自己写的：不触发热更新（下次刷新时自然读到新内容）
    handleHotUpdate({ file }) {
      const t = quiet.get(normalize(file));
      if (t && Date.now() - t < 2000) return [];
    },
  };
}

const quiet = new Map();

/** 开发服务器上的一个 POST 接口：handler(req, body) 返回响应文字，抛错就是 400 */
function post(server, path, handler) {
  server.middlewares.use(path, (req, res) => {
    if (req.method !== 'POST') { res.statusCode = 405; return res.end('POST only'); }
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      try {
        res.end(handler(req, Buffer.concat(chunks).toString('utf8')));
      } catch (e) {
        res.statusCode = 400;
        res.end(e.message ?? String(e));
      }
    });
  });
}
