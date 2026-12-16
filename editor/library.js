import { bindShell, button, closeMenu, contextMenu, el, element, label, menu, message, modal, promptText } from './ui';
import { icon } from './icons';
import { drawCover } from './mapCover';
import './library.css';

function nextName(ctx, base) {
  let name = base;
  for (let n = 2; ctx.files.some(file => file.name === name); n++) {
    name = ctx.t('sheetNumber', { name: base.slice(0, 120), n });
  }
  return name;
}

function nameDialog(ctx, type, file) {
  const editing = type === 'renameFile';
  const initial = editing ? file.name : nextName(ctx, file?.name || ctx.t('defaultFile'));
  const title = editing ? 'rename' : file ? 'duplicate' : 'newFrom';
  promptText(ctx, 'fileName', initial, { title: ctx.t(title), confirm: editing ? 'save' : 'createFile',
    submit: name => {
      if (ctx.files.some(other => other.name === name && (!editing || other.id !== file.id))) {
        return ctx.t('nameTaken');
      }
      ctx.post({ type, id: file?.id, name });
    },
  });
}

function confirmDelete(ctx, file) {
  modal(ctx, { key: 'deleteFile', description: ctx.t('confirmDeleteFile'), danger: true, confirm: 'delete',
    content: element('strong', '', file.name), submit: () => ctx.post({ type: 'deleteFile', id: file.id }) });
}

function options(ctx, anchor, file) {
  if (file.loading) return;
  ctx.focusId = file.id;
  const conflict = file.issue === 'fileConflict';
  menu(ctx, anchor, [
    { action: 'rename', icon: 'edit', disabled: conflict, click: () => nameDialog(ctx, 'renameFile', file) },
    { action: 'duplicate', click: () => nameDialog(ctx, 'duplicateFile', file) },
    ctx.fileExchange && { action: 'saveRmind', icon: 'export',
      click: () => ctx.post({ type: 'exportRmind', id: file.id }) }, '-',
    { action: 'deleteFile', danger: true, icon: 'remove', disabled: conflict, click: () => confirmDelete(ctx, file) },
  ]);
}

function newCard(ctx) {
  const host = element('div', 'map-card');
  const create = button(ctx, 'newFrom', { icon: false, className: 'map-open', click: () => {
    ctx.focusId = null;
    nameDialog(ctx, 'newFile');
  } });
  create.id = 'new-file';
  const cover = element('span', 'map-cover blank');
  cover.append(icon('plus'));
  create.append(cover, element('span', 'map-label', ctx.t('newFrom')));
  host.append(create);
  return host;
}

function fileCard(ctx, file) {
  const host = element('div', 'map-card');
  host.dataset.file = file.id;
  const open = button(ctx, 'openFile', { icon: false, caption: file.name, className: 'map-open',
    click: () => ctx.post({ type: 'openFile', id: file.id }) });
  const cover = element('span', 'map-cover');
  cover.setAttribute('aria-hidden', 'true');
  const title = element('span', 'map-label', file.name);
  title.dir = 'auto';
  open.append(cover, title);
  const more = button(ctx, 'fileMenu', { icon: 'more', caption: ctx.t('fileMenu', { name: file.name }),
    className: 'map-options', click: event => options(ctx, event.currentTarget, file) });
  more.setAttribute('aria-haspopup', 'menu');
  more.hidden = !!file.loading;
  const controls = element('div', 'map-actions');
  controls.append(open, more);
  host.append(controls);
  if (file.issue) {
    const status = element('small', 'map-issue', ctx.t(file.issue));
    if (file.issue !== 'pending') status.classList.add('danger');
    host.append(status);
  }
  open.onkeydown = event => {
    if (file.loading) return;
    if (event.key === 'F2' && file.issue !== 'fileConflict') {
      event.preventDefault();
      ctx.focusId = file.id;
      return nameDialog(ctx, 'renameFile', file);
    }
    if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return;
    event.preventDefault();
    options(ctx, more, file);
  };
  return host;
}

export class Library {
  files = [];
  requests = new Map();
  counter = 0;
  t = (key, params = {}) => (this.labels?.[key] || '').replace(/\{(\w+)\}/g, (full, name) => params[name] ?? full);
  restoreFocus = () => {
    const file = this.requests.get(this.focusId);
    (file?.host.querySelector('.map-open') || el('new-file')).focus({ preventScroll: true });
  };

