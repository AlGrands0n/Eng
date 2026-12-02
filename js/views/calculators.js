// Calculator screens generated from the registry, plus the steel schedule and cutting plan.
import { S, list, save } from '../core/db.js';
import { CALCULATORS, CALCULATOR_GROUPS, getCalculator, runCalculator } from '../core/calculators.js';
import { REBAR_DIAMETERS, steelSchedule, cuttingPlan, CalcError, fmt } from '../core/calc.js';
import {
  esc, icon, field, readFields, toast, fmtNum, fmtDateTime, emptyState, projectSelect, chip,
} from '../core/ui.js';
import { getSettings, setSettings } from '../core/settings.js';
import { projectsAll } from '../core/domain.js';

function fieldHTML(f, settings) {
  const fromMix = f.mix ? settings.mix[f.key] : undefined;
  const value = fromMix ?? f.default ?? '';
  if (f.type === 'select') {
    return field({ key: f.key, label: f.label, type: 'select', options: f.options, value: String(value) });
  }
  return field({ key: f.key, label: f.label, type: 'num', value, hint: f.hint || '', optional: !!f.optional });
}

function resultsHTML(out) {
  const rows = out.results.map((r) => `
    <div class="res-row"><span>${esc(r.label)}</span>
      <strong>${r.value === null ? '—' : fmtNum(r.value, r.digits ?? 3)}</strong>
      <small>${esc(r.unit || '')}</small></div>`).join('');
  return `
    <div class="results">${rows}</div>
    ${out.warnings.map((w) => `<div class="warn">${esc(w)}</div>`).join('')}
    <details class="steps" open><summary>طريقة الحساب</summary>
      ${out.steps.map((s) => `<div>${esc(s)}</div>`).join('')}</details>`;
}

function missingText(calc, e) {
  const names = e.missing.map((k) => calc.fields.find((f) => f.key === k)?.label || k);
  return `<div class="muted">${esc(e.message)}</div>${names.length ? `<div class="warn">أدخل: ${esc(names.join('، '))}</div>` : ''}`;
}

export async function renderCalcHub(root) {
  const s = getSettings();
  const favs = new Set(s.favoriteCalcs || []);
  const recent = (await list(S.calcs)).slice(0, 6);
  const groups = Object.entries(CALCULATOR_GROUPS).map(([gid, gname]) => {
    const items = CALCULATORS.filter((c) => c.group === gid);
    if (!items.length) return '';
    return `
      <h3 class="group-title">${esc(gname)}</h3>
      <div class="calc-grid">
        ${items.map((c) => `
          <article class="calc-card">
            <a href="#/calc/${esc(c.id)}" class="calc-link">
              <strong>${esc(c.title)}</strong>
              <span class="muted small">${esc(c.desc)}</span>
            </a>
            <button class="icon-btn ${favs.has(c.id) ? 'fav-on' : ''}" data-fav="${esc(c.id)}" aria-label="تفضيل">${icon('star')}</button>
          </article>`).join('')}
      </div>`;
  }).join('');
  const favList = CALCULATORS.filter((c) => favs.has(c.id));

  root.innerHTML = `
    <section class="card">
      <h3>حاسبات سريعة</h3>
      <p class="muted small">كل حاسبة تُظهر المعادلة وخطوات الحساب. الحقول الفارغة لا تُفترض، بل تُطلب منك.</p>
    </section>
    ${favList.length ? `<section class="card"><h3>المفضلة</h3><div class="chips">
      ${favList.map((c) => `<a class="chip" href="#/calc/${esc(c.id)}">${esc(c.title)}</a>`).join('')}</div></section>` : ''}
    <section class="card">
      <h3>حديد التسليح: جدول القضبان وقائمة القص</h3>
      <a class="btn ghost" href="#/calc/steel-schedule">${icon('layers')} فتح جدول القضبان</a>
    </section>
    ${groups}
    <section class="card">
      <h3>آخر الحسابات المحفوظة</h3>
      ${recent.length ? recent.map((r) => `<div class="log-row"><strong>${esc(r.title)}</strong>
        <span class="muted small">${fmtDateTime(r.createdAt)}</span></div>`).join('')
        : '<p class="muted">لا توجد حسابات محفوظة بعد.</p>'}
    </section>`;

  root.onclick = async (e) => {
    const btn = e.target.closest('[data-fav]');
    if (!btn) return;
    const id = btn.dataset.fav;
    const cur = new Set(getSettings().favoriteCalcs || []);
    if (cur.has(id)) cur.delete(id); else cur.add(id);
    setSettings({ favoriteCalcs: [...cur] });
    renderCalcHub(root);
  };
}

