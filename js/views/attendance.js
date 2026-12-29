/* ══════════════════════════════════════════════════════════════
   views/attendance.js — ③ 출결
   · 달력 2/3 폭, 칸 안에 '김민준 결석'처럼 이름 + 사유를 그대로
   · 오른쪽 그 날 출결: 결석·체험학습 줄에 [서류 미제출] → [서류 제출]
   · 학년도 누계 표는 없애고 이번 달 현황만
   ══════════════════════════════════════════════════════════════ */
import {
  S, Y, students, attStatus, attReason, setAttendance, attendanceStats,
  monthAttendance, ensureDay, touch, ATT, isSchoolDay, dayOf, holidayOn, isVacation,
  docSubmitted, toggleDoc
} from '../store.js';
import { app } from '../runtime.js';
import { esc, korDate, monthDays, isoOf, addMonthsISO, todayISO, wdName, parseISO, shortMD } from '../util.js';
import { toast, onClick, confirmDlg } from '../ui.js';
import { openFieldKindChooser, openNoticePopup } from '../notice-ui.js';

const STATUS_ORDER = ['present', 'absent', 'late', 'early', 'field'];
const WD_KO = ['월', '화', '수', '목', '금'];   // 토·일은 달력에서 뺀다

export function renderAttendance(root) {
  const date = app.attDate || todayISO();
  if (!app.attYM) app.attYM = date.slice(0, 7);
  const ym = app.attYM;
  const [year, month] = ym.split('-').map(Number);
  const st = monthAttendance(year, month);

  const missing = missingList(ym);
  root.innerHTML = `
    <div class="view v13att">
      <div class="daybar">
        <div class="nav"><button data-nav="-1" title="이전 달">◀</button><button data-nav="1" title="다음 달">▶</button></div>
        <div class="datetitle">${year}년 ${month}월</div>
        <span class="wd">수업일 ${st.school}일</span>
        <div class="push"></div>
        <span class="meta">${st.elapsed}일 지남 · 출석률 ${st.rate}%</span>
        <button class="btn sm ${app.attMissingOnly ? 'primary' : 'soft'} missbtn" data-missbtn="1" title="이 달 결석·체험학습 중 서류가 안 낸 학생만 모아 봅니다">📄 서류 미제출자만 보기 <b id="missBtnN">${missing.length}</b></button>
        <button class="todaybtn" data-today="1">이번 달</button>
      </div>
      <div class="grid-att13">
        <div class="col">
          ${calCard(ym, st)}
          ${monthSumCard(ym, st)}
        </div>
        <div class="col" id="attRight">
          ${app.attMissingOnly ? missingCard(ym, missing) : dayDetailCard(app.attDate || todayISO())}
        </div>
      </div>
    </div>`;
  wire(root);
}

/* ───────── ① 월별 출결 달력 ───────── */
/* 월~금 5열 — 토·일은 칸을 만들지 않는다(1일이 평일이 아니면 그 주는 비움) */
function calCells(ym) {
  const [y, m] = ym.split('-').map(Number);
  const count = new Date(y, m, 0).getDate();
  let lead = 0;
  for (let d = 1; d <= count; d++) {
    const dow = new Date(y, m - 1, d).getDay();
    if (dow >= 1 && dow <= 5) { lead = dow - 1; break; }
  }
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push({ pad: true });
  for (let d = 1; d <= count; d++) {
    const dt = new Date(y, m - 1, d);
    const dow = dt.getDay();
    if (dow < 1 || dow > 5) continue;
    cells.push({ d: isoOf(dt) });
  }
  while (cells.length % 5) cells.push({ pad: true });
  return cells;
}

function awayOf(d) {
  return students()
    .map(s => ({ s, status: attStatus(d, s.id) }))
    .filter(x => x.status !== 'present');
}

