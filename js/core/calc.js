// Pure engineering calculations: no DOM, no storage.
// Every function returns its numbers AND the steps used, so each quantity can be audited.
// Missing inputs throw CalcError with the list of missing keys. Values are never guessed.
// Design quantities are not certified engineering designs; structural checks stay with the engineer.

export class CalcError extends Error {
  constructor(message, missing = []) {
    super(message);
    this.name = 'CalcError';
    this.missing = missing;
  }
}

export const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
// Blank input must stay missing: Number(null) is 0, which would pass as a real value.
const toNum = (x) => (x === null || x === undefined || x === '' ? NaN : Number(x));
export const fmt = (v, d = 3) => (isNum(v) ? v.toFixed(d) : '—');
export const ceilSafe = (x) => Math.ceil(x - 1e-9);

export function requireNums(obj, keys, context = '') {
  const missing = keys.filter((k) => !isNum(obj?.[k]));
  if (missing.length) {
    throw new CalcError(`بيانات ناقصة${context ? ` (${context})` : ''}: ${missing.join('، ')}`, missing);
  }
  const negative = keys.filter((k) => obj[k] < 0);
  if (negative.length) throw new CalcError(`قيم سالبة غير مسموحة: ${negative.join('، ')}`, negative);
}

// ───────────── Plane geometry ─────────────
export const SHAPES = ['rect', 'square', 'triangle', 'circle', 'trapezoid'];
export const SHAPE_LABELS = {
  rect: 'مستطيل',
  square: 'مربع',
  triangle: 'مثلث',
  circle: 'دائرة / أسطوانة',
  trapezoid: 'شبه منحرف',
};

export function planeArea(shape, d = {}) {
  switch (shape) {
    case 'rect': {
      requireNums(d, ['L', 'W']);
      const value = d.L * d.W;
      return { value, steps: [`المساحة = L × W = ${fmt(d.L)} × ${fmt(d.W)} = ${fmt(value)} م²`] };
    }
    case 'square': {
      requireNums(d, ['L']);
      const value = d.L * d.L;
      return { value, steps: [`المساحة = L² = ${fmt(d.L)}² = ${fmt(value)} م²`] };
    }
    case 'triangle': {
      requireNums(d, ['L', 'W']);
      const value = 0.5 * d.L * d.W;
      return { value, steps: [`المساحة = ½ × القاعدة × الارتفاع = ½ × ${fmt(d.L)} × ${fmt(d.W)} = ${fmt(value)} م²`] };
    }
    case 'circle': {
      const rad = isNum(d.R) ? d.R : isNum(d.D) ? d.D / 2 : null;
      if (rad === null) throw new CalcError('أدخل القطر D أو نصف القطر R', ['D', 'R']);
      if (rad < 0) throw new CalcError('القطر أو نصف القطر سالب', ['D']);
      const value = Math.PI * rad * rad;
      return { value, steps: [`المساحة = π × r² = π × ${fmt(rad)}² = ${fmt(value)} م²`] };
    }
    case 'trapezoid': {
      requireNums(d, ['A', 'B', 'W']);
      const value = 0.5 * (d.A + d.B) * d.W;
      return {
        value,
        steps: [`المساحة = ½ × (A + B) × الارتفاع = ½ × (${fmt(d.A)} + ${fmt(d.B)}) × ${fmt(d.W)} = ${fmt(value)} م²`],
      };
    }
    default:
      throw new CalcError('شكل هندسي غير مدعوم', ['shape']);
  }
}

export function timeProgressPct(start, end, asOf) {
  if (!start || !end || !asOf) return null;
  const s = Date.parse(start);
  const e = Date.parse(end);
  const a = Date.parse(asOf);
  if (![s, e, a].every(Number.isFinite) || e <= s) return null;
  return Math.max(0, Math.min(100, ((a - s) / (e - s)) * 100));
}

// ───────────── Measurement rows (measurement book) ─────────────
export const BASIS_UNIT = { count: 'قطعة', length: 'م', area: 'م²', volume: 'م³', weight: 'كغ', slope: '%' };
export const BASIS_LABEL = {
  count: 'عدد عناصر',
  length: 'طول',
  area: 'مساحة',
  volume: 'حجم',
  weight: 'وزن (إدخال يدوي)',
  slope: 'ميل',
};

