/* ══════════════════════════════════════════════════════════════
   phone.js — v1.7.0 📱 폰 컴팩트 모드 (≤768px)
   · 아이패드·데스크탑과 같은 기록(store)을 그대로 읽고 쓴다 → 구글 드라이브 동기화도 저절로.
   · 아래 6탭(순서·짧은 이름 고정): 수업 · 할 일 · 출결 · 상담 · 안내 · 비번  (첫 화면 = 수업)
   · 출석인정(체험학습·경조사)을 고르면 학부모 안내 문구가 바로 뜬다 (복사 1탭).
   · 교시를 누르면 쪽수·한 줄 진도 + 아이패드 손글씨 + [ 전담 ] 토글 시트가 열린다.
   ══════════════════════════════════════════════════════════════ */
import {
  S, Y, students, studentById, dayOf, ensureDay, periodsFor, attendanceOf, attendanceStats,
  attStatus, attReason, attKind, attDetail, setAttDetail, setAttendance, docSubmitted, toggleDoc, touch,
  isSpecialist, setSpecialist, isPlaygroundPeriod, setPeriodField,
  isSchoolDay, infos, ATT, reorderInfos,
  birthdaysOn, birthdayMarksOn, quarterOf, wdKoOf, LEAVE_DAYS, LEAVE_DESTS, leaveCounts, leavePlacesOf, leaveCountDest,
  specialRoomOn, roomIcon, lunchRunOn, evalAlertsOn, evalWhenLabel, evalCriteriaOf, evalLevelsFor, evalKindOf,
  vacBadgeInfo,
  setDayRoom, roomChips, dayRoomOverride,
} from './store.js';
import { roomChangeToast } from './room-pop.js';
import { airIsBad, airBadShort, airBadLabel } from './air.js';
import {
  esc, todayISO, addDaysISO, wdName, pad2, nowHHMM, minutesOf, nowMinutes, uid, parseISO,
} from './util.js';
import {
  NOTICE_META, NOTICE_SUB, keyOfKind, withName, fieldNotice, weddingNotice, funeralNotice, legalNotice,
  fieldTotalDays, templateBody, allNoticeTemplates, stripSurname, fieldDetailLine,
} from './notice.js';
import { loadMonth, allergyHits, dishHits } from './meal.js';
import { copyText } from './ui.js';
import { attachInfoReorder, DRAG_ICON } from './info-reorder.js';
import { PenPad } from './pen.js';
import {
  cfg as gdriveCfg, isConfigured as gdriveConfigured, setCfg as gdriveSetCfg,
  saveNow as gdriveSaveNow, pullLatest as gdrivePullLatest, startAuto as gdriveStartAuto,
  statusText as gdriveStatusText,
} from './gdrive.js';

/* ───────── 6탭 — 정확한 순서·짧은 이름 ───────── */
export const PHONE_TABS = [
  { id: 'tt', label: '수업', ic: '📚' },
  { id: 'todo', label: '할 일', ic: '📝' },
  { id: 'att', label: '출결', ic: '✅' },
  { id: 'counsel', label: '상담', ic: '💬' },
  { id: 'notice', label: '안내', ic: '📋' },
  { id: 'pw', label: '비번', ic: '🔐' },
];

const STATUS_ORDER = ['present', 'absent', 'late', 'early', 'field'];
const STATUS_LABEL = { present: '출석', absent: '결석', late: '지각', early: '조퇴', field: '출석인정' };
const STATUS_CLS = { present: 'present', absent: 'abs', late: 'lat', early: 'lat', field: 'fld' };
const CTYPE = {
  phone: { ko: '전화', ic: '📞', cls: 'phone' },
  text: { ko: '문자', ic: '💬', cls: 'text' },
  obs: { ko: '관찰', ic: '👀', cls: 'obs' },
};
const CTYPE_LABEL = { phone: '전화', text: '문자', obs: '관찰', face: '면담' };
const EVAL_TIER = {
  today: { ic: '📝', label: '오늘 평가' },
  soon: { ic: '📢', label: '평가 예고' },
  check: { ic: '🗓️', label: '평가 시기 확인' },
};

const P = {
  tab: 'tt',
  date: todayISO(),
  pickSid: null,        // 안내 탭에서 고른 학생
  reveal: {},           // 비번 탭에서 잠깐 보여 준 항목
  sheet: null,
  ed: null,             // 교시 자세히 시트 초안
  todoText: '',
  counsel: { sid: null, type: 'phone', memo: '' },
  notice: null,         // 안내 문구 팝업 입력값 (체험학습·경조사·법정감염병)
  noticeName: '',       // 안내 탭 — 이름 직접 입력 / 명단에서 고른 이름(성 뗌)
  attStamp: 'absent',   // v1.7.2 — 출결 도장(기본 결석): 학생을 누르면 이 도장이 찍힌다
  lunchMenu: null,
  lunchDate: null,
  pad: null,
  _bound: false,
  _dateInit: false,     // v1.7.3 — 첫 화면 날짜를 수업일로 맞췄는지
  _ttKey: '',
};

/* ───────── 화면 크기: 폰 컴팩트 모드인가 (≤768px) ───────── */
export function isPhone() {
  try { return window.matchMedia('(max-width: 768px)').matches; } catch (e) { return window.innerWidth <= 768; }
}

export function applyPhoneMode(on) {
  document.body.classList.toggle('phone-mode', !!on);
  const shell = document.getElementById('phoneApp');
  if (shell) shell.hidden = !on;
}

/* ───────── 작은 도우미 ───────── */
const allStudents = () => students();
const nameOf = sid => (studentById(sid) || {}).name || '';
const hasStudents = () => allStudents().length > 0;

let toastTimer = null;
function toast(msg) {
  const root = document.getElementById('pToastRoot');
  if (!root) return;
  root.innerHTML = `<div class="toast">${esc(msg)}</div>`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { root.innerHTML = ''; }, 1900);
}

function subjCls(s) {
  const k = String(s || '').trim();
  const map = { '국어': 'kor', '수학': 'mat', '영어': 'eng', '과학': 'sci', '사회': 'sci', '체육': 'clb', '창체': 'clb', '동아리': 'clb', '음악': 'art', '미술': 'art' };
  if (map[k]) return map[k];
  for (const x of Object.keys(map)) if (k.includes(x)) return map[x];
  return 'etc';
}

/** 그 날 수업이 없는 날(주말·공휴일·방학) 라벨 — v1.7.6: 출결 머리 줄 삭제로 쓰이지 않는다 */
function dateLabel(date) {
  const d = parseISO(date);
  return `${d.getMonth() + 1}월 ${d.getDate()}일 <span class="wd">(${wdName(date)})</span>`;
}

/* v1.7.3 — 폰 수업·출결 날짜 이동은 실제 수업일만 지난다
   (주말 · 공휴일 · 방학 · 재량휴업일(공휴일로 등록) 제외 · isSchoolDay 기준)
   366칸을 넘게 막혀 있으면 제자리를 돌려준다 (무한 반복 방지) */
function stepSchoolDay(date, dir, cap = 366) {
  let d = date;
  for (let i = 0; i < cap; i++) {
    d = addDaysISO(d, dir);
    if (isSchoolDay(d)) return d;
  }
  return date;
}
/** 오늘처럼 '열 날' — 수업일이면 그대로, 아니면 앞으로 가장 가까운 수업일(없으면 뒤로) */
function nearestSchoolDay(date, cap = 366) {
  if (isSchoolDay(date)) return date;
  for (let i = 1; i <= cap; i++) { const n = addDaysISO(date, i); if (isSchoolDay(n)) return n; }
  for (let i = 1; i <= cap; i++) { const p = addDaysISO(date, -i); if (isSchoolDay(p)) return p; }
  return date;
}

/* ══════════════════ 수업 — 지금/다음 수업 띠 ══════════════════ */
function ttStatus(date, ps) {
  if (date !== todayISO()) return { kind: 'other', p: null, left: 0 };
  const cur = nowMinutes();
  const curP = ps.find(p => { const a = minutesOf(p.start), b = minutesOf(p.end); return a != null && b != null && cur >= a && cur < b; });
  if (curP) return { kind: 'now', p: curP, left: minutesOf(curP.end) - cur };
  const nxt = ps.find(p => { const a = minutesOf(p.start); return a != null && cur < a; });
  if (nxt) return { kind: 'next', p: nxt, left: minutesOf(nxt.start) - cur };
  return { kind: 'done', p: null, left: 0 };
}
function leftText(min) {
  if (min >= 60) { const h = Math.floor(min / 60), m = min % 60; return m ? `${h}시간 ${m}분 남음` : `${h}시간 남음`; }
  return `${Math.max(1, min)}분 남음`;
}
function ttKeyNow() {
  const ps = periodsFor(P.date);
  const st = ttStatus(P.date, ps);
  return `${st.kind}:${st.p ? st.p.no : ''}:${st.kind === 'next' ? Math.floor(st.left / 1) : ''}`;
}

function periodRowHTML(p, idx, st) {
  const isNext = st.kind === 'next' && st.p && st.p.no === p.no;
  const isNow = st.kind === 'now' && st.p && st.p.no === p.no;
  const spec = isSpecialist(P.date, idx);
  const room = specialRoomOn(P.date, p.no);              // v1.8.1 — 특별실(운동장 포함) · v1.8.7 그날만 바꾼 값 포함
  const roomOv = dayRoomOverride(P.date, p.no);          // v1.8.7 — 그날만 바꾼 특별실(undefined = 반복 그대로)
  const page = String(p.page || '').trim();
  const prog = String(p.progress || '').trim();
  const empty = !page && !prog;
  const note = prog || (page ? '진도 미입력 · 눌러서 적기' : '쪽수·진도 없음 · 눌러서 적기');
  const flag = isNow ? '<span class="pflag now">지금</span>' : (isNext ? '<span class="pflag next">다음</span>' : '');
  /* v1.8.3 — 폰 수업 교시 줄: 윗줄 과목 → 전담/특별실 알약 → 쪽수(오른쪽 정렬), 아랫줄 한 줄 진도 단독
     · 오른쪽 수업시간(09:00~09:40)은 빼고 ✎ 버튼만 슬림하게 남긴다
     v1.8.7 — 특별실 배지(누르면 그날만 특별실 시트) · 특별실이 없으면 은은한 ＋ */
  const roomChip = room
    ? `<span class="proom roomtap${roomOv !== undefined ? ' ovr' : ''}" data-act="roomopen" data-idx="${idx}" role="button" tabindex="0" aria-label="${p.no}교시 특별실 ${esc(room)} — 눌러서 오늘만 바꾸기" title="${esc(room)} — 눌러서 이 날만 바꾸기${roomOv !== undefined ? ' (오늘만 바꿈)' : ''}">${roomIcon(room)} ${esc(room)}</span>`
    : `<span class="proomadd" data-act="roomopen" data-idx="${idx}" role="button" tabindex="0" aria-label="${p.no}교시 특별실 추가" title="${p.no}교시 특별실 추가 — 이 날만 적용">＋</span>`;
  return `<button class="prow2 ${isNow ? 'isnow' : ''} ${isNext ? 'isnext' : ''}" data-act="editper" data-idx="${idx}">
    <span class="pno2 ${subjCls(p.subject)}">${p.no}</span>
    <span class="pmain">
      <span class="pl1"><b class="psubj2">${esc(p.subject || '과목 미정')}</b>${spec ? '<span class="pspec">전담</span>' : ''}${roomChip}${flag}${page ? `<span class="ppage" title="쪽수 — ${esc(page)}">${esc(page)}</span>` : ''}</span>
      <span class="pnote ${empty ? 'empty' : ''}" title="${esc(note)}">${esc(note)}</span>
    </span>
    <span class="pedit" aria-hidden="true">✎</span>
  </button>`;
}

