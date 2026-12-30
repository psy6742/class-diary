/* ══════════════════════════════════════════════════════════════
   notice.js — v1.7.1 📋 학부모 안내 문구 5종 + 한국어 조사(받침) 도우미
   · 1 학교장허가 교외체험학습 (주말·공휴일·방학 제외 실제 수업일로 셈)
   · 2 경조사(결혼) · 3 경조사(사망·상) · 4 법정감염병 · 5 학교안전공제회 (v1.7.6 — 4·5번 순서 맞바꿈)
   · 받침이 있으면 이름 뒤에 '이'를 붙인다: 하윤 → 하윤이는·하윤이가·하윤이를·하윤이의
     받침이 없으면 그대로: 민서 → 민서는·민서가·민서를·민서의
   · 명단에서 고른 이름은 성(첫 글자)을 떼고 넣는다: 강하윤 → 하윤
   ══════════════════════════════════════════════════════════════ */
import { S, isSchoolDay } from './store.js';
import { addDaysISO, wdName, uid } from './util.js';

/* v1.7.7 — 5종 모두 첫인사 통일: `안녕하세요, 학부모님. ○학년 ○반 담임입니다.` (○학년 ○반 ← 설정 className)
   · 1번 체험학습은 서연 님 원문 그대로(`금회 포함 누적 사용 기간 : ○일`, 결과 보고서 안내)
   · 5번 학교안전공제회는 첫 두 줄을 한 줄 인사로 교체 */
const GREET = '안녕하세요, 학부모님. ○학년 ○반 담임입니다.';
const GREET_ATT = `${GREET} 출결과 관련하여 안내드립니다.`;

export const NOTICE_TPL = {
  field: `${GREET_ATT}

<학교장허가 교외체험학습>
기간 : ○/○(○) ~ ○/○(○) (주말 및 공휴일 제외 ○일간)
목적지 : 

* 금회 포함 누적 사용 기간 : ○일
* 체험학습 종료 후 일주일 이내에 결과 보고서를 반드시 제출해 주셔야 합니다. 제출하지 않으신 경우 미인정결석으로 변경 처리됩니다.`,

  wedding: `${GREET_ATT}

<경조사 출석인정결석 안내>
기간 : ○/○(○) (1일간)
사유 : 

────────────
▶ 제출 서류 (등교 시 실물 제출)
  1. 학교 결석계
  2. 청첩장 등

▶ 출석인정 일수 안내
  • 형제, 자매, 부, 모 결혼 : 1일
  ※ 토/일요일, 재량휴업일, 공휴일은 일수 제외 (연속된 결석일만 인정)
────────────

가족의 경사를 축하합니다.`,

  funeral: `${GREET_ATT}

<경조사 출석인정결석 안내>
기간 : ○/○(○) ~ ○/○(○) (○일간)
사유 : 

────────────
▶ 제출 서류 (등교 시 실물 제출)
  1. 학교 결석계
  2. 사망진단서(원본 또는 사본) 등

▶ 출석인정 일수 안내
  • 부모, 조부모, 외조부모 : 5일
  • 증조부모, 외증조부모 / 형제·자매(배우자) : 3일
  ※ 토/일요일, 재량휴업일, 공휴일은 일수 제외 (연속된 결석일만 인정)
────────────

삼가 고인의 명복을 빕니다.`,

  safety: `${GREET} 학교안전공제회 보상 청구 및 서류 제출과 관련하여 안내드립니다.

[자료 업로드 방법]
1. 학교안전공제회 홈페이지(https://www.schoolsafe.or.kr/school/login.do) 접속 → '학부모 로그인' 후 해당 내용 입력
2. 병원 진료 후 관련 서류(주민등록등본, 진단서, 통장사본, 진료비 영수증 등) 파일 업로드

[유의 사항 안내]
• 공제 결정 통보는 학교로 공문으로 발송되며, 심사까지 대략 2~6개월 정도 소요됩니다.
• 제출하신 서류가 미비할 경우 공제회에서 추가 제출 안내가 갈 수 있습니다.
• 공제 심사 기준에 따라 청구하신 금액의 100%가 지급되지 않을 수 있습니다.

OO의 빠른 쾌유를 바라며, 진행 중 궁금하신 점이 있으시면 언제든 편하게 연락 주세요. 감사합니다.`,

  legal: `${GREET_ATT}

<법정감염병 출석인정결석 안내>
기간 : ○/○(○) ~ (완치 혹은 등교 가능 진단이 있을 때까지)
병명 : 

────────────
▶ 제출 서류 (등교 시 실물 제출)
  1. 학교 결석계
  2. 증빙서류 : 진단서, 진료확인서, 처방전 중 택 1
     ※ 병명과 격리(진료) 기간이 반드시 기재되어야 함.
     ※ 의심 증상일부터 완치일까지 출석인정 가능.
────────────

○○의 빠른 쾌유를 바랍니다.`,
};

