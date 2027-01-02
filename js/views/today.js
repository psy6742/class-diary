/* ══════════════════════════════════════════════════════════════
   views/today.js — ① 오늘 일지 (v1.4)
   · 날짜 띠: 상태 문구·달력 이모티콘 없이 날짜 + 미세먼지
   · 1줄: 출결 현황 · 오늘 일정 · 할 일 · 알림장 (4열, 컴팩트)
   · 2줄: 오늘 시간표 & 진도(과목·쪽수·진도 한 줄 · 점심 · 하교) · 수업 필기
   ══════════════════════════════════════════════════════════════ */
import {
  S, Y, students, studentById, dayOf, ensureDay, periodsFor, saveDay,
  attendanceStats, attStatus, attReason, setAttendance, addEvent, eventsOn, touch,
  ATT, isCustomTimetable, flushNow, holidayOn, isVacation,
  ensurePeriod, setPeriodField, lifeNotesOf, addLifeNote, updateLifeNote, removeLifeNote,
  addStudentLifeMemo, leaveCounts, quarterOf, LEAVE_DESTS, wdKoOf, birthdaysOn, birthdayMarksOn,
  evalAlertsOn, evalPeriodOf, evalWhenLabel, evalCriteriaOf, evalLevelsFor, evalKindOf, students as _students,
  nextClassDay, prevClassDay, upcomingClassDay,
  isPlaygroundPeriod, playgroundNos, setDayPlayground, clearDayPlayground, afterSubjectCounts,
  isSpecialist, setSpecialist, specialRoomOn, roomBadgeText, roomIcon, lunchRunOn,
  dayRoomOverride, clearDayRooms,
} from '../store.js';
import { openRoomPop, closeRoomPop } from '../room-pop.js';
import { app } from '../runtime.js';
import {
  esc, korDate, wdName, todayISO, minutesOf, nowMinutes, nowHHMM,
  subjectClass, isWeekend, pad2, uid, shortMD, addDaysISO
} from '../util.js';
import { openModal, toast, onClick, confirmDlg, promptDlg, copyText, openDatePicker } from '../ui.js';
import { PenPad, PEN_COLORS, penOnlyPref, setPenOnlyPref } from '../pen.js';
import { hasGeminiKey, recognizeHandwriting } from '../gemini.js';
import { listDay, isConfigured as calConfigured, hasCalendar, addToGoogle, eventTimeLabel } from '../gcal.js';
import { airHTML, airIsBad, airBadLabel, airBadShort } from '../air.js';
import { loadMonth, allergyHits } from '../meal.js';
import { openLunchPop } from './meal.js';
import { openItemForm } from './checklist.js';
import { openFieldKindChooser, openNoticePopup, defaultReasonOf } from '../notice-ui.js';
import { fitTodayTimetable, refitWhenFonts } from '../textfit.js';

/** v1.4.2 — 설정의 '하교 기능 사용' (기본 켜짐) */
function leaveEnabled() { return S.settings.leaveEnabled !== false; }

const penState = { tool: 'pen', color: PEN_COLORS[0], penOnly: penOnlyPref() };   // v1.8.1 — 🖐 펜 전용 기본 ON
const EVAL_TIER = {
  today: { ic: '📝', label: '오늘 평가', title: '오늘 하는 평가' },
  soon: { ic: '📢', label: '평가 예고', title: '1주 전 평가 예고' },
  check: { ic: '🗓️', label: '평가 시기 확인', title: '평가 시기 2주 전 — 실제 날짜를 정해 주세요' },
};
let livePad = null;      // 지금 살아 있는 필기판 (부분 갱신 때 정리)
let livePadFlush = null; // v1.8.4 — 부분 갱신으로 판을 버리기 전에 대기 중인 획을 즉시 저장
let liveLifePad = null;  // v1.8.8 — 생활 메모 손글씨 판
let lifePickState = { date: null, ids: new Set() };   // v1.8.11 — 생활 메모 학생 선택(다중, 그 날짜 메모에만)
let lifePickPop = null;                                // v1.8.11 — 학생 선택 팝오버

export function periodStatus(date) {
  if (isVacation(date)) return '방학';
  const h = holidayOn(date);
  if (h) return h.name || '공휴일';
  if (isWeekend(date)) return '주말';
  const ps = periodsFor(date);
  if (date !== todayISO()) return ps.length ? `${ps.length}교시` : '시간표 없음';
  const now = nowMinutes();
  for (const p of ps) {
    const s = minutesOf(p.start), e = minutesOf(p.end);
    if (s != null && e != null && now >= s && now < e) return `${p.no}교시 진행 중`;
  }
  if (ps.length && minutesOf(ps[0].start) != null && now < minutesOf(ps[0].start)) return '수업 전';
  const last = ps[ps.length - 1];
  if (last && minutesOf(last.end) != null && now >= minutesOf(last.end)) return '수업 종료';
  return ps.length ? '쉬는 시간' : '시간표 없음';
}

/** 수업이 없는 날(주말·공휴일·방학)인가 */
function offDayOf(date) {
  const h = holidayOn(date);
  if (h) return { ko: h.name || '공휴일', kind: 'holiday' };
  if (isVacation(date)) return { ko: '방학', kind: 'vac' };
  if (isWeekend(date)) return { ko: '주말', kind: 'weekend' };
  return null;
}

function currentPeriodIdx(date, ps) {
  if (date !== todayISO()) return 0;
  const now = nowMinutes();
  for (let i = 0; i < ps.length; i++) {
    const s = minutesOf(ps[i].start), e = minutesOf(ps[i].end);
    if (s != null && e != null && now >= s && now < e) return i;
  }
  return 0;
}

function legacyMemo(date) {
  const d = dayOf(date);
  return !!(d && d.memo && Array.isArray(d.memo.strokes) && d.memo.strokes.length);
}

function normState(date) {
  const ps = periodsFor(date);
  if (app.memoMode !== 'life') app.memoMode = 'pen';
  if (offDayOf(date)) { app.selPeriod = -1; return ps; }   // 주말·공휴일·방학 — 한 장 메모
  if (app.selPeriod == null || app.selPeriod === undefined) app.selPeriod = currentPeriodIdx(date, ps);
  if (app.selPeriod < 0 && !legacyMemo(date)) app.selPeriod = currentPeriodIdx(date, ps);
  if (app.selPeriod >= ps.length) app.selPeriod = Math.max(0, ps.length - 1);
  if (!ps.length) app.selPeriod = -1;
  return ps;
}

export function renderToday(root) {
  const date = app.date;
  normState(date);
  closeLifePickPop();   // v1.8.11 — 화면을 다시 그리면 학생 선택 팝오버는 정리
  root.innerHTML = `
    <div class="view v13today v14today">
      ${dayBarHTML(date)}
      <div class="rowfour">
        ${attendanceCardHTML(date)}
        ${eventsCardHTML(date)}
        ${todoCardHTML(date)}
        ${noticeCardHTML(date)}
      </div>
      <div class="rowtwo">
        ${timetableCardHTML(date)}
        ${memoCardHTML(date)}
      </div>
    </div>`;

  wireDayBar(root, date);
  wireAttendance(root, date);
  wireEvents(root, date);
  wireTodos(root, date);
  wireNotice(root, date);
  wireTimetable(root, date);
  wireMemo(root, date);
  paintGcal(root, date);
  paintLunch(root, date);
  /* v1.8.3 — 긴 한 줄 진도(2줄 자동 축소)·쪽수 ‘/’ 줄바꿈 맞춤 */
  fitTodayTimetable(root);
  refitWhenFonts(root, () => fitTodayTimetable(root));
}

/* ───────── 날짜 띠 — 상태 문구·달력 이모티콘 없음 · v1.7.9 생일 배지 · v1.8.0 평가 알약 ─────────
   ※ 알약(생일·평가)이 뜨는 날과 안 뜨는 날의 띠 두께가 달라지면 아래 시간표 칸 높이가
     함께 변한다. 띠 높이를 고정(min-height)하고 알약 높이를 띠 안에 맞춘다. */
function bdayBadgeHTML(date) {
  const marks = birthdayMarksOn(date);
  if (!marks.length) return '';
  const label = m => m.moved
    ? `${m.student.name} (${Number(m.birthDate.slice(5, 7))}/${Number(m.birthDate.slice(8, 10))})`
    : m.student.name;
  const tip = marks.map(m => `${m.student.num}번 ${m.student.name} (${m.student.birth || ''}${m.moved ? ' · 쉬는 날 생일 → 직전 등교일에 표시' : ''})`).join(' · ');
  return `<span class="bday-badge" title="${esc(tip)}">🎉 ${esc(marks.map(label).join(' · '))}</span>`;
}

function dayBarHTML(date) {
  const off = offDayOf(date);
  const badge = off ? `<span class="pill ${off.kind === 'vac' ? 'blue' : 'coral'}">${esc(off.ko)}</span>` : '';
  const bday = bdayBadgeHTML(date);
  const alerts = evalAlertsOn(date);
  const cnt = { today: 0, soon: 0, check: 0 };
  alerts.forEach(a => { if (cnt[a.phase] != null) cnt[a.phase]++; });
  const ebadges = ['today', 'soon', 'check'].filter(p => cnt[p]).map(p => {
    const t = EVAL_TIER[p];
    const n = cnt[p];
    return `<button type="button" class="eval-badge tier-${p}" data-evalalert="${p}" title="${esc(t.title)} ${n}건 — 눌러서 과목·단원·시기·성취기준 확인">${t.ic} ${esc(t.label)}${p === 'soon' ? ' ' + n : ' ' + n}</button>`;
  }).join('');
  return `<div class="daybar">
    <div class="nav">
      <button data-nav="-1" title="이전 날 (←)">◀</button>
      <button data-nav="1" title="다음 날 (→)">▶</button>
    </div>
    <div class="datetitle">${korDate(date, false)} <span class="wd">${wdName(date)}요일</span> ${badge}</div>
    <button class="todaybtn" data-today="1">오늘</button>
    ${ebadges}
    ${bday}
    <div class="push"></div>
    ${airHTML()}
  </div>`;
}

/* 📝 평가 알약 → 과목·단원·시기·성취기준·단계별 기준 팝업 (v1.8.1 — 3단계 색·형태) */
function openEvalAlertPop(date) {
  const alerts = evalAlertsOn(date);
  const rows = alerts.map(a => {
    const e = a.e;
    const kind = evalKindOf(e);
    const levels = evalLevelsFor(e);
    const crit = evalCriteriaOf(e);
    const critRows = (kind !== 'record' && levels.length)
      ? levels.filter(l => crit[l.ko]).map(l => `<div class="eal-crit"><b>${esc(l.mark)}${l.mark === l.ko ? '' : ' ' + esc(l.ko)}</b> ${esc(crit[l.ko])}</div>`).join('')
      : '';
    const tier = EVAL_TIER[a.phase] || EVAL_TIER.check;
    const phase = a.phase === 'today'
      ? `<span class="evalpill tier-today">📝 오늘 평가</span>`
      : a.phase === 'soon'
        ? `<span class="evalpill tier-soon">📢 평가 예고 · ${a.dday}일 뒤</span>`
        : `<span class="evalpill tier-check">🗓️ 평가 시기 확인 · ${a.dday}일 뒤 시작</span>`;
    const whenLine = a.phase === 'check'
      ? `🗓 시기 <b>${esc(evalWhenLabel(e))}</b> · 아직 날짜 미정 — 실제 날짜를 정하면 1주 전에 📢 예고로 알려 드려요`
      : `📅 평가일 <b>${esc(a.dateISO ? `${Number(a.dateISO.slice(5, 7))}월 ${Number(a.dateISO.slice(8, 10))}일` : evalWhenLabel(e))}</b>`;
    return `<div class="eal-row tier-${a.phase}">
      <div class="eal-hd"><span class="evtag ${e.type === '수행' ? 'perf' : 'unit'}">${e.type === '수행' ? '수행' : '단원'}</span><b>${esc(e.subject)}</b><span class="eal-ti">${esc(e.title)}</span><span class="push"></span>${phase}</div>
      <div class="eal-meta">${whenLine}${e.unit ? ` · 단원 ${esc(e.unit)}` : ''}</div>
      ${e.standard ? `<div class="eal-std"><span>성취기준</span> ${esc(e.standard)}</div>` : ''}
      ${critRows ? `<div class="eal-crits">${critRows}</div>` : ''}
    </div>`;
  }).join('');
  const cnt = { today: 0, soon: 0, check: 0 };
  alerts.forEach(a => { if (cnt[a.phase] != null) cnt[a.phase]++; });
  const sub = `${korDate(date)} · 오늘 평가 ${cnt.today} · 1주 전 평가 예고 ${cnt.soon} · 2주 전 평가 시기 확인 ${cnt.check}`;
  openModal({
    key: 'evalAlert', title: '📝 평가 알림', sub,
    body: `<div class="eallist">${rows || '<div class="small">예정된 평가가 없습니다</div>'}</div>`,
    footer: `<button class="btn soft" data-a="cancel">닫기</button><div class="push"><button class="btn primary" data-a="go">📝 평가 탭 열기</button></div>`,
    onMount: ({ el, close }) => {
      el.querySelector('[data-a=cancel]').onclick = close;
      el.querySelector('[data-a=go]').onclick = () => { close(); if (alerts[0]) app.evalId = alerts[0].e.id; app.go('evaluation'); };
    }
  });
}

