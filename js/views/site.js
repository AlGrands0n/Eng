// Site supervision: daily diary, observations / defects / non-conformance, inspection checklists and templates.
import { S, list, save, softDelete, getOne, newId } from '../core/db.js';
import {
  esc, icon, field, readFields, openModal, confirmBox, toast, fmtDate, todayISO, emptyState, chip,
  projectSelect, progressBar,
} from '../core/ui.js';
import { getSettings, setSettings } from '../core/settings.js';
import { projectsAll } from '../core/domain.js';

const SEVERITY = ['منخفضة', 'متوسطة', 'عالية', 'حرجة'];
const OBS_TYPES = [['observation', 'ملاحظة'], ['defect', 'عيب'], ['nonconformance', 'عدم مطابقة']];
const OBS_STATUS = [['open', 'مفتوحة'], ['in_progress', 'قيد المعالجة'], ['closed', 'مغلقة']];
const TABS = [['diary', 'السجل اليومي'], ['obs', 'الملاحظات والعيوب'], ['insp', 'الفحوصات'], ['templates', 'قوالب الفحص']];

const DEFAULT_TEMPLATES = [
  { name: 'فحص حديد التسليح قبل الصب', criteria: [
    'قطر القضبان والمسافات حسب المخطط', 'الغطاء الخرساني مطابق للمواصفة', 'الوصلات والتراكب حسب المواصفة',
    'نظافة الحديد من الصدأ والأوساخ', 'الكانات وتباعدها'] },
  { name: 'فحص الصب الخرساني', criteria: [
    'الشدات والدعامات مؤمّنة', 'قوام الخرسانة (الهبوط)', 'أخذ العينات (المكعبات)', 'الاهتزاز والتغطية الكاملة', 'بدء المعالجة بعد الصب'] },
  { name: 'فحص أعمال البناء', criteria: [
    'المونة ونسبة خلطها', 'الاستقامة والشاقولية', 'الروابط والتعشيق', 'فتحات الأبواب والشبابيك حسب المخطط'] },
];

async function ensureTemplates() {
  const existing = await list(S.templates);
  if (existing.length) return existing;
  for (const t of DEFAULT_TEMPLATES) await save(S.templates, t);
  return list(S.templates);
}

