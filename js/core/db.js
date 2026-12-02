// IndexedDB persistence. Every record is a plain object with id, createdAt, updatedAt.
// Deletion is soft (deletedAt) so nothing is lost by accident; purge is an explicit action.
// Edits to key records keep the previous version in the `revisions` store.

const DB_NAME = 'bena-ak-engineer';
const DB_VERSION = 1;
const SCHEMA = 1;

export const S = Object.freeze({
  projects: 'projects',
  measurements: 'measurements',
  boq: 'boq',
  materials: 'materials',
  estimates: 'estimates',
  diary: 'diary',
  observations: 'observations',
  inspections: 'inspections',
  templates: 'templates',
  photos: 'photos',
  costs: 'costs',
  certificates: 'certificates',
  notes: 'notes',
  tasks: 'tasks',
  calcs: 'calcs',
  revisions: 'revisions',
});
const STORE_NAMES = Object.values(S);
const REVISIONED = new Set([S.projects, S.measurements, S.boq, S.estimates, S.certificates]);

const nowIso = () => new Date().toISOString();

export function newId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

let dbPromise = null;
function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      if (!globalThis.indexedDB) {
        reject(new Error('IndexedDB غير متاح في هذا المتصفح'));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const name of STORE_NAMES) {
          if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

function tx(storeName, mode, work) {
  return openDb().then((db) => new Promise((resolve, reject) => {
    const t = db.transaction(storeName, mode);
    const os = t.objectStore(storeName);
    let out;
    const req = work(os);
    if (req) req.onsuccess = () => { out = req.result; };
    t.oncomplete = () => resolve(out);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('أُلغيت المعاملة'));
  }));
}

function writeMany(storeName, records) {
  return openDb().then((db) => new Promise((resolve, reject) => {
    const t = db.transaction(storeName, 'readwrite');
    const os = t.objectStore(storeName);
    for (const r of records) os.put(r);
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('أُلغيت المعاملة'));
  }));
}

const byUpdatedDesc = (a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || '');

export async function getOne(store, id) {
  if (!id) return null;
  return (await tx(store, 'readonly', (os) => os.get(id))) ?? null;
}

export async function list(store, { includeDeleted = false } = {}) {
  const all = (await tx(store, 'readonly', (os) => os.getAll())) || [];
  return all.filter((r) => includeDeleted || !r.deletedAt).sort(byUpdatedDesc);
}

export async function save(store, record, { revision = true } = {}) {
  const at = nowIso();
  const prev = record.id ? await getOne(store, record.id) : null;
  const rec = { ...record, id: record.id || newId(), createdAt: record.createdAt || at, updatedAt: at };
  if (prev && revision && REVISIONED.has(store)) {
    await tx(S.revisions, 'readwrite', (os) => os.put({ id: newId(), store, recordId: rec.id, at, snapshot: prev }));
  }
  await tx(store, 'readwrite', (os) => os.put(rec));
  return rec;
}

export const softDelete = async (store, id) => {
  const r = await getOne(store, id);
  if (!r) return null;
  return save(store, { ...r, deletedAt: nowIso() });
};

export async function restoreRecord(store, id) {
  const r = await getOne(store, id);
  if (!r) return null;
  const { deletedAt, ...rest } = r;
  return save(store, rest);
}

export const purgeRecord = (store, id) => tx(store, 'readwrite', (os) => os.delete(id));

export async function revisionsFor(recordId) {
  const all = (await tx(S.revisions, 'readonly', (os) => os.getAll())) || [];
  return all.filter((r) => r.recordId === recordId).sort((a, b) => (b.at || '').localeCompare(a.at || ''));
}

export async function listDeleted() {
  const out = [];
  for (const store of STORE_NAMES) {
    if (store === S.revisions) continue;
    const rows = (await list(store, { includeDeleted: true })).filter((r) => r.deletedAt);
    for (const row of rows) out.push({ store, record: row });
  }
  return out.sort((a, b) => (b.record.deletedAt || '').localeCompare(a.record.deletedAt || ''));
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(fr.result);
    fr.onerror = () => reject(fr.error);
    fr.readAsDataURL(blob);
  });
}

