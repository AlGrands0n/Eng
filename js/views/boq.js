// Bill of quantities: contract vs revised quantities, unit prices, progress logs, category totals.
import { S, list, save, softDelete, getOne } from '../core/db.js';
import {
  esc, icon, field, readFields, openModal, confirmBox, toast, fmtNum, fmtDate, todayISO,
  emptyState, projectSelect, progressBar, csvText, downloadText,
} from '../core/ui.js';
import { getSettings, setSettings } from '../core/settings.js';
import { projectsAll, boqRows, boqTotals, WORK_CATEGORIES, BOQ_UNITS } from '../core/domain.js';
import { showBoqReport } from './reports.js';

const newLogId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export async function openItemForm(id = null, { projectId, onSaved } = {}) {
  const existing = id ? await getOne(S.boq, id) : null;
  const v = existing || { projectId, kind: 'contract', unit: 'م³', variationQty: 0 };
  const body = document.createElement('div');
  body.innerHTML = `
    <div class="form-grid">
      ${field({ key: 'itemNo', label: 'رقم البند', value: v.itemNo || '', placeholder: 'مثال: 3.2' })}
      ${field({ key: 'description', label: 'وصف البند', value: v.description || '', full: true })}
      ${field({ key: 'spec', label: 'المواصفة الفنية', type: 'textarea', value: v.spec || '', full: true, rows: 2 })}
      ${field({ key: 'category', label: 'التصنيف', value: v.category || '', list: WORK_CATEGORIES })}
      <div class="field"><label class="lbl" for="f_unit">الوحدة</label>
        <select id="f_unit" data-key="unit">${BOQ_UNITS.map((u) => `<option ${u === v.unit ? 'selected' : ''}>${esc(u)}</option>`).join('')}</select></div>
      <div class="field"><label class="lbl" for="f_kind">النوع</label>
        <select id="f_kind" data-key="kind">
          <option value="contract" ${v.kind !== 'additional' ? 'selected' : ''}>بند عقد أصلي</option>
          <option value="additional" ${v.kind === 'additional' ? 'selected' : ''}>أعمال إضافية</option>
        </select></div>
      ${field({ key: 'contractQty', label: 'الكمية التعاقدية', type: 'num', value: v.contractQty ?? '' })}
      ${field({ key: 'variationQty', label: 'كمية أوامر التغيير', type: 'num', value: v.variationQty ?? 0, hint: 'موجبة تزيد الكمية، وسالبة تخفضها' })}
      ${field({ key: 'variationNo', label: 'رقم أمر التغيير', value: v.variationNo || '', optional: true })}
      ${field({ key: 'unitPrice', label: 'سعر الوحدة', type: 'num', value: v.unitPrice ?? '', hint: 'يُدخله المهندس حسب العرض، لا يُفترض سعر' })}
      ${field({ key: 'location', label: 'الموقع', value: v.location || '', optional: true })}
      ${field({ key: 'notes', label: 'ملاحظات', type: 'textarea', value: v.notes || '', full: true, rows: 2 })}
    </div>`;
  openModal({
    title: existing ? 'تعديل بند' : 'بند جديد في جدول الكميات',
    big: true,
    body,
    actions: [
      { label: 'إلغاء' },
      {
        label: 'حفظ البند',
        primary: true,
        onClick: async () => {
          const f = readFields(body);
          if (!f.description?.trim()) { toast('اكتب وصف البند', 'error'); return false; }
          if (f.contractQty === null || f.contractQty < 0) { toast('الكمية التعاقدية مطلوبة ولا تكون سالبة', 'error'); return false; }
          if (f.unitPrice !== null && f.unitPrice < 0) { toast('سعر الوحدة لا يكون سالباً', 'error'); return false; }
          await save(S.boq, {
            ...(existing || {}),
            projectId,
            itemNo: (f.itemNo || '').trim(),
            description: f.description.trim(),
            spec: f.spec,
            category: f.category,
            unit: f.unit,
            kind: f.kind,
            contractQty: f.contractQty,
            variationQty: f.variationQty ?? 0,
            variationNo: f.variationNo,
            unitPrice: f.unitPrice ?? 0,
            location: f.location,
            notes: f.notes,
            progressLog: existing?.progressLog || [],
          });
          toast('تم حفظ البند');
          onSaved?.();
        },
      },
    ],
  });
}

