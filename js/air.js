/* ══════════════════════════════════════════════════════════════
   air.js — 학교 동네 미세먼지 · 초미세먼지 (v1.4)
   · 흐름: 일지를 켤 때 1회 → 그 뒤 매시 정각마다 자동 갱신
   · 설정(미세먼지 탭)에서 동네 이름과 중계 주소·동네 코드를 정한다.
     중계 주소가 없으면 등원 대시보드와 같은 날씨 중계(답십리1동)를 쓴다.
     중계가 응답하지 않으면 마지막 값을, 그것도 없으면 예시 값을 보여 준다.
   · v1.4 — 예시 값은 '예시 학급(샘플)'에서만 '나쁨'으로 보여 준다.
     실제 내 반에서는 예시 값으로 체육·운동장 경고를 띄우지 않는다(거짓 경고 방지).
   · 값은 IndexedDB('air:<동네>')에 남겨 앱을 껐다 켜도 바로 보인다.
   ══════════════════════════════════════════════════════════════ */
import { S } from './store.js';
import { dbGet, dbSet } from './db.js';
import { nowHHMM } from './util.js';

/* 등원 대시보드와 같은 네이버 날씨 중계(Cloudflare Worker) — 미세먼지·초미세먼지도 같이 준다 */
export const DEFAULT_AIR_PROXY = 'https://twilight-salad-4306.psy6742.workers.dev';
export const DEFAULT_AIR_CODE = '09230105';   // 답십리1동

const state = {
  region: '', pm10: null, pm25: null, station: '', at: '', loading: false, error: '', source: '',
};
let clockTimer = null;
let lastHour = '';
const listeners = new Set();

export function airState() { return state; }

export function airGrades() {
  const g10 = state.pm10 == null ? null : pm10Grade(state.pm10);
  const g25 = state.pm25 == null ? null : pm25Grade(state.pm25);
  return { pm10: g10, pm25: g25 };
}

/* 예시 학급(샘플)인가 — 예시 값·경고를 어디까지 보여 줄지 정한다 */
function sampleMode() { return !!(S.settings && S.settings.sample); }
/* 지금 보이는 값이 예시인가 — 화면에 '예시' 배지를 붙인다 */
export function airIsExample() { return state.source === 'example'; }

/** 경고에 써도 되는 값인가 — 실제 내 반의 예시 값으로는 경고하지 않는다 */
function badAllowed() { return !(state.source === 'example' && !sampleMode()); }

/** 미세먼지·초미세먼지 중 하나라도 '나쁨' 이상인가 — 체육·운동장 경고에 쓴다
 *  · 실제 내 반에서 예시 값(source='example')이면 경고하지 않는다 (예시 학급에서는 보여 준다) */
export function airIsBad() {
  if (!badAllowed()) return false;
  const g = airGrades();
  return (g.pm10 && (g.pm10.cls === 'bad' || g.pm10.cls === 'worst'))
    || (g.pm25 && (g.pm25.cls === 'bad' || g.pm25.cls === 'worst'));
}
/** 교시 칸 툴팁·문구에 쓸 긴 이름 — 나쁨 이상인 항목만 */
export function airBadLabel() {
  if (!badAllowed()) return '';
  const g = airGrades();
  const parts = [];
  if (g.pm10 && (g.pm10.cls === 'bad' || g.pm10.cls === 'worst')) parts.push(`미세먼지 ${g.pm10.ko}`);
  if (g.pm25 && (g.pm25.cls === 'bad' || g.pm25.cls === 'worst')) parts.push(`초미세먼지 ${g.pm25.ko}`);
  return parts.join(' · ');
}
/** 교시 칸 배지에 쓸 짧은 문구 — 나쁨 이상인 항목만 (초미세만 나쁨일 때도 초미세로) */
export function airBadShort() {
  if (!badAllowed()) return '';
  const g = airGrades();
  const b10 = !!(g.pm10 && (g.pm10.cls === 'bad' || g.pm10.cls === 'worst'));
  const b25 = !!(g.pm25 && (g.pm25.cls === 'bad' || g.pm25.cls === 'worst'));
  if (!b10 && !b25) return '';
  const very = (b10 && g.pm10.ko === '매우나쁨') || (b25 && g.pm25.ko === '매우나쁨');
  if (b10 && b25) return `미세·초미세 ${very ? '매우나쁨' : '나쁨'}`;
  if (b10) return `미세먼지 ${g.pm10.ko}`;
  return `초미세 ${g.pm25.ko}`;
}
/** 나쁨 이상인 항목 이름 — 토스트·문구에 쓴다 */
export function airBadNames() {
  if (!badAllowed()) return [];
  const g = airGrades();
  const names = [];
  if (g.pm10 && (g.pm10.cls === 'bad' || g.pm10.cls === 'worst')) names.push('미세먼지');
  if (g.pm25 && (g.pm25.cls === 'bad' || g.pm25.cls === 'worst')) names.push('초미세먼지');
  return names;
}
export function pm10Grade(v) {
  if (v <= 30) return { ko: '좋음', cls: 'good' };
  if (v <= 80) return { ko: '보통', cls: 'normal' };
  if (v <= 150) return { ko: '나쁨', cls: 'bad' };
  return { ko: '매우나쁨', cls: 'worst' };
}
export function pm25Grade(v) {
  if (v <= 15) return { ko: '좋음', cls: 'good' };
  if (v <= 35) return { ko: '보통', cls: 'normal' };
  if (v <= 75) return { ko: '나쁨', cls: 'bad' };
  return { ko: '매우나쁨', cls: 'worst' };
}

