/*
 * 对比页（开发服务器上打开 ?compare，或 ?compare=<角色 id> 只测一个）：验证网页专用模型和原模型画面一致。
 * 每个角色、每种屏幕开三个画面，固定随机数和时钟（compareFrame.js），做完全相同的操作再逐像素比较：
 *   原模型（PMX）  vs  精简模型 + 原贴图（?webmodel=orig）：必须一个像素都不差，否则精简删了有用的东西
 *   原模型（PMX）  vs  精简模型 + 压缩贴图（?webmodel）：  看 PSNR，并把差得最多的几张并排给人看
 * 结果在页面上，也在 window.__compare（agent 读这个）。
 */
const VIEWS = [{ w: 800, h: 600, label: '横屏' }, { w: 390, h: 844, label: '竖屏' }];
const PSNR_OK = 35; // 贴图压缩后整幅画面的 PSNR 低于这个就标红

export async function runCompare({ characters }) {
  const only = new URLSearchParams(location.search).get('compare');
  const ids = only ? [only] : Object.keys(characters);
  document.title = '对比中…';
  document.body.innerHTML = `<main style="font:13px/1.6 system-ui,sans-serif;padding:16px;max-width:1100px;margin:auto;color:#333;background:#fff">
    <h2 style="margin:0 0 4px">网页模型对比</h2>
    <p style="margin:0 0 12px;opacity:.7">精简：和原模型逐像素比较（允许 WebGL 预乘回读的 1 级舍入误差），必须 0 个像素不同。贴图压缩：整幅画面的 PSNR（越高越像，≥${PSNR_OK} 合格），以及差别明显（某个颜色通道差 >24）的像素占比。</p>
    <div id="cmp-status"></div><div id="cmp-out"></div></main>`;
  document.body.style.overflow = 'auto';
  const status = (t) => { document.querySelector('#cmp-status').textContent = t; };
  const out = document.querySelector('#cmp-out');
  const results = [];
  window.__compare = { done: false, results };

  for (const id of ids) {
    for (const view of VIEWS) {
      status(`${id} · ${view.label}：加载三个画面…`);
      const frames = await Promise.all([
        openFrame(`/${id}?compare-frame`, view), openFrame(`/${id}?compare-frame&webmodel=orig`, view), openFrame(`/${id}?compare-frame&webmodel`, view),
      ]);
      const [A, B, C] = frames.map((f) => f.contentWindow.__face);
      const rows = [];
      for (const [name, run, after] of scenarios(A.cfg, view)) {
        status(`${id} · ${view.label}：${name}`);
        const shots = [A, B, C].map((f) => { run(f); return capture(f); });
        const lossless = diffInfo(shots[0], shots[1]);
        [A, B, C].forEach((f) => after?.(f));
        const lossy = psnr(shots[0], shots[2]);
        rows.push({ name, lossless: lossless.count, losslessDetail: lossless.detail, ...lossy, shots });
      }
      frames.forEach((f) => f.remove());
      const res = { id, view: view.label, rows: rows.map(({ shots, ...r }) => r) };
      results.push(res);
      out.append(report(id, view, rows));
    }
  }
  const bad = results.flatMap((r) => r.rows.filter((x) => x.lossless > 0).map((x) => `${r.id}·${r.view}·${x.name}`));
  const low = results.flatMap((r) => r.rows.filter((x) => x.psnr < PSNR_OK).map((x) => `${r.id}·${r.view}·${x.name}`));
  status(bad.length ? `✗ 精简后画面有变化：${bad.join('，')}` : `✓ 精简无损（所有画面 0 像素不同）${low.length ? `；⚠ 贴图压缩后 PSNR 偏低：${low.join('，')}` : '；贴图压缩全部合格'}`);
  Object.assign(window.__compare, { done: true, lossless: !bad.length, lowPsnr: low });
  document.title = '对比完成';
}

/** 要比较的画面：[名字, 做什么, 做完怎么复位] */
function scenarios(cfg, view) {
  const zoom = (f, v) => { f.zoom.target = v; f.zoom.current = v; };
  const reset = (f) => { f.drive.release(); f.debug.morphs = null; f.drive.settle(150); };
  const list = [
    ['全景', (f) => { zoom(f, 0); f.step(30); }],
    ['特写', (f) => { zoom(f, 1); f.step(30); }],
    ['戳', (f) => { zoom(f, 0.6); f.drive.poke([0.45, 0.2]); }, reset],
    ['单手拉到上限', (f) => { f.drive.pull('single', [0.45, 0.18], [0.8, 0]); }, reset],
    ['双手拉到上限', (f) => { f.drive.pull('double', [0.45, 0.18], [0.6, 0]); }, reset],
    ['捧 3 秒', (f) => { f.drive.press('cup', [0, 0.1]); f.step(200); }, reset],
  ];
  if (view.w > view.h) { // 每个用到的表情单独开满（只在横屏特写里看）
    for (const k of Object.keys(cfg.model.morphs ?? {})) list.push([`表情 ${k}`, (f) => { zoom(f, 1); f.debug.morphs = { [k]: 1 }; f.step(12); }, reset]);
  }
  return list;
}

function openFrame(src, { w, h }) {
  return new Promise((resolve, reject) => {
    const f = document.createElement('iframe');
    f.src = src;
    f.style.cssText = `position:fixed;left:-${w + 50}px;top:0;width:${w}px;height:${h}px;border:0`;
    document.body.append(f);
    const t0 = Date.now();
    (function wait() {
      const face = f.contentWindow?.__face;
      if (face && f.contentDocument.querySelector('#app')?.dataset.state === 'ready') return setTimeout(() => resolve(f), 300);
      if (Date.now() - t0 > 180000) return reject(new Error(`加载超时：${src}`));
      setTimeout(wait, 250);
    })();
  });
}

