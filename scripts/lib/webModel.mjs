// PMX → 网页专用模型：精简 + 贴图转换。构建（scripts/optimize-models.mjs）和开发服务器（vite.js）共用。
//
// 精简只去掉网页上用不到的东西，画面应当逐像素不变（?compare 对比页验证）：
//   - 没用到的顶点表情（引擎加载时本来就会丢掉）；其它类型的表情、刚体、关节、追加 UV（加载器不读）
//   - 镜头怎么都拍不到的三角形（全景下沿再往下留余量）和因此没人用的顶点、贴图。model.web.trim = false 可关掉
// 贴图：有损 WebP（质量 90，透明通道无损），和原图比误差太大就退回无损；BMP / TGA 等原样保留。
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, extname, join } from 'node:path';
import sharp from 'sharp';
import { readPmx } from './pmx.mjs';
import { encodeWebModel } from '../../src/core/webModelFormat.js';
import { usedMorphNames } from '../../src/expression/morphs.js';

const NARROWEST = 0.3; // 按这么窄的竖屏（宽 / 高）估算镜头最低能看到哪里

/** 镜头最低能看到的高度（模型坐标）再往下留余量；低于它的三角形可以去掉。算法对应 src/core/stage.js 的取景 */
export function trimHeight(camera) {
  const y = Math.min(camera.wideY, camera.wideYPortrait ?? camera.wideY) + 0.25;
  const half = Math.max(camera.wideHeight / 2, (camera.wideWidthPortrait ?? camera.wideWidth) / (2 * NARROWEST));
  return y - half * 1.15 - 0.5;
}

/**
 * @param {string} pmxFile 磁盘上的 PMX
 * @param {object} model   角色的模型层配置（model.js）
 * @returns {{ data, bytes: Uint8Array, textures: { name, file }[], stats }}
 */
export function buildWebModel(pmxFile, model) {
  const data = readPmx(pmxFile);
  const before = { vertices: data.vertices.length, faces: data.faces.length, morphs: data.morphs.length, textures: data.textures.length };
  const keep = usedMorphNames(model);

  // 1. 三角形：去掉三个顶点都在切线以下的
  const trim = model.web?.trim !== false;
  const cut = trim ? trimHeight(model.camera) : -Infinity;
  const keptFaces = [];
  let start = 0;
  for (const m of data.materials) {
    const faces = data.faces.slice(start, start + m.faceCount);
    start += m.faceCount;
    const kept = faces.filter((f) => f.indices.some((i) => data.vertices[i].position[1] >= cut));
    m.faceCount = kept.length;
    keptFaces.push(...kept);
  }

  // 2. 顶点：只留还被用到的，保持原来的先后顺序重新编号
  const used = new Uint8Array(data.vertices.length);
  for (const f of keptFaces) for (const i of f.indices) used[i] = 1;
  const remap = new Int32Array(data.vertices.length).fill(-1);
  const vertices = [];
  data.vertices.forEach((v, i) => { if (used[i]) { remap[i] = vertices.length; vertices.push(v); } });
  data.faces = keptFaces.map((f) => ({ indices: f.indices.map((i) => remap[i]) }));
  data.vertices = vertices;

  // 3. 表情：用到的顶点表情 + 全部 UV 表情（漫画符号用），元素按新编号，落在去掉的顶点上的丢掉
  data.morphs = data.morphs
    .filter((m) => (m.type === 1 && keep.has(m.name)) || m.type === 3)
    .map((m) => {
      const elements = m.elements.filter((e) => remap[e.index] >= 0).map((e) => ({ ...e, index: remap[e.index] }));
      return { ...m, elements, elementCount: elements.length };
    });

  // 4. 贴图：只留还有三角形的材质用到的，改成不透露原文件名的 t0、t1……
  const texRemap = new Map();
  const textures = [];
  const dir = dirname(pmxFile);
  const useTex = (idx) => {
    if (idx < 0 || idx >= data.textures.length) return idx;
    if (!texRemap.has(idx)) {
      const src = data.textures[idx].replaceAll('\\', '/');
      const file = findCaseInsensitive(dir, src);
      const ext = extname(src).toLowerCase();
      const name = `t${textures.length}${/\.(png|jpe?g)$/.test(ext) ? '.webp' : ext}`;
      texRemap.set(idx, textures.length);
      textures.push({ name, file, src });
    }
    return texRemap.get(idx);
  };
  // 切完变空的材质保留（0 个面）：材质的个数和顺序不变，加载器创建材质的顺序也就和原模型一样
  for (const m of data.materials) {
    if (!m.faceCount) { m.textureIndex = -1; m.envTextureIndex = -1; if (m.toonFlag === 0) m.toonIndex = -1; continue; }
    m.textureIndex = useTex(m.textureIndex);
    m.envTextureIndex = useTex(m.envTextureIndex);
    if (m.toonFlag === 0) m.toonIndex = useTex(m.toonIndex);
  }
  data.textures = textures.map((t) => t.name);
  data.rigidBodies = [];
  data.constraints = [];

  const bytes = encodeWebModel(data);
  const stats = {
    vertices: [before.vertices, data.vertices.length], faces: [before.faces, data.faces.length],
    morphs: [before.morphs, data.morphs.length], textures: [before.textures, textures.length], cut: trim ? +cut.toFixed(2) : null,
  };
  return { data, bytes, textures, stats };
}

