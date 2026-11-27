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
};
