import { el, element } from './ui';
import { diagramBounds } from './connections';

const maxSide = 4096;
const maxPixels = 12 * 1024 * 1024;

function imageFrame(ctx, padding = 40) {
  const { map } = ctx;
  const rect = map.nodes.getBoundingClientRect();
  const boxes = diagramBounds(map);
  const scale = new DOMMatrixReadOnly(getComputedStyle(map.map).transform).a || map.scaleVal;
  const min = key => Math.min(...boxes.map(box => box[key]));
  const max = key => Math.max(...boxes.map(box => box[key]));
  const width = Math.ceil((max('right') - min('left')) / scale + padding * 2);
  const height = Math.ceil((max('bottom') - min('top')) / scale + padding * 2);
  const x = padding + (rect.x - min('left')) / scale;
  const y = padding + (rect.y - min('top')) / scale;
  return { width, height, x, y };
}

function imageSource(ctx, frame, size) {
  const workspace = document.querySelector('.workspace').cloneNode(false);
  workspace.append(el('canvas').cloneNode(true), el('watermark').cloneNode(true));
  embedOriginals(ctx, workspace, size.width / frame.width);
  workspace.style.width = frame.width + 'px';
  workspace.style.height = frame.height + 'px';
  workspace.querySelectorAll('.selected').forEach(node => node.classList.remove('selected'));
  workspace.querySelectorAll('.quick-add,.me-epd,.resize-topic,.range-handle,.linkcontroller')
    .forEach(node => node.remove());
  const canvas = workspace.querySelector('.map-canvas');
  canvas.style.transform = 'translate(' + frame.x + 'px,' + frame.y + 'px)';
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  // WebKit ignores the SVG viewBox scale for HTML inside foreignObject. Scale the workspace itself.
  workspace.style.transformOrigin = '0 0';
  workspace.style.transform = 'scale(' + size.width / frame.width + ',' + size.height / frame.height + ')';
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

// A standalone SVG cannot resolve another document's blob URLs. Rasterize at export resolution only.
function embedOriginals(ctx, workspace, scale) {
  const originals = ctx.map.nodes.querySelectorAll('.me-tpc > img');
  const copies = workspace.querySelectorAll('.me-tpc > img');
  originals.forEach((image, index) => {
    if (!image.src.startsWith('blob:') || !image.naturalWidth) return;
    const canvas = element('canvas');
    const ratio = Math.min(1, scale * image.width / image.naturalWidth, scale * image.height / image.naturalHeight);
    canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    copies[index].src = canvas.toDataURL('image/png');
  });
}

// Serialize the fitted diagram only, using local fonts and embedded pictures.
async function rasterize(ctx, frame, zoom) {
  const canvas = element('canvas');
  canvas.width = Math.max(1, Math.round(frame.width * zoom));
  canvas.height = Math.max(1, Math.round(frame.height * zoom));
  const img = new Image();
  img.src = imageSource(ctx, frame, canvas);
  await img.decode();
  canvas.getContext('2d').drawImage(img, 0, 0);
  return canvas;
}

export async function diagramPng(ctx) {
  const frame = imageFrame(ctx);
  const zoom = Math.min(2, maxSide / frame.width, maxSide / frame.height,
    Math.sqrt(maxPixels / (frame.width * frame.height)));
  return (await rasterize(ctx, frame, zoom)).toDataURL('image/png').split(',')[1];
}

export async function diagramCover(ctx) {
  if (ctx.focus || ctx.map.nodes.querySelectorAll('.me-tpc').length > 500) return;
  const frame = imageFrame(ctx, 16);
  // Give the whole card one background, even when a wide sheet is opened in the other theme.
  const zoom = Math.min(3, 544 / frame.width, 340 / frame.height);
  const width = 544 / zoom, height = 340 / zoom;
  frame.x += (width - frame.width) / 2;
  frame.y += (height - frame.height) / 2;
  Object.assign(frame, { width, height });
  const canvas = await rasterize(ctx, frame, zoom);
  return canvas.toDataURL('image/webp', .9);
}
