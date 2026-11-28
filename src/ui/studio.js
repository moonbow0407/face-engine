/*
 * 表情工作台（开发服务器上打开 ?studio）：给用户挑表情、挑配色。
 * - 每个时刻（戳、拉、刚捧住……）列出 reactions.js 里的候选，点一下就在模型上显示
 * - "动起来看看"：用假手做一遍这个动作，用这个候选
 * - 选"招牌"（每次都是它）和"变体"（偶尔出现），写意见；每次改动都存进角色目录的 picks.json
 * - 配色：presentation.palettes 里的候选配色，点一下整页换色
 * agent 读 picks.json 就知道用户选了什么（见 skill 的"配表情"一步）。
 */
import { MOMENTS } from '../expression/reactions.js';
import { deriveTheme } from './palette.js';
import { applyTheme } from './theme.js';
import './studio.css';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** 每个时刻的演示动作（脸部坐标，见 src/debugDrive.js） */
const DEMOS = {
  async poke(d) { d.poke([0.45, 0.2]); await wait(150); d.release(); },
  async pull(d) { d.press('single', [0.45, 0.18]); d.drag([0.6, 0]); await wait(1200); d.release(); },
  async cup(d) { d.press('cup', [0, 0.1]); await wait(700); d.release(); },
  async shy(d) { d.press('cup', [0, 0.1]); await wait(1800); d.release(); },
  async enjoy(d) { d.press('cup', [0, 0.1]); await wait(3800); d.release(); },
  async dizzy(d) {
    d.press('cup', [0, 0.1]);
    for (let i = 0; i < 24; i++) { d.drag([i % 2 ? -0.25 : 0.25, 0], 4); await wait(60); }
    await wait(500); d.release();
  },
  async angry(d) { for (let i = 0; i < 7; i++) { d.poke([i % 2 ? 0.45 : -0.45, 0.2]); await wait(90); d.release(); await wait(160); } },
  async sulk(d) { d.press('single', [0.45, 0.18]); d.drag([0.7, 0]); await wait(2600); d.release(); },
};

