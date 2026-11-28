import { mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { gzipSync, constants } from 'node:zlib';
import { buildWebModel, convertTexture } from './lib/webModel.mjs';

/** 运行时读取的清单：角色 id → 网页模型文件和贴图目录（src/core/loading.js 用）。放在根目录，不吃 /models 的长缓存 */
export const WEB_MANIFEST = 'face-models.json';

/**
 * 构建后处理：把每个角色的 PMX 换成网页专用模型（scripts/lib/webModel.mjs），只上传这些：
 *   models/web/<id>.<hash>.fem.gz     精简后的模型（gzip，浏览器用 DecompressionStream 解）
 *   models/web/<id>.<hash>/t0.webp …  用到的贴图（有损 WebP，误差大的退回无损）
 *   face-models.json                   清单
 * public/models 里的原始 PMX、贴图、说明文件一律不上传（模型说明禁止二次配布）。
 * 文件名带内容哈希：/models/* 缓存一周，模型更新后浏览器也会拿到新的。
 */
export function optimizeModels() {
  let root = '.';
  let outDir = 'dist';
  return {
    name: 'face-engine:web-models',
    apply: 'build',
    configResolved(cfg) { root = cfg.root; outDir = join(cfg.root, cfg.build.outDir); },
    async closeBundle() {
      const models = await loadModelConfigs(root);
      if (!models.length) return;
      const manifest = {};
      let before = 0, after = 0;
      mkdirSync(join(outDir, 'models/web'), { recursive: true });
      for (const { id, model } of models) {
        const pmx = join(root, 'public', decodeURI(model.file));
        const { bytes, textures, stats } = buildWebModel(pmx, model);
        const texOut = (await mapLimit(textures, 4, async (t) => {
          if (!t.file) { console.warn(`[web-models] ${id}：找不到贴图 ${t.src}，跳过`); return null; }
          return { ...t, ...(await convertTexture(t.file, model.web)) };
        })).filter(Boolean);
        const hash = createHash('sha1').update(bytes);
        for (const t of texOut) hash.update(t.bytes);
        const tag = `${id}.${hash.digest('hex').slice(0, 10)}`;
        const gz = gzipSync(bytes, { level: constants.Z_BEST_COMPRESSION });
        writeFileSync(join(outDir, 'models/web', `${tag}.fem.gz`), gz);
        mkdirSync(join(outDir, 'models/web', tag), { recursive: true });
        for (const t of texOut) writeFileSync(join(outDir, 'models/web', tag, t.name), t.bytes);
        manifest[id] = { model: `/models/web/${tag}.fem.gz`, dir: `/models/web/${tag}/`, bytes: gz.length };

        const orig = statSync(pmx).size + texOut.reduce((s, t) => s + statSync(t.file).size, 0);
        const now = gz.length + texOut.reduce((s, t) => s + t.bytes.length, 0);
        before += orig; after += now;
        const modes = texOut.reduce((m, t) => ({ ...m, [t.mode]: (m[t.mode] ?? 0) + 1 }), {});
        console.log(`[web-models] ${id}：顶点 ${stats.vertices.join('→')}，面 ${stats.faces.join('→')}，表情 ${stats.morphs.join('→')}，`
          + `贴图 ${texOut.length} 张 ${JSON.stringify(modes)}；${mb(orig)} → ${mb(now)} MB`);
      }
      // 原始素材不上传：public/models 里除了刚生成的 web/ 全删掉
      for (const e of readdirSync(join(outDir, 'models'))) if (e !== 'web') rmSync(join(outDir, 'models', e), { recursive: true, force: true });
      writeFileSync(join(outDir, WEB_MANIFEST), JSON.stringify(manifest));
      console.log(`[web-models] 合计 ${mb(before)} → ${mb(after)} MB；原始模型和贴图没有上传`);
    },
  };
}

const mb = (n) => (n / 1048576).toFixed(1);

/** 按固定并发跑异步映射，结果保持原顺序（确保贴图顺序与哈希稳定） */
async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); }
  }));
  return out;
}

/** 站点里每个角色的模型层配置（src/characters/<id>/model.js）。借 Vite 加载，配置里 import 的 JSON 等都能用 */
export async function loadModelConfigs(root, server = null) {
  let dirs = [];
  try { dirs = readdirSync(join(root, 'src/characters'), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); } catch { return []; }
  const own = !server;
  if (own) {
    const { createServer } = await import('vite');
    server = await createServer({ root, configFile: false, logLevel: 'error', appType: 'custom',
      server: { middlewareMode: true, hmr: false }, optimizeDeps: { noDiscovery: true, include: [] } });
  }
  try {
    const out = [];
    for (const id of dirs) {
      try {
        const model = (await server.ssrLoadModule(`/src/characters/${id}/model.js`)).default;
        if (model?.file) out.push({ id, model });
      } catch (e) { console.warn(`[web-models] 读不了 ${id} 的 model.js：${e.message}`); }
    }
    return out;
  } finally {
    if (own) await server.close();
  }
}
