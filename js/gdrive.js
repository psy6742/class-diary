/* ══════════════════════════════════════════════════════════════
   gdrive.js — ☁️ 구글 드라이브 날짜별 백업 (v1.6.0)

   · 통합 Apps Script 웹앱과 이야기한다
       GET  ?action=health      연결 확인
       GET  ?action=drive_meta  드라이브 최신본의 rev·시각·요약
       GET  ?action=drive_list  쌓인 날짜별 파일 목록
       GET  ?action=drive_load  고른 파일(또는 최신본) 받기
       POST { action:'drive_save', … }  (Content-Type: text/plain — CORS 미리보내기 없이)
   · 설정(웹 앱 URL·백업 코드·자동 백업 주기·마지막 rev)은 이 기기의
     localStorage 'classDiary.googleDriveBackup.v1' 에만 둔다.
     백업 payload(exportObject) 에는 싣지 않는다 — 공개 저장소·공유 백업에 코드가 새지 않게.
   · 덮어쓰기 잠금: 올릴 때 이 기기가 마지막으로 안 rev(expectedRev)를 함께 보내고,
     드라이브에 더 새로운 백업이 있으면 서버가 conflict 로 막는다. 그때는 올리지 않고
     안내 창을 띄운다(이 기기 기록을 safety 사본으로 남긴 뒤 최신본을 받아온다).
   · 날짜 골라 복원: 먼저 지금 기록을 kind:'safety' 로 남기고, 고른 파일을 받아 importObject.
   ══════════════════════════════════════════════════════════════ */
import { S, exportObject, exportObjectNow, importObject, ensureSettingsSchema, photosAllCached, workFilesAllCached } from './store.js';
import { openModal, toast, confirmDlg } from './ui.js';
import { esc, bytesLabel } from './util.js';

const LS_KEY = 'classDiary.googleDriveBackup.v1';
const APP = 'class-diary';
export const INTERVALS = [10, 30, 60, 0];       // 분 · 0 = 끄기
export const SAFETY_KEEP = 3;                    // v1.7.9 — before-restore 안전 사본은 최근 3개만 유지

export const G = {
  status: 'idle',        // idle | ok | pushing | loading | error | conflict | off
  message: '',
  lastError: '',
  lastRev: 0,
  busy: false,
  conflict: null,        // 서버가 알려 준 최신본 meta
  pendingMeta: null,     // 앱을 열 때 받아 둔 '더 새 백업' 안내
  pruneSupported: null,  // v1.7.9 — 서버(Apps Script)가 안전 사본 정리(drive_prune_safety)를 아는지 (null = 아직 모름)
  pruneTrashed: 0,       // 마지막 정리로 휴지통으로 보낸 사본 수
  pruneError: '',
};

let C = null;
let dirty = false;
let timer = null;
/* v1.8.2 — 배터리: 화면이 백그라운드(document.hidden)인 동안은 자동 백업 시계를 멈추고,
   돌아오면 다시 켠다 */
function watchVisibility() {
  if (typeof document === 'undefined' || watchVisibility._bound) return;
  watchVisibility._bound = true;
  document.addEventListener('visibilitychange', () => {
    if (!started) return;
    if (document.hidden) { if (timer) { clearInterval(timer); timer = null; } }
    else if (!timer) { timer = setInterval(tick, 20000); }
  });
}
let started = false;
let ticking = false;
let onApplied = null;

/* ───────── 설정 (localStorage 별도 키) ───────── */
export function cfg() {
  if (C) return C;
  let o = null;
  try { o = JSON.parse(localStorage.getItem(LS_KEY) || 'null'); } catch (e) { o = null; }
  if (!o || typeof o !== 'object') o = {};
  C = {
    url: String(o.url || ''),
    code: String(o.code || ''),
    interval: INTERVALS.includes(Number(o.interval)) ? Number(o.interval) : 60,
    lastRev: Number(o.lastRev || 0),
    lastAt: String(o.lastAt || ''),
    lastFileName: String(o.lastFileName || ''),
    lastSentAt: Number(o.lastSentAt || 0),
  };
  return C;
}
function saveCfg() {
  try { localStorage.setItem(LS_KEY, JSON.stringify(cfg())); } catch (e) { /* 저장 못 해도 동작 */ }
}
export function setCfg(patch) {
  Object.assign(cfg(), patch || {});
  saveCfg();
  G.lastRev = Number(cfg().lastRev || 0);
  return cfg();
}
export function isConfigured() {
  const c = cfg();
  return !!(String(c.url).trim() && String(c.code).trim());
}
export function intervalMin() { return Number(cfg().interval) || 0; }
export function setAppliedHandler(fn) { onApplied = fn; }

