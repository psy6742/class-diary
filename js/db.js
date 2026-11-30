/* ══════════════════════════════════════════════════════════════
   db.js — IndexedDB 한 칸짜리 저장소
   · 앱의 모든 기록은 이 기기의 IndexedDB에 남는다.
   · 학년도별로 'year:2026' 처럼 키를 나누고, 설정은 'settings'.
   ══════════════════════════════════════════════════════════════ */

const NAME = 'class-diary';
const VERSION = 1;
const STORE = 'kv';

let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) { reject(new Error('이 브라우저에서는 기록 저장(IndexedDB)을 쓸 수 없습니다.')); return; }
    const req = indexedDB.open(NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('기록 저장소를 열지 못했습니다.'));
    req.onblocked = () => reject(new Error('다른 탭이 기록 저장소를 잡고 있습니다.'));
  });
  return dbp;
}

function tx(mode) {
  return open().then(db => db.transaction(STORE, mode).objectStore(STORE));
}

export async function dbGet(key) {
  const st = await tx('readonly');
  return new Promise((resolve, reject) => {
    const r = st.get(key);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

export async function dbSet(key, value) {
  const st = await tx('readwrite');
  return new Promise((resolve, reject) => {
    const r = st.put(value, key);
    r.onsuccess = () => resolve(true);
    r.onerror = () => reject(r.error);
  });
}

export async function dbDel(key) {
  const st = await tx('readwrite');
  return new Promise((resolve, reject) => {
    const r = st.delete(key);
    r.onsuccess = () => resolve(true);
    r.onerror = () => reject(r.error);
  });
}

export async function dbKeys() {
  const st = await tx('readonly');
  return new Promise((resolve, reject) => {
    const r = st.getAllKeys();
    r.onsuccess = () => resolve(r.result || []);
    r.onerror = () => reject(r.error);
  });
}

export async function dbAll() {
  const st = await tx('readonly');
  return new Promise((resolve, reject) => {
    const keysReq = st.getAllKeys();
    keysReq.onsuccess = () => {
      const keys = keysReq.result || [];
      const out = {};
      let left = keys.length;
      if (!left) return resolve(out);
      keys.forEach(k => {
        const g = st.get(k);
        g.onsuccess = () => { out[k] = g.result; if (--left === 0) resolve(out); };
        g.onerror = () => reject(g.error);
      });
    };
    keysReq.onerror = () => reject(keysReq.error);
  });
}

export async function dbClear() {
  const st = await tx('readwrite');
  return new Promise((resolve, reject) => {
    const r = st.clear();
    r.onsuccess = () => resolve(true);
    r.onerror = () => reject(r.error);
  });
}

/** 저장 공간 사용량(가능한 경우) */
export async function usage() {
  try {
    if (navigator.storage && navigator.storage.estimate) {
      const u = await navigator.storage.estimate();
      return { usage: u.usage || 0, quota: u.quota || 0 };
    }
  } catch (e) { /* 무시 */ }
  return null;
}