function wireDayBar(root, date) {
  root.querySelectorAll('[data-nav]').forEach(b => b.onclick = () => {
    // v1.4-2 — 주말·공휴일·방학·자율휴업일처럼 수업 없는 날은 건너뛴다
    const dir = Number(b.dataset.nav);
    app.date = dir > 0 ? nextClassDay(app.date) : prevClassDay(app.date);
    app.selPeriod = null;
    app.render();
  });
  root.querySelectorAll('[data-evalalert]').forEach(ev => ev.onclick = () => openEvalAlertPop(date));
  const t = root.querySelector('[data-today]');
  if (t) t.onclick = () => {
    const today = todayISO();
    const d = upcomingClassDay(today);
    app.date = d;
    app.selPeriod = null;
    app.render();
    if (d !== today) toast(`오늘(${shortMD(today)} ${wdName(today)})은 수업이 없어 가장 가까운 수업일 ${shortMD(d)}(${wdName(d)}) 일지를 열었습니다`);
  };
}

/* ───────── 1-1 출결 현황 (컴팩트) ───────── */
function attendanceCardHTML(date) {
  const st = attendanceStats(date);
  const list = students();
  const away = list.filter(s => attStatus(date, s.id) !== 'present');
  const MAX = 2;
  const chips = away.slice(0, MAX).map(s => {
    const status = attStatus(date, s.id);
    const cls = ATT[status].cls;
    return `<button class="chip ${cls}" data-unset="${s.id}" title="누르면 출석으로 되돌립니다">
      <span class="dot"></span><span class="who">${esc(s.name)}</span>
      <span class="why">${esc(status === 'field' ? '인정' : ATT[status].ko)}</span>
      <span class="x">×</span></button>`;
  }).join('');
  const more = away.length > MAX ? `<span class="chip more" title="${esc(away.slice(MAX).map(s => s.name).join(', '))}">+${away.length - MAX}명</span>` : '';
  return `<section class="card c13" id="attCard">
    <div class="card-hd"><h2>👥 출결 현황</h2><span class="sub">마감 09:00</span></div>
    <div class="card-bd">
      <div class="stats">
        <div class="stat" data-stat="all"><div class="n">${st.total}</div><div class="l">재적</div></div>
        <div class="stat" data-stat="all"><div class="n att">${st.present}</div><div class="l">출석</div></div>
        <div class="stat" data-stat="all"><div class="n abs">${st.absent}</div><div class="l">결석</div></div>
        <div class="stat" data-stat="all"><div class="n fld">${st.field}</div><div class="l">인정</div></div>
      </div>
      <div class="chips">
        ${chips}${more}
        ${away.length ? '' : `<span class="small">${st.total ? '모두 출석' : '학생정보에 학생을 먼저 등록해 주세요'}</span>`}
      </div>
      <div class="att-meta"><span>지각 ${st.late} · 조퇴 ${st.early}</span><button class="btn sm soft" data-goatt="1">월별 보기 →</button></div>
    </div>
    <div class="card-ft"><button class="addline" data-attcheck="1">+ 학생 출결 체크</button></div>
  </section>`;
}

function wireAttendance(root, date) {
  const card = root.querySelector('#attCard');
  if (!card) return;
  onClick(card, '[data-stat]', () => openAttendanceSheet(date));
  onClick(card, '[data-unset]', (e, b) => {
    setAttendance(date, b.dataset.unset, 'present', '');
    touch();
  });
  onClick(card, '[data-goatt]', () => { app.attDate = date; app.attYM = date.slice(0, 7); app.go('attendance'); });
  onClick(card, '[data-attcheck]', () => openAttendanceSheet(date));
}

export function openAttendanceSheet(date) {
  const list = students();
  const body = `<div class="small" style="margin-bottom:8px">${esc(korDate(date))} · 학생을 눌러 상태를 바꾸고, 결석·지각·조퇴·출석인정에는 사유를 적어 두세요.</div>
    <div id="attRows">
      ${list.map(s => {
    const st = attStatus(date, s.id);
    return `<div class="att-row" data-row="${s.id}">
          <div class="nm"><span class="no">${s.num}</span>${esc(s.name)}</div>
          <div class="seg mini" data-seg="${s.id}">
            ${['present', 'absent', 'late', 'early', 'field'].map(k => `<button data-st="${k}" class="${st === k ? 'on' : ''}">${ATT[k].ko}</button>`).join('')}
          </div>
          <input type="text" data-reason="${s.id}" placeholder="사유" value="${esc(attReason(date, s.id))}" ${st === 'present' ? 'disabled' : ''}>
        </div>`;
  }).join('')}
    </div>
    <div class="row" style="margin-top:10px">
      <button class="btn sm soft" id="allPresent">모두 출석으로</button>
      <span class="small" style="margin-left:auto">출결 탭에서 한 달 현황을 볼 수 있습니다</span>
    </div>`;
  openModal({
    title: '학생 출결 체크', sub: korDate(date), body, size: 'wide', key: 'attSheet',
    onClose: () => { app.render(); },
    footer: `<span class="small">바꾸는 즉시 저장됩니다</span><div class="push"><button class="btn primary" data-a="done">확인</button></div>`,
    onMount: ({ el, close }) => {
      const rows = el.querySelector('#attRows');
      rows.addEventListener('click', e => {
        const b = e.target.closest('[data-st]');
        if (!b) return;
        const wrap = b.closest('[data-seg]');
        const sid = wrap.dataset.seg;
        const status = b.dataset.st;
        const reason = rows.querySelector(`[data-reason="${sid}"]`);
        if (status === 'field') {
          /* v1.7.0 — 출석인정(체험학습·경조사·법정감염병)을 고르면 학부모 안내 문구 팝업이 바로 뜬다 */
          openFieldKindChooser({
            name: (studentById(sid) || {}).name || '',
            onPick: kind => {
              const defReason = defaultReasonOf(kind);
              const rsn = reason.value.trim() || defReason;
              setAttendance(date, sid, 'field', rsn, { kind });
              wrap.querySelectorAll('[data-st]').forEach(x => x.classList.toggle('on', x === b));
              wrap.querySelectorAll('[data-st]').forEach(x => x.classList.remove('abs', 'fld', 'lat'));
              b.classList.add('fld');
              reason.disabled = false;
              reason.value = rsn;
              touch({ silent: true });
              openNoticePopup({ name: (studentById(sid) || {}).name || '', kind, date, studentId: sid });
            }
          });
          return;
        }
        setAttendance(date, sid, status, reason.value.trim());
        wrap.querySelectorAll('[data-st]').forEach(x => x.classList.toggle('on', x === b));
        reason.disabled = status === 'present';
        if (status === 'present') reason.value = '';
        touch({ silent: true });
      });
      rows.addEventListener('input', e => {
        const inp = e.target.closest('[data-reason]');
        if (!inp) return;
        const sid = inp.dataset.reason;
        setAttendance(date, sid, attStatus(date, sid), inp.value);
        touch({ silent: true });
      });
      el.querySelector('#allPresent').onclick = () => {
        students().forEach(s => setAttendance(date, s.id, 'present', ''));
        touch({ silent: true });
        close();
        app.render();
      };
      el.querySelector('[data-a=done]').onclick = () => close();
    }
  });
}

/* ───────── 1-2 오늘 일정 ───────── */
function eventsCardHTML(date) {
  return `<section class="card c13" id="evCard">
    <div class="card-hd"><h2>🗓 오늘 일정</h2><span class="sub" id="gcalSub">${hasCalendar() ? '불러오는 중…' : '캘린더 연결 전'}</span></div>
    <div class="card-bd">
      <div class="evlist" id="evList"></div>
    </div>
    <div class="card-ft"><button class="addline" data-addgc="1">+ 일정 추가</button></div>
  </section>`;
}

function wireEvents(root, date) {
  const card = root.querySelector('#evCard');
  if (!card) return;
  onClick(card, '[data-addgc]', () => openAddEvent(date));
  paintLocalEvents(root, date);
}

function paintLocalEvents(root, date) {
  const box = root.querySelector('#evList');
  if (!box) return;
  const local = eventsOn(date);
  box.innerHTML = local.length ? local.map(evRowLocal).join('')
    : `<div class="empty" id="gcLoading">${hasCalendar() ? '불러오는 중…' : '적어 둔 일정이 없습니다'}</div>`;
}

function evRowLocal(e) {
  const k = ({ school: '학사', work: '업무', due: '마감', counsel: '상담' })[e.kind] || '';
  return `<div class="evrow"><span class="t${e.time ? '' : ' all'}">${esc(e.time || '종일')}</span><span class="ti">${esc(e.title)}</span><span class="k">${esc(k)}</span></div>`;
}
export function evRowGcal(e) {
  const name = e.calendarName || '';
  const cls = name === '학사일정' ? 'sch' : name === '업무' ? 'wrk' : '';
  return `<div class="evrow" title="${esc(name ? name + ' 캘린더' : '구글 캘린더')}"><span class="t${e.allDay ? ' all' : ''}">${esc(eventTimeLabel(e))}</span><span class="ti">${esc(e.title)}</span>${name ? `<span class="k ${cls}">${esc(name)}</span>` : ''}</div>`;
}

/* 구글 캘린더 — 날짜별 캐시(gcal.js)라 다시 그려도 재조회하지 않는다 */
function paintGcal(root, date) {
  const box = root.querySelector('#evList');
  const sub = root.querySelector('#gcalSub');
  if (!box || !hasCalendar()) return;
  listDay(date).then(r => {
    if (!box.isConnected) return;
    if (!r) return;
    if (!r.ok) {
      if (sub) sub.textContent = '연결 오류';
      if (!box.querySelector('.evrow')) box.innerHTML = `<div class="empty" style="color:var(--t-coral-tx)">캘린더를 읽지 못했습니다 · ${esc(r.error || '')}</div>`;
      return;
    }
    const local = eventsOn(date);
    const gc = r.events || [];
    if (sub) sub.textContent = gc.length ? `구글 ${gc.length}건` : '일정 없음';
    box.innerHTML = local.length || gc.length
      ? local.map(evRowLocal).join('') + gc.map(evRowGcal).join('')
      : '<div class="empty">오늘은 일정이 없습니다</div>';
  });
}

function openAddEvent(date) {
  const body = `
    <div class="field"><label>일정 이름</label><input type="text" id="ev-title" placeholder="예: 동학년 협의회"></div>
    <div class="frow three">
      <div class="field"><label>종류</label><select id="ev-kind">
        <option value="work">업무</option><option value="school">학사일정</option><option value="due">마감</option>
      </select></div>
      <div class="field"><label>시작</label><input type="time" id="ev-start" value="15:20"></div>
      <div class="field"><label>끝</label><input type="time" id="ev-end"></div>
    </div>
    <div class="field"><label>메모</label><input type="text" id="ev-desc" placeholder="장소·준비물 (선택)"></div>
    <label class="checkline"><input type="checkbox" id="ev-gcal" ${calConfigured() ? 'checked' : 'disabled'}> 구글 캘린더 <b>업무</b>에도 함께 넣기</label>
    ${calConfigured() ? '<div class="small" style="margin-top:4px">학급일지에는 업무·학사일정으로 남고, 구글 캘린더에는 업무 캘린더에 들어갑니다.</div>' : '<div class="small" style="margin-top:4px">구글 캘린더를 연결하면 이 일정이 캘린더에도 들어갑니다.</div>'}`;
  openModal({
    title: '일정 추가', sub: korDate(date), body, key: 'addEvent',
    footer: `<button class="btn soft" data-a="cancel">취소</button><div class="push"><button class="btn primary" data-a="save">저장</button></div>`,
    onMount: ({ el, close }) => {
      el.querySelector('[data-a=cancel]').onclick = close;
      el.querySelector('[data-a=save]').onclick = async () => {
        const title = el.querySelector('#ev-title').value.trim();
        if (!title) { toast('일정 이름을 적어 주세요', 'err'); return; }
        const start = el.querySelector('#ev-start').value;
        const end = el.querySelector('#ev-end').value;
        const kind = el.querySelector('#ev-kind').value;
        const desc = el.querySelector('#ev-desc').value.trim();
        addEvent({ date, title, kind, time: start, end, desc });
        touch();
        close();
        app.render();
        toast('일정을 저장했습니다');
        if (el.querySelector('#ev-gcal').checked) {
          const r = await addToGoogle({ title, date, start, end, desc, kind });
          if (r.ok) toast('구글 캘린더(업무)에도 넣었습니다', 'ok');
          else toast('구글 캘린더에는 넣지 못했습니다 — ' + (r.error || ''), 'err');
        }
      };
    }
  });
}

