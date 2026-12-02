/* ══════════════════════════════════════════════════════════════
   views/today.js — ① 오늘 일지 (v1.3)
   · 위: 날짜 띠(왼쪽 날짜 / 오른쪽 미세먼지)
   · 1줄: 출결 현황 · 오늘 일정 · 할 일 · 알림장 (4열, 컴팩트)
   · 2줄: 오늘 시간표&진도 · 수업·생활 메모 (50:50)
   ══════════════════════════════════════════════════════════════ */
import {
  S, Y, students, studentById, dayOf, ensureDay, periodsFor, saveDay,
  attendanceStats, attStatus, attReason, setAttendance, addEvent, eventsOn, touch,
  ATT, isCustomTimetable, flushNow, holidayOn, isVacation,
  ensurePeriod, setPeriodField, lifeNotesOf, addLifeNote, removeLifeNote,
  addStudentLifeMemo, studentsByName
} from '../store.js';
import { app } from '../runtime.js';
import {
  esc, korDate, wdName, todayISO, addDaysISO, minutesOf, nowMinutes, nowHHMM,
  subjectClass, isWeekend, pad2, uid, shortMD
} from '../util.js';
import { openModal, toast, onClick, confirmDlg, promptDlg, copyText } from '../ui.js';
import { PenPad, PEN_COLORS } from '../pen.js';
import { listDay, isConfigured as calConfigured, addToGoogle, eventTimeLabel } from '../gcal.js';
import { airHTML } from '../air.js';
import { loadMonth, lunchAllergyLine } from '../meal.js';

const penState = { tool: 'pen', color: PEN_COLORS[0], penOnly: false };
let livePad = null;      // 지금 살아 있는 필기판 (부분 갱신 때 정리)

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
    <div class="view v13today">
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
    <div class="datetitle">${korDate(date, false)} <span class="wd">${wdName(date)}요일</span> ${badge}</div>
    <span class="meta">${esc(periodStatus(date))}</span>
    <button class="calbtn" data-pickday="1" title="다른 날 열기">📅</button>
    <input type="date" id="datePick" value="${date}" aria-label="날짜 선택" class="datepick">
    <button class="todaybtn" data-today="1">오늘</button>
    <div class="push"></div>
    ${airHTML()}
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
  const pick = root.querySelector('[data-pickday]');
  if (pick && dp) pick.onclick = () => {
    if (typeof dp.showPicker === 'function') { try { dp.showPicker(); return; } catch (e) { /* 아래로 */ } }
    dp.focus(); dp.click();
  };
  if (dp) dp.onchange = () => { if (dp.value) { app.date = dp.value; app.selPeriod = null; app.render(); } };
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
      <span class="why">${esc(ATT[status].ko)}</span>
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
        <div class="stat" data-stat="all"><div class="n fld">${st.field}</div><div class="l">체험</div></div>
      </div>
      <div class="chips">
        ${chips}${more}
        ${away.length ? '' : `<span class="small">${st.total ? '모두 출석' : '명렬표에 학생을 먼저 등록해 주세요'}</span>`}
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
    <div class="card-hd"><h2>🗓 오늘 일정</h2><span class="sub" id="gcalSub">${calConfigured() ? '불러오는 중…' : '캘린더 연결 전'}</span></div>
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
    : `<div class="empty" id="gcLoading">${calConfigured() ? '불러오는 중…' : '적어 둔 일정이 없습니다'}</div>`;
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

