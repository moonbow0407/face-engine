import * as THREE from 'three';
import { fromFrame } from './rig/faceFrame.js';

/*
 * 验收用的"假手"：在控制台或自动化脚本里重复同样的戳、拉、捧，再渲染出来比较。
 * 挂在 window.__face.drive 上。点位用脸部坐标（x>0 是画面右侧、y 以嘴角高度为 0、单位半脸宽），
 * 和角色无关，所以同一套检查可以在所有角色上跑。
 *
 *   const d = __face.drive;
 *   d.pull('single', [0.45, 0.18], [0.6, 0]);   // 从画面右侧脸颊点往外拉（拖动量是屏幕上的脸宽倍数）
 *   d.render();                                   // 后台标签页不会自动渲染，截图前先调用
 *   d.release(); d.settle();                      // 松手并等回弹结束
 *   d.poke([0.4, 0.4]);                           // 戳脸颊上部（靠近眼睛）
 */
export function createDrive({ stage, mesh, step, toolbar = document.querySelector('.toolbar.right') }) {
  const el = stage.stageEl;
  let id = 100;
  let held = null;

  /** 脸部坐标 → 屏幕坐标（按当前头部姿势近似：取绑定姿态点，经模型的世界矩阵） */
  function screenOf([fx, fy, fz = null]) {
    const p = fromFrame(new THREE.Vector3(fx, fy, 0));
    if (fz !== null) p.z = fromFrame(new THREE.Vector3(0, 0, fz)).z;
    else p.z = surfaceZ(p);
    mesh.localToWorld(p).project(stage.camera);
    const r = el.getBoundingClientRect();
    return [r.left + ((p.x + 1) / 2) * r.width, r.top + ((1 - p.y) / 2) * r.height];
  }

  // 皮肤表面深度：从正前方往后打射线（没打中就用鼻尖深度）
  const ray = new THREE.Raycaster();
  function surfaceZ(p) {
    ray.set(mesh.localToWorld(new THREE.Vector3(p.x, p.y, 100)), new THREE.Vector3(0, 0, -1).transformDirection(mesh.matrixWorld));
    const hit = ray.intersectObject(mesh, false)[0];
    return hit ? mesh.worldToLocal(hit.point.clone()).z : fromFrame(new THREE.Vector3()).z;
  }

  const fire = (type, x, y) => el.dispatchEvent(new PointerEvent(type, {
    clientX: x, clientY: y, pointerId: id, bubbles: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, pointerType: 'mouse', isPrimary: true,
  }));
  const pick = (mode) => toolbar?.querySelector(`button[data-mode="${mode}"]`)?.click();
  /** 屏幕上的脸宽（像素），拖动量按它换算，和窗口大小无关 */
  const faceWidthPx = () => Math.abs(screenOf([1, 0.3])[0] - screenOf([-1, 0.3])[0]);

  return {
    screenOf,
    render: () => stage.render(),
    settle(frames = 240) { step(frames); },
    /** 按下（不松手）：mode = poke / single / double / cup；at = 脸部坐标 */
    press(mode, at = [0.45, 0.18]) {
      if (held) this.release();
      pick(mode);
      id += 1;
      held = screenOf(at);
      fire('pointerdown', ...held);
      step(2);
      return held;
    },
    /** 按住拖动 by = [dx, dy]（屏幕上的脸宽倍数，y 向下为正），分 n 步 */
    drag(by, n = 10) {
      if (!held) return;
      const w = faceWidthPx();
      const [x0, y0] = held;
      for (let i = 1; i <= n; i++) { fire('pointermove', x0 + (by[0] * w * i) / n, y0 + (by[1] * w * i) / n); step(3); }
      step(30);
    },
    release() {
      if (!held) return;
      fire('pointerup', ...held);
      held = null;
      step(1);
    },
    /** 拉住不放：返回后可 render() 截图 */
    pull(mode, at, by) { this.press(mode, at); this.drag(by); },
    /** 戳一下，停在凹得最深附近（frames 帧后） */
    poke(at, frames = 6) { this.press('poke', at); step(frames - 2); },
  };
}
