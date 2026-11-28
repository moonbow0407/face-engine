/*
 * 呈现层：文案、图片、配色。
 */
import theme from './theme.js';

export default {
  name: '__NAME__',
  text: { title: '捏捏__NAME__' },
  images: {}, // loading: '/loading.jpg', finale: '/finale.jpg', finaleAlt: '…'
  theme: theme.css,
  outline: theme.outline,
  /**
   * 候选配色（主色、辅色、点缀色），用户在 ?studio 里挑；挑好后 npm run fe -- palette --colors '…' --write __ID__ 写进 theme.js。
   * 颜色用 npm run fe -- palette <模型.pmx> 从贴图里取。
   */
  palettes: {
    // a: { label: '发色为主', colors: ['#e488ad', '#7a5cc4', '#f2d27a'] },
  },
};
