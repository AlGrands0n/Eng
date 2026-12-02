// Printable reports (browser print → PDF) and CSV exports. Every report carries the BENA'AK header,
// a sequential report number, and sign-off fields.
import { S, list, getOne } from '../core/db.js';
import {
  esc, icon, fmtNum, fmtDate, todayISO, showPrintable, projectSelect, toast, downloadText, csvText, emptyState,
} from '../core/ui.js';
import { getSettings, setSettings, nextReportNumber } from '../core/settings.js';
import { projectsAll, boqRows, boqTotals, costTotals, projectStats, cumulativeWorkValue } from '../core/domain.js';
import { BASIS_LABEL, aggregateRows, paymentCertificate } from '../core/calc.js';

function header(title, project, number) {
  const s = getSettings();
  return `
    <header class="rpt-head">
      <div class="rpt-brand">
        <div class="rpt-logo">ب</div>
        <div><strong>${esc(s.companyName || "BENA'AK ENGINEER")}</strong><div class="rpt-ar">بِنَاءك مهندس</div></div>
      </div>
      <div class="rpt-meta">
        <h1>${esc(title)}</h1>
        <div>رقم التقرير: <b>${esc(number)}</b></div>
        <div>التاريخ: <b>${fmtDate(todayISO())}</b></div>
        <div>المشروع: <b>${esc(project?.name || '—')}</b></div>
      </div>
    </header>`;
}

function signOff() {
  const s = getSettings();
  return `
    <footer class="rpt-sign">
      <div><span>أعدّه</span><b>${esc(s.preparedBy || '')}</b><i>التوقيع: ____________</i></div>
      <div><span>راجعه</span><b></b><i>التوقيع: ____________</i></div>
      <div><span>اعتمده</span><b></b><i>التوقيع: ____________</i></div>
    </footer>
    <p class="rpt-note">هذا التقرير حصر كميات وتقدير مالي من بيانات المشروع المسجلة. لا يُعد تصميماً هندسياً معتمداً، والتصاميم الإنشائية والاعتماد الفني يبقيان لمراجعة المهندس المختص والمخططات المعتمدة.</p>`;
}

function table(headers, rows, foot = '') {
  return `<div class="rpt-table-wrap"><table class="rpt-table">
    <thead><tr>${headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>
    <tbody>${rows.join('')}</tbody>
    ${foot ? `<tfoot>${foot}</tfoot>` : ''}
  </table></div>`;
}

const td = (v, cls = '') => `<td class="${cls}">${v}</td>`;

async function measurementReport(pid) {
  const project = await getOne(S.projects, pid);
  const number = nextReportNumber('MB');
  const rows = (await list(S.measurements))
    .filter((m) => m.projectId === pid)
    .sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.createdAt || '').localeCompare(b.createdAt || ''));
  const body = rows.map((r, i) => `<tr>
      ${td(i + 1)}${td(fmtDate(r.date))}
      ${td(esc([r.building, r.floor, r.zone, r.room].filter(Boolean).join(' / ') || '—'))}
      ${td(esc(r.category || '—'))}${td(esc(r.description || ''))}
      ${td(esc(BASIS_LABEL[r.basis] || r.basis))}
      ${td(fmtNum(r.gross), 'num')}${td(fmtNum(r.deductions), 'num')}${td(fmtNum(r.net), 'num')}
      ${td(fmtNum(r.final), 'num strong')}${td(esc(r.unit))}
      <td class="steps-cell">${(r.steps || []).map((s) => `<div>${esc(s)}</div>`).join('')}</td>
    </tr>`);
  const agg = aggregateRows(rows.map((r) => ({ ...r })));
  const foot = agg.map((a) => `<tr><th colspan="9">إجمالي ${esc(a.unit)}</th><th class="num strong">${fmtNum(a.final)}</th><th>${esc(a.unit)}</th><th></th></tr>`).join('');
  return header('كشف الكميات (دفتر القياس)', project, number) + `
    ${rows.length ? table(['#', 'التاريخ', 'الموقع', 'التصنيف', 'الوصف', 'النوع', 'إجمالي', 'خصم', 'صافي', 'نهائي', 'الوحدة', 'الخطوات الحسابية'], body, foot)
      : emptyState({ iconName: 'ruler', title: 'لا توجد قياسات في هذا المشروع' })}
    ${signOff()}`;
}

