// Work in the diagram's coordinates. Siblings run down the page, or across it in an organization chart.
function lane(box) {
  const { x, y, w, h, direction } = box;
  if (direction === 'down') return { start: x, end: x + w, inner: y, outer: y + h };
  if (direction === 'left') return { start: y, end: y + h, inner: -x - w, outer: -x };
  return { start: y, end: y + h, inner: x, outer: x + w };
}

const edgeBand = span => Math.min(9, span * .2);
const endReach = span => Math.min(60, Math.max(32, span * 1.15));

function slot(parent, previous, next) {
  const anchor = next || previous;
  const { direction, node } = anchor;
  const { inner, outer, start, end } = lane(anchor);
  const reach = endReach(end - start);
  const prev = previous && lane(previous);
  const low = prev ? prev.end : start - reach;
  const high = next ? start : end + reach;
  // In tall gaps keep the marker near the preceding sibling, clear of the pointer and dragged title.
  const midpoint = (low + high) / 2;
  const middle = prev && next ? Math.min(midpoint, low + Math.max(18, (prev.end - prev.start) / 2)) : midpoint;
  const parentEdge = lane({ ...parent, direction }).outer;
  return {
    target: node.id, edge: next ? 'before' : 'after', parent, direction, middle, inner,
    from: Math.min(parentEdge + 6, inner - 10), to: outer + 8,
    low: low - (prev ? edgeBand(prev.end - prev.start) : 0),
    high: high + edgeBand(next ? end - start : 0),
    thickness: Math.max(4, Math.min(16, high - low - 4, (end - start) * .4)),
    length: Math.min(48, (outer - inner) * .6),
  };
}

export function dropSlots(geometry, keys) {
  const excluded = new Set(keys);
  const families = new Map();
  // The renderer measures parents before children. Skip the entire moving subtree, including folded branches.
  for (const [key, box] of geometry) {
    const parent = box.node.parent;
    if (!parent) continue;
    if (excluded.has(parent.id)) excluded.add(key);
    if (excluded.has(key) || box.free || box.source) continue;
    const group = parent.id + ':' + box.direction;
    if (!families.has(group)) families.set(group, []);
    families.get(group).push(box);
  }
  const slots = [];
  for (const siblings of families.values()) {
    const parent = geometry.get(siblings[0].node.parent.id);
    for (let i = 0; i <= siblings.length; i++) slots.push(slot(parent, siblings[i - 1], siblings[i]));
  }
  return { slots, excluded, geometry };
}

function nearestSlot(slots, { x, y }) {
  let best, score = Infinity;
  for (const slot of slots) {
    const down = slot.direction === 'down';
    const across = down ? x : y;
    const along = down ? y : slot.direction === 'left' ? -x : x;
    if (across < slot.low || across > slot.high || along < slot.from || along > slot.to) continue;
    const distance = Math.abs(across - slot.middle) + Math.abs(along - slot.inner) * .25;
    if (distance < score) {
      best = slot;
      score = distance;
    }
  }
  return best;
}

export function resolveDrop(targets, point, hit) {
  const { slots, excluded, geometry } = targets;
  if (!hit) return nearestSlot(slots, point);
  if (excluded.has(hit)) return null;
  const box = geometry.get(hit);
  if (!box) return null;
  const { start, end } = lane(box);
  const across = box.direction === 'down' ? point.x : point.y;
  if (box.node.parent && !box.free && !box.source && Math.min(across - start, end - across) <= edgeBand(end - start)) {
    const sibling = nearestSlot(slots, point);
    if (sibling) return sibling;
  }
  return { target: hit, edge: 'inside', parent: box };
}

export function slotMarker({ direction, middle, inner, thickness, length }) {
  const start = middle - thickness / 2;
  if (direction === 'down') return { direction, x: start, y: inner, w: thickness, h: length };
  const x = direction === 'left' ? -inner - length : inner;
  return { direction, x, y: start, w: length, h: thickness };
}