/* 안내 문구 탭에 보이는 순서 — v1.7.6: 4번째가 법정감염병 · 5번째가 학교안전공제회 */
export const NOTICE_ORDER = ['field', 'wedding', 'funeral', 'legal', 'safety'];

export const NOTICE_META = {
  field: { key: 'field', no: '1', kind: '체험학습', title: '<학교장허가 교외체험학습>', short: '체험학습', label: '체험학습', badge: '체험학습', sub: '기간·목적지·누적 사용 기간', cls: '' },
  wedding: { key: 'wedding', no: '2', kind: '경조사-결혼', title: '<경조사 출석인정결석 안내>', short: '경조사 결혼', label: '경조사(결혼)', badge: '결혼', sub: '1일간 · 청첩장 등', cls: 'c' },
  funeral: { key: 'funeral', no: '3', kind: '경조사-상', title: '<경조사 출석인정결석 안내>', short: '경조사 사망·상', label: '경조사(사망·상)', badge: '사망·상', sub: '5일 / 3일 · 사망진단서 등', cls: 'a' },
  safety: { key: 'safety', no: '5', kind: 'safety', title: '학교안전공제회 보상 청구 안내', short: '학교안전공제회', label: '학교안전공제회', badge: '학교안전공제회', sub: '보상 청구 · 서류 제출', cls: 'p' },
  legal: { key: 'legal', no: '4', kind: '법정감염병', title: '<법정감염병 출석인정결석 안내>', short: '법정감염병', label: '법정감염병', badge: '법정감염병', sub: '완치 혹은 등교 가능 진단 · 격리기간 증빙서류', cls: 'l' },
};

/** 출결 사유 종류 → 안내 문구 key */
export function keyOfKind(kind) {
  const k = String(kind || '');
  if (k === '체험학습' || k === 'field') return 'field';
  if (k === '경조사-결혼' || k === '결혼' || k === 'wedding') return 'wedding';
  if (k === '경조사-상' || k === '사망' || k === '상' || k === 'funeral') return 'funeral';
  if (k === '법정감염병' || k === '감염병' || k === 'legal') return 'legal';
  if (k === 'safety' || k === '학교안전공제회') return 'safety';
  return '';
}

/** 안내 문구 팝업 부제 — 경조사는 '경조사(결혼)' / '경조사(사망·상)' 로 보여 준다 */
export const NOTICE_SUB = {
  field: '체험학습(출석인정)',
  wedding: '경조사(결혼)',
  funeral: '경조사(사망·상)',
  safety: '학교안전공제회 보상 청구',
  legal: '법정감염병(출석인정)',
};

/** ○학년 ○반 → 설정의 className (예: 3학년 2반). 비면 ○학년 ○반 그대로 */
export function withClass(text) {
  const cls = String((S.settings && S.settings.className) || '').trim() || '○학년 ○반';
  return String(text == null ? '' : text).replace(/○학년 ○반/g, cls);
}

