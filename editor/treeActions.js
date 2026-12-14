import { copy, duplicate, emptySheet, fragment, id, indexSheet, linkedBranches, mark, nameFor, nodes, outlineText,
  outlineTree, prune } from './workbook';
import { promptText } from './ui';

export function selectedRoots(ctx, excludeRoot = false) {
  const selected = ctx.selected().filter(topic => !excludeRoot || topic.nodeObj.parent);
  const chosen = new Set(selected.map(topic => topic.nodeObj));
  return selected.filter(topic => {
    let parent = topic.nodeObj.parent;
    while (parent) {
      if (chosen.has(parent)) return false;
      parent = parent.parent;
    }
    return true;
  });
}

function selectedFragment(ctx) {
  const sheet = ctx.book.sheet;
  const { topics } = indexSheet(sheet.root);
  return fragment(sheet, selectedRoots(ctx).map(el => topics.get(el.nodeObj.id)));
}

export function copyTopics(ctx) {
  ctx.clipboard = selectedFragment(ctx);
  ctx.clipText = ctx.clipboard.root.children.map(child => outlineText(child)).join('\n');
  return ctx.clipText;
}

function insertTopic(ctx, action, point) {
  if (action === 'float' && ctx.focus) return;
  const key = ctx.topic().nodeObj.id;
  const node = { id: id(), topic: ctx.t('topic') };
  ctx.change(({ sheet }) => {
    const { topics, parents } = indexSheet(sheet.root);
    const topic = topics.get(key), parent = parents.get(key);
    if (action === 'float') {
      const pos = floatPosition(ctx, point);
      Object.assign(mark(sheet, node.id), pos);
      (sheet.root.children ??= []).push(node);
      return;
    }
    if (action === 'add' || !parent || key === ctx.focus) {
      delete topic.expanded;
      (topic.children ??= []).push(node);
      return;
    }
    const siblings = parent.children;
    const index = siblings.indexOf(topic);
    node.direction = ctx.topic().nodeObj.direction;
    if (action === 'parent') {
      node.children = [topic];
      siblings.splice(index, 1, node);
      for (const group of sheet.groups) {
        group.members = group.members.map(id => id === key ? node.id : id);
      }
    } else siblings.splice(index + (action === 'before' ? 0 : 1), 0, node);
  }, { select: [node.id], edit: true });
}

function floatPosition(ctx, point) {
  const { map } = ctx;
  const bounds = map.nodes.querySelector('.me-root').getBoundingClientRect();
  const x = bounds.left + bounds.width / 2, y = bounds.top + bounds.height / 2;
  if (point && Number.isFinite(point.clientX)) {
    return { x: Math.round((point.clientX - x) / map.scaleVal), y: Math.round((point.clientY - y) / map.scaleVal) };
  }
  const count = ctx.book.sheet.marks.filter(item => item.x != null).length;
  return { x: -220, y: -115 + 80 * count };
}

const positionFields = ['x', 'y', 'offsetX', 'offsetY'];

function updatePlacement(sheet, branches, direction, point) {
  const moved = new Set(branches.map(node => node.id));
  let changed = !!point;
  for (const group of sheet.groups) {
    if (!group.subtopics?.some(key => moved.has(key))) continue;
    group.subtopics = group.subtopics.filter(key => !moved.has(key));
    changed = true;
  }
  branches.forEach((node, index) => {
    if (direction != null && node.direction !== direction) {
      node.direction = direction;
      changed = true;
    }
    const item = mark(sheet, node.id);
    for (const key of positionFields) {
      if (key in item) changed = true;
      delete item[key];
    }
    if (point) Object.assign(item, { x: point.x, y: point.y + index * 80 });
  });
  return changed;
}

function placeBranches(sheet, keys, { target, edge, point, direction }) {
  const { topics, parents } = indexSheet(sheet.root);
  const anchor = topics.get(target);
  const beside = edge === 'before' || edge === 'after';
  const into = beside ? parents.get(target) : anchor;
  if (!into || !keys.length || keys.includes(target)) return false;
  const branches = keys.map(key => topics.get(key));
  if (branches.some(node => !node || !parents.has(node.id) || nodes(node).includes(into))) return false;
  const previous = into.children?.slice() || [];
  const changed = updatePlacement(sheet, branches, into === sheet.root ? direction : undefined, point);
  const folded = into.expanded === false;
  delete into.expanded;
  for (const node of branches) {
    const siblings = parents.get(node.id).children;
    siblings.splice(siblings.indexOf(node), 1);
  }
  // Resolve the slot after removal, including when the source was an earlier sibling.
  const siblings = into.children ??= [];
  const index = beside ? siblings.indexOf(anchor) + Number(edge === 'after') : siblings.length;
  siblings.splice(index, 0, ...branches);
  // Returning to the original gap must not add an undo step or trigger synchronization.
  return changed || folded || siblings.some((child, i) => child !== previous[i]);
}

