// Home dashboard, field mode (large actions for use on site), and unified search.
import { S, list, save } from '../core/db.js';
import { esc, icon, fmtNum, fmtDate, toast, emptyState, progressBar, debounce } from '../core/ui.js';
import { getSettings, setSettings } from '../core/settings.js';
import { dashboardStats, recentActivity, projectsAll } from '../core/domain.js';
import { getCalculator } from '../core/calculators.js';
import { openDiaryForm, openObservationForm } from './site.js';
import { openPhotoUpload } from './photos.js';

// Where a record of each store lives in the UI. Shared with search results.
export const ROUTE_BY_STORE = {
  [S.projects]: '#/projects',
  [S.measurements]: '#/measure',
  [S.boq]: '#/boq',
  [S.materials]: '#/materials',
  [S.estimates]: '#/materials',
  [S.diary]: '#/site',
  [S.observations]: '#/site',
  [S.inspections]: '#/site',
  [S.templates]: '#/site',
  [S.photos]: '#/photos',
  [S.costs]: '#/money',
  [S.certificates]: '#/money',
  [S.notes]: '#/notes',
  [S.tasks]: '#/notes',
  [S.calcs]: '#/calc',
};

const pct = (v) => (typeof v === 'number' && Number.isFinite(v) ? `${fmtNum(v, 1)}%` : '—');

export async function renderHome(root) {
  const [d, activity] = await Promise.all([dashboardStats(), recentActivity(8)]);
  const s = getSettings();
  const cur = esc(s.currency);
  const favs = (s.favoriteCalcs || []).map(getCalculator).filter(Boolean);
  const active = d.projects.filter((p) => p.status === 'active');
  const today = new Date().toLocaleDateString('ar', { weekday: 'long', day: 'numeric', month: 'long' });

  root.innerHTML = `
    <section class="hero">
      <div>
        <h1>مرحباً${s.preparedBy ? `، ${esc(s.preparedBy)}` : ''}</h1>
        <p class="muted">${esc(today)}</p>
      </div>
      <a class="btn primary" href="#/field">${icon('pin')} وضع الموقع</a>
    </section>

    <section class="kpis">
      <div class="kpi"><span>مشاريع نشطة</span><b>${d.activeCount}</b></div>
      <div class="kpi"><span>زيارات اليوم</span><b>${d.todayVisits}</b></div>
      <div class="kpi ${d.openObs ? 'warn' : ''}"><span>ملاحظات مفتوحة</span><b>${d.openObs}</b></div>
      <div class="kpi ${d.pendingInsp ? 'warn' : ''}"><span>فحوصات معلّقة</span><b>${d.pendingInsp}</b></div>
      <div class="kpi"><span>مهام مفتوحة</span><b>${d.pendingTasks}</b></div>
      <div class="kpi"><span>متوسط الإنجاز</span><b>${pct(d.completion)}</b></div>
      <div class="kpi"><span>التقدير / الفعلي</span><b>${fmtNum(d.estimated, 0)} / ${fmtNum(d.actual, 0)} ${cur}</b></div>
    </section>

    <section>
      <h2>إجراءات سريعة</h2>
      <div class="qgrid">
        <a href="#/measure">${icon('ruler')} دفتر القياس</a>
        <a href="#/boq">${icon('list')} جدول الكميات</a>
        <a href="#/calc">${icon('calc')} الحاسبات</a>
        <a href="#/site">${icon('shield')} الموقع والفحوص</a>
        <a href="#/photos">${icon('camera')} الصور</a>
        <a href="#/money">${icon('money')} التكاليف والمستخلصات</a>
        <a href="#/materials">${icon('box')} المواد</a>
        <a href="#/notes">${icon('note')} الملاحظات والمهام</a>
      </div>
    </section>

    ${favs.length ? `<section><h2>الحاسبات المفضلة</h2>
      <div class="qgrid">${favs.map((c) => `<a href="#/calc/${esc(c.id)}">${icon('star')} ${esc(c.title)}</a>`).join('')}</div></section>` : ''}

    <section>
      <h2>المشاريع النشطة</h2>
      ${active.length ? `<div class="cards">${active.map((p) => {
    const st = d.stats[p.id] || {};
    return `<a class="card link-card" href="#/projects/${esc(p.id)}/summary">
          <strong>${esc(p.name)}</strong>
          <div class="small muted">${esc(p.location || '')}</div>
          ${progressBar(st.progressPct ?? 0)}
          <div class="small">الإنجاز الفعلي: ${pct(st.progressPct)} · الزمني: ${pct(st.timePct)} · ملاحظات مفتوحة: ${st.openObs ?? 0}</div>
        </a>`;
  }).join('')}</div>`
      : emptyState({ iconName: 'folder', title: 'لا توجد مشاريع نشطة', text: 'أنشئ مشروعاً لتبدأ القياس والموقع والتكاليف.', action: '<a class="btn primary" href="#/projects">المشاريع</a>' })}
    </section>

    <section>
      <h2>آخر النشاط</h2>
      ${activity.length ? `<ul class="plain feed">${activity.map((a) => `<li>
          <a href="${ROUTE_BY_STORE[a.store] || '#/home'}">${esc(a.title)}</a>
          <span class="small muted">${fmtDate(a.at)}</span></li>`).join('')}</ul>`
        : emptyState({ iconName: 'book', title: 'لا يوجد نشاط بعد' })}
    </section>`;
}

