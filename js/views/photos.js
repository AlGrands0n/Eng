// Site photos: camera capture, downscaled JPEG storage, captions, links to observations, before/after comparison.
// Photos are stored as data URLs so they survive the JSON backup.
import { S, list, save, softDelete, getOne } from '../core/db.js';
import { esc, icon, field, readFields, openModal, confirmBox, toast, fmtDateTime, emptyState, chip, projectSelect } from '../core/ui.js';
import { getSettings, setSettings } from '../core/settings.js';
import { projectsAll } from '../core/domain.js';

const TAGS = [['', 'بدون وسم'], ['before', 'قبل'], ['during', 'أثناء'], ['after', 'بعد']];
const TAG_LABEL = Object.fromEntries(TAGS);
const MAX_SIDE = 1280;
const JPEG_QUALITY = 0.8;
const MAX_FILES = 20;

// Scales the image so its longest side is at most MAX_SIDE, then re-encodes as JPEG.
export function downscaleImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
        const width = Math.round(img.naturalWidth * scale);
        const height = Math.round(img.naturalHeight * scale);
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        canvas.getContext('2d').drawImage(img, 0, 0, width, height);
        resolve({ dataUrl: canvas.toDataURL('image/jpeg', JPEG_QUALITY), width, height });
      } catch (err) {
        reject(err);
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('تعذر قراءة الصورة'));
    };
    img.src = url;
  });
}

const approxMB = (photos) => (photos.reduce((s, p) => s + (p.dataUrl?.length || 0), 0) * 0.75 / 1048576).toFixed(1);

export async function openPhotoUpload(projectId, { onSaved } = {}) {
  const observations = (await list(S.observations)).filter((o) => o.projectId === projectId);
  const picked = [];
  const body = document.createElement('div');
  body.innerHTML = `<div class="form-grid">
    <div class="field full">
      <label class="lbl" for="f_files">الصور (الكاميرا أو المعرض)</label>
      <input type="file" id="f_files" accept="image/*" capture="environment" multiple>
      <small class="hint">تُصغَّر الصور تلقائياً قبل الحفظ لتوفير المساحة.</small>
    </div>
    <div class="field full"><div class="thumbs" id="pv"></div></div>
    <div class="field">
      <label class="lbl" for="f_tag">الوسم</label>
      <select id="f_tag" data-key="tag">${TAGS.map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}</select>
    </div>
    ${field({ key: 'location', label: 'الموقع', optional: true })}
    ${field({ key: 'caption', label: 'الوصف', type: 'textarea', rows: 2, full: true, optional: true })}
    <div class="field full">
      <label class="lbl" for="f_observationId">ربط بملاحظة (اختياري)</label>
      <select id="f_observationId" data-key="observationId"><option value="">— بدون —</option>
        ${observations.map((o) => `<option value="${esc(o.id)}">${esc((o.description || '').slice(0, 60))}</option>`).join('')}</select>
    </div>
  </div>`;
  const input = body.querySelector('#f_files');
  const pv = body.querySelector('#pv');
  input.onchange = async () => {
    if (input.files.length > MAX_FILES) toast(`أول ${MAX_FILES} صورة فقط`, 'error');
    const files = [...input.files].slice(0, MAX_FILES);
    picked.length = 0;
    pv.innerHTML = '<span class="muted small">جارٍ تجهيز الصور…</span>';
    for (const f of files) {
      try {
        picked.push({ ...(await downscaleImage(f)), name: f.name });
      } catch {
        toast(`تعذر معالجة ${f.name}`, 'error');
      }
    }
    pv.innerHTML = picked.map((p) => `<img class="thumb" src="${esc(p.dataUrl)}" alt="">`).join('');
  };

  openModal({
    title: 'إضافة صور الموقع',
    big: true,
    body,
    actions: [
      { label: 'إلغاء' },
      {
        label: 'حفظ',
        primary: true,
        onClick: async () => {
          if (!picked.length) { toast('اختر صورة واحدة على الأقل', 'error'); return false; }
          const f = readFields(body);
          const takenAt = new Date().toISOString();
          for (const p of picked) {
            await save(S.photos, {
              projectId,
              dataUrl: p.dataUrl,
              width: p.width,
              height: p.height,
              fileName: p.name,
              takenAt,
              tag: f.tag || '',
              location: (f.location || '').trim(),
              caption: (f.caption || '').trim(),
              observationId: f.observationId || '',
            });
          }
          toast(`تم حفظ ${picked.length} صورة`);
          onSaved?.();
        },
      },
    ],
  });
}

