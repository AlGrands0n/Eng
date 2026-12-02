// Core engineering tests. Run with: npm test  (Node 18+).
// Expected values are computed by hand in the comments, independent of the code under test.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, parseNumber, normalizeDigits } from '../js/core/expr.js';
import {
  CalcError, planeArea, measureRow, aggregateRows, steelSchedule, cuttingPlan, concreteVolume,
  mixQuantities, formworkArea, masonryWall, excavation, stairGeometry, paymentCertificate,
  convertUnits, tileCount, paintLiters, packaging, timeProgressPct, plasterVolume, slopeOf,
} from '../js/core/calc.js';
import { CALCULATORS, runCalculator } from '../js/core/calculators.js';
import { parseWallText, wallsFromParsed } from '../js/core/assistant.js';

const close = (actual, expected, eps = 1e-6) => assert.ok(
  Math.abs(actual - expected) <= eps,
  `expected ${expected}, got ${actual}`,
);

// ───────── expression + number parsing ─────────
test('expressions: precedence, powers, Arabic digits and symbols', () => {
  assert.equal(evaluate('2*(3+4)'), 14);
  assert.equal(evaluate('٢×٣'), 6);
  assert.equal(evaluate('8 x 3'), 24);
  close(evaluate('0.9 × 2.1'), 1.89);
  assert.equal(evaluate('2²'), 4);
  assert.equal(evaluate('-2²'), -4);
  assert.equal(evaluate('2^3^2'), 512); // right-associative
  close(evaluate('sqrt(16)+π'), 4 + Math.PI);
  assert.equal(evaluate('1,5 x 2'), 3);
});

test('expressions: invalid input throws instead of returning a guess', () => {
  assert.throws(() => evaluate('x*2'), /اسم غير معروف/);
  assert.throws(() => evaluate('1/0'), /صفر/);
  assert.throws(() => evaluate('(2+3'), /القوس/);
  assert.throws(() => evaluate('   '), /فارغ/);
});

test('parseNumber: decimal comma, Arabic decimal separator, blanks', () => {
  assert.equal(parseNumber('1,25'), 1.25);
  assert.equal(parseNumber('1.25'), 1.25);
  assert.equal(parseNumber('١٢٫٥'), 12.5);
  assert.ok(Number.isNaN(parseNumber('')));
  assert.ok(Number.isNaN(parseNumber('1,2,3')));
  assert.equal(normalizeDigits('٣'), '3');
});

// ───────── geometry ─────────
test('plane areas: rectangle, triangle, circle, trapezoid', () => {
  assert.equal(planeArea('rect', { L: 2, W: 3 }).value, 6);
  assert.equal(planeArea('triangle', { L: 4, W: 3 }).value, 6);
  close(planeArea('circle', { R: 0.5 }).value, Math.PI / 4);
  close(planeArea('circle', { D: 1 }).value, Math.PI / 4);
  assert.equal(planeArea('trapezoid', { A: 2, B: 4, W: 3 }).value, 9);
});

test('missing dimensions are reported, never assumed', () => {
  assert.throws(() => planeArea('rect', { L: 2 }), (e) => e instanceof CalcError && e.missing.includes('W'));
  assert.throws(() => planeArea('circle', {}), (e) => e.missing.includes('D') && e.missing.includes('R'));
});

// ───────── measurement book ─────────
test('wall with openings (spec example): gross 24, deductions 5.25, net 18.75', () => {
  const r = measureRow({
    basis: 'area', shape: 'rect', dims: { L: 8, W: 3 },
    openings: [{ L: 0.9, W: 2.1, count: 1 }, { L: 1.2, W: 1.4, count: 2 }],
  });
  close(r.gross, 24);
  close(r.deductions, 5.25);
  close(r.net, 18.75);
  close(r.final, 18.75);
  assert.equal(r.unit, 'م²');
  assert.ok(r.steps.some((s) => s.includes('الصافي')));
});

test('waste is applied after deductions, not before', () => {
  const r = measureRow({
    basis: 'area', shape: 'rect', dims: { L: 8, W: 3 },
    openings: [{ L: 0.9, W: 2.1, count: 1 }, { L: 1.2, W: 1.4, count: 2 }], wastePct: 5,
  });
  close(r.final, 18.75 * 1.05);
});

