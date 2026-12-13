import { getTranslate } from '../src/utils/index';
import { translateMap } from '../src/utils/panHelper';

// Viewport and selection belong to the open editor, never to the synchronized document or undo history.
export function keepView(ctx, previous) {
  const { map, views } = ctx;
  const available = new Set(ctx.book.sheets.map(sheet => sheet.root.id));
  for (const key of views.keys()) if (!available.has(key)) views.delete(key);
  if (!available.has(previous) || ctx.focus) return;
  views.set(previous, {
    keys: ctx.keys(), scale: map.scaleVal, position: getTranslate(map.map.style.transform), fitted: ctx.fitted,
    width: map.container.clientWidth, height: map.container.clientHeight,
  });
}

export function restoreView(ctx) {
  const { map, views, book } = ctx;
  const view = views.get(book.active);
  map.map.style.transition = 'none';
  ctx.draw({ select: view?.keys || [book.active], fit: true });
  if (!view || view.fitted || view.width !== map.container.clientWidth || view.height !== map.container.clientHeight) {
    return;
  }
  map.scale(view.scale);
  const current = getTranslate(map.map.style.transform);
  translateMap(map, view.position.x - current.x, view.position.y - current.y);
}
