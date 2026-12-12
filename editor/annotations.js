import { button, el, element, message, modal, promptText } from './ui';
import { controls, row } from './controls';
import { id, indexSheet, sheetName } from './workbook';
import { dash } from './connections';
import { webAddress } from './xmind';

function groupTopics(ctx, kind) {
  const selected = ctx.selected().map(topic => topic.nodeObj);
  const parent = selected[0].parent;
  let members = selected.map(node => node.id);
  if (kind === 'summary') {
    const side = ctx.topic().closest('.me-main');
    if (!parent || selected.some(topic => topic.parent !== parent)
      || ctx.selected().some(topic => topic.closest('.me-main') !== side)) return message(ctx, 'siblingsHint');
    const indices = selected.map(node => parent.children.indexOf(node));
    const items = parent.children.slice(Math.min(...indices), Math.max(...indices) + 1);
    if (items.some(item => ctx.map.findEle(item.id).closest('.me-main') !== side)) return message(ctx, 'siblingsHint');
    members = items.map(node => node.id);
  }
  const group = { kind, members, id: id(), label: ctx.t(kind) };
  if (kind === 'summary' && ctx.look.logic) {
    group.color = ctx.dark ? '#69d6ba' : '#07857b';
    group.fill = '#087970';
  }
  objectDialog(ctx, 'group', group);
}

function objectDialog(ctx, type, item) {
  const arrow = type === 'arrow';
  const list = arrow ? 'arrows' : 'groups';
  const existing = ctx.book.sheet[list].some(row => row.id === item.id);
  const key = arrow ? 'relation' : item.kind;
  const data = { label: item.label, color: item.color || item.style?.stroke || (arrow ? '#da6449' : ctx.look.accent),
    stroke: item.stroke || Object.keys(dash).find(k => dash[k] === item.style?.strokeDasharray) || 'solid',
    bidirectional: !!item.bidirectional, thickness: item.style?.strokeWidth || item.thickness || 2, fill: item.fill };
  const content = element('div', 'object-fields');
  const tools = controls(ctx, (name, value) => { data[name] = value; });
  const name = tools.input('label', data.label, { label: key, attributes: { required: true, maxLength: 512 } });
  content.append(name, row(ctx, 'color', tools.color('color', data.color)));
  content.append(row(ctx, 'stroke', tools.select('stroke', data.stroke, ['solid', 'dashed', 'dotted'])),
    row(ctx, 'thickness', tools.integer('thickness', data.thickness, 1, 10)));
  if (arrow) content.append(tools.toggle('bothWays', data.bidirectional));
  else content.append(row(ctx, 'fill', tools.color('fill', data.fill || data.color)));
  modal(ctx, { key, content, clear: existing ? () => removeObject(ctx, item.id) : undefined,
    submit: form => {
      const label = String(form.get('label')).trim();
      if (!label) return ctx.t(key);
      const next = arrow ? { ...item, label, bidirectional: data.bothWays ?? data.bidirectional,
        style: { stroke: data.color, labelColor: data.color, strokeWidth: data.thickness || 2,
          strokeDasharray: dash[data.stroke] } }
        : { ...item, label, color: data.color, fill: data.fill, stroke: data.stroke, thickness: data.thickness };
      ctx.change(({ sheet }) => {
        const index = sheet[list].findIndex(row => row.id === item.id);
        if (index < 0) sheet[list].push(next);
        else sheet[list][index] = next;
      }, { fit: true, object: existing ? (arrow ? 'a-' : 's-') + item.id : undefined });
    } });
}

function removeObject(ctx, key) {
  ctx.change(({ sheet }) => {
    sheet.arrows = sheet.arrows.filter(item => item.id !== key);
    sheet.groups = sheet.groups.filter(item => item.id !== key);
  });
}

function pickTarget(ctx, type) {
  const selected = ctx.selected();
  if (selected.length === 2) return ctx.connect(type, selected[0].nodeObj.id, selected[1].nodeObj.id);
  ctx.pending = { type, from: ctx.topic().nodeObj.id };
  ctx.updateSelection();
  if (innerWidth < 721) ctx.showPanel(null);
  message(ctx, type === 'relation' ? 'targetHint' : 'linkTarget', true);
}

function taskDialog(ctx) {
  const current = ctx.currentMark();
  const task = {};
  const tools = controls(ctx, (name, value) => { task[name] = value; });
  const content = element('div', 'object-fields');
  for (const key of ['start', 'due']) {
    const field = tools.input(key, current[key], { type: 'date' });
    content.append(row(ctx, key, field));
  }
  content.append(row(ctx, 'duration', tools.integer('duration', current.duration, 1, 36500)),
    row(ctx, 'progress', tools.integer('progress', current.progress, 0, 100)),
    row(ctx, 'priority', tools.integer('priority', current.priority, 1, 9)),
    tools.toggle('todo', current.todo ?? false));
  const fields = ['start', 'due', 'duration', 'progress', 'priority', 'todo'];
  modal(ctx, { key: 'task', content,
    clear: () => ctx.setMarks(Object.fromEntries(fields.map(key => [key, undefined]))),
    submit: form => {
      const start = form.get('start'), due = form.get('due');
      if (start && due && start > due) return ctx.t('invalidDate');
      Object.assign(task, { start: start || undefined, due: due || undefined, todo: form.has('todo') });
      for (const key of ['duration', 'progress', 'priority']) task[key] = Number(form.get(key)) || undefined;
      task.progress = form.get('progress') === '' ? undefined : Number(form.get('progress'));
      ctx.setMarks(task);
    } });
}

