// Settings: appearance, company and report defaults, mix defaults (user-entered only), backup and restore, trash, storage check, data wipe.
import {
  exportAll, importAll, validateBackup, integrityReport, storageEstimate, wipeAll,
  listDeleted, restoreRecord, purgeRecord,
} from '../core/db.js';
import { esc, icon, confirmBox, toast, downloadText, emptyState, fmtNum, fmtDateTime, todayISO } from '../core/ui.js';
import { getSettings, setSettings, applyAppearance } from '../core/settings.js';

const FONT_SCALES = [[0.9, 'صغير'], [1, 'عادي'], [1.15, 'كبير'], [1.3, 'كبير جداً']];
const WIPE_PHRASE = 'حذف الكل';
const STORE_LABEL = {
  projects: 'مشروع', measurements: 'قياس', boq: 'بند كميات', materials: 'مادة', estimates: 'تقدير مواد',
  diary: 'سجل يومي', observations: 'ملاحظة موقع', inspections: 'بند فحص', templates: 'قالب فحص',
  photos: 'صورة', costs: 'تكلفة', certificates: 'مستخلص', notes: 'ملاحظة', tasks: 'مهمة', calcs: 'حساب',
};
const recordTitle = (r) => String(r.name || r.title || r.description || r.activities || r.caption
  || r.criterion || r.itemNo || r.number || r.id || '').slice(0, 60) || '—';

async function trashHtml() {
  const rows = await listDeleted();
  if (!rows.length) return emptyState({ iconName: 'archive', title: 'سلة المحذوفات فارغة' });
  return `<div class="cards">${rows.map(({ store, record }) => `
    <article class="card" data-store="${esc(store)}" data-id="${esc(record.id)}">
      <div class="row-between"><strong>${esc(recordTitle(record))}</strong>
        <span class="chip">${esc(STORE_LABEL[store] || store)}</span></div>
      <div class="small muted">حُذف ${fmtDateTime(record.deletedAt)}</div>
      <div class="actions">
        <button class="btn small primary" data-restore>استعادة</button>
        <button class="btn small ghost danger-text" data-purge>حذف نهائي</button>
      </div>
    </article>`).join('')}</div>`;
}

