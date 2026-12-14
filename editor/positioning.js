import { button } from './ui';

const width = value => Math.max(40, Math.min(1200, Math.round(value)));

function resizeTopic(ctx, topic, event, direction) {
  if (event.button !== 0) return;
  event.preventDefault();
  event.stopPropagation();
  const handle = event.currentTarget;
  const initial = topic.offsetWidth;
  const previous = topic.style.cssText;
  let resized;
  handle.setPointerCapture(event.pointerId);
  handle.onpointermove = e => {
    if (e.pointerId !== event.pointerId || Math.abs(e.clientX - event.clientX) < 3) return;
    resized = width(initial + direction * (e.clientX - event.clientX) / ctx.map.scaleVal);
    topic.style.maxWidth = 'none';
    topic.style.minWidth = '3.2em';
    topic.style.width = resized + 'px';
  };
  handle.onpointerup = handle.onpointercancel = e => {
    if (e.pointerId !== event.pointerId) return;
    e.stopPropagation();
    topic.style.cssText = previous;
    handle.onpointermove = handle.onpointerup = handle.onpointercancel = null;
    if (resized && e.type === 'pointerup') ctx.style({ width: resized });
  };
}

export function widthHandles(ctx, topic) {
  for (const direction of [-1, 1]) {
    const handle = button(ctx, 'resize', { icon: false, className: 'resize-topic' + (direction > 0 ? ' right' : ''),
      click: e => { if (!e.detail) ctx.showPanel('style'); } });
    handle.onpointerdown = e => resizeTopic(ctx, topic, e, direction);
    handle.ondblclick = e => { e.stopPropagation(); ctx.style({ width: undefined }); };
    handle.onkeydown = e => {
      if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      e.stopPropagation();
      e.preventDefault();
      ctx.style({ width: width(topic.offsetWidth + (e.key === 'ArrowRight' ? 10 : -10) * direction) });
    };
    topic.append(handle);
  }
}
