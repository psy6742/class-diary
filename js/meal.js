/* ══════════════════════════════════════════════════════════════
   meal.js — 급식 (NEIS 교육정보 개방 포털 mealServiceDietInfo)
   · 구조는 실제 API(NEIS)에 맞추고, 키가 없으면 '예시 식단'을 만든다.
   · 받아 온 달은 IndexedDB('meal:<교육청>:<학교>:<YYYY-MM>')에 남겨
     달이 지나도 지워지지 않는다 (◀ ▶로 언제든 다시 본다).
   ══════════════════════════════════════════════════════════════ */
import { S, students, studentAllergies, allergenOf } from './store.js';
import { dbGet, dbSet } from './db.js';
import { ALLERGENS } from './store.js';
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

/* ───────── NEIS 호출 (구조 반영) ───────── */
function neisUrl(path, params) {
  const u = new URL(`${NEIS}/${path}`);
  u.searchParams.set('Type', 'json');
  u.searchParams.set('pIndex', '1');
  u.searchParams.set('pSize', '100');
  const key = String((S.settings.meal && S.settings.meal.key) || '').trim();
  if (key) u.searchParams.set('KEY', key);
  Object.keys(params).forEach(k => { if (params[k] != null && params[k] !== '') u.searchParams.set(k, params[k]); });
  return u.toString();
}

/** 학교 검색 — 교육청 코드 + 학교명 */
export async function searchSchool(name, officeCode) {
  const key = String((S.settings.meal && S.settings.meal.key) || '').trim();
  if (!key) return { ok: false, error: 'NEIS 인증키가 없습니다', rows: [] };
  try {
    const res = await fetch(neisUrl('schoolInfo', { ATPT_OFCDC_SC_CODE: officeCode, SCHUL_NM: name }), { cache: 'no-store' });
    const j = await res.json();
    const row = j.schoolInfo && j.schoolInfo[1] && j.schoolInfo[1].row;
    return { ok: !!row, rows: (row || []).map(r => ({ officeCode: r.ATPT_OFCDC_SC_CODE, officeName: r.ATPT_OFCDC_SC_NM, schoolCode: r.SD_SCHUL_CODE, schoolName: r.SCHUL_NM, kind: r.SCHUL_KND_SC_NM, address: r.ORG_RDNMA })) };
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
  const key = String((S.settings.meal && S.settings.meal.key) || '').trim();
  if (!key) return { ok: false, error: 'NEIS 인증키가 없습니다' };
  try {
    const res = await fetch(neisUrl('mealServiceDietInfo', {
      ATPT_OFCDC_SC_CODE: s.officeCode, SD_SCH_ID: s.schoolCode,
      MLSV_YMD: `${ym.replace('-', '')}01`, MLSV_YMD_TO: `${ym.replace('-', '')}${pad2(last)}`,
    }), { cache: 'no-store' });
    const j = await res.json();
    const rows = (j.mealServiceDietInfo && j.mealServiceDietInfo[1] && j.mealServiceDietInfo[1].row) || [];
    if (!rows.length) return { ok: false, error: '급식 정보가 없습니다' };
    const days = {};
    rows.forEach(r => {
      const date = `${String(r.MLSV_YMD).slice(0, 4)}-${String(r.MLSV_YMD).slice(4, 6)}-${String(r.MLSV_YMD).slice(6, 8)}`;
      const kind = r.MMEAL_SC_NM || '중식';
      if (kind !== '중식') return;
      days[date] = { dishes: parseDishes(r.DDISH_NM), cal: String(r.CAL_INFO || '').replace(/\s+/g, ' ').trim(), kind, origin: r.ORPLC_INFO, nutrition: String(r.NTR_INFO || '').split(' ').slice(0, 6).join(' ') };
    });
    return { ok: true, ym, days, source: 'neis' };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

/** "콩나물국(5.6)<br/>제육볶음(10)" → [{name, codes:[5,6]}] */
export function parseDishes(raw) {
  return String(raw || '').replace(/<br\s*\/?>/gi, '\n').split(/\n|,/).map(s => s.trim()).filter(Boolean).map(s => {
    const codes = [];
    const m = s.match(/\(([\d.\s]+)\)\s*$/);
    let name = s;
    if (m) {
      m[1].split('.').map(x => Number(String(x).trim())).filter(n => n > 0).forEach(n => codes.push(n));
      name = s.slice(0, m.index).trim();
    }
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

function exampleMonth(ym) {
  const days = {};
  const menus = [MENU_A, MENU_B, MENU_C, MENU_D, MENU_E, MENU_F, MENU_G];
  const [y, m] = ym.split('-').map(Number);
  let i = 0;
  monthDays(y, m).forEach(date => {
    if (isWeekend(date)) return;
    if (date.endsWith('-12-25') || date.endsWith('-01-01')) return;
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
  const useExample = !schoolConfigured() || !(S.settings.meal && S.settings.meal.key) || (S.settings.meal && S.settings.meal.useExample);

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
    // 명렬표에 적어 둔 그대로(예: '계란')를 보여 준다 — 번호로 적었으면 공식 이름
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
