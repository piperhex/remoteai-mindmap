import { button, el, message, closeMenu } from './ui';
import { bindPositioning, widthHandles } from './positioning';
import { bindTopicToolbar } from './topicToolbar';

function focusNeighbor(ctx, direction) {
  const { map } = ctx, topic = ctx.topic(), node = topic.nodeObj;
  const down = map.direction === 3;
  const left = topic.closest('.lhs') || map.direction === 0;
  const backward = down ? 'ArrowUp' : left ? 'ArrowRight' : 'ArrowLeft';
  const forward = down ? 'ArrowDown' : left ? 'ArrowLeft' : 'ArrowRight';
  if (!node.parent && !down && ['ArrowLeft', 'ArrowRight'].includes(direction)) {
    const side = direction === 'ArrowLeft' ? '.lhs' : '.rhs';
    const children = map.nodes.querySelectorAll(side + ' > .me-wrapper > .me-parent > .me-tpc');
    if (children.length) map.selectNode(children[0]);
    return;
  }
  if (direction === backward && node.parent) return map.selectNode(map.findEle(node.parent.id));
  if (direction === backward || direction === forward && !node.children?.length) return;
  if (direction === forward && node.children?.length) {
    if (node.expanded === false) ctx.run('unfold');
    return map.selectNode(map.findEle(node.children[0].id));
  }
  const wrapper = topic.closest('.me-wrapper');
  const prev = direction === (down ? 'ArrowLeft' : 'ArrowUp');
  const adjacent = prev ? wrapper?.previousElementSibling : wrapper?.nextElementSibling;
  const next = adjacent?.querySelector('.me-tpc');
  if (next) map.selectNode(next);
}

function shortcut(ctx, e) {
  const ctrl = e.ctrlKey || e.metaKey;
  const letter = e.key.toLowerCase();
  if ((e.ctrlKey && e.altKey || e.metaKey && e.shiftKey) && (letter === '/' || e.code === 'Slash')) {
    return 'toggleBranches';
  }
  if (ctrl && e.altKey && letter === 'z') return 'zone';
  if (ctrl && e.shiftKey) return { z: 'redo', b: 'boundary', s: 'summary', r: 'relation', l: 'labels',
    n: 'note', c: 'copyStyle', v: 'pasteStyle' }[letter];
  if (ctrl) return { a: 'selectAll', z: 'undo', y: 'redo', d: 'clone', f: 'search', k: 'link',
    enter: 'parent', '0': 'fit', '=': 'zoomIn', '+': 'zoomIn', '-': 'zoomOut', r: 'center', delete: 'onlyTopic',
    b: 'bold', i: 'italic', u: 'underline',
    '/': ctx.topic().nodeObj.expanded === false ? 'unfold' : 'fold' }[letter];
  if (e.altKey) return { ArrowUp: 'moveUp', ArrowDown: 'moveDown' }[e.key];
  if (e.shiftKey) return { Tab: 'promote', Enter: 'before', Delete: 'onlyTopic', F10: 'more' }[e.key];
  return { Tab: 'add', Insert: 'add', Enter: 'addSibling', Delete: 'remove', Backspace: 'remove', F2: 'edit',
    F4: 'note', F5: 'play', F11: 'zen', Home: 'center', ContextMenu: 'more',
    PageUp: 'moveUp', PageDown: 'moveDown' }[e.key];
}

function sheetShortcut(ctx, event) {
  if (!event.ctrlKey && !event.metaKey) return false;
  const step = { PageUp: -1, PageDown: 1 }[event.key];
  if (!step) return false;
  event.preventDefault();
  const { sheets, index } = ctx.book;
  ctx.activate(sheets[(index + step + sheets.length) % sheets.length].root.id);
  return true;
}

const objectActions = new Set(['add', 'edit', 'more', 'remove', 'undo', 'redo', 'fit', 'zoomIn', 'zoomOut',
  'center', 'search', 'play', 'zen', 'selectAll']);

