import { controls, group, row } from './controls';
import { button } from './ui';
import { dash } from './connections';

function setArrow(arrow, name, value) {
  if (name === 'bothWays') {
    arrow.bidirectional = value;
    return;
  }
  const style = arrow.style ??= {};
  if (name === 'color') style.stroke = style.labelColor = value;
  if (name === 'thickness') style.strokeWidth = value;
  if (name === 'stroke') style.strokeDasharray = dash[value];
}

export function annotationProperties(ctx) {
  const { currentArrow, currentSummary } = ctx.map;
  const target = currentArrow || currentSummary;
  const key = currentArrow ? 'relation' : 'summary';
  const list = currentArrow ? 'arrows' : 'groups';
  const id = target.id.slice(2);
  const data = ctx.book.sheet[list].find(row => row.id === id);
  if (!data) return [];
  const { color, integer, toggle, select } = controls(ctx, (name, value) => {
    ctx.change(({ sheet }) => {
      const item = sheet[list].find(row => row.id === id);
      if (currentArrow) setArrow(item, name, value);
      else item[name] = value;
    }, { object: target.id });
  });
  const style = data.style;
  const stroke = data.stroke || Object.keys(dash).find(name => dash[name] === style?.strokeDasharray);
  const title = button(ctx, 'edit', { text: true, caption: data.label || ctx.t(key), className: 'wide' });
  const clear = button(ctx, 'delete', { text: true, icon: 'remove', className: 'danger wide',
    click: () => ctx.run('remove') });
  const content = group(ctx, key, row(ctx, '', title),
    row(ctx, 'color', color('color', data.color || style?.stroke || ctx.look.accent)),
    row(ctx, 'thickness', integer('thickness', data.thickness || style?.strokeWidth || 2, 1, 10)),
    row(ctx, 'stroke', select('stroke', stroke || 'solid', Object.keys(dash))),
    currentSummary && row(ctx, 'fill', color('fill', data.fill || (ctx.dark ? '#202c30' : '#ffffff'))),
    currentArrow && toggle('bothWays', data.bidirectional),
    currentSummary && row(ctx, '', button(ctx, 'add', { text: true, className: 'wide' })));
  return [content, row(ctx, '', clear)];
}
