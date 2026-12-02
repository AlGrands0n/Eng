// Notes, tasks and reminders. Reminders show as in-app toasts; system notifications are used only when the user grants permission.
import { S, list, save, softDelete, getOne } from '../core/db.js';
import { esc, icon, field, readFields, openModal, confirmBox, toast, fmtDate, emptyState, chip, debounce } from '../core/ui.js';
import { getSettings } from '../core/settings.js';
import { projectsAll } from '../core/domain.js';

const TABS = [['notes', 'الملاحظات'], ['tasks', 'المهام والتذكيرات']];
const PRIORITY = [['normal', 'عادية'], ['important', 'مهمة'], ['urgent', 'عاجلة']];
const PRIORITY_LABEL = Object.fromEntries(PRIORITY);
const PRIORITY_RANK = { urgent: 0, important: 1, normal: 2 };

const projOpts = (projects, selected, allLabel = '— بدون مشروع —') =>
  `<option value="">${esc(allLabel)}</option>` +
  projects.map((p) => `<option value="${esc(p.id)}" ${p.id === selected ? 'selected' : ''}>${esc(p.name)}</option>`).join('');
const nameOf = (projects, id) => projects.find((p) => p.id === id)?.name || '';
const isDue = (t) => !t.done && !!t.dueAt && new Date(t.dueAt).getTime() <= Date.now();

// Speech-to-text into a textarea, only where the browser supports it.
function attachDictation(btn, target) {
  const SR = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
  if (!SR) { btn.hidden = true; return; }
  const rec = new SR();
  rec.lang = 'ar-SA';
  rec.interimResults = false;
  rec.onresult = (e) => {
    const text = [...e.results].map((r) => r[0].transcript).join(' ');
    target.value = target.value ? `${target.value} ${text}` : text;
  };
  rec.onerror = () => toast('تعذّر التعرّف على الصوت', 'error');
  btn.onclick = () => {
    try { rec.start(); toast('تحدّث الآن…'); } catch { toast('الإدخال الصوتي يعمل بالفعل', 'error'); }
  };
}

// ───────── Notes ─────────
export async function openNoteForm(id, { onSaved } = {}) {
  const [projects, existing] = await Promise.all([projectsAll({ includeArchived: true }), id ? getOne(S.notes, id) : null]);
  const v = existing || { projectId: getSettings().activeProjectId || '' };
  const body = document.createElement('div');
  body.innerHTML = `<div class="form-grid">
    ${field({ key: 'title', label: 'العنوان', value: v.title || '', required: true, full: true })}
    <div class="field full">
      <label class="lbl" for="f_body">المحتوى</label>
      <textarea id="f_body" data-key="body" rows="6">${esc(v.body || '')}</textarea>
      <div class="actions"><button type="button" class="btn small ghost" data-mic>${icon('mic')} إملاء صوتي</button></div>
    </div>
    <div class="field full">
      <label class="lbl" for="f_projectId">المشروع</label>
      <select id="f_projectId" data-key="projectId">${projOpts(projects, v.projectId)}</select>
    </div>
  </div>`;
  attachDictation(body.querySelector('[data-mic]'), body.querySelector('#f_body'));
  openModal({
    title: existing ? 'تعديل ملاحظة' : 'ملاحظة جديدة',
    big: true,
    body,
    actions: [
      { label: 'إلغاء' },
      {
        label: 'حفظ',
        primary: true,
        onClick: async () => {
          const f = readFields(body);
          if (!f.title?.trim()) { toast('أدخل العنوان', 'error'); return false; }
          await save(S.notes, { ...(existing || {}), title: f.title.trim(), body: f.body || '', projectId: f.projectId || '' });
          toast('تم الحفظ');
          onSaved?.();
        },
      },
    ],
  });
}

