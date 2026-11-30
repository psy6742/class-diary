/* ══════════════════════════════════════════════════════════════
   views/weekmonth.js — ② 주간·월간
   ══════════════════════════════════════════════════════════════ */
import {
  S, Y, students, periodsFor, eventsOn, attendanceStats, dayOf, isSchoolDay,
  holidayOn, isVacation, vacationsFor
} from '../store.js';
import { app } from '../runtime.js';
import {
  esc, korDate, korMonth, monthDays, monthOf, mondayOf, addDaysISO, addMonthsISO,
  shortMD, todayISO, wdName, isWeekend, subjectClass
} from '../util.js';
import { onClick } from '../ui.js';

export function renderWeekMonth(root) {
  const date = app.wmDate || todayISO();
  const mode = app.wmMode || 'week';
  root.innerHTML = `
    <div class="view">
      ${toolbarHTML(date, mode)}
      <div class="grid-wm">
        <div class="col" style="display:flex;flex-direction:column;gap:14px;min-width:0">
          ${mode === 'week' ? weekCardHTML(date) : monthCardHTML(date)}
        </div>
        <div class="col" style="display:flex;flex-direction:column;gap:14px;min-width:0">
          ${sidePanelHTML(date, mode)}
        </div>
      </div>
    </div>`;
  wire(root, date, mode);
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
  return `<div class="daybar">
    <div class="seg" id="wmSeg">
      <button data-mode="week" class="${mode === 'week' ? 'on' : ''}">📅 주간 보기</button>
      <button data-mode="month" class="${mode === 'month' ? 'on' : ''}">🗓 월간 보기</button>
    </div>
    <div class="nav" style="margin-left:6px">
      <button data-nav="-1">◀</button>
      <button data-nav="1">▶</button>
    </div>
    <div class="datetitle">${esc(rangeTitle(date, mode))}</div>
    ${isNow ? '' : `<button class="todaybtn" data-now="1">${mode === 'week' ? '이번 주' : '이번 달'}</button>`}
    <div class="push"></div>
    <span class="meta">${mode === 'week' ? '월~금 시간표·진도' : '일정·상담·마감 중심'}</span>
  </div>`;
}

/* ───────── 주간 ───────── */
function weekCardHTML(date) {
  const mon = mondayOf(date);
  const days = [0, 1, 2, 3, 4].map(i => addDaysISO(mon, i));
  const today = todayISO();
  let maxP = 0;
  days.forEach(d => { maxP = Math.max(maxP, periodsFor(d).length); });
  maxP = Math.max(maxP, 5);

  const head = `<div class="corner">교시</div>` + days.map(d => {
    const h = holidayOn(d);
    const day = dayOf(d);
    const notes = (day && day.memo && ((day.memo.strokes || []).length || day.memo.text)) ? '<span class="pill mint" style="font-size:8px;padding:1px 4px">📝</span>' : '';
    return `<div class="wd-head ${d === today ? 'today' : ''} ${h ? 'holiday' : ''}">
      <span class="nm">${wdName(d)}${h ? ' · ' + esc(h.name) : ''} ${notes}</span>
      <span class="dt">${shortMD(d)}${d === today ? ' · 오늘' : ''}</span>
    </div>`;
  }).join('');

  const rows = [];
  for (let i = 0; i < maxP; i++) {
    rows.push(`<div class="corner" style="align-items:center;font-size:10px;color:#A8A294;font-weight:700">${i + 1}교시</div>`);
    days.forEach(d => {
      const ps = periodsFor(d);
      const p = ps[i];
      if (!p) { rows.push(`<div class="week-cell empty">—</div>`); return; }
      rows.push(`<div class="week-cell" data-open="${d}">
        <div class="sj">${esc(p.subject || '—')}</div>
        ${p.progress ? `<div class="pr">${esc(p.progress)}</div>` : ''}
        ${p.memo ? `<div class="mt">📌 ${esc(p.memo)}</div>` : ''}
      </div>`);
    });
  }

  // 주간 학사일정
  const evs = [];
  days.forEach(d => eventsOn(d).forEach(e => evs.push({ ...e, d })));

  return `<section class="card">
    <div class="card-hd"><h2>📅 이번 주 시간표 & 진도</h2>
      <span class="sub">칸을 누르면 그 날 일지로 열립니다</span></div>
    <div class="card-bd">
      <div class="week-scroll"><div class="week-grid">${head}${rows.join('')}</div></div>
      <div class="divider" style="border-top:1px dashed #EFE8DC;margin:12px 0 10px"></div>
      <div class="row" style="font-size:11px;font-weight:700;color:#8D8474">🗓 주요 학사일정</div>
      <div class="week-ev">
        ${evs.length ? evs.map(e => `<div class="ev"><b>${shortMD(e.d)}</b> <span>${esc(e.title)}</span>${e.time ? `<span style="margin-left:auto;opacity:.7">${esc(e.time)}</span>` : ''}</div>`).join('')
      : '<div class="empty">이번 주에 적어 둔 일정이 없습니다</div>'}
      </div>
    </div>
  </section>`;
}