export function measureRow(input) {
  const { basis = 'length', shape = 'rect', dims = {}, reps = 1, openings = [], wastePct = 0 } = input;
  const unit = BASIS_UNIT[basis];
  if (!unit) throw new CalcError('نوع قياس غير معروف', ['basis']);
  if (!isNum(reps) || reps <= 0) throw new CalcError('عدد التكرارات يجب أن يكون أكبر من صفر', ['reps']);
  const waste = isNum(wastePct) ? wastePct : 0;
  if (waste < 0) throw new CalcError('نسبة الهدر لا تكون سالبة', ['wastePct']);
  const d = dims;
  const steps = [];
  const warnings = [];

  if (basis === 'slope') {
    requireNums(d, ['L', 'H'], 'الميل');
    if (d.L === 0) throw new CalcError('المسافة الأفقية يجب ألا تساوي صفراً', ['L']);
    const pct = (d.H / d.L) * 100;
    const deg = (Math.atan(d.H / d.L) * 180) / Math.PI;
    steps.push(`الميل % = H ÷ L × 100 = ${fmt(d.H)} ÷ ${fmt(d.L)} × 100 = ${fmt(pct)} %`);
    steps.push(`الزاوية = arctan(H ÷ L) = ${fmt(deg, 2)}°`);
    return {
      basis, unit, unitQty: pct, reps: 1, gross: pct, deductions: 0, net: pct, wastePct: 0, final: pct,
      steps, warnings, aggregatable: false,
    };
  }

  let unitQty;
  switch (basis) {
    case 'count':
      requireNums(d, ['N'], 'عدد العناصر');
      unitQty = d.N;
      steps.push(`عدد العناصر لكل تكرار = ${fmt(d.N, 0)}`);
      break;
    case 'length':
      requireNums(d, ['L'], 'الطول');
      unitQty = d.L;
      steps.push(`الطول = ${fmt(d.L)} م`);
      break;
    case 'weight':
      requireNums(d, ['L'], 'الوزن');
      unitQty = d.L;
      steps.push(`الوزن لكل وحدة = ${fmt(d.L)} كغ`);
      break;
    case 'area': {
      const a = planeArea(shape, d);
      unitQty = a.value;
      steps.push(...a.steps);
      break;
    }
    case 'volume': {
      const a = planeArea(shape, d);
      requireNums(d, ['H'], 'السماكة / العمق');
      unitQty = a.value * d.H;
      steps.push(...a.steps);
      steps.push(`الحجم = المساحة × H = ${fmt(a.value)} × ${fmt(d.H)} = ${fmt(unitQty)} م³`);
      break;
    }
    default:
      throw new CalcError('نوع قياس غير معروف', ['basis']);
  }

  let perUnitDeduction = 0;
  if (basis === 'area' || basis === 'volume') {
    openings.forEach((o, i) => {
      requireNums(o, ['L', 'W', 'count'], `الفتحة ${i + 1}`);
      let a = o.L * o.W * o.count;
      if (basis === 'volume') a *= d.H;
      perUnitDeduction += a;
      const tail = basis === 'volume' ? ` × H(${fmt(d.H)})` : '';
      steps.push(`فتحة ${i + 1}: ${fmt(o.L)} × ${fmt(o.W)} × ${o.count}${tail} = ${fmt(a)}`);
    });
  }

  const gross = unitQty * reps;
  steps.push(`الإجمالي = ${fmt(unitQty)} × ${reps} = ${fmt(gross)} ${unit}`);
  const deductions = perUnitDeduction * reps;
  let net = gross;
  if (deductions > 0) {
    net = gross - deductions;
    steps.push(`الخصم الكلي = ${fmt(perUnitDeduction)} × ${reps} = ${fmt(deductions)} ${unit}`);
    steps.push(`الصافي = ${fmt(gross)} − ${fmt(deductions)} = ${fmt(net)} ${unit}`);
  }
  if (net < 0) warnings.push('الصافي سالب: مجموع الفتحات أكبر من الإجمالي، راجع الأبعاد');
  let final = net;
  if (waste > 0) {
    final = net * (1 + waste / 100);
    steps.push(`بعد الهدر = ${fmt(net)} × (1 + ${waste}%) = ${fmt(final)} ${unit}`);
  }
  return {
    basis, unit, unitQty, reps, gross, deductions, net, wastePct: waste, final, steps, warnings, aggregatable: true,
  };
}

