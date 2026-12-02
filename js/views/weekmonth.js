/* ══════════════════════════════════════════════════════════════
   views/weekmonth.js — ② 주간·월간 (v1.4)
   · 주간: 왼쪽 시간표&진도 + 이번 주 메모 / 오른쪽 그 날(일정&마감 + 메모)
   · 월간: 왼쪽 달력(조금 줄임) + 학기말까지 남은 수업시수 / 오른쪽 그 날
   · 학사일정 올리기 · 주간학습계획 가져오기 · 구글 학사일정·업무 함께 표시
   ══════════════════════════════════════════════════════════════ */
import {
  S, Y, students, periodsFor, eventsOn, dayOf, isSchoolDay, addEvent,
  holidayOn, isVacation, vacationsFor, monthAttendance, strokeCount, lifeNotesOf,
  dayMemoOf, setDayMemoText, setDayMemoStrokes, dayMemoHas, remainingHours,
  semesterEndOf, applyWeekPlan, addScheduleItems, touch, leaveCounts, quarterOf,
} from '../store.js';
import { app } from '../runtime.js';
import {
  esc, korDate, korMonth, monthDays, monthOf, mondayOf, addDaysISO, addMonthsISO,
  shortMD, todayISO, wdName, isWeekend, subjectClass, pad2
} from '../util.js';
import { onClick, openModal, toast, confirmDlg } from '../ui.js';
import { listMonth, listDay, isConfigured as calConfigured, hasCalendar, eventTimeLabel } from '../gcal.js';
import { PenPad, PEN_COLORS } from '../pen.js';

const KIND_LABEL = { school: '학사', counsel: '상담', due: '마감', work: '업무' };
let dayPad = null;
let thumbPads = [];

export function renderWeekMonth(root) {
  const date = app.wmDate || todayISO();
  const mode = app.wmMode || 'week';
  const sel = selectedDay(date, mode);
  if (mode === 'week') app.wmSel = sel;
  root.innerHTML = `
    <div class="view v14wm">
      ${toolbarHTML(date, mode)}
      <div class="grid-wm">
        <div class="col wmleft">
          ${mode === 'week' ? weekCardHTML(date) : monthCardHTML(date)}
          ${mode === 'week' ? weekNotesCard(date, sel) : remainCard(date)}
        </div>
        <div class="col wmright">
          ${dayMemoCardHTML(sel, mode)}
          ${mode === 'week' ? weekEventsCard(date) : glanceCard(date)}
        </div>
      </div>
    </div>`;
  wire(root, date, mode, sel);
  mountDayPad(root, sel);
  paintGcalMonth(root, date, mode);
  paintDayEvents(root, sel);
  paintWeekEvents(root, date);
  paintWeekThumbs(root, date);
}

/* ───────── 위 띠 ───────── */
function rangeTitle(date, mode) {
  if (mode === 'week') {
    const mon = mondayOf(date), fri = addDaysISO(mon, 4);
    return `${mon.slice(0, 4)}년 ${Number(mon.slice(5, 7))}월 ${Number(mon.slice(8, 10))}일 – ${Number(fri.slice(5, 7))}월 ${Number(fri.slice(8, 10))}일`;
  }
  const { year, month } = monthOf(date);
  return korMonth(year, month);
}

function toolbarHTML(date, mode) {
  const isNow = mode === 'week'
    ? mondayOf(date) === mondayOf(todayISO())
    : date.slice(0, 7) === todayISO().slice(0, 7);
  return `<div class="daybar wmbar">
    <div class="seg" id="wmSeg">
      <button data-mode="week" class="${mode === 'week' ? 'on' : ''}">📅 주간 보기</button>
      <button data-mode="month" class="${mode === 'month' ? 'on' : ''}">🗓 월간 보기</button>
    </div>
    <div class="nav">
      <button data-nav="-1" title="이전">◀</button>
      <button data-nav="1" title="다음">▶</button>
    </div>
    <div class="datetitle">${esc(rangeTitle(date, mode))}</div>
    ${isNow ? '' : `<button class="todaybtn" data-now="1">${mode === 'week' ? '이번 주' : '이번 달'}</button>`}
    <div class="push"></div>
    ${mode === 'week' ? '<button class="btn sm soft" data-weekplan="1">📚 주간학습계획 가져오기</button>' : ''}
    <button class="btn sm soft" data-schedimp="1">📄 학사일정 올리기</button>
  </div>`;
}

/* ───────── 주간 ───────── */
function weekDaysOf(date) { const mon = mondayOf(date); return [0, 1, 2, 3, 4].map(i => addDaysISO(mon, i)); }

function selectedDay(date, mode) {
  const days = weekDaysOf(date);
  if (mode === 'week') {
    if (app.wmSel && days.includes(app.wmSel)) return app.wmSel;
    return days.includes(todayISO()) ? todayISO() : days[0];
  }
  return app.wmDate || todayISO();
}

