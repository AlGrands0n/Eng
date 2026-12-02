// Measurement book: rows with full formulas, opening deductions, waste, and revision history.
import { S, list, save, softDelete, revisionsFor, getOne } from '../core/db.js';
import { measureRow, aggregateRows, BASIS_LABEL, SHAPE_LABELS, CalcError } from '../core/calc.js';
import {
  esc, icon, field, readFields, openModal, confirmBox, toast, fmtNum, fmtDate, fmtDateTime, todayISO,
  emptyState, projectSelect, chip, debounce,
} from '../core/ui.js';
import { parseNumber } from '../core/expr.js';
import {
  getSettings, setSettings, loadDraft, saveDraft, clearDraft, pushRecentTemplate,
} from '../core/settings.js';
import { projectsAll, locationSuggestions, categorySuggestions, boqRows } from '../core/domain.js';

const DIMS = ['L', 'W', 'H', 'D', 'R', 'A', 'B', 'N'];
const BASES = ['count', 'length', 'area', 'volume', 'weight', 'slope'];
const SHAPES = ['rect', 'square', 'triangle', 'circle', 'trapezoid'];

// Which dimension inputs a row needs, given its basis and shape.
export function dimsVisible(basis, shape) {
  if (basis === 'count') return ['N'];
  if (basis === 'length' || basis === 'weight') return ['L'];
  if (basis === 'slope') return ['L', 'H'];
  const base = { rect: ['L', 'W'], square: ['L'], triangle: ['L', 'W'], circle: ['D', 'R'], trapezoid: ['A', 'B', 'W'] }[shape] || ['L', 'W'];
  return basis === 'volume' ? [...base, 'H'] : base;
}

export function dimLabel(key, basis, shape) {
  if (basis === 'count') return 'عدد العناصر لكل تكرار (N)';
  if (basis === 'length') return 'الطول (م)';
  if (basis === 'weight') return 'الوزن لكل وحدة (كغ)';
  if (basis === 'slope') return key === 'L' ? 'المسافة الأفقية (م)' : 'الارتفاع الرأسي (م)';
  if (key === 'H') return 'السماكة / العمق (م)';
  if (shape === 'square') return 'الضلع (م)';
  if (shape === 'triangle') return key === 'L' ? 'القاعدة (م)' : 'الارتفاع (م)';
  if (shape === 'circle') return key === 'D' ? 'القطر D (م)' : 'نصف القطر R (م)';
  if (shape === 'trapezoid') return key === 'A' ? 'القاعدة العليا A (م)' : key === 'B' ? 'القاعدة السفلى B (م)' : 'الارتفاع (م)';
  return key === 'L' ? 'الطول L (م)' : 'العرض W (م)';
}

const openingRow = (o = {}) => `
  <div class="opening-row">
    <label>عرض (م)<input data-o="L" inputmode="decimal" autocomplete="off" value="${esc(o.L ?? '')}"></label>
    <label>ارتفاع (م)<input data-o="W" inputmode="decimal" autocomplete="off" value="${esc(o.W ?? '')}"></label>
    <label>عدد<input data-o="count" inputmode="decimal" autocomplete="off" value="${esc(o.count ?? 1)}"></label>
    <button type="button" class="icon-btn danger" data-rm-opening aria-label="حذف الفتحة">${icon('trash')}</button>
  </div>`;

function readMeasure(root) {
  const f = readFields(root);
  const dims = Object.fromEntries(DIMS.map((k) => [k, f[k] ?? null]));
  const openings = [...root.querySelectorAll('.opening-row')].map((row) => {
    const g = (k) => {
      const n = parseNumber(row.querySelector(`[data-o="${k}"]`).value);
      return Number.isFinite(n) ? n : null;
    };
    return { L: g('L'), W: g('W'), count: g('count') };
  }).filter((o) => o.L !== null || o.W !== null || o.count !== null);
  return {
    projectId: f.projectId || '',
    date: f.date || todayISO(),
    building: f.building || '',
    floor: f.floor || '',
    zone: f.zone || '',
    room: f.room || '',
    category: f.category || '',
    description: (f.description || '').trim(),
    boqId: f.boqId || null,
    basis: f.basis || 'length',
    shape: f.shape || 'rect',
    dims,
    reps: f.reps ?? 1,
    wastePct: f.wastePct ?? 0,
    openings,
    notes: f.notes || '',
  };
}

