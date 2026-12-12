import { el, button, closeMenu, message } from './ui';
import { indexSheet } from './workbook';
import { present } from './presentation';
import { fit } from './connections';

export function viewActions(ctx) {
  ctx.fit = () => { fit(ctx); ctx.fitted = true; };
  ctx.jump = key => {
    ctx.focus = null;
    if (innerWidth <= 720 && ctx.panel) ctx.showPanel(null);
    const { parents } = indexSheet(ctx.book.sheet.root);
    let cursor = parents.get(key);
    const expand = [];
    while (cursor) {
      if (cursor.expanded === false) expand.push(cursor.id);
      cursor = parents.get(cursor.id);
    }
    if (expand.length) {
      ctx.change(({ sheet }) => {
        const { topics } = indexSheet(sheet.root);
        expand.forEach(key => { delete topics.get(key).expanded; });
      }, { select: [key] });
    } else ctx.draw({ select: [key] });
    ctx.map.scrollIntoView(ctx.topic(), true);
  };
  ctx.cancel = () => {
    if (ctx.pending) {
      ctx.pending = null;
      message(ctx);
      ctx.updateSelection();
    } else if (document.body.classList.contains('zen')) toggleZen(ctx);
    else if (ctx.focus) ctx.run('unfocus');
    else if (ctx.panel) ctx.showPanel(null);
    else ctx.map.clearSelection();
  };
  return {
    fit: ctx.fit, zoomIn: () => ctx.map.scale(Math.min(4, ctx.map.scaleVal + .1)),
    zoomOut: () => ctx.map.scale(Math.max(.08, ctx.map.scaleVal - .1)),
    center: () => {
      const root = ctx.map.findEle(ctx.map.nodeData.id);
      ctx.map.selectNode(root);
      ctx.map.scrollIntoView(root, true);
    },
    zen: () => toggleZen(ctx), play: () => present(ctx),
    focus: () => {
      ctx.focus = ctx.topic().nodeObj.id;
      ctx.draw({ fit: true, select: [ctx.focus] });
    },
    unfocus: () => {
      const key = ctx.focus;
      ctx.focus = null;
      ctx.draw({ fit: true, select: [key] });
    },
  };
}

function toggleZen(ctx) {
  closeMenu();
  const zen = document.body.classList.toggle('zen');
  el('leave-zen')?.remove();
  if (zen) {
    const exit = button(ctx, 'exit', { icon: 'close', text: true, click: () => toggleZen(ctx) });
    exit.id = 'leave-zen';
    document.body.append(exit);
  }
  ctx.fit();
  ctx.map.container.focus();
}
