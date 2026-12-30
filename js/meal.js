/* ══════════════════════════════════════════════════════════════
   meal.js — 급식 (NEIS 교육정보 개방 포털 mealServiceDietInfo)
   · 구조는 실제 API(NEIS)에 맞추고, 키가 없으면 '예시 식단'을 만든다.
   · v1.4 — 나이스는 설정에 넣은 날씨 Worker 의 /neis 중계를 거쳐 부른다.
     (중계가 없거나 응답하지 않으면 나이스로 직접 부른다 — 나이스는 CORS 를 열어 둔다)
   · v1.4 — `SD_SCH_ID` → `SD_SCHUL_CODE`, `MLSV_YMD_TO` → `MLSV_FROM_YMD`·`MLSV_TO_YMD` 수정
   · 받아 온 달은 IndexedDB('meal:<교육청>:<학교>:<YYYY-MM>')에 남겨
     달이 지나도 지워지지 않는다 (◀ ▶로 언제든 다시 본다).
   ══════════════════════════════════════════════════════════════ */
import { S, students, studentAllergies, allergenOf } from './store.js';
import { dbGet, dbSet } from './db.js';
import { ALLERGENS } from './store.js';
import { DEFAULT_AIR_PROXY } from './air.js';
import { monthDays, isWeekend, pad2 } from './util.js';

const NEIS = 'https://open.neis.go.kr/hub';
const mem = new Map();

export function schoolConfigured() {
  const s = S.settings.school || {};
  return !!(s.officeCode && s.schoolCode);
}
export function schoolLabel() {
  const s = S.settings.school || {};
  return s.schoolName || '학교 미등록';
}
function cacheKey(ym) {
  const s = S.settings.school || {};
  return `meal:${s.officeCode || '-'}:${s.schoolCode || '-'}:${ym}`;
}

/* ───────── 나이스 호출 (구조 반영 · v1.4 /neis 중계) ───────── */
/** 나이스 중계 주소 — 설정 → 미세먼지의 날씨 Worker 주소(비우면 등원 대시보드와 같은 Worker) */
export function neisProxyBase() {
  const a = S.settings.air || {};
  return String(a.url || DEFAULT_AIR_PROXY).trim().replace(/\/+$/, '');
}

function neisQuery(path, params, viaProxy) {
  const u = viaProxy ? new URL(`${neisProxyBase()}/neis`) : new URL(`${NEIS}/${path}`);
  if (viaProxy) u.searchParams.set('path', path);
  u.searchParams.set('Type', 'json');
  u.searchParams.set('pIndex', '1');
  u.searchParams.set('pSize', '100');
  const key = String((S.settings.meal && S.settings.meal.key) || '').trim();
  if (key) u.searchParams.set('KEY', key);
  Object.keys(params).forEach(k => { if (params[k] != null && params[k] !== '') u.searchParams.set(k, params[k]); });
  return u.toString();
}

/** 나이스가 돌려준 오류(RESULT)를 사람이 읽을 문장으로 */
function neisErrorOf(j) {
  const r = j && j.RESULT;
  if (!r) return '';
  const msg = String(r.MESSAGE || '').trim();
  if (r.CODE === 'INFO-200') return '해당하는 자료가 없습니다';
  if (r.CODE === 'ERROR-290') return '나이스 인증키가 올바르지 않습니다';
  if (/인증키/.test(msg)) return '나이스 인증키를 확인해 주세요 — ' + msg;
  return msg || `나이스 오류 ${r.CODE}`;
}

