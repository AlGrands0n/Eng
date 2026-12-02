// Cross-record logic: project statistics, BOQ progress, costs, suggestions for forms.
// Reads from IndexedDB and uses the pure calculations in calc.js.

import { S, list, getOne } from './db.js';
import { isNum, timeProgressPct, BASIS_UNIT } from './calc.js';
import { todayISO } from './ui.js';

export const PROJECT_CATEGORIES = [
  'سكني', 'تجاري', 'صناعي', 'بنية تحتية', 'طرق', 'جسور', 'ترميم', 'صيانة', 'تشطيب', 'تنسيق حدائق', 'مخصص',
];
export const PROJECT_STATUS = [['active', 'نشط'], ['paused', 'متوقف'], ['completed', 'منجز'], ['archived', 'مؤرشف']];
export const COST_CATEGORIES = ['مواد', 'عمالة', 'معدات', 'نقل', 'مصاريف أخرى'];
export const WORK_CATEGORIES = [
  'أعمال ترابية', 'خرسانة', 'حديد تسليح', 'شدات', 'بناء', 'بياض', 'تشطيبات',
  'سباكة', 'كهرباء', 'طرق وبنية تحتية', 'تنسيق خارجي',
];
export const BOQ_UNITS = ['م', 'م²', 'م³', 'مم', 'كغ', 'طن', 'قطعة', 'طقم', 'كيس', 'لتر'];
export const UNIT_SYMBOL = BASIS_UNIT;

const num = (v) => (isNum(v) ? v : 0);
const sum = (arr) => arr.reduce((s, v) => s + v, 0);

export async function projectsAll({ includeArchived = false } = {}) {
  const rows = await list(S.projects);
  return rows
    .filter((p) => includeArchived || p.status !== 'archived')
    .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ar'));
}

// BOQ rows with progress. asOf limits executed quantities to logs dated on or before that day.
export async function boqRows(projectId, asOf = null) {
  const day = asOf || todayISO();
  const [items, meas] = await Promise.all([list(S.boq), list(S.measurements)]);
  const linked = meas.filter((m) => m.projectId === projectId && m.boqId);
  return items
    .filter((i) => i.projectId === projectId)
    .sort((a, b) => String(a.itemNo || '').localeCompare(String(b.itemNo || ''), 'en', { numeric: true }))
    .map((it) => {
      const logs = it.progressLog || [];
      const unitPrice = num(it.unitPrice);
      const planned = num(it.contractQty) + num(it.variationQty);
      const cum = sum(logs.filter((l) => l.date <= day).map((l) => num(l.qty)));
      const today = sum(logs.filter((l) => l.date === day).map((l) => num(l.qty)));
      const measured = sum(linked.filter((m) => m.boqId === it.id && m.unit === it.unit).map((m) => num(m.final)));
      return {
        ...it,
        unitPrice,
        planned,
        cum,
        today,
        prev: cum - today,
        remaining: planned - cum,
        measured,
        pct: planned > 0 ? (cum / planned) * 100 : null,
        contractValue: num(it.contractQty) * unitPrice,
        plannedValue: planned * unitPrice,
        value: cum * unitPrice,
      };
    });
}

export function boqTotals(rows) {
  const contract = sum(rows.map((r) => r.contractValue));
  const revised = sum(rows.map((r) => r.plannedValue));
  const executed = sum(rows.map((r) => r.value));
  return {
    contract,
    revised,
    executed,
    physicalPct: revised > 0 ? (executed / revised) * 100 : null,
    count: rows.length,
    done: rows.filter((r) => r.pct !== null && r.pct >= 100).length,
  };
}

export async function cumulativeWorkValue(projectId, asOf = null) {
  return boqTotals(await boqRows(projectId, asOf)).executed;
}

