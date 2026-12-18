import MindElixir from '../src/index';
import { copy, emptySheet, indexSheet, readTopic, Workbook } from './workbook';
import { bindShell, button, closeMenu, el, message } from './ui';
import { bindSheets } from './sheets';
import { backToFiles, bindToolbar, confirmLeave, drawNavigation, drawStatus, drawToolbar, updateZoom } from './toolbar';
import { bindInspector, drawPanel } from './inspector';
import { treeActions } from './treeActions';
import { createTopicDrag } from './branchDrag';
import { annotations } from './annotations';
import { appearance, prepareTopic, summaries, themeFor } from './appearance';
import { bindGestures, quickAdd } from './gestures';
import { drawConnections } from './connections';
import { viewActions } from './view';
import { attachmentActions, showFiles } from './attachments';
import { outlineActions } from './outline';
import { fileActions } from './exchange';
import { mediaActions } from './media';
import { addSummaryChild, summaryHandles } from './summaryTopics';
import { keepView, restoreView } from './sheetView';
import { Library } from './library';
import { handleMapFiles } from './mapFiles';
import './editor.css';
import './panels.css';
import './diagram.css';

const direction = { both: MindElixir.SIDE, left: MindElixir.LEFT, right: MindElixir.RIGHT, down: MindElixir.DOWN };
const post = data => window.ReactNativeWebView
  ? window.ReactNativeWebView.postMessage(JSON.stringify(data)) : parent.postMessage(data, '*');

class Editor {
  views = new Map();
  post = post;
  showError = key => message(this, key);
  ready = false;
  t = (key, params = {}) => (this.labels?.[key] || '').replace(/\{(\w+)\}/g, (full, name) => params[name] ?? full);
  busy = () => el('modal').open || !!el('input-box') || !!document.activeElement?.matches('input,textarea,select');
  topic = () => this.map.currentNode || this.map.findEle(this.map.nodeData.id);
  selected = () => this.map.currentNodes.length ? this.map.currentNodes : [this.topic()];
  keys = () => this.selected().map(topic => topic.nodeObj.id);
  currentMark = () => this.book.sheet.marks.find(item => item.id === this.topic().nodeObj.id) || {};

  constructor() {
    bindShell(this);
    bindSheets(this);
    bindGestures(this);
    this.actions = {
      ...bindToolbar(this), ...bindInspector(this), ...treeActions(this), ...annotations(this),
      ...attachmentActions(this), ...viewActions(this), ...outlineActions(this),
      ...fileActions(this), ...mediaActions(this),
    };
  }

  run(action, anchor) {
    if (!this.ready) return;
    closeMenu();
    el('input-box')?.blur();
    if (this.pending) this.cancel();
    const { currentArrow, currentSummary } = this.map;
    if (action === 'add' && currentSummary) return addSummaryChild(this, currentSummary);
    if (currentArrow && action === 'add') return;
    if (['remove', 'edit', 'more'].includes(action) && (currentArrow || currentSummary)) {
      const item = currentArrow?.arrowObj || currentSummary.summaryObj;
      if (action !== 'remove') return this.object(currentArrow ? 'arrow' : 'group', item.id);
      return this.change(({ sheet }) => {
        const list = currentArrow ? 'arrows' : 'groups';
        sheet[list] = sheet[list].filter(entry => entry.id !== item.id);
      });
    }
    this.actions[action]?.(anchor);
    if (!this.busy() && el('menu').hidden && el('stage').hidden) this.map.container.focus({ preventScroll: true });
  }

  change(fn, options = {}) {
    const before = this.book.active;
    if (!this.book.change(fn)) return false;
    const switched = this.book.active !== before;
    if (switched) this.switchPage(before, options.panel);
    this.save();
    if (options.draw !== false) this.draw({ ...options, fit: options.fit || switched });
    else { this.refreshTools(); drawPanel(this); }
    return true;
  }

  save() {
    post({ type: 'edit', book: { sheets: this.book.sheets }, active: this.book.active });
  }

  undo(redo) {
    const before = this.book.active;
    if (!this.book.undo(redo)) return;
    if (before !== this.book.active) this.switchPage(before);
    this.save();
    this.draw({ fit: true });
  }

  switchPage(previous, panel) {
    keepView(this, previous);
    this.pending = this.focus = null;
    this.search = '';
    this.filter = 'allTopics';
    this.map.enableMobileMultiSelect(false);
    message(this);
    if (panel && innerWidth > 900) this.panel = panel;
  }

  activate(key) {
    if (this.book.active === key || !this.book.sheets.some(sheet => sheet.root.id === key)) return;
    el('input-box')?.blur();
    this.switchPage(this.book.active);
    this.book.active = key;
    restoreView(this);
    post({ type: 'activate', id: key });
  }

