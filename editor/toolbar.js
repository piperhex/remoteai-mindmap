import { el, label, button, element, menu, contextMenu, message, modal } from './ui';
import { icon } from './icons';
import { nodes, sheetName } from './workbook';
import { drawSheets, showSheets, showTemplates } from './sheets';
import { copyTopics, pasteText } from './treeActions';
import { styleChoices } from './quickStyle';
import { imageCommands } from './attachments';
import { diagramCover } from './png';

const shortcuts = {
  add: 'Tab', addSibling: 'Enter', before: 'Shift+Enter', parent: 'Ctrl+Enter', edit: 'F2',
  remove: 'Del', onlyTopic: 'Ctrl+Del', fold: 'Ctrl+/', unfold: 'Ctrl+/', moveUp: 'Alt+↑', moveDown: 'Alt+↓',
  undo: 'Ctrl+Z', redo: 'Ctrl+Y', copy: 'Ctrl+C', paste: 'Ctrl+V', cut: 'Ctrl+X', clone: 'Ctrl+D',
  relation: 'Ctrl+Shift+R', boundary: 'Ctrl+Shift+B', summary: 'Ctrl+Shift+S', zone: 'Ctrl+Alt+Z',
  labels: 'Ctrl+Shift+L', note: 'Ctrl+Shift+N', link: 'Ctrl+K', selectAll: 'Ctrl+A', search: 'Ctrl+F',
  toggleBranches: 'Ctrl+Alt+/',
  fit: 'Ctrl+0', play: 'F5', zen: 'F11', breakLine: 'Shift+Enter', promote: 'Shift+Tab',
  center: 'Ctrl+R', bold: 'Ctrl+B', italic: 'Ctrl+I', underline: 'Ctrl+U', priority: 'Ctrl+1–9',
  copyStyle: 'Ctrl+Shift+C', pasteStyle: 'Ctrl+Shift+V',
};
const plain = key => ({ action: key, icon: false });

function shortcutHelp(ctx) {
  const content = element('div', 'keys');
  for (const [key, value] of Object.entries(shortcuts)) {
    const row = element('div', '', ctx.t(key));
    row.append(element('kbd', '', value));
    content.append(row);
  }
  modal(ctx, { key: 'shortcuts', content, description: ctx.t('dragHint') });
}

function inserts(ctx) {
  const branch = !!ctx.topic().nodeObj.parent;
  return ['note', 'todo', 'task', 'labels', 'marker', 'link', { action: 'topicLink', icon: 'link' },
    ctx.book.sheets.length > 1 && { action: 'linkSheet', icon: 'link' },
    'attach', 'photo', 'audio', 'sticker', { action: 'illustration', icon: 'photo' }, 'equation', 'callout',
    '-', 'relation', branch && 'summary', branch && 'boundary', 'zone', plain('numbering'),
    !ctx.focus && { action: 'float', icon: 'plus', click: () => ctx.run('float') }].filter(Boolean);
}

export function insertMenu(ctx, anchor) {
  menu(ctx, anchor, inserts(ctx));
}

function arrange(ctx, node) {
  return [
    plain('before'), plain('parent'), plain('moveUp'), plain('moveDown'),
    node.parent.parent && plain('promote'), plain('demote'),
    node.children?.length && plain('sort'), plain('numbering'),
    !ctx.focus && plain(ctx.currentMark().x == null ? 'detach' : 'rejoin'),
    !ctx.focus && plain('moveToSheet'), node.children?.length && plain('focus'),
  ].filter(Boolean);
}

export function moreMenu(ctx, anchor) {
  const node = ctx.topic().nodeObj;
  const branch = !!node.parent;
  const data = ctx.currentMark();
  const fold = node.expanded === false ? 'unfold' : 'fold';
  const selected = ctx.map.currentNodes.length > 1;
  const hasLink = data.link || data.target;
  const canDelete = ctx.map.currentNodes.some(item => item.nodeObj.parent);
  menu(ctx, anchor, ['add', branch && 'addSibling', 'edit', { action: 'insert', icon: 'plus', children: inserts(ctx) },
    ...imageCommands(ctx, node),
    { action: 'inspector', icon: 'inspector', click: () => ctx.showPanel('style') },
    { action: 'quickStyle', icon: 'edit', children: styleChoices(ctx).map(plain) },
    '-', 'note', 'task',
    hasLink && { action: data.target ? 'openTopic' : 'openLink', icon: 'link' },
    hasLink && { action: 'unlink', icon: 'remove' },
    { action: 'grouping', icon: 'relation', children: ['relation', branch && 'summary', branch && 'boundary', 'zone'] },
    { action: 'clipboard', icon: 'copy', children: ['copy', branch && 'cut', 'paste', branch && 'clone',
      '-', plain('copyStyle'), ctx.copiedStyle && plain('pasteStyle'), plain('reset')] },
    { action: 'select', icon: 'multi', children: ['multi', plain('selectBranch'),
      branch && plain('selectSiblings'), plain('selectAll')] },
    branch && { action: 'arrange', icon: 'org', children: arrange(ctx, node) },
    !branch && node.children?.length && plain('sort'),
    !branch && node.children?.length && plain('toggleBranches'),
    branch && node.children?.length && plain(fold), ctx.focus && plain('unfocus'),
    canDelete && '-', branch && !selected && node.children?.length && plain('onlyTopic'),
    canDelete && { action: 'remove', danger: true },
  ].filter(Boolean));
}

