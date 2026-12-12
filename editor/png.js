import { el, element } from './ui';
import { diagramBounds } from './connections';

const padding = 40;
const maxSide = 4096;
const maxPixels = 12 * 1024 * 1024;

function imageFrame(ctx) {
  const { map } = ctx;
  const rect = map.nodes.getBoundingClientRect();
  const boxes = diagramBounds(map);
  const min = key => Math.min(...boxes.map(box => box[key]));
  const max = key => Math.max(...boxes.map(box => box[key]));
  const width = Math.ceil((max('right') - min('left')) / map.scaleVal + padding * 2);
  const height = Math.ceil((max('bottom') - min('top')) / map.scaleVal + padding * 2);
  const x = padding + (rect.x - min('left')) / map.scaleVal;
  const y = padding + (rect.y - min('top')) / map.scaleVal;
  return { width, height, x, y };
}

function imageSource(ctx, frame, size) {
  const workspace = document.querySelector('.workspace').cloneNode(false);
  workspace.append(el('canvas').cloneNode(true), el('watermark').cloneNode(true));
  workspace.style.width = frame.width + 'px';
  workspace.style.height = frame.height + 'px';
  workspace.querySelectorAll('.selected').forEach(node => node.classList.remove('selected'));
  workspace.querySelectorAll('.quick-add,.me-epd,.resize-topic,.range-handle,.linkcontroller')
    .forEach(node => node.remove());
  const canvas = workspace.querySelector('.map-canvas');
  canvas.style.transform = 'translate(' + frame.x + 'px,' + frame.y + 'px)';
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 ' + frame.width + ' ' + frame.height);
  for (const key of ['width', 'height']) svg.setAttribute(key, String(size[key]));
  svg.classList.toggle('dark', ctx.dark);
  svg.style.fontSize = document.documentElement.style.fontSize;
  const styles = document.createElementNS(svg.namespaceURI, 'style');
  styles.textContent = document.querySelector('head style').textContent;
  const body = document.createElementNS(svg.namespaceURI, 'foreignObject');
  body.setAttribute('width', '100%');
  body.setAttribute('height', '100%');
  body.append(workspace);
  svg.append(styles, body);
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg));
}

// Serialize the fitted diagram only. All fonts are local and all thumbnails are embedded by the host.
export async function diagramPng(ctx) {
  const frame = imageFrame(ctx);
  const zoom = Math.min(2, maxSide / frame.width, maxSide / frame.height,
    Math.sqrt(maxPixels / (frame.width * frame.height)));
  const canvas = element('canvas');
  canvas.width = Math.max(1, Math.round(frame.width * zoom));
  canvas.height = Math.max(1, Math.round(frame.height * zoom));
  const img = new Image();
  img.src = imageSource(ctx, frame, canvas);
  await img.decode();
  canvas.getContext('2d').drawImage(img, 0, 0);
  return canvas.toDataURL('image/png').split(',')[1];
}