function weekCardHTML(date) {
  const days = weekDaysOf(date);
  const today = todayISO();
  let maxP = 0;
  days.forEach(d => { maxP = Math.max(maxP, periodsFor(d).length); });
  maxP = Math.max(maxP, 5);

  const head = `<div class="corner">교시</div>` + days.map(d => {
    const h = holidayOn(d), vac = isVacation(d), wd = isWeekend(d);
    const notes = strokeCount(d) || lifeNotesOf(d).length || dayMemoHas(d) ? '<span class="wdot" title="메모 있음"></span>' : '';
    return `<div class="wd-head ${d === today ? 'today' : ''} ${h || vac ? 'holiday' : ''} ${app.wmSel === d ? 'sel' : ''}" data-wday="${d}" title="${esc(korDate(d))} — 눌러서 그 날 메모">
      <span class="nm">${wdName(d)} ${notes}</span>
      <span class="dt">${shortMD(d)}${d === today ? ' · 오늘' : ''}${h ? ' · ' + esc(h.name) : vac ? ' · 방학' : wd ? ' · 주말' : ''}</span>
    </div>`;
  }).join('');

  // 날짜별 일정 줄 (지역 일정 + 구글) — 학사일정이 달력 곳곳에 보이게
  const evrow = `<div class="corner ev">일정</div>` + days.map(d => {
    const evs = eventsOn(d);
    const h = holidayOn(d), vac = isVacation(d);
    const off = h || vac;
    const offChip = h ? `<span class="wevtag hol">🎌 ${esc(h.name || '휴일')}</span>` : vac ? '<span class="wevtag vac">🏖 방학</span>' : '';
    const room = off ? 1 : 2;
    return `<div class="week-evcell ${off ? 'off' : ''}" data-wev="${d}">
      ${offChip}${evs.slice(0, room).map(e => `<span class="wevtag ${e.kind}">${esc(e.title)}</span>`).join('')}
    </div>`;
  }).join('');

  const rows = [];
  for (let i = 0; i < maxP; i++) {
    rows.push(`<div class="corner">${i + 1}교시</div>`);
    days.forEach(d => {
      const off = holidayOn(d) || isVacation(d);
      if (off) {
        rows.push(`<div class="week-cell holiday ${i === 0 ? 'first' : ''}">${i === 0 ? `<span class="holchip">${esc(holidayOn(d) ? (holidayOn(d).name || '공휴일') : '방학')}</span>` : ''}</div>`);
        return;
      }
      const ps = periodsFor(d);
      const p = ps[i];
      if (!p) { rows.push(`<div class="week-cell empty">—</div>`); return; }
      rows.push(`<div class="week-cell" data-open="${d}">
        <div class="sj">${esc(p.subject || '—')}${p.page ? ` <span class="pagebadge">${esc(p.page)}</span>` : ''}</div>
        ${p.progress ? `<div class="pr">${esc(p.progress)}</div>` : ''}
      </div>`);
    });
  }

  return `<section class="card weekcard">
    <div class="card-hd"><h2>📅 이번 주 시간표 &amp; 진도</h2>
      <span class="sub">칸을 누르면 그 날 일지로 · 날짜를 누르면 오른쪽 메모</span></div>
    <div class="card-bd">
      <div class="week-scroll"><div class="week-grid wg14">${head}${evrow}${rows.join('')}</div></div>
    </div>
  </section>`;
}

/* ───────── 월간 ───────── */
function monthCardHTML(date) {
  const { year, month } = monthOf(date);
  const lead = (new Date(year, month - 1, 1).getDay() + 6) % 7; // 월요일 시작
  const days = monthDays(year, month);
  const cells = [];
  for (let i = lead; i > 0; i--) cells.push(mdayHTML(addDaysISO(days[0], -i), true));
  days.forEach(d => cells.push(mdayHTML(d, false)));
  const total = lead + days.length;
  const tail = (7 - (total % 7)) % 7;
  for (let i = 1; i <= tail; i++) cells.push(mdayHTML(addDaysISO(days[days.length - 1], i), true));

  const dow = ['월', '화', '수', '목', '금', '토', '일'].map((w, i) =>
    `<span class="${i === 5 ? 'sat' : i === 6 ? 'sun' : ''}">${w}</span>`).join('');

  return `<section class="card monthcard mc14">
    <div class="card-hd"><h2>🗓 ${month}월 달력</h2>
      <span class="sub">일정 · 상담 · 마감 · 학사일정</span></div>
    <div class="card-bd">
      <div class="mdow">${dow}</div>
      <div class="month-grid" id="monthGrid">${cells.join('')}</div>
      <div class="legend">
        <span><i style="background:#F0E4C8"></i>학사일정</span>
        <span><i style="background:#CBE7DD"></i>상담</span>
        <span><i style="background:#F2DAD6"></i>마감</span>
        <span><i style="background:#DCE7F8"></i>업무</span>
        <span style="margin-left:auto;color:#B6B0A2">날짜를 누르면 오른쪽에 그 날 메모</span>
      </div>
    </div>
  </section>`;
}

function mdayHTML(d, out) {
  const evs = eventsOn(d);
  const h = holidayOn(d), vac = isVacation(d), wd = isWeekend(d);
  const today = todayISO();
  const sel = (app.wmDate === d);
  const badge = h ? `<span class="badge hol">${esc(h.name || '휴')}</span>` : vac ? '<span class="badge vac">방학</span>' : '';
  const show = evs.slice(0, 3);       // v1.4-2 — 달성이 커져 일정을 한 칸 더
  const more = evs.length - show.length;
  return `<div class="mday ${out ? 'out' : ''} ${wd ? (new Date(d + 'T00:00:00').getDay() === 0 ? 'sun' : 'sat') : ''} ${d === today ? 'today' : ''} ${sel ? 'sel' : ''}" data-day="${d}">
    <div class="dn">${Number(d.slice(8, 10))}${d === today ? '<span class="pill mint" style="font-size:8px;padding:0 4px">오늘</span>' : ''}</div>
    ${badge}
    <div class="evs" data-evs="${d}">
      ${show.map(e => `<div class="mev ${e.kind}">${esc(e.title)}</div>`).join('')}
      ${more > 0 ? `<div class="more">+${more}개</div>` : ''}
    </div>
  </div>`;
}