/* ───────── 사용자가 고친 문구·추가한 문구 (설정에 저장) ───────── */
function storeShape() {
  const s = (S.settings && S.settings.notices) || null;
  const o = (s && typeof s === 'object') ? s : {};
  return {
    edits: (o.edits && typeof o.edits === 'object') ? o.edits : {},
    hidden: Array.isArray(o.hidden) ? o.hidden : [],
    custom: Array.isArray(o.custom) ? o.custom : [],
  };
}
function ensureStore() {
  if (!S.settings.notices || typeof S.settings.notices !== 'object') S.settings.notices = {};
  const n = S.settings.notices;
  if (!n.edits || typeof n.edits !== 'object') n.edits = {};
  if (!Array.isArray(n.hidden)) n.hidden = [];
  if (!Array.isArray(n.custom)) n.custom = [];
  return n;
}

/** 원문(사용자가 고친 것이 있으면 그것) */
export function templateBody(key) {
  const st = storeShape();
  if (st.edits[key] && typeof st.edits[key].body === 'string' && st.edits[key].body) return withClass(st.edits[key].body);
  if (String(key).startsWith('custom:')) {
    const c = st.custom.find(x => 'custom:' + x.id === key);
    return c ? String(c.body || '') : '';
  }
  return withClass(NOTICE_TPL[key] || '');
}
export function templateTitle(key) {
  const m = NOTICE_META[key];
  const st = storeShape();
  if (st.edits[key] && st.edits[key].title) return String(st.edits[key].title);
  if (String(key).startsWith('custom:')) {
    const c = st.custom.find(x => 'custom:' + x.id === key);
    return c ? String(c.title || '문구') : '';
  }
  return m ? m.title : '';
}

/** 안내 문구 탭 목록 — 5종 + 사용자가 추가한 문구 */
export function allNoticeTemplates() {
  const st = storeShape();
  const out = [];
  NOTICE_ORDER.forEach(key => {
    if (st.hidden.includes(key)) return;
    const m = NOTICE_META[key];
    out.push({ key, no: m.no, title: templateTitle(key), badge: m.badge, sub: m.sub, label: m.label, cls: m.cls, custom: false, body: templateBody(key) });
  });
  st.custom.forEach((c, i) => {
    const key = 'custom:' + c.id;
    out.push({ key, no: String(out.length + 1), title: String(c.title || '문구'), badge: '직접 추가', sub: '직접 적은 안내 문구', label: String(c.title || '문구'), cls: 'x', custom: true, body: templateBody(key), idx: i });
  });
  return out;
}

export function saveNoticeTemplate(key, { title, body }) {
  const n = ensureStore();
  if (String(key).startsWith('custom:')) {
    const c = n.custom.find(x => 'custom:' + x.id === key);
    if (c) { if (title != null) c.title = String(title); if (body != null) c.body = String(body); }
    return c || null;
  }
  n.edits[key] = { title: title != null ? String(title) : templateTitle(key), body: body != null ? String(body) : templateBody(key) };
  return n.edits[key];
}
export function addNoticeTemplate({ title, body }) {
  const n = ensureStore();
  const c = { id: uid('nt'), title: String(title || '새 안내 문구'), body: String(body || '') };
  n.custom.push(c);
  return c;
}
export function removeNoticeTemplate(key) {
  const n = ensureStore();
  if (String(key).startsWith('custom:')) {
    n.custom = n.custom.filter(x => 'custom:' + x.id !== key);
    return;
  }
  if (!n.hidden.includes(key)) n.hidden.push(key);
}
export function resetNoticeTemplate(key) {
  const n = ensureStore();
  if (n.edits[key]) delete n.edits[key];
}

/* ───────── 한국어 조사(받침) ───────── */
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