export function aggregateRows(rows) {
  const map = new Map();
  for (const r of rows) {
    if (!r || r.aggregatable === false) continue;
    if (!map.has(r.unit)) map.set(r.unit, { unit: r.unit, count: 0, gross: 0, deductions: 0, net: 0, final: 0 });
    const a = map.get(r.unit);
    a.count += 1;
    a.gross += Number(r.gross) || 0;
    a.deductions += Number(r.deductions) || 0;
    a.net += Number(r.net) || 0;
    a.final += Number(r.final) || 0;
  }
  return [...map.values()];
}

// ───────────── Reinforcement steel ─────────────
export const REBAR_DIAMETERS = [6, 8, 10, 12, 14, 16, 18, 20, 22, 25, 28, 32];
export const rebarKgPerM = (dMm) => (dMm * dMm) / 162;

export function steelSchedule(items = [], cuttingWastePct = 0) {
  const waste = isNum(cuttingWastePct) ? cuttingWastePct : 0;
  const rows = [];
  const steps = [];
  for (const [i, it] of items.entries()) {
    const d = toNum(it.d);
    const len = toNum(it.len);
    const count = toNum(it.count);
    if (!REBAR_DIAMETERS.includes(d)) throw new CalcError(`قطر غير مدعوم: ${it.d} مم`, ['d']);
    requireNums({ len, count }, ['len', 'count'], `البند ${i + 1}`);
    const netLength = len * count;
    const withWaste = netLength * (1 + waste / 100);
    const kgm = rebarKgPerM(d);
    const kg = withWaste * kgm;
    rows.push({ d, len, count, netLength, withWaste, kgm, kg });
    steps.push(`Ø${d}: الطول = ${fmt(len)} × ${count} = ${fmt(netLength, 2)} م، مع الهدر = ${fmt(withWaste, 2)} م`);
    steps.push(`   الوزن = ${fmt(withWaste, 2)} × ${d}² ÷ 162 = ${fmt(withWaste, 2)} × ${fmt(kgm, 4)} = ${fmt(kg, 2)} كغ`);
  }
  const byDiameter = {};
  for (const r of rows) byDiameter[r.d] = (byDiameter[r.d] || 0) + r.kg;
  const totalKg = rows.reduce((s, r) => s + r.kg, 0);
  const totalLength = rows.reduce((s, r) => s + r.withWaste, 0);
  return { rows, byDiameter, totalKg, totalTon: totalKg / 1000, totalLength, steps };
}

// First-fit-decreasing cutting plan. Returns stock bars needed for the cut list.
export function cuttingPlan(cuts = [], stockLen, kerfM = 0) {
  requireNums({ stockLen }, ['stockLen'], 'طول القضيب');
  if (stockLen <= 0) throw new CalcError('طول القضيب يجب أن يكون أكبر من صفر', ['stockLen']);
  const pieces = [];
  for (const c of cuts) {
    const len = toNum(c.len);
    const count = toNum(c.count);
    requireNums({ len, count }, ['len', 'count'], 'قائمة القص');
    if (len > stockLen) throw new CalcError(`قطعة ${fmt(len)} م أطول من القضيب ${fmt(stockLen)} م`, ['len']);
    for (let i = 0; i < count; i++) pieces.push(len);
  }
  pieces.sort((a, b) => b - a);
  const bins = [];
  for (const p of pieces) {
    let placed = false;
    for (const b of bins) {
      const cost = p + (b.cuts.length ? kerfM : 0);
      if (b.used + cost <= stockLen + 1e-9) {
        b.used += cost;
        b.cuts.push(p);
        placed = true;
        break;
      }
    }
    if (!placed) bins.push({ used: p, cuts: [p] });
  }
  const totalCut = pieces.reduce((s, p) => s + p, 0);
  const totalStock = bins.length * stockLen;
  const waste = totalStock - totalCut;
  return {
    stockLen,
    stockCount: bins.length,
    bins: bins.map((b) => ({ cuts: b.cuts, remainder: stockLen - b.used })),
    totalCut,
    totalStock,
    waste,
    wastePct: totalStock > 0 ? (waste / totalStock) * 100 : 0,
    steps: [
      `عدد القطع = ${pieces.length}، مجموع الأطوال = ${fmt(totalCut, 2)} م`,
      `عدد القضبان = ${bins.length} × ${fmt(stockLen, 2)} م = ${fmt(totalStock, 2)} م`,
      `الهدر = ${fmt(waste, 2)} م (${fmt(totalStock > 0 ? (waste / totalStock) * 100 : 0, 1)}%)`,
    ],
  };
}

