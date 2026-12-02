// Preferences and small local state kept in localStorage (fast, synchronous, offline).
// Engineering data never lives here; it lives in IndexedDB (db.js).

const KEY = 'bena.settings.v1';
const TEMPLATE_KEY = 'bena.recentTemplates.v1';
const DRAFT_PREFIX = 'bena.draft.';

const DEFAULTS = {
  lang: 'ar',
  theme: 'light',
  fontScale: 1,
  currency: 'ل.س',
  preparedBy: '',
  companyName: "BENA'AK ENGINEER",
  activeProjectId: '',
  reportSeq: 0,
  favoriteCalcs: [],
  mix: { cementKgPerM3: null, sandM3PerM3: null, gravelM3PerM3: null, bagKg: 50 },
};

export function getSettings() {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) || '{}');
    return { ...DEFAULTS, ...stored, mix: { ...DEFAULTS.mix, ...(stored.mix || {}) } };
  } catch {
    return { ...DEFAULTS, mix: { ...DEFAULTS.mix } };
  }
}

export function setSettings(patch) {
  const next = { ...getSettings(), ...patch };
  localStorage.setItem(KEY, JSON.stringify(next));
  return next;
}

export function applyAppearance(s = getSettings()) {
  const root = document.documentElement;
  root.dataset.theme = s.theme;
  root.style.setProperty('--font-scale', String(s.fontScale));
  root.lang = s.lang;
  root.dir = s.lang === 'ar' ? 'rtl' : 'ltr';
}

export function saveDraft(name, data) {
  try {
    localStorage.setItem(DRAFT_PREFIX + name, JSON.stringify({ at: Date.now(), data }));
  } catch {
    // Storage full or disabled: drafts are a convenience, so failing silently is acceptable.
  }
}

export function loadDraft(name) {
  try {
    const raw = localStorage.getItem(DRAFT_PREFIX + name);
    return raw ? JSON.parse(raw).data : null;
  } catch {
    return null;
  }
}

export function clearDraft(name) {
  localStorage.removeItem(DRAFT_PREFIX + name);
}

// Last templates used in field mode (most recent first, max 8).
export function recentTemplates() {
  try {
    return JSON.parse(localStorage.getItem(TEMPLATE_KEY) || '[]');
  } catch {
    return [];
  }
}

export function pushRecentTemplate(tpl) {
  const key = (t) => [t.category, t.description, t.basis, t.shape].join('|');
  const next = [tpl, ...recentTemplates().filter((t) => key(t) !== key(tpl))].slice(0, 8);
  localStorage.setItem(TEMPLATE_KEY, JSON.stringify(next));
}

export function nextReportNumber(prefix = 'BA') {
  const s = getSettings();
  const seq = (s.reportSeq || 0) + 1;
  setSettings({ reportSeq: seq });
  const d = new Date();
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  return `${prefix}-${stamp}-${String(seq).padStart(3, '0')}`;
}
