import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { dropSlots, resolveDrop, slotMarker } from '../editor/dropSlots.js';

// Use the same browser dependencies as the shipped editor, including its TypeScript ID generator.
const bundle = await build({
  stdin: { contents: ['workbook', 'xmind', 'schedule', 'quickStyle', 'treeActions', 'mapFiles'].map(name =>
    "export * from './editor/" + name + "'").join('\n'), resolveDir: process.cwd() },
  bundle: true, platform: 'browser', write: false, format: 'esm', loader: { '.svg': 'text' },
});
const data = Buffer.from(bundle.outputFiles[0].contents).toString('base64');
const editor = await import('data:text/javascript;base64,' + data);
const { duplicate, emptySheet, exportXmind, fragment, importXmind, nameFor, newSheet, nodes, outlineText,
  outlineTree, Workbook, webAddress, singleSheet, taskRange, updateTasks, updateStyle } = editor;

test('a native drop first finishes the inline edit and returns only the file token', context => {
  const messages = [];
  const modal = { open: false };
  const elements = { modal, 'map-drop': {}, stage: { hidden: true }, menu: { replaceChildren() {} } };
  globalThis.document = { getElementById: id => elements[id], activeElement: { blur: () => messages.push('commit') } };
  context.after(() => { delete globalThis.document; });
  const page = { fileExchange: { nativeDrop: true, maxRmindBytes: 1024 }, post: data => messages.push(data) };
  const data = { type: 'nativeMapDrop', file: { name: 'Sample.rmind', token: 3, size: 200 } };
  editor.handleMapFiles(page, data);
  modal.open = true;
  editor.handleMapFiles(page, data);
  assert.deepEqual(messages, ['commit', { type: 'dropMap', file: 3 }]);
});

test('a sidebar action receives its acknowledgement after the edit and cannot dismiss a dialog', context => {
  const messages = [];
  const elements = { modal: { open: false }, stage: { hidden: true }, menu: { replaceChildren() {} } };
  const input = { blur() { messages.push({ type: 'edit' }); delete elements['input-box']; } };
  elements['input-box'] = input;
  globalThis.document = { getElementById: id => elements[id], activeElement: input };
  context.after(() => { delete globalThis.document; });
  const page = { fileExchange: {}, post: data => messages.push(data) };
  editor.handleMapFiles(page, { type: 'finishEditing', token: 4 });
  elements.modal.open = true;
  editor.handleMapFiles(page, { type: 'finishEditing', token: 5 });
  editor.handleMapFiles(page, { type: 'finishEditing' });
  assert.deepEqual(messages, [{ type: 'edit' }, { type: 'mapFileReply', token: 4, accept: true },
    { type: 'mapFileReply', token: 5, accept: false }]);
});

function t(key, args) {
  if (key === 'branchName') return 'Branch ' + args.n;
  if (key === 'sheetNumber') return args.name + ' ' + args.n;
  return key;
}

function logic() {
  const sheet = newSheet('right', t);
  const [first, second, third, fourth] = sheet.root.children;
  sheet.name = 'Plan';
  sheet.marks.push({ id: first.id, labels: ['Scope'], note: 'Estimate', target: third.id,
    style: { text: '#356799', weight: 700 } });
  sheet.marks.push({ id: second.id, link: 'https://example.com', priority: 2 });
  sheet.arrows.push({ id: 'arrow', from: first.id, to: second.id, label: 'Blocked by' });
  sheet.groups.push({ id: 'group', kind: 'summary', members: [first.id, second.id],
    subtopics: [fourth.id], label: 'Proposals' });
  return sheet;
}

function verifyReferences(sheet) {
  const [first, second, third, fourth] = sheet.root.children;
  const mark = sheet.marks.find(item => item.id === first.id);
  assert.equal(mark.target, third.id);
  assert.equal(mark.note, 'Estimate');
  assert.deepEqual(mark.labels, ['Scope']);
  assert.equal(mark.style.text, '#356799');
  assert.equal(sheet.marks.find(item => item.id === second.id).priority, 2);
  assert.deepEqual(sheet.groups[0].members, [first.id, second.id]);
  assert.deepEqual(sheet.groups[0].subtopics, [fourth.id]);
  assert.equal(sheet.arrows[0].from, first.id);
  assert.equal(sheet.arrows[0].to, second.id);
}

