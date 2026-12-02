// Registry of field calculators. Pure: the UI builds each form from `fields` and calls `run`.
// `run` receives numbers (or null when blank) and returns { results, steps, warnings }.
// Anything missing throws CalcError, so the UI can ask for it instead of guessing.

import {
  isNum, fmt, planeArea, concreteVolume, mixQuantities, formworkArea, steelSchedule, rebarKgPerM,
  REBAR_DIAMETERS, masonryWall, plasterVolume, tileCount, paintLiters, excavation, stairGeometry,
  slopeOf, percentCalc, convertUnits, priceCompare, quantityDiff, packaging,
} from './calc.js';

const res = (label, value, unit, digits = 3) => ({ label, value, unit, digits });
const out = (results, steps = [], warnings = []) => ({
  results: results.filter((r) => isNum(r.value)),
  steps,
  warnings,
});
const num = (key, label, o = {}) => ({ key, label, type: 'num', ...o });
const sel = (key, label, options, o = {}) => ({ key, label, type: 'select', options, ...o });

const MIX = [
  num('cementKgPerM3', 'الأسمنت (كغ لكل م³ من الخلطة)', { mix: true, hint: 'من تصميم الخلطة. اتركه فارغاً إن لم يكن معروفاً' }),
  num('sandM3PerM3', 'الرمل (م³ لكل م³)', { mix: true }),
  num('gravelM3PerM3', 'الحصى (م³ لكل م³)', { mix: true }),
  num('bagKg', 'وزن كيس الأسمنت (كغ)', { mix: true, default: 50 }),
];
const mixOf = (v) => ({
  cementKgPerM3: v.cementKgPerM3, sandM3PerM3: v.sandM3PerM3, gravelM3PerM3: v.gravelM3PerM3, bagKg: v.bagKg,
});

export const UNIT_OPTIONS = [
  ['mm', 'mm'], ['cm', 'cm'], ['m', 'م'], ['km', 'km'], ['in', 'in'], ['ft', 'ft'], ['yd', 'yd'],
  ['cm2', 'سم²'], ['m2', 'م²'], ['ft2', 'ft²'], ['ha', 'هكتار'],
  ['l', 'لتر'], ['m3', 'م³'], ['ft3', 'ft³'], ['gal', 'غالون (US)'],
  ['g', 'غرام'], ['kg', 'كغ'], ['ton', 'طن'], ['lb', 'lb'],
];

export const CALCULATOR_GROUPS = {
  general: 'عام',
  concrete: 'الخرسانة',
  steel: 'حديد التسليح',
  formwork: 'الشدات',
  masonry: 'البناء',
  finishing: 'البياض والتشطيب',
  earthworks: 'الأعمال الترابية والطرق',
  tools: 'أدوات مساعدة',
};