export async function renderCalculator(root, id) {
  const calc = getCalculator(id);
  if (!calc) {
    root.innerHTML = emptyState({ iconName: 'alert', title: 'الحاسبة غير موجودة' });
    return;
  }
  const settings = getSettings();
  const projects = await projectsAll();
  const isFav = (settings.favoriteCalcs || []).includes(id);
  const plainFields = calc.fields.filter((f) => !f.mix);
  const mixFields = calc.fields.filter((f) => f.mix);

  root.innerHTML = `
    <section class="proj-head">
      <div><h2>${esc(calc.title)}</h2><div class="muted small">${esc(calc.desc)}</div></div>
      <button class="icon-btn ${isFav ? 'fav-on' : ''}" data-fav aria-label="تفضيل">${icon('star')}</button>
    </section>
    <section class="card">
      <div class="form-grid">${plainFields.map((f) => fieldHTML(f, settings)).join('')}</div>
      ${mixFields.length ? `<details class="mix-box"><summary>نسب الخلطة (اختياري، من تصميمك)</summary>
        <div class="form-grid">${mixFields.map((f) => fieldHTML(f, settings)).join('')}</div>
        <small class="hint">تُحفظ هذه القيم لتعبئتها تلقائياً في الحاسبات القادمة. لا يوجد معامل مفترض للخلطة.</small></details>` : ''}
    </section>
    <section class="card" id="calc-out" aria-live="polite"></section>
    <section class="card">
      <div class="form-grid">
        ${projectSelect(projects, settings.activeProjectId, { id: 'c-proj', allLabel: '— بدون مشروع —', key: 'calcProject' })}
        <div class="field full"><label class="lbl" for="c-title">عنوان الحساب المحفوظ</label>
          <input id="c-title" value="${esc(calc.title)}"></div>
      </div>
      <div class="actions"><button class="btn primary" id="c-save">${icon('save')} حفظ الحساب</button></div>
    </section>`;

  const outEl = root.querySelector('#calc-out');
  let last = null;
  const compute = () => {
    const v = readFields(root);
    try {
      last = { out: runCalculator(id, v), values: v };
      outEl.innerHTML = `<h3>النتائج</h3>${resultsHTML(last.out)}`;
    } catch (e) {
      last = null;
      outEl.innerHTML = e instanceof CalcError
        ? `<h3>النتائج</h3>${missingText(calc, e)}`
        : `<div class="warn">${esc(e.message)}</div>`;
    }
  };
  // Property handlers replace the previous screen's handlers; the root element is reused across routes.
  root.oninput = compute;
  root.onchange = compute;
  compute();

  root.querySelector('#c-save').onclick = async () => {
    if (!last) return toast('أكمل المدخلات أولاً', 'error');
    const pid = root.querySelector('[data-key="calcProject"]').value;
    const title = root.querySelector('#c-title').value.trim() || calc.title;
    await save(S.calcs, {
      title, calcId: id, projectId: pid || null,
      inputs: last.values,
      results: last.out.results,
      steps: last.out.steps,
      warnings: last.out.warnings,
    });
    toast('تم حفظ الحساب');
  };
  root.querySelector('[data-fav]').onclick = () => {
    const cur = new Set(getSettings().favoriteCalcs || []);
    if (cur.has(id)) cur.delete(id); else cur.add(id);
    setSettings({ favoriteCalcs: [...cur] });
    renderCalculator(root, id);
  };
}