test('renaming and switching sheets preserve independent layouts and structural undo', () => {
  const previous = emptySheet({ id: 'root', topic: 'Existing' });
  const book = new Workbook({ sheets: [previous] });
  const sheet = logic();
  book.change(draft => {
    draft.sheets.push(sheet);
    draft.active = sheet.root.id;
  });
  book.change(({ sheet }) => { sheet.layout = 'left'; sheet.name = 'Budget'; });
  assert.equal(book.sheet.name, 'Budget');
  assert.equal(nameFor(book.sheets, 'Budget', t), 'Budget 2');
  assert.equal(book.undo(), true);
  assert.equal(book.sheet.layout, 'right');
  assert.equal(book.undo(), true);
  assert.equal(book.sheet.root.topic, 'Existing');
  assert.equal(book.undo(true), true);
  assert.equal(book.sheet.name, 'Plan');
  verifyReferences(book.sheet);
});

test('copy gives every topic and annotation a new ID and keeps internal references', () => {
  const sheet = logic();
  const copy = duplicate(sheet);
  const originals = new Set(nodes(sheet.root).map(node => node.id));
  assert.ok(nodes(copy.root).every(node => !originals.has(node.id)));
  assert.notEqual(copy.arrows[0].id, sheet.arrows[0].id);
  assert.notEqual(copy.groups[0].id, sheet.groups[0].id);
  verifyReferences(copy);
  const part = fragment(sheet, sheet.root.children.slice(0, 1));
  assert.equal(part.arrows.length, 0);
  assert.equal(part.groups[0].subtopics, undefined);
  assert.equal(part.marks.length, 1);
});

test('append remaps cross-sheet links, tasks and selection without duplicating attachment data', () => {
  const first = logic(), second = newSheet('left', t);
  const file = { name: 'attachment.txt', hash: 'abc', size: 4 };
  first.root.files = [file];
  first.marks[0].target = second.root.id;
  second.marks.push({ id: second.root.id, target: first.root.id, predecessor: second.root.children[0].id });
  const { sheets: [a, b], active } = editor.duplicateSheets({ sheets: [first, second], active: second.root.id });
  assert.notEqual(active, second.root.id);
  assert.equal(active, b.root.id);
  assert.equal(a.marks[0].target, b.root.id);
  assert.equal(b.marks[0].target, a.root.id);
  assert.equal(b.marks[0].predecessor, b.root.children[0].id);
  assert.deepEqual(a.root.files, [file]);
  assert.equal(first.marks[0].target, second.root.id);
});

test('attachment changes participate in the same undo stack as topic edits', () => {
  const book = new Workbook({ sheets: [logic()] });
  book.change(({ sheet }) => { sheet.name = 'Edited'; });
  const file = structuredClone(book.sheet);
  file.root.files = [{ name: 'demo.txt' }];
  book.attach({ sheets: [file] });
  assert.equal(book.undo(), true);
  assert.equal(book.sheet.root.files, undefined);
  book.undo();
  assert.equal(book.sheet.name, 'Plan');
});

