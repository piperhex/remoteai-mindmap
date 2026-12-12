import { button, el, element, label } from './ui';

const gap = 12;
function place(toolbar, topic, canvas) {
  const viewport = canvas.getBoundingClientRect();
  const selection = topic.getBoundingClientRect();
  const { width, height } = toolbar.getBoundingClientRect();
  if (width + gap * 2 > viewport.width) return false;
  const center = (selection.left + selection.right - width) / 2;
  const x = Math.max(viewport.left + gap, Math.min(viewport.right - width - gap, center));
  const obstacles = canvas.querySelectorAll('.me-tpc,.svg-label,.map-region button');
  const boxes = Array.from(obstacles, el => el.getBoundingClientRect());
  for (const y of [selection.top - height - gap, selection.bottom + gap]) {
    if (y < viewport.top + gap || y + height > viewport.bottom - gap) continue;
    if (boxes.some(rect => rect.top < y + height + 4 && rect.bottom > y - 4 &&
      rect.left < x + width + 4 && rect.right > x - 4)) continue;
    toolbar.style.left = Math.round(x - viewport.left) + 'px';
    toolbar.style.top = Math.round(y - viewport.top) + 'px';
    return true;
  }
  return false;
}

function actions(ctx) {
  const { link, target, note, todo } = ctx.currentMark();
  const tools = [
    button(ctx, 'relation'),
    button(ctx, 'link', { active: !!link || !!target }),
    button(ctx, 'photo'),
    button(ctx, 'note', { active: !!note }),
    button(ctx, 'todo', { active: todo != null }),
    button(ctx, 'inspector', { click: () => ctx.showPanel('style') }),
  ];
  if (ctx.copiedStyle) tools.push(button(ctx, 'pasteStyle', { icon: 'paste' }));
  return tools;
}

export function bindTopicToolbar(ctx) {
  const canvas = el('canvas');
  const toolbar = element('div', 'cluster topic-toolbar');
  toolbar.setAttribute('role', 'toolbar');
  const hide = () => { toolbar.hidden = true; };
  hide();
  canvas.parentElement.append(toolbar);
  document.addEventListener('pointerdown', event => {
    if (!toolbar.contains(event.target)) hide();
  }, true);
  document.addEventListener('keydown', e => {
    if (e.key !== 'Tab' && !toolbar.contains(e.target)) hide();
  }, true);
  window.addEventListener('resize', hide);
  canvas.addEventListener('wheel', hide, { passive: true });
  canvas.addEventListener('click', event => {
    const topic = event.target.closest('.me-tpc');
    if (!topic || !ctx.ready || ctx.pending || ctx.busy() || event.detail !== 1) return;
    if (innerWidth <= 720 || event.target.closest('button') || document.body.classList.contains('zen')) return;
    if (ctx.map.currentNodes.length !== 1 || ctx.topic() !== topic || !el('menu').hidden) return;
    label(toolbar, ctx.t('insert'));
    toolbar.replaceChildren(...actions(ctx));
    toolbar.hidden = false;
    if (!place(toolbar, topic, canvas)) hide();
  });
  toolbar.addEventListener('click', hide, true);
  return hide;
}