/* ───────── 월간 ───────── */
function monthCardHTML(date) {
  const { year, month } = monthOf(date);
  const first = `${year}-${String(month).padStart(2, '0')}-01`;
  const lead = (new Date(year, month - 1, 1).getDay() + 6) % 7; // 월요일 시작
  const days = monthDays(year, month);
  const cells = [];
  const prevDays = lead ? monthDays(...prevMonth(year, month)).slice(-lead) : [];
  prevDays.forEach(d => cells.push(mdayHTML(d, true)));
  days.forEach(d => cells.push(mdayHTML(d, false)));
  const total = prevDays.length + days.length;
  const tail = (7 - (total % 7)) % 7;
  for (let i = 1; i <= tail; i++) cells.push(mdayHTML(addDaysISO(days[days.length - 1], i), true));

  const dow = ['월', '화', '수', '목', '금', '토', '일'].map((w, i) =>
    `<div class="dow ${i === 5 ? 'sat' : i === 6 ? 'sun' : ''}">${w}</div>`).join('');

  return `<section class="card">
    <div class="card-hd"><h2>🗓 ${month}월 달력</h2>
      <span class="sub">일정 · 상담 · 마감 · 업무</span></div>
    <div class="card-bd">
      <div class="month-grid">${dow}${cells.join('')}</div>
      <div class="legend" style="margin-top:10px">
        <span><i style="background:#F0E4C8"></i>학사일정</span>
        <span><i style="background:#CBE7DD"></i>상담</span>
        <span><i style="background:#F2DAD6"></i>마감</span>
        <span><i style="background:#DCE7F8"></i>업무</span>
        <span style="margin-left:auto;color:#B6B0A2">날짜를 누르면 오른쪽에 그 날 요약</span>
      </div>
    </div>
  </section>`;
}

function prevMonth(year, month) {
  if (month === 1) return [year - 1, 12];
  return [year, month - 1];
}

function mdayHTML(d, out) {
  const evs = eventsOn(d);
  const h = holidayOn(d), vac = isVacation(d), wd = isWeekend(d);
  const today = todayISO();
  const sel = app.wmDate === d;
  const badge = h ? `<span class="badge hol">${esc(h.name || '휴')}</span>` : vac ? `<span class="badge vac">방학</span>` : '';
  const show = evs.slice(0, 2);
  const more = evs.length - show.length;
  return `<div class="mday ${out ? 'out' : ''} ${wd ? (new Date(d + 'T00:00:00').getDay() === 0 ? 'sun' : 'sat') : ''} ${d === today ? 'today' : ''} ${sel ? 'sel' : ''}" data-day="${d}">
    <div class="dn">${Number(d.slice(8, 10))}${d === today ? '<span class="pill mint" style="font-size:8px;padding:0 4px">오늘</span>' : ''}</div>
    ${badge}
    <div class="evs">
      ${show.map(e => `<div class="mev ${e.kind}">${esc(e.title)}</div>`).join('')}
      ${more > 0 ? `<div class="more">+${more}개</div>` : ''}
    </div>
  </div>`;
}

/* ───────── 오른쪽 패널 ───────── */
function sidePanelHTML(date, mode) {
  const thisWeek = mondayOf(date) === mondayOf(todayISO());
  const sel = mode === 'week' ? (thisWeek ? todayISO() : mondayOf(date)) : (app.wmDate || todayISO());
  return daySummaryCard(sel) + (mode === 'month' ? glanceCard(date) : '');
}