// ───────────── Concrete ─────────────
export function concreteVolume({ shape = 'prism', L, W, H, D, R, count, wastePct = 0 }) {
  const waste = isNum(wastePct) ? wastePct : 0;
  const steps = [];
  let net;
  if (shape === 'cylinder') {
    const rad = isNum(R) ? R : isNum(D) ? D / 2 : null;
    if (rad === null) throw new CalcError('أدخل القطر D أو نصف القطر R', ['D', 'R']);
    requireNums({ H, count }, ['H', 'count']);
    net = Math.PI * rad * rad * H * count;
    steps.push(`الحجم = π × r² × H × العدد = π × ${fmt(rad)}² × ${fmt(H)} × ${count} = ${fmt(net)} م³`);
  } else {
    requireNums({ L, W, H, count }, ['L', 'W', 'H', 'count']);
    net = L * W * H * count;
    steps.push(`الحجم = L × W × H × العدد = ${fmt(L)} × ${fmt(W)} × ${fmt(H)} × ${count} = ${fmt(net)} م³`);
  }
  const order = net * (1 + waste / 100);
  if (waste > 0) steps.push(`حجم الطلب = ${fmt(net)} × (1 + ${waste}%) = ${fmt(order)} م³`);
  return { net, order, steps };
}

// Material quantities for a mix. Only the ratios the user supplies are used; nothing is assumed.
export function mixQuantities(volumeM3, mix = {}) {
  const out = {};
  if (isNum(mix.cementKgPerM3) && mix.cementKgPerM3 >= 0) {
    out.cementKg = volumeM3 * mix.cementKgPerM3;
    if (isNum(mix.bagKg) && mix.bagKg > 0) out.cementBags = ceilSafe(out.cementKg / mix.bagKg);
  }
  if (isNum(mix.sandM3PerM3) && mix.sandM3PerM3 >= 0) out.sandM3 = volumeM3 * mix.sandM3PerM3;
  if (isNum(mix.gravelM3PerM3) && mix.gravelM3PerM3 >= 0) out.gravelM3 = volumeM3 * mix.gravelM3PerM3;
  return out;
}

// ───────────── Formwork (contact area) ─────────────
// b, h: section sides (m); L: span/length; W: width; H: height or depth.
export function formworkArea(element, { b, h, L, W, H }, count) {
  requireNums({ count }, ['count'], 'عدد العناصر');
  let area;
  let steps;
  switch (element) {
    case 'column':
      requireNums({ b, h, H }, ['b', 'h', 'H'], 'عمود');
      area = 2 * (b + h) * H;
      steps = [`المساحة = 2(b + h) × H = 2(${fmt(b)} + ${fmt(h)}) × ${fmt(H)} = ${fmt(area)} م²`];
      break;
    case 'beam':
      requireNums({ b, h, L }, ['b', 'h', 'L'], 'كمرة');
      area = (2 * h + b) * L;
      steps = [`المساحة = (2h + b) × L = (2 × ${fmt(h)} + ${fmt(b)}) × ${fmt(L)} = ${fmt(area)} م²`];
      break;
    case 'slab':
      requireNums({ L, W }, ['L', 'W'], 'بلاطة');
      area = L * W;
      steps = [`المساحة = L × W = ${fmt(L)} × ${fmt(W)} = ${fmt(area)} م²`];
      break;
    case 'wall':
      requireNums({ L, H }, ['L', 'H'], 'جدار');
      area = 2 * L * H;
      steps = [`المساحة = 2 × L × H = 2 × ${fmt(L)} × ${fmt(H)} = ${fmt(area)} م² (وجهان)`];
      break;
    case 'footing':
      requireNums({ L, W, H }, ['L', 'W', 'H'], 'قاعدة');
      area = 2 * (L + W) * H;
      steps = [`المساحة = 2(L + W) × H = 2(${fmt(L)} + ${fmt(W)}) × ${fmt(H)} = ${fmt(area)} م² (أضلاع فقط)`];
      break;
    default:
      throw new CalcError('نوع عنصر غير مدعوم', ['element']);
  }
  const total = area * count;
  steps.push(`المساحة الكلية = ${fmt(area)} × ${count} = ${fmt(total)} م²`);
  return { area: total, perElement: area, steps };
}