/* ───────── 그 날 (오른쪽) — 일정&마감 + 메모 ───────── */
function dayMemoCardHTML(d, mode) {
  const h = holidayOn(d), vac = isVacation(d);
  const off = h || vac;
  const m = dayMemoOf(d);
  const has = dayMemoHas(d);
  return `<section class="card daycard daymemo" id="dayMemoCard">
    <div class="card-hd daymemo-hd">
      <h2>${esc(korDate(d, false))} <span class="wd14">${wdName(d)}요일</span></h2>
      ${d === todayISO() ? '<span class="pill mint">오늘</span>' : ''}
      ${h ? `<span class="pill coral">${esc(h.name || '공휴일')}</span>` : vac ? '<span class="pill blue">방학</span>' : ''}
      <div class="push"></div>
      <button class="btn sm dark" data-openjournal="1">이 날 일지 열기 →</button>
    </div>
    <div class="card-bd daymemo-bd">
      <div class="sec-t">🗓 일정 &amp; 마감 <span class="tag">구글 학사일정·업무 포함</span></div>
      <div class="devlist" id="devList">
        ${eventsOn(d).length ? eventsOn(d).map(evRow).join('') : '<div class="empty" style="font-size:11px">일정 없음</div>'}
      </div>

      <div class="sec-t">📝 메모 <span class="tag">손글씨 · 글</span>
        <span class="push"></span>
        <span class="memostate ${has ? 'on' : ''}" id="memoState">${has ? '메모 있음' : '비어 있음'}</span>
      </div>
      <div class="dmemo">
        <textarea id="dayMemoText" aria-label="그 날 메모" placeholder="그 날 반드시 챙길 것 · 알림 · 손글씨로 적어도 됩니다">${esc(m.text)}</textarea>
        <div class="dpad">
          <canvas id="dayMemoPad"></canvas>
          <div class="dpadbar">
            <button class="tool on" data-mtool="pen" title="펜">✏️</button>
            <button class="tool" data-mtool="eraser" title="지우개">🧽</button>
            <span class="push"></span>
            <button class="tool" data-mundo="1" title="마지막 획 지우기">↶</button>
            <button class="tool" data-mclear="1" title="이 날 손글씨 지우기">🗑</button>
          </div>
        </div>
      </div>
      <div class="dacts">
        <button class="btn sm soft" data-convertmemo="1">✨ 글자로 변환</button>
        <button class="btn sm soft" data-tocal="1">📅 달력에 옮기기</button>
        <button class="btn sm soft" data-keepmemo="1">📝 메모로 남기기</button>
      </div>
      <div class="dnote">${off ? '수업 없는 날 — 일정과 메모는 그대로 남습니다.' : '메모는 그 날짜에 바로 저장됩니다.'}</div>
    </div>
  </section>`;
}

function evRow(e) {
  return `<div class="dev ${e.kind}">
    <span class="k">${KIND_LABEL[e.kind] || ''}</span>
    <span class="t">${esc(e.title)}</span>
    ${e.time ? `<span class="tm">${esc(e.time)}</span>` : ''}
  </div>`;
}
function evRowGc(e) {
  const name = e.calendarName || '';
  const kind = name === '학사일정' ? 'school' : 'work';
  return `<div class="dev ${kind} gc" title="${esc(name || '구글 캘린더')}">
    <span class="k">${name === '학사일정' ? '학사일정' : '업무'}</span>
    <span class="t">${esc(e.title)}</span>
    <span class="tm">${esc(eventTimeLabel(e))}</span>
  </div>`;
}

/* ───────── 주간 오른쪽 아래 — 주요 학사일정 (지역 + 구글 학사일정·업무) ───────── */
function weekEventsCard(date) {
  const days = weekDaysOf(date);
  const evs = [];
  days.forEach(d => eventsOn(d).forEach(e => evs.push({ ...e, d, src: 'local' })));
  evs.sort((a, b) => (a.d + ' ' + (a.time || '')).localeCompare(b.d + ' ' + (b.time || '')));
  const cnt = k => evs.filter(e => e.kind === k).length;
  return `<section class="card wmevcard" id="wmevCard">
    <div class="card-hd"><h2>📌 주요 학사일정</h2>
      <span class="sub">${shortMD(days[0])} – ${shortMD(days[4])} · <b id="wmevCnt">${evs.length}</b>건</span></div>
    <div class="card-bd">
      <div class="wmevlist" id="wmevList">
        ${evs.length ? evs.map(e => `<div class="wev ${e.kind}">
          <span class="wd">${Number(e.d.slice(5, 7))}/${Number(e.d.slice(8, 10))} <i>${wdName(e.d)}</i></span>
          <span class="wt">${KIND_LABEL[e.kind] ? `<span class="wk ${e.kind}">${KIND_LABEL[e.kind]}</span>` : ''}${esc(e.title)}</span>
          ${e.time ? `<span class="wtime">${esc(e.time)}</span>` : ''}
        </div>`).join('') : '<div class="empty">이번 주에 적어 둔 일정이 없습니다</div>'}
      </div>
      <div class="wmevfoot" id="wmevFoot">학사 ${cnt('school')} · 상담 ${cnt('counsel')} · 마감 ${cnt('due')} · 업무 ${cnt('work')}</div>
    </div>
  </section>`;
}

/** 구글 학사일정·업무까지 합쳐 주요 학사일정 카드를 다시 칠한다 */
function paintWeekEvents(root, date) {
  const box = root.querySelector('#wmevList');
  if (!box || !hasCalendar()) return;
  const days = weekDaysOf(date);
  gcalMapFor(days).then(map => {
    if (!map || !box.isConnected) return;
    const evs = [];
    days.forEach(d => eventsOn(d).forEach(e => evs.push({ ...e, d })));
    Object.entries(map).forEach(([d, list]) => list.forEach(ev => {
      if (!days.includes(d)) return;
      evs.push({
        d, title: ev.title, time: eventTimeLabel(ev) === '종일' ? '' : eventTimeLabel(ev),
        kind: ev.calendarName === '학사일정' ? 'school' : 'work', gc: true, cal: ev.calendarName,
      });
    }));
    evs.sort((a, b) => (a.d + ' ' + (a.time || '')).localeCompare(b.d + ' ' + (b.time || '')));
    const cnt = k => evs.filter(e => e.kind === k).length;
    box.innerHTML = evs.length ? evs.map(e => `<div class="wev ${e.kind} ${e.gc ? 'gc' : ''}" title="${esc(e.gc ? (e.cal + ' 캘린더') : '학급일지 일정')}">
        <span class="wd">${Number(e.d.slice(5, 7))}/${Number(e.d.slice(8, 10))} <i>${wdName(e.d)}</i></span>
        <span class="wt">${KIND_LABEL[e.kind] ? `<span class="wk ${e.kind}">${KIND_LABEL[e.kind]}</span>` : ''}${esc(e.title)}</span>
        ${e.time ? `<span class="wtime">${esc(e.time)}</span>` : ''}
      </div>`).join('') : '<div class="empty">이번 주에 적어 둔 일정이 없습니다</div>';
    const n = root.querySelector('#wmevCnt');
    if (n) n.textContent = evs.length;
    const f = root.querySelector('#wmevFoot');
    if (f) f.textContent = `학사 ${cnt('school')} · 상담 ${cnt('counsel')} · 마감 ${cnt('due')} · 업무 ${cnt('work')}`;
  });
}

