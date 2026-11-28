/*
 * 自动谱面开发页：?chart=/music/xxx.mp3[&level=normal][&title=歌名][&credit=署名]
 * 解码音频 → 估 BPM、排谱面（src/rhythm/autoChart.js）→ 写进 src/characters/<id>/chart.js。
 * 面板上可以"听一下对不对拍"：歌 + 每拍一声嘀，强拍高一点。
 * 用法：personality.js 里 import song from './chart.js'，actions.rhythm.song = song。
 */
import { analyzeBeat, chartSource, makeNotes } from '../rhythm/autoChart.js';
import './studio.css';

export async function openChartTool({ cfg }) {
  const q = new URLSearchParams(location.search);
  const url = q.get('chart');
  const level = q.get('level') === 'normal' ? 'normal' : 'easy';
  const file = decodeURIComponent(url.split('/').pop());
  const title = q.get('title') ?? file.replace(/\.[^.]+$/, '');
  const credit = q.get('credit') ?? `BGM：${title}`;
  // 写文件可能让页面刷新：先去掉地址里的 ?chart，免得刷新后又生成一遍
  const clean = new URL(location.href);
  for (const k of ['chart', 'level', 'title', 'credit']) clean.searchParams.delete(k);
  history.replaceState(null, '', clean);

  const panel = document.createElement('aside');
  panel.className = 'studio';
  panel.innerHTML = `<header><b>自动谱面</b><span class="studio-progress">${level}</span></header>
    <div class="studio-body"><p class="studio-status">正在分析 ${file}…</p><div class="studio-acts" hidden>
    <button type="button" data-act="listen">听一下对不对拍</button><button type="button" data-act="stop">停</button></div></div>`;
  document.querySelector('#app').append(panel);
  for (const ev of ['pointerdown', 'keydown']) panel.addEventListener(ev, (e) => e.stopPropagation());
  const status = (html) => { panel.querySelector('.studio-status').innerHTML = html; };

  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`找不到 ${url}（音频要放在 public/ 下，地址从 / 开始写）`);
    const ac = new AudioContext();
    const buf = await ac.decodeAudioData(await res.arrayBuffer());
    const mono = new Float32Array(buf.length);
    for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i++) mono[i] += d[i] / buf.numberOfChannels; }
    const beat = analyzeBeat(mono, buf.sampleRate);
    const notes = makeNotes(beat, level);
    const src = chartSource({ url, title, credit, level, beat, notes });
    const r = await fetch(`/__face/chart?char=${cfg.id}`, { method: 'POST', body: src });
    const where = r.ok ? await r.text() : `（写入失败：${await r.text()}）`;
    status(`BPM ≈ <b>${beat.bpm}</b>，首拍 ${beat.beatOffset}s，长 ${beat.end}s，${notes.length} 个音符<br>已写入 ${where}`);
    window.__chart = { beat, notes }; // 给 agent 看
    panel.querySelector('.studio-acts').hidden = false;

    // 听拍子：歌 + 节拍器
    let nodes = [];
    const stop = () => { for (const nd of nodes) try { nd.stop(); } catch { /* 已停 */ } nodes = []; };
    panel.querySelector('[data-act=stop]').onclick = stop;
    panel.querySelector('[data-act=listen]').onclick = async () => {
      stop();
      await ac.resume();
      const t0 = ac.currentTime + 0.1;
      const song = ac.createBufferSource();
      song.buffer = buf;
      song.connect(ac.destination);
      song.start(t0);
      nodes.push(song);
      for (let k = 0; ; k++) {
        const at = beat.beatOffset + k * beat.beatSec;
        if (at > Math.min(beat.end, 40)) break; // 听前 40 秒就够判断
        const o = ac.createOscillator(), g = ac.createGain();
        o.frequency.value = k % 4 === 0 ? 1760 : 1320;
        g.gain.setValueAtTime(0.25, t0 + at);
        g.gain.exponentialRampToValueAtTime(0.001, t0 + at + 0.05);
        o.connect(g).connect(ac.destination);
        o.start(t0 + at); o.stop(t0 + at + 0.06);
        nodes.push(o);
      }
    };
  } catch (e) {
    console.error(e);
    status(`失败：${e.message ?? e}`);
  }
}
