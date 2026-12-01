/* ══════════════════════════════════════════════════════════════
   views/today.js — ① 오늘 일지 (v1.2)
   · 왼쪽: 출결 현황 + 오늘 시간표 & 진도(쪽수 배지 · 오늘 일정)
   · 오른쪽: ✏️ 수업 필기 / 📝 생활 메모 전환 탭 + 선생님 할 일
   ══════════════════════════════════════════════════════════════ */
import {
  S, Y, students, studentById, dayOf, ensureDay, periodsFor, saveDay,
  attendanceStats, attStatus, attReason, setAttendance, addEvent, eventsOn, touch,
  ATT, isCustomTimetable, flushNow, holidayOn, isVacation,
  ensurePeriod, setPeriodField, lifeNotesOf, addLifeNote, removeLifeNote
} from '../store.js';
import { app } from '../runtime.js';
import {
  esc, korDate, wdName, todayISO, addDaysISO, minutesOf, nowMinutes, nowHHMM,
  subjectClass, isWeekend, hhmmLabel, pad2, uid, shortMD
} from '../util.js';
import { openModal, toast, onClick, confirmDlg } from '../ui.js';
import { PenPad, PEN_COLORS } from '../pen.js';
import { listDay, isConfigured as calConfigured, addToGoogle, eventTimeLabel } from '../gcal.js';

const penState = { tool: 'pen', color: PEN_COLORS[0], penOnly: false };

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

/* 지금 교시 index (없으면 0) */
function currentPeriodIdx(date, ps) {
  if (date !== todayISO()) return 0;
  const now = nowMinutes();
  for (let i = 0; i < ps.length; i++) {
    const s = minutesOf(ps[i].start), e = minutesOf(ps[i].end);
    if (s != null && e != null && now >= s && now < e) return i;
  }
  return 0;
}

/** 예전(v1.0) 한 장 손글씨 메모가 남아 있는지 */
function legacyMemo(date) {
  const d = dayOf(date);
  return !!(d && d.memo && Array.isArray(d.memo.strokes) && d.memo.strokes.length);
}

function normState(date) {
  const ps = periodsFor(date);
  if (app.memoMode !== 'life') app.memoMode = 'pen';
  if (app.selPeriod == null || app.selPeriod === undefined) app.selPeriod = currentPeriodIdx(date, ps);
  if (app.selPeriod < 0 && !legacyMemo(date)) app.selPeriod = currentPeriodIdx(date, ps);
  if (app.selPeriod >= ps.length) app.selPeriod = Math.max(0, ps.length - 1);
  if (!ps.length) app.selPeriod = -1;
  return ps;
}

export function renderToday(root) {
  const date = app.date;
  normState(date);
  root.innerHTML = `
    <div class="view">
      ${dayBarHTML(date)}
      <div class="grid-today">
        <div class="col">
          ${attendanceCardHTML(date)}
          ${timetableCardHTML(date)}
        </div>
        <div class="col">
          ${memoCardHTML(date)}
          ${todoCardHTML(date)}
        </div>
      </div>
    </div>`;

  wireDayBar(root, date);
  wireAttendance(root, date);
  wireTimetable(root, date);
  wireTodos(root, date);
  wireSubtabs(root);
  if (app.memoMode === 'life') wireLife(root, date);
  else wirePen(root, date);
  mountGcal(root, date);
}

/* ───────── 날짜 띠 ───────── */
function dayBarHTML(date) {
  const h = holidayOn(date), vac = isVacation(date), wkd = isWeekend(date);
  const badge = h ? `<span class="pill coral">${esc(h.name || '공휴일')}</span>` : vac ? `<span class="pill blue">방학</span>` : wkd ? `<span class="pill coral">주말</span>` : '';
  return `<div class="daybar">
    <div class="nav">
      <button data-nav="-1" title="이전 날 (←)">◀</button>
      <button data-nav="1" title="다음 날 (→)">▶</button>
    </div>
    <div class="datetitle">${korDate(date)} <span class="wd">${wdName(date)}요일</span> ${badge}</div>
    <span class="meta">${esc(periodStatus(date))}</span>
    <div class="push"></div>
    <input type="date" id="datePick" value="${date}" aria-label="날짜 선택">
    <button class="todaybtn" data-today="1">오늘</button>
  </div>`;
}