function example(region) {
  // 예시 학급에서는 체육·운동장 경고를 보여 줄 수 있게 '나쁨' 값을 고정으로 쓴다.
  // 실제 내 반에서는 중계가 없거나 응답하지 않아도 '나쁨'을 지어내지 않는다 — 거짓 경고가 뜨면 안 된다.
  if (sampleMode()) {
    return { region, pm10: 84, pm25: 41, station: (region || '답십리1동') + ' 측정소', at: nowHHMM(), source: 'example' };
  }
  // 날짜로 정해지는 옅은 값(좋음~보통) — 새로 고쳐도 같은 값이 나온다
  const d = new Date();
  const seed = d.getFullYear() * 372 + (d.getMonth() + 1) * 31 + d.getDate();
  const base10 = 18 + (seed * 7) % 46;      // 18~63
  const base25 = 9 + (seed * 5) % 28;       // 9~36
  return { region, pm10: base10, pm25: base25, station: (region || '답십리1동') + ' 측정소', at: nowHHMM(), source: 'example' };
}

function hhmmOf(iso) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}

async function fetchRemote(region) {
  const a = S.settings.air || {};
  const url = String(a.url || DEFAULT_AIR_PROXY).trim();
  if (!url) return null;
  try {
    const u = new URL(url);
    const code = String(a.code || DEFAULT_AIR_CODE).trim();
    if (code) u.searchParams.set('code', code);   // 네이버 날씨 동네 코드 (예: 09230105 답십리1동)
    if (region) u.searchParams.set('region', region);
    const res = await fetch(u.toString(), { cache: 'no-store' });
    if (!res.ok) return null;
    const j = await res.json();
    if (j && j.ok === false) return null;
    const air = (j && j.air) || (j && j.dust) || {};      // 중계는 air(또는 dust)에 미세·초미세를 담아 준다
    const pick = (...v) => { for (const x of v) if (x != null && x !== '') return Number(x); return NaN; };
    const pm10 = pick(air.pm10, j && j.pm10, j && j.PM10);
    const pm25 = pick(air.pm25, j && j.pm25, j && j.PM25);
    if (!isFinite(pm10) && !isFinite(pm25)) return null;
    const where = (j && j.region && (j.region.sareaNm || j.region.mareaNm)) || '';
    return {
      region: region || where,
      pm10: isFinite(pm10) ? pm10 : null,
      pm25: isFinite(pm25) ? pm25 : null,
      station: air.station || (j && j.station) || '',
      at: hhmmOf(j && j.observedAt) || nowHHMM(),
      source: 'api',
    };
  } catch (e) {
    return null;
  }
}

export async function loadAir(force = false) {
  const region = String((S.settings.air && S.settings.air.region) || '답십리1동').trim();
  if (!force && state.pm10 != null && state.region === region) return state;
  state.loading = true;
  notify();
  let cached = null;
  try { cached = await dbGet('air:' + region); } catch (e) { cached = null; }
  const remote = await fetchRemote(region);
  if (remote) {
    Object.assign(state, remote, { loading: false, error: '' });
    try { await dbSet('air:' + region, remote); } catch (e) { /* 무시 */ }
  } else if (cached && cached.pm10 != null) {
    Object.assign(state, cached, { region, loading: false, error: '' });
  } else {
    const ex = example(region);
    Object.assign(state, ex, { loading: false, error: '' });
    try { await dbSet('air:' + region, ex); } catch (e) { /* 무시 */ }
  }
  lastHour = String(new Date().getHours());
  notify();
  return state;
}

/** 일지를 켤 때 한 번 + 매시 정각마다 */
export function startAirClock(onUpdate) {
  if (typeof onUpdate === 'function') listeners.add(onUpdate);
  loadAir(true);
  if (clockTimer) clearInterval(clockTimer);
  clockTimer = setInterval(() => {
    if (typeof document !== 'undefined' && document.hidden) return;   // v1.8.2 — 배터리: 백그라운드에선 건넌다
    const h = String(new Date().getHours());
    if (h !== lastHour) { lastHour = h; loadAir(true); }
  }, 30 * 1000);
}
function notify() { listeners.forEach(fn => { try { fn(state); } catch (e) { /* 무시 */ } }); }

/** 오늘 일지 상단 띠의 오른쪽 — 미세먼지 카드 */
export function airHTML() {
  const s = state;
  if (s.loading && s.pm10 == null) return `<div class="air"><span class="airwait">미세먼지 불러오는 중…</span></div>`;
  if (s.pm10 == null && s.pm25 == null) return `<div class="air"><span class="airwait">미세먼지 정보 없음</span></div>`;
  const g = airGrades();
  const one = (label, v, grade) => v == null ? '' :
    `<span class="ai ${grade.cls}" title="${label} ${v} ㎍/㎥ · ${grade.ko}"><b>${label}</b> ${v}<i>${grade.ko}</i></span>`;
  return `<div class="air" title="${s.station || ''}${s.at ? ' · ' + s.at + ' 기준' : ''}">
    <span class="aplace">${s.region || '동네'}</span>
    ${one('미세', s.pm10, g.pm10)}
    ${one('초미세', s.pm25, g.pm25)}
    ${s.source === 'example' ? `<span class="aex" title="${sampleMode() ? '예시 학급의 예시 값입니다' : '실제 미세먼지가 아닙니다 — 설정 → 미세먼지의 중계 주소와 동네 코드를 확인해 주세요'}">예시</span>` : ''}
  </div>`;
}
