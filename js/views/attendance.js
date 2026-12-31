/* ══════════════════════════════════════════════════════════════
   views/attendance.js — ③ 출결
   · 달력 2/3 폭, 칸 안에 '김민준 결석'처럼 이름 + 사유를 그대로
   · 오른쪽 그 날 출결: 결석·출석인정 줄에 [서류 미제출] → [서류 제출]
   · 학년도 누계 표는 없애고 이번 달 현황만
   ══════════════════════════════════════════════════════════════ */
import {
  S, Y, students, attStatus, attReason, setAttendance, attendanceStats,
  monthAttendance, touch, ATT, isSchoolDay, holidayOn, isVacation,
  docSubmitted, toggleDoc, attendanceOf, attKind, attDetail, setAttDetail, docDeadline
} from '../store.js';
import { app } from '../runtime.js';
import { esc, korDate, monthDays, isoOf, addMonthsISO, todayISO, wdName, shortMD } from '../util.js';
import { toast, onClick } from '../ui.js';
import { openFieldKindChooser, openNoticePopup, openSendNoticePopup, defaultReasonOf } from '../notice-ui.js';
import { fieldDetailLine } from '../notice.js';

const STATUS_ORDER = ['present', 'absent', 'late', 'early', 'field'];
const STATUS_CLS = { present: 'present', absent: 'abs', late: 'lat', early: 'lat', field: 'fld' };   // v1.7.2 도장·알약 색
const STAMP_HELP = {
  present: '누르면 출석',
  absent: '다시 누르면 출석',
  late: '다시 누르면 출석',
  early: '다시 누르면 출석',
  field: '누르면 사유·안내 문구',
};
const WD_KO = ['월', '화', '수', '목', '금'];   // 토·일은 달력에서 뺀다

/** v1.7.2 — 지금 고른 출결 도장 (기본 결석) */
function activeStamp() {
  return STATUS_ORDER.includes(app.attStamp) ? app.attStamp : 'absent';
}