/** 나이스 한 번 부르기 — 중계(/neis) → 안 되면 나이스 직접 */
async function neisGet(path, params) {
  const tried = [];
  for (const viaProxy of [true, false]) {
    if (viaProxy && !neisProxyBase()) continue;
    try {
      const res = await fetch(neisQuery(path, params, viaProxy), { cache: 'no-store' });
      let j = null;
      try { j = await res.json(); } catch (e) { j = null; }
      // 옛 Worker(중계 없음)는 /neis 로 와도 날씨 JSON 을 돌려준다
      if (!j || j.source === 'naver') { tried.push(viaProxy ? '중계(/neis) 없음' : '나이스 응답 형식 오류'); continue; }
      if (!j[path]) {
        if (j.RESULT && j.RESULT.CODE !== 'INFO-000') return { ok: false, error: neisErrorOf(j), rows: [] };
        tried.push(viaProxy ? '중계 응답에 나이스 자료 없음' : '나이스 자료 없음');
        continue;
      }
      return { ok: true, json: j };
    } catch (e) {
      tried.push((viaProxy ? '중계: ' : '나이스: ') + (e.message || e));
    }
  }
  return { ok: false, error: tried.join(' / ') || '나이스에 연결하지 못했습니다', rows: [] };
}

/** 학교 검색 — 교육청 코드 + 학교명 */
export async function searchSchool(name, officeCode) {
  const key = String((S.settings.meal && S.settings.meal.key) || '').trim();
  try {
    const r = await neisGet('schoolInfo', { ATPT_OFCDC_SC_CODE: officeCode, SCHUL_NM: name });
    if (!r.ok) {
      const e = r.error === '해당하는 자료가 없습니다' && !key ? 'NEIS 인증키가 없습니다' : r.error;
      return { ok: false, error: e, rows: [] };
    }
    const row = r.json.schoolInfo && r.json.schoolInfo[1] && r.json.schoolInfo[1].row;
    return {
      ok: !!row,
      error: row ? '' : '학교를 찾지 못했습니다',
      rows: (row || []).map(x => ({
        officeCode: x.ATPT_OFCDC_SC_CODE, officeName: x.ATPT_OFCDC_SC_NM,
        schoolCode: x.SD_SCHUL_CODE, schoolName: x.SCHUL_NM, kind: x.SCHUL_KND_SC_NM, address: x.ORG_RDNMA,
      })),
    };
  } catch (e) {
    return { ok: false, error: e.message, rows: [] };
  }
}