/* ───────── 이번 주 메모 (왼쪽 아래) ───────── */
function weekNotesCard(date, sel) {
  const days = weekDaysOf(date);
  return `<section class="card weeknotes">
    <div class="card-hd"><h2>🗒 이번 주 메모</h2><span class="sub">오른쪽에서 적은 글·손글씨가 여기 모입니다</span></div>
    <div class="card-bd">
      <div class="wnlist">
        ${days.map(d => {
    const m = dayMemoOf(d);
    const text = String(m.text || '').split('\n')[0];
    const strokes = (m.strokes || []).length;
    return `<button class="wnrow ${d === sel ? 'on' : ''}" data-wsel="${d}">
          <span class="wnd">${shortMD(d)} <i>${wdName(d)}</i></span>
          <span class="wtx ${text ? '' : 'none'}">${text ? esc(text) : (strokes ? '손글씨로 적음' : '메모 없음')}</span>
          ${strokes ? `<canvas class="wthumb" data-thumb="${d}" width="120" height="34" title="손글씨 ${strokes}획"></canvas>` : '<span class="wthumb-slot"></span>'}
          ${strokes ? '<span class="wpen">손글씨</span>' : '<span class="wpen-slot"></span>'}
          <span class="wgo">→</span>
        </button>`;
  }).join('')}
      </div>
    </div>
  </section>`;
}

/* ───────── 남은 수업시수 (월간 왼쪽 아래 · 주간 '이번 주 메모'와 같은 높이) ───────── */
function remainCard(date) {
  const r = remainingHours(addDaysISO(todayISO(), 1));
  const { year, month } = monthOf(date);
  const days = monthDays(year, month);
  const workdays = days.filter(isSchoolDay).length;
  const base = Number(S.settings.baseWorkdays) || 15;
  const diff = workdays - base;
  const diffLabel = diff > 0 ? `+${diff}일` : diff === 0 ? '±0일' : `${diff}일`;
  return `<section class="card remaincard" id="remainCard">
    <div class="card-hd remain-hd"><h2>📊 학기말까지 남은 수업시수</h2>
      <span class="sub">${esc(shortMD(r.from))} – ${esc(shortMD(r.to))} · 내일부터</span>
      <span class="push"></span>
      <span class="pill ${diff > 0 ? 'coral' : diff < 0 ? 'blue' : ''}">${workdays}일 · ${base}일 기준 ${diffLabel}</span>
    </div>
    <div class="card-bd">
      <div class="remtop">
        <div class="rt"><b>${r.days}</b><span>남은 수업일수</span></div>
        <div class="rt"><b>${r.total}</b><span>남은 총 시수</span></div>
      </div>
      <div class="remchips">
        ${r.bySubject.map(s => `<div class="remchip" title="${esc(s.subject)} ${s.n}시간"><span class="rs">${esc(s.subject)}</span><b>${s.n}</b></div>`).join('')}
      </div>
      <div class="remnote">정해진 주간 시간표 기준 · 공휴일·방학 뺀 수업일수 · 학기말 ${esc(r.to)}</div>
    </div>
  </section>`;
}

/* ───────── 월간 오른쪽 아래 — 📊 이번 달 한눈에 (v1.3 카드 복구) ───────── */
function glanceCard(date) {
  const { year, month } = monthOf(date);
  const days = monthDays(year, month);
  const ym = date.slice(0, 7);
  const workdays = days.filter(isSchoolDay).length;
  const base = Number(S.settings.baseWorkdays) || 15;
  const diff = workdays - base;
  const diffLabel = diff > 0 ? `+${diff}일` : diff === 0 ? '0일' : `${diff}일`;
  const cls = diff > 0 ? 'plus' : diff < 0 ? 'minus' : '';
  const st = monthAttendance(year, month);
  const counsel = (Y().counsel || []).filter(c => String(c.date || '').slice(0, 7) === ym && c.type === 'parent');
  const dues = (Y().checklists || []).filter(c => String(c.due || '').slice(0, 7) === ym);
  const school = (Y().events || []).filter(e => e.kind === 'school' && String(e.date).slice(0, 7) === ym);
  const vac = vacationsFor(year).filter(v => v.from && v.to && v.from.slice(0, 7) <= ym && v.to.slice(0, 7) >= ym);
  return `<section class="card glancecard" id="glanceCard">
    <div class="card-hd"><h2>📊 이번 달 한눈에</h2><span class="sub">${month}/1 – ${month}/${days.length}</span></div>
    <div class="card-bd">
      <div class="glance-head">
        <span class="big ${cls}">기준 ${diffLabel}</span>
        <span class="pill ${diff > 0 ? 'coral' : diff < 0 ? 'blue' : ''}">${diff > 0 ? '일이 많은 달' : diff < 0 ? '여유 있는 달' : '평소와 같음'}</span>
        <span class="pill mint" style="margin-left:auto">출석률 ${st.rate}%</span>
      </div>
      <div class="glance">
        <div class="g"><b>${workdays}</b><span>정상 근무일</span></div>
        <div class="g"><b>${counsel.length}</b><span>학부모 상담</span></div>
        <div class="g"><b>${dues.length}</b><span>주요 마감</span></div>
      </div>
      <div class="glance-sub">정상근무 ${workdays}일 · ${base}일 기준 ${diffLabel}${vac.length ? ' · 방학 있음' : ''}${school.length ? ` · 학사일정 ${school.length}건` : ''}</div>
      <div class="glance-note">주말·공휴일${vac.length ? '·방학' : ''}을 뺀 수업일수 · 출석률은 ${st.elapsed}일까지 기록으로 셈했습니다</div>
    </div>
  </section>`;
}