test('volume, repetitions, count and slope rows', () => {
  close(measureRow({ basis: 'volume', shape: 'rect', dims: { L: 2, W: 1, H: 0.2 } }).final, 0.4);
  close(measureRow({ basis: 'length', dims: { L: 2.5 }, reps: 4 }).final, 10);
  const c = measureRow({ basis: 'count', dims: { N: 4 }, reps: 3 });
  assert.equal(c.final, 12);
  assert.equal(c.unit, 'قطعة');
  const s = measureRow({ basis: 'slope', dims: { L: 10, H: 1 } });
  close(s.final, 10);
  assert.equal(s.aggregatable, false);
});

test('negative net raises a warning; missing length throws', () => {
  const r = measureRow({ basis: 'area', shape: 'rect', dims: { L: 1, W: 1 }, openings: [{ L: 2, W: 2, count: 1 }] });
  assert.ok(r.warnings.length > 0);
  assert.throws(() => measureRow({ basis: 'length', dims: {} }), (e) => e.missing.includes('L'));
});

test('aggregation groups by unit and skips slope rows', () => {
  const rows = [
    measureRow({ basis: 'length', dims: { L: 2 } }),
    measureRow({ basis: 'length', dims: { L: 3 } }),
    measureRow({ basis: 'slope', dims: { L: 10, H: 1 } }),
  ];
  const agg = aggregateRows(rows);
  assert.equal(agg.length, 1);
  assert.equal(agg[0].count, 2);
  close(agg[0].final, 5);
});

// ───────── steel ─────────
test('rebar weight uses d²/162 and includes cutting waste', () => {
  const s = steelSchedule([{ d: 12, len: 10, count: 5 }], 5);
  close(s.rows[0].netLength, 50);
  close(s.rows[0].withWaste, 52.5);
  close(s.totalKg, 52.5 * 144 / 162, 1e-9);
  close(s.totalTon, s.totalKg / 1000, 1e-12);
});

test('rebar: unsupported diameter and blank count are rejected', () => {
  assert.throws(() => steelSchedule([{ d: 13, len: 10, count: 1 }]), CalcError);
  assert.throws(() => steelSchedule([{ d: 12, len: 10, count: null }]), (e) => e.missing.includes('count'));
});

test('cutting plan (first-fit decreasing): 5,5,5,4,4 on 12 m bars needs 3 bars', () => {
  const p = cuttingPlan([{ len: 5, count: 3 }, { len: 4, count: 2 }], 12);
  assert.equal(p.stockCount, 3);
  close(p.totalCut, 23);
  close(p.waste, 36 - 23);
  assert.throws(() => cuttingPlan([{ len: 13, count: 1 }], 12), CalcError);
});

// ───────── concrete, mix, formwork, masonry ─────────
test('concrete prism and cylinder volumes, with waste', () => {
  close(concreteVolume({ shape: 'prism', L: 2, W: 1, H: 0.5, count: 1, wastePct: 0 }).net, 1);
  close(concreteVolume({ shape: 'prism', L: 2, W: 1, H: 0.5, count: 1, wastePct: 10 }).order, 1.1);
  close(concreteVolume({ shape: 'cylinder', D: 1, H: 2, count: 1 }).net, Math.PI * 0.25 * 2);
});

test('mix quantities only use supplied ratios', () => {
  const m = mixQuantities(10, { cementKgPerM3: 350, bagKg: 50, sandM3PerM3: 0.5 });
  close(m.cementKg, 3500);
  assert.equal(m.cementBags, 70);
  close(m.sandM3, 5);
  assert.equal(m.gravelM3, undefined);
});

test('formwork: column, beam', () => {
  close(formworkArea('column', { b: 0.3, h: 0.3, H: 3 }, 2).area, 7.2);
  close(formworkArea('beam', { b: 0.3, h: 0.6, L: 5 }, 1).area, 7.5);
});

test('masonry: 8 m x 3 m wall with spec openings gives 218 blocks of 40x20 cm', () => {
  const m = masonryWall({
    L: 8, H: 3,
    openings: [{ W: 0.9, H: 2.1, count: 1 }, { W: 1.2, H: 1.4, count: 2 }],
    blockL: 40, blockH: 20, jointCm: 1, wastePct: 0,
  });
  close(m.net, 18.75);
  assert.equal(m.blocks, 218); // 18.75 / (0.41 × 0.21) = 217.77 → 218
});

