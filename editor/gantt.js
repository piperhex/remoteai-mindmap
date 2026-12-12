import { button, el, element, label, modal } from './ui';
import { nodes } from './workbook';
import { calendarDate, commitTasks, completion, isTask, lastDay, maxDuration, taskRange } from './schedule';

const percent = value => value + '%';
const clamp = (number, low, high) => Math.max(low, Math.min(number, high));

function slider(ctx, field, value, handle) {
  const control = label(element('span', 'timeline-handle ' + field), ctx.t(field));
  const min = field === 'duration' ? 1 : 0;
  const max = field === 'duration' ? maxDuration : 100;
  const bound = value => clamp(Math.round(value), min, max);
  control.tabIndex = 0;
  control.setAttribute('role', 'slider');
  control.setAttribute('aria-valuemin', String(min));
  control.setAttribute('aria-valuemax', String(max));
  control.setAttribute('aria-valuenow', String(value));
  control.onkeydown = e => {
    const sign = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: 1, ArrowDown: -1 }[e.key];
    if (!sign) return;
    e.preventDefault();
    handle.commit(bound(value + sign * (e.shiftKey ? 10 : 1)));
  };
  control.onpointerdown = e => {
    if (e.button) return;
    e.preventDefault();
    const step = handle.step();
    control.setPointerCapture(e.pointerId);
    const current = x => bound(value + (x - e.clientX) * step);
    control.onpointermove = event => handle.preview(current(event.clientX));
    control.onpointercancel = () => {
      handle.preview(value);
      control.onpointermove = control.onpointerup = control.onpointercancel = null;
    };
    control.onpointerup = event => {
      const next = current(event.clientX);
      control.onpointercancel();
      if (next !== value) handle.commit(next);
    };
  };
  return control;
}

function summary(task, duration, progress) {
  const dates = [task.start, task.start + duration - 1].map(calendarDate);
  return [...new Set(dates)].join(' – ') + ' · ' + percent(progress);
}

function taskBar(ctx, task, period, caption) {
  const track = element('div', 'timeline-track');
  const bar = element('div', 'timeline-bar');
  const fraction = 100 / period.span;
  const endLimit = lastDay - task.start + 1;
  const offset = (task.start - period.first) * fraction;
  bar.style.left = percent(offset);
  const draw = (length, progress) => {
    const duration = Math.min(length, endLimit);
    caption.textContent = summary(task, duration, progress);
    bar.style.width = percent(Math.min(duration * fraction, 100 - offset));
    bar.style.setProperty('--progress', percent(progress));
  };
  draw(task.duration, task.progress);
  bar.append(slider(ctx, 'progress', task.progress, {
    preview: value => draw(task.duration, value),
    step: () => 100 / Math.max(1, bar.getBoundingClientRect().width),
    commit: progress => change(ctx, task.id, { progress }),
  }), slider(ctx, 'duration', task.duration, {
    preview: value => draw(value, task.progress),
    step: () => period.span / Math.max(1, track.getBoundingClientRect().width),
    commit: value => {
      const duration = Math.min(value, endLimit);
      change(ctx, task.id, { start: calendarDate(task.start), due: calendarDate(task.start + duration - 1), duration });
    },
  }));
  track.append(bar);
  return track;
}

function change(ctx, key, patch) {
  const error = commitTasks(ctx, [key], patch);
  if (error) {
    el('modal').querySelector('[role=alert]').textContent = error;
    return;
  }
  const top = el('modal').querySelector('.modal-body').scrollTop;
  gantt(ctx);
  const body = el('modal').querySelector('.modal-body');
  body.scrollTop = top;
  const field = patch.progress == null ? 'duration' : 'progress';
  body.querySelector('[data-key="' + key + '"] .' + field)?.focus({ preventScroll: true });
}

function taskRow(ctx, topic, task, period) {
  const row = element('div', 'task-row');
  row.dataset.key = topic.id;
  const name = button(ctx, 'task', { caption: topic.topic, text: true, icon: false, click: () => {
    el('modal').close();
    ctx.jump(topic.id);
    ctx.run('task');
  } });
  if (task.assignee) name.append(element('span', 'owner', task.assignee));
  const dates = element('small');
  row.append(name, dates, taskBar(ctx, task, period, dates));
  return row;
}

export function gantt(ctx) {
  const { sheet } = ctx.book;
  const tasks = new Map(sheet.marks.filter(isTask).map(item => {
    const { id, assignee } = item;
    return [id, { id, assignee, ...taskRange(item), progress: completion(item) }];
  }));
  const content = element('div', 'timeline');
  if (!tasks.size) content.append(element('p', 'empty', ctx.t('emptyTasks')));
  const first = Math.min(...[...tasks.values()].map(task => task.start));
  const last = Math.max(...[...tasks.values()].map(task => task.end));
  const span = last - first + 1;
  for (const node of nodes(sheet.root)) {
    const task = tasks.get(node.id);
    if (task) content.append(taskRow(ctx, node, task, { first, span }));
  }
  modal(ctx, { key: 'gantt', content, description: tasks.size ? ctx.t('ganttHint') : undefined });
}
