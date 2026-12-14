import { getOffsetLT } from '../src/utils/index';
import { createPath, svgNS } from '../src/utils/svg';
import { decorateNodes } from './appearance';
import { element, label } from './ui';
import { layoutSummaries } from './summaryTopics';
import { routeRelationships } from './relationshipRoutes';

export const dash = { solid: 'none', dashed: '6 4', dotted: '2 3' };

function rect(root, element) {
  const { offsetLeft: x, offsetTop: y } = getOffsetLT(root, element);
  return { x, y, w: element.offsetWidth, h: element.offsetHeight };
}

export function pathBetween(parent, child, route) {
  const { direction } = child;
  const down = direction === 'down', left = direction === 'left';
  const x = down ? parent.y + parent.h : parent.x + (left ? 0 : parent.w);
  const y = down ? parent.x + parent.w / 2 : parent.y + parent.h * (parent.underline ? 1 : .5);
  const u = down ? child.y : child.x + (left ? child.w : 0);
  const v = down ? child.x + child.w / 2 : child.y + child.h * (child.underline ? 1 : .5);
  const pt = (a, b) => down ? b + ',' + a : a + ',' + b;
  const mid = (x + u) / 2;
  const tail = child.underline ? 'H' + (left ? child.x : child.x + child.w) : '';
  const start = 'M' + pt(x, y), end = pt(u, v) + tail;
  if (route === 'straight' || Math.abs(y - v) < 1) return start + 'L' + end;
  if (route === 'arc') return start + 'Q' + pt(mid, v) + ' ' + end;
  if (route === 'elbow') return start + 'L' + pt(mid, y) + ' ' + pt(mid, v) + ' ' + end;
  if (route === 'step') {
    const r = Math.min(12, Math.abs(y - v) / 2, Math.abs(mid - x));
    const a = r * Math.sign(u - x), b = r * Math.sign(v - y);
    return start + 'L' + pt(mid - a, y) + 'Q' + pt(mid, y) + ' ' + pt(mid, y + b) + 'L' + pt(mid, v - b)
      + 'Q' + pt(mid, v) + ' ' + pt(mid + a, v) + 'L' + end;
  }
  const inset = (u - x) * .18;
  return start + 'L' + pt(x + inset, y) + 'C' + pt(mid, y) + ' ' + pt(mid, v) + ' ' + pt(u - inset, v) + 'L' + end;
}

function endpoint(style, color, defs) {
  const key = 'end-' + style.end + color.slice(1);
  if (defs.querySelector('#' + key)) return key;
  const marker = document.createElementNS(svgNS, 'marker');
  const shape = document.createElementNS(svgNS, 'path');
  for (const [name, value] of Object.entries({ markerWidth: 7, markerHeight: 7, refX: 6, refY: 3, orient: 'auto' })) {
    marker.setAttribute(name, String(value));
  }
  marker.id = key;
  const paths = { square: 'M1 1H6V5H1Z', arrow: 'M0 0 6 3 0 6 1 3Z', dot: 'M6 3a2.5 2.5 0 1 0 0 .1Z' };
  shape.setAttribute('d', paths[style.end]);
  shape.setAttribute('fill', color);
  marker.append(shape);
  defs.append(marker);
  return key;
}

function drawLines(ctx, geometry, byId) {
  const { sheet } = ctx.book, { map, look } = ctx;
  const defs = document.createElementNS(svgNS, 'defs');
  const result = document.createDocumentFragment();
  const settings = new Map([[map.nodeData.id, { ...sheet.canvas, ...byId.get(map.nodeData.id)?.style }]]);
  const colors = new Map();
  let sequence = 0;
  for (const [key, box] of geometry) {
    const { node, direction } = box;
    if (!node.parent) continue;
    const parent = node.parent.id;
    const style = { ...settings.get(parent), ...byId.get(key)?.style };
    settings.set(key, style);
    const rainbow = style.rainbow ?? !look.logic;
    const branch = colors.get(parent) || look.rainbow[sequence++ % look.rainbow.length];
    const color = style.branchColor || (rainbow ? branch : look.accent);
    colors.set(key, color);
    if (box.free) continue;
    const styleHere = byId.get(key)?.style;
    const nested = node.parent !== map.nodeData || box.source;
    box.underline = look.logic && nested && !styleHere?.shape && !styleHere?.fill && !styleHere?.outline;
    const route = style.route || (direction === 'down' || box.underline ? 'step' : 'curve');
    const d = pathBetween(box.source || geometry.get(parent), box, route);
    const path = createPath(d, color, String(style.thickness ?? 2));
    box.line = path;
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-dasharray', dash[style.stroke] || 'none');
    if (style.end && style.end !== 'none') {
      path.setAttribute('marker-end', 'url(#' + endpoint(style, color, defs) + ')');
    }
    result.append(path);
  }
  map.lines.replaceChildren(defs, result);
  return colors;
}

