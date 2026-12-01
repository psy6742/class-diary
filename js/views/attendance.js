/* ══════════════════════════════════════════════════════════════
   views/attendance.js — ③ 출결 (v1.2: 달력 · 이번 달 현황 · 학년도 누계)
   ══════════════════════════════════════════════════════════════ */
import {
  S, Y, students, studentById, attStatus, attReason, setAttendance, attendanceStats,
  monthAttendance, yearAttendance, schoolDaysSoFar,
  ensureDay, touch, ATT, isSchoolDay, dayOf, holidayOn, isVacation
} from '../store.js';
import { app } from '../runtime.js';
import {
  esc, korDate, monthDays, isoOf, addMonthsISO, todayISO, wdName, parseISO, shortMD
} from '../util.js';
import { toast, onClick, confirmDlg } from '../ui.js';

const STATUS_ORDER = ['present', 'absent', 'late', 'early', 'field'];
const WD_KO = ['월', '화', '수', '목', '금', '토', '일'];

export function renderAttendance(root) {
  const date = app.attDate || todayISO();
  if (!app.attYM) app.attYM = date.slice(0, 7);
  const ym = app.attYM;
  const [year, month] = ym.split('-').map(Number);
  const st = monthAttendance(year, month);

  root.innerHTML = `
    <div class="view">
      <div class="daybar">
        <div class="nav"><button data-nav="-1" title="이전 달">◀</button><button data-nav="1" title="다음 달">▶</button></div>
        <div class="datetitle">${year}년 ${month}월</div>
        <span class="wd">수업일 ${st.school}일</span>
        <div class="push"></div>
        <span class="meta">${st.elapsed}일 지남 · 출석률 ${st.rate}%</span>
        <button class="todaybtn" data-today="1">이번 달</button>
      </div>
      <div class="grid-att">
        <div class="col">
          ${calCard(ym, st)}
          ${monthSumCard(ym, st)}
        </div>
        <div class="col">
          ${dayDetailCard(app.attDate || todayISO())}
          ${cumCard()}
        </div>
      </div>
    </div>`;
  wire(root);
}

/* ───────── ① 월별 출결 달력 ───────── */
function calCells(ym) {
  const [y, m] = ym.split('-').map(Number);
  const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7;   // 월요일 시작
  const count = new Date(y, m, 0).getDate();
  const total = Math.max(35, Math.ceil((lead + count) / 7) * 7);
  const cells = [];
  for (let i = 0; i < total; i++) {
    const dt = new Date(y, m - 1, 1 - lead + i);
    cells.push({ d: isoOf(dt), out: dt.getMonth() !== m - 1 });
  }
  return cells;
}

function calCellHTML(c) {
  const d = c.d;
  const dow = parseISO(d).getDay();
  const cls = ['cday'];
  if (c.out) cls.push('out');
  if (dow === 0) cls.push('sun'); else if (dow === 6) cls.push('sat');
  const today = todayISO();
  if (d === today) cls.push('today');
  if (d === app.attDate) cls.push('sel');
  if (d > today) cls.push('future');
  const hol = holidayOn(d), vac = isVacation(d);
  if (vac) cls.push('vac');
  const cnt = (!c.out && isSchoolDay(d) && d <= today) ? attendanceStats(d) : null;
  const badges = [];
  if (cnt) {
    if (cnt.absent) badges.push(`<span class="cb abs" title="결석 ${cnt.absent}명">결 ${cnt.absent}</span>`);
    if (cnt.field) badges.push(`<span class="cb fld" title="체험학습 ${cnt.field}명">체 ${cnt.field}</span>`);
    if (cnt.late + cnt.early) badges.push(`<span class="cb lat" title="지각 ${cnt.late} · 조퇴 ${cnt.early}명">지·조 ${cnt.late + cnt.early}</span>`);
  }
  return `<div class="${cls.join(' ')}" data-cal-day="${d}" title="${esc(korDate(d))}${hol ? ' · ' + esc(hol.name || '공휴일') : ''}">
    <div class="dn">${Number(d.slice(8, 10))}${d === today ? '<span class="tdy">오늘</span>' : ''}</div>
    ${hol ? `<div class="hol">${esc(hol.name || '공휴일')}</div>` : vac ? '<div class="hol">방학</div>' : ''}
    ${badges.length ? `<div class="cbadges">${badges.join('')}</div>` : ''}
  </div>`;
}

