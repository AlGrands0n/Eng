// App shell: hash router, desktop sidebar and mobile bottom nav, quick-action menu, theme and language toggles.
import { S, getOne } from './core/db.js';
import { getSettings, setSettings, applyAppearance } from './core/settings.js';
import { esc, icon, toast, openModal, $, $$ } from './core/ui.js';
import { renderHome, renderField, renderSearch } from './views/home.js';
import { renderProjectsList, renderProjectDetail, openProjectForm } from './views/projects.js';
import { renderBook, openMeasureForm } from './views/measure.js';
import { renderBoq } from './views/boq.js';
import { renderCalcHub, renderCalculator, renderSteelSchedule } from './views/calculators.js';
import { renderMaterials } from './views/materials.js';
import { renderSite, openDiaryForm, openObservationForm } from './views/site.js';
import { renderPhotos, openPhotoUpload } from './views/photos.js';
import { renderMoney } from './views/money.js';
import { renderNotes, openNoteForm, openTaskForm, startReminderLoop } from './views/notes.js';
import { renderReports } from './views/reports.js';
import { renderSettings } from './views/settings.js';
import { renderAssistant } from './views/assistant.js';

const NAV = [
  { key: 'home', ar: 'الرئيسية', en: 'Home', icon: 'home', href: '#/home' },
  { key: 'projects', ar: 'المشاريع', en: 'Projects', icon: 'folder', href: '#/projects' },
  { key: 'measure', ar: 'دفتر القياس', en: 'Measurement', icon: 'ruler', href: '#/measure' },
  { key: 'boq', ar: 'جدول الكميات', en: 'BOQ', icon: 'list', href: '#/boq' },
  { key: 'calc', ar: 'الحاسبات', en: 'Calculators', icon: 'calc', href: '#/calc' },
  { key: 'assistant', ar: 'مساعد الجدران', en: 'Wall assistant', icon: 'chart', href: '#/assistant' },
  { key: 'materials', ar: 'المواد', en: 'Materials', icon: 'box', href: '#/materials' },
  { key: 'site', ar: 'الموقع والفحوص', en: 'Site', icon: 'shield', href: '#/site' },
  { key: 'photos', ar: 'الصور', en: 'Photos', icon: 'camera', href: '#/photos' },
  { key: 'money', ar: 'التكاليف والمستخلصات', en: 'Money', icon: 'money', href: '#/money' },
  { key: 'notes', ar: 'ملاحظات ومهام', en: 'Notes & tasks', icon: 'note', href: '#/notes' },
  { key: 'reports', ar: 'التقارير', en: 'Reports', icon: 'print', href: '#/reports' },
  { key: 'search', ar: 'بحث', en: 'Search', icon: 'search', href: '#/search' },
  { key: 'field', ar: 'وضع الموقع', en: 'Field mode', icon: 'pin', href: '#/field' },
  { key: 'settings', ar: 'الإعدادات', en: 'Settings', icon: 'cog', href: '#/settings' },
];
const NAV_BY_KEY = Object.fromEntries(NAV.map((n) => [n.key, n]));
const BOTTOM = ['home', 'projects', 'measure', 'site'];

const labelOf = (n) => (getSettings().lang === 'en' ? n.en : n.ar);
const view = () => document.getElementById('view');

// ───────── Navigation ─────────
function buildNav() {
  document.getElementById('side-nav').innerHTML = NAV.map((n) =>
    `<a href="${n.href}" data-nav="${n.key}">${icon(n.icon)}<span>${esc(labelOf(n))}</span></a>`).join('');
  document.getElementById('bottom-nav').innerHTML = [
    ...BOTTOM.map((k) => {
      const n = NAV_BY_KEY[k];
      return `<a href="${n.href}" data-nav="${n.key}">${icon(n.icon)}<span>${esc(labelOf(n))}</span></a>`;
    }),
    `<button type="button" data-more>${icon('more')}<span>${getSettings().lang === 'en' ? 'More' : 'المزيد'}</span></button>`,
  ].join('');
}

function highlightNav(key) {
  $$('[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === key));
  $('[data-more]')?.classList.toggle('active', !BOTTOM.includes(key));
}

function paintTopbar() {
  const s = getSettings();
  document.getElementById('theme-btn').innerHTML = icon(s.theme === 'dark' ? 'sun' : 'moon');
  document.getElementById('lang-btn').textContent = s.lang === 'en' ? 'ع' : 'EN';
}

function openMoreSheet() {
  const body = document.createElement('div');
  body.className = 'more-list';
  body.innerHTML = NAV.map((n) => `<a class="more-item" href="${n.href}" data-close-more>${icon(n.icon)}<span>${esc(labelOf(n))}</span></a>`).join('');
  const ctx = openModal({ title: getSettings().lang === 'en' ? 'More' : 'المزيد', body });
  body.addEventListener('click', (e) => { if (e.target.closest('[data-close-more]')) ctx.close(); });
}

// ───────── Router ─────────
const SITE_TABS = ['diary', 'obs', 'insp', 'templates'];

async function dispatch(key, seg, query, host) {
  switch (key) {
    case 'home': return renderHome(host);
    case 'projects':
      if (seg[1]) return renderProjectDetail(host, seg[1], seg[2] || 'summary');
      return renderProjectsList(host);
    case 'measure': return renderBook(host, {});
    case 'boq': return renderBoq(host, {});
    case 'calc':
      if (seg[1] === 'steel-schedule') return renderSteelSchedule(host);
      if (seg[1]) return renderCalculator(host, seg[1]);
      return renderCalcHub(host);
    case 'assistant': return renderAssistant(host);
    case 'materials': return renderMaterials(host, {});
    case 'site': return renderSite(host, { tab: SITE_TABS.includes(query.get('tab')) ? query.get('tab') : 'diary' });
    case 'photos': return renderPhotos(host, {});
    case 'money': return renderMoney(host, {});
    case 'notes': return renderNotes(host, {});
    case 'reports': return renderReports(host);
    case 'search': return renderSearch(host, { q: query.get('q') || '' });
    case 'settings': return renderSettings(host);
    case 'field': return renderField(host);
    default: return renderHome(host);
  }
}

async function route() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, qs = ''] = raw.split('?');
  const seg = path.split('/').filter(Boolean);
  const key = NAV_BY_KEY[seg[0]] ? seg[0] : (seg[0] || 'home');
  const query = new URLSearchParams(qs);

  // Each navigation renders into a fresh node, so a slow render from the previous page cannot overwrite this one.
  const host = document.createElement('div');
  host.className = 'page';
  view().replaceChildren(host);
  highlightNav(key);
  document.getElementById('top-title').textContent = NAV_BY_KEY[key] ? labelOf(NAV_BY_KEY[key]) : '';
  document.title = `${NAV_BY_KEY[key] ? labelOf(NAV_BY_KEY[key]) : ''} · BENA'AK ENGINEER`;
  document.getElementById('app').classList.remove('nav-open');
  window.scrollTo({ top: 0 });

  try {
    await dispatch(key, seg, query, host);
  } catch (err) {
    console.error(err);
    host.innerHTML = `<div class="card error-card"><h2>تعذّر فتح الصفحة</h2>
      <p>${esc(err.message || 'خطأ غير معروف')}</p>
      <a class="btn primary" href="#/home">الرئيسية</a></div>`;
  }
}

