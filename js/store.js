/* ══════════════════════════════════════════════════════════════
   store.js — 기기 안의 학급일지 데이터
   · settings(한 벌) + 학년도별 기록(year:2026 …)
   · 모든 변경은 touch()로 알리고, 저장은 잠깐 모아서 한다.
   ══════════════════════════════════════════════════════════════ */
import * as db from './db.js';
import { todayISO, addDaysISO, uid, sortByNum, wdKey, WEEKDAYS } from './util.js';

export const S = { settings: null, years: {}, year: null, ready: false, firstRun: false };

const listeners = new Set();
export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function emit(detail = {}) { listeners.forEach(fn => { try { fn(detail); } catch (e) { console.error(e); } }); }

/* ───────── 기본값 ───────── */
export function defaultPeriods(subjects) {
  const times = [['09:00', '09:40'], ['09:50', '10:30'], ['10:40', '11:20'], ['11:30', '12:10'], ['13:00', '13:40'], ['13:50', '14:30']];
  return times.map((t, i) => ({ no: i + 1, start: t[0], end: t[1], subject: subjects[i] || '' }));
}

export function defaultTimetable() {
  return {
    mon: defaultPeriods(['국어', '수학', '영어', '사회', '미술', '창체']),
    tue: defaultPeriods(['국어', '수학', '체육', '과학', '음악', '자율']),
    wed: defaultPeriods(['수학', '국어', '영어', '도덕', '미술', '동아리']),
    thu: defaultPeriods(['국어', '수학', '사회', '체육', '영어', '창체']),
    fri: defaultPeriods(['수학', '국어', '과학', '음악', '실과', '창체']),
  };
}

export function defaultSettings(year) {
  return {
    appVersion: 1,
    sample: false,
    year: year,
    years: [year],
    schoolName: '',
    className: '3학년 2반',
    teacherName: '김',
    baseWorkdays: 15,
    timetable: { [year]: defaultTimetable() },
    playground: { [year]: {} },        // v1.4-2 — 요일·교시별 운동장 사용 (v1.8.1 — timetable 교시 .room='운동장' 으로 옮겨 옛 값도 읽는다)
    holidays: { [year]: [] },
    vacations: { [year]: [] },
    calendarUrl: '',
    semesterEnd: { [year]: `${year + 1}-02-26` },
    /* v1.8.1 — 1·2학기 종료일 (비어 있으면 기존 학기말 semesterEnd 로 계산) */
    semesterEnd1: { [year]: '' },
    semesterEnd2: { [year]: '' },
    /* v1.8.1 — 특별실 사용 조건 규칙 · 점심시간 운동장 놀이 규칙 */
    roomRules: { [year]: [] },
    lunchRules: { [year]: [] },
    // v1.3 — 학교 정보(NEIS) · 급식 · 미세먼지 동네
    school: { officeCode: '', officeName: '', schoolCode: '', schoolName: '', kind: '초등학교' },
    meal: { key: '', useExample: true },
    air: { region: '답십리1동', station: '', lat: null, lon: null, url: '', code: '09230105' },
    leaveEnabled: true,                        // v1.4.2 — 하교 기능 사용
    seats: {},                                 // v1.4.2 — 자리배치도 설정 자리(실제 배치는 학년도 기록 y.seats)
    theme: 'cream',                            // v1.4.4 — 화면 테마 (cream·snow·butter·lavender·peach·night)
    layout: 'auto',                            // v1.4.4 — 화면 배치 (auto·landscape·portrait)
    rotation: 0,                               // v1.5 — 화면 돌리기 (0·90·-90)
    evalLevels: { [year]: defaultEvalLevelDefs(4) },  // v1.5 — 학년도별 평가 단계 (3·4단계 · 기호 · 문구)
    bookmarks: [],                             // v1.7.8 — 정보 탭 ⭐ 즐겨찾기 (사이트 이름·주소·메모 · v1.7.9 tabId)
    bookmarkTabs: [],                          // v1.7.9 — ⭐ 즐겨찾기 세부 탭 (학년도 무관 전역 공통)
    view: { tab: 'today' },
    showVacBadge: true,                        // v1.8.6 — 헤더 방학 디데이 배지 표시 (설정 → 학사일정)
  };
}

/* ══════════════════════════════════════════════════════════════
   v1.4.2 — 설정 틀 보정 (ensureSettingsSchema)
   · v1.0~v1.3 백업(JSON)에는 school · meal · air · leaveEnabled · seats 가
     통째로 없을 수 있다. 그대로 쓰면 설정 화면·학교 찾기·급식에서 TypeError 가 나고
     창이 비어 버린다(‘학교 찾기 무반응’의 원인).
   · defaultSettings 를 기준으로 빠진 객체·값만 채우고, 이미 저장된 값은 건드리지 않는다.
   · 앱 시작 · 파일 불러오기 · 드라이브 복원 뒤에 반드시 한 번 돈다.
   ══════════════════════════════════════════════════════════════ */
export function ensureSettingsSchema() {
  const nowYear = new Date().getFullYear();
  if (!S.settings || typeof S.settings !== 'object') S.settings = defaultSettings(Number(S.year) || nowYear);
  const st = S.settings;
  const base = defaultSettings(Number(st.year) || Number(S.year) || nowYear);

  if (!Array.isArray(st.years) || !st.years.length) st.years = [Number(st.year) || Number(S.year) || nowYear];
  st.years = st.years.map(Number).filter(y => y > 1900).sort((a, b) => a - b);
  if (!st.years.length) st.years = [nowYear];
  if (!st.years.includes(Number(st.year))) st.year = st.years[st.years.length - 1];
  if (!S.years || typeof S.years !== 'object') S.years = {};
  if (!S.year || !st.years.includes(Number(S.year))) S.year = Number(st.year) || st.years[st.years.length - 1];

  // 한 벌짜리 객체 설정 — 기본값 위에 저장된 값만 덮어 빠진 키까지 채운다
  ['school', 'meal', 'air', 'view', 'semesterEnd', 'seats'].forEach(k => {
    const dv = base[k];
    if (dv && typeof dv === 'object' && !Array.isArray(dv)) {
      const cur = st[k];
      st[k] = Object.assign({}, dv, (cur && typeof cur === 'object' && !Array.isArray(cur)) ? cur : {});
    } else if (st[k] == null) {
      st[k] = dv;
    }
  });
  ['timetable', 'holidays', 'vacations', 'playground', 'semesterEnd1', 'semesterEnd2', 'roomRules', 'lunchRules'].forEach(k => {
    if (!st[k] || typeof st[k] !== 'object' || Array.isArray(st[k])) st[k] = {};
  });
  ['semesterEnd1', 'semesterEnd2'].forEach(k => { if (typeof st[k][st.year] !== 'string') st[k][st.year] = ''; });
  ['roomRules', 'lunchRules'].forEach(k => { if (!Array.isArray(st[k][st.year])) st[k][st.year] = []; });
  if (typeof st.leaveEnabled !== 'boolean') st.leaveEnabled = true;
  if (typeof st.showVacBadge !== 'boolean') st.showVacBadge = true;   // v1.8.6 — 방학 디데이 배지 (기본 ON · 백업 포함)
  // v1.4.4 — 화면 테마·배치 (옛 백업·다른 기기에서 와도 아는 값으로 맞춘다)
  const THEME_IDS = ['cream', 'snow', 'butter', 'lavender', 'peach', 'night'];
  if (!THEME_IDS.includes(st.theme)) st.theme = 'cream';
  if (!['auto', 'landscape', 'portrait'].includes(st.layout)) st.layout = 'auto';
  // v1.5 — 화면 돌리기 (0·90·-90). 옛 백업에 없으면 이 기기의 localStorage 값을 살린다
  if (st.rotation == null) {
    let r = 0;
    try { r = Number(localStorage.getItem('cd-rot')) || 0; } catch (e) { r = 0; }
    st.rotation = r === 90 || r === -90 ? r : 0;
  } else if (![0, 90, -90].includes(Number(st.rotation))) st.rotation = 0;
  st.sample = !!st.sample;
  if (!Array.isArray(st.bookmarks)) st.bookmarks = [];          // v1.7.8 — ⭐ 즐겨찾기
  if (!Array.isArray(st.bookmarkTabs)) st.bookmarkTabs = [];    // v1.7.9 — ⭐ 즐겨찾기 세부 탭
  if (!Number.isFinite(Number(st.baseWorkdays)) || Number(st.baseWorkdays) < 1) st.baseWorkdays = 15;
  if (st.className == null) st.className = '3학년 2반';
  if (st.teacherName == null) st.teacherName = '';

  st.years.forEach(y => {
    /* v1.8.1 — 시간표는 요일 키(mon·tue…) 객체다. 이 검사가 배열만 통과시켜 설정을 열 때마다 시간표(전담·특별실 포함)가 초기화되던 문제 수정 */
    if (!st.timetable[y] || typeof st.timetable[y] !== 'object' || Array.isArray(st.timetable[y]) || !Object.keys(st.timetable[y]).length) st.timetable[y] = defaultTimetable();
    if (!st.playground[y] || typeof st.playground[y] !== 'object' || Array.isArray(st.playground[y])) st.playground[y] = {};
    if (!Array.isArray(st.holidays[y])) st.holidays[y] = [];
    if (!Array.isArray(st.vacations[y])) st.vacations[y] = [];
    if (!st.semesterEnd[y]) st.semesterEnd[y] = `${Number(y) + 1}-02-26`;
    if (typeof st.semesterEnd1[y] !== 'string') st.semesterEnd1[y] = '';
    if (typeof st.semesterEnd2[y] !== 'string') st.semesterEnd2[y] = '';
    if (!Array.isArray(st.roomRules[y])) st.roomRules[y] = [];
    if (!Array.isArray(st.lunchRules[y])) st.lunchRules[y] = [];
    /* v1.8.1 — 옛 '운동장 사용 스케줄'(playground[학년도][요일]=교시[])을 시간표 교시 .room='운동장' 으로 옮긴다 */
    const pg = st.playground[y];
    if (pg && typeof pg === 'object' && Object.keys(pg).length) {
      const tt = st.timetable[y] || [];
      Object.entries(pg).forEach(([wd, nos]) => {
        const arr = Array.isArray(nos) ? nos.map(Number) : [];
        (Array.isArray(tt[wd]) ? tt[wd] : []).forEach(p => { if (arr.includes(Number(p.no)) && !p.room) p.room = '운동장'; });
      });
      st.playground[y] = {};
    }
  });
  // v1.5 — 학년도별 평가 단계(3·4단계, 기호·문구) 틀
  if (!st.evalLevels || typeof st.evalLevels !== 'object' || Array.isArray(st.evalLevels)) st.evalLevels = {};
  st.years.forEach(y => {
    const v = st.evalLevels[y];
    const ok = v && Array.isArray(v.levels) && v.levels.length >= 2 && v.levels.length <= 4;
    if (!ok) st.evalLevels[y] = { levels: defaultEvalLevelDefs(4) };
  });

  // 학년도 기록 — 손상·누락된 배열·객체를 되살린다 (seats · leave 포함)
  st.years.forEach(y => {
    if (!S.years[y] || typeof S.years[y] !== 'object') S.years[y] = emptyYear(y);
    const d = S.years[y];
    if (Number(d.year) !== Number(y)) d.year = Number(y);
    ['students', 'events', 'counsel', 'checklists', 'todos', 'infos', 'evals', 'memos'].forEach(k => { if (!Array.isArray(d[k])) d[k] = []; });
    ['leave', 'leaveSubject', 'leaveSubjects', 'leaveDays', 'leaveSubjectDays', 'afterPrograms', 'seats', 'seatNumByMonth'].forEach(k => {
      if (!d[k] || typeof d[k] !== 'object' || Array.isArray(d[k])) d[k] = {};
    });
    if (!Array.isArray(d.memoTabs) || !d.memoTabs.length) d.memoTabs = DEFAULT_MEMO_TABS.map(t => ({ ...t }));
    if (!d.days || typeof d.days !== 'object' || Array.isArray(d.days)) d.days = {};
    if (!Array.isArray(d.checkTabs) || !d.checkTabs.length) d.checkTabs = DEFAULT_CHECK_TABS.map(t => ({ ...t }));
    d.students.forEach(s => { if (!Array.isArray(s.allergies)) s.allergies = []; normalizeStudent(s); });
  });
  return st;
}

/* 파일 불러오기·드라이브 복원 뒤에 앱이 할 일 (예: 옛 예시 20명 갱신) */
let afterImportHandler = null;
export function setAfterImport(fn) { afterImportHandler = fn; }

export function emptyYear(year) {
  return {
    year, students: [], days: {}, events: [], counsel: [], checklists: [], todos: [],
    infos: [], checkTabs: null, evals: [], leave: {}, leaveSubject: {}, leaveSubjects: {},
    leaveDays: {}, leaveSubjectDays: {},        // v1.7.9 — 분기 안 요일별 하교 태그·방과후 과목
    afterPrograms: {},
    seats: {},                                  // v1.4.2 — 자리배치도 (월별)
    memoTabs: null,                             // v1.5.2 — 메모 안쪽 탭 (없으면 기본 4개)
    memos: [],                                  // v1.5.2 — 메모 카드
    workMemos: [],                              // v1.6.1 — 업무 탭 메모 (첨부 사진·획은 'workfiles:학년도')
    seatNumRule: null,                          // v1.5.2 — 자리 번호 범위·제외 (학년도 기본)
    seatNumByMonth: {},                         // v1.5.2 — 달마다 임시로 고친 번호 범위·제외
    updatedAt: new Date().toISOString()
  };
}

/* ───────── v1.3 새 기록 틀 ───────── */
export const DEFAULT_CHECK_TABS = [
  { id: 'tab-docs', name: '서류제출' },
  { id: 'tab-diary', name: '일기' },
  { id: 'tab-eval', name: '평가' },
];
/* v1.5.2 — 메모 안쪽 탭 기본값 */
export const DEFAULT_MEMO_TABS = [
  { id: 'mt-class', name: '수업 메모' },
  { id: 'mt-work', name: '업무 메모' },
  { id: 'mt-meet', name: '회의·연수' },
  { id: 'mt-me', name: '개인 메모' },
];

export const ALLERGENS = [
  { code: 1, name: '난류', kw: ['계란', '달걀', '난류'] },
  { code: 2, name: '우유', kw: ['우유', '유제품', '치즈', '버터'] },
  { code: 3, name: '메밀', kw: ['메밀'] },
  { code: 4, name: '땅콩', kw: ['땅콩'] },
  { code: 5, name: '대두', kw: ['대두', '콩', '두부', '된장'] },
  { code: 6, name: '밀', kw: ['밀', '빵', '국수', '파스타'] },
  { code: 7, name: '고등어', kw: ['고등어'] },
  { code: 8, name: '게', kw: ['게', '꽃게'] },
  { code: 9, name: '새우', kw: ['새우'] },
  { code: 10, name: '돼지고기', kw: ['돼지', '삼겹', '불고기'] },
  { code: 11, name: '복숭아', kw: ['복숭아'] },
  { code: 12, name: '토마토', kw: ['토마토'] },
  { code: 13, name: '아황산류', kw: ['아황산'] },
  { code: 14, name: '호두', kw: ['호두'] },
  { code: 15, name: '닭고기', kw: ['닭'] },
  { code: 16, name: '쇠고기', kw: ['소고기', '쇠고기', '한우'] },
  { code: 17, name: '오징어', kw: ['오징어'] },
  { code: 18, name: '조개류', kw: ['조개', '굴', '전복'] },
  { code: 19, name: '잣', kw: ['잣'] },
];
export function allergenName(code) {
  const a = ALLERGENS.find(x => x.code === Number(code));
  return a ? a.name : '';
}
export function allergenOf(value) {
  if (value == null || value === '') return null;
  const s = String(value).trim();
  if (/^\d+$/.test(s)) return ALLERGENS.find(a => a.code === Number(s)) || null;
  return ALLERGENS.find(a => a.name === s)
    || ALLERGENS.find(a => (a.kw || []).includes(s))            // '계란'→난류, '두부'→대두 처럼 별칭도 찾는다
    || ALLERGENS.find(a => String(a.name).includes(s) || s.includes(a.name)) || null;
}

