// Local-first parser for short descriptions of walls and openings (Arabic or English).
// Example: "I have a wall 8 meters long, 3 meters high, one door 0.9 × 2.1 meters, two windows 1.2 × 1.4"
// It never guesses a missing dimension: it lists the questions instead.

import { normalizeDigits } from './expr.js';
import { measureRow } from './calc.js';

const NUMBER_WORDS = {
  one: 1, a: 1, an: 1, واحد: 1, واحدة: 1,
  two: 2, اثنين: 2, اثنان: 2, اثنتين: 2,
  three: 3, ثلاث: 3, ثلاثة: 3,
  four: 4, اربع: 4, أربع: 4, أربعة: 4,
  five: 5, خمس: 5, خمسة: 5,
};

const KIND_WORDS = {
  door: { kind: 'door', count: 1 }, doors: { kind: 'door', count: null }, باب: { kind: 'door', count: 1 },
  بابين: { kind: 'door', count: 2 }, ابواب: { kind: 'door', count: null }, أبواب: { kind: 'door', count: null },
  window: { kind: 'window', count: 1 }, windows: { kind: 'window', count: null }, شباك: { kind: 'window', count: 1 },
  شباكين: { kind: 'window', count: 2 }, شبابيك: { kind: 'window', count: null }, نافذة: { kind: 'window', count: 1 },
  نوافذ: { kind: 'window', count: null },
  wall: { kind: 'wall', count: 1 }, walls: { kind: 'wall', count: null }, جدار: { kind: 'wall', count: 1 },
  جدران: { kind: 'wall', count: null }, حائط: { kind: 'wall', count: 1 }, حيطة: { kind: 'wall', count: 1 },
};

const LENGTH_LABEL = /(طول|long|length)/g;
const HEIGHT_LABEL = /(ارتفاع|عالي|علو|high|height|tall)/g;

// Strip a leading conjunction "و" so that "وباب" and "وشباك" are recognised.
const variants = (w) => (w.startsWith('و') && w.length > 2 ? [w, w.slice(1)] : [w]);

function kindOf(word) {
  for (const v of variants(word)) if (Object.hasOwn(KIND_WORDS, v)) return KIND_WORDS[v];
  return null;
}

function numberOf(word) {
  if (/^\d+(\.\d+)?$/.test(word)) return Number(word);
  for (const v of variants(word)) if (Object.hasOwn(NUMBER_WORDS, v)) return NUMBER_WORDS[v];
  return null;
}

function splitClauses(text) {
  return text
    .split(/[,،;\n]+|\s+(?:and|و)\s+/i)
    .map((s) => s.trim())
    .filter(Boolean);
}

// A sentence without commas can still list several items ("جدار ... وفيه باب 1x2"). Cut it at every item keyword,
// keeping a count word such as "two" with the keyword it counts ("two windows"), so each item keeps its own numbers.
function splitByKinds(clause) {
  const words = clause.split(/\s+/).filter(Boolean);
  const cuts = [];
  words.forEach((w, i) => {
    if (i === 0 || !kindOf(w)) return;
    const prevCut = cuts.length ? cuts[cuts.length - 1] : 0;
    const takesCount = i - 1 >= prevCut && numberOf(words[i - 1]) !== null;
    cuts.push(takesCount ? i - 1 : i);
  });
  if (!cuts.length) return [clause];
  const bounds = [0, ...cuts, words.length];
  const parts = [];
  for (let i = 0; i < bounds.length - 1; i++) parts.push(words.slice(bounds[i], bounds[i + 1]).join(' '));
  return parts.filter(Boolean);
}

// Assign each number in the clause to a slot. Explicit labels win; unlabeled numbers fill the free slots in order.
function assignSlots(clause, slotNames) {
  const rawNums = [...clause.matchAll(/\d+(?:\.\d+)?/g)].map((m) => ({ v: Number(m[0]), s: m.index, e: m.index + m[0].length }));
  const pair = /(\d+(?:\.\d+)?)\s*x\s*(\d+(?:\.\d+)?)/.exec(clause);
  const result = {};
  if (pair) {
    result[slotNames[0]] = Number(pair[1]);
    result[slotNames[1]] = Number(pair[2]);
    return result;
  }
  const labels = [];
  for (const [re, slot] of [[LENGTH_LABEL, slotNames[0]], [HEIGHT_LABEL, slotNames[1]]]) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(clause))) labels.push({ slot, s: m.index, e: m.index + m[0].length });
  }
  const unlabeled = [];
  for (const n of rawNums) {
    let best = null;
    for (const l of labels) {
      const dist = l.e <= n.s ? n.s - l.e : l.s >= n.e ? l.s - n.e : Infinity;
      if (dist <= 20 && (!best || dist < best.dist)) best = { slot: l.slot, dist };
    }
    if (best && !result[best.slot]) result[best.slot] = n.v;
    else unlabeled.push(n.v);
  }
  for (const v of unlabeled) {
    const free = slotNames.find((s) => result[s] === undefined);
    if (free) result[free] = v;
  }
  return result;
}