// Bar schedule grouped by diameter, with a first-fit cutting plan per diameter.
export async function renderSteelSchedule(root) {
  let rows = [{ d: '12', len: null, count: null }];
  let stock = 12;
  let waste = 5;

  const draw = () => {
    root.innerHTML = `
      <section class="proj-head"><div><h2>جدول القضبان وقائمة القص</h2>
        <div class="muted small">الوزن = الطول × (d² ÷ 162). القطع تُرتَّب بالطريقة الأكبر أولاً.</div></div></section>
      <section class="card">
        <div class="form-grid">
          <div class="field"><label class="lbl" for="s-stock">طول القضيب التجاري (م)</label>
            <input id="s-stock" data-num inputmode="decimal" value="${esc(stock ?? '')}"></div>
          <div class="field"><label class="lbl" for="s-waste">هدر القص %</label>
            <input id="s-waste" data-num inputmode="decimal" value="${esc(waste ?? '')}"></div>
        </div>
      </section>
      <section class="card">
        <h3>البنود</h3>
        <div id="s-rows">${rows.map((r, i) => `
          <div class="bar-row" data-i="${i}">
            <select data-f="d" aria-label="القطر">${REBAR_DIAMETERS.map((d) => `<option value="${d}" ${String(d) === String(r.d) ? 'selected' : ''}>Ø${d}</option>`).join('')}</select>
            <input data-f="len" data-num inputmode="decimal" placeholder="الطول م" value="${esc(r.len ?? '')}" aria-label="الطول">
            <input data-f="count" data-num inputmode="decimal" placeholder="العدد" value="${esc(r.count ?? '')}" aria-label="العدد">
            <button class="icon-btn danger" data-rm="${i}" aria-label="حذف البند">${icon('trash')}</button>
          </div>`).join('')}</div>
        <div class="actions"><button class="btn ghost" id="s-add">${icon('plus')} بند</button></div>
      </section>
      <section class="card" id="s-out"></section>`;
    compute();
  };

  const readRows = () => [...root.querySelectorAll('.bar-row')].map((el) => {
    const g = (f) => {
      const inp = el.querySelector(`[data-f="${f}"]`);
      if (f === 'd') return inp.value;
      const n = Number(String(inp.value).replace(',', '.'));
      return inp.value.trim() === '' || !Number.isFinite(n) ? null : n;
    };
    return { d: g('d'), len: g('len'), count: g('count') };
  });

  function compute() {
    const out = root.querySelector('#s-out');
    const readNum = (sel) => {
      const v = root.querySelector(sel).value.trim();
      const n = Number(v.replace(',', '.'));
      return v === '' || !Number.isFinite(n) ? null : n;
    };
    stock = readNum('#s-stock');
    waste = readNum('#s-waste');
    rows = readRows();
    try {
      const sched = steelSchedule(rows, waste ?? 0);
      const byD = {};
      for (const r of rows) {
        byD[r.d] ||= [];
        byD[r.d].push({ len: r.len, count: r.count });
      }
      const plans = Object.entries(byD).map(([d, cuts]) => ({ d, plan: stock ? cuttingPlan(cuts, stock) : null }));
      out.innerHTML = `
        <h3>الجدول</h3>
        <div class="table-wrap"><table class="grid-table">
          <thead><tr><th>القطر</th><th>الطول</th><th>العدد</th><th>الطول مع الهدر (م)</th><th>الوزن (كغ)</th></tr></thead>
          <tbody>${sched.rows.map((r) => `<tr><td>Ø${r.d}</td><td>${fmt(r.len, 2)}</td><td>${r.count}</td>
            <td>${fmt(r.withWaste, 2)}</td><td>${fmt(r.kg, 2)}</td></tr>`).join('')}</tbody>
        </table></div>
        <div class="results">
          <div class="res-row"><span>الوزن الكلي</span><strong>${fmtNum(sched.totalKg, 2)}</strong><small>كغ</small></div>
          <div class="res-row"><span>الوزن الكلي</span><strong>${fmtNum(sched.totalTon, 4)}</strong><small>طن</small></div>
        </div>
        <h3>الوزن حسب القطر</h3>
        <ul class="plain">${Object.entries(sched.byDiameter).sort((a, b) => a[0] - b[0])
    .map(([d, kg]) => `<li>Ø${d}: ${fmtNum(kg, 2)} كغ</li>`).join('')}</ul>
        <h3>قائمة القص (قضبان تجارية ${stock ? fmt(stock, 2) : '—'} م)</h3>
        ${stock ? plans.map(({ d, plan }) => `
          <div class="card inner"><strong>Ø${d}</strong>: ${plan.stockCount} قضيب، هدر ${fmt(plan.waste, 2)} م (${fmt(plan.wastePct, 1)}%)
            <div class="muted small">${plan.bins.map((b, i) => `قضيب ${i + 1}: ${b.cuts.map((c) => fmt(c, 2)).join(' + ')} (متبقٍ ${fmt(b.remainder, 2)})`).join('<br>')}</div>
          </div>`).join('') : '<p class="muted">أدخل طول القضيب التجاري لحساب قائمة القص.</p>'}
        <details class="steps"><summary>طريقة الحساب</summary>${sched.steps.map((s) => `<div>${esc(s)}</div>`).join('')}</details>`;
    } catch (e) {
      out.innerHTML = e instanceof CalcError
        ? `<div class="muted">${esc(e.message)}</div>`
        : `<div class="warn">${esc(e.message)}</div>`;
    }
  }

  root.onclick = (e) => {
    if (e.target.closest('#s-add')) {
      rows = readRows();
      rows.push({ d: '12', len: null, count: null });
      draw();
    }
    const rm = e.target.closest('[data-rm]');
    if (rm) {
      rows = readRows();
      rows.splice(Number(rm.dataset.rm), 1);
      if (!rows.length) rows.push({ d: '12', len: null, count: null });
      draw();
    }
  };
  root.oninput = compute;
  root.onchange = compute;
  draw();
}
