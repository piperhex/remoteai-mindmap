import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate';
import { emptySheet, id, indexSheet, legacyImportLimit, sheetName } from './workbook';
import { palettes } from './palette';
import { exportSettings, readSettings, restoreSettings } from './xmindSettings';
import { addMarkers, readMarkers } from './progress';
import { xmlSheets } from './xmindXml';

const structures = {
  both: 'org.xmind.ui.map.unbalanced', down: 'org.xmind.ui.org-chart.down',
  right: 'org.xmind.ui.logic.right', left: 'org.xmind.ui.logic.left',
};
const shapes = {
  round: 'roundedRect', box: 'rect', ellipse: 'ellipse', pill: 'roundedRect', line: 'underline', none: 'noBorder',
};
const maxEntries = 5000;
const maxContent = 4 * 1024 * 1024;
const maxFile = 16 * 1024 * 1024;
const invalid = () => new Error('importFailed');

function readContent(bytes, maxTopics) {
  if (bytes.length > maxFile) throw invalid();
  let entries = 0;
  const found = new Set();
  // Decompress only bounded document indices. Embedded files and external resources stay inert.
  const data = unzipSync(bytes, { filter: entry => {
    if (++entries > maxEntries) throw invalid();
    if (!['content.json', 'content.xml', 'metadata.json'].includes(entry.name)) return false;
    if (found.has(entry.name) || entry.originalSize > maxContent || entry.size > maxContent) throw invalid();
    found.add(entry.name);
    return true;
  } });
  // Some modern archives include a compatibility notice in content.xml. Always prefer the JSON.
  const content = data['content.json'] ?? data['content.xml'];
  if (!content || content.length > maxContent) throw invalid();
  const sheets = data['content.json'] ? JSON.parse(strFromU8(content)) : xmlSheets(strFromU8(content), maxTopics);
  if (!Array.isArray(sheets) || !sheets.length || sheets.length > maxTopics) throw invalid();
  let meta;
  try { if (data['metadata.json']) meta = JSON.parse(strFromU8(data['metadata.json'])); }
  catch { /* Missing or malformed application metadata does not invalidate portable content. */ }
  const index = meta?.activeSheetId ? sheets.findIndex(sheet => sheet.id === meta.activeSheetId) : -1;
  return { sheets, index: Math.max(0, index), settings: readSettings(meta, content) };
}

const array = value => Array.isArray(value) ? value : [];
function text(value, limit = 16384) {
  if (typeof value !== 'string') return '';
  if (value.length > limit) throw invalid();
  return value;
}