async function boqReport(pid) {
  const project = await getOne(S.projects, pid);
  const number = nextReportNumber('BQ');
  const rows = await boqRows(pid);
  const t = boqTotals(rows);
  const body = rows.map((r) => `<tr>
      ${td(esc(r.itemNo || ''))}${td(esc(r.description))}${td(esc(r.unit))}
      ${td(fmtNum(r.contractQty, 2), 'num')}${td(fmtNum(r.variationQty, 2), 'num')}${td(fmtNum(r.planned, 2), 'num')}
      ${td(fmtNum(r.unitPrice, 2), 'num')}${td(fmtNum(r.plannedValue, 2), 'num')}
      ${td(fmtNum(r.cum, 2), 'num')}${td(r.pct === null ? '—' : `${fmtNum(r.pct, 1)} %`, 'num')}${td(fmtNum(r.value, 2), 'num')}
    </tr>`);
  const foot = `<tr><th colspan="7">الإجمالي (قيمة العقد الأصلية: ${fmtNum(t.contract, 2)})</th><th class="num">${fmtNum(t.revised, 2)}</th><th></th><th class="num">${t.physicalPct === null ? '—' : fmtNum(t.physicalPct, 1) + ' %'}</th><th class="num">${fmtNum(t.executed, 2)}</th></tr>`;
  const cats = {};
  for (const r of rows) {
    const k = r.category || 'بدون تصنيف';
    cats[k] ||= 0;
    cats[k] += r.plannedValue;
  }
  return header('جدول الكميات والأسعار', project, number) + `
    ${rows.length ? table(['البند', 'الوصف', 'الوحدة', 'تعاقدي', 'تغيير', 'معدّل', 'سعر الوحدة', 'القيمة المعدلة', 'المنفذ', 'الإنجاز', 'القيمة المنفذة'], body, foot)
      : emptyState({ iconName: 'layers', title: 'جدول الكميات فارغ' })}
    <h3>المجاميع حسب التصنيف</h3>
    ${table(['التصنيف', 'القيمة المعدلة'], Object.entries(cats).map(([k, v]) => `<tr>${td(esc(k))}${td(fmtNum(v, 2), 'num')}</tr>`))}
    ${signOff()}`;
}