// ───────── Diary ─────────
export async function openDiaryForm(id = null, { projectId, onSaved } = {}) {
  const [projects, existing] = await Promise.all([projectsAll(), id ? getOne(S.diary, id) : null]);
  const v = existing || { projectId: projectId || getSettings().activeProjectId, date: todayISO() };
  const body = document.createElement('div');
  body.innerHTML = `<div class="form-grid">
    <div class="field"><label class="lbl" for="f_projectId">المشروع</label>
      <select id="f_projectId" data-key="projectId">${projects.map((p) => `<option value="${esc(p.id)}" ${p.id === v.projectId ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div>
    ${field({ key: 'date', label: 'التاريخ', type: 'date', value: v.date })}
    ${field({ key: 'contractor', label: 'المقاول / الفريق', value: v.contractor || '', optional: true })}
    ${field({ key: 'personnel', label: 'عدد العمالة', type: 'num', value: v.personnel ?? '', optional: true })}
    ${field({ key: 'weather', label: 'الطقس', value: v.weather || '', optional: true })}
    ${field({ key: 'activities', label: 'الأنشطة المنفذة اليوم', type: 'textarea', value: v.activities || '', full: true, rows: 3 })}
    ${field({ key: 'completedWork', label: 'الأعمال المنجزة (بالكمية إن أمكن)', type: 'textarea', value: v.completedWork || '', full: true, rows: 2 })}
    ${field({ key: 'delays', label: 'التأخيرات والأسباب', type: 'textarea', value: v.delays || '', full: true, rows: 2, optional: true })}
    ${field({ key: 'equipment', label: 'المعدات في الموقع', value: v.equipment || '', optional: true })}
    ${field({ key: 'materialsDelivered', label: 'المواد الواردة', value: v.materialsDelivered || '', optional: true })}
    ${field({ key: 'notes', label: 'ملاحظات', type: 'textarea', value: v.notes || '', full: true, rows: 2, optional: true })}
  </div>`;
  openModal({
    title: existing ? 'تعديل سجل يومي' : 'زيارة موقع جديدة',
    big: true,
    body,
    actions: [
      { label: 'إلغاء' },
      {
        label: 'حفظ',
        primary: true,
        onClick: async () => {
          const f = readFields(body);
          if (!f.date) { toast('حدد التاريخ', 'error'); return false; }
          if (!f.activities?.trim()) { toast('اكتب الأنشطة المنفذة', 'error'); return false; }
          if (f.personnel !== null && f.personnel < 0) { toast('عدد العمالة لا يكون سالباً', 'error'); return false; }
          await save(S.diary, { ...(existing || {}), ...f, personnel: f.personnel });
          setSettings({ activeProjectId: f.projectId });
          toast('تم حفظ السجل');
          onSaved?.();
        },
      },
    ],
  });
}

// ───────── Observations ─────────
export async function openObservationForm(id = null, { projectId, onSaved } = {}) {
  const [projects, existing] = await Promise.all([projectsAll(), id ? getOne(S.observations, id) : null]);
  const v = existing || { projectId: projectId || getSettings().activeProjectId, type: 'observation', severity: 'متوسطة', status: 'open', date: todayISO() };
  const body = document.createElement('div');
  body.innerHTML = `<div class="form-grid">
    <div class="field"><label class="lbl" for="f_projectId">المشروع</label>
      <select id="f_projectId" data-key="projectId">${projects.map((p) => `<option value="${esc(p.id)}" ${p.id === v.projectId ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div>
    <div class="field"><label class="lbl" for="f_type">النوع</label>
      <select id="f_type" data-key="type">${OBS_TYPES.map(([k, l]) => `<option value="${k}" ${k === v.type ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    ${field({ key: 'location', label: 'الموقع', value: v.location || '', optional: true })}
    <div class="field"><label class="lbl" for="f_severity">الخطورة</label>
      <select id="f_severity" data-key="severity">${SEVERITY.map((s) => `<option ${s === v.severity ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
    ${field({ key: 'description', label: 'وصف الملاحظة', type: 'textarea', value: v.description || '', full: true, rows: 3 })}
    ${field({ key: 'responsible', label: 'الجهة المسؤولة', value: v.responsible || '', optional: true })}
    ${field({ key: 'deadline', label: 'موعد الإغلاق', type: 'date', value: v.deadline || '', optional: true })}
    <div class="field"><label class="lbl" for="f_status">الحالة</label>
      <select id="f_status" data-key="status">${OBS_STATUS.map(([k, l]) => `<option value="${k}" ${k === v.status ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    ${field({ key: 'correctiveAction', label: 'الإجراء التصحيحي', type: 'textarea', value: v.correctiveAction || '', full: true, rows: 2, optional: true })}
  </div>`;
  openModal({
    title: existing ? 'تعديل ملاحظة' : 'تسجيل ملاحظة',
    big: true,
    body,
    actions: [
      { label: 'إلغاء' },
      {
        label: 'حفظ',
        primary: true,
        onClick: async () => {
          const f = readFields(body);
          if (!f.description?.trim()) { toast('اكتب وصف الملاحظة', 'error'); return false; }
          if (f.status === 'closed' && !f.correctiveAction?.trim()) {
            toast('أدخل الإجراء التصحيحي قبل الإغلاق', 'error');
            return false;
          }
          await save(S.observations, { ...(existing || {}), ...f, description: f.description.trim() });
          toast('تم حفظ الملاحظة');
          onSaved?.();
        },
      },
    ],
  });
}

// ───────── Inspection templates ─────────
async function templateForm(t, onSaved) {
  const body = document.createElement('div');
  body.innerHTML = `<div class="form-grid">
    ${field({ key: 'name', label: 'اسم القالب', value: t?.name || '', full: true, required: true })}
    ${field({ key: 'criteria', label: 'معايير الفحص (سطر لكل معيار)', type: 'textarea', rows: 8, value: (t?.criteria || []).join('\n'), full: true })}
  </div>`;
  openModal({
    title: t ? 'تعديل قالب فحص' : 'قالب فحص جديد',
    big: true,
    body,
    actions: [
      { label: 'إلغاء' },
      {
        label: 'حفظ',
        primary: true,
        onClick: async () => {
          const f = readFields(body);
          const criteria = (body.querySelector('[data-key="criteria"]').value || '')
            .split('\n').map((x) => x.trim()).filter(Boolean);
          if (!f.name?.trim()) { toast('اسم القالب مطلوب', 'error'); return false; }
          if (!criteria.length) { toast('أضف معياراً واحداً على الأقل', 'error'); return false; }
          await save(S.templates, { ...(t || {}), name: f.name.trim(), criteria });
          toast('تم حفظ القالب');
          onSaved?.();
        },
      },
    ],
  });
}

async function startInspectionModal(pid, templates, onSaved) {
  const body = document.createElement('div');
  body.innerHTML = `<div class="form-grid">
    <div class="field full"><label class="lbl" for="f_tpl">القالب</label>
      <select id="f_tpl" data-key="tpl">${templates.map((t) => `<option value="${esc(t.id)}">${esc(t.name)} (${t.criteria.length} معيار)</option>`).join('')}</select></div>
    ${field({ key: 'date', label: 'تاريخ الفحص', type: 'date', value: todayISO() })}
    ${field({ key: 'responsible', label: 'الجهة المسؤولة', optional: true })}
    ${field({ key: 'deadline', label: 'موعد الإنجاز', type: 'date', optional: true })}
    ${field({ key: 'location', label: 'الموقع / الجزء', optional: true, full: true })}
  </div>`;
  openModal({
    title: 'بدء فحص من قالب',
    big: true,
    body,
    actions: [
      { label: 'إلغاء' },
      {
        label: 'إنشاء الفحص',
        primary: true,
        onClick: async () => {
          const f = readFields(body);
          const tpl = templates.find((t) => t.id === f.tpl);
          if (!tpl) { toast('اختر القالب', 'error'); return false; }
          const group = newId();
          for (const criterion of tpl.criteria) {
            await save(S.inspections, {
              projectId: pid, group, templateName: tpl.name, criterion, status: 'pending',
              date: f.date, responsible: f.responsible, deadline: f.deadline, location: f.location,
              correctiveAction: '', reinspectionDate: '',
            });
          }
          toast(`تم إنشاء ${tpl.criteria.length} بنداً للفحص`);
          onSaved?.();
        },
      },
    ],
  });
}

async function rejectModal(insp, onSaved) {
  const body = document.createElement('div');
  body.innerHTML = `<div class="form-grid">
    <p class="full"><strong>${esc(insp.criterion)}</strong></p>
    ${field({ key: 'correctiveAction', label: 'الإجراء التصحيحي المطلوب', type: 'textarea', full: true, rows: 3, required: true })}
    ${field({ key: 'reinspectionDate', label: 'موعد إعادة الفحص', type: 'date', optional: true })}
  </div>`;
  openModal({
    title: 'رفض البند',
    body,
    actions: [
      { label: 'إلغاء' },
      {
        label: 'تسجيل الرفض',
        danger: true,
        onClick: async () => {
          const f = readFields(body);
          if (!f.correctiveAction?.trim()) { toast('الرفض يتطلب إجراءً تصحيحياً', 'error'); return false; }
          const fresh = await getOne(S.inspections, insp.id);
          await save(S.inspections, { ...fresh, status: 'rejected', correctiveAction: f.correctiveAction, reinspectionDate: f.reinspectionDate || '' });
          onSaved?.();
        },
      },
    ],
  });
}

// ───────── Tab renderers ─────────
async function diaryTab(body, pid, projects) {
  const rows = (await list(S.diary)).filter((d) => !pid || d.projectId === pid);
  body.innerHTML = `
    <section class="toolbar"><button class="btn primary" data-add>${icon('plus')} زيارة موقع</button></section>
    ${rows.length ? `<div class="cards">${rows.map((d) => `
      <article class="card" data-id="${esc(d.id)}">
        <div class="row-between"><strong>${fmtDate(d.date)}</strong>
          <span class="muted small">${esc(projects.find((p) => p.id === d.projectId)?.name || '')}</span></div>
        <div><b>الأنشطة:</b> ${esc(d.activities)}</div>
        <div class="small"><b>المنجز:</b> ${esc(d.completedWork || '—')}</div>
        ${d.delays ? `<div class="warn">تأخيرات: ${esc(d.delays)}</div>` : ''}
        <div class="small muted">العمالة: ${esc(d.personnel ?? '—')} · المقاول: ${esc(d.contractor || '—')} · المعدات: ${esc(d.equipment || '—')} · الطقس: ${esc(d.weather || '—')}</div>
        <div class="actions">
          <button class="btn small ghost" data-act="edit">${icon('edit')} تعديل</button>
          <button class="btn small ghost danger-text" data-act="del">${icon('trash')}</button>
        </div></article>`).join('')}</div>`
      : emptyState({ iconName: 'calendar', title: 'لا توجد زيارات مسجلة', text: 'سجّل زيارتك اليومية للموقع.' })}`;
  body.onclick = async (e) => {
    if (e.target.closest('[data-add]')) return openDiaryForm(null, { projectId: pid, onSaved: () => diaryTab(body, pid, projects) });
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const id = b.closest('[data-id]').dataset.id;
    if (b.dataset.act === 'edit') return openDiaryForm(id, { onSaved: () => diaryTab(body, pid, projects) });
    if (b.dataset.act === 'del') {
      if (!(await confirmBox('حذف هذا السجل اليومي؟ يمكن استعادته من الإعدادات.', { danger: true, okLabel: 'حذف' }))) return;
      await softDelete(S.diary, id);
      diaryTab(body, pid, projects);
    }
  };
}

async function obsTab(body, pid, projects) {
  let statusF = '';
  const paint = async () => {
    const all = (await list(S.observations)).filter((o) => !pid || o.projectId === pid);
    const rows = all.filter((o) => !statusF || o.status === statusF);
    const today = todayISO();
    body.innerHTML = `
      <section class="toolbar">
        <select id="o-status" aria-label="الحالة"><option value="">كل الحالات</option>
          ${OBS_STATUS.map(([k, l]) => `<option value="${k}" ${statusF === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <button class="btn primary" data-add>${icon('plus')} تسجيل ملاحظة</button>
      </section>
      ${rows.length ? `<div class="cards">${rows.map((o) => {
    const overdue = o.status !== 'closed' && o.deadline && o.deadline < today;
    return `<article class="card ${overdue ? 'overdue' : ''}" data-id="${esc(o.id)}">
          <div class="row-between"><strong>${esc(o.description)}</strong>
            ${chip(OBS_TYPES.find(([k]) => k === o.type)?.[1] || o.type, o.severity === 'حرجة' || o.severity === 'عالية' ? 'warn-chip' : '')}</div>
          <div class="small muted">${esc(o.location || 'بدون موقع')} · ${esc(projects.find((p) => p.id === o.projectId)?.name || '')} · الخطورة: ${esc(o.severity)}</div>
          <div class="small">المسؤول: ${esc(o.responsible || '—')} · الموعد: ${fmtDate(o.deadline)} ${overdue ? '<b class="warn-inline">متأخر</b>' : ''}</div>
          ${o.correctiveAction ? `<div class="small"><b>الإجراء:</b> ${esc(o.correctiveAction)}</div>` : ''}
          <div class="actions">
            <span class="chip">${esc(OBS_STATUS.find(([k]) => k === o.status)?.[1] || o.status)}</span>
            <button class="btn small ghost" data-act="edit">${icon('edit')} تعديل</button>
            ${o.status !== 'closed' ? '<button class="btn small primary" data-act="close">إغلاق</button>' : ''}
            <button class="btn small ghost danger-text" data-act="del">${icon('trash')}</button>
          </div></article>`;
  }).join('')}</div>` : emptyState({ iconName: 'alert', title: 'لا توجد ملاحظات', text: 'سجّل الملاحظات والعيوب وعدم المطابقة هنا.' })}`;
    body.querySelector('#o-status').onchange = (e) => { statusF = e.target.value; paint(); };
  };
  await paint();
  body.onclick = async (e) => {
    if (e.target.closest('[data-add]')) return openObservationForm(null, { projectId: pid, onSaved: paint });
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const id = b.closest('[data-id]').dataset.id;
    if (b.dataset.act === 'edit') return openObservationForm(id, { onSaved: paint });
    if (b.dataset.act === 'close') {
      const o = await getOne(S.observations, id);
      if (!o.correctiveAction?.trim()) return openObservationForm(id, { onSaved: paint });
      await save(S.observations, { ...o, status: 'closed' });
      toast('تم إغلاق الملاحظة');
      return paint();
    }
    if (b.dataset.act === 'del') {
      if (!(await confirmBox('حذف هذه الملاحظة؟', { danger: true, okLabel: 'حذف' }))) return;
      await softDelete(S.observations, id);
      paint();
    }
  };
}

async function inspTab(body, pid, projects) {
  const templates = await ensureTemplates();
  const all = (await list(S.inspections)).filter((i) => !pid || i.projectId === pid);
  const groups = {};
  for (const i of all) {
    const key = i.group || i.id;
    groups[key] ||= { name: i.templateName || 'فحص', date: i.date, location: i.location, items: [] };
    groups[key].items.push(i);
  }
  const pending = all.filter((i) => i.status === 'pending').length;
  body.innerHTML = `
    <section class="toolbar">
      <button class="btn primary" data-start>${icon('shield')} بدء فحص من قالب</button>
      <span class="chip">معلّقة: ${pending}</span>
    </section>
    ${Object.keys(groups).length ? Object.entries(groups).map(([key, g]) => {
    const accepted = g.items.filter((i) => i.status === 'accepted').length;
    return `<article class="card" data-group="${esc(key)}">
        <div class="row-between"><strong>${esc(g.name)}</strong><span class="small muted">${fmtDate(g.date)} · ${esc(g.location || '')}</span></div>
        ${progressBar(g.items.length ? (accepted / g.items.length) * 100 : 0)}
        ${g.items.map((i) => `
          <div class="insp-row" data-id="${esc(i.id)}">
            <span class="insp-text">${esc(i.criterion)}</span>
            <span class="chip ${i.status === 'accepted' ? 'ok' : i.status === 'rejected' ? 'warn-chip' : ''}">${i.status === 'accepted' ? 'مقبول' : i.status === 'rejected' ? 'مرفوض' : 'معلّق'}</span>
            <button class="btn small ghost" data-set="accepted">قبول</button>
            <button class="btn small ghost danger-text" data-set="rejected">رفض</button>
            ${i.status === 'rejected' ? `<div class="small warn">الإجراء: ${esc(i.correctiveAction || '—')} · إعادة الفحص: ${fmtDate(i.reinspectionDate)}</div>` : ''}
          </div>`).join('')}
      </article>`;
  }).join('') : emptyState({ iconName: 'shield', title: 'لا توجد فحوصات', text: 'ابدأ فحصاً من قالب جاهز وعدّله كما تشاء.' })}`;
  body.onclick = async (e) => {
    if (e.target.closest('[data-start]')) return startInspectionModal(pid, templates, () => inspTab(body, pid, projects));
    const b = e.target.closest('[data-set]');
    if (!b) return;
    const row = b.closest('.insp-row');
    const insp = await getOne(S.inspections, row.dataset.id);
    if (b.dataset.set === 'rejected') return rejectModal(insp, () => inspTab(body, pid, projects));
    await save(S.inspections, { ...insp, status: 'accepted', correctiveAction: '', reinspectionDate: '' });
    inspTab(body, pid, projects);
  };
}

async function templatesTab(body) {
  const templates = await ensureTemplates();
  body.innerHTML = `
    <section class="toolbar"><button class="btn primary" data-add>${icon('plus')} قالب جديد</button></section>
    <div class="cards">${templates.map((t) => `
      <article class="card" data-id="${esc(t.id)}">
        <strong>${esc(t.name)}</strong>
        <ul class="plain">${t.criteria.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>
        <div class="actions"><button class="btn small ghost" data-act="edit">${icon('edit')} تعديل</button></div>
      </article>`).join('')}</div>`;
  body.onclick = async (e) => {
    if (e.target.closest('[data-add]')) return templateForm(null, () => templatesTab(body));
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const id = b.closest('[data-id]').dataset.id;
    return templateForm(await getOne(S.templates, id), () => templatesTab(body));
  };
}

export async function renderSite(root, { projectId: fixedProject = null, embedded = false, tab = 'diary' } = {}) {
  const projects = await projectsAll({ includeArchived: true });
  let pid = fixedProject || getSettings().activeProjectId || projects[0]?.id || '';
  let current = tab;
  const pickerHtml = embedded ? '' : `<section class="toolbar">${projectSelect(projects, pid, { id: 's-proj' })}</section>`;
  root.innerHTML = `
    ${pickerHtml}
    <nav class="tabs">${TABS.map(([k, l]) => `<button class="tab ${k === current ? 'on' : ''}" data-tab="${k}">${esc(l)}</button>`).join('')}</nav>
    <div id="site-body"></div>`;
  const body = root.querySelector('#site-body');
  const paint = async () => {
    if (current === 'diary') await diaryTab(body, pid, projects);
    if (current === 'obs') await obsTab(body, pid, projects);
    if (current === 'insp') await inspTab(body, pid, projects);
    if (current === 'templates') await templatesTab(body);
  };
  root.querySelector('#s-proj')?.addEventListener('change', (e) => { pid = e.target.value; setSettings({ activeProjectId: pid }); paint(); });
  root.onclick = (e) => {
    const t = e.target.closest('[data-tab]');
    if (!t) return;
    current = t.dataset.tab;
    root.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === current));
    paint();
  };
  await paint();
}