export function renderAttendance(root) {
  const date = app.attDate || todayISO();
  if (!STATUS_ORDER.includes(app.attStamp)) app.attStamp = 'absent';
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
        <!-- v1.7.5 — '이번 달' 버튼을 다른 탭처럼 *년 *월 바로 옆으로 (우측 끝에서 이동) -->
        <button class="todaybtn" data-today="1">이번 달</button>
        <span class="wd">수업일 ${st.school}일</span>
        <div class="push"></div>
        <span class="meta">${st.elapsed}일 지남 · 출석률 ${st.rate}%</span>
        <button class="btn sm ${app.attMissingOnly ? 'primary' : 'soft'} missbtn" data-missbtn="1" title="이 달 결석·출석인정 중 서류가 안 낸 학생만 모아 봅니다">📄 서류 미제출자만 보기 <b id="missBtnN">${missing.length}</b></button>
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
        <span><i style="background:var(--t-blue-tx3)"></i>출석인정</span>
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
        <div class="ms"><b class="blue">${st.field}</b><span>출석인정</span></div>
        <div class="ms"><b class="amber">${st.late} · ${st.early}</b><span>지각 · 조퇴</span></div>
        <div class="ms"><b>${st.rate}%</b><span>출석률</span></div>
      </div>
      <div class="mrate"><span class="lb">출석률</span><div class="bar"><i style="width:${Math.min(100, st.rate)}%"></i></div><span class="lb">${st.rate}%</span></div>
      <div class="mnote">출석에는 지각·조퇴를 포함하고, 출석인정은 수업일수에서 빼고 계산했습니다.</div>
    </div>
  </section>`;
}

/* ───────── 그 날 출결 체크 — v1.7.2 도장 방식 (+ 서류 제출)
   v1.7.7 — 오른쪽 위 '모두 출석 · 이전 수업일 그대로 · 수업일/방학' 삭제 → 도장 바부터 시작
   · 출석인정이면 종류 알약(🏞 체험학습 …) + 입력한 상세값([체험학습] 제주도)을 사유 칸에 표시 */
function fieldChipLabel(kind) {
  if (kind === '체험학습') return '🏞 체험학습';
  if (kind === '경조사-결혼') return '💍 경조사(결혼)';
  if (kind === '경조사-상') return '🕯️ 경조사(상)';
  if (kind === '법정감염병') return '🦠 법정감염병';
  return '📌 출석인정';
}
function inferFieldKind(rec) {
  if (!rec) return '';
  if (rec.kind) return rec.kind;
  const r = String(rec.reason || '');
  if (/체험학습/.test(r)) return '체험학습';
  if (/경조사/.test(r)) return /결혼/.test(r) ? '경조사-결혼' : '경조사-상';
  if (/감염병/.test(r)) return '법정감염병';
  return '';
}

function rowInnerHTML(s, date) {
  const status = attStatus(date, s.id);
  const needsDoc = status === 'absent' || status === 'field';
  const submitted = docSubmitted(date, s.id);
  const field = status === 'field';
  const rec = attendanceOf(date)[s.id] || {};
  const kind = field ? inferFieldKind(rec) : '';
  /* v1.7.8 — 종류 알약 옆에는 세부 내용만 (중복 대괄호 [체험학습] 접두사 없음) */
  const detail = field ? fieldDetailLine(kind, rec) : '';
  const mid = field
    ? `<button type="button" class="fchip" data-fnotice="${s.id}" title="눌러서 안내 문구 다시 보기" aria-label="${esc(s.name)} ${esc(fieldChipLabel(kind))} — 안내 문구 보기">${esc(fieldChipLabel(kind))}</button>
       <span class="fdetail ${detail ? '' : 'plain'}" data-fnotice="${s.id}" title="안내 문구 팝업에서 입력한 내용 · 눌러서 다시 보기">${esc(detail || '사유 없음')}</span>`
    : `<input class="areason" type="text" data-reason="${s.id}" placeholder="사유" value="${esc(attReason(date, s.id))}" ${status === 'present' ? 'disabled' : ''}>`;
  return `<span class="anm"><span class="no">${s.num}</span>${esc(s.name)}</span>
    ${pillHTML(s.id, status)}
    ${mid}
    <span class="docslot">${needsDoc ? `<button class="docbtn ${submitted ? 'on' : ''}" data-doc="${s.id}" title="결석계·체험학습 신청서 등 제출 여부">${submitted ? '서류 제출' : '서류 미제출'}</button>` : ''}</span>`;
}
function rowClassOf(status) {
  return `arow ${status === 'absent' || status === 'field' ? 'doc' : ''} ${status !== 'present' ? 'hasst' : ''} ${status === 'field' ? 'isfield' : ''}`.replace(/\s+/g, ' ').trim();
}
function rowHTML(s, date) {
  return `<div class="${rowClassOf(attStatus(date, s.id))}" data-row="${s.id}" data-apply="${s.id}">${rowInnerHTML(s, date)}</div>`;
}

function dayDetailCard(date) {
  const st = attendanceStats(date);
  const list = students();
  const stamp = activeStamp();
  const awayCount = list.filter(s => ['absent', 'field'].includes(attStatus(date, s.id)));
  const submittedN = awayCount.filter(s => docSubmitted(date, s.id)).length;
  return `<section class="card daydetail" id="attEditor">
    <div class="card-hd"><h2>👥 ${esc(shortMD(date))} (${wdName(date)}) 출결</h2>
      <span class="pill navy">${st.present} / ${st.total} 출석</span>
      <span class="sub">도장을 고르고 학생을 누르면 바로 저장</span></div>
    <div class="card-bd">
      <div class="stampbar" id="attStampBar" role="toolbar" aria-label="출결 도장 — 고른 도장을 학생에게 찍어요">
        <span class="sb-lb">도장</span>
        ${STATUS_ORDER.map(k => `<button type="button" class="stampbtn ${STATUS_CLS[k]} ${stamp === k ? 'on' : ''}" data-stamp-set="${k}" aria-pressed="${stamp === k ? 'true' : 'false'}">${ATT[k].ko}</button>`).join('')}
        <span class="sb-help" id="stampHelp">${STAMP_HELP[stamp]}</span>
      </div>
      <div class="att-list" id="attList">
        ${list.length ? list.map(s => rowHTML(s, date)).join('') : `<div style="padding:14px 6px;text-align:center"><div class="small">학생정보에 학생을 먼저 등록해 주세요</div><button class="btn primary sm" style="margin-top:8px" data-goroster="1">학생정보로 가기</button></div>`}
      </div>
      <div class="docsum" id="docSum">${awayCount.length ? `결석·출석인정 <b>${awayCount.length}명</b> · 서류 제출 <b>${submittedN}명</b> · 미제출 <b class="coral">${awayCount.length - submittedN}명</b>` : '결석·출석인정이 없으면 서류 단추가 나오지 않습니다'}</div>
    </div>
  </section>`;
}

/** 학생 한 명의 지금 상태 알약 (한 개만 표시 — 출석은 조용하게, 나머지는 뚜렷한 색) */
function pillHTML(sid, status) {
  const st = status || 'present';
  return `<button type="button" class="stpill ${STATUS_CLS[st] || ''}" data-stamp="${sid}" aria-label="${esc(ATT[st].ko)} — 눌러서 ${esc(ATT[activeStamp()].ko)} 도장 찍기" title="눌러서 ${esc(ATT[activeStamp()].ko)} 도장 찍기">${esc(ATT[st].ko)}</button>`;
}

/* ───────── v1.4.2 📄 서류 미제출자 모아보기 ───────── */
/** 그 달 수업일 중 결석·출석인정인데 서류가 아직 안 낸 학생 — 최근 날짜부터 */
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
      <span class="sub">${m}월 결석·출석인정 중 서류 미제출</span></div>
    <div class="card-bd">
      <div class="missbar">
        <!-- v1.8.5 — 상단 안내 문구 삭제 (버튼 설명은 title · toast 로 충분) -->
        <div class="push"></div>
        <!-- v1.7.7 — 건마다 버튼 대신 화면 상단에 안내 문구 복사 버튼 1개 -->
        <button class="btn sm primary sendbtn" data-copynote="1">📋 안내 문구 복사</button>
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
        : `<div class="missempty"><div style="font-size:26px">🎉</div><div>서류를 안 낸 학생이 없습니다</div><div class="small">결석계·체험학습 신청서 등 서류가 모두 모였습니다</div></div>`}
      </div>
      <div class="docsum">${m}월 수업일 기준 · 서류가 필요한 결석·출석인정 ${rows.length}건 남음</div>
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

/** 서류 미제출 건의 이름 — 안내 문구 복사 항목 이름에 쓴다 (v1.7.7) */
function docItemLabel(r) {
  const kind = r.status === 'field' ? (attKind(r.d, r.s.id) || (/체험학습/.test(r.reason || '') ? '체험학습' : '')) : '';
  let what = '결석계';
  if (r.status === 'field') {
    if (kind === '체험학습') what = '체험학습 결과보고서';
    else if (kind === '경조사-결혼') what = '경조사(결혼) 서류';
    else if (kind === '경조사-상') what = '경조사(사망·상) 서류';
    else if (kind === '법정감염병') what = '법정감염병 증빙서류';
    else what = '출석인정 서류';
  }
  return `${shortMD(r.d)} ${what}`;
}

/** v1.7.7 — 서류 미제출자만 보기 → 📋 안내 문구 복사 팝업에 넣을 entries (학생별 미제출 건) */
function sendEntries(ym) {
  const rows = missingList(ym);
  const out = [];
  rows.forEach(r => {
    let e = out.find(x => x.studentId === r.s.id);
    if (!e) { e = { studentId: r.s.id, name: r.s.name, items: [] }; out.push(e); }
    e.items.push({ id: `${r.d}:${r.s.id}`, label: docItemLabel(r), due: docDeadline(r.d, r.s.id) });
  });
  return out;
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
  onClick(root, '[data-copynote]', () => {
    const entries = sendEntries(app.attYM);
    if (!entries.length) { toast('서류를 안 낸 학생이 없습니다', 'err'); return; }
    openSendNoticePopup({ entries, hint: '복귀일 + 7일 · 주말·공휴일은 다음 등교일 · 방학이면 방학식 전날 — 직접 고치거나 지울 수 있어요' });
  });
  wireMissing(root);

  /* v1.7.2 — 도장 고르기 (상단 도장 막대) */
  onClick(root, '[data-stamp-set]', (e, b) => {
    const k = b.dataset.stampSet;
    if (!STATUS_ORDER.includes(k)) return;
    app.attStamp = k;
    root.querySelectorAll('[data-stamp-set]').forEach(x => {
      const on = x === b;
      x.classList.toggle('on', on);
      x.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    const help = root.querySelector('#stampHelp');
    if (help) help.textContent = STAMP_HELP[k];
    root.querySelectorAll('#attList .stpill').forEach(p => {
      p.title = `눌러서 ${ATT[k].ko} 도장 찍기`;
      p.setAttribute('aria-label', `${p.textContent} — 눌러서 ${ATT[k].ko} 도장 찍기`);
    });
  });

  const list = root.querySelector('#attList');
  if (list) {
    /* v1.7.2 — 학생 칸을 누르면 지금 고른 도장이 1탭에 찍힌다 (사유 입력칸·서류 단추·안내 문구 알약은 그대로 자기 일) */
    list.addEventListener('click', e => {
      if (e.target.closest('input, [data-doc]')) return;
      const fn = e.target.closest('[data-fnotice]');
      if (fn) { openFieldNotice(fn.dataset.fnotice); return; }
      const row = e.target.closest('[data-apply]');
      if (!row) return;
      applyStamp(root, row.dataset.apply);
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
}

/** v1.7.7 — 출석인정 종류 알약 · 상세값을 누르면 안내 문구 팝업을 다시 연다 (폰과 같은 동작) */
function openFieldNotice(sid, kindOverride) {
  const date = app.attDate;
  const s = students().find(x => x.id === sid);
  if (!s) return;
  const rec = attendanceOf(date)[sid] || {};
  if (rec.status !== 'field') return;
  const kind = kindOverride || inferFieldKind(rec);
  const openPopup = k => {
    const root = document.getElementById('view');
    const curRec = attendanceOf(date)[sid] || {};
    const keepDetail = (inferFieldKind(curRec) === k) ? (attDetail(date, sid) || '') : '';
    openNoticePopup({
      name: s.name, kind: k, date, studentId: sid, detail: keepDetail,
      onDetail: val => {
        setAttDetail(date, sid, val);
        touch({ silent: true });
        if (root) repaintRow(root, sid);
      },
    });
  };
  if (!kind) {
    openFieldKindChooser({
      name: s.name,
      onPick: k => {
        setAttendance(date, sid, 'field', attReason(date, sid) || defaultReasonOf(k), { kind: k, detail: '' });
        touch({ silent: true });
        const root = document.getElementById('view');
        if (root) afterAttendanceChange(root, sid);
        openPopup(k);
      }
    });
    return;
  }
  openPopup(kind);
}

/** v1.7.2 — 지금 고른 도장을 학생에게 찍는다. 같은 도장(출석 제외)을 한 번 더 누르면 출석으로 되돌린다 */
function applyStamp(root, sid) {
  const date = app.attDate;
  const stamp = activeStamp();
  const cur = attStatus(date, sid);
  const row = root.querySelector(`.arow[data-row="${sid}"]`);
  const inp = row ? row.querySelector('[data-reason]') : null;
  const reasonVal = inp ? inp.value.trim() : '';
  if (stamp !== 'present' && cur === stamp) {
    setAttendance(date, sid, 'present', '');
    touch({ silent: true });
    afterAttendanceChange(root, sid);
    return;
  }
  if (stamp === 'field') {
    /* 출석인정(체험학습·경조사·법정감염병)을 고르면 학부모 안내 문구 팝업이 바로 뜬다 */
    const stuName = (students().find(s => s.id === sid) || {}).name || '';
    const prevRec = attendanceOf(date)[sid] || {};
    const prevKind = prevRec.status === 'field' ? inferFieldKind(prevRec) : '';
    openFieldKindChooser({
      name: stuName,
      onPick: kind => {
        const defReason = defaultReasonOf(kind);
        const rsn = reasonVal || defReason;
        const keepDetail = (prevKind === kind) ? (prevRec.detail || '') : '';
        setAttendance(date, sid, 'field', rsn, { kind, detail: keepDetail });
        touch({ silent: true });
        afterAttendanceChange(root, sid);
        openFieldNotice(sid, kind);
      }
    });
    return;
  }
  setAttendance(date, sid, stamp, stamp === 'present' ? '' : reasonVal);
  touch({ silent: true });
  afterAttendanceChange(root, sid);
}

function afterAttendanceChange(root, sid) {
  refreshCounts(root);
  repaintRow(root, sid);
  refreshCalendar(root);
  paintDocSum(root);
}

/** 그 날 출결 줄 하나만 다시 그린다 — 알약·종류 알약·상세값·사유칸·서류 단추 */
function repaintRow(root, sid) {
  const row = root.querySelector(`.arow[data-row="${sid}"]`);
  const s = students().find(x => x.id === sid);
  if (!row || !s) return;
  const date = app.attDate;
  row.className = rowClassOf(attStatus(date, sid));
  row.innerHTML = rowInnerHTML(s, date);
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
    ? `결석·출석인정 <b>${away.length}명</b> · 서류 제출 <b>${submitted}명</b> · 미제출 <b class="coral">${away.length - submitted}명</b>`
    : '결석·출석인정이 없으면 서류 단추가 나오지 않습니다';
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
      <div class="ms"><b class="blue">${st.field}</b><span>출석인정</span></div>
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