export const CALCULATORS = [
  {
    id: 'area', group: 'general', title: 'المساحة والحجم', desc: 'مستطيل، مربع، مثلث، دائرة، شبه منحرف',
    fields: [
      sel('shape', 'الشكل', [
        ['rect', 'مستطيل (L × W)'], ['square', 'مربع (L)'], ['triangle', 'مثلث (قاعدة L × ارتفاع W)'],
        ['circle', 'دائرة (D أو R)'], ['trapezoid', 'شبه منحرف (A، B، ارتفاع W)'],
      ], { default: 'rect' }),
      num('L', 'L: الطول / الضلع / القاعدة (م)'),
      num('W', 'W: العرض / الارتفاع (م)'),
      num('D', 'D: القطر (م)'),
      num('R', 'R: نصف القطر (م)'),
      num('A', 'A: القاعدة العليا (م)'),
      num('B', 'B: القاعدة السفلى (م)'),
      num('H', 'H: السماكة / العمق (م) — اختياري لحساب الحجم', { optional: true }),
    ],
    run(v) {
      const a = planeArea(v.shape, v);
      const results = [res('المساحة', a.value, 'م²')];
      const steps = [...a.steps];
      if (isNum(v.H)) {
        const vol = a.value * v.H;
        results.push(res('الحجم', vol, 'م³'));
        steps.push(`الحجم = المساحة × H = ${fmt(a.value)} × ${fmt(v.H)} = ${fmt(vol)} م³`);
      }
      return out(results, steps);
    },
  },
  {
    id: 'concrete', group: 'concrete', title: 'حجم الخرسانة وموادها', desc: 'متوازي مستطيلات أو أسطوانة مع الهدر',
    fields: [
      sel('shape', 'الشكل', [['prism', 'متوازي مستطيلات (L × W × H)'], ['cylinder', 'أسطوانة (D أو R × H)']], { default: 'prism' }),
      num('L', 'الطول L (م)'), num('W', 'العرض W (م)'), num('D', 'القطر D (م)'), num('R', 'نصف القطر R (م)'),
      num('H', 'الارتفاع / السماكة H (م)'),
      num('count', 'عدد العناصر', { default: 1 }),
      num('wastePct', 'نسبة الهدر %', { default: 3 }),
      ...MIX,
    ],
    run(v) {
      const c = concreteVolume({
        shape: v.shape, L: v.L, W: v.W, H: v.H, D: v.D, R: v.R, count: v.count, wastePct: v.wastePct ?? 0,
      });
      const mq = mixQuantities(c.order, mixOf(v));
      const results = [
        res('الحجم الصافي', c.net, 'م³'),
        res('حجم الطلب (مع الهدر)', c.order, 'م³'),
        res('الأسمنت', mq.cementKg, 'كغ', 1),
        res('عدد أكياس الأسمنت', mq.cementBags, 'كيس', 0),
        res('الرمل', mq.sandM3, 'م³'),
        res('الحصى', mq.gravelM3, 'م³'),
      ];
      const warnings = isNum(mq.cementKg) || isNum(mq.sandM3) || isNum(mq.gravelM3)
        ? [] : ['أدخل نسب الخلطة من تصميمك لحساب الأسمنت والرمل والحصى'];
      return out(results, c.steps, warnings);
    },
  },
  {
    id: 'steel', group: 'steel', title: 'وزن حديد التسليح (قضيب واحد)', desc: 'd²/162 كغ/م، مع الهدر. لجدول القضبان استخدم صفحة الحديد',
    fields: [
      sel('d', 'القطر (مم)', REBAR_DIAMETERS.map((d) => [String(d), `Ø${d}`]), { default: '12' }),
      num('len', 'الطول لكل قضيب (م)'),
      num('count', 'عدد القضبان'),
      num('wastePct', 'هدر القص %', { default: 5 }),
    ],
    run(v) {
      const s = steelSchedule([{ d: v.d, len: v.len, count: v.count }], v.wastePct ?? 0);
      const row = s.rows[0];
      return out([
        res('الكتلة لكل متر', rebarKgPerM(row.d), 'كغ/م', 3),
        res('الطول الكلي (مع الهدر)', row.withWaste, 'م', 2),
        res('الوزن الكلي', row.kg, 'كغ', 2),
        res('الوزن بالطن', row.kg / 1000, 'طن', 4),
      ], s.steps);
    },
  },
  {
    id: 'formwork', group: 'formwork', title: 'مساحة الشدات', desc: 'أعمدة، كمرات، بلاطات، جدران، قواعد',
    fields: [
      sel('element', 'العنصر', [['column', 'عمود'], ['beam', 'كمرة'], ['slab', 'بلاطة'], ['wall', 'جدار'], ['footing', 'قاعدة (أضلاع فقط)']]),
      num('b', 'العرض b (م) — عمود / كمرة'),
      num('h', 'العمق h (م) — عمود / كمرة'),
      num('L', 'الطول L (م)'),
      num('W', 'العرض W (م) — بلاطة / قاعدة'),
      num('H', 'الارتفاع / العمق H (م)'),
      num('count', 'عدد العناصر', { default: 1 }),
    ],
    run(v) {
      const f = formworkArea(v.element, { b: v.b, h: v.h, L: v.L, W: v.W, H: v.H }, v.count);
      return out([res('مساحة الشدات الكلية', f.area, 'م²'), res('لكل عنصر', f.perElement, 'م²')], f.steps);
    },
  },
  {
    id: 'masonry', group: 'masonry', title: 'البلوك والمونة', desc: 'عدد القوالب بعد خصم الفتحات',
    fields: [
      num('L', 'طول الجدار L (م)'), num('H', 'ارتفاع الجدار H (م)'),
      num('blockL', 'طول القالب (سم)'), num('blockH', 'ارتفاع القالب (سم)'),
      num('jointCm', 'سماكة المونة (سم)', { default: 1 }),
      num('wastePct', 'الهدر %', { default: 3 }),
      num('o1W', 'فتحة 1 — عرض (م)', { optional: true }),
      num('o1H', 'فتحة 1 — ارتفاع (م)', { optional: true }),
      num('o1n', 'فتحة 1 — عدد', { default: 1, optional: true }),
      num('o2W', 'فتحة 2 — عرض (م)', { optional: true }),
      num('o2H', 'فتحة 2 — ارتفاع (م)', { optional: true }),
      num('o2n', 'فتحة 2 — عدد', { default: 1, optional: true }),
      num('mortarM3PerM2', 'معامل المونة (م³ لكل م²)', { optional: true, hint: 'من خبرتك أو مواصفات المشروع. فارغ = لا يُحسب' }),
      ...MIX,
    ],
    run(v) {
      const openings = [[v.o1W, v.o1H, v.o1n], [v.o2W, v.o2H, v.o2n]]
        .filter(([w, h]) => isNum(w) || isNum(h))
        .map(([W, H, count]) => ({ W, H, count }));
      const m = masonryWall({
        L: v.L, H: v.H, openings, blockL: v.blockL, blockH: v.blockH, jointCm: v.jointCm,
        wastePct: v.wastePct ?? 0, mortarM3PerM2: v.mortarM3PerM2 ?? null, mix: mixOf(v),
      });
      return out([
        res('المساحة الصافية', m.net, 'م²', 3),
        res('عدد القوالب', m.blocks, 'قطعة', 0),
        res('حجم المونة', m.mortarM3, 'م³'),
        res('الأسمنت للمونة', m.mix.cementKg, 'كغ', 1),
        res('الرمل للمونة', m.mix.sandM3, 'م³'),
      ], m.steps);
    },
  },
  {
    id: 'plaster', group: 'finishing', title: 'البياض', desc: 'حجم المونة حسب السماكة',
    fields: [
      num('area', 'المساحة (م²)'),
      num('thicknessMm', 'السماكة (مم)', { default: 15 }),
      num('wastePct', 'الهدر %', { default: 5 }),
      ...MIX,
    ],
    run(v) {
      const p = plasterVolume({ area: v.area, thicknessMm: v.thicknessMm, wastePct: v.wastePct ?? 0, mix: mixOf(v) });
      return out([
        res('حجم البياض', p.volume, 'م³'),
        res('حجم الطلب', p.order, 'م³'),
        res('الأسمنت', p.mix.cementKg, 'كغ', 1),
        res('الرمل', p.mix.sandM3, 'م³'),
      ], p.steps);
    },
  },
  {
    id: 'tiles', group: 'finishing', title: 'البلاط والسيراميك', desc: 'عدد القطع والكراتين مع الهدر',
    fields: [
      num('area', 'المساحة (م²)'),
      num('tileL', 'طول البلاطة (سم)'),
      num('tileW', 'عرض البلاطة (سم)'),
      num('wastePct', 'الهدر %', { default: 7 }),
      num('perBox', 'عدد القطع في الكرتون', { optional: true }),
    ],
    run(v) {
      const t = tileCount({ area: v.area, tileLcm: v.tileL, tileWcm: v.tileW, wastePct: v.wastePct ?? 0, perBox: v.perBox });
      return out([
        res('عدد القطع', t.pieces, 'قطعة', 0),
        res('عدد الكراتين', t.boxes, 'كرتون', 0),
      ], t.steps);
    },
  },
  {
    id: 'paint', group: 'finishing', title: 'الدهانات', desc: 'لترات الدهان والعلب حسب التغطية',
    fields: [
      num('area', 'المساحة (م²)'),
      num('coats', 'عدد الطبقات', { default: 2 }),
      num('coverage', 'التغطية (م² لكل لتر)', { hint: 'من بطاقة المنتج' }),
      num('wastePct', 'الهدر %', { default: 5 }),
      num('canL', 'حجم العلبة (لتر)', { optional: true }),
    ],
    run(v) {
      const p = paintLiters({ area: v.area, coats: v.coats, coverage: v.coverage, wastePct: v.wastePct ?? 0, canL: v.canL });
      return out([
        res('الكمية المطلوبة', p.liters, 'لتر', 2),
        res('عدد العلب', p.cans, 'علبة', 0),
      ], p.steps);
    },
  },
  {
    id: 'excavation', group: 'earthworks', title: 'الحفر والردم', desc: 'حجم الحفر بالمعادلة الدقيقة مع ميل الجوانب',
    fields: [
      num('L', 'طول الحفرة L (م)'),
      num('W', 'عرض الحفرة W (م)'),
      num('D', 'العمق D (م)'),
      num('extra', 'عرض عمل إضافي لكل جانب (م)', { default: 0 }),
      num('slope', 'ميل الجوانب (أفقي لكل 1 رأسي)', { default: 0, hint: '0 = جوانب عمودية' }),
      num('fillM3', 'حجم العناصر داخل الحفر (م³)', { default: 0 }),
      num('swell', 'معامل الانتفاش', { optional: true, hint: 'من جدول نوع التربة' }),
    ],
    run(v) {
      const e = excavation({
        L: v.L, W: v.W, D: v.D, extra: v.extra, slope: v.slope, fillM3: v.fillM3, swell: v.swell,
      });
      return out([
        res('حجم الحفر (في الموقع)', e.excavation, 'م³'),
        res('الردم المطلوب (مدكوك)', e.backfill, 'م³'),
        res('الحجم المفكوك للنقل', e.loose, 'م³'),
      ], e.steps);
    },
  },
  {
    id: 'stairs', group: 'earthworks', title: 'الدرج', desc: 'عدد القوائم والنظر والتحقق من الراحة',
    fields: [
      num('rise', 'الارتفاع الكلي بين المنسوبين (م)'),
      num('riser', 'ارتفاع القائمة المستهدف (م)', { hint: 'قيمة تصميم تُدخلها أنت' }),
      num('tread', 'النظر (م)'),
      num('width', 'عرض الدرج (م)', { optional: true }),
    ],
    run(v) {
      const s = stairGeometry({ totalRise: v.rise, riserTarget: v.riser, tread: v.tread, width: v.width });
      return out([
        res('عدد القوائم', s.riserCount, 'قائمة', 0),
        res('ارتفاع القائمة الفعلي', s.riser, 'م', 4),
        res('المسافة الأفقية', s.run, 'م'),
        res('زاوية الدرج', s.angle, '°', 2),
        res('مساحة الدرج على المسقط', s.planArea, 'م²'),
      ], s.steps, s.warnings);
    },
  },
  {
    id: 'slope', group: 'earthworks', title: 'الميل', desc: 'نسبة مئوية وزاوية ونسبة 1:x',
    fields: [num('rise', 'الارتفاع الرأسي (م)'), num('run', 'المسافة الأفقية (م)')],
    run(v) {
      const s = slopeOf({ rise: v.rise, run: v.run });
      return out([res('الميل', s.pct, '%', 2), res('الزاوية', s.deg, '°', 2), res('النسبة 1 : x', s.ratio, '', 2)], s.steps);
    },
  },
  {
    id: 'percent', group: 'tools', title: 'النسب المئوية', desc: 'قيمة من نسبة، أو نسبة جزء من كل',
    fields: [
      num('value', 'القيمة', { optional: true }), num('pct', 'النسبة %', { optional: true }),
      num('part', 'الجزء', { optional: true }), num('whole', 'الكل', { optional: true }),
    ],
    run(v) {
      const p = percentCalc(v);
      const results = [];
      if (p.ofValue) results.push(res('القيمة × النسبة', p.ofValue.value, ''));
      if (p.partPct) results.push(res('الجزء من الكل', p.partPct.value, '%', 2));
      return out(results);
    },
  },
  {
    id: 'units', group: 'tools', title: 'تحويل الوحدات', desc: 'طول، مساحة، حجم، وزن',
    fields: [
      num('value', 'القيمة'),
      sel('from', 'من', UNIT_OPTIONS, { default: 'm' }),
      sel('to', 'إلى', UNIT_OPTIONS, { default: 'ft' }),
    ],
    run(v) {
      const c = convertUnits(v.value, v.from, v.to);
      return out([res('النتيجة', c.value, v.to, 6)], c.steps);
    },
  },
  {
    id: 'priceCompare', group: 'tools', title: 'مقارنة الأسعار', desc: 'سعر الوحدة لعرضين ونسبة الفرق',
    fields: [
      num('totalA', 'إجمالي العرض A'), num('qtyA', 'كمية العرض A'),
      num('totalB', 'إجمالي العرض B'), num('qtyB', 'كمية العرض B'),
    ],
    run(v) {
      const p = priceCompare(v);
      const who = p.cheaper === 'equal' ? 'الأسعار متساوية' : `الأرخص: العرض ${p.cheaper}`;
      return out([
        res('سعر الوحدة (A)', p.unitA, '', 2),
        res('سعر الوحدة (B)', p.unitB, '', 2),
        res('فرق السعر', p.diffPct, '%', 2),
      ], [who]);
    },
  },
  {
    id: 'quantityDiff', group: 'tools', title: 'فرق الكميات', desc: 'المخطط مقابل الفعلي',
    fields: [num('planned', 'المخطط'), num('actual', 'الفعلي')],
    run(v) {
      const q = quantityDiff(v);
      return out([res('الفرق (فعلي − مخطط)', q.diff, ''), res('نسبة الفرق', q.pct, '%', 2)]);
    },
  },
  {
    id: 'packaging', group: 'tools', title: 'تقريب العبوات', desc: 'الكمية النظرية + الهدر، ثم عدد العبوات',
    fields: [
      num('theoretical', 'الكمية النظرية'),
      num('wastePct', 'الهدر %', { default: 5 }),
      num('packSize', 'حجم العبوة (وحدة لكل عبوة)'),
    ],
    run(v) {
      const p = packaging({ theoretical: v.theoretical, wastePct: v.wastePct ?? 0, packSize: v.packSize });
      return out([
        res('الكمية مع الهدر', p.required, '', 3),
        res('عدد العبوات', p.packs, 'عبوة', 0),
        res('الكمية المشتراة', p.purchased, '', 3),
        res('الفائض', p.surplus, '', 3),
      ]);
    },
  },
];

export const getCalculator = (id) => CALCULATORS.find((c) => c.id === id) || null;

export function runCalculator(id, values) {
  const calc = getCalculator(id);
  if (!calc) throw new Error('حاسبة غير موجودة');
  return calc.run(values);
}