/* ───────── 1-3 할 일 (v1.4 — 자동 이월 + '언제' 달력) ─────────
   · 그 날 적은 할 일 + 앞선 날의 **미완료** 할 일이 오늘 목록에 이월되어 보인다 (최근 30일).
   · '언제'로 날짜를 정한 할 일은 **그 날짜까지는 체크해도 계속 보인다** (끝나면 사라짐).
   · 이월된 항목은 원래 적은 날(day)에 그대로 남아 있고, 여기서 체크·삭제하면 그 날 기록이 바뀐다. */
const TODO_CARRY_DAYS = 30;
const isISODate = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));

/** 화면에 보여 줄 할 일 목록 — {t, src} (src = 원래 적은 날)
 *  v1.4.2 — 그 날 저장한 순서(day.todoOrder)대로 보여 준다 (≡ 손잡이로 바꾼 순서). */
function todosFor(date) {
  const own = ((dayOf(date) || {}).todos) || [];
  const out = own.map(t => ({ t, src: date }));
  const seen = new Set(own.map(t => t.id));
  const y = Y();
  let from = date;
  for (let i = 0; i < TODO_CARRY_DAYS; i++) {
    from = addDaysISO(from, -1);
    const dd = y.days[from];
    if (!dd || !Array.isArray(dd.todos)) continue;
    dd.todos.forEach(t => {
      if (!t || seen.has(t.id)) return;
      // 미완료는 이월 / 끝냈어도 '언제' 날짜가 아직 오지 않았으면 그 날까지 보인다
      const keep = !t.done || (isISODate(t.due) && t.due >= date);
      if (!keep) return;
      out.push({ t, src: from, carried: true });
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

/** 할 일 하나의 '언제' 표시 — 날짜면 ~12/05, 예전 글자면 그대로 */
function dueLabel(due) {
  if (!due) return '';
  if (isISODate(due)) {
    const t = todayISO();
    if (due === t) return '오늘까지';
    if (due === addDaysISO(t, 1)) return '내일까지';
    return '~' + shortMD(due);
  }
  return String(due);
}

function todoRowHTML(it) {
  const t = it.t;
  const due = dueLabel(t.due);
  return `<div class="todo ${t.done ? 'on' : ''}" data-td="${t.id}" data-src="${it.src}">
    <button class="drag" data-drag="${t.id}" title="순서 바꾸기 — 끌어서 옮기거나 눌러서 위·아래로" aria-label="순서 바꾸기">≡</button>
    <button class="box" data-toggle="${t.id}" data-src="${it.src}" aria-label="완료 체크">${t.done ? '✓' : ''}</button>
    <span class="lb" title="${esc(t.text)}${it.carried ? ' — ' + esc(shortMD(it.src)) + '에 적은 할 일' : ''}">${esc(t.text)}</span>
    ${it.carried ? `<span class="carry" title="${esc(shortMD(it.src))}에 적었고 아직 남은 할 일">↪${esc(shortMD(it.src))}</span>` : ''}
    ${t.due ? `<button class="when on" data-due="${t.id}" data-src="${it.src}" title="언제까지 — 눌러서 날짜 바꾸기">${esc(due)}</button>`
      : `<button class="when" data-due="${t.id}" data-src="${it.src}" title="언제까지 할 일인지 날짜 고르기">언제</button>`}
    <button class="del" data-del="${t.id}" data-src="${it.src}" title="삭제">✕</button>
  </div>`;
}

/* v1.8.2 — 평가 알림을 ‘할 일’ 카드에 자동으로 보여 주는 가상 할 일 (저장하지 않는다) */
function evalTodoItems(date) {
  return evalAlertsOn(date).map(a => {
    const e = a.e;
    const t = EVAL_TIER[a.phase] || EVAL_TIER.check;
    const when = a.phase === 'check' ? evalWhenLabel(e)
      : (a.dateISO ? `${Number(a.dateISO.slice(5, 7))}/${Number(a.dateISO.slice(8, 10))}` : '');
    /* 오른쪽 표시는 짧게 — 오늘 평가는 ‘오늘’, 평가 예고는 ‘2/5 · 4일 뒤’, 평가 시기 확인은 시기 글 그대로 */
    const whenText = a.phase === 'today' ? '오늘'
      : a.phase === 'soon' ? `${when ? when + ' · ' : ''}${a.dday}일 뒤`
        : when;
    return `<button type="button" class="todo evaltodo tier-${a.phase} ${a.phase === 'today' ? 'on' : ''}" data-evaltodo="${esc(e.id)}" title="평가 알림 — ${esc(e.subject)} ${esc(e.title || '')} (${esc(evalWhenLabel(e))} · ${esc(t.title)}). 눌러서 자세히 보기">
      <span class="etbox">${t.ic}</span>
      <span class="lb"><b>${esc(e.subject)}</b> ${esc(t.label)}</span>
      <span class="etwhen">${esc(whenText)}</span>
    </button>`;
  }).join('');
}

function todoCardHTML(date) {
  const list = todosFor(date);
  const evals = evalTodoItems(date);
  const evalN = evalAlertsOn(date).length;
  const done = list.filter(x => x.t.done).length;
  const carried = list.filter(x => x.carried && !x.t.done).length;
  return `<section class="card c13" id="tdCard">
    <div class="card-hd"><h2>✔️ 할 일</h2><span class="sub"><span class="pill navy">${done} / ${list.length}</span>${evalN ? `<span class="pill amber evaln" title="평가 알림이 할 일에 자동으로 붙어 있습니다">📝 평가 ${evalN}</span>` : ''}</span></div>
    <div class="card-bd tight">
      <div class="todos scroll" id="tdList">
        ${evals}
        ${list.map(todoRowHTML).join('') || (evals ? '' : '<div class="empty">오늘 할 일을 적어 두세요</div>')}
      </div>
      ${carried ? `<div class="tdnote">↪ 표시는 앞선 날에 적고 아직 못 한 할 일이 오늘로 이월된 것입니다</div>` : ''}
    </div>
    <div class="card-ft"><div class="inline-add todoin">
      <input type="text" id="tdInput" placeholder="할 일 + Enter">
      <button type="button" class="duebtn" id="tdDue" title="언제까지 할 일인지 날짜 고르기">언제</button>
      <button id="tdAdd">추가</button>
    </div></div>
  </section>`;
}

function wireTodos(root, date) {
  const card = root.querySelector('#tdCard');
  if (!card) return;
  card.querySelectorAll('[data-evaltodo]').forEach(b => b.onclick = () => openEvalAlertPop(date));
  let addDue = '';                       // 추가할 때 고른 날짜

  const paintDueBtn = () => {
    const b = card.querySelector('#tdDue');
    if (!b) return;
    b.textContent = addDue ? dueLabel(addDue) : '언제';
    b.classList.toggle('on', !!addDue);
  };
  const pickDue = () => {
    openDatePicker({
      value: addDue || '',
      title: '이 할 일, 언제까지 할까요?',
      hint: '고른 날짜까지는 체크해도 할 일 목록에 남습니다',
      onPick: v => { addDue = v; paintDueBtn(); },
      onClear: () => { addDue = ''; paintDueBtn(); },
    });
  };
  const dueBtn = card.querySelector('#tdDue');
  if (dueBtn) dueBtn.onclick = pickDue;

  const add = () => {
    const inp = card.querySelector('#tdInput');
    const text = inp.value.trim();
    if (!text) return;
    const d = ensureDay(date);
    (d.todos = d.todos || []).push({ id: uid('td'), text, due: addDue || '', done: false });
    addDue = '';
    inp.value = '';
    touch();                             // touch() 가 화면을 다시 그려 새 항목이 바로 보인다
  };
  const addBtn = card.querySelector('#tdAdd');
  if (addBtn) addBtn.onclick = add;
  const inp = card.querySelector('#tdInput');
  if (inp) inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); add(); } });

  // 이월된 항목까지 원래 적은 날(src)의 기록을 고친다
  const srcDay = el => ensureDay(el.dataset.src || date);
  const rowOf = el => (srcDay(el).todos || []).find(x => x.id === el.dataset.toggle || x.id === el.dataset.del || x.id === el.dataset.due);

  onClick(card, '[data-toggle]', (e, b) => {
    e.stopPropagation();
    const t = rowOf(b);
    if (!t) return;
    t.done = !t.done;
    if (t.done) t.doneAt = todayISO(); else delete t.doneAt;
    touch();
  });
  onClick(card, '[data-del]', (e, b) => {
    e.stopPropagation();
    const day = srcDay(b);
    day.todos = (day.todos || []).filter(x => x.id !== b.dataset.del);
    touch();
  });
  /* ── v1.4.2 할 일 순서 바꾸기 (≡) ──
     · ≡ 를 끌면 그 자리에서 위·아래로 옮겨진다 (포인터·터치 모두)
     · ≡ 를 그냥 누르면 '▲ 위로 / ▼ 아래로' 작은 메뉴가 뜬다
     · 바꾼 순서는 그 날(day.todoOrder)에 저장된다 */
  const listBox = card.querySelector('#tdList');
  const rowIds = () => [...listBox.querySelectorAll('.todo')].map(r => r.dataset.td);
  const saveOrder = () => {
    const d = ensureDay(date);
    d.todoOrder = rowIds();
    d.updatedAt = new Date().toISOString();
    touch({ silent: true });
  };
  const moveRow = (row, dir) => {
    const rows = [...listBox.querySelectorAll('.todo')];
    const i = rows.indexOf(row);
    const to = i + dir;
    if (i < 0 || to < 0 || to >= rows.length) return false;
    if (dir < 0) listBox.insertBefore(row, rows[to]);
    else listBox.insertBefore(row, rows[to].nextSibling);
    saveOrder();
    return true;
  };
  let popDoc = null;
  const closePop = () => {
    document.querySelectorAll('.todopop').forEach(x => x.remove());
    if (popDoc) { document.removeEventListener('pointerdown', popDoc, true); popDoc = null; }
  };
  const openPop = row => {
    closePop();
    const name = (row.querySelector('.lb')?.textContent || '').trim();
    const bar = document.createElement('div');
    bar.className = 'todopop inline';
    bar.innerHTML = `<span class="tpn">${esc(name)}</span>
      <button data-mv="-1">▲ 위로</button><button data-mv="1">▼ 아래로</button>
      <button data-mv="0" class="tpclose" title="닫기">✕</button>`;
    const bd = card.querySelector('.card-bd') || card;
    bd.appendChild(bar);
    try { row.scrollIntoView({ block: 'nearest' }); } catch (e) { /* 무시 */ }
    bar.querySelectorAll('[data-mv]').forEach(b => b.onclick = ev => {
      ev.stopPropagation();
      const dir = Number(b.dataset.mv);
      if (!dir) { closePop(); return; }
      const ok = moveRow(row, dir);
      if (!ok) toast(dir < 0 ? '맨 위 할 일입니다' : '맨 아래 할 일입니다');
      closePop();
    });
  };
  if (listBox) {
    listBox.querySelectorAll('[data-drag]').forEach(han => {
      const row = han.closest('.todo');
      let dragging = false, moved = false, startY = 0, startX = 0;

      // 포인터를 붙잡아(pc) 끌면 행이 DOM에서 옮겨질 때 붙잡기가 풀린다 →
      // document 에서 pointermove/up 을 받아 끄는 동안 계속 따라간다 (마우스·터치 모두)
      const onMove = e => {
        if (!dragging) return;
        if (!moved && Math.abs(e.clientY - startY) < 5 && Math.abs(e.clientX - startX) < 5) return;
        moved = true;
        const el = document.elementFromPoint(e.clientX, e.clientY);
        const over = el && el.closest && el.closest('.todo');
        if (!over || over === row || !listBox.contains(over)) return;
        const r = over.getBoundingClientRect();
        const after = e.clientY > r.top + r.height / 2;
        listBox.insertBefore(row, after ? over.nextSibling : over);
      };
      const clean = () => {
        dragging = false;
        row.classList.remove('dragging');
        document.removeEventListener('pointermove', onMove, true);
        document.removeEventListener('pointerup', onUp, true);
        document.removeEventListener('pointercancel', onCancel, true);
      };
      const onUp = () => {
        if (!dragging) return;
        const wasMoved = moved;
        clean();
        if (wasMoved) saveOrder();
        else openPop(row);
      };
      const onCancel = () => clean();

      han.addEventListener('pointerdown', e => {
        e.preventDefault();
        dragging = true; moved = false; startY = e.clientY; startX = e.clientX;
        row.classList.add('dragging');
        closePop();
        document.addEventListener('pointermove', onMove, true);
        document.addEventListener('pointerup', onUp, true);
        document.addEventListener('pointercancel', onCancel, true);
      });
    });
  }

  onClick(card, '[data-due]', (e, b) => {
    e.stopPropagation();
    const t = rowOf(b);
    if (!t) return;
    openDatePicker({
      value: isISODate(t.due) ? t.due : '',
      title: '언제까지 할까요?',
      hint: '이 날짜까지는 체크해도 할 일 목록에 그대로 보입니다',
      onPick: v => { t.due = v; touch(); },
      onClear: () => { t.due = ''; touch(); },
    });
  });
}

