import { generateUUID } from '../src/utils/index';

export const id = generateUUID;
export const copy = value => JSON.parse(JSON.stringify(value));
export const nodes = root => [root, ...(root.children || []).flatMap(nodes)];
export const layoutKey = layout => ['left', 'right'].includes(layout) ? 'logic' : layout;
export const sheetName = (sheet, t) => sheet.name || t(layoutKey(sheet.layout));
export const emptySheet = (root, layout = 'both') => ({
  name: '', root, layout, marks: [], groups: [], arrows: [], canvas: {},
});

export function nameFor(sheets, name, t) {
  const used = new Set(sheets.map(sheet => sheetName(sheet, t)));
  let next = name;
  for (let n = 2; used.has(next); n++) next = t('sheetNumber', { name: name.slice(0, 120), n });
  return next;
}

export function newSheet(layout, t) {
  const root = { id: id(), topic: t('root') };
  const sheet = emptySheet(root, layout === 'untitled' ? 'both' : layout);
  if (layout !== 'untitled') {
    root.children = Array.from({ length: 4 }, (_, i) => ({ id: id(), topic: t('branchName', { n: i + 1 }) }));
  }
  return sheet;
}

export function indexSheet(root) {
  const topics = new Map(), parents = new Map();
  function visit(node, parent) {
    topics.set(node.id, node);
    if (parent) parents.set(node.id, parent);
    node.children?.forEach(child => visit(child, node));
  }
  visit(root);
  return { topics, parents };
}

export function mark(sheet, key) {
  let item = sheet.marks.find(entry => entry.id === key);
  if (!item) {
    item = { id: key };
    sheet.marks.push(item);
  }
  return item;
}

// Keep groups anchored to topic IDs across sorting, drag/drop and folding.
export function prune(sheet) {
  const { topics, parents } = indexSheet(sheet.root);
  for (const item of sheet.marks) {
    if (item.predecessor && !topics.has(item.predecessor)) delete item.predecessor;
  }
  sheet.marks = sheet.marks.filter(item => topics.has(item.id) && Object.keys(item).length > 1);
  sheet.arrows = sheet.arrows.filter(item => topics.has(item.from) && topics.has(item.to));
  for (const group of sheet.groups) {
    group.members = group.members.filter(key => topics.has(key));
    if (group.kind !== 'summary') continue;
    const parent = parents.get(group.members[0]);
    group.members = group.members.filter(key => parent && parents.get(key) === parent);
    if (group.subtopics) {
      group.subtopics = group.subtopics.filter(key => parents.get(key) === sheet.root && !group.members.includes(key));
      if (!group.subtopics.length) delete group.subtopics;
    }
  }
  sheet.groups = sheet.groups.filter(item => item.members.length);
  return sheet;
}

// A summary's branches live beside the main branches in storage. Include them when their entire
// range travels with a selection, even if the summary is several levels inside a copied branch.
export function linkedBranches(sheet, roots, excluded) {
  const selected = new Set(roots.flatMap(node => nodes(node)).map(node => node.id));
  const rootChildren = new Map(sheet.root.children?.map(child => [child.id, child]));
  const extra = [];
  for (const group of sheet.groups) {
    if (!group.subtopics || !group.members.every(key => selected.has(key) && key !== excluded)) continue;
    for (const key of group.subtopics) {
      if (!selected.has(key) && rootChildren.has(key)) extra.push(rootChildren.get(key));
    }
  }
  return extra;
}

export function fragment(sheet, roots, excluded) {
  const children = copy([...roots, ...linkedBranches(sheet, roots, excluded)]);
  const selected = emptySheet({ id: id(), topic: '', children }, sheet.layout);
  if (children[0]?.id === sheet.root.id && children[0].children) {
    const linked = new Set(sheet.groups.flatMap(group => group.subtopics || []));
    children.push(...children[0].children.filter(child => linked.has(child.id)));
    children[0].children = children[0].children.filter(child => !linked.has(child.id));
  }
  for (const key of ['marks', 'arrows', 'groups', 'canvas']) selected[key] = copy(sheet[key]);
  return prune(selected);
}

export function duplicate(sheet) {
  return duplicateSheets({ sheets: [sheet] }).sheets[0];
}