export function webAddress(value) {
  try {
    if (!/^https?:\/\//i.test(value) || /[\\\s\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(value)) return;
    const url = new URL(value);
    const authority = value.split('/')[2];
    if (!authority || url.username || url.password || /[%@]/.test(authority)) return;
    return value;
  } catch { return; }
}

function styleOf(properties) {
  if (!properties) return;
  const style = {};
  const colors = { fill: 'svg:fill', text: 'fo:color', outline: 'border-line-color', branchColor: 'line-color' };
  for (const [key, field] of Object.entries(colors)) {
    const color = properties[field];
    if (typeof color === 'string' && /^#[\da-f]{6}$/i.test(color)) style[key] = color;
  }
  const shape = Object.keys(shapes).find(key => 'org.xmind.topicShape.' + shapes[key] === properties['shape-class']);
  if (shape) style.shape = shape;
  const size = parseFloat(properties['fo:font-size']);
  if (size >= 8 && size <= 96) style.size = size;
  if (properties['fo:font-weight'] === 'bold') style.weight = 700;
  if (properties['fo:font-style'] === 'italic') style.italic = true;
  const border = parseFloat(properties['border-line-width']), thickness = parseFloat(properties['line-width']);
  if (border >= 0 && border <= 12) style.borderWidth = border;
  if (thickness >= 1 && thickness <= 10) style.thickness = thickness;
  if (properties['svg:fill'] === 'none') style.transparent = true;
  if (Object.keys(style).length) return style;
}

function markOf(topic, key, context) {
  const item = { id: key };
  const note = text(topic.notes?.plain?.content, 8192);
  const labels = array(topic.labels).map(label => text(label, 128)).filter(Boolean);
  const address = text(topic.href, 2048);
  const style = styleOf(topic.style?.properties);
  const callout = text(array(topic.children?.callout)[0]?.title, 512);
  readMarkers(item, array(topic.markers), labels);
  if (note) item.note = note;
  if (callout) item.callout = callout;
  if (style) item.style = style;
  if (labels.length) item.labels = labels;
  if (webAddress(address)) item.link = address;
  if (address.startsWith('xmind:#')) context.targets.set(item, address.slice(7));
  if (Number.isFinite(topic.position?.x) && Number.isFinite(topic.position.y)) {
    item.x = Math.max(-100000, Math.min(100000, topic.position.x));
    item.y = Math.max(-100000, Math.min(100000, topic.position.y));
  }
  if (Object.keys(item).length > 1 || context.targets.has(item)) context.sheet.marks.push(item);
}

function readGroups(topic, attached, context, depth) {
  const summaries = new Map(array(topic.children?.summary).map(row => [row.id, row]));
  function add(group, kind) {
    const match = /^\((\d+),\s*(\d+)\)$/.exec(group?.range);
    if (!match || Number(match[2]) >= attached.length) return;
    const members = attached.slice(Number(match[1]), Number(match[2]) + 1).map(child => child.id);
    if (!members.length) return;
    context.references += members.length;
    if (context.references > context.maxTopics * 4) throw invalid();
    const source = kind === 'summary' && summaries.get(group.topicId);
    const label = text(group.title || source?.title, 1024) || context.t(kind);
    const item = { kind, members, label, id: id() };
    const children = array(source?.children?.attached);
    if (children.length) {
      const subtopics = children.map(child => readTopic(child, context, depth + 1));
      item.subtopics = subtopics.map(child => child.id);
      context.extra.push(...subtopics);
    }
    context.sheet.groups.push(item);
  }
  for (const item of array(topic.boundaries)) add(item, 'boundary');
  for (const item of array(topic.summaries)) add(item, 'summary');
}

function readTopic(source, context, depth = 0) {
  if (!source || typeof source !== 'object' || depth > 60 || ++context.count > context.maxTopics) throw invalid();
  const node = { id: id(), topic: text(source.title) || context.t(depth ? 'topic' : 'root') };
  if (typeof source.id === 'string') context.ids.set(source.id, node.id);
  if (source.branch === 'folded') node.expanded = false;
  markOf(source, node.id, context);
  const children = array(source.children?.attached).map(child => readTopic(child, context, depth + 1));
  readGroups(source, children, context, depth);
  for (const child of array(source.children?.detached)) children.push(readTopic(child, context, depth + 1));
  if (children.length) node.children = children;
  return node;
}

function readSheet(source, context) {
  const { structureClass } = source.rootTopic;
  const layout = Object.keys(structures).find(name => structures[name] === structureClass) || 'both';
  const sheet = context.sheet = emptySheet(null, layout);
  sheet.name = text(source.title, 128);
  context.extra = [];
  sheet.root = readTopic(source.rootTopic, context);
  if (context.extra.length) (sheet.root.children ??= []).push(...context.extra);
  const { topics } = indexSheet(sheet.root);
  for (const row of array(source.relationships)) {
    const from = context.ids.get(row.end1Id), to = context.ids.get(row.end2Id);
    if (!topics.has(from) || !topics.has(to) || from === to) continue;
    sheet.arrows.push({ id: id(), label: text(row.title, 1024) || context.t('relation'), from, to });
    if (sheet.arrows.length > context.maxTopics) throw invalid();
  }
  return sheet;
}

export function importXmind(bytes, t, maxTopics = legacyImportLimit) {
  const context = { t, maxTopics, count: 0, references: 0, ids: new Map(), targets: new Map() };
  const input = readContent(bytes, maxTopics);
  const sheets = input.sheets.map(source => readSheet(source, context));
  for (const [item, target] of context.targets) {
    if (context.ids.has(target)) item.target = context.ids.get(target);
  }
  sheets.forEach((sheet, i) => restoreSettings(sheet, input.settings[i], context.ids));
  return { sheets, active: sheets[input.index].root.id };
}

function xmindStyle(style) {
  const properties = {
    'svg:fill': style.transparent ? 'none' : style.fill, 'fo:color': style.text, 'fo:font-size': style.size,
    'fo:font-weight': style.weight >= 600 ? 'bold' : undefined, 'fo:font-style': style.italic ? 'italic' : undefined,
    'shape-class': style.shape ? 'org.xmind.topicShape.' + shapes[style.shape] : undefined,
    'border-line-color': style.outline, 'border-line-width': style.borderWidth?.toString(),
    'line-width': style.thickness?.toString(), 'line-color': style.branchColor,
  };
  return { styleId: id(), type: 'topic', properties };
}

function logicTheme(sheet) {
  if (!['left', 'right'].includes(sheet.layout)) return;
  const [primary, main] = palettes[sheet.canvas.palette || 'azure'];
  const common = { shape: 'round', weight: 700, text: '#ffffff', borderWidth: 0,
    branchColor: sheet.canvas.branchColor || primary, thickness: sheet.canvas.thickness || 2 };
  return {
    id: id(), centralTopic: xmindStyle({ ...common, fill: primary, size: 25 }),
    mainTopic: xmindStyle({ ...common, fill: main, size: 17 }),
    subTopic: xmindStyle({ shape: 'line', transparent: true, size: 14, branchColor: common.branchColor }),
  };
}

function addGroups(topic, context) {
  const attached = topic.children?.attached || [];
  for (const group of context.groups.get(topic.id) || []) {
    const points = group.members.map(key => attached.findIndex(child => child.id === key));
    if (points.includes(-1)) continue;
    const range = '(' + Math.min(...points) + ',' + Math.max(...points) + ')';
    if (group.kind === 'summary') {
      const topicId = id();
      (topic.summaries ??= []).push({ id: group.id, range, topicId });
      const entry = { id: topicId, class: 'topic', title: group.label };
      const topics = group.subtopics?.map(key => context.topics.get(key)).filter(Boolean) || [];
      if (topics.length) entry.children = { attached: topics.map(node => exportTopic(node, context)) };
      (topic.children.summary ??= []).push(entry);
    } else (topic.boundaries ??= []).push({ id: group.id, range, title: group.label });
  }
}

function exportTopic(node, context) {
  if (context.seen.has(node.id)) throw invalid();
  context.seen.add(node.id);
  const topic = { id: node.id, class: 'topic', title: node.topic };
  const mark = context.marks.get(node.id) || {};
  if (mark.note) topic.notes = { plain: { content: mark.note } };
  if (mark.labels?.length) topic.labels = mark.labels;
  if (mark.link || mark.target) topic.href = mark.link || 'xmind:#' + mark.target;
  addMarkers(topic, mark);
  if (mark.style) topic.style = xmindStyle(mark.style);
  if (mark.x != null && mark.y != null) topic.position = { x: mark.x, y: mark.y };
  if (node.expanded === false) topic.branch = 'folded';
  if (node.children?.length || mark.callout) {
    const children = topic.children = {};
    if (mark.callout) children.callout = [{ id: id(), class: 'topic', title: mark.callout }];
    for (const child of node.children || []) {
      if (context.linked.has(child.id)) continue;
      const entry = exportTopic(child, context);
      const type = entry.position ? 'detached' : 'attached';
      (children[type] ??= []).push(entry);
    }
    addGroups(topic, context);
  }
  return topic;
}

function exportSheet(sheet, t) {
  const marks = new Map(sheet.marks.map(item => [item.id, item]));
  const groups = new Map(), linked = new Set(), { parents, topics } = indexSheet(sheet.root);
  for (const group of sheet.groups) {
    const parent = parents.get(group.members[0]);
    if (!parent) continue;
    if (group.members.some(key => parents.get(key) !== parent || marks.get(key)?.x != null)) continue;
    group.subtopics?.forEach(key => linked.add(key));
    if (!groups.has(parent.id)) groups.set(parent.id, []);
    groups.get(parent.id).push(group);
  }
  const seen = new Set();
  const rootTopic = exportTopic(sheet.root, { marks, groups, linked, topics, seen });
  if (seen.size !== topics.size) throw invalid();
  rootTopic.structureClass = structures[sheet.layout];
  const relationships = sheet.arrows.map(row => ({
    id: row.id, class: 'relationship', title: row.label, end1Id: row.from, end2Id: row.to,
  }));
  return { id: id(), class: 'sheet', title: sheetName(sheet, t), rootTopic, relationships, theme: logicTheme(sheet) };
}

export function exportXmind(book, t) {
  const sheets = book.sheets.map(sheet => exportSheet(sheet, t));
  const active = sheets[book.index].id;
  const value = data => strToU8(JSON.stringify(data));
  const content = value(sheets);
  const metadata = value({ creator: { name: 'Remote AI' }, activeSheetId: active,
    remoteAI: exportSettings(book, content) });
  if (content.length > maxContent || metadata.length > maxContent) throw invalid();
  return zipSync({
    'content.json': content, 'metadata.json': metadata,
    'manifest.json': value({ 'file-entries': { 'content.json': {}, 'metadata.json': {} } }),
  });
}
