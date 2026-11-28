/*
 * 拉脸音效的合成版：public/sfx/ 里没有采样文件时用它，直接算出三段 AudioBuffer。
 *   tension 抓紧（橡皮被拉长的"吱"）、rub 揉动（可循环的软"咕啾"）、release 松手（"啵嘤"回弹）
 * 自己放了 pull-tension / pull-rub / pull-release.wav 就用采样，这里不起作用。
 */
const TAU = Math.PI * 2;

export function synthPullSample(ctx, name) {
  const sr = ctx.sampleRate;
  const make = (sec, fn) => {
    const n = Math.round(sec * sr);
    const buf = ctx.createBuffer(1, n, sr);
    const d = buf.getChannelData(0);
    fn(d, n);
    let peak = 0;
    for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(d[i]));
    if (peak > 0) for (let i = 0; i < n; i++) d[i] *= 0.9 / peak;
    return buf;
  };
  // 一阶低通 / 高通的小工具（逐样本）
  const lowpass = (fc) => { const a = Math.exp((-TAU * fc) / sr); let y = 0; return (x) => (y = (1 - a) * x + a * y); };

  if (name === 'tension') {
    return make(0.48, (d, n) => {
      const lp = lowpass(2200), np = lowpass(1400);
      let ph = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr, u = t / 0.48;
        const f = 170 + 260 * Math.pow(u, 0.6) + 18 * Math.sin(TAU * 7 * t); // 越拉越紧，音高往上走，带一点抖
        ph += (TAU * f) / sr;
        const grit = 0.6 + 0.4 * Math.sin(TAU * 43 * t + 3 * Math.sin(TAU * 11 * t)); // 摩擦的颗粒感
        const env = Math.min(1, t / 0.025) * (u < 0.8 ? 1 : 1 - (u - 0.8) / 0.2);
        const tone = Math.sin(ph) + 0.35 * Math.sin(2 * ph) + 0.15 * Math.sin(3 * ph);
        d[i] = env * (lp(tone * grit) * 0.8 + np(Math.random() * 2 - 1) * 0.12);
      }
    });
  }
  if (name === 'rub') {
    const sec = 1.2; // 所有调制频率在 1.2 秒内都是整数周期，循环接缝听不出来
    return make(sec, (d, n) => {
      const lp = lowpass(900), lp2 = lowpass(300);
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        const squish = 0.5 + 0.5 * Math.sin(TAU * (5 / sec) * t); // 一揉一松
        const body = Math.sin(TAU * 125 * t + 2 * Math.sin(TAU * (5 / sec) * t)); // 125 Hz × 1.2 秒 = 150 个周期
        const noise = lp(Math.random() * 2 - 1) - lp2(Math.random() * 2 - 1) * 0.5;
        d[i] = squish * squish * (0.55 * body * 0.35 + 0.9 * noise);
      }
    });
  }
  // release
  return make(0.32, (d, n) => {
    const lp = lowpass(3000);
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const f = 150 + 520 * Math.exp(-t / 0.045) + 25 * Math.exp(-t / 0.1) * Math.sin(TAU * 22 * t); // 先高后低，回弹时晃两下
      ph += (TAU * f) / sr;
      const env = Math.min(1, t / 0.003) * Math.exp(-t / 0.085);
      const click = t < 0.012 ? (Math.random() * 2 - 1) * (1 - t / 0.012) * 0.4 : 0;
      d[i] = env * lp(Math.sin(ph) + 0.25 * Math.sin(2 * ph)) + click;
    }
  });
}