// ───────── earthworks, stairs, slopes ─────────
test('excavation: vertical sides equal L·W·D; sloped sides use prismatoid formula', () => {
  close(excavation({ L: 2, W: 2, D: 1 }).excavation, 4);
  const sloped = excavation({ L: 2, W: 2, D: 1, slope: 0.5 });
  close(sloped.excavation, 38 / 6); // frustum: h/3 (A1 + A2 + sqrt(A1·A2)) = 19/3 is the same value
  close(excavation({ L: 2, W: 2, D: 1, slope: 0.5, fillM3: 1, swell: 1.25 }).loose, (38 / 6) * 1.25);
});

test('stairs: 3.0 m rise at 0.17 m target → 18 risers', () => {
  const s = stairGeometry({ totalRise: 3, riserTarget: 0.17, tread: 0.28 });
  assert.equal(s.riserCount, 18);
  close(s.run, 17 * 0.28);
  close(slopeOf({ rise: 1, run: 10 }).pct, 10);
});

// ───────── payment certificate ─────────
test('payment certificate: first and second certificates reconcile', () => {
  const first = paymentCertificate({
    contractValue: 1000, cumulativeWorkValue: 400, prevCumulativeWorkValue: 0,
    retentionPct: 10, prevRetentionCum: 0, advancePayment: 200, advanceRecoveryPct: 20, prevAdvanceRecovered: 0,
  });
  close(first.net, 280);
  close(first.balance, 600);
  const second = paymentCertificate({
    contractValue: 1000, cumulativeWorkValue: 700, prevCumulativeWorkValue: 400,
    retentionPct: 10, prevRetentionCum: 40, advancePayment: 200, advanceRecoveryPct: 20, prevAdvanceRecovered: 80,
  });
  close(second.currentWork, 300);
  close(second.retentionCurrent, 30);
  close(second.advanceCurrent, 60);
  close(second.net, 210);
});

// ───────── units, finishing, packaging, progress ─────────
test('unit conversion: same category only', () => {
  close(convertUnits(1, 'm', 'ft').value, 3.2808399, 1e-6);
  close(convertUnits(1, 'm2', 'ft2').value, 10.7639104, 1e-6);
  assert.throws(() => convertUnits(1, 'm', 'kg'), CalcError);
});

test('tiles, paint, packaging rounding', () => {
  const t = tileCount({ area: 10, tileLcm: 60, tileWcm: 60, wastePct: 0, perBox: 4 });
  assert.equal(t.pieces, 28);
  assert.equal(t.boxes, 7);
  const p = paintLiters({ area: 100, coats: 2, coverage: 10, wastePct: 0, canL: 4 });
  close(p.liters, 20);
  assert.equal(p.cans, 5);
  const pk = packaging({ theoretical: 100, wastePct: 5, packSize: 40 });
  close(pk.required, 105);
  assert.equal(pk.packs, 3);
  close(pk.surplus, 15);
  close(plasterVolume({ area: 10, thicknessMm: 15 }).volume, 0.15);
});

test('time progress: clamped, null when dates are missing', () => {
  close(timeProgressPct('2026-01-01', '2026-01-11', '2026-01-06'), 50);
  assert.equal(timeProgressPct('2026-01-01', '2026-01-11', '2026-02-01'), 100);
  assert.equal(timeProgressPct(null, '2026-01-11', '2026-01-06'), null);
});

// ───────── natural-language wall parser ─────────
test('English sentence from the spec parses to a complete wall and computes 18.75 m²', () => {
  const p = parseWallText('I have a wall 8 meters long, 3 meters high, one door 0.9 × 2.1 meters, and two windows 1.2 × 1.4 meters.');
  assert.deepEqual(p.questions, []);
  assert.equal(p.walls[0].L, 8);
  assert.equal(p.walls[0].H, 3);
  assert.equal(p.openings[0].kind, 'door');
  assert.equal(p.openings[0].W, 0.9);
  assert.equal(p.openings[0].H, 2.1);
  assert.equal(p.openings[1].count, 2);
  const w = wallsFromParsed(p);
  assert.equal(w.ok, true);
  close(w.totalNet, 18.75);
});