function region(ctx, group, geometry) {
  const boxes = group.members.map(key => geometry.get(key)?.bounds).filter(Boolean);
  if (!boxes.length) return;
  const left = Math.min(...boxes.map(b => b.x)), right = Math.max(...boxes.map(b => b.x + b.w));
  const top = Math.min(...boxes.map(b => b.y)), bottom = Math.max(...boxes.map(b => b.y + b.h));
  const zone = group.kind === 'zone';
  const frame = element('div', 'map-region ' + group.kind);
  frame.dataset.group = group.id;
  const color = group.color || ctx.look.accent;
  Object.assign(frame.style, { left: left - 10 + 'px', width: right - left + 20 + 'px',
    top: top - 12 + 'px', height: bottom - top + 24 + 'px',
    borderColor: color, borderStyle: group.stroke || (zone ? 'solid' : 'dashed'),
    borderWidth: (group.thickness || 1.5) + 'px',
    backgroundColor: (group.fill || color) + (zone ? '14' : '09') });
  const title = label(element('button', '', group.label), group.label);
  title.style.color = color;
  title.dataset.group = group.id;
  title.onclick = () => ctx.object('group', group.id);
  frame.append(title);
  ctx.map.nodes.append(frame);
}

function positionFree(map, byId) {
  const root = map.nodes.querySelector('.me-root');
  const x = root.offsetLeft + root.offsetWidth / 2, y = root.offsetTop + root.offsetHeight / 2;
  for (const wrapper of map.nodes.querySelectorAll('.floating')) {
    const topic = wrapper.querySelector('.me-tpc');
    const mark = byId.get(topic.nodeObj.id);
    wrapper.style.left = x + mark.x + 'px';
    wrapper.style.top = y + mark.y + 'px';
  }
}

function measurements(map, visible, sources) {
  const boxes = new Map();
  for (const topic of visible) {
    const node = topic.nodeObj;
    const wrapper = topic.closest('.me-wrapper') || topic;
    const left = !!topic.closest('.lhs');
    const direction = map.direction === 3 ? 'down' : left ? 'left' : 'right';
    if (topic.closest('.summary-child[hidden]')) continue;
    boxes.set(node.id, { node, topic, direction, free: wrapper.classList.contains('floating'),
      source: sources.get(node.id),
      ...rect(map.nodes, topic), bounds: rect(map.nodes, wrapper) });
  }
  return boxes;
}

// Mind Elixir calls linkDiv after each layout, text edit, fold and drag. Measure rendered boxes once
// so custom connectors, floating branches, groups and the built-in relationship handles share coordinates.
export function drawConnections(ctx) {
  const { map } = ctx;
  map.nodes.querySelectorAll('.map-region').forEach(frame => frame.remove());
  const { visible, byId } = decorateNodes(ctx);
  positionFree(map, byId);
  map.labelContainer.replaceChildren();
  const sources = layoutSummaries(ctx, visible, dash);
  const geometry = measurements(map, visible, sources);
  ctx.geometry = geometry;
  const colors = drawLines(ctx, geometry, byId);
  routeRelationships(map, ctx.book.sheet, geometry);
  map.renderArrow();
  if (ctx.book.sheet.canvas.followColor) {
    for (const group of map.arrowSvg.querySelectorAll('g[data-linkid]')) {
      const color = colors.get(group.arrowObj.from) || ctx.look.accent;
      group.querySelectorAll('path:not([stroke="transparent"])').forEach(path => path.setAttribute('stroke', color));
    }
  }
  for (const group of ctx.book.sheet.groups) {
    if (group.kind !== 'summary') region(ctx, group, geometry);
  }
  map.bus.fire('linkDiv');
}

export function diagramBounds(map) {
  const selectors = '.me-tpc, .svg-label, .map-region, .map-region > button, .topiclinks g[data-linkid], .summary g';
  return [...map.nodes.querySelectorAll(selectors)]
    .map(item => item.getBoundingClientRect()).filter(rect => rect.width && rect.height);
}

export function fit(ctx) {
  const { map } = ctx;
  map.scaleFit();
  const viewport = map.container.getBoundingClientRect();
  const boxes = diagramBounds(map);
  if (!boxes.length || !viewport.width || !viewport.height) return;
  const left = Math.min(...boxes.map(b => b.left)), right = Math.max(...boxes.map(b => b.right));
  const top = Math.min(...boxes.map(b => b.top)), bottom = Math.max(...boxes.map(b => b.bottom));
  const padding = Math.min(110, Math.max(78, viewport.width * .12));
  const width = Math.max(1, viewport.width - padding);
  const height = Math.max(1, viewport.height - Math.min(84, viewport.height * .15));
  const scale = Math.min(1, width * map.scaleVal / (right - left), height * map.scaleVal / (bottom - top));
  const ratio = scale / map.scaleVal;
  const dx = (viewport.left + viewport.right - left - right) * ratio / 2;
  const dy = (viewport.top + viewport.bottom - top - bottom) * ratio / 2 - Math.min(24, viewport.height * .06);
  if (scale < map.scaleMin) map.scaleMin = scale;
  map.scale(scale);
  map.move(dx, dy);
}