export function parseWallText(input) {
  const text = normalizeDigits(input).toLowerCase().replace(/[×*]/g, 'x');
  const walls = [];
  const openings = [];
  const unparsed = [];
  let currentWall = null;
  let lastItem = null; // 'wall' | 'opening' — a bare "3 meters high" only continues a wall

  for (const clause of splitClauses(text).flatMap(splitByKinds)) {
    const words = clause.split(/\s+/).filter(Boolean);
    let kind = null;
    let kindIdx = -1;
    let kindCount = null;
    words.forEach((w, i) => {
      if (kind) return;
      const k = kindOf(w);
      if (k) { kind = k.kind; kindIdx = i; kindCount = k.count; }
    });

    if (!kind) {
      // Continuation of the previous wall, e.g. "3 meters high". Only fills slots still empty.
      const target = lastItem === 'wall' ? walls[walls.length - 1] : null;
      if (!/\d/.test(clause) || !target) { unparsed.push(clause); continue; }
      const got = assignSlots(clause, ['L', 'H']);
      for (const k of ['L', 'H']) if (got[k] !== undefined && target[k] === null) target[k] = got[k];
      continue;
    }

    let count = kindCount;
    let countIdx = -1;
    if (kindIdx > 0) {
      const n = numberOf(words[kindIdx - 1]);
      if (n !== null) { count = n; countIdx = kindIdx - 1; }
    }
    if (count === null) count = 1;

    const rest = words.filter((_, i) => i !== kindIdx && i !== countIdx).join(' ');
    if (kind === 'wall') {
      const got = assignSlots(rest, ['L', 'H']);
      walls.push({ kind: 'wall', L: got.L ?? null, H: got.H ?? null, count });
      currentWall = walls.length - 1;
      lastItem = 'wall';
    } else {
      const got = assignSlots(rest, ['W', 'H']);
      openings.push({ kind, count, W: got.W ?? null, H: got.H ?? null, wallIndex: currentWall ?? 0 });
      lastItem = 'opening';
    }
  }

  const questions = [];
  walls.forEach((w, i) => {
    if (w.L === null) questions.push(`ما طول الجدار ${i + 1}؟`);
    if (w.H === null) questions.push(`ما ارتفاع الجدار ${i + 1}؟`);
  });
  openings.forEach((o, i) => {
    const name = o.kind === 'door' ? 'الباب' : 'الشباك';
    if (o.W === null) questions.push(`ما عرض ${name} رقم ${i + 1}؟`);
    if (o.H === null) questions.push(`ما ارتفاع ${name} رقم ${i + 1}؟`);
  });
  if (!walls.length && !openings.length) questions.push('لم أجد جداراً أو فتحات في النص. ما الأبعاد؟');
  return { walls, openings, unparsed, questions };
}

// Computes net wall areas. Refuses to compute anything that still has a missing dimension.
export function wallsFromParsed(parsed) {
  if (parsed.questions.length) {
    return { ok: false, questions: parsed.questions, results: [] };
  }
  const results = parsed.walls.map((w, wi) => {
    const ownOpenings = parsed.openings
      .filter((o) => o.wallIndex === wi)
      .map((o) => ({ L: o.W, W: o.H, count: o.count }));
    const copies = Math.max(1, w.count || 1);
    const row = measureRow({
      basis: 'area', shape: 'rect', dims: { L: w.L, W: w.H }, reps: copies, openings: ownOpenings, wastePct: 0,
    });
    return {
      wall: wi + 1, L: w.L, H: w.H, copies,
      gross: row.gross, deductions: row.deductions, net: row.net,
      openings: ownOpenings, steps: row.steps, warnings: row.warnings,
    };
  });
  return { ok: true, questions: [], results, totalNet: results.reduce((s, r) => s + r.net, 0) };
}
