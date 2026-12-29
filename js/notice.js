/* ══════════════════════════════════════════════════════════════
   notice.js — v1.7.0 📋 학부모 안내 문구 4종 + 한국어 조사(받침) 도우미
   · 서연 님이 보내 준 원문 그대로 — 글자 하나 바꾸지 않는다.
   · 받침이 있으면 이름 뒤에 '이'를 붙인다: 하준 → 하준이는·하준이가·하준이를·하준이의
     받침이 없으면 그대로: 민서 → 민서는·민서가·민서를·민서의
   ══════════════════════════════════════════════════════════════ */

export const NOTICE_TPL = {
  field: `<학교장허가 교외체험학습>
기간 : O/O~O/O(O일간)
목적지 : 

* 금회까지 누적 사용 기간 : O일
* 체험학습 종료 후 일주일 이내에 결과 보고서를 반드시 제출해 주셔야 합니다. 제출하지 않으신 경우 미인정결석으로 변경 처리됩니다.`,

  wedding: `<경조사 출석인정결석 안내>
기간 : ○/○(○) (1일간)
사유 : (예: 형제·자매 결혼 등)

────────────
▶ 제출 서류 (등교 시 실물 제출)
  • 청첩장 등

▶ 출석인정 일수 안내
  • 형제, 자매, 부, 모 결혼 : 1일
  ※ 토/일요일, 재량휴업일, 공휴일은 일수 제외 (연속된 결석일만 인정)
  ※ 원격지일 경우 왕복 소요 일수 가산 가능

▶ 하이클래스 등록
  • 하이클래스 '출결알리기' 메뉴에 결석 일정 업로드
────────────

가족의 경사를 축하합니다.`,

  funeral: `<경조사 출석인정결석 안내>
기간 : ○/○(○) ~ ○/○(○) (○일간)
사유 : (예: 조부모상, 외조부모상, 부모상 등)

────────────
 제출 서류 (등교 시 실물 제출)
  • 사망진단서(원본 또는 사본) 등

▶ 출석인정 일수 안내
  • 부모, 조부모, 외조부모 : 5일
  • 증조부모, 외증조부모 / 형제·자매(배우자) : 3일
  ※ 토/일요일, 재량휴업일, 공휴일은 일수 제외 (연속된 결석일만 인정)
  ※ 원격지일 경우 왕복 소요 일수 가산 가능

▶ 하이클래스 등록
  • 하이클래스 '출결알리기' 메뉴에 결석 일정 업로드
────────────

삼가 고인의 명복을 빕니다.`,

  safety: `안녕하세요?
학교안전공제회 보상 청구 및 서류 제출과 관련하여 안내드립니다.

[자료 업로드 방법]
1. 학교안전공제회 홈페이지(https://www.schoolsafe.or.kr/school/login.do) 접속 → '학부모 로그인' 후 해당 내용 입력
2. 병원 진료 후 관련 서류(주민등록등본, 진단서, 통장사본, 진료비 영수증 등) 파일 업로드

[유의 사항 안내]
• 공제 결정 통보는 학교로 공문으로 발송되며, 심사까지 대략 2~6개월 정도 소요됩니다.
• 제출하신 서류가 미비할 경우 공제회에서 추가 제출 안내가 갈 수 있습니다.
• 공제 심사 기준에 따라 청구하신 금액의 100%가 지급되지 않을 수 있습니다.

OO(이)의 빠른 쾌유를 바라며, 진행 중 궁금하신 점이 있으시면 언제든 편하게 연락 주세요. 감사합니다.`,
};

export const NOTICE_META = {
  field: { key: 'field', no: '1', title: '<학교장허가 교외체험학습>', short: '체험학습', label: '학교장허가 교외체험학습', kind: '체험학습' },
  wedding: { key: 'wedding', no: '2', title: '<경조사 출석인정결석 안내>', short: '경조사 결혼', label: '경조사(결혼)', kind: '경조사-결혼' },
  funeral: { key: 'funeral', no: '3', title: '<경조사 출석인정결석 안내>', short: '경조사 사망·상', label: '경조사(사망·상)', kind: '경조사-상' },
  safety: { key: 'safety', no: '4', title: '학교안전공제회 보상 청구 안내', short: '학교안전공제회', label: '학교안전공제회', kind: 'safety' },
};