/* ───────── 불러오기 ───────── */
export async function bootStore() {
  let settings = null;
  try { settings = await db.dbGet('settings'); } catch (e) { console.warn(e); }
  S.firstRun = false;
  if (!settings || !settings.years || !settings.years.length) {
    const y = new Date().getFullYear();
    settings = defaultSettings(y);
    S.firstRun = true;
  }
  S.settings = settings;
  const yearList = settings.years.slice().sort((a, b) => a - b);
  S.settings.years = yearList;
  let year = settings.year && yearList.includes(settings.year) ? settings.year : yearList[yearList.length - 1];
  S.year = year;

  // 열어 둔 학년도 + 새 학년도를 메모리에
  for (const y of yearList) {
    let d = null;
    try { d = await db.dbGet('year:' + y); } catch (e) { /* 없음 */ }
    S.years[y] = d || emptyYear(y);
    if (!S.years[y].days) S.years[y].days = {};
    if (!Array.isArray(S.years[y].students)) S.years[y].students = [];
    if (!Array.isArray(S.years[y].events)) S.years[y].events = [];
    if (!Array.isArray(S.years[y].counsel)) S.years[y].counsel = [];
    if (!Array.isArray(S.years[y].checklists)) S.years[y].checklists = [];
    if (!Array.isArray(S.years[y].todos)) S.years[y].todos = [];
    if (!Array.isArray(S.years[y].infos)) S.years[y].infos = [];
    if (!Array.isArray(S.years[y].evals)) S.years[y].evals = [];
    if (!Array.isArray(S.years[y].memos)) S.years[y].memos = [];
    if (!Array.isArray(S.years[y].workMemos)) S.years[y].workMemos = [];
    if (!Array.isArray(S.years[y].memoTabs) || !S.years[y].memoTabs.length) S.years[y].memoTabs = DEFAULT_MEMO_TABS.map(t => ({ ...t }));
    if (!S.years[y].seatNumByMonth || typeof S.years[y].seatNumByMonth !== 'object') S.years[y].seatNumByMonth = {};
    if (!S.years[y].leave || typeof S.years[y].leave !== 'object') S.years[y].leave = {};
    if (!S.years[y].leaveSubject || typeof S.years[y].leaveSubject !== 'object') S.years[y].leaveSubject = {};
    if (!S.years[y].leaveSubjects || typeof S.years[y].leaveSubjects !== 'object') S.years[y].leaveSubjects = {};
    if (!S.years[y].afterPrograms || typeof S.years[y].afterPrograms !== 'object') S.years[y].afterPrograms = {};
    if (!Array.isArray(S.years[y].checkTabs) || !S.years[y].checkTabs.length) S.years[y].checkTabs = DEFAULT_CHECK_TABS.map(t => ({ ...t }));
    (S.years[y].students || []).forEach(st => { if (!Array.isArray(st.allergies)) st.allergies = []; normalizeStudent(st); });
  }
  if (!S.settings.school) S.settings.school = defaultSettings(year).school;
  if (!S.settings.meal) S.settings.meal = defaultSettings(year).meal;
  if (!S.settings.air) S.settings.air = defaultSettings(year).air;
  ['timetable', 'holidays', 'vacations', 'playground'].forEach(k => {
    if (!S.settings[k]) S.settings[k] = {};
  });
  yearList.forEach(y => {
    if (!S.settings.playground[y] || typeof S.settings.playground[y] !== 'object') S.settings.playground[y] = {};
    if (!S.settings.timetable[y]) S.settings.timetable[y] = defaultTimetable();
  });
  ensureSettingsSchema();          // v1.4.2 — 옛 기기 설정에 빠진 school·meal·air·leaveEnabled·seats 보충
  S.ready = true;
  return S;
}

export function yd(year) { return S.years[year || S.year]; }
export function Y() { return S.years[S.year]; }

/* ───────── 학생 ───────── */
/** v1.7.8 — 보호자1(기존 guardianRelation/guardianPhone 과 동기) · 보호자2 · ★ 주 연락처 · 학생 연락처 · 본교 형제
 *  옛 저장값(guardianRelation/guardianPhone 만 있는 학생)도 그대로 보호자 1로 읽는다 */
export function normalizeStudent(s) {
  if (!s || typeof s !== 'object') return s;
  if (s.guardian1Relation == null || s.guardian1Relation === '') s.guardian1Relation = s.guardianRelation || '모';
  if (s.guardian1Phone == null || s.guardian1Phone === '') s.guardian1Phone = s.guardianPhone || '';
  s.guardianRelation = s.guardian1Relation;          // 하위 호환 — 옛 이름으로 읽는 곳도 그대로 동작
  s.guardianPhone = s.guardian1Phone;
  if (s.guardian2Relation == null) s.guardian2Relation = '';
  if (s.guardian2Phone == null) s.guardian2Phone = '';
  if (s.primaryGuardian !== '1' && s.primaryGuardian !== '2') s.primaryGuardian = '1';
  if (s.primaryGuardian === '2' && !String(s.guardian2Phone || '').trim()) s.primaryGuardian = '1';
  if (s.studentPhone == null) s.studentPhone = '';
  if (s.siblings == null) s.siblings = '';
  return s;
}
export function students() { return (Y().students || []).slice().sort(sortByNum); }
export function studentById(id) { return (Y().students || []).find(s => s.id === id) || null; }
export function nextStudentNum() {
  const nums = (Y().students || []).map(s => Number(s.num) || 0);
  return (nums.length ? Math.max(...nums) : 0) + 1;
}
export function addStudent(data) {
  const s = normalizeStudent(Object.assign({
    id: uid('st'), num: nextStudentNum(), name: '', gender: '남', birth: '', note: '',
    guardian: '', guardianRelation: '모', guardianPhone: '', guardian1Relation: '모', guardian1Phone: '',
    guardian2Relation: '', guardian2Phone: '', primaryGuardian: '1', studentPhone: '', siblings: '',
    afterSchool: '', milk: true, memo: [],
    allergies: [], lifeMemos: [], createdAt: new Date().toISOString()
  }, data));
  Y().students.push(s);
  return s;
}

/* ───────── 하루 ───────── */
export const ATT = {
  present: { ko: '출석', short: 'O', cls: '' },
  absent: { ko: '결석', short: 'X', cls: 'abs' },
  late: { ko: '지각', short: '지', cls: 'late' },
  early: { ko: '조퇴', short: '조', cls: 'late' },
  field: { ko: '출석인정', short: '출', cls: 'fld' },   // v1.7.1 — 선택지 이름을 '출석인정'으로 통일 (저장값 status:'field' 는 그대로)
};

export function dayOf(date) { return Y().days[date] || null; }

export function ensureDay(date) {
  const y = Y();
  if (!y.days[date]) {
    y.days[date] = {
      date, year: S.year, attendance: {}, docs: {}, periods: null, memo: { strokes: [], text: '' },
      memo2: { text: '', strokes: [] },
      notice: '', todos: [], updatedAt: new Date().toISOString()
    };
  }
  return y.days[date];
}

export function basePeriods(date) {
  const tt = (S.settings.timetable && S.settings.timetable[S.year]) || {};
  const k = wdKey(date);
  const arr = tt[k];
  return Array.isArray(arr) ? arr.map(p => ({ ...p })) : [];
}

/** 그 날 실제 시간표 (그날 수정본이 있으면 그것) */
export function periodsFor(date) {
  const d = dayOf(date);
  if (d && Array.isArray(d.periods)) return d.periods;
  return basePeriods(date);
}

export function isCustomTimetable(date) {
  const d = dayOf(date);
  return !!(d && Array.isArray(d.periods) && d.custom);
}

/* ───────── v1.7.0 교과전담(전담) — 요일별 기본값 + 그 날만 덮어쓰기 ───────── */
/** 요일별 기본 시간표에서 그 교시의 전담 여부 (없으면 false) */
export function defaultSpecialist(date, no) {
  const tt = (S.settings.timetable && S.settings.timetable[S.year]) || {};
  const arr = tt[wdKey(date)] || [];
  const p = arr.find(x => Number(x.no) === Number(no));
  return !!(p && p.specialist === true);
}
/** 그 날 그 교시의 실제 전담 여부 — 그 날 값(specialist)이 있으면 그것, 없으면 요일 기본값 */
export function isSpecialist(date, idx) {
  const p = periodsFor(date)[idx];
  if (!p) return false;
  if (p.specialist !== undefined) return !!p.specialist;
  return defaultSpecialist(date, p.no != null ? p.no : idx + 1);
}
/** 그 날 그 교시만 전담 켜기/끄기 — 기존 필기·쪽수·진도는 그대로 둔다 */
export function setSpecialist(date, idx, on) {
  const p = ensurePeriod(date, idx);
  if (!p) return false;
  p.specialist = !!on;
  const d = ensureDay(date);
  d.updatedAt = new Date().toISOString();
  return !!on;
}

export function saveDay(date, patch) {
  const d = ensureDay(date);
  Object.assign(d, patch, { updatedAt: new Date().toISOString() });
  return d;
}

/* ───────── 교시별 쪽수 · 진도 · 필기 (v1.2) ───────── */
/** 그 날의 교시 기록을 실제 데이터로 만든다(기본 시간표면 복사해서 그 날 것으로) */
export function ensurePeriod(date, idx) {
  const d = ensureDay(date);
  if (!Array.isArray(d.periods)) {
    // v1.7.0 — 전담은 요일 기본값과 같으면 그 날 복사본에 굳히지 않는다(기본값을 바꾸면 따라가게)
    d.periods = periodsFor(date).map(p => {
      const c = { ...p };
      if (c.specialist !== undefined && !!c.specialist === defaultSpecialist(date, c.no)) delete c.specialist;
      return c;
    });
  }
  const p = d.periods[idx];
  if (!p) return null;
  if (!Array.isArray(p.strokes)) p.strokes = [];
  return p;
}
/** 쪽수(page)·진도(progress)·필기(strokes)를 그 날 교시에 저장 */
export function setPeriodField(date, idx, field, value) {
  const p = ensurePeriod(date, idx);
  if (!p) return null;
  p[field] = value;
  const d = ensureDay(date);
  d.updatedAt = new Date().toISOString();
  return p;
}
/** 그 날 적어 둔 필기 획 수 (교시별 + 예전 한 장 메모) */
export function strokeCount(date) {
  const ps = periodsFor(date);
  const per = ps.reduce((a, p) => a + ((p.strokes || []).length), 0);
  const d = dayOf(date);
  const legacy = (d && d.memo && Array.isArray(d.memo.strokes)) ? d.memo.strokes.length : 0;
  return per + legacy;
}

/* ───────── 생활 메모 (v1.2) ───────── */
export function lifeNotesOf(date) {
  const d = dayOf(date);
  return (d && Array.isArray(d.lifeNotes)) ? d.lifeNotes : [];
}
export function addLifeNote(date, text, at, studentId, studentIds) {
  const d = ensureDay(date);
  d.lifeNotes = Array.isArray(d.lifeNotes) ? d.lifeNotes : [];
  const n = { id: uid('ln'), at: at || new Date().toISOString(), text: String(text || '').trim() };
  if (studentId) n.studentId = studentId;
  /* v1.8.11 — 학생 선택(다중)으로 누가기록에 복사한 메모는 연결된 학생을 모두 남긴다 */
  if (Array.isArray(studentIds) && studentIds.length) {
    const ids = studentIds.filter(Boolean);
    if (ids.length) { n.studentIds = ids; if (!n.studentId) n.studentId = ids[0]; }
  }
  d.lifeNotes.push(n);
  d.updatedAt = new Date().toISOString();
  return n;
}
/* v1.8.8 — 저장된 생활 메모(누가기록) 수정 — 기록 시각(at)은 최초 기록 그대로 둔다 */
export function updateLifeNote(date, id, text) {
  const d = ensureDay(date);
  const n = (d.lifeNotes || []).find(x => x.id === id);
  if (!n) return null;
  n.text = String(text || '').trim();
  n.editedAt = new Date().toISOString();
  d.updatedAt = new Date().toISOString();
  /* 학생 누가기록(lifeMemos)에 같은 기록이 있으면 글만 함께 고친다 (at 유지) — v1.8.11 여러 학생 연결도 모두 */
  const linked = Array.isArray(n.studentIds) && n.studentIds.length ? n.studentIds.slice() : (n.studentId ? [n.studentId] : []);
  linked.forEach(sid => {
    const s = studentById(sid);
    if (s && Array.isArray(s.lifeMemos)) {
      const m = s.lifeMemos.find(x => x.noteId === n.id) || s.lifeMemos.find(x => !x.noteId && x.at === n.at);
      if (m) { m.text = n.text; m.editedAt = n.editedAt; }
    }
  });
  return n;
}
export function removeLifeNote(date, id) {
  const d = ensureDay(date);
  d.lifeNotes = (d.lifeNotes || []).filter(n => n.id !== id);
  d.updatedAt = new Date().toISOString();
}

export function attendanceOf(date) {
  const d = dayOf(date);
  return (d && d.attendance) || {};
}
export function attStatus(date, studentId) {
  const a = attendanceOf(date);
  return (a[studentId] && a[studentId].status) || 'present';
}
export function attReason(date, studentId) {
  const a = attendanceOf(date);
  return (a[studentId] && a[studentId].reason) || '';
}
export function setAttendance(date, studentId, status, reason, extra) {
  const d = ensureDay(date);
  if (!d.attendance) d.attendance = {};
  const prev = d.attendance[studentId] || {};
  if (status === 'present' && !reason) delete d.attendance[studentId];
  else {
    const rec = { status, reason: reason || '' };
    // v1.7.0 — 출석인정 사유 종류(kind: '체험학습' | '경조사-결혼' | '경조사-상') · 이전 기록의 종류는 유지
    const kind = (extra && extra.kind !== undefined) ? extra.kind : (status === 'field' ? prev.kind : undefined);
    if (kind) rec.kind = kind;
    // v1.7.7 — 안내 문구 팝업에서 입력한 상세값(목적지 · 사유 · 병명)을 사유 칸 뒤에 보여 준다
    // v1.7.8 — 저장할 때 앞에 붙은 중복 대괄호 접두사([체험학습] 등)는 떼어 낸다
    const detail = (extra && extra.detail !== undefined) ? cleanAttDetail(extra.detail) : (status === 'field' ? prev.detail : undefined);
    if (detail) rec.detail = detail;
    d.attendance[studentId] = rec;
  }
  d.updatedAt = new Date().toISOString();
}
/** v1.7.7 — 출석인정 기록에 남긴 상세값 (체험학습 목적지 · 경조사 사유 · 법정감염병 병명) */
export function attDetail(date, studentId) {
  const a = attendanceOf(date);
  return (a[studentId] && a[studentId].detail) || '';
}
export function setAttDetail(date, studentId, detail) {
  const d = ensureDay(date);
  const rec = d.attendance && d.attendance[studentId];
  if (!rec) return;
  const v = cleanAttDetail(detail);
  if (v) rec.detail = v; else delete rec.detail;
  d.updatedAt = new Date().toISOString();
}
/** v1.7.8 — 출석인정 상세값에서 중복 대괄호 접두사([체험학습] · [경조사] · [법정감염병] · [출석인정]) 제거 */
function cleanAttDetail(text) {
  let d = String(text == null ? '' : text).trim();
  const re = /^\s*\[(체험학습|경조사|경조사\s*\([^)]*\)|법정감염병|출석인정)\]\s*/;
  for (let i = 0; i < 3 && re.test(d); i++) d = d.replace(re, '').trim();
  return d;
}
/** v1.7.0 — 출석인정 사유 종류 (체험학습 · 경조사-결혼 · 경조사-상). 옛 기록은 없을 수 있다 */
export function attKind(date, studentId) {
  const a = attendanceOf(date);
  return (a[studentId] && a[studentId].kind) || '';
}
export function setAttKind(date, studentId, kind) {
  const d = ensureDay(date);
  const rec = d.attendance && d.attendance[studentId];
  if (!rec) return;
  if (kind) rec.kind = kind; else delete rec.kind;
  d.updatedAt = new Date().toISOString();
}
export function attendanceStats(date) {
  const list = students();
  const st = { total: list.length, present: 0, absent: 0, late: 0, early: 0, field: 0 };
  list.forEach(s => {
    const v = attStatus(date, s.id);
    if (v === 'absent') st.absent++;
    else if (v === 'field') st.field++;
    else if (v === 'late') { st.late++; st.present++; }
    else if (v === 'early') { st.early++; st.present++; }
    else st.present++;
  });
  st.present = st.total - st.absent - st.field;
  return st;
}

/** 이 달 출결 현황 — 수업일수·출석·결석·체험학습·지각·조퇴·출석률 */
export function monthAttendance(year, month) {
  const today = todayISO();
  const days = [];
  const last = new Date(year, month, 0).getDate();
  for (let i = 1; i <= last; i++) {
    const d = `${year}-${String(month).padStart(2, '0')}-${String(i).padStart(2, '0')}`;
    if (isSchoolDay(d)) days.push(d);
  }
  const elapsed = days.filter(d => d <= today);
  const c = { present: 0, absent: 0, field: 0, late: 0, early: 0 };
  elapsed.forEach(d => {
    const st = attendanceStats(d);
    c.present += st.present; c.absent += st.absent; c.field += st.field; c.late += st.late; c.early += st.early;
  });
  const attended = c.present + c.late + c.early;
  const base = attended + c.absent;            // 체험학습은 수업일수에서 뺀다
  return {
    school: days.length, elapsed: elapsed.length, ...c, attended,
    rate: base ? Math.round(attended / base * 1000) / 10 : 0,
  };
}

