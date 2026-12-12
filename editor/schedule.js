import { mark } from './workbook';

const day = 86400000;
export const lastDay = Date.parse('9999-12-31') / day;
export const maxDuration = 36500;
const firstDay = Date.parse('0001-01-01') / day;
function dateNumber(value) {
  const result = Date.parse(value) / day;
  if (Number.isInteger(result) && result >= firstDay && result <= lastDay) return result;
}
export const calendarDate = value => new Date(value * day).toISOString().slice(0, 10);
export const taskFields = ['start', 'due', 'duration', 'progress', 'priority', 'todo', 'assignee',
  'predecessor', 'hideTask'];
export const isTask = item => !!(item && (item.start || item.due || item.duration || item.assignee
  || item.todo != null || item.progress != null || item.predecessor));
export const completion = task => task.progress ?? (task.todo ? 100 : 0);

function today() {
  const date = new Date();
  return Math.floor((date.getTime() - date.getTimezoneOffset() * 60000) / day);
}

// Use integer calendar days so time-zone and daylight-saving changes never shift the schedule.
export function taskRange(task, fallback = today()) {
  const duration = Math.max(1, Math.round(task.duration || 1));
  const due = dateNumber(task.due);
  const start = dateNumber(task.start) ?? (due == null ? fallback : due - duration + 1);
  const end = due ?? start + duration - 1;
  return { start, end, duration: end - start + 1 };
}

function scheduleOne(task, predecessor) {
  const after = predecessor ? taskRange(predecessor).end + 1 : undefined;
  const range = taskRange(task, after);
  const start = Math.max(after ?? range.start, range.start);
  const end = start + range.duration - 1;
  if (!Number.isInteger(start) || start < firstDay || end > lastDay || !(range.duration > 0)) return false;
  if (predecessor && (start !== range.start || !task.start || !task.due)) {
    task.start = calendarDate(start);
    task.due = calendarDate(end);
  }
  return true;
}

// Each task has at most one predecessor. A topological walk schedules successors in dependency order.
// Work only on a draft. If a cycle or invalid date is found, the whole edit is discarded.
function schedule(tasks) {
  const byId = new Map(tasks.map(item => [item.id, item]));
  const children = new Map(), ready = [];
  for (const task of tasks) {
    if (!byId.has(task.predecessor)) {
      delete task.predecessor;
      ready.push(task);
      continue;
    }
    if (!children.has(task.predecessor)) children.set(task.predecessor, []);
    children.get(task.predecessor).push(task);
  }
  for (const current of ready) {
    if (!scheduleOne(current, byId.get(current.predecessor))) return 'invalidDate';
    ready.push(...children.get(current.id) || []);
  }
  if (ready.length !== tasks.length) return 'taskCycle';
}

export function updateTasks(sheet, keys, patch) {
  for (const key of keys) {
    const task = mark(sheet, key);
    for (const [field, value] of Object.entries(patch)) {
      if (value == null || value === '') delete task[field];
      else task[field] = value;
    }
  }
  return schedule(sheet.marks.filter(isTask));
}

export function commitTasks(ctx, keys, patch) {
  let issue;
  ctx.change(({ sheet }) => {
    issue = updateTasks(sheet, keys, patch);
    return !issue;
  });
  if (issue) return ctx.t(issue);
}