function calCellHTML(c) {
  if (c.pad) return '<div class="cday pad" aria-hidden="true"></div>';
  const d = c.d;
  const cls = ['cday'];
  const today = todayISO();
  if (d === today) cls.push('today');
  if (d === app.attDate) cls.push('sel');
  if (d > today) cls.push('future');
  const hol = holidayOn(d), vac = isVacation(d);
  if (vac) cls.push('vac');
  const show = (isSchoolDay(d) && d <= today);
  const away = show ? awayOf(d) : [];
  const lines = away.slice(0, 4).map(x => {
    const cls2 = x.status === 'absent' ? 'abs' : x.status === 'field' ? 'fld' : 'lat';
    return `<span class="awayline ${cls2}" title="${esc(x.s.name)} ${esc(ATT[x.status].ko)}${attReason(d, x.s.id) ? ' · ' + esc(attReason(d, x.s.id)) : ''}">
      <b>${esc(x.s.name)}</b> ${esc(ATT[x.status].ko)}</span>`;
  }).join('');
  const more = away.length > 4 ? `<span class="awaymore">+${away.length - 4}명</span>` : '';
  return `<div class="${cls.join(' ')}" data-cal-day="${d}" title="${esc(korDate(d))}${hol ? ' · ' + esc(hol.name || '공휴일') : ''}">
    <div class="dn">${Number(d.slice(8, 10))}${d === today ? '<span class="tdy">오늘</span>' : ''}</div>
    ${hol ? `<div class="hol">${esc(hol.name || '공휴일')}</div>` : vac ? '<div class="hol">방학</div>' : ''}
    <div class="aways">${lines}${more}</div>
  </div>`;
}

