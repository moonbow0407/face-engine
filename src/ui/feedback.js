/*
 * 反馈（只在开发服务器上）：用户边玩边点右下角"反馈"（或按 F），写一句哪里不对，
 * 连同截图和当时的状态存进站点的 feedback/ 目录，agent 读这些文件来改。
 * 用户不用会描述技术问题："拉的时候眼睛怪怪的" + 截图 + 当时的表情权重，agent 就能定位。
 *
 * 存两张图：刚才那个动作最有代表性的一帧（戳：戳下去 0.12 秒；按住的动作：松手前最后一帧），和点反馈时的画面。
 * 地址栏加 ?nofeedback 可以隐藏按钮（agent 自己截图验收时用）。
 */
import { MOMENTS } from '../expression/reactions.js';
import './studio.css';

const SHOT_WIDTH = 520;

export function setupFeedback({ cfg, app, stage, mesh, s }) {
  const canvas = stage.renderer.domElement;
  const shrink = document.createElement('canvas');
  /** 刚画完的一帧 → 缩小的 JPEG（必须在 render 之后、同一个任务里调用） */
  function grab() {
    const k = SHOT_WIDTH / canvas.width;
    shrink.width = SHOT_WIDTH;
    shrink.height = Math.round(canvas.height * k);
    const g = shrink.getContext('2d');
    // 画布是透明的，底下垫上页面的背景渐变，不然 JPEG 是黑底
    const css = getComputedStyle(document.documentElement);
    const bg = g.createLinearGradient(0, 0, 0, shrink.height);
    bg.addColorStop(0, css.getPropertyValue('--bg-top').trim() || '#fff');
    bg.addColorStop(1, css.getPropertyValue('--bg-bottom').trim() || '#eee');
    g.fillStyle = bg;
    g.fillRect(0, 0, shrink.width, shrink.height);
    g.drawImage(canvas, 0, 0, shrink.width, shrink.height);
    return shrink.toDataURL('image/jpeg', 0.85);
  }

  const byMorph = Object.fromEntries(Object.entries(cfg.model.morphs).map(([k, v]) => [v, k]));
  /** 当前的状态：动作、各量、正在显示的表情（语义名） */
  function snapshot() {
    const morphs = {};
    for (const [name, i] of Object.entries(mesh.morphTargetDictionary)) {
      const v = mesh.morphTargetInfluences[i];
      if (v > 0.02) morphs[byMorph[name] ?? name] = +v.toFixed(2);
    }
    return {
      mode: s.mode, holding: s.holdId !== null, pullSides: s.pullSides,
      pull: +s.pullAmount.toFixed(2), cup: +s.cupAmount.toFixed(2), cupTime: +s.cupTime.toFixed(1),
      combo: s.pokeCombo, egg: s.egg?.kind ?? null, rhythm: !!window.__face?.rhythm?.active, morphs,
    };
  }

  // ---------- 跟踪"刚才的动作" ----------
  let action = null; // { mode, start, shot, state, peakPull, done }
  let lastPoke = s.lastPokeAt, wasHolding = false, lastGrab = 0;
  function afterRender(now = performance.now()) {
    const holding = s.holdId !== null;
    if (s.lastPokeAt !== lastPoke) {
      lastPoke = s.lastPokeAt;
      action = { mode: 'poke', start: now, shot: null, state: null, combo: s.pokeCombo, pending: true };
    } else if (holding && !wasHolding) {
      action = { mode: s.mode, start: now, shot: null, state: null, peakPull: 0, pending: false };
    }
    if (action?.pending && now - action.start > 120) { action.shot = grab(); action.state = snapshot(); action.pending = false; }
    if (holding && action && action.mode !== 'poke') {
      action.peakPull = Math.max(action.peakPull, s.pullAmount);
      action.duration = +((now - action.start) / 1000).toFixed(1);
      if (now - lastGrab > 300) { lastGrab = now; action.shot = grab(); action.state = snapshot(); }
    }
    wasHolding = holding;
  }

  // ---------- 界面 ----------
  if (new URLSearchParams(location.search).has('nofeedback')) return { afterRender };
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'fb-button';
  btn.textContent = '💬 反馈（F）';
  btn.title = '哪里不对？截图并写一句，存给 agent 看';
  app.append(btn);
  btn.addEventListener('pointerdown', (e) => e.stopPropagation());

  let open = false;
  function openDialog() {
    if (open) return;
    open = true;
    stage.render();
    const nowShot = grab();
    const nowState = snapshot();
    const last = action && action.shot ? { ...action } : null;
    const dlg = document.createElement('div');
    dlg.className = 'fb-dialog';
    dlg.innerHTML = `<div class="fb-card">
      <b>哪里不对？</b>
      <div class="fb-shots">
        ${last ? `<figure><img src="${last.shot}" alt=""><figcaption>刚才的动作（${label(last.mode)}）</figcaption></figure>` : ''}
        <figure><img src="${nowShot}" alt=""><figcaption>现在</figcaption></figure>
      </div>
      <textarea rows="3" placeholder="比如：拉脸的时候眼睛怪怪的 / 戳脸希望更害羞一点 / 头发穿过脸了"></textarea>
      <div class="fb-row"><button type="button" data-act="cancel">取消</button><button type="button" data-act="send">保存反馈</button></div>
    </div>`;
    app.append(dlg);
    for (const ev of ['pointerdown', 'keydown', 'keyup', 'wheel']) dlg.addEventListener(ev, (e) => e.stopPropagation());
    const text = dlg.querySelector('textarea');
    text.focus();
    const close = () => { dlg.remove(); open = false; };
    dlg.querySelector('[data-act=cancel]').onclick = close;
    dlg.querySelector('[data-act=send]').onclick = async () => {
      const body = {
        time: new Date().toISOString(), character: cfg.id, note: text.value.trim(), url: location.href,
        viewport: [innerWidth, innerHeight],
        lastAction: last ? { mode: last.mode, label: label(last.mode), duration: last.duration, peakPull: last.peakPull && +last.peakPull.toFixed(2), combo: last.combo, state: last.state } : null,
        now: nowState,
        shots: { action: last?.shot ?? null, now: nowShot },
      };
      const r = await fetch('/__face/feedback', { method: 'POST', body: JSON.stringify(body) }).catch((e) => ({ ok: false, text: () => String(e) }));
      if (r.ok) { btn.textContent = `✓ 已存 ${await r.text()}`; setTimeout(() => { btn.textContent = '💬 反馈（F）'; }, 2500); close(); }
      else dlg.querySelector('b').textContent = `保存失败：${await r.text()}`;
    };
  }
  btn.onclick = openDialog;
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyF' && !e.repeat && !e.ctrlKey && !e.metaKey && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName)) {
      e.preventDefault(); // 不然这个 f 会打进刚弹出的输入框
      openDialog();
    }
  });
  return { afterRender };
}

const MODE_LABELS = { poke: '戳脸', single: '单手拉脸', double: '双手拉脸', cup: '捧脸', off: '音游' };
const label = (m) => MODE_LABELS[m] ?? MOMENTS[m]?.[0] ?? m;
