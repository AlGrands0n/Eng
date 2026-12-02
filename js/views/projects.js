// Projects: list, create/edit, duplicate (with BOQ structure), archive, and a project page with tabs.
import { S, list, save, softDelete, getOne } from '../core/db.js';
import {
  esc, icon, field, readFields, openModal, confirmBox, toast, fmtNum, fmtDate, emptyState, progressBar, chip,
  debounce,
} from '../core/ui.js';
import { setSettings } from '../core/settings.js';
import {
  projectsAll, projectStats, PROJECT_CATEGORIES, PROJECT_STATUS,
} from '../core/domain.js';
import { renderBook } from './measure.js';
import { renderBoq } from './boq.js';
import { renderSite } from './site.js';
import { renderMoney } from './money.js';
import { renderPhotos } from './photos.js';
import { showReport } from './reports.js';

const STATUS_LABEL = Object.fromEntries(PROJECT_STATUS);

export async function openProjectForm(id = null, { onSaved } = {}) {
  const p = id ? await getOne(S.projects, id) : { status: 'active', retentionPct: 10, advanceRecoveryPct: 0 };
  const body = document.createElement('div');
  body.innerHTML = `
    <div class="form-grid">
      ${field({ key: 'name', label: 'اسم المشروع', value: p.name || '', required: true, full: true })}
      ${field({ key: 'client', label: 'المالك / العميل', value: p.client || '' })}
      ${field({ key: 'contractor', label: 'المقاول', value: p.contractor || '' })}
      ${field({ key: 'consultant', label: 'الاستشاري', value: p.consultant || '' })}
      ${field({ key: 'supervisor', label: 'مهندس الإشراف', value: p.supervisor || '' })}
      ${field({ key: 'location', label: 'الموقع', value: p.location || '' })}
      ${field({ key: 'site', label: 'اسم الموقع / القطعة', value: p.site || '', optional: true })}
      <div class="field"><label class="lbl" for="f_category">نوع المشروع</label>
        <select id="f_category" data-key="category">${PROJECT_CATEGORIES.map((c) => `<option ${c === p.category ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div>
      <div class="field"><label class="lbl" for="f_status">الحالة</label>
        <select id="f_status" data-key="status">${PROJECT_STATUS.map(([v, l]) => `<option value="${v}" ${v === p.status ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>
      ${field({ key: 'description', label: 'وصف المشروع', type: 'textarea', value: p.description || '', full: true, rows: 2 })}
      ${field({ key: 'startDate', label: 'تاريخ البدء', type: 'date', value: p.startDate || '' })}
      ${field({ key: 'endDate', label: 'تاريخ الانتهاء التعاقدي', type: 'date', value: p.endDate || '' })}
      ${field({ key: 'contractValue', label: 'قيمة العقد', type: 'num', value: p.contractValue ?? '' })}
      ${field({ key: 'builtArea', label: 'المساحة المبنية', type: 'num', unit: 'م²', value: p.builtArea ?? '', optional: true })}
      ${field({ key: 'buildings', label: 'عدد المباني', type: 'num', value: p.buildings ?? '', optional: true })}
      ${field({ key: 'floors', label: 'عدد الطوابق', type: 'num', value: p.floors ?? '', optional: true })}
      ${field({ key: 'retentionPct', label: 'نسبة الضمان المحتجز', type: 'num', unit: '%', value: p.retentionPct ?? '', hint: 'تُطبَّق على المستخلصات' })}
      ${field({ key: 'advancePayment', label: 'الدفعة المقدمة', type: 'num', value: p.advancePayment ?? '', optional: true })}
      ${field({ key: 'advanceRecoveryPct', label: 'نسبة استرداد الدفعة المقدمة', type: 'num', unit: '%', value: p.advanceRecoveryPct ?? '', optional: true })}
      ${field({ key: 'refDocs', label: 'المستندات المرجعية', type: 'textarea', value: p.refDocs || '', full: true, rows: 2, hint: 'أرقام المخططات والمواصفات والعقد' })}
    </div>`;
  openModal({
    title: id ? 'تعديل المشروع' : 'مشروع جديد',
    big: true,
    body,
    actions: [
      { label: 'إلغاء' },
      {
        label: 'حفظ',
        primary: true,
        onClick: async () => {
          const f = readFields(body);
          if (!f.name?.trim()) { toast('اسم المشروع مطلوب', 'error'); return false; }
          for (const k of ['contractValue', 'builtArea', 'buildings', 'floors', 'retentionPct', 'advancePayment', 'advanceRecoveryPct']) {
            if (f[k] !== null && f[k] < 0) { toast('لا تكون القيم سالبة', 'error'); return false; }
          }
          if (f.retentionPct !== null && f.retentionPct > 100) { toast('نسبة الضمان لا تتجاوز 100', 'error'); return false; }
          if (f.startDate && f.endDate && f.endDate < f.startDate) { toast('تاريخ الانتهاء قبل البدء', 'error'); return false; }
          const rec = { ...(p || {}), ...f, name: f.name.trim() };
          delete rec.id;
          const saved = await save(S.projects, id ? { ...rec, id } : rec);
          setSettings({ activeProjectId: saved.id });
          toast('تم حفظ المشروع');
          onSaved?.(saved);
          if (!id) location.hash = `#/projects/${saved.id}`;
        },
      },
    ],
  });
}

async function duplicateProject(id) {
  const src = await getOne(S.projects, id);
  if (!src) return;
  const { id: _i, createdAt, updatedAt, deletedAt, ...rest } = src;
  const copy = await save(S.projects, { ...rest, name: `${src.name} (نسخة)`, status: 'active' });
  const items = (await list(S.boq)).filter((b) => b.projectId === id);
  for (const it of items) {
    const { id: _x, createdAt: _c, updatedAt: _u, progressLog, ...item } = it;
    await save(S.boq, { ...item, projectId: copy.id, progressLog: [] });
  }
  toast(`تم إنشاء النسخة مع ${items.length} بند من جدول الكميات`);
  location.hash = `#/projects/${copy.id}`;
}

function cardHTML(p, st, fav) {
  const pct = st?.progressPct;
  return `
    <article class="card project-card" data-id="${esc(p.id)}">
      <div class="row-between">
        <a class="proj-title" href="#/projects/${esc(p.id)}"><strong>${esc(p.name)}</strong></a>
        <button class="icon-btn ${fav ? 'fav-on' : ''}" data-act="fav" aria-label="تفضيل" aria-pressed="${fav}">${icon('star')}</button>
      </div>
      <div class="muted small">${esc(p.client || '—')} · ${esc(p.location || '—')} · ${esc(p.category || '')}</div>
      <div class="row-between small"><span>الإنجاز المالي</span><b>${pct === null || pct === undefined ? '—' : fmtNum(pct, 1) + ' %'}</b></div>
      ${progressBar(pct)}
      <div class="actions">
        ${chip(STATUS_LABEL[p.status] || p.status, p.status === 'active' ? 'ok' : '')}
        <a class="btn small ghost" href="#/projects/${esc(p.id)}">فتح</a>
        <button class="btn small ghost" data-act="dup">${icon('copy')} نسخ</button>
        <button class="btn small ghost" data-act="archive">${icon('archive')} ${p.status === 'archived' ? 'استعادة' : 'أرشفة'}</button>
      </div>
    </article>`;
}

export async function renderProjectsList(root) {
  let q = '';
  let statusF = '';

  root.innerHTML = `
    <section class="toolbar">
      <input type="search" id="p-q" placeholder="بحث بالاسم أو المالك أو الموقع" aria-label="بحث المشاريع">
      <select id="p-status" aria-label="الحالة">
        <option value="">كل الحالات</option>
        ${PROJECT_STATUS.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('')}
      </select>
      <button class="btn primary" id="p-add">${icon('plus')} مشروع جديد</button>
    </section>
    <div id="p-list" class="cards"></div>`;

  const listEl = root.querySelector('#p-list');
  async function refresh() {
    const rows = (await projectsAll({ includeArchived: true }))
      .filter((p) => !statusF || p.status === statusF)
      .filter((p) => !q || [p.name, p.client, p.location].some((x) => (x || '').toLowerCase().includes(q)))
      .sort((a, b) => Number(!!b.favorite) - Number(!!a.favorite));
    const stats = {};
    for (const p of rows) stats[p.id] = await projectStats(p.id);
    listEl.innerHTML = rows.length
      ? rows.map((p) => cardHTML(p, stats[p.id], !!p.favorite)).join('')
      : emptyState({
        iconName: 'folder', title: 'لا توجد مشاريع',
        text: 'أنشئ مشروعك الأول، ثم أضف القياسات وجدول الكميات.',
        action: `<button class="btn primary" data-add>${icon('plus')} مشروع جديد</button>`,
      });
  }

  root.querySelector('#p-add').onclick = () => openProjectForm(null, { onSaved: refresh });
  root.querySelector('#p-q').addEventListener('input', debounce((e) => { q = e.target.value.trim().toLowerCase(); refresh(); }, 150));
  root.querySelector('#p-status').onchange = (e) => { statusF = e.target.value; refresh(); };
  root.onclick = async (e) => {
    if (e.target.closest('[data-add]')) return openProjectForm(null, { onSaved: refresh });
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const id = btn.closest('[data-id]').dataset.id;
    const act = btn.dataset.act;
    if (act === 'fav') {
      const p = await getOne(S.projects, id);
      await save(S.projects, { ...p, favorite: !p.favorite }, { revision: false });
      return refresh();
    }
    if (act === 'dup') return duplicateProject(id);
    if (act === 'archive') {
      const p = await getOne(S.projects, id);
      const next = p.status === 'archived' ? 'active' : 'archived';
      if (next === 'archived' && !(await confirmBox('تأرشفة المشروع تُخفيه من القوائم الافتراضية. البيانات محفوظة ويمكن استعادته.'))) return;
      await save(S.projects, { ...p, status: next });
      toast(next === 'archived' ? 'تمت الأرشفة' : 'تمت الاستعادة');
      refresh();
    }
  };
  await refresh();
}

const TABS = [
  ['summary', 'الملخص'],
  ['measure', 'القياسات'],
  ['boq', 'جدول الكميات'],
  ['site', 'الإشراف'],
  ['money', 'التكاليف والمستخلصات'],
  ['photos', 'الصور'],
];

async function renderSummary(root, p, onChange) {
  const st = await projectStats(p.id);
  const kv = [
    ['العميل', p.client], ['المقاول', p.contractor], ['الاستشاري', p.consultant], ['مهندس الإشراف', p.supervisor],
    ['الموقع', p.location], ['النوع', p.category], ['تاريخ البدء', fmtDate(p.startDate)],
    ['تاريخ الانتهاء', fmtDate(p.endDate)], ['قيمة العقد', p.contractValue !== undefined && p.contractValue !== '' ? fmtNum(p.contractValue, 2) : ''],
    ['المساحة المبنية', p.builtArea ? `${fmtNum(p.builtArea, 1)} م²` : ''],
    ['عدد المباني / الطوابق', [p.buildings, p.floors].filter((x) => x !== undefined && x !== '').join(' / ')],
    ['المستندات المرجعية', p.refDocs],
  ];
  root.innerHTML = `
    <section class="kpis">
      <div class="kpi"><span>الإنجاز المالي</span><b>${st.progressPct === null ? '—' : fmtNum(st.progressPct, 1) + ' %'}</b>${progressBar(st.progressPct)}</div>
      <div class="kpi"><span>نسبة الزمن المنقضي</span><b>${st.timePct === null ? '—' : fmtNum(st.timePct, 1) + ' %'}</b>${progressBar(st.timePct, 'time')}</div>
      <div class="kpi"><span>التكلفة المقدرة</span><b>${fmtNum(st.estimatedCost, 2)}</b></div>
      <div class="kpi"><span>التكلفة الفعلية</span><b>${fmtNum(st.actualCost, 2)}</b></div>
      <div class="kpi"><span>ملاحظات مفتوحة</span><b>${st.openObs}</b></div>
      <div class="kpi"><span>فحوصات معلقة</span><b>${st.pendingInsp}</b></div>
    </section>
    <section class="card">
      <h3>بيانات المشروع</h3>
      <table class="kv">${kv.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v || '—')}</td></tr>`).join('')}</table>
      ${p.description ? `<p>${esc(p.description)}</p>` : ''}
    </section>
    <section class="actions">
      <button class="btn ghost" data-act="edit">${icon('edit')} تعديل البيانات</button>
      <button class="btn ghost" data-act="rep-summary">${icon('book')} ملخص المشروع</button>
      <button class="btn ghost" data-act="rep-costs">${icon('money')} ملخص التكاليف</button>
      <button class="btn ghost danger-text" data-act="delete">${icon('trash')} نقل إلى المحذوفات</button>
    </section>`;
  root.onclick = async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const a = b.dataset.act;
    if (a === 'edit') return openProjectForm(p.id, { onSaved: onChange });
    if (a === 'rep-summary') return showReport('summary', p.id);
    if (a === 'rep-costs') return showReport('costs', p.id);
    if (a === 'delete') {
      if (!(await confirmBox('سيُنقل المشروع إلى المحذوفات (البيانات تبقى قابلة للاستعادة).', { danger: true, okLabel: 'نقل' }))) return;
      await softDelete(S.projects, p.id);
      toast('تم النقل إلى المحذوفات');
      location.hash = '#/projects';
    }
  };
}

export async function renderProjectDetail(root, id, tab = 'summary') {
  const p = await getOne(S.projects, id);
  if (!p) {
    root.innerHTML = emptyState({ iconName: 'alert', title: 'المشروع غير موجود', text: 'ربما نُقل إلى المحذوفات.' });
    return;
  }
  setSettings({ activeProjectId: id });
  root.innerHTML = `
    <section class="proj-head">
      <div>
        <h2>${esc(p.name)}</h2>
        <div class="muted small">${esc(p.client || '')} ${p.location ? `· ${esc(p.location)}` : ''}</div>
      </div>
      ${chip(STATUS_LABEL[p.status] || p.status, p.status === 'active' ? 'ok' : '')}
    </section>
    <nav class="tabs" role="tablist">
      ${TABS.map(([k, l]) => `<a role="tab" class="tab ${k === tab ? 'on' : ''}" href="#/projects/${esc(id)}/${k}">${esc(l)}</a>`).join('')}
    </nav>
    <div id="tab-body"></div>`;
  const body = root.querySelector('#tab-body');
  if (tab === 'summary') await renderSummary(body, p, () => renderProjectDetail(root, id, 'summary'));
  else if (tab === 'measure') await renderBook(body, { projectId: id, embedded: true });
  else if (tab === 'boq') await renderBoq(body, { projectId: id, embedded: true });
  else if (tab === 'site') await renderSite(body, { projectId: id, embedded: true });
  else if (tab === 'money') await renderMoney(body, { projectId: id });
  else if (tab === 'photos') await renderPhotos(body, { projectId: id });
}