export function moveTopics(ctx, keys, destination) {
  return ctx.change(({ sheet }) => {
    if (sheet.layout === 'both' && ctx.map.nodeData.id === sheet.root.id) {
      // Newly created maps may only have side assignments in the rendered tree.
      const sides = new Map(ctx.map.nodeData.children?.map(node => [node.id, node.direction]));
      for (const node of sheet.root.children || []) {
        if (sides.has(node.id)) node.direction = sides.get(node.id);
      }
    }
    return placeBranches(sheet, keys, destination);
  }, { select: keys });
}

export function moveOutlineTopic(ctx, key, target, edge) {
  return moveTopics(ctx, [key], { target, edge });
}

function removeTopics(ctx, keepChildren) {
  const roots = selectedRoots(ctx, true);
  if (!roots.length) return;
  const select = [roots[0].nodeObj.parent.id];
  ctx.change(({ sheet }) => {
    const { topics, parents } = indexSheet(sheet.root);
    const targets = roots.map(el => topics.get(el.nodeObj.id));
    if (!keepChildren) targets.push(...linkedBranches(sheet, targets));
    for (const topic of targets) {
      const siblings = parents.get(topic.id).children;
      siblings.splice(siblings.indexOf(topic), 1, ...(keepChildren && topic.children || []));
    }
  }, { select });
}

export function moveBranch(ctx, key, action) {
  ctx.change(({ sheet }) => {
    const { topics, parents } = indexSheet(sheet.root);
    const current = topics.get(key), parent = parents.get(key);
    if (!parent || key === ctx.focus) return false;
    const siblings = parent.children, i = siblings.indexOf(current);
    const above = parents.get(parent.id);
    const previous = siblings[i - 1];
    if (action === 'detach') {
      return placeBranches(sheet, [key], { target: sheet.root.id, point: floatPosition(ctx) });
    }
    if (action === 'promote') {
      if (!above || parent.id === ctx.focus) return false;
      siblings.splice(i, 1);
      above.children.splice(above.children.indexOf(parent) + 1, 0, current);
      return;
    }
    if (action === 'demote') {
      if (!previous) return false;
      siblings.splice(i, 1);
      delete previous.expanded;
      (previous.children ??= []).push(current);
      const data = mark(sheet, key);
      for (const field of positionFields) delete data[field];
      return;
    }
    const target = i + (action === 'moveUp' ? -1 : 1);
    if (!siblings[target]) return false;
    siblings.splice(i, 1);
    siblings.splice(target, 0, current);
  }, { select: [key] });
}

function replaceMovedBranch(sheet, branch, link) {
  const moved = new Set(nodes(branch).map(node => node.id));
  sheet.root.children = sheet.root.children.filter(child => !moved.has(child.id));
  const replacement = key => key === branch.id ? link.id : key;
  for (const group of sheet.groups) {
    group.members = group.members.map(replacement);
    if (group.subtopics) group.subtopics = group.subtopics.map(replacement);
  }
  for (const arrow of sheet.arrows) {
    if (moved.has(arrow.from) === moved.has(arrow.to)) continue;
    if (moved.has(arrow.from)) arrow.from = link.id;
    else arrow.to = link.id;
  }
  mark(sheet, link.id).target = branch.id;
}

function newPageFromTopic(ctx) {
  const key = ctx.topic().nodeObj.id;
  ctx.change(draft => {
    const { topics, parents } = indexSheet(draft.sheet.root);
    const node = topics.get(key);
    if (!parents.has(key)) return false;
    const siblings = parents.get(key).children;
    const sheet = fragment(draft.sheet, [node], key);
    const extra = sheet.root.children.slice(1);
    if (extra.length) (node.children ??= []).push(...extra);
    sheet.root = node;
    sheet.name = nameFor(draft.sheets, node.topic.slice(0, 120), ctx.t);
    const link = { id: id(), topic: node.topic, direction: node.direction };
    siblings.splice(siblings.indexOf(node), 1, link);
    replaceMovedBranch(draft.sheet, node, link);
    draft.sheets.push(prune(sheet));
    draft.active = key;
  }, { fit: true });
}