async function notesTab(body, filterPid, projects) {
  let q = '';
  const paint = async () => {
    const all = (await list(S.notes))
      .filter((n) => !filterPid || n.projectId === filterPid)
      .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    const needle = q.trim();
    const rows = all.filter((n) => !needle || `${n.title} ${n.body}`.includes(needle));
    body.querySelector('#notes-list').innerHTML = rows.length
      ? `<div class="cards">${rows.map((n) => `
          <article class="card ${n.pinned ? 'pinned' : ''}" data-id="${esc(n.id)}">
            <div class="row-between"><strong>${esc(n.title)}</strong>
              ${n.pinned ? chip('مثبّتة') : ''}</div>
            ${n.body ? `<p class="note-body">${esc(n.body)}</p>` : ''}
            <div class="small muted">${esc(nameOf(projects, n.projectId) || 'بدون مشروع')} · ${fmtDate(n.updatedAt)}</div>
            <div class="actions">
              <button class="btn small ghost" data-act="edit">${icon('edit')} تعديل</button>
              <button class="btn small ghost" data-act="pin">${n.pinned ? 'إلغاء التثبيت' : 'تثبيت'}</button>
              <button class="btn small ghost danger-text" data-act="del">${icon('trash')}</button>
            </div>
          </article>`).join('')}</div>`
      : emptyState({ iconName: 'note', title: 'لا توجد ملاحظات', text: 'اكتب ملاحظة أو أملها صوتياً.' });
  };
  body.innerHTML = `
    <section class="toolbar">
      <input type="search" id="notes-q" placeholder="بحث في الملاحظات" aria-label="بحث في الملاحظات">
      <button class="btn primary" data-add>${icon('plus')} ملاحظة جديدة</button>
    </section>
    <div id="notes-list"></div>`;
  body.querySelector('#notes-q').oninput = debounce((e) => { q = e.target.value; paint(); }, 150);
  body.onclick = async (e) => {
    if (e.target.closest('[data-add]')) return openNoteForm(null, { onSaved: paint });
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const id = b.closest('[data-id]').dataset.id;
    if (b.dataset.act === 'edit') return openNoteForm(id, { onSaved: paint });
    if (b.dataset.act === 'pin') {
      const n = await getOne(S.notes, id);
      await save(S.notes, { ...n, pinned: !n.pinned });
      return paint();
    }
    if (b.dataset.act === 'del') {
      if (!(await confirmBox('حذف هذه الملاحظة؟', { danger: true, okLabel: 'حذف' }))) return;
      await softDelete(S.notes, id);
      paint();
    }
  };
  await paint();
}

// ───────── Tasks & reminders ─────────
export async function openTaskForm(id, { onSaved } = {}) {
  const [projects, existing] = await Promise.all([projectsAll({ includeArchived: true }), id ? getOne(S.tasks, id) : null]);
  const v = existing || { priority: 'normal', projectId: getSettings().activeProjectId || '' };
  const body = document.createElement('div');
  body.innerHTML = `<div class="form-grid">
    ${field({ key: 'title', label: 'المهمة', value: v.title || '', required: true, full: true })}
    <div class="field">
      <label class="lbl" for="f_priority">الأولوية</label>
      <select id="f_priority" data-key="priority">${PRIORITY.map(([k, l]) => `<option value="${k}" ${k === v.priority ? 'selected' : ''}>${l}</option>`).join('')}</select>
    </div>
    <div class="field">
      <label class="lbl" for="f_dueAt">التذكير / الموعد (اختياري)</label>
      <input type="datetime-local" id="f_dueAt" data-key="dueAt" value="${esc(v.dueAt || '')}">
    </div>
    <div class="field full">
      <label class="lbl" for="f_projectId">المشروع</label>
      <select id="f_projectId" data-key="projectId">${projOpts(projects, v.projectId)}</select>
    </div>
  </div>`;
  openModal({
    title: existing ? 'تعديل مهمة' : 'مهمة جديدة',
    big: true,
    body,
    actions: [
      { label: 'إلغاء' },
      {
        label: 'حفظ',
        primary: true,
        onClick: async () => {
          const f = readFields(body);
          if (!f.title?.trim()) { toast('أدخل عنوان المهمة', 'error'); return false; }
          // A changed due time re-arms the reminder.
          const reminded = existing && existing.dueAt === f.dueAt ? !!existing.reminded : false;
          await save(S.tasks, {
            ...(existing || {}),
            title: f.title.trim(),
            priority: f.priority,
            dueAt: f.dueAt || '',
            projectId: f.projectId || '',
            done: existing?.done ?? false,
            reminded,
          });
          toast('تم حفظ المهمة');
          onSaved?.();
        },
      },
    ],
  });
}