/* ───────── 1-4 알림장 ───────── */
function noticeItemsOf(date) {
  const d = dayOf(date);
  if (d && Array.isArray(d.noticeItems)) return d.noticeItems.map(it => ({ id: it.id, text: String(it.text || '') }));
  return String((d && d.notice) || '').split(/\n+/).map((t, i) => ({ id: 'legacy-' + i, text: t.trim() })).filter(x => x.text);
}

function ntRowHTML(it, i) {
  return `<div class="ntrow" data-ntrow="${i}">
    <span class="nnum">${i + 1}.</span>
    <input class="ntext" type="text" value="${esc(it.text)}" data-nttext="${i}" aria-label="알림장 ${i + 1}번" autocomplete="off">
    <button class="del" data-ntdel="${i}" title="이 줄 지우기">✕</button>
  </div>`;
}

function noticeCardHTML(date) {
  const items = noticeItemsOf(date);
  return `<section class="card c13" id="ntCard">
    <div class="card-hd"><h2>📣 알림장</h2><button class="ntcopy" data-copynotice="1" title="알림장 문구를 복사합니다 (붙여넣기용)">복사</button><span class="sub"><span class="pill navy" id="ntCount">${items.length}개</span></span></div>
    <div class="card-bd tight">
      <div class="ntlist scroll" id="ntList">
        ${items.map(ntRowHTML).join('') || '<div class="empty">오늘 알림장을 한 줄씩 적어 두세요</div>'}
      </div>
    </div>
    <div class="card-ft">
      <div class="inline-add">
        <input type="text" id="ntInput" placeholder="알림 + Enter">
        <button id="ntAdd">추가</button>
      </div>
    </div>
  </section>`;
}

function saveNotice(date, items) {
  const d = ensureDay(date);
  d.noticeItems = items
    .map(it => ({ id: it.id && !String(it.id).startsWith('legacy-') ? it.id : uid('nt'), text: String(it.text || '').trim() }))
    .filter(it => it.text);
  d.notice = d.noticeItems.map(it => it.text).join('\n');
  d.updatedAt = new Date().toISOString();
}

function wireNotice(root, date) {
  const card = root.querySelector('#ntCard');
  if (!card) return;
  const list = card.querySelector('#ntList');
  const input = card.querySelector('#ntInput');

  const current = () => noticeItemsOf(date).map(it => ({ ...it }));

  if (list) {
    list.addEventListener('input', e => {
      const inp = e.target.closest('[data-nttext]');
      if (!inp) return;
      const rows = [...list.querySelectorAll('[data-nttext]')];
      const i = rows.indexOf(inp);
      const arr = current();
      if (i < 0 || !arr[i]) return;
      arr[i].text = inp.value;
      const d = ensureDay(date);
      d.noticeItems = arr.map(x => ({ id: x.id && !String(x.id).startsWith('legacy-') ? x.id : uid('nt'), text: String(x.text || '') }));
      d.notice = d.noticeItems.map(x => x.text).filter(Boolean).join('\n');
      d.updatedAt = new Date().toISOString();
      touch({ silent: true });
    });
  }

  const add = () => {
    const text = input.value.trim();
    if (!text) { input.focus(); return; }
    const arr = current();
    arr.push({ id: uid('nt'), text });
    saveNotice(date, arr);
    input.value = '';
    touch();
    setTimeout(() => { const el = document.querySelector('#ntInput'); if (el) el.focus(); }, 30);
  };
  card.querySelector('#ntAdd').onclick = add;
  input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); add(); } });

  onClick(card, '[data-ntdel]', (e, b) => {
    e.stopPropagation();
    const i = Number(b.dataset.ntdel);
    saveNotice(date, current().filter((x, k) => k !== i));
    touch();
  });

  onClick(card, '[data-copynotice]', async () => {
    const arr = current().filter(it => String(it.text || '').trim());
    const head = date === todayISO() ? '[오늘 알림장]' : `[${shortMD(date)} 알림장]`;
    const text = arr.length
      ? `${head}\n${arr.map((it, i) => `${i + 1}. ${String(it.text).trim()}`).join('\n')}`
      : `${head}\n적어 둔 알림이 없습니다.`;
    const ok = await copyText(text);
    toast(ok ? '알림장 문구를 복사했습니다 — 붙여넣기 하세요' : '복사하지 못했습니다', ok ? 'ok' : 'err');
  });
}

/* ───────── 2-1 오늘 시간표 & 진도 (과목 · 쪽수 · 진도 한 줄) ───────── */
function airWarnOn(p, date) {
  if (!p || date !== todayISO()) return false;   // 지난 날·앞날은 지금 미세먼지로 경고하지 않는다
  const pe = String(p.subject || '').trim() === '체육';
  return (pe || isPlaygroundPeriod(date, p.no)) && airIsBad();
}
function airWhy(p, date) {
  if (String(p.subject || '').trim() === '체육') return '체육';
  return isPlaygroundPeriod(date, p.no) ? '운동장 시간' : '체육';
}

/* v1.8.3 — 쪽수에 ‘/’가 있으면 그 자리에서 줄을 나눈다 (예: 12~14쪽 / 워크북 5쪽 → 두 줄) */
function pageHTML(page) {
  const raw = String(page || '');
  if (!raw) return '';
  const parts = raw.split('/').map(x => x.trim()).filter(Boolean);
  if (parts.length <= 1) return esc(raw);
  return parts.map(esc).join('<br>');
}
function hasPageBreak(page) {
  return String(page || '').split('/').map(x => x.trim()).filter(Boolean).length > 1;
}

/* v1.8.8 — 과목 칸(.sj14) 안을 언제나 같은 규칙으로 그린다 (처음 그리기·전담 토글 공용)
   전담 + 특별실 알약 두 개가 함께 붙으면 .both 2줄 정렬 — 과목명이 줄어들어 사라지던 버그의 근본 수정 */
function sj14InnerHTML(date, p, i, spec) {
  const room = specialRoomOn(date, p.no);
  const pg = room === '운동장';
  const roomOv = dayRoomOverride(date, p.no);
  const roomBtn = room
    ? `<button type="button" class="roommark roomtap${pg ? ' pgmark' : ''}${roomOv !== undefined ? ' ovr' : ''}" data-roomopen="${i}" title="${esc(room)} 사용 교시 — 눌러서 이 날만 바꾸기${roomOv !== undefined ? ' (오늘만 바꿈)' : ''}">${roomIcon(room)} ${esc(room)}</button>`
    : `<button type="button" class="roomadd" data-roomopen="${i}" title="${p.no}교시 특별실 추가 — 이 날만 적용" aria-label="${p.no}교시 특별실 추가">＋</button>`;
  return `<span class="subj14">${esc(p.subject || '과목 미정')}</span>${spec ? '<span class="specpill" title="교과전담 교사가 들어오는 교시 — 오른쪽 [ 전담 ] 으로 오늘만 켜고 끌 수 있어요">전담</span>' : ''}${roomBtn}`;
}

function timetableCardHTML(date) {
  const off = offDayOf(date);
  const ps = periodsFor(date);
  const custom = isCustomTimetable(date);
  const nowMin = nowMinutes();
  const isToday = date === todayISO();
  const rows = [];
  ps.forEach((p, i) => {
    const inNow = isToday && minutesOf(p.start) != null && minutesOf(p.end) != null && nowMin >= minutesOf(p.start) && nowMin < minutesOf(p.end);
    const bad = airWarnOn(p, date);
    const room = specialRoomOn(date, p.no);            // v1.8.1 — 특별실(운동장 포함) · v1.8.7 그날만 바꾼 값 포함
    const pg = room === '운동장';
    const spec = isSpecialist(date, i);
    rows.push(`<div class="period p14 ${spec ? 'hasspec' : ''} ${subjectClass(p.subject)} ${inNow ? 'now' : ''} ${i === app.selPeriod ? 'sel' : ''} ${bad ? 'airbad' : ''}" data-period="${i}" title="${p.no}교시 ${esc(p.subject || '')}${pg ? ' · 운동장 사용' : (room ? ' · ' + esc(room) + ' 사용' : '')} — 눌러서 필기·쪽수 적기">
      <div class="no">${p.no}</div>
      <div class="sj14${spec && room ? ' both' : ''}">${sj14InnerHTML(date, p, i, spec)}</div>
      <div class="pg14 ${p.page ? (hasPageBreak(p.page) ? 'two' : '') : 'none'}" title="${esc(p.page || '')}">${p.page ? pageHTML(p.page) : '쪽수 —'}</div>
      <div class="pr14 ${p.progress ? '' : 'empty'}">${p.progress ? esc(p.progress) : '진도 미입력 · 눌러서 적기'}</div>
      ${bad ? `<span class="airwx" title="${esc(airBadLabel())} — ${esc(airWhy(p, date))}은 실내 대체를 검토하세요"><b>😷</b> ${esc(airBadShort())}</span>` : ''}
      <div class="tm14" title="${esc(p.start || '')} ~ ${esc(p.end || '')}"><span>${esc(p.start || '')}</span><span>${esc(p.end || '')}</span></div>
    </div>`);
    // 점심 — 4교시와 5교시 사이 (나머지 교시와 같은 크기)
    if (i === 3 && ps.length >= 5) {
      const from = ps[3].end || '12:10', to = ps[4].start || '13:00';
      const run = lunchRunOn(date);                     // v1.8.1 — 점심시간 운동장 놀이 가능한 날
      const runBad = run && date === todayISO() && airIsBad();
      /* v1.7.4 — 본문을 누르면 오늘 급식 상세 팝업 · 오른쪽 [ 급식 → ] 버튼을 누르면 급식 화면 */
      rows.push(`<div class="period p14 lunch14" data-lunch="1" title="점심 — 본문을 누르면 오늘 급식 자세히 보기 · [급식 →] 버튼을 누르면 식단 화면${' · ' + esc(from)}–${esc(to)}">
        <div class="no">🍚</div>
        <div class="sj14"><span class="subj14">점심</span>${run ? `<span class="runmark${runBad ? ' airbad' : ''}" title="${runBad ? esc(airBadLabel()) + ' — 점심시간 운동장 놀이는 실내 놀이로 바꿔 주세요' : '점심시간 운동장 놀이 가능한 날'}">🏃</span>` : ''}${runBad ? `<span class="runwarn" title="${esc(airBadLabel())} — 점심시간 운동장 놀이는 실내 놀이로 바꿔 주세요">😷 ${esc(airBadShort())}</span>` : ''}</div>
        <div class="pr14 lunchbody" id="lunchMenu"><span class="lmenu">불러오는 중…</span></div>
        <button type="button" class="go14" data-lunch-go="1" title="이번 달 식단 화면으로 이동">급식 →</button>
      </div>`);
    }
  });

  // 하교 — 마지막 교시 아래 (점심과 같은 모양) · 설정에서 끄면 숨긴다 (v1.4.2)
  // v1.7.9 — 그 날짜 요일에 맞는 하교 배정을 보여 준다 (분기 안 요일별)
  if (!off && ps.length && leaveEnabled()) {
    const q = quarterOf(date);
    const wd = wdKoOf(date) || '월';
    const c = leaveCounts(q, wd);
    const afterSubs = afterSubjectCounts(q, wd);
    const afterTip = afterSubs.length ? ` · 방과후 ${afterSubs.map(([s, n]) => `${s} ${n}`).join(', ')}` : '';
    rows.push(`<button class="period p14 leave14" data-leave="1" title="${q}분기 ${wd}요일 하교 배정 — 눌러서 하교 페이지 열기${esc(afterTip)}">
      <div class="no">🚸</div>
      <div class="sj14"><span class="subj14">하교</span><span class="lqpill" title="${q}분기 ${wd}요일 하교 배정">${q}분기 ${wd}</span></div>
      <div class="pr14 leavecounts">
        ${LEAVE_DESTS.map(d => `<span class="lc ${d.cls}" title="${d.ko}${d.id === 'after' && afterSubs.length ? ' — ' + afterSubs.map(([s, n]) => `${s} ${n}명`).join(' · ') : ''}">${d.ko} <b>${c[d.id] || 0}</b>명</span>`).join('')}
      </div>
      <div class="go14">하교 →</div>
    </button>`);
  }

  const body = off ? offDayHTML(off, date) : `<div class="tt tt14">${rows.join('')}</div>`;
  return `<section class="card" id="ttCard">
    <div class="card-hd">
      <h2>🕘 오늘 시간표 &amp; 진도</h2>
      <span class="sub">${off ? '<span class="pill coral">수업 없음</span>' : custom ? '<span class="pill amber">이 날만 수정함</span>' : '기본 시간표'}${off ? '' : playgroundHint(date)}${off ? '' : roomHint(date)}</span>
      ${off ? '' : '<button class="btn sm soft ttedit" data-edittt="1">✏️ 시간표 수정</button>'}
    </div>
    <div class="card-bd">
      ${body}
    </div>
  </section>`;
}