/* 구글 캘린더 — 날짜별 캐시(gcal.js)라 다시 그려도 재조회하지 않는다 */
function paintGcal(root, date) {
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

/* ───────── 1-3 할 일 ───────── */
function todoCardHTML(date) {
  const d = dayOf(date);
  const todos = (d && d.todos) || [];
  const done = todos.filter(t => t.done).length;
  return `<section class="card c13" id="tdCard">
    <div class="card-hd"><h2>✔️ 할 일</h2><span class="sub"><span class="pill navy">${done} / ${todos.length}</span></span></div>
    <div class="card-bd tight">
      <div class="todos scroll" id="tdList">
        ${todos.map(t => `<div class="todo ${t.done ? 'on' : ''}" data-td="${t.id}">
          <button class="box" data-toggle="${t.id}">${t.done ? '✓' : ''}</button>
          <span class="lb">${esc(t.text)}</span>
          ${t.due ? `<span class="when">${esc(t.due)}</span>` : ''}
          <button class="del" data-del="${t.id}" title="삭제">✕</button>
        </div>`).join('') || '<div class="empty">오늘 할 일을 적어 두세요</div>'}
      </div>
    </div>
    <div class="card-ft"><div class="inline-add">
      <input type="text" id="tdInput" placeholder="할 일 + Enter">
      <input type="text" id="tdDue" placeholder="언제">
      <button id="tdAdd">추가</button>
    </div></div>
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

/* ───────── 1-4 알림장 (할 일과 같은 목록형 · 번호 매기기) ───────── */
/** 알림장 한 줄씩 — 예전 한 칸 알림장(d.notice)은 줄 단위로 나눠 보여 준다 */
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

/** 알림장 항목을 저장한다 — 예전 문자열(d.notice)도 함께 맞춰 둔다 */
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
      // 고치는 중에는 빈 줄도 그대로 둔다(다시 적을 수 있게). 빈 줄 정리는 추가·삭제 때.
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
    const again = () => { const el = document.querySelector('#ntInput'); if (el) el.focus(); };
    setTimeout(again, 30);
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

/* ───────── 2-1 오늘 시간표 & 진도 ───────── */
function timetableCardHTML(date) {
  const ps = periodsFor(date);
  const custom = isCustomTimetable(date);
  const nowMin = nowMinutes();
  const isToday = date === todayISO();
  const rows = [];
  ps.forEach((p, i) => {
    const inNow = isToday && minutesOf(p.start) != null && minutesOf(p.end) != null && nowMin >= minutesOf(p.start) && nowMin < minutesOf(p.end);
    if (i === 4 && ps.length >= 5) rows.push(`<div class="lunch" id="lunchRow"><i></i><span class="ltime" id="lunchText">점심 ${esc(ps[3].end || '12:10')}–${esc(p.start || '13:00')}</span><span class="alrg" id="lunchAl"></span><i></i></div>`);
    rows.push(`<div class="period ${subjectClass(p.subject)} ${inNow ? 'now' : ''} ${i === app.selPeriod ? 'sel' : ''}" data-period="${i}" title="${p.no}교시 ${esc(p.subject || '')} — 눌러서 필기·쪽수 적기">
      <div class="no">${p.no}</div>
      <div class="body">
        <div class="sj"><span class="subj">${esc(p.subject || '과목 미정')}</span>${p.page ? `<span class="pagebadge">${esc(p.page)}</span>` : ''}</div>
        <div class="pr${p.progress ? '' : ' pr-empty'}">${p.progress ? esc(p.progress) : '진도 미입력 · 눌러서 적기'}</div>
      </div>
      <div class="tm">${esc(p.start || '')}~${esc(p.end || '')}</div>
    </div>`);
  });
  const filled = ps.filter(p => p.page || p.progress).length;
  return `<section class="card" id="ttCard">
    <div class="card-hd">
      <h2>🕘 오늘 시간표 &amp; 진도</h2>
      <span class="sub">${custom ? '<span class="pill amber">이 날만 수정함</span>' : '기본 시간표'}</span>
      <button class="btn sm soft ttedit" data-edittt="1">✏️ 시간표 수정</button>
    </div>
    <div class="card-bd">
      <div class="tt">${rows.join('') || `<div class="empty">이 요일의 기본 시간표가 없습니다 · [✏️ 시간표 수정]에서 교시를 추가하세요</div>`}</div>
      <div class="tt-foot">
        <span>교시를 누르면 오른쪽 수업 필기가 그 교시로 바뀝니다</span>
        <span class="push" id="ttCount">${ps.length}교시 · ${filled}개 진도 기록</span>
      </div>
    </div>
  </section>`;
}

function wireTimetable(root, date) {
  const card = root.querySelector('#ttCard');
  if (!card) return;
  // 과목 전환: 화면 전체를 다시 그리지 않고 '수업 필기' 카드만 바꾼다 (오늘 일정 재조회 없음)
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
}

/* ✏️ 시간표 수정 — 이 날만 과목·교시 고치기 */
export function openDayTimetable(date) {
  const list = periodsFor(date).map(p => ({ no: p.no, start: p.start || '', end: p.end || '', subject: p.subject || '' }));
  const isCustom = isCustomTimetable(date);
  openModal({
    title: '오늘 시간표 수정', sub: `${korDate(date)} · 이 날에만 적용됩니다`, size: 'wide', key: 'dayTT',
    body: `<div id="dttRows"></div>
      <button class="addline" id="dttAdd">+ 교시 추가</button>
      <div class="hint" style="margin-top:8px">과목·시간을 고치면 이 날짜에만 저장됩니다(다른 날·요일 기본 시간표는 그대로). ↺ 기본으로 되돌리면 이 날 고친 내용과 그 교시 필기가 함께 지워집니다.</div>`,
    footer: `${isCustom ? '<button class="btn danger" data-a="reset">↺ 기본으로 되돌리기</button>' : '<span class="small">기본 시간표를 쓰고 있습니다</span>'}
      <div class="push"><button class="btn soft" data-a="cancel">취소</button><button class="btn primary" data-a="save">저장</button></div>`,
    onMount: ({ el, close }) => {
      const rows = el.querySelector('#dttRows');
      const draw = () => {
        rows.innerHTML = list.map((p, i) => `<div class="dttrow">
          <input type="number" value="${p.no}" data-i="${i}" data-f="no" class="ttin" style="width:52px" aria-label="교시">
          <input type="time" value="${esc(p.start)}" data-i="${i}" data-f="start" class="ttin" style="width:108px" aria-label="시작">
          <input type="time" value="${esc(p.end)}" data-i="${i}" data-f="end" class="ttin" style="width:108px" aria-label="끝">
          <input type="text" value="${esc(p.subject)}" data-i="${i}" data-f="subject" class="ttin" placeholder="과목" style="flex:1;min-width:0" aria-label="과목">
          <button class="btn sm danger" data-del="${i}" title="이 교시 지우기">✕</button>
        </div>`).join('') || '<div class="small">교시가 없습니다 · [+ 교시 추가]</div>';
        rows.querySelectorAll('.ttin').forEach(inp => {
          inp.oninput = () => {
            const i = Number(inp.dataset.i), f = inp.dataset.f;
            list[i][f] = f === 'no' ? Number(inp.value) : inp.value;
          };
        });
        rows.querySelectorAll('[data-del]').forEach(b => b.onclick = () => {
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
        app.selPeriod = null;
        touch();
        close();
        toast('기본 시간표로 되돌렸습니다');
      };
      el.querySelector('[data-a=save]').onclick = () => {
        const d = ensureDay(date);
        d.periods = list.map((p, i) => ({ no: i + 1, start: p.start, end: p.end, subject: String(p.subject || '').trim() }));
        d.custom = true;
        d.updatedAt = new Date().toISOString();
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

/* 점심 알레르기 — 급식 탭과 같은 데이터 (어떤 음식 때문인지까지) */
async function paintLunch(root, date) {
  const el = root.querySelector('#lunchAl');
  if (!el) return;
  let month = null;
  try { month = await loadMonth(date.slice(0, 7), { background: false }); } catch (e) { return; }
  if (!el.isConnected || !month) return;
  const day = month.days ? month.days[date] : null;
  const line = lunchAllergyLine(day);
  el.textContent = line ? `⚠ ${line}` : '';
  el.title = line ? `급식 알레르기 — ${line}` : '';
  el.classList.toggle('on', !!line);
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
  return `<div class="penpanel" id="penPanel">
    <div class="prowead">
      <span class="pwho">${isLegacy ? '📓 일지 전체' : `${esc(p.subject || p.no + '교시')} <b>${p.no}교시</b>`}</span>
      <span class="small">${isLegacy ? 'v1.0에서 한 장으로 적어 둔 필기' : '과목은 왼쪽 시간표에서 눌러 바꿉니다'}</span>
    </div>
    ${isLegacy
      ? `<div class="prow"><span class="lifenote">이 날은 시간표가 없어 한 장에 적습니다.</span></div>`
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
  return `<div class="lifepanel" id="lifePanel">
    <div class="liferow">
      <textarea id="lifeInput" aria-label="생활 메모 입력" placeholder="예: 김민준 발표 적극적으로 함 — 이름이 있으면 명렬표 학생 메모에도 함께 남습니다"></textarea>
      <button id="lifeAdd" class="life-add">기록</button>
    </div>
    <div class="lifehead">
      <span class="blk-t">📝 ${esc(shortMD(date))} 생활 메모</span>
      <span class="blk-sub">학생 이름이 들어가면 명렬표 메모와 연결됩니다</span>
      <span class="push"></span>
      <span class="blk-cnt" id="lifeCount">${life.length}개</span>
    </div>
    <div class="lifelist" id="lifeList"></div>
  </div>`;
}

function lifeItemHTML(n) {
  const at = new Date(n.at);
  const stamp = isNaN(at.getTime()) ? '' : `${pad2(at.getMonth() + 1)}/${pad2(at.getDate())} ${pad2(at.getHours())}:${pad2(at.getMinutes())}`;
  const who = n.studentId ? (studentById(n.studentId) || {}) : null;
  const tag = who && who.id ? `<span class="ltag" title="명렬표 ${who.num}번 ${esc(who.name)} 메모에도 남음">${who.num}번 ${esc(who.name)}</span>` : '';
  return `<div class="litem" data-note="${esc(n.id)}"><span class="lt">${stamp}</span><span class="ltx">${esc(n.text)}</span>${tag}<button class="lnx" data-delnote="${esc(n.id)}" title="지우기">✕</button></div>`;
}

/** 오른쪽 카드만 다시 그린다 — 화면 전체 재렌더(일정 재조회)를 피한다 */
function repaintMemo(root, date) {
  const card = root.querySelector('#memoCard');
  if (!card) return;
  if (livePad) { try { livePad.destroy(); } catch (e) { /* 무시 */ } livePad = null; }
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
  const pad = new PenPad(canvas, {
    strokes: strokeSource,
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
      touch({ silent: true });
    }
  });
  livePad = pad;
  app.onCleanup(() => { try { pad.destroy(); } catch (e) { /* 무시 */ } });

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
  };
  pg.addEventListener('input', () => { setPeriodField(date, sel, 'page', pg.value.trim()); syncRow(); touch({ silent: true }); });
  pr.addEventListener('input', () => { setPeriodField(date, sel, 'progress', pr.value.trim()); syncRow(); touch({ silent: true }); });
}

