import katex from 'katex';
import { button, el, element, modal } from './ui';

// MathML keeps formulas fully offline in both Chromium and WebKit without requiring external font requests.
export function equation(source) {
  const view = element('span', 'equation');
  try {
    katex.render(source, view, { output: 'mathml', trust: false, strict: 'error', throwOnError: true,
      maxExpand: 200, maxSize: 10, displayMode: true });
  } catch {
    view.classList.add('invalid');
    view.textContent = source;
  }
  return view;
}

function formulaDialog(ctx) {
  const { t } = ctx;
  const content = element('div', 'formula');
  const field = element('textarea');
  field.maxLength = 1024;
  field.value = ctx.currentMark().equation || '';
  field.rows = 3;
  field.setAttribute('aria-label', t('equation'));
  const examples = element('div', 'segments');
  const preview = element('div', 'math-preview scroll');
  function refresh() {
    const formula = equation(field.value.trim());
    if (formula.classList.contains('invalid')) formula.textContent = t('invalidEquation');
    preview.replaceChildren(formula);
  }
  for (const [caption, sample] of [['x²', 'x^{2}'], ['√', '\\sqrt{x}'], ['½', '\\frac{1}{2}'],
    ['Σ', '\\sum_{i=1}^{n} i'], ['∫', '\\int_{0}^{1}x\\,dx']]) {
    examples.append(button(ctx, 'equation', { caption, text: true, icon: false, click: () => {
      field.setRangeText(sample, field.selectionStart, field.selectionEnd, 'end');
      field.focus();
      refresh();
    } }));
  }
  content.append(field, examples, preview);
  refresh();
  field.oninput = refresh;
  const clear = () => ctx.setMarks({ equation: undefined });
  modal(ctx, { key: 'equation', description: t('equationHint'), content, clear: field.value ? clear : undefined,
    submit: () => {
      const text = field.value.trim();
      if (!text) return clear();
      if (text.length > 1024 || preview.querySelector('.invalid')) return t('invalidEquation');
      ctx.setMarks({ equation: text });
    } });
}

const scenes = {
  mountain: ['#cae9fe', '#5783c5', '#253e82', '#ffffff',
    'M0 63 39 17 65 49 83 28 120 64V80H0Z', 'M0 76 59 31 101 74 120 61V80H0Z',
    'M39 17 23 36 36 30 41 36 49 29ZM59 31 42 44 60 40 70 43Z'],
  sunrise: ['#fbd6a4', '#fb935d', '#8d4962', '#fff1bc',
    'M0 55Q35 26 80 50L120 36V80H0Z', 'M0 49 33 62 79 53 120 59V80H0Z',
    'M59 57H84L67 60H50ZM41 64H69L57 67H34ZM49 71H63L55 74H39Z'],
  planet: ['#1d2352', '#8471dd', '#534ba7', '#fad27a',
    'M33 40a27 27 0 1 0 54 0 27 27 0 1 0-54 0', 'M35 50Q76 51 81 23A27 27 0 0 1 35 50',
    'M31 44Q-1 66 57 45T87 30Q120 23 80 43T16 59Q10 54 31 44M20 13l2 5 5 2-5 2-2 6-2-6-5-2 5-2Z'],
  forest: ['#d7f2e5', '#80b68c', '#215f50', '#fff0af',
    'M0 63 22 22 34 48 54 13 81 65 102 11 120 53V80H0Z',
    'M0 80V64L14 42 29 64 49 32 70 66 90 29 114 64 120 56V80Z', 'M58 80 77 65 69 74 82 80Z'],
  harbor: ['#d1ebfc', '#61afc7', '#275483', '#ffffff',
    'M0 52Q42 43 78 52T120 49V80H0Z', 'M35 52H87L78 61H44ZM58 12H61V53H58ZM9 66H51L38 68H8ZM73 71H107L95 73H65Z',
    'M56 15 29 47H56ZM64 21V47H83Z'],
  city: ['#f0dcff', '#a678c5', '#453b83', '#ffe396',
    'M0 80V32H13V48H24V20H45V44H70V27H98V47H120V80Z',
    'M0 80V51H24V64H39V35H52V13H66V51H83V41H100V59H120V80Z',
    'M55 19H62V25H55ZM55 30H62V36H55ZM43 41H49V47H43ZM87 45H96V51H87ZM87 56H96V62H87Z'],
};

export function illustration(name) {
  const [sky, far, near, light, ...paths] = scenes[name];
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 120 80');
  svg.classList.add('illustration');
  svg.setAttribute('aria-hidden', 'true');
  const sun = name === 'sunrise' ? 'M42 38a18 18 0 1 0 36 0 18 18 0 1 0-36 0' :
    'M86 19a9 9 0 1 0 18 0 9 9 0 1 0-18 0';
  const fills = [sky, light, far, near, light];
  ['M0 0H120V80H0Z', sun, ...paths].forEach((d, i) => {
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', d);
    path.setAttribute('fill', fills[i]);
    svg.append(path);
  });
  return svg;
}

function illustrations(ctx) {
  const content = element('div', 'scenes');
  const set = value => { ctx.setMarks({ illustration: value }); el('modal').close(); };
  for (const key of Object.keys(scenes)) {
    const item = button(ctx, key,
      { icon: false, active: ctx.currentMark().illustration === key, click: () => set(key) });
    item.append(illustration(key));
    content.append(item);
  }
  modal(ctx, { key: 'illustration', content, clear: () => set(undefined) });
}

export const mediaActions = ctx => ({ illustration: () => illustrations(ctx), equation: () => formulaDialog(ctx) });