export function openStudio({ cfg, mesh, s }, face) {
  const studio = cfg.personality.expressions.studio; // fromReactions 才有
  const palettes = cfg.presentation.palettes ?? {};
  const picks = studio?.picks ?? {};
  const known = new Set(Object.keys(mesh.morphTargetDictionary));
  const missing = (morphs) => Object.keys(morphs ?? {}).filter((k) => !cfg.model.morphs[k] || !known.has(cfg.model.morphs[k]));

  const panel = document.createElement('aside');
  panel.className = 'studio';
  panel.innerHTML = `
    <header><b>表情工作台</b><span class="studio-progress"></span><button type="button" data-act="fold" title="收起">－</button></header>
    <div class="studio-body">
      <p class="studio-tip">点候选看样子，"动起来看看"用这个表情做一遍动作。每个时刻选一个<b>招牌</b>，想要的话再选一个偶尔出现的<b>变体</b>。都不满意就写下想要什么样。</p>
      <button type="button" class="studio-free" data-act="free">停止预览，自己捏捏看</button>
      <div class="studio-moments"></div>
      <div class="studio-palettes"></div>
      <p class="studio-status" role="status"></p>
    </div>`;
  document.querySelector('#app').append(panel);
  for (const ev of ['pointerdown', 'keydown', 'wheel']) panel.addEventListener(ev, (e) => e.stopPropagation());
  const $ = (sel) => panel.querySelector(sel);
  $('[data-act=fold]').onclick = () => panel.classList.toggle('folded');
  const status = (t) => { $('.studio-status').textContent = t; };

  let saving = Promise.resolve();
  function save() {
    const body = JSON.stringify(picks, null, 2);
    saving = saving.then(() => fetch(`/__face/picks?char=${cfg.id}`, { method: 'POST', body }))
      .then((r) => (r.ok ? status(`已保存到 src/characters/${cfg.id}/picks.json`) : r.text().then((t) => Promise.reject(t))))
      .catch((e) => status(`保存失败：${e}`));
    progress();
  }

  const moments = studio ? Object.keys(MOMENTS).filter((m) => studio.reactions[m] && Object.keys(studio.reactions[m]).length) : [];
  function progress() {
    const done = moments.filter((m) => picks[m]?.main).length;
    const pal = Object.keys(palettes).length ? (picks.palette ? ' · 配色已选' : ' · 配色未选') : '';
    $('.studio-progress').textContent = moments.length ? `已选 ${done}/${moments.length}${pal}` : '';
  }

  function setPreview(moment, key) {
    studio.preview = moment ? { moment, key } : null;
    panel.querySelectorAll('.studio-option').forEach((b) => b.classList.toggle('previewing', b.dataset.moment === moment && b.dataset.key === key));
  }
  $('[data-act=free]').onclick = () => { setPreview(null); status('预览已关，可以直接在脸上戳、拉、捧'); };

  // ---------- 表情 ----------
  const list = $('.studio-moments');
  if (!studio) list.innerHTML = '<p class="studio-empty">这个角色的表情表是手写的（没有用 fromReactions），工作台只能看配色。</p>';
  for (const m of moments) {
    const [title, desc] = MOMENTS[m];
    const sec = document.createElement('section');
    sec.className = 'studio-moment';
    const options = Object.entries(studio.reactions[m]);
    sec.innerHTML = `
      <h4>${title}<small>${desc}</small></h4>
      <div class="studio-options">${options.map(([k, o]) => {
        const miss = missing(o.morphs);
        return `<button type="button" class="studio-option" data-moment="${m}" data-key="${esc(k)}"${miss.length ? ` title="模型里没有：${esc(miss.join('、'))}"` : ''}>
          <b>${esc(k)}</b> ${esc(o.label ?? '')}${miss.length ? ' ⚠' : ''}<i class="studio-tag"></i></button>`;
      }).join('')}</div>
      <div class="studio-acts" hidden>
        <button type="button" data-act="main">定为招牌</button>
        <button type="button" data-act="variant">定为变体</button>
        ${DEMOS[m] ? '<button type="button" data-act="demo">动起来看看</button>' : ''}
      </div>
      <textarea rows="1" placeholder="都不满意？写下想要什么样（会存给 agent 看）">${esc(picks[m]?.note ?? '')}</textarea>`;
    list.append(sec);

    let current = null;
    const acts = sec.querySelector('.studio-acts');
    const tags = () => sec.querySelectorAll('.studio-option').forEach((b) => {
      const p = picks[m] ?? {};
      b.querySelector('.studio-tag').textContent = p.main === b.dataset.key ? '招牌' : p.variant === b.dataset.key ? '变体' : '';
    });
    tags();
    sec.querySelectorAll('.studio-option').forEach((b) => {
      b.onclick = () => { current = b.dataset.key; acts.hidden = false; setPreview(m, current); status(`${title} · ${current}`); };
    });
    acts.querySelector('[data-act=main]').onclick = () => {
      picks[m] = { ...picks[m], main: current };
      if (picks[m].variant === current) delete picks[m].variant;
      tags(); save();
    };
    acts.querySelector('[data-act=variant]').onclick = () => {
      if (picks[m]?.main === current) return status('招牌和变体要选不同的候选');
      picks[m] = { ...picks[m], variant: picks[m]?.variant === current ? undefined : current };
      if (!picks[m].variant) delete picks[m].variant;
      tags(); save();
    };
    acts.querySelector('[data-act=demo]')?.addEventListener('click', async () => {
      const saved = picks[m];
      picks[m] = { main: current }; // 演示时临时用这个候选
      setPreview(null);
      s.roll = 0; // 演示用招牌，不出变体
      status(`演示：${title} · ${current}`);
      try { await DEMOS[m](face.drive); await wait(600); } finally {
        if (saved) picks[m] = saved; else delete picks[m];
        setPreview(m, current);
      }
    });
    sec.querySelector('textarea').onchange = (e) => {
      const note = e.target.value.trim();
      picks[m] = { ...picks[m], note: note || undefined };
      if (!note) delete picks[m].note;
      save();
    };
  }

  // ---------- 配色 ----------
  const palList = Object.entries(palettes);
  if (palList.length) {
    const box = $('.studio-palettes');
    box.innerHTML = `<h4>配色<small>点一下整页换色，再点"定为配色"</small></h4>
      <div class="studio-options">${palList.map(([k, p]) => `<button type="button" class="studio-palette" data-key="${esc(k)}">
        ${p.colors.map((c) => `<i style="background:${esc(c)}"></i>`).join('')}<span>${esc(p.label ?? k)}</span><i class="studio-tag"></i></button>`).join('')}</div>
      <div class="studio-acts" hidden><button type="button" data-act="palette">定为配色</button><button type="button" data-act="palette-reset">恢复原配色</button></div>`;
    let current = null;
    const acts = box.querySelector('.studio-acts');
    const tags = () => box.querySelectorAll('.studio-palette').forEach((b) => { b.querySelector('.studio-tag').textContent = picks.palette === b.dataset.key ? '已选' : ''; });
    tags();
    box.querySelectorAll('.studio-palette').forEach((b) => {
      b.onclick = () => { current = b.dataset.key; acts.hidden = false; applyTheme(deriveTheme(palettes[current].colors).css); status(`配色 · ${palettes[current].label ?? current}`); };
    });
    acts.querySelector('[data-act=palette]').onclick = () => { picks.palette = current; tags(); save(); };
    acts.querySelector('[data-act=palette-reset]').onclick = () => applyTheme(cfg.presentation.theme);
  }

  progress();
  if (moments.length) status('从上往下挑就行，选完告诉 agent 一声');
}