function calCard(ym, st) {
  const [y, m] = ym.split('-').map(Number);
  return `<section class="card cal">
    <div class="card-hd"><h2>📆 ${m}월 출결 달력</h2><span class="sub">날짜를 누르면 오른쪽에 그 날 출결</span></div>
    <div class="card-bd">
      <div class="cal-dow">${WD_KO.map((w, i) => `<span class="${i === 5 ? 'sat' : i === 6 ? 'sun' : ''}">${w}</span>`).join('')}</div>
      <div class="cal-grid">${calCells(ym).map(calCellHTML).join('')}</div>
      <div class="legend">
        <span><i style="background:#F2DAD6"></i>결석</span>
        <span><i style="background:#DCE7F8"></i>체험학습</span>
        <span><i style="background:#FCF3E3"></i>지각·조퇴</span>
        <span><i style="background:#CBE7DD"></i>오늘</span>
        <span style="margin-left:auto;color:#B6B0A2">이 달 수업일 ${st.school}일</span>
      </div>
    </div>
  </section>`;
}

/* ───────── ② 이번 달 출결 현황 ───────── */
function monthSumCard(ym, st) {
  const m = Number(ym.slice(5));
  return `<section class="card monthsum">
    <div class="card-hd"><h2>📊 ${m}월 출결 현황</h2><span class="sub">수업일 ${st.school}일 중 ${st.elapsed}일 지남</span></div>
    <div class="card-bd">
      <div class="mstats">
        <div class="ms"><b>${st.school}</b><span>수업일수</span></div>
        <div class="ms"><b>${st.attended}</b><span>출석</span></div>
        <div class="ms"><b class="coral">${st.absent}</b><span>결석</span></div>
        <div class="ms"><b class="blue">${st.field}</b><span>체험학습</span></div>
        <div class="ms"><b class="amber">${st.late} · ${st.early}</b><span>지각 · 조퇴</span></div>
        <div class="ms"><b>${st.rate}%</b><span>출석률</span></div>
      </div>
      <div class="mrate"><span class="lb">출석률</span><div class="bar"><i style="width:${Math.min(100, st.rate)}%"></i></div><span class="lb">${st.rate}%</span></div>
      <div class="mnote">출석에는 지각·조퇴를 포함하고, 체험학습은 수업일수에서 빼고 계산했습니다.</div>
    </div>
  </section>`;
}

/* ───────── 그 날 출결 체크 ───────── */
function dayDetailCard(date) {
  const st = attendanceStats(date);
  const list = students();
  return `<section class="card daydetail" id="attEditor">
    <div class="card-hd"><h2>👥 ${esc(shortMD(date))} (${wdName(date)}) 출결</h2>
      <span class="pill navy">${st.present} / ${st.total} 출석</span>
      <span class="sub">버튼을 누르면 바로 저장</span></div>
    <div class="card-bd">
      <div class="mini-actions">
        <button class="btn sm soft" data-allpresent="1">모두 출석</button>
        <button class="btn sm soft" data-copy="1">이전 수업일 그대로</button>
        <span class="small" style="margin-left:auto">${holidayOn(date) ? esc(holidayOn(date).name || '공휴일') : isVacation(date) ? '방학' : isSchoolDay(date) ? '수업일' : '휴업일'}</span>
      </div>
      <div class="att-list" id="attList">
        ${list.length ? list.map(s => {
    const status = attStatus(date, s.id);
    return `<div class="arow" data-row="${s.id}">
          <span class="anm"><span class="no">${s.num}</span>${esc(s.name)}</span>
          <div class="aseg" data-seg="${s.id}">
            ${STATUS_ORDER.map(k => `<button data-st="${k}" class="${status === k ? 'on ' + (k === 'absent' ? 'abs' : k === 'field' ? 'fld' : k === 'late' || k === 'early' ? 'lat' : '') : ''}">${ATT[k].ko}</button>`).join('')}
          </div>
          <input class="areason" type="text" data-reason="${s.id}" placeholder="사유" value="${esc(attReason(date, s.id))}" ${status === 'present' ? 'disabled' : ''}>
        </div>`;
  }).join('') : `<div style="padding:14px 6px;text-align:center"><div class="small">명렬표에 학생을 먼저 등록해 주세요</div><button class="btn primary sm" style="margin-top:8px" data-goroster="1">명렬표로 가기</button></div>`}
      </div>
    </div>
  </section>`;
}

