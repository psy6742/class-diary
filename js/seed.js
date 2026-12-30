/* ══════════════════════════════════════════════════════════════
   seed.js — 처음 열었을 때 보이는 예시 (v1.4)
   · 20명(1번~20번) — 학생정보 · 출결 · 평가 · 하교 · 상담이 모두 같은 20명
   · 오늘(12/3 목) 시간표: 국어·수학·사회·체육·영어·창체 — 4교시 체육
   · 하교 4분기 배정, 2학기 평가 5건, 학사일정 파일로 받은 일정
   ══════════════════════════════════════════════════════════════ */
import {
  S, ensureDay, addEvent, touch, emptyYear, defaultTimetable, flushNow, DEFAULT_CHECK_TABS,
  normalizeStudent, EVAL_SUBJECTS, settingsSnapshot, settingsRestore,
} from './store.js';
import { todayISO, addDaysISO, uid } from './util.js';

const SAMPLE = [
  { num: 1, name: '강하윤', gender: '여', birth: '03.14', note: '천식 · 흡입기 보관', allergies: [], guardianRelation: '모', guardianPhone: '010-2345-1188', milk: true },
  { num: 2, name: '고은우', gender: '남', birth: '07.22', note: '', allergies: ['우유'], guardianRelation: '모', guardianPhone: '010-3456-2299', milk: false },
  { num: 3, name: '김도현', gender: '남', birth: '11.05', note: '', allergies: [], guardianRelation: '부', guardianPhone: '010-4567-3300', milk: true },
  { num: 4, name: '김서윤', gender: '여', birth: '01.30', note: '아토피', allergies: ['계란'], guardianRelation: '모', guardianPhone: '010-5678-4411', milk: true },
  { num: 5, name: '김지호', gender: '남', birth: '09.11', note: '', allergies: [], guardianRelation: '모', guardianPhone: '010-6789-5522', milk: true },
  { num: 6, name: '나윤서', gender: '여', birth: '05.18', note: '', allergies: ['땅콩'], guardianRelation: '부', guardianPhone: '010-7890-6633', milk: true },
  { num: 7, name: '문시우', gender: '남', birth: '10.02', note: '', allergies: [], guardianRelation: '모', guardianPhone: '010-8901-7744', milk: true },
  { num: 8, name: '박서준', gender: '남', birth: '02.26', note: '', allergies: [], guardianRelation: '모', guardianPhone: '010-9012-8855', milk: true },
  { num: 9, name: '박지안', gender: '여', birth: '12.19', note: '', allergies: ['우유'], guardianRelation: '모', guardianPhone: '010-1122-3344', milk: false },
  { num: 10, name: '배수아', gender: '여', birth: '08.07', note: '급식 대체 필요', allergies: ['땅콩', '우유'], guardianRelation: '모', guardianPhone: '010-2233-4455', milk: false },
  { num: 11, name: '서하랑', gender: '여', birth: '04.23', note: '', allergies: [], guardianRelation: '부', guardianPhone: '010-3344-5566', milk: true },
  { num: 12, name: '신예준', gender: '남', birth: '06.12', note: '', allergies: ['게'], guardianRelation: '모', guardianPhone: '010-4455-6677', milk: true },
  { num: 13, name: '안도윤', gender: '남', birth: '03.03', note: '', allergies: [], guardianRelation: '모', guardianPhone: '010-5566-7788', milk: true },
  { num: 14, name: '양지우', gender: '여', birth: '11.28', note: '', allergies: [], guardianRelation: '부', guardianPhone: '010-6677-8899', milk: true },
  { num: 15, name: '오세진', gender: '남', birth: '07.09', note: '키 크기 주의', allergies: [], guardianRelation: '모', guardianPhone: '010-7788-9900', milk: true },
  { num: 16, name: '유하준', gender: '남', birth: '01.15', note: '', allergies: ['계란', '새우'], guardianRelation: '모', guardianPhone: '010-8899-0011', milk: true },
  { num: 17, name: '윤채원', gender: '여', birth: '09.30', note: '', allergies: [], guardianRelation: '모', guardianPhone: '010-9900-1122', milk: true },
  { num: 18, name: '이서아', gender: '여', birth: '05.05', note: '', allergies: ['우유'], guardianRelation: '부', guardianPhone: '010-1010-2020', milk: false },
  { num: 19, name: '임하늘', gender: '여', birth: '02.11', note: '', allergies: [], guardianRelation: '모', guardianPhone: '010-2020-3030', milk: true },
  { num: 20, name: '장민서', gender: '여', birth: '10.21', note: '', allergies: ['밀'], guardianRelation: '모', guardianPhone: '010-3030-4040', milk: true },
];