/** 학년도 누계 — 학생별 출석·결석·지각·조퇴·체험·출석률 */
export function yearAttendance(studentId) {
  const today = todayISO();
  const start = `${S.year}-03-01`;
  const c = { present: 0, absent: 0, field: 0, late: 0, early: 0 };
  if (today >= start) {
    for (let d = start; d <= today; d = addDaysISO(d, 1)) {
      if (!isSchoolDay(d)) continue;
      const v = attStatus(d, studentId);
      c[v] = (c[v] || 0) + 1;
    }
  }
  const attended = c.present + c.late + c.early;
  const base = attended + c.absent;
  return { ...c, attended, base, rate: base ? Math.round(attended / base * 1000) / 10 : 0 };
}

/** 학년도 수업일수 (3/1 ~ 오늘) */
export function schoolDaysSoFar() {
  const today = todayISO();
  const start = `${S.year}-03-01`;
  let n = 0;
  if (today >= start) for (let d = start; d <= today; d = addDaysISO(d, 1)) if (isSchoolDay(d)) n++;
  return n;
}

/* ───────── 일정 ───────── */
export const EVENT_KINDS = {
  school: { ko: '학사일정', cls: 'school', pill: 'amber', dot: '#C9902F' },
  counsel: { ko: '상담', cls: 'counsel', pill: 'mint', dot: '#3E9C88' },
  due: { ko: '마감', cls: 'due', pill: 'coral', dot: '#D9635B' },
  work: { ko: '업무', cls: 'work', pill: 'blue', dot: '#5A83CE' },
};
export function eventsOn(date) {
  const out = [];
  (Y().events || []).forEach(e => { if (e.date === date) out.push({ ...e, kind: e.kind || 'school' }); });
  (Y().counsel || []).forEach(c => {
    if (String(c.date || '').slice(0, 10) === date) out.push({ id: 'counsel-' + c.id, date, title: (studentById(c.studentId)?.name || '학생') + ' 상담', kind: 'counsel', time: String(c.date).slice(11, 16), refId: c.id });
  });
  (Y().checklists || []).forEach(c => {
    if (c.due === date) out.push({ id: 'due-' + c.id, date, title: c.title + ' 마감', kind: 'due', refId: c.id });
  });
  return out;
}
export function addEvent(ev) {
  const e = Object.assign({ id: uid('ev'), year: S.year, kind: 'school', time: '', desc: '' }, ev);
  Y().events.push(e);
  return e;
}
export function holidaysFor(year) {
  const arr = (S.settings.holidays && S.settings.holidays[year]) || [];
  return arr;
}
export function holidayOn(date) {
  const y = Number(String(date).slice(0, 4));
  // v1.8.0 — 해를 넘는 학년도(예: 3월~다음 해 2월)와 앞뒤 해에 등록한 공휴일·휴업일도 찾는다
  for (const yy of [y, y - 1, y + 1]) {
    const hit = holidaysFor(yy).find(h => h.date === date);
    if (hit) return hit;
  }
  return null;
}
export function vacationsFor(year) {
  return (S.settings.vacations && S.settings.vacations[year]) || [];
}
/** 그 날짜가 들어 있는 방학·휴업 기간 (해·학년도 경계를 넘어도 찾는다) */
export function vacationOf(date) {
  const y = Number(String(date).slice(0, 4));
  for (const yy of [y, y - 1, y + 1]) {
    const hit = vacationsFor(yy).find(v => v && v.from && v.to && date >= v.from && date <= v.to);
    if (hit) return hit;
  }
  return null;
}
export function isVacation(date) { return !!vacationOf(date); }
/** 쉬는 날 — 주말 · 공휴일 · 휴업일(공휴일로 등록) · 방학 */
export function isOffDay(date) {
  const d = new Date(date + 'T00:00:00');
  const wd = d.getDay();
  if (wd === 0 || wd === 6) return true;
  if (holidayOn(date)) return true;
  if (vacationOf(date)) return true;
  return false;
}
export function isSchoolDay(date) { return !isOffDay(date); }

/* ══════════════════════════════════════════════════════════════
   v1.8.6 — 방학 디데이 배지 (헤더) 
   · 학사일정 → 방학 설정에 등록된 가장 가까운 방학 시작일까지 남은 일수
   · 이모지 + 숫자만: 여름방학 🏖 N · 겨울방학 ⛄ N · 봄방학 🌸 N (오늘 시작·기간 중 = N 0)
   · 방학 이름이 없으면 시작 월로 종류를 정한다 (6~8월 여름 · 2월 봄 · 그 밖은 겨울)
   · 봄방학이 없으면 학기 종료일(1학기 → 여름 · 2학기/학기말 → 겨울)을 후보로 자동 사용
   ══════════════════════════════════════════════════════════════ */
const VAC_BADGE_META = {
  summer: { icon: '🏖', ko: '여름방학' },
  winter: { icon: '⛄', ko: '겨울방학' },
  spring: { icon: '🌸', ko: '봄방학' },
};
function vacDayNum(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  if (!m) return null;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86400000;
}
function vacTypeOf(v) {
  const label = String((v && v.label) || '');
  if (/여름/.test(label)) return 'summer';
  if (/겨울/.test(label)) return 'winter';
  if (/봄/.test(label)) return 'spring';
  const mo = Number(String((v && v.from) || '').slice(5, 7));
  if (mo >= 6 && mo <= 8) return 'summer';
  if (mo === 2) return 'spring';
  return 'winter';
}
/** 오늘 기준 가장 가까운 방학 디데이 — { type, icon, ko, days, text, title, from, to, ongoing } 또는 null */
export function vacBadgeInfo(date = todayISO()) {
  const st = (S && S.settings) || {};
  const vacs = st.vacations || {};
  const items = [];
  const add = (type, from, to, label, src) => {
    if (vacDayNum(from) == null) return;
    const to2 = (vacDayNum(to) != null && to >= from) ? to : from;
    items.push({ type, from, to: to2, label: label || '', src });
  };
  Object.keys(vacs).forEach(y => (Array.isArray(vacs[y]) ? vacs[y] : []).forEach(v => {
    if (v && v.from && v.to) add(vacTypeOf(v), v.from, v.to, v.label, 'vac');
  }));
  const years = new Set([...(st.years || []), Number(S.year) || 0, ...Object.keys(vacs).map(Number)].filter(y => y > 1900));
  const s1 = st.semesterEnd1 || {}, s2 = st.semesterEnd2 || {}, se = st.semesterEnd || {};
  const has = t => items.some(x => x.type === t);
  years.forEach(y => {
    /* 등록된 여름·겨울 방학이 없으면 학기 종료일을 그 방학 시작일로 본다 (봄방학이 없으면 자동으로 학기 기준) */
    if (!has('summer') && vacDayNum(s1[y]) != null) add('summer', s1[y], s1[y], '1학기 종료일', 'sem');
    if (!has('winter')) {
      const e2 = vacDayNum(s2[y]) != null ? s2[y] : (vacDayNum(se[y]) != null ? se[y] : '');
      if (e2) add('winter', e2, e2, '2학기 종료일', 'sem');
    }
  });
  if (!items.length) return null;
  /* 같은 종류가 붙어 있는 기간(해 경계로 나뉜 겨울방학 등)은 하나로 잇는다 */
  items.sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
  const merged = [];
  items.forEach(it => {
    const last = merged[merged.length - 1];
    if (last && last.type === it.type && vacDayNum(it.from) <= vacDayNum(last.to) + 1) {
      if (it.to > last.to) last.to = it.to;
      if (!last.label && it.label) last.label = it.label;
    } else merged.push({ ...it });
  });
  const tNum = vacDayNum(date);
  if (tNum == null) return null;
  let best = null;
  /* 지금 방학 기간이면 0 (시작일·기간 중 모두 0) */
  for (const it of merged) {
    const f = vacDayNum(it.from), e = vacDayNum(it.to);
    if (tNum >= f && tNum <= e) {
      if (!best || it.from < best.from) best = { ...it, days: 0, ongoing: true };
    }
  }
  if (!best) {
    for (const it of merged) {
      const diff = vacDayNum(it.from) - tNum;
      if (diff >= 0 && (!best || diff < best.days)) best = { ...it, days: diff, ongoing: false };
    }
  }
  if (!best) return null;
  const meta = VAC_BADGE_META[best.type] || VAC_BADGE_META.winter;
  const md = iso => { const s = String(iso).slice(5).replace('-', '/'); return s.replace(/^0/, '').replace('/0', '/'); };
  const title = best.ongoing
    ? `${meta.ko} 기간이에요 (${md(best.from)} ~ ${md(best.to)})`
    : `${meta.ko} 시작까지 ${best.days}일 (${md(best.from)})`;
  return {
    type: best.type, icon: meta.icon, ko: meta.ko, days: best.days, ongoing: !!best.ongoing,
    text: `${meta.icon} ${best.days}`, title, from: best.from, to: best.to,
  };
}

/* ───────── v1.7.7 — 출결 서류 제출 기본 마감일 ─────────
   1) 연속된 해당 출결(결석·출석인정)이 끝난 다음 등교일(복귀일) + 7일
      (예: 12/23 수요일까지 결석 → 12/24 목요일 복귀 → 12/31)
   2) 주말 · 공휴일(자율휴업일 포함)과 겹치면 → 그 다음 등교일
   3) 방학 기간과 겹치면 → 방학식(방학 전 마지막 등교일)의 직전 등교일로 당김 */
function nextSchoolDayAfter(date, limit = 120) {
  let d = date;
  for (let i = 0; i < limit; i++) {
    d = addDaysISO(d, 1);
    const vac = vacationOf(d);
    if (vac) { d = vac.to; continue; }            // 방학·휴업 기간은 건너뛴다
    if (isSchoolDay(d)) return d;
  }
  return '';
}
export function schoolDayOnOrBefore(date, limit = 150) {
  let d = date;
  for (let i = 0; i < limit; i++) { if (isSchoolDay(d)) return d; d = addDaysISO(d, -1); }
  return '';
}
/** 직전 등교일 (주말·공휴일·휴업일·방학을 건너뛴다) */
export function prevSchoolDayOf(date) {
  return schoolDayOnOrBefore(addDaysISO(date, -1));
}
export function docDeadline(date, studentId) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))) return '';
  if (!isSchoolDay(date)) return '';
  const isAway = d => { const s = attStatus(d, studentId); return s === 'absent' || s === 'field'; };
  if (!isAway(date)) return '';
  let end = date;
  for (let i = 0; i < 60; i++) {
    const nx = nextSchoolDayAfter(end);
    if (!nx || !isAway(nx)) break;
    end = nx;
  }
  const ret = nextSchoolDayAfter(end);            // 등교 복귀일
  if (!ret) return '';
  let d = addDaysISO(ret, 7);
  /* v1.8.0 — 주말 · 공휴일 · 휴업일(공휴일/휴업일로 등록) · 방학을 모두 건너뛴다.
     · 방학 기간과 겹치면 → 방학식(방학 전 마지막 등교일)의 직전 등교일
     · 휴업일·공휴일과 겹치면 → 그 다음 등교일 */
  for (let i = 0; i < 80; i++) {
    const vac = vacationOf(d);
    if (vac) {
      const banghak = schoolDayOnOrBefore(addDaysISO(vac.from, -1));   // 방학 전 마지막 등교일 = 방학식
      const before = banghak ? schoolDayOnOrBefore(addDaysISO(banghak, -1)) : '';
      return before || d;
    }
    if (isSchoolDay(d)) return d;
    const nx = nextSchoolDayAfter(d);
    if (!nx || nx <= d) return d;
    d = nx;
  }
  return d;
}

/* ══════════════════════════════════════════════════════════════
   v1.4-2 — 수업 없는 날 건너뛰기
   주말 · 공휴일(성탄절 등) · 방학 · 자율휴업일(공휴일로 등록) · 시간표가 빈 날
   ══════════════════════════════════════════════════════════════ */
export function hasClasses(date) {
  return isSchoolDay(date) && periodsFor(date).length > 0;
}
/** dir 만큼 움직여 가장 가까운 수업일 (없으면 그대로) */
export function stepClassDay(date, dir, limit = 200) {
  let d = date;
  for (let i = 0; i < limit; i++) {
    d = addDaysISO(d, dir);
    if (hasClasses(d)) return d;
  }
  return date;
}
export const prevClassDay = date => stepClassDay(date, -1);
export const nextClassDay = date => stepClassDay(date, 1);
/** 오늘처럼 '지금 열 날' — 수업일이면 그대로, 아니면 앞으로 가장 가까운 수업일(없으면 뒤로) */
export function upcomingClassDay(date, limit = 120) {
  if (hasClasses(date)) return date;
  for (let i = 1; i <= limit; i++) {
    const n = addDaysISO(date, i);
    if (hasClasses(n)) return n;
  }
  for (let i = 1; i <= limit; i++) {
    const p = addDaysISO(date, -i);
    if (hasClasses(p)) return p;
  }
  return date;
}

/* ───────── 저장 ───────── */
const pending = new Map();
let flushTimer = null;

function scheduleWrite(key, value) {
  pending.set(key, value);
  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = setTimeout(flushNow, 220);
}
export async function flushNow() {
  if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
  const entries = [...pending.entries()];
  pending.clear();
  for (const [k, v] of entries) {
    try { await db.dbSet(k, v); } catch (e) { console.error('저장 실패', k, e); }
  }
}

export function touch(detail = {}) {
  const y = Y();
  if (y) y.updatedAt = new Date().toISOString();
  if (S.settings) scheduleWrite('settings', S.settings);
  if (y) scheduleWrite('year:' + S.year, y);
  emit(detail);
}

export function saveSettingsOnly() {
  if (S.settings) scheduleWrite('settings', S.settings);
  emit({ silent: true });
}

/* ───────── 학년도 ───────── */
export function createYear(year, copyFrom) {
  if (S.settings.years.includes(year)) return false;
  S.settings.years.push(year);
  S.settings.years.sort((a, b) => a - b);
  S.years[year] = emptyYear(year);
  /* v1.8.0 — 새 학년도를 만들어도 학급 설정·키·주소(S.settings 의 한 벌 값)는 그대로 둔다.
     연도별로만 나뉘는 시간표·운동장·공휴일·방학·평가단계·학기말 날짜만 새 학년도 칸을 만든다. */
  if (!S.settings.evalLevels || typeof S.settings.evalLevels !== 'object') S.settings.evalLevels = {};
  if (!S.settings.evalLevels[year]) {
    const src = S.settings.evalLevels[copyFrom];
    S.settings.evalLevels[year] = src ? JSON.parse(JSON.stringify(src)) : { levels: defaultEvalLevelDefs(4) };
  }
  if (!S.settings.semesterEnd || typeof S.settings.semesterEnd !== 'object') S.settings.semesterEnd = {};
  if (!S.settings.semesterEnd[year]) S.settings.semesterEnd[year] = `${Number(year) + 1}-02-26`;
  ['semesterEnd1', 'semesterEnd2'].forEach(k => { if (!S.settings[k] || typeof S.settings[k] !== 'object') S.settings[k] = {}; if (typeof S.settings[k][year] !== 'string') S.settings[k][year] = ''; });
  ['roomRules', 'lunchRules'].forEach(k => {
    if (!S.settings[k] || typeof S.settings[k] !== 'object') S.settings[k] = {};
    const src = copyFrom ? S.settings[k][copyFrom] : null;
    S.settings[k][year] = src ? JSON.parse(JSON.stringify(src)) : [];
  });
  if (copyFrom && S.settings.timetable[copyFrom]) {
    S.settings.timetable[year] = JSON.parse(JSON.stringify(S.settings.timetable[copyFrom]));
  } else if (!S.settings.timetable[year]) {
    S.settings.timetable[year] = defaultTimetable();
  }
  if (copyFrom && S.settings.playground && S.settings.playground[copyFrom]) {
    S.settings.playground[year] = JSON.parse(JSON.stringify(S.settings.playground[copyFrom]));
  } else if (!S.settings.playground[year]) {
    S.settings.playground[year] = {};
  }
  if (!S.settings.holidays[year]) S.settings.holidays[year] = [];
  if (!S.settings.vacations[year]) S.settings.vacations[year] = [];
  scheduleWrite('year:' + year, S.years[year]);
  scheduleWrite('settings', S.settings);
  return true;
}

export async function switchYear(year) {
  if (!S.settings.years.includes(year)) return false;
  S.year = year;
  S.settings.year = year;
  if (!S.years[year]) {
    const d = await db.dbGet('year:' + year);
    S.years[year] = d || emptyYear(year);
  }
  scheduleWrite('settings', S.settings);
  return true;
}