export function viewMenu(ctx, anchor) {
  menu(ctx, anchor, [
    { action: 'zoomIn', icon: 'plus' }, { action: 'zoomOut', icon: 'minus' }, 'fit',
    ...[.5, .75, 1, 1.25, 1.5, 2].map(value => ({ action: 'zoom', caption: value * 100 + '%',
      icon: false, click: () => ctx.map.scale(value) })),
    '-', { action: 'undo', disabled: !ctx.book.past.length }, { action: 'redo', disabled: !ctx.book.future.length },
    plain('center'), plain('collapseAll'), plain('expandAll'), 'search',
    { action: 'outlineView', icon: 'overview' }, 'gantt', 'zen', 'play', plain('stats'), plain('shortcuts'),
  ]);
}

export function drawStatus(ctx) {
  const { t, state } = ctx;
  const status = el('status');
  status.textContent = state.conflict ? '' : t(state.status);
  const errors = ['invalid', 'storage', 'limit', 'attachmentLimit', 'saveError', 'tooLarge'];
  status.className = errors.includes(state.status) ? 'danger' : '';
  status.title = status.textContent;
  if (status.className && state.status !== ctx.errorShown) ctx.showError(state.status);
  ctx.errorShown = state.status;
  document.querySelector('.conflict').hidden = !state.conflict;
  document.querySelector('.conflict span').textContent = t(state.deletedConflict ? 'deleteConflict' : 'conflict');
  el('keep').textContent = t('keep');
  el('accept').textContent = t(state.deletedConflict ? 'acceptDeletion' : 'accept');
  el('map-name').textContent = state.fileName || '';
  el('map-name').title = state.fileName || '';
  if (el('sync')) {
    el('sync').hidden = !ctx.cloud;
    el('sync').disabled = state.status === 'syncing' || state.conflict;
  }
}

export function drawNavigation(ctx) {
  const button = el('back');
  const sidebar = ctx.fileSidebar;
  if (!sidebar) {
    button.removeAttribute('aria-expanded');
    label(button, ctx.t(ctx.state.library ? 'backToFiles' : 'back')).replaceChildren(icon('back'));
    return;
  }
  button.setAttribute('aria-expanded', String(sidebar.expanded));
  label(button, sidebar.label).replaceChildren(icon(sidebar.expanded ? 'collapseFiles' : 'expandFiles'));
}

export function drawToolbar(ctx) {
  const { t } = ctx;
  drawNavigation(ctx);
  function fill(host, list) {
    el(host).replaceChildren(...list.map(item => {
      const { action, ...options } = typeof item === 'string' ? { action: item } : item;
      const btn = button(ctx, action, options);
      btn.id = action;
      if (shortcuts[action]) btn.title += '  ' + shortcuts[action];
      return btn;
    }));
  }
  fill('history', ['undo', 'redo']);
  fill('insert-tools', ['relation', 'summary', 'boundary', 'zone', 'labels', 'task',
    { action: 'insert', icon: 'plus' }]);
  const open = ctx.fileExchange ? [{ action: 'importMap' }] : [];
  fill('header-end', ['sync', ...open, 'export', 'marker', 'inspector']);
  if (el('importMap')) el('importMap').title = t('importMapHint');
  fill('dock', [{ action: 'add', text: true, className: 'primary' }, { action: 'addSibling', text: true },
    'edit', 'attach', 'multi', 'remove', 'more']);
  fill('views', [{ action: 'stats', text: true, icon: false }, { action: 'zoomOut', icon: 'minus' },
    { action: 'zoom', text: true, icon: false }, { action: 'zoomIn', icon: 'plus' }, 'fit',
    'gantt', { action: 'outlineView', icon: 'overview' }, 'zen', 'play']);
  drawStatus(ctx);
  refreshTools(ctx);
}

export function updateZoom(ctx) {
  if (el('zoom')) el('zoom').querySelector('span').textContent = Math.round(ctx.map.scaleVal * 100) + '%';
}

