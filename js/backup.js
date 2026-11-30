/* ══════════════════════════════════════════════════════════════
   backup.js — 클라우드 자동 백업 & 실시간 동기화
   · Worker: cloud-backup (Cloudflare Worker + KV)
   · 변경이 생기면 2초 뒤 한 번 올리고(몰아서), 5초마다 가벼운 버전(meta)만 확인한다.
   · 다른 기기가 올린 새 버전이 보이면 그대로 받아 화면에 반영한다.
   ══════════════════════════════════════════════════════════════ */
import { S, exportObject, importObject, touch } from './store.js';

export const B = {
  status: 'idle',        // idle | pushing | pulling | ok | error | off
  message: '',
  lastRev: '',
  lastAt: '',
  lastError: '',
  remoteRev: '',
  remoteAt: '',
  busy: false,
  size: 0,
};

let debounceTimer = null;
let pollTimer = null;
let started = false;
let onRemoteApplied = null;

export function cfg() {
  if (!S.settings.backup) S.settings.backup = { url: '', code: '', auto: true, sync: true, lastRev: '', lastAt: '' };
  return S.settings.backup;
}
export function isConfigured() {
  return !!(String(cfg().url || '').trim() && String(cfg().code || '').trim());
}
export function setRemoteHandler(fn) { onRemoteApplied = fn; }

function base() {
  return String(cfg().url || '').trim()
    .replace(/\/+$/, '')
    .replace(/\/backup$/i, '');   // …/backup 까지 붙여 넣어도 한 번만 붙는다
}
function headers() { return { 'Content-Type': 'application/json', 'X-Backup-Code': String(cfg().code || '') }; }

export function statusText() {
  if (!isConfigured()) return '백업 코드를 넣으면 자동으로 저장됩니다';
  if (B.status === 'error') return '백업 오류 — ' + (B.lastError || '확인 필요');
  if (B.status === 'pushing') return '클라우드에 저장하는 중…';
  if (B.status === 'pulling') return '클라우드에서 받는 중…';
  if (B.lastAt) return '마지막 백업 ' + lastAtLabel();
  return '아직 백업한 적 없음';
}
function lastAtLabel() {
  const t = new Date(B.lastAt || cfg().lastAt || 0);
  if (!t.getTime()) return '';
  return `${t.getMonth() + 1}/${t.getDate()} ${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`;
}

/* ───────── 올리기 ───────── */
export function scheduleBackup() {
  if (!isConfigured() || !cfg().auto) { B.status = isConfigured() ? 'off' : 'idle'; return; }
  B.status = 'idle';
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => { pushNow(false); }, 2000);
}

export async function pushNow(manual = false) {
  if (!isConfigured()) {
    if (manual) throw new Error('설정에서 클라우드 백업 주소와 백업 코드를 먼저 넣어 주세요.');
    return null;
  }
  if (B.busy) return null;
  B.busy = true;
  B.status = 'pushing';
  try {
    const payload = await exportObject();
    const text = JSON.stringify(payload);
    B.size = text.length;
    const y = payload.years[payload.settings.year] || {};
    const summary = `${payload.settings.className || ''} ${payload.settings.year}학년도 · 학생 ${(y.students || []).length}명 · ${new Date().toLocaleString('ko-KR')}`;
    const res = await fetch(base() + '/backup?app=class-diary', {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ savedAt: new Date().toISOString(), summary, payload }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data || data.ok === false) {
      throw new Error(errorText(res.status, data));
    }
    B.lastRev = data.rev || '';
    B.lastAt = new Date().toISOString();
    B.lastError = '';
    B.status = 'ok';
    cfg().lastRev = B.lastRev;
    cfg().lastAt = B.lastAt;
    touch({ silent: true, backup: false });
    return data;
  } catch (e) {
    B.status = 'error';
    B.lastError = e.message || String(e);
    console.warn('backup push failed', e);
    if (manual) throw e;
    return null;
  } finally {
    B.busy = false;
  }
}

function errorText(status, data) {
  const code = data && data.error;
  if (status === 401 || code === 'unauthorized') return '백업 코드가 맞지 않습니다 (설정에서 확인)';
  if (code === 'too_large') return '자료가 너무 커서 올리지 못했습니다';
  if (code === 'bad_app') return '백업 서버가 학급일지를 아직 모릅니다 — Worker를 v2로 올려 주세요';
  if (status === 404) return '백업 주소를 찾지 못했습니다 (Worker 주소 확인)';
  return `백업 서버 오류 (${status}${code ? ' · ' + code : ''})`;
}

/* ───────── 내려받기 ───────── */
export async function pullNow(manual = false) {
  if (!isConfigured()) {
    if (manual) throw new Error('설정에서 클라우드 백업 주소와 백업 코드를 먼저 넣어 주세요.');
    return null;
  }
  B.busy = true;
  B.status = 'pulling';
  try {
    const res = await fetch(base() + '/backup?app=class-diary', { headers: headers() });
    const data = await res.json().catch(() => null);
    if (res.status === 404) { B.status = 'ok'; return null; }
    if (!res.ok || !data || data.ok === false) throw new Error(errorText(res.status, data));
    if (!data.payload) { B.status = 'ok'; return null; }
    await importObject(data.payload);
    B.lastRev = data.rev || '';
    B.remoteRev = B.lastRev;
    B.lastAt = data.savedAt || new Date().toISOString();
    B.status = 'ok';
    B.lastError = '';
    cfg().lastRev = B.lastRev;
    cfg().lastAt = B.lastAt;
    if (onRemoteApplied) onRemoteApplied();
    return data;
  } catch (e) {
    B.status = 'error';
    B.lastError = e.message || String(e);
    if (manual) throw e;
    return null;
  } finally {
    B.busy = false;
  }
}

/* ───────── 가벼운 버전 확인 ───────── */
export async function metaCheck() {
  if (!isConfigured()) return null;
  const res = await fetch(base() + '/backup?app=class-diary&meta=1', { headers: headers() });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data || data.ok === false) {
    if (res.status === 404) return { ok: true, empty: true };
    throw new Error(errorText(res.status, data));
  }
  B.remoteRev = data.rev || '';
  B.remoteAt = data.savedAt || '';
  return data;
}

/* ───────── 실시간 동기화 ───────── */
export function startSync() {
  stopSync();
  if (!isConfigured() || !cfg().sync) { B.status = isConfigured() ? 'off' : 'idle'; return; }
  started = true;
  pollTimer = setInterval(tick, 5000);
  setTimeout(tick, 1200);
}
export function stopSync() {
  started = false;
  if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
}
export function isSyncing() { return started; }

let ticking = false;
async function tick() {
  if (!started || B.busy || ticking) return;
  if (document.hidden) return;
  /* 입력 중이거나 창을 열어 둔 동안에는 받아오지 않는다 (쓰던 글이 지워지지 않게) */
  const ae = document.activeElement;
  const typing = ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName);
  if (typing || document.querySelector('.modal-bg')) return;
  if (!isConfigured() || !cfg().sync) return;
  ticking = true;
  try {
    const meta = await metaCheck();
    if (meta && meta.empty) return;
    if (!meta || !meta.rev) return;
    if (meta.rev === B.lastRev) return;
    // 다른 기기의 새 버전 → 받아서 반영
    await pullNow(false);
  } catch (e) {
    B.lastError = e.message || String(e);
    B.status = 'error';
  } finally {
    ticking = false;
  }
}

export function onVisible() {
  if (started) { tick(); }
}
