/*
 * 角色选择与默认值。角色表由各站传进来（start({ characters })）。选哪个角色：
 *   ?char=<id> → 网址路径的第一段（/<id>，一个站放多个角色时用）→ site.json 的 defaultCharacter → 第一个。
 */

/** 引擎默认值：角色配置里没写的项用这些（反应都是"没有"的保守值，文案是通用的） */
export const DEFAULT_BEHAVIOR = { cup: { shy: [0.5, 1.6], enjoy: [2.0, 3.2] }, dizzy: false, afterglow: false, sulk: false };
const DEFAULT_TEXT = {
  loading: '加载中…',
  textures: '正在加载贴图…',
  preparing: '马上就好…',
  failed: '加载失败，请刷新重试',
};

export function pickCharacter(characters, site = {}, { search, pathname } = location) {
  const id = new URLSearchParams(search).get('char');
  const seg = decodeURIComponent(pathname.split('/').filter(Boolean)[0] ?? '');
  const c = characters[id] ?? (Object.hasOwn(characters, seg) ? characters[seg] : null)
    ?? characters[site.defaultCharacter] ?? Object.values(characters)[0];
  if (!c) throw new Error('没有角色：start({ characters }) 至少要传一个角色');
  const p = c.personality;
  const v = c.presentation ?? {};
  const actionIds = Object.keys(p.actions ?? {});
  return {
    ...c,
    personality: {
      ...p,
      actions: p.actions ?? {},
      defaultAction: actionIds.includes(p.defaultAction) ? p.defaultAction : actionIds.find((a) => a !== 'rhythm') ?? null,
      behavior: { ...DEFAULT_BEHAVIOR, ...p.behavior },
      expressions: p.expressions ?? (() => {}),
      eggs: { chance: 0, list: [], tint: [0.24, 0.5, 0.84], ...p.eggs },
    },
    presentation: {
      ...v,
      text: { title: v.name ?? c.id, ...DEFAULT_TEXT, ...v.text },
      images: { ...v.images },
    },
  };
}