function capture(face) {
  // 先多画一帧：动过之后的第一帧还没稳定（前发描边的补丁要到下一帧才生效），两次截图会不一样
  face.drive.render();
  face.drive.render();
  const src = face.renderer.domElement;
  const c = document.createElement('canvas');
  c.width = src.width; c.height = src.height;
  const g = c.getContext('2d');
  g.drawImage(src, 0, 0);
  return { canvas: c, data: g.getImageData(0, 0, c.width, c.height).data };
}

function diffInfo(a, b) {
  let count = 0, maxD = 0, sample = '';
  const w = a.canvas.width;
  for (let i = 0; i < a.data.length; i += 4) {
    const d = Math.max(Math.abs(a.data[i] - b.data[i]), Math.abs(a.data[i + 1] - b.data[i + 1]), Math.abs(a.data[i + 2] - b.data[i + 2]), Math.abs(a.data[i + 3] - b.data[i + 3]));
    // 忽略 ≤2 的 1-LSB 舍入抖动（WebGL 预乘帧缓冲 ±1 经 Canvas2D 反预乘后在半透明处最多放大到 ±2）
    if (d <= 2) continue;
    count++;
    if (d > maxD) {
      maxD = d;
      const p = i / 4;
      sample = `maxΔ=${d} @(${p % w},${(p / w) | 0}) [${a.data[i]},${a.data[i + 1]},${a.data[i + 2]},${a.data[i + 3]}]→[${b.data[i]},${b.data[i + 1]},${b.data[i + 2]},${b.data[i + 3]}]`;
    }
  }
  return { count, detail: sample };
}

function psnr(a, b) {
  let se = 0, big = 0;
  const n = a.data.length / 4;
  for (let i = 0; i < a.data.length; i += 4) {
    let m = 0;
    for (let k = 0; k < 3; k++) { const d = a.data[i + k] - b.data[i + k]; se += d * d; m = Math.max(m, Math.abs(d)); }
    if (m > 24) big++;
  }
  return { psnr: se ? +(10 * Math.log10((255 * 255 * 3 * n) / se)).toFixed(1) : Infinity, bigPct: +(100 * big / n).toFixed(2) };
}

/** 一个角色、一种屏幕的结果表 + 有问题的画面并排图 */
function report(id, view, rows) {
  const box = document.createElement('section');
  const cell = (ok, text) => `<td style="padding:2px 10px;color:${ok ? '#2a7a3a' : '#c0392b'}">${text}</td>`;
  box.innerHTML = `<h3 style="margin:18px 0 6px">${id} · ${view.label}（${view.w}×${view.h}）</h3>
    <table style="border-collapse:collapse"><tr style="opacity:.6"><td>画面</td><td style="padding:0 10px">精简：不同像素</td><td style="padding:0 10px">贴图压缩：PSNR</td><td style="padding:0 10px">明显不同</td></tr>
    ${rows.map((r) => `<tr><td>${r.name}</td>${cell(!r.lossless, r.lossless ? `${r.lossless}（${r.losslessDetail}）` : 0)}${cell(r.psnr >= PSNR_OK, r.psnr === Infinity ? '完全一样' : `${r.psnr} dB`)}${cell(r.bigPct < 1, `${r.bigPct}%`)}</tr>`).join('')}</table>`;
  const worst = [...rows.filter((r) => r.lossless > 0).map((r) => [r, 1, '精简']), ...[...rows].sort((a, b) => a.psnr - b.psnr).slice(0, 2).map((r) => [r, 2, '贴图压缩'])];
  for (const [r, k, what] of worst) {
    const fig = document.createElement('div');
    fig.style.cssText = 'display:flex;gap:6px;margin:8px 0;align-items:flex-start';
    fig.innerHTML = `<div style="width:120px">${r.name}<br><small style="opacity:.6">${what}：原模型 / 新 / 差异×4</small></div>`;
    for (const c of [copyCanvas(r.shots[0].canvas), copyCanvas(r.shots[k].canvas), heat(r.shots[0], r.shots[k])]) { c.style.cssText = 'width:300px;border:1px solid #ddd'; fig.append(c); }
    box.append(fig);
  }
  return box;
}

/** 复制一份画布：同一画面同时出现在“精简”和“贴图压缩”并排图里时，不能共用同一个 DOM 节点 */
function copyCanvas(src) {
  const c = document.createElement('canvas');
  c.width = src.width; c.height = src.height;
  c.getContext('2d').drawImage(src, 0, 0);
  return c;
}

function heat(a, b) {
  const c = document.createElement('canvas');
  c.width = a.canvas.width; c.height = a.canvas.height;
  const g = c.getContext('2d');
  const img = g.createImageData(c.width, c.height);
  for (let i = 0; i < img.data.length; i += 4) {
    const d = Math.max(Math.abs(a.data[i] - b.data[i]), Math.abs(a.data[i + 1] - b.data[i + 1]), Math.abs(a.data[i + 2] - b.data[i + 2]), Math.abs(a.data[i + 3] - b.data[i + 3]));
    img.data[i] = d ? Math.max(128, Math.min(255, d * 8)) : 0; img.data[i + 1] = 0; img.data[i + 2] = 0; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}
