// Convert the XMind 8 XML tree to the same plain input model used for modern Xmind.
// Read only direct children. A title or note on a deeper branch must never become its parent's text.
const invalid = () => new Error('importFailed');
const children = (parent, tag) => Array.from(parent?.children || []).filter(child => child.localName === tag);
const child = (parent, tag) => children(parent, tag)[0];
const text = (parent, tag) => child(parent, tag)?.textContent || '';
const entries = (parent, group, tag) => children(child(parent, group), tag);

function notes(topic) {
  const container = child(topic, 'notes');
  const plain = text(container, 'plain');
  if (plain) return plain;
  const html = child(container, 'html');
  return children(html, 'p').map(p => p.textContent).join('\n');
}

function branches(topic, context, depth) {
  const result = {};
  for (const group of entries(topic, 'children', 'topics')) {
    const kind = group.getAttribute('type') || 'attached';
    if (!['attached', 'detached', 'summary', 'callout'].includes(kind)) continue;
    const rows = result[kind] ??= [];
    for (const node of children(group, 'topic')) rows.push(readTopic(node, context, depth + 1));
  }
  return result;
}

function readTopic(topic, context, depth = 0) {
  if (!topic || depth > 60 || ++context.count > context.limit) throw invalid();
  const position = child(topic, 'position');
  const item = {
    id: topic.getAttribute('id'), title: text(topic, 'title'), branch: topic.getAttribute('branch'),
    structureClass: topic.getAttribute('structure-class'),
    href: topic.getAttributeNS('http://www.w3.org/1999/xlink', 'href') || topic.getAttribute('href'),
    labels: entries(topic, 'labels', 'label').map(label => label.textContent),
    markers: entries(topic, 'marker-refs', 'marker-ref').map(ref => ({ markerId: ref.getAttribute('marker-id') })),
    notes: { plain: { content: notes(topic) } },
    children: branches(topic, context, depth),
    boundaries: entries(topic, 'boundaries', 'boundary').map(group => ({
      range: group.getAttribute('range'), title: text(group, 'title'),
    })),
    summaries: entries(topic, 'summaries', 'summary').map(group => ({
      range: group.getAttribute('range'), topicId: group.getAttribute('topic-id'),
    })),
  };
  if (position) item.position = { x: parseFloat(position.getAttribute('x')), y: parseFloat(position.getAttribute('y')) };
  return item;
}

export function xmlSheets(source, limit) {
  if (/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(source)) throw invalid();
  const doc = new DOMParser().parseFromString(source, 'application/xml');
  const root = doc.documentElement;
  if (root?.localName !== 'xmap-content' || doc.querySelector('parsererror')) throw invalid();
  const context = { count: 0, limit };
  return children(root, 'sheet').map(sheet => ({
    id: sheet.getAttribute('id'), title: text(sheet, 'title'),
    rootTopic: readTopic(child(sheet, 'topic'), context),
    relationships: entries(sheet, 'relationships', 'relationship').map(row => ({
      end1Id: row.getAttribute('end1'), end2Id: row.getAttribute('end2'), title: text(row, 'title'),
    })),
  }));
}
