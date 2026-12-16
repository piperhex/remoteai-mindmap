import { icon } from './icons';
export const el = id => document.getElementById(id);

export function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function label(node, text) {
  node.setAttribute('aria-label', text);
  node.title = text;
  return node;
}

export function button(ctx, action, options = {}) {
  const caption = options.caption ?? ctx.t(action);
  const item = label(element('button', options.className), caption);
  item.type = 'button';
  item.dataset.action = action;
  if (options.icon !== false) item.append(icon(options.icon || action));
  if (options.text) item.append(element('span', '', caption));
  if (options.active !== undefined) item.setAttribute('aria-pressed', String(options.active));
  if (options.disabled) item.disabled = true;
  item.onclick = event => {
    event.stopPropagation();
    if (options.click) options.click(event);
    else ctx.run(action, item);
  };
  return item;
}

export function closeMenu() {
  const menu = el('menu');
  menu.hidden = true;
  menu.replaceChildren();
}

function restoreFocus(ctx) {
  if (ctx.restoreFocus) ctx.restoreFocus();
  else ctx.map.container.focus({ preventScroll: true });
}

export function menu(ctx, anchor, rows) {
  const popup = el('menu');
  const bounds = anchor?.getBoundingClientRect?.();
  const x = bounds?.left ?? anchor?.clientX ?? innerWidth / 2;
  const y = bounds?.bottom ?? anchor?.clientY ?? innerHeight / 2;
  popup.replaceChildren();
  for (const entry of rows.filter(item => item !== false && item != null)) {
    if (entry === '-') { popup.append(element('hr')); continue; }
    const item = typeof entry === 'string' ? { action: entry } : entry;
    const { action, click } = item;
    const row = button(ctx, action, { ...item, text: true, click: event => {
      if (item.children) {
        const back = { action: 'back', icon: 'back', click: () => menu(ctx, anchor, rows) };
        return menu(ctx, anchor, [back, '-', ...item.children.filter(Boolean)]);
      }
      closeMenu();
      if (click) click(event);
      else ctx.run(action, { clientX: x, clientY: Math.min(innerHeight - 20, y) });
    } });
    const shortcut = item.shortcut || ctx.shortcuts?.[action];
    if (item.children) {
      row.setAttribute('aria-haspopup', 'menu');
      row.append(icon('next'));
    } else if (shortcut) row.append(element('kbd', '', shortcut));
    row.setAttribute('role', 'menuitem');
    if (item.danger) row.classList.add('danger');
    popup.append(row);
  }
  popup.hidden = false;
  popup.scrollTop = 0;
  popup.style.left = Math.max(6, Math.min(x, innerWidth - popup.offsetWidth - 6)) + 'px';
  const top = y + popup.offsetHeight + 10 > innerHeight ? (bounds?.top ?? y) - popup.offsetHeight - 5 : y + 5;
  popup.style.top = Math.max(6, Math.min(top, innerHeight - popup.offsetHeight - 6)) + 'px';
  popup.querySelector('button:enabled')?.focus({ preventScroll: true });
}

export function message(ctx, key, persistent = false) {
  clearTimeout(ctx.hintTimer);
  const hint = el('hint');
  hint.hidden = !key;
  hint.textContent = key ? ctx.t(key) : '';
  if (persistent) {
    hint.append(button(ctx, 'cancel', { icon: 'close', click: () => ctx.cancel() }));
  } else if (key) ctx.hintTimer = setTimeout(() => { hint.hidden = true; }, 3200);
}

function focusInput(form) {
  const input = form.querySelector('input:not([readonly]),textarea:not([readonly])');
  if (!input) return;
  input.focus();
  if (['text', 'textarea'].includes(input.type)) input.select();
}

export function modal(ctx, options) {
  const dialog = el('modal');
  closeMenu();
  const form = element('form');
  const heading = element('h2', '', options.title || ctx.t(options.key));
  heading.id = 'dialogTitle';
  dialog.setAttribute('aria-labelledby', heading.id);
  const head = element('div', 'modal-head');
  head.append(heading, button(ctx, 'close', { click: () => dialog.close() }));
  const content = element('div', 'modal-body scroll');
  if (options.description) content.append(element('p', '', options.description));
  if (options.content) content.append(options.content);
  const error = element('p', 'danger');
  error.setAttribute('role', 'alert');
  const actions = element('div', 'actions');
  if (options.clear) actions.append(button(ctx, 'clear', { text: true, icon: false, className: 'danger',
    click: () => { dialog.close(); options.clear(); } }));
  if (options.submit) {
    actions.append(button(ctx, 'cancel', { icon: false, text: true, click: () => dialog.close() }));
    const save = element('button', options.danger ? 'destructive' : 'primary', ctx.t(options.confirm || 'save'));
    // Hosts use a script-only sandbox. Handle confirmation without native form navigation.
    save.type = 'button';
    save.onclick = confirm;
    actions.append(save);
  }
  function confirm(event) {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const issue = options.submit?.(new FormData(form));
    if (typeof issue === 'string') error.textContent = issue;
    else dialog.close();
  }
  form.onkeydown = event => {
    if (event.isComposing || event.key !== 'Enter' || !options.submit) return;
    if (event.target.matches('input') || (event.target.matches('textarea') && (event.ctrlKey || event.metaKey))) {
      confirm(event);
    }
  };
  form.append(head, content, error, actions);
  dialog.replaceChildren(form);
  dialog.onclose = () => {
    if (!dialog.open) restoreFocus(ctx);
  };
  if (!dialog.open) dialog.showModal();
  focusInput(form);
  return content;
}

