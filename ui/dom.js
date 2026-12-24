// Small helpers for building and wiring up elements.
export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && !['list', 'form', 'type'].includes(k) && typeof v !== 'string') el[k] = v;
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false));
  return el;
}
export const $ = (sel, root = document) => root.querySelector(sel);
export const clear = (el, ...kids) => { el.replaceChildren(...kids.flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false)); return el; };
export const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
export const store = {
  get(k, d = null) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
};

let box;
export function toast(message, { undo, action, tone = '' } = {}) {
  box ??= (document.querySelector('#ruler') || document.body).appendChild(h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' }));
  const el = h('div', { class: `toast ${tone}` }, h('span', {}, message), action && h('button', { class: 'link', onclick: () => { action[1](); el.remove(); } }, action[0]), undo && h('button', { class: 'link', onclick: () => { undo(); el.remove(); } }, 'Undo'));
  clear(box, el);
  setTimeout(() => el.remove(), undo || action ? 8000 : 4000);
}

export function dialog(title, body, { wide = false } = {}) {
  const el = h('dialog', { class: `sheet${wide ? ' wide' : ''}`, 'aria-label': title },
    h('header', {}, h('h2', {}, title), h('button', { class: 'icon', 'aria-label': 'Close', onclick: () => el.close() }, '✕')), h('div', { class: 'sheet-body' }, body));
  el.addEventListener('close', () => el.remove());
  el.addEventListener('mousedown', (e) => { if (e.target === el) el.close(); });
  document.body.append(el);
  el.showModal();
  return el;
}

export function download(name, content, type = 'application/octet-stream') {
  const url = URL.createObjectURL(new Blob([content], { type }));
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
export async function copy(text, button) {
  try { await navigator.clipboard.writeText(text); } catch {
    const t = document.body.appendChild(h('textarea', { style: { position: 'fixed', opacity: 0 } })); t.value = text; t.select();
    const done = document.execCommand('copy'); t.remove();
    if (!done) { toast('The browser blocked copying. Select the text and press Ctrl+C.', { tone: 'bad' }); return; }
  }
  if (button) { const old = button.textContent; button.textContent = 'Copied'; setTimeout(() => { button.textContent = old; }, 1400); }
}
export const pickFile = (accept) => new Promise((res) => { const i = h('input', { type: 'file', accept, onchange: () => res(i.files[0]) }); i.click(); });

let pictures = new Set();
/** Names of the pictures that exist, so nothing asks for one that does not. */
export const setPictures = (list) => { pictures = new Set(list); };
const ICONS = { mob_effect: (id) => `assets/effects/${id}.png` };
/** The picture for an id, or nothing when there is none. */
export function icon(reg, id) {
  const b = String(id).replace(/^[!#]?(minecraft:)?/, '').replace(/[[{ ].*$/, '');
  const src = reg === 'item' || reg === 'block' ? `assets/minecraft-id/minecraft_${b}.png` : reg === 'entity_type' ? `assets/minecraft-id/minecraft_${b}_spawn_egg.png` : ICONS[reg]?.(b);
  if (!src || !b || !pictures.has(src.replace(/^.*\/|\.png$/g, ''))) return h('span', { class: 'pic' });
  return h('span', { class: 'pic' }, h('img', { src, alt: '', loading: 'lazy', width: '20', height: '20'}));
}