function screenTT() {
  const date = P.date;
  const ps = periodsFor(date);
  const st = ttStatus(date, ps);
  const p4 = ps[3], p5 = ps[4];
  const lunchTime = (p4 && p5 && p4.end && p5.start) ? `${p4.end}–${p5.start}` : '12:10–13:00';
  const lunchRun = lunchRunOn(date);                     // v1.8.1 — 점심시간 운동장 놀이 가능한 날
  const lunchRunBad = lunchRun && date === todayISO() && airIsBad();
  const rows = [];
  ps.forEach((p, i) => {
    rows.push(periodRowHTML(p, i, st));
    if (i === 3 && ps.length >= 5) {
      rows.push(`<button class="lunch2" data-act="lunch" title="점심 ${esc(lunchTime)} · 눌러서 급식 식단 보기">
        <span class="lic">🍚</span>
        <span class="lmain">
          <span class="ll1"><b>점심</b>${lunchRun ? `<span class="prun${lunchRunBad ? ' bad' : ''}" title="${lunchRunBad ? esc(airBadLabel()) + ' — 실내 놀이로 바꿔 주세요' : '점심시간 운동장 놀이 가능한 날'}">🏃</span>` : ''}</span>
          <span class="lmenu" id="pLunchMenu">불러오는 중…</span>
        </span>
        <span class="lgo">급식 ›</span>
      </button>`);
    }
  });

  let nb = '';
  if (st.kind === 'now') {
    nb = `<div class="nextbar now">
      <span class="nic">⏰</span>
      <span class="ntx"><span class="nlb">지금 수업</span><span class="nvl"><b>${st.p.no}교시 ${esc(st.p.subject || '')}</b><span>${esc(st.p.end)}까지</span></span></span>
      <span class="nrem">${esc(leftText(st.left))}</span>
    </div>`;
  } else if (st.kind === 'next') {
    nb = `<div class="nextbar">
      <span class="nic">⏰</span>
      <span class="ntx"><span class="nlb">다음 수업</span><span class="nvl"><b>${st.p.no}교시 ${esc(st.p.subject || '')}</b><span>${esc(st.p.start)}–${esc(st.p.end)}</span></span></span>
      <span class="nrem">${esc(leftText(st.left))}</span>
    </div>`;
  } else if (st.kind === 'done') {
    const lastEnd = ps.length ? ps[ps.length - 1].end : '14:30';
    nb = `<div class="nextbar done">
      <span class="nic">🌿</span>
      <span class="ntx"><span class="nlb">오늘 수업 끝</span><span class="nvl"><b>하교 ${esc(lastEnd)}</b><span>수고했어요</span></span></span>
    </div>`;
  }
  /* v1.7.4 — 다른 날의 '그 날 시간표' 상자와 '2/1 시간표 · 기본 시간표 · 6교시' 줄은
     날짜 띠·교시 수와 겹쳐 자리만 차지하므로 넣지 않는다 (수업일 화면을 한 화면에 다 담는다) */

  /* v1.7.9 — 그 날짜 요일에 맞는 하교 배정 (돌봄 > 늘봄 > 방과후 우선 카운트) */
  const lq = quarterOf(date);
  const lwd = wdKoOf(date) || '월';
  const lc = leaveCounts(lq, lwd);
  const leaveRow = (ps.length && S.settings.leaveEnabled !== false)
    ? `<button class="leave2" data-act="leave" title="${lq}분기 ${esc(lwd)}요일 하교 배정 — 눌러서 학생 목록 보기">
        <span class="lic">🚸</span>
        <span class="lmain"><span class="ll1"><b>하교</b> <i>${lq}분기 ${esc(lwd)}요일</i></span>
          <span class="lsm">돌봄 ${lc.care} · 늘봄 ${lc.neul} · 방과후 ${lc.after} · 정문 ${lc.gate}</span></span>
        <span class="lgo">${lc.total}명 ›</span>
      </button>`
    : '';

  /* v1.7.9 — 그 날이 생일인 학생 (🎉 + 인원) · v1.8.0 쉬는 날 생일은 직전 등교일에 날짜와 함께 */
  const bdm = birthdayMarksOn(date);
  const bds = bdm.map(x => x.student);
  const bdTip = bdm.map(x => `${x.student.name}${x.moved ? ` (${Number(x.birthDate.slice(5, 7))}/${Number(x.birthDate.slice(8, 10))} 생일)` : ''}`).join(', ');
  const bdChip = bdm.length
    ? `<button class="pbd${bdm.some(x => x.moved) ? ' moved' : ''}" data-act="bday" title="${esc(bdTip)} — 눌러서 보기" aria-label="${esc(bdTip)} 생일 ${bdm.length}명 — 눌러서 보기">🎉 ${bdm.length}${bdm.some(x => x.moved) ? `<i>${Number(bdm.find(x => x.moved).birthDate.slice(5, 7))}/${Number(bdm.find(x => x.moved).birthDate.slice(8, 10))}</i>` : ''}</button>`
    : '';
  /* v1.8.1 — 평가 알림 3단계 칩 (오늘 평가 · 1주 전 예고 · 2주 전 시기 확인) */
  const evAlerts = evalAlertsOn(date);
  const evCnt = { today: 0, soon: 0, check: 0 };
  evAlerts.forEach(a => { if (evCnt[a.phase] != null) evCnt[a.phase]++; });
  const evChips = ['today', 'soon', 'check'].filter(p => evCnt[p]).map(p => {
    const t = EVAL_TIER[p];
    return `<button class="pev tier-${p}" data-act="eval" title="${esc(t.label)} ${evCnt[p]}건 — 눌러서 보기" aria-label="${esc(t.label)} ${evCnt[p]}건">${t.ic} ${evCnt[p]}</button>`;
  }).join('');
  if (date === todayISO() && lunchRunBad) {
    /* 오늘 점심 운동장 놀이 날 미세먼지 나쁨 — 점심 줄에 경고를 붙인다 */
  }

  return `<div class="screen scroll ttscreen" data-screen="tt">
    <div class="datebar">
      <div class="pgtit">📚 수업</div>
      <button class="navbtn" data-act="daymove" data-dir="-1" aria-label="이전 날">‹</button>
      <div class="dt">${dateLabel(date)}</div>
      <button class="navbtn" data-act="daymove" data-dir="1" aria-label="다음 날">›</button>
      ${bdChip}${evChips}
      <span class="push"></span>
      <button class="today" data-act="daytoday">오늘</button>
    </div>

    ${lunchRunBad ? `<div class="runwarnbar"><b>😷 ${esc(airBadShort())}</b> 미세먼지 나쁨 — 점심시간 운동장 놀이(🏃)는 실내 놀이로 바꿔 주세요</div>` : ''}
    ${nb}

    <section class="card ttv2">
      ${ps.length ? `<div class="trows">${rows.join('')}</div>` : `<div class="hintbar" style="margin:4px 2px 10px">이 날은 시간표가 없습니다</div>`}
    </section>
    ${leaveRow}
    <!-- v1.7.5 — 아래 '교시를 누르면~' 안내 바는 삭제 (수업 탭을 한 화면에 고정) -->
  </div>`;
}
function shortMD0(iso) { const d = parseISO(iso); return `${d.getMonth() + 1}/${d.getDate()}`; }

/* ══════════════════ 할 일 ══════════════════ */
function todosFor(date) {
  const own = ((dayOf(date) || {}).todos) || [];
  const out = own.map(t => ({ t, src: date }));
  const seen = new Set(own.map(t => t.id));
  const y = Y();
  let from = date;
  for (let i = 0; i < 30; i++) {
    from = addDaysISO(from, -1);
    const dd = y.days[from];
    if (!dd || !Array.isArray(dd.todos)) continue;
    dd.todos.forEach(t => {
      if (!t || seen.has(t.id)) return;
      const keep = !t.done || (/^\d{4}-\d{2}-\d{2}$/.test(String(t.due || '')) && t.due >= date);
      if (keep) out.push({ t, src: from, carried: true });
    });
  }
  const order = ((dayOf(date) || {}).todoOrder) || [];
  if (order.length) {
    const pos = new Map(order.map((id, i) => [id, i]));
    out.forEach((x, i) => { x._i = pos.has(x.t.id) ? pos.get(x.t.id) : order.length + i; });
    out.sort((a, b) => a._i - b._i);
  }
  return out;
}
function dueInfo(due) {
  if (!due) return { text: '', cls: '' };
  const t = todayISO();
  if (/^\d{4}-\d{2}-\d{2}$/.test(due)) {
    if (due === t) return { text: '오늘', cls: 'today' };
    if (due === addDaysISO(t, 1)) return { text: '내일', cls: 'tmr' };
    return { text: shortMD0(due), cls: '' };
  }
  return { text: String(due), cls: '' };
}

function screenTodo() {
  const list = todosFor(P.date);
  /* v1.8.2 — 평가 알림(오늘 평가 · 평가 예고 · 평가 시기 확인)도 ‘할 일’에 자동으로 붙는다 — 누르면 평가 알림 시트 */
  const evals = evalAlertsOn(P.date);
  const evalRows = evals.map(a => {
    const e = a.e;
    const t = EVAL_TIER[a.phase] || EVAL_TIER.check;
    const when = a.phase === 'check' ? evalWhenLabel(e)
      : (a.dateISO ? `${Number(a.dateISO.slice(5, 7))}/${Number(a.dateISO.slice(8, 10))}` : '');
    const tail = a.phase === 'today' ? '오늘' : `${a.dday}일 뒤`;
    return `<button type="button" class="trow evtrow tier-${a.phase}" data-act="eval" title="평가 알림 — 눌러서 자세히 보기">
      <span class="etbox">${t.ic}</span>
      <div class="ttx"><b>${esc(e.subject)}</b> ${esc(t.label)}${e.title ? `<em>${esc(e.title)}</em>` : ''}</div>
      <span class="tdue">${esc(when ? `${when} · ${tail}` : tail)}</span>
    </button>`;
  }).join('');
  const rows = list.map(x => {
    const t = x.t;
    const du = t.done ? { text: '완료', cls: '' } : dueInfo(t.due);
    return `<div class="trow ${t.done ? 'done' : ''}">
      <button class="tick ${t.done ? 'on' : ''}" data-act="tdone" data-id="${esc(t.id)}" data-src="${esc(x.src)}" aria-label="완료">${t.done ? '✓' : ''}</button>
      <div class="ttx">${esc(t.text)}</div>
      <span class="tdue ${du.cls}">${esc(du.text)}</span>
    </div>`;
  }).join('');
  const left = list.filter(x => !x.t.done).length + evals.length;
  return `<div class="screen scroll" data-screen="todo">
    <div class="scr-head"><h2>📝 할 일</h2><span class="sub">${left}개 남음 · 아이패드와 같은 목록</span></div>
    <section class="card todocard">
      ${evalRows}${rows || (evalRows ? '' : '<div class="empty" style="padding:14px 4px;font-size:13px;color:var(--t-tx4);font-weight:600">오늘 할 일을 적어 두세요</div>')}
      <div class="addrow">
        <input type="text" id="todoAdd" placeholder="할 일을 적어 추가" value="${esc(P.todoText)}" autocomplete="off" enterkeyhint="done">
        <button class="btn primary" data-act="tadd">+ 추가</button>
      </div>
    </section>
    <div class="hintbar">☁️ 여기서 체크하면 아이패드·데스크탑 할 일에도 바로 반영돼요</div>
  </div>`;
}