// ───────── Field mode ─────────
async function captureLocation(pid) {
  if (!navigator.geolocation) return toast('تحديد الموقع غير متاح في هذا المتصفح', 'error');
  navigator.geolocation.getCurrentPosition(
    async ({ coords }) => {
      await save(S.notes, {
        title: 'موقع',
        body: `خط العرض ${coords.latitude.toFixed(6)} · خط الطول ${coords.longitude.toFixed(6)} · دقة ±${Math.round(coords.accuracy)} م`,
        projectId: pid,
        pinned: false,
      });
      toast('حُفظ الموقع كملاحظة');
    },
    () => toast('تعذّر تحديد الموقع. تحقّق من إذن الموقع في المتصفح.', 'error'),
    { enableHighAccuracy: true, timeout: 15000 },
  );
}

export async function renderField(root) {
  const projects = await projectsAll();
  const s = getSettings();
  const pid = s.activeProjectId && projects.some((p) => p.id === s.activeProjectId) ? s.activeProjectId : (projects[0]?.id || '');
  const project = projects.find((p) => p.id === pid);
  const pending = (await list(S.inspections)).filter((i) => i.projectId === pid && i.status === 'pending').length;

  root.innerHTML = `
    <section class="field-head">
      <label class="lbl" for="fm-proj">المشروع الحالي</label>
      <select id="fm-proj" class="big-select">
        ${projects.map((p) => `<option value="${esc(p.id)}" ${p.id === pid ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}
      </select>
      <p class="small muted">${project ? `فحوصات معلّقة: ${pending}` : 'أنشئ مشروعاً أولاً من قسم المشاريع.'}</p>
    </section>
    <section class="field-grid">
      <button class="big-btn" data-go="#/measure">${icon('ruler')}<span>قياس</span></button>
      <button class="big-btn" data-visit>${icon('calendar')}<span>زيارة اليوم</span></button>
      <button class="big-btn" data-obs>${icon('alert')}<span>ملاحظة / عيب</span></button>
      <button class="big-btn" data-photo>${icon('camera')}<span>التقاط صورة</span></button>
      <button class="big-btn" data-loc>${icon('pin')}<span>تسجيل موقعي</span></button>
      <button class="big-btn" data-go="#/site?tab=insp">${icon('shield')}<span>الفحوصات</span></button>
      <button class="big-btn" data-go="#/notes">${icon('note')}<span>ملاحظة صوتية</span></button>
      <button class="big-btn" data-go="#/calc">${icon('calc')}<span>الحاسبات</span></button>
    </section>`;

  const projectSel = root.querySelector('#fm-proj');
  const needProject = () => {
    const cur = projectSel.value;
    if (!cur) { toast('أنشئ مشروعاً أولاً', 'error'); return null; }
    return cur;
  };
  projectSel.onchange = () => {
    setSettings({ activeProjectId: projectSel.value });
    renderField(root);
  };

  root.onclick = async (e) => {
    const go = e.target.closest('[data-go]');
    if (go) { location.hash = go.dataset.go; return; }
    if (e.target.closest('[data-visit]')) {
      const id = needProject();
      if (id) await openDiaryForm(null, { projectId: id, onSaved: () => renderField(root) });
      return;
    }
    if (e.target.closest('[data-obs]')) {
      const id = needProject();
      if (id) await openObservationForm(null, { projectId: id, onSaved: () => renderField(root) });
      return;
    }
    if (e.target.closest('[data-photo]')) {
      const id = needProject();
      if (id) await openPhotoUpload(id, { onSaved: () => renderField(root) });
      return;
    }
    if (e.target.closest('[data-loc]')) {
      const id = needProject();
      if (id) await captureLocation(id);
    }
  };
}

// ───────── Unified search ─────────
const norm = (s) => String(s ?? '').toLowerCase()
  .replace(/[ً-ٰٟ]/g, '')
  .replace(/[أإآ]/g, 'ا')
  .replace(/ى/g, 'ي')
  .replace(/ة/g, 'ه')
  .replace(/ـ/g, '');

const KINDS = [
  { store: S.projects, label: 'مشروع', text: (r) => [r.name, r.location, r.client, r.contractor].join(' ') },
  { store: S.measurements, label: 'قياس', text: (r) => [r.description, r.category, r.building, r.floor, r.zone, r.room].join(' ') },
  { store: S.boq, label: 'بند كميات', text: (r) => `${r.itemNo || ''} ${r.description || ''}` },
  { store: S.materials, label: 'مادة', text: (r) => `${r.name || ''} ${r.category || ''}` },
  { store: S.diary, label: 'سجل يومي', text: (r) => [r.activities, r.completedWork, r.delays, r.notes].join(' ') },
  { store: S.observations, label: 'ملاحظة موقع', text: (r) => [r.description, r.location, r.correctiveAction].join(' ') },
  { store: S.inspections, label: 'بند فحص', text: (r) => [r.criterion, r.location, r.templateName].join(' ') },
  { store: S.photos, label: 'صورة', text: (r) => [r.caption, r.location].join(' ') },
  { store: S.costs, label: 'تكلفة', text: (r) => [r.description, r.category, r.supplier].join(' ') },
  { store: S.certificates, label: 'مستخلص', text: (r) => `مستخلص ${r.number || ''} ${r.reportNo || ''}` },
  { store: S.notes, label: 'ملاحظة', text: (r) => [r.title, r.body].join(' ') },
  { store: S.tasks, label: 'مهمة', text: (r) => r.title || '' },
  { store: S.calcs, label: 'حساب', text: (r) => r.title || '' },
];

const titleOf = (r) => String(r.name || r.title || r.description || r.activities || r.caption
  || r.criterion || r.itemNo || r.number || r.id || '').slice(0, 80);

export async function renderSearch(root, { q = '' } = {}) {
  const projects = await projectsAll({ includeArchived: true });
  const projName = Object.fromEntries(projects.map((p) => [p.id, p.name]));
  const data = await Promise.all(KINDS.map(async (k) => [k, await list(k.store)]));

  root.innerHTML = `
    <section class="toolbar">
      <input type="search" id="sq" value="${esc(q)}" placeholder="ابحث في كل البيانات" aria-label="بحث">
      <select id="sk" aria-label="نوع السجل">
        <option value="">كل الأنواع</option>
        ${KINDS.map((k, i) => `<option value="${i}">${esc(k.label)}</option>`).join('')}
      </select>
    </section>
    <div id="sres"></div>`;

  const paint = () => {
    const raw = root.querySelector('#sq').value.trim();
    const needle = norm(raw);
    const kindIdx = root.querySelector('#sk').value;
    const out = root.querySelector('#sres');
    if (!needle) {
      out.innerHTML = emptyState({
        iconName: 'search',
        title: 'ابحث في المشاريع والقياسات والملاحظات والمستخلصات',
        text: 'الهمزات والتاء المربوطة والألف المقصورة تُعامَل بشكل متساوٍ في البحث.',
      });
      return;
    }
    const hits = [];
    data.forEach(([k, rows], i) => {
      if (kindIdx !== '' && Number(kindIdx) !== i) return;
      for (const r of rows) if (norm(k.text(r)).includes(needle)) hits.push({ k, r });
    });
    hits.sort((a, b) => (b.r.updatedAt || '').localeCompare(a.r.updatedAt || ''));
    const shown = hits.slice(0, 100);
    out.innerHTML = shown.length
      ? `<p class="muted small">${hits.length} نتيجة${hits.length > 100 ? ' (أول 100 تظهر)' : ''}</p>
         <div class="cards">${shown.map(({ k, r }) => `<a class="card link-card" href="${ROUTE_BY_STORE[k.store] || '#/home'}">
           <span class="chip">${esc(k.label)}</span>
           <strong>${esc(titleOf(r))}</strong>
           <span class="small muted">${esc(projName[r.projectId] || '')}</span>
         </a>`).join('')}</div>`
      : emptyState({ iconName: 'search', title: 'لا توجد نتائج', text: `لا شيء يطابق "${raw}".` });
  };

  root.querySelector('#sq').oninput = debounce(paint, 120);
  root.querySelector('#sk').onchange = paint;
  paint();
}