async function openProgressModal(itemId, { onSaved } = {}) {
  const head = await getOne(S.boq, itemId);
  if (!head) return;
  const body = document.createElement('div');
  body.innerHTML = `
    <p><strong>${esc(head.itemNo || '')} ${esc(head.description)}</strong><br>
      <span class="muted small">المخطط: ${fmtNum(Number(head.contractQty || 0) + Number(head.variationQty || 0), 2)} ${esc(head.unit)}</span></p>
    <div class="form-grid">
      ${field({ key: 'logDate', label: 'تاريخ التنفيذ', type: 'date', value: todayISO() })}
      ${field({ key: 'logQty', label: 'الكمية المنفذة', type: 'num', value: '' })}
      ${field({ key: 'logNote', label: 'ملاحظة', value: '', full: true })}
    </div>
    <h4>سجل التنفيذ</h4>
    <div id="log-list"></div>`;

  async function paintLogs() {
    const item = await getOne(S.boq, itemId);
    const logs = [...(item.progressLog || [])].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    body.querySelector('#log-list').innerHTML = logs.length
      ? logs.map((l) => `
          <div class="log-row" data-log="${esc(l.id)}">
            <span>${fmtDate(l.date)}</span><strong>${fmtNum(l.qty, 2)} ${esc(item.unit)}</strong>
            <span class="muted small">${esc(l.note || '')}</span>
            <button class="icon-btn danger" data-del-log aria-label="حذف السجل">${icon('trash')}</button>
          </div>`).join('')
      : '<p class="muted">لا توجد تحديثات تنفيذ بعد.</p>';
  }
  await paintLogs();

  const ctx = openModal({
    title: 'تحديث التنفيذ',
    big: true,
    body,
    actions: [
      { label: 'إغلاق' },
      {
        label: 'إضافة تحديث',
        primary: true,
        onClick: async () => {
          const f = readFields(body);
          if (f.logQty === null || f.logQty <= 0) { toast('أدخل كمية منفذة أكبر من صفر', 'error'); return false; }
          if (!f.logDate) { toast('حدد تاريخ التنفيذ', 'error'); return false; }
          const fresh = await getOne(S.boq, itemId);
          const progressLog = [...(fresh.progressLog || []), {
            id: newLogId(), date: f.logDate, qty: f.logQty, note: f.logNote, at: new Date().toISOString(),
          }];
          await save(S.boq, { ...fresh, progressLog });
          body.querySelector('[data-key="logQty"]').value = '';
          body.querySelector('[data-key="logNote"]').value = '';
          toast('تم تسجيل التنفيذ');
          onSaved?.();
          await paintLogs();
          return false; // keep the window open for the next entry
        },
      },
    ],
  });
  ctx.body.onclick = async (e) => {
    const btn = e.target.closest('[data-del-log]');
    if (!btn) return;
    const logId = btn.closest('[data-log]').dataset.log;
    if (!(await confirmBox('حذف سجل التنفيذ هذا؟', { danger: true, okLabel: 'حذف' }))) return;
    const fresh = await getOne(S.boq, itemId);
    await save(S.boq, { ...fresh, progressLog: (fresh.progressLog || []).filter((l) => l.id !== logId) });
    onSaved?.();
    await paintLogs();
  };
}

function rowHTML(r) {
  const pct = r.pct;
  const over = r.remaining < 0 ? '<span class="warn-inline">تجاوز المخطط</span>' : '';
  return `
    <article class="card boq-row" data-id="${esc(r.id)}">
      <div class="row-between">
        <strong>${esc(r.itemNo || '—')} · ${esc(r.description)}</strong>
        <span class="chip">${esc(r.category || 'بدون تصنيف')}</span>
      </div>
      <div class="muted small">${esc(r.unit)} · ${r.kind === 'additional' ? 'أعمال إضافية' : 'بند عقد'}${r.variationNo ? ` · أمر تغيير ${esc(r.variationNo)}` : ''}</div>
      <div class="grid-kv">
        <span>تعاقدي</span><b>${fmtNum(r.contractQty, 2)}</b>
        <span>تغيير</span><b>${fmtNum(r.variationQty, 2)}</b>
        <span>معدّل</span><b>${fmtNum(r.planned, 2)}</b>
        <span>منفذ</span><b>${fmtNum(r.cum, 2)}</b>
        <span>اليوم</span><b>${fmtNum(r.today, 2)}</b>
        <span>متبقٍ</span><b>${fmtNum(r.remaining, 2)}</b>
        <span>مقاس بالقياسات</span><b>${fmtNum(r.measured, 2)}</b>
        <span>سعر الوحدة</span><b>${fmtNum(r.unitPrice, 2)}</b>
        <span>القيمة المعدلة</span><b>${fmtNum(r.plannedValue, 2)}</b>
        <span>القيمة المنفذة</span><b>${fmtNum(r.value, 2)}</b>
      </div>
      ${progressBar(pct, pct !== null && pct > 100 ? 'over' : '')}
      <div class="small muted">نسبة الإنجاز: ${pct === null ? '—' : fmtNum(pct, 1)} % ${over}</div>
      <div class="actions">
        <button class="btn small ghost" data-act="progress">${icon('check')} تنفيذ</button>
        <button class="btn small ghost" data-act="edit">${icon('edit')} تعديل</button>
        <button class="btn small ghost danger-text" data-act="del">${icon('trash')} حذف</button>
      </div>
    </article>`;
}

