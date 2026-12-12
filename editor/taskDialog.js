import { element, modal } from './ui';
import { controls, row } from './controls';
import { nodes } from './workbook';
import { calendarDate, commitTasks, isTask, lastDay, maxDuration, taskFields, taskRange } from './schedule';

function scheduleInputs(ctx, tools, task, content) {
  const date = name => tools.input(name, task[name], { type: 'date',
    attributes: { min: '0001-01-01', max: '9999-12-31' } });
  const start = date('start'), due = date('due');
  const duration = tools.integer('duration', task.duration, 1, maxDuration);
  const syncEnd = () => {
    if (!start.value || !duration.value || !duration.validity.valid) return;
    const range = taskRange({ start: start.value, duration: duration.valueAsNumber });
    if (range.end <= lastDay) due.value = calendarDate(range.end);
  };
  const syncDuration = () => {
    if (!start.value || !due.value) return;
    const range = taskRange({ start: start.value, due: due.value });
    duration.value = range.duration > 0 && range.duration <= maxDuration ? String(range.duration) : '';
  };
  start.addEventListener('change', () => duration.value ? syncEnd() : syncDuration());
  due.addEventListener('change', syncDuration);
  duration.addEventListener('change', syncEnd);
  content.append(row(ctx, 'start', start), row(ctx, 'due', due), row(ctx, 'duration', duration));
}

function dependencyInputs(ctx, tools, task, content) {
  const selected = new Set(ctx.keys());
  const { sheet } = ctx.book;
  const tasks = new Map(sheet.marks.filter(isTask).map(item => [item.id, item]));
  const sources = nodes(sheet.root).filter(node => tasks.has(node.id) && !selected.has(node.id));
  if (!sources.length && !task.predecessor) return;
  const choices = [['', ctx.t('none')], ...sources.map(node => [node.id, node.topic])];
  const input = tools.select('predecessor', task.predecessor || '', choices);
  const hint = element('p', 'after-task', ctx.t('afterTask'));
  hint.hidden = !input.value;
  input.onchange = () => {
    hint.hidden = !input.value;
    if (input.value) previewDates(content, tasks.get(input.value));
  };
  content.append(row(ctx, 'predecessor', input), hint);
}

function previewDates(content, predecessor) {
  const start = content.querySelector('[name=start]');
  const due = content.querySelector('[name=due]');
  const duration = content.querySelector('[name=duration]');
  const after = taskRange(predecessor).end + 1;
  const range = taskRange({ start: start.value, due: due.value, duration: duration.valueAsNumber }, after);
  if (range.duration < 1 || range.start >= after && start.value) return;
  const end = after + range.duration - 1;
  if (end > lastDay) return;
  start.value = calendarDate(after);
  due.value = calendarDate(end);
}

function values(form) {
  const patch = { todo: form.has('todo'), start: form.get('start'), due: form.get('due'),
    hideTask: form.has('hideTask') || undefined, assignee: String(form.get('assignee')).trim(),
    predecessor: form.get('predecessor') };
  for (const key of ['duration', 'progress', 'priority']) {
    patch[key] = form.get(key) === '' ? undefined : Number(form.get(key));
  }
  return patch;
}

export function taskDialog(ctx) {
  const current = ctx.currentMark();
  const tools = controls(ctx, () => {});
  const content = element('div', 'object-fields');
  scheduleInputs(ctx, tools, current, content);
  content.append(row(ctx, 'progress', tools.integer('progress', current.progress, 0, 100)),
    row(ctx, 'priority', tools.integer('priority', current.priority, 1, 9)),
    row(ctx, 'assignee', tools.input('assignee', current.assignee, { attributes: { maxLength: 100 } })));
  dependencyInputs(ctx, tools, current, content);
  content.append(tools.toggle('todo', current.todo ?? false), tools.toggle('hideTask', current.hideTask));
  const keys = ctx.keys();
  modal(ctx, { key: 'task', content,
    clear: () => commitTasks(ctx, keys, Object.fromEntries(taskFields.map(key => [key, undefined]))),
    submit: form => commitTasks(ctx, keys, values(form)) });
}