function calcFrom(v) {
  return measureRow({
    basis: v.basis, shape: v.shape, dims: v.dims, reps: v.reps, openings: v.openings, wastePct: v.wastePct,
  });
}

function previewHTML(v) {
  try {
    const r = calcFrom(v);
    return `
      <div class="result-main">${fmtNum(r.final)} <small>${esc(r.unit)}</small></div>
      <div class="steps">${r.steps.map((s) => `<div>${esc(s)}</div>`).join('')}</div>
      ${r.warnings.map((w) => `<div class="warn">${esc(w)}</div>`).join('')}`;
  } catch (e) {
    const missing = e.missing?.length
      ? `<div class="warn">أدخل: ${e.missing.map((k) => esc(missingLabel(k, v))).join('، ')}</div>`
      : '';
    return `<div class="muted">${esc(e.message)}</div>${missing}`;
  }
}

function missingLabel(key, v) {
  if (DIMS.includes(key)) return dimLabel(key, v.basis, v.shape);
  if (key === 'count') return 'عدد الفتحات';
  return key;
}

function syncDims(root) {
  const basis = root.querySelector('[data-key="basis"]').value;
  const shape = root.querySelector('[data-key="shape"]').value;
  const areaLike = basis === 'area' || basis === 'volume';
  root.querySelector('[data-shapewrap]').hidden = !areaLike;
  root.querySelector('.openings').hidden = !areaLike;
  const vis = dimsVisible(basis, shape);
  for (const k of DIMS) {
    root.querySelector(`[data-dimwrap="${k}"]`).hidden = !vis.includes(k);
    root.querySelector(`[data-dimlabel="${k}"]`).textContent = dimLabel(k, basis, shape);
  }
}

function formHTML(v, ctx) {
  const d = v.dims || {};
  const boqOpts = ctx.boq.map((b) => `<option value="${esc(b.id)}" ${b.id === v.boqId ? 'selected' : ''}>${esc(b.itemNo || '')} ${esc(b.description || '')}</option>`).join('');
  const projOpts = ctx.projects.map((p) => `<option value="${esc(p.id)}" ${p.id === v.projectId ? 'selected' : ''}>${esc(p.name)}</option>`).join('');
  const basisOpts = BASES.map((b) => `<option value="${b}" ${b === v.basis ? 'selected' : ''}>${esc(BASIS_LABEL[b])}</option>`).join('');
  const shapeOpts = SHAPES.map((s) => `<option value="${s}" ${s === v.shape ? 'selected' : ''}>${esc(SHAPE_LABELS[s])}</option>`).join('');
  const dimInputs = DIMS.map((k) => `
    <div class="field" data-dimwrap="${k}">
      <label class="lbl" for="f_${k}"><span data-dimlabel="${k}">${esc(dimLabel(k, v.basis, v.shape))}</span></label>
      <input id="f_${k}" data-key="${k}" data-num="1" inputmode="decimal" autocomplete="off" value="${esc(d[k] ?? '')}">
    </div>`).join('');
  return `
    <div class="form-grid">
      <div class="field"><label class="lbl" for="f_projectId">المشروع</label>
        <select id="f_projectId" data-key="projectId">${projOpts}</select></div>
      ${field({ key: 'date', label: 'تاريخ القياس', type: 'date', value: v.date || todayISO() })}
      ${field({ key: 'building', label: 'المبنى', value: v.building || '', list: ctx.sugg.building })}
      ${field({ key: 'floor', label: 'الطابق', value: v.floor || '', list: ctx.sugg.floor })}
      ${field({ key: 'zone', label: 'المنطقة / الجزء', value: v.zone || '', list: ctx.sugg.zone })}
      ${field({ key: 'room', label: 'الغرفة', value: v.room || '', list: ctx.sugg.room })}
      ${field({ key: 'category', label: 'تصنيف الأعمال', value: v.category || '', list: ctx.cats })}
      ${field({ key: 'description', label: 'وصف البند', value: v.description || '', placeholder: 'مثال: جدار الواجهة الشرقية', full: true })}
      <div class="field full"><label class="lbl" for="f_boqId">ربط ببند جدول الكميات <small class="muted">(اختياري)</small></label>
        <select id="f_boqId" data-key="boqId"><option value="">— بدون ربط —</option>${boqOpts}</select></div>
      <div class="field"><label class="lbl" for="f_basis">نوع القياس</label>
        <select id="f_basis" data-key="basis">${basisOpts}</select></div>
      <div class="field" data-shapewrap><label class="lbl" for="f_shape">الشكل الهندسي</label>
        <select id="f_shape" data-key="shape">${shapeOpts}</select></div>
      <div class="dims full">${dimInputs}</div>
      ${field({ key: 'reps', label: 'عدد التكرارات', type: 'num', value: v.reps ?? 1, hint: 'مثلاً 4 لأربع جدران متطابقة' })}
      ${field({ key: 'wastePct', label: 'نسبة الهدر %', type: 'num', value: v.wastePct ?? 0 })}
    </div>
    <section class="openings">
      <div class="row-between"><h4>الفتحات المخصومة</h4>
        <button type="button" class="btn small ghost" data-add-opening>${icon('plus')} إضافة فتحة</button></div>
      <div id="openings-list">${(v.openings || []).map(openingRow).join('')}</div>
      <small class="hint">تُخصم من الإجمالي لكل تكرار. مثال: باب 0.9 × 2.1 عدد 1.</small>
    </section>
    ${field({ key: 'notes', label: 'ملاحظات', type: 'textarea', value: v.notes || '', full: true })}
    <section class="preview" id="preview" aria-live="polite"></section>`;
}