export function deleteYear(year) {
  if (S.settings.years.length <= 1) return false;
  S.settings.years = S.settings.years.filter(y => y !== year);
  delete S.years[year];
  delete S.settings.timetable[year];
  delete S.settings.playground[year];
  delete S.settings.holidays[year];
  delete S.settings.vacations[year];
  ['semesterEnd1', 'semesterEnd2', 'roomRules', 'lunchRules'].forEach(k => { if (S.settings[k]) delete S.settings[k][year]; });
  if (S.year === year) S.year = S.settings.years[S.settings.years.length - 1];
  S.settings.year = S.year;
  db.dbDel('year:' + year).catch(() => {});
  scheduleWrite('settings', S.settings);
  return true;
}

/* ───────── 내보내기 / 가져오기 ───────── */
export async function exportObject() {
  await flushNow();
  const all = await db.dbAll();
  const years = {};
  Object.keys(all).forEach(k => { if (k.startsWith('year:')) years[k.slice(5)] = all[k]; });
  // 메모리에만 있는 최신본 반영
  Object.keys(S.years).forEach(y => { years[y] = S.years[y]; });
  return {
    app: 'class-diary', version: 1, exportedAt: new Date().toISOString(),
    settings: S.settings, years,
    photos: await allPhotoMaps(),     // v1.5.2 — 상담 사진 (학년도별)
    workFiles: await allWorkFileMaps() // v1.6.1 — 업무 메모 사진·파일 (학년도별)
  };
}

/* v1.6.0 — 화면을 떠나는 순간(pagehide·앱 전환)처럼 기다릴 수 없을 때 쓰는 '지금 메모리 그대로' 내보내기
   · exportObject() 와 같은 모양이지만 IndexedDB 를 다시 읽지 않는다(이미 메모리에 올라온 학년도·사진).
   · 아직 화면에 없는(메모리에 없는) 학년도 사진은 빈 칸으로 둔다 — 사진은 불러올 때 캐시에 올라온다. */
export function exportObjectNow() {
  const years = {};
  Object.keys(S.years).forEach(y => { years[y] = S.years[y]; });
  const photos = {};
  (S.settings.years || []).forEach(y => { const m = photosCached(y); if (m) photos[y] = m; });
  const workFiles = {};
  (S.settings.years || []).forEach(y => { const m = workFileCache.get(Number(y)); if (m) workFiles[y] = m; });
  return {
    app: 'class-diary', version: 1, exportedAt: new Date().toISOString(),
    settings: S.settings, years, photos, workFiles,
  };
}

export async function importObject(obj, opts = {}) {
  if (!obj || typeof obj !== 'object') throw new Error('파일 형식이 올바르지 않습니다.');
  const years = obj.years || (obj.data && obj.data.years) || null;
  if (!years || typeof years !== 'object') throw new Error('학급일지 백업 파일이 아닙니다(학년도 기록 없음).');
  const settings = obj.settings || (obj.data && obj.data.settings) || null;
  if (!settings) throw new Error('학급일지 설정이 없습니다.');
  // v1.4.2 — 아주 옛 백업은 settings.years 가 없을 수 있다 → 기록에 있는 학년도로 채운다
  if (!Array.isArray(settings.years) || !settings.years.length) {
    settings.years = Object.keys(years).map(Number).filter(y => y > 1900).sort((a, b) => a - b);
  }
  if (!settings.years.length) throw new Error('학급일지 설정이 없습니다.');
  await db.dbClear();
  S.settings = settings;
  S.years = {};
  for (const y of settings.years) {
    const data = years[y] || years[String(y)] || emptyYear(Number(y));
    S.years[Number(y)] = data;
    await db.dbSet('year:' + Number(y), data);
  }
  S.settings.years = settings.years.map(Number).sort((a, b) => a - b);
  S.year = opts.year && S.settings.years.includes(Number(opts.year)) ? Number(opts.year) : S.settings.years[S.settings.years.length - 1];
  S.settings.year = S.year;
  // v1.5.2 — 상담 사진
  await restorePhotoMaps(obj.photos || (obj.data && obj.data.photos) || null);
  // v1.6.1 — 업무 메모 사진·파일
  await restoreWorkFileMaps(obj.workFiles || (obj.data && obj.data.workFiles) || null);
  // v1.4.2 — 옛 백업에 school·meal·air 등이 없어도 화면이 깨지지 않게 틀을 맞춘다
  ensureSettingsSchema();
  await db.dbSet('settings', S.settings);
  if (afterImportHandler) {
    try { await afterImportHandler({ source: opts.source || 'import' }); } catch (e) { console.warn('불러오기 뒤 정리 실패', e); }
  }
  return true;
}

export async function wipeAll() {
  await db.dbClear();
  const y = new Date().getFullYear();
  S.settings = defaultSettings(y);
  S.settings.sample = false;
  S.year = y;
  S.years = { [y]: emptyYear(y) };
  await db.dbSet('settings', S.settings);
  await db.dbSet('year:' + y, S.years[y]);
}

/** 학년도 새 기록 틀 만들기 (기본 시간표 유지) */
export function yearTimetable(year) {
  if (!S.settings.timetable[year]) S.settings.timetable[year] = defaultTimetable();
  return S.settings.timetable[year];
}

/* ══════════════════════════════════════════════════════════════
   v1.3 — 학생 이름으로 찾기 · 학생별 메모 연동
   ══════════════════════════════════════════════════════════════ */
export function studentsByName(name) {
  const n = String(name || '').trim();
  if (!n) return [];
  return students().filter(s => String(s.name || '').trim() === n);
}
/** 생활 메모 한 줄을 학생의 누가기록(lifeMemos)에도 남긴다 (v1.8.8 — noteId 로 원래 생활 메모와 연결) */
export function addStudentLifeMemo(studentId, text, at, noteId) {
  const s = studentById(studentId);
  if (!s) return null;
  s.lifeMemos = Array.isArray(s.lifeMemos) ? s.lifeMemos : [];
  const m = { id: uid('sm'), at: at || new Date().toISOString(), text: String(text || '').trim() };
  if (noteId) m.noteId = noteId;
  s.lifeMemos.push(m);
  Y().updatedAt = new Date().toISOString();
  return m;
}
export function removeStudentLifeMemo(studentId, memoId) {
  const s = studentById(studentId);
  if (!s || !Array.isArray(s.lifeMemos)) return;
  s.lifeMemos = s.lifeMemos.filter(m => m.id !== memoId);
}

/** 급식 알레르기 — 학생이 가진 알레르기 코드/이름 목록 */
export function studentAllergies(s) {
  return (s && Array.isArray(s.allergies) ? s.allergies : []).map(v => allergenOf(v)).filter(Boolean);
}

/* ══════════════════════════════════════════════════════════════
   v1.3 — 출결 서류(결석계·체험학습 신청서) 제출 표시
   ══════════════════════════════════════════════════════════════ */
export function docSubmitted(date, studentId) {
  const d = dayOf(date);
  return !!(d && d.docs && d.docs[studentId]);
}
export function toggleDoc(date, studentId) {
  const d = ensureDay(date);
  d.docs = d.docs || {};
  if (d.docs[studentId]) delete d.docs[studentId];
  else d.docs[studentId] = true;
  d.updatedAt = new Date().toISOString();
  return !!d.docs[studentId];
}

/* ══════════════════════════════════════════════════════════════
   v1.3 — 체크리스트 내부 탭
   ══════════════════════════════════════════════════════════════ */
export function checkTabs() {
  const y = Y();
  if (!Array.isArray(y.checkTabs) || !y.checkTabs.length) y.checkTabs = DEFAULT_CHECK_TABS.map(t => ({ ...t }));
  return y.checkTabs;
}
export function addCheckTab(name) {
  const t = { id: uid('ct'), name: String(name || '').trim() || '새 탭' };
  checkTabs().push(t);
  return t;
}
export function renameCheckTab(id, name) {
  const t = checkTabs().find(x => x.id === id);
  if (t) t.name = String(name || '').trim() || t.name;
  return t;
}
export function deleteCheckTab(id) {
  const y = Y();
  y.checkTabs = checkTabs().filter(t => t.id !== id);
  y.checklists = (y.checklists || []).filter(c => c.tabId !== id);
  if (!y.checkTabs.length) y.checkTabs = DEFAULT_CHECK_TABS.map(x => ({ ...x }));
  return y.checkTabs;
}
/** 탭에 속한 항목 — 예전(v1.2) 항목은 첫 탭으로
 *  v1.7.7 — order 오름차순(작을수록 왼쪽). order 가 없는 옛 항목은 만든 시각 최신순(최신이 왼쪽)으로 매긴다 */
export function itemsOfTab(tabId) {
  const tabs = checkTabs();
  const first = tabs[0] ? tabs[0].id : null;
  const list = (Y().checklists || []).filter(c => (c.tabId || first) === tabId);
  if (list.some(c => !Number.isFinite(Number(c.order)) || c.order === null || c.order === '')) {
    const has = list.filter(c => c.order !== null && c.order !== '' && Number.isFinite(Number(c.order))).sort((a, b) => Number(a.order) - Number(b.order));
    const no = list.filter(c => !(c.order !== null && c.order !== '' && Number.isFinite(Number(c.order))))
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    [...has, ...no].forEach((c, i) => { c.order = i; });
  }
  return list.slice().sort((a, b) => Number(a.order) - Number(b.order));
}

/* ══════════════════════════════════════════════════════════
   v1.5.2 — 📝 메모 탭 (안쪽 탭마다 다른 메모장)
   ══════════════════════════════════════════════════════════ */
export function memoTabs() {
  const y = Y();
  if (!Array.isArray(y.memoTabs) || !y.memoTabs.length) y.memoTabs = DEFAULT_MEMO_TABS.map(t => ({ ...t }));
  return y.memoTabs;
}
export function addMemoTab(name) {
  const t = { id: uid('mt'), name: String(name || '').trim() || '새 탭' };
  memoTabs().push(t);
  return t;
}
export function renameMemoTab(id, name) {
  const t = memoTabs().find(x => x.id === id);
  if (t) t.name = String(name || '').trim() || t.name;
  return t;
}
export function deleteMemoTab(id) {
  const y = Y();
  const left = memoTabs().filter(t => t.id !== id);
  y.memoTabs = left.length ? left : DEFAULT_MEMO_TABS.map(x => ({ ...x }));
  y.memos = (y.memos || []).filter(m => m.tabId !== id);
  return y.memoTabs;
}
/** 탭에 속한 메모 — 고정 먼저, 그 다음 최근 것 먼저 */
export function memosOfTab(tabId) {
  const tabs = memoTabs();
  const first = tabs[0] ? tabs[0].id : null;
  return (Y().memos || [])
    .filter(m => (m.tabId || first) === tabId)
    .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0)
      || String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')));
}

/* ══════════════════════════════════════════════════════════
   v1.6.1 — 🗂️ 업무 메모 (업무 탭)
   · 글·날짜·완료·고정·이미지별 펜 획은 학년도 기록(years/...) 에,
     첨부한 사진·파일의 실제 내용은 'workfiles:학년도' 칸에 따로 둔다
     — 메모를 고칠 때마다 사진까지 다시 쓰지 않게 (상담 사진과 같은 방식)
   · 내보내기(exportObject)·가져오기(importObject)·드라이브 백업에 함께 실린다
   ══════════════════════════════════════════════════════════ */
export function workMemos() {
  const y = Y();
  if (!Array.isArray(y.workMemos)) y.workMemos = [];
  return y.workMemos;
}
const workFileCache = new Map();       // year → { id: { data, name, kind, w, h, at } }

export async function loadWorkFiles(year) {
  const k = Number(year || S.year);
  if (workFileCache.has(k)) return workFileCache.get(k);
  let map = {};
  try { map = (await db.dbGet('workfiles:' + k)) || {}; } catch (e) { map = {}; }
  if (!map || typeof map !== 'object') map = {};
  workFileCache.set(k, map);
  return map;
}
export function workFilesCached(year) { return workFileCache.get(Number(year || S.year)) || null; }
/** 모든 학년도 업무 사진·파일이 이미 메모리에 올라와 있는가 — 화면을 떠나기 전 바로 내보낼 수 있는지 */
export function workFilesAllCached() {
  return (S.settings.years || []).every(y => workFileCache.has(Number(y)));
}
export async function workFileGet(id, year) {
  const map = await loadWorkFiles(year);
  return map[id] || null;
}
export async function workFilePut(id, obj, year) {
  const k = Number(year || S.year);
  const map = await loadWorkFiles(k);
  map[id] = obj;
  try { await db.dbSet('workfiles:' + k, map); } catch (e) { console.warn('업무 사진·파일을 저장하지 못했습니다', e); }
  return obj;
}
export async function workFileDelete(id, year) {
  const k = Number(year || S.year);
  const map = await loadWorkFiles(k);
  if (!(id in map)) return;
  delete map[id];
  try { await db.dbSet('workfiles:' + k, map); } catch (e) { /* 무시 */ }
}
export async function allWorkFileMaps() {
  const out = {};
  for (const y of (S.settings.years || [])) out[y] = await loadWorkFiles(y);
  return out;
}
export async function restoreWorkFileMaps(maps) {
  workFileCache.clear();
  if (!maps || typeof maps !== 'object') return;
  for (const y of Object.keys(maps)) {
    const map = (maps[y] && typeof maps[y] === 'object') ? maps[y] : {};
    workFileCache.set(Number(y), map);
    try { await db.dbSet('workfiles:' + Number(y), map); } catch (e) { /* 무시 */ }
  }
}

/* ══════════════════════════════════════════════════════════
   v1.5.2 — 🪑 자리 번호 범위·제외 번호 (학년도 기본 + 달별 임시)
   · 한 번 저장하면 그 학년도 전체에 기본값으로 뜨고,
     그 달만 결석생 등에 맞춰 따로 고칠 수 있다
   ══════════════════════════════════════════════════════════ */
export function seatNumRuleOf(ym) {
  const y = Y();
  const monthRule = (y.seatNumByMonth || {})[ym];
  if (monthRule && (monthRule.ranges || monthRule.exclude)) return { ...monthRule, from: 'month' };
  if (y.seatNumRule && (y.seatNumRule.ranges || y.seatNumRule.exclude)) return { ...y.seatNumRule, from: 'year' };
  return { ranges: '', exclude: '', from: 'none' };
}
/** 학년도 기본으로 저장 — 이 달의 임시 수정은 지운다 */
export function saveSeatNumRuleYear(rule) {
  const y = Y();
  y.seatNumRule = { ranges: String(rule.ranges || ''), exclude: String(rule.exclude || '') };
  if (y.seatNumByMonth) delete y.seatNumByMonth[rule.ym];
}
/** 이번 달만 수정 */
export function saveSeatNumRuleMonth(ym, rule) {
  const y = Y();
  y.seatNumByMonth = y.seatNumByMonth || {};
  y.seatNumByMonth[ym] = { ranges: String(rule.ranges || ''), exclude: String(rule.exclude || '') };
}
export function clearSeatNumRuleMonth(ym) {
  const y = Y();
  if (y.seatNumByMonth) delete y.seatNumByMonth[ym];
}

/* ══════════════════════════════════════════════════════════
   v1.5.2 — 📷 사진 (상담 첨부)
   · 사진은 학년도 기록(years/...) 과 따로  'photos:학년도'  칸에 둔다
     — 상담·일지 기록을 고칠 때마다 사진까지 다시 쓰지 않게
   · 백업(exportObject)·복원(importObject)에도 함께 실린다
   ══════════════════════════════════════════════════════════ */
const photoCache = new Map();          // year → { id: { data, name, w, h, at } }

export async function loadPhotos(year) {
  const k = Number(year || S.year);
  if (photoCache.has(k)) return photoCache.get(k);
  let map = {};
  try { map = (await db.dbGet('photos:' + k)) || {}; } catch (e) { map = {}; }
  if (!map || typeof map !== 'object') map = {};
  photoCache.set(k, map);
  return map;
}
export function photosCached(year) { return photoCache.get(Number(year || S.year)) || null; }
/** 모든 학년도 사진이 이미 메모리에 올라와 있는가 — 화면을 떠나기 전 바로 내보낼 수 있는지 판단 */
export function photosAllCached() {
  return (S.settings.years || []).every(y => photoCache.has(Number(y)));
}
export async function photoGet(id, year) {
  const map = await loadPhotos(year);
  return map[id] || null;
}
export async function photoPut(id, obj, year) {
  const k = Number(year || S.year);
  const map = await loadPhotos(k);
  map[id] = obj;
  try { await db.dbSet('photos:' + k, map); } catch (e) { console.warn('사진을 저장하지 못했습니다', e); }
  return obj;
}
export async function photoDelete(id, year) {
  const k = Number(year || S.year);
  const map = await loadPhotos(k);
  if (!(id in map)) return;
  delete map[id];
  try { await db.dbSet('photos:' + k, map); } catch (e) { /* 무시 */ }
}
export async function allPhotoMaps() {
  const out = {};
  for (const y of (S.settings.years || [])) out[y] = await loadPhotos(y);
  return out;
}
export async function restorePhotoMaps(maps) {
  photoCache.clear();
  if (!maps || typeof maps !== 'object') return;
  for (const y of Object.keys(maps)) {
    const map = (maps[y] && typeof maps[y] === 'object') ? maps[y] : {};
    photoCache.set(Number(y), map);
    try { await db.dbSet('photos:' + Number(y), map); } catch (e) { /* 무시 */ }
  }
}

