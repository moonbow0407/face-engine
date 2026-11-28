/**
 * 网页专用模型（.fem，见 webModelFormat.js）在哪：正式构建读根目录的 face-models.json（scripts/optimize-models.mjs 生成）；
 * 开发时加 ?webmodel 由开发服务器现场生成（?webmodel=orig：模型精简、贴图用原图，对比页用来验证精简是否无损）。
 * 没有就返回 null，照旧加载 PMX。
 */
export async function findWebModel(id) {
  const q = new URLSearchParams(location.search);
  const url = import.meta.env.PROD ? '/face-models.json'
    : q.has('webmodel') ? `/__face/web/manifest.json?tex=${q.get('webmodel') === 'orig' ? 'orig' : 'web'}` : null;
  if (!url) return null;
  try {
    const res = await fetch(url, { cache: 'no-cache' });
    return res.ok ? (await res.json())[id] ?? null : null;
  } catch {
    return null;
  }
}

/** 下载网页模型的字节（gzip 的话解压） */
export function fetchWebModel(entry, onProgress) {
  return download(entry.model, entry.bytes, onProgress, true);
}

/**
 * 下载 PMX 原始字节。
 * 线上构建有 gzip 版（scripts/optimize-models.mjs 生成，体积约一半），浏览器支持 DecompressionStream 就用它；
 * 开发环境、老浏览器、或 gzip 版取不到时，回退到原始 .pmx。解压后的字节与原文件完全一致。
 */
export async function fetchPmx(url, sizeHint, onProgress) {
  if (import.meta.env.PROD && typeof DecompressionStream === 'function') {
    try {
      return await download(`${url}.gz`, 0, onProgress, true);
    } catch (err) {
      console.warn('[模型] gzip 版加载失败，改用原始 PMX', err);
    }
  }
  return download(url, sizeHint, onProgress, false);
}

/** 有等价 WebP 的 PNG 贴图地址集合；开发环境或取不到清单时为空（照常加载 PNG） */
export async function fetchWebpList() {
  if (!import.meta.env.PROD) return new Set();
  try {
    const res = await fetch('/models/webp.json');
    return new Set(res.ok ? await res.json() : []);
  } catch {
    return new Set();
  }
}

async function download(url, sizeHint, onProgress, gzipped) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}：${url}`);
  const total = Number(res.headers.get('content-length')) || sizeHint;
  const bytes = await readAll(res.body, (n) => onProgress(total ? Math.min(1, n / total) : 0));
  // 万一服务器自己带了 Content-Encoding，fetch 已经解过压，这里看文件头判断
  const isGzip = bytes[0] === 0x1f && bytes[1] === 0x8b;
  if (!gzipped || !isGzip) return bytes.buffer;
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}

async function readAll(body, onBytes) {
  const reader = body.getReader();
  const chunks = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.byteLength;
    onBytes(loaded);
  }
  const out = new Uint8Array(loaded);
  let off = 0;
  for (const c of chunks) { out.set(c, off); off += c.byteLength; }
  return out;
}
