/* ══════════════════════════════════════════════════════════════
   gcal.js — 구글 캘린더 연결 (Apps Script 웹앱)
   · 조회는 JSONP(GET), 추가는 POST(text/plain) 로 보낸다.
   · 연결이 없으면 조용히 null 을 돌려주고, 학급일지는 그대로 동작한다.
   ══════════════════════════════════════════════════════════════ */
import { S } from './store.js';
import { sampleDay, sampleMonth } from './gcal-sample.js';

export function calUrl() { return String((S.settings.calendarUrl || '')).trim(); }
export function isConfigured() {
  const u = calUrl();
  return /^https:\/\/script\.google\.com\//.test(u) || /^http:\/\/127\.0\.0\.1[:/]/.test(u);
}
/** 예시 모드에서는 연결 전에도 학사일정·업무 캘린더 모양으로 보여 준다 */
export function isSampleCalendar() {
  return !isConfigured() && !!(S.settings && S.settings.sample);
}
/** 화면이 캘린더를 그려도 되는가 — 실제 연결이거나 예시 모드 */
export function hasCalendar() { return isConfigured() || isSampleCalendar(); }

let cbSeq = 0;

/* v1.3 — 날짜별 캐시: 화면을 다시 그려도 같은 날 일정을 다시 묻지 않는다 */
const dayCache = new Map();   // date → { at: ms, r: 응답 }
const DAY_TTL = 60 * 1000;    // 1분
const monthCache = new Map();  // ym → { at, r }
const MONTH_TTL = 2 * 60 * 1000;
export function invalidateDay(date) { if (date) dayCache.delete(date); else dayCache.clear(); }
export function cachedDay(date) {
  const c = dayCache.get(date);
  if (!c) return null;
  if (Date.now() - c.at > DAY_TTL) return null;
  return c.r;
}

function jsonp(base, params, timeout = 9000) {
  return new Promise((resolve, reject) => {
    const name = '__gcalCb' + (++cbSeq) + '_' + Date.now().toString(36);
    const url = new URL(base);
    Object.keys(params).forEach(k => url.searchParams.set(k, params[k]));
    url.searchParams.set('callback', name);
    const sc = document.createElement('script');
    let done = false;
    const cleanup = () => { delete window[name]; sc.remove(); };
    const timer = setTimeout(() => { if (done) return; done = true; cleanup(); reject(new Error('응답이 없습니다(시간 초과)')); }, timeout);
    window[name] = data => {
      if (done) return; done = true; clearTimeout(timer); cleanup(); resolve(data);
    };
    sc.onerror = () => { if (done) return; done = true; clearTimeout(timer); cleanup(); reject(new Error('캘린더 주소에 연결하지 못했습니다')); };
    sc.src = url.toString();
    document.head.appendChild(sc);
  });
}

export async function listDay(date, opts = {}) {
  if (!isConfigured()) {
    if (isSampleCalendar()) return { ok: true, events: sampleDay(date), sample: true };
    return null;
  }
  if (!opts.force) {
    const hit = cachedDay(date);
    if (hit) return hit;
  }
  try {
    const r = await jsonp(calUrl(), { action: 'list', date });
    const out = (!r || r.ok === false)
      ? { ok: false, error: (r && r.error) || '알 수 없는 오류', events: [] }
      : { ok: true, events: Array.isArray(r.events) ? r.events : [] };
    dayCache.set(date, { at: Date.now(), r: out });
    return out;
  } catch (e) {
    return { ok: false, error: e.message, events: [] };
  }
}

export async function listMonth(ym, opts = {}) {
  if (!isConfigured()) {
    if (isSampleCalendar()) return { ok: true, events: sampleMonth(ym), sample: true };
    return null;
  }
  if (!opts.force) {
    const c = monthCache.get(ym);
    if (c && Date.now() - c.at < MONTH_TTL) return c.r;
  }
  try {
    const r = await jsonp(calUrl(), { action: 'month', month: ym });
    const out = (!r || r.ok === false)
      ? { ok: false, error: (r && r.error) || '', events: [] }
      : { ok: true, events: Array.isArray(r.events) ? r.events : [] };
    monthCache.set(ym, { at: Date.now(), r: out });
    return out;
  } catch (e) {
    return { ok: false, error: e.message, events: [] };
  }
}

export async function addToGoogle(ev) {
  if (!isConfigured()) return { ok: false, error: 'not_configured' };
  const body = JSON.stringify({
    action: 'add',
    title: ev.title,
    date: ev.date,
    start: ev.start || '',
    end: ev.end || '',
    description: ev.desc || '',
  });
  try {
    const res = await fetch(calUrl(), {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body,
      redirect: 'follow',
    });
    let data = null;
    try { data = await res.json(); } catch (e) { /* 응답이 비어 있을 수 있음 */ }
    if (data && data.ok === false) return { ok: false, error: data.error || '캘린더가 거절했습니다' };
    return { ok: true, event: (data && data.event) || null };
  } catch (e) {
    // CORS 로 응답을 못 읽는 경우에도 일정은 만들어졌을 수 있다 → 한 번 더 no-cors 로 시도
    try {
      await fetch(calUrl(), { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body });
      return { ok: true, unverified: true };
    } catch (e2) {
      return { ok: false, error: '구글 캘린더에 보내지 못했습니다' };
    }
  }
}

export function eventTimeLabel(ev) {
  if (!ev) return '';
  if (ev.allDay) return '종일';
  const s = String(ev.start || '');
  const e = String(ev.end || '');
  const t = s.includes('T') ? s.slice(11, 16) : s;
  return t ? t + (e && e.includes('T') ? '–' + e.slice(11, 16) : '') : '종일';
}