/* ───────── 생활 메모 → 명렬표 학생 메모 ───────── */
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

/** 메모 문장에서 학생 이름 찾기 */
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
  const paint = (newId) => {
    const life = lifeNotesOf(date);
    list.innerHTML = life.length ? life.map(n => lifeItemHTML(n).replace('class="litem"', `class="litem${n.id === newId ? ' new' : ''}"`)).join('')
      : '<div class="empty" style="font-size:12px">아직 적어 둔 생활 메모가 없습니다</div>';
    if (count) count.textContent = life.length + '개';
    if (meta) meta.textContent = life.length + '개';    list.scrollTop = list.scrollHeight;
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
  const add = async () => {
    const text = input.value.trim();
    if (!text) { input.focus(); return; }
    const matches = findNameMatches(text);
    let sid = null;
    let namePicked = '';
    if (matches.length === 1) { sid = matches[0].id; namePicked = matches[0].name; }
    else if (matches.length > 1) {
      sid = await pickStudent(matches[0].name, matches);
      if (sid) namePicked = (studentById(sid) || {}).name || '';
    }
    const n = addLifeNote(date, text, null, sid);
    if (sid) addStudentLifeMemo(sid, text, n.at);
    input.value = '';
    touch();
    paint(n.id);
    const at = new Date(n.at);
    toast(sid
      ? `생활 메모 · ${namePicked} 학생 메모에도 남겼습니다 (${pad2(at.getHours())}:${pad2(at.getMinutes())})`
      : `생활 메모에 기록했습니다 (${pad2(at.getMonth() + 1)}/${pad2(at.getDate())} ${pad2(at.getHours())}:${pad2(at.getMinutes())})`, 'ok');
  };
  root.querySelector('#lifeAdd').onclick = add;
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); add(); } });
}