/* ══════════════════════════════════════════════════════════════
   v1.3 — 정보 탭 (교실 비밀번호 · 학교 계정)
   ══════════════════════════════════════════════════════════════ */
export function infos() { return (Y().infos || []); }
export function addInfo(data) {
  const it = Object.assign({
    id: uid('if'), group: '교실', label: '', value: '', note: '', secret: true,
    createdAt: new Date().toISOString()
  }, data || {});
  Y().infos = Y().infos || [];
  Y().infos.push(it);
  return it;
}
export function removeInfo(id) {
  Y().infos = (Y().infos || []).filter(x => x.id !== id);
}
/** v1.7.6 — 정보 항목 순서 바꾸기: 화면에 놓인 ids 순서대로 infos 배열을 다시 채운다 (모르는 항목은 뒤에 그대로) */
export function reorderInfos(orderedIds) {
  const list = Y().infos || (Y().infos = []);
  const byId = new Map(list.map(x => [x.id, x]));
  const next = [];
  const seen = new Set();
  (orderedIds || []).forEach(id => {
    const it = byId.get(id);
    if (it && !seen.has(it.id)) { seen.add(it.id); next.push(it); }
  });
  list.forEach(it => { if (!seen.has(it.id)) next.push(it); });
  Y().infos = next;
  return next;
}
/** v1.7.6 — 한 그룹(교실 · 학교 계정) 안에서만 순서 바꾸기: 그 그룹이 차지하던 배열 자리에 새 순서를 채워 넣는다 */
export function reorderInfoGroup(group, orderedIds) {
  const list = Y().infos || (Y().infos = []);
  const g = group || '교실';
  const slots = [];
  list.forEach((x, i) => { if ((x.group || '교실') === g) slots.push(i); });
  const byId = new Map(list.map(x => [x.id, x]));
  slots.forEach((slotIdx, k) => {
    const it = byId.get((orderedIds || [])[k]);
    if (it) list[slotIdx] = it;
  });
  return list;
}

/* ══════════════════════════════════════════════════════════════
   v1.7.8 — 정보 탭 ⭐ 즐겨찾기 (settings.bookmarks · 백업·드라이브에 함께 실린다)
   ══════════════════════════════════════════════════════════════ */
export function bookmarks() {
  if (!S.settings) return [];
  if (!Array.isArray(S.settings.bookmarks)) S.settings.bookmarks = [];
  return S.settings.bookmarks;
}
export function addBookmark(data) {
  const b = Object.assign({ id: uid('bm'), name: '', url: '', note: '', tabId: '', createdAt: new Date().toISOString() }, data || {});
  if (!bookmarkTabs().some(t => t.id === b.tabId)) b.tabId = '';
  bookmarks().push(b);
  return b;
}
/* ───────── v1.7.9 — ⭐ 즐겨찾기 세부 탭 (S.settings.bookmarkTabs · 학년도 무관 전역 공통) ───────── */
export function bookmarkTabs() {
  if (!S.settings) return [];
  if (!Array.isArray(S.settings.bookmarkTabs)) S.settings.bookmarkTabs = [];
  return S.settings.bookmarkTabs;
}
export function addBookmarkTab(name) {
  const n = String(name || '').trim();
  if (!n) return null;
  const t = { id: uid('bt'), name: n, createdAt: new Date().toISOString() };
  bookmarkTabs().push(t);
  return t;
}
export function renameBookmarkTab(id, name) {
  const t = bookmarkTabs().find(x => x.id === id);
  const n = String(name || '').trim();
  if (!t || !n) return null;
  t.name = n;
  return t;
}
/** 세부 탭 삭제 — 안에 있던 즐겨찾기는 지우지 않고 밖(미분류)으로 안전하게 옮긴다 */
export function removeBookmarkTab(id) {
  const tabs = bookmarkTabs();
  const i = tabs.findIndex(x => x.id === id);
  if (i < 0) return 0;
  tabs.splice(i, 1);
  let moved = 0;
  bookmarks().forEach(b => { if (b.tabId === id) { b.tabId = ''; moved++; } });
  return moved;
}
/** 세부 탭 순서 한 칸 옮기기 (dir: -1 앞 ↔ +1 뒤) */
export function moveBookmarkTab(id, dir) {
  const tabs = bookmarkTabs();
  const i = tabs.findIndex(x => x.id === id);
  const j = i + (dir < 0 ? -1 : 1);
  if (i < 0 || j < 0 || j >= tabs.length) return false;
  const tmp = tabs[i]; tabs[i] = tabs[j]; tabs[j] = tmp;
  return true;
}
/** 즐겨찾기 → 다른 탭(또는 밖(미분류) '')으로 이동 */
export function moveBookmarkToTab(bmId, tabId) {
  const b = bookmarks().find(x => x.id === bmId);
  if (!b) return null;
  b.tabId = tabId && bookmarkTabs().some(t => t.id === tabId) ? tabId : '';
  return b;
}
/** 한 탭 안에서만 순서 바꾸기 — 다른 탭 항목의 자리는 그대로 둔다 */
export function reorderBookmarksInTab(tabId, orderedIds) {
  const list = bookmarks();
  const inTab = b => String(b.tabId || '') === String(tabId || '');
  const wanted = new Map((orderedIds || []).map((id, i) => [id, i]));
  const slots = [];
  list.forEach((b, i) => { if (inTab(b)) slots.push(i); });
  const picked = slots.map(i => list[i]);
  picked.sort((a, b) => (wanted.has(a.id) ? wanted.get(a.id) : 99999) - (wanted.has(b.id) ? wanted.get(b.id) : 99999));
  slots.forEach((pos, k) => { list[pos] = picked[k]; });
  S.settings.bookmarks = list;
  return list;
}
export function removeBookmark(id) {
  S.settings.bookmarks = bookmarks().filter(x => x.id !== id);
}
/** 즐겨찾기 순서 바꾸기 — 화면에 놓인 ids 순서대로 다시 채운다 (모르는 항목은 뒤에 그대로) */
export function reorderBookmarks(orderedIds) {
  const list = bookmarks();
  const byId = new Map(list.map(x => [x.id, x]));
  const next = [];
  const seen = new Set();
  (orderedIds || []).forEach(id => {
    const it = byId.get(id);
    if (it && !seen.has(it.id)) { seen.add(it.id); next.push(it); }
  });
  list.forEach(it => { if (!seen.has(it.id)) next.push(it); });
  S.settings.bookmarks = next;
  return next;
}

/* ══════════════════════════════════════════════════════════════
   v1.4 — 하교 배정 (분기별)
   ══════════════════════════════════════════════════════════════ */
export const LEAVE_DESTS = [
  { id: 'gate', ko: '정문', cls: 'gate', icon: '🚪' },
  { id: 'care', ko: '돌봄교실', cls: 'care', icon: '🏫' },
  { id: 'neul', ko: '늘봄교실', cls: 'neul', icon: '🌤' },
  { id: 'after', ko: '방과후교실', cls: 'after', icon: '🎒' },
];
export const QUARTERS = [
  { q: 1, label: '1분기', range: '3월 – 5월' },
  { q: 2, label: '2분기', range: '6월 – 8월' },
  { q: 3, label: '3분기', range: '9월 – 11월' },
  { q: 4, label: '4분기', range: '12월 – 2월' },
];
export function quarterOf(date) {
  const m = Number(String(date || todayISO()).slice(5, 7));
  if (m >= 3 && m <= 5) return 1;
  if (m >= 6 && m <= 8) return 2;
  if (m >= 9 && m <= 11) return 3;
  return 4;
}
export function leaveFor(q) {
  const y = Y();
  y.leave = y.leave || {};
  return y.leave[String(q)] || {};
}

/* ══════════════════════════════════════════════════════════════
   v1.7.9 — 하교 배정: 분기 안 요일별(월~금) + 중복 참여(돌봄·늘봄·방과후)
   · 저장 모양: y.leaveDays[분기][요일][studentId] = ['care','after']  (비면 정문)
     · y.leaveSubjectDays[분기][요일][studentId] = ['영어', …]
   · 옛 분기 공통 배정(y.leave · y.leaveSubjects · y.leaveSubject)은
     그 분기를 처음 열 때 월~금 모두에 그대로 복사해 하위 호환을 지킨다.
   · 인원 집계는 돌봄 > 늘봄 > 방과후 순으로 한 곳에만 센다
     — 돌봄과 겹친 학생은 돌봄에만 포함(중복 없이 학생 수 기준).
   ══════════════════════════════════════════════════════════════ */
export const LEAVE_DAYS = ['월', '화', '수', '목', '금'];
const LEAVE_TAGS = ['care', 'neul', 'after'];
/** 날짜 → '월'~'금' (주말이면 '') */
export function wdKoOf(dateISO) {
  const d = new Date(String(dateISO || todayISO()) + 'T00:00:00');
  const w = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()];
  return w === '일' || w === '토' ? '' : w;
}
function ensureQuarterDays(y, q) {
  if (!y.leaveDays || typeof y.leaveDays !== 'object' || Array.isArray(y.leaveDays)) y.leaveDays = {};
  const k = String(q);
  if (y.leaveDays[k] && typeof y.leaveDays[k] === 'object' && !Array.isArray(y.leaveDays[k])) {
    const box = y.leaveDays[k];
    LEAVE_DAYS.forEach(wd => { if (!box[wd] || typeof box[wd] !== 'object') box[wd] = {}; });
    return box;
  }
  const box = {};
  const legacy = (y.leave && y.leave[k]) || {};
  LEAVE_DAYS.forEach(wd => {
    box[wd] = {};
    Object.keys(legacy).forEach(sid => {
      const d = legacy[sid];
      if (LEAVE_TAGS.includes(d)) box[wd][sid] = [d];
    });
  });
  y.leaveDays[k] = box;
  return box;
}
function ensureQuarterSubjectDays(y, q) {
  if (!y.leaveSubjectDays || typeof y.leaveSubjectDays !== 'object' || Array.isArray(y.leaveSubjectDays)) y.leaveSubjectDays = {};
  const k = String(q);
  if (y.leaveSubjectDays[k] && typeof y.leaveSubjectDays[k] === 'object' && !Array.isArray(y.leaveSubjectDays[k])) {
    const box = y.leaveSubjectDays[k];
    LEAVE_DAYS.forEach(wd => { if (!box[wd] || typeof box[wd] !== 'object') box[wd] = {}; });
    return box;
  }
  const box = {};
  const legacy = (y.leaveSubjects && y.leaveSubjects[k]) || {};
  const oldOne = (y.leaveSubject && y.leaveSubject[k]) || {};
  LEAVE_DAYS.forEach(wd => {
    box[wd] = {};
    Object.keys(legacy).forEach(sid => { if (Array.isArray(legacy[sid]) && legacy[sid].length) box[wd][sid] = [...legacy[sid]]; });
    Object.keys(oldOne).forEach(sid => { if (oldOne[sid] && !box[wd][sid]) box[wd][sid] = [oldOne[sid]]; });
  });
  y.leaveSubjectDays[k] = box;
  return box;
}
/** 그 분기 그 요일 학생의 하교 참여 구분 배열 — ['care','after'] 등 (정문은 빈 배열) */
export function leavePlacesOf(studentId, q, wd) {
  const y = Y();
  const day = wd || wdKoOf(todayISO()) || '월';
  const box = ensureQuarterDays(y, q);
  const arr = box[day] ? box[day][studentId] : null;
  return Array.isArray(arr) ? arr.filter(x => LEAVE_TAGS.includes(x)) : [];
}
export function setLeavePlaces(studentId, places, q, wd) {
  const y = Y();
  const day = wd || wdKoOf(todayISO()) || '월';
  const box = ensureQuarterDays(y, q);
  if (!box[day]) box[day] = {};
  const clean = [...new Set((Array.isArray(places) ? places : [places]).filter(p => LEAVE_TAGS.includes(p)))];
  if (clean.length) box[day][studentId] = clean; else delete box[day][studentId];
  y.updatedAt = new Date().toISOString();
  return clean;
}
/** 하교 구분 하나를 켜고 끈다 — 여러 곳을 동시에 고를 수 있다 (돌봄+방과후 등) */
export function toggleLeavePlace(studentId, dest, q, wd) {
  if (!LEAVE_TAGS.includes(dest)) return leavePlacesOf(studentId, q, wd);
  const cur = leavePlacesOf(studentId, q, wd);
  const next = cur.includes(dest) ? cur.filter(x => x !== dest) : [...cur, dest];
  return setLeavePlaces(studentId, next, q, wd);
}
/** 파일에서 읽은 구분을 기존 배정을 지우지 않고 더한다 (파일별 누적 병합) */
export function addLeavePlaces(studentId, places, q, wd) {
  const cur = leavePlacesOf(studentId, q, wd);
  const add = (Array.isArray(places) ? places : [places]).filter(p => LEAVE_TAGS.includes(p));
  if (!add.length) return cur;
  const next = [...new Set([...cur, ...add])];
  if (next.length === cur.length) return cur;
  return setLeavePlaces(studentId, next, q, wd);
}
/** 인원 집계용 대표 구분 — 돌봄 > 늘봄 > 방과후 (돌봄과 겹친 학생은 돌봄에만 센다) */
export function leaveCountDest(places) {
  const p = Array.isArray(places) ? places : [];
  if (p.includes('care')) return 'care';
  if (p.includes('neul')) return 'neul';
  if (p.includes('after')) return 'after';
  return 'gate';
}
export function leaveOf(studentId, q, wd) {
  return leaveCountDest(leavePlacesOf(studentId, q, wd));
}
export function setLeave(studentId, dest, q, wd) {
  return leaveCountDest(setLeavePlaces(studentId, dest && dest !== 'gate' ? [dest] : [], q, wd));
}
export function leaveCounts(q, wd) {
  const out = { gate: 0, care: 0, neul: 0, after: 0, total: 0, multi: 0 };
  (Y().students || []).forEach(s => {
    const places = leavePlacesOf(s.id, q, wd);
    out[leaveCountDest(places)]++;
    out.total++;
    if (places.length > 1) out.multi++;
  });
  return out;
}
/** 이전 분기의 월~금 하교 배정·방과후 과목을 한 번에 복사 (지금 분기 내용은 덮어쓴다) */
export function copyQuarterLeave(fromQ, toQ) {
  const y = Y();
  if (String(fromQ) === String(toQ)) return null;
  const srcDays = ensureQuarterDays(y, fromQ);
  const srcSubs = ensureQuarterSubjectDays(y, fromQ);
  const srcNeul = ensureQuarterNeulDays(y, fromQ);
  const toDays = {}, toSubs = {}, toNeul = {};
  LEAVE_DAYS.forEach(wd => {
    toDays[wd] = {};
    Object.keys(srcDays[wd] || {}).forEach(sid => {
      const a = (srcDays[wd][sid] || []).filter(x => LEAVE_TAGS.includes(x));
      if (a.length) toDays[wd][sid] = [...a];
    });
    toSubs[wd] = {};
    Object.keys(srcSubs[wd] || {}).forEach(sid => {
      const a = (srcSubs[wd][sid] || []).filter(Boolean);
      if (a.length) toSubs[wd][sid] = [...a];
    });
    toNeul[wd] = {};
    Object.keys(srcNeul[wd] || {}).forEach(sid => {
      const a = (srcNeul[wd][sid] || []).filter(Boolean);
      if (a.length) toNeul[wd][sid] = [...a];
    });
  });
  y.leaveDays = y.leaveDays || {};
  y.leaveSubjectDays = y.leaveSubjectDays || {};
  y.leaveNeulDays = y.leaveNeulDays || {};
  y.leaveDays[String(toQ)] = toDays;
  y.leaveSubjectDays[String(toQ)] = toSubs;
  y.leaveNeulDays[String(toQ)] = toNeul;
  if (y.leave) delete y.leave[String(toQ)];                 // 옛 분기 공통 값과 섞이지 않게
  if (y.leaveSubjects) delete y.leaveSubjects[String(toQ)];
  if (y.leaveSubject) delete y.leaveSubject[String(toQ)];
  y.updatedAt = new Date().toISOString();
  let studentsN = 0, subsN = 0;
  LEAVE_DAYS.forEach(wd => { studentsN += Object.keys(toDays[wd]).length; subsN += Object.keys(toSubs[wd]).length; });
  return { students: studentsN, subjects: subsN, days: toDays, subjDays: toSubs };
}

/* ══════════════════════════════════════════════════════════════
   v1.4 — 그 날 메모 (월간·주간 오른쪽 칸 · 손글씨 + 글)
   ══════════════════════════════════════════════════════════════ */