/* ───────── 구글 캘린더 — 월 단위 한 번에 받아 칸·오른쪽에 채운다 ───────── */
let gcSeq = 0;
async function gcalMapFor(days) {
  if (!hasCalendar()) return null;
  const yms = [...new Set(days.map(d => d.slice(0, 7)))];
  const map = {};
  for (const ym of yms) {
    const r = await listMonth(ym);
    if (r && r.ok) (r.events || []).forEach(ev => {
      const key = String(ev.start || '').slice(0, 10);
      (map[key] = map[key] || []).push(ev);
    });
  }
  return map;
}

function paintGcalMonth(root, date, mode) {
  if (!hasCalendar()) return;
  const my = ++gcSeq;
  const { year: gy, month: gm } = monthOf(date);
  const days = mode === 'week' ? weekDaysOf(date) : monthDays(gy, gm);
  gcalMapFor(days).then(map => {
    if (!map || my !== gcSeq || !root.isConnected) return;
    if (mode === 'month') {
      Object.entries(map).forEach(([d, list]) => {
        const evs = root.querySelector(`.evs[data-evs="${d}"]`);
        if (!evs) return;
        list.slice(0, 2).forEach(ev => {
          const kind = ev.calendarName === '학사일정' ? 'school' : 'work';
          const el = document.createElement('div');
          el.className = `mev gc ${kind}`;
          el.title = `${ev.calendarName || '구글 캘린더'} · ${eventTimeLabel(ev) || '종일'}`;
          el.textContent = `${ev.calendarName === '학사일정' ? '학' : '업'} ${ev.title}`;
          evs.insertBefore(el, evs.querySelector('.more'));
        });
      });
    } else {
      days.forEach(d => {
        const cell = root.querySelector(`[data-wev="${d}"]`);
        const list = map[d] || [];
        if (!cell || !list.length) return;
        const hol = cell.querySelector('.wevtag.hol, .wevtag.vac');
        const localN = cell.querySelectorAll('.wevtag').length;
        const room = Math.max(0, (hol ? 2 : 2) - localN);
        list.slice(0, room).forEach(ev => {
          const kind = ev.calendarName === '학사일정' ? 'school' : 'work';
          const el = document.createElement('span');
          el.className = `wevtag ${kind} gc`;
          el.title = `${ev.calendarName || '구글 캘린더'} · ${ev.title}`;
          el.textContent = ev.title;
          if (hol) hol.after(el); else cell.appendChild(el);
        });
      });
    }
  });
}

function paintDayEvents(root, d) {
  const box = root.querySelector('#devList');
  if (!box || !hasCalendar()) return;
  listDay(d).then(r => {
    if (!r || !r.ok || !box.isConnected) return;
    const local = eventsOn(d);
    const gc = r.events || [];
    if (!local.length && !gc.length) { box.innerHTML = '<div class="empty" style="font-size:11px">일정 없음</div>'; return; }
    box.innerHTML = local.map(evRow).join('') + gc.map(evRowGc).join('');
  });
}

/* ───────── 손글씨 썸네일 (이번 주 메모) ───────── */
function paintWeekThumbs(root, date) {
  thumbPads.forEach(p => { try { p.destroy(); } catch (e) { /* 무시 */ } });
  thumbPads = [];
  root.querySelectorAll('[data-thumb]').forEach(cv => {
    const d = cv.dataset.thumb;
    const strokes = (dayMemoOf(d).strokes) || [];
    const pad = new PenPad(cv, { strokes, readOnly: true, color: PEN_COLORS[0], minStrokePx: 2.6 });
    thumbPads.push(pad);
  });
  app.onCleanup(() => { thumbPads.forEach(p => { try { p.destroy(); } catch (e) { /* 무시 */ } }); thumbPads = []; });
}

/* ───────── 이벤트 묶기 ───────── */
function wire(root, date, mode, sel) {
  root.querySelectorAll('[data-nav]').forEach(b => b.onclick = () => {
    const dir = Number(b.dataset.nav);
    if (mode === 'week') app.wmDate = addDaysISO(mondayOf(app.wmDate), dir * 7);
    else app.wmDate = addMonthsISO(app.wmDate, dir);
    app.wmSel = null;
    app.render();
  });
  root.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => {
    app.wmMode = b.dataset.mode;
    app.wmSel = null;
    app.render();
  });
  const nowBtn = root.querySelector('[data-now]');
  if (nowBtn) nowBtn.onclick = () => { app.wmDate = todayISO(); app.wmSel = null; app.render(); };

  onClick(root, '[data-day]', (e, el) => {
    if (mode === 'week') return;
    app.wmDate = el.dataset.day;
    app.render();
  });
  onClick(root, '[data-wday]', (e, el) => {
    app.wmSel = el.dataset.wday;
    app.render();
  });
  onClick(root, '[data-wsel]', (e, el) => {
    app.wmSel = el.dataset.wsel;
    app.render();
  });
  onClick(root, '[data-openjournal]', () => {
    app.date = mode === 'week' ? sel : (app.wmDate || todayISO());
    app.selPeriod = null;
    app.go('today');
  });

  root.querySelectorAll('.week-cell[data-open]').forEach(c => c.onclick = () => {
    app.date = c.dataset.open;
    app.selPeriod = null;
    app.go('today');
  });

  onClick(root, '[data-schedimp]', () => openScheduleImport());
  const wp = root.querySelector('[data-weekplan]');
  if (wp) wp.onclick = () => openWeekPlanImport(date);

  // ── 오른쪽 메모 편집 ──
  const ta = root.querySelector('#dayMemoText');
  if (ta) {
    ta.addEventListener('input', () => {
      setDayMemoText(sel, ta.value);
      touch({ silent: true });
      const st = root.querySelector('#memoState');
      if (st) { st.textContent = dayMemoHas(sel) ? '메모 있음' : '비어 있음'; st.classList.toggle('on', dayMemoHas(sel)); }
      const row = root.querySelector(`[data-wsel="${sel}"] .wtx`);
      if (row) {
        const line = ta.value.split('\n')[0];
        row.textContent = line || (dayMemoHas(sel) ? '' : '메모 없음');
        row.classList.toggle('none', !line);
      }
    });
  }
  onClick(root, '[data-convertmemo]', () => openConvertMemo(sel));
  onClick(root, '[data-tocal]', () => openMemoToCalendar(sel));
  onClick(root, '[data-keepmemo]', () => {
    touch();
    toast(`${shortMD(sel)} 메모로 남겼습니다`, 'ok');
  });
}