/** 명단의 이름에서 성(첫 글자)을 뗀다 — 강하윤 → 하윤, 장민서 → 민서 */
export function stripSurname(full) {
  const s = String(full || '').trim();
  return s.length >= 2 ? s.slice(1) : s;
}

/** 안내 문구의 OO의 / ○○의 / (옛 문구) OO(이)의 → 이름+의 (받침이 있으면 이름+'이의'). 이름이 비면 그대로 */
export function withName(tpl, name) {
  const n = String(name || '').trim();
  if (!n) return tpl;
  const ui = n + josa(n, 'ui');
  return String(tpl).replace(/OO\(이\)의/g, () => ui).replace(/○○의/g, () => ui).replace(/OO의/g, () => ui);
}

/** 'YYYY-MM-DD' → 'M/D' */
export function mdSlash(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  return m ? `${Number(m[2])}/${Number(m[3])}` : String(iso || '');
}

/** 'YYYY-MM-DD' → 'M/D(요)' — 12/29(화) */
export function mdWd(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ''))) return '';
  return `${mdSlash(iso)}(${wdName(iso)})`;
}

const isISO = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));

/** 체험학습 기간 — 시작·끝 날짜 사이 일수(끝 포함, 달력 날짜) */
export function spanDays(fromISO, toISOStr) {
  const a = isISO(fromISO) ? new Date(fromISO + 'T00:00:00') : null;
  const b = isISO(toISOStr) ? new Date(toISOStr + 'T00:00:00') : null;
  if (!a || !b) return 0;
  const n = Math.round((b - a) / 86400000) + 1;
  return n > 0 ? n : 0;
}

/** 실제 수업일 수 — 주말·공휴일·방학·재량휴업일(공휴일로 등록한 날)은 빼고 센다 */
export function schoolDaysBetween(fromISO, toISOStr) {
  if (!isISO(fromISO) || !isISO(toISOStr) || toISOStr < fromISO) return 0;
  let n = 0;
  for (let d = fromISO; d <= toISOStr; d = addDaysISO(d, 1)) if (isSchoolDay(d)) n++;
  return n;
}

/** 학년도(3/1~) 이 학생의 지난 체험학습(출석인정) 수업일 수 — 이번 기간(from~to)은 빼고 */
export function prevFieldDays(studentId, from, to) {
  if (!studentId) return 0;
  const y = S.years && S.years[S.year];
  if (!y || !y.days) return 0;
  const start = `${S.year}-03-01`;
  const lastFeb = new Date(S.year + 1, 2, 0).getDate();
  const end = `${S.year + 1}-02-${lastFeb}`;
  let n = 0;
  Object.keys(y.days).forEach(d => {
    if (d < start || d > end) return;
    if (from && to && d >= from && d <= to) return;
    if (!isSchoolDay(d)) return;
    const rec = (y.days[d].attendance || {})[studentId];
    if (!rec || rec.status !== 'field') return;
    const kind = rec.kind || '';
    const isField = kind === '체험학습' || (!kind && /체험학습/.test(rec.reason || ''));
    if (isField) n++;
  });
  return n;
}

/** 누적 사용 기간(일) = 지난 체험학습 수업일 + 이번 체험학습 수업일 */
export function fieldTotalDays(studentId, from, to) {
  return prevFieldDays(studentId, from, to) + schoolDaysBetween(from, to);
}

/** 한 줄의 '라벨 : 값' 을 바꾼다 — 값이 비면 라벨만 남긴다 */
function replaceLine(tpl, label, val) {
  const re = new RegExp('^' + label + ' :[^\\n]*$', 'm');
  const v = String(val == null ? '' : val).replace(/\s+$/, '');
  return String(tpl).replace(re, () => (v ? `${label} : ${v}` : `${label} :`));
}