/** 발바닥 힌트 — 운동장으로 정해 둔 교시가 있으면 제목 옆에 붙인다 */
function playgroundHint(date) {
  const nos = playgroundNos(date);
  if (!nos.length) return '';
  return ` · <span class="pghint" title="운동장 사용 교시 — 미세먼지 나쁨이면 과목이 체육이 아니어도 경고가 뜹니다">🏃 운동장 ${nos.join('·')}교시</span>`;
}
/** v1.8.7 — 그날 특별실(운동장 제외 — 운동장은 바로 왼쪽 🏃 힌트) 을 요약해 제목 옆에 붙인다
 *  좁은 화면(≤1099)에서는 한 곳만 보여 카드 머리글이 두 줄로 넘어가지 않게 한다 */
function roomHint(date) {
  const map = new Map();
  periodsFor(date).forEach(p => {
    const r = specialRoomOn(date, p.no);
    if (!r || r === '운동장') return;
    if (!map.has(r)) map.set(r, []);
    map.get(r).push(Number(p.no));
  });
  if (!map.size) return '';
  const all = [...map.entries()];
  const narrow = typeof window !== 'undefined' && window.innerWidth < 1100;
  const maxGroups = narrow ? 1 : 2;
  const show = all.slice(0, maxGroups).map(([r, nos]) => `${roomIcon(r)} ${esc(r)} ${nos.sort((a, b) => a - b).join('·')}교시`);
  if (all.length > maxGroups) show.push(`외 ${all.length - maxGroups}곳`);
  const full = all.map(([r, nos]) => `${roomIcon(r)} ${esc(r)} ${nos.sort((a, b) => a - b).join('·')}교시`).join(' · ');
  return ` · <span class="roomhint" title="그날 특별실 사용 교시: ${full} — 교시 옆 배지(＋)를 누르면 이 날만 바꿀 수 있어요">${show.join(' · ')}</span>`;
}

function offDayHTML(off, date) {
  const label = off.kind === 'holiday' ? '공휴일' : off.kind === 'vac' ? '방학' : '주말';
  return `<div class="offday">
    <div class="od-ic">${off.kind === 'holiday' ? '🎌' : off.kind === 'vac' ? '🏖' : '🌿'}</div>
    <div class="od-t">${esc(off.ko)}</div>
    <div class="od-s">${label}이라 시간표를 채우지 않습니다 · ${esc(shortMD(date))} 수업 없음</div>
    <div class="od-hint">그 날 일정과 메모는 오른쪽 카드와 주간·월간에서 그대로 볼 수 있어요</div>
  </div>`;
}

function wireTimetable(root, date) {
  const card = root.querySelector('#ttCard');
  if (!card) return;
  onClick(card, '.period[data-period]', (e, row) => {
    if (e.target.closest('button')) return;
    const i = Number(row.dataset.period);
    if (i === app.selPeriod && app.memoMode === 'pen') return;
    app.selPeriod = i;
    app.memoMode = 'pen';
    card.querySelectorAll('.period').forEach(x => x.classList.toggle('sel', x === row));
    repaintMemo(root, date);
  });
  onClick(card, '[data-edittt]', () => openDayTimetable(date));
  /* v1.8.7 — 과목 옆 특별실 배지(＋) → 그날만 특별실 팝오버 */
  onClick(card, '[data-roomopen]', (e, b) => {
    e.stopPropagation();
    const i = Number(b.dataset.roomopen);
    const p = periodsFor(date)[i];
    if (!p) return;
    openRoomPop({ date, no: p.no, idx: i, subject: p.subject, anchor: b });
  });
  app.onCleanup(() => closeRoomPop());
  onClick(card, '[data-lunch-go]', e => { e.stopPropagation(); app.go('meal', { mealYM: date.slice(0, 7), mealSel: date }); });
  onClick(card, '[data-lunch]', e => {
    if (e.target.closest('[data-lunch-go]')) return;
    openTodayLunch(date);
  });
  onClick(card, '[data-leave]', () => { app.leaveQ = quarterOf(date); app.leaveWd = wdKoOf(date) || '월'; app.go('leave'); });
}

/* ✏️ 시간표 수정 — 이 날만 과목·교시 고치기 (+ 운동장 사용 교시) */
export function openDayTimetable(date) {
  const list = periodsFor(date).map(p => ({ no: p.no, start: p.start || '', end: p.end || '', subject: p.subject || '' }));
  const isCustom = isCustomTimetable(date);
  const pgList = playgroundNos(date).slice();          // 이 날 쓰이는 운동장 교시 번호
  let pgTouched = false;                              // 건드렸을 때만 그날 전용으로 저장
  openModal({
    title: '오늘 시간표 수정', sub: `${korDate(date)} · 이 날에만 적용됩니다`, size: 'wide', key: 'dayTT',
    body: `<div id="dttRows"></div>
      <button class="addline" id="dttAdd">+ 교시 추가</button>
      <div class="pghintbox">🏃 <b>운동장</b>을 누른 교시는 <b>운동장 사용 교시</b>가 됩니다 — 오늘 미세먼지·초미세먼지가 ‘나쁨’ 이상이면 과목이 체육이 아니어도(예: 통합) 그 교시에 경고가 뜹니다. 요일별 기본값은 <b>설정 → 시간표</b>에서 정합니다.</div>
      <div class="hint" style="margin-top:6px">과목·시간을 고치면 이 날짜에만 저장됩니다(다른 날·요일 기본 시간표는 그대로). ↺ 기본으로 되돌리면 이 날 고친 내용과 그 교시 필기가 함께 지워집니다.</div>`,
    footer: `${isCustom ? '<button class="btn danger" data-a="reset">↺ 기본으로 되돌리기</button>' : '<span class="small">기본 시간표를 쓰고 있습니다</span>'}
      <div class="push"><button class="btn soft" data-a="cancel">취소</button><button class="btn primary" data-a="save">저장</button></div>`,
    onMount: ({ el, close }) => {
      const rows = el.querySelector('#dttRows');
      const pgOn = no => pgList.includes(Number(no));
      const draw = () => {
        rows.innerHTML = list.map((p, i) => `<div class="dttrow">
          <input type="number" value="${p.no}" data-i="${i}" data-f="no" class="ttin" style="width:52px" aria-label="교시">
          <input type="time" value="${esc(p.start)}" data-i="${i}" data-f="start" class="ttin" style="width:108px" aria-label="시작">
          <input type="time" value="${esc(p.end)}" data-i="${i}" data-f="end" class="ttin" style="width:108px" aria-label="끝">
          <input type="text" value="${esc(p.subject)}" data-i="${i}" data-f="subject" class="ttin" placeholder="과목" style="flex:1;min-width:0" aria-label="과목">
          <button class="pgbtn ${pgOn(p.no) ? 'on' : ''}" data-pgrow="${i}" title="${pgOn(p.no) ? '운동장 사용 교시 — 누르면 해제' : '이 교시를 운동장 사용으로'}">🏃</button>
          <button class="btn sm danger" data-del="${i}" title="이 교시 지우기">✕</button>
        </div>`).join('') || '<div class="small">교시가 없습니다 · [+ 교시 추가]</div>';
        rows.querySelectorAll('.ttin').forEach(inp => {
          inp.oninput = () => {
            const i = Number(inp.dataset.i), f = inp.dataset.f;
            list[i][f] = f === 'no' ? Number(inp.value) : inp.value;
          };
        });
        rows.querySelectorAll('[data-pgrow]').forEach(b => b.onclick = () => {
          const p = list[Number(b.dataset.pgrow)];
          if (!p) return;
          const no = Number(p.no);
          const at = pgList.indexOf(no);
          if (at >= 0) pgList.splice(at, 1); else pgList.push(no);
          pgTouched = true;
          b.classList.toggle('on', at < 0);
          b.title = at < 0 ? '운동장 사용 교시 — 누르면 해제' : '이 교시를 운동장 사용으로';
        });
        rows.querySelectorAll('[data-del]').forEach(b => b.onclick = () => {
          const gone = list[Number(b.dataset.del)];
          if (gone) { const at = pgList.indexOf(Number(gone.no)); if (at >= 0) pgList.splice(at, 1); }
          list.splice(Number(b.dataset.del), 1);
          list.forEach((p, i) => { p.no = i + 1; });
          draw();
        });
      };
      draw();
      el.querySelector('#dttAdd').onclick = () => {
        const last = list[list.length - 1];
        list.push({ no: list.length + 1, start: last ? last.end : '09:00', end: addMin(last ? last.end : '09:40', 40), subject: '' });
        draw();
      };
      el.querySelector('[data-a=cancel]').onclick = close;
      const reset = el.querySelector('[data-a=reset]');
      if (reset) reset.onclick = async () => {
        if (!(await confirmDlg('이 날만 고친 시간표를 기본 시간표로 되돌릴까요?<br><span class="small">이 날 적어 둔 교시별 필기도 함께 지워집니다.</span>', { ok: '되돌리기', danger: true }))) return;
        saveDay(date, { periods: null, custom: false });
        clearDayPlayground(date);
        clearDayRooms(date);            // v1.8.7 — 그날만 바꾼 특별실도 함께 지운다
        app.selPeriod = null;
        touch();
        close();
        toast('기본 시간표로 되돌렸습니다');
      };
      el.querySelector('[data-a=save]').onclick = () => {
        const d = ensureDay(date);
        const oldPs = periodsFor(date);          // v1.7.0 — 쪽수·진도·필기·전담은 같은 번호에 그대로 남긴다
        d.periods = list.map((p, i) => {
          const prev = oldPs[i] && Number(oldPs[i].no) === Number(i + 1) ? oldPs[i] : null;
          const out = { no: i + 1, start: p.start, end: p.end, subject: String(p.subject || '').trim() };
          if (prev) {
            if (prev.page) out.page = prev.page;
            if (prev.progress) out.progress = prev.progress;
            if (Array.isArray(prev.strokes) && prev.strokes.length) out.strokes = prev.strokes;
            if (prev.specialist !== undefined) out.specialist = prev.specialist;
            if (prev.room) out.room = prev.room;      // v1.8.1 — 특별실 유지
          }
          return out;
        });
        d.custom = true;
        d.updatedAt = new Date().toISOString();
        if (pgTouched) setDayPlayground(date, pgList.filter(no => list.some(p => Number(p.no) === Number(no))));
        app.selPeriod = Math.min(app.selPeriod == null ? 0 : app.selPeriod, Math.max(0, d.periods.length - 1));
        touch();
        close();
        toast('이 날 시간표를 저장했습니다', 'ok');
      };
    }
  });
}
function addMin(hhmm, n) {
  const [h, m] = String(hhmm || '09:00').split(':').map(Number);
  const t = (h || 0) * 60 + (m || 0) + n;
  return pad2(Math.floor(t / 60)) + ':' + pad2(t % 60);
}

/* 점심 칸 본문 → 오늘 급식 자세히 팝업 (v1.7.4) */
async function openTodayLunch(date) {
  let month = null;
  try { month = await loadMonth(date.slice(0, 7), { background: false }); } catch (e) { month = null; }
  const day = month && month.days ? month.days[date] : null;
  openLunchPop(date, day && day.dishes && day.dishes.length ? day : null, { pickId: null });
}

/* 점심 칸 — 그날 메뉴와 알레르기 해당 학생 */
async function paintLunch(root, date) {
  const menuEl = root.querySelector('#lunchMenu');
  if (!menuEl) return;
  let month = null;
  try { month = await loadMonth(date.slice(0, 7), { background: false }); } catch (e) { return; }
  if (!menuEl.isConnected) return;
  const day = month && month.days ? month.days[date] : null;
  if (!day || !Array.isArray(day.dishes) || !day.dishes.length) {
    menuEl.innerHTML = '<span class="lmenu">식단 정보 없음</span>';
    return;
  }
  const menu = day.dishes.map(d => d.name).join(' · ');
  const hits = allergyHits(day);
  /* v1.7.2 — 3명 이하: 이름(알레르기) 직접 · 4명 이상: ⚠️ 알레르기 N명 알약 (누르면 급식 페이지로) */
  let badge = '';
  if (hits.length) {
    const full = hits.map(h => `${h.student.name}(${h.allergens.join('·')})`).join(', ');
    if (hits.length <= 3) {
      const one = hits.map(h => `${h.student.name}(${h.allergens.join('·')})`).join(' ');
      badge = `<span class="lalrg" title="알레르기 해당 학생 — ${esc(full)}">⚠️ ${esc(one)}</span>`;
    } else {
      badge = `<span class="lalrg lalrg-many" title="알레르기 해당 학생 — ${esc(full)}">⚠️ 알레르기 ${hits.length}명</span>`;
    }
  }
  menuEl.innerHTML = `<span class="lmenu" title="${esc(menu)}">${esc(menu)}</span>${badge}`;
}