/* ───────── 주소·요청 ───────── */
function baseUrl() {
  let s = String(cfg().url || '').trim();
  s = s.replace(/[?#].*$/, '').replace(/\/+$/, '');   // ?action=…·끝 슬래시가 붙어 와도 한 번만
  return s;
}
function getUrl(params) {
  const q = Object.assign({ code: String(cfg().code || '') }, params);
  const qs = Object.keys(q)
    .map(k => `${encodeURIComponent(k)}=${encodeURIComponent(q[k])}`)
    .join('&');
  return baseUrl() + '?' + qs;
}

function errText(d) {
  const code = d && d.error;
  if (code === 'unauthorized') return '백업 코드가 맞지 않습니다 (Apps Script 의 BACKUP_CODE 확인)';
  if (code === 'unknown_action') return '웹 앱이 이 기능을 모릅니다 — 통합 백업 스크립트를 새로 배포해 주세요';
  if (code === 'invalid_json') return '그 백업 파일을 읽지 못했습니다';
  if (code === 'conflict') return '다른 기기에 더 최신 백업이 있어 덮어쓰기를 막았어요';
  return '드라이브 백업 오류' + (code ? ' — ' + code : '');
}

async function parse(res) {
  const raw = await res.text();
  if (!res.ok) {
    if (/<html/i.test(raw)) throw new Error(`웹 앱이 HTML 로 답했습니다 (${res.status}) — 배포 주소·접근 권한(모든 사용자)을 확인해 주세요`);
    throw new Error('드라이브 백업 서버 오류 (' + res.status + ')');
  }
  let data = null;
  try { data = JSON.parse(raw); } catch (e) { data = null; }
  if (!data) {
    if (/<html/i.test(raw)) throw new Error('웹 앱이 HTML 로 답했습니다 — 배포 주소·접근 권한(모든 사용자)을 확인해 주세요');
    throw new Error('웹 앱의 답을 읽지 못했습니다');
  }
  return data;
}

function niceError(e) {
  const m = (e && e.message) ? e.message : String(e);
  if (/Failed to fetch|NetworkError|Load failed|ERR_/i.test(m)) return '드라이브에 연결하지 못했습니다 — 인터넷과 웹 앱 주소를 확인해 주세요';
  if (/timeout|timed out/i.test(m)) return '드라이브 응답이 늦습니다 — 잠시 뒤 다시 해 보세요';
  return m;
}
async function waitIdle(maxMs = 12000) {
  const t0 = Date.now();
  while (G.busy && Date.now() - t0 < maxMs) await new Promise(r => setTimeout(r, 150));
}

async function getJSON(params) {
  if (!isConfigured()) throw new Error('웹 앱 URL 과 백업 코드를 먼저 넣어 주세요.');
  let res;
  try {
    res = await fetch(getUrl(params), { method: 'GET', cache: 'no-store', redirect: 'follow' });
  } catch (e) { throw new Error(niceError(e)); }
  const data = await parse(res);
  if (data.ok === false) throw new Error(errText(data));
  return data;
}

async function postJSON(body, opts = {}) {
  const text = JSON.stringify(body);
  let res;
  try {
    res = await fetch(baseUrl(), {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: text,
      redirect: 'follow',
      keepalive: !!opts.keepalive,
    });
  } catch (e) { throw new Error(niceError(e)); }
  return parse(res);
}

/* v1.7.9 — 안전 사본(before-restore) 정리 요청 — 최근 3개 넘는 오래된 사본을 서버가 휴지통으로 옮긴다
   · 옛 Apps Script 에는 이 기능이 없어 unknown_action 으로 답한다 → 조용히 표시만 남기고 계속 쓴다
   · 사본 저장 자체는 성공한 것이므로 정리 실패가 저장 결과를 가리지 않는다 */
async function getJSONSoft(params) {
  if (!isConfigured()) return null;
  let res;
  try {
    res = await fetch(getUrl(params), { method: 'GET', cache: 'no-store', redirect: 'follow' });
    return await parse(res);
  } catch (e) {
    return { ok: false, error: 'network', message: e.message || String(e) };
  }
}
export async function pruneSafety(keep = SAFETY_KEEP) {
  const k = Math.max(1, Math.min(50, Number(keep) || SAFETY_KEEP));
  const d = await getJSONSoft({ action: 'drive_prune_safety', app: APP, keep: String(k) });
  if (d && d.ok === true) {
    G.pruneSupported = true;
    G.pruneTrashed = Number(d.trashed || 0);
    G.pruneError = '';
    return d;
  }
  G.pruneTrashed = 0;
  G.pruneError = d && d.error ? String(d.error) : 'unknown';
  if (d && d.error === 'unknown_action') G.pruneSupported = false;
  return null;
}

/* ───────── 서버에 묻기 ───────── */
export async function health() {
  return getJSON({ action: 'health' });
}
export async function meta() {
  const d = await getJSON({ action: 'drive_meta', app: APP });
  if (!d.exists) return { ok: true, exists: false, rev: 0, savedAt: 0, summary: '', fileName: '' };
  return d;
}
export async function list() {
  const d = await getJSON({ action: 'drive_list', app: APP });
  return Array.isArray(d.items) ? d.items : [];
}
export async function loadFile(fileId) {
  const d = await getJSON({ action: 'drive_load', app: APP, fileId: fileId || 'latest' });
  if (!d.exists) throw new Error('드라이브에 그 백업 파일이 없습니다');
  if (!d.payload) throw new Error('그 백업 파일에 기록이 없습니다');
  return d;
}

/* ───────── 올리기 ───────── */
function summaryOf(payload) {
  try {
    const y = payload.years[payload.settings.year] || {};
    return `${payload.settings.className || ''} ${payload.settings.year}학년도 · 학생 ${(y.students || []).length}명 · ${new Date().toLocaleString('ko-KR')}`;
  } catch (e) { return new Date().toLocaleString('ko-KR'); }
}

export async function saveNow(opts = {}) {
  const kind = opts.kind || 'daily';
  const manual = !!opts.manual;
  if (!isConfigured()) {
    if (manual) throw new Error('웹 앱 URL 과 백업 코드를 먼저 넣어 주세요.');
    return null;
  }
  if (G.busy) {
    if (kind === 'safety' || manual) await waitIdle();
    if (G.busy) return null;
  }
  G.busy = true;
  if (manual) G.status = 'pushing';
  try {
    const payload = await exportObject();
    const body = {
      action: 'drive_save', code: String(cfg().code || ''), app: APP, kind,
      expectedRev: Number(cfg().lastRev || 0),
      summary: summaryOf(payload), payload,
    };
    if (opts.force) body.force = true;
    if (kind === 'safety') body.keepSafety = SAFETY_KEEP;    // v1.7.9 — 새 스크립트는 저장 뒤 바로 정리한다
    const data = await postJSON(body);

    if (data.ok === false && data.error === 'conflict') {
      G.status = 'conflict';
      G.conflict = data.latestMeta || null;
      if (!opts.silentConflict) showConflictDialog(G.conflict);
      return { ok: false, conflict: true, latestMeta: G.conflict };
    }
    if (data.ok === false) throw new Error(errText(data));

    G.status = 'ok';
    G.lastError = '';
    if (kind === 'daily') {
      dirty = false;
      setCfg({
        lastRev: Number(data.rev || 0),
        lastAt: new Date().toISOString(),
        lastFileName: String(data.fileName || ''),
        lastSentAt: Date.now(),
      });
    }
    /* v1.7.9 — 안전 사본(before-restore)을 남겼으면 최근 3개 초과분 정리를 요청한다
       · 새 스크립트는 drive_save 응답에 pruned 숫자를 함께 돌려준다 (이미 정리됨)
       · 옛 스크립트는 pruned 가 없다 → drive_prune_safety 를 불러 본다 (unknown_action 이면 그냥 둔다) */
    if (kind === 'safety') {
      if (typeof data.pruned === 'number') {
        G.pruneSupported = true;
        G.pruneTrashed = Number(data.pruned || 0);
      } else {
        await pruneSafety(SAFETY_KEEP);
      }
    }
    return data;
  } catch (e) {
    G.status = 'error';
    G.lastError = e.message || String(e);
    if (manual) throw e;
    console.warn('드라이브 백업 실패', e);
    return null;
  } finally {
    G.busy = false;
  }
}

/* ───────── 받아 반영하기 ───────── */
async function applyRemoteFile(d, source) {
  const payload = d.payload;
  await importObject(payload, { source: source || 'drive' });
  ensureSettingsSchema();                 // 옛 백업이어도 설정 틀을 맞춘다 (importObject 안에서도 부른다)
  setCfg({
    lastRev: Number(d.rev || 0),
    lastAt: new Date().toISOString(),
    lastFileName: String(d.fileName || ''),
    lastSentAt: Date.now(),
  });
  G.status = 'ok';
  G.lastError = '';
  G.conflict = null;
  G.pendingMeta = null;
  dirty = false;
  hideBanner();
  if (typeof onApplied === 'function') {
    try { await onApplied({ source: source || 'drive', file: d }); } catch (e) { console.warn('받은 뒤 화면 정리 실패', e); }
  }
  return d;
}

/** 드라이브 최신본을 받아 이 기기에 반영 (원하면 먼저 이 기기 기록을 safety 로 남긴다) */
export async function pullLatest(opts = {}) {
  if (!isConfigured()) throw new Error('웹 앱 URL 과 백업 코드를 먼저 넣어 주세요.');
  const withSafety = opts.withSafety !== false;
  let safety = null;
  if (withSafety) {
    safety = await saveNow({ kind: 'safety', silentConflict: true });
    if (!safety || safety.ok !== true) {
      throw new Error('지금 이 기기 기록을 드라이브 사본으로 남기지 못해 받아오기를 멈췄습니다 — 연결을 확인해 주세요');
    }
  }
  G.status = 'loading';
  const d = await loadFile('latest');
  await applyRemoteFile(d, 'drive');
  return d;
}

/* ───────── 앱을 열 때: 더 새 백업이 있으면 받아온다 ───────── */
export async function checkBoot() {
  if (!isConfigured()) return null;
  let m = null;
  try {
    m = await meta();
  } catch (e) {
    G.status = 'error';
    G.lastError = e.message || String(e);
    return null;
  }
  if (!m.exists) { G.status = 'ok'; return { exists: false }; }
  if (m.fileName) setCfg({ lastFileName: m.fileName });
  const rev = Number(m.rev || 0);
  const mine = Number(cfg().lastRev || 0);
  if (rev <= mine) { G.lastRev = rev; G.status = 'ok'; return { skipped: true, rev }; }

  /* 이 기기가 마지막 rev 를 모르고(lastRev 0) 기록도 비어 있지 않으면 저절로 덮지 않는다
     — 처음 설정한 기기에 든 진짜 기록을 드라이브의 옛 백업으로 바꿔 버리지 않게, 받아올지 골라 달라고 한다 */
  if (mine === 0 && !localLooksFresh()) {
    showBanner(m, 'unknown');
    return { pending: true, meta: m, reason: 'unknown' };
  }

  // 입력 중이거나 창이 떠 있으면 쓰던 글이 지워지지 않게 안내 배너로 미룬다
  if (busyEditing()) { showBanner(m, 'editing'); return { pending: true, meta: m, reason: 'editing' }; }

  G.status = 'loading';
  try {
    const safe = await safetyCopy();      // 덮기 전에 이 기기 기록을 드라이브 사본으로 남긴다
    if (!safe) { showBanner(m, 'safety'); return { pending: true, meta: m, reason: 'safety' }; }
    const d = await loadFile(m.fileId || 'latest');
    await applyRemoteFile(d, 'drive');
    return { applied: true, rev: Number(d.rev || rev) };
  } catch (e) {
    G.status = 'error';
    G.lastError = e.message || String(e);
    return { error: G.lastError };
  }
}

/** 이 기기에 아직 자기 기록이 없는가(처음 설치·예시 모드) */
function localLooksFresh() {
  try {
    if (S.settings && S.settings.sample) return true;
    const y = (S.years && S.years[S.year]) || null;
    const n = y && Array.isArray(y.students) ? y.students.length : 0;
    return n === 0;
  } catch (e) { return false; }
}

/** 덮어쓰기 전 사본 — 이 기기 기록을 kind:'safety' 로 남긴다. 남겼으면 true */
async function safetyCopy() {
  try {
    const r = await saveNow({ kind: 'safety', silentConflict: true });
    return !!(r && r.ok === true);
  } catch (e) {
    console.warn('받기 전 사본 저장 실패', e);
    return false;
  }
}

function busyEditing() {
  const ae = document.activeElement;
  if (ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) return true;
  return !!document.querySelector('.modal-bg');
}

/* ───────── 안내 배너 (더 새 백업이 있는데 지금 못 받을 때) ───────── */
function fmtTime(ms) {
  const n = Number(ms || 0);
  if (!n) return '';
  const d = new Date(n);
  const p = v => String(v).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
function bannerEl() { return document.getElementById('gdBar'); }
export function showBanner(m, reason) {
  G.pendingMeta = m || null;
  const bar = bannerEl();
  if (!bar) return;
  const tx = bar.querySelector('.gdtx');
  const why = reason === 'unknown'
    ? '이 기기의 마지막 백업 기록이 없어요. 받아올지 골라 주세요'
    : reason === 'safety'
      ? '받기 전 사본을 드라이브에 남기지 못해 미뤘습니다. 연결을 확인해 주세요'
      : '지금 쓰던 글이 지워지지 않게 잠시 미뤘습니다';
  if (tx) {
    tx.innerHTML = `☁️ <b>구글 드라이브에 최신 백업이 있어요</b><span class="gdsub">${esc(fmtTime(m && m.savedAt))}${m && m.summary ? ' · ' + esc(m.summary) : ''} — ${esc(why)}</span>`;
  }
  bar.classList.remove('hidden');
}
export function hideBanner() {
  const bar = bannerEl();
  if (bar) bar.classList.add('hidden');
}
function wireBanner() {
  const bar = bannerEl();
  if (!bar || bar.dataset.wired === '1') return;
  bar.dataset.wired = '1';
  const pull = bar.querySelector('#gdBarPull');
  if (pull) pull.onclick = async () => {
    pull.disabled = true;
    try {
      const d = await pullLatest({ withSafety: true });
      toast(`드라이브 최신 백업(${fmtTime(d.savedAt)})을 받아 반영했습니다`, 'ok');
    } catch (e) {
      toast(e.message, 'err');
    } finally {
      pull.disabled = false;
    }
  };
  const later = bar.querySelector('#gdBarLater');
  if (later) later.onclick = () => { hideBanner(); toast('나중에 설정에서 받아올 수 있습니다'); };
}

/* ───────── 덮어쓰기 잠금 안내 ───────── */
function showConflictDialog(latestMeta) {
  const lm = latestMeta || {};
  openModal({
    key: 'gd-conflict',
    title: '☁️ 덮어쓰기를 막았어요',
    size: 'slim',
    body: `<div style="font-size:12.5px;line-height:1.65;color:var(--t-tx1)">
        다른 기기가 <b>더 최신 백업</b>을 드라이브에 올려 두어서, 이 기기의 기록으로 덮어쓰지 않고 멈췄습니다.
        <div class="small" style="margin-top:8px;line-height:1.6">드라이브 최신본 · ${esc(fmtTime(lm.savedAt) || '시각 모름')}${lm.fileName ? `<br>${esc(lm.fileName)}` : ''}${lm.summary ? `<br>${esc(lm.summary)}` : ''}</div>
      </div>`,
    footer: `<button class="btn soft" data-a="close">닫기</button>
      <div class="push"><button class="btn primary" data-a="pull">드라이브 최신본 받아오기</button></div>`,
    onMount: ({ el, close }) => {
      el.querySelector('[data-a=close]').onclick = close;
      el.querySelector('[data-a=pull]').onclick = async () => {
        const btn = el.querySelector('[data-a=pull]');
        btn.disabled = true;
        btn.textContent = '받는 중…';
        try {
          const d = await pullLatest({ withSafety: true });
          close();
          toast(`드라이브 최신 백업(${fmtTime(d.savedAt)})을 받았습니다 — 이 기기 기록은 드라이브에 사본으로 남겼습니다`, 'ok');
        } catch (e) {
          close();
          toast(e.message, 'err');
        }
      };
    },
  });
}

/* ───────── ☁️ 날짜 골라 복원 ───────── */
const KIND_LABEL = { daily: '날짜별', safety: '복원 전 사본', catalog: '카탈로그' };

export async function openRestoreModal() {
  if (!isConfigured()) {
    toast('설정에서 웹 앱 URL 과 백업 코드를 먼저 넣어 주세요', 'err');
    return;
  }
  const api = openModal({
    key: 'gd-restore',
    title: '☁️ 드라이브 백업 골라서 복원',
    sub: '드라이브에 쌓인 날짜별 백업에서 고릅니다 · 복원 전에 지금 기록을 사본으로 먼저 저장합니다',
    size: 'wide',
    body: `<div class="gdlist" id="gdList"><div class="small" style="padding:10px 2px">드라이브 목록을 불러오는 중…</div></div>`,
    footer: `<div class="small" style="line-height:1.5">복원하면 이 기기의 지금 기록이 그 백업으로 바뀝니다.<br>바뀌기 전 기록은 <b>복원 전 사본</b>으로 드라이브에 남겨 두어 다시 되돌릴 수 있습니다.</div><div class="push"><button class="btn soft" data-a="close">닫기</button></div>`,
    onMount: ({ el, close }) => {
      el.querySelector('[data-a=close]').onclick = close;
      const box = el.querySelector('#gdList');
      const paint = items => {
        if (!items.length) {
          box.innerHTML = `<div class="small" style="padding:10px 2px">아직 드라이브에 백업이 없습니다 — ‘⬆️ 올리기’를 먼저 눌러 주세요.</div>`;
          return;
        }
        box.innerHTML = items.map((it, i) => `
          <button type="button" class="gdrow" data-i="${i}">
            <span class="gddate">${esc(it.date || '—')}</span>
            <span class="gdkind ${esc(it.kind || 'daily')}">${esc(KIND_LABEL[it.kind] || '날짜별')}</span>
            <span class="gdname">${esc(it.name || '')}</span>
            <span class="gdmeta">${it.size ? esc(bytesLabel(it.size)) : ''}${it.updatedAt ? ' · ' + esc(fmtTime(it.updatedAt)) : ''}</span>
          </button>`).join('');
        box.querySelectorAll('[data-i]').forEach(b => {
          b.onclick = async () => {
            const it = items[Number(b.dataset.i)];
            const ok = await confirmDlg(
              `<b>${esc(it.date || it.name)}</b> 백업으로 이 기기를 되돌릴까요?` +
              `<br><span class="small">지금 이 기기 기록은 먼저 드라이브에 ‘복원 전 사본’으로 저장합니다.</span>`,
              { ok: '이 백업으로 복원' }
            );
            if (!ok) return;
            b.disabled = true;
            try {
              await restoreFrom(it);
              close();
              toast('드라이브 백업으로 복원했습니다', 'ok');
            } catch (e) {
              b.disabled = false;
              toast(e.message, 'err');
            }
          };
        });
      };
      list().then(paint).catch(e => {
        box.innerHTML = `<div class="small" style="padding:10px 2px;color:var(--t-coral-tx)">목록을 불러오지 못했습니다 — ${esc(e.message)}</div>`;
      });
    },
  });
  return api;
}

/** 고른 백업으로 복원 — ① 지금 기록을 safety 로 먼저 저장 ② 고른 파일을 받아 반영 */
export async function restoreFrom(item) {
  const safety = await saveNow({ kind: 'safety', silentConflict: true });
  if (!safety || safety.ok !== true) {
    throw new Error('지금 기록의 사본을 드라이브에 남기지 못해 복원을 멈췄습니다 — 연결을 확인해 주세요');
  }
  G.status = 'loading';
  const d = await loadFile(item.fileId);
  await applyRemoteFile(d, 'drive-restore');
  /* 복원한 파일은 옛 rev 일 수 있다 — 이 기기의 rev 를 드라이브 최신 rev 에 맞춰
     다음 백업이 자기 기록 때문에 '덮어쓰기 잠금'에 걸리지 않게 한다 */
  try {
    const m = await meta();
    if (Number(m.rev || 0) > Number(cfg().lastRev || 0)) setCfg({ lastRev: Number(m.rev) });
  } catch (e) { /* 다음 백업에서 다시 확인한다 */ }
  return d;
}

/* ───────── 자동 백업 ───────── */
export function markDirty() { dirty = true; }
export function isDirty() { return dirty; }

export function startAuto() {
  stopAuto();
  if (!isConfigured() || !intervalMin()) {
    G.status = isConfigured() ? 'off' : 'idle';
    return;
  }
  started = true;
  if (!cfg().lastSentAt) setCfg({ lastSentAt: Date.now() });   // 켠 뒤 주기만큼 지나서 첫 자동 백업
  watchVisibility();
  if (!document.hidden) timer = setInterval(tick, 20000);
}
export function stopAuto() {
  started = false;
  if (timer) { clearInterval(timer); timer = null; }
}
export function isAutoRunning() { return started; }

async function tick() {
  if (!started || !isConfigured() || !intervalMin() || G.busy || ticking) return;
  if (!dirty || document.hidden) return;
  if (busyEditing()) return;                 // 입력 중·창 떠 있으면 미룬다
  const ms = intervalMin() * 60000;
  if (Date.now() - Number(cfg().lastSentAt || 0) < ms) return;
  ticking = true;
  try { await saveNow({ kind: 'daily' }); } finally { ticking = false; }
}

/** 창을 닫거나 다른 앱으로 갈 때 — 기다릴 수 없으니 메모리 그대로 바로 보낸다 */
export function onHidden() {
  if (!isConfigured() || !intervalMin() || !dirty || G.busy) return false;
  /* 사진·업무 첨부가 아직 메모리에 다 올라오지 않았으면, 그것이 빠진 기록으로 날짜 파일을 덮지 않도록
     기다려서 만든 exportObject() 로 보낸다(끊기면 다음에 다시) */
  if (!photosAllCached() || !workFilesAllCached()) {
    saveNow({ kind: 'daily' }).catch(() => { });
    return true;
  }
  let text = '';
  try {
    const payload = exportObjectNow();
    text = JSON.stringify({
      action: 'drive_save', code: String(cfg().code || ''), app: APP, kind: 'daily',
      expectedRev: Number(cfg().lastRev || 0), summary: summaryOf(payload), payload,
    });
  } catch (e) { return false; }
  const keep = text.length <= 60000;    // keepalive 는 64KB 까지 — 넘으면 일반 전송
  try {
    fetch(baseUrl(), {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: text,
      keepalive: keep,
      redirect: 'follow',
    });
  } catch (e) { return false; }
  dirty = false;
  /* 답을 기다리지 못하므로 다음 rev 를 미리 맞춰 둔다 —
     서버는 max(드라이브 rev, expectedRev) + 1 로 올리므로 성공했다면 이 값이 된다 */
  setCfg({
    lastRev: Number(cfg().lastRev || 0) + 1,
    lastAt: new Date().toISOString(),
    lastSentAt: Date.now(),
  });
  return true;
}

/* ───────── 설정 화면에 보여 줄 상태 ───────── */
export function statusText() {
  if (!isConfigured()) return '웹 앱 URL 과 백업 코드를 넣으면 날짜별로 드라이브에 쌓입니다';
  if (G.status === 'error') return '드라이브 백업 오류 — ' + (G.lastError || '연결 확인 필요');
  if (G.status === 'pushing') return '드라이브에 저장하는 중…';
  if (G.status === 'loading') return '드라이브에서 받는 중…';
  if (G.status === 'conflict') return '덮어쓰기를 막았습니다 — 드라이브 최신본을 받아오세요';
  if (G.status === 'off' || !intervalMin()) return '자동 백업 꺼짐 · ‘⬆️ 올리기’로 직접 올릴 수 있습니다';
  const c = cfg();
  if (!c.lastAt) return '아직 드라이브에 백업한 적 없음';
  const d = new Date(c.lastAt);
  const p = v => String(v).padStart(2, '0');
  return `마지막 드라이브 백업 ${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}` +
    (c.lastFileName ? ` · ${c.lastFileName}` : '');
}

/* ───────── 시작 ───────── */
export function init(opts = {}) {
  if (opts.onApplied) onApplied = opts.onApplied;
  wireBanner();
  startAuto();
}
