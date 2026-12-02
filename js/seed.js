/* ══════════════════════════════════════════════════════════════
   seed.js — 처음 열었을 때 보이는 예시 (v1.3)
   · 8명(동명이인 '김민준' 두 명 — 생활 메모 연결 확인용)
   · 알레르기 항목을 학생마다 넣어 급식 탭·점심 줄에서 확인
   ══════════════════════════════════════════════════════════════ */
import { S, ensureDay, addEvent, touch, emptyYear, defaultTimetable, flushNow, DEFAULT_CHECK_TABS } from './store.js';
import { todayISO, addDaysISO, uid } from './util.js';

const SAMPLE = [
  { num: 1, name: '김민준', gender: '남', birth: '03.14', note: '천식·흡입기 보관', allergies: [], guardianRelation: '모', guardianPhone: '010-2345-1188', afterSchool: '월·수 영어', milk: true },
  { num: 2, name: '이서아', gender: '여', birth: '07.22', note: '급식 대체 필요', allergies: ['땅콩', '우유'], guardianRelation: '모', guardianPhone: '010-3456-2299', afterSchool: '수·금 품플', milk: true },
  { num: 3, name: '박서준', gender: '남', birth: '11.05', note: '', allergies: [], guardianRelation: '부', guardianPhone: '010-4567-3300', afterSchool: '월·금 태권도', milk: true },
  { num: 4, name: '김민수', gender: '남', birth: '01.30', note: '아토피', allergies: ['계란'], guardianRelation: '모', guardianPhone: '010-5678-4411', afterSchool: '화·목 피아노', milk: true },
  { num: 5, name: '김지안', gender: '여', birth: '09.11', note: '', allergies: ['땅콩'], guardianRelation: '모', guardianPhone: '010-6789-5522', afterSchool: '월·수 미술', milk: false },
  { num: 6, name: '최하윤', gender: '여', birth: '05.18', note: '', allergies: ['계란', '새우'], guardianRelation: '부', guardianPhone: '010-7890-6633', afterSchool: '화·목 발레', milk: true },
  { num: 7, name: '김민준', gender: '남', birth: '10.02', note: '', allergies: ['우유'], guardianRelation: '모', guardianPhone: '010-8901-7744', afterSchool: '금 돌봄', milk: false },
  { num: 8, name: '장도윤', gender: '남', birth: '02.26', note: '', allergies: [], guardianRelation: '모', guardianPhone: '010-9012-8855', afterSchool: '월·수·금 축구', milk: true },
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
  S.settings.school = Object.assign({}, S.settings.school, {
    officeCode: 'B10', officeName: '서울특별시교육청',
    schoolCode: 'Q000000000', schoolName: '답십리초등학교', kind: '초등학교'
  });
  S.settings.air = Object.assign({}, S.settings.air, { region: '답십리1동' });
  if (!S.settings.timetable[year]) S.settings.timetable[year] = defaultTimetable();
  S.settings.holidays[year] = [
    { date: `${year}-12-25`, name: '성탄절' },
    { date: `${year}-12-31`, name: '연말 휴무' },
  ];
  S.settings.vacations[year] = [];

  y.checkTabs = DEFAULT_CHECK_TABS.map(t => ({ ...t }));
  y.students = SAMPLE.map(s => Object.assign({ id: uid('st'), memo: [], lifeMemos: [], createdAt: new Date().toISOString() }, s));

  // 오늘 출결: 결석 1 · 체험학습 1
  const d = ensureDay(today);
  d.attendance = {};
  d.attendance[y.students[0].id] = { status: 'absent', reason: '감기' };
  d.attendance[y.students[1].id] = { status: 'field', reason: '가족여행' };
  d.docs = {};

  // 오늘 진도 두 줄
  const tt = S.settings.timetable[year];
  const wd = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][new Date(today + 'T00:00:00').getDay()];
  const base = (tt[wd] || []).map(p => ({ ...p }));
  if (base.length) {
    base[0].progress = base[0].subject === '국어' ? '4단원 인물의 마음 헤아리기' : '1단원 도입 · 준비물 확인';
    base[0].page = base[0].subject === '국어' ? 'p.104~107' : '';
    if (base[1]) base[1].progress = '분수의 크기 비교 · 분모가 같은 분수';
    d.periods = base;
    d.custom = false;
  }
  d.memo = { strokes: [], text: '' };
  d.todos = [{ id: uid('td'), text: '우유 급식 확인', due: '', done: true }];
  d.noticeItems = [
    { id: uid('nt'), text: '내일 받아쓰기 4단원 — 국어 2교시' },
    { id: uid('nt'), text: '체육복 준비 (3교시 체육)' },
    { id: uid('nt'), text: '수학 익힘책 42~43쪽 풀어 오기' },
  ];
  d.notice = d.noticeItems.map(x => x.text).join('\n');

  // 생활 메모(오늘) — 명렬표 학생 메모와 연동되는 모습
  const s2 = y.students[1], s4 = y.students[3];
  s2.lifeMemos = [{ id: uid('sm'), at: today + 'T09:12:00', text: '이서아 발표 — 땅콩 알레르기 때문에 간식은 집에서' }];
  s4.lifeMemos = [{ id: uid('sm'), at: today + 'T10:05:00', text: '김민수 준비물 잘 챙겨 옴' }];
  d.lifeNotes = [
    { id: uid('ln'), at: today + 'T09:12:00', text: '이서아 발표 — 땅콩 알레르기 때문에 간식은 집에서', studentId: s2.id },
    { id: uid('ln'), at: today + 'T10:05:00', text: '김민수 준비물 잘 챙겨 옴', studentId: s4.id },
  ];

  // 이번 달 일정
  const m = today.slice(0, 7);
  const ev = (day, title, kind, time, desc) => addEvent({ date: `${m}-${String(day).padStart(2, '0')}`, title, kind, time: time || '', desc: desc || '' });
  ev(3, '동학년 협의회', 'work', '15:20');
  ev(12, '현장학습 신청 마감', 'due', '');
  ev(18, '학급 송년 준비', 'school', '');
  ev(24, '겨울방학식', 'school', '');
  ev(Math.min(28, Math.max(1, Number(today.slice(8, 10)) + 2)), '받아쓰기 급식 신청서 배부', 'work', '');

  // 상담 한 건
  y.counsel.push({
    id: uid('cs'), studentId: y.students[1].id,
    date: addDaysISO(today, -3) + 'T15:00',
    type: 'parent',
    summary: '땅콩 알레르기 관련 급식 대체 안내. 가정에서도 간식 확인 부탁드림.',
    followups: [{ id: uid('fu'), text: '급식실에 알레르기 학생 명단 전달', done: false }],
    strokes: [], createdAt: new Date().toISOString(),
  });

  // 체크리스트 — 탭별
  y.checklists.push({
    id: uid('ck'), tabId: 'tab-docs', title: '12월 급식 신청서', due: addDaysISO(today, 3), mode: 'cycle',
    cells: { [y.students[0].id]: 'done', [y.students[1].id]: 'done', [y.students[2].id]: 'na' },
    createdAt: new Date().toISOString(),
  });
  y.checklists.push({
    id: uid('ck'), tabId: 'tab-docs', title: '현장학습 동의서', due: addDaysISO(today, 7), mode: 'cycle',
    cells: { [y.students[0].id]: 'done', [y.students[2].id]: 'done' },
    createdAt: new Date().toISOString(),
  });
  y.checklists.push({
    id: uid('ck'), tabId: 'tab-diary', title: '겨울방학 독서 일기', due: addDaysISO(today, 10), mode: 'cycle',
    cells: { [y.students[1].id]: 'done', [y.students[4].id]: 'na', [y.students[5].id]: 'done' },
    createdAt: new Date().toISOString(),
  });
  y.checklists.push({
    id: uid('ck'), tabId: 'tab-eval', title: '받아쓰기 점수', due: '', mode: 'score',
    cells: { [y.students[0].id]: '95', [y.students[1].id]: '100', [y.students[2].id]: '80' },
    createdAt: new Date().toISOString(),
  });

  // 정보 탭
  y.infos = [
    { id: uid('if'), group: '교실', label: '교실 와이파이', value: 'class32-2F', note: '2학기부터', secret: true, createdAt: new Date().toISOString() },
    { id: uid('if'), group: '교실', label: '프린터 PIN', value: '4821', note: '교무실 복합기', secret: true, createdAt: new Date().toISOString() },
    { id: uid('if'), group: '학교 계정', label: '나이스 교직원', value: 'teacher.kim', note: '급식·출결', secret: true, createdAt: new Date().toISOString() },
    { id: uid('if'), group: '학교 계정', label: 'e학습터 학급', value: '3-2-2026', note: '', secret: true, createdAt: new Date().toISOString() },
    { id: uid('if'), group: '교실', label: '출입문 비밀번호', value: '0914', note: '방과후 출입', secret: true, createdAt: new Date().toISOString() },
  ];

  // 할 일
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
  S.years[year].checkTabs = DEFAULT_CHECK_TABS.map(t => ({ ...t }));
  S.settings.sample = false;
  S.year = year;
  touch({ silent: false });
  await flushNow();
}