function wireDayBar(root, date) {
  root.querySelectorAll('[data-nav]').forEach(b => b.onclick = () => {
    app.date = addDaysISO(app.date, Number(b.dataset.nav));
    app.selPeriod = null;
    app.render();
  });
  const t = root.querySelector('[data-today]');
  if (t) t.onclick = () => { app.date = todayISO(); app.selPeriod = null; app.render(); };
  const dp = root.querySelector('#datePick');
  if (dp) dp.onchange = () => { if (dp.value) { app.date = dp.value; app.selPeriod = null; app.render(); } };
}

/* ───────── ①-1 출결 요약 ───────── */
function attendanceCardHTML(date) {
  const st = attendanceStats(date);
  const list = students();
  const away = list.filter(s => attStatus(date, s.id) !== 'present');
  const MAX = 4;
  const chips = away.slice(0, MAX).map(s => {
    const status = attStatus(date, s.id);
    const cls = ATT[status].cls;
    return `<button class="chip ${cls}" data-unset="${s.id}" title="누르면 출석으로 되돌립니다">
      <span class="dot"></span><span class="who">${esc(s.name)}</span>
      <span class="why">${esc(ATT[status].ko)}${attReason(date, s.id) ? ' · ' + esc(attReason(date, s.id)) : ''}</span>
      <span class="x">×</span></button>`;
  }).join('');
  const more = away.length > MAX ? `<span class="chip more" title="${esc(away.slice(MAX).map(s => s.name).join(', '))}">+${away.length - MAX}명</span>` : '';
  return `<section class="card" id="attCard">
    <div class="card-hd"><h2>👥 출결 현황</h2><span class="sub">출석 마감 09:00</span></div>
    <div class="card-bd">
      <div class="stats">
        <div class="stat" data-stat="all"><div class="n">${st.total}</div><div class="l">재적</div></div>
        <div class="stat" data-stat="all"><div class="n att">${st.present}</div><div class="l">출석</div></div>
        <div class="stat" data-stat="all"><div class="n abs">${st.absent}</div><div class="l">결석</div></div>
        <div class="stat" data-stat="all"><div class="n fld">${st.field}</div><div class="l">체험학습</div></div>
      </div>
      ${chips || more ? `<div class="chips">${chips}${more}</div>` : `<div class="small" style="margin-top:5px">${st.total ? '모두 출석으로 표시되어 있습니다' : '명렬표에 학생을 먼저 등록해 주세요'}</div>`}
      <div class="att-meta"><span>지각 ${st.late} · 조퇴 ${st.early}</span><button class="btn sm soft" data-goatt="1">출결 탭에서 월별 보기 →</button></div>
      <button class="addline" data-attcheck="1">+ 학생 출결 체크</button>
    </div>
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
  const body = `<div class="small" style="margin-bottom:8px">${esc(korDate(date))} · 학생을 눌러 상태를 바꾸고, 결석·지각·조퇴·체험학습에는 사유를 적어 두세요.</div>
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
    title: '학생 출결 체크', sub: korDate(date), body, size: 'wide',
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

/* ───────── ①-2 시간표 & 진도 (+ 오늘 일정) ───────── */
function timetableCardHTML(date) {
  const ps = periodsFor(date);
  const custom = isCustomTimetable(date);
  const nowMin = nowMinutes();
  const isToday = date === todayISO();
  const rows = [];
  ps.forEach((p, i) => {
    const inNow = isToday && minutesOf(p.start) != null && minutesOf(p.end) != null && nowMin >= minutesOf(p.start) && nowMin < minutesOf(p.end);
    if (i === 4 && ps.length >= 5) rows.push(`<div class="lunch"><i></i><span>점심 ${esc(ps[3].end || '12:10')}–${esc(p.start || '13:00')}</span><i></i></div>`);
    rows.push(`<div class="period ${subjectClass(p.subject)} ${inNow ? 'now' : ''} ${i === app.selPeriod ? 'sel' : ''}" data-period="${i}" title="${p.no}교시 ${esc(p.subject || '')} — 눌러서 필기·쪽수 적기">
      <div class="no">${p.no}</div>
      <div class="body">
        <div class="sj"><span class="subj">${esc(p.subject || '과목 미정')}</span>${p.page ? `<span class="pagebadge">${esc(p.page)}</span>` : ''}</div>
        <div class="pr${p.progress ? '' : ' pr-empty'}">${p.progress ? esc(p.progress) : '진도 미입력 · 눌러서 적기'}</div>
      </div>
      <div class="tm">${esc(p.start || '')}<br>${esc(p.end || '')}</div>
    </div>`);
  });
  const filled = ps.filter(p => p.page || p.progress).length;
  return `<section class="card" id="ttCard">
    <div class="card-hd">
      <h2>🕘 오늘 시간표 &amp; 진도</h2>
      <span class="sub">${custom ? '<span class="pill amber">이 날만 수정함</span>' : '기본 시간표'}</span>
    </div>
    <div class="card-bd">
      <div class="tt">${rows.join('') || `<div class="empty">이 요일의 기본 시간표가 없습니다 · [＋ 교시 추가]</div>`}</div>
      <div class="evsec">
        <div class="evhd"><span>🗓 오늘 일정</span><span class="evsub" id="gcalSub">${calConfigured() ? '불러오는 중…' : '구글 캘린더 연결 전'}</span><span class="push"></span><button class="ghost-add" data-addgc="1">+ 일정 추가</button></div>
        <div class="evlist" id="evList"></div>
      </div>
      <div class="tt-foot">
        ${custom ? '<button class="ghost-add" data-resetp="1">↺ 기본 시간표로</button>' : '<span>✏️ 교시를 누르면 그 교시 필기·쪽수를 적을 수 있어요</span>'}
        <span class="push" id="ttCount">${ps.length}교시 · ${filled}개 진도 기록</span>
      </div>
    </div>
  </section>`;
}

function wireTimetable(root, date) {
  const card = root.querySelector('#ttCard');
  if (!card) return;
  onClick(card, '.period[data-period]', (e, row) => {
    if (e.target.closest('button')) return;
    const i = Number(row.dataset.period);
    app.selPeriod = i;
    app.memoMode = 'pen';
    app.render();
  });
  onClick(card, '[data-resetp]', async () => {
    if (!(await confirmDlg('이 날만 고친 시간표를 기본 시간표로 되돌릴까요?<br><span class="small">이 날 적어 둔 교시별 필기도 함께 지워집니다.</span>', { ok: '되돌리기', danger: true }))) return;
    saveDay(date, { periods: null, custom: false });
    app.selPeriod = null;
    touch();
    toast('기본 시간표로 되돌렸습니다');
  });
  onClick(card, '[data-addgc]', () => openAddEvent(date));
  paintLocalEvents(root, date);
}

function paintLocalEvents(root, date) {
  const box = root.querySelector('#evList');
  if (!box) return;
  const local = eventsOn(date);
  box.innerHTML = local.length ? local.map(evRowLocal).join('')
    : `<div class="empty" id="gcLoading">${calConfigured() ? '불러오는 중…' : '오늘은 적어 둔 일정이 없습니다'}</div>`;
}

function evRowLocal(e) {
  const k = ({ school: '학사', work: '업무', due: '마감', counsel: '상담' })[e.kind] || '';
  return `<div class="evrow"><span class="t${e.time ? '' : ' all'}">${esc(e.time || '종일')}</span><span class="ti">${esc(e.title)}</span><span class="k">${esc(k)}</span></div>`;
}
function evRowGcal(e) {
  const name = e.calendarName || '';
  const cls = name === '학사일정' ? 'sch' : name === '업무' ? 'wrk' : '';
  return `<div class="evrow" title="${esc(name ? name + ' 캘린더' : '구글 캘린더')}"><span class="t${e.allDay ? ' all' : ''}">${esc(eventTimeLabel(e))}</span><span class="ti">${esc(e.title)}</span>${name ? `<span class="k ${cls}">${esc(name)}</span>` : ''}</div>`;
}

/* ───────── ①-3 구글 캘린더 (업무 · 학사일정) ───────── */
function mountGcal(root, date) {
  const box = root.querySelector('#evList');
  const sub = root.querySelector('#gcalSub');
  if (!box || !calConfigured()) return;
  listDay(date).then(r => {
    if (!box.isConnected) return;
    if (!r) return;
    if (!r.ok) {
      if (sub) sub.textContent = '연결 오류';
      if (!box.querySelector('.evrow')) box.innerHTML = `<div class="empty" style="color:#B0463F">캘린더를 읽지 못했습니다 · ${esc(r.error || '')}</div>`;
      return;
    }
    const local = eventsOn(date);
    const gc = r.events || [];
    if (sub) sub.textContent = gc.length ? `구글 캘린더 ${gc.length}건` : '구글 일정 없음';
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
    title: '일정 추가', sub: korDate(date), body,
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

/* ───────── ①-4 수업·생활 메모 (전환 탭) ───────── */
function memoCardHTML(date) {
  const ps = periodsFor(date);
  const isLife = app.memoMode === 'life';
  const life = lifeNotesOf(date);
  let meta = '';
  if (isLife) meta = `${life.length}개`;
  else {
    const p = app.selPeriod >= 0 ? ps[app.selPeriod] : null;
    const strokes = p ? (p.strokes || []).length : legacyMemo(date) ? (dayOf(date).memo.strokes || []).length : 0;
    meta = p ? `${strokes}획 · ${esc(p.subject || p.no + '교시')} 교시` : `${strokes}획 · 일지 전체`;
  }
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
  const chips = ps.map((x, i) => `<button class="pchip ${i === sel ? 'on' : ''}" data-p="${i}" title="${x.no}교시 ${esc(x.subject || '')}">
      <span class="no">${x.no}</span>${esc(x.subject || '—')}${(x.page || x.progress) ? '<span class="dot"></span>' : ''}</button>`).join('');
  const legacyChip = legacy ? `<button class="pchip ${isLegacy ? 'on' : ''}" data-p="-1" title="v1.0에서 한 장으로 적어 둔 필기">📓 전체</button>` : '';
  const page = isLegacy ? '' : (p.page || '');
  const progress = isLegacy ? '' : (p.progress || '');
  return `<div class="penpanel" id="penPanel">
    <div class="pchips">${chips}${legacyChip}</div>
    ${isLegacy
      ? `<div class="prow"><span class="lifenote">${legacy ? 'v1.0에서 한 장으로 적어 둔 필기입니다. 그대로 남아 있습니다.' : '이 날은 시간표가 없어 한 장에 적습니다.'}</span></div>`
      : `<div class="prow">
      <label class="pfld pg"><span>쪽수</span><input id="pgInput" value="${esc(page)}" placeholder="p.104~107" autocomplete="off" ${ps.length ? '' : 'disabled'}></label>
      <label class="pfld pr"><span>한 줄 진도</span><input id="prInput" value="${esc(progress)}" placeholder="오늘 배운 내용 한 줄" autocomplete="off" ${ps.length ? '' : 'disabled'}></label>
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
      <button class="tool" id="penOnlyBtn" title="애플 펜슬만 받고 손바닥은 무시합니다">🖐 펜 전용</button>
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
  return `<div class="lifepanel" id="lifePanel">
    <div class="liferow">
      <textarea id="lifeInput" aria-label="생활 메모 입력" placeholder="예: 김민준 발표 적극적으로 함&#10;펜슬 손글씨도, 키보드도 그대로 들어갑니다"></textarea>
      <button id="lifeAdd" class="life-add">기록</button>
    </div>
    <div class="lifehead">
      <span class="blk-t">📝 ${esc(shortMD(date))} 생활 메모</span>
      <span class="blk-sub">기록하면 지금 시각이 붙습니다</span>
      <span class="push"></span>
      <span class="blk-cnt" id="lifeCount">${life.length}개</span>
    </div>
    <div class="lifelist" id="lifeList"></div>
  </div>`;
}

function lifeItemHTML(n) {
  const at = new Date(n.at);
  const stamp = isNaN(at.getTime()) ? '' : `${pad2(at.getMonth() + 1)}/${pad2(at.getDate())} ${pad2(at.getHours())}:${pad2(at.getMinutes())}`;
  return `<div class="litem" data-note="${esc(n.id)}"><span class="lt">${stamp}</span><span class="ltx">${esc(n.text)}</span><button class="lnx" data-delnote="${esc(n.id)}" title="지우기">✕</button></div>`;
}

/* ✏️ 수업 필기 / 📝 생활 메모 전환 */
function wireSubtabs(root) {
  root.querySelectorAll('[data-ptab]').forEach(b => b.onclick = () => {
    if (app.memoMode === b.dataset.ptab) return;
    app.memoMode = b.dataset.ptab;
    app.render();
  });
}

function wirePen(root, date) {
  const ps = periodsFor(date);
  const sel = app.selPeriod;
  const isLegacy = sel < 0;

  root.querySelectorAll('.pchip').forEach(b => b.onclick = () => {
    const i = Number(b.dataset.p);
    if (i === app.selPeriod) return;
    app.selPeriod = i;
    app.render();
  });

  const canvas = root.querySelector('#memoCanvas');
  if (!canvas) return;

  const padStrokes = isLegacy ? ((dayOf(date) || {}).memo || {}).strokes || [] : (ensurePeriodOrRead(date, sel) || []).strokes || [];

  const pad = new PenPad(canvas, {
    strokes: padStrokes,
    tool: penState.tool,
    color: penState.color,
    penOnly: penState.penOnly,
    onChange: strokes => {
      if (isLegacy) {
        const d = ensureDay(date);
        d.memo = d.memo || { strokes: [], text: '' };
        d.memo.strokes = strokes;
        d.updatedAt = new Date().toISOString();
      } else {
        setPeriodField(date, sel, 'strokes', strokes);
      }
      const sv = root.querySelector('#padSaved');
      if (sv) sv.textContent = strokes.length ? '저장됨 ' + nowHHMM() : '';
      const cnt = root.querySelector('#memoMeta');
      if (cnt) {
        const ps2 = periodsFor(date);
        const p = isLegacy ? null : ps2[sel];
        cnt.textContent = p ? `${strokes.length}획 · ${p.subject || p.no + '교시'} 교시` : `${strokes.length}획 · 일지 전체`;
      }
      const chip = root.querySelector(`.pchip[data-p="${sel}"]`);
      if (chip && strokes.length && !chip.querySelector('.dot')) {
        const d = document.createElement('span'); d.className = 'dot'; chip.appendChild(d);
      }
      touch({ silent: true });
    }
  });
  app.onCleanup(() => pad.destroy());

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
    await flushNow();
    const sv = root.querySelector('#padSaved');
    if (sv) sv.textContent = '저장됨 ' + nowHHMM();
    toast(isLegacy ? '일지 필기를 저장했습니다' : '필기·진도를 저장했습니다', 'ok');
  };

  /* 쪽수 · 한 줄 진도 — 입력하는 즉시 왼쪽 시간표에 반영 */
  const pg = root.querySelector('#pgInput');
  const pr = root.querySelector('#prInput');
  if (!pg || !pr) return;
  const syncRow = () => {
    const row = root.querySelector(`.period[data-period="${sel}"]`);
    if (!row) return;
    const p = periodsFor(date)[sel] || {};
    const sj = row.querySelector('.sj');
    let badge = sj.querySelector('.pagebadge');
    if (p.page) {
      if (!badge) { badge = document.createElement('span'); badge.className = 'pagebadge'; sj.appendChild(badge); }
      badge.textContent = p.page;
    } else if (badge) badge.remove();
    const prEl = row.querySelector('.pr');
    if (prEl) {
      prEl.textContent = p.progress || '진도 미입력 · 눌러서 적기';
      prEl.classList.toggle('pr-empty', !p.progress);
    }
    row.classList.add('just');
    clearTimeout(row._t);
    row._t = setTimeout(() => row.classList.remove('just'), 900);
    const cnt = root.querySelector('#ttCount');
    if (cnt) {
      const filled = periodsFor(date).filter(x => x.page || x.progress).length;
      cnt.textContent = `${periodsFor(date).length}교시 · ${filled}개 진도 기록`;
    }
    const chip = root.querySelector(`.pchip[data-p="${sel}"]`);
    if (chip && (p.page || p.progress) && !chip.querySelector('.dot')) {
      const d = document.createElement('span'); d.className = 'dot'; chip.appendChild(d);
    }
  };
  pg.addEventListener('input', () => { setPeriodField(date, sel, 'page', pg.value.trim()); syncRow(); touch({ silent: true }); });
  pr.addEventListener('input', () => { setPeriodField(date, sel, 'progress', pr.value.trim()); syncRow(); touch({ silent: true }); });
}

function ensurePeriodOrRead(date, idx) {
  const ps = periodsFor(date);
  return ps[idx] || null;
}

function wireLife(root, date) {
  const list = root.querySelector('#lifeList');
  const input = root.querySelector('#lifeInput');
  const count = root.querySelector('#lifeCount');
  const meta = root.querySelector('#memoMeta');
  if (!list) return;
  const paint = (newId) => {
    const life = lifeNotesOf(date);
    list.innerHTML = life.length ? life.map(n => lifeItemHTML(n).replace('class="litem"', `class="litem${n.id === newId ? ' new' : ''}"`)).join('')
      : '<div class="empty" style="font-size:11px">아직 적어 둔 생활 메모가 없습니다</div>';
    if (count) count.textContent = life.length + '개';
    if (meta) meta.textContent = life.length + '개';
    list.scrollTop = list.scrollHeight;
  };
  paint(null);
  list.addEventListener('click', e => {
    const b = e.target.closest('[data-delnote]');
    if (!b) return;
    removeLifeNote(date, b.dataset.delnote);
    touch();
    paint(null);
    toast('생활 메모를 지웠습니다');
  });
  const add = () => {
    const text = input.value.trim();
    if (!text) { input.focus(); return; }
    const n = addLifeNote(date, text);
    input.value = '';
    touch();
    paint(n.id);
    const at = new Date(n.at);
    toast(`생활 메모에 기록했습니다 (${pad2(at.getMonth() + 1)}/${pad2(at.getDate())} ${pad2(at.getHours())}:${pad2(at.getMinutes())})`, 'ok');
  };
  root.querySelector('#lifeAdd').onclick = add;
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); add(); } });
}