/* ══════════════════ 출결 ══════════════════ */
function attOf(sid) { return attendanceOf(P.date)[sid] || { status: 'present' }; }
function attCounts() {
  const c = { present: 0, absent: 0, late: 0, early: 0, field: 0 };
  allStudents().forEach(s => { const k = attOf(s.id).status || 'present'; c[k] = (c[k] || 0) + 1; });
  return c;
}
function fieldKindLabel(kind) {
  if (kind === '경조사-결혼') return '💍 경조사(결혼)';
  if (kind === '경조사-상') return '🕯️ 경조사(상)';
  if (kind === '체험학습') return '🏞 체험학습';
  if (kind === '법정감염병') return '🦠 법정감염병';
  return '📌 출석인정';
}

function screenAtt() {
  const c = attCounts();
  const date = P.date;
  const stamp = phoneStamp();
  const rows = allStudents().map(s => {
    const a = attOf(s.id);
    const st = a.status || 'present';
    /* v1.7.3 — 한 줄 압축: [번호] [이름] [서류 미제출/구체 알약] [사유…]   [상태 알약]
       v1.7.4 — 출석인정도 다른 도장처럼 상태 알약을 다시 누르면 출석으로
       · 안내 문구 다시 보기는 이름 옆 구체 알약(📌 출석인정 · 🏞 체험학습 …)을 누른다 */
    const sameAsStamp = st !== 'present' && st === stamp;
    const pillTip = sameAsStamp ? '한 번 더 누르면 출석으로' : `눌러서 ${STATUS_LABEL[stamp] || '출석'} 도장 찍기`;
    const pill = `<span class="stpill ${STATUS_CLS[st] || ''}" data-act="stpill" data-sid="${esc(s.id)}" title="${esc(pillTip)}" role="button" aria-label="${esc(s.name)} ${STATUS_LABEL[st] || '출석'} — ${esc(pillTip)}">${STATUS_LABEL[st] || '출석'}</span>`;
    let extra = '';
    if (st === 'field') {
      const kind = a.kind || '';
      /* v1.7.8 — 종류 알약 옆에는 세부 내용만 (목적지·사유·병명) — 중복 대괄호 접두사 없음 */
      const det = fieldDetailLine(kind, a);
      extra = `<span class="tagchip blue noticechip" data-act="notice" data-sid="${esc(s.id)}" role="button" title="눌러서 안내 문구 다시 보기" aria-label="${esc(s.name)} ${fieldKindLabel(kind)} — 안내 문구 보기">${fieldKindLabel(kind)}</span><span class="reason ${det ? 'fdetail' : ''}" data-act="reason" data-sid="${esc(s.id)}" title="눌러서 사유 고치기">${esc(det || a.reason || '사유 없음')}</span>`;
    } else if (st === 'absent') {
      const submitted = docSubmitted(date, s.id);
      extra = `<button class="docchip ${submitted ? 'on' : ''}" data-act="doc" data-sid="${esc(s.id)}">${submitted ? '📄 서류 제출' : '📄 서류 미제출'}</button><span class="reason" data-act="reason" data-sid="${esc(s.id)}" title="눌러서 사유 적기">${esc(a.reason || '사유 적기')}</span>`;
    } else if (st === 'late' || st === 'early') {
      extra = `<span class="reason" data-act="reason" data-sid="${esc(s.id)}" title="눌러서 사유 적기">${esc(a.reason || '사유 적기')}</span>`;
    }
    return `<div class="arow ${st !== 'present' ? 'hasst' : ''}" data-row="${esc(s.id)}" data-act="stamp" data-sid="${esc(s.id)}" role="button" tabindex="0" aria-label="${esc(s.name)} ${STATUS_LABEL[st] || '출석'} — ${STATUS_LABEL[stamp]} 도장 찍기">
      <div class="line1">
        <span class="who"><span class="no">${s.num}</span><span class="nm">${esc(s.name)}</span></span>
        ${extra}
        ${pill}
      </div>
    </div>`;
  }).join('');

  const bar = STATUS_ORDER.map(k => `<button class="stampbtn ${STATUS_CLS[k]} ${stamp === k ? 'on' : ''}" data-act="stampset" data-st="${k}" aria-pressed="${stamp === k ? 'true' : 'false'}">${STATUS_LABEL[k]}</button>`).join('');

  return `<div class="screen scroll attscreen" data-screen="att">
    <div class="datebar">
      <div class="pgtit">🙋 출결</div>
      <button class="navbtn" data-act="daymove" data-dir="-1" aria-label="이전 날">‹</button>
      <div class="dt">${dateLabel(date)}</div>
      <button class="navbtn" data-act="daymove" data-dir="1" aria-label="다음 날">›</button>
      <span class="push"></span>
      <button class="today" data-act="daytoday">오늘</button>
    </div>

    <!-- v1.7.6 — '2/1 출결 · 20명 · 수업일 · 모두 출석' 머리 줄 삭제: 5칸 숫자 박스로 바로 시작 -->
    <section class="card sumcard">
      <div class="stats">
        <div class="stat"><b>${c.present || 0}</b><span>출석</span></div>
        <div class="stat coral"><b>${c.absent || 0}</b><span>결석</span></div>
        <div class="stat amber"><b>${c.late || 0}</b><span>지각</span></div>
        <div class="stat amber"><b>${c.early || 0}</b><span>조퇴</span></div>
        <div class="stat blue"><b>${c.field || 0}</b><span>출석인정</span></div>
      </div>
    </section>

    <div class="pstampbar" id="pStampBar" role="toolbar" aria-label="출결 도장 — 고른 도장을 학생에게 찍어요">
      ${bar}
    </div>

    <section class="card listcard">
      <div class="listhd"><h2>학생별 출결</h2><span class="sub">누르면 도장 · 같은 도장 한 번 더 → 출석</span></div>
      <div class="attlist" id="attList">${rows || '<div class="empty" style="padding:16px 4px;font-size:13px;color:var(--t-tx4);font-weight:600">학생정보에 학생을 먼저 등록해 주세요</div>'}</div>
    </section>
  </div>`;
}

/** v1.7.2 — 지금 고른 출결 도장 (기본 결석) */
function phoneStamp() {
  return STATUS_ORDER.includes(P.attStamp) ? P.attStamp : 'absent';
}

/* ══════════════════ 상담 (출근길 1줄 기록) ══════════════════ */
function counselRecText(c) {
  const t = (c.summary != null && c.summary !== '') ? c.summary : c.memoText;
  if (t) return String(t);
  const f = c.fields || {};
  return [f.story, f.opinion, f.guidance, f.plan].filter(Boolean).join(' · ');
}
function counselVia(c) {
  if (c.via && CTYPE[c.via]) return c.via;
  if (c.form === 'phone') return 'phone';
  if (c.form === 'text') return 'text';
  return c.type === 'behavior' ? 'obs' : 'face';
}
function counselTimeLabel(dateStr) {
  const s = String(dateStr || '');
  const day = s.slice(0, 10), hm = s.slice(11, 16);
  if (day === todayISO()) return `오늘 ${hm}`;
  const d = parseISO(day);
  return `${d.getMonth() + 1}/${d.getDate()} ${hm}`;
}

function screenCounsel() {
  const list = allStudents();
  if (P.counsel.sid != null && !studentById(P.counsel.sid)) P.counsel.sid = null;
  const c = P.counsel;
  /* v1.7.3 — 학생 고르기를 안내 탭과 같은 드롭다운(select)으로 바꾸고,
     유형 칩 3개(전화·문자·관찰)를 바로 옆 한 줄에 놓는다 */
  const stuOpts = `<option value="">학생 고르기</option>` + list.map(s => `<option value="${esc(s.id)}" ${c.sid === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('');
  const typeChips = Object.keys(CTYPE).map(k => {
    const t = CTYPE[k];
    return `<button class="chip type ${c.type === k ? 'on' : ''}" data-act="ctype" data-type="${k}"><span>${t.ic}</span>${t.ko}</button>`;
  }).join('');
  const recs = (Y().counsel || []).slice()
    .filter(r => counselRecText(r).trim())
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
    .slice(0, 8);
  const recents = recs.map(r => {
    const via = counselVia(r);
    const t = CTYPE[via] || { ko: CTYPE_LABEL[via] || '상담', ic: '💬', cls: 'phone' };
    return `<div class="rrow">
      <div class="rtop"><span class="tchip ${t.cls}">${t.ic} ${esc(t.ko)}</span><span class="rname">${esc(nameOf(r.studentId) || '학생')}</span><span class="rtime">${esc(counselTimeLabel(r.date))}</span><span class="syncpill">☁️ 동기화됨</span></div>
      <div class="rmemo">${esc(counselRecText(r))}</div>
    </div>`;
  }).join('');

  return `<div class="screen scroll" data-screen="counsel">
    <div class="scr-head"><h2>💬 상담</h2></div>

    <section class="card qlog">
      <div class="crow">
        <select class="ntsel csel" id="pCounselStudent" aria-label="학생 고르기">${stuOpts}</select>
        <div class="ctypechips">${typeChips}</div>
      </div>
      <textarea class="memo" id="counselMemo" placeholder="한 줄 메모" spellcheck="false">${esc(c.memo)}</textarea>
      <div class="qlog-ft">
        <button class="btn primary" data-act="csave">저장</button>
      </div>
    </section>

    <div class="sec-t">최근 남긴 기록 <span>${recs.length}건</span><span class="push">아이패드와 같은 목록</span></div>
    <section class="card recents">${recents || '<div class="empty" style="padding:14px 4px;font-size:13px;color:var(--t-tx4);font-weight:600">아직 남긴 상담 기록이 없습니다</div>'}</section>
  </div>`;
}

/* ══════════════════ 안내 문구 5종 (v1.7.1 — 슬림 이름 줄 + 컴팩트 카드) ══════════════════ */
function pickedStudent() {
  const list = allStudents();
  if (!list.length) return null;
  return studentById(P.pickSid) || list[0];
}

function phoneNoticeText(key, given) {
  const g = String(given || '').trim();
  if (key === 'safety') return withName(templateBody('safety'), g);
  if (key === 'legal') return legalNotice({ name: g });
  return templateBody(key);
}

function screenNotice() {
  const list = allStudents();
  const tpls = allNoticeTemplates();
  const given = String(P.noticeName || '').trim();
  const opt = list.map(s => `<option value="${esc(s.id)}" ${P.pickSid === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('');
  const cards = tpls.map(t => `<section class="card tpl" data-tpl="${esc(t.key)}">
      <div class="tpl-hd">
        <span class="num ${t.cls}">${esc(t.no)}</span>
        <h3>${esc(t.title)}</h3>
        <button class="copybtn" data-act="copytpl" data-key="${esc(t.key)}">📋 복사</button>
      </div>
      <div class="tpl-body">${esc(phoneNoticeText(t.key, given))}</div>
    </section>`).join('');
  return `<div class="screen scroll notice-screen" data-screen="notice">
    <div class="scr-head"><h2>📋 안내 문구</h2></div>

    <section class="card picker nt-slim">
      <select class="ntsel" id="pNtStudent" aria-label="학생 고르기">
        <option value="">학생 고르기</option>${opt}
      </select>
      <input class="ntin" id="pNtName" type="text" value="${esc(P.noticeName || '')}" placeholder="이름 직접 입력 (예: 보연)" autocomplete="off" aria-label="이름 직접 입력">
    </section>

    <div class="tpl-list">${cards || '<div class="empty" style="padding:14px 4px">안내 문구가 없습니다</div>'}</div>
  </div>`;
}


/* ══════════════════ 비번 ══════════════════ */
function screenPW() {
  const list = infos();
  const rows = list.map(it => {
    const revealed = !!P.reveal[it.id];
    const plain = it.secret === false;
    const val = (plain || revealed) ? esc(it.value) : '••••••';
    return `<div class="prow" data-pw="${esc(it.id)}" data-sort-id="${esc(it.id)}">
      <button type="button" class="ghostbtn pwdrag" data-draghandle="${esc(it.id)}" title="끌어서 순서 바꾸기" aria-label="${esc(it.label)} 순서 바꾸기 — 위아래로 끌거나 ↑↓ 키">${DRAG_ICON}</button>
      <div class="pwmain">
        <div class="pwlabel">${esc(it.label)}</div>
        <div class="pwval ${plain || revealed ? '' : 'masked'}">${val}</div>
        ${it.note ? `<div class="pwnote">${esc(it.note)}</div>` : ''}
      </div>
      <div class="pwbtns">
        ${plain ? '' : `<button class="ghostbtn" data-act="pwreveal" data-id="${esc(it.id)}" title="${revealed ? '가리기' : '보기'}">${revealed ? '🙈' : '👁'}</button>`}
        <button class="ghostbtn" data-act="pwcopy" data-id="${esc(it.id)}" title="복사">📋</button>
      </div>
    </div>`;
  }).join('');
  return `<div class="screen scroll" data-screen="pw">
    <div class="scr-head"><h2>🔐 비번</h2><span class="sub">정보 탭 · 교실 비밀번호 · 학교 계정</span></div>
    <section class="card pwcard" data-sort-list="pw">${rows || '<div class="empty" style="padding:16px 4px;font-size:13px;color:var(--t-tx4);font-weight:600">정보 탭(아이패드)에서 교실 비밀번호·학교 계정을 추가해 두세요</div>'}</section>
    <div class="hintbar">👁 로 잠깐 보고 📋 로 복사 · 값은 이 기기에만 저장돼요</div>
  </div>`;
}

/* ══════════════════ 바텀시트 ══════════════════ */
function defaultReasonForPhone(kind) {
  if (kind === '체험학습') return '체험학습';
  if (kind === '경조사-결혼') return '경조사(결혼)';
  if (kind === '경조사-상') return '경조사(상)';
  if (kind === '법정감염병') return '법정감염병';
  return '';
}

const isIsoDate = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));