test('Arabic sentence with Arabic digits and words parses the same way', () => {
  const p = parseWallText('عندي جدار طوله ٨ متر وارتفاعه ٣ متر، وباب 0.9 × 2.1، وشباكين 1.2 × 1.4');
  assert.deepEqual(p.questions, []);
  assert.equal(p.walls[0].L, 8);
  assert.equal(p.walls[0].H, 3);
  assert.equal(p.openings[0].kind, 'door');
  assert.equal(p.openings[1].kind, 'window');
  assert.equal(p.openings[1].count, 2);
  close(wallsFromParsed(p).totalNet, 18.75);
});

test('missing height is asked for, not guessed', () => {
  const p = parseWallText('wall 8 meters long, door 0.9 x 2.1');
  assert.ok(p.questions.some((q) => q.includes('ارتفاع الجدار')));
  const w = wallsFromParsed(p);
  assert.equal(w.ok, false);
  assert.equal(w.results.length, 0);
});

test('a bare follow-up dimension completes the previous wall', () => {
  const p = parseWallText('wall 8 meters long, 3 meters high');
  assert.deepEqual(p.questions, []);
  assert.equal(p.walls[0].H, 3);
});

// ───────── calculator registry ─────────
test('registry: unique keys, runnable run(), and blank inputs fail with CalcError only', () => {
  const ids = new Set();
  for (const c of CALCULATORS) {
    assert.ok(!ids.has(c.id), `duplicate id ${c.id}`);
    ids.add(c.id);
    assert.equal(typeof c.run, 'function');
    const keys = new Set(c.fields.map((f) => f.key));
    assert.equal(keys.size, c.fields.length, `duplicate field key in ${c.id}`);
    const values = {};
    for (const f of c.fields) {
      values[f.key] = f.type === 'select' ? f.options[0][0] : null;
    }
    assert.throws(() => c.run(values), (e) => e instanceof CalcError, `${c.id} should reject blank input with CalcError`);
  }
});

test('registry: concrete slab with mix returns cement bags rounded up', () => {
  const r = runCalculator('concrete', {
    shape: 'prism', L: 5, W: 4, H: 0.2, D: null, R: null, count: 1, wastePct: 3,
    cementKgPerM3: 350, sandM3PerM3: 0.5, gravelM3PerM3: 0.8, bagKg: 50,
  });
  const byLabel = Object.fromEntries(r.results.map((x) => [x.label, x.value]));
  close(byLabel['الحجم الصافي'], 4);
  close(byLabel['حجم الطلب (مع الهدر)'], 4.12);
  close(byLabel['الأسمنت'], 1442, 1e-6);
  assert.equal(byLabel['عدد أكياس الأسمنت'], 29);
});

test('registry: missing mix produces a warning, not a value', () => {
  const r = runCalculator('concrete', {
    shape: 'prism', L: 1, W: 1, H: 1, D: null, R: null, count: 1, wastePct: 0,
    cementKgPerM3: null, sandM3PerM3: null, gravelM3PerM3: null, bagKg: 50,
  });
  assert.ok(r.warnings.length > 0);
  assert.equal(r.results.some((x) => x.label === 'الأسمنت'), false);
});

test('registry: steel single bar matches hand calculation', () => {
  const r = runCalculator('steel', { d: '12', len: 10, count: 5, wastePct: 5 });
  const byLabel = Object.fromEntries(r.results.map((x) => [x.label, x.value]));
  close(byLabel['الكتلة لكل متر'], 144 / 162, 1e-9);
  close(byLabel['الطول الكلي (مع الهدر)'], 52.5);
  close(byLabel['الوزن الكلي'], 52.5 * 144 / 162, 1e-9);
});

test('one-sentence Arabic wall keeps its door separate (8×3 − 1×2 = 22)', () => {
  const r = wallsFromParsed(parseWallText('جدار طوله 8 متر وارتفاعه 3 متر فيه باب 1x2'));
  assert.equal(r.ok, true);
  assert.ok(Math.abs(r.results[0].gross - 24) < 1e-9);
  assert.ok(Math.abs(r.results[0].deductions - 2) < 1e-9);
  assert.ok(Math.abs(r.totalNet - 22) < 1e-9);
});
