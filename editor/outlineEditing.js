import { menu, promptText, el, contextMenu } from './ui';
import { id, indexSheet } from './workbook';
import { moveBranch, moveOutlineTopic } from './treeActions';

export function focusRow(key) {
  const focus = () => {
    const row = document.querySelector('.outline-entry[data-key="' + key + '"] > button');
    row?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: 'nearest' });
  };
  if (el('modal').open) el('modal').addEventListener('close', focus, { once: true });
  else queueMicrotask(focus);
}

export function editRow(ctx, key) {
  const item = indexSheet(ctx.book.sheet.root).topics.get(key);
  promptText(ctx, 'outlineEdit', item.topic, { multi: true, limit: 16384, submit: value => {
    ctx.change(({ sheet }) => { indexSheet(sheet.root).topics.get(key).topic = value; });
    focusRow(key);
  } });
}

function addRow(ctx, key, action) {
  const nodeId = id();
  promptText(ctx, action, '', { limit: 16384, submit: value => {
    ctx.filter = 'allTopics';
    ctx.search = '';
    ctx.focus = null;
    ctx.change(({ sheet }) => {
      const { parents, topics } = indexSheet(sheet.root);
      const current = topics.get(key);
      const parent = action === 'add' ? current : parents.get(key) || current;
      const siblings = parent.children ??= [];
      const i = current === parent ? siblings.length : siblings.indexOf(current) + (action === 'before' ? 0 : 1);
      const child = { id: nodeId, topic: value };
      if (current !== parent && current.direction != null) child.direction = current.direction;
      siblings.splice(i, 0, child);
      for (let cursor = parent; cursor; cursor = parents.get(cursor.id)) delete cursor.expanded;
    }, { select: [nodeId], fit: true });
    focusRow(nodeId);
  } });
}

function moveRow(ctx, key, action) {
  ctx.focus = null;
  moveBranch(ctx, key, action);
  focusRow(key);
}

export function bindRow(ctx, row, key) {
  row.draggable = key !== ctx.book.active;
  row.ondragstart = event => {
    event.dataTransfer.setData('application/x-remoteai-outline', key);
    event.dataTransfer.effectAllowed = 'move';
  };
  row.ondragover = event => {
    if (!event.dataTransfer.types.includes('application/x-remoteai-outline')) return;
    event.preventDefault();
    const rect = row.getBoundingClientRect();
    const y = (event.clientY - rect.top) / rect.height;
    let edge = 'inside';
    if (key !== ctx.book.active && y < .25) edge = 'before';
    if (key !== ctx.book.active && y > .75) edge = 'after';
    row.dataset.drop = edge;
  };
  row.ondragleave = () => { delete row.dataset.drop; };
  row.ondrop = event => {
    event.preventDefault();
    const source = event.dataTransfer.getData('application/x-remoteai-outline');
    if (!source) return;
    ctx.focus = null;
    const edge = row.dataset.drop || 'inside';
    delete row.dataset.drop;
    if (moveOutlineTopic(ctx, source, key, edge)) focusRow(source);
  };
  row.onkeydown = event => {
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      ctx.jump(key);
      return ctx.run(event.ctrlKey || event.metaKey ? 'onlyTopic' : 'remove');
    }
    const action = rowAction(event);
    if (!action) return;
    event.preventDefault();
    if (action === 'edit') return editRow(ctx, key);
    if (action === 'next' || action === 'previous') {
      const target = action === 'next' ? row.parentNode.nextElementSibling : row.parentNode.previousElementSibling;
      return target?.querySelector('button')?.click();
    }
    if (['add', 'addSibling', 'before'].includes(action)) return addRow(ctx, key, action);
    moveRow(ctx, key, action);
  };
}

function rowAction(event) {
  if (event.key === 'Enter') {
    if (event.ctrlKey || event.metaKey) return 'add';
    return event.shiftKey ? 'before' : 'addSibling';
  }
  if (event.key === 'Tab') return event.shiftKey ? 'promote' : 'demote';
  if (event.key === 'F2') return 'edit';
  if (event.key === 'ArrowUp') return event.altKey ? 'moveUp' : 'previous';
  if (event.key === 'ArrowDown') return event.altKey ? 'moveDown' : 'next';
}

export function bindOutline(ctx, list) {
  contextMenu(list, event => {
    const key = event.target.closest('[data-key]')?.dataset.key;
    if (!key) return;
    const parent = indexSheet(ctx.book.sheet.root).parents.get(key);
    const command = action => ({ action, icon: false, click: () => moveRow(ctx, key, action) });
    const insert = action => ({ action, click: () => addRow(ctx, key, action) });
    const topicAction = action => ({ action, click: () => { ctx.jump(key); ctx.run(action); } });
    const actions = [{ action: 'outlineEdit', icon: 'edit', click: () => editRow(ctx, key) }, insert('add')];
    if (parent) {
      actions.push(insert('addSibling'), '-', command('moveUp'), command('moveDown'));
      if (parent.id !== ctx.book.active) actions.push(command('promote'));
      actions.push(command('demote'));
    }
    actions.push('-', ...['note', 'labels', 'task'].map(topicAction));
    if (parent) actions.push({ ...topicAction('remove'), danger: true });
    menu(ctx, event, actions);
  });
}