/** 누적 사용 기간 기본값 — 지난 체험학습 수업일 + 이번 기간 수업일 */
function phoneAccumFor(sid, from, to) {
  if (!sid || !isIsoDate(from) || !isIsoDate(to) || to < from) return '';
  return `${fieldTotalDays(sid, from, to)}일`;
}

/** 출결 → 안내 문구 시트의 입력값 초안 (같은 학생·사유면 쓰던 값 유지) */
function noticeValsFor(sid, kind) {
  const key = keyOfKind(kind) || 'field';
  if (!P.notice || P.notice.sid !== sid || P.notice.kind !== kind) {
    const date = P.date;
    const v = {
      sid, kind, key, date,
      from: date, to: key === 'field' ? addDaysISO(date, 1) : date,
      dest: '', accum: '', accumAuto: true, reason: '', illness: '',
    };
    if (key === 'field') v.accum = phoneAccumFor(sid, v.from, v.to);
    /* v1.7.7 — 출석인정 종류가 같으면 팝업에서 입력해 둔 상세값(목적지·사유·병명)을 다시 채운다 */
    const rec = attendanceOf(date)[sid] || {};
    if (rec.status === 'field' && (rec.kind || '') === kind && rec.detail) {
      if (key === 'field') v.dest = rec.detail;
      else if (key === 'legal') v.illness = rec.detail;
      else v.reason = rec.detail;
    }
    P.notice = v;
  }
  return P.notice;
}

/** 출석인정 학생의 안내 문구 팝업 열기 (알약을 누르면 불린다) */
function openNoticeFor(sid) {
  if (!sid) return;
  let kind = attKind(P.date, sid);
  if (!kind) {
    const rec = attendanceOf(P.date)[sid] || {};
    if (rec.status === 'field') kind = /경조사/.test(rec.reason || '') ? (/결혼/.test(rec.reason || '') ? '경조사-결혼' : '경조사-상') : '체험학습';
  }
  if (!kind) { P.sheet = { type: 'chooser', sid }; renderPhone(); return; }
  noticeValsFor(sid, kind);
  P.sheet = { type: 'notice', sid, kind };
  renderPhone();
}

function noticeTextFor(sh) {
  const name = nameOf(sh.sid);
  const given = stripSurname(name || '');
  const v = P.notice || {};
  const key = keyOfKind(sh.kind) || '';
  if (key === 'field') {
    const okD = isIsoDate(v.from) && isIsoDate(v.to) && v.to >= v.from;
    return fieldNotice({
      from: okD ? v.from : '', to: okD ? v.to : '',
      dest: v.dest || '',
      accum: v.accum ? (/일$/.test(v.accum) ? v.accum : v.accum + '일') : '',
    });
  }
  if (key === 'wedding') return weddingNotice({ date: v.date || P.date, reason: v.reason || '' });
  if (key === 'funeral') return funeralNotice({ from: v.from, to: v.to, reason: v.reason || '' });
  if (key === 'legal') return legalNotice({ from: v.from, illness: v.illness || '', name: given });
  if (key === 'safety') return withName(templateBody('safety'), given);
  return '';
}

