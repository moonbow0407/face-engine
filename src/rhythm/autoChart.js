/*
 * 自动谱面：从一首歌的音频估出 BPM、首拍，按每小节的响度排出简单谱面。
 * 纯计算，输入是解码后的单声道采样（浏览器里 decodeAudioData 得到），开发页 ?chart= 调用（src/ui/chartTool.js）。
 *
 * 做法：
 *   1. 起音包络：低频（底鼓）和高频（镲、人声辅音）两路能量的对数增量，减去局部均值
 *   2. 节拍：在 70~190 BPM 里扫，用包络在该周期上的傅里叶分量强度打分（加上两倍频的支持，避免估成一半），再细扫到 0.002 BPM
 *   3. 相位 = 该分量的相角；四个可能的小节起点里取低频起音最强的那个当强拍
 *   4. 谱面：小节按响度分档，安静的小节少点，热闹的多点，每 4 小节最后一小节放一个长按，音符都落在拍子上
 */

/** samples: Float32Array（单声道），sr: 采样率 → { bpm, beatSec, beatOffset, end, bars: [{ at, loud }] } */
export function analyzeBeat(samples, sr) {
  const hop = Math.max(64, Math.round(sr / 172));
  const fps = sr / hop;
  const n = Math.floor(samples.length / hop);
  const eLow = new Float32Array(n), eHigh = new Float32Array(n), rms = new Float32Array(n);
  const a = Math.exp((-2 * Math.PI * 150) / sr);
  let lp = 0, prev = 0;
  for (let f = 0; f < n; f++) {
    let sl = 0, sh = 0, s2 = 0;
    for (let i = f * hop, e = i + hop; i < e; i++) {
      const x = samples[i];
      lp = (1 - a) * x + a * lp;
      const d = x - prev; prev = x;
      sl += lp * lp; sh += d * d; s2 += x * x;
    }
    eLow[f] = Math.log1p(1e4 * sl / hop);
    eHigh[f] = Math.log1p(1e4 * sh / hop);
    rms[f] = Math.sqrt(s2 / hop);
  }
  const onLow = onset(eLow, fps), onHigh = onset(eHigh, fps);
  const env = new Float32Array(n);
  for (let f = 0; f < n; f++) env[f] = onLow[f] + 0.7 * onHigh[f];

  // 有声部分：开头、结尾
  const loud = smooth(rms, Math.round(fps * 0.3));
  const peak = loud.reduce((m, v) => Math.max(m, v), 0) || 1;
  let first = 0, last = n - 1;
  while (first < n - 1 && loud[first] < 0.06 * peak) first++;
  while (last > first && loud[last] < 0.04 * peak) last--;

  // 节拍：粗扫 → 细扫
  const strength = (bpm) => {
    const w = (2 * Math.PI * bpm) / 60 / fps;
    let re = 0, im = 0;
    for (let f = first; f <= last; f++) { re += env[f] * Math.cos(w * f); im -= env[f] * Math.sin(w * f); }
    return { mag: Math.hypot(re, im), phase: Math.atan2(im, re) };
  };
  const prior = (bpm) => Math.exp(-0.5 * (Math.log2(bpm / 125) / 0.7) ** 2);
  const score = (bpm) => (strength(bpm).mag + 0.5 * strength(bpm * 2).mag) * prior(bpm);
  let best = 120, bestScore = -1;
  for (let b = 70; b <= 190; b += 0.25) { const sc = score(b); if (sc > bestScore) { bestScore = sc; best = b; } }
  for (const [range, step] of [[0.5, 0.02], [0.03, 0.002]]) {
    const c = best;
    for (let b = c - range; b <= c + range; b += step) { const sc = score(b); if (sc > bestScore) { bestScore = sc; best = b; } }
  }
  // 粗相位：分量相角
  let P = (fps * 60) / best;
  let phi = ((-strength(best).phase / (2 * Math.PI)) * P) % P;
  if (phi < 0) phi += P;

  // 精修：在每个预测的拍子附近找真正的起音，对 (拍序号, 起音帧) 做直线拟合，得到更准的周期和相位。
  // 只靠频谱峰，整首歌下来周期差 0.05% 就会让中段的拍子偏几十毫秒
  const meanEnv = env.slice(first, last + 1).reduce((s, v) => s + v, 0) / Math.max(1, last - first + 1);
  const onsetsNear = (P0, phi0) => {
    const pts = [];
    for (let k = Math.ceil((first - phi0) / P0); phi0 + k * P0 <= last; k++) {
      const c = phi0 + k * P0, lo = Math.max(1, Math.round(c - 0.15 * P0)), hi = Math.min(n - 2, Math.round(c + 0.15 * P0));
      let fm = -1, vm = 1.5 * meanEnv;
      for (let f = lo; f <= hi; f++) if (env[f] > vm) { vm = env[f]; fm = f; }
      if (fm < 0) continue;
      const a0 = env[fm - 1], a2 = env[fm + 1], den = a0 - 2 * vm + a2; // 抛物线插值到帧内
      pts.push([k, fm + (den < 0 ? (0.5 * (a0 - a2)) / den : 0)]);
    }
    return pts;
  };
  const fit = (pts, fixedP) => {
    if (pts.length < 8) return null;
    let p = fixedP;
    if (!p) {
      const mk = pts.reduce((s, [k]) => s + k, 0) / pts.length, mf = pts.reduce((s, [, f]) => s + f, 0) / pts.length;
      let sxy = 0, sxx = 0;
      for (const [k, f] of pts) { sxy += (k - mk) * (f - mf); sxx += (k - mk) ** 2; }
      p = sxy / sxx;
    }
    const offs = pts.map(([k, f]) => f - k * p).sort((x, y) => x - y);
    const o = offs[offs.length >> 1]; // 中位数，不怕个别切分音
    const res = pts.map(([k, f]) => Math.abs(f - (o + k * p))).sort((x, y) => x - y);
    return { P: p, phi: o, mad: res[res.length >> 1] };
  };
  for (let it = 0; it < 3; it++) {
    let pts = onsetsNear(P, phi);
    const r0 = fit(pts);
    if (!r0) break;
    pts = pts.filter(([k, f]) => Math.abs(f - (r0.phi + k * r0.P)) < 0.06 * r0.P); // 去掉离网格远的点再拟合一次
    const r = fit(pts) ?? r0;
    P = r.P; phi = r.phi;
  }
  best = (fps * 60) / P;
  // 多数歌是整数 BPM：吸附到整数后拟合得差不多好，就用整数
  const rounded = Math.round(best);
  if (Math.abs(best - rounded) < 0.15) {
    const pts = onsetsNear(P, phi);
    const free = fit(pts), snap = fit(pts, (fps * 60) / rounded);
    if (free && snap && snap.mad <= free.mad * 1.25 + 0.3) { best = rounded; P = snap.P; phi = snap.phi; }
  }
  phi = ((phi % P) + P) % P;
  const beatSec = 60 / best;
  const frameTime = (f) => (f + 0.5) / fps;
  const beatAt = (k) => frameTime(phi + k * P);
  const kFirst = Math.max(0, Math.ceil((first - phi) / P) - 1);
  const kLast = Math.floor((last - phi) / P);

  // 强拍：四种小节起点里，取低频起音（底鼓）加起来最强的
  const near = (arr, t) => { const f = Math.round(t * fps - 0.5); let m = 0; for (let i = f - 2; i <= f + 2; i++) if (i >= 0 && i < n) m = Math.max(m, arr[i]); return m; };
  let down = 0, downScore = -1;
  for (let j = 0; j < 4; j++) {
    let sc = 0;
    for (let k = kFirst + j; k <= kLast; k += 4) sc += near(onLow, beatAt(k));
    if (sc > downScore) { downScore = sc; down = j; }
  }
  const k0 = kFirst + down;
  const bars = [];
  for (let k = k0; k + 4 <= kLast + 1; k += 4) {
    const f0 = Math.round(beatAt(k) * fps), f1 = Math.round(beatAt(k + 4) * fps);
    let sum = 0;
    for (let f = f0; f < f1 && f < n; f++) sum += loud[f];
    bars.push({ at: beatAt(k), loud: sum / Math.max(1, f1 - f0) / peak, beats: [0, 1, 2, 3].map((b) => near(env, beatAt(k + b))) });
  }
  return {
    bpm: +best.toFixed(3), beatSec, beatOffset: +beatAt(k0).toFixed(4),
    end: +Math.min(samples.length / sr - 0.1, frameTime(last) + 0.6).toFixed(2), bars,
  };
}