function dataUrlToBlob(url) {
  const [head, body] = url.split(',');
  const mime = /data:([^;]+)/.exec(head)?.[1] || 'application/octet-stream';
  const bin = atob(body);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

export async function exportAll() {
  const data = {};
  const counts = {};
  for (const name of STORE_NAMES) {
    const rows = (await tx(name, 'readonly', (os) => os.getAll())) || [];
    data[name] = [];
    for (const row of rows) {
      if (row.blob instanceof Blob) {
        const { blob, ...rest } = row;
        data[name].push({ ...rest, blobDataUrl: await blobToDataUrl(blob) });
      } else {
        data[name].push(row);
      }
    }
    counts[name] = data[name].length;
  }
  return { app: 'bena-ak-engineer', schema: SCHEMA, exportedAt: nowIso(), counts, data };
}

export function validateBackup(payload) {
  const problems = [];
  if (!payload || typeof payload !== 'object') return ['الملف ليس JSON صالحاً'];
  if (payload.app !== 'bena-ak-engineer') problems.push("الملف ليس نسخة احتياطية من BENA'AK ENGINEER");
  if (payload.schema !== SCHEMA) problems.push('إصدار النسخة غير مدعوم');
  if (!payload.data || typeof payload.data !== 'object') problems.push('لا توجد بيانات في الملف');
  for (const name of STORE_NAMES) {
    const rows = payload.data?.[name];
    if (rows !== undefined && !Array.isArray(rows)) problems.push(`الجدول ${name} غير صالح`);
  }
  return problems;
}

// mode: 'merge' keeps the newer copy of each record (duplicates are skipped); 'replace' wipes first.
export async function importAll(payload, { mode = 'merge' } = {}) {
  const problems = validateBackup(payload);
  if (problems.length) throw new Error(problems.join('؛ '));
  const result = { added: 0, updated: 0, skipped: 0, invalid: 0 };
  if (mode === 'replace') {
    for (const name of STORE_NAMES) await tx(name, 'readwrite', (os) => os.clear());
  }
  for (const name of STORE_NAMES) {
    const incoming = payload.data[name] || [];
    const local = new Map();
    if (mode !== 'replace') {
      for (const r of (await tx(name, 'readonly', (os) => os.getAll())) || []) local.set(r.id, r);
    }
    const toWrite = [];
    for (const raw of incoming) {
      if (!raw || typeof raw.id !== 'string' || !raw.id) { result.invalid++; continue; }
      let rec = raw;
      if (raw.blobDataUrl) {
        const { blobDataUrl, ...rest } = raw;
        rec = { ...rest, blob: dataUrlToBlob(blobDataUrl) };
      }
      const cur = local.get(rec.id);
      if (cur && (cur.updatedAt || '') >= (rec.updatedAt || '')) { result.skipped++; continue; }
      if (cur) result.updated++; else result.added++;
      toWrite.push(rec);
    }
    if (toWrite.length) await writeMany(name, toWrite);
  }
  return result;
}

export async function integrityReport() {
  const projectIds = new Set((await list(S.projects, { includeDeleted: true })).map((p) => p.id));
  const issues = [];
  const linked = [S.measurements, S.boq, S.diary, S.observations, S.inspections, S.costs, S.photos, S.certificates, S.estimates];
  for (const store of linked) {
    const rows = await list(store);
    const orphans = rows.filter((r) => r.projectId && !projectIds.has(r.projectId)).length;
    if (orphans) issues.push({ store, count: orphans });
  }
  return issues;
}

export async function storageEstimate() {
  if (!navigator.storage?.estimate) return null;
  try {
    return await navigator.storage.estimate();
  } catch {
    return null;
  }
}

export async function wipeAll() {
  for (const name of STORE_NAMES) await tx(name, 'readwrite', (os) => os.clear());
}