test('a floating branch retains folded descendants, notes and relationships through reordering and undo', () => {
  const sheet = logic();
  const [first, second, third] = sheet.root.children;
  first.expanded = false;
  first.children = [{ id: 'detail', topic: 'Detail' }];
  const book = new Workbook({ sheets: [sheet] });
  const move = destination => editor.moveTopics({ change: fn => book.change(fn) }, [first.id], destination);
  assert.equal(move({ target: 'detail', edge: 'inside' }), false);
  assert.equal(move({ target: second.id, edge: 'before' }), false);
  assert.equal(book.past.length, 0);
  assert.equal(move({ target: sheet.root.id, point: { x: -108, y: 302 } }), true);
  const floating = book.sheet;
  assert.equal(floating.root.children.at(-1).id, first.id);
  assert.equal(floating.marks[0].x, -108);
  assert.equal(move({ target: third.id, edge: 'before' }), true);
  assert.deepEqual(book.sheet.root.children[1], first);
  assert.deepEqual(book.sheet.marks, sheet.marks);
  assert.deepEqual(book.sheet.groups, sheet.groups);
  assert.deepEqual(book.sheet.arrows, sheet.arrows);
  assert.equal(book.undo(), true);
  assert.equal(book.sheet, floating);
  assert.equal(book.undo(true), true);
  assert.equal(book.sheet.root.children[1].children[0].id, 'detail');
});

test('moves several topics in order and clears old floating, offset and summary positioning', () => {
  const sheet = logic();
  const [first, second, third, fourth] = sheet.root.children;
  sheet.marks.push({ id: third.id, x: -10, y: 55, offsetX: 6, offsetY: -8, note: 'Keep' });
  const book = new Workbook({ sheets: [sheet] });
  const ctx = { change: fn => book.change(fn) };
  assert.equal(editor.moveTopics(ctx, [third.id, fourth.id], { target: first.id, edge: 'after' }), true);
  assert.deepEqual(book.sheet.root.children, [first, third, fourth, second]);
  assert.deepEqual(book.sheet.marks.at(-1), { id: third.id, note: 'Keep' });
  assert.equal(book.sheet.groups[0].subtopics, undefined);
  assert.equal(editor.moveTopics(ctx, [first.id], { target: second.id, edge: 'after' }), true);
  assert.deepEqual(book.sheet.root.children, [third, fourth, second, first]);
});

test('connector gaps exclude moving subtrees and independent topics, but accept their children as targets', () => {
  const boxes = new Map();
  function box(id, parent, x, y) {
    const node = { id, parent };
    boxes.set(id, { x, y, w: 100, h: 40, direction: 'right', node });
    return node;
  }
  const root = box('root', null, 0, 100);
  box('first', root, 200, 0);
  const moving = box('moving', root, 200, 100);
  box('child', moving, 360, 100);
  box('last', root, 200, 200);
  const free = box('floating', root, 500, 200);
  boxes.get('floating').free = true;
  box('nested', free, 660, 200);
  box('summary', root, 500, 360);
  boxes.get('summary').source = { x: 430, y: 360 };
  const targets = dropSlots(boxes, ['moving']);
  assert.deepEqual(targets.slots.map(slot => slot.target), ['first', 'last', 'last', 'nested', 'nested']);
  const gap = resolveDrop(targets, { x: 150, y: 95 });
  assert.equal(gap.target, 'last');
  assert.equal(gap.edge, 'before');
  assert.ok(slotMarker(gap).y > 40 && slotMarker(gap).y < 200);
  assert.equal(resolveDrop(targets, { x: 380, y: 100 }, 'child'), null);
  assert.equal(resolveDrop(targets, { x: 250, y: 220 }, 'last').edge, 'inside');
  assert.equal(resolveDrop(targets, { x: 250, y: 239 }, 'last').edge, 'after');
  assert.equal(resolveDrop(targets, { x: 150, y: 330 }), undefined);
});

test('the outline importer preserves hierarchy, plain text and non-Latin names and limits nesting', () => {
  const [root] = outlineTree('计划\n  - item\n    * one\n  <topic>');
  assert.equal(outlineText(root), '计划\n\titem\n\t\tone\n\t<topic>');
  assert.equal(outlineTree(Array.from({ length: 70 }, (_, i) => ' '.repeat(i) + 'item').join('\n')), undefined);
  assert.equal(outlineTree('line\n'.repeat(4100)), undefined);
});

