import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';
import { strToU8, unzipSync, zipSync } from 'fflate';

// Use the same browser dependencies as the shipped editor, including its TypeScript ID generator.
const bundle = await build({
  stdin: { contents: "export * from './editor/workbook'; export * from './editor/xmind'", resolveDir: process.cwd() },
  bundle: true, platform: 'browser', write: false, format: 'esm', loader: { '.svg': 'text' },
});
const data = Buffer.from(bundle.outputFiles[0].contents).toString('base64');
const editor = await import('data:text/javascript;base64,' + data);
const { duplicate, emptySheet, exportXmind, fragment, importXmind, nameFor, newSheet, nodes, outlineText,
  outlineTree, Workbook, webAddress } = editor;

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

test('the outline importer preserves hierarchy, plain text and non-Latin names and limits nesting', () => {
  const [root] = outlineTree('计划\n  - item\n    * one\n  <topic>');
  assert.equal(outlineText(root), '计划\n\titem\n\t\tone\n\t<topic>');
  assert.equal(outlineTree(Array.from({ length: 70 }, (_, i) => ' '.repeat(i) + 'item').join('\n')), undefined);
  assert.equal(outlineTree('line\n'.repeat(4100)), undefined);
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
