// 量脸部标志点，给 model.face 一个起点（形变、点击、音游轨道都在这个坐标系里算，见 src/rig/faceFrame.js）
// 用法：face-engine measure <模型.pmx> --skin <皮肤材质,…> --mouth <口腔或牙齿材质,…>
//
// 规则（在手工量过的模型上验证过，误差 < 0.01）：
//   noseZ     鼻尖：皮肤里 x≈0 处 z 最大的点
//   mouthY    嘴角高度：嘴部材质（口腔 / 牙齿）|x| 最大的顶点的 y
//   halfWidth 头部半宽：皮肤 |x| 最大值
//   cheek     脸颊点：脸部坐标 (0.45, 0.18) 处的皮肤表面点（引擎默认的脸颊位置）
// 这只是起点：嘴角画在贴图上、皮肤带耳朵等情况会量偏，以实际戳拉的效果为准。
import { readPmx, materialVertices, pointsOf, round } from './lib/pmx.mjs';

export function measureFace(file, { skin, mouth }) {
  const pmx = readPmx(file);
  const sets = materialVertices(pmx);
  const missing = [...skin, ...mouth].filter((n) => !sets[n]);
  if (missing.length) throw new Error(`模型里没有这些材质：${missing.join('、')}（用 face-engine inspect 看材质名）`);
  const S_ = pointsOf(pmx, sets, skin);
  const M = pointsOf(pmx, sets, mouth);

  const halfWidth = Math.max(...S_.map((p) => Math.abs(p[0])));
  const mid = S_.filter((p) => Math.abs(p[0]) < 0.03 * halfWidth);
  const nose = mid.reduce((a, b) => (b[2] > a[2] ? b : a));
  const corner = M.reduce((a, b) => (Math.abs(b[0]) > Math.abs(a[0]) ? b : a));
  const mouthY = corner[1];

  // 脸颊点：在 (0.45S, mouthY + 0.18S) 附近找最靠前的皮肤顶点作表面深度
  const cx = 0.45 * halfWidth;
  const cy = mouthY + 0.18 * halfWidth;
  const near = S_.filter((p) => Math.hypot(p[0] - cx, p[1] - cy) < 0.05 * halfWidth);
  const cz = near.length ? Math.max(...near.map((p) => p[2])) : nose[2] - 0.28 * halfWidth;

  return {
    face: {
      halfWidth: round(halfWidth),
      mouthY: round(mouthY),
      noseZ: round(nose[2]),
      cheek: [round(cx), round(cy), round(cz)],
    },
    notes: {
      noseTip: nose.map((x) => round(x)),
      mouthCorner: corner.map((x) => round(x)),
      cheekSamples: near.length,
    },
  };
}

export function run(args) {
  const file = args._[0];
  const list = (v) => String(v ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const skin = list(args.skin);
  const mouth = list(args.mouth);
  if (!file || !skin.length || !mouth.length) {
    console.log('用法：face-engine measure <模型.pmx> --skin <皮肤材质,…> --mouth <口腔或牙齿材质,…>');
    process.exit(1);
  }
  const { face, notes } = measureFace(file, { skin, mouth });
  console.log('model.face 建议值：');
  console.log(JSON.stringify(face));
  console.log('依据：鼻尖', notes.noseTip, '嘴角', notes.mouthCorner, `脸颊点附近 ${notes.cheekSamples} 个顶点`);
  if (!notes.cheekSamples) console.log('! 脸颊点附近没有皮肤顶点，cheek 的 z 是估算的');
}