/* 평가 — 오늘(12/3)까지 채점이 끝난 것과 채점 중인 것 */
const EVALS = [
  {
    subject: '수학', term: '2', type: '단원', date: '2026-12-01', title: '5단원 평면도형의 넓이', unit: '5단원', total: 100,
    levels: 'very very well well very normal well very very well normal well very well well very very well normal well',
    scores: [96, 92, 88, 84, 98, 72, 90, 100, 94, 76, 85, 97, 89, 82, 93, 95, 87, 68, 74, 91],
  },
  {
    subject: '국어', term: '2', type: '단원', date: '2026-11-26', title: '5단원 글쓴이의 주장', unit: '5단원', total: 100,
    levels: 'very well well very normal well very well normal well very well normal well very well very well well very',
    scores: [95, 86, 82, 91, 70, 88, 94, 79, 73, 87, 96, 92, 75, 84, 90, 97, 81, 77, 69, 93],
  },
  {
    subject: '과학', term: '2', type: '수행', date: '2026-12-02', title: '온도계 만들기 · 실험 보고서', unit: '4단원', total: 30,
    levels: 'very very well very well normal well very very well normal very well very well well very well normal very',
    scores: [28, 27, 24, 29, 23, 20, 25, 30, 28, 21, 26, 29, 27, 24, 28, 30, 26, 22, 19, 27],
  },
  {
    subject: '체육', term: '2', type: '수행', date: '2026-11-27', title: '줄넘기 30초 · 기록 측정', unit: '', total: 20,
    levels: 'well very well normal very well well very very well normal well well very well very normal well well normal',
    scores: [17, 19, 16, 13, 20, 18, 17, 19, 18, 12, 16, 17, 19, 18, 20, 14, 17, 16, 11, 15],
  },
  {
    subject: '영어', term: '2', type: '수행', date: '2026-12-03', title: '말하기 · 내가 좋아하는 것', unit: '10단원', total: 20,
    levels: 'very well well well normal well very normal well well well very normal well well normal very effort well well',
    scores: [19, 17, 16, 15, 12, 17, 20, 14, 18, 16, 15, 18, 13, 17, 16, 14, 19, 12, 18, 15],
  },
];

const LEAVE_DEFAULT = {
  4: { 2: 'care', 6: 'care', 9: 'neul', 10: 'neul', 11: 'after', 14: 'after', 16: 'care', 18: 'neul', 19: 'after', 20: 'care' },
};
/* 방과후교실 학생의 과목 (v1.4-3 — 하루 2과목) */
const LEAVE_SUBJECT_DEFAULT = {
  4: { 11: ['영어'], 14: ['주산암산', '영어'], 19: ['로봇과학'] },
};

export function isSampleMode() { return !!(S.settings && S.settings.sample); }

/* ───────── 예시 학생 수 (v1.4.1) ─────────
   · 예시 학급은 20명(1번~20번)이다.
   · v1.3 이전에 예시를 한 번 받아 둔 기기는 저장된 예시(6명·8명)가 그대로 남아 있어서
     새 20명이 보이지 않는다 → 아래 upgradeSampleIfNeeded()가 한 번 갈아 준다.
   · 사용자가 직접 넣은 명단(내 반 시작하기)은 건드리지 않는다. sample 이 꺼져 있으면 아무 것도 하지 않는다. */
