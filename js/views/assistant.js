// Wall assistant: reads a plain Arabic or English description of walls and openings, computes net wall areas,
// and asks for any missing dimension instead of guessing. Analysis only; nothing is saved to the measurement book.
import { parseWallText, wallsFromParsed } from '../core/assistant.js';
import { esc, toast, fmtNum } from '../core/ui.js';

const EXAMPLE = 'جدار طوله 8 متر وارتفاعه 3 متر فيه باب 1x2';

export async function renderAssistant(root) {
  root.innerHTML = `
    <section class="card">
      <h2>مساعد الجدران</h2>
      <p class="muted small">صِف الجدران والفتحات بجملة أو أكثر، مثلاً: <b>${esc(EXAMPLE)}</b>.
        لن أفترض أي بُعد ناقص؛ سأسألك عنه.</p>
      <div class="field full">
        <label class="lbl" for="as-text">الوصف</label>
        <textarea id="as-text" rows="5" placeholder="${esc(EXAMPLE)}"></textarea>
      </div>
      <div class="actions"><button class="btn primary" type="button" data-analyze>تحليل</button></div>
    </section>
    <section id="as-out"></section>`;

  const out = root.querySelector('#as-out');
  const analyze = () => {
    const text = root.querySelector('#as-text').value;
    if (!text.trim()) {
      out.innerHTML = '';
      toast('اكتب وصفاً أولاً', 'error');
      return;
    }
    const parsed = parseWallText(text);
    const res = wallsFromParsed(parsed);
    const unparsed = parsed.unparsed || [];
    const unparsedHtml = unparsed.length
      ? `<p class="warn">لم أفهم هذه الأجزاء: ${unparsed.map((u) => `«${esc(u)}»`).join('، ')}</p>` : '';

    if (!res.ok) {
      out.innerHTML = `<section class="card">
          <h2>أحتاج معلومات إضافية</h2>
          <ul class="plain">${res.questions.map((q) => `<li>${esc(q)}</li>`).join('')}</ul>
          ${unparsedHtml}
          <p class="small muted">أضف الأبعاد الناقصة إلى الوصف ثم اضغط تحليل.</p>
        </section>`;
      return;
    }

    out.innerHTML = `<section class="card">
        <h2>النتيجة</h2>
        <div class="table-wrap">
          <table class="data">
            <thead><tr><th>الجدار</th><th>الطول (م)</th><th>الارتفاع (م)</th><th>عدد</th>
              <th>الإجمالي م²</th><th>الفتحات م²</th><th>الصافي م²</th></tr></thead>
            <tbody>${res.results.map((r) => `<tr>
                <td>${r.wall}</td>
                <td class="num">${fmtNum(r.L, 2)}</td>
                <td class="num">${fmtNum(r.H, 2)}</td>
                <td class="num">${r.copies}</td>
                <td class="num">${fmtNum(r.gross, 3)}</td>
                <td class="num">${fmtNum(r.deductions, 3)}</td>
                <td class="num"><b>${fmtNum(r.net, 3)}</b></td>
              </tr>`).join('')}</tbody>
            <tfoot><tr class="total-row"><th colspan="6">الإجمالي الصافي</th>
              <td class="num">${fmtNum(res.totalNet, 3)} م²</td></tr></tfoot>
          </table>
        </div>
        ${unparsedHtml}
        <details><summary>خطوات الحساب</summary>
          ${res.results.map((r) => `<div class="steps-block">
            <strong>الجدار ${r.wall}</strong>
            ${(r.steps || []).map((s) => `<div>${esc(s)}</div>`).join('')}
            ${(r.warnings || []).map((w) => `<div class="warn">${esc(w)}</div>`).join('')}
          </div>`).join('')}
        </details>
        <p class="small muted">تقدير أولي للمساحات فقط، وليس تصميماً معتمداً.</p>
      </section>`;
  };

  root.querySelector('[data-analyze]').onclick = analyze;
}