// ───────────── Masonry ─────────────
// Block sizes are entered in cm; joint in cm. Openings: {W, H, count}.
export function masonryWall({
  L, H, openings = [], blockL, blockH, jointCm = 1, wastePct = 0, mortarM3PerM2 = null, mix = {},
}) {
  requireNums({ L, H, blockL, blockH, jointCm }, ['L', 'H', 'blockL', 'blockH', 'jointCm'], 'الجدار');
  const waste = isNum(wastePct) ? wastePct : 0;
  const j = jointCm / 100;
  const bl = blockL / 100;
  const bh = blockH / 100;
  const gross = L * H;
  const steps = [`المساحة الإجمالية = L × H = ${fmt(L)} × ${fmt(H)} = ${fmt(gross)} م²`];
  let deductions = 0;
  openings.forEach((o, i) => {
    requireNums(o, ['W', 'H', 'count'], `الفتحة ${i + 1}`);
    const a = o.W * o.H * o.count;
    deductions += a;
    steps.push(`فتحة ${i + 1}: ${fmt(o.W)} × ${fmt(o.H)} × ${o.count} = ${fmt(a)} م²`);
  });
  const net = gross - deductions;
  if (net < 0) throw new CalcError('مجموع الفتحات أكبر من مساحة الجدار', ['openings']);
  steps.push(`الصافي = ${fmt(gross)} − ${fmt(deductions)} = ${fmt(net)} م²`);
  const face = (bl + j) * (bh + j);
  steps.push(`مساحة وجه القالب مع المونة = (${fmt(bl + j, 3)}) × (${fmt(bh + j, 3)}) = ${fmt(face, 4)} م²`);
  const blocks = ceilSafe((net / face) * (1 + waste / 100));
  steps.push(`عدد القوالب = ceil(${fmt(net)} ÷ ${fmt(face, 4)} × (1 + ${waste}%)) = ${blocks}`);
  const mortar = isNum(mortarM3PerM2) ? net * mortarM3PerM2 : null;
  if (mortar !== null) steps.push(`حجم المونة = ${fmt(net)} × ${mortarM3PerM2} = ${fmt(mortar)} م³`);
  return {
    gross,
    deductions,
    net,
    blocks,
    mortarM3: mortar,
    mix: mortar !== null ? mixQuantities(mortar, mix) : {},
    steps,
  };
}

// ───────────── Plaster, tiles, paint ─────────────
export function plasterVolume({ area, thicknessMm, wastePct = 0, mix = {} }) {
  requireNums({ area, thicknessMm }, ['area', 'thicknessMm'], 'البياض');
  const waste = isNum(wastePct) ? wastePct : 0;
  const vol = area * (thicknessMm / 1000);
  const order = vol * (1 + waste / 100);
  return {
    volume: vol,
    order,
    mix: mixQuantities(order, mix),
    steps: [
      `الحجم = المساحة × السماكة = ${fmt(area)} × ${fmt(thicknessMm, 1)} ÷ 1000 = ${fmt(vol)} م³`,
      `حجم الطلب = ${fmt(vol)} × (1 + ${waste}%) = ${fmt(order)} م³`,
    ],
  };
}

export function tileCount({ area, tileLcm, tileWcm, wastePct = 0, perBox = null }) {
  requireNums({ area, tileLcm, tileWcm }, ['area', 'tileLcm', 'tileWcm'], 'البلاط');
  if (tileLcm <= 0 || tileWcm <= 0) throw new CalcError('أبعاد البلاطة يجب أن تكون أكبر من صفر', ['tileLcm']);
  const waste = isNum(wastePct) ? wastePct : 0;
  const tileArea = (tileLcm / 100) * (tileWcm / 100);
  const pieces = ceilSafe((area * (1 + waste / 100)) / tileArea);
  const boxes = isNum(perBox) && perBox > 0 ? ceilSafe(pieces / perBox) : null;
  return {
    tileArea,
    pieces,
    boxes,
    steps: [
      `مساحة البلاطة = ${fmt(tileLcm, 1)} × ${fmt(tileWcm, 1)} سم = ${fmt(tileArea, 4)} م²`,
      `عدد القطع = ceil(${fmt(area)} × (1 + ${waste}%) ÷ ${fmt(tileArea, 4)}) = ${pieces}`,
    ],
  };
}

