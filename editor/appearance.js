import MindElixir from '../src/index';
import { decorateTopic } from './thumbnails';
import { indexSheet, nodes } from './workbook';
import { element, button } from './ui';
import { equation, illustration } from './media';

import { palettes } from './palette';
const fonts = {
  system: 'system-ui, sans-serif', serif: 'Georgia, serif', mono: 'ui-monospace, monospace',
  sans: 'Arial, sans-serif', rounded: 'ui-rounded, "Arial Rounded MT Bold", system-ui, sans-serif',
};
const radii = { round: '.42em', box: '0', pill: '4em', ellipse: '50%', line: '0', none: '0' };

export function appearance(sheet, dark) {
  const { canvas, layout } = sheet;
  const logic = layout === 'left' || layout === 'right';
  const palette = canvas.palette || (logic ? 'azure' : 'jade');
  const [primary, main, ...rainbow] = palettes[palette];
  const accent = dark && !canvas.background ? rainbow[0] : primary;
  const ink = canvas.background && lightness(canvas.background) < 130 ? '#fafafa' : '#18202a';
  return { palette, primary, main, accent, rainbow, logic, dots: canvas.grid ?? !logic,
    ink: canvas.background ? ink : 'var(--ink)',
    background: canvas.background || (logic ? 'var(--surface)' : 'var(--canvas)'),
    font: fonts[canvas.font || 'system'], gap: (canvas.compact ? 0.55 : 1) * (canvas.spacing ?? 1),
  };
}

function lightness(color) {
  const channels = color.slice(1).match(/../g).map(n => parseInt(n, 16));
  return channels[0] * .299 + channels[1] * .587 + channels[2] * .114;
}

export function contrastText(color) {
  return lightness(color) > 148 ? '#15212c' : '#ffffff';
}

export function themeFor(look, dark) {
  const base = dark ? MindElixir.DARK_THEME : MindElixir.THEME;
  return { ...base, palette: look.rainbow, cssVar: {
    ...base.cssVar, '--bgcolor': 'transparent', '--root-bgcolor': look.primary, '--color': look.ink,
    '--root-radius': '.42em', '--main-radius': '.48em', '--selected': '#2aa6fa', '--map-padding': '1.4rem',
    '--main-gap-x': Math.max(2, (look.logic ? 6.3 : 4.2) * look.gap) + 'rem',
    '--node-gap-x': Math.max(1.1, 1.8 * look.gap) + 'rem',
    '--main-gap-y': (look.logic ? 2.25 : 1.55) * look.gap + 'rem', '--node-gap-y': .65 * look.gap + 'rem',
    '--main-color': look.logic ? '#ffffff' : 'var(--ink)',
    '--main-bgcolor': look.logic ? look.main : 'var(--surface)',
    '--main-border': look.logic ? '0 solid transparent' : '1px solid var(--line)',
  } };
}

export function topicStyle(style = {}) {
  const css = {};
  if (style.font) css.fontFamily = fonts[style.font];
  if (style.size) css.fontSize = style.size / 14 + 'rem';
  if (style.weight) css.fontWeight = String(style.weight);
  if (style.text) css.color = style.text;
  if (style.italic) css.fontStyle = 'italic';
  if (style.align) css.textAlign = style.align;
  if (style.transform) css.textTransform = style.transform;
  const decorations = [style.underline && 'underline', style.strike && 'line-through'];
  if (decorations.some(Boolean)) css.textDecoration = decorations.filter(Boolean).join(' ');
  if (style.width) {
    css.width = style.width + 'px';
    css.maxWidth = 'none';
    css.minWidth = '3.2em';
  }
  if (style.shape) css.borderRadius = radii[style.shape];
  if (style.fill) {
    css.backgroundColor = style.fill;
    css.color ??= contrastText(style.fill);
  }
  if (style.outline || style.borderWidth != null || style.border) {
    const line = style.border || 'solid';
    css.border = [style.borderWidth ?? 1, 'px ', line, ' ', style.outline || 'currentColor'].join('');
  }
  if (style.transparent || ['none', 'line'].includes(style.shape)) {
    css.backgroundColor = 'transparent';
    css.color = style.text || 'var(--map-ink)';
    css.boxShadow = 'none';
  }
  if (['none', 'line'].includes(style.shape)) css.border = 'none';
  if (style.shape === 'line') css.borderBottom = '2px solid ' + (style.outline || 'currentColor');
  return css;
}