  constructor(post) {
    this.post = post;
    bindShell(this);
    document.body.classList.add('library');
    const grid = this.grid = element('main', 'scroll');
    grid.id = 'files';
    grid.setAttribute('aria-labelledby', 'library-title');
    document.body.append(el('hint'));
    document.querySelector('.editor').replaceWith(grid);
    document.querySelector('h1').id = 'library-title';
    el('history').remove();
    el('insert-tools').remove();
    el('back').onclick = () => this.post({ type: 'back' });
    contextMenu(grid, event => {
      const card = event.target.closest('[data-file]');
      const file = this.requests.get(card?.dataset.file)?.file;
      if (file) options(this, event, file);
    });
    grid.addEventListener('scroll', closeMenu);
    this.observer = new IntersectionObserver(items => {
      for (const entry of items) {
        if (!entry.isIntersecting || !entry.target.isConnected) continue;
        this.observer.unobserve(entry.target);
        this.load(entry.target.dataset.file);
      }
    }, { root: grid, rootMargin: '200px' });
  }

  card(file) {
    const previous = this.requests.get(file.id);
    const stamp = JSON.stringify([file, this.dark, this.t('library')]);
    if (previous?.stamp === stamp) return previous.host;
    const host = fileCard(this, file);
    if (previous) {
      this.observer.unobserve(previous.host);
      previous.host.replaceWith(host);
    }
    this.requests.set(file.id, { host, file, stamp, token: ++this.counter });
    // Do not flash a blank card while an already visible preview changes from an outline to the saved sheet.
    if (previous?.loaded) this.load(file.id);
    else this.observer.observe(host);
    return host;
  }

  load(id) {
    const item = this.requests.get(id);
    if (!item) return;
    item.loaded = true;
    drawCover(item.host.querySelector('.map-cover'), item.file.preview, this.dark);
    this.post({ type: 'cover', id, token: item.token });
  }

  image(data) {
    const item = this.requests.get(data.id);
    if (!item || item.token !== data.token) return;
    const image = new Image();
    image.alt = '';
    image.onload = () => item.host.querySelector('.map-cover').replaceChildren(image);
    image.src = data.url;
  }

  render(data) {
    if (data?.type === 'hint') return message(this, data.key);
    if (data?.type === 'cover') return this.image(data);
    if (data?.type !== 'library') return;
    this.labels = data.labels;
    this.dark = data.dark;
    document.documentElement.classList.toggle('dark', !!data.dark);
    document.documentElement.style.fontSize = data.size + 'px';
    el('library-title').textContent = this.t('library');
    label(el('back'), this.t('back')).replaceChildren(icon('back'));
    const status = el('status');
    status.textContent = data.status === 'syncing' ? '' : this.t(data.status);
    status.classList.toggle('danger', !!status.textContent);
    if (this.fileExchange) this.importButton();
    if (data.cloud) this.refreshButton(data.status === 'syncing');
    this.update(data);
  }

  importButton() {
    const current = el('import-map');
    if (current?.title === this.t('importMapHint')) return;
    const open = button(this, 'importMap', { text: true, click: () => this.post({ type: 'importMap' }) });
    open.id = 'import-map';
    open.title = this.t('importMapHint');
    if (current) current.replaceWith(open);
    else el('header-end').prepend(open);
  }

  refreshButton(busy) {
    const refresh = el('refresh-files') || button(this, 'refreshFiles', { icon: 'sync',
      click: () => this.post({ type: 'sync' }) });
    refresh.id = 'refresh-files';
    label(refresh, this.t('refreshFiles'));
    refresh.disabled = busy;
    if (!refresh.isConnected) el('header-end').append(refresh);
    this.grid.setAttribute('aria-busy', String(busy));
  }

  update(data) {
    const next = JSON.stringify([data.files, data.dark, data.labels.library]);
    if (this.stamp === next) return;
    this.stamp = next;
    const focus = document.activeElement.closest('[data-file]')?.dataset.file;
    this.files = data.files.map(file => ({ ...file, name: file.name || this.t('title') }));
    // Keep scroll, keyboard focus and loaded covers stable as other cards finish syncing.
    const ids = new Set(this.files.map(file => file.id));
    for (const [id, item] of this.requests) {
      if (ids.has(id)) continue;
      this.observer.unobserve(item.host);
      item.host.remove();
      this.requests.delete(id);
    }
    const create = el('new-file');
    if (!create) this.grid.append(newCard(this));
    else if (create.title !== this.t('newFrom')) create.parentElement.replaceWith(newCard(this));
    for (const [index, file] of this.files.entries()) {
      const node = this.card(file);
      const current = this.grid.children[index + 1];
      if (node !== current) this.grid.insertBefore(node, current || null);
    }
    if (focus && document.activeElement === document.body) {
      this.focusId = focus;
      this.restoreFocus();
    }
    if (!this.restored && this.requests.has(data.lastFile)) {
      this.requests.get(data.lastFile).host.scrollIntoView({ block: 'nearest' });
      this.restored = true;
    }
  }
}