export function paintLiters({ area, coats, coverage, wastePct = 0, canL = null }) {
  requireNums({ area, coats, coverage }, ['area', 'coats', 'coverage'], 'الدهان');
  if (coverage <= 0) throw new CalcError('التغطية يجب أن تكون أكبر من صفر', ['coverage']);
  const waste = isNum(wastePct) ? wastePct : 0;
  const liters = (area * coats) / coverage * (1 + waste / 100);
  const cans = isNum(canL) && canL > 0 ? ceilSafe(liters / canL) : null;
  return {
    liters,
    cans,
    steps: [
      `الكمية = المساحة × الطبقات ÷ التغطية = ${fmt(area)} × ${coats} ÷ ${fmt(coverage)} = ${fmt(area * coats / coverage)} لتر`,
      `مع الهدر = ${fmt(liters)} لتر`,
    ],
  };
}

// ───────────── Earthworks ─────────────
// Prismatoid (Simpson) formula: V = D/6 × (A_top + 4·A_mid + A_bottom).
// slope = horizontal run per 1 m of depth (0 = vertical sides). extra = working width per side.
export function excavation({ L, W, D, extra = 0, slope = 0, fillM3 = 0, swell = null }) {
  requireNums({ L, W, D, extra, slope, fillM3 }, ['L', 'W', 'D', 'extra', 'slope', 'fillM3'], 'الحفر');
  const Lb = L + 2 * extra;
  const Wb = W + 2 * extra;
  const off = slope * D;
  const aBottom = Lb * Wb;
  const aMid = (Lb + off) * (Wb + off);
  const aTop = (Lb + 2 * off) * (Wb + 2 * off);
  const V = (D / 6) * (aTop + 4 * aMid + aBottom);
  const backfill = V - fillM3;
  if (backfill < 0) throw new CalcError('حجم العناصر داخل الحفر أكبر من حجم الحفر', ['fillM3']);
  const loose = isNum(swell) && swell > 0 ? V * swell : null;
  const steps = [
    `أبعاد القاع = ${fmt(Lb)} × ${fmt(Wb)} م، ميل الجوانب = ${fmt(slope, 2)} أفقي : 1 رأسي`,
    `V = D/6 × (A_top + 4·A_mid + A_bottom) = ${fmt(D, 2)}/6 × (${fmt(aTop)} + 4×${fmt(aMid)} + ${fmt(aBottom)}) = ${fmt(V)} م³`,
    `الردم المطلوب = ${fmt(V)} − ${fmt(fillM3)} = ${fmt(backfill)} م³ (مدكوك)`,
  ];
  if (loose !== null) steps.push(`الحجم المفكوك للنقل = ${fmt(V)} × ${fmt(swell, 2)} = ${fmt(loose)} م³`);
  else steps.push('لم يُدخل معامل الانتفاش: الحجم المفكوك للنقل غير محسوب');
  return { excavation: V, backfill, loose, steps };
}