function sheetHTML() {
  const sh = P.sheet;
  if (!sh) return '';
  if (sh.type === 'chooser') {
    const name = nameOf(sh.sid);
    return `<div class="sheet-bg" data-act="close">
      <div class="sheet" data-stop="1">
        <div class="grab"></div>
        <div class="sheet-hd">
          <div class="ic">👥</div>
          <div class="tt"><h2>출석인정 사유를 골라 주세요</h2><div class="sub">${esc(name)} · 고르면 안내 문구가 바로 열려요</div></div>
          <button class="xbtn" data-act="close">✕</button>
        </div>
        <div class="optlist">
          <button class="opt" data-act="choose" data-kind="체험학습">
            <span class="oic">🏞</span><span class="ot"><b>체험학습</b><span>학교장허가 교외체험학습 · 기간·누적 일수 자동</span></span><span class="go">›</span>
          </button>
          <button class="opt" data-act="choose" data-kind="경조사-결혼">
            <span class="oic">💍</span><span class="ot"><b>경조사 — 결혼</b><span>1일간 · 청첩장 등</span></span><span class="go">›</span>
          </button>
          <button class="opt" data-act="choose" data-kind="경조사-상">
            <span class="oic">🕯️</span><span class="ot"><b>경조사 — 사망(상)</b><span>5일 / 3일 · 사망진단서 등</span></span><span class="go">›</span>
          </button>
          <button class="opt" data-act="choose" data-kind="법정감염병">
            <span class="oic">🦠</span><span class="ot"><b>법정감염병</b><span>완치 혹은 등교 가능 진단 · 격리기간 증빙서류</span></span><span class="go">›</span>
          </button>
        </div>
        <div class="sheet-foot">취소하려면 빈 곳을 눌러 닫으세요</div>
      </div>
    </div>`;
  }
  if (sh.type === 'notice') {
    const name = nameOf(sh.sid);
    const key = keyOfKind(sh.kind) || '';
    const v = P.notice || {};
    const title = key === 'field' ? '학부모 안내 문구가 준비됐어요'
      : key === 'legal' ? '법정감염병 안내 문구가 준비됐어요'
      : key === 'safety' ? '학교안전공제회 안내 문구'
      : '경조사 안내 문구가 준비됐어요';
    const sub = `${name} · ${NOTICE_SUB[key] || ''}`;
    let fields = '';
    if (key === 'field') {
      fields = `
        <div class="ed-lb">기간 <span class="edsub">시작 ~ 끝 · 주말·공휴일·방학 뺀 수업일</span></div>
        <div class="eddays">
          <input class="edin" type="date" id="ntFrom" value="${esc(v.from || '')}" aria-label="기간 시작">
          <input class="edin" type="date" id="ntTo" value="${esc(v.to || '')}" aria-label="기간 끝">
        </div>
        <div class="ed-lb">목적지</div>
        <input class="edin" type="text" id="ntDest" value="${esc(v.dest || '')}" placeholder="예: 제주도" autocomplete="off">
        <div class="ed-lb">누적 사용 기간 <span class="edsub">지난 체험학습 + 이번 기간</span></div>
        <input class="edin" type="text" id="ntAccum" value="${esc(v.accum || '')}" placeholder="예: 2일" autocomplete="off">`;
    } else if (key === 'wedding') {
      fields = `
        <div class="ed-lb">날짜</div>
        <input class="edin" type="date" id="ntDate" value="${esc(v.date || P.date)}" aria-label="날짜">
        <div class="ed-lb">사유</div>
        <input class="edin" type="text" id="ntReason" value="${esc(v.reason || '')}" placeholder="예: 형제·자매 결혼 등" autocomplete="off">`;
    } else if (key === 'funeral') {
      fields = `
        <div class="ed-lb">기간 <span class="edsub">시작 ~ 끝 · 수업일 수 자동</span></div>
        <div class="eddays">
          <input class="edin" type="date" id="ntFrom" value="${esc(v.from || '')}" aria-label="시작일">
          <input class="edin" type="date" id="ntTo" value="${esc(v.to || '')}" aria-label="끝일">
        </div>
        <div class="ed-lb">사유</div>
        <input class="edin" type="text" id="ntReason" value="${esc(v.reason || '')}" placeholder="예: 조부모상, 외조부모상, 부모상 등" autocomplete="off">`;
    } else if (key === 'legal') {
      fields = `
        <div class="ed-lb">시작일</div>
        <input class="edin" type="date" id="ntFrom" value="${esc(v.from || P.date)}" aria-label="시작일">
        <div class="ed-lb">병명</div>
        <input class="edin" type="text" id="ntIllness" value="${esc(v.illness || '')}" placeholder="예: 인플루엔자, 수두" autocomplete="off">`;
    }
    return `<div class="sheet-bg" data-act="close">
      <div class="sheet ntsheet" data-stop="1">
        <div class="grab"></div>
        <div class="sheet-hd">
          <div class="ic">📋</div>
          <div class="tt"><h2>${esc(title)}</h2><div class="sub">${esc(sub)}</div></div>
          <button class="xbtn" data-act="close">✕</button>
        </div>
        ${fields}
        <div class="noticebox" id="noticeBox">${esc(noticeTextFor(sh))}</div>
        <div class="sheet-actions">
          <button class="btn primary big grow" data-act="copynotice">📋 복사</button>
          <button class="btn soft big" data-act="close">닫기</button>
        </div>
        <div class="sheet-foot">📌 안내 문구 모음(안내 탭)에서도 언제든 다시 복사할 수 있어요</div>
      </div>
    </div>`;
  }
  if (sh.type === 'room') {
    /* v1.8.7 — 폰 그날만 특별실 시트 (빠른 선택 칩 · 직접 입력 · 없음(해제) · 반복 규칙 관리) */
    const idx = Number(sh.idx);
    const p = periodsFor(P.date)[idx] || {};
    const no = p.no != null ? p.no : idx + 1;
    const curRoom = specialRoomOn(P.date, no);
    const ov = dayRoomOverride(P.date, no);
    const chips = roomChips();
    return `<div class="sheet-bg" data-act="close">
      <div class="sheet roomsheet" data-stop="1">
        <div class="grab"></div>
        <div class="sheet-hd">
          <div class="ic">🏫</div>
          <div class="tt"><h2>${no}교시 특별실</h2><div class="sub">${esc(shortMD0(P.date))} (${wdName(P.date)}) · ${esc(p.subject || '과목 미정')} · 오늘만 적용</div></div>
          <button class="xbtn" data-act="close" aria-label="닫기">✕</button>
        </div>
        <div class="rp-cur">${curRoom ? `지금 <b>${roomIcon(curRoom)} ${esc(curRoom)}</b>${ov !== undefined ? ' · 오늘만 바꿈' : ' · 반복 규칙'}` : '지금 특별실 없음'}</div>
        <div class="rp-chips">
          ${chips.map(c => `<button type="button" class="rp-chip${curRoom === c ? ' on' : ''}" data-act="roomset" data-idx="${idx}" data-room="${esc(c)}">${roomIcon(c)} ${esc(c)}</button>`).join('')}
        </div>
        <div class="rp-input">
          <input class="tin" id="pRoomCustom" type="text" placeholder="직접 입력 (예: 가사실)" autocomplete="off" aria-label="특별실 직접 입력">
          <button type="button" class="rp-apply" data-act="roomcustom" data-idx="${idx}">적용</button>
        </div>
        <div class="rp-bot">
          <button type="button" class="rp-none" data-act="roomclear" data-idx="${idx}">없음(해제)</button>
          <button type="button" class="rp-link" data-act="roomrules">반복 규칙 관리 ›</button>
        </div>
      </div>
    </div>`;
  }
  if (sh.type === 'edper') {
    const ed = P.ed || {};
    const p = periodsFor(P.date)[ed.idx] || {};
    const strokes = Array.isArray(p.strokes) ? p.strokes : [];
    const n = strokes.length;
    return `<div class="sheet-bg" data-act="close">
      <div class="sheet edper" data-stop="1">
        <div class="grab"></div>
        <div class="sheet-hd">
          <div class="ic edic">✏️</div>
          <div class="tt"><h2>${ed.no}교시 수업</h2><div class="sub">${esc(shortMD0(P.date))} (${wdName(P.date)}) · 쪽수·한 줄 진도·손글씨</div></div>
          <button class="xbtn" data-act="close">✕</button>
        </div>
        <div class="edtop">
          <span class="edsubj">${esc(ed.subject || '과목 미정')}</span>
          <span class="edtime">${esc(p.start || '')}–${esc(p.end || '')}</span>
          <button class="spectog ${ed.specialist ? 'on' : ''}" id="edSpecBtn" data-act="edSpec" aria-pressed="${ed.specialist ? 'true' : 'false'}">전담 <b>${ed.specialist ? 'ON' : 'OFF'}</b></button>
        </div>
        <div class="ed-lb">쪽수</div>
        <input class="edin" id="edPage" type="text" value="${esc(ed.page || '')}" placeholder="예: p.184~187" autocomplete="off">
        <div class="ed-lb">한 줄 진도 <span class="edsub">오늘 배운 내용</span></div>
        <textarea class="edin edprog" id="edProg" placeholder="예: 5단원 글쓴이의 주장 · 근거 찾기" spellcheck="false">${esc(ed.progress || '')}</textarea>
        <div class="hwbox">
          <div class="hwlb">✏️ 아이패드 손글씨 <span>${n ? `🖋 ${n}획` : '아직 없음'}</span><span class="hwipad">아이패드에서 그린 필기</span></div>
          ${n ? '<canvas class="hwcanvas" id="hwCanvas"></canvas>' : '<div class="hwempty">아이패드에 적은 손글씨가 아직 없어요</div>'}
        </div>
        <div class="sheet-actions">
          <button class="btn soft big" data-act="close">취소</button>
          <button class="btn primary big grow" data-act="edSave">저장</button>
        </div>
        <div class="sheet-foot">저장하면 아이패드 오늘 일지의 <b>쪽수·한 줄 진도</b> 칸에 그대로 들어가요</div>
      </div>
    </div>`;
  }
  if (sh.type === 'lunch') {
    const m = P.lunchMenu;
    const ok = !!(m && m.date === P.date && m.dishes);
    const dishes = ok ? m.dishes : null;
    const hits = ok && Array.isArray(m.hits) ? m.hits : [];
    /* v1.7.7 — 위 빨간 '오늘 알레르기 주의' 박스를 없애고 식단 메뉴 목록에 '음식별' 하나로 통합
       · 알레르기 없는 반찬: 깔끔한 1줄
       · 1~2명: 음식 오른쪽에 한 줄 (어묵국   장민서(밀))
       · 3명 이상: 음식 줄에 ⚠️ N명 + 그 메뉴 바로 아래 줄에 flex-wrap 이름·재료 칩 */
    const byDish = new Map();
    if (ok && Array.isArray(m.byDish)) m.byDish.forEach(([dish, list]) => byDish.set(dish, list));
    const whoOf = list => list.map(x => `${x.student.name}(${(x.allergens || []).join('·')})`).join(' ');
    const dishRows = dishes ? dishes.map(d => {
      const list = byDish.get(d.name) || [];
      const n = list.length;
      if (!n) return `<div class="dishrow"><div class="dish">${esc(d.name)}</div></div>`;
      if (n <= 2) return `<div class="dishrow few"><div class="dish">${esc(d.name)}</div><span class="ldinline">${esc(whoOf(list))}</span></div>`;
      const chips = list.map(x => `<span class="alchip"><b>${esc(x.student.name)}</b><i>${esc((x.allergens || []).join('·'))}</i></span>`).join('');
      return `<div class="dishrow many">
        <div class="dish"><span class="dnm">${esc(d.name)}</span><span class="lwarn">⚠️ ${n}명</span></div>
        <div class="lchips">${chips}</div>
      </div>`;
    }).join('') + (m.cal ? `<div class="lmeta">${esc(m.cal)}</div>` : '') : '<div class="dish">식단 정보가 없습니다</div><div class="lmeta">아이패드 설정에서 학교를 등록하면 급식 식단을 불러옵니다</div>';
    const noAllergy = ok && hits.length === 0
      ? `<div class="lnoallergy" id="pLunchAllergy">🌿 알레르기 해당 학생이 없어요</div>` : '';
    return `<div class="sheet-bg" data-act="close">
      <div class="sheet lunchsheet" data-stop="1">
        <div class="grab"></div>
        <div class="sheet-hd">
          <div class="ic">🍚</div>
          <div class="tt"><h2>${esc(shortMD0(P.date))} (${wdName(P.date)}) 점심</h2><div class="sub">오늘 급식 · 아이패드 급식 탭과 같은 식단</div></div>
          <button class="xbtn" data-act="close">✕</button>
        </div>
        ${noAllergy}
        <div class="lunchmenu bydish">
          ${ok ? `<div class="lm-hd"><b>🍚 오늘의 식단</b><span>음식별 알레르기</span></div>` : ''}
          ${dishRows}
        </div>
        <div class="sheet-actions"><button class="btn soft big grow" data-act="close">닫기</button></div>
      </div>
    </div>`;
  }
  if (sh.type === 'full') {
    const key = sh.key;
    const tpl = allNoticeTemplates().find(t => t.key === key);
    const title = tpl ? tpl.title : (NOTICE_META[key] ? NOTICE_META[key].title : '안내 문구');
    const txt = phoneNoticeText(key, P.noticeName || '');
    return `<div class="sheet-bg" data-act="close">
      <div class="sheet ntsheet" data-stop="1">
        <div class="grab"></div>
        <div class="sheet-hd">
          <div class="ic">📋</div>
          <div class="tt"><h2>${esc(title)}</h2><div class="sub">원문 그대로 · 복사해서 학부모님께 보내세요</div></div>
          <button class="xbtn" data-act="close">✕</button>
        </div>
        <div class="noticebox" id="noticeBox">${esc(txt)}</div>
        <div class="sheet-actions">
          <button class="btn primary big grow" data-act="copyfull" data-key="${key}">📋 복사</button>
          <button class="btn soft big" data-act="close">닫기</button>
        </div>
      </div>
    </div>`;
  }
  if (sh.type === 'reason') {
    const status = attStatus(P.date, sh.sid) || 'absent';
    const label = status === 'field' ? '출석인정 사유' : `${STATUS_LABEL[status] || '출결'} 사유`;
    return `<div class="sheet-bg" data-act="close">
      <div class="sheet" data-stop="1">
        <div class="grab"></div>
        <div class="sheet-hd">
          <div class="ic">📝</div>
          <div class="tt"><h2>${esc(nameOf(sh.sid))} · ${esc(label)}</h2><div class="sub">${esc(shortMD0(P.date))} (${wdName(P.date)}) 출결에 남습니다</div></div>
          <button class="xbtn" data-act="close">✕</button>
        </div>
        <div class="ed-lb">사유</div>
        <input class="edin" id="rsnInput" type="text" value="${esc(sh.value || '')}" placeholder="예: 감기 몸살 · 학부모님께 연락받음" autocomplete="off">
        <div class="sheet-actions">
          <button class="btn soft big" data-act="close">취소</button>
          <button class="btn primary big grow" data-act="rsnSave">저장</button>
        </div>
      </div>
    </div>`;
  }
  if (sh.type === 'birthday') {
    const date = sh.date || P.date;
    const marks = birthdayMarksOn(date);
    const mo = Number(date.slice(5, 7)), da = Number(date.slice(8, 10));
    const movedAny = marks.some(m => m.moved);
    return `<div class="sheet-bg" data-act="close">
      <div class="sheet bdsheet" data-stop="1">
        <div class="grab"></div>
        <div class="sheet-hd">
          <div class="ic">🎉</div>
          <div class="tt"><h2>🎉 ${mo}월 ${da}일 생일${movedAny ? ' · 쉬는 날 생일' : ''}</h2><div class="sub">${esc(wdName(date))}요일 · ${esc(marks.map(m => m.student.name).join(' · ') || '생일 학생 없음')}</div></div>
          <button class="xbtn" data-act="close">✕</button>
        </div>
        <div class="bdlist">${marks.length ? marks.map(m => { const s = m.student; const bmo = Number(m.birthDate.slice(5, 7)), bda = Number(m.birthDate.slice(8, 10)); return `<div class="bdrow${m.moved ? ' moved' : ''}"><span class="no">${s.num}</span><b>${esc(s.name)}</b><span class="bdm">${m.moved ? `🎂 ${bmo}월 ${bda}일 생일 · 직전 등교일에 표시` : `🎂 ${bmo}월 ${bda}일${s.birth ? ` (${esc(s.birth)})` : ''}`}</span></div>`; }).join('') : '<div class="small">생일 학생이 없습니다</div>'}</div>
        <div class="sheet-actions"><button class="btn soft big grow" data-act="close">닫기</button></div>
      </div>
    </div>`;
  }
  if (sh.type === 'eval') {
    const date = sh.date || P.date;
    const alerts = evalAlertsOn(date);
    const rowsE = alerts.map(a => {
      const e = a.e;
      const t = EVAL_TIER[a.phase] || EVAL_TIER.check;
      const kind = evalKindOf(e);
      const levels = evalLevelsFor(e);
      const crit = evalCriteriaOf(e);
      const critRows = (kind !== 'record' && levels.length)
        ? levels.filter(l => crit[l.ko]).map(l => `<div class="eal-crit"><b>${esc(l.mark)}${l.mark === l.ko ? '' : ' ' + esc(l.ko)}</b> ${esc(crit[l.ko])}</div>`).join('')
        : '';
      const when = a.phase === 'check' ? `🗓 시기 ${esc(evalWhenLabel(e))} · 날짜 미정` : `📅 ${a.dateISO ? `${Number(a.dateISO.slice(5, 7))}월 ${Number(a.dateISO.slice(8, 10))}일` : esc(evalWhenLabel(e))}`;
      const pill = a.phase === 'today' ? '📝 오늘 평가' : a.phase === 'soon' ? `📢 평가 예고 · ${a.dday}일 뒤` : `🗓️ 평가 시기 확인 · ${a.dday}일 뒤 시작`;
      return `<div class="eal-row tier-${a.phase}">
        <div class="eal-hd"><span class="evtag ${e.type === '수행' ? 'perf' : 'unit'}">${e.type === '수행' ? '수행' : '단원'}</span><b>${esc(e.subject)}</b><span class="eal-ti">${esc(e.title)}</span></div>
        <div class="eal-meta"><span class="evalpill tier-${a.phase}">${pill}</span> ${when}</div>
        ${e.standard ? `<div class="eal-std"><span>성취기준</span> ${esc(e.standard)}</div>` : ''}
        ${critRows ? `<div class="eal-crits">${critRows}</div>` : ''}
      </div>`;
    }).join('');
    return `<div class="sheet-bg" data-act="close">
      <div class="sheet evsheet" data-stop="1">
        <div class="grab"></div>
        <div class="sheet-hd">
          <div class="ic">📝</div>
          <div class="tt"><h2>${esc(shortMD0(date))} (${wdName(date)}) 평가 알림</h2><div class="sub">오늘 평가 · 1주 전 평가 예고 · 2주 전 평가 시기 확인</div></div>
          <button class="xbtn" data-act="close">✕</button>
        </div>
        <div class="eallist pevlist">${rowsE || '<div class="small">예정된 평가가 없습니다</div>'}</div>
        <div class="sheet-actions"><button class="btn soft big grow" data-act="close">닫기</button></div>
      </div>
    </div>`;
  }
  if (sh.type === 'leave') {
    const date = P.date;
    const q = quarterOf(date);
    const wd = wdKoOf(date) || '월';
    const rowsL = allStudents().map(s => {
      const places = leavePlacesOf(s.id, q, wd);
      return { s, places, dest: leaveCountDest(places) };
    });
    const sec = (id, ko, ic) => {
      const arr = rowsL.filter(x => x.dest === id);
      return `<div class="lvsheetsec ${id}"><div class="lvs-h"><span>${ic} ${ko}</span><b>${arr.length}명</b></div>
        <div class="lvs-n">${arr.length ? arr.map(x => `<span class="lvs-chip">${x.s.num}. ${esc(x.s.name)}${x.places.length > 1 ? `<em>${x.places.length > 1 ? '+' + x.places.filter(p => p !== id).map(p => (LEAVE_DESTS.find(d => d.id === p) || {}).ko || p).join('·') : ''}</em>` : ''}</span>`).join('') : '<span class="small">없음</span>'}</div></div>`;
    };
    return `<div class="sheet-bg" data-act="close">
      <div class="sheet lvsheet" data-stop="1">
        <div class="grab"></div>
        <div class="sheet-hd">
          <div class="ic">🚸</div>
          <div class="tt"><h2>${esc(shortMD0(date))} (${esc(wd)}) 하교 · ${q}분기</h2></div>
          <button class="xbtn" data-act="close">✕</button>
        </div>
        <div class="lvsheetcroll">${sec('care', '돌봄교실', '🏫')}${sec('neul', '늘봄교실', '🌤')}${sec('after', '방과후교실', '🎒')}${sec('gate', '정문', '🚪')}</div>
        <div class="sheet-actions"><button class="btn soft big grow" data-act="close">닫기</button></div>
      </div>
    </div>`;
  }
  if (sh.type === 'sync') {
    const c = gdriveCfg();
    const on = gdriveConfigured();
    return `<div class="sheet-bg" data-act="close">
      <div class="sheet syncsheet" data-stop="1">
        <div class="grab"></div>
        <div class="sheet-hd">
          <div class="ic">☁️</div>
          <div class="tt"><h2>구글 드라이브 연동</h2><div class="sub">아이패드·데스크탑과 같은 기록을 주고받아요</div></div>
          <button class="xbtn" data-act="close">✕</button>
        </div>
        <div class="ed-lb">웹 앱 URL</div>
        <input class="edin" id="syUrl" type="url" inputmode="url" value="${esc(c.url || '')}" placeholder="https://script.google.com/macros/s/…/exec" autocomplete="off" autocapitalize="off" spellcheck="false">
        <div class="ed-lb">백업 코드</div>
        <input class="edin" id="syCode" type="text" value="${esc(c.code || '')}" placeholder="백업 코드" autocomplete="off" autocapitalize="off" spellcheck="false">
        <div class="systat ${on ? 'on' : ''}" id="syStatus">${esc(gdriveStatusText())}</div>
        <div class="sheet-actions">
          <button class="btn soft big" data-act="syncsave">설정 저장</button>
          <button class="btn soft big grow" data-act="syncpull">⬇️ 불러오기</button>
          <button class="btn primary big grow" data-act="syncpush">⬆️ 올리기</button>
        </div>
        <div class="sheet-foot">설정은 이 기기에만 저장돼요 · 불러오기 전에 이 기기 기록을 사본으로 먼저 남깁니다</div>
      </div>
    </div>`;
  }
  return '';
}

