/* ══════════════════════════════════════════════════════════════
   views/weekmonth.js — ② 주간·월간 (v1.4 · v1.8.0 개편)
   · 주간: 왼쪽 시간표&진도 + 이번 주 메모 / 오른쪽 그 날 메모 + 주요 학사일정 & 학급운영
   · 월간: 학급운영 달력(월~금 5일만) + 학기말까지 남은 수업시수 / 오른쪽 그 날 + 이번 달 한눈에
     달력 월간보기에는 학사일정 · 상담 · 마감 · 메모 · 평가 시기가 보인다 (업무는 업무 탭 달력에서)
   · v1.8.0: 주간·월간 메모를 달력에도 표시(색 구분 · 📝) · 평가 시기 표시 · 달력에 옮기기 팝업 수정
   · v1.8.0: 가짜 예시(SAMPLE_SCHEDULE·PLAN_SAMPLE) 완전 삭제 — .hwpx/.xlsx/.csv/.ics 를 기기 안에서 실제 파싱
     · 주간학습계획은 파일 안의 날짜를 인식해 그 주에 자동 반영
   ══════════════════════════════════════════════════════════════ */
import {
  S, Y, students, periodsFor, eventsOn, dayOf, isSchoolDay, addEvent,
  holidayOn, isVacation, vacationsFor, monthAttendance, strokeCount, lifeNotesOf,
  dayMemoOf, setDayMemoText, setDayMemoStrokes, dayMemoHas, remainingHours, remainingHoursFor,
  semesterEndOf, semesterTermOf, applyWeekPlan, addScheduleItems, touch, leaveCounts, quarterOf,
  birthdayMarksOn, weekendBirthdayMarksOn, evalPeriodsOn, evalAlertsOn, evalWhenLabel, evalPeriodOf,
} from '../store.js';
import { app } from '../runtime.js';
import {
  esc, korDate, korMonth, monthDays, monthOf, mondayOf, addDaysISO, addMonthsISO,
  shortMD, todayISO, wdName, isWeekend, subjectClass, pad2, isoOf, wdIndex, WD,
} from '../util.js';
import { onClick, openModal, toast, confirmDlg } from '../ui.js';
import { listMonth, isConfigured as calConfigured, hasCalendar, eventTimeLabel } from '../gcal.js';
import { PenPad, PEN_COLORS, penOnlyPref, setPenOnlyPref } from '../pen.js';
import { readXlsx, readHwpx, readXls } from '../sheet-reader.js';
import { fitWeekProgress, refitWhenFonts } from '../textfit.js';

const KIND_LABEL = { school: '학사', counsel: '상담', due: '마감', work: '업무', birth: '생일' };
/* v1.8.2 — 평가 알림 문구 통일: ‘<과목> 평가 시기 확인 · 평가 예고 · 오늘 평가’ */
const EVAL_TIER = {
  today: { ic: '📝', label: '오늘 평가', short: '오늘 평가' },
  soon: { ic: '📢', label: '평가 예고', short: '평가 예고' },
  check: { ic: '🗓️', label: '평가 시기 확인', short: '평가 시기 확인' },
};
/* v1.8.0 — 달력(월간보기)=학급운영 / 업무 탭=업무. 달력 탭에는 학사일정·상담·마감만 (업무는 업무 탭에서) */
const CAL_KINDS = ['school', 'counsel', 'due'];
let dayPad = null;
let thumbPads = [];

