import { LEFT, RIGHT, SIDE } from '../src/const';
import { setAttributes } from '../src/utils/index';
import { translateMap } from '../src/utils/panHelper';
import { createPath, svgNS } from '../src/utils/svg';
import { pathBetween } from './connections';
import { dropSlots, resolveDrop, slotMarker } from './dropSlots';
import { moveTopics } from './treeActions';
import { el, element } from './ui';

const detachDistance = 30;

function diagramPoint(map, event) {
  const rect = map.nodes.getBoundingClientRect();
  return { x: (event.clientX - rect.left) / map.scaleVal, y: (event.clientY - rect.top) / map.scaleVal };
}

function makeGhost(map, box, count) {
  const ghost = element('div', 'branch-ghost');
  ghost.setAttribute('aria-hidden', 'true');
  ghost.inert = true;
  const { topic } = box;
  if (count > 1) ghost.textContent = String(count);
  else {
    const style = getComputedStyle(topic);
    const properties = ['backgroundColor', 'color', 'border', 'borderRadius', 'fontFamily', 'fontSize',
      'fontWeight', 'fontStyle', 'lineHeight', 'padding', 'textAlign', 'textTransform', 'textDecoration'];
    for (const name of properties) {
      ghost.style[name] = style[name];
    }
    if (style.backgroundColor === 'rgba(0, 0, 0, 0)') ghost.style.backgroundColor = 'var(--map-background)';
    // Integer offsetWidth can lose a fraction of a glyph and wrap the last character at enlarged sizes.
    ghost.style.width = Math.ceil(parseFloat(style.width)) + 'px';
    ghost.style.minHeight = style.height;
    for (const child of topic.children) {
      if (!child.matches('.resize-topic,.quick-add')) ghost.append(child.cloneNode(true));
    }
    ghost.querySelectorAll('[id]').forEach(child => child.removeAttribute('id'));
  }
  map.nodes.append(ghost);
  return ghost;
}

function preview(map, destination) {
  if (!destination) return;
  const { parent, edge } = destination;
  if (edge === 'inside') {
    parent.topic.classList.add('drop-parent');
    return () => parent.topic.classList.remove('drop-parent');
  }
  const marker = slotMarker(destination);
  const group = document.createElementNS(svgNS, 'g');
  setAttributes(group, { class: 'branch-drop', 'data-edge': edge, 'aria-hidden': 'true' });
  const path = createPath(pathBetween(parent, marker, 'curve'), 'currentColor', '2.5');
  const rect = document.createElementNS(svgNS, 'rect');
  setAttributes(rect, { x: marker.x, y: marker.y, width: marker.w, height: marker.h, rx: 3, fill: 'currentColor' });
  group.append(path, rect);
  map.lines.append(group);
  return () => group.remove();
}

function fadeBranches(targets, topics) {
  const faded = topics.map(topic => topic.closest('.me-wrapper'));
  for (const id of targets.excluded) {
    const line = targets.geometry.get(id)?.line;
    if (line) faded.push(line);
  }
  for (const item of faded) item.classList.add('drag-origin');
  return () => { for (const item of faded) item.classList.remove('drag-origin'); };
}

// null cancels the drop. undefined means blank canvas, where a branch can float.
function hitTest(ctx, drag, event, point) {
  const { clientX, clientY } = event;
  // The faded floating subtree can overlap a valid insertion slot or even the target topic itself.
  const hit = drag.positioned
    ? document.elementsFromPoint(clientX, clientY).find(item => !item.closest('.drag-origin'))
    : document.elementFromPoint(clientX, clientY);
  if (!hit || !ctx.map.container.contains(hit) || !el('menu').hidden) return null;
  const topic = hit.closest('.me-tpc');
  if (!topic && hit !== ctx.map.container && !hit.closest('.me-epd')) return null;
  return resolveDrop(drag.targets, point, topic?.nodeObj.id);
}

