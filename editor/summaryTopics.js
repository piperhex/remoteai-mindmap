import { getOffsetLT } from '../src/utils/index';
import { button } from './ui';
import { id, indexSheet } from './workbook';

export function addSummaryChild(ctx, summary) {
  const key = id();
  const left = summary.labelEl.dataset.anchor === 'end';
  ctx.change(({ sheet }) => {
    const group = sheet.groups.find(item => item.id === summary.summaryObj.id);
    if (!group) return false;
    const topic = { id: key, topic: ctx.t('topic'), direction: left ? 0 : 1 };
    (sheet.root.children ??= []).push(topic);
    (group.subtopics ??= []).push(key);
  }, { edit: true, select: [key], fit: true });
}

function rangeOf(ctx, summary) {
  const { parent, start, end } = summary.summaryObj;
  const children = indexSheet(ctx.map.nodeData).topics.get(parent)?.children ?? [];
  const byId = new Map([...ctx.map.nodes.querySelectorAll('.me-tpc')].map(item => [item.nodeObj.id, item]));
  const down = ctx.map.direction === 3;
  const side = byId.get(children[start]?.id)?.closest('.me-main');
  const siblings = children.map(node => {
    const el = byId.get(node.id);
    if (!el || el.closest('.me-main') !== side || el.closest('.summary-child')) return;
    const rect = el.getBoundingClientRect();
    return { id: node.id, center: down ? rect.x + rect.width / 2 : rect.y + rect.height / 2 };
  });
  return { siblings, down, start, end };
}

function resizeRange(ctx, summary, first, event) {
  event.preventDefault();
  event.stopPropagation();
  const { siblings, down, start, end } = rangeOf(ctx, summary);
  const button = event.currentTarget;
  const initial = down ? event.clientX : event.clientY;
  const fixed = first ? end : start;
  const groupId = summary.summaryObj.id;
  let members;
  button.setPointerCapture(event.pointerId);
  button.onpointermove = e => {
    const pos = down ? e.clientX : e.clientY;
    const offset = (pos - initial) / ctx.map.scaleVal;
    button.style.translate = down ? offset + 'px 0' : '0 ' + offset + 'px';
    const distances = siblings.map(node => node ? Math.abs(node.center - pos) : Infinity);
    const cursor = distances.indexOf(Math.min(...distances));
    const rows = siblings.slice(Math.min(cursor, fixed), Math.max(cursor, fixed) + 1);
    if (!rows.every(Boolean)) return;
    members = rows.map(item => item.id);
    for (const item of ctx.map.nodes.querySelectorAll('.me-tpc')) {
      item.classList.toggle('range-preview', members.includes(item.nodeObj.id));
    }
  };
  button.onpointerup = button.onpointercancel = e => {
    e.stopPropagation();
    ctx.map.nodes.querySelectorAll('.range-preview').forEach(item => item.classList.remove('range-preview'));
    button.style.translate = '';
    button.onpointermove = button.onpointerup = button.onpointercancel = null;
    if (e.type !== 'pointerup' || !members?.length) return;
    ctx.change(({ sheet }) => {
      const group = sheet.groups.find(item => item.id === groupId);
      if (!group) return false;
      group.members = members;
    }, { fit: true, object: 's-' + groupId });
  };
}

export function summaryHandles(ctx) {
  const { map } = ctx, summary = map.currentSummary;
  map.nodes.querySelectorAll('.range-handle').forEach(node => node.remove());
  if (!summary?.isConnected) return;
  const parent = map.nodes.getBoundingClientRect();
  const box = summary.getBoundingClientRect();
  const down = map.direction === 3;
  for (const first of [true, false]) {
    const handle = button(ctx, 'summary', { className: 'range-handle', icon: false,
      click: () => ctx.object('group', summary.summaryObj.id) });
    const x = down ? first ? box.left : box.right : box.left + box.width / 2;
    const y = down ? box.top + box.height / 2 : first ? box.top : box.bottom;
    handle.style.left = (x - parent.left) / map.scaleVal + 'px';
    handle.style.top = (y - parent.top) / map.scaleVal + 'px';
    handle.style.cursor = down ? 'ew-resize' : 'ns-resize';
    handle.onpointerdown = e => resizeRange(ctx, summary, first, e);
    map.nodes.append(handle);
  }
}

function positionChildren(ctx, label, wrappers, sources) {
  if (!wrappers.length) return;
  const { map } = ctx;
  const { offsetLeft: x, offsetTop: y } = getOffsetLT(map.nodes, label);
  const w = label.offsetWidth, h = label.offsetHeight;
  const down = map.direction === 3;
  const left = wrappers[0].closest('.lhs');
  const gap = 18;
  const length = element => down ? element.offsetWidth : element.offsetHeight;
  const total = wrappers.reduce((total, item) => total + length(item) + gap, -gap);
  let start = down ? x + (w - total) / 2 : y + (h - total) / 2;
  for (const wrapper of wrappers) {
    const edge = left ? x - 44 - wrapper.offsetWidth : x + w + 44;
    wrapper.style.left = (down ? start : edge) + 'px';
    wrapper.style.top = (down ? y + h + 44 : start) + 'px';
    sources.set(wrapper.querySelector('.me-tpc').nodeObj.id, { x, y, w, h });
    start += length(wrapper) + gap;
  }
}

// Summary children are regular editable topics in the synced tree. Only their layout parent differs.
export function layoutSummaries(ctx, visible, dash) {
  const { map } = ctx;
  const groups = ctx.book.sheet.groups.filter(item => item.kind === 'summary');
  const children = new Set(groups.flatMap(group => group.subtopics || []));
  const wrappers = new Map();
  for (const topic of visible) {
    if (!children.has(topic.nodeObj.id) || topic.nodeObj.parent !== map.nodeData) continue;
    const wrapper = topic.closest('.me-wrapper');
    wrapper.classList.add('summary-child');
    wrapper.classList.remove('movable', 'floating');
    wrappers.set(topic.nodeObj.id, wrapper);
  }
  map.renderSummary();
  const sources = new Map();
  for (const group of groups) {
    const summary = document.getElementById('s-' + group.id);
    const label = summary?.labelEl;
    const branches = (group.subtopics || []).map(key => wrappers.get(key)).filter(Boolean);
    for (const child of branches) child.hidden = !label;
    if (!label) continue;
    const path = summary.querySelector('path');
    if (group.thickness) path.setAttribute('stroke-width', group.thickness);
    if (group.stroke) path.setAttribute('stroke-dasharray', dash[group.stroke]);
    if (group.fill) label.style.backgroundColor = group.fill;
    positionChildren(ctx, label, branches, sources);
  }
  return sources;
}
