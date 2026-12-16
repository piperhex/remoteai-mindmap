import { button, contextMenu, el, element, label, menu, message, modal, promptText } from './ui';
import { copy, duplicate, emptySheet, id, nameFor, newSheet, outlineTree, sheetName } from './workbook';

export function insertSheet(ctx, sheet, after = ctx.book.active) {
  ctx.change(draft => {
    const index = draft.sheets.findIndex(item => item.root.id === after);
    if (index < 0) return false;
    sheet.name = nameFor(draft.sheets, sheetName(sheet, ctx.t), ctx.t);
    draft.sheets.splice(index + 1, 0, sheet);
    draft.active = sheet.root.id;
  }, { fit: true, panel: 'style' });
}

function importOutline(ctx, key) {
  promptText(ctx, 'importOutline', '', {
    multi: true, description: ctx.t('outlineHint'), limit: 200000, confirm: 'import',
    submit: text => {
      const roots = outlineTree(text, ctx.state.nodeLimit);
      if (!roots?.length) return ctx.t('invalid');
      const root = roots.length === 1 ? roots[0] : { id: id(), topic: ctx.t('root'), children: roots };
      const sheet = emptySheet(root, 'right');
      sheet.name = root.topic.slice(0, 120);
      insertSheet(ctx, sheet, key);
    },
  });
}

function newMenu(ctx, anchor, key = ctx.book.active) {
  menu(ctx, anchor, [
    ...['right', 'both', 'down', 'untitled'].map(layout => ({
      action: layout === 'right' ? 'logic' : layout,
      icon: layout === 'right' ? 'logic' : layout === 'down' ? 'org' : layout === 'both' ? 'both' : 'plus',
      click: () => insertSheet(ctx, newSheet(layout, ctx.t), key),
    })),
    '-', { action: 'importOutline', icon: 'overview', click: () => importOutline(ctx, key) },
    { action: 'importXmind', icon: 'both', caption: ctx.fileExchange ? ctx.t('importMapSheets') : undefined },
    '-',
    ctx.fileExchange && !el('importMap')?.getClientRects().length && 'importMap',
    'export',
  ]);
}

function rename(ctx, key) {
  const item = ctx.book.sheets.find(sheet => sheet.root.id === key);
  promptText(ctx, 'sheetName', sheetName(item, ctx.t), {
    submit: name => ctx.change(({ sheets }) => {
      const index = sheets.findIndex(sheet => sheet.root.id === key);
      if (index < 0) return false;
      sheets[index] = { ...sheets[index], name };
    }, { draw: false }),
  });
}

function reorder(ctx, key, destination) {
  ctx.change(({ sheets }) => {
    const from = sheets.findIndex(item => item.root.id === key);
    if (from < 0 || from === destination || destination < 0 || destination >= sheets.length) return false;
    sheets.splice(destination, 0, sheets.splice(from, 1)[0]);
  }, { draw: false });
}

function remove(ctx, key) {
  const item = ctx.book.sheets.find(sheet => sheet.root.id === key);
  modal(ctx, { key: 'deleteSheet', danger: true, description: ctx.t('confirmSheet'), confirm: 'delete',
    content: element('strong', '', sheetName(item, ctx.t)), submit: () => ctx.change(draft => {
      const i = draft.sheets.findIndex(sheet => sheet.root.id === key);
      if (i < 0 || draft.sheets.length < 2) return false;
      draft.sheets.splice(i, 1);
      if (draft.active === key) draft.active = draft.sheets[Math.min(i, draft.sheets.length - 1)].root.id;
    }, { fit: key === ctx.book.active }),
  });
}

function copySheet(ctx, sheet) {
  ctx.sheetClipboard = copy(sheet);
  message(ctx, 'sheetCopied');
}

function pasteSheet(ctx, key) {
  if (!ctx.sheetClipboard) return;
  insertSheet(ctx, duplicate(ctx.sheetClipboard), key);
  message(ctx);
}

function sheetMenu(ctx, anchor, key = ctx.book.active) {
  const { sheets } = ctx.book;
  const index = sheets.findIndex(item => item.root.id === key);
  if (index < 0) return;
  menu(ctx, anchor, [
    { action: 'rename', icon: 'edit', click: () => rename(ctx, key) },
    { action: 'copySheet', icon: 'copy', click: () => copySheet(ctx, sheets[index]) },
    { action: 'pasteSheet', icon: 'paste', disabled: !ctx.sheetClipboard, click: () => pasteSheet(ctx, key) },
    { action: 'duplicate', click: () => insertSheet(ctx, duplicate(sheets[index]), key) },
    { action: 'newSheet', icon: 'plus', click: () => newMenu(ctx, anchor, key) },
    { action: 'saveSheetAs', icon: 'export', click: () => ctx.exportSheet(sheets[index]) },
    '-', { action: 'moveLeft', disabled: !index, click: () => reorder(ctx, key, index - 1) },
    { action: 'moveRight', disabled: index === sheets.length - 1, click: () => reorder(ctx, key, index + 1) },
    '-', { action: 'deleteSheet', icon: 'remove', disabled: sheets.length === 1,
      danger: true, click: () => remove(ctx, key) },
  ]);
}