/* ══════════════════ 그리기 ══════════════════ */
function shellHTML() {
  return `<div id="pApp">
    <header id="pHeader">
      <div class="brand">
        <div class="tile ptlogo" aria-hidden="true"><img src="icons/icon-192.png?v=170" alt="" width="192" height="192"></div>
        <div class="txt">
          <h1>우리 반 학급일지</h1>
          <div class="subrow">
            <span class="classchip" id="pClassChip">우리 반</span>
            <span class="prevchip hidden" id="pExChip">예시</span>
          </div>
        </div>
      </div>
      <div class="psyncwrap">
        <span class="pvacbadge" id="pVacBadge" role="status" hidden></span>
        <button type="button" class="syncchip off" id="pSyncChip" data-act="syncopen" title="구글 드라이브 연동 설정"><i></i><span id="pSyncLabel">연동 설정</span></button>
        <button type="button" class="pcloud" id="pCloudBtn" data-act="cloudpush" title="구글 드라이브에 올리기" aria-label="구글 드라이브에 올리기 (1탭)">☁️</button>
      </div>
    </header>
    <main id="pView"></main>
    <nav id="pTabbar" aria-label="폰 컴팩트 메뉴"></nav>
    <div id="pSheetRoot"></div>
    <div id="pToastRoot" aria-live="polite"></div>
  </div>`;
}

function destroyPad() {
  if (P.pad) { try { P.pad.destroy(); } catch (e) { /* 무시 */ } P.pad = null; }
}

export function renderPhone() {
  if (!P._bound) initPhone();
  const shell = document.getElementById('phoneApp');
  if (!shell) return;
  if (!isPhone()) { applyPhoneMode(false); return; }
  applyPhoneMode(true);

  const view = document.getElementById('pView');
  const tabbar = document.getElementById('pTabbar');
  const sheetRoot = document.getElementById('pSheetRoot');
  if (!view || !tabbar || !sheetRoot) return;

  const chip = document.getElementById('pClassChip');
  if (chip) chip.textContent = S.settings.className || '우리 반';
  const ex = document.getElementById('pExChip');
  if (ex) ex.classList.toggle('hidden', !S.settings.sample);
  paintSyncChip();
  paintPhoneVacBadge();

  /* v1.7.3 — 첫 화면 날짜: 오늘이 주말·공휴일·방학·재량휴업일이면 가장 가까운 수업일로 */
  if (!P._dateInit) { P._dateInit = true; P.date = nearestSchoolDay(P.date); }

  const prevScr = view.querySelector('.screen.scroll');
  const keepScr = prevScr ? prevScr.scrollTop : 0;
  const prevList = document.getElementById('attList');
  const keepList = prevList ? prevList.scrollTop : 0;

  tabbar.innerHTML = PHONE_TABS.map(t =>
    `<button class="tab ${P.tab === t.id ? 'on' : ''}" data-act="go" data-tab="${t.id}"><span class="ic">${t.ic}</span>${t.label}</button>`
  ).join('');

  let html = '';
  if (P.tab === 'att') html = screenAtt();
  else if (P.tab === 'counsel') html = screenCounsel();
  else if (P.tab === 'todo') html = screenTodo();
  else if (P.tab === 'notice') html = screenNotice();
  else if (P.tab === 'pw') html = screenPW();
  else html = screenTT();
  view.innerHTML = html;

  const scr = view.querySelector('.screen.scroll');
  if (scr) scr.scrollTop = keepScr;
  const list = document.getElementById('attList');
  if (list) list.scrollTop = keepList;

  destroyPad();
  sheetRoot.innerHTML = sheetHTML();
  if (P.sheet && P.sheet.type === 'edper' && P.ed) {
    const cv = document.getElementById('hwCanvas');
    if (cv) {
      const p = periodsFor(P.date)[P.ed.idx] || {};
      try { P.pad = new PenPad(cv, { strokes: p.strokes || [], readOnly: true }); } catch (e) { /* 무시 */ }
    }
  }
  if (P.tab === 'tt' && !P.sheet) {
    P._ttKey = ttKeyNow();
    paintLunch();
  }
}

/** v1.8.6 — 폰 헤더 방학 디데이 배지 (• 연동됨 알약 바로 앞) — 설정 → 학사일정에서 ON/OFF */
function paintPhoneVacBadge() {
  const el = document.getElementById('pVacBadge');
  if (!el) return;
  const info = S.settings.showVacBadge !== false ? vacBadgeInfo(todayISO()) : null;
  if (!info) { el.hidden = true; el.textContent = ''; el.removeAttribute('title'); return; }
  el.hidden = false;
  el.textContent = info.text;
  el.title = `${info.title} · 설정 → 학사일정에서 끄고 켤 수 있어요`;
  el.setAttribute('aria-label', el.title);
}

/** v1.7.1 — 머리말 구글 드라이브 연동 칩: 설정되면 초록 점 + 연동됨, 아니면 회색 점 + 연동 설정 */
function paintSyncChip() {
  const chip = document.getElementById('pSyncChip');
  if (!chip) return;
  const on = gdriveConfigured();
  chip.classList.toggle('on', on);
  chip.classList.toggle('off', !on);
  const lb = document.getElementById('pSyncLabel');
  if (lb) lb.textContent = on ? '연동됨' : '연동 설정';
  chip.title = on ? '구글 드라이브 연동됨 · 눌러서 설정·지금 동기화' : '구글 드라이브 연동 설정';
}

