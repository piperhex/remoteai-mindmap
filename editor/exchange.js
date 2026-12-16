import { button, el, element, message, modal } from './ui';
import { legacyImportLimit, nameFor, nodes, outlineText, sheetName, singleSheet } from './workbook';
import { exportXmind, importXmind } from './xmind';
import { diagramPng } from './png';

const chunk = 16384;
function toBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function markdown(sheet) {
  const marks = new Map(sheet.marks.map(entry => [entry.id, entry]));
  const result = [];
  function visit(node, level) {
    const prefix = level ? '  '.repeat(level - 1) + '- ' : '# ';
    const value = node.topic.replace(/\s*\n\s*/g, ' ').replace(/[\\\[\]*_~<>]/g, '\\$&');
    const mark = marks.get(node.id);
    const check = mark?.todo == null ? '' : mark.todo ? '[x] ' : '[ ] ';
    result.push(prefix + check + value);
    const note = mark?.note;
    if (note) result.push(...note.split('\n').map(line => '  '.repeat(level) + '> ' + line.replace(/</g, '&lt;')));
    if (!level) result.push('');
    for (const child of node.children || []) visit(child, level + 1);
  }
  visit(sheet.root, 0);
  return new TextEncoder().encode(result.join('\n') + '\n');
}

async function saveFile(ctx, format, sheet) {
  el('modal').close();
  try {
    const title = sheetName(sheet || ctx.book.sheet, ctx.t);
    let data;
    if (format === 'png') data = await diagramPng(ctx);
    else if (format === 'xmind') data = toBase64(exportXmind(sheet ? singleSheet(sheet) : ctx.book, ctx.t));
    else data = toBase64(markdown(ctx.book.sheet));
    ctx.post({ type: 'download', format, title, data });
  } catch { message(ctx, 'fileError'); }
}

function exportDialog(ctx) {
  const list = element('div', 'file-options');
  const choice = (action, icon, format) => button(ctx, action,
    { icon, text: true, click: () => saveFile(ctx, format) });
  if (ctx.fileExchange) {
    const portable = button(ctx, 'exportRmind', { icon: 'both', text: true, className: 'rmind-option',
      click: () => { el('modal').close(); ctx.post({ type: 'exportRmind' }); } });
    portable.querySelector('span').append(element('small', '', ctx.t('rmindHint')));
    list.append(portable);
  }
  const xmind = choice('exportXmind', 'both', 'xmind');
  xmind.querySelector('span').append(element('small', '', ctx.t('exchangeHint')));
  list.append(xmind);
  if (ctx.book.sheets.length > 1) {
    list.append(button(ctx, 'exportSheet', { icon: 'logic', text: true,
      click: () => ctx.exportSheet(ctx.book.sheet) }));
  }
  list.append(choice('exportMd', 'overview', 'md'), choice('exportPng', 'photo', 'png'));
  const text = element('textarea');
  text.readOnly = true;
  text.setAttribute('aria-label', ctx.t('outlineView'));
  text.value = outlineText(ctx.book.sheet.root);
  text.rows = 6;
  list.append(text, button(ctx, 'copyOutline', { icon: 'copy', text: true, click: () => {
    text.select();
    ctx.post({ type: 'copyOutline', text: text.value });
  } }));
  modal(ctx, { key: 'export', content: list });
}

function importFile(ctx, data) {
  try {
    const bytes = Uint8Array.from(atob(data), char => char.charCodeAt(0));
    const current = ctx.book.sheets.reduce((total, sheet) => total + nodes(sheet.root).length, 0);
    const remaining = (ctx.state.nodeLimit ?? legacyImportLimit) - current;
    const { sheets, active } = importXmind(bytes, ctx.t, remaining);
    const content = element('ol', 'import-list');
    for (const sheet of sheets) content.append(element('li', '', sheetName(sheet, ctx.t)));
    const title = ctx.t('importSheets', { count: sheets.length });
    modal(ctx, { key: 'importXmind', title, description: ctx.t('exchangeHint'), content, confirm: 'import',
      submit: () => ctx.change(draft => {
        for (const sheet of sheets) {
          sheet.name = nameFor(draft.sheets, sheetName(sheet, ctx.t), ctx.t);
          draft.sheets.push(sheet);
        }
        draft.active = active;
      }, { fit: true, panel: 'style' }),
    });
  } catch { message(ctx, 'importFailed'); }
}

export function fileActions(ctx) {
  ctx.importFile = data => importFile(ctx, data);
  ctx.exportSheet = sheet => modal(ctx, { key: 'saveSheetAs', description: ctx.t('sheetExportHint'),
    content: element('strong', '', sheetName(sheet, ctx.t) + '.xmind'), confirm: 'export',
    submit: () => { void saveFile(ctx, 'xmind', sheet); } });
  return { export: () => exportDialog(ctx), importMap: () => ctx.post({ type: 'importMap' }),
    importXmind: () => ctx.post({ type: 'importXmind' }) };
}