function mountDayPad(root, sel) {
  const canvas = root.querySelector('#dayMemoPad');
  if (!canvas) return;
  if (dayPad) { try { dayPad.destroy(); } catch (e) { /* 무시 */ } dayPad = null; }
  const m = dayMemoOf(sel);
  const pad = new PenPad(canvas, {
    strokes: m.strokes || [],
    tool: 'pen',
    color: PEN_COLORS[0],
    onChange: strokes => {
      setDayMemoStrokes(sel, strokes);
      touch({ silent: true });
      const st = root.querySelector('#memoState');
      if (st) { st.textContent = dayMemoHas(sel) ? '메모 있음' : '비어 있음'; st.classList.toggle('on', dayMemoHas(sel)); }
      const row = root.querySelector(`[data-wsel="${sel}"]`);
      if (row && strokes.length && !row.querySelector('.wthumb')) {
        const cv = document.createElement('canvas');
        cv.className = 'wthumb';
        cv.width = 120; cv.height = 34;
        row.querySelector('.wtx').after(cv);
        const p2 = new PenPad(cv, { strokes: strokes.slice(), readOnly: true, minStrokePx: 2.6 });
        thumbPads.push(p2);
      }
    }
  });
  dayPad = pad;
  app.onCleanup(() => { try { pad.destroy(); } catch (e) { /* 무시 */ } });
  root.querySelectorAll('[data-mtool]').forEach(b => b.onclick = () => {
    pad.setTool(b.dataset.mtool);
    root.querySelectorAll('[data-mtool]').forEach(x => x.classList.toggle('on', x === b));
  });
  onClick(root, '[data-mundo]', () => pad.undo());
  onClick(root, '[data-mclear]', async () => {
    if (!(await confirmDlg(`${shortMD(sel)} 손글씨 메모를 지울까요?`, { ok: '지우기', danger: true }))) return;
    pad.clear();
    toast('손글씨 메모를 지웠습니다');
  });
}

/* ───────── ✨ 글자로 변환 ───────── */
function openConvertMemo(sel) {
  const m = dayMemoOf(sel);
  const hasStrokes = (m.strokes || []).length > 0;
  openModal({
    title: '손글씨 → 글자로 변환', sub: `${esc(korDate(sel))} · ${hasStrokes ? `손글씨 ${m.strokes.length}획` : '손글씨 없음'}`,
    key: 'convertMemo', size: 'slim',
    body: `<div class="small" style="margin-bottom:7px">옮긴 글자를 확인하고 고친 뒤 저장하세요. 저장하면 그 날 메모의 글 칸에 들어갑니다.</div>
      <div class="field"><textarea id="cv-text" rows="5" style="width:100%;border:1px solid #E9E1D3;border-radius:10px;padding:9px 11px;font-size:13px;line-height:1.6">${esc(m.text || '')}</textarea></div>
      <div class="hint">지금은 옮긴 글자를 직접 고쳐 저장합니다 — 손글씨를 기기 안에서 읽어 채우는 기능은 다음 업데이트에 들어갑니다.</div>`,
    footer: `<button class="btn soft" data-a="cancel">취소</button><div class="push"><button class="btn primary" data-a="ok">글 칸에 넣기</button></div>`,
    onMount: ({ el, close }) => {
      el.querySelector('[data-a=cancel]').onclick = close;
      el.querySelector('[data-a=ok]').onclick = () => {
        setDayMemoText(sel, el.querySelector('#cv-text').value);
        touch(); close(); app.render();
        toast('그 날 메모의 글 칸에 넣었습니다', 'ok');
      };
    }
  });
}

/* ───────── 📅 달력에 옮기기 ───────── */
function openMemoToCalendar(sel) {
  const m = dayMemoOf(sel);
  const first = String(m.text || '').split('\n')[0].trim();
  openModal({
    title: '달력에 옮기기', sub: `${esc(korDate(sel))} 일정으로`, key: 'memoToCal',
    body: `<div class="field"><label>일정 이름</label><input type="text" id="mc-title" value="${esc(first)}" placeholder="예: 받아쓰기 4단원"></div>
      <div class="frow three">
        <div class="field"><label>종류</label><select id="mc-kind"><option value="school">학사일정</option><option value="work">업무</option><option value="due">마감</option></select></div>
        <div class="field"><label>시각</label><input type="time" id="mc-time"></div>
        <div class="field"><label>날짜</label><input type="date" id="mc-date" value="${esc(sel)}"></div>
      </div>
      <label class="checkline"><input type="checkbox" id="mc-keep" checked> 메모에도 그대로 남기기 (끄면 메모 글을 비웁니다)</label>`,
    footer: `<button class="btn soft" data-a="cancel">취소</button><div class="push"><button class="btn primary" data-a="ok">일정으로 넣기</button></div>`,
    onMount: ({ el, close }) => {
      el.querySelector('[data-a=cancel]').onclick = close;
      el.querySelector('[data-a=ok]').onclick = () => {
        const title = el.querySelector('#mc-title').value.trim();
        if (!title) { toast('일정 이름을 적어 주세요', 'err'); return; }
        addEvent({
          date: el.querySelector('#mc-date').value, title,
          kind: el.querySelector('#mc-kind').value, time: el.querySelector('#mc-time').value, desc: '그 날 메모에서 옮김',
        });
        if (!el.querySelector('#mc-keep').checked) setDayMemoText(sel, '');
        touch(); close(); app.render();
        toast('달력에 일정으로 넣었습니다', 'ok');
      };
    }
  });
}