async function summaryReport(pid) {
  const project = await getOne(S.projects, pid);
  const number = nextReportNumber('SM');
  const st = await projectStats(pid);
  const p = project || {};
  const kv = [
    ['العميل', p.client], ['المقاول', p.contractor], ['الاستشاري', p.consultant], ['مهندس الإشراف', p.supervisor],
    ['الموقع', p.location], ['النوع', p.category], ['تاريخ البدء', fmtDate(p.startDate)], ['تاريخ الانتهاء', fmtDate(p.endDate)],
    ['قيمة العقد', p.contractValue !== undefined && p.contractValue !== null ? fmtNum(p.contractValue, 2) : '—'],
    ['المساحة المبنية (م²)', p.builtArea ? fmtNum(p.builtArea, 1) : '—'],
  ];
  return header('ملخص المشروع', p, number) + `
    <table class="rpt-kv">${kv.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v || '—')}</td></tr>`).join('')}</table>
    <h3>المؤشرات</h3>
    <table class="rpt-kv">
      <tr><th>نسبة الإنجاز المالي</th><td>${st.progressPct === null ? '—' : fmtNum(st.progressPct, 1) + ' %'}</td></tr>
      <tr><th>نسبة الزمن المنقضي</th><td>${st.timePct === null ? '—' : fmtNum(st.timePct, 1) + ' %'}</td></tr>
      <tr><th>التكلفة المقدرة (جدول الكميات المعدل)</th><td>${fmtNum(st.estimatedCost, 2)}</td></tr>
      <tr><th>التكلفة الفعلية المسجلة</th><td>${fmtNum(st.actualCost, 2)}</td></tr>
      <tr><th>حجم الخرسانة/المقاس بالمتر المكعب</th><td>${fmtNum(st.volume, 3)} م³</td></tr>
      <tr><th>عدد القياسات</th><td>${st.measCount}</td></tr>
      <tr><th>الملاحظات المفتوحة</th><td>${st.openObs}</td></tr>
      <tr><th>الفحوصات المعلقة</th><td>${st.pendingInsp}</td></tr>
    </table>
    ${signOff()}`;
}

async function diaryReport(pid) {
  const project = await getOne(S.projects, pid);
  const number = nextReportNumber('DR');
  const rows = (await list(S.diary)).filter((d) => d.projectId === pid).sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const body = rows.map((d) => `<tr>
    ${td(fmtDate(d.date))}${td(esc(d.contractor || '—'))}${td(esc(d.personnel ?? '—'))}
    ${td(esc(d.activities || ''))}${td(esc(d.completedWork || ''))}${td(esc(d.delays || '—'))}
    ${td(esc(d.equipment || '—'))}${td(esc(d.materialsDelivered || '—'))}${td(esc(d.weather || '—'))}</tr>`);
  return header('السجل اليومي للموقع', project, number) + `
    ${rows.length ? table(['التاريخ', 'المقاول', 'العمالة', 'الأنشطة', 'الأعمال المنجزة', 'التأخيرات', 'المعدات', 'المواد الواردة', 'الطقس'], body)
      : emptyState({ iconName: 'calendar', title: 'لا توجد زيارات مسجلة' })}
    ${signOff()}`;
}

async function observationsReport(pid) {
  const project = await getOne(S.projects, pid);
  const number = nextReportNumber('OB');
  const rows = (await list(S.observations)).filter((o) => o.projectId === pid);
  const body = rows.map((o, i) => `<tr>
    ${td(i + 1)}${td(esc(o.location || '—'))}${td(esc(o.description || ''))}${td(esc(o.severity || '—'))}
    ${td(esc(o.responsible || '—'))}${td(fmtDate(o.deadline))}${td(esc(o.correctiveAction || '—'))}${td(esc(o.status || '—'))}</tr>`);
  return header('سجل الملاحظات وعدم المطابقة', project, number) + `
    ${rows.length ? table(['#', 'الموقع', 'الوصف', 'الخطورة', 'المسؤول', 'الموعد', 'الإجراء التصحيحي', 'الحالة'], body)
      : emptyState({ iconName: 'alert', title: 'لا توجد ملاحظات' })}
    ${signOff()}`;
}

async function costReport(pid) {
  const project = await getOne(S.projects, pid);
  const number = nextReportNumber('CS');
  const costs = (await list(S.costs)).filter((c) => c.projectId === pid);
  const t = costTotals(costs);
  const st = await projectStats(pid);
  const catRows = Object.entries(t.byCat).map(([k, v]) => `<tr>${td(esc(k))}${td(fmtNum(v.planned, 2), 'num')}${td(fmtNum(v.actual, 2), 'num')}${td(fmtNum(v.actual - v.planned, 2), 'num')}</tr>`);
  const perM2 = project?.builtArea > 0 ? t.actual / project.builtArea : null;
  const perM3 = st.volume > 0 ? t.actual / st.volume : null;
  return header('ملخص التكاليف', project, number) + `
    ${catRows.length ? table(['البند', 'المخطط', 'الفعلي', 'الفرق'], catRows, `<tr><th>الإجمالي</th><th class="num">${fmtNum(t.planned, 2)}</th><th class="num">${fmtNum(t.actual, 2)}</th><th class="num">${fmtNum(t.variance, 2)}</th></tr>`)
      : emptyState({ iconName: 'money', title: 'لا توجد تكاليف مسجلة' })}
    <table class="rpt-kv">
      <tr><th>التكلفة لكل م² (الفعلي ÷ المساحة المبنية)</th><td>${perM2 === null ? 'أدخل المساحة المبنية في المشروع' : fmtNum(perM2, 2)}</td></tr>
      <tr><th>التكلفة لكل م³ (الفعلي ÷ الحجم المقاس)</th><td>${perM3 === null ? 'لا يوجد حجم مقاس' : fmtNum(perM3, 2)}</td></tr>
    </table>
    ${signOff()}`;
}

export async function certificateCalc(pid, input) {
  const project = await getOne(S.projects, pid);
  const cum = await cumulativeWorkValue(pid, input.asOf || todayISO());
  const prev = input.prev || { cum: 0, ret: 0, adv: 0 };
  const calc = paymentCertificate({
    contractValue: project?.contractValue ?? 0,
    cumulativeWorkValue: cum,
    prevCumulativeWorkValue: prev.cum,
    retentionPct: project?.retentionPct ?? 0,
    prevRetentionCum: prev.ret,
    advancePayment: project?.advancePayment ?? 0,
    advanceRecoveryPct: project?.advanceRecoveryPct ?? 0,
    prevAdvanceRecovered: prev.adv,
    deductions: input.deductions || 0,
  });
  return { cumulativeWorkValue: cum, prev, calc };
}

export async function certificateReport(certId) {
  const cert = await getOne(S.certificates, certId);
  if (!cert) return toast('المستخلص غير موجود', 'error');
  const project = await getOne(S.projects, cert.projectId);
  const c = cert.calc;
  const html = header(`مستخلص دفعة مؤقت رقم ${cert.number}`, project, cert.reportNo || cert.number) + `
    <table class="rpt-kv">
      <tr><th>تاريخ المستخلص</th><td>${fmtDate(cert.date)}</td></tr>
      <tr><th>قيمة العقد</th><td>${fmtNum(cert.contractValue, 2)}</td></tr>
      <tr><th>الأعمال المنفذة تراكمياً</th><td>${fmtNum(cert.cumulativeWorkValue, 2)}</td></tr>
      <tr><th>الأعمال المنفذة السابقة</th><td>${fmtNum(cert.prev.cum, 2)}</td></tr>
      <tr><th>قيمة الأعمال الحالية</th><td><b>${fmtNum(c.currentWork, 2)}</b></td></tr>
      <tr><th>الضمان المحتجز (الحالي)</th><td>${fmtNum(c.retentionCurrent, 2)}</td></tr>
      <tr><th>استرداد الدفعة المقدمة</th><td>${fmtNum(c.advanceCurrent, 2)}</td></tr>
      <tr><th>استقطاعات أخرى</th><td>${fmtNum(c.deductions, 2)}</td></tr>
      <tr class="rpt-net"><th>صافي المستحق</th><td><b>${fmtNum(c.net, 2)}</b></td></tr>
      <tr><th>الرصيد المتبقي من العقد</th><td>${fmtNum(c.balance, 2)}</td></tr>
    </table>
    <h3>الحساب خطوة بخطوة</h3>
    <div class="steps-block">${(c.steps || []).map((s) => `<div>${esc(s)}</div>`).join('')}</div>
    ${signOff()}`;
  showPrintable(html, `مستخلص ${cert.number}`);
}

const BUILDERS = {
  measurements: { title: 'كشف الكميات (دفتر القياس)', build: measurementReport },
  boq: { title: 'جدول الكميات والأسعار', build: boqReport },
  summary: { title: 'ملخص المشروع', build: summaryReport },
  diary: { title: 'السجل اليومي للموقع', build: diaryReport },
  observations: { title: 'سجل الملاحظات وعدم المطابقة', build: observationsReport },
  costs: { title: 'ملخص التكاليف', build: costReport },
};

export async function showReport(kind, pid) {
  if (!pid) return toast('اختر مشروعاً أولاً', 'error');
  const def = BUILDERS[kind];
  const html = await def.build(pid);
  showPrintable(html, def.title);
}

export const showBoqReport = (pid) => showReport('boq', pid);

export async function renderReports(root) {
  const projects = await projectsAll({ includeArchived: true });
  const s = getSettings();
  let pid = s.activeProjectId || projects[0]?.id || '';
  root.innerHTML = `
    <section class="toolbar">
      ${projectSelect(projects, pid, { id: 'r-proj' })}
    </section>
    <section class="report-grid">
      ${Object.entries(BUILDERS).map(([k, d]) => `
        <button class="report-card" data-report="${k}">${icon('book')}<strong>${esc(d.title)}</strong>
          <span class="muted small">معاينة وطباعة / حفظ PDF</span></button>`).join('')}
    </section>
    <section class="card">
      <h3>تصدير بيانات (CSV)</h3>
      <p class="muted small">ملفات CSV تُفتح في Excel. النصوص العربية محفوظة بترميز UTF-8.</p>
      <div class="actions">
        <button class="btn ghost" data-csv="measurements">${icon('download')} القياسات</button>
        <button class="btn ghost" data-csv="costs">${icon('download')} التكاليف</button>
        <button class="btn ghost" data-csv="observations">${icon('download')} الملاحظات</button>
      </div>
    </section>
    <p class="muted small">أرقام التقارير تسلسلية ويُحفظ العداد على هذا الجهاز.</p>`;

  const projSel = root.querySelector('#r-proj');
  projSel.onchange = () => { pid = projSel.value; setSettings({ activeProjectId: pid }); };
  root.onclick = async (e) => {
    const rep = e.target.closest('[data-report]');
    if (rep) return showReport(rep.dataset.report, projSel.value || pid);
    const csv = e.target.closest('[data-csv]');
    if (csv) {
      const kind = csv.dataset.csv;
      const p = projSel.value || pid;
      const rows = (await list(S[kind])).filter((r) => r.projectId === p);
      if (!rows.length) return toast('لا توجد بيانات للتصدير', 'error');
      let out;
      if (kind === 'measurements') {
        out = csvText(['التاريخ', 'المبنى', 'الطابق', 'المنطقة', 'الغرفة', 'التصنيف', 'الوصف', 'النوع', 'إجمالي', 'خصم', 'صافي', 'نهائي', 'الوحدة'],
          rows.map((r) => [r.date, r.building, r.floor, r.zone, r.room, r.category, r.description, BASIS_LABEL[r.basis], r.gross, r.deductions, r.net, r.final, r.unit]));
      } else if (kind === 'costs') {
        out = csvText(['التاريخ', 'البند', 'الوصف', 'المخطط', 'الفعلي'], rows.map((r) => [r.date, r.category, r.description, r.planned, r.actual]));
      } else {
        out = csvText(['الموقع', 'الوصف', 'الخطورة', 'المسؤول', 'الموعد', 'الحالة'], rows.map((r) => [r.location, r.description, r.severity, r.responsible, r.deadline, r.status]));
      }
      downloadText(`${kind}-${p.slice(0, 8)}.csv`, out, 'text/csv;charset=utf-8');
    }
  };
}