const symbols = {
  marker: '✅ ⭐ 🔥 🚩 ❗ ❓ 💡 🎯 📌 ❤️ ⚠️ ⏳ 🟢 🟠 🔴 ① ② ③ ④ ⑤ ⑥ ⑦ ⑧ ⑨',
  sticker: '🌱 🌻 🍀 🌳 ☀️ 🌙 ✨ 🌈 ⚡ 🎈 🧩 🎉 🚀 🗺️ 💎 🏆 🎓 🙌 👏 💪 💯 🤔 😊 🥳',
};

function symbolDialog(ctx, key) {
  const content = element('div', 'symbols');
  const field = key === 'marker' ? 'marker' : 'sticker';
  const set = value => { ctx.setMarks({ [field]: value }); el('modal').close(); };
  for (const caption of symbols[key].split(' ')) {
    content.append(button(ctx, key, { caption, icon: false, text: true,
      active: ctx.currentMark()[field] === caption, click: () => set(caption) }));
  }
  modal(ctx, { key, content, clear: () => set(undefined) });
}

function editField(ctx, key) {
  const data = ctx.currentMark();
  const options = {
    note: { multi: true, limit: 8192 }, callout: { multi: true, limit: 512 },
    labels: { description: ctx.t('labelsHint'), limit: 1024 },
    link: { description: ctx.t('linkHint'), limit: 2048 },
  };
  const clear = () => ctx.setMarks({ [key]: undefined });
  promptText(ctx, key, key === 'labels' ? data.labels?.join(', ') : data[key], {
    ...options[key], empty: true, clear: data[key] ? clear : undefined,
    submit: value => {
      if (!value) return clear();
      if (key === 'link') {
        if (!webAddress(value)) return ctx.t('linkHint');
        return ctx.setMarks({ link: value, target: undefined });
      }
      if (key === 'labels') {
        const labels = [...new Set(value.split(/[,，\n]/).map(s => s.trim()).filter(Boolean))];
        if (labels.some(item => item.length > 128)) return ctx.t('labelsHint');
        return ctx.setMarks({ labels });
      }
      ctx.setMarks({ [key]: value });
    },
  });
}

function follow(ctx, data) {
  if (data.target) {
    const sheet = ctx.book.sheets.find(sheet => indexSheet(sheet.root).topics.has(data.target));
    if (!sheet) return message(ctx, 'linkMissing');
    if (ctx.book.sheet !== sheet) ctx.activate(sheet.root.id);
    ctx.jump(data.target);
  } else if (data.link) {
    modal(ctx, { key: 'openLink', content: element('p', '', data.link), confirm: 'openLink',
      submit: () => ctx.post({ type: 'link', id: data.id, url: data.link }) });
  }
}

function linkSheet(ctx) {
  const content = element('div', 'file-options');
  for (const sheet of ctx.book.sheets) {
    if (sheet === ctx.book.sheet) continue;
    content.append(button(ctx, 'linkSheet', { icon: 'link', text: true, caption: sheetName(sheet, ctx.t),
      click: () => {
        ctx.setMarks({ target: sheet.root.id, link: undefined });
        el('modal').close();
      } }));
  }
  modal(ctx, { key: 'linkTo', content });
}

export function annotations(ctx) {
  ctx.object = (type, key) => {
    const items = type === 'arrow' ? ctx.book.sheet.arrows : ctx.book.sheet.groups;
    const item = items.find(entry => entry.id === key);
    if (item) objectDialog(ctx, type, item);
  };
  ctx.follow = data => follow(ctx, data);
  ctx.connect = (type, from, to) => {
    if (type === 'relation') objectDialog(ctx, 'arrow', { id: id(), from, to, label: ctx.t('relation') });
    else ctx.setMarks({ target: to, link: undefined }, [from]);
  };
  const handlers = {
    task: () => taskDialog(ctx),
    todo: () => ctx.setMarks({ todo: ctx.currentMark().todo == null ? false : undefined }),
    numbering: () => ctx.setMarks({ numbering: !ctx.currentMark().numbering }),
    relation: () => pickTarget(ctx, 'relation'),
    topicLink: () => pickTarget(ctx, 'topicLink'),
    linkSheet: () => linkSheet(ctx),
    unlink: () => ctx.setMarks({ target: undefined, link: undefined }),
    openLink: () => ctx.follow(ctx.currentMark()),
    openTopic: () => ctx.follow(ctx.currentMark()),
  };
  for (const key of ['summary', 'boundary', 'zone']) handlers[key] = () => groupTopics(ctx, key);
  for (const key of Object.keys(symbols)) handlers[key] = () => symbolDialog(ctx, key);
  for (const key of ['labels', 'note', 'link', 'callout']) handlers[key] = () => editField(ctx, key);
  return handlers;
}
