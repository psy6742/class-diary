/* ══════════════════════════════════════════════════════════════
   seed.js — 처음 열었을 때 보이는 최소한의 예시
   · 구조를 알아보기 쉽게 6명 · 이번 달 일정 몇 개만 넣는다.
   · 배너의 [샘플 지우기] / [내 반 시작하기] 로 한 번에 비울 수 있다.
   ══════════════════════════════════════════════════════════════ */
import { S, Y, ensureDay, addEvent, touch, emptyYear, defaultTimetable, flushNow } from './store.js';
import { todayISO, addDaysISO, isoOf, uid } from './util.js';

const SAMPLE = [
  { num: 1, name: '김민준', gender: '남', birth: '03.14', note: '천식·흡입기 보관', guardianRelation: '모', guardianPhone: '010-2345-1188', afterSchool: '월·수 영어', milk: true },
  { num: 2, name: '이서아', gender: '여', birth: '07.22', note: '땅콩 알레르기', guardianRelation: '모', guardianPhone: '010-3456-2299', afterSchool: '수·금 품플', milk: true },
  { num: 3, name: '박서준', gender: '남', birth: '11.05', note: '', guardianRelation: '부', guardianPhone: '010-4567-3300', afterSchool: '월·금 태권도', milk: true },
  { num: 4, name: '김민수', gender: '남', birth: '01.30', note: '아토피', guardianRelation: '모', guardianPhone: '010-5678-4411', afterSchool: '화·목 피아노', milk: true },
  { num: 5, name: '김지안', gender: '여', birth: '09.11', note: '땅콩', guardianRelation: '모', guardianPhone: '010-6789-5522', afterSchool: '월·수 미술', milk: false },
  { num: 6, name: '최하윤', gender: '여', birth: '05.18', note: '계란', guardianRelation: '부', guardianPhone: '010-7890-6633', afterSchool: '화·목 발레', milk: true },
];

export function isSampleMode() { return !!(S.settings && S.settings.sample); }

export async function seedSample() {
  const today = todayISO();
  const year = S.year;
  const y = emptyYear(year);
  S.years[year] = y;
  S.settings.sample = true;
  S.settings.className = '3학년 2반';
  S.settings.teacherName = '김';
  if (!S.settings.timetable[year]) S.settings.timetable[year] = defaultTimetable();
  // 예시 공휴일 (월간 수업일수 계산에 반영되는 모습을 보여 주기 위해)
  S.settings.holidays[year] = [
    { date: `${year}-12-25`, name: '성탄절' },
    { date: `${year}-12-31`, name: '연말 휴무' },
  ];
  S.settings.vacations[year] = [];

  y.students = SAMPLE.map(s => Object.assign({ id: uid('st'), memo: [], createdAt: new Date().toISOString() }, s));

  // 오늘 출결: 결석 1 · 체험학습 1
  const d = ensureDay(today);
  d.attendance = {};
  d.attendance[y.students[0].id] = { status: 'absent', reason: '감기' };
  d.attendance[y.students[1].id] = { status: 'field', reason: '가족여행' };

  // 오늘 진도 두 줄
  const tt = S.settings.timetable[year];
  const wd = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][new Date(today + 'T00:00:00').getDay()];
  const base = (tt[wd] || []).map(p => ({ ...p }));
  if (base.length) {
    base[0].progress = base[0].subject === '국어' ? '4단원 인물의 마음 헤아리기 (p.104~107)' : '1단원 도입 · 준비물 확인';
    if (base[1]) base[1].progress = '분수의 크기 비교 · 분모가 같은 분수';
    d.periods = base;
    d.custom = false;
  }
  d.memo = { strokes: [], text: '' };
  d.todos = [{ id: uid('td'), text: '우유 급식 확인', due: '', done: true }];

  // 이번 달 일정
  const m = today.slice(0, 7);
  const ev = (day, title, kind, time, desc) => addEvent({ date: `${m}-${String(day).padStart(2, '0')}`, title, kind, time: time || '', desc: desc || '' });
  ev(3, '동학년 협의회', 'work', '15:20');
  ev(12, '현장학습 신청 마감', 'due', '');
  ev(18, '학급 송년 준비', 'school', '');
  ev(24, '겨울방학식', 'school', '');
  ev(Math.max(1, Number(today.slice(8, 10)) + 2), '받아쓰기 급식 신청서 배부', 'work', '');

  // 상담 한 건
  y.counsel.push({
    id: uid('cs'), studentId: y.students[1].id,
    date: addDaysISO(today, -3) + 'T15:00',
    type: 'parent',
    summary: '땅콩 알레르기 관련 급식 대체 안내. 가정에서도 간식 확인 부탁드림.',
    followups: [{ id: uid('fu'), text: '급식실에 알레르기 학생 명단 전달', done: false }],
    strokes: [], createdAt: new Date().toISOString(),
  });

  // 체크리스트 두 개
  y.checklists.push({
    id: uid('ck'), title: '12월 급식 신청서', due: addDaysISO(today, 3),
    cells: { [y.students[0].id]: 'done', [y.students[1].id]: 'done', [y.students[2].id]: 'missing' },
    createdAt: new Date().toISOString(),
  });
  y.checklists.push({
    id: uid('ck'), title: '현장학습 동의서', due: addDaysISO(today, 7),
    cells: { [y.students[0].id]: 'done', [y.students[2].id]: 'done', [y.students[4].id]: 'missing' },
    createdAt: new Date().toISOString(),
  });

  // 선생님 할 일
  y.todos.push({ id: uid('td'), text: '주간학습안내 수정', due: '내일', done: false });
  y.todos.push({ id: uid('td'), text: '동학년 협의회 자료 준비', due: '12/3', done: false });

  y.updatedAt = new Date().toISOString();
  touch({ silent: false });
  await flushNow();
  return true;
}

/** 샘플만 지우고 빈 반으로 (시간표·학급명은 유지) */
export async function clearSample() {
  const year = S.year;
  S.years[year] = emptyYear(year);
  S.settings.sample = false;
  S.year = year;
  touch({ silent: false });
  await flushNow();
}