export function dayMemoOf(date) {
  const d = ensureDay(date);
  if (!d.memo2 || typeof d.memo2 !== 'object') d.memo2 = { text: '', strokes: [] };
  if (!Array.isArray(d.memo2.strokes)) d.memo2.strokes = [];
  if (typeof d.memo2.text !== 'string') d.memo2.text = '';
  return d.memo2;
}
export function setDayMemoText(date, text) {
  const m = dayMemoOf(date);
  m.text = String(text || '');
  ensureDay(date).updatedAt = new Date().toISOString();
  return m;
}
export function setDayMemoStrokes(date, strokes) {
  const m = dayMemoOf(date);
  m.strokes = Array.isArray(strokes) ? strokes : [];
  ensureDay(date).updatedAt = new Date().toISOString();
  return m;
}
export function dayMemoHas(date) {
  const d = dayOf(date);
  const m = d && d.memo2;
  return !!(m && ((m.text || '').trim() || (m.strokes || []).length));
}

/* ══════════════════════════════════════════════════════════════
   v1.4 — 평가 (단원평가 · 수행평가)
   ══════════════════════════════════════════════════════════════ */
export const EVAL_SUBJECTS = ['국어', '수학', '사회', '과학', '영어', '도덕', '실과', '음악', '미술', '체육', '창체'];
export const EVAL_LEVELS = [
  { id: 'very', mark: '◎', ko: '매우잘함' },
  { id: 'well', mark: '○', ko: '잘함' },
  { id: 'normal', mark: '△', ko: '보통' },
  { id: 'effort', mark: '×', ko: '노력요함' },
];

/* ══════════════════════════════════════════════════════════════
   v1.5 — 학년도별 평가 단계 (3단계 / 4단계 · 기호 · 문구를 직접 정한다)
   · 설정 › 학급 정보 › 평가 단계에서 학년도마다 고른다.
   · 저장 모양: settings.evalLevels[year] = { levels: [{ mark, ko }, …] }  (2~4개)
     줄인 단계의 정의는 spare 에 보관한다 → 다시 늘리면 기호·문구까지 그대로 돌아온다.
   · 단계 id 는 자리 순서로 붙인다(very · well · normal · effort).
     기존 4단계 기록(very·well·normal·effort)은 그대로 읽힌다.
   · 4→3단계로 줄여도 없어진 단계(× 노력요함)의 학생별 기록은 **지우지 않는다**(숨김).
     다시 4단계로 돌리면 그 기록이 그대로 살아난다.
   ══════════════════════════════════════════════════════════════ */
export const EVAL_LEVEL_IDS = ['very', 'well', 'normal', 'effort'];
export function defaultEvalLevelDefs(count = 4) {
  return EVAL_LEVELS.slice(0, count === 3 ? 3 : 4).map(l => ({ mark: l.mark, ko: l.ko }));
}
/** 그 학년도의 평가 단계 [{ id, mark, ko }] — 지금 쓰는 단계만 */
export function evalLevelsOf(year = S.year) {
  const box = (S.settings && S.settings.evalLevels) || {};
  const v = box[year] || box[String(year)];
  const arr = v && Array.isArray(v.levels) ? v.levels : null;
  const defs = arr && arr.length >= 2 && arr.length <= 4 ? arr : defaultEvalLevelDefs(4);
  return defs.map((l, i) => ({ id: EVAL_LEVEL_IDS[i] || ('lv' + i), mark: String(l.mark || ''), ko: String(l.ko || '') }));
}
/** 그 학년도 평가 단계 정의 4칸 — 줄여 둔 4단계 정의(spare)까지 채워 돌려준다 (설정 편집기용) */
export function evalLevelsFull(year = S.year) {
  const box = (S.settings && S.settings.evalLevels) || {};
  const v = box[year] || box[String(year)];
  const out = evalLevelsOf(year);
  const spare = v && Array.isArray(v.spare) ? v.spare : [];
  while (out.length < 4) {
    const i = out.length;
    const s = spare[i] && typeof spare[i] === 'object' ? spare[i] : null;
    const d = EVAL_LEVELS[i];
    out.push({
      id: EVAL_LEVEL_IDS[i] || ('lv' + i),
      mark: String((s && s.mark) || d.mark),
      ko: String((s && s.ko) || d.ko),
    });
  }
  return out;
}
/** 평가 단계 정의 저장 — levels: [{ mark, ko }] (2~4개) */
export function setEvalLevelDefs(year, levels) {
  S.settings.evalLevels = S.settings.evalLevels || {};
  const before = evalLevelsFull(year);
  const clean = (levels || []).slice(0, 4).map(l => ({ mark: String(l.mark || '').slice(0, 2), ko: String(l.ko || '').slice(0, 8) }));
  const active = clean.length >= 2 ? clean : defaultEvalLevelDefs(4);
  const rec = { levels: active };
  // 줄인 단계의 정의(기호·문구)는 지우지 않고 보관 — 다시 늘리면 그대로 되살아난다
  if (active.length < 4) rec.spare = before.slice(active.length).map(l => ({ mark: l.mark, ko: l.ko }));
  S.settings.evalLevels[year] = rec;
  // ⚠️ 없어진 단계의 학생별 기록은 지운다 → 보관(숨김)으로 바꿨다. 다시 4단계면 그대로 살아난다.
  return evalLevelsOf(year);
}
/** 지금 단계 수에서는 보이지 않고 보관만 된 학생별 단계 기록 수 (예: 4→3단계의 × 노력요함) */
export function hiddenEvalRecordCount(year = S.year) {
  const ys = S.years && S.years[year];
  if (!ys) return 0;
  const ids = new Set(evalLevelsOf(year).map(l => l.id));
  let n = 0;
  (ys.evals || []).forEach(e => {
    Object.values(e.students || {}).forEach(v => { if (v && v.level && !ids.has(v.level)) n++; });
  });
  return n;
}

/* ══════════════════════════════════════════════════════════════
   v1.7.9 — 평가마다 고르는 평가 방식
   · e.mode='record' → 기록형 (기존)
   · e.scale: '3' 3단계(상·중·하) | '4' 4단계(매우잘함~노력요함) | 'score' 점수형 | (없음) 학년도 설정 그대로
   · e.criteria = { '상': '…', '중': '…', '하': '…' } — 단계별 평가 기준 문장
   · 단계 id(very·well·normal·effort)는 자리 순서라 3↔4단계를 바꿔도 학생 기록을 지우지 않는다.
     지금 단계에 없는 기록은 숨겨 보관되고 다시 돌리면 그대로 나타난다.
   ══════════════════════════════════════════════════════════════ */
export const EVAL_SCALE3 = [
  { id: 'very', mark: '상', ko: '상' },
  { id: 'well', mark: '중', ko: '중' },
  { id: 'normal', mark: '하', ko: '하' },
];
export const EVAL_SCALE4 = EVAL_LEVELS.map(l => ({ ...l }));
export function evalKindOf(e) {
  const mix = !!(e && e.mode === 'mix');
  if (mix) {
    if (e.scale === 'score') return 'mixscore';
    if (e.scale === '3') return 'mix3';
    return 'mix4';
  }
  if (e && e.mode === 'record') return 'record';
  if (e && e.scale === 'score') return 'score';
  if (e && e.scale === '3') return 'level3';
  return 'level';
}
export function evalIsRecord(kind) { return kind === 'record' || kind === 'mix3' || kind === 'mix4' || kind === 'mixscore'; }
export function evalIsScore(kind) { return kind === 'score' || kind === 'mixscore'; }
export function evalHasLevels(kind) { return kind === 'level' || kind === 'level3' || kind === 'mix3' || kind === 'mix4'; }
/** 이 평가가 쓰는 단계 목록 — 기록형·점수형은 빈 배열 */
export function evalLevelsFor(e) {
  const kind = evalKindOf(e);
  if (!evalHasLevels(kind)) return [];
  if (e.scale === '3') return EVAL_SCALE3.map(l => ({ ...l }));
  if (e.scale === '4') return EVAL_SCALE4.map(l => ({ ...l }));
  return evalLevelsOf();
}
export function evalCriteriaOf(e) {
  return (e && e.criteria && typeof e.criteria === 'object' && !Array.isArray(e.criteria)) ? e.criteria : {};
}
/** 평가 방식 바꾸기 — scale: '3' | '4' | 'score' | 'record' | ''(기본) */
export function setEvalScale(e, scale) {
  if (!e) return;
  /* v1.8.0 — 혼합형: 'mix3'(3단계+기록) · 'mix4'(4단계+기록) · 'mixscore'(점수+기록) */
  if (scale === 'record') {
    e.mode = 'record';
  } else if (scale === 'mix3' || scale === 'mix4' || scale === 'mixscore') {
    e.mode = 'mix';
    e.scale = scale === 'mix3' ? '3' : scale === 'mix4' ? '4' : 'score';
  } else {
    if (e.mode === 'record' || e.mode === 'mix') delete e.mode;
    if (scale === '3' || scale === '4' || scale === 'score') e.scale = scale;
    else delete e.scale;
  }
  Y().updatedAt = new Date().toISOString();
}

export function evals() { return (Y().evals || []); }
export function evalOf(id) { return evals().find(e => e.id === id) || null; }
export function evalLevelOf(e, studentId) {
  const v = (e.students || {})[studentId];
  return v && evalLevelsFor(e).some(l => l.id === v.level) ? v.level : '';
}
/** 평가 종류 — 'level'(단계형, 기본) | 'record'(기록형: 학생별 한 줄·서술 메모) */
export function evalModeOf(e) { return e && e.mode === 'record' ? 'record' : 'level'; }
export function evalRecordOf(e, studentId) {
  const v = (e.students || {})[studentId];
  return v && v.record != null ? String(v.record) : '';
}
export function setEvalRecord(e, studentId, text) {
  e.students = e.students || {};
  const prev = e.students[studentId] || {};
  const t = String(text == null ? '' : text).trim();
  if (!t) delete prev.record; else prev.record = text;
  if (!prev.level && prev.score == null && !prev.record) delete e.students[studentId];
  else e.students[studentId] = prev;
  Y().updatedAt = new Date().toISOString();
}
export function evalScoreOf(e, studentId) {
  const v = (e.students || {})[studentId];
  return v && v.score != null ? String(v.score) : '';
}
export function setEvalLevel(e, studentId, level) {
  e.students = e.students || {};
  const prev = e.students[studentId] || {};
  if (!level) delete prev.level;
  else prev.level = level;
  e.students[studentId] = prev;
  Y().updatedAt = new Date().toISOString();
}
export function setEvalScore(e, studentId, score) {
  e.students = e.students || {};
  const prev = e.students[studentId] || {};
  prev.score = score === '' ? null : score;
  e.students[studentId] = prev;
  Y().updatedAt = new Date().toISOString();
}
/** 달성률 통계 — 단계별 인원, 점수 합·평균·달성률 (3단계·4단계·점수형·기록형 모두) */
export function evalStats(e) {
  const list = students();
  const kind = evalKindOf(e);
  const levels = evalLevelsFor(e);
  const cnt = { none: 0 };
  levels.forEach(l => { cnt[l.id] = 0; });
  let sum = 0, scored = 0, recorded = 0;
  const record = evalIsRecord(kind);        // 기록 칸을 쓰는가 (기록형 · 혼합형)
  const scoreOnly = evalIsScore(kind);
  const hasLevels = levels.length > 0;      // 단계 버튼을 쓰는가 (단계형 · 혼합 3/4)
  list.forEach(s => {
    if (!scoreOnly) {
      const lv = record && !hasLevels ? '' : evalLevelOf(e, s.id);
      if (lv) cnt[lv]++; else cnt.none++;
    }
    if (record && evalRecordOf(e, s.id).trim() !== '') recorded++;
    const sc = Number(evalScoreOf(e, s.id));
    if (evalScoreOf(e, s.id) !== '' && isFinite(sc)) { sum += sc; scored++; }
  });
  const marked = (scoreOnly || !hasLevels) ? 0 : list.length - cnt.none;
  // 달성률 가중 — 4단계 1 / .75 / .5 / 0 · 3단계 1 / .5 / 0
  const w = levels.length >= 4 ? [1, 0.75, 0.5, 0] : levels.length === 3 ? [1, 0.5, 0] : [1, 0];
  const weighted = levels.reduce((a, l, i) => a + (cnt[l.id] || 0) * (w[i] == null ? 0 : w[i]), 0);
  const pct = marked ? Math.round((weighted / marked) * 1000) / 10 : 0;
  const avg = scored ? Math.round(sum / scored * 10) / 10 : 0;
  return { cnt, levels, marked, total: list.length, pct, sum, scored, avg, record, recorded, kind, scoreOnly, hasLevels, mix: !!String(kind).startsWith('mix') };
}

/* ══════════════════════════════════════════════════════════════
   v1.8.0 — 평가 시기(파일 형식 그대로) 와 1주 전 + 당월/당주 알림
   · e.when: 파일에 적힌 그대로 — '4월' · '4월 3주차' (예: '4월 2주'도 '4월 2주차'로 정리)
   · e.date: 달력·정렬용 ISO (월이면 1일 · 주차면 그 주 시작일 · 날짜면 그 날) — 기존 기록과 호환
   ══════════════════════════════════════════════════════════════ */