/** 起音包络：对数能量的正增量，减去 0.5 秒的局部均值 */
function onset(e, fps) {
  const n = e.length, d = new Float32Array(n);
  for (let f = 1; f < n; f++) d[f] = Math.max(0, e[f] - e[f - 1]);
  const m = smooth(d, Math.round(fps * 0.5));
  for (let f = 0; f < n; f++) d[f] = Math.max(0, d[f] - m[f]);
  return d;
}

/** 滑动平均（窗口 w 帧，居中） */
function smooth(x, w) {
  const n = x.length, out = new Float32Array(n);
  let acc = 0;
  const h = Math.max(1, w >> 1);
  for (let i = 0; i < Math.min(n, h); i++) acc += x[i];
  for (let i = 0; i < n; i++) {
    if (i + h < n) acc += x[i + h];
    if (i - h - 1 >= 0) acc -= x[i - h - 1];
    out[i] = acc / (Math.min(n - 1, i + h) - Math.max(0, i - h) + 1);
  }
  return out;
}

/**
 * 排谱面：level = 'easy'（默认，和自带谱面差不多）或 'normal'。
 * 返回 notes：{ at, move: 'poke' } 点按 / { at, until, move: 'single' } 长按
 */
export function makeNotes(beat, level = 'easy') {
  const { bars, beatSec, end } = beat;
  const sorted = bars.map((b) => b.loud).sort((x, y) => x - y);
  const q = (v) => sorted.findIndex((x) => x >= v) / Math.max(1, sorted.length - 1); // 响度在全曲里的分位
  const notes = [];
  const tap = (bar, b) => notes.push({ at: r4(bar.at + b * beatSec), move: 'poke' });
  const hold = (bar, b, len) => notes.push({ at: r4(bar.at + b * beatSec), until: r4(bar.at + (b + len) * beatSec), move: 'single' });
  const normal = level === 'normal';
  bars.forEach((bar, i) => {
    if (bar.at < 1.2 || bar.at + 4 * beatSec > end) return; // 开头留一点准备时间；最后不完整的小节不放
    if (bar.loud < 0.12) return; // 几乎没声音
    const lv = q(bar.loud), phraseEnd = i % 4 === 3, lastBar = i === bars.length - 1 || bars[i + 1].at + 4 * beatSec > end;
    const strong = (b) => bar.beats[b] > 0.6 * Math.max(...bar.beats);
    if (lastBar) { hold(bar, 0, 3); return; }
    if (lv < 0.3) { tap(bar, 0); if (normal || strong(2)) tap(bar, 2); return; }
    if (phraseEnd) { hold(bar, 0, 2); if (lv >= 0.75 || normal) tap(bar, 3); return; }
    if (lv < 0.7) { tap(bar, 0); tap(bar, 2); if (normal) tap(bar, 3); return; }
    tap(bar, 0); tap(bar, 2);
    if (i % 2 === 1 || normal) tap(bar, 1);
    if (normal && i % 2 === 1) tap(bar, 3);
  });
  return notes.sort((x, y) => x.at - y.at);
}

const r4 = (t) => +t.toFixed(4);

/** 生成 chart.js 的文本（和自带谱面同一个结构，见 src/rhythm/charts/honeyLemon.js） */
export function chartSource({ url, title, credit, level, beat, notes }) {
  const lines = notes.map((n) => (n.until ? `    { at: ${n.at}, until: ${n.until}, move: 'single' },` : `    { at: ${n.at}, move: 'poke' },`));
  return `/*
 * 音游谱面：${title}
 * 自动生成（开发服务器上打开 ?chart=${url}${level !== 'easy' ? `&level=${level}` : ''}），${new Date().toISOString().slice(0, 10)}。
 * BPM ≈ ${beat.bpm}，首拍 ${beat.beatOffset}s，难度 ${level}，${notes.length} 个音符。重新生成会覆盖这个文件。
 */
export default {
  url: ${JSON.stringify(url)},
  title: ${JSON.stringify(title)},
  credit: ${JSON.stringify(credit)},
  beatSec: ${+beat.beatSec.toFixed(6)},
  beatOffset: ${beat.beatOffset},
  end: ${beat.end},
  notes: [
${lines.join('\n')}
  ],
};
`;
}
