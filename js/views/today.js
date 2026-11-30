/* ══════════════════════════════════════════════════════════════
   views/today.js — ① 오늘 일지
   ══════════════════════════════════════════════════════════════ */
import {
  S, Y, students, studentById, dayOf, ensureDay, periodsFor, basePeriods, saveDay,
  attendanceStats, attStatus, attReason, setAttendance, addEvent, eventsOn, touch,
  ATT, isCustomTimetable, flushNow, holidayOn, isVacation
} from '../store.js';
import { app } from '../runtime.js';
import {
  esc, korDate, wdName, todayISO, addDaysISO, minutesOf, nowMinutes, nowHHMM,
  subjectClass, isWeekend, hhmmLabel, pad2, uid
} from '../util.js';
import { openModal, toast, onClick, copyText } from '../ui.js';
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

export function renderToday(root) {
  const date = app.date;
  root.innerHTML = `
    <div class="view">
      ${dayBarHTML(date)}
      <div class="grid-today">
        <div class="col">
          ${attendanceCardHTML(date)}
          ${timetableCardHTML(date)}
          <section class="card" id="gcalCard">
            <div class="card-hd"><h2>🗓 구글 캘린더 업무 일정</h2>
              <span class="sub" id="gcalSub">${calConfigured() ? '불러오는 중…' : '연결 전'}</span></div>
            <div class="card-bd tight" id="gcalBody"><div class="empty">불러오는 중…</div></div>
          </section>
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
  mountMemo(root, date);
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
    app.render();
  });
  const t = root.querySelector('[data-today]');
  if (t) t.onclick = () => { app.date = todayISO(); app.render(); };
  const dp = root.querySelector('#datePick');
  if (dp) dp.onchange = () => { if (dp.value) { app.date = dp.value; app.render(); } };
}

/* ───────── ①-1 출결 요약 ───────── */
function attendanceCardHTML(date) {
  const st = attendanceStats(date);
  const list = students();
  const chips = list.filter(s => attStatus(date, s.id) !== 'present').map(s => {
    const status = attStatus(date, s.id);
    const cls = ATT[status].cls;
    return `<button class="chip ${cls}" data-unset="${s.id}" title="누르면 출석으로 되돌립니다">
      <span class="dot"></span><span class="who">${esc(s.name)}</span>
      <span class="why">${esc(ATT[status].ko)}${attReason(date, s.id) ? ' · ' + esc(attReason(date, s.id)) : ''}</span>
      <span class="x">×</span></button>`;
  }).join('');
  return `<section class="card" id="attCard">
    <div class="card-hd"><h2>👥 출결 현황</h2><span class="sub">출석 마감 09:00</span></div>
    <div class="card-bd">
      <div class="stats">
        <div class="stat" data-stat="all"><div class="n">${st.total}</div><div class="l">재적</div></div>
        <div class="stat" data-stat="all"><div class="n att">${st.present}</div><div class="l">출석</div></div>
        <div class="stat" data-stat="all"><div class="n abs">${st.absent}</div><div class="l">결석</div></div>
        <div class="stat" data-stat="all"><div class="n fld">${st.field}</div><div class="l">체험학습</div></div>
      </div>
      ${chips ? `<div class="chips">${chips}</div>` : `<div class="small" style="margin-top:9px">${st.total ? '모두 출석으로 표시되어 있습니다' : '명렬표에 학생을 먼저 등록해 주세요'}</div>`}
      <div class="row" style="margin-top:8px;font-size:10.5px;color:#A8A294;font-weight:600">
        <span>지각 ${st.late} · 조퇴 ${st.early}</span>
        <span class="push" style="margin-left:auto"></span>
        <button class="btn sm soft" data-goatt="1">출결 탭에서 월별 보기 →</button>
      </div>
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
  onClick(card, '[data-goatt]', () => { app.attDate = date; app.go('attendance'); });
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

/* ───────── ①-2 시간표 & 진도 ───────── */
function timetableCardHTML(date) {
  const ps = periodsFor(date);
  const custom = isCustomTimetable(date);
  const nowMin = nowMinutes();
  const isToday = date === todayISO();
  const rows = [];
  ps.forEach((p, i) => {
    const inNow = isToday && minutesOf(p.start) != null && minutesOf(p.end) != null && nowMin >= minutesOf(p.start) && nowMin < minutesOf(p.end);
    if (i === 4 && ps.length >= 5) rows.push(`<div class="lunch"><i></i><span>점심 ${esc(ps[3].end || '12:10')}–${esc(p.start || '13:00')}</span><i></i></div>`);
    rows.push(`<div class="period ${subjectClass(p.subject)} ${inNow ? 'now' : ''}" data-period="${i}">
      <div class="no">${p.no}</div>
      <div class="body">
        <div class="sj">${esc(p.subject || '과목 미정')}</div>
        ${p.progress ? `<div class="pr">${esc(p.progress)}</div>` : `<div class="pr" style="color:#C0B9AB">진도 미입력</div>`}
        ${p.memo ? `<div class="memo">📌 ${esc(p.memo)}</div>` : ''}
      </div>
      <div class="tm">${esc(p.start || '')}<br>${esc(p.end || '')}</div>
    </div>`);
  });
  return `<section class="card" id="ttCard">
    <div class="card-hd">
      <h2>🕘 오늘 시간표 & 진도</h2>
      <span class="sub">${custom ? '<span class="pill amber">이 날만 수정함</span>' : '기본 시간표'}</span>
    </div>
    <div class="card-bd">
      <div class="tt">${rows.join('') || `<div class="empty">이 요일의 기본 시간표가 없습니다 · [＋ 교시 추가]</div>`}</div>
      <div class="row" style="margin-top:9px">
        <button class="btn sm soft" data-addp="1">＋ 교시 추가</button>
        ${custom ? `<button class="btn sm soft" data-resetp="1">↺ 기본 시간표로</button>` : ''}
        <span class="push" style="margin-left:auto;font-size:10px;color:#A8A294;font-weight:600">${ps.length}교시 · ${ps.filter(p => p.progress).length}개 진도 기록</span>
      </div>
      <div class="tt-foot"><span>✏️ 진도를 적으면 주간·월간 일지에 자동으로 모입니다.</span><span class="push">${esc(korDate(date, false))}</span></div>
    </div>
  </section>`;
}

function wireTimetable(root, date) {
  const card = root.querySelector('#ttCard');
  if (!card) return;
  onClick(card, '[data-period]', (e, row) => {
    if (e.target.closest('button')) return;
    editPeriod(date, Number(row.dataset.period));
  });
  onClick(card, '[data-addp]', () => addPeriod(date));
  onClick(card, '[data-resetp]', async () => {
    saveDay(date, { periods: null, custom: false });
    touch();
    toast('기본 시간표로 되돌렸습니다');
  });
}

function editPeriod(date, idx) {
  const list = periodsFor(date).map(p => ({ ...p }));
  const p = list[idx];
  if (!p) return;
  const body = `
    <div class="frow">
      <div class="field"><label>과목</label><input type="text" id="p-subject" value="${esc(p.subject || '')}" placeholder="예: 국어"></div>
      <div class="field"><label>교시</label><input type="number" id="p-no" value="${p.no}" min="1" max="12"></div>
    </div>
    <div class="frow">
      <div class="field"><label>시작</label><input type="time" id="p-start" value="${esc(p.start || '')}"></div>
      <div class="field"><label>끝</label><input type="time" id="p-end" value="${esc(p.end || '')}"></div>
    </div>
    <div class="field"><label>오늘 배운 내용(진도)</label><input type="text" id="p-progress" value="${esc(p.progress || '')}" placeholder="예: 4단원 인물의 마음 헤아리기 (p.104~107)"></div>
    <div class="field"><label>한 줄 메모</label><input type="text" id="p-memo" value="${esc(p.memo || '')}" placeholder="준비물·유의할 점"></div>
    <div class="notice">이 날의 시간표만 바뀝니다. 다른 날짜와 기본 시간표는 그대로입니다.</div>`;
  openModal({
    title: `${p.no}교시 수정`, sub: korDate(date), body,
    footer: `<button class="btn danger" data-a="del">교시 삭제</button><div class="push">
      <button class="btn soft" data-a="cancel">취소</button><button class="btn primary" data-a="save">저장</button></div>`,
    onMount: ({ el, close }) => {
      el.querySelector('[data-a=cancel]').onclick = close;
      el.querySelector('[data-a=save]').onclick = () => {
        list[idx] = {
          ...p,
          subject: el.querySelector('#p-subject').value.trim(),
          no: Number(el.querySelector('#p-no').value) || p.no,
          start: el.querySelector('#p-start').value,
          end: el.querySelector('#p-end').value,
          progress: el.querySelector('#p-progress').value.trim(),
          memo: el.querySelector('#p-memo').value.trim(),
        };
        saveDay(date, { periods: list, custom: true });
        touch(); close();
        toast('시간표를 저장했습니다');
      };
      el.querySelector('[data-a=del]').onclick = () => {
        list.splice(idx, 1);
        list.forEach((q, i) => { q.no = i + 1; });
        saveDay(date, { periods: list, custom: true });
        touch(); close();
        toast('교시를 지웠습니다');
      };
    }
  });
}

function addPeriod(date) {
  const list = periodsFor(date).map(p => ({ ...p }));
  const last = list[list.length - 1];
  let start = '09:00', end = '09:40';
  if (last) {
    const e = minutesOf(last.end);
    if (e != null) { start = hhmmLabel(e + 10); end = hhmmLabel(e + 50); }
  }
  list.push({ no: list.length + 1, start, end, subject: '', progress: '', memo: '' });
  saveDay(date, { periods: list, custom: true });
  touch({ silent: true });
  app.render();
  editPeriod(date, list.length - 1);
}

/* ───────── ①-3 구글 캘린더 업무 일정 ───────── */
function mountGcal(root, date) {
  const body = root.querySelector('#gcalBody');
  const sub = root.querySelector('#gcalSub');
  if (!body) return;

  const local = eventsOn(date).filter(e => e.kind !== 'counsel');
  const localHTML = local.map(e => `<div class="gcitem">
      <span class="tm">${esc(e.time || '—')}</span>
      <div><div class="ti">${esc(e.title)}</div><div class="ds">학급일지에 적은 일정 · ${esc(({ school: '학사', work: '업무', due: '마감' })[e.kind] || e.kind)}</div></div>
    </div>`).join('');

  const head = `<div class="row" style="margin-top:9px"><button class="btn sm soft" data-addgc="1">+ 일정 추가</button>
    <span class="small" style="margin-left:auto">학급일지와 구글 캘린더에 함께 저장</span></div>`;

  if (!calConfigured()) {
    body.innerHTML = localHTML + `<div class="empty"><b style="color:#8D8474">없음</b> — 구글 캘린더를 연결하면 여기에 일정이 모입니다 (설정 → 구글 캘린더)</div>` + head;
    sub.textContent = '연결 전';
  } else {
    body.innerHTML = localHTML + `<div class="empty" id="gcLoading">불러오는 중…</div>` + head;
    sub.textContent = '불러오는 중…';
    listDay(date).then(r => {
      if (!body.isConnected) return;
      const load = body.querySelector('#gcLoading');
      if (!r) return;
      if (!r.ok) {
        if (load) load.outerHTML = `<div class="empty" style="color:#B0463F">캘린더를 읽지 못했습니다 · ${esc(r.error || '')}</div>`;
        sub.textContent = '연결 오류';
        return;
      }
      if (!r.events.length) {
        if (load) load.outerHTML = `<div class="empty"><b style="color:#8D8474">없음</b> — 오늘은 구글 캘린더 일정이 없습니다</div>`;
        sub.textContent = '오늘 일정 없음';
      } else {
        const html = r.events.map(e => `<div class="gcitem">
            <span class="tm">${esc(eventTimeLabel(e) || '종일')}</span>
            <div><div class="ti">${esc(e.title)}</div>${e.description ? `<div class="ds">${esc(String(e.description).slice(0, 60))}</div>` : ''}</div>
          </div>`).join('');
        if (load) load.outerHTML = html;
        sub.textContent = `구글 캘린더 ${r.events.length}건`;
      }
    });
  }
  body.querySelector('[data-addgc]').onclick = () => openAddEvent(date);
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
    <label class="checkline"><input type="checkbox" id="ev-gcal" ${calConfigured() ? 'checked' : 'disabled'}> 구글 캘린더에도 함께 넣기</label>
    ${calConfigured() ? '' : '<div class="small" style="margin-top:4px">구글 캘린더를 연결하면 이 일정이 캘린더에도 들어갑니다.</div>'}`;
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
          const r = await addToGoogle({ title, date, start, end, desc });
          if (r.ok) toast('구글 캘린더에도 넣었습니다', 'ok');
          else toast('구글 캘린더에는 넣지 못했습니다 — ' + (r.error || ''), 'err');
        }
      };
    }
  });
}

/* ───────── ①-4 선생님 할 일 ───────── */
function todoCardHTML(date) {
  const d = dayOf(date);
  const todos = (d && d.todos) || [];
  const done = todos.filter(t => t.done).length;
  return `<section class="card" id="tdCard">
    <div class="card-hd"><h2>✔️ 선생님 할 일</h2><span class="sub"><span class="pill navy">${done} / ${todos.length}</span></span></div>
    <div class="card-bd">
      <div class="todos">
        ${todos.map(t => `<div class="todo ${t.done ? 'on' : ''}" data-td="${t.id}">
          <button class="box" data-toggle="${t.id}">${t.done ? '✓' : ''}</button>
          <span class="lb">${esc(t.text)}</span>
          ${t.due ? `<span class="when">${esc(t.due)}</span>` : ''}
          <button class="del" data-del="${t.id}" title="삭제">✕</button>
        </div>`).join('') || '<div class="empty">오늘 할 일을 적어 두세요</div>'}
      </div>
      <div class="inline-add">
        <input type="text" id="tdInput" placeholder="할 일을 입력하고 Enter">
        <input type="text" id="tdDue" placeholder="언제 (선택)" style="flex:0 0 92px">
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

/* ───────── ①-5 손글씨 메모 ───────── */
function memoCardHTML(date) {
  const d = dayOf(date);
  const memo = (d && d.memo) || { strokes: [], text: '' };
  const has = (memo.strokes || []).length > 0;
  return `<section class="card memo-card" id="memoCard">
    <div class="card-hd"><h2>✏️ 수업·생활 메모</h2>
      <span class="sub"><span class="pill mint" id="memoCount">${(memo.strokes || []).length}획</span></span>
    </div>
    <div class="toolbar" id="penTools">
      <button class="tool ${penState.tool === 'pen' ? 'on' : ''}" data-tool="pen">✏️ 펜</button>
      <button class="tool ${penState.tool === 'highlighter' ? 'on' : ''}" data-tool="highlighter">🖍 형광펜</button>
      <button class="tool ${penState.tool === 'eraser' ? 'on' : ''}" data-tool="eraser">🧽 지우개</button>
      <span class="tb-sep"></span>
      <div class="dots" id="penDots">
        ${PEN_COLORS.map(c => `<button class="d ${penState.color === c ? 'sel' : ''}" data-color="${c}" style="background:${c}"></button>`).join('')}
      </div>
      <span class="tb-sep"></span>
      <button class="tool ${penState.penOnly ? 'on' : ''}" id="penOnlyBtn" title="애플 펜슬만 받고 손바닥은 무시합니다">🖐 펜 전용</button>
      <span class="tb-right">
        <button class="tool" id="undoBtn" title="마지막 획 지우기">↶ 실행취소</button>
        <button class="tool" id="clearBtn" title="이 날 메모 전체 지우기">🗑</button>
        <button class="btn-convert" id="convertBtn">✨ 글자로 변환</button>
        <button class="btn-save" id="saveBtn">📓 저장</button>
      </span>
    </div>
    <div class="padwrap" id="padWrap">
      <canvas id="memoCanvas"></canvas>
      ${has ? '' : '<div class="padhint">애플 펜슬로 바로 적어 보세요<br>손글씨 원본은 그대로 저장됩니다</div>'}
      <div class="padsaved" id="padSaved"></div>
    </div>
    <div class="memo-text">
      <div class="lab">✍️ 글자 메모 <button class="btn sm soft" style="margin-left:auto" id="memoTextBtn">${memo.text ? '편집' : '적기'}</button></div>
      <div class="tx ${memo.text ? '' : 'empty'}" id="memoText">${memo.text ? esc(memo.text) : '손글씨는 그대로 두고, 필요한 부분만 글로 옮겨 적어 둘 수 있어요.'}</div>
    </div>
  </section>`;
}

function mountMemo(root, date) {
  const canvas = root.querySelector('#memoCanvas');
  if (!canvas) return;
  const d = ensureDay(date);
  if (!d.memo) d.memo = { strokes: [], text: '' };
  const pad = new PenPad(canvas, {
    strokes: d.memo.strokes || [],
    tool: penState.tool,
    color: penState.color,
    penOnly: penState.penOnly,
    onChange: strokes => {
      d.memo.strokes = strokes;
      const hint = root.querySelector('.padhint');
      if (hint) hint.remove();
      const cnt = root.querySelector('#memoCount');
      if (cnt) cnt.textContent = strokes.length + '획';
      const sv = root.querySelector('#padSaved');
      if (sv) sv.textContent = '저장됨 ' + nowHHMM();
      touch({ silent: true });
    }
  });
  app.onCleanup(() => pad.destroy());
  if (window.__DIARY_DEBUG) window.__pad = pad;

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
  root.querySelector('#penOnlyBtn').onclick = e => {
    penState.penOnly = !penState.penOnly;
    pad.setPenOnly(penState.penOnly);
    e.currentTarget.classList.toggle('on', penState.penOnly);
    toast(penState.penOnly ? '펜 전용 — 손바닥 터치는 무시합니다' : '펜 전용 해제 — 손으로도 그려집니다');
  };
  root.querySelector('#undoBtn').onclick = () => pad.undo();
  root.querySelector('#clearBtn').onclick = async () => {
    const { confirmDlg } = await import('../ui.js');
    if (await confirmDlg('이 날 메모의 획을 모두 지울까요?', { ok: '지우기', danger: true, title: '메모 지우기' })) {
      pad.clear();
      toast('메모를 지웠습니다');
    }
  };
  root.querySelector('#saveBtn').onclick = async () => {
    await flushNow();
    const sv = root.querySelector('#padSaved');
    if (sv) sv.textContent = '저장됨 ' + nowHHMM();
    toast('이 날 메모를 저장했습니다', 'ok');
  };
  root.querySelector('#convertBtn').onclick = () => openTextMemo(date);
  root.querySelector('#memoTextBtn').onclick = () => openTextMemo(date);
  root.querySelector('#memoText').onclick = () => openTextMemo(date);
}

export function openTextMemo(date) {
  const d = ensureDay(date);
  const memo = d.memo || (d.memo = { strokes: [], text: '' });
  openModal({
    title: '글자로 변환 · 글자 메모', sub: korDate(date),
    body: `<div class="field"><label>손글씨에서 옮겨 적거나 요약</label>
        <textarea id="tx" rows="7" placeholder="예: 3교시 수학 — 분수 이해 어려워하는 학생(민수, 지우) 내일 보충 설명 필요">${esc(memo.text || '')}</textarea>
        <div class="hint">손글씨 획은 그대로 보관됩니다. 여기에 적은 글은 같은 날짜에 함께 저장돼요.</div></div>`,
    footer: `<button class="btn soft" data-a="cancel">취소</button><div class="push"><button class="btn primary" data-a="save">저장</button></div>`,
    onMount: ({ el, close }) => {
      el.querySelector('[data-a=cancel]').onclick = close;
      el.querySelector('[data-a=save]').onclick = () => {
        memo.text = el.querySelector('#tx').value.trim();
        touch(); close();
        toast('글자 메모를 저장했습니다', 'ok');
      };
    }
  });
}