export async function openMeasureForm(id = null, opts = {}) {
  const [projects, existing, cats] = await Promise.all([
    projectsAll(),
    id ? getOne(S.measurements, id) : Promise.resolve(null),
    categorySuggestions(),
  ]);
  const settings = getSettings();
  const fallbackProject = opts.projectId || settings.activeProjectId || projects[0]?.id || '';
  const base = existing
    ? { ...existing }
    : {
      projectId: fallbackProject,
      date: todayISO(),
      dims: {},
      openings: [],
      ...(opts.template || {}),
    };
  if (!existing && !opts.template && !opts.projectId) {
    const draft = loadDraft('measure-new');
    if (draft && draft.projectId) Object.assign(base, draft, { dims: draft.dims || {}, openings: draft.openings || [] });
  }
  const pid = base.projectId || fallbackProject;
  const [boq, locSugg] = await Promise.all([pid ? boqRows(pid) : [], pid ? locationSuggestions(pid) : {}]);
  const ctxData = { projects, boq, cats, sugg: { building: [], floor: [], zone: [], room: [], ...locSugg } };
  const body = document.createElement('div');
  body.innerHTML = formHTML(base, ctxData);
  syncDims(body);
  body.querySelector('#preview').innerHTML = previewHTML(readMeasure(body));

  let draftTimer;
  const onChange = () => {
    syncDims(body);
    body.querySelector('#preview').innerHTML = previewHTML(readMeasure(body));
    if (!existing) {
      clearTimeout(draftTimer);
      draftTimer = setTimeout(() => saveDraft('measure-new', readMeasure(body)), 300);
    }
  };
  body.addEventListener('input', onChange);
  body.addEventListener('change', onChange);
  body.addEventListener('click', (e) => {
    if (e.target.closest('[data-add-opening]')) {
      body.querySelector('#openings-list').insertAdjacentHTML('beforeend', openingRow({ count: 1 }));
      onChange();
    }
    const rm = e.target.closest('[data-rm-opening]');
    if (rm) { rm.closest('.opening-row').remove(); onChange(); }
  });

  openModal({
    title: existing ? 'تعديل قياس' : 'قياس جديد',
    big: true,
    body,
    actions: [
      { label: 'إلغاء' },
      {
        label: 'حفظ القياس',
        primary: true,
        onClick: async () => {
          const v = readMeasure(body);
          if (!v.projectId) { toast('اختر المشروع أولاً', 'error'); return false; }
          if (!v.description) { toast('اكتب وصف البند', 'error'); return false; }
          let r;
          try {
            r = calcFrom(v);
          } catch (e) {
            toast(e instanceof CalcError ? e.message : `تعذر الحساب: ${e.message}`, 'error');
            return false;
          }
          const rec = {
            ...(existing || {}),
            projectId: v.projectId,
            date: v.date,
            building: v.building,
            floor: v.floor,
            zone: v.zone,
            room: v.room,
            category: v.category,
            description: v.description,
            boqId: v.boqId,
            basis: v.basis,
            shape: v.shape,
            dims: v.dims,
            reps: v.reps,
            openings: v.openings,
            wastePct: v.wastePct,
            notes: v.notes,
            gross: r.gross,
            deductions: r.deductions,
            net: r.net,
            final: r.final,
            unit: r.unit,
            aggregatable: r.aggregatable,
            steps: r.steps,
            warnings: r.warnings,
          };
          await save(S.measurements, rec);
          pushRecentTemplate({
            category: v.category, description: v.description, basis: v.basis, shape: v.shape,
            building: v.building, floor: v.floor, zone: v.zone, room: v.room, wastePct: v.wastePct,
          });
          if (!existing) clearDraft('measure-new');
          setSettings({ activeProjectId: v.projectId });
          toast('تم حفظ القياس');
          opts.onSaved?.();
        },
      },
    ],
  });
}