async function paintLunch() {
  const date = P.date;
  const el = document.getElementById('pLunchMenu');
  if (!el) return;
  if (P.lunchMenu && P.lunchMenu.date === date) { el.textContent = P.lunchMenu.dishes.map(d => d.name).join(' · '); return; }
  const m = await ensureLunch(date);
  if (P.date !== date) return;
  const el2 = document.getElementById('pLunchMenu');
  if (!el2) return;
  el2.textContent = m ? m.dishes.map(d => d.name).join(' · ') : '식단 정보 없음';
}

/** v1.7.6 — 그 날 급식(메뉴 + 알레르기 해당 학생). 이미 불러 둔 날이면 그대로 돌려준다 */
async function ensureLunch(date) {
  if (P.lunchMenu && P.lunchMenu.date === date) return P.lunchMenu;
  let month = null;
  try { month = await loadMonth(date.slice(0, 7), { background: false }); } catch (e) { month = null; }
  const day = month && month.days ? month.days[date] : null;
  if (!day || !Array.isArray(day.dishes) || !day.dishes.length) {
    if (P.date === date) P.lunchMenu = null;
    return null;
  }
  const m = { date, dishes: day.dishes, cal: day.cal || day.calInfo || '', hits: allergyHits(day), byDish: [...dishHits(day).entries()] };
  if (P.date === date) P.lunchMenu = m;
  return m;
}

/** v1.7.6 — 점심 칸을 누르면(행 어디를 눌러도) 알레르기 시트를 연다.
    메뉴를 아직 못 불러왔으면 받은 뒤 시트를 다시 그려 알레르기 학생이 빠지지 않게 한다 */
async function openLunchSheet() {
  const date = P.date;
  const ready = !!(P.lunchMenu && P.lunchMenu.date === date);
  P.sheet = { type: 'lunch' };
  renderPhone();
  if (ready) return;
  await ensureLunch(date);
  if (P.date === date && P.sheet && P.sheet.type === 'lunch') renderPhone();
}

/* ══════════════════ 동작 ══════════════════ */
function paintNoticeBox() {
  const box = document.getElementById('noticeBox');
  if (!box || !P.sheet || P.sheet.type !== 'notice') return;
  box.textContent = noticeTextFor(P.sheet);
}

function updateRowSpec(idx, on) {
  const row = document.querySelector(`#pView .prow2[data-idx="${idx}"] .pl1`);
  if (!row) return;
  const cur = row.querySelector('.pspec');
  if (on && !cur) {
    const subj = row.querySelector('.psubj2');
    if (subj) subj.insertAdjacentElement('afterend', Object.assign(document.createElement('span'), { className: 'pspec', textContent: '전담' }));
  } else if (!on && cur) cur.remove();
}

async function onShellClick(e) {
  const stop = e.target.closest('[data-stop]');
  const el = e.target.closest('[data-act]');
  if (!el) {
    // 안내 문구 카드 본문을 누르면 원문 전체 보기
    const card = e.target.closest('.tpl');
    if (card && card.dataset.tpl) { P.sheet = { type: 'full', key: card.dataset.tpl }; renderPhone(); }
    return;
  }
  const act = el.dataset.act;

  if (act === 'close') {
    if (stop && el.classList.contains('sheet-bg') && e.target !== el) return;
    P.sheet = null; P.ed = null; renderPhone(); return;
  }
  if (act === 'go') { P.tab = el.dataset.tab; P.sheet = null; P.ed = null; renderPhone(); return; }
  if (act === 'daymove') { P.date = stepSchoolDay(P.date, Number(el.dataset.dir) || 1); P.sheet = null; renderPhone(); return; }
  if (act === 'daytoday') { P.date = nearestSchoolDay(todayISO()); P.sheet = null; renderPhone(); return; }

  /* ── 수업 ── */
  if (act === 'editper') {
    const idx = Number(el.dataset.idx);
    const p = periodsFor(P.date)[idx];
    if (!p) return;
    P.ed = {
      idx, no: p.no, subject: p.subject || '과목 미정', page: p.page || '', progress: p.progress || '',
      specialist: isSpecialist(P.date, idx),
    };
    P.sheet = { type: 'edper' };
    renderPhone();
    return;
  }
  if (act === 'edSpec') {
    const ed = P.ed;
    if (!ed) return;
    const next = !ed.specialist;
    ed.specialist = next;
    setSpecialist(P.date, ed.idx, next);
    touch({ silent: true });
    const b = document.getElementById('edSpecBtn');
    if (b) { b.classList.toggle('on', next); b.setAttribute('aria-pressed', next ? 'true' : 'false'); const t = b.querySelector('b'); if (t) t.textContent = next ? 'ON' : 'OFF'; }
    updateRowSpec(ed.idx, next);
    toast(next ? '전담 교과로 켰어요 · 오늘 일지에 반영' : '전담 교과를 껐어요 · 오늘 일지에 반영');
    return;
  }
  /* v1.8.7 — 폰 수업 탭 과목 옆 특별실 배지(＋) → 그날만 특별실 시트 */
  if (act === 'roomopen') {
    const idx = Number(el.dataset.idx);
    const p = periodsFor(P.date)[idx];
    if (!p) return;
    P.ed = null;
    P.sheet = { type: 'room', idx };
    renderPhone();
    return;
  }
  if (act === 'roomset') { applyPhoneRoom(Number(el.dataset.idx), el.dataset.room); return; }
  if (act === 'roomcustom') {
    const inp = document.getElementById('pRoomCustom');
    const v = inp ? inp.value.trim() : '';
    if (!v) { toast('특별실 이름을 적어 주세요'); if (inp) inp.focus(); return; }
    applyPhoneRoom(Number(el.dataset.idx), v);
    return;
  }
  if (act === 'roomclear') { applyPhoneRoom(Number(el.dataset.idx), ''); return; }
  /* 폰에는 설정 창(#modalRoot)이 숨어 있어(폰은 6탭 전용) 규칙 편집은 아이패드·PC 에서 연다 */
  if (act === 'roomrules') { P.sheet = null; P.ed = null; renderPhone(); toast('반복 규칙 관리는 아이패드·PC의 ⚙ 설정 → 학사일정에서 할 수 있어요'); return; }
  if (act === 'edSave') {
    const ed = P.ed;
    if (!ed) return;
    setPeriodField(P.date, ed.idx, 'page', String(ed.page || '').trim());
    setPeriodField(P.date, ed.idx, 'progress', String(ed.progress || '').trim());
    P.sheet = null; P.ed = null;
    touch({ silent: true });
    renderPhone();
    toast(`${ed.no}교시 기록을 저장했어요 · 아이패드에 반영`);
    return;
  }
  if (act === 'lunch') { openLunchSheet(); return; }
  if (act === 'bday') { P.sheet = { type: 'birthday', date: P.date }; renderPhone(); return; }
  if (act === 'eval') { P.sheet = { type: 'eval', date: P.date }; renderPhone(); return; }
  if (act === 'leave') { P.sheet = { type: 'leave' }; renderPhone(); return; }
  /* v1.7.9 — 머리말 ☁️ 1탭 올리기 (연동 설정 시트 안 들어가고 바로 올림, 결과는 토스트) */
  if (act === 'cloudpush') {
    if (!gdriveConfigured()) { toast('연동 설정에서 웹 앱 URL·백업 코드를 먼저 넣어 주세요'); return; }
    const btn = document.getElementById('pCloudBtn');
    if (btn) { btn.disabled = true; btn.classList.add('busy'); }
    try {
      const r = await gdriveSaveNow({ manual: true });
      if (r && r.ok !== false) toast('☁️ 드라이브에 올렸어요');
      else if (r && r.conflict) toast('최신 백업이 있어 덮어쓰기를 막았어요');
      else toast('드라이브에 올리지 못했어요');
    } catch (e) { toast(e.message || '드라이브에 올리지 못했어요'); }
    finally { const b2 = document.getElementById('pCloudBtn'); if (b2) { b2.disabled = false; b2.classList.remove('busy'); } }
    return;
  }

  /* ── 할 일 ── */
  if (act === 'tdone') {
    const id = el.dataset.id, src = el.dataset.src;
    const d = Y().days[src];
    const t = d && Array.isArray(d.todos) ? d.todos.find(x => x.id === id) : null;
    if (t) { t.done = !t.done; d.updatedAt = new Date().toISOString(); touch({ silent: true }); }
    renderPhone();
    return;
  }
  if (act === 'tadd') {
    const txt = String(P.todoText || '').trim();
    if (!txt) { toast('할 일을 적어 주세요'); return; }
    const d = ensureDay(P.date);
    (d.todos = d.todos || []).push({ id: uid('td'), text: txt, due: '', done: false });
    d.updatedAt = new Date().toISOString();
    P.todoText = '';
    touch({ silent: true });
    renderPhone();
    toast('추가했어요 · 아이패드 할 일에 동기화');
    return;
  }

  /* ── 출결 — v1.7.2 도장 방식 (고른 도장을 학생에게 1탭, 같은 도장 한 번 더 → 출석) ── */
  if (act === 'stampset') {
    const k = el.dataset.st;
    if (!STATUS_ORDER.includes(k)) return;
    P.attStamp = k;
    renderPhone();
    toast(`${STATUS_LABEL[k]} 도장 — 학생을 누르면 찍혀요`);
    return;
  }
  if (act === 'stamp' || act === 'stpill') {
    const sid = el.dataset.sid;
    if (!sid) return;
    /* v1.7.4 — 출석인정도 다른 상태와 똑같이: 같은 도장 알약을 다시 누르면 출석으로
       안내 문구 다시 보기는 이름 옆 구체 알약(📌 출석인정 · 🏞 체험학습 …)을 누른다 */
    const stamp = phoneStamp();
    const prev = attendanceOf(P.date)[sid] || {};
    const cur = prev.status || 'present';
    if (stamp !== 'present' && cur === stamp) {          // 같은 도장 한 번 더 → 출석으로 되돌리기
      setAttendance(P.date, sid, 'present', '');
      touch({ silent: true });
      renderPhone();
      toast(`${nameOf(sid)} → 출석`);
      return;
    }
    if (stamp === 'field') { P.sheet = { type: 'chooser', sid }; renderPhone(); return; }
    setAttendance(P.date, sid, stamp, stamp === 'present' ? '' : (prev.reason || ''));
    touch({ silent: true });
    renderPhone();
    return;
  }
  if (act === 'allpresent') {
    allStudents().forEach(s => setAttendance(P.date, s.id, 'present', ''));
    touch({ silent: true });
    renderPhone();
    toast('모두 출석으로 저장했어요');
    return;
  }
  if (act === 'choose') {
    const sid = P.sheet && P.sheet.sid;
    const kind = el.dataset.kind;
    if (!sid) return;
    const prev = attendanceOf(P.date)[sid] || {};
    const reason = (prev.reason && prev.kind === kind) ? prev.reason : defaultReasonForPhone(kind);
    const keepDetail = (prev.status === 'field' && prev.kind === kind) ? (prev.detail || '') : '';
    setAttendance(P.date, sid, 'field', reason, { kind, detail: keepDetail });
    P.notice = null;
    noticeValsFor(sid, kind);
    P.sheet = { type: 'notice', sid, kind };
    touch({ silent: true });
    renderPhone();
    return;
  }
  if (act === 'notice') {
    openNoticeFor(el.dataset.sid);
    return;
  }
  if (act === 'copynotice') {
    const sh = P.sheet;
    if (sh && sh.type === 'notice') {
      const key = keyOfKind(sh.kind) || '';
      const ok = await copyText(noticeTextFor(sh));
      toast(ok ? `복사했어요 · ${NOTICE_SUB[key] || '출석인정'} 안내 문구` : '복사하지 못했어요');
    }
    return;
  }
  if (act === 'doc') {
    toggleDoc(P.date, el.dataset.sid);
    touch({ silent: true });
    renderPhone();
    return;
  }
  if (act === 'reason') {
    const sid = el.dataset.sid;
    P.sheet = { type: 'reason', sid, value: attReason(P.date, sid) };
    renderPhone();
    return;
  }
  if (act === 'rsnSave') {
    const sh = P.sheet;
    if (!sh || sh.type !== 'reason') return;
    const stt = attStatus(P.date, sh.sid) || 'present';
    const prev = attendanceOf(P.date)[sh.sid] || {};
    if (stt === 'field') setAttendance(P.date, sh.sid, 'field', String(sh.value || '').trim(), { kind: prev.kind || '' });
    else setAttendance(P.date, sh.sid, stt, String(sh.value || '').trim());
    P.sheet = null;
    touch({ silent: true });
    renderPhone();
    toast('사유를 저장했어요');
    return;
  }

  /* ── 상담 ── */
  if (act === 'ctype') { P.counsel.type = el.dataset.type; renderPhone(); return; }
  if (act === 'csave') {
    const sid = P.counsel.sid;
    const memo = String(P.counsel.memo || '').trim();
    if (!sid) { toast('학생을 골라 주세요'); return; }
    if (!memo) { toast('메모를 적어 주세요'); return; }
    const type = P.counsel.type;
    const rec = {
      id: uid('cs'), studentId: sid, date: todayISO() + 'T' + nowHHMM(),
      target: type === 'obs' ? 'student' : 'parent',
      form: type === 'phone' ? 'phone' : type === 'text' ? 'text' : null,
      topic: 'life', pinned: false, fields: null,
      summary: memo, memoText: memo,
      followups: [], strokes: [], photos: [],
      type: type === 'obs' ? 'behavior' : 'parent', via: type,
      done: false, createdAt: new Date().toISOString(),
    };
    Y().counsel.push(rec);
    P.counsel.memo = '';
    touch({ silent: true });
    renderPhone();
    toast(`저장했어요 · ${nameOf(sid)} ${CTYPE[type].ko} · 아이패드 상담 탭에 동기화`);
    return;
  }

  /* ── 안내 문구 ── */
  if (act === 'copytpl' || act === 'copyfull') {
    const key = el.dataset.key;
    const given = String(P.noticeName || '').trim();
    const tpl = allNoticeTemplates().find(t => t.key === key);
    const ok = await copyText(phoneNoticeText(key, given));
    toast(ok ? `복사했어요 · ${tpl ? tpl.label : '안내 문구'}` : '복사하지 못했어요');
    return;
  }

  /* ── 구글 드라이브 연동 시트 ── */
  if (act === 'syncopen') { P.sheet = { type: 'sync' }; renderPhone(); return; }
  if (act === 'syncsave' || act === 'syncpush' || act === 'syncpull') {
    const urlEl = document.getElementById('syUrl');
    const codeEl = document.getElementById('syCode');
    const stEl = document.getElementById('syStatus');
    if (urlEl || codeEl) {
      gdriveSetCfg({ url: (urlEl ? urlEl.value : '').trim(), code: (codeEl ? codeEl.value : '').trim() });
      gdriveStartAuto();
      paintSyncChip();
    }
    const setStat = txt => { const el = document.getElementById('syStatus'); if (el) { el.textContent = txt; el.classList.toggle('on', gdriveConfigured()); } };
    if (!gdriveConfigured()) { toast('웹 앱 URL과 백업 코드를 먼저 넣어 주세요'); setStat(gdriveStatusText()); return; }
    if (act === 'syncsave') {
      setStat(gdriveStatusText());
      toast('구글 드라이브 연동 설정을 저장했어요');
      return;
    }
    if (act === 'syncpush') {
      setStat('드라이브에 올리는 중…');
      try {
        const r = await gdriveSaveNow({ manual: true });
        setStat(gdriveStatusText());
        toast(r && r.ok !== false ? '☁️ 드라이브에 올렸어요' : '드라이브에 올리지 못했어요');
      } catch (e) { setStat(gdriveStatusText()); toast(e.message || '드라이브에 올리지 못했어요'); }
      return;
    }
    if (act === 'syncpull') {
      setStat('드라이브에서 불러오는 중…');
      try {
        await gdrivePullLatest({ withSafety: true });
        paintSyncChip();
        renderPhone();
        const el = document.getElementById('syStatus');
        if (el) el.textContent = gdriveStatusText();
        toast('☁️ 드라이브에서 불러왔어요');
      } catch (e) { setStat('드라이브에서 불러오지 못했어요 — ' + (e.message || e)); toast(e.message || '드라이브에서 불러오지 못했어요'); }
      return;
    }
  }

  /* ── 비번 ── */
  if (act === 'pwreveal') { P.reveal[el.dataset.id] = !P.reveal[el.dataset.id]; renderPhone(); return; }
  if (act === 'pwcopy') {
    const it = infos().find(x => x.id === el.dataset.id);
    if (!it) return;
    const ok = await copyText(String(it.value || ''));
    toast(ok ? `복사했어요 · ${it.label}` : '복사하지 못했어요');
    return;
  }
}