test('host limits allow larger outlines and bound total imported topics across sheets', () => {
  const text = 'Topic\n'.repeat(4001);
  assert.equal(outlineTree(text), undefined);
  assert.equal(outlineTree(text, 4100).length, 4001);
  const sheets = [emptySheet({ id: 'one', topic: 'A' }), emptySheet({ id: 'two', topic: 'B' })];
  const archive = exportXmind({ sheets, index: 0 }, t);
  assert.throws(() => importXmind(archive, t, 1));
  assert.equal(importXmind(archive, t, 2).sheets.length, 2);
});

test('modern Xmind archives preserve sheets, direction, summaries, links, notes and relationships', () => {
  const original = logic();
  const sheets = [newSheet('both', t), original, newSheet('left', t), newSheet('down', t)];
  const book = new Workbook({ sheets }, original.root.id);
  const bytes = exportXmind(book, t);
  const files = unzipSync(bytes);
  const read = path => JSON.parse(new TextDecoder().decode(files[path]));
  assert.equal(read('metadata.json').activeSheetId, read('content.json')[1].id);
  const data = read('content.json')[1].rootTopic;
  assert.equal(data.structureClass, 'org.xmind.ui.logic.right');
  assert.equal(data.children.attached.length, 3);
  assert.equal(data.children.summary[0].children.attached.length, 1);
  const { sheets: imported, active } = importXmind(bytes, t);
  assert.equal(active, imported[1].root.id);
  assert.deepEqual(imported.map(sheet => sheet.layout), ['both', 'right', 'left', 'down']);
  assert.notEqual(imported[1].root.id, original.root.id);
  verifyReferences(imported[1]);
});

test('imports ignore unsafe links, file identifiers, unknown CSS and HTML', () => {
  for (const link of ['javascript:alert(1)', 'https://user:secret@example.com', 'file:///tmp', '//example.com',
    'http://@example.com', 'https://examp\\le.com', 'http://bad\nhost', 'data:text/html,test']) {
    assert.equal(webAddress(link), undefined);
  }
  const rootTopic = { id: 'old', title: '<script>', href: 'file://local', files: [{ hash: 'bad' }],
    style: { properties: { 'svg:fill': 'url(file://local)' } }, dangerouslySetInnerHTML: 'bad' };
  const files = { 'content.json': strToU8(JSON.stringify([{ rootTopic }])) };
  const { sheets: [sheet] } = importXmind(zipSync(files), t);
  assert.equal(sheet.root.topic, '<script>');
  assert.deepEqual(Object.keys(sheet.root).sort(), ['id', 'topic']);
  assert.deepEqual(sheet.marks, []);
  assert.throws(() => importXmind(zipSync({ 'content.xml': strToU8('invalid') }), t));
  assert.throws(() => importXmind(zipSync({ 'content.json': new Uint8Array(5 * 1024 * 1024) }), t));
});

test('single-sheet exports keep internal links and omit targets on other sheets without editing the original', () => {
  const sheet = logic();
  const external = newSheet('down', t);
  sheet.marks.push({ id: sheet.root.children[2].id, target: external.root.id });
  const { sheets } = importXmind(exportXmind(singleSheet(sheet), t), t);
  assert.equal(sheets.length, 1);
  verifyReferences(sheets[0]);
  assert.equal(sheets[0].marks.filter(mark => mark.target).length, 1);
  assert.equal(sheet.marks.at(-1).target, external.root.id);
});