function daySummaryCard(date) {
  const ps = periodsFor(date).filter(p => p.subject || p.progress);
  const st = attendanceStats(date);
  const d = dayOf(date);
  const strokes = (d && d.memo && d.memo.strokes) ? d.memo.strokes.length : 0;
  const evs = eventsOn(date);
  const h = holidayOn(date), vac = isVacation(date);
  return `<section class="card">
    <div class="card-hd">
      <h2>${esc(korDate(date))}</h2>
      ${date === todayISO() ? '<span class="pill mint">오늘</span>' : ''}
      ${h ? `<span class="pill coral">${esc(h.name || '공휴일')}</span>` : vac ? '<span class="pill blue">방학</span>' : ''}
      <span class="sub">${ps.length}교시</span>
    </div>
    <div class="card-bd">
      <div style="font-size:11px;font-weight:700;color:#8D8474;margin-bottom:6px">🗓 일정 & 마감</div>
      <div class="week-ev" style="margin-top:0">
        ${evs.length ? evs.map(e => `<div class="ev"><b>${esc(({ school: '학사', counsel: '상담', due: '마감', work: '업무' })[e.kind] || '')}</b> <span>${esc(e.title)}</span>${e.time ? `<span style="margin-left:auto;opacity:.75">${esc(e.time)}</span>` : ''}</div>`).join('')
      : '<div class="empty">일정 없음</div>'}
      </div>
      <div style="font-size:11px;font-weight:700;color:#8D8474;margin:12px 0 6px">🕘 시간표 · 진도</div>
      <div class="tt" style="gap:4px">
        ${ps.length ? ps.map(p => `<div class="period ${subjectClass(p.subject)}" style="min-height:0;padding:5px 9px;cursor:default">
          <div class="no">${p.no}</div>
          <div class="body"><div class="sj">${esc(p.subject || '—')}</div>${p.progress ? `<div class="pr">${esc(p.progress)}</div>` : ''}</div>
          <div class="tm">${p.progress ? '✓' : ''}</div></div>`).join('')
      : '<div class="empty">시간표 없음</div>'}
      </div>
      <div class="statline" style="margin-top:10px">
        <span>👥 재적 <b>${st.total}</b></span>
        <span>출석 <b>${st.present}</b></span>
        <span>결석 <b style="color:#B0463F">${st.absent}</b></span>
        <span>체험 <b style="color:#3F68AE">${st.field}</b></span>
        <span>🖊 손글씨 <b>${strokes}획</b></span>
      </div>
      <button class="btn dark block" style="margin-top:11px" data-openjournal="1">이 날 일지 열기 →</button>
    </div>
  </section>`;
}

function glanceCard(date) {
  const { year, month } = monthOf(date);
  const days = monthDays(year, month);
  const workdays = days.filter(isSchoolDay).length;
  const base = Number(S.settings.baseWorkdays) || 15;
  const diff = workdays - base;
  const diffLabel = diff > 0 ? `+${diff}일` : diff === 0 ? '0일' : `${diff}일`;
  const cls = diff > 0 ? 'plus' : diff < 0 ? 'minus' : '';

  const counsel = (Y().counsel || []).filter(c => String(c.date || '').slice(0, 7) === date.slice(0, 7) && c.type === 'parent');
  const dues = (Y().checklists || []).filter(c => String(c.due || '').slice(0, 7) === date.slice(0, 7));
  const school = (Y().events || []).filter(e => e.kind === 'school' && String(e.date).slice(0, 7) === date.slice(0, 7));
  const vac = vacationsFor(year).filter(v => v.from && v.to && v.from.slice(0, 7) <= date.slice(0, 7) && v.to.slice(0, 7) >= date.slice(0, 7));

  return `<section class="card" id="glanceCard">
    <div class="card-hd"><h2>📊 이번 달 한눈에</h2><span class="sub">${month}/1 – ${month}/${days.length}</span></div>
    <div class="card-bd">
      <div class="glance-head">
        <span class="big ${cls}" id="glanceDiff">기준 ${diffLabel}</span>
        <span class="pill ${diff > 0 ? 'coral' : diff < 0 ? 'blue' : ''}">${diff > 0 ? '일이 많은 달' : diff < 0 ? '여유 있는 달' : '평소와 같음'}</span>
      </div>
      <div class="glance">
        <div class="g"><b>${workdays}</b><span>정상 근무일</span></div>
        <div class="g"><b>${counsel.length}</b><span>학부모 상담</span></div>
        <div class="g"><b>${dues.length}</b><span>주요 마감</span></div>
      </div>
      <div class="glance-sub">정상근무 ${workdays}일 · ${base}일 기준 ${diffLabel}</div>
      <div class="small" style="margin-top:8px;line-height:1.5;color:#A8A294">
        주말·공휴일${vac.length ? '·방학' : ''}을 뺀 수업일수입니다.${school.length ? ` 이 달 학사일정 ${school.length}건.` : ''}
      </div>
    </div>
  </section>`;
}

/* ───────── 이벤트 ───────── */
function wire(root, date, mode) {
  const nav = root.querySelectorAll('[data-nav]');
  nav.forEach(b => b.onclick = () => {
    const dir = Number(b.dataset.nav);
    if (mode === 'week') app.wmDate = addDaysISO(mondayOf(app.wmDate), dir * 7);
    else app.wmDate = addMonthsISO(app.wmDate, dir);
    app.render();
  });
  root.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { app.wmMode = b.dataset.mode; app.render(); });
  const nowBtn = root.querySelector('[data-now]');
  if (nowBtn) nowBtn.onclick = () => { app.wmDate = todayISO(); app.render(); };

  onClick(root, '[data-day]', (e, el) => {
    app.wmDate = el.dataset.day;
    app.render();
  });
  onClick(root, '[data-openjournal]', (e, el) => {
    app.date = app.wmDate || todayISO();
    app.go('today');
  });

  // 주간 칸 → 그 날 일지
  root.querySelectorAll('.week-cell[data-open]').forEach(c => c.onclick = () => {
    app.date = c.dataset.open;
    app.go('today');
  });
}
