import { palettes } from './palette';
import { element } from './ui';

const width = 540, height = 338;

function title(ctx, text, max) {
  const letters = Array.from(text);
  if (ctx.measureText(text).width <= max) return text;
  while (letters.length && ctx.measureText(letters.join('') + '…').width > max) letters.pop();
  return letters.join('') + '…';
}

function topic(ctx, text, box, color) {
  const { x, y, w, h } = box;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x - w / 2, y - h / 2, w, h, Math.min(16, h / 5));
  else ctx.rect(x - w / 2, y - h / 2, w, h);
  ctx.fillStyle = color;
  ctx.fill();
  const size = Math.round(h * .45), max = w * .88;
  const font = px => '600 ' + Math.round(px) + 'px system-ui, sans-serif';
  ctx.font = font(size);
  const measured = ctx.measureText(text).width;
  if (measured > max) ctx.font = font(Math.max(size * .72, size * (max - 2) / measured));
  ctx.fillStyle = '#fff';
  ctx.fillText(title(ctx, text, max), x, y);
}

function link(ctx, from, to, down) {
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  const x = (from.x + to.x) / 2, y = (from.y + to.y) / 2;
  if (down) ctx.bezierCurveTo(from.x, y, to.x, y, to.x, to.y);
  else ctx.bezierCurveTo(x, from.y, x, to.y, to.x, to.y);
  ctx.stroke();
}

function drawLevel(ctx, items, root, options) {
  if (!items.length) return;
  const { down, direction, primary, branch, ink } = options;
  const step = (down ? width - 28 : height - 22) / items.length;
  const h = down ? 44 : Math.min(43, step * .75);
  const middle = (items.length - 1) / 2;
  for (const [i, item] of items.entries()) {
    ctx.strokeStyle = primary;
    const offset = (i - middle) * step;
    const box = down ? { x: root.x + offset, y: 236, w: Math.min(162, step - 8), h }
      : { x: root.x + 185 * direction, y: root.y + offset, w: 142, h };
    link(ctx, root, box, down);
    if (options.details) drawLeaves(ctx, item.children, box, { direction, ink, step });
    topic(ctx, item.text, box, branch);
  }
}

function drawLeaves(ctx, children, box, options) {
  if (!children.length) return;
  const { direction, ink, step } = options;
  const dy = Math.min(33, (step - 4) / children.length);
  if (dy < 17) return;
  for (const [i, child] of children.entries()) {
    const x = box.x + 157 * direction;
    const y = box.y + (i - (children.length - 1) / 2) * dy;
    link(ctx, box, { x: x - 56 * direction, y }, false);
    ctx.fillStyle = ink;
    ctx.font = '500 ' + Math.min(19, dy * .7) + 'px system-ui, sans-serif';
    ctx.fillText(title(ctx, child, 112), x + 6 * direction, y);
  }
}

// A compact diagram is available immediately for old workbooks and files synchronized on a new device.
// The host replaces it with a local image of the actual rendered sheet once available.
export function drawCover(host, data, dark) {
  const canvas = element('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 3;
  const { children, layout } = data;
  const down = layout === 'down', both = layout === 'both';
  const [primary, branch] = palettes[data.palette] || (both || down ? palettes.jade : palettes.azure);
  const center = { x: width / 2, y: height / 2 };
  host.replaceChildren(canvas);
  if (!children.length) return topic(ctx, data.text, { ...center, w: 448, h: 174 }, primary);
  const root = { ...center, w: 156, h: 64 };
  const details = !down && !both;
  if (down) root.y = 78;
  if (details) root.x = layout === 'right' ? 98 : width - 98;
  const options = { primary, branch, down, details, ink: dark ? '#e8f0ef' : '#203436' };
  if (both) {
    const side = (item, i) => item.direction ?? Number(i >= children.length / 2);
    drawLevel(ctx, children.filter((item, i) => !side(item, i)), root, { ...options, direction: -1 });
    drawLevel(ctx, children.filter(side), root, { ...options, direction: 1 });
  } else drawLevel(ctx, children, root, { ...options, direction: layout === 'left' ? -1 : 1 });
  topic(ctx, data.text, root, primary);
}
