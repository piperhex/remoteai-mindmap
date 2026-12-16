import { previewMime } from '../vendor/shared/mind-map/thumbnail';
import { button, el, element, modal } from './ui';
import { indexSheet } from './workbook';
import { createThumbnails } from './thumbnails';

function removeFile(ctx, key, file) {
  modal(ctx, { key: 'removeFile', description: ctx.t('confirmFile'), danger: true, confirm: 'removeFile',
    content: element('strong', '', file.name), submit: () => ctx.change(({ sheet }) => {
      const node = indexSheet(sheet.root).topics.get(key);
      node.files = node.files.filter(item => item.name !== file.name || item.hash !== file.hash);
    }) });
}

function openImage(ctx, id, file) {
  ctx.hideTopicToolbar();
  ctx.post({ type: ctx.state.imagePreview ? 'viewImage' : 'open', id, hash: file.hash, name: file.name });
}

export function imageCommands(ctx, node) {
  const photos = node.files?.filter(previewMime);
  if (!photos?.length) return [];
  function action(name, icon, select) {
    const item = { action: name, icon };
    if (photos.length === 1) return { ...item, click: () => select(photos[0]) };
    return { ...item, children: photos.map(file => ({ ...item, caption: file.name, click: () => select(file) })) };
  }
  return [
    action(ctx.labels.viewImage ? 'viewImage' : 'photo', 'photo', file => openImage(ctx, node.id, file)),
    action(ctx.labels.removeImage ? 'removeImage' : 'removeFile', 'remove', file => removeFile(ctx, node.id, file)),
  ];
}

export function showFiles(ctx) {
  if (!ctx.map.nodeData) return;
  const { state, t, thumbnails } = ctx;
  const node = ctx.topic().nodeObj;
  const footer = document.querySelector('footer');
  thumbnails.reset(state);
  footer.replaceChildren();
  for (const file of node.files || []) {
    if (previewMime(file)) continue;
    const item = element('div', 'file');
    const info = element('span', '', file.name);
    const devices = state.replicas[file.hash] || [];
    const have = state.have.includes(file.hash);
    const holders = devices.length ? t('holders') + ' · ' + devices.join(', ') : '';
    const status = [have ? t('available') : t('missing'), holders];
    info.append(element('small', '', status.filter(Boolean).join(' · ')));
    const open = button(ctx, 'attach', { caption: file.name, icon: false, disabled: !have,
      click: () => ctx.post({ type: 'open', hash: file.hash, id: node.id, name: file.name }) });
    open.append(info);
    item.append(open, button(ctx, 'removeFile', { icon: 'close', click: () => removeFile(ctx, node.id, file) }));
    footer.append(item);
  }
  footer.hidden = !footer.childElementCount;
  thumbnails.bindTopics(ctx.map.nodes);
}

function audioDialog(ctx, attach) {
  const dialog = el('modal');
  const content = element('div', 'file-options');
  const state = element('p');
  state.setAttribute('role', 'status');
  let timer, busy = false;
  const record = button(ctx, 'record', { icon: 'audio', text: true, className: 'primary', click: () => {
    busy = true;
    record.disabled = choose.disabled = true;
    ctx.post({ type: 'record', id: ctx.topic().nodeObj.id });
  } });
  const stop = button(ctx, 'stop', { icon: 'audio', text: true, className: 'destructive',
    click: () => { stop.disabled = true; ctx.post({ type: 'stop' }); } });
  stop.hidden = true;
  const choose = button(ctx, 'audioFile', { icon: 'attach', text: true,
    click: () => { dialog.close(); attach('audio'); } });
  content.append(state, record, stop, choose);
  ctx.voiceState = status => {
    if (!dialog.open || !content.isConnected) return;
    clearInterval(timer);
    busy = status === 'recording';
    if (status === 'audioSaved') return dialog.close();
    record.hidden = record.disabled = choose.disabled = busy;
    stop.hidden = !busy;
    stop.disabled = false;
    state.textContent = ctx.t(status);
    if (!busy) return;
    const start = Date.now();
    timer = setInterval(() => {
      const elapsed = Math.floor((Date.now() - start) / 1000);
      const seconds = String(elapsed % 60).padStart(2, '0');
      state.textContent = ctx.t(status) + ' · ' + Math.floor(elapsed / 60) + ':' + seconds;
    }, 1000);
  };
  modal(ctx, { key: 'audio', content, description: ctx.t('audioHint') });
  dialog.addEventListener('close', () => {
    clearInterval(timer);
    if (busy) ctx.post({ type: 'cancelAudio' });
    ctx.voiceState = null;
  }, { once: true });
}

function receiveDrop(ctx, transfer, target) {
  const file = transfer.files?.[0];
  if (!file || !ctx.ready || ctx.busy()) return false;
  const archive = /\.xmind$/i.test(file.name);
  if (!archive && !previewMime({ name: file.name, mime: file.type })) return false;
  const archiveLimit = 16 * 1024 * 1024;
  if (file.size > (archive ? archiveLimit : ctx.state.fileLimit ?? archiveLimit)) {
    ctx.showError(archive ? 'importFailed' : 'limit');
    return true;
  }
  const topic = target.closest('.me-tpc') || ctx.topic();
  const id = topic.nodeObj.id;
  if (!archive && ctx.topic() !== topic) ctx.map.selectNode(topic);
  const reader = new FileReader();
  reader.onload = () => {
    const data = reader.result.split(',')[1];
    if (archive) ctx.importFile(data);
    else ctx.post({ type: 'pasteImage', id, data });
  };
  reader.onerror = () => ctx.showError('fileError');
  reader.readAsDataURL(file);
  return true;
}

export function attachmentActions(ctx) {
  ctx.thumbnails = createThumbnails(ctx.post);
  ctx.viewImage = image => {
    const file = ctx.thumbnails.cover(image);
    if (file && image.isConnected) openImage(ctx, image.parentElement.nodeObj.id, file);
  };
  ctx.pasteFile = (transfer, target) => receiveDrop(ctx, transfer, target);
  el('canvas').addEventListener('dragover', event => {
    if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
  });
  el('canvas').addEventListener('drop', event => {
    if (ctx.fileExchange) return;
    if (!event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    receiveDrop(ctx, event.dataTransfer, event.target);
  });
  const attach = kind => ctx.post({ type: 'attach', id: ctx.topic().nodeObj.id, kind });
  return { attach: () => attach('file'), photo: () => attach('image'), audio: () => audioDialog(ctx, attach) };
}
