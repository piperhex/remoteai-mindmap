import { button, element, label, modal, el, contextMenu, menu, promptText } from './ui';
import { indexSheet, nodes } from './workbook';

function edit(ctx, key) {
  const item = indexSheet(ctx.book.sheet.root).topics.get(key);
  promptText(ctx, 'outlineEdit', item.topic, { multi: true, limit: 16384, submit: value => {
    ctx.change(({ sheet }) => { indexSheet(sheet.root).topics.get(key).topic = value; });
  } });
}

function replaceTopics(ctx) {
  const search = ctx.search?.trim();
  if (!search) return;
  const pattern = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
  promptText(ctx, 'replaceAll', '', { description: ctx.t('replacement'), empty: true, confirm: 'replace',
    submit: value => {
      const entries = new Map();
      for (const node of nodes(ctx.book.sheet.root)) {
        const next = node.topic.replace(pattern, () => value).trim();
        if (!next || next.length > 16384) return ctx.t('invalid');
        if (next !== node.topic) entries.set(node.id, next);
      }
      if (!entries.size) return ctx.t('noResult');
      ctx.search = '';
      ctx.change(({ sheet }) => {
        for (const node of nodes(sheet.root)) {
          if (entries.has(node.id)) node.topic = entries.get(node.id);
        }
      }, { fit: true });
    } });
}


export function outline(ctx) {
  const input = label(element('input'), ctx.t('search'));
  input.id = 'find';
  input.type = 'search';
  input.placeholder = ctx.t('search');
  input.value = ctx.search || '';
  const search = element('div', 'outline-search');
  const replace = button(ctx, 'replaceAll', { text: true, icon: false, click: () => replaceTopics(ctx) });
  search.append(input, replace);
  const list = element('div', 'outline');
  const marks = new Map(ctx.book.sheet.marks.map(item => [item.id, item]));
  const selected = new Set(ctx.keys());
  function filter() {
    ctx.search = input.value;
    const query = ctx.search.trim().toLocaleLowerCase();
    replace.hidden = !query;
    list.replaceChildren();
    function append(node, depth) {
      const data = marks.get(node.id);
      const corpus = [node.topic, data?.note, ...data?.labels || []].join(' ').toLocaleLowerCase();
      if (!query || corpus.includes(query)) {
        const row = button(ctx, 'sheet', { text: true, caption: node.topic, icon: false,
          active: selected.has(node.id), click: () => ctx.jump(node.id) });
        row.style.setProperty('--level', Math.min(depth, 10));
        row.dataset.key = node.id;
        const item = element('div', 'outline-entry');
        item.dataset.key = node.id;
        const pencil = button(ctx, 'outlineEdit', { icon: 'edit', click: () => edit(ctx, node.id) });
        item.append(row, pencil);
        list.append(item);
      }
      node.children?.forEach(child => append(child, depth + 1));
    }
    append(ctx.book.sheet.root, 0);
    if (!list.childElementCount) list.append(element('p', 'empty', ctx.t('noResult')));
  }
  contextMenu(list, event => {
    const key = event.target.closest('[data-key]')?.dataset.key;
    if (!key) return;
    ctx.jump(key);
    const branch = !!ctx.topic().nodeObj.parent;
    menu(ctx, event, ['edit', 'add', branch && 'addSibling', 'note', 'labels', 'task', branch && 'remove']);
  });
  filter();
  input.oninput = filter;
  input.onkeydown = event => {
    if (event.key === 'Enter' && !event.isComposing) list.querySelector('button')?.click();
  };
  return [search, list];
}

function stats(ctx) {
  const topics = nodes(ctx.book.sheet.root);
  const counts = { topics: topics.length, characters: topics.reduce((n, node) => n + [...node.topic].length, 0),
    attachments: topics.reduce((n, node) => n + (node.files?.length || 0), 0), sheets: ctx.book.sheets.length };
  const content = element('div', 'keys');
  for (const [name, count] of Object.entries(counts)) {
    const row = element('div', '', ctx.t(name));
    row.append(element('strong', '', count));
    content.append(row);
  }
  modal(ctx, { key: 'stats', content });
}

const day = 86400000;
function taskRange(data) {
  const start = Date.parse(data.start || data.due) || Date.now();
  const end = Date.parse(data.due) || start + Math.max(0, (data.duration || 1) - 1) * day;
  return { ...data, start, end: Math.max(start, end) + day };
}

function gantt(ctx) {
  const tasks = new Map(ctx.book.sheet.marks.filter(item => item.start || item.due || item.progress != null
    || item.todo != null || item.duration).map(item => [item.id, taskRange(item)]));
  const content = element('div', 'timeline');
  if (!tasks.size) content.append(element('p', '', ctx.t('emptyTasks')));
  const first = Math.min(...[...tasks.values()].map(task => task.start));
  const last = Math.max(...[...tasks.values()].map(task => task.end));
  for (const node of nodes(ctx.book.sheet.root)) {
    const task = tasks.get(node.id);
    if (!task) continue;
    const row = button(ctx, 'task', { icon: false, className: 'task-row', click: () => {
      el('modal').close();
      ctx.jump(node.id);
      ctx.run('task');
    } });
    const progress = task.progress ?? (task.todo ? 100 : 0);
    const caption = element('span', '', node.topic);
    const dates = [task.start, task.end - day].map(date => new Date(date).toISOString().slice(0, 10));
    caption.append(element('small', '', [...new Set(dates)].join(' – ') + ' · ' + progress + '%'));
    const bar = element('div');
    bar.style.marginLeft = (task.start - first) / (last - first) * 100 + '%';
    bar.style.width = (task.end - task.start) / (last - first) * 100 + '%';
    bar.style.setProperty('--progress', progress + '%');
    row.append(caption, bar);
    content.append(row);
  }
  modal(ctx, { key: 'gantt', content });
}

export const outlineActions = ctx => ({ gantt: () => gantt(ctx), stats: () => stats(ctx) });