function onCanvas(ctx, drag, point) {
  const { box, keys, origin } = drag;
  const dx = point.x - origin.x, dy = point.y - origin.y;
  if (drag.positioned) {
    const data = ctx.book.sheet.marks.find(mark => mark.id === keys[0]) || {};
    const [x, y] = box.free ? ['x', 'y'] : ['offsetX', 'offsetY'];
    ctx.setMarks({ [x]: Math.round((data[x] || 0) + dx), [y]: Math.round((data[y] || 0) + dy) }, keys);
    return;
  }
  if (ctx.focus || Math.hypot(dx, dy) * ctx.map.scaleVal < detachDistance) return;
  const root = ctx.geometry.get(ctx.map.nodeData.id);
  const position = {
    x: Math.round(box.bounds.x + dx - root.x - root.w / 2),
    y: Math.round(box.bounds.y + dy - root.y - root.h / 2),
  };
  moveTopics(ctx, keys, { target: root.node.id, point: position });
}

function commit(ctx, drag, drop, point) {
  if (drop === null) return;
  const { map } = ctx;
  const root = map.nodes.querySelector('.me-root').getBoundingClientRect();
  const before = ctx.book.sheet;
  const fitted = ctx.fitted;
  // A manual placement must keep the release point fixed even on phones that auto-fit after edits.
  ctx.fitted = false;
  if (drop) {
    const { target, edge } = drop;
    const left = edge === 'inside' ? point.x < drop.parent.x + drop.parent.w / 2 : drop.direction === 'left';
    const direction = left ? LEFT : RIGHT;
    moveTopics(ctx, drag.keys, { target, edge, direction: map.direction === SIDE ? direction : undefined });
  } else onCanvas(ctx, drag, point);
  if (ctx.book.sheet === before) {
    ctx.fitted = fitted;
    return;
  }
  // Reflow can resize the entire diagram. Keep the central topic stationary under the user's viewport.
  const after = map.nodes.querySelector('.me-root').getBoundingClientRect();
  translateMap(map, root.left - after.left, root.top - after.top);
  if (drop) map.scrollIntoView(ctx.topic());
}

function dragState(ctx, start, topics) {
  const keys = topics.map(topic => topic.nodeObj.id);
  const box = ctx.geometry.get(keys[0]);
  const positioned = keys.length === 1 && box.topic.closest('.me-wrapper').matches('.floating,.movable');
  const targets = dropSlots(ctx.geometry, keys);
  const origin = diagramPoint(ctx.map, start);
  return { keys, box, positioned, targets, origin };
}

export function createTopicDrag(ctx, start, topics) {
  const { map } = ctx;
  const drag = dragState(ctx, start, topics);
  const ghost = makeGhost(map, drag.box, topics.length);
  const restore = fadeBranches(drag.targets, topics);
  let previous, clear, last;
  function move(event) {
    last = event;
    const point = diagramPoint(map, event);
    const drop = hitTest(ctx, drag, event, point);
    const x = topics.length > 1 ? point.x : drag.box.x + point.x - drag.origin.x;
    const y = topics.length > 1 ? point.y : drag.box.y + point.y - drag.origin.y;
    ghost.style.transform = 'translate(' + x + 'px,' + y + 'px)';
    if (previous?.target === drop?.target && previous?.edge === drop?.edge) return;
    clear?.();
    clear = preview(map, drop);
    previous = drop;
  }
  const refresh = () => { if (last) move(last); };
  map.bus.addListener('move', refresh);
  map.bus.addListener('scale', refresh);
  function finish(event) {
    map.bus.removeListener('move', refresh);
    map.bus.removeListener('scale', refresh);
    const point = event && diagramPoint(map, event);
    const drop = event && hitTest(ctx, drag, event, point);
    clear?.();
    restore();
    ghost.remove();
    if (!event || !drag.box.topic.isConnected) return;
    commit(ctx, drag, drop, point);
  }
  return { move, finish };
}