async function showHistory(id, onChange) {
  const revs = await revisionsFor(id);
  const body = revs.length
    ? revs.map((r) => `
        <div class="rev">
          <div><strong>${fmtDateTime(r.at)}</strong> — ${fmtNum(r.snapshot.final)} ${esc(r.snapshot.unit)}</div>
          <div class="muted small">${esc(r.snapshot.description || '')}</div>
          <button class="btn small ghost" data-restore="${esc(r.id)}">استعادة هذه النسخة</button>
        </div>`).join('')
    : emptyState({ iconName: 'book', title: 'لا توجد تعديلات سابقة', text: 'تُحفظ النسخة السابقة تلقائياً عند كل تعديل.' });
  const ctx = openModal({ title: 'سجل التعديلات', body, actions: [{ label: 'إغلاق' }] });
  ctx.body.onclick = async (e) => {
    const b = e.target.closest('[data-restore]');
    if (!b) return;
    const rev = revs.find((r) => r.id === b.dataset.restore);
    if (!rev) return;
    const { deletedAt, ...snap } = rev.snapshot;
    await save(S.measurements, snap);
    toast('تمت الاستعادة، وحُفظت النسخة الحالية في السجل');
    ctx.close();
    onChange?.();
  };
}

function cardHTML(r) {
  const loc = [r.building, r.floor, r.zone, r.room].filter(Boolean).join(' / ');
  const steps = (r.steps || []).map((s) => `<div>${esc(s)}</div>`).join('');
  const warn = (r.warnings || []).map((w) => `<div class="warn">${esc(w)}</div>`).join('');
  return `
    <article class="card meas" data-id="${esc(r.id)}">
      <div class="row-between"><strong>${esc(r.description || 'بدون وصف')}</strong>${chip(BASIS_LABEL[r.basis] || r.basis)}</div>
      <div class="muted small">${esc(loc || 'بدون موقع')} · ${esc(r.category || 'بدون تصنيف')} · ${fmtDate(r.date)}</div>
      <div class="qty"><span class="big">${fmtNum(r.final)}</span> <span class="unit">${esc(r.unit)}</span>
        <span class="muted small">إجمالي ${fmtNum(r.gross)} − خصم ${fmtNum(r.deductions)} = صافي ${fmtNum(r.net)}</span></div>
      ${warn}
      <details class="steps"><summary>الخطوات الحسابية</summary>${steps}</details>
      <div class="actions">
        <button class="btn small ghost" data-act="edit">${icon('edit')} تعديل</button>
        <button class="btn small ghost" data-act="dup">${icon('copy')} نسخ</button>
        <button class="btn small ghost" data-act="hist">السجل</button>
        <button class="btn small ghost danger-text" data-act="del">${icon('trash')} حذف</button>
      </div>
    </article>`;
}