  // The live Mind Elixir tree contains parent pointers, thumbnails and generated DOM styles.
  // Save only plain topics, selected annotation data and the edited subtree when drilled down.
  operation(op) {
    if (op.name === 'beginEdit') return;
    const { map, focus } = this;
    this.change(({ sheet }) => {
      const root = readTopic(map.nodeData);
      if (focus) {
        const topic = indexSheet(sheet.root).topics.get(focus);
        topic.topic = root.topic;
        topic.children = root.children;
      } else sheet.root = root;
      if (op.name.startsWith('moveNodes')) {
        const moved = new Set(op.target.map(node => node.id));
        for (const item of sheet.marks) {
          if (moved.has(item.id)) for (const key of ['x','y','offsetX','offsetY']) delete item[key];
        }
      }
      if (op.name === 'finishEditSummary') {
        const group = sheet.groups.find(group => group.id === op.target.id);
        if (group) group.label = op.target.label;
      }
      if (op.name === 'finishEditArrowLabel' || op.name === 'reshapeArrow') {
        const arrow = sheet.arrows.find(arrow => arrow.id === op.target.id);
        if (!arrow) return;
        if (op.name === 'finishEditArrowLabel') arrow.label = op.target.label;
        else Object.assign(arrow, copy(op.target));
      }
    }, { draw: op.name.startsWith('moveNodes') || op.name === 'finishEditSummary' });
    this.updateSelection();
  }

  data() {
    const { sheet } = this.book;
    const root = this.focus && indexSheet(sheet.root).topics.get(this.focus) || sheet.root;
    if (root === sheet.root) this.focus = null;
    const layout = this.focus && sheet.layout === 'both' ? 'right' : sheet.layout;
    this.look = appearance(sheet, this.dark);
    const workspace = document.querySelector('.workspace');
    workspace.dataset.layout = layout;
    workspace.classList.toggle('grid', this.look.dots);
    workspace.classList.toggle('logic', this.look.logic);
    workspace.style.setProperty('--map-background', this.look.background);
    workspace.style.setProperty('--map-ink', this.look.ink);
    workspace.style.setProperty('--map-font', this.look.font);
    el('watermark').textContent = sheet.canvas.watermark || '';
    el('watermark').hidden = !sheet.canvas.watermark;
    el('unfocus')?.remove();
    if (this.focus) {
      const back = button(this, 'unfocus', { icon: 'back', text: true });
      back.id = 'unfocus';
      workspace.append(back);
    }
    const nodeData = prepareTopic(root, sheet);
    if (sheet.canvas.balance && layout === 'both') {
      // Balance new branches while preserving the side chosen by a manual drag.
      nodeData.children?.forEach((child, index) => { child.direction ??= index % 2; });
    }
    return { nodeData, direction: direction[layout], arrows: copy(sheet.arrows), summaries: summaries(sheet, root) };
  }

  draw({ select, fit, edit, object } = {}) {
    const { map } = this;
    this.hideTopicToolbar();
    const keys = select || this.keys();
    const data = this.data();
    map.direction = data.direction;
    map.changeTheme(themeFor(this.look, this.dark), false);
    this.drawing = true;
    map.refresh(data);
    this.drawing = false;
    this.restore(keys);
    if (object) {
      const target = document.getElementById(object);
      if (target?.summaryObj) { map.clearSelection(); map.selectSummary(target); }
      if (target?.arrowObj) { map.clearSelection(); map.selectArrow(target); }
    }
    if (fit || (innerWidth <= 720 && !edit && this.fitted)) this.fit();
    this.updateSelection();
    if (edit) {
      map.scrollIntoView(this.topic());
      map.beginEdit(this.topic());
    }
  }

  restore(keys) {
    const visible = new Map([...this.map.nodes.querySelectorAll('.me-tpc')].map(topic => [topic.nodeObj.id, topic]));
    const items = keys.map(key => visible.get(key)).filter(Boolean);
    this.map.selectNodes(items.length ? items : [visible.get(this.map.nodeData.id)]);
  }

  updateSelection() {
    if (!this.ready || this.drawing) return;
    quickAdd(this);
    summaryHandles(this);
    showFiles(this);
    this.refreshTools();
    drawPanel(this);
  }

  selectionChanged() {
    if (this.queued || this.drawing) return;
    this.queued = true;
    queueMicrotask(() => {
      this.queued = false;
      this.updateSelection();
    });
  }

