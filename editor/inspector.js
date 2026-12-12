import { el, button, element, label } from './ui';
import { asHex, controls, group, row } from './controls';
import { palettes } from './palette';
import { mark, layoutKey } from './workbook';
import { pitchSettings } from './presentation';
import { outline } from './outline';
import { annotationProperties } from './objectProperties';
import { quickStylePanel, styleActions } from './quickStyle';

const fonts = ['system', 'sans', 'serif', 'mono', 'rounded'];
const lines = ['solid', 'dashed', 'dotted'];

function shape(ctx, tools, style, css) {
  const { select, color, integer, toggle } = tools;
  const fill = asHex(css.backgroundColor, ctx.dark ? '#202c30' : '#ffffff');
  const border = asHex(css.borderColor, fill);
  const auto = button(ctx, 'auto', { text: true, icon: false, disabled: !style.width,
    click: () => ctx.style({ width: undefined }) });
  return group(ctx, 'shape',
    row(ctx, 'shape', select('shape', style.shape || 'round', ['round', 'box', 'pill', 'ellipse', 'line', 'none'])),
    row(ctx, 'fill', color('fill', style.fill || fill)), toggle('transparent', style.transparent),
    row(ctx, 'outline', select('border', style.border || 'solid', lines, { label: 'stroke' }),
      color('outline', style.outline || border)),
    row(ctx, 'thickness', integer('borderWidth', style.borderWidth ?? parseFloat(css.borderWidth), 0, 12)),
    row(ctx, 'width', integer('width', style.width, 40, 1200), auto));
}

function typography(ctx, tools, style, css) {
  const { t } = ctx, { select, color, integer, segment } = tools;
  const base = parseFloat(getComputedStyle(document.documentElement).fontSize);
  const weight = style.weight || Number(css.fontWeight);
  const size = style.size || Math.round(parseFloat(css.fontSize) * 14 / base);
  const actions = element('div', 'segments');
  const options = [['bold', 'B'], ['italic', 'I'], ['strike', 'S'], ['underline', 'U']];
  for (const [name, glyph] of options) {
    const active = name === 'bold' ? weight >= 600 : !!style[name];
    const btn = button(ctx, name, { active, icon: false, className: name,
      click: () => ctx.style(name === 'bold' ? { weight: active ? 400 : 700 } : { [name]: !active }) });
    btn.textContent = glyph;
    actions.append(btn);
  }
  const weights = [[400, t('regular')], [500, t('medium')], [600, t('semibold')], [700, t('bold')]];
  return group(ctx, 'text',
    row(ctx, '', select('font', style.font || ctx.book.sheet.canvas.font || 'system', fonts),
      integer('size', size, 8, 96)),
    row(ctx, '', select('weight', Math.min(700, Math.round(weight / 100) * 100), weights, { numeric: true }),
      color('text', style.text || asHex(css.color, '#ffffff'))),
    actions, row(ctx, 'transform', select('transform', style.transform || 'none',
      ['none', 'uppercase', 'lowercase', 'capitalize'])),
    segment('align', style.align || 'center',
      [['left', 'alignLeft'], ['center', 'alignCenter'], ['right', 'alignRight']]));
}

function structure(ctx) {
  const { layout } = ctx.book.sheet;
  const type = layoutKey(layout);
  const { select } = controls(ctx, (_, value) => {
    ctx.change(({ sheet }) => { sheet.layout = value === 'logic' ? 'right' : value; }, { fit: true });
  });
  return group(ctx, 'structure',
    row(ctx, 'structure', select('structure', type, ['logic', 'both', 'down'])),
    type === 'logic' && row(ctx, 'direction', select('direction', layout, ['right', 'left'])));
}

function branch(ctx, tools, source) {
  const { select, integer, color, toggle } = tools;
  const { look } = ctx;
  return group(ctx, 'branch',
    row(ctx, 'route', select('route', source.route || (ctx.book.sheet.layout === 'down' ? 'step' : 'curve'),
      ['curve', 'arc', 'straight', 'elbow', 'step'])),
    row(ctx, 'stroke', select('stroke', source.stroke || 'solid', lines)),
    row(ctx, 'end', select('end', source.end || 'none', ['none', 'dot', 'square', 'arrow'])),
    row(ctx, 'thickness', integer('thickness', source.thickness ?? 2, 1, 10)),
    toggle('rainbow', source.rainbow ?? !look.logic),
    row(ctx, 'color', color('branchColor', source.branchColor || look.accent)));
}

function styleFields(ctx) {
  if (ctx.map.currentSummary || ctx.map.currentArrow) return annotationProperties(ctx);
  const { sheet } = ctx.book;
  const current = ctx.currentMark(), style = current.style || {};
  const css = getComputedStyle(ctx.topic());
  const tools = controls(ctx, (name, value) => {
    const patch = { [name]: value };
    if (name === 'fill') patch.transparent = false;
    if (name === 'branchColor') patch.rainbow = false;
    if (name === 'rainbow' && value) patch.branchColor = undefined;
    if (['outline', 'border'].includes(name) && !style.borderWidth) patch.borderWidth = 1;
    ctx.style(patch);
  });
  return [shape(ctx, tools, style, css), typography(ctx, tools, style, css), structure(ctx),
    branch(ctx, tools, { ...sheet.canvas, ...style }), quickStylePanel(ctx),
    row(ctx, '', button(ctx, 'reset', { icon: false, text: true, className: 'wide' }))];
}