export async function renderSettings(root) {
  const s = getSettings();
  const est = await storageEstimate();
  const issues = await integrityReport();
  const trash = await trashHtml();

  root.innerHTML = `
    <form id="settings-form" class="settings" onsubmit="return false">
      <section class="card">
        <h2>المظهر</h2>
        <div class="form-grid">
          <div class="field"><label class="lbl" for="s_lang">اللغة</label>
            <select id="s_lang" data-key="lang">
              <option value="ar" ${s.lang === 'ar' ? 'selected' : ''}>العربية</option>
              <option value="en" ${s.lang === 'en' ? 'selected' : ''}>English (القوائم والأزرار فقط)</option>
            </select></div>
          <div class="field"><label class="lbl" for="s_theme">المظهر</label>
            <select id="s_theme" data-key="theme">
              <option value="light" ${s.theme === 'light' ? 'selected' : ''}>فاتح</option>
              <option value="dark" ${s.theme === 'dark' ? 'selected' : ''}>داكن</option>
            </select></div>
          <div class="field full"><label class="lbl" for="s_fontScale">حجم الخط</label>
            <select id="s_fontScale" data-key="fontScale">
              ${FONT_SCALES.map(([v, l]) => `<option value="${v}" ${Number(s.fontScale) === v ? 'selected' : ''}>${l}</option>`).join('')}
            </select></div>
        </div>
      </section>

      <section class="card">
        <h2>بيانات التقارير</h2>
        <div class="form-grid">
          <div class="field"><label class="lbl" for="s_companyName">اسم الشركة / المكتب</label>
            <input id="s_companyName" data-key="companyName" value="${esc(s.companyName)}"></div>
          <div class="field"><label class="lbl" for="s_preparedBy">أعدّه (يظهر في التقارير)</label>
            <input id="s_preparedBy" data-key="preparedBy" value="${esc(s.preparedBy || '')}"></div>
          <div class="field"><label class="lbl" for="s_currency">العملة</label>
            <input id="s_currency" data-key="currency" value="${esc(s.currency)}"></div>
        </div>
      </section>

      <section class="card">
        <h2>نسب الخلط الافتراضية</h2>
        <p class="small muted">تُستخدم فقط إذا أدخلتها أنت. لا يفترض التطبيق أي نسبة خلط أو سعر.</p>
        <div class="form-grid">
          <div class="field"><label class="lbl" for="s_cementKgPerM3">إسمنت (كغ لكل م³)</label>
            <input id="s_cementKgPerM3" data-key="cementKgPerM3" data-num="1" inputmode="decimal" value="${esc(s.mix?.cementKgPerM3 ?? '')}"></div>
          <div class="field"><label class="lbl" for="s_sandM3PerM3">رمل (م³ لكل م³)</label>
            <input id="s_sandM3PerM3" data-key="sandM3PerM3" data-num="1" inputmode="decimal" value="${esc(s.mix?.sandM3PerM3 ?? '')}"></div>
          <div class="field"><label class="lbl" for="s_gravelM3PerM3">حصى (م³ لكل م³)</label>
            <input id="s_gravelM3PerM3" data-key="gravelM3PerM3" data-num="1" inputmode="decimal" value="${esc(s.mix?.gravelM3PerM3 ?? '')}"></div>
          <div class="field"><label class="lbl" for="s_bagKg">وزن كيس الإسمنت (كغ)</label>
            <input id="s_bagKg" data-key="bagKg" data-num="1" inputmode="decimal" value="${esc(s.mix?.bagKg ?? 50)}"></div>
        </div>
      </section>

      <div class="actions sticky-save"><button class="btn primary" type="button" data-save>حفظ الإعدادات</button></div>
    </form>

    <section class="card">
      <h2>النسخ الاحتياطي والاستعادة</h2>
      <p class="small muted">النسخة الاحتياطية ملف JSON واحد يحوي كل البيانات والصور.</p>
      <div class="actions">
        <button class="btn primary" type="button" data-export>${icon('download')} تصدير نسخة احتياطية</button>
      </div>
      <div class="form-grid">
        <div class="field full"><label class="lbl" for="imp-file">ملف النسخة (JSON)</label>
          <input type="file" id="imp-file" accept="application/json,.json"></div>
        <div class="field"><label class="lbl" for="imp-mode">طريقة الاستيراد</label>
          <select id="imp-mode">
            <option value="merge">دمج (يحتفظ بالأحدث لكل سجل)</option>
            <option value="replace">استبدال كل البيانات الحالية</option>
          </select></div>
      </div>
      <div class="actions"><button class="btn ghost" type="button" data-import>${icon('upload')} استيراد</button></div>
    </section>

    <section class="card">
      <h2>التخزين وسلامة البيانات</h2>
      <p class="small">${est
    ? `المستخدم: ${fmtNum((est.usage || 0) / 1048576, 1)} م.ب من نحو ${fmtNum((est.quota || 0) / 1073741824, 1)} غ.ب`
    : 'تقدير المساحة غير متاح في هذا المتصفح.'}</p>
      ${issues.length
    ? `<ul class="plain">${issues.map((i) => `<li class="warn">${esc(STORE_LABEL[i.store] || i.store)}: ${i.count} سجل مرتبط بمشروع محذوف</li>`).join('')}</ul>`
    : '<p class="ok-text">لا توجد مشكلات في الروابط بين السجلات.</p>'}
    </section>

    <section class="card">
      <h2>سلة المحذوفات</h2>
      <div id="trash">${trash}</div>
    </section>

    <section class="card danger-zone">
      <h2>حذف كل البيانات</h2>
      <p class="small">يحذف هذا الإجراء كل المشاريع والسجلات والصور نهائياً من هذا الجهاز. صدّر نسخة احتياطية أولاً.</p>
      <div class="form-grid">
        <div class="field full"><label class="lbl" for="wipe-confirm">اكتب "${WIPE_PHRASE}" للتأكيد</label>
          <input id="wipe-confirm" autocomplete="off"></div>
      </div>
      <div class="actions"><button class="btn danger" type="button" data-wipe disabled>حذف كل البيانات</button></div>
    </section>`;

  root.oninput = (e) => {
    if (e.target.id === 'wipe-confirm') {
      root.querySelector('[data-wipe]').disabled = e.target.value.trim() !== WIPE_PHRASE;
    }
  };

  root.onclick = async (e) => {
    if (e.target.closest('[data-save]')) {
      const form = root.querySelector('#settings-form');
      const patch = {};
      const mix = {};
      form.querySelectorAll('[data-key]').forEach((el) => {
        const k = el.dataset.key;
        const raw = el.value;
        if (['cementKgPerM3', 'sandM3PerM3', 'gravelM3PerM3', 'bagKg'].includes(k)) {
          const n = Number(String(raw).replace(',', '.'));
          mix[k] = raw.trim() === '' || !Number.isFinite(n) ? (k === 'bagKg' ? 50 : null) : n;
        } else if (k === 'fontScale') {
          patch[k] = Number(raw) || 1;
        } else {
          patch[k] = raw;
        }
      });
      if (mix.bagKg !== undefined && !(mix.bagKg > 0)) { toast('وزن الكيس يجب أن يكون أكبر من صفر', 'error'); return; }
      setSettings({ ...patch, mix: { ...getSettings().mix, ...mix } });
      applyAppearance(getSettings());
      toast('تم حفظ الإعدادات');
      return;
    }

    if (e.target.closest('[data-export]')) {
      const payload = await exportAll();
      downloadText(`bena-ak-backup-${todayISO()}.json`, JSON.stringify(payload), 'application/json');
      toast('تم تنزيل النسخة الاحتياطية');
      return;
    }

    if (e.target.closest('[data-import]')) {
      const file = root.querySelector('#imp-file').files?.[0];
      if (!file) { toast('اختر ملف النسخة أولاً', 'error'); return; }
      let payload;
      try {
        payload = JSON.parse(await file.text());
      } catch {
        toast('الملف ليس JSON صالحاً', 'error');
        return;
      }
      const problems = validateBackup(payload);
      if (problems.length) { toast(problems.join('؛ '), 'error'); return; }
      const mode = root.querySelector('#imp-mode').value;
      if (mode === 'replace' && !(await confirmBox('سيتم استبدال كل البيانات الحالية بمحتوى الملف. متابعة؟', { danger: true, okLabel: 'استبدال' }))) return;
      try {
        const r = await importAll(payload, { mode });
        toast(`أُضيف ${r.added} · حُدّث ${r.updated} · تُخطّي ${r.skipped}${r.invalid ? ` · غير صالح ${r.invalid}` : ''}`);
        return renderSettings(root);
      } catch (err) {
        toast(err.message || 'تعذّر الاستيراد', 'error');
      }
      return;
    }

    const trashCard = e.target.closest('[data-store][data-id]');
    if (trashCard && (e.target.closest('[data-restore]') || e.target.closest('[data-purge]'))) {
      const { store, id } = trashCard.dataset;
      if (e.target.closest('[data-restore]')) {
        await restoreRecord(store, id);
        toast('تمت الاستعادة');
      } else {
        if (!(await confirmBox('حذف هذا السجل نهائياً؟ لا يمكن التراجع.', { danger: true, okLabel: 'حذف نهائي' }))) return;
        await purgeRecord(store, id);
        toast('حُذف نهائياً');
      }
      return renderSettings(root);
    }

    if (e.target.closest('[data-wipe]')) {
      if (root.querySelector('#wipe-confirm').value.trim() !== WIPE_PHRASE) return;
      if (!(await confirmBox('هل أنت متأكد؟ سيتم حذف كل البيانات من هذا الجهاز.', { danger: true, okLabel: 'حذف كل شيء' }))) return;
      await wipeAll();
      setSettings({ activeProjectId: '', reportSeq: 0 });
      toast('تم حذف كل البيانات');
      location.hash = '#/home';
    }
  };
}
