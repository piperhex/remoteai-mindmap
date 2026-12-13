import { button, el } from './ui';
import { moveInto } from './treeActions';
import { topicTapTarget } from '../src/utils/index';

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

function startMove(ctx, event) {
  const topic = event.target.closest('.me-tpc');
  const wrapper = topic?.closest('.me-wrapper.floating,.me-wrapper.movable');
  if (!wrapper || event.button || event.target !== topic || ctx.pending || event.ctrlKey || event.metaKey) return;
  if (topic.nodeObj.parent !== ctx.map.nodeData || ctx.map.mobileMultiSelect || ctx.map.spacePressed) return;
  event.stopPropagation();
  ctx.map.selectNode(topic);
  const data = ctx.currentMark();
  const [x, y] = wrapper.classList.contains('floating') ? ['x', 'y'] : ['offsetX', 'offsetY'];
  topic.setPointerCapture(event.pointerId);
  return { wrapper, key: topic.nodeObj.id, start: event, x, y, initialX: data[x] || 0, initialY: data[y] || 0 };
}

function move(ctx, drag, event) {
  const dx = (event.clientX - drag.start.clientX) / ctx.map.scaleVal;
  const dy = (event.clientY - drag.start.clientY) / ctx.map.scaleVal;
  if (Math.hypot(dx, dy) < 4) return;
  drag.position = { [drag.x]: Math.round(drag.initialX + dx), [drag.y]: Math.round(drag.initialY + dy) };
  drag.wrapper.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
}

export function bindPositioning(ctx) {
  const canvas = el('canvas');
  let drag, previousTap;
  function reset() {
    if (drag) drag.wrapper.style.transform = '';
    drag = null;
  }
  canvas.addEventListener('pointerdown', event => {
    if (drag) reset();
    drag = startMove(ctx, event);
  }, true);
  canvas.addEventListener('pointermove', event => {
    if (drag && drag.start.pointerId === event.pointerId) move(ctx, drag, event);
  });
  canvas.addEventListener('pointerup', event => {
    if (!drag || drag.start.pointerId !== event.pointerId) return;
    if (drag.position) {
      const hit = document.elementsFromPoint(event.clientX, event.clientY)
        .find(el => el.classList.contains('me-tpc') && !drag.wrapper.contains(el));
      if (hit) moveInto(ctx, [drag.key], hit.nodeObj.id);
      else ctx.setMarks(drag.position, [drag.key]);
    }
    const hit = topicTapTarget(drag.start.target, event);
    if (!drag.position && previousTap?.hit === hit && Date.now() - previousTap.time < 300) {
      if (hit instanceof HTMLImageElement) ctx.viewImage(hit);
      else ctx.run('edit');
      previousTap = undefined;
    } else previousTap = drag.position ? undefined : { hit, time: Date.now() };
    reset();
  });
  canvas.addEventListener('pointercancel', () => { previousTap = undefined; reset(); });
}