/* ───────── 2-2 수업·생활 메모 ───────── */
function memoCardHTML(date) {
  const isLife = app.memoMode === 'life';
  const life = lifeNotesOf(date);
  const meta = isLife ? `${life.length}개` : '';
  return `<section class="card memo-card" id="memoCard">
    <div class="card-hd"><h2>✏️ 수업·생활 메모</h2><span class="sub" id="memoMeta">${meta}</span></div>
    <div class="subtabs" role="tablist">
      <button data-ptab="pen" class="${isLife ? '' : 'on'}" role="tab" aria-selected="${!isLife}">✏️ 수업 필기</button>
      <button data-ptab="life" class="${isLife ? 'on' : ''}" role="tab" aria-selected="${isLife}">📝 생활 메모</button>
    </div>
    ${isLife ? lifePanelHTML(date) : penPanelHTML(date)}
  </section>`;
}

function penPanelHTML(date) {
  const ps = periodsFor(date);
  const legacy = legacyMemo(date);
  const sel = app.selPeriod;
  const isLegacy = sel < 0;
  const p = !isLegacy ? ps[sel] : null;
  const page = isLegacy ? '' : (p.page || '');
  const progress = isLegacy ? '' : (p.progress || '');
  const subj = isLegacy ? '일지 전체' : (p.subject || `${p.no}교시`);
  const specOn = !isLegacy && isSpecialist(date, sel);
  const penRoom = isLegacy ? '' : specialRoomOn(date, p.no);     // v1.8.7 — 수업 필기 헤더에도 그날 특별실 배지
  const penRoomOv = isLegacy ? undefined : dayRoomOverride(date, p.no);
  return `<div class="penpanel" id="penPanel">
    <div class="prowead">
      <span class="pwho">${isLegacy ? (offDayOf(date) ? '📓 일지 메모' : '📓 일지 전체') : esc(subj)} ${isLegacy ? '' : `<b>${p.no}교시</b>`}</span>
      ${penRoom ? `<span class="pwho-room${penRoomOv !== undefined ? ' ovr' : ''}" title="${esc(penRoom)} 사용 교시${penRoomOv !== undefined ? ' — 오늘만 바꿈' : ''} · 왼쪽 시간표의 특별실 배지를 누르면 이 날만 바꿀 수 있어요">${roomIcon(penRoom)} ${esc(penRoom)}</span>` : ''}
      ${isLegacy ? `<span class="small">${offDayOf(date) ? '수업 없는 날 — 한 장에 적습니다' : 'v1.0에서 한 장으로 적어 둔 필기'}</span>` : '<span class="small">왼쪽 시간표에서 과목 변경</span>'}
      <span class="push"></span>
      ${isLegacy ? '' : `<button class="specbtn ${specOn ? 'on' : ''}" data-spectoggle="1" aria-pressed="${specOn ? 'true' : 'false'}" title="교과전담 교사가 들어오는 교시 — 누르면 오늘만 켜고 끕니다">전담 <b>${specOn ? 'ON' : 'OFF'}</b></button>`}
      ${isLegacy ? '' : `<button class="btn sm chkadd" data-addchk="1" title="이 교시 내용으로 체크리스트 항목 만들기">＋ 체크리스트</button>`}
    </div>
    ${isLegacy
      ? `<div class="prow"><span class="lifenote">이 날은 시간표가 없어 한 장에 적습니다.</span></div>`
      : `<div class="prow">
      <label class="pfld pg"><span>쪽수</span><input id="pgInput" value="${esc(page)}" placeholder="p.104~107" autocomplete="off" ${ps.length ? '' : 'disabled'}></label>
      <!-- v1.8.6 — 평소에는 가로 스크롤 텍스트 박스(prView)로 좌우로 밀어 읽고, 탭하면 입력칸(prInput)으로 바꿔 고친다 -->
      <div class="pfld pr">
        <span>한 줄 진도</span>
        <div class="prview${progress ? '' : ' empty'}" id="prView" role="button" tabindex="0" aria-label="한 줄 진도 — 눌러서 고치기" title="${ps.length ? (progress ? '눌러서 고치기 · 좌우로 밀어 읽기' : '눌러서 적기') : ''}">${progress ? esc(progress) : '<span class="prph">오늘 배운 내용 한 줄</span>'}</div>
        <input id="prInput" value="${esc(progress)}" placeholder="오늘 배운 내용 한 줄" autocomplete="off" ${ps.length ? '' : 'disabled'} hidden>
      </div>
    </div>`}
    <div class="toolbar" id="penTools">
      <button class="tool on" data-tool="pen">✏️ 펜</button>
      <button class="tool" data-tool="highlighter">🖍 형광펜</button>
      <button class="tool" data-tool="eraser">🧽 지우개</button>
      <span class="tb-sep"></span>
      <div class="dots">
        ${PEN_COLORS.map(c => `<button class="d ${penState.color === c ? 'sel' : ''}" data-color="${c}" style="background:${c}"></button>`).join('')}
      </div>
      <span class="tb-sep"></span>
      <button class="tool" id="penOnlyBtn" title="펜만 받고 손바닥 터치는 무시합니다">🖐 펜 전용</button>
      <span class="tb-right">
        <button class="tool" id="undoBtn" title="마지막 획 지우기">↶ 실행취소</button>
        <button class="tool icon-only" id="clearBtn" title="이 교시 필기 지우기">🗑</button>
        <button class="btn-save" id="saveBtn">📓 저장</button>
      </span>
    </div>
    <div class="padwrap" id="padWrap">
      <canvas id="memoCanvas"></canvas>
      <div class="padsaved" id="padSaved"></div>
    </div>
  </div>`;
}

function lifePanelHTML(date) {
  const life = lifeNotesOf(date);
  const picked = lifeSelectedStudents(date);
  return `<div class="lifepanel" id="lifePanel">
    <!-- v1.8.11 — 평소엔 1줄 ‘+ 학생 선택’ · 고른 학생은 메모 위에 칩으로(× 빼기) -->
    <div class="lifePickRow" id="lifePickRow">
      <button type="button" class="life-pickbtn" id="lifePickBtn" aria-haspopup="dialog" aria-expanded="false" title="생활 메모를 누가기록에 남길 학생 고르기 — 여러 명 선택할 수 있어요">+ 학생 선택</button>
      <div class="lifeChips" id="lifeChips">${lifeChipsHTML(picked)}</div>
      <span class="lifePickHint" id="lifePickHint">${picked.length ? `${picked.length}명 선택` : ''}</span>
    </div>
    <div class="liferow">
      <textarea id="lifeInput" aria-label="생활 메모 입력" placeholder="예: 김서윤 발표 적극적으로 함 — 이름이 있으면 누가기록에도 함께 남습니다"></textarea>
      <button id="lifeAdd" class="life-add${picked.length ? ' logging' : ''}">${picked.length ? '누가기록에 넣기' : '기록'}</button>
    </div>
    <div class="lifeTools">
      <button type="button" class="btn sm soft" id="lifePenToggle" aria-pressed="false" title="손글씨로 쓴 것을 글자로 옮겨요">✍️ 펜으로 쓰기</button>
      <span class="small" id="lifePenMsg"></span>
    </div>
    <div class="lifepen" id="lifePenBox" hidden>
      <canvas id="lifePad" aria-label="생활 메모 손글씨 입력"></canvas>
      <div class="lifepenbtns">
        <button type="button" class="btn sm soft" id="lifePenClear">지우기</button>
        <button type="button" class="btn sm primary" id="lifePenRecog" title="손글씨를 글자로 인식 — Gemini로 전송">✨ 텍스트로</button>
      </div>
    </div>
    <div class="lifehead">
      <span class="blk-t">📝 ${esc(shortMD(date))} 생활 메모</span>
      <span class="blk-sub">학생 이름이 들어가면 누가기록과 연결됩니다</span>
      <span class="push"></span>
      <span class="blk-cnt" id="lifeCount">${life.length}개</span>
    </div>
    <div class="lifelist" id="lifeList"></div>
  </div>`;
}

function lifeStamp(n) {
  const at = new Date(n.at);
  return isNaN(at.getTime()) ? '' : `${pad2(at.getMonth() + 1)}/${pad2(at.getDate())} ${pad2(at.getHours())}:${pad2(at.getMinutes())}`;
}
function lifeItemHTML(n, editing) {
  const stamp = lifeStamp(n);
  if (editing) {
    return `<div class="litem editing" data-note="${esc(n.id)}"><span class="lt">${stamp}</span><input class="leditin" data-editinput="${esc(n.id)}" value="${esc(n.text)}" aria-label="생활 메모 수정"><button class="btn sm primary leok" data-savenote="${esc(n.id)}">저장</button><button class="btn sm soft lecan" data-cancelnote="${esc(n.id)}">취소</button></div>`;
  }
  const tag = lifeNoteStudentIds(n).map(id => studentById(id)).filter(Boolean).map(who => `<span class="ltag" title="학생 누가기록 ${who.num}번 ${esc(who.name)}에도 남음">${who.num}번 ${esc(who.name)}</span>`).join('');
  return `<div class="litem" data-note="${esc(n.id)}"><span class="lt">${stamp}</span><span class="ltx">${esc(n.text)}</span>${tag ? `<span class="ltags">${tag}</span>` : ''}<button class="lnx ledit" data-editnote="${esc(n.id)}" title="수정">✎</button><button class="lnx" data-delnote="${esc(n.id)}" title="지우기">✕</button></div>`;
}