export function prepareTopic(root, sheet) {
  const marks = new Map(sheet.marks.map(mark => [mark.id, mark]));
  const tree = decorateTopic(root);
  for (const node of nodes(tree)) {
    const data = marks.get(node.id);
    if (!data) continue;
    node.style = topicStyle(data.style);
    const icons = [data.marker, data.priority && String(data.priority) + '!', data.note && !sheet.canvas.notes && '✎'];
    node.icons = [...(node.icons || []), ...icons.filter(Boolean)];
    const task = [data.start, data.due].filter(Boolean).join(' – ');
    const details = data.hideTask ? [] : [data.assignee, task, data.progress != null && data.progress + '%'];
    node.tags = [...new Set([...(data.labels || []), ...details].filter(Boolean))];
  }
  return tree;
}

export function summaries(sheet, root) {
  const { parents } = indexSheet(root);
  return sheet.groups.flatMap(group => {
    if (group.kind !== 'summary') return [];
    const parent = parents.get(group.members[0]);
    if (!parent) return [];
    const indices = group.members.map(id => parent.children.findIndex(child => child.id === id)).filter(i => i >= 0);
    if (!indices.length) return [];
    const color = group.color || 'var(--map-ink)';
    const labelColor = group.fill ? contrastText(group.fill) : color;
    return [{ id: group.id, label: group.label, parent: parent.id, start: Math.min(...indices),
      end: Math.max(...indices), style: { labelColor, stroke: color } }];
  });
}

function badges(ctx, topic, mark) {
  if (mark.todo != null) {
    const check = button(ctx, 'todo', { icon: 'check', className: 'topic-check', active: mark.todo,
      click: () => ctx.setMarks({ todo: !mark.todo }, [mark.id]) });
    topic.prepend(check);
  }
  if (mark.link || mark.target) {
    topic.append(button(ctx, 'openLink', { icon: 'link', className: 'topic-link',
      click: () => ctx.follow(mark) }));
  }
  if (mark.sticker) topic.prepend(element('span', 'sticker', mark.sticker));
  if (mark.illustration) topic.prepend(illustration(mark.illustration));
  if (mark.equation) topic.append(equation(mark.equation));
  if (mark.callout) topic.append(element('span', 'callout', mark.callout));
  if (mark.note && ctx.book.sheet.canvas.notes) topic.append(element('span', 'topic-note', mark.note));
}

// Use native layout for measuring glyphs, including fallback fonts, then size siblings together.
export function decorateNodes(ctx) {
  const { map } = ctx;
  const sheet = ctx.book.sheet;
  const byId = new Map(sheet.marks.map(mark => [mark.id, mark]));
  const lengths = new Map(), visible = [...map.nodes.querySelectorAll('.me-tpc')];
  for (const topic of visible) {
    const node = topic.nodeObj;
    const handle = topic.nextElementSibling;
    if (handle?.classList.contains('me-epd')) {
      handle.title = ctx.t(node.expanded === false ? 'unfold' : 'fold');
      handle.textContent = node.expanded === false ? String(nodes(node).length - 1) : '';
    }
    const mark = byId.get(node.id);
    topic.querySelectorAll(':scope > .decoration').forEach(child => child.remove());
    if (sheet.canvas.equalWidth && !mark?.style?.width) topic.style.width = '';
    if (mark) {
      badges(ctx, topic, mark);
      for (const child of topic.children) {
        if (!child.matches('.text,.tags,.icons,img,.insert-preview,.quick-add,.resize-topic')) {
          child.classList.add('decoration');
        }
      }
    }
    if (node.parent && byId.get(node.parent.id)?.numbering) {
      const order = node.parent.children.indexOf(node) + 1;
      topic.prepend(element('span', 'decoration order', order + '. '));
    }
    if (node.parent === map.nodeData) {
      const wrapper = topic.closest('.me-wrapper');
      const floating = mark?.x != null && mark?.y != null;
      wrapper.classList.toggle('floating', floating);
      wrapper.classList.toggle('movable', !!sheet.canvas.freeLayout && !floating);
      if (!floating) {
        wrapper.style.left = sheet.canvas.freeLayout ? (mark?.offsetX || 0) + 'px' : '';
        wrapper.style.top = sheet.canvas.freeLayout ? (mark?.offsetY || 0) + 'px' : '';
      }
    }
  }
  if (sheet.canvas.equalWidth) {
    for (const topic of visible) {
      const key = topic.nodeObj.parent?.id;
      lengths.set(key, Math.max(lengths.get(key) || 0, topic.offsetWidth));
    }
    for (const topic of visible) {
      if (!byId.get(topic.nodeObj.id)?.style?.width) topic.style.width = lengths.get(topic.nodeObj.parent?.id) + 'px';
    }
  }
  return { visible, byId };
}