/** 받침이 있는 이름인가 — 하준 → true, 민서 → false */
export function hasBatchim(name) {
  const s = String(name || '').trim();
  if (!s) return false;
  const c = s.charCodeAt(s.length - 1);
  if (c >= 0xAC00 && c <= 0xD7A3) return (c - 0xAC00) % 28 !== 0;
  return false;
}

/** 이름 + 조사 — kind: 'eun'(는) | 'i'(가) | 'eul'(를) | 'ui'(의) */
export function josa(name, kind) {
  const pass = hasBatchim(name) ? '이' : '';
  if (kind === 'ui') return pass + '의';
  if (kind === 'eun') return pass + '는';
  if (kind === 'i') return pass + '가';
  if (kind === 'eul') return pass + '를';
  return '';
}

/** 이름의 네 가지 꼴 미리보기 — { eun, i, eul, ui } */
export function josaForms(name) {
  const n = String(name || '').trim();
  return {
    eun: n + josa(n, 'eun'),
    i: n + josa(n, 'i'),
    eul: n + josa(n, 'eul'),
    ui: n + josa(n, 'ui'),
  };
}

/** 학교안전공제회 문구의 OO(이)의 → 이름+의 (받침이 있으면 이름+'이의') */
export function withName(tpl, name) {
  const n = String(name || '').trim();
  if (!n) return tpl;
  return tpl.replace(/OO\(이\)의/g, () => n + josa(n, 'ui'));
}

/** 'YYYY-MM-DD' → 'M/D' */
export function mdSlash(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  return m ? `${Number(m[2])}/${Number(m[3])}` : String(iso || '');
}

/** 체험학습 기간 — 시작·끝 날짜 사이 일수(끝 포함) */
export function spanDays(fromISO, toISOStr) {
  const a = /^\d{4}-\d{2}-\d{2}$/.test(String(fromISO || '')) ? new Date(fromISO + 'T00:00:00') : null;
  const b = /^\d{4}-\d{2}-\d{2}$/.test(String(toISOStr || '')) ? new Date(toISOStr + 'T00:00:00') : null;
  if (!a || !b) return 0;
  const n = Math.round((b - a) / 86400000) + 1;
  return n > 0 ? n : 0;
}

/** 체험학습 문구 — 기간·목적지·누적 사용 기간을 채운다 (빈 값은 O 자리 그대로) */
export function fieldNotice(v = {}) {
  const period = v.period || 'O/O~O/O';
  const days = v.days || (v.from && v.to ? `${spanDays(v.from, v.to)}일간` : 'O일간');
  const dest = v.dest || '';
  const accum = v.accum || 'O일';
  return NOTICE_TPL.field
    .replace('기간 : O/O~O/O(O일간)', `기간 : ${period}(${days})`)
    .replace('목적지 : ', `목적지 : ${dest}`)
    .replace('누적 사용 기간 : O일', `누적 사용 기간 : ${accum}`);
}

/** 출결 사유 종류(체험학습 / 경조사-결혼 / 경조사-상)에 맞는 안내 문구 — plain + key */
export function noticeForKind(kind, name, fieldVals = {}) {
  if (kind === '체험학습' || kind === 'field') return { key: 'field', text: fieldNotice(fieldVals), label: '체험학습 안내 문구' };
  if (kind === '경조사-결혼' || kind === '결혼') return { key: 'wedding', text: NOTICE_TPL.wedding, label: '경조사(결혼) 안내 문구' };
  if (kind === '경조사-상' || kind === '사망' || kind === '상') return { key: 'funeral', text: NOTICE_TPL.funeral, label: '경조사(사망·상) 안내 문구' };
  if (kind === 'safety' || kind === '학교안전공제회') return { key: 'safety', text: withName(NOTICE_TPL.safety, name), label: '학교안전공제회 안내 문구' };
  return null;
}

/** 조사가 바뀌는 예시 두 이름 — 받침 있는 이름 / 없는 이름 하나씩 (명단에서 찾고 없으면 기본값) */
export function josaExamples(names = []) {
  const list = names.map(n => String(n || '').trim()).filter(Boolean);
  const withB = list.find(n => hasBatchim(n));
  const noB = list.find(n => !hasBatchim(n));
  return { withB: withB || '하준', noB: noB || '민서' };
}