/* ───────── v1.8.11 생활 메모 — 학생 선택(여러 명) · 누가기록에 넣기 ───────── */
function lifeNoteStudentIds(n) {
  if (!n) return [];
  const ids = Array.isArray(n.studentIds) && n.studentIds.length ? n.studentIds.slice() : (n.studentId ? [n.studentId] : []);
  return ids.filter(Boolean);
}
function lifeSelOf(date) {
  if (lifePickState.date !== date) lifePickState = { date, ids: new Set() };
  const valid = new Set(students().map(s => s.id));
  [...lifePickState.ids].forEach(id => { if (!valid.has(id)) lifePickState.ids.delete(id); });
  return lifePickState.ids;
}
function lifeSelectedStudents(date) {
  const sel = lifeSelOf(date);
  return students().filter(s => sel.has(s.id));
}
function lifeChipsHTML(picked) {
  return (picked || []).map(s => `<span class="life-chip" data-chip="${esc(s.id)}" title="${s.num}번 ${esc(s.name)}">${esc(s.name)}<button type="button" class="lcx" data-unchip="${esc(s.id)}" aria-label="${esc(s.name)} 선택 해제" title="빼기">×</button></span>`).join('');
}
function refreshLifePickUI(root, date) {
  const picked = lifeSelectedStudents(date);
  const chips = root.querySelector('#lifeChips');
  if (chips) chips.innerHTML = lifeChipsHTML(picked);
  const hint = root.querySelector('#lifePickHint');
  if (hint) hint.textContent = picked.length ? `${picked.length}명 선택` : '';
  const btn = root.querySelector('#lifeAdd');
  if (btn) {
    btn.classList.toggle('logging', picked.length > 0);
    btn.textContent = picked.length ? '누가기록에 넣기' : '기록';
  }
  if (lifePickPop && lifePickPop.el && lifePickPop.el.isConnected) {
    const sel = lifeSelOf(date);
    const cnt = lifePickPop.el.querySelector('#spCnt');
    if (cnt) cnt.textContent = `${sel.size}명 선택`;
    lifePickPop.el.querySelectorAll('[data-spid]').forEach(b => {
      const on = sel.has(b.dataset.spid);
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
}
function closeLifePickPop() {
  const c = lifePickPop;
  if (!c) return;
  lifePickPop = null;
  document.removeEventListener('pointerdown', c.onDown, true);
  document.removeEventListener('keydown', c.onKey, true);
  window.removeEventListener('scroll', c.onScroll, true);
  window.removeEventListener('resize', c.onResize);
  if (c.el && c.el.parentNode) c.el.remove();
  if (c.anchor && c.anchor.setAttribute) c.anchor.setAttribute('aria-expanded', 'false');
}
/** 학생 선택 팝오버 — 번호순 격자(5열, 좁으면 4열) · 토글 다중 선택 · 닫기/선택 완료 */
function openLifePickPop(root, date, anchor) {
  closeLifePickPop();
  const list = students();
  if (!list.length) { toast('학생정보에 학생을 먼저 등록해 주세요', 'err'); return null; }
  const sel = lifeSelOf(date);
  const el = document.createElement('div');
  el.className = 'stupick';
  el.id = 'lifeStudentPop';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', '생활 메모 학생 선택');
  el.innerHTML = `
    <div class="sp-hd">
      <div class="sp-tt"><b>학생 선택</b><span class="sp-cnt" id="spCnt">${sel.size}명 선택</span></div>
      <button type="button" class="sp-x" aria-label="닫기" title="닫기">×</button>
    </div>
    <div class="sp-grid" id="spGrid">
      ${list.map(s => `<button type="button" class="sp-stu${sel.has(s.id) ? ' on' : ''}" data-spid="${esc(s.id)}" data-spnum="${s.num}" aria-pressed="${sel.has(s.id) ? 'true' : 'false'}" title="${s.num}번 ${esc(s.name)}"><span class="sp-no">${s.num}</span><span class="sp-nm">${esc(s.name)}</span><span class="sp-ck" aria-hidden="true">✓</span></button>`).join('')}
    </div>
    <div class="sp-ft">
      <button type="button" class="sp-clear" id="spClear">선택 비우기</button>
      <span class="push"></span>
      <button type="button" class="sp-done" id="spDone">선택 완료</button>
    </div>`;
  el.style.visibility = 'hidden';
  document.body.appendChild(el);
  const r = anchor && anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : null;
  const pw = el.offsetWidth || 540;
  const ph = el.offsetHeight || 300;
  const vw = window.innerWidth || 1180;
  const vh = window.innerHeight || 820;
  let left = r ? r.left : Math.round((vw - pw) / 2);
  if (left + pw > vw - 8) left = vw - pw - 8;
  if (left < 8) left = 8;
  let top = r ? r.bottom + 6 : 80;
  if (top + ph > vh - 8) top = r ? Math.max(8, r.top - ph - 6) : Math.max(8, vh - ph - 8);
  if (top < 8) top = 8;
  el.style.left = `${Math.round(left)}px`;
  el.style.top = `${Math.round(top)}px`;
  el.style.visibility = '';
  if (anchor && anchor.setAttribute) anchor.setAttribute('aria-expanded', 'true');

  el.querySelector('.sp-x').onclick = () => closeLifePickPop();
  el.querySelector('#spDone').onclick = () => {
    closeLifePickPop();
    const ta = root.querySelector('#lifeInput');
    if (ta) { try { ta.focus(); } catch (e) { /* 무시 */ } }
  };
  el.querySelector('#spClear').onclick = () => { sel.clear(); refreshLifePickUI(root, date); };
  el.querySelectorAll('[data-spid]').forEach(b => {
    b.onclick = () => {
      const id = b.dataset.spid;
      if (sel.has(id)) sel.delete(id); else sel.add(id);
      refreshLifePickUI(root, date);
    };
  });

  const onDown = e => {
    const t = e.target;
    if (el.contains(t)) return;
    if (anchor && anchor.contains && anchor.contains(t)) return;   // 버튼을 다시 누르면 click 이 새로 토글한다
    closeLifePickPop();
  };
  const onKey = e => {
    if (e.key !== 'Escape') return;
    if (document.body.classList.contains('sr-open')) return;   // 자리 정하기 전체화면이 열려 있으면 Esc 는 그 화면이 닫는다
    e.preventDefault();
    e.stopPropagation();
    closeLifePickPop();
  };
  const onScroll = e => { if (!(e && el.contains(e.target))) closeLifePickPop(); };
  const onResize = () => closeLifePickPop();
  document.addEventListener('pointerdown', onDown, true);
  document.addEventListener('keydown', onKey, true);
  window.addEventListener('scroll', onScroll, true);
  window.addEventListener('resize', onResize);
  lifePickPop = { el, anchor, onDown, onKey, onScroll, onResize };
  return el;
}

/** 오른쪽 카드만 다시 그린다 — 화면 전체 재렌더(일정 재조회)를 피한다 */
function repaintMemo(root, date) {
  const card = root.querySelector('#memoCard');
  if (!card) return;
  closeLifePickPop();
  if (livePadFlush) { try { livePadFlush(); } catch (e) { /* 무시 */ } livePadFlush = null; }
  if (livePad) { try { livePad.destroy(); } catch (e) { /* 무시 */ } livePad = null; }
  if (liveLifePad) { try { liveLifePad.destroy(); } catch (e) { /* 무시 */ } liveLifePad = null; }
  card.outerHTML = memoCardHTML(date);
  wireMemo(root, date);
}

function wireMemo(root, date) {
  const card = root.querySelector('#memoCard');
  if (!card) return;
  card.querySelectorAll('[data-ptab]').forEach(b => b.onclick = () => {
    if (app.memoMode === b.dataset.ptab) return;
    app.memoMode = b.dataset.ptab;
    repaintMemo(root, date);
  });
  if (app.memoMode === 'life') wireLife(root, date);
  else wirePen(root, date);
}

function wirePen(root, date) {
  const ps = periodsFor(date);
  const sel = app.selPeriod;
  const isLegacy = sel < 0;

  const canvas = root.querySelector('#memoCanvas');
  if (!canvas) return;

  const strokeSource = isLegacy ? (((dayOf(date) || {}).memo || {}).strokes || []) : ((ps[sel] || {}).strokes || []);
  /* v1.8.4 — 패드 ‘수업 필기’ 빠른 연속 획 누락 해결
     · 메모 탭(memo.js)처럼 쓰는 동안(연속 획)에는 저장을 완전히 보류한다 — 획마다 touch() → 220ms 뒤
       year 전체 IndexedDB 저장이 돌아 다음 획을 씹던 문제를 없앤다.
     · 마지막 획을 놓은 뒤 2.5초 조용할 때만 자동 저장(그 사이 새 pointerdown 이 오면 타이머를 다시 민다)
     · 저장 버튼 · 교시 전환 · 날짜/탭 이동(app.onCleanup) · 화면 숨김(visibilitychange hidden) · pagehide → 즉시 저장 */
  const PEN_IDLE_SAVE_MS = 2500;
  let padTimer = 0;
  let padDirty = false;
  let padPending = null;
  const setPadSaved = txt => { const sv = root.querySelector('#padSaved'); if (sv) sv.textContent = txt; };
  const commitPad = (opts = {}) => {
    if (padTimer) { clearTimeout(padTimer); padTimer = 0; }
    if (!padDirty) return false;
    const strokes = padPending || [];
    if (isLegacy) {
      const d = ensureDay(date);
      d.memo = d.memo || { strokes: [], text: '' };
      d.memo.strokes = strokes;
      d.updatedAt = new Date().toISOString();
    } else {
      setPeriodField(date, sel, 'strokes', strokes);
    }
    padDirty = false;
    padPending = null;
    setPadSaved(strokes.length ? '저장됨 ' + nowHHMM() : '');
    touch({ silent: true });
    if (opts.flushNow) { try { flushNow(); } catch (e) { /* 무시 */ } }
    return true;
  };
  const schedulePadSave = () => {
    if (padTimer) clearTimeout(padTimer);
    padTimer = setTimeout(() => { padTimer = 0; commitPad(); }, PEN_IDLE_SAVE_MS);
  };
  const penDownReset = () => { if (padTimer) { clearTimeout(padTimer); padTimer = 0; } };
  canvas.addEventListener('pointerdown', penDownReset);
  const onVisHidden = () => { if (document.hidden) commitPad({ flushNow: true }); };
  const onPageHide = () => { commitPad({ flushNow: true }); };
  document.addEventListener('visibilitychange', onVisHidden);
  window.addEventListener('pagehide', onPageHide);

  const pad = new PenPad(canvas, {
    strokes: strokeSource,
    tool: penState.tool,
    color: penState.color,
    penOnly: penState.penOnly,
    onChange: strokes => {
      padPending = strokes;
      padDirty = true;
      schedulePadSave();
    }
  });
  livePad = pad;
  const myFlush = () => { commitPad({ flushNow: true }); };
  livePadFlush = myFlush;
  app.onCleanup(() => {
    try { commitPad({ flushNow: true }); } catch (e) { /* 무시 */ }
    if (livePadFlush === myFlush) livePadFlush = null;
    document.removeEventListener('visibilitychange', onVisHidden);
    window.removeEventListener('pagehide', onPageHide);
    canvas.removeEventListener('pointerdown', penDownReset);
    try { pad.destroy(); } catch (e) { /* 무시 */ }
    if (livePad === pad) livePad = null;
  });

  const tools = root.querySelector('#penTools');
  tools.querySelectorAll('[data-tool]').forEach(b => b.onclick = () => {
    penState.tool = b.dataset.tool;
    pad.setTool(penState.tool);
    tools.querySelectorAll('[data-tool]').forEach(x => x.classList.toggle('on', x === b));
  });
  tools.querySelectorAll('[data-color]').forEach(b => b.onclick = () => {
    penState.color = b.dataset.color;
    pad.setColor(penState.color);
    if (penState.tool === 'eraser') { penState.tool = 'pen'; pad.setTool('pen'); }
    tools.querySelectorAll('[data-tool]').forEach(x => x.classList.toggle('on', x.dataset.tool === penState.tool));
    tools.querySelectorAll('[data-color]').forEach(x => x.classList.toggle('sel', x === b));
  });
  const po = root.querySelector('#penOnlyBtn');
  po.classList.toggle('on', penState.penOnly);
  po.onclick = () => {
    penState.penOnly = !penState.penOnly;
    setPenOnlyPref(penState.penOnly);                 // v1.8.1 — 토글 상태를 기기에 기억
    pad.setPenOnly(penState.penOnly);
    po.classList.toggle('on', penState.penOnly);
    toast(penState.penOnly ? '펜 전용 — 손바닥 터치는 무시합니다' : '펜 전용 해제 — 손으로도 그려집니다');
  };
  root.querySelector('#undoBtn').onclick = () => pad.undo();
  root.querySelector('#clearBtn').onclick = async () => {
    if (!(await confirmDlg(isLegacy ? '일지 전체 필기를 모두 지울까요?' : '이 교시 필기를 모두 지울까요?', { ok: '지우기', danger: true, title: '필기 지우기' }))) return;
    pad.clear();
    toast('필기를 지웠습니다');
  };
  root.querySelector('#saveBtn').onclick = async () => {
    commitPad({ flushNow: true });
    await flushNow();
    setPadSaved('저장됨 ' + nowHHMM());
    toast(isLegacy ? '일지 필기를 저장했습니다' : '필기·진도를 저장했습니다', 'ok');
  };

  // v1.7.0 — [ 전담 ] 1탭 토글 (그 날 그 교시만 켜고 끄기 · 왼쪽 시간표 배지도 바로 반영)
  const spb = root.querySelector('[data-spectoggle]');
  if (spb) spb.onclick = () => {
    if (isLegacy) return;
    const next = !isSpecialist(date, sel);
    setSpecialist(date, sel, next);
    touch({ silent: true });
    applySpecUI(root, date, sel);
    toast(next ? '전담 교과로 켰어요 — 오늘 일지에 바로 반영됩니다' : '전담 교과를 껐어요 — 오늘 일지에 바로 반영됩니다', 'ok');
  };

  // v1.4 — 과목 오른쪽 빈칸의 [+ 체크리스트]
  const chk = root.querySelector('[data-addchk]');
  if (chk) chk.onclick = () => {
    const p = histPeriod(date, sel);
    const subj = p && p.subject ? p.subject : '';
    const def = `${pad2(Number(date.slice(5, 7)))}/${pad2(Number(date.slice(8, 10)))}${subj ? '-' + subj : ''}`;
    openItemForm(null, { title: def, fromPeriod: p });
  };

  const pg = root.querySelector('#pgInput');
  const pr = root.querySelector('#prInput');
  if (!pg || !pr) return;
  /* v1.8.6 — 한 줄 진도: 평소엔 #prView 가로 스크롤 박스(손가락으로 쭉 밀어 읽기),
     탭하면 즉시 #prInput 입력칸으로 전환, blur·Enter 뒤에는 다시 #prView 스크롤 박스로.
     값 저장·교시 전환·동기화는 기존 input 이벤트·setPeriodField 를 그대로 쓴다. */
  const prView = root.querySelector('#prView');
  const prPlaceholder = '<span class="prph">오늘 배운 내용 한 줄</span>';
  const startPrEdit = () => {
    if (!prView || pr.disabled) return;
    prView.hidden = true;
    pr.hidden = false;
    try { pr.focus({ preventScroll: false }); } catch (e) { pr.focus(); }
    try { const n = pr.value.length; pr.setSelectionRange(n, n); } catch (e) { /* 무시 */ }
  };
  const endPrEdit = () => {
    if (!prView) return;
    pr.hidden = true;
    prView.hidden = false;
    const v = pr.value.trim();
    prView.classList.toggle('empty', !v);
    prView.innerHTML = v ? esc(v) : prPlaceholder;
    prView.scrollLeft = 0;
  };
  if (prView) {
    prView.addEventListener('click', startPrEdit);
    prView.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); startPrEdit(); } });
    pr.addEventListener('blur', () => { if (!pr.hidden) endPrEdit(); });
    pr.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); pr.blur(); }
    });
  }
  const syncRow = () => {
    const row = root.querySelector(`.period[data-period="${sel}"]`);
    if (!row) return;
    const p = periodsFor(date)[sel] || {};
    const pgEl = row.querySelector('.pg14');
    if (pgEl) {
      const twoPg = hasPageBreak(p.page);
      pgEl.innerHTML = p.page ? pageHTML(p.page) : '쪽수 —';
      pgEl.title = p.page || '';
      pgEl.classList.toggle('none', !p.page);
      pgEl.classList.toggle('two', twoPg);
    }
    const prEl = row.querySelector('.pr14');
    if (prEl) {
      prEl.textContent = p.progress || '진도 미입력 · 눌러서 적기';
      prEl.classList.toggle('empty', !p.progress);
    }
    fitTodayTimetable(root, row);          // v1.8.3 — 입력하는 대로 2줄·자동 축소 다시 맞춤
    row.classList.add('just');
    clearTimeout(row._t);
    row._t = setTimeout(() => row.classList.remove('just'), 900);
    const cnt = root.querySelector('#ttCount');
    if (cnt) {
      const filled = periodsFor(date).filter(x => x.page || x.progress).length;
      cnt.textContent = `${periodsFor(date).length}교시 · ${filled}개 진도 기록`;
    }
  };
  pg.addEventListener('input', () => { setPeriodField(date, sel, 'page', pg.value.trim()); syncRow(); touch({ silent: true }); });
  pr.addEventListener('input', () => { setPeriodField(date, sel, 'progress', pr.value.trim()); syncRow(); touch({ silent: true }); });
}