/** 체험학습 문구 — 기간(요일 포함)·목적지·누적 사용 기간을 채운다 (빈 값은 ○ 자리 그대로)
 *  v1.7.2 — 기간 : ○/○(○) ~ ○/○(○) (주말 및 공휴일 제외 ○일간) — 요일과 ~ 양옆 띄어쓰기 통일 */
export function fieldNotice(v = {}) {
  const tpl = v.tpl || templateBody('field');
  const okD = isISO(v.from) && isISO(v.to) && v.to >= v.from;
  const period = okD ? `${mdWd(v.from)} ~ ${mdWd(v.to)}` : (v.period || '○/○(○) ~ ○/○(○)');
  const days = v.days || (okD ? `${schoolDaysBetween(v.from, v.to)}일간` : '○일간');
  const dest = v.dest || '';
  const accum = v.accum || '○일';
  return withClass(replaceLine(tpl, '기간', `${period} (주말 및 공휴일 제외 ${days})`)
    .replace('목적지 : ', () => `목적지 : ${dest}`)
    .replace(/누적 사용 기간\s*:\s*[O○]일/, () => `누적 사용 기간 : ${accum}`));
}

/** 경조사(결혼) — 날짜·사유를 채운다. 사유는 입력값만(예시 문구 없음) */
export function weddingNotice(v = {}) {
  const tpl = v.tpl || templateBody('wedding');
  const dateTxt = isISO(v.date) ? mdWd(v.date) : '○/○(○)';
  return withClass(replaceLine(tpl.replace('기간 : ○/○(○) (1일간)', `기간 : ${dateTxt} (1일간)`), '사유', v.reason || ''));
}

/** 경조사(사망·상) — 시작·끝 날짜와 사유. 일간은 실제 수업일 수 */
export function funeralNotice(v = {}) {
  const tpl = v.tpl || templateBody('funeral');
  const ok = isISO(v.from) && isISO(v.to) && v.to >= v.from;
  const fromTxt = ok ? mdWd(v.from) : '○/○(○)';
  const toTxt = ok ? mdWd(v.to) : '○/○(○)';
  const days = ok ? `${schoolDaysBetween(v.from, v.to)}일간` : '○일간';
  return withClass(replaceLine(tpl.replace('기간 : ○/○(○) ~ ○/○(○) (○일간)', `기간 : ${fromTxt} ~ ${toTxt} (${days})`), '사유', v.reason || ''));
}

/** 법정감염병 — 시작일·병명·이름(성 뗀 이름+의/이의). 비면 OO의 그대로
 *  v1.7.2 — 기간 : ○/○(○) ~ (완치 혹은 등교 가능 진단이 있을 때까지) */
export function legalNotice(v = {}) {
  const tpl = v.tpl || templateBody('legal');
  const dateTxt = isISO(v.from) ? mdWd(v.from) : '○/○(○)';
  const periodTxt = `${dateTxt} ~ (완치 혹은 등교 가능 진단이 있을 때까지)`;
  let t = replaceLine(tpl, '기간', periodTxt);
  t = replaceLine(t, '병명', v.illness || '');
  const g = String(v.name || '').trim();
  t = t.replace(/○○의|OO의/g, g ? g + josa(g, 'ui') : 'OO의');
  return withClass(t);
}

/** v1.7.8 — 저장된 상세값에 붙어 있던 중복 대괄호 접두사([체험학습] · [경조사] · [법정감염병] · [출석인정])를 떼어 낸다 */
const DETAIL_TAG_RE = /^\s*\[(체험학습|경조사|경조사\s*\([^)]*\)|법정감염병|출석인정)\]\s*/;
export function stripDetailTag(text) {
  let d = String(text == null ? '' : text).trim();
  for (let i = 0; i < 3 && DETAIL_TAG_RE.test(d); i++) d = d.replace(DETAIL_TAG_RE, '').trim();
  return d;
}

