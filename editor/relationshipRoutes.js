// Mind Elixir measures Bézier control points relative to topic centers. Keep these defaults in the
// rendered copy so that changing direction or reordering a branch can route the line again.
function siblingCurve(from, to, inward) {
  const down = from.direction === 'down';
  const direction = from.direction === 'left' ? -1 : 1;
  const sign = inward ? -direction : direction;
  const distance = Math.abs(down ? from.x - to.x : from.y - to.y);
  const gap = inward ? 64 : Math.min(165, 72 + distance * .23);
  const delta = box => down
    ? { x: 0, y: Math.round(sign * (box.h / 2 + gap)) }
    : { x: Math.round(sign * (box.w / 2 + gap)), y: 0 };
  return { delta1: delta(from), delta2: delta(to) };
}

function acrossRoot(from, to, root) {
  const center = box => box.y + box.h / 2;
  const y = (center(from) + center(to)) / 2;
  if (y < root.y - 20 || y > root.y + root.h + 20) return;
  const top = y <= center(root);
  const edge = top ? root.y - 65 : root.y + root.h + 65;
  const delta = box => ({ x: 0, y: Math.round((edge - center(box)) * 4 / 3) });
  return { delta1: delta(from), delta2: delta(to) };
}

export function routeRelationships(map, sheet, boxes) {
  if (!map.arrows.length) return;
  const groups = sheet.groups.filter(item => item.kind === 'summary');
  const summarized = new Set(groups.flatMap(group => group.members));
  const authored = new Set(sheet.arrows.filter(item => item.delta1 && item.delta2).map(item => item.id));
  for (const arrow of map.arrows) {
    if (authored.has(arrow.id)) continue;
    const from = boxes.get(arrow.from), to = boxes.get(arrow.to);
    if (!from || !to || from.free || to.free || from.source || to.source) continue;
    if (from.node.parent !== to.node.parent) continue;
    const occupied = [from, to].some(box => summarized.has(box.node.id) || box.node.children?.length);
    const curve = from.direction === to.direction
      ? siblingCurve(from, to, occupied)
      : acrossRoot(from, to, boxes.get(map.nodeData.id));
    if (curve) Object.assign(arrow, curve);
  }
}