/* ───────── ①-5 선생님 할 일 ───────── */
function todoCardHTML(date) {
  const d = dayOf(date);
  const todos = (d && d.todos) || [];
  const done = todos.filter(t => t.done).length;
  return `<section class="card" id="tdCard">
    <div class="card-hd"><h2>✔️ 선생님 할 일</h2><span class="sub"><span class="pill navy" id="tdCount">${done} / ${todos.length}</span></span></div>
    <div class="card-bd">
      <div class="todos" id="tdList">
        ${todos.map(t => `<div class="todo ${t.done ? 'on' : ''}" data-td="${t.id}">
          <button class="box" data-toggle="${t.id}">${t.done ? '✓' : ''}</button>
          <span class="lb">${esc(t.text)}</span>
          ${t.due ? `<span class="when">${esc(t.due)}</span>` : ''}
          <button class="del" data-del="${t.id}" title="삭제">✕</button>
        </div>`).join('') || '<div class="empty">오늘 할 일을 적어 두세요</div>'}
      </div>
      <div class="inline-add">
        <input type="text" id="tdInput" placeholder="할 일을 입력하고 Enter">
        <input type="text" id="tdDue" placeholder="언제">
        <button id="tdAdd">추가</button>
      </div>
    </div>
  </section>`;
}

function wireTodos(root, date) {
  const card = root.querySelector('#tdCard');
  if (!card) return;
  const add = () => {
    const inp = card.querySelector('#tdInput');
    const due = card.querySelector('#tdDue');
    const text = inp.value.trim();
    if (!text) return;
    const d = ensureDay(date);
    (d.todos = d.todos || []).push({ id: uid('td'), text, due: due.value.trim(), done: false });
    touch();
  };
  card.querySelector('#tdAdd').onclick = add;
  card.querySelector('#tdInput').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
  onClick(card, '[data-toggle]', (e, b) => {
    e.stopPropagation();
    const d = ensureDay(date);
    const t = (d.todos || []).find(x => x.id === b.dataset.toggle);
    if (t) { t.done = !t.done; touch(); }
  });
  onClick(card, '[data-del]', (e, b) => {
    e.stopPropagation();
    const d = ensureDay(date);
    d.todos = (d.todos || []).filter(x => x.id !== b.dataset.del);
    touch();
  });
}