/** 출석인정 종류 + 입력한 상세값 → 사유 칸에 보여 줄 한 줄 (v1.7.8)
 *  종류는 앞의 알약([ 🏞 체험학습 ] · [ 🕯 경조사(상) ])이 이미 말하므로 **세부 내용만** 보여 준다
 *  예: 제주도 · 외조모상 · 독감 */
export function fieldDetailText(kind, detail) {
  return stripDetailTag(detail);
}

/** 출결 기록 한 건(rec) → 사유 칸에 보여 줄 세부 내용. 상세값이 없으면 종류와 겹치지 않는 사유만 보여 준다 */
export function fieldDetailLine(kind, rec = {}) {
  const d = fieldDetailText(kind, rec && rec.detail);
  if (d) return d;
  const r = String((rec && rec.reason) || '').trim();
  if (!r) return '';
  const k = keyOfKind(kind);
  const generic = k === 'field' ? '체험학습' : k === 'wedding' ? '경조사(결혼)' : k === 'funeral' ? '경조사(상)' : k === 'legal' ? '법정감염병' : '';
  return generic && r === generic ? '' : r;
}

/** 안내 문구 복사 팝업(체크 · 출결 서류 미제출)의 복사 문구 — 학생 이름 0건 (v1.7.7)
 *  날짜 있음: 안녕하세요, 학부모님. ○학년 ○반 담임입니다. [ 항목 ] ○월 ○일 ○요일까지 제출 바랍니다. 감사합니다.
 *  날짜 비움: ... [ 항목 ] 제출 바랍니다. 감사합니다. */
export function sendDueText(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ''))) return '';
  const d = new Date(iso + 'T00:00:00');
  return `${d.getMonth() + 1}월 ${d.getDate()}일 ${wdName(iso)}요일까지`;
}
export function sendNoticeText(v = {}) {
  const names = (Array.isArray(v.names) ? v.names : []).map(x => String(x || '').trim()).filter(Boolean);
  const cls = String((S.settings && S.settings.className) || '').trim() || '○학년 ○반';
  const head = `안녕하세요, 학부모님. ${cls} 담임입니다.`;
  /* v1.7.8 — 여러 건이면 건마다 [ ] 로 감싸고 쉼표(, )로 구분: [항목1], [항목2] · 1건이면 [항목1] */
  const item = names.map(n => `[${n}]`).join(', ');
  const due = sendDueText(v.date);
  return `${head} ${item} ${due ? due + ' ' : ''}제출 바랍니다. 감사합니다.`;
}

/** key → 안내 문구 (v: {name, date, from, to, dest, accum, reason, illness}) */
export function noticeBody(key, v = {}) {
  switch (key) {
    case 'field': return fieldNotice(v);
    case 'wedding': return weddingNotice(v);
    case 'funeral': return funeralNotice(v);
    case 'legal': return legalNotice(v);
    case 'safety': return withClass(withName(templateBody('safety'), v.name || ''));
    default: {
      if (String(key).startsWith('custom:')) return templateBody(key);
      return '';
    }
  }
}

/** 출결 사유 종류(체험학습 / 경조사-결혼 / 경조사-상 / 법정감염병 / safety)에 맞는 안내 문구 — plain + key */
export function noticeForKind(kind, name, fieldVals = {}) {
  const key = keyOfKind(kind);
  if (!key) return null;
  const given = stripSurname(name || '');
  return { key, text: noticeBody(key, Object.assign({}, fieldVals, { name: given })), label: `${NOTICE_SUB[key]} 안내 문구` };
}

/** 조사가 바뀌는 예시 두 이름 — 받침 있는 이름 / 없는 이름 하나씩 (명단에서 찾고 없으면 기본값) */
export function josaExamples(names = []) {
  const list = names.map(n => String(n || '').trim()).filter(Boolean);
  const withB = list.find(n => hasBatchim(n));
  const noB = list.find(n => !hasBatchim(n));
  return { withB: withB || '하준', noB: noB || '민서' };
}