export async function projectStats(projectId) {
  const [rows, costs, obs, insp, meas, project] = await Promise.all([
    boqRows(projectId),
    list(S.costs),
    list(S.observations),
    list(S.inspections),
    list(S.measurements),
    getOne(S.projects, projectId),
  ]);
  const totals = boqTotals(rows);
  const pc = costs.filter((c) => c.projectId === projectId);
  return {
    project,
    progressPct: totals.physicalPct,
    timePct: timeProgressPct(project?.startDate, project?.endDate, todayISO()),
    estimatedCost: totals.revised,
    actualCost: sum(pc.map((c) => num(c.actual))),
    plannedCost: sum(pc.map((c) => num(c.planned))),
    openObs: obs.filter((o) => o.projectId === projectId && o.status !== 'closed').length,
    pendingInsp: insp.filter((i) => i.projectId === projectId && i.status === 'pending').length,
    volume: sum(meas.filter((m) => m.projectId === projectId && m.unit === 'م³' && m.aggregatable !== false).map((m) => num(m.final))),
    measCount: meas.filter((m) => m.projectId === projectId).length,
    boqCount: rows.length,
    executedValue: totals.executed,
  };
}

export async function dashboardStats() {
  const projects = await projectsAll();
  const stats = {};
  for (const p of projects) stats[p.id] = await projectStats(p.id);
  const active = projects.filter((p) => p.status === 'active');
  const today = todayISO();
  const [diary, insp, obs, tasks] = await Promise.all([
    list(S.diary), list(S.inspections), list(S.observations), list(S.tasks),
  ]);
  const progressVals = active.map((p) => stats[p.id]?.progressPct).filter(isNum);
  return {
    projects,
    stats,
    activeCount: active.length,
    todayVisits: diary.filter((d) => d.date === today).length,
    pendingInsp: insp.filter((i) => i.status === 'pending').length,
    openObs: obs.filter((o) => o.status !== 'closed').length,
    pendingTasks: tasks.filter((t) => !t.done).length,
    estimated: sum(Object.values(stats).map((s) => s.estimatedCost)),
    actual: sum(Object.values(stats).map((s) => s.actualCost)),
    completion: progressVals.length ? sum(progressVals) / progressVals.length : null,
  };
}

const ACTIVITY_STORES = [
  [S.measurements, (r) => r.description || r.category || 'قياس'],
  [S.boq, (r) => `${r.itemNo || ''} ${r.description || ''}`.trim()],
  [S.diary, (r) => r.activities || `زيارة ${r.date || ''}`],
  [S.observations, (r) => r.description || 'ملاحظة'],
  [S.notes, (r) => r.title || 'ملاحظة'],
  [S.calcs, (r) => r.title || 'حساب'],
  [S.costs, (r) => r.description || 'تكلفة'],
  [S.certificates, (r) => `مستخلص رقم ${r.number || ''}`.trim()],
  [S.photos, (r) => r.caption || 'صورة'],
];

export async function recentActivity(limit = 10) {
  const groups = await Promise.all(ACTIVITY_STORES.map(async ([store, title]) => {
    const rows = await list(store);
    return rows.slice(0, limit).map((r) => ({ store, id: r.id, title: title(r), at: r.updatedAt }));
  }));
  return groups.flat().sort((a, b) => (b.at || '').localeCompare(a.at || '')).slice(0, limit);
}

export async function locationSuggestions(projectId) {
  const meas = (await list(S.measurements)).filter((m) => m.projectId === projectId);
  const pick = (k) => [...new Set(meas.map((m) => m[k]).filter(Boolean))];
  return { building: pick('building'), floor: pick('floor'), zone: pick('zone'), room: pick('room') };
}

export async function categorySuggestions() {
  const meas = await list(S.measurements);
  return [...new Set([...WORK_CATEGORIES, ...meas.map((m) => m.category).filter(Boolean)])];
}

export function costTotals(costs) {
  const byCat = {};
  for (const c of costs) {
    const k = c.category || 'أخرى';
    byCat[k] ||= { planned: 0, actual: 0 };
    byCat[k].planned += num(c.planned);
    byCat[k].actual += num(c.actual);
  }
  const planned = sum(costs.map((c) => num(c.planned)));
  const actual = sum(costs.map((c) => num(c.actual)));
  return { byCat, planned, actual, variance: actual - planned };
}
