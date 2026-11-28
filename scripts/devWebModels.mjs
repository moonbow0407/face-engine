// 开发服务器上现场生成网页专用模型（地址加 ?webmodel 时用，对比页 ?compare 靠它验证）。
// 和构建用同一套代码（scripts/lib/webModel.mjs），所以对比的就是要上线的东西。
//   /__face/web/manifest.json?tex=web|orig   角色 id → { model, dir }；orig = 贴图用原图（只验证模型精简）
//   /__face/web/<id>.fem                      精简后的模型（不压缩）
//   /__face/web/<id>/<web|orig>/<贴图名>       贴图
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { buildWebModel, convertTexture } from './lib/webModel.mjs';
import { loadModelConfigs } from './optimize-models.mjs';

export function webModelMiddleware(server) {
  const root = server.config.root;
  const models = new Map(); // id → { key, built }
  const textures = new Map(); // 文件 + 修改时间 → 转换结果

  async function getModel(id) {
    const cfg = (await loadModelConfigs(root, server)).find((m) => m.id === id);
    if (!cfg) throw new Error(`没有角色 ${id}`);
    const pmx = join(root, 'public', decodeURI(cfg.model.file));
    const key = `${statSync(pmx).mtimeMs}|${JSON.stringify(cfg.model)}`;
    if (models.get(id)?.key !== key) models.set(id, { key, built: buildWebModel(pmx, cfg.model), model: cfg.model });
    return models.get(id);
  }

  return async (req, res, next) => {
    try {
      const url = new URL(req.url, 'http://x');
      const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
      if (parts[0] === 'manifest.json') {
        const tex = url.searchParams.get('tex') === 'orig' ? 'orig' : 'web';
        const all = await loadModelConfigs(root, server);
        const out = Object.fromEntries(all.map(({ id }) => [id, { model: `/__face/web/${id}.fem`, dir: `/__face/web/${id}/${tex}/` }]));
        return send(res, JSON.stringify(out), 'application/json');
      }
      if (parts.length === 1 && parts[0].endsWith('.fem')) {
        const { built } = await getModel(parts[0].slice(0, -4));
        return send(res, Buffer.from(built.bytes), 'application/octet-stream');
      }
      if (parts.length === 3) {
        const [id, mode, name] = parts;
        const { built, model } = await getModel(id);
        const t = built.textures.find((x) => x.name === name);
        if (!t?.file) { res.statusCode = 404; return res.end('no texture'); }
        if (mode === 'orig') return send(res, readFileSync(t.file));
        const key = `${t.file}|${statSync(t.file).mtimeMs}`;
        if (!textures.has(key)) textures.set(key, convertTexture(t.file, model.web));
        return send(res, (await textures.get(key)).bytes);
      }
      next();
    } catch (e) {
      res.statusCode = 500;
      res.end(String(e?.stack ?? e));
    }
  };
}

/** 按文件头给 Content-Type（贴图名统一成 t0.webp 这类，内容可能是 PNG） */
function send(res, buf, type) {
  const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
  res.setHeader('Content-Type', type ?? (b.subarray(0, 4).toString('latin1') === 'RIFF' ? 'image/webp'
    : b[0] === 0x89 ? 'image/png' : b[0] === 0xff ? 'image/jpeg' : b.subarray(0, 2).toString('latin1') === 'BM' ? 'image/bmp'
      : 'application/octet-stream'));
  res.setHeader('Cache-Control', 'no-store');
  res.end(b);
}
