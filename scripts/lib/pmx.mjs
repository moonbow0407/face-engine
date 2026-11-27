// 读 PMX（坐标与 MMDLoader 加载后一致：右手系，正脸朝 +z），按材质取顶点
import { readFileSync } from 'node:fs';
import { MMDParser } from 'three/examples/jsm/libs/mmdparser.module.js';

export function readPmx(file) {
  const buf = readFileSync(file);
  return new MMDParser.Parser().parsePmx(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), true);
}

/** 材质名 → 该材质用到的顶点下标集合 */
export function materialVertices(pmx) {
  const sets = {};
  let start = 0;
  for (const m of pmx.materials) {
    const s = new Set();
    for (let t = start; t < start + m.faceCount; t++) for (const i of pmx.faces[t].indices) s.add(i);
    sets[m.name] = s;
    start += m.faceCount;
  }
  return sets;
}

/** 若干材质的顶点坐标（去重） */
export function pointsOf(pmx, sets, names) {
  const idx = new Set(names.flatMap((n) => [...(sets[n] ?? [])]));
  return [...idx].map((i) => pmx.vertices[i].position.slice());
}

export const round = (x, d = 3) => +x.toFixed(d);