/** 그 달 급식 — NEIS mealServiceDietInfo */
export async function fetchMonth(ym) {
  if (!schoolConfigured()) return { ok: false, error: '학교 정보가 없습니다' };
  const s = S.settings.school;
  const [y, m] = ym.split('-').map(Number);
  const last = new Date(y, m, 0).getDate();
  try {
    const r = await neisGet('mealServiceDietInfo', {
      ATPT_OFCDC_SC_CODE: s.officeCode,
      SD_SCHUL_CODE: s.schoolCode,                        // v1.4 — SD_SCH_ID 오타 수정
      MLSV_FROM_YMD: `${ym.replace('-', '')}01`,           // v1.4 — 시작·끝 날짜 파라미터
      MLSV_TO_YMD: `${ym.replace('-', '')}${pad2(last)}`,
    });
    if (!r.ok) return { ok: false, error: r.error };
    const j = r.json;
    const rows = (j.mealServiceDietInfo && j.mealServiceDietInfo[1] && j.mealServiceDietInfo[1].row) || [];
    if (!rows.length) return { ok: false, error: '급식 정보가 없습니다' };
    const days = {};
    rows.forEach(row => {
      const date = `${String(row.MLSV_YMD).slice(0, 4)}-${String(row.MLSV_YMD).slice(4, 6)}-${String(row.MLSV_YMD).slice(6, 8)}`;
      const kind = row.MMEAL_SC_NM || '중식';
      if (kind !== '중식') return;
      days[date] = {
        dishes: parseDishes(row.DDISH_NM),
        cal: String(row.CAL_INFO || '').replace(/\s+/g, ' ').trim(),
        kind,
        origin: row.ORPLC_INFO,
        nutrition: String(row.NTR_INFO || '').split(' ').slice(0, 6).join(' '),
      };
    });
    if (!Object.keys(days).length) return { ok: false, error: '급식 정보가 없습니다' };
    return { ok: true, ym, days, source: 'neis' };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

/** "콩나물국(5.6)<br/>제육볶음(10)" → [{name, codes:[5,6]}]
 *  v1.7.4 시안 — 메뉴 이름에 붙은 알레르기 번호 괄호는 codes 로 뽑고,
 *  원산지·친환경 같은 부가 괄호((무항생제국내산돈육), (친환경), (국내산)…)와 별표(*)는 지워
 *  깔끔한 메뉴 이름만 남긴다. */
export function parseDishes(raw) {
  return String(raw || '').replace(/<br\s*\/?>/gi, '\n').split(/\n|,/).map(s => s.trim()).filter(Boolean).map(s => {
    s = s.replace(/^[`'"·•\s]+/, '').trim();          // 나이스는 메뉴 앞에 ` 를 붙여 준다
    const codes = [];
    // 알레르기 번호 괄호 (5), (5.6), (1.2.5.6) — 어느 위치든 뽑아 낸다
    s = s.replace(/\(([\d.\s]+)\)/g, (m, g) => {
      g.split('.').map(x => Number(String(x).trim())).filter(n => n > 0).forEach(n => { if (!codes.includes(n)) codes.push(n); });
      return '';
    });
    // 남은 부가 괄호(원산지·친환경 등)와 별표 제거
    let name = s.replace(/\([^()]*\)/g, ' ').replace(/[*※]+/g, ' ').replace(/\s+/g, ' ').trim();
    name = name.replace(/^[\-–—·•\s]+/, '').replace(/[\-–—·•\s]+$/, '').trim();
    return { name, codes };
  });
}

/* ───────── 예시 식단 ───────── */
/* 단독 우유(우유(2))가 있는 날은 우유 알레르기가 뜨지 않고,
   우유가 들어간 요리(카레라이스(2.6)·감자수프(2)·요구르트(2)·크림파스타(1.2.5.6))가 있으면 뜨도록 구성 */
const MENU_A = ['현미밥', '콩나물국(5)', '돼지고기불고기(10)', '시금치나물', '배추김치'];
const MENU_B = ['보리밥', '우유(2)', '계란찜(1)', '닭갈비(15)', '깍두기'];
const MENU_C = ['카레라이스(2.6)', '땅콩강정(4)', '오이무침', '미역국', '귤'];
const MENU_D = ['흰밥', '감자수프(2)', '새우튀김(9)', '브로콜리무침', '김치'];
const MENU_E = ['잡곡밥', '소고기무국(16)', '두부조림(5)', '시래기나물', '깍두기'];
const MENU_F = ['기장밥', '크림파스타(1.2.5.6)', '고등어구이(7)', '시금치나물', '배추김치'];
const MENU_G = ['보리밥', '된장국(5.6)', '삼겹살구이(10)', '도라지무침', '열무김치', '우유(2)'];

/* 2026년 12월 예시 식단 — 실제 나이스 메뉴처럼 원산지·친환경 괄호와 별표가 섞여 있는 원문.
   v1.7.4 시안: parseDishes 가 이 부가 괄호·별표를 지워 깔끔한 메뉴명만 남긴다. */
const DEC_2026 = {
  '2026-12-01': ['기장밥(친환경)*', '콩나물국(5)(국내산)*', '닭갈비(15)(국내산닭고기)*', '시금치나물(국내산)*', '배추김치(국내산)*'],
  '2026-12-02': ['보리밥(친환경)*', '계란찜(1)(국내산계란)*', '고등어구이(7)(국내산)*', '오이무침(친환경)*', '깍두기(국내산)*'],
  '2026-12-03': ['흰밥', '감자수프(2)(국내산감자)*', '돼지고기불고기(10)(무항생제국내산돈육)*', '브로콜리무침(친환경)*', '배추김치(국내산)*', '우유(2)'],
  '2026-12-04': ['카레라이스(2.6)(국내산)*', '땅콩강정(4)(국내산땅콩)*', '오이무침(친환경)*', '미역국(5.6)(국내산미역)*', '귤', '우유(2)'],
  '2026-12-07': ['잡곡밥(친환경)*', '소고기무국(16)(국내산소고기)*', '두부조림(5)(국내산두부)*', '시래기나물(국내산)*', '깍두기(국내산)*'],
  '2026-12-08': ['기장밥(친환경)*', '크림파스타(1.2.5.6)(국내산)*', '고등어구이(7)(국내산)*', '시금치나물(국내산)*', '배추김치(국내산)*'],
  '2026-12-09': ['보리밥(친환경)*', '된장국(5.6)(국내산)*', '삼겹살구이(10)(무항생제국내산돈육)*', '도라지무침(국내산)*', '열무김치(국내산)*'],
  '2026-12-10': ['현미밥(친환경)*', '새우볶음밥(1.9)(국내산새우)*', '미역국(5.6)(국내산미역)*', '오이무침(친환경)*', '배추김치(국내산)*'],
  '2026-12-11': ['보리밥(친환경)*', '우유(2)', '시금치나물(국내산)*', '닭갈비(15)(국내산닭고기)*', '깍두기(국내산)*'],
  '2026-12-14': ['잡곡밥(친환경)*', '콩나물국(5)(국내산)*', '돼지고기불고기(10)(무항생제국내산돈육)*', '두부조림(5)(국내산두부)*', '배추김치(국내산)*'],
  '2026-12-15': ['카레라이스(2.6)(국내산)*', '땅콩강정(4)(국내산땅콩)*', '오이무침(친환경)*', '미역국(5.6)(국내산미역)*', '귤'],
  '2026-12-16': ['흰밥', '감자수프(2)(국내산감자)*', '새우튀김(9)(국내산새우)*', '브로콜리무침(친환경)*', '배추김치(국내산)*'],
  '2026-12-17': ['잡곡밥(친환경)*', '근대된장국(5.6)(국내산)*', '두부조림(5)(국내산두부)*', '시래기나물(국내산)*', '깍두기(국내산)*'],
  '2026-12-18': ['보리밥(친환경)*', '어묵국(5.6)(국내산어묵)*', '계란말이(1)(국내산계란)*', '오이무침(친환경)*', '배추김치(국내산)*'],
  '2026-12-21': ['현미밥(친환경)*', '된장국(5.6)(국내산)*', '돼지고기불고기(10)(무항생제국내산돈육)*', '도라지무침(국내산)*', '열무김치(국내산)*'],
  '2026-12-22': ['잡곡밥(친환경)*', '계란국(1)(국내산계란)*', '새우튀김(9)(국내산새우)*', '돼지고기불고기(10)(무항생제국내산돈육)*', '깍두기(국내산)*'],
  '2026-12-23': ['보리밥(친환경)*', '우유(2)', '두부조림(5)(국내산두부)*', '닭갈비(15)(국내산닭고기)*', '깍두기(국내산)*'],
  '2026-12-24': ['흰밥', '미역국(5.6)(국내산미역)*', '돼지고기불고기(10)(무항생제국내산돈육)*', '두부조림(5)(국내산두부)*', '배추김치(국내산)*'],
  '2026-12-28': ['잡곡밥(친환경)*', '콩나물국(5)(국내산)*', '닭갈비(15)(국내산닭고기)*', '시금치나물(국내산)*', '배추김치(국내산)*'],
  '2026-12-29': ['현미밥(친환경)*', '계란국(1)(국내산계란)*', '새우튀김(9)(국내산새우)*', '돼지고기불고기(10)(무항생제국내산돈육)*', '된장찌개(5.6)(국내산)*'],
  '2026-12-30': ['기장밥(친환경)*', '어묵국(5.6)(국내산어묵)*', '땅콩강정(4)(국내산땅콩)*', '오이무침(친환경)*', '배추김치(국내산)*'],
  '2026-12-31': ['잡곡밥(친환경)*', '된장국(5.6)(국내산)*', '새우튀김(9)(국내산새우)*', '돼지고기불고기(10)(무항생제국내산돈육)*', '배추김치(국내산)*'],
};

function exampleMonth(ym) {
  const days = {};
  const menus = [MENU_A, MENU_B, MENU_C, MENU_D, MENU_E, MENU_F, MENU_G];
  const [y, m] = ym.split('-').map(Number);
  let i = 0;
  monthDays(y, m).forEach(date => {
    if (isWeekend(date)) return;
    if (date.endsWith('-12-25') || date.endsWith('-01-01')) return;
    if (DEC_2026[date]) {
      const menu = DEC_2026[date];
      days[date] = {
        dishes: menu.map(x => parseDishes(x)[0]),
        cal: '612 Kcal',
        kind: '중식',
        nutrition: '탄수화물 98g · 단백질 24g · 지방 16g',
      };
      return;
    }
    const menu = menus[i++ % menus.length];
    days[date] = {
      dishes: menu.map(x => parseDishes(x)[0]),
      cal: '612 Kcal',
      kind: '중식',
      nutrition: '탄수화물 98g · 단백질 24g · 지방 16g',
    };
  });
  return { ok: true, ym, days, source: 'example' };
}

/* ───────── 달 단위로 읽기 (캐시 우선) ───────── */
export async function loadMonth(ym, opts = {}) {
  if (mem.has(ym) && !opts.force) {
    const hit = mem.get(ym);
    if (hit.source === 'neis') return hit;
  }
  let cached = null;
  try { cached = await dbGet(cacheKey(ym)); } catch (e) { cached = null; }
  // v1.4 — 학교가 등록되고 '예시 식단'을 켜지 않았으면 실제 나이스로 부른다 (키는 있어도 없어도)
  const useExample = !schoolConfigured() || !!(S.settings.meal && S.settings.meal.useExample);

  if (opts.force && !useExample) {
    const r = await fetchMonth(ym);
    if (r.ok) {
      try { await dbSet(cacheKey(ym), r); } catch (e) { /* 무시 */ }
      mem.set(ym, r);
      return r;
    }
  }
  if (cached && cached.days && Object.keys(cached.days).length) {
    const out = Object.assign({}, cached, { ym, cached: true });
    mem.set(ym, out);
    if (!useExample && opts.background !== false) refreshInBackground(ym);
    return out;
  }
  if (!useExample) {
    const r = await fetchMonth(ym);
    if (r.ok) {
      try { await dbSet(cacheKey(ym), r); } catch (e) { /* 무시 */ }
      mem.set(ym, r);
      return r;
    }
  }
  const ex = exampleMonth(ym);
  try { await dbSet(cacheKey(ym), ex); } catch (e) { /* 무시 */ }   // 예시 달도 기기에 남겨 둔다
  mem.set(ym, ex);
  return ex;
}

async function refreshInBackground(ym) {
  const r = await fetchMonth(ym);
  if (r.ok) {
    try { await dbSet(cacheKey(ym), r); } catch (e) { /* 무시 */ }
    mem.set(ym, r);
  }
}

export function cachedMonths() { return [...mem.keys()].sort(); }

/* ───────── 알레르기 겹침 (v1.3 3차 — 어떤 음식 때문인지까지) ───────── */
/** 순수 우유 급식 품목(우유·흰우유·저지방우유 …) — 우유 알레르기 표시에서는 뺐다 */
const PURE_MILK = /^(우유|흰우유|저지방우유|무지방우유|멸균우유|유기농우유|목초우유|저온살균우유|가공우유)$/;
export function isPureMilkDish(name) {
  return PURE_MILK.test(String(name || '').replace(/\s+/g, ''));
}

/** 그 음식이 이 알레르기를 일으키는가 */
function dishHas(d, a) {
  if (a.code === 2 && isPureMilkDish(d.name)) return false;   // 단독 우유는 통과시킨다
  return (d.codes || []).includes(a.code) || a.kw.some(k => String(d.name).includes(k));
}

/** 학생 한 명 × 그 날 식단 → 걸린 알레르기와 **그 원인 음식** 짝
 *  { student, allergens:['우유'], dishes:['크림파스타'], pairs:[{dish, allergen}] } */
function matchStudent(s, dishes) {
  const al = studentAllergies(s);
  if (!al.length) return null;
  const pairs = [], allergens = [];
  al.forEach(a => {
    // 학생정보에 적어 둔 그대로(예: '계란')를 보여 준다 — 번호로 적었으면 공식 이름
    const raw = (s.allergies || []).find(v => { const o = allergenOf(v); return o && o.code === a.code; });
    const label = raw && !/^\d+$/.test(String(raw)) ? String(raw) : a.name;
    let hit = false;
    dishes.forEach(d => {
      if (!dishHas(d, a)) return;
      hit = true;
      if (!pairs.some(p => p.dish === d.name && p.allergen === label)) pairs.push({ dish: d.name, allergen: label });
    });
    if (hit) allergens.push(label);
  });
  if (!pairs.length) return null;
  const names = [];
  pairs.forEach(p => { if (!names.includes(p.dish)) names.push(p.dish); });
  return { student: s, allergens, dishes: names, pairs };
}

/** 그 날 식단에 들어 있는 알레르기 유발 학생 목록
 *  · 단독 우유(급식용 우유 한 품목)는 우유 알레르기 학생이 미신청이라 매일 뜨지 않게 제외
 *  · 우유가 들어간 요리·반찬(카레라이스(2.6), 감자수프(2), 요구르트(2) 등)는 그대로 알린다 */
export function allergyHits(day) {
  if (!day || !Array.isArray(day.dishes)) return [];
  return students().map(s => matchStudent(s, day.dishes)).filter(Boolean);
}

/** 음식 이름 → 그 음식 때문에 걸린 학생들 [{student, allergens:['우유']}] (달력 칸의 음식 줄에 붙이는 태그) */
export function dishHits(day) {
  const map = new Map();
  allergyHits(day).forEach(h => h.pairs.forEach(p => {
    if (!map.has(p.dish)) map.set(p.dish, []);
    const list = map.get(p.dish);
    const ex = list.find(x => x.student.id === h.student.id);
    if (ex) { if (!ex.allergens.includes(p.allergen)) ex.allergens.push(p.allergen); }
    else list.push({ student: h.student, allergens: [p.allergen] });
  }));
  return map;
}

/** '이름(알레르기)' */
export function whoText(list) {
  return list.map(x => `${x.student.name}(${x.allergens.join('·')})`).join(', ');
}

/** 달력 칸처럼 좁은 곳에 쓰는 짧은 문구 — 같은 알레르기끼리 묶고, 3명부터는 `외 N`
 *  예) `이서아·김민준(우유)` · `최하윤(새우)` · `이서아·김민준(우유) 외 2` */
export function whoShort(list) {
  if (!list || !list.length) return '';
  const groups = new Map();
  list.forEach(x => {
    const k = x.allergens.join('·');
    const arr = groups.get(k) || [];
    arr.push(x.student.name);
    groups.set(k, arr);
  });
  const parts = [...groups.entries()].map(([al, names]) => ({ text: `${names.join('·')}(${al})`, n: names.length }));
  const use = list.length <= 2 ? parts : parts.slice(0, 1);
  const shown = use.reduce((a, x) => a + x.n, 0);
  const rest = list.length - shown;
  return use.map(x => x.text).join(' ') + (rest > 0 ? ` 외 ${rest}` : '');
}

/** 오늘 점심 줄에 붙일 짧은 문구 — 음식 → 학생 순서
 *  예) `계란찜: 김민수(계란), 최하윤(계란)` · `크림파스타: 이서아(우유)` */
export function lunchAllergyLine(day) {
  const map = dishHits(day);
  if (!map.size) return '';
  return [...map.entries()].map(([dish, list]) => `${dish}: ${whoText(list)}`).join(' · ');
}

/** 알레르기 음식 이름 목록 (그 날) */
export function badDishNames(day) {
  return [...dishHits(day).keys()];
}

export function dishText(day) {
  if (!day) return '';
  return (day.dishes || []).map(d => d.name).join(' · ');
}
export { ALLERGENS };