/* v1.8.7 — 폰 그날만 특별실 바꾸기: 그 날짜·그 교시에만 적용(다른 날·요일 기본 시간표·반복 규칙 그대로) */
function applyPhoneRoom(idx, name) {
  const p = periodsFor(P.date)[idx];
  if (!p) return;
  const v = String(name == null ? '' : name).trim();
  const after = setDayRoom(P.date, p.no, v);
  P.sheet = null; P.ed = null;
  touch({ silent: true });
  renderPhone();
  roomChangeToast(p.no, v, after);
}

function onShellInput(e) {
  const t = e.target;
  if (!t || !t.id) return;
  if (t.id === 'counselMemo') { P.counsel.memo = t.value; return; }
  if (t.id === 'pCounselStudent') {
    if (e.type !== 'change') return;
    const s = studentById(t.value);
    P.counsel.sid = s ? s.id : null;
    return;
  }
  if (t.id === 'todoAdd') { P.todoText = t.value; return; }
  if (t.id === 'edPage' && P.ed) { P.ed.page = t.value; return; }
  if (t.id === 'edProg' && P.ed) { P.ed.progress = t.value; return; }
  const nv = P.notice;
  if (t.id === 'ntDest' && nv) { nv.dest = t.value; setAttDetail(P.date, nv.sid, t.value); touch({ silent: true }); paintNoticeBox(); return; }
  if (t.id === 'ntAccum' && nv) {
    nv.accum = t.value;
    const auto = phoneAccumFor(nv.sid, nv.from, nv.to);
    nv.accumAuto = !auto ? true : (t.value.trim() === auto || t.value.trim() === auto.replace(/일$/, ''));
    paintNoticeBox();
    return;
  }
  if (t.id === 'rsnInput' && P.sheet && P.sheet.type === 'reason') { P.sheet.value = t.value; return; }
  if (t.id === 'ntDate' && nv) { nv.date = t.value; paintNoticeBox(); return; }
  if (t.id === 'ntReason' && nv) { nv.reason = t.value; setAttDetail(P.date, nv.sid, t.value); touch({ silent: true }); paintNoticeBox(); return; }
  if (t.id === 'ntIllness' && nv) { nv.illness = t.value; setAttDetail(P.date, nv.sid, t.value); touch({ silent: true }); paintNoticeBox(); return; }
  if (t.id === 'ntFrom' && nv) {
    nv.from = t.value;
    if (nv.key === 'field') syncPhoneAccum();
    paintNoticeBox();
    return;
  }
  if (t.id === 'ntTo' && nv) {
    nv.to = t.value;
    if (nv.key === 'field') syncPhoneAccum();
    paintNoticeBox();
    return;
  }
  /* 이름 입력칸은 'input' 만, 학생 고르기는 'change' 만 받는다
     (입력칸이 포커스를 잃을 때 나는 change 가 드롭다운에서 고른 이름을 덮어쓰지 않게) */
  if (t.id === 'pNtName') {
    if (e.type !== 'input') return;
    P.noticeName = t.value;
    paintPhoneNoticeCards();
    return;
  }
  if (t.id === 'pNtStudent') {
    if (e.type !== 'change') return;
    const s = studentById(t.value);
    P.pickSid = s ? s.id : null;
    if (s) P.noticeName = stripSurname(s.name);
    renderPhone();
    return;
  }
}

/** 체험학습 기간이 바뀌면 누적 사용 기간을 자동으로 다시 채운다 (직접 고친 뒤에는 두 손 뗀다) */
function syncPhoneAccum() {
  const nv = P.notice;
  if (!nv || !nv.accumAuto) return;
  nv.accum = phoneAccumFor(nv.sid, nv.from, nv.to);
  const el = document.getElementById('ntAccum');
  if (el) el.value = nv.accum;
}

/** 안내 탭 — 이름이 바뀌면 카드 본문만 다시 그린다 (입력 포커스 유지) */
function paintPhoneNoticeCards() {
  const given = String(P.noticeName || '').trim();
  document.querySelectorAll('#pView .tpl[data-tpl]').forEach(card => {
    const body = card.querySelector('.tpl-body');
    if (body) body.textContent = phoneNoticeText(card.dataset.tpl, given);
  });
}

export function initPhone() {
  if (P._bound) return;
  const shell = document.getElementById('phoneApp');
  if (!shell) return;
  P._bound = true;
  shell.innerHTML = shellHTML();
  shell.addEventListener('click', onShellClick);
  shell.addEventListener('input', onShellInput);
  shell.addEventListener('change', onShellInput);
  /* v1.7.6 — 비번(정보) 탭 ≡ 손잡이로 항목 순서 바꾸기 (infos 배열에 저장 → 아이패드에도 반영) */
  const pv = document.getElementById('pView');
  if (pv) attachInfoReorder(pv, {
    onReorder: (ids) => {
      reorderInfos(ids);
      touch({ silent: true });
      renderPhone();
      toast('순서를 바꿨어요 · 아이패드에도 반영');
    },
  });
  shell.addEventListener('keydown', e => {
    if (e.target && e.target.id === 'todoAdd' && e.key === 'Enter') { e.preventDefault(); const b = shell.querySelector('[data-act="tadd"]'); if (b) b.click(); }
    if (e.target && e.target.id === 'pRoomCustom' && e.key === 'Enter') { e.preventDefault(); const b = shell.querySelector('[data-act="roomcustom"]'); if (b) b.click(); }
    /* 키보드로 특별실 배지(＋)를 고른 경우 — Enter/Space 로 시트 열기 */
    if (e.target && e.target.dataset && e.target.dataset.act === 'roomopen' && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.target.click(); }
  });
  // 시간이 지나 지금/다음 수업이 바뀌면 띠만 다시 그린다
  setInterval(() => {
    if (document.hidden) return;                       // v1.8.2 — 배터리: 백그라운드에선 건너뛴다
    if (!document.body.classList.contains('phone-mode')) return;
    if (P.tab !== 'tt' || P.sheet) return;
    if (P.date !== todayISO()) return;
    if (ttKeyNow() !== P._ttKey) renderPhone();
  }, 20000);
}

/* 검증용 훅 */
export function phoneState() { return P; }
export function phoneOpenTab(tab) { if (PHONE_TABS.some(t => t.id === tab)) { P.tab = tab; P.sheet = null; renderPhone(); } }
