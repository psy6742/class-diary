/* ══════════════════════════════════════════════════════════════
   gcal-sample.js — 예시 학급에서 쓰는 구글 캘린더 예시 일정
   · 실제 연동(Apps Script 주소)이 없을 때, 예시 모드에서만 쓴다.
   · 학사일정 / 업무 두 캘린더만 읽는 실제 동작과 같은 모양으로 돌려준다.
   ══════════════════════════════════════════════════════════════ */

const EV = [
  // 11월 마지막 주
  { date: '2026-11-26', title: '2학기 학부모 상담 주간', cal: '학사일정' },
  { date: '2026-11-27', title: '12월 학급 운영 계획 제출', cal: '업무', start: '15:20' },
  { date: '2026-12-01', title: '학부모 상담 주간 (~12/5)', cal: '학사일정' },
  { date: '2026-12-02', title: '교무 회의', cal: '업무', start: '15:30' },
  { date: '2026-12-03', title: '겨울 학급 문고 정리', cal: '학사일정' },
  { date: '2026-12-04', title: '전교 어린이회의', cal: '학사일정' },
  { date: '2026-12-04', title: '동학년 협의회', cal: '업무', start: '15:20' },
  { date: '2026-12-07', title: '2학기 수행평가 마감', cal: '학사일정' },
  { date: '2026-12-09', title: '성탄 행사 준비 주간 시작', cal: '학사일정' },
  { date: '2026-12-09', title: '교내 연수 · 미세먼지 대응', cal: '업무', start: '16:00' },
  { date: '2026-12-11', title: '학급 송년 준비물 점검', cal: '업무' },
  { date: '2026-12-16', title: '겨울 안전교육 (학급)', cal: '학사일정' },
  { date: '2026-12-18', title: '학급 송년회', cal: '학사일정' },
  { date: '2026-12-22', title: '방학 안전교육 자료 제출', cal: '업무', start: '15:20' },
  { date: '2026-12-24', title: '겨울방학식', cal: '학사일정' },
  { date: '2026-12-30', title: '연말 정산 서류 제출', cal: '업무' },
  { date: '2027-01-01', title: '신정', cal: '학사일정' },
  { date: '2027-02-01', title: '2학기 개학식', cal: '학사일정' },
  { date: '2027-02-08', title: '학기말 평가 주간 (~2/12)', cal: '학사일정' },
  { date: '2027-02-10', title: '졸업식', cal: '학사일정' },
  { date: '2027-02-12', title: '종업식 · 학급 정리', cal: '학사일정' },
  { date: '2027-02-26', title: '학기말 정리 제출', cal: '업무' },
];

function shape(e, i) {
  return {
    id: 'gcs' + i, date: e.date, title: e.title, calendarName: e.cal,
    allDay: !e.start, start: e.start ? `${e.date}T${e.start}:00` : e.date,
    end: e.end ? `${e.date}T${e.end}:00` : '', description: '예시 일정',
  };
}

export function sampleDay(date) {
  const out = [];
  EV.forEach((e, i) => { if (e.date === date) out.push(shape(e, i)); });
  return out;
}
export function sampleMonth(ym) {
  const out = [];
  EV.forEach((e, i) => { if (e.date.slice(0, 7) === ym) out.push(shape(e, i)); });
  return out;
}
