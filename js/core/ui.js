// Shared DOM helpers: escaping, formatting, icons, modals, toasts, form fields, CSV and downloads.
// Views build HTML strings and always pass user data through esc().

import { isNum } from './calc.js';
import { parseNumber } from './expr.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

export function html(str) {
  const t = document.createElement('template');
  t.innerHTML = str.trim();
  return t.content.firstElementChild;
}

export function fmtNum(v, digits = 3) {
  return isNum(v) ? v.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits }) : '—';
}

export function fmtDate(v) {
  if (!v) return '—';
  const [y, m, d] = String(v).slice(0, 10).split('-');
  return d && m && y ? `${d}/${m}/${y}` : String(v);
}

export function fmtDateTime(v) {
  if (!v) return '—';
  const dt = new Date(v);
  return Number.isNaN(dt.getTime()) ? '—' : dt.toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' });
}

// Local calendar date as YYYY-MM-DD (not UTC), so "today" matches the engineer's day.
export function todayISO() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

const ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z"/>',
  folder: '<path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  ruler: '<path d="M3 17 17 3l4 4L7 21z"/><path d="M7 13l2 2M10 10l2 2M13 7l2 2"/>',
  calc: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 12h2M14 12h2M8 16h2M14 16h2"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  camera: '<path d="M4 7h3l2-2h6l2 2h3v12H4z"/><circle cx="12" cy="13" r="3"/>',
  note: '<path d="M5 3h10l4 4v14H5z"/><path d="M15 3v4h4M8 12h8M8 16h6"/>',
  check: '<path d="M4 12l5 5L20 6"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
  archive: '<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10h14V9M10 13h4"/>',
  print: '<path d="M6 9V3h12v6M6 18H4v-7h16v7h-2"/><rect x="8" y="14" width="8" height="7"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>',
  upload: '<path d="M12 15V3M7 8l5-5 5 5M4 21h16"/>',
  cog: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/>',
  alert: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18h.01"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  pin: '<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  moon: '<path d="M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  book: '<path d="M4 4h7a3 3 0 0 1 3 3v13a2 2 0 0 0-2-2H4zM20 4h-7a3 3 0 0 0-3 3v13a2 2 0 0 1 2-2h8z"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
  money: '<path d="M12 3v18M16 7H10a2.5 2.5 0 0 0 0 5h4a2.5 2.5 0 0 1 0 5H7"/>',
  box: '<path d="M3 7l9-4 9 4v10l-9 4-9-4z"/><path d="M3 7l9 4 9-4M12 11v10"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 20a2 2 0 0 0 4 0"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
};

