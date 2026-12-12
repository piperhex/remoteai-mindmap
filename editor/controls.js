import { button, element, label } from './ui';

export function group(ctx, title, ...items) {
  const section = element('details');
  section.open = !ctx.closed.has(title);
  const summary = element('summary', '', ctx.t(title));
  section.append(summary, ...items.filter(Boolean));
  section.ontoggle = () => {
    if (!section.isConnected) return;
    if (section.open) ctx.closed.delete(title);
    else ctx.closed.add(title);
  };
  return section;
}

export function row(ctx, caption, ...controls) {
  const line = element('div', 'property');
  if (caption) line.append(element('span', 'field-title', ctx.t(caption)));
  line.append(...controls);
  return line;
}

export function controls(ctx, set) {
  const { t } = ctx;
  function input(name, value, options = {}) {
    const field = element('input', options.className);
    field.name = name;
    label(field, t(options.label || name));
    Object.assign(field, options.attributes);
    field.type = options.type || 'text';
    if (field.type === 'checkbox') field.checked = !!value;
    else field.value = value ?? '';
    field.onchange = () => {
      if (!field.reportValidity()) return;
      let next = field.value || undefined;
      if (field.type === 'checkbox') next = field.checked;
      if (field.type === 'number') next = field.value === '' ? undefined : field.valueAsNumber;
      set(name, next);
    };
    return field;
  }
  const select = (name, value, choices, options = {}) => {
    const field = label(element('select'), t(options.label || name));
    field.name = name;
    for (const item of choices) {
      const [key, caption] = Array.isArray(item) ? item : [item, t(item)];
      const option = element('option', '', caption);
      option.value = key;
      option.selected = String(key) === String(value);
      field.append(option);
    }
    field.onchange = () => set(name, options.numeric ? Number(field.value) : field.value);
    return field;
  };
  const color = (name, value) => input(name, value, { label: 'color', type: 'color', className: 'color' });
  const integer = (name, value, min, max) => input(name, value, {
    type: 'number', label: name === 'borderWidth' ? 'thickness' : name,
    attributes: { min, max, placeholder: t('auto') } });
  const toggle = (name, value) => row(ctx, name, input(name, value, { type: 'checkbox' }));
  const segment = (name, value, choices) => {
    const line = element('div', 'segments');
    for (const [key, action, text] of choices) {
      const btn = button(ctx, action, { icon: !text && action, active: key === value, click: () => set(name, key) });
      if (text) btn.textContent = text;
      line.append(btn);
    }
    return line;
  };
  return { select, input, color, integer, toggle, segment };
}

export function asHex(rgb, fallback) {
  const channels = rgb?.match(/\d+/g)?.map(Number);
  if (!channels || channels[3] === 0) return fallback;
  return '#' + channels.slice(0, 3).map(n => n.toString(16).padStart(2, '0')).join('');
}