export function paste(ctx, source, asSibling = false) {
  if (!source) {
    promptText(ctx, 'paste', '', { multi: true, limit: 64000, confirm: 'paste',
      description: ctx.t('pasteHint'), submit: value => pasteText(ctx, value) });
    return;
  }
  const part = duplicate(source);
  const key = ctx.topic().nodeObj.id;
  const linked = new Set(part.groups.flatMap(group => group.subtopics || []));
  const children = part.root.children.filter(child => !linked.has(child.id));
  ctx.change(({ sheet }) => {
    const { topics, parents } = indexSheet(sheet.root);
    const parent = asSibling && parents.get(key);
    if (parent) {
      const i = parent.children.indexOf(topics.get(key));
      parent.children.splice(i + 1, 0, ...children);
    } else {
      const into = topics.get(key);
      delete into.expanded;
      (into.children ??= []).push(...children);
    }
    if (linked.size) (sheet.root.children ??= []).push(...part.root.children.filter(child => linked.has(child.id)));
    for (const name of ['arrows', 'marks', 'groups']) sheet[name].push(...part[name]);
  }, { select: children.map(child => child.id) });
}

export function pasteText(ctx, text) {
  const children = outlineTree(text, ctx.state.nodeLimit);
  if (!children?.length) return ctx.t('invalid');
  paste(ctx, emptySheet({ topic: '', id: id(), children }));
}

function toggleFold(ctx, action) {
  const key = ctx.topic().nodeObj.id;
  ctx.change(({ sheet }) => {
    const { topics } = indexSheet(sheet.root);
    const target = topics.get(key);
    if (action === 'fold' || action === 'unfold') {
      if (target.id === ctx.map.nodeData.id || !target.children?.length) return false;
      target.expanded = action === 'unfold';
      return;
    }
    const root = topics.get(ctx.map.nodeData.id);
    const branches = nodes(root).slice(1).filter(node => node.children?.length);
    const expand = action === 'expandAll' || (action === 'toggleBranches' &&
      branches.some(node => node.expanded === false));
    if (branches.every(node => (node.expanded !== false) === expand)) return false;
    for (const node of branches) node.expanded = expand;
  }, { fit: true });
}

function selectGroup(ctx, action) {
  const { map } = ctx, node = ctx.topic().nodeObj;
  const ids = action === 'selectBranch' ? nodes(node) : node.parent?.children || [node];
  const set = new Set(ids.map(topic => topic.id));
  const all = [...map.nodes.querySelectorAll('.me-tpc')];
  map.clearSelection();
  map.selectNodes(all.filter(item => action === 'selectAll' || set.has(item.nodeObj.id)));
}

function sort(ctx, action) {
  const key = ctx.topic().nodeObj.id;
  ctx.change(({ sheet }) => {
    const parent = indexSheet(sheet.root).topics.get(key);
    if (!parent.children?.length) return false;
    if (action === 'sortDefault') return parent.children.reverse();
    const marks = new Map(sheet.marks.map(item => [item.id, item]));
    const value = item => {
      if (action === 'sortName') return item.topic;
      const data = marks.get(item.id);
      return action === 'sortPriority' ? String(data?.priority || 9) : data?.due || '9999';
    };
    parent.children.sort((a, b) => value(a).localeCompare(value(b)));
  });
}

export function treeActions(ctx) {
  const copyToHost = () => ctx.post({ type: 'copyOutline', text: copyTopics(ctx) });
  const handlers = {
    remove: () => removeTopics(ctx, false),
    onlyTopic: () => removeTopics(ctx, true),
    moveToSheet: () => newPageFromTopic(ctx),
    rejoin: () => ctx.setMarks({ x: undefined, y: undefined }),
    copy: copyToHost,
    cut: () => { copyToHost(); removeTopics(ctx, false); },
    paste: () => paste(ctx, ctx.clipboard),
    clone: () => paste(ctx, selectedFragment(ctx), true),
    copyStyle: () => { ctx.copiedStyle = copy(ctx.currentMark().style || {}); },
    pasteStyle: () => ctx.copiedStyle && ctx.setMarks({ style: copy(ctx.copiedStyle) }),
    reset: () => ctx.setMarks({ style: undefined }),
    multi: () => {
      ctx.map.enableMobileMultiSelect(!ctx.map.mobileMultiSelect);
      ctx.refreshTools();
    },
    edit: () => ctx.map.beginEdit(ctx.topic()),
    undo: () => ctx.undo(false), redo: () => ctx.undo(true),
  };
  const register = (names, fn) => {
    for (const key of names.split(' ')) handlers[key] = anchor => fn(ctx, key, anchor);
  };
  register('add addSibling before parent', insertTopic);
  register('moveUp moveDown promote demote detach', (ctx, action) => moveBranch(ctx, ctx.topic().nodeObj.id, action));
  register('fold unfold collapseAll expandAll toggleBranches', toggleFold);
  register('selectBranch selectSiblings selectAll', selectGroup);
  register('sortName sortDate sortPriority sortDefault', sort);
  handlers.float = point => insertTopic(ctx, 'float', point);
  return handlers;
}