export function promptText(ctx, key, value, options) {
  const input = element(options.multi ? 'textarea' : 'input');
  input.name = 'value';
  input.value = value ?? '';
  input.required = !options.empty;
  input.maxLength = options.limit ?? 128;
  input.setAttribute('aria-label', ctx.t(key));
  if (options.multi) input.rows = 6;
  modal(ctx, { key, ...options, content: input, submit: () => {
    const text = input.value.trim();
    if (!text && !options.empty) return ctx.t(key);
    return options.submit(text);
  } });
}

export function bindShell(ctx) {
  const popup = el('menu');
  document.addEventListener('pointerdown', event => {
    if (!popup.hidden && !popup.contains(event.target)) closeMenu();
  }, true);
  window.addEventListener('resize', closeMenu);
  popup.onkeydown = event => {
    if (event.key === 'ArrowRight' && event.target.hasAttribute('aria-haspopup')) event.target.click();
    if (event.key === 'ArrowLeft') popup.querySelector('[data-action=back]')?.click();
    if (['ArrowRight', 'ArrowLeft'].includes(event.key)) {
      event.stopPropagation();
      event.preventDefault();
      return;
    }
    const keys = ['ArrowUp', 'ArrowDown', 'Home', 'End', 'Escape', 'Tab'];
    if (!keys.includes(event.key)) return;
    event.stopPropagation();
    event.preventDefault();
    if (event.key === 'Escape' || event.key === 'Tab') {
      closeMenu();
      restoreFocus(ctx);
      return;
    }
    const items = Array.from(popup.querySelectorAll('button:enabled'));
    const i = items.indexOf(document.activeElement);
    let next = i + (event.key === 'ArrowUp' ? -1 : 1);
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = items.length - 1;
    items[(next + items.length) % items.length]?.focus();
  };
  el('modal').onclick = e => {
    if (e.target === el('modal')) el('modal').close();
  };
}

// On narrow screens the popup may cover the finger. Android can retarget the compatibility click
// to the row beneath it even if the original topic had pointer capture. Only absorb that release.
function guardTouchRelease() {
  function clear() {
    document.removeEventListener('touchend', release, true);
    document.removeEventListener('touchcancel', clear, true);
    document.removeEventListener('pointerdown', clear, true);
    document.removeEventListener('click', click, true);
  }
  function click(event) {
    clear();
    if (event.pointerType === 'touch' || event.sourceCapabilities?.firesTouchEvents) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }
  function release(event) {
    if (event.cancelable) event.preventDefault();
    setTimeout(clear, 500);
  }
  document.addEventListener('touchend', release, { capture: true, passive: false });
  document.addEventListener('touchcancel', clear, true);
  document.addEventListener('pointerdown', clear, true);
  document.addEventListener('click', click, true);
}

// An unmoved long press opens the same menu as a secondary click. Moving after pressing a topic
// is still a branch drag. A second finger hands the gesture to pinch zoom.
export function contextMenu(host, open) {
  let start, timer, last = 0;
  const cancel = () => { clearTimeout(timer); start = null; };
  host.addEventListener('contextmenu', e => {
    if (e.target.closest('input,textarea,#input-box')) return;
    e.preventDefault();
    if (start || (e.pointerType === 'touch' && Date.now() - last < 750)) return;
    open(e);
  });
  host.addEventListener('pointerdown', e => {
    cancel();
    const control = '#input-box,input,textarea,.quick-add,.resize-topic,.me-epd,.topic-link,.topic-check';
    if (e.pointerType !== 'touch' || !e.isPrimary || e.target.closest(control)) return;
    start = e;
    timer = setTimeout(() => {
      if (!start) return;
      last = Date.now();
      guardTouchRelease();
      open(start);
      cancel();
    }, 520);
  }, true);
  host.addEventListener('pointermove', e => {
    if (start && Math.hypot(start.clientX - e.clientX, start.clientY - e.clientY) > 9) cancel();
  }, true);
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) host.addEventListener(name, cancel);
}