export async function renderBook(root, { projectId: fixedProject = null, embedded = false } = {}) {
  const projects = await projectsAll();
  const settings = getSettings();
  let pid = fixedProject || settings.activeProjectId || projects[0]?.id || '';
  let basisFilter = '';
  let query = '';

  root.innerHTML = `
    <section class="toolbar">
      ${embedded ? '' : projectSelect(projects, pid, { id: 'm-proj' })}
      <input type="search" id="m-search" placeholder="بحث في الوصف أو التصنيف" aria-label="بحث">
      <select id="m-basis" aria-label="نوع القياس">
        <option value="">كل الأنواع</option>
        ${BASES.map((b) => `<option value="${b}">${esc(BASIS_LABEL[b])}</option>`).join('')}
      </select>
      <button class="btn primary" id="m-add">${icon('plus')} قياس جديد</button>
    </section>
    <div id="m-list" class="cards"></div>
    <section id="m-totals" class="totals"></section>`;

  const listEl = root.querySelector('#m-list');
  const totalsEl = root.querySelector('#m-totals');

  async function refresh() {
    if (!pid) {
      listEl.innerHTML = emptyState({ iconName: 'folder', title: 'أنشئ مشروعاً أولاً', text: 'القياسات تُربط بمشروع.' });
      totalsEl.innerHTML = '';
      return;
    }
    const all = (await list(S.measurements)).filter((m) => m.projectId === pid);
    const rows = all
      .filter((m) => !basisFilter || m.basis === basisFilter)
      .filter((m) => !query || [m.description, m.category, m.building, m.floor, m.zone, m.room]
        .some((x) => (x || '').toLowerCase().includes(query)))
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || ''));
    listEl.innerHTML = rows.length
      ? rows.map(cardHTML).join('')
      : emptyState({
        iconName: 'ruler', title: 'لا توجد قياسات بعد',
        text: 'ابدأ بتسجيل أول قياس، وسيظهر الإجمالي والخطوات هنا.',
        action: `<button class="btn primary" data-empty-add>${icon('plus')} قياس جديد</button>`,
      });
    const agg = aggregateRows(rows);
    totalsEl.innerHTML = agg.length
      ? `<h4>الإجماليات حسب الوحدة</h4>${agg.map((a) => `
          <div class="total-row"><span>${esc(a.unit)}</span><strong>${fmtNum(a.final)}</strong>
          <span class="muted small">(${a.count} بند)</span></div>`).join('')}`
      : '';
  }

  root.querySelector('#m-add').onclick = () => openMeasureForm(null, { projectId: pid, onSaved: refresh });
  root.querySelector('#m-search').addEventListener('input', debounce((e) => {
    query = e.target.value.trim().toLowerCase();
    refresh();
  }, 150));
  root.querySelector('#m-basis').onchange = (e) => { basisFilter = e.target.value; refresh(); };
  const projSel = root.querySelector('#m-proj');
  if (projSel) {
    projSel.onchange = () => {
      pid = projSel.value;
      setSettings({ activeProjectId: pid });
      refresh();
    };
  }

  root.onclick = async (e) => {
    const emptyAdd = e.target.closest('[data-empty-add]');
    if (emptyAdd) return openMeasureForm(null, { projectId: pid, onSaved: refresh });
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const id = btn.closest('[data-id]')?.dataset.id;
    const act = btn.dataset.act;
    if (act === 'edit') return openMeasureForm(id, { onSaved: refresh });
    if (act === 'hist') return showHistory(id, refresh);
    if (act === 'dup') {
      const src = await getOne(S.measurements, id);
      const { id: _id, createdAt, updatedAt, ...rest } = src;
      await save(S.measurements, { ...rest, description: `${src.description} (نسخة)` });
      toast('تم نسخ القياس');
      return refresh();
    }
    if (act === 'del') {
      if (!(await confirmBox('سيُنقل القياس إلى المحذوفات ويمكن استعادته من الإعدادات.', { danger: true, okLabel: 'حذف' }))) return;
      await softDelete(S.measurements, id);
      toast('تم حذف القياس');
      refresh();
    }
  };

  await refresh();
}

// Helper for other views that need the list of projects + boq for a select.
export async function measurementsForProject(projectId) {
  return (await list(S.measurements)).filter((m) => m.projectId === projectId);
}
