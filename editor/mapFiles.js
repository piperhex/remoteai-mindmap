import { closeMenu, el, element, message, modal } from './ui';
import { icon } from './icons';
import { duplicateSheets, nameFor, sheetName } from './workbook';
import { importXmind } from './xmind';

const archive = /\.(?:rmind|xmind)$/i;
const xmindLimit = 16 * 1024 * 1024;

function highlight(ctx, active) {
  const overlay = el('map-drop');
  overlay.hidden = !active || el('modal').open;
  if (!overlay.hidden) overlay.querySelector('span').textContent = ctx.t('dropMap');
}

function openDrop(ctx, file) {
  highlight(ctx, false);
  if (el('modal').open || !el('stage').hidden) return;
  if (!file || !archive.test(file.name)) return message(ctx, 'mapFileType');
  const limit = /\.xmind$/i.test(file.name) ? xmindLimit : ctx.fileExchange.maxRmindBytes;
  if (file.size > limit) return message(ctx, 'mapFileTooLarge');
  closeMenu();
  // Commit inline title edits before the host checks if it can safely switch files.
  document.activeElement?.blur();
  // Mobile hosts can keep the temporary file outside the WebView and redeem a one-use token.
  if (ctx.fileExchange.nativeDrop && Number.isSafeInteger(file.token)) {
    return ctx.post({ type: 'dropMap', file: file.token });
  }
  if (!window.ReactNativeWebView) return ctx.post({ type: 'dropMap', file });
  const reader = new FileReader();
  reader.onload = () => ctx.post({ type: 'dropMap', name: file.name, data: reader.result.split(',')[1] });
  reader.onerror = () => message(ctx, 'fileError');
  reader.readAsDataURL(file);
}

function bindDrop(ctx) {
  const overlay = element('div');
  overlay.id = 'map-drop';
  overlay.hidden = true;
  overlay.setAttribute('role', 'status');
  const label = element('div');
  label.append(icon('importMap'), element('span'));
  overlay.append(label);
  document.body.append(overlay);
  const over = event => {
    if (!event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    if (ctx.fileExchange.nativeDrop) return;
    event.dataTransfer.dropEffect = 'copy';
    const image = ctx.book && event.dataTransfer.items[0]?.type.startsWith('image/');
    highlight(ctx, !image);
  };
  document.addEventListener('dragenter', over, true);
  document.addEventListener('dragover', over, true);
  document.addEventListener('dragleave', event => {
    if (!event.relatedTarget) highlight(ctx, false);
  }, true);
  document.addEventListener('drop', event => {
    if (!event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    highlight(ctx, false);
    const { files } = event.dataTransfer;
    if (ctx.book && files.length === 1 && !archive.test(files[0].name) &&
      event.target.closest('#canvas') && ctx.pasteFile(event.dataTransfer, event.target)) {
      event.stopPropagation();
      return;
    }
    event.stopPropagation();
    if (!ctx.fileExchange.nativeDrop) openDrop(ctx, files.length === 1 && files[0]);
  }, true);
}

function readXmind(ctx, { token, data, nodeLimit }) {
  try {
    const bytes = Uint8Array.from(atob(data), char => char.charCodeAt(0));
    ctx.post({ type: 'mapFileReply', token, ...importXmind(bytes, ctx.t, nodeLimit) });
  } catch { ctx.post({ type: 'mapFileReply', token }); }
}

function previewSheets(ctx, { token, sheets }) {
  const content = element('ol', 'import-list');
  for (const sheet of sheets) content.append(element('li', '', sheetName(sheet, ctx.t)));
  let accept = false;
  modal(ctx, { title: ctx.t('importSheets', { count: sheets.length }), description: ctx.t('appendHint'),
    content, confirm: 'import', submit: () => { accept = true; } });
  el('modal').addEventListener('close', () => ctx.post({ type: 'mapFileReply', token, accept }), { once: true });
}

function appendSheets(ctx, data) {
  const { sheets, active } = duplicateSheets(data);
  ctx.change(draft => {
    for (const sheet of sheets) {
      sheet.name = nameFor(draft.sheets, sheetName(sheet, ctx.t), ctx.t);
      draft.sheets.push(sheet);
    }
    draft.active = active;
  }, { fit: true, panel: 'style' });
  ctx.post({ type: 'inventory' });
}

// A host sidebar can take focus before the sandbox sees a blur. Send the edit first so the
// host can verify storage before applying an action to the current file.
function finishEditing(ctx, token) {
  if (!Number.isSafeInteger(token)) return;
  const available = !el('modal').open && el('stage').hidden;
  if (available) {
    closeMenu();
    document.activeElement?.blur();
  }
  ctx.post({ type: 'mapFileReply', token, accept: available && !el('input-box') });
}

export function handleMapFiles(ctx, data) {
  if (data?.fileExchange) {
    if (!ctx.fileExchange) bindDrop(ctx);
    ctx.fileExchange = data.fileExchange;
  }
  if (!ctx.fileExchange) return false;
  switch (data?.type) {
    case 'finishEditing': finishEditing(ctx, data.token); break;
    case 'mapDrag': highlight(ctx, data.dragging); break;
    case 'nativeMapDrop': openDrop(ctx, data.file); break;
    case 'readXmind': readXmind(ctx, data); break;
    case 'previewSheets': previewSheets(ctx, data); break;
    case 'appendSheets': appendSheets(ctx, data); break;
    default: return false;
  }
  return true;
}