test('standard Xmind markers carry progress, preserve numeric labels and leave todos independent', () => {
  const sheet = logic();
  const [a,b,c,d] = sheet.root.children;
  sheet.marks = [{ id: a.id, priority: 2, progress: 60, labels: ['Scope'] },
    { id: b.id, progress: 45, labels: ['45%'] }, { id: c.id, todo: true }, { id: d.id, todo: false }];
  const bytes = exportXmind(singleSheet(sheet), t);
  const files = unzipSync(bytes);
  const root = JSON.parse(new TextDecoder().decode(files['content.json']))[0].rootTopic;
  const [first, second, third] = root.children.attached;
  assert.deepEqual(first.markers.map(m => m.markerId), ['priority-2', 'task-5oct']);
  assert.deepEqual(first.labels, ['Scope', '60%']);
  assert.deepEqual(second.labels, ['45%']);
  assert.equal(third.markers[0].markerId, 'task-done');
  const [result] = importXmind(bytes, t).sheets;
  const marks = result.root.children.map(node => result.marks.find(mark => mark.id === node.id));
  assert.deepEqual(marks[0].labels, ['Scope']);
  assert.equal(marks[0].progress, 60);
  assert.deepEqual(marks[1].labels, ['45%']);
  assert.equal(marks[2].todo, true);
  assert.equal(marks[2].progress, undefined);
  assert.equal(marks[3].todo, false);
  const portable = importXmind(zipSync({ 'content.json': files['content.json'] }), t).sheets[0];
  assert.equal(portable.marks[0].progress, 60);
  assert.equal(portable.marks[2].progress, 100);
});

test('task dependencies cascade without cycles, survive exports and stay local when copying', () => {
  const sheet = logic();
  const [a, b, c] = sheet.root.children;
  sheet.marks = [{ id: c.id, predecessor: b.id, duration: 1, hideTask: true },
    { id: b.id, predecessor: a.id, duration: 3, assignee: 'Ada' },
    { id: a.id, start: '2028-02-28', duration: 2 }];
  assert.equal(updateTasks(sheet, [a.id], { due: '2028-02-29' }), undefined);
  assert.equal(sheet.marks[1].start, '2028-03-01');
  assert.equal(sheet.marks[0].due, '2028-03-04');
  assert.equal(updateTasks(sheet, [a.id], { due: '2028-03-02' }), undefined);
  assert.equal(sheet.marks[1].start, '2028-03-03');
  assert.equal(sheet.marks[0].due, '2028-03-06');
  assert.equal(taskRange({ start: '1970-01-01', duration: 4 }).end, 3);
  assert.equal(updateTasks(duplicate(sheet), [], {}), undefined);
  assert.equal(updateTasks(structuredClone(sheet), [a.id], { predecessor: c.id }), 'taskCycle');
  assert.equal(updateTasks(structuredClone(sheet), [a.id], { due: '2027-01-01' }), 'invalidDate');
  for (const clone of [duplicate(sheet), importXmind(exportXmind(singleSheet(sheet), t), t).sheets[0]]) {
    const [first, second, third] = clone.root.children;
    const get = topic => clone.marks.find(item => item.id === topic.id);
    assert.equal(get(second).predecessor, first.id);
    assert.equal(get(third).predecessor, second.id);
    assert.equal(get(second).assignee, 'Ada');
    assert.equal(get(third).hideTask, true);
  }
  assert.equal(fragment(sheet, [b]).marks[0].predecessor, undefined);
});

test('applying a topic style to a level or descendants preserves individual widths and annotations', () => {
  const sheet = logic();
  const [a, b] = sheet.root.children;
  a.children = [{ id: 'nested', topic: 'Child' }];
  sheet.marks[0].style.width = 230;
  sheet.marks[1].style = { width: 180 };
  updateStyle(sheet, a.id, 'styleLevel');
  assert.equal(sheet.marks[1].style.width, 180);
  assert.equal(sheet.marks[1].style.text, '#356799');
  assert.equal(sheet.marks[1].id, b.id);
  assert.equal(sheet.marks[1].priority, 2);
  assert.equal(sheet.marks.some(item => item.id === 'nested'), false);
  updateStyle(sheet, a.id, 'styleBelow');
  assert.equal(sheet.marks.at(-1).style.width, undefined);
  assert.equal(sheet.marks.at(-1).style.text, '#356799');
});

