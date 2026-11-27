// 模型概况：材质、表情（按面板）、头部附近骨骼、刚体。写角色的 model.js 时对照这里的名字，不要编
// 用法：face-engine inspect <模型.pmx> [--json 报告.json]
import { writeFileSync } from 'node:fs';
import { readPmx, round } from './lib/pmx.mjs';

const MORPH_TYPES = ['group', 'vertex', 'bone', 'uv', 'uv1', 'uv2', 'uv3', 'uv4', 'material'];

export function inspect(file) {
  const pmx = readPmx(file);
  const v = pmx.vertices;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const p of v) for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], p.position[i]); max[i] = Math.max(max[i], p.position[i]); }
  return {
    name: pmx.metadata.modelName,
    vertices: v.length,
    bbox: { min: min.map((x) => round(x)), max: max.map((x) => round(x)) },
    materials: pmx.materials.map((m, i) => ({
      i, name: m.name, faces: m.faceCount,
      tex: pmx.textures[m.textureIndex] ?? null,
      edge: round(m.edgeSize, 2),
    })),
    bones: pmx.bones.map((b, i) => ({ i, name: b.name, parent: b.parentIndex, pos: b.position.map((x) => round(x, 2)) })),
    morphs: pmx.morphs.map((m, i) => ({ i, name: m.name, panel: m.panel, type: MORPH_TYPES[m.type], n: m.elementCount })),
    rigidBodies: pmx.rigidBodies.length,
    constraints: pmx.constraints.length,
  };
}

export function run(args) {
  const file = args._[0];
  if (!file) {
    console.log('用法：face-engine inspect <模型.pmx> [--json 报告.json]');
    process.exit(1);
  }
  const r = inspect(file);
  if (args.json) writeFileSync(args.json, JSON.stringify(r, null, 1));
  const headY = r.bbox.max[1] - (r.bbox.max[1] - r.bbox.min[1]) * 0.15;
  console.log(`模型：${r.name}  顶点 ${r.vertices}  材质 ${r.materials.length}  骨骼 ${r.bones.length}  表情 ${r.morphs.length}  刚体 ${r.rigidBodies}  关节 ${r.constraints}`);
  console.log('包围盒', r.bbox);
  console.log('\n材质（序号 名字 面数 贴图）：');
  for (const m of r.materials) console.log(`  ${m.i} ${m.name}  ${m.faces}  ${m.tex ?? '-'}`);
  console.log('\n表情（面板 1 眉 / 2 眼 / 3 嘴 / 4 其它；类型 vertex 顶点、uv 贴图、group 组合）：');
  for (const p of [1, 2, 3, 4, 0]) {
    const list = r.morphs.filter((m) => m.panel === p);
    if (list.length) console.log(`  [${p}] ${list.map((m) => `${m.name}(${m.type})`).join('  ')}`);
  }
  console.log('\n头部附近骨骼：');
  console.log(`  ${r.bones.filter((b) => b.pos[1] > headY || /頭|首|目|頬|ほほ|顎|舌|口|眉/.test(b.name)).map((b) => `${b.name}(${b.pos.join(',')})`).join('  ')}`);
}
