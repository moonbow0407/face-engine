/*
 * 网页专用模型格式（.fem）：构建时从 PMX 生成（scripts/lib/webModel.mjs），浏览器里还原成 three.js 的
 * PMX 解析器输出的那个数据对象，再交给 MMDLoader 原来的网格构建器。所以只要保留下来的数据一样，画面就一样。
 *
 * 只存网格构建器和引擎会读的东西：顶点（位置、法线、UV、蒙皮）、面、材质、骨骼、顶点表情、UV 表情、贴图名。
 * 不存：追加 UV、SDEF 参数、轮廓倍率、刚体、关节、显示枠、其它类型的表情（加载器和引擎都不读）。
 *
 * 布局：'FEM1' | 头部 JSON 的字节数 u32 | 头部 JSON（UTF-8，补齐到 4 字节）| 各个数组（顺序见 header.arrays，各自补齐到 4 字节）
 * 整个文件再 gzip（服务器不压缩二进制，浏览器用 DecompressionStream 解）。
 */
const MAGIC = 0x314d4546; // 'FEM1'（小端）

const TYPES = { f32: Float32Array, u32: Uint32Array, u16: Uint16Array, i32: Int32Array, u8: Uint8Array };

/** 解析器输出的 PMX 数据对象 → 字节 */
export function encodeWebModel(data) {
  const n = data.vertices.length;
  const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  const skinN = new Uint8Array(n), skinI = new Int32Array(n * 4), skinW = new Float32Array(n * 4);
  data.vertices.forEach((v, i) => {
    pos.set(v.position, i * 3); nrm.set(v.normal, i * 3); uv.set(v.uv, i * 2);
    if (v.skinIndices.length !== v.skinWeights.length || v.skinIndices.length > 4) throw new Error(`顶点 ${i} 的蒙皮数据不支持`);
    skinN[i] = v.skinIndices.length;
    skinI.set(v.skinIndices, i * 4); skinW.set(v.skinWeights, i * 4);
  });
  const faces = new (n < 65536 ? Uint16Array : Uint32Array)(data.faces.length * 3);
  data.faces.forEach((f, i) => faces.set(f.indices, i * 3));

  const morphs = data.morphs.filter((m) => m.type === 1 || m.type === 3);
  const mIdx = [], mVal = [];
  for (const m of morphs) for (const e of m.elements) { mIdx.push(e.index); mVal.push(...(m.type === 1 ? e.position : e.uv)); }

  const arrays = { pos, nrm, uv, skinN, skinI, skinW, faces, mIdx: new Uint32Array(mIdx), mVal: new Float32Array(mVal) };
  const header = {
    metadata: { ...data.metadata, format: 'pmx', vertexCount: n, faceCount: data.faces.length, morphCount: morphs.length,
      rigidBodyCount: 0, constraintCount: 0, frameCount: 0, additionalUvNum: 0 },
    textures: data.textures,
    materials: data.materials,
    bones: data.bones,
    morphs: morphs.map(({ name, englishName, panel, type, elementCount }) => ({ name, englishName, panel, type, elementCount })),
    arrays: Object.entries(arrays).map(([name, a]) => [name, Object.keys(TYPES).find((k) => a instanceof TYPES[k]), a.length]),
  };
  const head = new TextEncoder().encode(JSON.stringify(header));
  const pad = (x) => (x + 3) & ~3;
  let size = 8 + pad(head.length);
  for (const a of Object.values(arrays)) size += pad(a.byteLength);
  const out = new Uint8Array(size);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, MAGIC, true);
  dv.setUint32(4, head.length, true);
  out.set(head, 8);
  let off = 8 + pad(head.length);
  for (const a of Object.values(arrays)) { out.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), off); off += pad(a.byteLength); }
  return out;
}

/** 字节 → 和 PMX 解析器输出同样形状的数据对象（MMDLoader 的网格构建器直接能用） */
export function decodeWebModel(buffer) {
  const dv = new DataView(buffer);
  if (dv.getUint32(0, true) !== MAGIC) throw new Error('不是网页模型文件（.fem）');
  const headLen = dv.getUint32(4, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, headLen)));
  const a = {};
  let off = 8 + ((headLen + 3) & ~3);
  for (const [name, type, length] of header.arrays) {
    const T = TYPES[type];
    a[name] = new T(buffer, off, length);
    off += (length * T.BYTES_PER_ELEMENT + 3) & ~3;
  }
  const n = header.metadata.vertexCount;
  const vertices = new Array(n);
  for (let i = 0; i < n; i++) {
    const k = a.skinN[i];
    vertices[i] = {
      position: [a.pos[i * 3], a.pos[i * 3 + 1], a.pos[i * 3 + 2]],
      normal: [a.nrm[i * 3], a.nrm[i * 3 + 1], a.nrm[i * 3 + 2]],
      uv: [a.uv[i * 2], a.uv[i * 2 + 1]],
      skinIndices: Array.from(a.skinI.subarray(i * 4, i * 4 + k)),
      skinWeights: Array.from(a.skinW.subarray(i * 4, i * 4 + k)),
    };
  }
  const faces = new Array(header.metadata.faceCount);
  for (let i = 0; i < faces.length; i++) faces[i] = { indices: [a.faces[i * 3], a.faces[i * 3 + 1], a.faces[i * 3 + 2]] };
  let e = 0, v = 0;
  const morphs = header.morphs.map((m) => {
    const w = m.type === 1 ? 3 : 4;
    const elements = new Array(m.elementCount);
    for (let j = 0; j < m.elementCount; j++, e++, v += w) {
      const val = Array.from(a.mVal.subarray(v, v + w));
      elements[j] = m.type === 1 ? { index: a.mIdx[e], position: val } : { index: a.mIdx[e], uv: val };
    }
    return { ...m, elements };
  });
  return { metadata: header.metadata, vertices, faces, textures: header.textures, materials: header.materials, bones: header.bones, morphs, frames: [], rigidBodies: [], constraints: [] };
}