test('moving a whole branch keeps nested summary children, task dates and incoming relationships', () => {
  const sheet = newSheet('right', t);
  const [a, b, c, d] = sheet.root.children;
  a.children = [{ id: 'start', topic: 'Start' }, { id: 'end', topic: 'End' }];
  sheet.groups.push({ id: 'phase', kind: 'summary', label: 'Milestone', members: ['start', 'end'],
    subtopics: [d.id] });
  sheet.arrows.push({ id: 'reference', label: 'Depends', from: b.id, to: 'end' });
  sheet.marks.push({ id: d.id, due: '2026-12-14', predecessor: 'start' });
  const book = new Workbook({ sheets: [sheet] });
  editor.treeActions({ change: fn => book.change(fn), topic: () => ({ nodeObj: a }), t }).moveToSheet();
  const [original, moved] = book.sheets;
  const link = original.root.children[0];
  assert.equal(original.marks.find(item => item.id === link.id).target, a.id);
  assert.equal(original.arrows[0].to, link.id);
  assert.deepEqual(original.root.children.map(node => node.id), [link.id, b.id, c.id]);
  assert.equal(moved.root.id, a.id);
  assert.deepEqual(moved.groups[0].subtopics, [d.id]);
  assert.equal(moved.marks[0].due, '2026-12-14');
  assert.equal(moved.marks[0].predecessor, 'start');
  assert.equal(importXmind(exportXmind(book, t), t).sheets[1].groups[0].subtopics.length, 1);
  book.undo();
  assert.deepEqual(book.sheet, sheet);
});

test('round trips tasks, precise layout and relationship settings without bringing file handles across', () => {
  const sheet = logic();
  const [branch] = sheet.root.children;
  branch.direction = 1;
  branch.files = [{ name: 'private.png', hash: 'omit-me' }];
  sheet.canvas = { palette: 'ember', compact: true, slides: 'columns', grid: false };
  Object.assign(sheet.marks[0], { equation: 'E=mc^2', progress: 80, todo: false, illustration: 'sunrise' });
  Object.assign(sheet.arrows[0], { bidirectional: true, delta1: { x: -92, y: 0 }, delta2: { x: -102, y: 4 } });
  sheet.groups.push({ kind: 'zone', members: [branch.id], label: 'Milestone', id: 'zone' });
  const bytes = exportXmind(new Workbook({ sheets: [sheet] }), t);
  for (const file of Object.values(unzipSync(bytes))) assert.doesNotMatch(new TextDecoder().decode(file), /omit-me/);
  const { sheets: [result] } = importXmind(bytes, t);
  assert.deepEqual(result.canvas, sheet.canvas);
  assert.equal(result.root.children[0].direction, 1);
  assert.equal(result.root.children[0].files, undefined);
  assert.equal(result.marks[0].progress, 80);
  assert.equal(result.marks[0].equation, 'E=mc^2');
  assert.equal(result.marks[0].illustration, 'sunrise');
  assert.equal(result.arrows[0].bidirectional, true);
  assert.deepEqual(result.arrows[0].delta1, sheet.arrows[0].delta1);
  assert.equal(result.groups[1].kind, 'zone');
  assert.equal(result.groups[1].members[0], result.root.children[0].id);
  verifyReferences(result);
});

test('ignores stale or malformed optional settings while keeping Xmind edits', () => {
  const sheet = logic();
  sheet.canvas = { palette: 'violet' };
  const files = unzipSync(exportXmind(new Workbook({ sheets: [sheet] }), t));
  const meta = JSON.parse(new TextDecoder().decode(files['metadata.json']));
  meta.remoteAI.sheets[0].canvas.background = 'url(file:/local)';
  const malformed = zipSync({ ...files, 'metadata.json': strToU8(JSON.stringify(meta)) });
  assert.deepEqual(importXmind(malformed, t).sheets[0].canvas, {});
  const content = JSON.parse(new TextDecoder().decode(files['content.json']));
  content[0].rootTopic.title = 'Changed elsewhere';
  const edited = zipSync({ ...files, 'content.json': strToU8(JSON.stringify(content)) });
  const result = importXmind(edited, t).sheets[0];
  assert.equal(result.root.topic, 'Changed elsewhere');
  assert.deepEqual(result.canvas, {});
  verifyReferences(result);
});