/* ───────── ③ 학년도 누계 ───────── */
function cumCard() {
  const list = students();
  const school = schoolDaysSoFar();
  const rows = list.map(s => ({ s, c: yearAttendance(s.id) }));
  return `<section class="card cum">
    <div class="card-hd"><h2>📈 학년도 누계</h2><span class="sub">3.1 – ${esc(shortMD(todayISO()))} · 수업일 ${school}일</span></div>
    <div class="card-bd tight">
      <div class="tablewrap">
        <table class="t">
          <thead><tr><th>학생</th><th style="text-align:center">출석</th><th style="text-align:center">결석</th><th style="text-align:center">지각</th><th style="text-align:center">조퇴</th><th style="text-align:center">체험</th><th style="text-align:center">출석률</th></tr></thead>
          <tbody>
            ${rows.length ? rows.map(r => `<tr>
              <td class="nm">${r.s.num}. ${esc(r.s.name)}</td>
              <td style="text-align:center">${r.c.attended}</td>
              <td style="text-align:center;${r.c.absent ? 'color:#B0463F;font-weight:700' : ''}">${r.c.absent}</td>
              <td style="text-align:center">${r.c.late}</td>
              <td style="text-align:center">${r.c.early}</td>
              <td style="text-align:center;color:#3F68AE">${r.c.field}</td>
              <td style="text-align:center"><span class="pill ${r.c.rate >= 97 ? 'mint' : r.c.rate >= 94 ? 'amber' : 'coral'}">${r.c.rate}%</span></td>
            </tr>`).join('') : '<tr><td colspan="7" class="mut">학생을 먼저 등록해 주세요</td></tr>'}
          </tbody>
        </table>
      </div>
      <div class="cumnote">체험학습은 수업일수에서 빼고 계산했습니다. 학생이 많으면 이 표 안에서만 스크롤됩니다.</div>
    </div>
  </section>`;
}

/* ───────── 동작 ───────── */
function syncSelToMonth() {
  const ym = app.attYM;
  if ((app.attDate || '').slice(0, 7) === ym) return;
  const [y, m] = ym.split('-').map(Number);
  const school = monthDays(y, m).filter(isSchoolDay);
  const past = school.filter(d => d <= todayISO());
  app.attDate = past.length ? past[past.length - 1] : (school[0] || `${ym}-01`);
}

function wire(root) {
  root.querySelectorAll('[data-nav]').forEach(b => b.onclick = () => {
    app.attYM = addMonthsISO(`${app.attYM}-01`, Number(b.dataset.nav)).slice(0, 7);
    syncSelToMonth();
    app.render();
  });
  const t = root.querySelector('[data-today]');
  if (t) t.onclick = () => { app.attYM = todayISO().slice(0, 7); app.attDate = todayISO(); app.render(); };

  onClick(root, '[data-cal-day]', (e, el) => {
    const d = el.dataset.calDay;
    if (d.slice(0, 7) !== app.attYM) app.attYM = d.slice(0, 7);
    app.attDate = d;
    app.render();
  });
  onClick(root, '[data-goroster]', () => app.go('roster'));

  const list = root.querySelector('#attList');
  if (list) {
    list.addEventListener('click', e => {
      const b = e.target.closest('[data-st]');
      if (!b) return;
      const seg = b.closest('[data-seg]');
      const sid = seg.dataset.seg;
      const status = b.dataset.st;
      const reason = list.querySelector(`[data-reason="${sid}"]`);
      setAttendance(app.attDate, sid, status, reason.value.trim());
      seg.querySelectorAll('[data-st]').forEach(x => x.classList.toggle('on', x === b));
      seg.querySelectorAll('[data-st]').forEach(x => x.classList.remove('abs', 'fld', 'lat'));
      if (status === 'absent') b.classList.add('abs');
      if (status === 'field') b.classList.add('fld');
      if (status === 'late' || status === 'early') b.classList.add('lat');
      reason.disabled = status === 'present';
      if (status === 'present') reason.value = '';
      touch({ silent: true });
      // 오른쪽 배지·왼쪽 달력·현황을 다시 그린다
      refreshCounts(root);
    });
    list.addEventListener('input', e => {
      const inp = e.target.closest('[data-reason]');
      if (!inp) return;
      setAttendance(app.attDate, inp.dataset.reason, attStatus(app.attDate, inp.dataset.reason), inp.value);
      touch({ silent: true });
    });
  }

  onClick(root, '[data-allpresent]', () => {
    students().forEach(s => setAttendance(app.attDate, s.id, 'present', ''));
    touch();
    app.render();
    toast('모두 출석으로 표시했습니다');
  });

  onClick(root, '[data-copy]', async () => {
    const date = app.attDate;
    let prev = addDays(date, -1), guard = 0;
    while (!isSchoolDay(prev) && guard++ < 25) prev = addDays(prev, -1);
    const src = dayOf(prev);
    if (!src || !src.attendance || !Object.keys(src.attendance).length) {
      toast(`${shortMD(prev)}에 기록한 출결이 없습니다`, 'err'); return;
    }
    if (!(await confirmDlg(`${shortMD(prev)} 출결을 그대로 가져올까요?`, { ok: '가져오기' }))) return;
    const d = ensureDay(date);
    d.attendance = JSON.parse(JSON.stringify(src.attendance));
    touch();
    app.render();
    toast('이전 수업일 출결을 가져왔습니다', 'ok');
  });
}