export function normWhenText(text) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  if (!t) return '';
  const m = t.match(/(\d{1,2})\s*월\s*(?:(\d{1,2})\s*(?:주\s*차?|째\s*주|주))?/);
  if (m) {
    const mo = Number(m[1]);
    if (mo >= 1 && mo <= 12) return m[2] ? `${mo}월 ${Number(m[2])}주차` : `${mo}월`;
  }
  return t;
}
/** '4월' · '4월 3주차' · ISO 날짜 → { from, to } (학년도 기준: 3~12월은 그 해, 1~2월은 다음 해) */
export function whenRange(whenText, dateISO, baseYear) {
  const y0 = Number(baseYear) || Number(S.year) || new Date().getFullYear();
  const t = normWhenText(whenText);
  const m = t.match(/^(\d{1,2})\s*월(?:\s*(\d{1,2})\s*주차)?$/);
  if (m) {
    const mo = Number(m[1]);
    const yy = mo >= 3 ? y0 : y0 + 1;
    const lastDay = new Date(yy, mo, 0).getDate();
    const wk = m[2] ? Number(m[2]) : 0;
    if (wk >= 1) {
      const startD = Math.min(lastDay, 1 + (wk - 1) * 7);
      const endD = Math.min(lastDay, startD + 6);
      return { from: `${yy}-${String(mo).padStart(2, '0')}-${String(startD).padStart(2, '0')}`, to: `${yy}-${String(mo).padStart(2, '0')}-${String(endD).padStart(2, '0')}` };
    }
    return { from: `${yy}-${String(mo).padStart(2, '0')}-01`, to: `${yy}-${String(mo).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}` };
  }
  const iso = String(dateISO || '').slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return { from: iso, to: iso };
  return null;
}
/** 이 평가의 시기 구간 — 파일 형식(when)이 있으면 그것, 없으면 date */
export function evalPeriodOf(e) {
  if (!e) return null;
  const r = whenRange(e.when, e.date, S.year);
  if (r) return r;
  const iso = String(e.date || '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? { from: iso, to: iso } : null;
}
/** 평가 시기 표시 글 — when 이 있으면 그대로, 없으면 날짜(shortMD 대신 월/일) */
export function evalWhenLabel(e) {
  if (!e) return '';
  const w = normWhenText(e.when);
  if (w) return w;
  const iso = String(e.date || '').slice(0, 10);
  const m = iso.match(/^\d{4}-(\d{2})-(\d{2})$/);
  if (!m) return '';
  return `${Number(m[1])}/${Number(m[2])}`;
}
/** v1.8.1 — 평가 시기 알림 3단계
   ① 날짜 확정 전(‘4월’ · ‘4월 3주차’만 적힘): 시기 시작 2주 전 ~ 시작 전날 → 🗓️ 시기 확인(노란 점선)
   ② 실제 날짜 입력: 그 날 1주 전 ~ 전날 → 📢 예고(주황) / 그 날 → 📝 오늘 평가(진한 초록) */
export function evalWhenIsPeriodOnly(e) {
  const w = normWhenText(e && e.when);
  return /^\d{1,2}\s*월(?:\s*\d{1,2}\s*주차)?$/.test(w);
}
export function evalDateFixed(e) {
  if (!e) return false;
  const w = normWhenText(e.when);
  if (/^\d{1,2}\s*월(?:\s*\d{1,2}\s*주차)?$/.test(w) && e.dateFixed !== true) return false;   // 시기만 → 날짜 미확정
  const iso = String(e.date || '').slice(0, 10);
  if (e.dateFixed === true) return /^\d{4}-\d{2}-\d{2}$/.test(iso);
  if (w && /^\d{4}-\d{2}-\d{2}$/.test(w)) return true;
  return /^\d{4}-\d{2}-\d{2}$/.test(iso);
}
export function evalDateInfo(e) {
  if (!e) return { confirmed: false, period: null, dateISO: '' };
  const confirmed = evalDateFixed(e);
  const period = evalPeriodOf(e);
  if (!confirmed) return { confirmed: false, period, dateISO: '' };
  let iso = String(e.date || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    const w = normWhenText(e.when);
    iso = /^\d{4}-\d{2}-\d{2}$/.test(w) ? w : (period ? period.from : '');
  }
  return { confirmed: /^\d{4}-\d{2}-\d{2}$/.test(iso), period: { from: iso, to: iso }, dateISO: iso };
}
export function evalPhaseOn(e, dateISO) {
  const d = String(dateISO || '').slice(0, 10);
  const info = evalDateInfo(e);
  const days = (a, b) => Math.round((new Date(a + 'T00:00:00') - new Date(b + 'T00:00:00')) / 86400000);
  if (!info.confirmed) {
    const p = info.period;
    if (!p) return null;
    if (d >= addDaysISO(p.from, -14) && d < p.from) return { phase: 'check', period: p, dday: days(p.from, d), dateISO: '' };
    return null;
  }
  const iso = info.dateISO;
  if (!iso) return null;
  if (d === iso) return { phase: 'today', period: { from: iso, to: iso }, dday: 0, dateISO: iso };
  if (d >= addDaysISO(iso, -7) && d < iso) return { phase: 'soon', period: { from: iso, to: iso }, dday: days(iso, d), dateISO: iso };
  return null;
}
const EVAL_PHASE_ORDER = { today: 0, soon: 1, check: 2 };
/** 지금(dateISO)에 알려야 하는 평가 — 오늘 평가 · 1주 전 예고 · 2주 전 시기 확인 (임박한 순) */
export function evalAlertsOn(dateISO) {
  const d = String(dateISO || todayISO()).slice(0, 10);
  const out = [];
  evals().forEach(e => {
    const a = evalPhaseOn(e, d);
    if (a) out.push({ e, ...a });
  });
  out.sort((a, b) => (EVAL_PHASE_ORDER[a.phase] - EVAL_PHASE_ORDER[b.phase]) || String(a.period.from).localeCompare(String(b.period.from)) || String(a.e.subject).localeCompare(String(b.e.subject), 'ko'));
  return out;
}
/** 그 날짜에 알리는 평가 (달력·주간 표시용 — 단계 phase 가 붙는다) */
export function evalPeriodsOn(dateISO) {
  const d = String(dateISO || '').slice(0, 10);
  const out = [];
  evals().forEach(e => {
    const a = evalPhaseOn(e, d);
    if (a) out.push({ e, ...a });
  });
  out.sort((a, b) => (EVAL_PHASE_ORDER[a.phase] - EVAL_PHASE_ORDER[b.phase]) || String(a.e.subject).localeCompare(String(b.e.subject), 'ko'));
  return out;
}

/* ══════════════════════════════════════════════════════════════
   v1.4 → v1.8.1 — 학기말까지 남은 수업시수 (1·2학기 종료일 분리)
   ══════════════════════════════════════════════════════════════ */
/** 그 날짜가 속한 학기 — 3~8월은 1학기, 9~2월은 2학기 */
export function semesterTermOf(dateISO) {
  const mo = Number(String(dateISO || todayISO()).slice(5, 7));
  return (mo >= 3 && mo <= 8) ? '1' : '2';
}
export function semesterEndOf(year, term) {
  const y = year || S.year;
  if (term === '1') {
    const d = (S.settings.semesterEnd1 || {})[y];
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(d || ''))) return d;
  } else if (term === '2') {
    const d = (S.settings.semesterEnd2 || {})[y];
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(d || ''))) return d;
  }
  const se = S.settings.semesterEnd || {};
  return se[y] || `${Number(y) + 1}-02-26`;
}
/** 내일부터(또는 보는 학기 시작부터) 학기말까지 — 수업일수와 과목별 시간표 기준 시수 */
export function remainingHours(fromISO, toISO) {
  const from = fromISO || addDaysISO(todayISO(), 1);
  const to = toISO || semesterEndOf(S.year);
  const tt = (S.settings.timetable && S.settings.timetable[S.year]) || {};
  const by = new Map();
  let days = 0, total = 0;
  for (let d = from; d <= to; d = addDaysISO(d, 1)) {
    if (!isSchoolDay(d)) continue;
    days++;
    const ps = tt[wdKey(d)] || [];
    ps.forEach(p => {
      const subj = String(p.subject || '').trim() || '미정';
      by.set(subj, (by.get(subj) || 0) + 1);
      total++;
    });
  }
  const bySubject = [...by.entries()].map(([subject, n]) => ({ subject, n }))
    .sort((a, b) => b.n - a.n || a.subject.localeCompare(b.subject));
  return { from, to, days, total, bySubject };
}
/** 보는 날짜의 학기 기준 남은 수업시수 — 1·2학기 종료일이 다르면 그 학기 끝으로 계산 */
export function remainingHoursFor(dateISO) {
  const date = String(dateISO || todayISO()).slice(0, 10);
  const term = semesterTermOf(date);
  const to = semesterEndOf(S.year, term);
  const tomorrow = addDaysISO(todayISO(), 1);
  const termStart = term === '1' ? `${S.year}-03-01` : `${S.year}-09-01`;
  let from = tomorrow > termStart ? tomorrow : termStart;
  if (from > to) from = date <= to ? date : to;   // 이미 끝난 학기·지난 날을 보면 그 날부터
  const r = remainingHours(from, to);
  return { ...r, term, termLabel: term === '1' ? '1학기말' : '2학기말' };
}

/* ══════════════════════════════════════════════════════════════
   v1.4 — 주간학습계획 채우기 · 학사일정 파일 반영
   ══════════════════════════════════════════════════════════════ */
/** 주간학습계획 → 그 주 월~금의 시간표·진도·쪽수 */
export function applyWeekPlan(days, plan) {
  let n = 0;
  days.forEach(d => {
    const row = plan[d];
    if (!Array.isArray(row) || !row.length) return;
    const base = periodsFor(d);
    const merged = row.map((p, i) => {
      const b = base[i] || {};
      const out = {
        no: p.no || i + 1,
        start: p.start || b.start || '',
        end: p.end || b.end || '',
        subject: String(p.subject || b.subject || '').trim(),
        page: String(p.page || '').trim(),
        progress: String(p.progress || '').trim(),
        strokes: b.strokes || [],
      };
      if (b.specialist !== undefined) out.specialist = b.specialist;   // v1.8.1 — 전담·특별실 표시 유지
      if (b.room) out.room = b.room;
      return out;
    });
    const day = ensureDay(d);
    day.periods = merged;
    day.custom = true;
    day.updatedAt = new Date().toISOString();
    n++;
  });
  return n;
}
/** 학사일정 파일에서 읽은 줄 → 학급일지 일정 (같은 날 같은 이름은 건너뛴다) */
export function addScheduleItems(items) {
  let added = 0, skipped = 0;
  (items || []).forEach(it => {
    const date = String(it.date || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !it.title) { skipped++; return; }
    const dup = (Y().events || []).some(e => e.date === date && e.title === it.title);
    if (dup) { skipped++; return; }
    addEvent({ date, title: String(it.title).trim(), kind: it.kind || 'school', time: it.time || '', desc: it.desc || '학사일정 파일에서 가져옴' });
    added++;
  });
  return { added, skipped };
}

/* ══════════════════════════════════════════════════════════════
   v1.4-2 → v1.8.1 — 특별실 사용 규칙 · 운동장 · 점심시간 운동장 놀이
   · 시간표 교시 .room ('강당' · '과학실' …) = 매주 그 요일·교시 그 특별실
   · settings.roomRules[학년도] = 조건(요일·교시·격주·월·특정 날짜·학기) 규칙 목록
   · settings.lunchRules[학년도] = 점심시간 운동장 놀이 가능 날 규칙 (같은 조건)
   ══════════════════════════════════════════════════════════════ */
/* v1.8.7 — 그날 특별실 팝오버의 빠른 선택 칩 순서(체육관·운동장·음악실·도서관·전담실·시청각실·컴퓨터실)에 맞춰
   기본 목록을 보강했다 (설정의 특별실 고르기·특별실 규칙에도 같이 나온다) */
export const ROOM_PRESETS = [
  { name: '체육관', icon: '🏀' },
  { name: '운동장', icon: '🏃' },
  { name: '음악실', icon: '🎵' },
  { name: '도서관', icon: '📚' },
  { name: '전담실', icon: '🚪' },
  { name: '시청각실', icon: '🎬' },
  { name: '컴퓨터실', icon: '💻' },
  { name: '강당', icon: '🏟️' },
  { name: '과학실', icon: '🔬' },
  { name: '미술실', icon: '🎨' },
  { name: '도서실', icon: '📚' },
];
export function roomIcon(name) {
  const hit = ROOM_PRESETS.find(r => r.name === String(name || '').trim());
  return hit ? hit.icon : '📍';
}
/* v1.8.7 — 앱 데이터(요일별 시간표·특별실 규칙)에 직접 넣어 둔 특별실 이름들 */
export function registeredRooms() {
  const out = [];
  const tt = (S.settings && S.settings.timetable && S.settings.timetable[S.year]) || {};
  Object.keys(tt).forEach(k => (Array.isArray(tt[k]) ? tt[k] : []).forEach(p => {
    const r = String((p && p.room) || '').trim();
    if (r) out.push(r);
  }));
  try { roomRules(S.year).forEach(r => { const v = String((r && r.room) || '').trim(); if (v) out.push(v); }); } catch (e) { /* 무시 */ }
  return [...new Set(out)];
}
/** 같은 곳으로 보는 이름 — 도서관 ↔ 도서실 (중복 칩을 만들지 않는다) */
function roomSameKey(name) {
  const s = String(name || '').trim();
  return s === '도서관' ? '도서실' : s;
}
/** 그날 특별실 팝오버의 빠른 선택 칩 목록 — 기존 앱 데이터에 등록된 특별실 먼저 + 기본 칩(중복 제거) */
export function roomChips() {
  const out = [];
  const seen = new Set();
  const add = n => {
    const s = String(n || '').trim();
    if (!s) return;
    const k = roomSameKey(s);
    if (seen.has(k)) return;
    seen.add(k);
    out.push(s);
  };
  registeredRooms().forEach(add);
  ROOM_PRESETS.forEach(r => add(r.name));
  return out;
}
export function roomBadgeText(name) { return `${roomIcon(name)} ${String(name || '').trim()}`; }
function mondayISOOf(d) {
  const dt = new Date(String(d).slice(0, 10) + 'T00:00:00');
  const dow = (dt.getDay() + 6) % 7;
  dt.setDate(dt.getDate() - dow);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}
