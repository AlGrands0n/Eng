// Materials: catalogue with user-entered supplier prices, estimates that keep theoretical, measured and
// purchase quantities separate, and a purchase list. No market prices are assumed.
import { S, list, save, softDelete, getOne } from '../core/db.js';
import { packaging, CalcError, fmt } from '../core/calc.js';
import {
  esc, icon, field, readFields, openModal, confirmBox, toast, fmtNum, fmtDate, todayISO, emptyState, projectSelect, chip,
} from '../core/ui.js';
import { getSettings, setSettings } from '../core/settings.js';
import { projectsAll } from '../core/domain.js';

const MATERIAL_CATEGORIES = [
  'مواد أساسية', 'بلاط وسيراميك', 'دهانات', 'عزل', 'أنابيب وتمديدات صحية', 'كهرباء', 'أخرى',
];
const TABS = [['catalog', 'الكتالوج'], ['estimates', 'التقديرات'], ['purchase', 'قائمة الشراء']];
const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

function materialForm(m, onSaved) {
  const v = m || { category: 'مواد أساسية', unit: '' };
  const body = document.createElement('div');
  body.innerHTML = `<div class="form-grid">
    ${field({ key: 'name', label: 'اسم المادة', value: v.name || '', required: true, full: true })}
    <div class="field"><label class="lbl" for="f_category">الفئة</label>
      <select id="f_category" data-key="category">${MATERIAL_CATEGORIES.map((c) => `<option ${c === v.category ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div>
    ${field({ key: 'unit', label: 'وحدة التعبئة', value: v.unit || '', placeholder: 'كيس / م² / لتر / قطعة' })}
    ${field({ key: 'packSize', label: 'حجم العبوة (بالوحدة)', type: 'num', value: v.packSize ?? '', hint: 'مثلاً 50 لكيس 50 كغ، أو 20 لعلبة 20 لتر' })}
    ${field({ key: 'density', label: 'الكثافة', type: 'num', value: v.density ?? '', optional: true, hint: 'كغ/م³ للمواد السائبة' })}
    ${field({ key: 'consumption', label: 'معدل الاستهلاك', value: v.consumption || '', optional: true, hint: 'مثال: 0.25 كيس لكل م² من البياض، من مواصفاتك' })}
    ${field({ key: 'coverage', label: 'التغطية', type: 'num', value: v.coverage ?? '', optional: true, hint: 'م² لكل وحدة، من بطاقة المنتج' })}
    ${field({ key: 'notes', label: 'ملاحظات فنية', type: 'textarea', value: v.notes || '', full: true, rows: 2 })}
  </div>`;
  openModal({
    title: m ? 'تعديل مادة' : 'مادة جديدة',
    big: true,
    body,
    actions: [
      { label: 'إلغاء' },
      {
        label: 'حفظ',
        primary: true,
        onClick: async () => {
          const f = readFields(body);
          if (!f.name?.trim()) { toast('اسم المادة مطلوب', 'error'); return false; }
          if (f.packSize !== null && f.packSize <= 0) { toast('حجم العبوة يجب أن يكون أكبر من صفر', 'error'); return false; }
          await save(S.materials, { ...(m || {}), ...f, name: f.name.trim(), prices: m?.prices || [] });
          toast('تم حفظ المادة');
          onSaved?.();
        },
      },
    ],
  });
}

async function pricesModal(matId, onChange) {
  const m = await getOne(S.materials, matId);
  const body = document.createElement('div');
  const paint = () => {
    const sorted = [...(m.prices || [])].sort((a, b) => a.price - b.price);
    const cheapest = sorted[0]?.price;
    body.querySelector('#price-list').innerHTML = sorted.length
      ? `<div class="table-wrap"><table class="grid-table"><thead><tr><th>المورد</th><th>السعر / عبوة</th><th>فرق</th><th>التاريخ</th><th></th></tr></thead><tbody>
          ${sorted.map((p) => `<tr data-pid="${esc(p.id)}"><td>${esc(p.supplier)}</td><td>${fmtNum(p.price, 2)}</td>
            <td>${cheapest && cheapest > 0 ? fmtNum(((p.price - cheapest) / cheapest) * 100, 1) + ' %' : '—'}</td>
            <td>${fmtDate(p.date)}</td><td><button class="icon-btn danger" data-del-price aria-label="حذف السعر">${icon('trash')}</button></td></tr>`).join('')}
        </tbody></table></div>`
      : '<p class="muted">لا توجد أسعار مسجلة. أدخل عروض الموردين كما وصلتك.</p>';
  };
  body.innerHTML = `<div class="form-grid">
      ${field({ key: 'supplier', label: 'المورد', value: '' })}
      ${field({ key: 'price', label: 'السعر لكل عبوة', type: 'num', value: '', hint: 'بالعملة المحددة في الإعدادات' })}
      ${field({ key: 'pdate', label: 'تاريخ العرض', type: 'date', value: todayISO() })}
    </div><h4>مقارنة الموردين</h4><div id="price-list"></div>`;
  paint();
  const ctx = openModal({
    title: `أسعار: ${m.name}`,
    big: true,
    body,
    actions: [
      { label: 'إغلاق' },
      {
        label: 'إضافة عرض',
        primary: true,
        onClick: async () => {
          const f = readFields(body);
          if (!f.supplier?.trim()) { toast('اسم المورد مطلوب', 'error'); return false; }
          if (f.price === null || f.price < 0) { toast('أدخل سعراً صحيحاً', 'error'); return false; }
          const fresh = await getOne(S.materials, matId);
          const prices = [...(fresh.prices || []), { id: newId(), supplier: f.supplier.trim(), price: f.price, date: f.pdate }];
          await save(S.materials, { ...fresh, prices }, { revision: false });
          body.querySelector('[data-key="supplier"]').value = '';
          body.querySelector('[data-key="price"]').value = '';
          Object.assign(m, { prices });
          paint();
          onChange?.();
          return false;
        },
      },
    ],
  });
  ctx.body.onclick = async (e) => {
    const b = e.target.closest('[data-del-price]');
    if (!b) return;
    const pid = b.closest('[data-pid]').dataset.pid;
    const fresh = await getOne(S.materials, matId);
    const prices = (fresh.prices || []).filter((p) => p.id !== pid);
    await save(S.materials, { ...fresh, prices }, { revision: false });
    Object.assign(m, { prices });
    paint();
    onChange?.();
  };
}

async function estimateForm(id, { projectId, onSaved }) {
  const [projects, mats, existing] = await Promise.all([
    projectsAll(),
    list(S.materials),
    id ? getOne(S.estimates, id) : null,
  ]);
  const v = existing || { projectId: projectId || getSettings().activeProjectId, status: 'planned' };
  const body = document.createElement('div');
  body.innerHTML = `<div class="form-grid">
      <div class="field"><label class="lbl" for="f_projectId">المشروع</label>
        <select id="f_projectId" data-key="projectId">${projects.map((p) => `<option value="${esc(p.id)}" ${p.id === v.projectId ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div>
      <div class="field"><label class="lbl" for="f_materialId">المادة</label>
        <select id="f_materialId" data-key="materialId">${mats.map((m) => `<option value="${esc(m.id)}" ${m.id === v.materialId ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></div>
      ${field({ key: 'theoretical', label: 'الكمية النظرية (من الحاسبات)', type: 'num', value: v.theoretical ?? '', hint: 'أساس الشراء' })}
      ${field({ key: 'actualMeasured', label: 'الكمية الفعلية المقاسة', type: 'num', value: v.actualMeasured ?? '', optional: true, hint: 'للمقارنة بعد التنفيذ، لا تدخل في حساب الشراء' })}
      ${field({ key: 'wastePct', label: 'نسبة الهدر %', type: 'num', value: v.wastePct ?? 5 })}
      <div class="field"><label class="lbl" for="f_status">الحالة</label>
        <select id="f_status" data-key="status">
          ${[['planned', 'مخطط'], ['ordered', 'مطلوب'], ['received', 'مستلم']].map(([k, l]) => `<option value="${k}" ${k === v.status ? 'selected' : ''}>${l}</option>`).join('')}
        </select></div>
      <div class="full" id="est-preview"></div>
    </div>`;
  const preview = () => {
    const f = readFields(body);
    const mat = mats.find((m) => m.id === f.materialId);
    const el = body.querySelector('#est-preview');
    if (!mat || !isNum(mat.packSize) || mat.packSize <= 0) {
      el.innerHTML = '<div class="warn">اختر مادة لها حجم عبوة محدد في الكتالوج</div>';
      return;
    }
    try {
      const p = packaging({ theoretical: f.theoretical, wastePct: f.wastePct ?? 0, packSize: mat.packSize });
      const diff = isNum(f.actualMeasured) ? f.actualMeasured - f.theoretical : null;
      el.innerHTML = `<div class="steps">
        <div>الكمية مع الهدر = ${fmt(f.theoretical)} × (1 + ${f.wastePct ?? 0}%) = ${fmt(p.required)} ${esc(mat.unit)}</div>
        <div>عدد العبوات = ceil(${fmt(p.required)} ÷ ${fmt(mat.packSize)}) = ${p.packs}</div>
        <div>الكمية المشتراة = ${p.packs} × ${fmt(mat.packSize)} = <b>${fmt(p.purchased)}</b> ${esc(mat.unit)}</div>
        ${diff === null ? '' : `<div>فرق المقاس الفعلي عن النظري = ${fmt(diff)} ${esc(mat.unit)}</div>`}
      </div>`;
    } catch (e) {
      el.innerHTML = e instanceof CalcError ? `<div class="muted">${esc(e.message)}</div>` : `<div class="warn">${esc(e.message)}</div>`;
    }
  };
  body.addEventListener('input', preview);
  body.addEventListener('change', preview);
  preview();
  openModal({
    title: existing ? 'تعديل تقدير' : 'تقدير مواد جديد',
    big: true,
    body,
    actions: [
      { label: 'إلغاء' },
      {
        label: 'حفظ',
        primary: true,
        onClick: async () => {
          const f = readFields(body);
          const mat = mats.find((m) => m.id === f.materialId);
          if (!mat) { toast('اختر المادة', 'error'); return false; }
          if (f.theoretical === null || f.theoretical < 0) { toast('الكمية النظرية مطلوبة', 'error'); return false; }
          let p;
          try {
            p = packaging({ theoretical: f.theoretical, wastePct: f.wastePct ?? 0, packSize: mat.packSize });
          } catch (e) {
            toast(e.message, 'error');
            return false;
          }
          await save(S.estimates, {
            ...(existing || {}),
            projectId: f.projectId,
            materialId: mat.id,
            materialName: mat.name,
            unit: mat.unit,
            packSize: mat.packSize,
            theoretical: f.theoretical,
            actualMeasured: f.actualMeasured,
            wastePct: f.wastePct ?? 0,
            required: p.required,
            packs: p.packs,
            purchased: p.purchased,
            status: f.status,
          });
          toast('تم حفظ التقدير');
          onSaved?.();
        },
      },
    ],
  });
}

const isNum = (x) => typeof x === 'number' && Number.isFinite(x);

export async function renderMaterials(root, { projectId: fixedProject = null } = {}) {
  let tab = 'catalog';
  const projects = await projectsAll({ includeArchived: true });
  let pid = fixedProject || getSettings().activeProjectId || projects[0]?.id || '';

  async function paint() {
    root.innerHTML = `
      <nav class="tabs">${TABS.map(([k, l]) => `<button class="tab ${k === tab ? 'on' : ''}" data-tab="${k}">${esc(l)}</button>`).join('')}</nav>
      <div id="mat-body"></div>`;
    const body = root.querySelector('#mat-body');
    if (tab === 'catalog') await catalog(body);
    if (tab === 'estimates') await estimates(body);
    if (tab === 'purchase') await purchase(body);
  }

  async function catalog(body) {
    const mats = await list(S.materials);
    body.innerHTML = `
      <section class="toolbar"><button class="btn primary" data-add-mat>${icon('plus')} مادة جديدة</button></section>
      ${mats.length ? `<div class="cards">${mats.map((m) => {
    const best = [...(m.prices || [])].sort((a, b) => a.price - b.price)[0];
    return `<article class="card" data-id="${esc(m.id)}">
          <div class="row-between"><strong>${esc(m.name)}</strong>${chip(m.category || '')}</div>
          <div class="muted small">عبوة: ${m.packSize ? fmtNum(m.packSize, 2) : '—'} ${esc(m.unit || '')}
            ${m.coverage ? ` · تغطية ${fmtNum(m.coverage, 2)} م²` : ''} ${m.density ? ` · كثافة ${fmtNum(m.density, 0)}` : ''}</div>
          <div class="small">${best ? `أقل سعر: ${fmtNum(best.price, 2)} (${esc(best.supplier)})` : '<span class="muted">لا توجد أسعار بعد</span>'}</div>
          ${m.notes ? `<div class="small muted">${esc(m.notes)}</div>` : ''}
          <div class="actions">
            <button class="btn small ghost" data-act="prices">${icon('money')} الأسعار والموردون</button>
            <button class="btn small ghost" data-act="edit">${icon('edit')} تعديل</button>
            <button class="btn small ghost danger-text" data-act="del">${icon('trash')}</button>
          </div></article>`;
  }).join('')}</div>`
        : emptyState({ iconName: 'box', title: 'الكتالوج فارغ', text: 'أضف مواد البناء والتشطيب التي تستخدمها.' })}`;
    body.onclick = async (e) => {
      if (e.target.closest('[data-add-mat]')) return materialForm(null, () => paint());
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const id = b.closest('[data-id]').dataset.id;
      if (b.dataset.act === 'prices') return pricesModal(id, () => paint());
      if (b.dataset.act === 'edit') return materialForm(await getOne(S.materials, id), () => paint());
      if (b.dataset.act === 'del') {
        if (!(await confirmBox('سيُنقل الصنف إلى المحذوفات.', { danger: true, okLabel: 'حذف' }))) return;
        await softDelete(S.materials, id);
        toast('تم الحذف');
        paint();
      }
    };
  }

  async function estimates(body) {
    const rows = (await list(S.estimates)).filter((e) => !pid || e.projectId === pid);
    body.innerHTML = `
      <section class="toolbar">
        ${projectSelect(projects, pid, { id: 'e-proj' })}
        <button class="btn primary" data-add-est>${icon('plus')} تقدير جديد</button>
      </section>
      ${rows.length ? `<div class="cards">${rows.map((e) => `
        <article class="card" data-id="${esc(e.id)}">
          <div class="row-between"><strong>${esc(e.materialName)}</strong>${chip(e.status === 'received' ? 'مستلم' : e.status === 'ordered' ? 'مطلوب' : 'مخطط')}</div>
          <div class="grid-kv">
            <span>نظري</span><b>${fmtNum(e.theoretical, 2)} ${esc(e.unit)}</b>
            <span>مقاس فعلي</span><b>${e.actualMeasured === undefined || e.actualMeasured === null ? '—' : fmtNum(e.actualMeasured, 2) + ' ' + esc(e.unit)}</b>
            <span>هدر</span><b>${fmtNum(e.wastePct, 1)} %</b>
            <span>عبوات</span><b>${e.packs} × ${fmtNum(e.packSize, 2)}</b>
            <span>للشراء</span><b>${fmtNum(e.purchased, 2)} ${esc(e.unit)}</b>
          </div>
          <div class="actions">
            <button class="btn small ghost" data-act="edit">${icon('edit')} تعديل</button>
            <button class="btn small ghost danger-text" data-act="del">${icon('trash')}</button>
          </div></article>`).join('')}</div>`
        : emptyState({ iconName: 'calc', title: 'لا توجد تقديرات لهذا المشروع' })}`;
    body.querySelector('#e-proj').onchange = (ev) => { pid = ev.target.value; setSettings({ activeProjectId: pid }); paint(); };
    body.onclick = async (e) => {
      if (e.target.closest('[data-add-est]')) return estimateForm(null, { projectId: pid, onSaved: () => paint() });
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const id = b.closest('[data-id]').dataset.id;
      if (b.dataset.act === 'edit') return estimateForm(id, { onSaved: () => paint() });
      if (b.dataset.act === 'del') {
        if (!(await confirmBox('حذف هذا التقدير؟', { danger: true, okLabel: 'حذف' }))) return;
        await softDelete(S.estimates, id);
        paint();
      }
    };
  }

  async function purchase(body) {
    const rows = (await list(S.estimates)).filter((e) => (!pid || e.projectId === pid) && e.status !== 'received');
    const mats = await list(S.materials);
    const byMat = {};
    for (const e of rows) {
      byMat[e.materialId] ||= { name: e.materialName, unit: e.unit, packSize: e.packSize, packs: 0, qty: 0 };
      byMat[e.materialId].packs += e.packs;
      byMat[e.materialId].qty += e.purchased;
    }
    const lines = Object.entries(byMat).map(([id, g]) => {
      const m = mats.find((x) => x.id === id);
      const best = [...(m?.prices || [])].sort((a, b) => a.price - b.price)[0];
      return { id, ...g, best, est: best ? best.price * g.packs : null };
    });
    const total = lines.reduce((s, l) => s + (l.est || 0), 0);
    body.innerHTML = `
      <section class="toolbar">${projectSelect(projects, pid, { id: 'p-proj' })}</section>
      ${lines.length ? `<div class="table-wrap"><table class="grid-table">
        <thead><tr><th>المادة</th><th>الكمية</th><th>عبوات</th><th>أفضل سعر</th><th>التقدير</th></tr></thead>
        <tbody>${lines.map((l) => `<tr><td>${esc(l.name)}</td><td>${fmtNum(l.qty, 2)} ${esc(l.unit)}</td><td>${l.packs}</td>
          <td>${l.best ? `${fmtNum(l.best.price, 2)} (${esc(l.best.supplier)})` : '<span class="muted">أدخل سعراً</span>'}</td>
          <td>${l.est === null ? '—' : fmtNum(l.est, 2)}</td></tr>`).join('')}</tbody>
        <tfoot><tr><th colspan="4">الإجمالي التقديري</th><th>${fmtNum(total, 2)}</th></tr></tfoot>
      </table></div>
      <p class="muted small">الأسعار من عروض الموردين التي أدخلتها. قائمة الشراء لا تشمل التحويل أو الضريبة أو النقل.</p>`
        : emptyState({ iconName: 'box', title: 'لا توجد احتياجات شراء', text: 'أضف تقديرات غير مستلمة لتظهر هنا.' })}`;
    body.querySelector('#p-proj').onchange = (ev) => { pid = ev.target.value; setSettings({ activeProjectId: pid }); paint(); };
  }

  root.onclick = (e) => {
    const t = e.target.closest('[data-tab]');
    if (t) { tab = t.dataset.tab; paint(); }
  };
  await paint();
}

export { MATERIAL_CATEGORIES };