/** 贴图路径大小写常常和磁盘对不上（TEX / Tex / tex）：逐级不区分大小写地找 */
function findCaseInsensitive(dir, rel) {
  let cur = dir;
  for (const part of rel.split('/').filter(Boolean)) {
    const direct = join(cur, part);
    if (existsSync(direct)) { cur = direct; continue; }
    let names = [];
    try { names = readdirSync(cur); } catch { /* 目录不存在 */ }
    const hit = names.find((n) => n.toLowerCase() === part.toLowerCase());
    if (!hit) return null;
    cur = join(cur, hit);
  }
  return cur;
}

/**
 * 一张贴图 → 网页用的字节。PNG / JPG 转有损 WebP（透明通道无损）；和原图的误差（PSNR）不够就提高质量，
 * 还不够就无损。其它格式（BMP、TGA）原样返回。返回 { bytes, mode, psnr }。
 */
export async function convertTexture(file, { quality = 90, minPsnr = 38 } = {}) {
  const src = readFileSync(file);
  if (!/\.(png|jpe?g)$/i.test(file)) return { bytes: src, mode: 'original' };
  const decode = (input) => sharp(input).ensureAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
  const ref = await decode(src);
  for (const q of [quality, 97]) {
    const webp = await sharp(src).keepIccProfile().webp({ quality: q, alphaQuality: 100, smartSubsample: true, effort: 6 }).toBuffer();
    const psnr = psnrOf(ref, await decode(webp));
    if (psnr >= minPsnr) return { bytes: webp, mode: `q${q}`, psnr: +psnr.toFixed(1) };
  }
  const lossless = await sharp(src).keepIccProfile().webp({ lossless: true, exact: true, effort: 6 }).toBuffer();
  return { bytes: lossless, mode: 'lossless', psnr: Infinity };
}

/** 两张 RGBA 图的 PSNR（只算 RGB，按原图透明度加权：完全透明的像素不算） */
function psnrOf(a, b) {
  if (a.info.width !== b.info.width || a.info.height !== b.info.height) return 0;
  let se = 0, w = 0;
  const A = a.data, B = b.data;
  for (let i = 0; i < A.length; i += 4) {
    const alpha = A[i + 3] / 255;
    if (!alpha) continue;
    if (A[i + 3] !== B[i + 3]) return 0; // 透明度必须完全一样（加载器按它判断材质透不透明）
    se += alpha * ((A[i] - B[i]) ** 2 + (A[i + 1] - B[i + 1]) ** 2 + (A[i + 2] - B[i + 2]) ** 2);
    w += alpha * 3;
  }
  return w && se ? 10 * Math.log10((255 * 255 * w) / se) : Infinity;
}