function keydown(ctx, event) {
  if (!ctx.ready || event.isComposing || event.defaultPrevented || event.keyCode === 229) return;
  if (!el('stage').hidden) return ctx.stageKey(event);
  if (event.key === 'Escape' && !el('modal').open && !el('input-box')) {
    closeMenu();
    ctx.cancel();
    return;
  }
  if (ctx.busy() || !el('menu').hidden) return;
  if (sheetShortcut(ctx, event)) return;
  if (event.target.closest('button') && [' ', 'Enter', 'Tab'].includes(event.key)) return;
  const object = ctx.map.currentSummary || ctx.map.currentArrow;
  if ((event.ctrlKey || event.metaKey) && /^[1-9]$/.test(event.key)) {
    event.preventDefault();
    if (object) return;
    const priority = Number(event.key);
    ctx.setMarks({ priority: ctx.currentMark().priority === priority ? undefined : priority });
    return;
  }
  const action = shortcut(ctx, event);
  if (action) {
    event.preventDefault();
    if (object && !objectActions.has(action)) return;
    if (!event.repeat || action.startsWith('move')) ctx.run(action, ctx.topic());
  } else if (event.key.startsWith('Arrow')) {
    event.preventDefault();
    focusNeighbor(ctx, event.key);
  } else if ((event.ctrlKey || event.metaKey) && event.key === 's') {
    event.preventDefault();
    ctx.post({ type: 'sync' });
  } else if (!event.ctrlKey && !event.metaKey && !event.altKey && /^\S$/.test(event.key)) {
    event.preventDefault();
    ctx.run('edit');
    const input = el('input-box');
    if (!input) return;
    input.textContent = event.key;
    window.getSelection()?.collapse(input, 1);
  }
}

export function quickAdd(ctx) {
  const { map } = ctx;
  map.nodes.querySelectorAll('.quick-add, .resize-topic').forEach(button => button.remove());
  if (map.currentNodes.length !== 1 || ctx.pending || el('input-box')) return;
  const topic = map.currentNode;
  const actions = topic.nodeObj.parent ? ['add', 'addSibling'] : ['add'];
  for (const action of actions) {
    const plus = button(ctx, action, { className: 'quick-add', icon: 'plus' });
    // Stop topic dragging, but let WebKit synthesize a click from touch or pen input.
    plus.onpointerdown = event => {
      event.stopPropagation();
      if (event.pointerType === 'mouse') event.preventDefault();
    };
    topic.append(plus);
  }
  widthHandles(ctx, topic);
}

function captureTarget(ctx, e) {
  if (!ctx.pending) return;
  const topic = e.target.closest('.me-tpc');
  if (!topic || e.target.closest('button')) return;
  const { type, from } = ctx.pending;
  if (topic.nodeObj.id === from) return;
  e.stopImmediatePropagation();
  e.preventDefault();
  ctx.pending = null;
  message(ctx);
  ctx.updateSelection();
  ctx.connect(type, from, topic.nodeObj.id);
}

function stopRecentering(ctx) {
  const map = ctx.map?.map;
  if (!map || !map.style.transition.startsWith('transform')) return;
  // Keep the handle under a pointer arriving during keyboard navigation.
  const position = new DOMMatrixReadOnly(getComputedStyle(map).transform);
  map.style.transition = 'none';
  map.style.transform = 'translate3d(' + position.e + 'px,' + position.f + 'px,0) scale(' + ctx.map.scaleVal + ')';
}

export function bindGestures(ctx) {
  ctx.hideTopicToolbar = bindTopicToolbar(ctx);
  document.addEventListener('keydown', e => keydown(ctx, e));
  bindSpace(ctx);
  el('canvas').addEventListener('pointerdown', () => stopRecentering(ctx), true);
  el('canvas').addEventListener('pointerdown', e => captureTarget(ctx, e), true);
  el('canvas').addEventListener('dblclick', event => {
    if (event.target !== ctx.map.container || ctx.focus) return;
    ctx.run('float', event);
  });
  el('canvas').addEventListener('click', event => {
    if (event.target.closest('.quick-add, #input-box, button')) return;
    const topic = event.target.closest('.me-tpc');
    if (topic && !event.detail && !ctx.map.currentNodes.includes(topic)) ctx.map.selectNode(topic);
  });
  // The inline editor removes itself on blur, before focusout can reach the canvas.
  el('canvas').addEventListener('blur', event => {
    if (event.target.id === 'input-box') requestAnimationFrame(() => quickAdd(ctx));
  }, true);
  bindPositioning(ctx);
}

function bindSpace(ctx) {
  let editing = false;
  document.addEventListener('keydown', event => {
    if (!ctx.ready || event.code !== 'Space' || event.repeat || event.isComposing || ctx.busy()) return;
    if (!el('menu').hidden || !el('stage').hidden || !event.target.closest('.map-container')) return;
    event.preventDefault();
    editing = true;
  });
  document.addEventListener('keyup', event => {
    if (!editing || event.code !== 'Space') return;
    editing = false;
    if (ctx.map.currentNodes.length && !ctx.busy()) ctx.run('edit');
  });
  document.addEventListener('pointerdown', () => { editing = false; }, true);
  window.addEventListener('blur', () => { editing = false; });
}