// ───────────── Stairs and slopes ─────────────
export function stairGeometry({ totalRise, riserTarget, tread, width = null }) {
  requireNums({ totalRise, riserTarget, tread }, ['totalRise', 'riserTarget', 'tread'], 'الدرج');
  if (riserTarget <= 0 || tread <= 0) throw new CalcError('القائمة والنظر يجب أن يكونا أكبر من صفر', ['riserTarget']);
  const n = Math.round(totalRise / riserTarget);
  if (n < 1) throw new CalcError('الارتفاع أصغر من قائمة واحدة', ['totalRise']);
  const riser = totalRise / n;
  const run = (n - 1) * tread;
  const comfort = 2 * riser + tread;
  const warnings = [];
  if (comfort < 0.6 || comfort > 0.65) {
    warnings.push(`2r + t = ${fmt(comfort)} م خارج المجال المعتاد 0.60–0.65 م، راجع المصمم`);
  }
  const angle = (Math.atan(riser / tread) * 180) / Math.PI;
  const planArea = isNum(width) ? run * width : null;
  return {
    steps: [
      `عدد القوائم = round(${fmt(totalRise)} ÷ ${fmt(riserTarget)}) = ${n}`,
      `القائمة الفعلية = ${fmt(totalRise)} ÷ ${n} = ${fmt(riser, 4)} م`,
      `المسافة الأفقية = (${n} − 1) × ${fmt(tread)} = ${fmt(run)} م (الافتراض: آخر قائمة تصل لمنسوب الأرضية)`,
      `2r + t = 2 × ${fmt(riser, 4)} + ${fmt(tread)} = ${fmt(comfort)} م`,
    ],
    riserCount: n,
    riser,
    run,
    comfort,
    angle,
    planArea,
    warnings,
  };
}

export function slopeOf({ rise, run }) {
  requireNums({ rise, run }, ['rise', 'run'], 'الميل');
  if (run === 0) throw new CalcError('المسافة الأفقية صفر', ['run']);
  const pct = (rise / run) * 100;
  const deg = (Math.atan(rise / run) * 180) / Math.PI;
  return {
    pct,
    deg,
    ratio: run / rise,
    steps: [
      `الميل % = ${fmt(rise)} ÷ ${fmt(run)} × 100 = ${fmt(pct)} %`,
      `الزاوية = arctan(${fmt(rise)} ÷ ${fmt(run)}) = ${fmt(deg, 2)}°`,
    ],
  };
}

// ───────────── Percent, quantities, prices ─────────────
export function percentCalc({ value, pct, part, whole }) {
  const out = {};
  if (isNum(value) && isNum(pct)) out.ofValue = { value: (value * pct) / 100 };
  if (isNum(part) && isNum(whole)) {
    if (whole === 0) throw new CalcError('الكل لا يكون صفراً', ['whole']);
    out.partPct = { value: (part / whole) * 100 };
  }
  if (!Object.keys(out).length) throw new CalcError('أدخل (القيمة والنسبة) أو (الجزء والكل)', ['value', 'part']);
  return out;
}

export function quantityDiff({ planned, actual }) {
  requireNums({ planned, actual }, ['planned', 'actual'], 'الفرق');
  if (planned === 0) throw new CalcError('الكمية المخططة صفر', ['planned']);
  const diff = actual - planned;
  return { diff, pct: (diff / planned) * 100 };
}

export function priceCompare({ totalA, qtyA, totalB, qtyB }) {
  requireNums({ totalA, qtyA, totalB, qtyB }, ['totalA', 'qtyA', 'totalB', 'qtyB'], 'المقارنة');
  if (qtyA <= 0 || qtyB <= 0) throw new CalcError('الكميات يجب أن تكون أكبر من صفر', ['qtyA']);
  const unitA = totalA / qtyA;
  const unitB = totalB / qtyB;
  const max = Math.max(unitA, unitB);
  return {
    unitA,
    unitB,
    cheaper: unitA === unitB ? 'equal' : unitA < unitB ? 'A' : 'B',
    diffPct: max > 0 ? (Math.abs(unitA - unitB) / max) * 100 : 0,
  };
}

export function packaging({ theoretical, wastePct = 0, packSize }) {
  requireNums({ theoretical, packSize }, ['theoretical', 'packSize'], 'التعبئة');
  if (packSize <= 0) throw new CalcError('حجم العبوة يجب أن يكون أكبر من صفر', ['packSize']);
  const waste = isNum(wastePct) ? wastePct : 0;
  const required = theoretical * (1 + waste / 100);
  const packs = ceilSafe(required / packSize);
  const purchased = packs * packSize;
  return { required, packs, purchased, surplus: purchased - required };
}

// ───────────── Units ─────────────
const UNIT_TABLE = {
  length: { mm: 0.001, cm: 0.01, m: 1, km: 1000, in: 0.0254, ft: 0.3048, yd: 0.9144 },
  area: { cm2: 0.0001, m2: 1, ft2: 0.09290304, ha: 10000 },
  volume: { l: 0.001, m3: 1, ft3: 0.0283168466, gal: 0.00378541 },
  weight: { g: 0.001, kg: 1, ton: 1000, lb: 0.45359237 },
};
export const UNIT_CATEGORIES = UNIT_TABLE;