export function showSheets(ctx, anchor) {
  menu(ctx, anchor, ctx.book.sheets.map(sheet => ({
    action: 'sheet', caption: sheetName(sheet, ctx.t), icon: ctx.book.active === sheet.root.id ? 'check' : 'overview',
    click: () => ctx.activate(sheet.root.id),
  })));
}

function selectTab(host, book) {
  for (const tab of host.children) {
    const active = tab.dataset.key === book.active;
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
  }
  requestAnimationFrame(() => host.children[book.index]?.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
}

function sheetKey(ctx, key, index, event) {
  const { sheets } = ctx.book;
  const name = event.key.toLowerCase();
  if ((event.ctrlKey || event.metaKey) && ['c', 'v', 'x'].includes(name)) {
    event.preventDefault();
    if (name === 'c') copySheet(ctx, sheets[index]);
    if (name === 'v') pasteSheet(ctx, key);
    return;
  }
  if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
    event.preventDefault();
    return sheetMenu(ctx, event.currentTarget, key);
  }
  if (name === 'delete' || name === 'backspace') {
    event.preventDefault();
    if (sheets.length > 1) remove(ctx, key);
    return;
  }
  if (event.key === 'F2') { event.preventDefault(); return rename(ctx, key); }
  if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
  event.preventDefault();
  const step = event.key === 'ArrowRight' ? 1 : -1;
  ctx.activate(sheets[(index + step + sheets.length) % sheets.length].root.id);
  el('sheets').querySelector('[aria-selected=true]').focus();
}

export function drawSheets(ctx) {
  const host = el('sheets');
  const { book, t } = ctx;
  const stamp = JSON.stringify([t('newSheet'),
    book.sheets.map(sheet => [sheet.root.id, sheetName(sheet, t)])]);
  if (stamp === ctx.lastTabs && ctx.tabBook === book) {
    if (host.children[book.index]?.getAttribute('aria-selected') !== 'true') selectTab(host, book);
    return;
  }
  ctx.lastTabs = stamp;
  ctx.tabBook = book;
  const tabs = book.sheets.map((sheet, i) => {
    const key = sheet.root.id;
    const tab = button(ctx, 'sheet', { text: true, icon: false, caption: sheetName(sheet, t),
      click: event => {
        if (book.active === key && innerWidth <= 480) showSheets(ctx, event.currentTarget);
        else {
          ctx.activate(key);
          if (event.detail) ctx.map.container.focus({ preventScroll: true });
        }
      } });
    tab.dataset.key = key;
    tab.setAttribute('role', 'tab');
    tab.draggable = true;
    tab.ondblclick = () => rename(ctx, key);
    tab.ondragstart = e => e.dataTransfer.setData('application/x-remoteai-sheet', key);
    tab.ondragover = e => e.preventDefault();
    tab.ondrop = e => {
      e.preventDefault();
      reorder(ctx, e.dataTransfer.getData('application/x-remoteai-sheet'), i);
    };
    tab.onkeydown = e => sheetKey(ctx, key, i, e);
    return tab;
  });
  label(host, t('sheets'));
  host.replaceChildren(...tabs);
  el('sheet-actions').replaceChildren(
    button(ctx, 'sheetMenu', { icon: 'down', click: e => sheetMenu(ctx, e.currentTarget) }),
    button(ctx, 'newSheet', { icon: 'plus', click: e => newMenu(ctx, e.currentTarget) }),
    button(ctx, 'sheets', { icon: 'overview', click: e => showSheets(ctx, e.currentTarget) }),
  );
  selectTab(host, book);
}

export function showTemplates(ctx) {
  const { book } = ctx;
  const { root, name, layout, canvas, marks } = book.sheet;
  const host = el('templates');
  host.hidden = book.sheets.length !== 1 || layout !== 'both' || !!name || !!marks.length ||
    root.topic !== ctx.t('root') || !!root.children?.length || !!root.files?.length || !!Object.keys(canvas).length;
  if (host.hidden || host.title === ctx.t('newFrom')) return;
  host.title = ctx.t('newFrom');
  const actions = [['right', 'logic'], ['both', 'both'], ['down', 'org']].map(([layout, icon]) => {
    const caption = ctx.t(layout === 'right' ? 'logic' : layout);
    const choice = button(ctx, 'newFrom', { caption, icon, text: true, click: () => {
      ctx.change(({ sheet }) => {
        sheet.layout = layout;
        sheet.root.children = newSheet(layout, ctx.t).root.children;
      }, { fit: true });
      if (innerWidth > 900) ctx.showPanel('style');
    } });
    choice.dataset.layout = layout;
    return choice;
  });
  host.replaceChildren(...actions);
}

export function bindSheets(ctx) {
  const host = el('sheets');
  contextMenu(host, e => sheetMenu(ctx, e, e.target.closest('[data-key]')?.dataset.key));
  host.onwheel = e => {
    if (host.scrollWidth <= host.clientWidth || !e.deltaY) return;
    e.preventDefault();
    host.scrollLeft += e.deltaY;
  };
}