function calCard(ym, st) {
  const [y, m] = ym.split('-').map(Number);
  return `<section class="card cal">
    <div class="card-hd"><h2>📆 ${m}월 출결 달력</h2><span class="sub">날짜를 누르면 오른쪽에 그 날 출결</span></div>
    <div class="card-bd">
      <div class="cal-dow">${WD_KO.slice(0, 5).map(w => `<span>${w}</span>`).join('')}</div>
      <div class="cal-grid">${calCells(ym).map(calCellHTML).join('')}</div>
      <div class="legend">
        <span><i style="background:var(--t-coral-tx3)"></i>결석</span>
        <span><i style="background:var(--t-blue-tx3)"></i>체험학습</span>
        <span><i style="background:var(--t-amber-tx3)"></i>지각·조퇴</span>
        <span><i style="background:var(--t-mint-tx3)"></i>오늘</span>
        <span style="margin-left:auto;color:var(--t-tx5)">이 달 수업일 ${st.school}일</span>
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

/* ───────── 그 날 출결 체크 (+ 서류 제출) ───────── */
function dayDetailCard(date) {
  const st = attendanceStats(date);
  const list = students();
  const awayCount = list.filter(s => ['absent', 'field'].includes(attStatus(date, s.id)));
  const submittedN = awayCount.filter(s => docSubmitted(date, s.id)).length;
  return `<section class="card daydetail" id="attEditor">
    <div class="card-hd"><h2>👥 ${esc(shortMD(date))} (${wdName(date)}) 출결</h2>
      <span class="pill navy">${st.present} / ${st.total} 출석</span>
      <span class="sub">버튼을 누르면 바로 저장</span></div>
    <div class="card-bd">
      <div class="mini-actions">
        <button class="btn sm soft" data-allpresent="1">모두 출석</button>
        <button class="btn sm soft" data-copy="1">이전 수업일 그대로</button>
        <span class="tag" style="margin-left:auto">${holidayOn(date) ? esc(holidayOn(date).name || '공휴일') : isVacation(date) ? '방학' : isSchoolDay(date) ? '수업일' : '휴업일'}</span>
      </div>
      <div class="att-list" id="attList">
        ${list.length ? list.map(s => {
    const status = attStatus(date, s.id);
    const needsDoc = status === 'absent' || status === 'field';
    const submitted = docSubmitted(date, s.id);
    return `<div class="arow ${needsDoc ? 'doc' : ''}" data-row="${s.id}">
          <span class="anm"><span class="no">${s.num}</span>${esc(s.name)}</span>
          <div class="aseg" data-seg="${s.id}">
            ${STATUS_ORDER.map(k => `<button data-st="${k}" class="${status === k ? 'on ' + (k === 'absent' ? 'abs' : k === 'field' ? 'fld' : k === 'late' || k === 'early' ? 'lat' : '') : ''}">${ATT[k].ko}</button>`).join('')}
          </div>
          <input class="areason" type="text" data-reason="${s.id}" placeholder="사유" value="${esc(attReason(date, s.id))}" ${status === 'present' ? 'disabled' : ''}>
          <span class="docslot">${needsDoc ? `<button class="docbtn ${submitted ? 'on' : ''}" data-doc="${s.id}" title="결석계·체험학습 신청서 제출 여부">${submitted ? '서류 제출' : '서류 미제출'}</button>` : ''}</span>
        </div>`;
  }).join('') : `<div style="padding:14px 6px;text-align:center"><div class="small">학생정보에 학생을 먼저 등록해 주세요</div><button class="btn primary sm" style="margin-top:8px" data-goroster="1">학생정보로 가기</button></div>`}
      </div>
      <div class="docsum" id="docSum">${awayCount.length ? `결석·체험학습 <b>${awayCount.length}명</b> · 서류 제출 <b>${submittedN}명</b> · 미제출 <b class="coral">${awayCount.length - submittedN}명</b>` : '결석·체험학습이 없으면 서류 단추가 나오지 않습니다'}</div>
    </div>
  </section>`;
}

/* ───────── v1.4.2 📄 서류 미제출자 모아보기 ───────── */
/** 그 달 수업일 중 결석·체험학습인데 서류가 아직 안 낸 학생 — 최근 날짜부터 */
function missingList(ym) {
  const [y, m] = ym.split('-').map(Number);
  const today = todayISO();
  const out = [];
  monthDays(y, m).filter(d => isSchoolDay(d) && d <= today).forEach(d => {
    students().forEach(s => {
      const status = attStatus(d, s.id);
      if (status !== 'absent' && status !== 'field') return;
      if (docSubmitted(d, s.id)) return;
      out.push({ d, s, status, reason: attReason(d, s.id) });
    });
  });
  out.sort((a, b) => b.d.localeCompare(a.d) || (a.s.num || 0) - (b.s.num || 0));
  return out;
}

function missingCard(ym, rows) {
  const [y, m] = ym.split('-').map(Number);
  const groups = [];
  rows.forEach(r => {
    const g = groups.find(x => x.d === r.d);
    if (g) g.rows.push(r); else groups.push({ d: r.d, rows: [r] });
  });
  return `<section class="card daydetail misscard" id="missCard">
    <div class="card-hd"><h2>📄 서류 미제출자</h2>
      <span class="pill ${rows.length ? 'coral' : 'mint'}">${rows.length}명</span>
      <span class="sub">${m}월 결석·체험학습 중 서류 미제출</span></div>
    <div class="card-bd">
      <div class="missbar">
        <span>제출을 누르면 그 날 출결에 <b>서류 제출</b>로 남습니다</span>
        <div class="push"></div>
        <button class="btn sm soft" data-missbtn="1">← 그 날 출결로 돌아가기</button>
      </div>
      <div class="misslist">
        ${rows.length ? groups.map(g => `
          <div class="missgroup">
            <div class="msgh"><b>${esc(shortMD(g.d))} (${wdName(g.d)})</b><span>${g.rows.length}명</span></div>
            ${g.rows.map(r => `<div class="missrow" data-mrow="${r.d}:${r.s.id}">
              <span class="mno">${r.s.num}</span>
              <span class="mnm">${esc(r.s.name)}</span>
              <span class="mst ${r.status === 'field' ? 'fld' : 'abs'}">${esc(ATT[r.status].ko)}</span>
              <span class="mr">${esc(r.reason || '사유 없음')}</span>
              <button class="docbtn" data-missdoc="${r.s.id}" data-missday="${r.d}">서류 미제출</button>
            </div>`).join('')}
          </div>`).join('')
        : `<div class="missempty"><div style="font-size:26px">🎉</div><div>서류를 안 낸 학생이 없습니다</div><div class="small">결석계·체험학습 신청서가 모두 모였습니다</div></div>`}
      </div>
      <div class="docsum">${m}월 수업일 기준 · 서류가 필요한 결석·체험학습 ${rows.length}건 남음</div>
    </div>
  </section>`;
}

function repaintMissing(root) {
  const ym = app.attYM;
  const rows = missingList(ym);
  const right = root.querySelector('#attRight');
  if (right && app.attMissingOnly) right.innerHTML = missingCard(ym, rows);
  const n = root.querySelector('#missBtnN');
  if (n) n.textContent = rows.length;
}

function wireMissing(scope) {
  onClick(scope, '[data-missdoc]', (e, b) => {
    const d = b.dataset.missday, sid = b.dataset.missdoc;
    toggleDoc(d, sid);
    touch({ silent: true });
    toast(`${shortMD(d)} ${students().find(s => s.id === sid)?.name || ''} — 서류 제출로 표시했습니다`, 'ok');
    repaintMissing(document.getElementById('view') || document);
  });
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
  onClick(root, '[data-goroster]', () => app.go('students'));
  onClick(root, '[data-missbtn]', () => { app.attMissingOnly = !app.attMissingOnly; app.render(); });
  wireMissing(root);

  const list = root.querySelector('#attList');
  if (list) {
    list.addEventListener('click', e => {
      const b = e.target.closest('[data-st]');
      if (!b) return;
      const seg = b.closest('[data-seg]');
      const sid = seg.dataset.seg;
      const status = b.dataset.st;
      const reason = list.querySelector(`[data-reason="${sid}"]`);
      if (status === 'field') {
        /* v1.7.0 — 체험학습·경조사(결혼/사망·상)를 고르면 학부모 안내 문구 팝업이 바로 뜬다 */
        const stuName = (students().find(s => s.id === sid) || {}).name || '';
        openFieldKindChooser({
          name: stuName,
          onPick: kind => {
            const defReason = kind === '체험학습' ? '체험학습' : kind === '경조사-결혼' ? '경조사(결혼)' : '경조사(상)';
            const rsn = reason.value.trim() || defReason;
            setAttendance(app.attDate, sid, 'field', rsn, { kind });
            seg.querySelectorAll('[data-st]').forEach(x => x.classList.toggle('on', x === b));
            seg.querySelectorAll('[data-st]').forEach(x => x.classList.remove('abs', 'fld', 'lat'));
            b.classList.add('fld');
            reason.disabled = false;
            reason.value = rsn;
            touch({ silent: true });
            refreshCounts(root);
            repaintRow(root, sid);
            refreshCalendar(root);
            paintDocSum(root);
            openNoticePopup({ name: stuName, kind, date: app.attDate });
          }
        });
        return;
      }
      setAttendance(app.attDate, sid, status, reason.value.trim());
      seg.querySelectorAll('[data-st]').forEach(x => x.classList.toggle('on', x === b));
      seg.querySelectorAll('[data-st]').forEach(x => x.classList.remove('abs', 'fld', 'lat'));
      if (status === 'absent') b.classList.add('abs');
      if (status === 'field') b.classList.add('fld');
      if (status === 'late' || status === 'early') b.classList.add('lat');
      reason.disabled = status === 'present';
      if (status === 'present') reason.value = '';
      touch({ silent: true });
      refreshCounts(root);
      // 서류 버튼은 결석·체험학습일 때만 — 그 줄만 다시 그린다
      repaintRow(root, sid);
      refreshCalendar(root);
      paintDocSum(root);
    });
    list.addEventListener('input', e => {
      const inp = e.target.closest('[data-reason]');
      if (!inp) return;
      setAttendance(app.attDate, inp.dataset.reason, attStatus(app.attDate, inp.dataset.reason), inp.value);
      touch({ silent: true });
    });
  }
  onClick(root, '[data-doc]', (e, b) => {
    const on = toggleDoc(app.attDate, b.dataset.doc);
    b.classList.toggle('on', on);
    b.textContent = on ? '서류 제출' : '서류 미제출';
    touch({ silent: true });
    paintDocSum(root);
    toast(on ? '서류 제출로 표시했습니다' : '서류 미제출로 되돌렸습니다');
  });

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

/** 그 날 출결 줄 하나만 다시 그린다 */
function repaintRow(root, sid) {
  const row = root.querySelector(`.arow[data-row="${sid}"]`);
  if (!row) return;
  const s = students().find(x => x.id === sid);
  if (!s) return;
  const date = app.attDate;
  const status = attStatus(date, sid);
  const needsDoc = status === 'absent' || status === 'field';
  const submitted = docSubmitted(date, sid);
  row.classList.toggle('doc', needsDoc);
  const slot = row.querySelector('.docslot');
  if (!slot) return;
  slot.innerHTML = '';
  if (needsDoc) {
    const b = document.createElement('button');
    b.className = 'docbtn' + (submitted ? ' on' : '');
    b.dataset.doc = sid;
    b.title = '결석계·체험학습 신청서 제출 여부';
    b.textContent = submitted ? '서류 제출' : '서류 미제출';
    slot.appendChild(b);
  }
}

function refreshCalendar(root) {
  const grid = root.querySelector('.cal-grid');
  if (grid) grid.innerHTML = calCells(app.attYM).map(calCellHTML).join('');
}

function paintDocSum(root) {
  const box = root.querySelector('#docSum');
  if (!box) return;
  const date = app.attDate;
  const away = students().filter(s => ['absent', 'field'].includes(attStatus(date, s.id)));
  const submitted = away.filter(s => docSubmitted(date, s.id)).length;
  box.innerHTML = away.length
    ? `결석·체험학습 <b>${away.length}명</b> · 서류 제출 <b>${submitted}명</b> · 미제출 <b class="coral">${away.length - submitted}명</b>`
    : '결석·체험학습이 없으면 서류 단추가 나오지 않습니다';
}

/* 달력·현황만 다시 그린다 (화면 깜빡임 없이) */
function refreshCounts(root) {
  const ym = app.attYM;
  const [y, m] = ym.split('-').map(Number);
  const st = monthAttendance(y, m);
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
}