function canvasFields(ctx) {
  const { sheet } = ctx.book;
  const { canvas } = sheet;
  function set(name, value) {
    ctx.change(({ sheet }) => {
      sheet.canvas[name] = value;
      if (name === 'rainbow' && value) delete sheet.canvas.branchColor;
      if (name === 'branchColor') sheet.canvas.rainbow = false;
      if (name === 'balance' && value) sheet.root.children?.forEach(child => { delete child.direction; });
    }, { fit: ['compact', 'spacing', 'balance', 'equalWidth', 'font', 'notes', 'freeLayout'].includes(name) });
  }
  const tools = controls(ctx, set);
  const { input, color, toggle, select } = tools;
  const strip = element('div', 'palette');
  for (const [name, colors] of Object.entries(palettes)) {
    const swatch = button(ctx, 'palette', { icon: false, active: ctx.look.palette === name,
      click: () => set('palette', name) });
    swatch.dataset.palette = name;
    swatch.style.setProperty('--swatch', colors[0]);
    strip.append(swatch);
  }
  const spacing = input('spacing', canvas.spacing || 1, {
    type: 'range', attributes: { min: .5, max: 3, step: .25 },
  });
  spacing.onchange = () => set('spacing', spacing.valueAsNumber);
  return [structure(ctx), group(ctx, 'palette', strip,
    row(ctx, 'background', color('background', canvas.background || (ctx.dark ? '#202c30' : '#ffffff'))),
    toggle('grid', ctx.look.dots), row(ctx, 'font', select('font', canvas.font || 'system', fonts)),
    row(ctx, 'watermark', input('watermark', canvas.watermark, { attributes: { maxLength: 128 } }))),
    group(ctx, 'layout', toggle('freeLayout', canvas.freeLayout),
      toggle('compact', canvas.compact), row(ctx, 'spacing', spacing),
      sheet.layout === 'both' && toggle('balance', canvas.balance), toggle('equalWidth', canvas.equalWidth),
      toggle('notes', canvas.notes), toggle('followColor', canvas.followColor)),
    branch(ctx, tools, canvas),
    row(ctx, '', button(ctx, 'reset', { icon: false, text: true, className: 'wide',
      click: () => ctx.change(({ sheet }) => { sheet.canvas = {}; }, { fit: true }) }))];
}

export function drawPanel(ctx) {
  const panel = el('inspector-panel');
  panel.hidden = !ctx.panel;
  if (!ctx.panel) return;
  const tabs = el('tabs'), body = el('properties');
  const isOutline = ctx.panel === 'outlineView';
  const previous = body.dataset.panel === ctx.panel ? body.scrollTop : 0;
  body.dataset.panel = ctx.panel;
  const items = isOutline ? ['outlineView'] : ['style', 'pitch', 'canvas'];
  tabs.replaceChildren(...items.map(action => button(ctx, action, { text: true, icon: false,
    active: action === ctx.panel, click: () => ctx.showPanel(action) })),
    button(ctx, 'close', { click: () => ctx.showPanel(null) }));
  const render = { style: styleFields, canvas: canvasFields, pitch: pitchSettings, outlineView: outline };
  body.replaceChildren(...render[ctx.panel](ctx));
  body.scrollTop = previous;
  label(panel, ctx.t(ctx.panel));
}

export function bindInspector(ctx) {
  ctx.closed = new Set(['quickStyle']);
  ctx.showPanel = name => {
    const wasOpen = !!ctx.panel;
    ctx.panel = name;
    drawPanel(ctx);
    ctx.refreshTools();
    if (wasOpen !== !!name && innerWidth > 720) ctx.fit();
  };
  ctx.setMarks = (patch, keys = ctx.keys()) => ctx.change(({ sheet }) => {
    for (const key of keys) {
      const data = mark(sheet, key);
      Object.assign(data, patch);
      for (const key of Object.keys(patch)) if (patch[key] === undefined) delete data[key];
    }
  });
  ctx.style = patch => {
    const keys = ctx.keys();
    ctx.change(({ sheet }) => {
      for (const key of keys) {
        const data = mark(sheet, key);
        data.style = { ...data.style, ...patch };
      }
    });
  };
  return {
    ...styleActions(ctx),
    bold: () => ctx.style({ weight: Number(getComputedStyle(ctx.topic()).fontWeight) >= 600 ? 400 : 700 }),
    italic: () => ctx.style({ italic: !ctx.currentMark().style?.italic }),
    underline: () => ctx.style({ underline: !ctx.currentMark().style?.underline }),
    inspector: () => ctx.showPanel(ctx.panel && ctx.panel !== 'outlineView' ? null : 'style'),
    canvas: () => ctx.showPanel('canvas'),
    outlineView: () => ctx.showPanel(ctx.panel === 'outlineView' ? null : 'outlineView'),
    search: () => { ctx.showPanel('outlineView'); el('find').focus(); },
  };
}