/* ───────── 📄 학사일정 파일 올리기 ───────── */
const SAMPLE_SCHEDULE = [
  { date: '2026-12-15', title: '2학기 전교 어린이회의', kind: 'school' },
  { date: '2026-12-17', title: '학부모 공개수업', kind: 'school' },
  { date: '2026-12-22', title: '겨울방학 생활 안내문 배부', kind: 'school' },
  { date: '2026-12-24', title: '겨울방학식', kind: 'school' },
  { date: '2027-02-01', title: '2학기 개학식', kind: 'school' },
];

function openScheduleImport() {
  openModal({
    title: '학사일정 파일 올리기', sub: '.hwpx · .hwp · .xlsx · .csv · .ics', key: 'schedImport', size: 'wide',
    body: `<div class="flowbox">
        <div class="fb-step"><i>1</i><b>파일 올리기</b><small>학사일정 · 주간·월간 계획 파일</small></div>
        <div class="fb-arrow">→</div>
        <div class="fb-step"><i>2</i><b>일정 줄 확인</b><small>날짜 · 이름 · 종류</small></div>
        <div class="fb-arrow">→</div>
        <div class="fb-step"><i>3</i><b>두 곳에 반영</b><small>학급일지 + 구글 학사일정</small></div>
      </div>
      <div class="updrop" id="schedDrop">
        <div class="upic">📄</div>
        <div><b>학사일정 파일을 여기에 끌어다 놓거나 눌러서 고르세요</b></div>
        <div class="small">.hwpx · .hwp · .xlsx · .csv · .ics — 파일은 기기 안에서만 읽습니다</div>
        <input type="file" id="schedFile" accept=".hwpx,.hwp,.xlsx,.xls,.csv,.ics,.txt" hidden>
      </div>
      <div id="schedPreview" class="schedprev">
        <div class="small">파일을 올리면 읽은 일정이 여기에 나옵니다. (지금은 예시 일정으로 흐름을 보여 드립니다)</div>
      </div>
      <label class="checkline" style="margin-top:8px"><input type="checkbox" id="schedGcal" checked> 구글 캘린더 <b>학사일정</b>에도 함께 넣기 <span class="small">(업무 캘린더에는 넣지 않습니다)</span></label>`,
    footer: `<button class="btn soft" data-a="cancel">닫기</button><div class="push"><button class="btn primary" data-a="apply">학급일지에 넣기</button></div>`,
    onMount: ({ el, close }) => {
      let items = [];
      const preview = el.querySelector('#schedPreview');
      const draw = () => {
        preview.innerHTML = `<div class="schedcount">읽은 일정 <b>${items.length}</b>건 <span class="small">· 넣을 것을 눌러 뺄 수 있습니다</span></div>
          <div class="schedlist">
            ${items.map((it, i) => `<button class="sit ${it.on ? 'on' : ''}" data-si="${i}">
              <span class="sd">${esc(shortMD(it.date))}</span>
              <span class="st">${esc(it.title)}</span>
              <span class="sk ${it.kind}">${it.kind === 'work' ? '업무' : '학사'}</span>
              <span class="sc">${it.on ? '✓' : ''}</span>
            </button>`).join('') || '<div class="small">읽은 일정이 없습니다</div>'}
          </div>`;
        preview.querySelectorAll('[data-si]').forEach(b => b.onclick = () => {
          const i = Number(b.dataset.si);
          items[i].on = !items[i].on;
          draw();
        });
      };
      const parseCSV = text => text.replace(/\r/g, '').split('\n').map(l => l.trim()).filter(Boolean).map(l => {
        const c = l.split(/,|\t|;/).map(x => x.trim());
        const date = (c.find(x => /^\d{4}[-./]\d{1,2}[-./]\d{1,2}$/.test(x)) || '').replace(/[./]/g, '-').replace(/^(\d{4})-(\d)-/, '$1-0$2-').replace(/-(\d)$/, '-0$1');
        if (!date) return null;
        const title = c.find(x => x && x !== date) || '';
        return { date, title, kind: 'school', on: true };
      }).filter(Boolean);
      const parseICS = text => String(text).split('BEGIN:VEVENT').slice(1).map(block => {
        const d = (block.match(/DTSTART[^:]*:(\d{8})/) || [])[1];
        const t = (block.match(/SUMMARY:(.+)/) || [])[1];
        if (!d) return null;
        return { date: `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`, title: String(t || '').trim(), kind: 'school', on: true };
      }).filter(x => x && x.title);

      const drop = el.querySelector('#schedDrop');
      const file = el.querySelector('#schedFile');
      drop.onclick = () => file.click();
      drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
      drop.addEventListener('dragleave', () => drop.classList.remove('over'));
      drop.addEventListener('drop', e => {
        e.preventDefault(); drop.classList.remove('over');
        const f = e.dataTransfer.files && e.dataTransfer.files[0];
        if (f) read(f);
      });
      file.onchange = () => { if (file.files && file.files[0]) read(file.files[0]); };
      const read = f => {
        const name = String(f.name || '');
        const done = list => {
          items = list.slice(0, 40).map(x => ({ ...x, on: true }));
          drop.querySelector('.upic').textContent = '✅';
          drop.querySelector('b').textContent = `${name} — ${items.length}건을 읽었습니다`;
          draw();
        };
        if (/\.(csv|txt)$/i.test(name) || /\.ics$/i.test(name)) {
          const reader = new FileReader();
          reader.onload = () => done(/\.ics$/i.test(name) ? parseICS(reader.result) : parseCSV(reader.result));
          reader.readAsText(f, 'utf-8');
        } else {
          // hwpx·hwp·xlsx — 지금은 파일 구조를 읽는 자리까지 (일정 줄은 예시)
          setTimeout(() => done(SAMPLE_SCHEDULE.map(x => ({ ...x }))), 250);
        }
      };
      el.querySelector('[data-a=cancel]').onclick = close;
      el.querySelector('[data-a=apply]').onclick = () => {
        const use = items.filter(x => x.on);
        if (!use.length) { toast('넣을 일정을 골라 주세요', 'err'); return; }
        const r = addScheduleItems(use.map(x => ({ date: x.date, title: x.title, kind: x.kind || 'school', desc: '학사일정 파일에서 가져옴' })));
        touch(); close(); app.render();
        const g = el.querySelector('#schedGcal');
        toast(`${r.added}건을 학사일정에 넣었습니다${r.skipped ? ` · ${r.skipped}건은 이미 있음` : ''}${g && g.checked ? ' · 구글 학사일정에도 반영(예시)' : ''}`, 'ok');
      };
      draw();
    }
  });
}

