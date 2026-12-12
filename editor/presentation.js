import { el, button, element } from './ui';
import { group, controls, row } from './controls';
import { nodes } from './workbook';

function slideModel(sheet) {
  const marks = new Map(sheet.marks.map(mark => [mark.id, mark]));
  const slides = [];
  for (const node of nodes(sheet.root)) {
    const data = marks.get(node.id) || {};
    const children = node.children || [];
    const list = children.length && data.listSlide !== false && sheet.canvas.pitch !== 'topic';
    const solo = { title: node.topic, note: data.note, items: [] };
    if (data.slide === true || (!list && data.slide !== false)) slides.push(solo);
    if (!list) continue;
    if (sheet.canvas.pitch === 'step') {
      children.forEach((_, i) => slides.push({ ...solo, items: children.slice(0, i + 1) }));
    } else slides.push({ ...solo, items: children });
  }
  if (!slides.length) slides.push({ title: sheet.root.topic, items: [] });
  return slides;
}

function card(ctx, data) {
  const { canvas } = ctx.book.sheet;
  const view = element('div', 'slide ' + (canvas.slides || 'center'));
  view.dataset.aspect = canvas.aspect || 'auto';
  view.style.setProperty('--slide-accent', ctx.look.accent);
  view.append(element('h2', '', data.title));
  if (data.items.length) {
    const list = element('ul');
    data.items.forEach(node => list.append(element('li', '', node.topic)));
    view.append(list);
  }
  if (data.note) view.append(element('p', '', data.note));
  return view;
}

export function pitchSettings(ctx) {
  const { canvas } = ctx.book.sheet;
  const data = ctx.currentMark();
  const { toggle, select } = controls(ctx, (key, value) => {
    if (['slide', 'listSlide'].includes(key)) ctx.setMarks({ [key]: value });
    else ctx.change(({ sheet }) => { sheet.canvas[key] = value; }, { draw: false });
  });
  const preview = element('div', 'slide-preview');
  const model = slideModel(ctx.book.sheet);
  preview.append(card(ctx, model.find(item => item.title === ctx.topic().nodeObj.topic) || model[0]));
  return [group(ctx, 'preview', preview,
    row(ctx, '', button(ctx, 'play', { text: true, className: 'wide primary' }))),
    group(ctx, 'pitch',
      row(ctx, 'aspect', select('aspect', canvas.aspect || 'auto', ['auto', 'wide', 'classic'])),
      row(ctx, 'pitchMode', select('pitch', canvas.pitch || 'list',
        ['list', ['step', ctx.t('stepByStep')], ['topic', ctx.t('topicOnly')]], { label: 'pitchMode' })),
      row(ctx, 'layout', select('slides', canvas.slides || 'center',
        [['center', ctx.t('alignCenter')], ['left', ctx.t('alignLeft')], 'columns'], { label: 'layout' })),
      toggle('slide', data.slide ?? !ctx.topic().nodeObj.children?.length),
      toggle('listSlide', data.listSlide !== false))];
}

export function present(ctx) {
  const stage = el('stage'), slides = slideModel(ctx.book.sheet);
  let i = 0, start;
  function show(index) {
    i = Math.max(0, Math.min(slides.length - 1, index));
    const controls = element('div', 'cluster');
    controls.append(button(ctx, 'previous', { icon: 'back', disabled: i === 0, click: () => show(i - 1) }),
      element('span', '', (i + 1) + ' / ' + slides.length),
      button(ctx, 'next', { disabled: i === slides.length - 1, click: () => show(i + 1) }),
      button(ctx, 'exit', { icon: 'close', text: true, click: close }));
    stage.replaceChildren(card(ctx, slides[i]), controls);
    stage.querySelector('.slide').classList.add('scroll');
  }
  function close() {
    stage.hidden = true;
    stage.replaceChildren();
    stage.onpointerdown = stage.onpointerup = ctx.stageKey = null;
    ctx.map.container.focus();
  }
  ctx.stageKey = event => {
    const key = event.key;
    if (key === 'Escape') close();
    else if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(key)) show(i + 1);
    else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(key)) show(i - 1);
    else if (key === 'Home') show(0);
    else if (key === 'End') show(slides.length - 1);
    else return;
    event.preventDefault();
  };
  stage.onpointerdown = e => { start = e.clientX; };
  stage.onpointerup = e => {
    if (e.target.closest('.cluster') || start == null) return;
    if (Math.abs(start - e.clientX) > 45) show(i + Math.sign(start - e.clientX));
    else if (e.pointerType === 'mouse') show(i + 1);
  };
  stage.hidden = false;
  show(0);
}
