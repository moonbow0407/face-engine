/*
 * 角色：__NAME__
 * 一个角色 = 三层配置：
 *   model.js         模型层：材质、骨骼、表情名、脸部标志点（模型决定，量出来的）
 *   personality.js   性格层：开放的动作、反应节奏、表情表、彩蛋（"像不像她"在这里）
 *   presentation.js  呈现层：文案、图片、配色
 * 每个字段的含义和常见写法见引擎的 docs/CONFIG.md。
 */
import model from './model.js';
import personality from './personality.js';
import presentation from './presentation.js';

export default { id: '__ID__', model, personality, presentation };
