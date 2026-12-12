import { sheetOptions } from '../vendor/shared/mind-map/sheetOptions';
import { id, indexSheet, prune } from './workbook';
import { progressLabel, restoreProgress } from './progress';

// A different editor may update content.json without removing our optional layout hints. A fingerprint
// detects stale hints. Validation below is still mandatory for every imported file.
function fingerprint(content) {
  let result = 0x811c9dc5;
  for (const byte of content) result = Math.imul(result ^ byte, 0x01000193);
  return result >>> 0;
}

function settings(sheet) {
  const order = (sheet.root.children || []).map(child => [child.id, child.direction]);
  const marks = sheet.marks.map(mark => {
    const result = { ...mark };
    if (progressLabel(mark)) result.generatedProgress = true;
    // The standard topic is the source of truth for text, notes and links.
    for (const key of ['note', 'link', 'target', 'labels', 'callout', 'priority']) delete result[key];
    return result;
  }).filter(item => Object.keys(item).length > 1);
  return { order, marks, canvas: sheet.canvas, groups: sheet.groups, arrows: sheet.arrows };
}

export function exportSettings(book, content) {
  return { version: 1, fingerprint: fingerprint(content), sheets: book.sheets.map(settings) };
}

export function readSettings(metadata, content) {
  const data = metadata?.remoteAI;
  if (data?.version !== 1 || !Array.isArray(data.sheets) || data.fingerprint !== fingerprint(content)) return [];
  return data.sheets;
}

function restoreOrder(root, order, ids) {
  if (!Array.isArray(order) || !root.children?.length || order.length !== root.children.length) return;
  const children = new Map(root.children.map(child => [child.id, child]));
  const next = [];
  for (const [key, direction] of order) {
    const child = children.get(ids.get(key));
    if (!child) return;
    children.delete(child.id);
    next.push({ ...child, ...([0, 1].includes(direction) && { direction }) });
  }
  root.children = next;
}

function remap(raw, ids) {
  const resolve = key => ids.get(key);
  const marks = raw.marks.map(item => ({ ...item, id: resolve(item.id), link: undefined, target: undefined,
    predecessor: resolve(item.predecessor) }));
  const arrows = raw.arrows.map(item => ({ ...item, id: id(), from: resolve(item.from), to: resolve(item.to) }));
  const groups = raw.groups.map(item => ({ ...item, id: id(), members: item.members.map(resolve),
    subtopics: item.subtopics?.map(resolve) }));
  return { marks, arrows, groups, canvas: raw.canvas };
}

export function restoreSettings(sheet, raw, ids) {
  if (!raw) return;
  try {
    const keys = new Set(indexSheet(sheet.root).topics.keys());
    const options = sheetOptions({ ...sheet, ...remap(raw, ids) }, sheet.root, keys);
    const marks = new Map(sheet.marks.map(item => [item.id, item]));
    options.marks.forEach((item, i) => {
      const merged = { ...marks.get(item.id), ...item };
      restoreProgress(merged, item, raw.marks[i].generatedProgress === true);
      marks.set(item.id, merged);
    });
    restoreOrder(sheet.root, raw.order, ids);
    Object.assign(sheet, options, { marks: [...marks.values()] });
    prune(sheet);
  } catch {
    // Keep the portable topics, styles and relationships when an optional extension is unrecognized.
  }
}