/* ───────── 📚 주간학습계획 가져오기 ───────── */
const PLAN_SAMPLE = {
  mon: [['국어', 'p.188~191', '5단원 정리 · 인물의 마음'], ['수학', 'p.116~119', '분수 곱셈 익히기'], ['영어', 'p.136~138', 'Let\'s talk'], ['사회', 'p.100~102', '인권 침해 사례'], ['미술', '모둠 작품 만들기'], ['창체', '학급 회의']],
  tue: [['국어', 'p.192~195', '6단원 시작'], ['수학', 'p.120~123', '곱셈 마무리'], ['체육', '강당 줄넘기'], ['과학', 'p.90~93', '온도와 열'], ['음악', '기악 합주'], ['자율', '독서']],
  wed: [['수학', 'p.124~127', '단원 정리 문제'], ['국어', 'p.196~199', '말하기 준비'], ['영어', 'p.139~141', 'Writing'], ['도덕', 'p.70~72', '공정'], ['미술', '작품 정리'], ['동아리', '동아리 활동']],
  thu: [['국어', 'p.184~187', '5단원 글쓴이의 주장 · 근거 찾기'], ['수학', 'p.112~115', '분수의 곱셈 · 계산 원리'], ['사회', 'p.96~99', '2단원 인권 존중과 정의로운 사회'], ['체육', 'p.58~60', '줄넘기 · 모둠 기록 측정'], ['영어', 'p.132~134', '10단원 I like apples · 말하기'], ['창체', '학급 송년회 준비 · 역할 나누기']],
  fri: [['수학', 'p.128~131', '평가 대비'], ['국어', 'p.200~203', '듣기·말하기'], ['과학', 'p.94~97', '실험 정리'], ['음악', 'p.44~46', '합주 연습'], ['실과', '바느질 기초'], ['창체', '주간 정리 · 안전교육']],
};

function openWeekPlanImport(date) {
  const days = weekDaysOf(date);
  openModal({
    title: '주간학습계획 가져오기', sub: `${shortMD(days[0])} – ${shortMD(days[4])} 이번 주`, key: 'weekPlan', size: 'wide',
    body: `<div class="flowbox">
        <div class="fb-step"><i>1</i><b>주간학습계획 올리기</b><small>.hwpx · .xlsx · .csv</small></div>
        <div class="fb-arrow">→</div>
        <div class="fb-step"><i>2</i><b>월~금 교시 확인</b><small>과목 · 쪽수 · 진도</small></div>
        <div class="fb-arrow">→</div>
        <div class="fb-step"><i>3</i><b>주간·오늘 일지 채우기</b><small>이번 주 시간표·진도</small></div>
      </div>
      <div class="updrop" id="planDrop">
        <div class="upic">📚</div>
        <div><b>주간학습계획 파일을 끌어다 놓거나 눌러서 고르세요</b></div>
        <div class="small">올리면 이번 주 월~금 시간표와 교시별 진도·쪽수가 채워집니다</div>
        <input type="file" id="planFile" accept=".hwpx,.hwp,.xlsx,.xls,.csv,.txt" hidden>
      </div>
      <div class="planprev">
        <div class="plancount">미리보기 <b>${days.length}일 · ${days.reduce((a, d) => a + (PLAN_SAMPLE[wdKeyOf(d)] || []).length, 0)}교시</b></div>
        <div class="plantable">
          <div class="plh"><span>교시</span>${days.map(d => `<span>${shortMD(d)} ${wdName(d)}</span>`).join('')}</div>
          ${[0, 1, 2, 3, 4, 5].map(i => `<div class="plr"><span class="pc">${i + 1}</span>${days.map(d => {
    const row = PLAN_SAMPLE[wdKeyOf(d)] || [];
    const p = row[i];
    return `<span class="pcell">${p ? `<b>${esc(p[0])}</b>${p[1] ? ` <i>${esc(p[1])}</i>` : ''}<em>${esc(p[2] || '')}</em>` : '—'}</span>`;
  }).join('')}</div>`).join('')}
        </div>
      </div>`,
    footer: `<button class="btn soft" data-a="cancel">닫기</button><div class="push"><button class="btn primary" data-a="apply">이번 주에 채우기</button></div>`,
    onMount: ({ el, close }) => {
      const drop = el.querySelector('#planDrop');
      const file = el.querySelector('#planFile');
      drop.onclick = () => file.click();
      file.onchange = () => {
        const f = file.files && file.files[0];
        if (!f) return;
        drop.querySelector('.upic').textContent = '✅';
        drop.querySelector('b').textContent = `${f.name} — 읽었습니다 (아래 예시 계획으로 채웁니다)`;
      };
      el.querySelector('[data-a=cancel]').onclick = close;
      el.querySelector('[data-a=apply]').onclick = () => {
        const plan = {};
        days.forEach(d => { plan[d] = (PLAN_SAMPLE[wdKeyOf(d)] || []).map((p, i) => ({ no: i + 1, subject: p[0], page: p[1] || '', progress: p[2] || '' })); });
        const n = applyWeekPlan(days, plan);
        touch(); close();
        app.wmMode = 'week';
        app.render();
        toast(`${n}일 시간표·진도를 채웠습니다 — 오늘 일지에도 반영됩니다`, 'ok');
      };
    }
  });
}

function wdKeyOf(d) {
  return ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][new Date(d + 'T00:00:00').getDay()];
}
