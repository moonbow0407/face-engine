/*
 * 对比页里的单个画面（?compare-frame，只在开发服务器上）：让同一个角色的几个画面跑出一模一样的结果。
 * - Math.random 换成固定种子的伪随机数（眨眼间隔、变体都靠它）
 * - performance.now 和事件的 timeStamp 换成只在每帧推进时才走的虚拟时钟（戳的计时、捧的时长、松手时刻都靠它）
 * - 关掉抗锯齿（start.js）：多重采样每次可能差几级颜色，会盖住真正的差别
 * - 主循环不自己跑，由对比页调用 __face.step 推进；requestAnimationFrame 换成定时器（后台标签页也能加载完）
 */
export function freeze() {
  let t = 1000;
  const SEED = 0x2f6b9e31;
  let seed = SEED;
  Math.random = () => { // mulberry32
    seed = (seed + 0x6d2b79f5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
  performance.now = () => t;
  // 松手等事件处理用的是 e.timeStamp（真实时间），也换成虚拟时钟
  Object.defineProperty(Event.prototype, 'timeStamp', { get: () => t, configurable: true });
  window.requestAnimationFrame = (cb) => setTimeout(() => cb(t), 16);
  return {
    advance(dt) { t += dt * 1000; },
    /** 模型建好后、开始模拟前重新播种：加载过程中 three 创建对象也会用随机数，两种加载方式用掉的个数不一样 */
    reseed() { seed = SEED; t = 1000; },
  };
}
