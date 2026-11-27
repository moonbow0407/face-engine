/**
 * 表情表：引擎的情绪信号 p → 语义表情 add(名字, 强度)。信号的含义见引擎 src/expression/signals.js。
 * 这里只放了物理上的基本反应；"她会怎么反应"由你来写，常见写法见引擎的 docs/CONFIG.md。
 */
export default function expressions(p, add) {
  // 被拉的一侧嘴角被扯开
  add('mouthWideL', p.left * 0.5);
  add('mouthWideR', p.right * 0.5);
  // 被托住：嘴被挤
  add('mouthNarrow', 0.7 * p.es.mouth * (1 - 0.7 * p.h));
}