function addDays(iso, n) {
  const d = parseISO(iso); d.setDate(d.getDate() + n); return isoOf(d);
}

/* 달력·현황·누계만 다시 그린다 (화면 깜빡임 없이) */
function refreshCounts(root) {
  const ym = app.attYM;
  const [y, m] = ym.split('-').map(Number);
  const st = monthAttendance(y, m);
  const grid = root.querySelector('.cal-grid');
  if (grid) grid.innerHTML = calCells(ym).map(calCellHTML).join('');
  const ms = root.querySelector('.mstats');
  if (ms) {
    ms.innerHTML = `<div class="ms"><b>${st.school}</b><span>수업일수</span></div>
      <div class="ms"><b>${st.attended}</b><span>출석</span></div>
      <div class="ms"><b class="coral">${st.absent}</b><span>결석</span></div>
      <div class="ms"><b class="blue">${st.field}</b><span>체험학습</span></div>
      <div class="ms"><b class="amber">${st.late} · ${st.early}</b><span>지각 · 조퇴</span></div>
      <div class="ms"><b>${st.rate}%</b><span>출석률</span></div>`;
  }
  const rateBar = root.querySelector('.mrate .bar i');
  if (rateBar) rateBar.style.width = Math.min(100, st.rate) + '%';
  const rateLb = root.querySelectorAll('.mrate .lb');
  if (rateLb.length > 1) rateLb[rateLb.length - 1].textContent = st.rate + '%';
  const dbar = root.querySelector('.daybar .meta');
  if (dbar) dbar.textContent = `${st.elapsed}일 지남 · 출석률 ${st.rate}%`;
  const head = root.querySelector('.monthsum .card-hd .sub');
  if (head) head.textContent = `수업일 ${st.school}일 중 ${st.elapsed}일 지남`;
  const dcard = root.querySelector('.daydetail .pill.navy');
  if (dcard) { const ds = attendanceStats(app.attDate); dcard.textContent = `${ds.present} / ${ds.total} 출석`; }
  const cum = root.querySelector('.cum .tablewrap');
  if (cum) cum.innerHTML = cumTableInner();
}

function cumTableInner() {
  const list = students();
  return `<table class="t">
    <thead><tr><th>학생</th><th style="text-align:center">출석</th><th style="text-align:center">결석</th><th style="text-align:center">지각</th><th style="text-align:center">조퇴</th><th style="text-align:center">체험</th><th style="text-align:center">출석률</th></tr></thead>
    <tbody>
      ${list.map(s => {
    const c = yearAttendance(s.id);
    return `<tr><td class="nm">${s.num}. ${esc(s.name)}</td>
      <td style="text-align:center">${c.attended}</td>
      <td style="text-align:center;${c.absent ? 'color:#B0463F;font-weight:700' : ''}">${c.absent}</td>
      <td style="text-align:center">${c.late}</td>
      <td style="text-align:center">${c.early}</td>
      <td style="text-align:center;color:#3F68AE">${c.field}</td>
      <td style="text-align:center"><span class="pill ${c.rate >= 97 ? 'mint' : c.rate >= 94 ? 'amber' : 'coral'}">${c.rate}%</span></td></tr>`;
  }).join('')}
    </tbody>
  </table>`;
}