async function tasksTab(body, filterPid, projects) {
  const paint = async () => {
    const all = (await list(S.tasks)).filter((t) => !filterPid || t.projectId === filterPid);
    const open = all
      .filter((t) => !t.done)
      .sort((a, b) => (a.dueAt || '￿').localeCompare(b.dueAt || '￿') || PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]);
    const done = all.filter((t) => t.done);
    const due = open.filter(isDue);
    const card = (t) => `
      <article class="card task ${isDue(t) ? 'overdue' : ''} ${t.priority === 'urgent' ? 'urgent' : ''}" data-id="${esc(t.id)}">
        <label class="task-main">
          <input type="checkbox" data-toggle ${t.done ? 'checked' : ''} aria-label="إنجاز">
          <span class="${t.done ? 'struck' : ''}">${esc(t.title)}</span>
        </label>
        <div class="small muted">
          ${t.dueAt ? `الموعد: ${esc(String(t.dueAt).replace('T', ' '))}` : 'بدون موعد'}
          · ${esc(PRIORITY_LABEL[t.priority] || 'عادية')}
          ${nameOf(projects, t.projectId) ? `· ${esc(nameOf(projects, t.projectId))}` : ''}
          ${isDue(t) ? '<b class="warn-inline">مستحقة</b>' : ''}
        </div>
        <div class="actions">
          <button class="btn small ghost" data-act="edit">${icon('edit')} تعديل</button>
          <button class="btn small ghost danger-text" data-act="del">${icon('trash')}</button>
        </div>
      </article>`;
    const notifyBtn = 'Notification' in globalThis && Notification.permission === 'default'
      ? '<button class="btn ghost" data-notify>تفعيل إشعارات النظام</button>' : '';
    body.querySelector('#tasks-list').innerHTML = `
      ${due.length ? `<h3>مستحقة الآن</h3><div class="cards">${due.map(card).join('')}</div>` : ''}
      <h3>المهام المفتوحة (${open.length})</h3>
      ${open.length ? `<div class="cards">${open.filter((t) => !isDue(t)).map(card).join('')}</div>`
        : emptyState({ iconName: 'check', title: 'لا توجد مهام مفتوحة', text: 'أضف مهمة مع موعد لتصلك تذكيراتها.' })}
      ${done.length ? `<details><summary>المنجزة (${done.length})</summary><div class="cards">${done.map(card).join('')}</div></details>` : ''}`;
    body.querySelector('#tasks-notify-slot').innerHTML = notifyBtn;
  };
  body.innerHTML = `
    <section class="toolbar">
      <span id="tasks-notify-slot"></span>
      <button class="btn primary" data-add>${icon('plus')} مهمة جديدة</button>
    </section>
    <div id="tasks-list"></div>`;
  body.onclick = async (e) => {
    if (e.target.closest('[data-add]')) return openTaskForm(null, { onSaved: paint });
    if (e.target.closest('[data-notify]')) {
      const r = await Notification.requestPermission();
      toast(r === 'granted' ? 'تم تفعيل إشعارات النظام' : 'ستظهر التذكيرات داخل التطبيق');
      return paint();
    }
    const cb = e.target.closest('[data-toggle]');
    if (cb) {
      const id = cb.closest('[data-id]').dataset.id;
      const t = await getOne(S.tasks, id);
      await save(S.tasks, { ...t, done: cb.checked });
      return paint();
    }
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const id = b.closest('[data-id]').dataset.id;
    if (b.dataset.act === 'edit') return openTaskForm(id, { onSaved: paint });
    if (b.dataset.act === 'del') {
      if (!(await confirmBox('حذف هذه المهمة؟', { danger: true, okLabel: 'حذف' }))) return;
      await softDelete(S.tasks, id);
      paint();
    }
  };
  await paint();
}

export async function renderNotes(root, { projectId: fixedProject = null, embedded = false, tab = 'notes' } = {}) {
  const projects = await projectsAll({ includeArchived: true });
  let filterPid = fixedProject || '';
  let current = tab;
  root.innerHTML = `
    ${embedded ? '' : `<section class="toolbar">
      <select id="n-proj" aria-label="تصفية حسب المشروع">${projOpts(projects, filterPid, 'كل المشاريع')}</select></section>`}
    <nav class="tabs">${TABS.map(([k, l]) => `<button class="tab ${k === current ? 'on' : ''}" data-tab="${k}">${esc(l)}</button>`).join('')}</nav>
    <div id="notes-body"></div>`;
  const bodyEl = root.querySelector('#notes-body');
  const paint = () => (current === 'notes' ? notesTab(bodyEl, filterPid, projects) : tasksTab(bodyEl, filterPid, projects));
  root.querySelector('#n-proj')?.addEventListener('change', (e) => { filterPid = e.target.value; paint(); });
  root.onclick = (e) => {
    const t = e.target.closest('[data-tab]');
    if (!t) return;
    current = t.dataset.tab;
    root.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === current));
    paint();
  };
  await paint();
}

// Checks every 30 seconds for due tasks. Each reminder fires once per due time.
let reminderTimer = null;
export function startReminderLoop() {
  if (reminderTimer) return;
  const check = async () => {
    const tasks = await list(S.tasks);
    for (const t of tasks) {
      if (!isDue(t) || t.reminded) continue;
      toast(`تذكير: ${t.title}`, 'info');
      if (globalThis.Notification?.permission === 'granted') {
        try { new Notification('BENA\'AK ENGINEER — تذكير', { body: t.title, tag: t.id }); } catch { /* ignored */ }
      }
      await save(S.tasks, { ...t, reminded: true });
    }
  };
  check().catch(() => {});
  reminderTimer = setInterval(() => check().catch(() => {}), 30000);
}