export function icon(name, cls = '') {
  const body = ICONS[name];
  if (!body) return '';
  return `<svg class="ico ${cls}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
}

export function toast(message, kind = 'info') {
  let box = $('#toasts');
  if (!box) {
    box = document.createElement('div');
    box.id = 'toasts';
    box.className = 'toasts';
    document.body.append(box);
  }
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = message;
  box.append(el);
  setTimeout(() => el.remove(), kind === 'error' ? 4500 : 2600);
}

export function openModal({ title, body = '', actions = [], big = false, onClose = null }) {
  const wrap = document.createElement('div');
  wrap.className = 'modal-overlay';
  wrap.innerHTML = `
    <div class="modal ${big ? 'big' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <header class="modal-head"><h2>${esc(title)}</h2>
        <button class="icon-btn" data-close aria-label="إغلاق">${icon('close')}</button></header>
      <div class="modal-body"></div>
      <footer class="modal-actions"></footer>
    </div>`;
  const bodyEl = wrap.querySelector('.modal-body');
  if (typeof body === 'string') bodyEl.innerHTML = body;
  else if (body) bodyEl.append(body);
  const foot = wrap.querySelector('.modal-actions');

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey);
    wrap.remove();
    onClose?.();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  wrap.addEventListener('click', (e) => {
    if (e.target === wrap || e.target.closest('[data-close]')) close();
  });

  const ctx = { close, body: bodyEl, el: wrap };
  for (const a of actions) {
    const b = document.createElement('button');
    b.className = `btn ${a.primary ? 'primary' : a.danger ? 'danger' : 'ghost'}`;
    b.textContent = a.label;
    b.addEventListener('click', async () => {
      b.disabled = true;
      try {
        const r = await a.onClick?.(ctx);
        if (r !== false) close();
      } catch (err) {
        toast(err.message || 'حدث خطأ', 'error');
      } finally {
        b.disabled = false;
      }
    });
    foot.append(b);
  }
  if (!actions.length) foot.remove();
  document.body.append(wrap);
  return ctx;
}

export function confirmBox(message, { danger = false, okLabel = 'تأكيد', cancelLabel = 'إلغاء' } = {}) {
  return new Promise((resolve) => {
    let answered = false;
    openModal({
      title: 'تأكيد',
      body: `<p>${esc(message)}</p>`,
      actions: [
        { label: cancelLabel, onClick: () => { answered = true; resolve(false); } },
        { label: okLabel, primary: !danger, danger, onClick: () => { answered = true; resolve(true); } },
      ],
      onClose: () => { if (!answered) resolve(false); },
    });
  });
}

// Form field markup. Numeric fields are text inputs (so "1,25" and Arabic digits work); parse with readFields.
export function field({
  key, label, value = '', type = 'text', options = [], hint = '', placeholder = '', required = false,
  list = null, rows = 3, full = false, unit = '', attrs = '', optional = false,
}) {
  const id = `f_${key}`;
  const req = required ? ' required' : '';
  const ph = placeholder ? ` placeholder="${esc(placeholder)}"` : '';
  const lbl = `<label class="lbl" for="${id}">${esc(label)}${unit ? ` <small>(${esc(unit)})</small>` : ''}${optional ? ' <small class="muted">(اختياري)</small>' : ''}</label>`;
  let control;
  if (type === 'select') {
    const opts = options.map((o) => {
      const [v, l] = Array.isArray(o) ? o : [o, o];
      return `<option value="${esc(v)}" ${String(v) === String(value) ? 'selected' : ''}>${esc(l)}</option>`;
    }).join('');
    control = `<select id="${id}" data-key="${esc(key)}"${req}>${opts}</select>`;
  } else if (type === 'textarea') {
    control = `<textarea id="${id}" data-key="${esc(key)}" rows="${rows}"${ph}>${esc(value)}</textarea>`;
  } else if (type === 'num') {
    control = `<input id="${id}" data-key="${esc(key)}" data-num="1" inputmode="decimal" autocomplete="off" value="${esc(value ?? '')}"${ph}${req}>`;
  } else if (type === 'date') {
    control = `<input type="date" id="${id}" data-key="${esc(key)}" value="${esc(value ?? '')}"${req}>`;
  } else {
    control = `<input type="text" id="${id}" data-key="${esc(key)}" value="${esc(value ?? '')}"${ph}${list ? ` list="dl_${esc(key)}"` : ''}${req}>`;
  }
  const dl = list ? `<datalist id="dl_${esc(key)}">${list.map((x) => `<option value="${esc(x)}"></option>`).join('')}</datalist>` : '';
  const hintEl = hint ? `<small class="hint">${esc(hint)}</small>` : '';
  return `<div class="field ${full ? 'full' : ''}" ${attrs}>${lbl}${control}${dl}${hintEl}</div>`;
}

// Reads every [data-key] control under root. Numeric fields become number or null (blank).
export function readFields(root) {
  const out = {};
  root.querySelectorAll('[data-key]').forEach((el) => {
    const k = el.dataset.key;
    if (el.dataset.num) {
      const n = parseNumber(el.value);
      out[k] = Number.isFinite(n) ? n : null;
    } else {
      out[k] = el.value;
    }
  });
  return out;
}

export function emptyState({ iconName = 'folder', title, text = '', action = '' }) {
  return `<div class="empty">
    <div class="empty-ico">${icon(iconName)}</div>
    <h3>${esc(title)}</h3>
    ${text ? `<p class="muted">${esc(text)}</p>` : ''}
    ${action}
  </div>`;
}

export function chip(text, tone = '') {
  return `<span class="chip ${tone}">${esc(text)}</span>`;
}

export function progressBar(pct, tone = '') {
  const v = isNum(pct) ? Math.max(0, Math.min(100, pct)) : 0;
  return `<div class="bar ${tone}" role="progressbar" aria-valuenow="${v.toFixed(0)}" aria-valuemin="0" aria-valuemax="100">
    <span style="width:${v.toFixed(1)}%"></span></div>`;
}

export function projectSelect(projects, selected, { id = 'proj', allLabel = null, key = 'projectId' } = {}) {
  const opts = [];
  if (allLabel !== null) opts.push(`<option value="">${esc(allLabel)}</option>`);
  for (const p of projects) {
    opts.push(`<option value="${esc(p.id)}" ${p.id === selected ? 'selected' : ''}>${esc(p.name || 'بدون اسم')}</option>`);
  }
  return `<select id="${id}" data-key="${key}" class="proj-select">${opts.join('')}</select>`;
}

export function csvText(headers, rows) {
  const cell = (v) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '﻿' + [headers, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
}

export function downloadText(filename, content, mime = 'text/plain;charset=utf-8') {
  // Android shell: save through the native bridge (see android/). Browsers fall through to the anchor download.
  if (globalThis.BenaNative?.saveText) {
    globalThis.BenaNative.saveText(filename, content, mime);
    return;
  }
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

// Full-screen printable report. The app shell is hidden by CSS while printing.
export function showPrintable(innerHtml, title = 'تقرير') {
  const root = $('#print-root');
  root.hidden = false;
  root.innerHTML = `
    <div class="print-toolbar no-print">
      <strong>${esc(title)}</strong>
      <div>
        <button class="btn primary" data-print>${icon('print')} طباعة / حفظ PDF</button>
        <button class="btn ghost" data-print-close>${icon('close')} إغلاق</button>
      </div>
    </div>
    <div class="print-sheet">${innerHtml}</div>`;
  root.querySelector('[data-print]').onclick = () => (globalThis.BenaNative?.printPage
    ? globalThis.BenaNative.printPage()
    : window.print());
  root.querySelector('[data-print-close]').onclick = () => { root.hidden = true; root.innerHTML = ''; };
}

export function debounce(fn, ms = 200) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}