export function boqCsv(rows) {
  const headers = ['رقم البند', 'الوصف', 'التصنيف', 'الوحدة', 'الكمية التعاقدية', 'أوامر التغيير', 'الكمية المعدلة',
    'سعر الوحدة', 'القيمة المعدلة', 'المنفذ التراكمي', 'نسبة الإنجاز %', 'المتبقي', 'مقاس بالقياسات'];
  const data = rows.map((r) => [
    r.itemNo, r.description, r.category, r.unit, r.contractQty, r.variationQty, r.planned,
    r.unitPrice, r.plannedValue, r.cum, r.pct === null ? '' : r.pct.toFixed(2), r.remaining, r.measured,
  ]);
  return csvText(headers, data);
}

export async function renderBoq(root, { projectId: fixedProject = null, embedded = false } = {}) {
  const projects = await projectsAll();
  const settings = getSettings();
  let pid = fixedProject || settings.activeProjectId || projects[0]?.id || '';

  root.innerHTML = `
    <section class="toolbar">
      ${embedded ? '' : projectSelect(projects, pid, { id: 'b-proj' })}
      <button class="btn primary" id="b-add">${icon('plus')} بند جديد</button>
      <button class="btn ghost" id="b-csv">${icon('download')} تصدير CSV</button>
      <button class="btn ghost" id="b-print">${icon('print')} تقرير جدول الكميات</button>
    </section>
    <div id="b-list" class="cards"></div>
    <section id="b-totals" class="totals"></section>`;

  const listEl = root.querySelector('#b-list');
  const totalsEl = root.querySelector('#b-totals');

  async function refresh() {
    if (!pid) {
      listEl.innerHTML = emptyState({ iconName: 'folder', title: 'أنشئ مشروعاً أولاً' });
      totalsEl.innerHTML = '';
      return;
    }
    const rows = await boqRows(pid);
    listEl.innerHTML = rows.length
      ? rows.map(rowHTML).join('')
      : emptyState({
        iconName: 'layers', title: 'جدول الكميات فارغ',
        text: 'أضف البنود من العقد أو من أمر التغيير.',
        action: `<button class="btn primary" data-empty-add>${icon('plus')} بند جديد</button>`,
      });
    const t = boqTotals(rows);
    const cats = {};
    for (const r of rows) {
      const k = r.category || 'بدون تصنيف';
      cats[k] ||= { contract: 0, revised: 0, executed: 0 };
      cats[k].contract += r.contractValue;
      cats[k].revised += r.plannedValue;
      cats[k].executed += r.value;
    }
    totalsEl.innerHTML = rows.length ? `
      <h4>المجاميع حسب التصنيف</h4>
      <div class="table-wrap"><table class="grid-table">
        <thead><tr><th>التصنيف</th><th>قيمة العقد</th><th>القيمة المعدلة</th><th>المنفذ</th></tr></thead>
        <tbody>${Object.entries(cats).map(([k, c]) => `<tr><td>${esc(k)}</td><td>${fmtNum(c.contract, 2)}</td><td>${fmtNum(c.revised, 2)}</td><td>${fmtNum(c.executed, 2)}</td></tr>`).join('')}</tbody>
        <tfoot><tr><th>الإجمالي</th><th>${fmtNum(t.contract, 2)}</th><th>${fmtNum(t.revised, 2)}</th><th>${fmtNum(t.executed, 2)}</th></tr></tfoot>
      </table></div>
      <div class="total-row"><span>نسبة الإنجاز المالي</span><strong>${t.physicalPct === null ? '—' : fmtNum(t.physicalPct, 1)} %</strong>
        <span class="muted small">${t.done} من ${t.count} بند مكتمل</span></div>` : '';
  }

  root.querySelector('#b-add').onclick = () => openItemForm(null, { projectId: pid, onSaved: refresh });
  root.querySelector('#b-csv').onclick = async () => {
    downloadText(`BOQ-${pid.slice(0, 8)}.csv`, boqCsv(await boqRows(pid)), 'text/csv;charset=utf-8');
  };
  root.querySelector('#b-print').onclick = () => showBoqReport(pid);
  const projSel = root.querySelector('#b-proj');
  if (projSel) {
    projSel.onchange = () => { pid = projSel.value; setSettings({ activeProjectId: pid }); refresh(); };
  }

  root.onclick = async (e) => {
    if (e.target.closest('[data-empty-add]')) return openItemForm(null, { projectId: pid, onSaved: refresh });
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const id = btn.closest('[data-id]').dataset.id;
    if (btn.dataset.act === 'progress') return openProgressModal(id, { onSaved: refresh });
    if (btn.dataset.act === 'edit') return openItemForm(id, { projectId: pid, onSaved: refresh });
    if (btn.dataset.act === 'del') {
      if (!(await confirmBox('سيُنقل البند إلى المحذوفات، ويمكن استعادته من الإعدادات.', { danger: true, okLabel: 'حذف' }))) return;
      await softDelete(S.boq, id);
      toast('تم حذف البند');
      refresh();
    }
  };

  await refresh();
}
