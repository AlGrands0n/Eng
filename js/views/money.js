// Money: project costs (planned vs actual), unit-cost indicators, and interim payment certificates (مستخلصات).
import { S, list, save, softDelete, getOne } from '../core/db.js';
import { esc, icon, field, readFields, openModal, confirmBox, toast, fmtNum, fmtDate, todayISO, emptyState, chip, projectSelect } from '../core/ui.js';
import { getSettings, setSettings, nextReportNumber } from '../core/settings.js';
import { projectsAll, projectStats, costTotals, COST_CATEGORIES } from '../core/domain.js';
import { certificateCalc, certificateReport } from './reports.js';

const TABS = [['costs', 'التكاليف'], ['certs', 'المستخلصات']];

// ───────── Costs ─────────
async function openCostForm(pid, cost, onSaved) {
  const v = cost || { category: COST_CATEGORIES[0], date: todayISO() };
  const body = document.createElement('div');
  body.innerHTML = `<div class="form-grid">
    <div class="field">
      <label class="lbl" for="f_category">البند</label>
      <select id="f_category" data-key="category">${COST_CATEGORIES.map((c) => `<option ${c === v.category ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
    </div>
    ${field({ key: 'date', label: 'التاريخ', type: 'date', value: v.date || todayISO() })}
    ${field({ key: 'description', label: 'الوصف', value: v.description || '', required: true, full: true })}
    ${field({ key: 'supplier', label: 'المورّد / الجهة', value: v.supplier || '', optional: true, full: true })}
    ${field({ key: 'planned', label: 'المخطط', type: 'num', value: v.planned ?? '', optional: true })}
    ${field({ key: 'actual', label: 'الفعلي', type: 'num', value: v.actual ?? '', optional: true })}
  </div>`;
  openModal({
    title: cost ? 'تعديل تكلفة' : 'إضافة تكلفة',
    big: true,
    body,
    actions: [
      { label: 'إلغاء' },
      {
        label: 'حفظ',
        primary: true,
        onClick: async () => {
          const f = readFields(body);
          if (!f.description?.trim()) { toast('اكتب وصف التكلفة', 'error'); return false; }
          if (f.planned === null && f.actual === null) { toast('أدخل المبلغ المخطط أو الفعلي', 'error'); return false; }
          if ((f.planned ?? 0) < 0 || (f.actual ?? 0) < 0) { toast('المبالغ لا تكون سالبة', 'error'); return false; }
          await save(S.costs, { ...(cost || {}), ...f, projectId: pid, description: f.description.trim() });
          toast('تم حفظ التكلفة');
          onSaved?.();
        },
      },
    ],
  });
}

async function costsTab(body, pid, project) {
  const cur = getSettings().currency;
  const st = await projectStats(pid);
  const costs = (await list(S.costs))
    .filter((c) => c.projectId === pid)
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const t = costTotals(costs);
  const built = Number(project?.builtArea) > 0 ? Number(project.builtArea) : 0;
  const perM2 = built > 0 ? t.actual / built : null;
  const perM3 = st.volume > 0 ? t.actual / st.volume : null;

  body.innerHTML = `
    <section class="toolbar"><button class="btn primary" data-add>${icon('plus')} إضافة تكلفة</button></section>
    <div class="kpis">
      <div class="kpi"><span>المخطط</span><b>${fmtNum(t.planned, 2)} ${esc(cur)}</b></div>
      <div class="kpi"><span>الفعلي</span><b>${fmtNum(t.actual, 2)} ${esc(cur)}</b></div>
      <div class="kpi ${t.variance > 0 ? 'warn' : 'ok'}"><span>الانحراف (فعلي − مخطط)</span><b>${fmtNum(t.variance, 2)}</b></div>
      <div class="kpi"><span>لكل م² مبنية</span><b>${perM2 === null ? '—' : fmtNum(perM2, 2)}</b>
        <small class="muted">${built ? '' : 'أدخل المساحة المبنية في المشروع'}</small></div>
      <div class="kpi"><span>لكل م³ مقاسة</span><b>${perM3 === null ? '—' : fmtNum(perM3, 2)}</b>
        <small class="muted">${st.volume > 0 ? '' : 'لا يوجد حجم خرسانة مقاس'}</small></div>
    </div>
    ${Object.keys(t.byCat).length ? `<table class="data">
      <thead><tr><th>البند</th><th>المخطط</th><th>الفعلي</th><th>الفرق</th></tr></thead>
      <tbody>${Object.entries(t.byCat).map(([k, v]) => `<tr>
        <td>${esc(k)}</td><td>${fmtNum(v.planned, 2)}</td><td>${fmtNum(v.actual, 2)}</td><td>${fmtNum(v.actual - v.planned, 2)}</td></tr>`).join('')}</tbody>
    </table>` : ''}
    ${costs.length ? `<div class="cards">${costs.map((c) => `
      <article class="card" data-id="${esc(c.id)}">
        <div class="row-between"><strong>${esc(c.description)}</strong>${chip(c.category || 'أخرى')}</div>
        <div class="small muted">${fmtDate(c.date)} ${c.supplier ? `· ${esc(c.supplier)}` : ''}</div>
        <div class="small">المخطط: ${fmtNum(c.planned, 2)} · الفعلي: ${fmtNum(c.actual, 2)}</div>
        <div class="actions">
          <button class="btn small ghost" data-act="edit">${icon('edit')} تعديل</button>
          <button class="btn small ghost danger-text" data-act="del">${icon('trash')}</button>
        </div>
      </article>`).join('')}</div>`
      : emptyState({ iconName: 'money', title: 'لا توجد تكاليف مسجلة', text: 'سجّل المصاريف المخططة والفعلية لمقارنتها.' })}`;

  body.onclick = async (e) => {
    if (e.target.closest('[data-add]')) return openCostForm(pid, null, () => costsTab(body, pid, project));
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const id = b.closest('[data-id]').dataset.id;
    if (b.dataset.act === 'edit') return openCostForm(pid, await getOne(S.costs, id), () => costsTab(body, pid, project));
    if (b.dataset.act === 'del') {
      if (!(await confirmBox('حذف هذه التكلفة؟', { danger: true, okLabel: 'حذف' }))) return;
      await softDelete(S.costs, id);
      costsTab(body, pid, project);
    }
  };
}

// ───────── Certificates ─────────
// The previous certificate supplies the running totals (cumulative work, retention, advance recovery).
function previousTotals(certs) {
  const last = [...certs].sort((a, b) => (b.number || 0) - (a.number || 0))[0];
  if (!last) return { cum: 0, ret: 0, adv: 0 };
  return {
    cum: last.cumulativeWorkValue || 0,
    ret: last.calc?.retentionCum ?? 0,
    adv: last.calc?.advanceRecoveredCum ?? 0,
  };
}

async function openCertificateForm(pid, project, onSaved) {
  const cur = getSettings().currency;
  const certs = (await list(S.certificates)).filter((c) => c.projectId === pid);
  const seq = certs.reduce((m, c) => Math.max(m, Number(c.number) || 0), 0) + 1;
  const prev = previousTotals(certs);

  const body = document.createElement('div');
  body.innerHTML = `<div class="form-grid">
    ${field({ key: 'asOf', label: 'تاريخ المستخلص', type: 'date', value: todayISO() })}
    ${field({ key: 'deductions', label: 'استقطاعات أخرى', type: 'num', value: '', unit: cur, optional: true })}
    <p class="full small muted">المستخلص رقم ${seq} · السابق: تراكمي ${fmtNum(prev.cum, 2)} · ضمان محتجز ${fmtNum(prev.ret, 2)} · دفعة مستردة ${fmtNum(prev.adv, 2)}</p>
    <div class="full" id="cert-preview"></div>
  </div>`;
  const preview = body.querySelector('#cert-preview');
  let latest = null;

  const refresh = async () => {
    const f = readFields(body);
    if (!f.asOf) { preview.innerHTML = '<p class="muted small">حدّد تاريخ المستخلص لعرض الحساب.</p>'; latest = null; return; }
    const r = await certificateCalc(pid, { asOf: f.asOf, prev, deductions: f.deductions ?? 0 });
    latest = r;
    const c = r.calc;
    preview.innerHTML = `<table class="rpt-kv">
        <tr><th>الأعمال المنفذة تراكمياً</th><td>${fmtNum(r.cumulativeWorkValue, 2)}</td></tr>
        <tr><th>قيمة الأعمال الحالية</th><td>${fmtNum(c.currentWork, 2)}</td></tr>
        <tr><th>الضمان المحتجز الحالي</th><td>${fmtNum(c.retentionCurrent, 2)}</td></tr>
        <tr><th>استرداد الدفعة المقدمة</th><td>${fmtNum(c.advanceCurrent, 2)}</td></tr>
        <tr><th>استقطاعات أخرى</th><td>${fmtNum(c.deductions, 2)}</td></tr>
        <tr class="rpt-net"><th>صافي المستحق</th><td><b>${fmtNum(c.net, 2)}</b></td></tr>
        <tr><th>الرصيد المتبقي من العقد</th><td>${fmtNum(c.balance, 2)}</td></tr>
      </table>
      ${c.warnings.map((w) => `<p class="warn">${esc(w)}</p>`).join('')}`;
  };
  body.oninput = refresh;
  body.onchange = refresh;
  await refresh();

  openModal({
    title: `مستخلص جديد رقم ${seq}`,
    big: true,
    body,
    actions: [
      { label: 'إلغاء' },
      {
        label: 'حفظ المستخلص',
        primary: true,
        onClick: async () => {
          const f = readFields(body);
          if (!f.asOf) { toast('حدّد تاريخ المستخلص', 'error'); return false; }
          if (!latest) await refresh();
          if (!latest) { toast('تعذر حساب المستخلص', 'error'); return false; }
          await save(S.certificates, {
            projectId: pid,
            number: seq,
            reportNo: nextReportNumber('CERT'),
            date: f.asOf,
            contractValue: project.contractValue ?? 0,
            cumulativeWorkValue: latest.cumulativeWorkValue,
            prev,
            calc: latest.calc,
          });
          setSettings({ activeProjectId: pid });
          toast(`تم حفظ المستخلص رقم ${seq}`);
          onSaved?.();
        },
      },
    ],
  });
}

async function certsTab(body, pid, project) {
  const cur = getSettings().currency;
  const certs = (await list(S.certificates))
    .filter((c) => c.projectId === pid)
    .sort((a, b) => (b.number || 0) - (a.number || 0));
  const paidNet = certs.reduce((s, c) => s + (c.calc?.net || 0), 0);
  const latest = certs[0];

  body.innerHTML = `
    <section class="toolbar">
      <button class="btn primary" data-add>${icon('plus')} مستخلص جديد</button>
    </section>
    ${certs.length ? `<div class="kpis">
      <div class="kpi"><span>عدد المستخلصات</span><b>${certs.length}</b></div>
      <div class="kpi"><span>الأعمال المنفذة تراكمياً</span><b>${fmtNum(latest.cumulativeWorkValue, 2)} ${esc(cur)}</b></div>
      <div class="kpi"><span>مجموع الصافي المستحق</span><b>${fmtNum(paidNet, 2)} ${esc(cur)}</b></div>
      <div class="kpi"><span>الرصيد المتبقي من العقد</span><b>${fmtNum(latest.calc?.balance, 2)} ${esc(cur)}</b></div>
    </div>
    <div class="cards">${certs.map((c) => `
      <article class="card" data-id="${esc(c.id)}">
        <div class="row-between"><strong>مستخلص رقم ${esc(c.number)}</strong><span class="small muted">${fmtDate(c.date)}</span></div>
        <div class="small">الحالي: ${fmtNum(c.calc?.currentWork, 2)} · الصافي: <b>${fmtNum(c.calc?.net, 2)}</b> ${esc(cur)}</div>
        <div class="small muted">تراكمي: ${fmtNum(c.cumulativeWorkValue, 2)} · الضمان: ${fmtNum(c.calc?.retentionCum, 2)}</div>
        <div class="actions">
          <button class="btn small ghost" data-act="print">${icon('print')} طباعة</button>
          <button class="btn small ghost danger-text" data-act="del">${icon('trash')}</button>
        </div>
      </article>`).join('')}</div>
      <p class="small muted">المستخلصات لا تُعدَّل بعد الحفظ. حذف مستخلص يغيّر الحسابات اللاحقة له؛ أنشئ مستخلصاً بديلاً بعد الحذف.</p>`
      : emptyState({ iconName: 'money', title: 'لا توجد مستخلصات', text: 'يحسب المستخلص الأعمال الحالية والضمان والدفعة المقدمة تلقائياً من جدول الكميات.' })}`;

  body.onclick = async (e) => {
    if (e.target.closest('[data-add]')) {
      if (!(Number(project?.contractValue) > 0)) return toast('أدخل قيمة العقد في بيانات المشروع أولاً', 'error');
      return openCertificateForm(pid, project, () => certsTab(body, pid, project));
    }
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const id = b.closest('[data-id]').dataset.id;
    if (b.dataset.act === 'print') return certificateReport(id);
    if (b.dataset.act === 'del') {
      if (!(await confirmBox('حذف هذا المستخلص؟ قد يؤثر ذلك على حسابات المستخلصات اللاحقة.', { danger: true, okLabel: 'حذف' }))) return;
      await softDelete(S.certificates, id);
      certsTab(body, pid, project);
    }
  };
}

export async function renderMoney(root, { projectId: fixedProject = null, embedded = false, tab = 'costs' } = {}) {
  const projects = await projectsAll({ includeArchived: true });
  let pid = fixedProject || getSettings().activeProjectId || projects[0]?.id || '';
  let current = tab;

  root.innerHTML = `
    ${embedded ? '' : `<section class="toolbar">${projectSelect(projects, pid, { id: 'm-proj' })}</section>`}
    <nav class="tabs">${TABS.map(([k, l]) => `<button class="tab ${k === current ? 'on' : ''}" data-tab="${k}">${esc(l)}</button>`).join('')}</nav>
    <div id="money-body"></div>`;

  const bodyEl = root.querySelector('#money-body');
  const paint = async () => {
    if (!pid) {
      bodyEl.innerHTML = emptyState({ iconName: 'folder', title: 'لا يوجد مشروع', text: 'أنشئ مشروعاً أولاً من قسم المشاريع.' });
      return;
    }
    const st = await projectStats(pid);
    const project = st.project || {};
    if (current === 'costs') await costsTab(bodyEl, pid, project);
    else await certsTab(bodyEl, pid, project);
  };

  root.querySelector('#m-proj')?.addEventListener('change', (e) => {
    pid = e.target.value;
    setSettings({ activeProjectId: pid });
    paint();
  });
  root.onclick = (e) => {
    const t = e.target.closest('[data-tab]');
    if (!t) return;
    current = t.dataset.tab;
    root.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === current));
    paint();
  };
  await paint();
}