export function convertUnits(value, from, to) {
  requireNums({ value }, ['value'], 'التحويل');
  const cat = Object.keys(UNIT_TABLE).find((c) => Object.hasOwn(UNIT_TABLE[c], from));
  if (!cat || !Object.hasOwn(UNIT_TABLE[cat], to)) throw new CalcError('الوحدتان غير متوافقتين', ['to']);
  const base = value * UNIT_TABLE[cat][from];
  const out = base / UNIT_TABLE[cat][to];
  return {
    value: out,
    category: cat,
    steps: [`القيمة بالوحدة الأساسية = ${fmt(value)} × ${UNIT_TABLE[cat][from]} = ${fmt(base, 6)}`,
      `القيمة بـ ${to} = ${fmt(base, 6)} ÷ ${UNIT_TABLE[cat][to]} = ${fmt(out, 6)}`],
  };
}

// ───────────── Payment certificate (transparent, configurable) ─────────────
// cumulativeWorkValue: value of all work executed to date (BOQ × progress).
// Previous values come from the last certificate. Retention and advance are percentages set per project.
export function paymentCertificate({
  contractValue,
  cumulativeWorkValue,
  prevCumulativeWorkValue = 0,
  retentionPct = 0,
  prevRetentionCum = 0,
  advancePayment = 0,
  advanceRecoveryPct = 0,
  prevAdvanceRecovered = 0,
  deductions = 0,
}) {
  requireNums({ cumulativeWorkValue, prevCumulativeWorkValue }, ['cumulativeWorkValue', 'prevCumulativeWorkValue'], 'المستخلص');
  const ret = isNum(retentionPct) ? retentionPct : 0;
  const advRec = isNum(advanceRecoveryPct) ? advanceRecoveryPct : 0;
  const ded = isNum(deductions) ? deductions : 0;
  const currentWork = cumulativeWorkValue - prevCumulativeWorkValue;
  const retentionCum = cumulativeWorkValue * (ret / 100);
  const retentionCurrent = retentionCum - prevRetentionCum;
  const advanceRemaining = Math.max(0, (isNum(advancePayment) ? advancePayment : 0) - prevAdvanceRecovered);
  const advanceCurrent = Math.min(advanceRemaining, currentWork * (advRec / 100));
  const net = currentWork - retentionCurrent - advanceCurrent - ded;
  const balance = (isNum(contractValue) ? contractValue : 0) - cumulativeWorkValue;
  const warnings = [];
  if (balance < 0) warnings.push('القيمة المنفذة تتجاوز قيمة العقد، راجع أوامر التغيير');
  if (net < 0) warnings.push('صافي المستخلص سالب، راجع الاستقطاعات');
  return {
    currentWork,
    retentionCum,
    retentionCurrent,
    advanceCurrent,
    advanceRecoveredCum: prevAdvanceRecovered + advanceCurrent,
    deductions: ded,
    net,
    balance,
    warnings,
    steps: [
      `قيمة الأعمال الحالية = ${fmt(cumulativeWorkValue, 2)} − ${fmt(prevCumulativeWorkValue, 2)} = ${fmt(currentWork, 2)}`,
      `الضمان المحتجز التراكمي = ${fmt(cumulativeWorkValue, 2)} × ${ret}% = ${fmt(retentionCum, 2)}`,
      `الضمان الحالي = ${fmt(retentionCum, 2)} − ${fmt(prevRetentionCum, 2)} = ${fmt(retentionCurrent, 2)}`,
      `استرداد الدفعة المقدمة = min(المتبقي, ${fmt(currentWork, 2)} × ${advRec}%) = ${fmt(advanceCurrent, 2)}`,
      `الصافي = ${fmt(currentWork, 2)} − ${fmt(retentionCurrent, 2)} − ${fmt(advanceCurrent, 2)} − ${fmt(ded, 2)} = ${fmt(net, 2)}`,
      `الرصيد المتبقي من العقد = ${fmt(contractValue, 2)} − ${fmt(cumulativeWorkValue, 2)} = ${fmt(balance, 2)}`,
    ],
  };
}