export function renderWeekMonth(root) {
  const date = app.wmDate || todayISO();
  const mode = app.wmMode || 'week';
  const sel = selectedDay(date, mode);
  if (mode === 'week') app.wmSel = sel;
  root.innerHTML = `
    <div class="view v14wm wm-${mode}">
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
  paintWeekEvents(root, date);
  paintWeekThumbs(root, date);
  /* v1.8.3 — 주간 보기 긴 한 줄 진도: 칸 안에서 글씨 자동 축소 */
  if (mode === 'week') {
    fitWeekProgress(root);
    refitWhenFonts(root, () => fitWeekProgress(root));
  }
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
  const d = app.wmDate || todayISO();
  /* 월간(월~금) — 고른 날이 주말이면 그 주 금요일로 옮겨 보여 준다 */
  const wd = wdIndex(d);
  if (wd === 0) return addDaysISO(d, -2);
  if (wd === 6) return addDaysISO(d, -1);
  return d;
}

function weekCardHTML(date) {
  const days = weekDaysOf(date);
  const today = todayISO();
  let maxP = 0;
  days.forEach(d => { maxP = Math.max(maxP, periodsFor(d).length); });
  maxP = Math.max(maxP, 5);

  const head = `<div class="corner">교시</div>` + days.map(d => {
    const h = holidayOn(d), vac = isVacation(d), wd = isWeekend(d);
    const hasMemo = strokeCount(d) || lifeNotesOf(d).length || dayMemoHas(d);
    const eAl = evalPeriodsOn(d);
    const phased = ['today', 'soon', 'check'].filter(p => eAl.some(x => x.phase === p));
    const notes = `${hasMemo ? '<span class="wdot wmemo" title="메모 있음">📝</span>' : ''}${phased.map(p => `<span class="wdot wev tier-${p}" title="평가 알림 — ${EVAL_TIER[p].label}">${EVAL_TIER[p].ic}</span>`).join('')}`;
    return `<div class="wd-head ${d === today ? 'today' : ''} ${h || vac ? 'holiday' : ''} ${app.wmSel === d ? 'sel' : ''}" data-wday="${d}" title="${esc(korDate(d))} — 눌러서 그 날 메모">
      <span class="nm">${wdName(d)} ${notes}</span>
      <span class="dt">${shortMD(d)}${d === today ? ' · 오늘' : ''}${h ? ' · ' + esc(h.name) : vac ? ' · 방학' : wd ? ' · 주말' : ''}</span>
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
      <span class="sub">칸을 누르면 그 날 일지로 · 날짜를 누르면 그 날 메모 · 📝 메모 · 📋 평가 시기</span></div>
    <div class="card-bd">
      <div class="week-scroll"><div class="week-grid wg14">${head}${rows.join('')}</div></div>
    </div>
  </section>`;
}

/* ───────── 월간 (학급운영 · 월~금 5일만) ───────── */
function monthCardHTML(date) {
  const { year, month } = monthOf(date);
  const days = monthDays(year, month);
  const firstMon = mondayOf(days[0]);
  const lastFri = addDaysISO(mondayOf(days[days.length - 1]), 4);
  const cells = [];
  for (let d = firstMon; d <= lastFri; d = addDaysISO(d, 1)) {
    const w = wdIndex(d);
    if (w === 0 || w === 6) continue;                    // 월~금만
    cells.push(mdayHTML(d, d.slice(0, 7) !== date.slice(0, 7), date.slice(0, 7)));
  }
  const dow = ['월', '화', '수', '목', '금'].map(w => `<span>${w}</span>`).join('');

  return `<section class="card monthcard mc14 mon5">
    <div class="card-hd"><h2>🗓 ${month}월 달력 <span class="tag mc-note">학급운영 · 월~금</span></h2>
      <span class="sub">학사일정 · 상담 · 마감 · 메모 · 평가 시기</span></div>
    <div class="card-bd">
      <div class="mdow">${dow}</div>
      <div class="month-grid" id="monthGrid">${cells.join('')}</div>
      <div class="legend mc-legend">
        <span><i class="lgc school"></i>학사일정</span>
        <span><i class="lgc counsel"></i>상담</span>
        <span><i class="lgc due"></i>마감</span>
        <span><i class="lgc eval"></i>평가 시기</span>
        <span><i class="lgc memo"></i>메모</span>
        <span><i class="lgc birth"></i>생일</span>
        <span style="margin-left:auto;color:var(--t-tx5)">날짜를 누르면 그 날 메모 · 업무는 📋 업무 탭 달력</span>
      </div>
    </div>
  </section>`;
}

function mdayHTML(d, out, curYM) {
  const evs = eventsOn(d).filter(e => CAL_KINDS.includes(e.kind));
  const h = holidayOn(d), vac = isVacation(d), wd = isWeekend(d);
  const today = todayISO();
  const sel = (app.wmDate === d);
  const badge = h ? `<span class="badge hol">${esc(h.name || '휴')}</span>` : vac ? '<span class="badge vac">방학</span>' : '';
  /* v1.8.8 — 월~금 달력: 주말(토·일) 생일은 직전 금요일 칸에 🎉 이름 (M/D) 로 표시.
     · 금요일이 방학·공휴일이어도 그 금요일 칸에 그대로 보인다 (이번 달에 속한 생일만 out 칸에도 허용)
     · 기존 직전 등교일 이동 표시 중 주말 생일은 여기서 금요일로 옮기므로 중복하지 않게 뺀다 */
  const isWkndIso = iso => { const w = wdIndex(iso); return w === 0 || w === 6; };
  let marks = out ? [] : birthdayMarksOn(d).filter(m => !(m.moved && isWkndIso(m.birthDate)));
  weekendBirthdayMarksOn(d).forEach(m => {
    if (out && m.birthDate.slice(0, 7) !== curYM) return;
    if (!marks.some(x => x.student.id === m.student.id)) marks.push(m);
  });
  marks = marks.slice().sort((a, b) => (a.student.num || 999) - (b.student.num || 999));
  const bday = marks.length
    ? `<div class="mbd" title="${esc(marks.map(m => `${m.student.num}번 ${m.student.name} (${m.student.birth || ''}${m.moved ? ' · 직전 금요일에 표시' : ''})`).join(' · '))} 생일">🎉 ${esc(marks.map(m => m.moved ? `${m.student.name} (${Number(m.birthDate.slice(5, 7))}/${Number(m.birthDate.slice(8, 10))})` : m.student.name).join(' · '))}</div>`
    : '';
  const evals = out ? [] : evalPeriodsOn(d);
  const memo = (!out && dayMemoHas(d)) ? dayMemoOf(d) : null;
  const memoLine = memo ? (String(memo.text || '').split('\n').find(x => x.trim()) || '') : '';
  /* v1.8.2 — 달력 칸: 칩을 한 줄씩 고정 높이로만 보여 주고, 넘치면 ‘+N개’ 한 줄로 정리 (겹침·뭉개짐 0)
     · 칸 높이(1180≈72px · 1024≈64px)에 맞춰 생일 줄이 있으면 2줄, 없으면 3줄까지 */
  const chips = [];
  evs.forEach(e => chips.push({ cls: e.kind, plain: e.title, title: `${KIND_LABEL[e.kind] || '일정'} — ${e.title}${e.time ? ' ' + e.time : ''}`, html: esc(e.title) }));
  evals.forEach(x => {
    const t = EVAL_TIER[x.phase] || EVAL_TIER.check;
    const txt = `${x.e.subject} ${t.label}`;
    chips.push({ cls: 'eval tier-' + x.phase, plain: txt, title: `평가 알림 — ${x.e.subject} ${x.e.title || ''} (${evalWhenLabel(x.e)} · ${t.label})`, html: esc(`${t.ic} ${txt}`) });
  });
  if (memo) chips.push({ cls: 'memo', plain: memoLine || '손글씨 메모', title: `메모 — ${memoLine || '손글씨 메모'}`, html: esc(`📝 ${memoLine || '손글씨 메모'}`) });
  const maxChips = (typeof window !== 'undefined' && window.innerWidth < 1100) ? (marks.length ? 1 : 2) : (marks.length ? 2 : 3);
  const shownChips = chips.length > maxChips ? chips.slice(0, maxChips - 1) : chips;
  const hiddenN = chips.length - shownChips.length;
  const chipsHTML = shownChips.map(c => `<div class="mev ${c.cls}" title="${esc(c.title)}">${c.html}</div>`).join('')
    + (hiddenN > 0 ? `<div class="more" title="${esc(chips.slice(shownChips.length).map(c => c.plain).join(' · '))}">+${hiddenN}개</div>` : '');
  return `<div class="mday ${out ? 'out' : ''} ${wd ? (new Date(d + 'T00:00:00').getDay() === 0 ? 'sun' : 'sat') : ''} ${d === today ? 'today' : ''} ${sel ? 'sel' : ''}" data-day="${d}">
    <div class="dn">${Number(d.slice(8, 10))}${d === today ? '<span class="pill mint" style="font-size:8px;padding:0 4px">오늘</span>' : ''}</div>
    ${badge}
    ${bday}
    <div class="evs" data-evs="${d}" data-hidden="${hiddenN}">${chipsHTML}</div>
  </div>`;
}

/* ───────── 그 날 (오른쪽) — 일정&마감 + 메모 ───────── */
/* ───────── v1.8.2 — 그 날 항목 전체 내용 (평가·생일·일정·마감·메모) ───────── */
function dayItemsHTML(d) {
  const evs = eventsOn(d).filter(e => CAL_KINDS.includes(e.kind));
  const evals = evalPeriodsOn(d);
  const marks = birthdayMarksOn(d);
  const memo = dayMemoHas(d) ? dayMemoOf(d) : null;
  const rows = [];
  evals.forEach(x => {
    const t = EVAL_TIER[x.phase] || EVAL_TIER.check;
    const when = x.phase === 'check' ? `평가 시기 ${evalWhenLabel(x.e)}` : (x.dateISO ? shortMD(x.dateISO) : evalWhenLabel(x.e));
    rows.push(`<div class="dsrow eval tier-${x.phase}">
      <span class="dsi">${t.ic}</span>
      <span class="dst"><b>${esc(x.e.subject)}</b> ${esc(t.label)}<i>${esc(x.e.title || '')}</i></span>
      <span class="dsk">${esc(when)}</span>
    </div>`);
  });
  marks.forEach(m => rows.push(`<div class="dsrow birth">
      <span class="dsi">🎉</span>
      <span class="dst"><b>${esc(m.student.name)}</b> 생일${m.moved ? `<i>${Number(m.birthDate.slice(5, 7))}/${Number(m.birthDate.slice(8, 10))} 생일 → 직전 등교일에 표시</i>` : ''}</span>
      ${m.student.birth ? `<span class="dsk">${esc(String(m.student.birth).slice(0, 10))}</span>` : ''}
    </div>`));
  evs.forEach(e => {
    const kl = KIND_LABEL[e.kind] || '일정';
    const ic = e.kind === 'school' ? '📌' : e.kind === 'counsel' ? '💬' : '⏰';
    rows.push(`<div class="dsrow ev ${esc(e.kind)}">
      <span class="dsi">${ic}</span>
      <span class="dst"><em class="dsk2 ${esc(e.kind)}">${esc(kl)}</em><b>${esc(e.title)}</b>${e.desc && !/학사일정 파일에서 가져옴/.test(e.desc) ? `<i>${esc(e.desc)}</i>` : ''}</span>
      ${e.time ? `<span class="dsk">${esc(e.time)}</span>` : ''}
    </div>`);
  });
  if (memo) {
    const lines = String(memo.text || '').split('\n').map(s => s.trim()).filter(Boolean);
    const strokes = (memo.strokes || []).length;
    const tx = lines.length ? lines.slice(0, 3).join(' / ') : (strokes ? `손글씨 메모 ${strokes}획` : '메모');
    rows.push(`<div class="dsrow memo"><span class="dsi">📝</span><span class="dst"><b>메모</b><i>${esc(tx)}</i></span>${lines.length > 3 ? '<span class="dsk">…</span>' : ''}</div>`);
  }
  return `<div class="daysum" id="daySum">
      <div class="ds-hd">📋 이 날 항목 <span class="ds-n">${rows.length}건</span></div>
      <div class="ds-list">${rows.length ? rows.join('') : '<div class="ds-empty">이 날 표시된 평가·생일·일정·마감·메모가 없습니다</div>'}</div>
    </div>`;
}

function dayMemoCardHTML(d, mode) {
  const h = holidayOn(d), vac = isVacation(d);
  const off = h || vac;
  const m = dayMemoOf(d);
  const has = dayMemoHas(d);
  const marks = birthdayMarksOn(d);
  const evals = evalPeriodsOn(d);
  const phases = ['today', 'soon', 'check'].filter(p => evals.some(x => x.phase === p));
  const bdLabel = marks.map(x => x.moved ? `${x.student.name} (${Number(x.birthDate.slice(5, 7))}/${Number(x.birthDate.slice(8, 10))})` : x.student.name).join(' · ');
  return `<section class="card daycard daymemo" id="dayMemoCard">
    <div class="card-hd daymemo-hd">
      <h2>${esc(korDate(d, false))} <span class="wd14">${wdName(d)}요일</span></h2>
      ${d === todayISO() ? '<span class="pill mint">오늘</span>' : ''}
      ${marks.length ? `<span class="pill bdaypill" title="${esc(marks.map(x => `${x.student.num}번 ${x.student.name} (${x.student.birth || ''})`).join(' · '))}">🎉 ${esc(bdLabel)}</span>` : ''}
      ${phases.map(p => {
    const list = evals.filter(x => x.phase === p);
    const t = EVAL_TIER[p];
    return `<span class="pill evalpill tier-${p}" title="${esc(list.map(x => `${x.e.subject} ${x.e.title} (${evalWhenLabel(x.e)})`).join(' · '))}">${t.ic} ${esc(t.label)} ${list.length}건</span>`;
  }).join('')}
      ${h ? `<span class="pill coral">${esc(h.name || '공휴일')}</span>` : vac ? '<span class="pill blue">방학</span>' : ''}
      <div class="push"></div>
      <button class="btn sm dark" data-openjournal="1">이 날 일지 열기 →</button>
    </div>
    <div class="card-bd daymemo-bd">
      ${dayItemsHTML(d)}
      <div class="sec-t">📝 그 날 메모 <span class="tag">손글씨 · 글</span>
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
            <button class="tool penonly" id="dmPenOnly" title="펜 전용 — 손바닥 터치를 무시합니다" aria-pressed="false">🖐</button>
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
      <div class="dnote">${off ? '수업 없는 날 — 일정과 메모는 그대로 남습니다.' : '메모는 그 날짜에 바로 저장되고, 달력(📝)에도 함께 보입니다.'}</div>
    </div>
  </section>`;
}

/* ───────── 주간 오른쪽 아래 — 주요 학사일정 & 학급운영 (학사일정·상담·마감·평가·생일 · 구글 학사일정 · 메모 제외) ───────── */
const EVAL_RANK = { today: 0, soon: 1, check: 2 };
function weekEvalItems(days) {
  const map = new Map();
  days.forEach(d => evalPeriodsOn(d).forEach(x => {
    const cur = map.get(x.e.id);
    if (!cur) map.set(x.e.id, { x, d });
    else if ((EVAL_RANK[x.phase] ?? 9) < (EVAL_RANK[cur.x.phase] ?? 9)) { cur.x = x; cur.d = d; }
  }));
  const out = [];
  map.forEach(({ x, d }) => {
    const e = x.e;
    const t = EVAL_TIER[x.phase] || EVAL_TIER.check;
    out.push({ d, kind: 'eval', phase: x.phase, title: `${e.subject} · ${e.title}`, time: '', meta: `${t.ic} ${t.label} · ${evalWhenLabel(e)}` });
  });
  return out;
}
function weekBirthItems(days) {
  const out = [];
  days.forEach(d => birthdayMarksOn(d).forEach(m => {
    const label = m.moved ? `${m.student.name} (${Number(m.birthDate.slice(5, 7))}/${Number(m.birthDate.slice(8, 10))})` : m.student.name;
    out.push({ d, kind: 'birth', title: `🎉 ${label}`, time: '' });
  }));
  return out;
}
function weekLocalItems(days) {
  const evs = [];
  days.forEach(d => eventsOn(d).filter(e => CAL_KINDS.includes(e.kind)).forEach(e => evs.push({ ...e, d, src: 'local' })));
  evs.push(...weekEvalItems(days), ...weekBirthItems(days));   // v1.8.1 — 메모는 왼쪽 '이번 주 메모'에서 보고, 이 카드에서는 뺀다
  evs.sort((a, b) => (a.d + ' ' + (a.time || '')).localeCompare(b.d + ' ' + (b.time || '')) || String(a.kind).localeCompare(String(b.kind)));
  return evs;
}
function wevRowHTML(e) {
  const t = e.kind === 'eval' ? (EVAL_TIER[e.phase] || EVAL_TIER.check) : null;
  const lbl = t ? t.label : (KIND_LABEL[e.kind] || '');
  const ic = e.kind === 'eval' ? t.ic + ' ' : e.kind === 'birth' ? '' : '';
  return `<div class="wev ${e.kind} ${e.phase ? 'tier-' + e.phase : ''} ${e.gc ? 'gc' : ''}" title="${esc(e.gc ? (e.cal + ' 캘린더') : (e.meta || '학급일지'))}">
    <span class="wd">${Number(e.d.slice(5, 7))}/${Number(e.d.slice(8, 10))} <i>${wdName(e.d)}</i></span>
    <span class="wt">${lbl ? `<span class="wk ${e.kind}${e.phase ? ' tier-' + e.phase : ''}">${lbl}</span>` : ''}${ic}${esc(e.title)}</span>
    ${e.time ? `<span class="wtime">${esc(e.time)}</span>` : ''}
  </div>`;
}
function weekEventsFoot(evs) {
  const cnt = k => evs.filter(e => e.kind === k).length;
  return `학사 ${cnt('school')} · 상담 ${cnt('counsel')} · 마감 ${cnt('due')} · 평가 ${cnt('eval')} · 생일 ${cnt('birth')}`;
}
function weekEventsCard(date) {
  const days = weekDaysOf(date);
  const evs = weekLocalItems(days);
  return `<section class="card wmevcard" id="wmevCard">
    <div class="card-hd wmev-hd"><h2>📌 주요 학사일정 &amp; 학급운영 <span class="wmevcnt"><b id="wmevCnt">${evs.length}</b>건</span></h2></div>
    <div class="card-bd">
      <div class="wmevlist" id="wmevList">
        ${evs.length ? evs.map(wevRowHTML).join('') : '<div class="empty">이번 주에 적어 둔 일정이 없습니다</div>'}
      </div>
      <div class="wmevfoot" id="wmevFoot">${weekEventsFoot(evs)}</div>
    </div>
  </section>`;
}

/** 구글 학사일정만 합쳐 주요 학사일정 카드를 다시 칠한다 (업무 캘린더는 업무 탭에서) */
function paintWeekEvents(root, date) {
  const box = root.querySelector('#wmevList');
  if (!box || !hasCalendar()) return;
  const days = weekDaysOf(date);
  gcalMapFor(days).then(map => {
    if (!map || !box.isConnected) return;
    const evs = weekLocalItems(days);
    Object.entries(map).forEach(([d, list]) => list.forEach(ev => {
      if (!days.includes(d)) return;
      if (String(ev.calendarName || '') !== '학사일정') return;      // 달력 탭은 구글 학사일정만
      evs.push({ d, title: ev.title, time: eventTimeLabel(ev) === '종일' ? '' : eventTimeLabel(ev), kind: 'school', gc: true, cal: ev.calendarName });
    }));
    evs.sort((a, b) => (a.d + ' ' + (a.time || '')).localeCompare(b.d + ' ' + (b.time || '')) || String(a.kind).localeCompare(String(b.kind)));
    box.innerHTML = evs.length ? evs.map(wevRowHTML).join('') : '<div class="empty">이번 주에 적어 둔 일정이 없습니다</div>';
    const n = root.querySelector('#wmevCnt');
    if (n) n.textContent = evs.length;
    const f = root.querySelector('#wmevFoot');
    if (f) f.textContent = weekEventsFoot(evs);
  });
}

/* ───────── 이번 주 메모 (왼쪽 아래) ───────── */
function weekNotesCard(date, sel) {
  const days = weekDaysOf(date);
  return `<section class="card weeknotes">
    <div class="card-hd"><h2>🗒 이번 주 메모</h2><span class="sub">그 날 적은 글·손글씨가 여기 모이고, 달력에도 📝 로 보입니다</span></div>
    <div class="card-bd">
      <div class="wnlist">
        ${days.map(d => {
    const m = dayMemoOf(d);
    const text = String(m.text || '').split('\n')[0];
    const strokes = (m.strokes || []).length;
    return `<button class="wnrow ${d === sel ? 'on' : ''}" data-wsel="${d}">
          <span class="wnd">${shortMD(d)} <i>${wdName(d)}</i></span>
          <span class="wtx ${text ? '' : 'none'}">${text ? '📝 ' + esc(text) : (strokes ? '손글씨로 적음' : '메모 없음')}</span>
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
  const r = remainingHoursFor(date);                    // v1.8.1 — 보는 학기(1·2학기) 종료일 기준
  const { year, month } = monthOf(date);
  const days = monthDays(year, month);
  const workdays = days.filter(isSchoolDay).length;
  const base = Number(S.settings.baseWorkdays) || 15;
  const diff = workdays - base;
  const diffLabel = diff > 0 ? `+${diff}일` : diff === 0 ? '±0일' : `${diff}일`;
  return `<section class="card remaincard" id="remainCard">
    <div class="card-hd remain-hd"><h2>📊 ${esc(r.termLabel)}까지 남은 수업시수 <span class="termtag term-${r.term}">${r.term}학기</span></h2>
      <span class="sub">${esc(shortMD(r.from))} – ${esc(shortMD(r.to))} · ${r.term}학기 종료일 기준</span>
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
      <div class="remnote">정해진 주간 시간표 기준 · 공휴일·방학 뺀 수업일수 · ${esc(r.termLabel)} ${esc(r.to)}</div>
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

/* ───────── 구글 캘린더 — 월 단위 한 번에 받아 칸·오른쪽에 채운다 (달력 탭은 학사일정만) ───────── */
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
  if (!hasCalendar() || mode !== 'month') return;   // 주간 달력에는 일정 줄이 없다(월간 칸에만)
  const my = ++gcSeq;
  const { year: gy, month: gm } = monthOf(date);
  gcalMapFor(monthDays(gy, gm)).then(map => {
    if (!map || my !== gcSeq || !root.isConnected) return;
    Object.entries(map).forEach(([d, list]) => {
      const evs = root.querySelector(`.evs[data-evs="${d}"]`);
      if (!evs) return;
      /* v1.8.2 — 달력 칸은 생일 줄이 있으면 2줄, 없으면 3줄까지만 — 구글 학사일정도 같은 한도에 맞춰 넣고 넘치면 ‘+N개’ */
      const cell = evs.closest('.mday');
      const narrow = window.innerWidth < 1100;
      const budget = cell && cell.querySelector('.mbd') ? (narrow ? 1 : 2) : (narrow ? 2 : 3);
      const mevsNow = () => evs.querySelectorAll('.mev').length;
      let hidden = Number(evs.dataset.hidden || 0);
      const moreElMake = () => { let m = evs.querySelector('.more'); if (!m) { m = document.createElement('div'); m.className = 'more'; evs.appendChild(m); } return m; };
      list.filter(ev => String(ev.calendarName || '') === '학사일정').slice(0, 2).forEach(ev => {
        /* 칸 한도(줄 수) 안에 들어가면 칩으로, 넘치면 ‘+N개’ 줄로 — 어느 칸도 3줄(1024는 2줄)을 넘지 않는다 */
        if (mevsNow() + 1 + (hidden > 0 ? 1 : 0) <= budget) {
          const el = document.createElement('div');
          el.className = 'mev gc school';
          el.title = `${ev.calendarName || '구글 캘린더'} · ${eventTimeLabel(ev) || '종일'}`;
          el.textContent = `학 ${ev.title}`;
          evs.insertBefore(el, evs.querySelector('.more') || null);
        } else {
          hidden += 1;
          while (mevsNow() > budget - 1 && mevsNow() > 0) {
            const mevs = [...evs.querySelectorAll('.mev')];
            mevs[mevs.length - 1].remove();
            hidden += 1;
          }
          moreElMake().textContent = `+${hidden}개`;
        }
        evs.dataset.hidden = String(hidden);
      });
    });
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
        row.textContent = line ? '📝 ' + line : (dayMemoHas(sel) ? '' : '메모 없음');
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
  const penOnly = penOnlyPref();                          // v1.8.1 — 🖐 펜 전용 기본 ON · 기기에 기억
  const pad = new PenPad(canvas, {
    strokes: m.strokes || [],
    tool: 'pen',
    color: PEN_COLORS[0],
    penOnly,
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
  const po = root.querySelector('#dmPenOnly');
  if (po) {
    po.classList.toggle('on', penOnly);
    po.onclick = () => {
      const next = !po.classList.contains('on');
      setPenOnlyPref(next);
      pad.setPenOnly(next);
      po.classList.toggle('on', next);
      po.setAttribute('aria-pressed', next ? 'true' : 'false');
      toast(next ? '펜 전용 — 손바닥 터치는 무시합니다' : '펜 전용 해제 — 손으로도 그려집니다');
    };
  }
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
      <div class="field"><textarea id="cv-text" rows="5" style="width:100%;border:1px solid var(--t-tx6);border-radius:10px;padding:9px 11px;font-size:13px;line-height:1.6">${esc(m.text || '')}</textarea></div>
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

/* ───────── 📅 달력에 옮기기 (v1.8.0 — 팝업 안 칸 겹침 수정용 전용 클래스 memo2cal) ───────── */
function openMemoToCalendar(sel) {
  const m = dayMemoOf(sel);
  const first = String(m.text || '').split('\n')[0].trim();
  openModal({
    title: '달력에 옮기기', sub: `${esc(korDate(sel))} 일정으로`, key: 'memoToCal',
    body: `<div class="memotocal">
      <div class="field"><label>일정 이름</label><input type="text" id="mc-title" value="${esc(first)}" placeholder="예: 받아쓰기 4단원"></div>
      <div class="mtc-row">
        <div class="field"><label>종류</label><select id="mc-kind"><option value="school">학사일정</option><option value="work">업무</option><option value="due">마감</option></select></div>
        <div class="field"><label>시각</label><input type="time" id="mc-time"></div>
        <div class="field"><label>날짜</label><input type="date" id="mc-date" value="${esc(sel)}"></div>
      </div>
      <label class="checkline"><input type="checkbox" id="mc-keep" checked> 메모에도 그대로 남기기 (끄면 메모 글을 비웁니다)</label>
    </div>`,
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

/* ══════════════════════════════════════════════════════════════
   v1.8.0 — 파일 읽기 도우미 (기기 안에서만 · 서버 전송 0)
   ══════════════════════════════════════════════════════════════ */
const cleanTxt = s => String(s == null ? '' : s).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();

function decodeTextBuf(buf) {
  const u8 = new Uint8Array(buf);
  if (u8.length >= 3 && u8[0] === 0xEF && u8[1] === 0xBB && u8[2] === 0xBF) return new TextDecoder('utf-8').decode(u8.subarray(3));
  let text = new TextDecoder('utf-8').decode(u8);
  const bad = (text.match(/\uFFFD/g) || []).length;
  if (bad > 1) {
    try { const alt = new TextDecoder('euc-kr').decode(u8); if ((alt.match(/\uFFFD/g) || []).length < bad) text = alt; } catch (e) { /* 무시 */ }
  }
  return text;
}
function splitLineDelim(line, delim) {
  if (!delim) return [line.trim()];
  if (delim === '\t') return line.split('\t').map(c => c.trim());
  const out = []; let cur = ''; let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQ) { if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else inQ = false; } else cur += ch; }
    else if (ch === '"') inQ = true;
    else if (ch === delim) { out.push(cur.trim()); cur = ''; }
    else cur += ch;
  }
  out.push(cur.trim());
  return out.map(x => x.replace(/\s+/g, ' ').trim());
}
function textToMatrix(text) {
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n').filter(l => l.trim() !== '');
  if (!lines.length) return [];
  const tab = (lines[0].match(/\t/g) || []).length;
  const comma = (lines[0].match(/,/g) || []).length;
  const delim = tab ? '\t' : (comma ? ',' : '');
  if (delim) return lines.map(l => splitLineDelim(l, delim));
  return lines.map(l => {
    const parts = l.split(/\s{2,}/).map(x => x.trim()).filter(Boolean);
    return parts.length > 1 ? parts : l.trim().split(/\s+/);
  });
}
function acadYearOf(base) { return Number(base) || Number(S.year) || new Date().getFullYear(); }
function isoFromParts(y, mo, da) {
  if (!(mo >= 1 && mo <= 12 && da >= 1 && da <= 31)) return '';
  return `${y}-${pad2(mo)}-${pad2(da)}`;
}
/** 글 속 날짜 → { iso, rest } (글에서 날짜 부분을 떼어 낸 나머지) */
function extractDate(text, baseYear) {
  const t = cleanTxt(text);
  if (!t) return null;
  const by = acadYearOf(baseYear);
  const tidyRest = s => cleanTxt(String(s || '').replace(/\([월화수목금토일]\)/g, ' ').replace(/[\(\[]?\s*[월화수목금토일]\s*[\)\]]/g, ' ').replace(/^[\s,·\-/]+/, ''));
  let m = t.match(/(20\d{2})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})\s*일?/);
  if (m) {
    const iso = isoFromParts(Number(m[1]), Number(m[2]), Number(m[3]));
    if (iso) return { iso, rest: tidyRest(t.replace(m[0], ' ')) };
  }
  m = t.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/);
  if (m) {
    const mo = Number(m[1]), da = Number(m[2]);
    const iso = isoFromParts(mo >= 3 ? by : by + 1, mo, da);
    if (iso) return { iso, rest: tidyRest(t.replace(m[0], ' ')) };
  }
  m = t.match(/(?:^|[^\d])(\d{1,2})\s*[./]\s*(\d{1,2})(?:$|[^\d])/);
  if (m) {
    const mo = Number(m[1]), da = Number(m[2]);
    const iso = isoFromParts(mo >= 3 ? by : by + 1, mo, da);
    if (iso) return { iso, rest: tidyRest(t.replace(m[0], (m[0].match(/^[^\d]/) || [''])[0])) };
  }
  return null;
}
/** 표 여러 개 + 문단 줄 → 학사일정 항목 [{date,title,kind:'school',on:true}] */
export function parseScheduleFromTables(tables, paragraphs, baseYear) {
  const out = [];
  const seen = new Set();
  let base = acadYearOf(baseYear);
  /* 표로 읽었으면 문단 줄은 같은 내용이 두 번 들어가므로 쓰지 않는다 */
  const all = [];
  (tables || []).forEach(t => all.push({ rows: t }));
  if (!all.length) {
    const paraRows = (paragraphs || []).map(l => l.split(/\t|\s{2,}/).map(c => c.trim()).filter(Boolean)).filter(r => r.length);
    if (paraRows.length) all.push({ rows: paraRows });
  }

  // 제목에서 학년도 찾기
  for (const t of all.slice(0, 1)) for (const r of t.rows.slice(0, 6)) {
    const my = cleanTxt(r.join(' ')).match(/(20\d{2})\s*학년도/);
    if (my) { base = Number(my[1]); break; }
  }
  const HEADER_RE = /^(날짜|일자|일시|기간|월일|구분|종류|일정|내용|제목|행사명|비고|대상|장소|요일|순|번호)$/;
  all.forEach(({ rows }) => {
    (rows || []).forEach(row => {
      const cells = (row || []).map(cleanTxt);
      const joined = cells.filter(Boolean).join(' ');
      if (!joined) return;
      if (/^(※|▶|◀|\*)/.test(joined)) return;
      /* 날짜가 있는 칸을 찾는다 — 한 줄에 날짜가 여러 개면 첫 날짜 기준 */
      let dateHit = null; let di = -1;
      for (let i = 0; i < cells.length; i++) {
        if (!cells[i]) continue;
        const h = extractDate(cells[i], base);
        if (h) { dateHit = h; di = i; break; }
      }
      if (!dateHit) return;
      let titleParts = [];
      cells.forEach((c, i) => {
        if (i === di) { if (dateHit.rest) titleParts.push(dateHit.rest); return; }
        if (!c) return;
        if (HEADER_RE.test(c)) return;
        // 다른 칸에 날짜만 들어 있으면 제목에서 뺀다
        const h2 = extractDate(c, base);
        if (h2 && !h2.rest) return;
        titleParts.push(c);
      });
      let title = cleanTxt(titleParts.join(' ')).replace(/\s*[~\-–]\s*(20\d{2}[-./년])?\s*\d{1,2}\s*[-./월]\s*\d{1,2}\s*일?/g, ' ').trim();
      if (!title || HEADER_RE.test(title)) return;
      if (title.length < 2) return;
      const key = dateHit.iso + '|' + title;
      if (seen.has(key)) return;
      seen.add(key);
      out.push({ date: dateHit.iso, title: title.slice(0, 80), kind: 'school', on: true });
    });
  });
  out.sort((a, b) => a.date.localeCompare(b.date));
  return out;
}

function parseICS(text, baseYear) {
  const out = [];
  String(text || '').split('BEGIN:VEVENT').slice(1).forEach(block => {
    const d = (block.match(/DTSTART[^:]*:(\d{8})/) || [])[1];
    const t = cleanTxt((block.match(/SUMMARY[^:]*:(.+)/) || [])[1] || '');
    if (!d || !t) return;
    out.push({ date: `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`, title: t, kind: 'school', on: true });
  });
  return out;
}

/** 올린 파일 하나 → { tables: [matrix], paragraphs: [줄] } (CSV·TXT·XLSX·HWPX · .hwp/.xls 는 솔직 안내) */
async function readAnyTableFile(f) {
  const name = String(f.name || '');
  const ext = (name.match(/\.([^.]+)$/) || ['', ''])[1].toLowerCase();
  if (ext === 'hwp') throw new Error('OLD_HWP');
  if (ext === 'xls') {
    const res = await readXls(await f.arrayBuffer());
    const tables = (res.sheets || []).map(sh => sh.rows);
    return { ext, name, tables, paragraphs: tables.flat().map(r => r.join(' ')).filter(Boolean) };
  }
  if (ext === 'csv' || ext === 'txt') {
    const text = decodeTextBuf(await f.arrayBuffer());
    return { ext, name, tables: [textToMatrix(text)], paragraphs: text.split(/\r?\n/).map(x => x.trim()).filter(Boolean) };
  }
  if (ext === 'xlsx') {
    const res = await readXlsx(await f.arrayBuffer());
    const tables = (res.sheets || []).map(sh => sh.rows);
    return { ext, name, tables, paragraphs: tables.flat().map(r => r.join(' ')).filter(Boolean) };
  }
  if (ext === 'hwpx') {
    const res = await readHwpx(await f.arrayBuffer());
    const tables = (res.tables || []).slice();
    if (!tables.length) {
      const paraRows = (res.paragraphs || []).map(l => l.split(/\t|\s{2,}/).map(c => c.trim()).filter(Boolean)).filter(r => r.length);
      if (paraRows.length) tables.push(paraRows);
    }
    return { ext, name, tables, paragraphs: res.paragraphs || res.lines || [] };
  }
  if (ext === 'ics') {
    const text = decodeTextBuf(await f.arrayBuffer());
    return { ext, name, ics: text, tables: [], paragraphs: [] };
  }
  throw new Error('UNSUPPORTED');
}

/* ───────── 📄 학사일정 파일 올리기 (v1.8.0 — 실제 파싱 · 가짜 예시 삭제) ───────── */
function openScheduleImport() {
  openModal({
    title: '학사일정 파일 올리기', sub: '.hwpx · .xlsx · .xls · .csv · .ics — 파일에서 날짜와 일정 이름을 실제로 읽습니다', key: 'schedImport', size: 'wide',
    body: `<div class="flowbox">
        <div class="fb-step"><i>1</i><b>파일 올리기</b><small>학사일정 파일</small></div>
        <div class="fb-arrow">→</div>
        <div class="fb-step"><i>2</i><b>일정 줄 확인</b><small>날짜 · 이름</small></div>
        <div class="fb-arrow">→</div>
        <div class="fb-step"><i>3</i><b>학급일지에 반영</b><small>학사일정으로 추가</small></div>
      </div>
      <div class="updrop" id="schedDrop" tabindex="0" role="button">
        <div class="upic">📄</div>
        <div><b class="upb">학사일정 파일을 여기에 끌어다 놓거나 눌러서 고르세요</b></div>
        <div class="small ups">.hwpx · .xlsx · .xls · .csv · .ics — 파일은 기기 안에서만 읽습니다 (구버전 .hwp 는 .hwpx/.csv 로 저장)</div>
        <input type="file" id="schedFile" hidden>
      </div>
      <div id="schedPreview" class="schedprev">
        <div class="small">파일을 올리면 파일에서 읽은 일정이 여기에 나옵니다. (예시 줄은 넣지 않습니다)</div>
      </div>
      <label class="checkline" style="margin-top:8px"><input type="checkbox" id="schedGcal" checked> 구글 캘린더 <b>학사일정</b>에도 함께 넣기 <span class="small">(연결되어 있을 때)</span></label>`,
    footer: `<button class="btn soft" data-a="cancel">닫기</button><div class="push"><button class="btn primary" data-a="apply" disabled>학급일지에 넣기 (0건)</button></div>`,
    onMount: ({ el, close }) => {
      let items = [];
      const preview = el.querySelector('#schedPreview');
      const applyBtn = el.querySelector('[data-a=apply]');
      const drop = el.querySelector('#schedDrop');
      const file = el.querySelector('#schedFile');
      const isTouchOnly = (('ontouchstart' in window) || navigator.maxTouchPoints > 1) && !window.matchMedia('(hover: hover)').matches;
      if (isTouchOnly) {
        drop.querySelector('.upb').textContent = '눌러서 학사일정 파일 고르기';
        drop.querySelector('.ups').textContent = '.hwpx · .xlsx · .xls · .csv · .ics — 파일은 기기 안에서만 읽습니다 (끌어다 놓기는 컴퓨터에서)';
      }
      const draw = () => {
        const on = items.filter(x => x.on).length;
        applyBtn.disabled = !on;
        applyBtn.textContent = `학급일지에 넣기 (${on}건)`;
        preview.innerHTML = `<div class="schedcount">읽은 일정 <b>${items.length}</b>건 <span class="small">· 넣을 것을 눌러 뺄 수 있습니다</span></div>
          <div class="schedlist">
            ${items.map((it, i) => `<button class="sit ${it.on ? 'on' : ''}" data-si="${i}">
              <span class="sd">${esc(it.date.slice(5).replace('-', '/'))}</span>
              <span class="st">${esc(it.title)}</span>
              <span class="sk ${it.kind}">${it.kind === 'work' ? '업무' : '학사'}</span>
              <span class="sc">${it.on ? '✓' : ''}</span>
            </button>`).join('') || '<div class="small">읽은 일정이 없습니다 — 날짜(예: 2027-01-04 또는 1/4)와 일정 이름이 들어 있는 표인지 확인해 주세요</div>'}
          </div>`;
        preview.querySelectorAll('[data-si]').forEach(b => b.onclick = () => {
          const i = Number(b.dataset.si);
          items[i].on = !items[i].on;
          draw();
        });
      };
      const read = async f => {
        if (!f) return;
        const upic = drop.querySelector('.upic'); const upb = drop.querySelector('.upb');
        upic.textContent = '⏳'; upb.textContent = `${f.name} — 읽는 중…`;
        try {
          const r = await readAnyTableFile(f);
          let list = [];
          if (r.ext === 'ics') list = parseICS(r.ics, S.year);
          else list = parseScheduleFromTables(r.tables, r.paragraphs, S.year);
          items = list.slice(0, 80).map(x => ({ ...x, on: true }));
          upic.textContent = items.length ? '✅' : '⚠️';
          upb.textContent = `${f.name} — ${items.length ? `일정 ${items.length}건을 읽었습니다` : '날짜가 있는 일정 줄을 찾지 못했습니다'}`;
          draw();
        } catch (e) {
          upic.textContent = '⚠️';
          const code = String(e && e.message);
          const msg = code === 'OLD_HWP' ? '구버전 .hwp 파일은 앱에서 바로 읽지 못합니다. 한글에서 .hwpx 또는 .csv로 저장해 올려 주세요.'
            : code === 'UNSUPPORTED' ? '지원하지 않는 파일 형식입니다. .csv · .txt · .xlsx · .xls · .hwpx · .ics 파일을 올려 주세요.'
                : code === 'XLS_LOAD' ? '.xls 읽기 도구를 불러오지 못했습니다. 잠시 뒤 다시 시도해 주세요.'
                  : '파일을 읽지 못했습니다. 파일이 손상되었는지 확인해 주세요.';
          upb.textContent = msg;
          items = []; draw();
        }
      };
      /* 끌어오기 + 누르기 + 파일 선택 (iPad·모바일은 누르기만) */
      drop.onclick = () => file.click();
      drop.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); file.click(); } });
      drop.addEventListener('dragover', e => { e.preventDefault(); e.stopPropagation(); drop.classList.add('over'); });
      drop.addEventListener('dragleave', e => { e.preventDefault(); drop.classList.remove('over'); });
      drop.addEventListener('drop', e => {
        e.preventDefault(); e.stopPropagation(); drop.classList.remove('over');
        const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (f) read(f);
      });
      file.onchange = () => { if (file.files && file.files[0]) read(file.files[0]); };
      el.querySelector('[data-a=cancel]').onclick = close;
      applyBtn.onclick = () => {
        const use = items.filter(x => x.on);
        if (!use.length) { toast('넣을 일정을 골라 주세요', 'err'); return; }
        const r = addScheduleItems(use.map(x => ({ date: x.date, title: x.title, kind: x.kind || 'school', desc: '학사일정 파일에서 가져옴' })));
        touch(); close(); app.render();
        const g = el.querySelector('#schedGcal');
        toast(`${r.added}건을 학사일정에 넣었습니다${r.skipped ? ` · ${r.skipped}건은 이미 있음` : ''}${g && g.checked && !calConfigured() ? ' · 구글 학사일정은 연결 전' : ''}`, 'ok');
      };
      draw();
    }
  });
}

/* ══════════════════════════════════════════════════════════════
   v1.8.0 — 주간학습계획 실제 파싱
   · 파일 안의 날짜(또는요일)를 인식해 '그 주'에 자동 반영 (어떤 주에서 올려도)
   · 표 방향 2가지: 요일이 열(월~금 열, 아래 교시 줄) / 요일이 행(첫 칸 요일, 옆에 교시 열)
   ══════════════════════════════════════════════════════════════ */
const KNOWN_SUBJECTS = ['바른생활', '슬기로운생활', '즐거운생활', '창의적체험활동', '통합교과', '국어', '수학', '사회', '과학', '도덕', '음악', '미술', '체육', '실과', '영어', '창체', '자율', '동아리', '안전', '한자', '진로', '정보', '가정', '기술', '인성', '보건', '환경', '놀이', '안전한생활', '신체활동'];
const PLAN_SKIP_RE = /^(점심|점심시간|중식|급식|중간놀이|아침활동|조회|종례|하교|등교|청소|활동\s*없음|[-–—•·]+)$/;

/* ══════════════════════════════════════════════════════════════
   v1.8.4 — 주간학습안내 병합 휴일 칸 · 안내문 거르기
   · ‘크
리
스
마
스’처럼 글자 사이에 공백·줄바꿈이 끼어도 정규화해 휴일로 인식
   · ▷·▶·받아쓰기·건강수칙·개인위생·기침, 콧물… 같은 가정통신문/안내문 장문이 교시로 들어가지 않게
   ══════════════════════════════════════════════════════════════ */
const PLAN_HOLIDAY_KEYS = ['크리스마스', '성탄절', '성탄일', '성탄제', '성탄', '자율휴업일', '자율휴업', '재량휴업일', '재량휴업',
  '개교기념일', '개교기념', '대체공휴일', '대체공휴', '임시공휴일', '법정공휴일', '공휴일', '휴업일', '휴교일', '휴교', '여름방학',
  '겨울방학', '봄방학', '방학식', '방학', '어린이날', '설날', '추석연휴', '추석', '신정', '삼일절', '현충일', '광복절', '개천절',
  '한글날', '근로자의날', '선거일', '종업식', '졸업식', '수료식', '개학식', '성탄축하', '성탄예배', '대체휴일', '재량휴업', '휴일'];
const PLAN_HOLIDAY_KEY_RE = new RegExp(PLAN_HOLIDAY_KEYS.join('|'));
/** 칸 글씨가 ‘휴일’ 이름뿐인지 — 글자 사이 공백·줄바꿈·날짜·요일 장식은 걷어 내고 본다 */
function isHolidayCell(text) {
  const raw = cleanTxt(text);
  if (!raw) return false;
  const k0 = raw.replace(/\s+/g, '');
  if (k0.length > 24) return false;
  let k = k0.replace(/[^가-힣]/g, '');
  if (!k || k.length > 16) return false;
  if (!PLAN_HOLIDAY_KEY_RE.test(k)) return false;
  k = k.replace(/요일/g, '').replace(/^[월화수목금]/, '');
  let rest = k;
  PLAN_HOLIDAY_KEYS.forEach(w => { rest = rest.split(w).join(''); });
  rest = rest.replace(/일|월|요/g, '');
  return rest.length <= 2;
}
const PLAN_NOTICE_START = /^[▷▶◀◁※★☆●○◎◇◆□■▲△▼▽♣♠♥☞]/;
const PLAN_NOTICE_ALWAYS = /(가정통신문|안내문|건강수칙|개인위생|기침\s*[,·/]?\s*콧물|콧물|인플루엔자|독감|예방접종|투약|손\s*씻기|손씻기|마스크\s*착용|유행성\s*감기|등교\s*지도|등하교\s*안내)/;
const PLAN_NOTICE_HINT = /(받아쓰기|준비물|안내|공지|신청서|동의서|제출|설문|가정|학부모|숙제|과제|체험학습|통행식|통학|버스|급식|식중독|알레르기|리콜|예방|감기|발열|격리|손씻기|손\s*씻기)/;
/** 과목·진도가 아니라 가정통신문·안내문 장문인지 */
function looksLikeGuideText(text) {
  const t = cleanTxt(text);
  if (!t) return false;
  if (PLAN_NOTICE_START.test(t)) return true;
  if (PLAN_NOTICE_ALWAYS.test(t)) return true;
  /* 과도하게 긴 안내 문단은 교시 내용이 아니다 — 다만 쪽수(‘12쪽’·‘p.10’)가 적힌 교과 내용은 길어도 살린다 */
  if (t.length >= 80 && !/(\d{1,3}\s*쪽|[pP]\.\s*\d)/.test(t)) return true;
  const hintHits = (t.match(new RegExp(PLAN_NOTICE_HINT.source, 'g')) || []).length;
  if (hintHits >= 2) return true;
  if (hintHits >= 1 && t.length >= 30) return true;
  return false;
}

function subjectInCell(text) {
  const t = cleanTxt(text);
  for (const s of KNOWN_SUBJECTS.slice().sort((a, b) => b.length - a.length)) if (t.includes(s)) return s === '창의적체험활동' ? '창체' : s;
  const m = t.match(/^([가-힣]{2,6})\s*(?:[:\-–·/]|[pP]\.?\s*\d|\d+\s*(?:쪽|[~\-–]|교시)|$)/);
  if (m && !/^(교시|과목|단원|내용|쪽수|학습|활동|준비물|안내|비고|구분|날짜|요일|제목|영역)$/.test(m[1])) return m[1];
  return '';
}
/** 쪽수 글을 떼어 낸다 — 'p.12~15' · '66-67쪽' · '224-230 (84-85)쪽' · '12쪽' … */
function takePlanPage(text) {
  let t = cleanTxt(text);
  let page = '';
  const take = re => {
    const m = t.match(re);
    if (!m) return false;
    page = m[2] ? `p.${m[1]}~${m[2]}` : `p.${m[1]}`;
    t = cleanTxt(t.replace(m[0], ' ')).replace(/\(\s*\)/g, ' ').replace(/\[\s*\]/g, ' ');
    t = cleanTxt(t);
    return true;
  };
  take(/[pP]\s*\.?\s*(\d{1,3})\s*(?:쪽)?\s*(?:[~\-–∼]|부터)\s*[pP]?\s*\.?\s*(\d{1,3})\s*(?:쪽)?/)
    || take(/(\d{1,3})\s*(?:쪽)?\s*[~\-–∼]\s*(\d{1,3})\s*쪽?/)
    || take(/(?:p\s*\.\s*|교과서\s*|활동\s*)(\d{1,3})\s*(?:쪽)?(?:\s*[~\-–∼]\s*(?:p\s*\.?\s*)?(\d{1,3})\s*(?:쪽)?)?/)
    || take(/(\d{1,3})\s*쪽/)
    || take(/(\d{1,3})\s*[pP]\b/);
  return { page, rest: t };
}
/** 교시 칸 글 → { subject, page, progress } — '국어 / 단원·학습내용 (p.12~15)' 같은 다양한 모양을 읽는다 */
function parsePlanCell(text) {
  let t = cleanTxt(text);
  if (!t) return null;
  t = cleanTxt(t.replace(/^\d{1,2}\s*교시\s*[:\-·/]?\s*/, ''));
  if (!t || PLAN_SKIP_RE.test(t) || /^(※|▶|◀|\*)/.test(t)) return null;
  if (isHolidayCell(t) || looksLikeGuideText(t)) return null;     // v1.8.4 — 휴일·안내문 장문은 교시가 아니다
  const pg = takePlanPage(t);
  const page = pg.page;
  t = pg.rest;
  const subject = subjectInCell(t);
  let progress = cleanTxt(t.replace(subject, ' ')).replace(/^[:\-–·/]\s*/, '').replace(/\s*[:\-–·/]\s*$/, '').trim();
  if (!subject && !page && !progress) return null;
  if (!subject && !page && progress.length > 40) return null;   // 날짜·안내 문장 같은 긴 글은 교시 내용이 아니다
  return { subject: subject || progress.slice(0, 12), page, progress: subject ? progress : '' };
}
/** 과목 열과 학습 내용 열을 따로 적은 양식(양식 A·B)용 — 과목은 과목 칸 그대로, 내용·쪽수는 내용 칸에서 */
function planFromSubjectContent(subjectText, contentText, pageText) {
  let subj = cleanTxt(subjectText);
  let content = cleanTxt(contentText || '');
  let page = '';
  /* v1.8.4 — 휴일 칸·안내문 장문은 교시로 넣지 않는다 */
  if (isHolidayCell(subj) || isHolidayCell(content)) return null;
  if (looksLikeGuideText(subj) || looksLikeGuideText(content)) return null;
  const rawPage = cleanTxt(pageText || '');
  if (rawPage && !/^[-–—.·]+$/.test(rawPage)) {
    /* 파일에 적힌 쪽수 글을 그대로 살린다 — ‘66-67쪽’ · ‘224-230 (84-85)쪽’ · ‘p.10~12’ */
    if (/쪽/.test(rawPage) || /^p\./i.test(rawPage)) page = rawPage.replace(/\s+/g, ' ').trim();
    else { const pg = takePlanPage(rawPage); page = pg.page || rawPage; }
  }
  if (content && !/^[-–—.·]+$/.test(content)) {
    const pgc = takePlanPage(content);
    if (pgc.page && !page) page = pgc.page;
    content = pgc.rest;
  } else content = '';
  if (!subj) subj = subjectInCell(content) || '';
  if (!subj && !content && !page) return null;
  return { subject: subj || content.slice(0, 12), page, progress: subj ? content : '' };
}
const WD_SINGLE = ['일', '월', '화', '수', '목', '금', '토'];
/** '월 (23일)' · '월(23일)' · '수 25일' · '월23일' 같은 머리글 → 요일 (0=일 … 6=토) — v1.8.2 양식 A·B */
function weekdayOfCell(text, baseYear) {
  const t = cleanTxt(text).replace(/\s+/g, '');
  if (!t) return -1;
  const by = acadYearOf(baseYear);
  let m = t.match(/^(?:\(?([월화수목금])\)?)$/);
  if (m) return WD.indexOf(m[1]);
  m = t.match(/^([월화수목금])요일$/);
  if (m) return WD.indexOf(m[1]);
  /* v1.8.2 — '월 (23일)' · '월(23일)' · '월 23일' · '수(25일)요일' */
  m = t.match(/^([월화수목금])\(?(\d{1,2})일\)?$/);
  if (m) return WD.indexOf(m[1]);
  /* '12/28(월)' · '12/28월' · '12-28' · '12/28(월요일)' */
  m = t.match(/^(?:20\d{2}[-./])?(\d{1,2})[-./](\d{1,2})(?:\(?([월화수목금])(?:요일)?\)?)?$/);
  if (m) {
    const mo = Number(m[1]), da = Number(m[2]);
    if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) {
      if (m[3]) return WD.indexOf(m[3]);
      return new Date(mo >= 3 ? by : by + 1, mo - 1, da).getDay();
    }
  }
  /* '12월 28일(월)' · '12월28일월요일' · '28일' */
  m = t.match(/^(?:(\d{1,2})월)?(\d{1,2})일(?:\(?([월화수목금])(?:요일)?\)?)?$/);
  if (m) {
    const mo = m[1] ? Number(m[1]) : 0, da = Number(m[2]);
    if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) {
      if (m[3]) return WD.indexOf(m[3]);
      return new Date(mo >= 3 ? by : by + 1, mo - 1, da).getDay();
    }
  }
  return -1;
}
/** 머리글 칸이 날짜면 그 날짜 ISO — '12월 28일(월)' · '12/28' · '2026-12-28' · '12.28 월' */
function headerDateISO(text, baseYear) {
  const t = cleanTxt(text);
  if (!t) return '';
  const by = acadYearOf(baseYear);
  let m = t.match(/^(20\d{2})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})/);
  if (m) return isoFromParts(Number(m[1]), Number(m[2]), Number(m[3]));
  m = t.match(/^(\d{1,2})\s*월\s*(\d{1,2})\s*일/);
  if (m) { const mo = Number(m[1]), da = Number(m[2]); return isoFromParts(mo >= 3 ? by : by + 1, mo, da); }
  m = t.match(/^(\d{1,2})\s*[-./]\s*(\d{1,2})(?:\s|\(|\[|[월화수목금]|$)/);
  if (m) { const mo = Number(m[1]), da = Number(m[2]); return isoFromParts(mo >= 3 ? by : by + 1, mo, da); }
  return '';
}
/** 표에서 그 날짜의 요일을 알려 줄 기준 주(월요일 ISO) 찾기 */
function detectBaseWeek(tables, paragraphs, fallbackWeekStart, baseYear) {
  const by = acadYearOf(baseYear);
  let base = acadYearOf(baseYear);
  for (const t of tables.slice(0, 1)) for (const r of (t || []).slice(0, 8)) {
    const my = cleanTxt(Array.isArray(r) ? r.join(' ') : String(r || '')).match(/(20\d{2})\s*학년도/);
    if (my) { base = Number(my[1]); break; }
  }
  /* v1.8.2 — 기준 주는 상단 기간 줄(문단 · “12월 14일 - 12월 18일”)을 먼저 믿는다.
     표 내용의 ‘1.5℃’ · ‘(2/2)’ 같은 글을 날짜로 오인하지 않게, 표 칸은 날짜 모양이 분명한 짧은 칸만 본다. */
  const DATE_LIKE_RE = /(20\d{2}\s*[-./년]\s*\d{1,2}|\d{1,2}\s*월\s*\d{1,2}\s*일|\d{1,2}\s*월\s*\d{1,2}\s*일?\s*[-~–]\s*(?:\d{1,2}\s*월\s*)?\d{1,2}\s*일)/;
  const paraFound = [];
  const cellFound = [];
  const scanPara = txt => {
    const t = cleanTxt(txt);
    if (!t || t.length > 60) return;
    const d = headerDateISO(t, base) || (extractDate(t, base) || {}).iso;
    if (d) paraFound.push(d);
  };
  const scanCell = txt => {
    const t = cleanTxt(txt);
    if (!t || t.length > 28 || !DATE_LIKE_RE.test(t)) return;
    const d = headerDateISO(t, base) || (extractDate(t, base) || {}).iso;
    if (d) cellFound.push(d);
  };
  (paragraphs || []).forEach(scanPara);
  tables.forEach(t => (t || []).forEach(r => (r || []).forEach(scanCell)));
  const found = paraFound.length ? paraFound : cellFound;
  if (found.length) {
    found.slice().sort();
    /* 한 주(월~금) 안의 날짜를 우선하고, 그 중 가장 이른 날의 주를 기준 주로 */
    const sorted = found.slice().sort();
    return { weekStart: mondayOf(sorted[0]), dates: sorted, base };
  }
  return { weekStart: fallbackWeekStart, dates: [], base };
}
/** 주간학습계획 표 → plan { iso: [{no,subject,page,progress}] }
 *  v1.8.1 — 병합 칸이 열로 펼쳐진 표(같은 요일이 여러 열) 합쳐 읽기 · 날짜 머리글(요일 없는 날짜) 인식 ·
 *  요일이 행인 표 · 날짜 줄 아래 교시가 이어지는 블록형 표 · 문단 줄까지 단계적으로 읽는다 */
export function parseWeekPlanFromTables(tables, paragraphs, fallbackWeekStart, baseYear) {
  const { weekStart, dates, base } = detectBaseWeek(tables, paragraphs, fallbackWeekStart, baseYear);
  const weekDays = [0, 1, 2, 3, 4].map(i => addDaysISO(weekStart, i));
  const plan = {};
  let touched = 0;
  const addCell = (iso, no, cellText, subjOverride) => {
    if (!iso) return false;
    const c = parsePlanCell(cellText);
    if (!c) return false;
    if (subjOverride) {
      /* 과목 열이 따로 있는 양식 — 과목은 그 칸 그대로 */
      if (!c.subject || c.subject === c.progress) c.subject = subjOverride;
      else if (c.subject === subjOverride) { /* 그대로 */ }
    }
    (plan[iso] = plan[iso] || []);
    const ex = plan[iso].find(x => x.no === no);
    if (ex) {
      if (!ex.page && c.page) ex.page = c.page;
      if (c.progress && !ex.progress.includes(c.progress)) ex.progress = cleanTxt(`${ex.progress} ${c.progress}`);
      if (c.subject && ex.subject === ex.progress) ex.subject = c.subject;
      return true;
    }
    plan[iso].push({ no, ...c });
    touched++;
    return true;
  };
  /** 양식 A·B — 과목·내용·쪽수를 이미 나눠 읽은 한 교시를 그대로 넣는다 */
  const addStructured = (iso, no, cell) => {
    if (!iso || !cell) return false;
    if (PLAN_SKIP_RE.test(cleanTxt(cell.subject || '')) && !cell.progress) return false;
    (plan[iso] = plan[iso] || []);
    const ex = plan[iso].find(x => x.no === no);
    if (ex) {
      if (!ex.page && cell.page) ex.page = cell.page;
      if (cell.progress && !ex.progress.includes(cell.progress)) ex.progress = cleanTxt(`${ex.progress} ${cell.progress}`);
      if (cell.subject && (!ex.subject || ex.subject === ex.progress)) ex.subject = cell.subject;
      return true;
    }
    plan[iso].push({ no, subject: cell.subject || '', page: cell.page || '', progress: cell.progress || '' });
    touched++;
    return true;
  };
  const periodNoOf = txt => {
    const t = cleanTxt(txt);
    const m = t.match(/^(\d{1,2})\s*(?:교시)?(?:\s*[\d:~\-\s]*)?$/);
    if (m && Number(m[1]) >= 1 && Number(m[1]) <= 9) return Number(m[1]);
    const m2 = t.match(/(\d{1,2})\s*교시/);
    if (m2 && Number(m2[1]) >= 1 && Number(m2[1]) <= 9) return Number(m2[1]);
    return 0;
  };

  (tables || []).forEach(grid0 => {
    const grid = (grid0 || []).map(r => (r || []).map(cleanTxt));
    if (!grid.length) return;
    const cols = grid.reduce((m, r) => Math.max(m, r.length), 0);
    grid.forEach(r => { while (r.length < cols) r.push(''); });

    /* ── v1.8.2 양식 A: 세로 요일형 — 머리글 ‘요일 | 과목 | 학습 내용 | 준비물’, 요일 칸이 세로 병합 ──
       · ‘월 (14일)’ 칸이 그 날의 1~N교시 줄마다 반복(병합 복원)되므로 같은 요일이 이어지면 교시를 이어 센다
       · 머리글 줄(요일 과목 학습내용)은 수업으로 넣지 않는다 */
    let vaH = -1; let vaCol = null;
    for (let i = 0; i < Math.min(grid.length, 12); i++) {
      const norm = grid[i].map(c => c.replace(/\s+/g, ''));
      const d = norm.findIndex(c => c === '요일' || c === '요일/교시' || c === '요일(교시)');
      if (d < 0) continue;
      const vm = { day: d };
      norm.forEach((c, ci) => {
        if (ci === d) return;
        if (vm.subj == null && /^(과목|교과)$/.test(c)) vm.subj = ci;
        if (vm.cont == null && /^(학습내용|배움내용|단원|단원명|내용|학습활동|활동)$/.test(c)) vm.cont = ci;
        if (vm.prep == null && /^(준비물|준비)$/.test(c)) vm.prep = ci;
      });
      if (vm.subj != null && vm.cont != null) { vaH = i; vaCol = vm; break; }
    }
    if (vaCol) {
      const isoOfDay = txt => {
        const isoH = headerDateISO(txt, base);
        if (isoH) return isoH;
        const w = weekdayOfCell(txt, base);
        return (w >= 1 && w <= 5) ? weekDays[w - 1] : '';
      };
      let curIso = ''; let seqA = 0;
      for (let i = vaH + 1; i < grid.length; i++) {
        const row = grid[i];
        if (!row.some(Boolean)) continue;
        const dayTxt = cleanTxt(row[vaCol.day] || '');
        if (dayTxt) {
          const iso = isoOfDay(dayTxt);
          if (iso && iso !== curIso) { curIso = iso; seqA = 0; }
        }
        if (!curIso) continue;
        const subj = cleanTxt(row[vaCol.subj] || '');
        const cont = cleanTxt(row[vaCol.cont] || '');
        if (!subj && !cont) continue;
        const sjN = subj.replace(/\s+/g, '');
        if (/^(과목|교과)$/.test(sjN) && /학습\s*내용|학습내용/.test(cont)) continue;   // 머리글 반복
        if (/^(※|▶|◀|\*)/.test(cont) || /^(※|▶|◀|\*)/.test(subj)) continue;
        if (isHolidayCell(subj) || isHolidayCell(cont)) continue;          // v1.8.4 — 병합 휴일 칸
        if (looksLikeGuideText(cont) || looksLikeGuideText(subj)) continue;  // v1.8.4 — 안내문 장문
        if (/^(준비물|비고)$/.test(sjN)) continue;
        if (PLAN_SKIP_RE.test(sjN) && (!cont || PLAN_SKIP_RE.test(cont.replace(/\s+/g, '')))) continue;
        if (!subj && PLAN_SKIP_RE.test(cont.replace(/\s+/g, ''))) continue;
        const cellObj = planFromSubjectContent(subj, cont, '');
        if (!cellObj) continue;
        seqA++;
        if (!addStructured(curIso, seqA, cellObj)) seqA = Math.max(0, seqA - 1);
      }
      return;
    }

    /* ── 방향 A: 머리글에 요일/날짜가 열로 있는 표 ── */
    let hr = -1; let dayCols = null;
    for (let i = 0; i < Math.min(grid.length, 20); i++) {
      const row = grid[i];
      const map = {}; let n = 0; const seenDay = new Set();
      row.forEach((c, ci) => {
        if (!c || c.length > 24) return;            // v1.8.2 — 제목·기간 줄(병합으로 펼쳐진 긴 글)은 머리글이 아니다
        const iso = headerDateISO(c, base);
        const w = weekdayOfCell(c, base);
        if (iso) {
          const wd = wdIndex(iso);
          if (wd >= 1 && wd <= 5 && !seenDay.has(iso)) { map[ci] = iso; seenDay.add(iso); n++; }
        } else if (w >= 1 && w <= 5) {
          const iso2 = weekDays[w - 1];
          if (!seenDay.has(iso2)) { map[ci] = iso2; seenDay.add(iso2); n++; }
        }
      });
      if (n >= 2) { hr = i; dayCols = map; break; }
    }
    if (dayCols) {
      /* ── v1.8.2 양식 B: 가로 요일 × 세로 교시형 — 머리글 ‘월 (23일) ~ 금 (27일)’, 첫 열에 ‘1교시’(세로 병합) ──
         · 교시 칸이 같은 줄들을 한 블록으로 묶고, 블록 안 줄 순서를 과목 / 학습 내용 / 쪽수 로 나눈다
         · 공휴일(수 25일)처럼 그 날 열 전체가 ‘크리스마스’ 한 글자로 병합된 칸은 건너뛴다 */
      const bc = Object.keys(dayCols).map(Number).sort((a, b) => a - b);
      const bFirst = bc[0];
      let periodRows = 0;
      for (let i = hr + 1; i < grid.length; i++) {
        for (let ci = 0; ci < bFirst; ci++) {
          if (/^\d{1,2}교시$/.test(cleanTxt(grid[i][ci]).replace(/\s+/g, ''))) { periodRows++; break; }
        }
      }
      if (periodRows >= 2) {
        /* v1.8.4 — 세로로 병합된 휴일 칸(크리스마스·자율휴업일·방학·개교기념일·공휴일·대체공휴일 …)을 찾아
           그 날은 교시를 통째로 건너뛴다. 글자 사이 공백·줄바꿈은 isHolidayCell 이 정규화해 본다. */
        const holidayIsos = new Set();
        bc.forEach(ci => {
          const iso = dayCols[ci];
          const vals = grid.slice(hr + 1).map(r => cleanTxt(r[ci] || '')).filter(Boolean);
          if (!vals.length) return;
          if (vals.every(v => isHolidayCell(v) || PLAN_SKIP_RE.test(v) || /^[-–—.·•·]+$/.test(v))) { holidayIsos.add(iso); return; }
          let prev = ''; let streak = 0;
          vals.forEach(v => {
            if (isHolidayCell(v)) { if (v === prev) streak++; else { prev = v; streak = 1; } if (streak >= 2) holidayIsos.add(iso); }
            else { prev = ''; streak = 0; }
          });
        });
        const blocks = [];
        let cur = null; let curLabel = '';
        for (let i = hr + 1; i < grid.length; i++) {
          const row = grid[i];
          if (!row.some(Boolean)) continue;
          let label = '';
          for (let ci = 0; ci < bFirst; ci++) { const t = cleanTxt(row[ci]); if (t) { label = t; break; } }
          const lkey = label.replace(/\s+/g, '');
          const no = periodNoOf(label);
          if (no) {
            if (!cur || cur.no !== no || curLabel !== lkey) { cur = { no, rows: [] }; blocks.push(cur); curLabel = lkey; }
            cur.rows.push(row);
          } else if (!label && cur) {
            cur.rows.push(row);          // 교시 칸이 병합되지 않고 빈 줄로 이어질 때
          } else {
            cur = null; curLabel = '';
          }
        }
        blocks.forEach(blk => {
          const nRows = blk.rows.length;
          if (!nRows) return;
          bc.forEach(ci => {
            const iso = dayCols[ci];
            if (holidayIsos.has(iso)) return;                                 // v1.8.4 — 휴일 칸은 그 날 전체를 건너뛴다
            const vals = blk.rows.map(r => cleanTxt(r[ci] || ''));
            const nonEmpty = vals.filter(Boolean);
            if (!nonEmpty.length) return;
            if (nonEmpty.length >= 2 && new Set(nonEmpty).size === 1) return;   // 세로 병합된 공휴일 칸
            if (nonEmpty.some(v => isHolidayCell(v) || looksLikeGuideText(v))) return;   // v1.8.4 — 휴일 글씨·안내문 장문
            const subj = vals[0] || '';
            const cont = nRows > 1 ? (vals[1] || '') : '';
            const pg = nRows > 2 ? (vals[2] || '') : '';
            const cellObj = planFromSubjectContent(subj, cont, pg);
            if (!cellObj) return;
            addStructured(iso, blk.no, cellObj);
          });
        });
        return;
      }
      /* 하루가 여러 열(과목 열·학습내용 열 …)로 펼쳐진 표 — 요일 머리글 칸부터 다음 요일 머리글 앞 열까지가 그 날 몫 */
      const mappedCols = Object.keys(dayCols).map(Number).sort((a, b) => a - b);
      const firstDayCol = mappedCols[0];
      const byDay = new Map();
      mappedCols.forEach((ci, idx) => {
        const iso = dayCols[ci];
        const end = idx + 1 < mappedCols.length ? mappedCols[idx + 1] - 1 : cols - 1;
        if (!byDay.has(iso)) byDay.set(iso, []);
        for (let k = ci; k <= end; k++) byDay.get(iso).push(k);
      });
      const SUB_HEAD_RE = /^(과목|학습\s*내용|학습내용|배움\s*내용|배움내용|단원|단원명|내용|쪽수|교과|영역|준비물|평가|구분|활동|자료|교수\s*학습\s*내용|학습\s*활동)$/;
      let seq = 0;
      for (let i = hr + 1; i < grid.length; i++) {
        const row = grid[i];
        const joined = cleanTxt(row.join(' '));
        if (!joined || /^(※|▶|◀|\*)/.test(joined)) continue;
        /* 교시 번호 — 먼저 날짜 열 앞쪽 칸에서, 없으면 첫 칸들에서 */
        let no = 0;
        for (let ci = 0; ci < firstDayCol; ci++) { const pn = periodNoOf(row[ci]); if (pn) { no = pn; break; } }
        if (!no) for (let ci = 0; ci < Math.min(row.length, 3); ci++) { const pn = periodNoOf(row[ci]); if (pn) { no = pn; break; } }
        /* 이름표만 있는 줄(점심·중간놀이 등) 은 건너뛴다 */
        const dataCells = [...byDay.values()].flat().map(ci => row[ci]).filter(Boolean);
        if (!dataCells.length) continue;
        if (dataCells.every(c => PLAN_SKIP_RE.test(c))) continue;
        if (dataCells.every(c => SUB_HEAD_RE.test(c))) continue;
        if (!no) no = seq + 1;
        let any = false;
        byDay.forEach((cis, iso) => {
          const text = cleanTxt(cis.map(ci => row[ci]).filter(Boolean).join(' '));
          if (text && addCell(iso, no, text)) any = true;
        });
        if (any) seq = Math.max(seq, no);
      }
      return;
    }

    /* ── 방향 B: 머리글에 교시(1교시, 2교시 …)가 열로 있고 요일이 행인 표 ── */
    let pRow = -1; let pCols = null;
    for (let i = 0; i < Math.min(grid.length, 20); i++) {
      const row = grid[i];
      const pc = {}; let n = 0;
      row.forEach((c, ci) => { const no = periodNoOf(c); if (no) { pc[ci] = no; n++; } });
      if (n >= 2) { pRow = i; pCols = pc; break; }
    }
    if (pCols) {
      let curIso = '';
      for (let i = pRow + 1; i < grid.length; i++) {
        const row = grid[i];
        if (!row.some(Boolean)) continue;
        let iso = ''; let wc = -1;
        for (let ci = 0; ci < Math.min(row.length, 3); ci++) {
          if (!row[ci]) continue;
          const isoH = headerDateISO(row[ci], base) || ((extractDate(row[ci], base) || {}).iso || '');
          if (isoH) { iso = isoH; wc = ci; break; }
          const w = weekdayOfCell(row[ci], base);
          if (w >= 1 && w <= 5) { iso = weekDays[w - 1]; wc = ci; break; }
        }
        if (iso) curIso = iso;
        if (!iso && curIso) iso = curIso;          // 요일 칸이 병합돼 비어 있는 줄은 위 날짜를 이어받는다
        if (!iso) continue;
        let any = false;
        Object.entries(pCols).forEach(([ci, no]) => { if (row[Number(ci)] && addCell(iso, no, row[Number(ci)])) any = true; });
        if (!any && wc >= 0) {
          const rest = row.slice(wc + 1).filter(Boolean);
          if (rest.length) addCell(iso, Object.keys(pCols).length + 1, rest.join(' '));
        }
      }
      return;
    }

    /* ── 방향 C: 머리글 없는 블록형 — 날짜 줄 아래에 교시 줄이 이어지거나 한 줄에 날짜+과목 ── */
    let curIso = '';
    let seqC = 0;
    for (let i = 0; i < grid.length; i++) {
      const row = grid[i];
      if (!row.some(Boolean)) continue;
      let di = -1; let iso = '';
      for (let ci = 0; ci < Math.min(row.length, 3); ci++) {
        const cell = row[ci];
        if (!cell) continue;
        const isoH = headerDateISO(cell, base);
        const w = weekdayOfCell(cell, base);
        if (isoH || w >= 1 && w <= 5) {
          iso = isoH || weekDays[w - 1]; di = ci; break;
        }
      }
      const rest = di >= 0 ? row.slice(di + 1).filter(Boolean) : row.filter(Boolean);
      if (iso) {
        if (iso !== curIso) { curIso = iso; seqC = 0; }
        const restJoined = cleanTxt(rest.join(' '));
        if (restJoined && !PLAN_SKIP_RE.test(restJoined)) {
          /* 한 줄에 '1교시 국어 p.10 / 2교시 수학 p.20' 처럼 여러 교시가 있으면 나눠 읽는다 */
          const chunks = restJoined.split(/\s*(?=\d{1,2}\s*교시)/).map(x => x.trim()).filter(Boolean);
          let done = false;
          chunks.forEach(ch => {
            const pn = periodNoOf(ch);
            if (pn) { if (addCell(iso, pn, ch)) { seqC = Math.max(seqC, pn); done = true; } }
          });
          if (!done && addCell(iso, seqC + 1, restJoined)) seqC++;
        }
        continue;
      }
      if (!curIso) continue;
      const restJoined = cleanTxt(rest.filter(Boolean).join(' '));
      if (!restJoined || PLAN_SKIP_RE.test(restJoined)) continue;
      let no = 0;
      for (let ci = 0; ci < Math.min(row.length, 2); ci++) { const pn = periodNoOf(row[ci]); if (pn) { no = pn; break; } }
      if (!no) no = seqC + 1;
      const body = no && periodNoOf(row[0]) ? row.slice(1).filter(Boolean).join(' ') : restJoined;
      if (addCell(curIso, no, body || restJoined)) seqC = Math.max(seqC, no);
    }
  });

  /* ── 방향 D: 표를 못 읽었으면 문단 줄에서 '12월 28일(월)' + '1교시 국어 p.10' 찾기 ── */
  if (!touched && paragraphs && paragraphs.length) {
    let curIso = ''; let seq = 0;
    paragraphs.forEach(line => {
      const t = cleanTxt(line);
      if (!t) return;
      const isoH = headerDateISO(t, base);
      const w = weekdayOfCell(t, base);
      if (isoH || (w >= 1 && w <= 5 && t.length <= 24)) {
        curIso = isoH || weekDays[w - 1]; seq = 0;
        const rest = cleanTxt(t.replace(/(20\d{2}[-./년]\s*)?\d{1,2}\s*[-./월]\s*\d{1,2}\s*일?\s*(\(?[월화수목금](?:요일)?\)?)?/, ''));
        if (rest && parsePlanCell(rest)) { if (addCell(curIso, 1, rest)) seq = 1; }
        return;
      }
      if (!curIso) return;
      const chunks = t.split(/\s*(?=\d{1,2}\s*교시)/).map(x => x.trim()).filter(Boolean);
      let done = false;
      chunks.forEach(ch => { const pn = periodNoOf(ch); if (pn) { if (addCell(curIso, pn, ch)) { seq = Math.max(seq, pn); done = true; } } });
      if (!done && addCell(curIso, seq + 1, t)) seq++;
    });
  }

  const finish = () => {
    Object.keys(plan).forEach(iso => {
      plan[iso].sort((a, b) => a.no - b.no);
    });
    return { weekStart, weekDays, plan, count: touched, dates };
  };
  return finish();
}

/* ───────── 📚 주간학습계획 가져오기 (v1.8.0 — 실제 파싱 · 파일 속 날짜로 주 자동 인식) ───────── */
function openWeekPlanImport(date) {
  const fallbackWeek = mondayOf(date);
  let parsed = { weekStart: fallbackWeek, weekDays: weekDaysOf(fallbackWeek), plan: {}, count: 0, dates: [] };
  let fileName = '';

  /* v1.8.4 — 미리보기 표 체크박스: 인식된 교시 칸은 기본 전체 선택, 사용자가 뺀 칸만 해제되며
     적용(가져오기) 시 체크된 교시만 반영된다. */
  let offSet = new Set();                 // 해제한 칸의 키 = `${iso}|${no}`
  const pkey = (iso, no) => `${iso}|${no}`;
  const planTableHTML = () => {
    const days = parsed.weekDays;
    const maxNo = Math.max(5, ...days.map(d => (parsed.plan[d] || []).reduce((m, p) => Math.max(m, p.no), 0)));
    return `<div class="plh"><span>교시</span>${days.map(d => `<span>${shortMD(d)} ${wdName(d)}</span>`).join('')}</div>
      ${Array.from({ length: maxNo }, (_, i) => `<div class="plr"><span class="pc">${i + 1}</span>${days.map(d => {
    const row = parsed.plan[d] || [];
    /* v1.8.4 — 교시 번호(no)가 정확히 이 교시인 칸만 보여 준다(빈 교시에 뒤 교시가 당겨 보이거나
       같은 칸이 두 번 그려지던 row[i] fallback 제거 — 체크박스도 교시마다 하나씩) */
    const p = row.find(x => x.no === i + 1);
    if (!p) return '<span class="pcell">—</span>';
    const on = !offSet.has(pkey(d, p.no));
    return `<span class="pcell pchkwrap${on ? '' : ' off'}"><label class="pchk" title="${on ? '누르면 이 교시를 빼고 가져옵니다' : '누르면 다시 넣습니다'}"><input type="checkbox" data-pk="${esc(d)}" data-pno="${esc(String(p.no))}" ${on ? 'checked' : ''} aria-label="${esc(shortMD(d))} ${esc(String(p.no))}교시 ${esc(p.subject || '')} ${on ? '빼기' : '넣기'}"></label><span class="pbody"><b>${esc(p.subject || '—')}</b>${p.page ? ` <i>${esc(p.page)}</i>` : ''}${p.progress ? `<em>${esc(p.progress)}</em>` : ''}</span></span>`;
  }).join('')}</div>`).join('')}`;
  };
  const weekLabel = () => {
    const d = parsed.weekDays;
    return `${d[0].slice(0, 4)}년 ${Number(d[0].slice(5, 7))}월 ${Number(d[0].slice(8, 10))}일 – ${Number(d[4].slice(5, 7))}월 ${Number(d[4].slice(8, 10))}일`;
  };

  openModal({
    title: '주간학습계획 가져오기', sub: '파일 안의 날짜를 인식해 그 주에 맞게 자동 반영합니다', key: 'weekPlan', size: 'wide',
    body: `<div class="flowbox">
        <div class="fb-step"><i>1</i><b>주간학습계획 올리기</b><small>.hwpx · .xlsx · .xls · .csv</small></div>
        <div class="fb-arrow">→</div>
        <div class="fb-step"><i>2</i><b>파일 속 날짜 확인</b><small>그 주 월~금으로 이동</small></div>
        <div class="fb-arrow">→</div>
        <div class="fb-step"><i>3</i><b>그 주 시간표·진도 채우기</b><small>주간·오늘 일지에 반영</small></div>
      </div>
      <div class="updrop" id="planDrop" tabindex="0" role="button">
        <div class="upic">📚</div>
        <div><b class="upb">주간학습계획 파일을 여기에 끌어다 놓거나 눌러서 고르세요</b></div>
        <div class="small ups">.hwpx · .xlsx · .xls · .csv — 파일 안의 날짜를 읽어 해당 주 월~금에 채웁니다 (날짜가 없으면 지금 보는 주에)</div>
        <input type="file" id="planFile" hidden>
      </div>
      <div class="planprev" id="planPrev">
        <div class="plancount" id="planCount">미리보기 <b>${shortMD(parsed.weekDays[0])} – ${shortMD(parsed.weekDays[4])}</b> · 파일을 올려 주세요</div>
        <div class="plantable" id="planTable">${planTableHTML()}</div>
      </div>
      <div class="hint" id="planHint" style="margin-top:6px"></div>`,
    footer: `<button class="btn soft" data-a="cancel">닫기</button><div class="push"><button class="btn primary" data-a="apply" disabled>이 주에 채우기</button></div>`,
    onMount: ({ el, close }) => {
      const drop = el.querySelector('#planDrop');
      const file = el.querySelector('#planFile');
      const applyBtn = el.querySelector('[data-a=apply]');
      const cnt = el.querySelector('#planCount');
      const tbl = el.querySelector('#planTable');
      const hint = el.querySelector('#planHint');
      const isTouchOnly = (('ontouchstart' in window) || navigator.maxTouchPoints > 1) && !window.matchMedia('(hover: hover)').matches;
      if (isTouchOnly) {
        drop.querySelector('.upb').textContent = '눌러서 주간학습계획 파일 고르기';
        drop.querySelector('.ups').textContent = '.hwpx · .xlsx · .xls · .csv — 파일은 기기 안에서만 읽습니다 (끌어다 놓기는 컴퓨터에서)';
      }
      const checkedItems = () => {
        const out = {};
        parsed.weekDays.forEach(d => {
          const rows = (parsed.plan[d] || []).filter(p => !offSet.has(pkey(d, p.no)));
          if (rows.length) out[d] = rows;
        });
        return out;
      };
      const refreshCounts = () => {
        const n = Object.values(parsed.plan).reduce((a, arr) => a + arr.length, 0);
        const on = Object.values(checkedItems()).reduce((a, arr) => a + arr.length, 0);
        const off = n - on;
        cnt.innerHTML = `미리보기 <b>${esc(weekLabel())}</b> · ${n}교시${off ? ` (선택 <b>${on}</b>교시 · 뺀 칸 ${off})` : ''}${parsed.dates.length ? ' · 파일 속 날짜로 찾은 주' : ' · 파일에 날짜가 없어 지금 보는 주'}`;
        applyBtn.disabled = !on;
        applyBtn.textContent = on ? `이 주에 채우기 (${on}교시)` : '이 주에 채우기';
      };
      const draw = () => {
        refreshCounts();
        tbl.innerHTML = planTableHTML();
        hint.textContent = parsed.dates.length ? `파일에서 읽은 날짜: ${parsed.dates.slice(0, 5).join(', ')}${parsed.dates.length > 5 ? ' …' : ''}` : '';
      };
      tbl.addEventListener('change', ev => {
        const cb = ev.target && ev.target.closest ? ev.target.closest('input[data-pk]') : null;
        if (!cb) return;
        const key = pkey(cb.dataset.pk, Number(cb.dataset.pno));
        if (cb.checked) offSet.delete(key); else offSet.add(key);
        const cell = cb.closest('.pcell');
        if (cell) cell.classList.toggle('off', !cb.checked);
        refreshCounts();
      });
      const read = async f => {
        if (!f) return;
        fileName = f.name || '';
        const upic = drop.querySelector('.upic'); const upb = drop.querySelector('.upb');
        upic.textContent = '⏳'; upb.textContent = `${fileName} — 읽는 중…`;
        try {
          const r = await readAnyTableFile(f);
          const res = parseWeekPlanFromTables(r.tables, r.paragraphs, fallbackWeek, S.year);
          parsed = res;
          offSet = new Set();                 // 새 파일 — 기본 전체 선택
          upic.textContent = res.count ? '✅' : '⚠️';
          upb.textContent = res.count ? `${fileName} — ${shortMD(res.weekDays[0])}~${shortMD(res.weekDays[4])} 주 계획 ${res.count}교시를 읽었습니다` : `${fileName} — 교시별 과목·진도를 찾지 못했습니다`;
          draw();
        } catch (e) {
          upic.textContent = '⚠️';
          const code = String(e && e.message);
          upb.textContent = code === 'OLD_HWP' ? '구버전 .hwp 파일은 앱에서 바로 읽지 못합니다. 한글에서 .hwpx 또는 .csv로 저장해 올려 주세요.'
            : code === 'UNSUPPORTED' ? '지원하지 않는 파일 형식입니다. .csv · .txt · .xlsx · .xls · .hwpx 파일을 올려 주세요.'
                : code === 'XLS_LOAD' ? '.xls 읽기 도구를 불러오지 못했습니다. 잠시 뒤 다시 시도해 주세요.'
                  : '파일을 읽지 못했습니다. 파일이 손상되었는지 확인해 주세요.';
          draw();
        }
      };
      drop.onclick = () => file.click();
      drop.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); file.click(); } });
      drop.addEventListener('dragover', e => { e.preventDefault(); e.stopPropagation(); drop.classList.add('over'); });
      drop.addEventListener('dragleave', e => { e.preventDefault(); drop.classList.remove('over'); });
      drop.addEventListener('drop', e => {
        e.preventDefault(); e.stopPropagation(); drop.classList.remove('over');
        const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (f) read(f);
      });
      file.onchange = () => { if (file.files && file.files[0]) read(file.files[0]); };
      el.querySelector('[data-a=cancel]').onclick = close;
      applyBtn.onclick = () => {
        const days = parsed.weekDays;
        const planIn = checkedItems();          // v1.8.4 — 체크된 교시만 반영
        if (!Object.keys(planIn).length) { toast('채울 교시가 없습니다', 'err'); return; }
        const n = applyWeekPlan(days, planIn);
        touch(); close();
        app.wmMode = 'week';
        app.wmDate = parsed.weekStart;          // 파일 속 날짜의 주로 이동해 그 주를 보여 준다
        app.wmSel = null;
        app.render();
        toast(`${weekLabel()} 주 ${n}일 시간표·진도를 채웠습니다 — 오늘 일지에도 반영됩니다`, 'ok');
      };
      draw();
    }
  });
}
