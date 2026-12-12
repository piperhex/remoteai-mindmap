import { button, element, label, modal, promptText } from './ui';
import { nodes } from './workbook';
import { gantt } from './gantt';
import { controls } from './controls';
import { completion, isTask } from './schedule';
import { bindOutline, bindRow, editRow, focusRow } from './outlineEditing';

function replaceTopics(ctx) {
  const search = ctx.search?.trim();
  if (!search) return;
  const visible = new Set([...document.querySelectorAll('.outline-entry')].map(row => row.dataset.key));
  const pattern = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
  promptText(ctx, 'replaceAll', '', { description: ctx.t('replacement'), empty: true, confirm: 'replace',
    submit: value => {
      const entries = new Map();
      for (const node of nodes(ctx.book.sheet.root)) {
        if (!visible.has(node.id)) continue;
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


const filters = {
  allTopics: () => true,
  note: item => !!item?.note,
  marker: item => !!item?.marker,
  labels: item => !!item?.labels?.length,
  priority: item => !!item?.priority,
  task: isTask,
  completed: item => isTask(item) && completion(item) === 100,
  incomplete: item => isTask(item) && completion(item) < 100,
  attachments: (_, node) => !!node.files?.length,
};

function addResult(ctx, node, depth) {
  const row = button(ctx, 'sheet', { text: true, caption: node.topic, icon: false,
    active: ctx.keys().includes(node.id), click: () => {
      ctx.jump(node.id);
      focusRow(node.id);
    } });
  row.style.setProperty('--level', Math.min(depth, 10));
  row.dataset.key = node.id;
  bindRow(ctx, row, node.id);
  const item = element('div', 'outline-entry');
  item.dataset.key = node.id;
  const pencil = button(ctx, 'outlineEdit', { icon: 'edit', click: () => editRow(ctx, node.id) });
  item.append(row, pencil);
  return item;
}

export function outline(ctx) {
  const input = label(element('input'), ctx.t('search'));
  input.id = 'find';
  input.type = 'search';
  input.placeholder = ctx.t('search');
  input.value = ctx.search || '';
  const search = element('div', 'outline-search');
  const replace = button(ctx, 'replaceAll', { text: true, icon: false, click: () => replaceTopics(ctx) });
  const select = controls(ctx, (_, value) => { ctx.filter = value; filter(); })
    .select('filterTopics', ctx.filter || 'allTopics', Object.keys(filters));
  search.append(input, replace, select, element('small', 'outline-help', ctx.t('outlineKeys')));
  const list = element('div', 'outline');
  const marks = new Map(ctx.book.sheet.marks.map(item => [item.id, item]));
  function filter() {
    ctx.search = input.value;
    const query = ctx.search.trim().toLocaleLowerCase();
    replace.hidden = !query;
    list.replaceChildren();
    const accepts = filters[ctx.filter] || filters.allTopics;
    function append(node, depth) {
      const data = marks.get(node.id);
      const corpus = [node.topic, data?.note, data?.assignee, data?.marker, ...data?.labels || []]
        .join(' ').toLocaleLowerCase();
      if (accepts(data, node) && (!query || corpus.includes(query))) list.append(addResult(ctx, node, depth));
      node.children?.forEach(child => append(child, depth + 1));
    }
    append(ctx.book.sheet.root, 0);
    if (!list.childElementCount) list.append(element('p', 'empty', ctx.t('noResult')));
  }
  bindOutline(ctx, list);
  filter();
  input.oninput = filter;
  input.onkeydown = event => {
    if (event.isComposing) return;
    if (event.key === 'Enter') list.querySelector('button')?.click();
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      list.querySelector('button')?.focus();
    }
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

export const outlineActions = ctx => ({ gantt: () => gantt(ctx), stats: () => stats(ctx) });