export function duplicateSheets({ sheets, active }) {
  const result = copy(sheets);
  const ids = new Map();
  // Generate IDs for every sheet first so forward links and backward links resolve to the new copy.
  for (const sheet of result) {
    for (const node of nodes(sheet.root)) {
      ids.set(node.id, id());
      node.id = ids.get(node.id);
    }
  }
  for (const sheet of result) remapReferences(sheet, ids);
  return { sheets: result, active: ids.get(active) };
}

function remapReferences(result, ids) {
  result.marks.forEach(item => {
    item.id = ids.get(item.id);
    if (ids.has(item.target)) item.target = ids.get(item.target);
    if (item.predecessor) item.predecessor = ids.get(item.predecessor);
  });
  result.arrows.forEach(item => Object.assign(item, { id: id(), from: ids.get(item.from), to: ids.get(item.to) }));
  result.groups.forEach(item => {
    item.id = id();
    item.members = item.members.map(key => ids.get(key));
    if (item.subtopics) item.subtopics = item.subtopics.map(key => ids.get(key));
  });
}

export function singleSheet(sheet) {
  const selected = copy(sheet);
  const { topics } = indexSheet(selected.root);
  for (const mark of selected.marks) {
    if (mark.target && !topics.has(mark.target)) delete mark.target;
  }
  return { sheets: [prune(selected)], index: 0 };
}

export function readTopic(node) {
  const { id, topic, files, expanded, direction, children } = node;
  return { id, topic, ...(files?.length && { files }), ...(expanded === false && { expanded }),
    ...([0, 1].includes(direction) && { direction }), ...(children?.length && { children: children.map(readTopic) }) };
}

// Hosts predating configurable limits reserved space for sheet settings during import.
export const legacyImportLimit = 3900;
export function outlineTree(text, nodeLimit = legacyImportLimit) {
  const rows = text.replace(/\r/g, '').split('\n').filter(line => line.trim());
  if (rows.length > nodeLimit) return;
  const stack = [], roots = [];
  for (const row of rows) {
    const indent = row.match(/^\s*/)[0].replace(/\t/g, '  ').length;
    const node = { id: id(), topic: row.trim().replace(/^[-*] +/, '') || row.trim() };
    while (stack.length && stack.at(-1).indent >= indent) stack.pop();
    if (stack.length > 60) return;
    const parent = stack.at(-1)?.node;
    if (parent) (parent.children ??= []).push(node);
    else roots.push(node);
    stack.push({ node, indent });
  }
  return roots;
}

export function outlineText(root, depth = 0) {
  const title = '\t'.repeat(depth) + root.topic.replaceAll('\n', ' ');
  return [title, ...(root.children || []).map(child => outlineText(child, depth + 1))].join('\n');
}

const maxSteps = 80;
const maxBytes = 16 * 1024 * 1024;

// Immutable pages let consecutive changes share every untouched sheet. Navigation alone never adds an undo step.
export class Workbook {
  constructor(book, active) {
    this.sheets = book.sheets;
    this.active = this.sheets.some(item => item.root.id === active) ? active : this.sheets[0].root.id;
    this.past = [];
    this.future = [];
  }

  get index() { return this.sheets.findIndex(item => item.root.id === this.active); }
  get sheet() { return this.sheets[this.index]; }
  get snapshot() { return { sheets: this.sheets, active: this.active }; }

  change(fn) {
    const sheets = this.sheets.slice();
    const draft = { sheets, active: this.active, index: this.index, sheet: copy(this.sheet) };
    sheets[this.index] = draft.sheet;
    if (fn(draft) === false) return false;
    prune(draft.sheet);
    if (!sheets.some(item => item.root.id === draft.active)) return false;
    this.remember(this.past);
    this.future.length = 0;
    this.sheets = sheets;
    this.active = draft.active;
    return true;
  }

  remember(stack) {
    stack.push({ ...this.snapshot, bytes: JSON.stringify(this.sheet).length * 2 });
    let bytes = 0;
    for (let i = stack.length - 1; i >= 0; i--) {
      bytes += stack[i].bytes;
      if (stack.length - i > maxSteps || bytes > maxBytes) {
        stack.splice(0, i + 1);
        break;
      }
    }
  }

  attach(book) {
    this.remember(this.past);
    this.future.length = 0;
    this.sheets = book.sheets;
    if (this.index < 0) this.active = this.sheets[0].root.id;
  }

  undo(redo = false) {
    const step = (redo ? this.future : this.past).pop();
    if (!step) return false;
    this.remember(redo ? this.past : this.future);
    this.sheets = step.sheets;
    this.active = step.active;
    return true;
  }
}