export const SAMPLE_SEED_VERSION = 20;
const OLD_SAMPLE_NAMES = new Set(['김민준', '이서아', '박서준', '김민수', '김지안', '최하윤', '장도윤']);

export async function upgradeSampleIfNeeded() {
  if (!isSampleMode()) return false;
  if (Number(S.settings.sampleSeed) === SAMPLE_SEED_VERSION) return false;
  const cur = (S.years[S.year] && S.years[S.year].students) || [];
  const oldDemo = cur.length > 0 && cur.every(s => OLD_SAMPLE_NAMES.has(String(s.name || '').trim()));
  if (!oldDemo) {                    // 직접 고친 예시·실제 명단은 그대로 둔다
    S.settings.sampleSeed = SAMPLE_SEED_VERSION;
    await flushNow();
    return false;
  }
  await seedSample();
  return true;
}

export async function seedSample() {
  /* v1.8.0 — 예시를 다시 채울 때도 각종 키·주소·즐겨찾기·학급 설정은 지키다.
     (전에는 school·air·semesterEnd 를 통째로 바꿔 넣어 사용자가 넣은 값이 덮였다) */
  const keep = settingsSnapshot();
  const hadSample = !!keep.sample;
  const today = todayISO();
  const year = S.year;
  const y = emptyYear(year);
  S.years[year] = y;
  S.settings.sample = true;
  S.settings.sampleSeed = SAMPLE_SEED_VERSION;
  S.settings.className = keep.className || '3학년 2반';
  S.settings.teacherName = keep.teacherName || '김';
  const hasMySchool = !!(keep.school && (keep.school.schoolCode || keep.school.schoolName))
    && !(hadSample && (keep.school.schoolCode === 'Q000000000' || !keep.school.schoolCode));
  if (!hasMySchool) {
    S.settings.school = Object.assign({}, S.settings.school, {
      officeCode: 'B10', officeName: '서울특별시교육청',
      schoolCode: 'Q000000000', schoolName: '답십리초등학교', kind: '초등학교'
    });
  }
  const hasMyAir = !!(keep.air && (keep.air.code || keep.air.url || keep.air.lat != null))
    && !(hadSample && keep.air.region === '답십리1동' && keep.air.code === '09230105' && !keep.air.url);
  if (!hasMyAir) S.settings.air = Object.assign({}, S.settings.air, { region: '답십리1동' });
  S.settings.semesterEnd = Object.assign({}, keep.semesterEnd || {}, { [year]: (keep.semesterEnd && keep.semesterEnd[year]) || '2027-02-26' });
  /* 한 벌 값 보호 — 키·주소·즐겨찾기·평가 단계·테마 등 */
  ['calendarUrl', 'meal', 'bookmarks', 'bookmarkTabs', 'baseWorkdays', 'evalLevels', 'theme', 'layout', 'rotation', 'leaveEnabled', 'view', 'holidays', 'vacations'].forEach(k => {
    if (keep[k] !== undefined) S.settings[k] = JSON.parse(JSON.stringify(keep[k]));
  });
  if (hasMySchool) S.settings.school = JSON.parse(JSON.stringify(keep.school));
  if (hasMyAir) S.settings.air = JSON.parse(JSON.stringify(keep.air));
  if (!S.settings.timetable[year]) S.settings.timetable[year] = defaultTimetable();
  // 운동장 사용 스케줄 — 목 6교시(창체)는 운동장에서 (저학년이면 '통합' 안의 체육 차시처럼)
  S.settings.playground[year] = { thu: [6] };
  S.settings.holidays[year] = [
    { date: `${year}-12-25`, name: '성탄절' },
    { date: `${year}-12-31`, name: '연말 휴무' },
  ];
  S.settings.holidays[year + 1] = [
    { date: `${year + 1}-01-01`, name: '신정' },
    { date: `${year + 1}-02-16`, name: '설 연휴' },
    { date: `${year + 1}-02-17`, name: '설 연휴' },
  ];
  // 겨울방학 — 12/24는 방학식(수업일)이고 12/25부터 쉼. 학년도를 넘어가므로 해마다 나눠 둔다
  S.settings.vacations[year] = [{ from: `${year}-12-25`, to: `${year}-12-31`, label: '겨울방학' }];
  S.settings.vacations[year + 1] = [{ from: `${year + 1}-01-01`, to: `${year + 1}-01-29` }];

  y.checkTabs = DEFAULT_CHECK_TABS.map(t => ({ ...t }));
  /* v1.7.8 — 예시 과목 탭은 예시 학급에서만. 실제 학급은 빈 상태로 시작한다 */
  y.evalSubjects = EVAL_SUBJECTS.slice();
  y.students = SAMPLE.map(s => normalizeStudent(Object.assign({ id: uid('st'), memo: [], lifeMemos: [], createdAt: new Date().toISOString() }, s)));

  const st = y.students;
  const byNum = n => st[n - 1];

  // 오늘 출결: 결석 1 · 체험학습 1 · 지각 1
  const d = ensureDay(today);
  d.attendance = {};
  d.attendance[byNum(3).id] = { status: 'absent', reason: '독감' };
  d.attendance[byNum(8).id] = { status: 'field', reason: '가족여행' };
  d.attendance[byNum(12).id] = { status: 'late', reason: '버스 지연' };
  d.docs = {};

  // 오늘 시간표 — 목요일 기본 시간표에 진도·쪽수
  const tt = S.settings.timetable[year];
  const wd = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][new Date(today + 'T00:00:00').getDay()];
  const base = (tt[wd] || []).map(p => ({ ...p }));
  const fill = (i, page, progress) => { if (base[i]) { base[i].page = page; base[i].progress = progress; } };
  fill(0, 'p.184~187', '5단원 글쓴이의 주장 · 근거 찾기');
  fill(1, 'p.112~115', '분수의 곱셈 · 계산 원리');
  fill(2, 'p.96~99', '2단원 인권 존중과 정의로운 사회');
  fill(3, 'p.58~60', '줄넘기 · 모둠 기록 측정');
  fill(4, 'p.132~134', '10단원 I like apples · 말하기');
  if (base[5]) base[5].progress = '운동장 송년회 게임 · 반 대항 줄다리기';
  d.periods = base;
  d.custom = false;
  d.memo = { strokes: [], text: '' };

  // 그 날 메모(월간·주간 오른쪽 칸) — 오늘·이번 주
  d.memo2 = { text: '4교시 체육 — 미세먼지 나쁨이라 강당에서 줄넘기로 바꿈.\n12/4 받아쓰기 4단원 채점 마무리하기.', strokes: [] };
  const mon = addDaysISO(today, -3);   // 11/30 월
  const memoDays = {
    [mon]: '12월 학급 운영 계획 제출 (15시까지)',
    [addDaysISO(mon, 1)]: '교무 회의 15:30 · 학부모 상담 주간 시작',
    [addDaysISO(mon, 2)]: '수학 5단원 단원평가 실시',
    [addDaysISO(mon, 4)]: '받아쓰기 4단원 · 동학년 협의회 15:20',
  };
  Object.keys(memoDays).forEach(k => {
    if (k === today) return;
    ensureDay(k).memo2 = { text: memoDays[k], strokes: [] };
  });
  // 12/2 — 손글씨로도 적어 둔 날 (주간 왼쪽 '이번 주 메모'에 손글씨 미리보기)
  const memo12_2 = addDaysISO(mon, 2);
  const d2 = ensureDay(memo12_2);
  d2.memo2 = {
    text: memoDays[memo12_2] || '',
    strokes: [
      { tool: 'pen', color: '#2B4C8C', w: 0.0052, points: Array.from({ length: 30 }, (_, i) => { const t = i / 29; return [0.06 + 0.46 * t, 0.30 + Math.sin(t * Math.PI * 7 + 0.4) * 0.024, 0.5]; }) },
      { tool: 'pen', color: '#2B4C8C', w: 0.0052, points: Array.from({ length: 26 }, (_, i) => { const t = i / 25; return [0.06 + 0.34 * t, 0.60 + Math.sin(t * Math.PI * 9 + 1.2) * 0.02, 0.5]; }) },
      { tool: 'pen', color: '#B0463F', w: 0.0052, points: Array.from({ length: 14 }, (_, i) => { const t = i / 13; return [0.56 + 0.22 * t, 0.30 + Math.sin(t * Math.PI * 5 + 0.2) * 0.02, 0.5]; }) },
    ],
  };

  // 할 일 — '언제'는 날짜(YYYY-MM-DD)로 적는다: 그 날짜까지는 체크해도 목록에 남는다
  d.todos = [
    { id: uid('td'), text: '12월 급식 신청서 취합', due: today, done: true },
    { id: uid('td'), text: '받아쓰기 4단원 채점', due: addDaysISO(today, 1), done: false },
  ];
  d.noticeItems = [
    { id: uid('nt'), text: '내일 받아쓰기 4단원 — 국어 1교시' },
    { id: uid('nt'), text: '체육복 준비 (4교시 체육)' },
    { id: uid('nt'), text: '수학 익힘책 42~43쪽 풀어 오기' },
  ];
  d.notice = d.noticeItems.map(x => x.text).join('\n');

  // 생활 메모 — 오늘
  const s18 = byNum(18), s4 = byNum(4);
  s18.lifeMemos = [{ id: uid('sm'), at: today + 'T09:12:00', text: '이서아 발표 — 우유 알레르기 때문에 간식은 집에서' }];
  s4.lifeMemos = [{ id: uid('sm'), at: today + 'T10:05:00', text: '김서윤 준비물 잘 챙겨 옴' }];
  d.lifeNotes = [
    { id: uid('ln'), at: today + 'T09:12:00', text: '이서아 발표 — 우유 알레르기 때문에 간식은 집에서', studentId: s18.id },
    { id: uid('ln'), at: today + 'T10:05:00', text: '김서윤 준비물 잘 챙겨 옴', studentId: s4.id },
  ];

  // 이번 달 일정 — 학급일지에 직접 적은 것 (구글 캘린더 예시와 함께 보인다)
  const m = today.slice(0, 7);
  const ev = (day, title, kind, time, desc) => addEvent({ date: `${m}-${String(day).padStart(2, '0')}`, title, kind, time: time || '', desc: desc || '' });
  ev(3, '12월 급식 신청서 마감', 'due', '');
  ev(4, '현장학습 동의서 배부', 'work', '');
  ev(12, '독서록 검사 마감', 'due', '');
  ev(18, '학급 송년 준비물 점검', 'school', '');
  ev(23, '2학기 생활기록부 정리 시작', 'work', '');
  ev(24, '겨울방학식', 'school', '');

  // 상담 한 건
  y.counsel.push({
    id: uid('cs'), studentId: s18.id,
    date: addDaysISO(today, -3) + 'T15:00',
    type: 'parent',
    summary: '우유 알레르기 관련 급식 대체 안내. 가정에서도 간식 확인 부탁드림.',
    followups: [{ id: uid('fu'), text: '급식실에 알레르기 학생 명단 전달', done: false }],
    strokes: [], createdAt: new Date().toISOString(),
  });

  // 체크리스트 — 탭별
  const cell = (obj) => {
    const out = {};
    Object.entries(obj).forEach(([n, v]) => { const s = st[n - 1]; if (s) out[s.id] = v; });
    return out;
  };
  y.checklists.push({
    id: uid('ck'), tabId: 'tab-docs', title: '12월 급식 신청서', due: addDaysISO(today, 3), mode: 'cycle',
    cells: cell({ 1: 'done', 2: 'done', 3: 'na', 4: 'done', 5: 'done', 6: 'done', 7: 'done', 8: 'na', 9: 'done', 10: 'done' }),
    createdAt: new Date().toISOString(),
  });
  y.checklists.push({
    id: uid('ck'), tabId: 'tab-docs', title: '현장학습 동의서', due: addDaysISO(today, 7), mode: 'cycle',
    cells: cell({ 1: 'done', 2: 'done', 4: 'done', 6: 'done', 7: 'done', 11: 'done' }),
    createdAt: new Date().toISOString(),
  });
  y.checklists.push({
    id: uid('ck'), tabId: 'tab-diary', title: '겨울방학 독서 일기', due: addDaysISO(today, 10), mode: 'cycle',
    cells: cell({ 1: 'done', 3: 'done', 5: 'done', 9: 'na', 10: 'done', 13: 'done' }),
    createdAt: new Date().toISOString(),
  });
  y.checklists.push({
    id: uid('ck'), tabId: 'tab-eval', title: '받아쓰기 4단원', due: '', mode: 'score',
    cells: cell({ 1: '95', 2: '100', 3: '80', 4: '90', 5: '85' }),
    createdAt: new Date().toISOString(),
  });

  // 평가 — 2학기 5건
  y.evals = EVALS.map(e => {
    const studentsCells = {};
    const levels = e.levels.split(/\s+/);
    st.forEach((s, i) => {
      const v = {};
      if (levels[i]) v.level = levels[i];
      if (e.scores && e.scores[i] > 0) v.score = String(e.scores[i]);
      if (Object.keys(v).length) studentsCells[s.id] = v;
    });
    return {
      id: uid('ev'), term: e.term, type: e.type, subject: e.subject, date: e.date,
      title: e.title, unit: e.unit, total: e.total, students: studentsCells,
      createdAt: new Date().toISOString(),
    };
  });

  // 하교 — 4분기 배정
  y.leave = {};
  Object.entries(LEAVE_DEFAULT).forEach(([q, map]) => {
    const out = {};
    Object.entries(map).forEach(([n, dest]) => { const s = st[Number(n) - 1]; if (s) out[s.id] = dest; });
    y.leave[q] = out;
  });
  // 방과후교실 과목 — 4분기 (학생마다 여러 과목)
  y.leaveSubjects = {};
  Object.entries(LEAVE_SUBJECT_DEFAULT).forEach(([q, map]) => {
    const out = {};
    Object.entries(map).forEach(([n, subs]) => { const s = st[Number(n) - 1]; if (s) out[s.id] = [].concat(subs); });
    y.leaveSubjects[q] = out;
  });
  y.afterPrograms = {};   // 과목별 교실·시간·강사는 기본 안내값에서 시작 (고치면 여기에 쌓임)

  // 정보 탭
  y.infos = [
    { id: uid('if'), group: '교실', label: '교실 와이파이', value: 'class32-2F', note: '2학기부터', secret: true, createdAt: new Date().toISOString() },
    { id: uid('if'), group: '교실', label: '프린터 PIN', value: '4821', note: '교무실 복합기', secret: true, createdAt: new Date().toISOString() },
    { id: uid('if'), group: '학교 계정', label: '나이스 교직원', value: 'teacher.kim', note: '급식·출결', secret: true, createdAt: new Date().toISOString() },
    { id: uid('if'), group: '학교 계정', label: 'e학습터 학급', value: '3-2-2026', note: '', secret: true, createdAt: new Date().toISOString() },
  ];

  // 할 일
  y.todos.push({ id: uid('td'), text: '주간학습안내 수정', due: addDaysISO(today, 1), done: false });
  y.todos.push({ id: uid('td'), text: '동학년 협의회 자료 준비', due: '2026-12-04', done: false });

  y.updatedAt = new Date().toISOString();
  touch({ silent: false });
  await flushNow();
  return true;
}

/** 샘플만 지우고 빈 반으로 (시간표·학급명·키·주소 모두 유지) */
export async function clearSample() {
  /* v1.8.0 — 설정 한 벌(S.settings)은 통째로 스냅샷을 되돌려 어떤 키·주소도 지워지지 않는다 (sample 만 끈다) */
  const keep = settingsSnapshot();
  const year = S.year;
  S.years[year] = emptyYear(year);
  S.years[year].checkTabs = DEFAULT_CHECK_TABS.map(t => ({ ...t }));
  settingsRestore(keep);
  S.settings.sample = false;
  S.year = year;
  S.settings.year = year;
  touch({ silent: false });
  await flushNow();
}
