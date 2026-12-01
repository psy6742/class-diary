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
    holidays: { [year]: [] },
    vacations: { [year]: [] },
    calendarUrl: '',
    backup: { url: 'https://cloud-backup.psy6742.workers.dev', code: '', auto: true, sync: true, lastRev: '', lastAt: '' },
    view: { tab: 'today' },
  };
}

export function emptyYear(year) {
  return { year, students: [], days: {}, events: [], counsel: [], checklists: [], todos: [], updatedAt: new Date().toISOString() };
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
  }
  ['timetable', 'holidays', 'vacations'].forEach(k => {
    if (!S.settings[k]) S.settings[k] = {};
  });
  if (!S.settings.backup) S.settings.backup = defaultSettings(year).backup;
  S.ready = true;
  return S;
}

export function yd(year) { return S.years[year || S.year]; }
export function Y() { return S.years[S.year]; }

/* ───────── 학생 ───────── */
export function students() { return (Y().students || []).slice().sort(sortByNum); }
export function studentById(id) { return (Y().students || []).find(s => s.id === id) || null; }
export function nextStudentNum() {
  const nums = (Y().students || []).map(s => Number(s.num) || 0);
  return (nums.length ? Math.max(...nums) : 0) + 1;
}
export function addStudent(data) {
  const s = Object.assign({
    id: uid('st'), num: nextStudentNum(), name: '', gender: '남', birth: '', note: '',
    guardian: '', guardianPhone: '', afterSchool: '', milk: true, memo: [], createdAt: new Date().toISOString()
  }, data);
  Y().students.push(s);
  return s;
}

/* ───────── 하루 ───────── */
export const ATT = {
  present: { ko: '출석', short: 'O', cls: '' },
  absent: { ko: '결석', short: 'X', cls: 'abs' },
  late: { ko: '지각', short: '지', cls: 'late' },
  early: { ko: '조퇴', short: '조', cls: 'late' },
  field: { ko: '체험학습', short: '체', cls: 'fld' },
};

export function dayOf(date) { return Y().days[date] || null; }

export function ensureDay(date) {
  const y = Y();
  if (!y.days[date]) {
    y.days[date] = {
      date, year: S.year, attendance: {}, periods: null, memo: { strokes: [], text: '' },
      todos: [], updatedAt: new Date().toISOString()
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

export function saveDay(date, patch) {
  const d = ensureDay(date);
  Object.assign(d, patch, { updatedAt: new Date().toISOString() });
  return d;
}

/* ───────── 교시별 쪽수 · 진도 · 필기 (v1.2) ───────── */
/** 그 날의 교시 기록을 실제 데이터로 만든다(기본 시간표면 복사해서 그 날 것으로) */
export function ensurePeriod(date, idx) {
  const d = ensureDay(date);
  if (!Array.isArray(d.periods)) d.periods = periodsFor(date).map(p => ({ ...p }));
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
export function addLifeNote(date, text, at) {
  const d = ensureDay(date);
  d.lifeNotes = Array.isArray(d.lifeNotes) ? d.lifeNotes : [];
  const n = { id: uid('ln'), at: at || new Date().toISOString(), text: String(text || '').trim() };
  d.lifeNotes.push(n);
  d.updatedAt = new Date().toISOString();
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
export function setAttendance(date, studentId, status, reason) {
  const d = ensureDay(date);
  if (!d.attendance) d.attendance = {};
  if (status === 'present' && !reason) delete d.attendance[studentId];
  else d.attendance[studentId] = { status, reason: reason || '' };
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
  return holidaysFor(y).find(h => h.date === date) || null;
}
export function vacationsFor(year) {
  return (S.settings.vacations && S.settings.vacations[year]) || [];
}
export function isVacation(date) {
  const y = Number(String(date).slice(0, 4));
  return vacationsFor(y).some(v => v.from && v.to && date >= v.from && date <= v.to);
}
export function isSchoolDay(date) {
  const d = new Date(date + 'T00:00:00');
  const wd = d.getDay();
  if (wd === 0 || wd === 6) return false;
  if (holidayOn(date)) return false;
  if (isVacation(date)) return false;
  return true;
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
  if (copyFrom && S.settings.timetable[copyFrom]) {
    S.settings.timetable[year] = JSON.parse(JSON.stringify(S.settings.timetable[copyFrom]));
  } else if (!S.settings.timetable[year]) {
    S.settings.timetable[year] = defaultTimetable();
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
  delete S.settings.holidays[year];
  delete S.settings.vacations[year];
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
    settings: S.settings, years
  };
}

export async function importObject(obj, opts = {}) {
  if (!obj || typeof obj !== 'object') throw new Error('파일 형식이 올바르지 않습니다.');
  const years = obj.years || (obj.data && obj.data.years) || null;
  if (!years || typeof years !== 'object') throw new Error('학급일지 백업 파일이 아닙니다(학년도 기록 없음).');
  const settings = obj.settings || (obj.data && obj.data.settings) || null;
  if (!settings || !Array.isArray(settings.years)) throw new Error('학급일지 설정이 없습니다.');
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
  await db.dbSet('settings', S.settings);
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