/** v1.7.0 — 전담 토글과 왼쪽 시간표 배지를 함께 맞춘다 (화면 전체를 다시 그리지 않는다) */
function applySpecUI(root, date, sel) {
  const on = isSpecialist(date, sel);
  const btn = root.querySelector('[data-spectoggle]');
  if (btn) {
    btn.classList.toggle('on', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    const b = btn.querySelector('b');
    if (b) b.textContent = on ? 'ON' : 'OFF';
  }
  const periodRow = root.querySelector(`.period[data-period="${sel}"]`);
  const p = periodsFor(date)[sel];
  if (!periodRow || !p) return;
  periodRow.classList.toggle('hasspec', on);
  const sj = periodRow.querySelector('.sj14');
  if (!sj) return;
  /* v1.8.8 — 전담을 켜고 끌 때 과목 칸을 통째로 다시 그린다: 전담+특별실이면 .both 2줄 정렬,
     아니면 한 줄 — 과목명이 알약에 밀려 사라지던 문제를 막는다 */
  const room = specialRoomOn(date, p.no);
  sj.classList.toggle('both', !!(on && room));
  sj.innerHTML = sj14InnerHTML(date, p, sel, on);
  fitTodayTimetable(root, periodRow);
}

/** 체크리스트 기본 이름에 쓸 '그 교시' 정보 */
function histPeriod(date, sel) {
  if (sel < 0) return null;
  const p = periodsFor(date)[sel];
  if (!p) return null;
  return { subject: p.subject || '', no: p.no, page: p.page || '', progress: p.progress || '' };
}

/* ───────── 생활 메모 → 학생정보 학생 메모 ───────── */
async function pickStudent(name, matches) {
  return new Promise(resolve => {
    let done = false;
    openModal({
      title: `몇 번 ${name}인가요?`, sub: '같은 이름이 여러 명이라 한 명을 골라야 합니다', size: 'slim', key: 'pickStudent',
      body: `<div class="picklist">
        ${matches.map(s => `<button class="pickrow" data-pick="${s.id}">
          <span class="no">${s.num}</span>
          <span class="nm">${esc(s.name)}</span>
          <span class="sub">${esc(s.birth || '')} ${s.gender ? '· ' + esc(s.gender) : ''}</span>
        </button>`).join('')}
      </div>`,
      footer: `<button class="btn soft" data-a="skip">학생 메모에는 남기지 않기</button>`,
      onClose: () => { if (!done) { done = true; resolve(null); } },
      onMount: ({ el, close }) => {
        el.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => {
          done = true; const id = b.dataset.pick; close(); resolve(id);
        });
        el.querySelector('[data-a=skip]').onclick = () => { done = true; close(); resolve(null); };
        el.querySelector('.x').addEventListener('click', () => { if (!done) { done = true; resolve(null); } });
      }
    });
  });
}

function findNameMatches(text) {
  const t = String(text || '');
  const out = [];
  students().forEach(s => {
    if (!s.name) return;
    if (t.includes(s.name)) out.push(s);
  });
  return out;
}

function wireLife(root, date) {
  const list = root.querySelector('#lifeList');
  const input = root.querySelector('#lifeInput');
  const count = root.querySelector('#lifeCount');
  const meta = root.querySelector('#memoMeta');
  if (!list) return;
  let editingId = null;
  const paint = (newId) => {
    const life = lifeNotesOf(date);
    list.innerHTML = life.length ? life.map(n => lifeItemHTML(n, n.id === editingId).replace('class="litem"', `class="litem${n.id === newId ? ' new' : ''}"`)).join('')
      : '<div class="empty" style="font-size:12px">아직 적어 둔 생활 메모가 없습니다</div>';
    if (count) count.textContent = life.length + '개';
    if (meta) meta.textContent = life.length + '개';
    list.scrollTop = list.scrollHeight;
  };
  paint(null);
  /* v1.8.11 — ‘+ 학생 선택’ 팝오버 · 칩 × 빼기 */
  const pickBtn = root.querySelector('#lifePickBtn');
  if (pickBtn) pickBtn.onclick = () => { if (lifePickPop) closeLifePickPop(); else openLifePickPop(root, date, pickBtn); };
  const chipsEl = root.querySelector('#lifeChips');
  if (chipsEl) chipsEl.addEventListener('click', e => {
    const b = e.target.closest('[data-unchip]');
    if (!b) return;
    lifeSelOf(date).delete(b.dataset.unchip);
    refreshLifePickUI(root, date);
  });
  app.onCleanup(() => closeLifePickPop());
  const saveEdit = (id) => {
    const inp = list.querySelector(`[data-editinput="${id}"]`);
    if (!inp) return;
    const val = inp.value.trim();
    if (!val) { toast('내용을 적어 주세요', 'err'); inp.focus(); return; }
    const n = updateLifeNote(date, id, val);
    if (!n) return;
    editingId = null;
    touch();
    paint(null);
    toast('생활 메모를 고쳤습니다 · 기록 시각은 그대로', 'ok');
  };
  list.addEventListener('click', e => {
    const ed = e.target.closest('[data-editnote]');
    if (ed) { editingId = ed.dataset.editnote; paint(null); const inp = list.querySelector('[data-editinput]'); if (inp) { inp.focus(); try { inp.setSelectionRange(inp.value.length, inp.value.length); } catch (err) { /* 무시 */ } } return; }
    const sv = e.target.closest('[data-savenote]');
    if (sv) { saveEdit(sv.dataset.savenote); return; }
    const cn = e.target.closest('[data-cancelnote]');
    if (cn) { editingId = null; paint(null); return; }
    const b = e.target.closest('[data-delnote]');
    if (!b) return;
    removeLifeNote(date, b.dataset.delnote);
    touch();
    paint(null);
    toast('생활 메모를 지웠습니다');
  });
  list.addEventListener('keydown', e => {
    const inp = e.target.closest('[data-editinput]');
    if (!inp) return;
    if (e.key === 'Enter') { e.preventDefault(); saveEdit(inp.dataset.editinput); }
    else if (e.key === 'Escape') { e.preventDefault(); editingId = null; paint(null); }
  });
  /* v1.8.8 — 생활 메모 손글씨 → 텍스트 (버튼을 누를 때만 Gemini로 인식) */
  const penToggle = root.querySelector('#lifePenToggle');
  const penBox = root.querySelector('#lifePenBox');
  const penMsg = root.querySelector('#lifePenMsg');
  const penClear = root.querySelector('#lifePenClear');
  const penRecog = root.querySelector('#lifePenRecog');
  const openPen = (on) => {
    if (!penBox) return;
    penBox.hidden = !on;
    if (penToggle) {
      penToggle.classList.toggle('on', on);
      penToggle.setAttribute('aria-pressed', on ? 'true' : 'false');
      penToggle.textContent = on ? '✍️ 펜으로 쓰기 닫기' : '✍️ 펜으로 쓰기';
    }
    if (on) {
      if (!liveLifePad) {
        const cv = root.querySelector('#lifePad');
        if (!cv) return;
        const pad = new PenPad(cv, {
          color: PEN_COLORS[0], penOnly: penOnlyPref(),
          onChange: () => { if (penMsg) penMsg.textContent = ''; }
        });
        liveLifePad = pad;
        /* 화면 전체가 다시 그려질 때(기록·저장 알림 등) 떨어진 판을 정리한다 */
        app.onCleanup(() => { if (liveLifePad === pad) { try { pad.destroy(); } catch (e) { /* 무시 */ } liveLifePad = null; } });
      } else liveLifePad.resize();
    }
  };
  if (penToggle) penToggle.onclick = () => openPen(penBox && penBox.hidden);
  if (penClear) penClear.onclick = () => { if (liveLifePad) liveLifePad.clear(); if (penMsg) penMsg.textContent = ''; };
  if (penRecog) penRecog.onclick = async () => {
    if (!liveLifePad || liveLifePad.isEmpty()) { toast('펜으로 써 주세요', 'err'); return; }
    if (!hasGeminiKey()) {
      if (penMsg) penMsg.textContent = '⚙ 설정 → 기타 설정에 Gemini API 키를 넣어 주세요';
      toast('설정 → 기타 설정에 Gemini API 키를 넣어 주세요', 'err');
      return;
    }
    const old = penRecog.textContent;
    penRecog.disabled = true; penRecog.textContent = '✨ 인식 중…';
    if (penMsg) penMsg.textContent = '';
    try {
      const r = await recognizeHandwriting(liveLifePad.canvas);
      const t = String((r && r.text) || '').trim();
      if (!t) { if (penMsg) penMsg.textContent = '글씨를 읽지 못했어요 — 다시 써 보세요'; toast('글씨를 읽지 못했어요', 'err'); return; }
      const cur = input.value.replace(/\s+$/, '');
      input.value = cur ? cur + ' ' + t : t;
      input.focus();
      liveLifePad.clear();
      if (penMsg) penMsg.textContent = '✨ 글자로 옮겼어요 — 고친 뒤 [기록]';
    } catch (e) {
      const msg = (e && e.message) || '인식하지 못했어요';
      if (penMsg) penMsg.textContent = msg;
      toast(msg, 'err');
    } finally {
      penRecog.disabled = false; penRecog.textContent = old;
    }
  };
  const add = async () => {
    const text = input.value.trim();
    if (!text) { input.focus(); return; }
    /* v1.8.11 — 학생을 골랐으면 고른 학생 ‘각각’의 누가기록에 같은 내용을 그대로 복사한다 */
    const picked = lifeSelectedStudents(date);
    if (picked.length) {
      const ids = picked.map(s => s.id);
      const n = addLifeNote(date, text, null, ids[0], ids);
      ids.forEach(id => addStudentLifeMemo(id, text, n.at, n.id));
      lifeSelOf(date).clear();
      closeLifePickPop();
      input.value = '';
      touch();
      paint(n.id);
      refreshLifePickUI(root, date);
      toast(`${ids.length}명 누가기록에 넣었어요`, 'ok');
      return;
    }
    const matches = findNameMatches(text);
    let sid = null;
    let namePicked = '';
    if (matches.length === 1) { sid = matches[0].id; namePicked = matches[0].name; }
    else if (matches.length > 1) {
      sid = await pickStudent(matches[0].name, matches);
      if (sid) namePicked = (studentById(sid) || {}).name || '';
    }
    const n = addLifeNote(date, text, null, sid);
    if (sid) addStudentLifeMemo(sid, text, n.at, n.id);
    input.value = '';
    touch();
    paint(n.id);
    const at = new Date(n.at);
    toast(sid
      ? `생활 메모 · ${namePicked} 누가기록에도 남겼습니다 (${pad2(at.getHours())}:${pad2(at.getMinutes())})`
      : `생활 메모에 기록했습니다 (${pad2(at.getMonth() + 1)}/${pad2(at.getDate())} ${pad2(at.getHours())}:${pad2(at.getMinutes())})`, 'ok');
  };
  root.querySelector('#lifeAdd').onclick = add;
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); add(); } });
}
