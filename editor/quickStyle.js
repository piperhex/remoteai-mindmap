import { button, element } from './ui';
import { group, row } from './controls';
import { copy, indexSheet, mark, nodes } from './workbook';

const presets = {
  important: { fill: '#b52f3b', text: '#ffffff', weight: 700, shape: 'round' },
  highlight: { fill: '#ffe597', text: '#402c08', weight: 600, shape: 'round' },
  muted: { fill: '#edf0f3', text: '#515d6f', weight: 400, shape: 'round' },
};

function depth(node, parents) {
  let level = 0;
  for (let cursor = parents.get(node.id); cursor; cursor = parents.get(cursor.id)) level++;
  return level;
}

export function updateStyle(sheet, key, action) {
  const { topics, parents } = indexSheet(sheet.root);
  const source = topics.get(key);
  if (!source) return false;
  const level = depth(source, parents);
  const targets = action === 'styleBelow' ? nodes(source).slice(1) :
    [...topics.values()].filter(node => node !== source && depth(node, parents) === level);
  if (!targets.length) return false;
  const style = copy(sheet.marks.find(item => item.id === key)?.style || {});
  // A manually resized topic keeps its own width when the surrounding style changes.
  delete style.width;
  for (const topic of targets) {
    const item = mark(sheet, topic.id);
    item.style = { ...style, width: item.style?.width };
  }
}

export function styleChoices(ctx) {
  const topic = ctx.topic().nodeObj;
  const options = Object.keys(presets);
  if (topic.parent) options.push('styleLevel');
  if (topic.children?.length) options.push('styleBelow');
  return options;
}

export function quickStylePanel(ctx) {
  const strip = element('div', 'preset-styles');
  for (const [action, style] of Object.entries(presets)) {
    const item = button(ctx, action, { text: true, icon: false });
    item.style.setProperty('--fill', style.fill);
    item.style.setProperty('--text', style.text);
    strip.append(item);
  }
  const rows = styleChoices(ctx).filter(key => !presets[key]).map(action =>
    row(ctx, '', button(ctx, action, { text: true, icon: false, className: 'wide' })));
  return group(ctx, 'quickStyle', strip, ...rows);
}

export function styleActions(ctx) {
  const actions = {};
  for (const [action, style] of Object.entries(presets)) {
    actions[action] = () => ctx.style({ ...style, transparent: false, borderWidth: 0 });
  }
  for (const action of ['styleLevel', 'styleBelow']) {
    actions[action] = () => {
      const key = ctx.topic().nodeObj.id;
      ctx.change(({ sheet }) => updateStyle(sheet, key, action));
    };
  }
  return actions;
}