// ───────── Quick actions (floating button) ─────────
async function withProject(fn) {
  const pid = getSettings().activeProjectId;
  const project = pid ? await getOne(S.projects, pid) : null;
  if (!project) {
    toast('اختر مشروعاً أولاً من قسم المشاريع', 'error');
    location.hash = '#/projects';
    return;
  }
  return fn(pid);
}

const QUICK = [
  { key: 'visit', label: 'زيارة موقع', icon: 'calendar', run: () => withProject((pid) => openDiaryForm(null, { projectId: pid, onSaved: route })) },
  { key: 'obs', label: 'ملاحظة / عيب', icon: 'alert', run: () => withProject((pid) => openObservationForm(null, { projectId: pid, onSaved: route })) },
  { key: 'photo', label: 'صورة', icon: 'camera', run: () => withProject((pid) => openPhotoUpload(pid, { onSaved: route })) },
  { key: 'measure', label: 'قياس جديد', icon: 'ruler', run: () => withProject((pid) => openMeasureForm(null, { projectId: pid, onSaved: route })) },
  { key: 'note', label: 'ملاحظة', icon: 'note', run: () => openNoteForm(null, { onSaved: route }) },
  { key: 'task', label: 'مهمة / تذكير', icon: 'bell', run: () => openTaskForm(null, { onSaved: route }) },
  { key: 'project', label: 'مشروع جديد', icon: 'folder', run: () => openProjectForm(null, { onSaved: route }) },
];
const QUICK_BY_KEY = Object.fromEntries(QUICK.map((q) => [q.key, q]));

function setupQuickActions() {
  const fab = document.getElementById('fab');
  const menu = document.getElementById('fab-menu');
  fab.onclick = (e) => {
    e.stopPropagation();
    menu.hidden = !menu.hidden;
    if (!menu.hidden) {
      menu.innerHTML = QUICK.map((q) => `<button type="button" class="qa" data-qa="${q.key}">${icon(q.icon)}<span>${esc(q.label)}</span></button>`).join('');
    }
  };
  menu.onclick = (e) => {
    const b = e.target.closest('[data-qa]');
    if (!b) return;
    menu.hidden = true;
    QUICK_BY_KEY[b.dataset.qa].run();
  };
  document.addEventListener('click', (e) => {
    if (!menu.hidden && !e.target.closest('#fab, #fab-menu')) menu.hidden = true;
  });
}

// ───────── Shell controls ─────────
function setupShell() {
  document.getElementById('menu-btn').innerHTML = icon('list');
  document.getElementById('collapse').innerHTML = icon('layers');
  document.getElementById('theme-btn').onclick = () => {
    setSettings({ theme: getSettings().theme === 'dark' ? 'light' : 'dark' });
    applyAppearance(getSettings());
    paintTopbar();
  };
  document.getElementById('lang-btn').onclick = () => {
    setSettings({ lang: getSettings().lang === 'en' ? 'ar' : 'en' });
    applyAppearance(getSettings());
    buildNav();
    paintTopbar();
    route();
  };
  document.getElementById('menu-btn').onclick = () => document.getElementById('app').classList.toggle('nav-open');
  document.getElementById('collapse').onclick = () => {
    const app = document.getElementById('app');
    app.classList.toggle('collapsed');
    localStorage.setItem('bena.sidebar', app.classList.contains('collapsed') ? '1' : '0');
  };
  document.getElementById('app').classList.toggle('collapsed', localStorage.getItem('bena.sidebar') === '1');
  document.getElementById('bottom-nav').addEventListener('click', (e) => {
    if (e.target.closest('[data-more]')) openMoreSheet();
  });
  window.addEventListener('unhandledrejection', (e) => {
    console.error(e.reason);
    toast(e.reason?.message || 'حدث خطأ غير متوقع', 'error');
  });
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('service-worker.js').catch(() => {});
  }
}

// ───────── Start ─────────
applyAppearance(getSettings());
buildNav();
paintTopbar();
setupShell();
setupQuickActions();
window.addEventListener('hashchange', route);
route();
startReminderLoop();
registerServiceWorker();