async function openPhotoEditor(id, onChanged) {
  const p = await getOne(S.photos, id);
  if (!p) return toast('الصورة غير موجودة', 'error');
  const observations = (await list(S.observations)).filter((o) => o.projectId === p.projectId);
  const body = document.createElement('div');
  body.innerHTML = `<div class="photo-view"><img src="${esc(p.dataUrl)}" alt="${esc(p.caption || 'صورة موقع')}"></div>
    <div class="form-grid">
      <div class="field">
        <label class="lbl" for="f_tag">الوسم</label>
        <select id="f_tag" data-key="tag">${TAGS.map(([k, l]) => `<option value="${k}" ${k === (p.tag || '') ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
      </div>
      ${field({ key: 'location', label: 'الموقع', value: p.location || '', optional: true })}
      ${field({ key: 'caption', label: 'الوصف', type: 'textarea', rows: 2, value: p.caption || '', full: true, optional: true })}
      <div class="field full">
        <label class="lbl" for="f_observationId">ملاحظة مرتبطة</label>
        <select id="f_observationId" data-key="observationId"><option value="">— بدون —</option>
          ${observations.map((o) => `<option value="${esc(o.id)}" ${o.id === p.observationId ? 'selected' : ''}>${esc((o.description || '').slice(0, 60))}</option>`).join('')}</select>
      </div>
      <p class="full small muted">التقاط: ${fmtDateTime(p.takenAt)}</p>
    </div>`;
  openModal({
    title: 'تفاصيل الصورة',
    big: true,
    body,
    actions: [
      {
        label: 'حذف',
        danger: true,
        onClick: async () => {
          if (!(await confirmBox('حذف هذه الصورة؟ يمكن استعادتها من الإعدادات.', { danger: true, okLabel: 'حذف' }))) return false;
          await softDelete(S.photos, id);
          toast('نُقلت الصورة إلى المحذوفات');
          onChanged?.();
        },
      },
      { label: 'إلغاء' },
      {
        label: 'حفظ',
        primary: true,
        onClick: async () => {
          const f = readFields(body);
          await save(S.photos, {
            ...p,
            tag: f.tag || '',
            location: (f.location || '').trim(),
            caption: (f.caption || '').trim(),
            observationId: f.observationId || '',
          });
          onChanged?.();
        },
      },
    ],
  });
}

// Newest-first input. Pairs the latest "before" and "after" photo for each location.
function compareHtml(all) {
  const groups = new Map();
  for (const p of all) {
    if (!p.location || (p.tag !== 'before' && p.tag !== 'after')) continue;
    const g = groups.get(p.location) || { before: null, after: null };
    if (!g[p.tag]) g[p.tag] = p;
    groups.set(p.location, g);
  }
  const pairs = [...groups.entries()].filter(([, g]) => g.before && g.after);
  if (!pairs.length) {
    return emptyState({
      iconName: 'camera',
      title: 'لا توجد مقارنات بعد',
      text: 'أضف وسم "قبل" و"بعد" لصور بالموقع نفسه، لتظهر هنا كمقارنة جنباً إلى جنب.',
    });
  }
  return pairs.map(([loc, g]) => `<article class="card">
      <strong>${esc(loc)}</strong>
      <div class="pair">${[g.before, g.after].map((p) => `<figure>
        <img src="${esc(p.dataUrl)}" alt="">
        <figcaption>${esc(TAG_LABEL[p.tag])} · ${fmtDateTime(p.takenAt)}</figcaption></figure>`).join('')}</div>
    </article>`).join('');
}

export async function renderPhotos(root, { projectId: fixedProject = null, embedded = false } = {}) {
  const projects = await projectsAll({ includeArchived: true });
  let pid = fixedProject || getSettings().activeProjectId || projects[0]?.id || '';
  let tagF = '';
  let compare = false;

  root.innerHTML = `
    <section class="toolbar">
      ${embedded ? '' : projectSelect(projects, pid, { id: 'ph-proj' })}
      <select id="ph-tag" aria-label="تصفية حسب الوسم">${TAGS.map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}</select>
      <button class="btn ghost" data-compare></button>
      <button class="btn primary" data-add>${icon('camera')} إضافة صور</button>
    </section>
    <div id="ph-body"></div>`;

  const paint = async () => {
    const all = (await list(S.photos))
      .filter((p) => !pid || p.projectId === pid)
      .sort((a, b) => (b.takenAt || '').localeCompare(a.takenAt || ''));
    const rows = all.filter((p) => !tagF || p.tag === tagF);
    root.querySelector('[data-compare]').textContent = compare ? 'عرض الكل' : 'مقارنة قبل/بعد';
    const bodyEl = root.querySelector('#ph-body');
    if (compare) {
      bodyEl.innerHTML = compareHtml(all);
      return;
    }
    bodyEl.innerHTML = rows.length
      ? `<p class="muted small">${rows.length} صورة · حجم تقريبي ${approxMB(all)} م.ب</p>
         <div class="photo-grid">${rows.map((p) => `
           <figure class="photo" data-id="${esc(p.id)}">
             <img src="${esc(p.dataUrl)}" alt="${esc(p.caption || 'صورة موقع')}" loading="lazy">
             <figcaption>
               ${p.tag ? chip(TAG_LABEL[p.tag]) : ''}
               <span>${esc(p.caption || '')}</span>
               <span class="small muted">${esc(p.location || 'بدون موقع')} · ${fmtDateTime(p.takenAt)}</span>
             </figcaption>
           </figure>`).join('')}</div>`
      : emptyState({ iconName: 'camera', title: 'لا توجد صور', text: 'التقط صور الموقع مباشرة من الكاميرا.' });
  };

  root.querySelector('#ph-proj')?.addEventListener('change', (e) => {
    pid = e.target.value;
    setSettings({ activeProjectId: pid });
    paint();
  });
  root.querySelector('#ph-tag').onchange = (e) => { tagF = e.target.value; paint(); };
  root.onclick = (e) => {
    if (e.target.closest('[data-compare]')) { compare = !compare; return paint(); }
    if (e.target.closest('[data-add]')) {
      if (!pid) return toast('اختر مشروعاً أولاً', 'error');
      return openPhotoUpload(pid, { onSaved: paint });
    }
    const fig = e.target.closest('figure[data-id]');
    if (fig) return openPhotoEditor(fig.dataset.id, paint);
  };
  await paint();
}