  initialize() {
    const data = this.data();
    const map = this.map = new MindElixir({ el: el('canvas'), contextMenu: false, toolBar: false,
      keypress: false, allowUndo: false, alignment: 'nodes', scaleMin: .05, scaleMax: 4,
      newTopicName: this.t('topic'), theme: themeFor(this.look, this.dark) });
    map.linkDiv = () => drawConnections(this);
    map.createTopicDrag = (start, topics) => createTopicDrag(this, start, topics);
    map.bus.addListener('scale', () => updateZoom(this));
    for (const event of ['move', 'scale']) {
      map.bus.addListener(event, () => { this.fitted = false; this.hideTopicToolbar(); });
    }
    map.bus.addListener('operation', op => this.operation(op));
    map.bus.addListener('previewImage', image => this.viewImage(image));
    for (const name of ['selectNodes', 'selectNewNode', 'unselectNodes', 'selectArrow', 'selectSummary',
      'unselectArrow', 'unselectSummary']) {
      map.bus.addListener(name, () => this.selectionChanged());
    }
    map.init(data).then(() => {
      this.ready = true;
      this.restore([this.book.active]);
      drawToolbar(this);
      this.updateSelection();
      this.fit();
      this.observeViewport();
    });
  }

  observeViewport() {
    const canvas = el('canvas');
    let width = canvas.clientWidth;
    const resize = new ResizeObserver(() => {
      if (!canvas.clientWidth) return;
      const offset = (canvas.clientWidth - width) / 2;
      width = canvas.clientWidth;
      // Keep the same point in the center when a sidebar resizes a manually positioned or active edit.
      if (this.fileSidebar && (!this.fitted || this.busy())) {
        const fitted = this.fitted;
        this.map.move(offset, 0);
        this.fitted = fitted;
      } else if (!this.busy()) this.fit();
    });
    resize.observe(canvas);
  }

  render(data) {
    if (data?.type === 'fileSidebar') {
      this.fileSidebar = data.sidebar;
      if (this.ready) drawNavigation(this);
      return;
    }
    if (data?.type === 'closeFile' && this.ready && this.fileSidebar) {
      if (el('modal').open || !el('stage').hidden) return;
      closeMenu();
      return backToFiles(this);
    }
    if (data?.type === 'confirmLeave') return confirmLeave(this);
    if (data?.type === 'audio') return this.voiceState?.(data.state);
    if (data?.type === 'xmind') return this.importFile(data.data);
    if (data?.type === 'hint') {
      if (el('modal').open && data.key === 'copyFailed') {
        el('modal').querySelector('[role=alert]').textContent = this.t(data.key);
        return;
      }
      if (data.key === 'copied') el('modal').close();
      return message(this, data.key);
    }
    if (data?.type === 'preview') {
      this.thumbnails.receive(data);
      if (!data.url) showFiles(this);
      return;
    }
    if (data?.type !== 'render') return;
    const newDocument = data.book || (data.tree && { sheets: [emptySheet(data.tree)] });
    const language = this.labels?.title !== data.labels.title;
    const appearanceChanged = this.dark !== data.dark || this.size !== data.size;
    const { dark, size, labels, state, cloud } = data;
    Object.assign(this, { dark, size, labels, state, cloud });
    document.documentElement.classList.toggle('dark', !!dark);
    document.documentElement.style.fontSize = size + 'px';
    if (newDocument) {
      const previous = this.book?.active;
      if (this.book && data.attachment) this.book.attach(newDocument);
      else this.book = new Workbook(newDocument, data.active || previous);
      if (!previous) this.panel = innerWidth > 900 && this.book.sheet.layout !== 'both' ? 'style' : null;
      else if (previous !== this.book.active) this.switchPage(previous);
      if (!data.attachment) this.views.clear();
    }
    if (!this.book) return;
    if (!this.map) return this.initialize();
    if (language) drawToolbar(this);
    drawStatus(this);
    if (newDocument || appearanceChanged) this.draw({ fit: true });
    else if (language) this.updateSelection();
    else showFiles(this);
  }
}

// The host mounts a fresh document on each transition to isolate undo history and image requests.
let page;
function render(data) {
  if (!page) {
    if (data?.type === 'library') page = new Library(post);
    else if (data?.type === 'render') page = new Editor();
    else return;
  }
  if (handleMapFiles(page, data)) return;
  if (data?.type !== 'hardwareBack') return page.render(data);
  if (el('modal').open) return el('modal').close();
  if (!el('menu').hidden) return closeMenu();
  if (page.stageKey) return page.stageKey(new KeyboardEvent('keydown', { key: 'Escape' }));
  if (document.body.classList.contains('zen')) return page.run('zen');
  if (page.fileSidebar) return backToFiles(page);
  el('back').click();
}
window.renderMindMap = render;
window.addEventListener('message', event => { if (event.source === parent) render(event.data); });
post({ type: 'ready' });