export function refreshTools(ctx) {
  const { map, book, t } = ctx;
  if (!el('undo') || !map?.nodeData) return;
  el('sheet-name').textContent = sheetName(book.sheet, t);
  document.querySelector('h1').title = t('sheets');
  const other = !!(map.currentArrow || map.currentSummary);
  const branch = map.currentNodes.some(item => item.nodeObj.parent);
  el('add').disabled = !!map.currentArrow;
  for (const name of ['attach', 'relation', 'zone', 'labels', 'task', 'marker', 'insert']) el(name).disabled = other;
  el('remove').disabled = !branch && !other;
  el('addSibling').disabled = !branch || other;
  el('summary').disabled = !branch;
  el('boundary').disabled = !branch;
  el('undo').disabled = !book.past.length;
  el('redo').disabled = !book.future.length;
  el('multi').setAttribute('aria-pressed', String(map.mobileMultiSelect));
  el('inspector').setAttribute('aria-expanded', String(!el('inspector-panel').hidden));
  el('inspector').setAttribute('aria-controls', 'inspector-panel');
  el('stats').querySelector('span').textContent = t('count', {
    selected: map.currentNodes.length, total: nodes(book.sheet.root).length,
  });
  updateZoom(ctx);
  drawSheets(ctx);
  showTemplates(ctx);
}

function rightClick(ctx, e) {
  const topic = e.target.closest('.me-tpc');
  const group = e.target.closest('[data-group]');
  if (group) return ctx.object('group', group.dataset.group);
  const link = e.target.closest('g[data-linkid],.svg-label,.summary g');
  if (link) {
    if (link.summaryObj) return ctx.object('group', link.summaryObj.id);
    const key = link.dataset.linkid || link.dataset.svgId?.slice(2);
    return ctx.object(link.dataset.type === 'summary' ? 'group' : 'arrow', key);
  }
  if (!topic) {
    const free = { action: 'float', icon: 'plus', click: () => ctx.run('float', e) };
    menu(ctx, e, [!ctx.focus && free, 'paste', plain('collapseAll'), plain('expandAll'), 'fit', 'search',
      { action: 'canvas', icon: 'inspector' }, 'zen', 'play', 'export', plain('shortcuts')]);
    return;
  }
  if (!ctx.map.currentNodes.includes(topic)) ctx.map.selectNode(topic);
  moreMenu(ctx, e);
}

function clipboard(ctx, event) {
  if (!ctx.ready || ctx.busy() || !event.clipboardData) return;
  if (event.type === 'paste') {
    if (ctx.pasteFile(event.clipboardData, ctx.topic())) return event.preventDefault();
    if (ctx.map.currentArrow || ctx.map.currentSummary) return;
    const text = event.clipboardData.getData('text/plain');
    if (ctx.clipboard && text === ctx.clipText) ctx.run('paste');
    else if (text) pasteText(ctx, text);
    else return;
  } else {
    if (!ctx.map.currentNodes.length) return;
    event.clipboardData.setData('text/plain', copyTopics(ctx));
    if (event.type === 'cut') ctx.run('remove');
  }
  event.preventDefault();
}

export function confirmLeave(ctx) {
  ctx.leaving = false;
  message(ctx);
  modal(ctx, { key: 'saveFirst', description: ctx.t('saveError'), danger: true, confirm: 'leave',
    submit: () => ctx.post({ type: 'back', discard: true }) });
}

export async function backToFiles(ctx) {
  el('input-box')?.blur();
  if (ctx.state.status === 'saveError') return confirmLeave(ctx);
  if (!ctx.state.library) return ctx.post({ type: 'back' });
  if (ctx.leaving) return;
  ctx.leaving = true;
  // A cover is optional. Returning must still work if this WebView cannot rasterize SVG.
  const timeout = new Promise(resolve => setTimeout(resolve, 350));
  const cover = await Promise.race([diagramCover(ctx).catch(() => undefined), timeout]);
  ctx.post({ type: 'back', cover });
}

export function bindToolbar(ctx) {
  ctx.shortcuts = shortcuts;
  ctx.refreshTools = () => refreshTools(ctx);
  for (const type of ['keep', 'accept']) el(type).onclick = () => ctx.post({ type });
  el('back').onmousedown = event => { if (ctx.fileSidebar) event.preventDefault(); };
  el('back').onclick = () => ctx.fileSidebar ? ctx.post({ type: 'toggleFileSidebar' }) : backToFiles(ctx);
  document.querySelector('h1').onclick = e => showSheets(ctx, e.currentTarget);
  contextMenu(el('canvas'), e => rightClick(ctx, e));
  for (const name of ['copy', 'cut', 'paste']) document.addEventListener(name, e => clipboard(ctx, e));
  return { sync: () => ctx.post({ type: 'sync' }), zoom: anchor => viewMenu(ctx, anchor),
    insert: anchor => insertMenu(ctx, anchor),
    more: anchor => moreMenu(ctx, anchor), shortcuts: () => shortcutHelp(ctx),
    sort: anchor => menu(ctx, anchor, ['sortName', 'sortDate', 'sortPriority', 'sortDefault'].map(plain)) };
}