export function roomRules(year) {
  if (!S.settings) return [];
  if (!S.settings.roomRules || typeof S.settings.roomRules !== 'object') S.settings.roomRules = {};
  const y = Number(year || S.year);
  if (!Array.isArray(S.settings.roomRules[y])) S.settings.roomRules[y] = [];
  return S.settings.roomRules[y];
}
export function lunchRules(year) {
  if (!S.settings) return [];
  if (!S.settings.lunchRules || typeof S.settings.lunchRules !== 'object') S.settings.lunchRules = {};
  const y = Number(year || S.year);
  if (!Array.isArray(S.settings.lunchRules[y])) S.settings.lunchRules[y] = [];
  return S.settings.lunchRules[y];
}
/** 규칙 하나가 그 날짜(·교시)에 맞는가 — 비어 있는 조건은 ‘제한 없음’ 으로 조합한다 */
export function roomRuleMatches(rule, dateISO, no) {
  if (!rule) return false;
  const d = String(dateISO || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  if (Array.isArray(rule.periods) && rule.periods.length) {
    if (no == null) return false;
    if (!rule.periods.map(Number).includes(Number(no))) return false;
  }
  /* 특정 날짜를 직접 지정했으면 그 날짜만 본다 (요일·격주·월·학기 조건은 그 날짜에 따른 반복 규칙이라 덮어쓴다) */
  if (Array.isArray(rule.dates) && rule.dates.length) return rule.dates.includes(d);
  if (Array.isArray(rule.wd) && rule.wd.length && !rule.wd.includes(wdKey(d))) return false;
  if (Array.isArray(rule.months) && rule.months.length && !rule.months.map(Number).includes(Number(d.slice(5, 7)))) return false;
  if (Array.isArray(rule.terms) && rule.terms.length && !rule.terms.includes(semesterTermOf(d))) return false;
  if (rule.repeat === 'odd' || rule.repeat === 'even') {
    const ref = /^\d{4}-\d{2}-\d{2}$/.test(String(rule.ref || '')) ? rule.ref : `${d.slice(0, 4)}-03-01`;
    const wk = Math.round((new Date(mondayISOOf(d) + 'T00:00:00') - new Date(mondayISOOf(ref) + 'T00:00:00')) / (7 * 86400000));
    const isOdd = Math.abs(wk) % 2 === 0;   // 기준일이 든 주와 같은 주 = 홀주
    if (rule.repeat === 'odd' && !isOdd) return false;
    if (rule.repeat === 'even' && isOdd) return false;
  }
  return true;
}
/** 그날 하루만 바꾼 특별실(roomOv)을 빼고 계산한 ‘원래’ 특별실 — 그날 운동장 지정 > 조건 규칙 > 시간표 교시 .room 순서
 *  v1.8.2 — 규칙(roomRules)이 그 교시·요일·특별실에 조건을 걸고 있으면, 조건에 안 맞는 날은
 *  시간표 .room 으로 fallback 하지 않는다 (예: ‘월 2교시 · 매주 · 1·3월 · 운동장’ → 2월 월요일 2교시는 미표시) */
function baseSpecialRoomOn(date, no) {
  const d = dayOf(date);
  if (d && Array.isArray(d.playground) && d.playground.map(Number).includes(Number(no))) return '운동장';
  const rules = roomRules(S.year).filter(r => r && r.room);
  for (const r of rules) {
    if (roomRuleMatches(r, date, no)) return String(r.room).trim();
  }
  /* 그날 고친 시간표(periods)에 특별실이 없으면 요일 기본 시간표에서 찾는다 */
  const pick = arr => {
    const p = (arr || []).find(x => Number(x.no) === Number(no));
    return p && p.room ? String(p.room).trim() : '';
  };
  const base = pick(periodsFor(date)) || pick(basePeriods(date));
  if (base) {
    /* 같은 교시·요일·특별실에 조건을 거는 규칙이 있는데 오늘은 조건에 안 맞는다 → 시간표 알약을 덮지 않는다 */
    const wd = wdKey(date);
    const governed = rules.some(r => String(r.room).trim() === base
      && (!Array.isArray(r.periods) || !r.periods.length || r.periods.map(Number).includes(Number(no)))
      && (!Array.isArray(r.wd) || !r.wd.length || r.wd.includes(wd)));
    if (governed) return '';
  }
  return base;
}
/* ══════════════════════════════════════════════════════════════
   v1.8.7 — 그날만 특별실 덮어쓰기 (per-date override)
   · days[날짜].roomOv = { '5': '체육관', '6': '' }  — 교시 번호 키, 값은 특별실 이름('' = 그날만 해제)
   · 다른 날짜·요일 기본 시간표(.room)·반복 규칙(roomRules)은 절대 건드리지 않는다
   · days 안에 있으므로 구글 드라이브 백업 JSON 에도 그대로 실린다
   ══════════════════════════════════════════════════════════════ */
/** 그 날 그 교시에만 덮어쓴 특별실 — 덮어쓴 적이 없으면 undefined, 그날만 해제했으면 '' */
export function dayRoomOverride(date, no) {
  const d = dayOf(date);
  const ov = d && d.roomOv && typeof d.roomOv === 'object' && !Array.isArray(d.roomOv) ? d.roomOv : null;
  if (!ov) return undefined;
  const k = String(Number(no));
  if (!Object.prototype.hasOwnProperty.call(ov, k)) return undefined;
  return String(ov[k] == null ? '' : ov[k]).trim();
}
/** 그 날 그 교시의 특별실 이름 (없으면 '') — 그날만 바꾼 값(해제 포함) > 그날 운동장 지정 > 조건 규칙 > 시간표 .room 순서 */
export function specialRoomOn(date, no) {
  const ov = dayRoomOverride(date, no);
  if (ov !== undefined) return ov;                    // v1.8.7 — 그날만 바꾼 특별실이 가장 먼저
  return baseSpecialRoomOn(date, no);
}
/** 그 날 그 교시의 특별실만 바꾼다 — 요일 기본 시간표·반복 규칙은 그대로
 *  name 이 비면 해제: 반복 기본 특별실이 있으면 '' 로 덮어 가리고, 없으면 덮어쓰기 자체를 지운다
 *  돌려주는 값 = 바꾼 뒤 그 날 그 교시의 특별실 이름('' = 없음) */
export function setDayRoom(date, no, name) {
  const d = ensureDay(date);
  if (!d.roomOv || typeof d.roomOv !== 'object' || Array.isArray(d.roomOv)) d.roomOv = {};
  const k = String(Number(no));
  const v = String(name || '').trim();
  if (v) d.roomOv[k] = v;
  else if (baseSpecialRoomOn(date, no)) d.roomOv[k] = '';
  else delete d.roomOv[k];
  if (!Object.keys(d.roomOv).length) delete d.roomOv;
  d.updatedAt = new Date().toISOString();
  return specialRoomOn(date, no);
}
/** 그 날 바꾼 특별실을 모두 지운다 (그날 시간표 ‘기본으로 되돌리기’) */
export function clearDayRooms(date) {
  const d = dayOf(date);
  if (!d) return;
  if (d.roomOv) delete d.roomOv;
  d.updatedAt = new Date().toISOString();
}
/** 점심시간 운동장 놀이 가능한 날인가 */
export function lunchRunOn(date) {
  const d = String(date || '').slice(0, 10);
  return lunchRules(S.year).some(r => r && roomRuleMatches(r, d, null));
}
/** 규칙 요약 글 — '월·수 · 3·4교시 · 매주 · 4·7·11월 · 1학기 · 특정 날짜 N개' */
export function roomRuleSummary(rule) {
  const wdKo = { mon: '월', tue: '화', wed: '수', thu: '목', fri: '금' };
  const parts = [];
  if (Array.isArray(rule.wd) && rule.wd.length) parts.push(rule.wd.map(k => wdKo[k] || k).join('·'));
  if (Array.isArray(rule.periods) && rule.periods.length) parts.push(rule.periods.map(Number).sort((a, b) => a - b).join('·') + '교시');
  parts.push(rule.repeat === 'odd' ? `격주(홀주·기준 ${String(rule.ref || '').slice(5) || '—'})` : rule.repeat === 'even' ? `격주(짝주·기준 ${String(rule.ref || '').slice(5) || '—'})` : '매주');
  if (Array.isArray(rule.months) && rule.months.length) parts.push(rule.months.map(Number).sort((a, b) => a - b).join('·') + '월');
  if (Array.isArray(rule.terms) && rule.terms.length === 1) parts.push(`${rule.terms[0]}학기`);
  if (Array.isArray(rule.dates) && rule.dates.length) parts.push(`특정 날짜 ${rule.dates.length}개`);
  return parts.join(' · ');
}

export function playgroundBase(year) {
  if (!S.settings.playground) S.settings.playground = {};
  const y = Number(year || S.year);
  if (!S.settings.playground[y] || typeof S.settings.playground[y] !== 'object') S.settings.playground[y] = {};
  return S.settings.playground[y];
}
/** 요일 기본값 — 교시 번호 배열 (옛 값 호환) */
export function setPlaygroundBase(wd, nos) {
  const base = playgroundBase();
  const clean = [...new Set((nos || []).map(Number).filter(n => n > 0))].sort((a, b) => a - b);
  if (clean.length) base[wd] = clean;
  else delete base[wd];
  return clean;
}
/** 그 날 운동장 교시 — 그날 직접 정한 것 + 특별실 '운동장' 규칙·시간표 + 그날만 바꾼 특별실(roomOv) */
export function playgroundNos(date) {
  const d = dayOf(date);
  const ov = d && d.roomOv && typeof d.roomOv === 'object' && !Array.isArray(d.roomOv) ? d.roomOv : null;
  const out = new Set();
  if (d && Array.isArray(d.playground)) d.playground.map(Number).forEach(n => out.add(n));
  else (playgroundBase()[wdKey(date)] || []).map(Number).forEach(n => out.add(n));
  periodsFor(date).forEach(p => { if (specialRoomOn(date, p.no) === '운동장') out.add(Number(p.no)); });
  /* v1.8.7 — 그날만 바꾼 특별실이 운동장이 아니면(다른 특별실·해제) 운동장 교시에서 뺀다 */
  if (ov) Object.keys(ov).forEach(k => {
    const v = String(ov[k] == null ? '' : ov[k]).trim();
    if (v !== '운동장') out.delete(Number(k));
  });
  return [...out].sort((a, b) => a - b);
}
export function isPlaygroundPeriod(date, no) {
  return specialRoomOn(date, no) === '운동장' || playgroundNos(date).includes(Number(no));
}
export function setDayPlayground(date, nos) {
  const d = ensureDay(date);
  d.playground = [...new Set((nos || []).map(Number).filter(n => n > 0))].sort((a, b) => a - b);
  d.updatedAt = new Date().toISOString();
  return d.playground;
}
export function clearDayPlayground(date) {
  const d = dayOf(date);
  if (!d) return;
  delete d.playground;
  d.updatedAt = new Date().toISOString();
}

/* ══════════════════════════════════════════════════════════════
   v1.4-2 — 하교 · 방과후교실 과목
   v1.4-3 — 하루 2과목(여러 과목) + 과목별 교실·수업시간·강사님 안내
   ══════════════════════════════════════════════════════════════ */
export const AFTER_SUBJECTS = ['영어', '주산암산', '로봇과학', '미술', '바이올린', '코딩', '요리', '독서논술', '축구', '피아노'];

/** 방과후 과목별 기본 안내 — 한 번도 고치지 않았어도 예시로 보이는 값 (v1.4-3) */
export const AFTER_PROGRAMS_DEFAULT = {
  '영어': { room: '본관 2층 어학실', time: '14:10~15:00', teacher: '김선생님' },
  '주산암산': { room: '본관 3층 3-1교실', time: '14:10~15:00', teacher: '이선생님' },
  '로봇과학': { room: '별관 3층 과학실', time: '14:10~15:00', teacher: '박선생님' },
  '미술': { room: '별관 2층 미술실', time: '15:10~16:00', teacher: '최선생님' },
  '바이올린': { room: '음악실', time: '15:10~16:00', teacher: '정선생님' },
  '코딩': { room: '본관 4층 컴퓨터실', time: '15:10~16:00', teacher: '한선생님' },
  '요리': { room: '가사실', time: '15:10~16:00', teacher: '오선생님' },
  '독서논술': { room: '도서관', time: '14:10~15:00', teacher: '윤선생님' },
  '축구': { room: '운동장', time: '15:10~16:00', teacher: '강선생님' },
  '피아노': { room: '음악실 2', time: '16:10~17:00', teacher: '서선생님' },
};

/** 과목별 안내 — 기본값 위에 저장된 값을 덮어 [{ name, room, time, teacher }] */
export function afterProgramList() {
  const y = Y();
  y.afterPrograms = y.afterPrograms || {};
  const names = [...AFTER_SUBJECTS];
  Object.keys(y.afterPrograms).forEach(n => { if (!names.includes(n)) names.push(n); });
  return names.map(n => {
    const base = AFTER_PROGRAMS_DEFAULT[n] || { room: '', time: '', teacher: '' };
    const mine = y.afterPrograms[n] || {};
    return {
      name: n,
      room: mine.room != null ? mine.room : base.room,
      time: mine.time != null ? mine.time : base.time,
      teacher: mine.teacher != null ? mine.teacher : base.teacher,
    };
  });
}
export function afterProgramOf(name) {
  return afterProgramList().find(p => p.name === name) || { name: String(name || ''), room: '', time: '', teacher: '' };
}
export function setAfterProgram(name, info) {
  const n = String(name || '').trim();
  if (!n) return;
  const y = Y();
  y.afterPrograms = y.afterPrograms || {};
  const cur = y.afterPrograms[n] || {};
  y.afterPrograms[n] = {
    room: info.room != null ? String(info.room).trim() : (cur.room || ''),
    time: info.time != null ? String(info.time).trim() : (cur.time || ''),
    teacher: info.teacher != null ? String(info.teacher).trim() : (cur.teacher || ''),
  };
  y.updatedAt = new Date().toISOString();
  return y.afterPrograms[n];
}

/** 한 학생의 방과후 과목들 (1~2과목 이상) — 그 분기 그 요일 */
export function leaveSubjectsOf(studentId, q, wd) {
  const y = Y();
  const day = wd || wdKoOf(todayISO()) || '월';
  const box = ensureQuarterSubjectDays(y, q);
  const arr = box[day] ? box[day][studentId] : null;
  return Array.isArray(arr) ? arr.filter(Boolean) : [];
}
export function setLeaveSubjects(studentId, subjects, q, wd) {
  const y = Y();
  const day = wd || wdKoOf(todayISO()) || '월';
  const box = ensureQuarterSubjectDays(y, q);
  if (!box[day]) box[day] = {};
  const arr = [...new Set((Array.isArray(subjects) ? subjects : [subjects]).map(s => String(s || '').trim()).filter(Boolean))];
  if (arr.length) box[day][studentId] = arr; else delete box[day][studentId];
  y.updatedAt = new Date().toISOString();
  return arr;
}
/* ══════════════════════════════════════════════════════════════
   v1.8.4 — 늘봄교실 이름(프로그램·반)
   · 학교에 따라 늘봄교실이 하나뿐이면 이름이 없다 → 저장하지 않고 화면에도 ‘늘봄교실’만
   · 여러 프로그램·반이 있어 파일에서 이름을 읽었을 때만 y.leaveNeulDays[분기][요일][학생] = ['1반', …]
   ══════════════════════════════════════════════════════════════ */
function ensureQuarterNeulDays(y, q) {
  if (!y.leaveNeulDays || typeof y.leaveNeulDays !== 'object' || Array.isArray(y.leaveNeulDays)) y.leaveNeulDays = {};
  const k = String(q);
  if (y.leaveNeulDays[k] && typeof y.leaveNeulDays[k] === 'object' && !Array.isArray(y.leaveNeulDays[k])) {
    const box = y.leaveNeulDays[k];
    LEAVE_DAYS.forEach(wd => { if (!box[wd] || typeof box[wd] !== 'object') box[wd] = {}; });
    return box;
  }
  const box = {};
  LEAVE_DAYS.forEach(wd => { box[wd] = {}; });
  y.leaveNeulDays[k] = box;
  return box;
}
export function leaveNeulOf(studentId, q, wd) {
  const y = Y();
  const day = wd || wdKoOf(todayISO()) || '월';
  const box = ensureQuarterNeulDays(y, q);
  const arr = box[day] ? box[day][studentId] : null;
  return Array.isArray(arr) ? arr.filter(Boolean) : [];
}
export function setLeaveNeul(studentId, names, q, wd) {
  const y = Y();
  const day = wd || wdKoOf(todayISO()) || '월';
  const box = ensureQuarterNeulDays(y, q);
  if (!box[day]) box[day] = {};
  const arr = [...new Set((Array.isArray(names) ? names : [names]).map(s => String(s || '').trim()).filter(Boolean))];
  if (arr.length) box[day][studentId] = arr; else delete box[day][studentId];
  y.updatedAt = new Date().toISOString();
  return arr;
}
export function addLeaveNeul(studentId, names, q, wd) {
  const cur = leaveNeulOf(studentId, q, wd);
  const add = (Array.isArray(names) ? names : [names]).map(s => String(s || '').trim()).filter(Boolean);
  const next = [...new Set([...cur, ...add])];
  if (next.length === cur.length) return cur;
  return setLeaveNeul(studentId, next, q, wd);
}

/** 파일에서 읽은 방과후 과목을 기존 과목을 지우지 않고 더한다 */
export function addLeaveSubjects(studentId, subjects, q, wd) {
  const cur = leaveSubjectsOf(studentId, q, wd);
  const add = (Array.isArray(subjects) ? subjects : [subjects]).map(s => String(s || '').trim()).filter(Boolean);
  const next = [...new Set([...cur, ...add])];
  if (next.length === cur.length) return cur;
  return setLeaveSubjects(studentId, next, q, wd);
}
export function leaveSubjectOf(studentId, q, wd) {
  return leaveSubjectsOf(studentId, q, wd)[0] || '';
}
export function setLeaveSubject(studentId, subject, q, wd) {
  const v = String(subject || '').trim();
  return setLeaveSubjects(studentId, v ? [v] : [], q, wd);
}
/** 방과후교실 학생들의 과목별 인원 — [['영어', 2], …] (한 학생이 2과목이면 둘 다 센다)
 *  v1.7.9 — 방과후로 집계된 학생만 (돌봄·늘봄과 겹친 학생은 그쪽에만 셈) */
export function afterSubjectCounts(q, wd) {
  const out = new Map();
  (Y().students || []).forEach(s => {
    if (leaveCountDest(leavePlacesOf(s.id, q, wd)) !== 'after') return;
    const subs = leaveSubjectsOf(s.id, q, wd);
    if (!subs.length) { out.set('과목 미정', (out.get('과목 미정') || 0) + 1); return; }
    subs.forEach(sub => out.set(sub, (out.get(sub) || 0) + 1));
  });
  return [...out.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ko'));
}
export function afterSubjectText(q, wd) {
  return afterSubjectCounts(q, wd).map(([s, n]) => `${s} ${n}`).join(' · ');
}

/* ══════════════════════════════════════════════════════════════
   v1.7.9 — 학생 생일 (birth: '03.14' · '3/14' · '2016-03-14' · '3월 14일')
   ══════════════════════════════════════════════════════════════ */
export function birthMD(birth) {
  const s = String(birth || '').trim();
  if (!s) return '';
  let mo = 0, da = 0;
  let m = s.match(/(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})/);
  if (m) { mo = Number(m[2]); da = Number(m[3]); }
  else {
    m = s.match(/(\d{1,2})\s*[-./월]\s*(\d{1,2})\s*일?/);
    if (m) { mo = Number(m[1]); da = Number(m[2]); }
  }
  if (!(mo >= 1 && mo <= 12 && da >= 1 && da <= 31)) return '';
  return String(mo).padStart(2, '0') + '-' + String(da).padStart(2, '0');
}
/** 그 날이 생일인 학생 (번호 순) */
export function birthdaysOn(dateISO) {
  const md = String(dateISO || '').slice(5, 10);
  if (!md) return [];
  return students().filter(s => birthMD(s.birth) === md);
}
/* v1.8.0 — 주말·공휴일·휴업일·방학 생일은 직전 등교일에 🎉 와 함께 생일 날짜를 붙인다.
   · 그 날이 생일이면 { student, birthDate, moved:false }
   · 쉬는 날 생일은 직전 등교일에 { student, birthDate, moved:true } */
function dayNumOf(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || '').slice(0, 10));
  if (!m) return null;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86400000;
}
export function birthdayMarksOn(dateISO) {
  const d = String(dateISO || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return [];
  const y = Number(d.slice(0, 4));
  const out = [];
  /* v1.8.8 — 학년도(S.year)와 달력 해가 어긋나도(1·2월 경계) d 에 가장 가까운 해의 생일 날짜를 고른다 */
  students().forEach(s => {
    const md = birthMD(s.birth);
    if (!md) return;
    let best = null;
    for (const yy of [y - 1, y, y + 1]) {
      const bd = `${yy}-${md}`;
      const diff = dayNumOf(bd) - dayNumOf(d);
      if (!best || Math.abs(diff) < Math.abs(best.diff)) best = { bd, diff };
    }
    if (!best) return;
    if (best.diff === 0) { out.push({ student: s, birthDate: best.bd, moved: false }); return; }
    if (best.diff > 0 && !isSchoolDay(best.bd) && prevSchoolDayOf(best.bd) === d) {
      out.push({ student: s, birthDate: best.bd, moved: true });
    }
  });
  return out.sort((a, b) => (a.student.num || 999) - (b.student.num || 999));
}
/* v1.8.8 — 월간(월~금) 달력 전용: 금요일 바로 다음 토·일이 생일인 학생 → 직전 금요일 칸에 표시
   (방학·공휴일이어도 금요일 칸 그대로 · birthDate 는 그 토·일 날짜) */
export function weekendBirthdayMarksOn(dateISO) {
  const d = String(dateISO || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return [];
  const wd = new Date(d + 'T00:00:00').getDay();
  if (wd !== 5) return [];
  const out = [];
  students().forEach(s => {
    const md = birthMD(s.birth);
    if (!md) return;
    for (let j = 1; j <= 2; j++) {
      const nd = addDaysISO(d, j);
      if (nd.slice(5) === md) { out.push({ student: s, birthDate: nd, moved: true }); break; }
    }
  });
  return out.sort((a, b) => (a.student.num || 999) - (b.student.num || 999));
}
/** v1.8.0 — 설정 스냅샷 (예시 지우기·예시 불러오기에서 키·주소를 지키기 위해) */
export function settingsSnapshot() { return JSON.parse(JSON.stringify(S.settings || {})); }
export function settingsRestore(snap) {
  if (!snap || typeof snap !== 'object') return;
  const keepYear = S.settings && S.settings.year;
  const keepYears = S.settings && S.settings.years;
  S.settings = JSON.parse(JSON.stringify(snap));
  if (keepYear != null) S.settings.year = keepYear;
  if (Array.isArray(keepYears)) S.settings.years = keepYears;
}
