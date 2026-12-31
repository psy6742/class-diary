/* ══════════════════════════════════════════════════════════════
   views/work.js — v1.6.1 🗂️ 업무 탭 (상담과 메모 사이)

   왼쪽 : 주말(일~토)까지 다 보이는 업무 달력 + 고른 날의 구글 `업무` 일정·업무 메모
   오른쪽: 업무 보드 — 한 줄 요약 · 필터 칩(전체·선택한 날·안 한 일) · 제목 검색
           · 2열 메모 카드 · 아래 `＋ 새 업무 메모` 막대

   카드나 `＋ 새 업무 메모` 를 누르면 **화면 가득 업무 메모 노트**가 열린다.
     · ⌨️ 글쓰기 — 줄노트 한 장에 타이핑
     · ✏️ 펜(검정·빨강·파랑) · 🖍 형광펜 · 🧽 지우개 · ↶ 실행취소 · 🗑 손글씨 지우기
     · 📷 사진·파일 올리기 — 올린 사진을 배경으로 깔고 그 위에 바로 필기
       (여러 장이면 장마다 따로 필기, 썸네일로 장 전환)
   기록은 학년도 기록(workMemos)에, 첨부 사진·파일 내용은 'workfiles:학년도' 에
   따로 저장해 내보내기·드라이브 백업에 함께 실린다.
   ══════════════════════════════════════════════════════════════ */
import { Y, workMemos, touch, addEvent, eventsOn, loadWorkFiles, workFilesCached, workFilePut, workFileDelete, holidayOn, isVacation } from '../store.js';
import { app } from '../runtime.js';
import { esc, uid, todayISO, pad2, WD, wdName } from '../util.js';
import { openModal, toast, onClick, confirmDlg, openDatePicker } from '../ui.js';
import { PenPad } from '../pen.js';
import { listMonth, listDay, hasCalendar, isConfigured as calConfigured, addToGoogle, eventTimeLabel } from '../gcal.js';

/* 업무 노트 펜 색 — 검정 · 빨강 · 파랑 (형광펜은 노랑 고정) */
const WORK_COLORS = ['#22304A', '#B0463F', '#2B4C8C'];
const HILITE = '#F2CC4A';
const MAX_FILE = 4 * 1024 * 1024;          // 사진이 아닌 파일은 4MB 까지 보관

/* ══════════════════ 작은 도우미 ══════════════════ */
const ymOf = () => app.workYM || todayISO().slice(0, 7);
const selDate = () => app.workDate || todayISO();
const mdLabel = iso => { const p = String(iso).split('-'); return `${Number(p[1])}월 ${Number(p[2])}일`; };
const wdLabel = iso => `${wdName(iso)}요일`;

/** 업무 메모 한 줄 — 고정 먼저, 그 다음 날짜 늦은 것, 그 다음 고친 것 */
function workList() {
  return workMemos().slice().sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0)
    || String(b.date || '').localeCompare(String(a.date || ''))
    || String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')));
}
const memosOn = date => workMemos().filter(m => m.date === date);
const monthMemos = ym => workMemos().filter(m => String(m.date || '').startsWith(ym));

function filteredList() {
  const q = String(app.workQuery || '').trim();
  const sel = selDate();
  return workList().filter(m => {
    if (app.workFilter === 'day' && m.date !== sel) return false;
    if (app.workFilter === 'todo' && m.done) return false;
    if (q && !(String(m.title || '').includes(q) || String(m.body || '').includes(q))) return false;
    return true;
  });
}

/** 구글 캘린더 중 업무 탭에 보이는 것 — 학사일정 + 업무 (v1.8.0 — 달력 탭은 학사일정만, 업무 탭은 둘 다) */
const isWorkEvent = ev => String(ev.calendarName || '') === '업무';
const isWorkTabEvent = ev => String(ev.calendarName || '') === '업무' || String(ev.calendarName || '') === '학사일정';

/** v1.8.1 — 업무 달력은 학사일정 / 업무(구글 업무 캘린더) / 메모 3종만 — 키워드 자동 분류(회의·점검·연구연수·보고·행사) 삭제 */
function kindOf(ev) {
  const cal = typeof ev === 'string' ? ev : String((ev && ev.calendarName) || '');
  return cal === '학사일정' ? 'school' : 'work';
}

/* 손글씨 획 → SVG (미니 미리보기용, 0~1 좌표를 1000 칸으로 옮긴다) */
const INK_OK = /^[#0-9a-zA-Z(),.%\s-]*$/;
function inkColor(c) { const v = String(c || WORK_COLORS[0]); return INK_OK.test(v) ? v : WORK_COLORS[0]; }
function inkSVG(strokes, cls = '') {
  const list = Array.isArray(strokes) ? strokes : [];
  if (!list.length) return '';
  const body = list.map(s => {
    const pts = Array.isArray(s && s.points) ? s.points.filter(p => p && isFinite(p[0]) && isFinite(p[1])) : [];
    if (!pts.length) return '';
    const w = Math.max(1.2, (Number(s.w) || 4.2 / 900) * 1000) * (s.tool === 'highlighter' ? 2.1 : 1);
    const col = inkColor(s.color);
    const op = s.tool === 'highlighter' ? '0.32' : '1';
    const X = p => (Number(p[0]) * 1000).toFixed(1);
    const Y = p => (Number(p[1]) * 1000).toFixed(1);
    if (pts.length === 1) return `<circle cx="${X(pts[0])}" cy="${Y(pts[0])}" r="${(w / 2).toFixed(1)}" fill="${col}" opacity="${op}"/>`;
    let d = `M${X(pts[0])} ${Y(pts[0])}`;
    for (let i = 1; i < pts.length - 1; i++) {
      const c = pts[i], n = pts[i + 1];
      d += `Q${X(c)} ${Y(c)} ${((Number(c[0]) + Number(n[0])) / 2 * 1000).toFixed(1)} ${((Number(c[1]) + Number(n[1])) / 2 * 1000).toFixed(1)}`;
    }
    const last = pts[pts.length - 1];
    d += `L${X(last)} ${Y(last)}`;
    return `<path d="${d}" fill="none" stroke="${col}" stroke-width="${w.toFixed(1)}" stroke-linecap="round" stroke-linejoin="round" opacity="${op}"/>`;
  }).join('');
  return body ? `<svg class="wink-svg ${cls}" viewBox="0 0 1000 1000" preserveAspectRatio="none" focusable="false" aria-hidden="true">${body}</svg>` : '';
}

/* ══════════════════ 화면 ══════════════════ */
export function renderWork(root) {
  const ym = ymOf();
  const sel = selDate();
  const [yy, mm] = ym.split('-').map(Number);
  const list = filteredList();
  const monthCount = monthMemos(ym).length;
  const monthTodo = monthMemos(ym).filter(m => !m.done).length;
  const dayCount = memosOn(sel).length;
  const total = workMemos().length;
  const todoAll = workMemos().filter(m => !m.done).length;

  root.innerHTML = `
    <div class="view workview">
      <section class="card wcalcard">
        <div class="card-hd">
          <h2>📅 업무 달력</h2>
          <span class="gdot${hasCalendar() ? '' : ' off'}"><i></i>${hasCalendar() ? '구글 학사일정·업무 연결' : '캘린더 연결 전'}</span>
          <div class="push">
            <button class="btn sm soft" data-nav="-1" aria-label="지난달">‹</button>
            <b class="wcalmonth">${yy}년 ${mm}월</b>
            <button class="btn sm soft" data-nav="1" aria-label="다음달">›</button>
            <button class="btn sm soft" data-gotoday="1">오늘</button>
          </div>
        </div>
        <div class="card-bd">
          <!-- v1.8.3 — 업무 달력 셀·헤더·칩·테두리·여백·글씨를 ‘달력 → 월간보기’(mc14)와 같은 스타일로 통일 -->
          <div class="mdow wcal7mdow">${WD.map((w, i) => `<span class="${i === 0 ? 'sun' : i === 6 ? 'sat' : ''}">${w}</span>`).join('')}</div>
          <div class="month-grid mc14 wcal7" id="wcalGrid" style="--rows:${calRows(ym)}">${calCellsHTML(ym, sel)}</div>
          <div class="legend mc-legend wcal-legend">
            <span><i class="lgc school"></i>학사일정</span>
            <span><i class="lgc work"></i>업무 (구글 업무 캘린더)</span>
            <span><i class="lgc memo"></i>✎ 메모</span>
          </div>
        </div>
      </section>

      <section class="card wdaycard">
        <div class="card-hd">
          <h2>🗓️ <span data-daytitle>${mdLabel(sel)}</span> <span class="wdchip">${wdLabel(sel)}</span></h2>
          <div class="push"><button class="btn sm" data-addev="1">+ 구글 업무 일정 추가</button></div>
        </div>
        <div class="card-bd">
          <div class="daysub">구글 캘린더 › 학사일정 · 업무 · 이 날 일정과 메모</div>
          <div class="wevlist" data-dayevents><div class="wevempty">불러오는 중…</div></div>
          <div class="dayfoot"><span>✎ 이 달 업무 메모 <b>${monthCount}</b>건</span><span>·</span><span>안 한 일 <b>${monthTodo}</b>건</span></div>
        </div>
      </section>

      <section class="card wboardcard">
        <div class="card-hd">
          <div class="r1">
            <h2>🗂️ 업무 보드</h2>
            <span class="wsub"><b>${mdLabel(sel)}</b> ${wdLabel(sel)} · 업무 <b data-daysum>0</b> · 메모 <b>${dayCount}</b></span>
            <div class="push"><button class="btn primary sm" data-new="1">＋ 새 업무 메모</button></div>
          </div>
          <div class="r2">
            <button class="chip${app.workFilter === 'all' ? ' on' : ''}" data-filter="all">전체 <span class="n">${total}</span></button>
            <button class="chip${app.workFilter === 'day' ? ' on' : ''}" data-filter="day">${mdLabel(sel)} <span class="n">${dayCount}</span></button>
            <button class="chip${app.workFilter === 'todo' ? ' on' : ''}" data-filter="todo">안 한 일 <span class="n">${todoAll}</span></button>
            <input type="text" class="wsearch" id="wq" value="${esc(app.workQuery || '')}" placeholder="제목 검색" aria-label="업무 메모 제목 검색">
          </div>
        </div>
        <div class="card-bd">
          ${list.length
      ? `<div class="wboard-grid">${list.map(cardHTML).join('')}</div>`
      : emptyHTML()}
        </div>
      </section>
    </div>`;

  wire(root);
  paintCalendarEvents(root, ym);
  paintDayEvents(root, sel);
  paintMiniImages(root);
  /* 드라이브 백업이 화면을 떠날 때 첨부까지 그대로 보낼 수 있게 미리 올려 둔다 */
  if (!workFilesCached()) loadWorkFiles().then(() => paintMiniImages(root)).catch(() => { });
}

/* ───────── 달력 ───────── */
function calRows(ym) {
  const [y, m] = ym.split('-').map(Number);
  const first = new Date(y, m - 1, 1).getDay();
  const days = new Date(y, m, 0).getDate();
  return Math.ceil((first + days) / 7);
}

/* v1.8.3 — 업무 달력 칸: 월간보기(mday/mev)와 같은 모양. 구글 일정은 뒤에 도착하면 같은 칸에 합쳐 그린다 */
function workChipData(iso, gcList) {
  const chips = [];
  (gcList || []).forEach(ev => {
    const sch = String(ev.calendarName || '') === '학사일정';
    chips.push({ cls: sch ? 'school' : 'work', plain: String(ev.title || ''), title: `${ev.title} · ${ev.calendarName || '업무'} · ${eventTimeLabel(ev)}`, html: esc(ev.title) });
  });
  eventsOn(iso).filter(e => e.kind === 'work' || e.kind === 'school').forEach(e => {
    chips.push({ cls: e.kind === 'school' ? 'school' : 'work', plain: e.title, title: `${e.title} · ${e.kind === 'school' ? '학사일정' : '업무'}${e.time ? ' ' + e.time : ''}`, html: esc(e.title) });
  });
  memosOn(iso).forEach(m => {
    const t = String(m.title || '제목 없음').trim() || '제목 없음';
    chips.push({ cls: m.done ? 'memo done' : 'memo', plain: `✎ ${t}`, title: `${t}${m.done ? ' · 완료' : ''}`, html: `✎ ${esc(t)}` });
  });
  return chips;
}
function workChipsHTML(chips) {
  /* 월간보기와 같은 한도 — 1180은 3줄, 1024 이하는 2줄, 넘치면 ‘+N개’ 한 줄 */
  const maxChips = (typeof window !== 'undefined' && window.innerWidth < 1100) ? 2 : 3;
  const shown = chips.length > maxChips ? chips.slice(0, maxChips - 1) : chips;
  const hiddenN = chips.length - shown.length;
  return shown.map(c => `<span class="mev ${c.cls}" title="${esc(c.title)}">${c.html}</span>`).join('')
    + (hiddenN > 0 ? `<span class="more" title="${esc(chips.slice(shown.length).map(c => c.plain).join(' · '))}">+${hiddenN}개</span>` : '');
}
function calCellsHTML(ym, sel) {
  const [y, m] = ym.split('-').map(Number);
  const first = new Date(y, m - 1, 1).getDay();       // 0 = 일요일
  const cells = [];
  for (let i = first; i > 0; i--) cells.push(isoOfYMD(y, m, 1 - i));
  const days = new Date(y, m, 0).getDate();
  for (let d = 1; d <= days; d++) cells.push(isoOfYMD(y, m, d));
  while (cells.length % 7) {
    const last = cells[cells.length - 1].split('-').map(Number);
    const d = new Date(last[0], last[1] - 1, last[2] + 1);
    cells.push(`${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`);
  }
  const today = todayISO();
  return cells.map(iso => {
    const dow = new Date(iso + 'T00:00:00').getDay();
    const out = iso.slice(0, 7) !== ym;
    const h = out ? null : holidayOn(iso);
    const vac = out ? false : isVacation(iso);
    const badge = h ? `<span class="badge hol">${esc(h.name || '휴')}</span>` : vac ? '<span class="badge vac">방학</span>' : '';
    const chips = workChipData(iso, null);
    const hiddenN = Math.max(0, chips.length - ((typeof window !== 'undefined' && window.innerWidth < 1100) ? 2 : 3));
    return `<button type="button" class="mday wday2${out ? ' out' : ''}${dow === 0 ? ' sun' : dow === 6 ? ' sat' : ''}${iso === today ? ' today' : ''}${iso === sel ? ' sel' : ''}" data-day="${iso}">
      <span class="dn">${Number(iso.slice(8, 10))}${iso === today ? '<span class="pill mint" style="font-size:8px;padding:0 4px">오늘</span>' : ''}</span>
      ${badge}
      <span class="evs" data-evs="${iso}" data-hidden="${hiddenN}">${workChipsHTML(chips)}</span>
    </button>`;
  }).join('');
}
function isoOfYMD(y, m, d) {
  const dt = new Date(y, m - 1, d);
  return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
}

/** 구글 업무 일정을 달력 칸에 합쳐 그린다 (월간보기처럼 칸마다 한도 + `+N개`) */
function paintCalendarEvents(root, ym) {
  if (!hasCalendar()) return;
  const box = root.querySelector('#wcalGrid');
  if (!box) return;
  const my = ++calSeq;
  listMonth(ym).then(r => {
    if (!box.isConnected || my !== calSeq) return;
    if (!r || !r.ok) return;
    const byDate = {};
    (r.events || []).filter(isWorkTabEvent).forEach(ev => {
      const key = String(ev.start || ev.date || '').slice(0, 10);
      if (!key) return;
      (byDate[key] = byDate[key] || []).push(ev);
    });
    Object.keys(byDate).forEach(date => {
      const host = box.querySelector(`.evs[data-evs="${date}"]`);
      if (!host) return;
      const chips = workChipData(date, byDate[date]);
      const maxChips = (typeof window !== 'undefined' && window.innerWidth < 1100) ? 2 : 3;
      host.dataset.hidden = String(Math.max(0, chips.length - maxChips));
      host.innerHTML = workChipsHTML(chips);
    });
  }).catch(() => { });
}
let calSeq = 0;

/* ───────── 고른 날: 구글 업무 일정 + 업무 메모 ───────── */
function paintDayEvents(root, date) {
  const box = root.querySelector('[data-dayevents]');
  const sum = root.querySelector('[data-daysum]');
  if (!box) return;
  const mine = memosOn(date);
  const local = eventsOn(date).filter(e => e.kind === 'work' || e.kind === 'school');

  const memoHTML = mine.map(m => `<div class="wmlink${m.done ? ' done' : ''}" data-openmemo="${m.id}" role="button" tabindex="0" title="눌러서 열기">
      <span class="ic">✎</span><span class="t">${esc(m.title || '제목 없음')}</span>
      <span class="st">${m.done ? '완료' : '메모'}</span></div>`).join('');
  const localHTML = local.map(e => `<div class="wevrow local ${e.kind}"><i class="bar"></i>
      <div class="tx"><div class="t">${esc(e.title)}</div><div class="m">${esc(e.time || '종일')}${e.desc ? ' · ' + esc(e.desc) : ''}</div></div>
      <span class="g">${e.kind === 'school' ? '학사일정' : '업무'}</span></div>`).join('');

  const draw = (gcList) => {
    if (!box.isConnected) return;
    const gcHTML = gcList.length
      ? gcList.map(ev => `<div class="wevrow ${kindOf(ev)} ${String(ev.calendarName) === '학사일정' ? 'sch' : ''}"><i class="bar"></i>
          <div class="tx"><div class="t">${esc(ev.title)}</div><div class="m">${esc(eventTimeLabel(ev) || '종일')}</div></div>
          <span class="g">구글 · ${esc(ev.calendarName || '업무')}</span></div>`).join('')
      : `<div class="wevrow none"><i class="bar"></i><div class="tx"><div class="t">구글 학사일정·업무 일정 없음</div><div class="m">+ 구글 업무 일정 추가로 등록할 수 있어요</div></div></div>`;
    box.innerHTML = gcHTML + localHTML + memoHTML;
    if (sum) sum.textContent = String(gcList.length + local.length);
    box.querySelectorAll('[data-openmemo]').forEach(el => {
      el.onclick = () => openWorkEditor(workMemos().find(x => x.id === el.dataset.openmemo));
    });
  };

  draw([]);
  if (!hasCalendar()) return;
  const my = ++daySeq;
  listDay(date).then(r => {
    if (!box.isConnected || my !== daySeq) return;
    draw(r && r.ok ? (r.events || []).filter(isWorkTabEvent) : []);
  }).catch(() => { });
}
let daySeq = 0;

/* ───────── 업무 메모 카드 ───────── */
function cardHTML(m) {
  const atts = Array.isArray(m.attachments) ? m.attachments : [];
  const inkN = atts.reduce((n, a) => n + ((a.strokes || []).length ? 1 : 0), 0) + ((m.strokes || []).length ? 1 : 0);
  return `<article class="wcard${m.done ? ' done' : ''}${m.pinned ? ' pinned' : ''}" data-mid="${m.id}" title="눌러서 고치기">
    <div class="wchd">
      <button type="button" class="wchk" data-done="${m.id}" aria-label="${m.done ? '완료 취소' : '완료 체크'}" aria-pressed="${m.done ? 'true' : 'false'}">✓</button>
      <div class="wt">${esc(m.title || '제목 없음')}</div>
      ${m.pinned ? '<span class="wpin" title="고정">📌</span>' : ''}
    </div>
    <div class="wmeta">
      <span class="wdate">${m.date ? esc(mdLabel(m.date)) + ' (' + esc(wdName(m.date)) + ')' : '날짜 없음'}</span>
      ${m.done ? '<span class="tag done">✓ 완료</span>' : ''}
      ${atts.length ? `<span class="tag">📷 ${atts.length}</span>` : ''}
      ${inkN ? '<span class="tag ink">✏️ 손글씨</span>' : ''}
    </div>
    ${miniHTML(m)}
  </article>`;
}

function miniHTML(m) {
  const atts = Array.isArray(m.attachments) ? m.attachments : [];
  const first = atts[0];
  if (first) {
    return `<div class="wmini how-att">
      <img alt="" data-file="${first.id}" hidden>
      <span class="fic">${first.kind === 'image' ? '🗂' : '📄'}</span>
      ${inkSVG(first.strokes)}
      ${atts.length > 1 ? `<span class="wmini-n">+${atts.length - 1}</span>` : ''}
    </div>`;
  }
  const body = String(m.body || '').trim();
  const strokes = Array.isArray(m.strokes) ? m.strokes : [];
  if (!body && !strokes.length) return `<div class="wmini how-empty">내용 없음</div>`;
  return `<div class="wmini how-note">
    <div class="wmini-tx">${esc(body.slice(0, 160))}</div>
    ${inkSVG(strokes)}
  </div>`;
}

/** 카드 미니 미리보기의 사진 — 업무 사진·파일 저장소에서 채운다 */
function paintMiniImages(root) {
  const imgs = [...root.querySelectorAll('.wmini img[data-file]')];
  if (!imgs.length) return;
  const apply = (map) => {
    imgs.forEach(img => {
      const got = map && map[img.dataset.file];
      if (got && got.data && got.kind !== 'file') {
        img.src = got.data;
        img.hidden = false;
        const ph = img.parentElement.querySelector('.fic');
        if (ph) ph.hidden = true;
      }
    });
  };
  const cached = workFilesCached();
  if (cached) apply(cached);
  else loadWorkFiles().then(apply).catch(() => { });
}

function emptyHTML() {
  const q = String(app.workQuery || '').trim();
  const sel = selDate();
  const msg = q ? '찾는 업무 메모가 없습니다'
    : app.workFilter === 'day' ? `${mdLabel(sel)}에 적은 업무 메모가 없습니다`
      : app.workFilter === 'todo' ? '안 한 일이 없습니다 — 모두 끝냈어요'
        : '아직 업무 메모가 없습니다';
  return `<div class="wboard-empty">
    <div style="font-size:28px">🗂️</div>
    <div class="t">${esc(msg)}</div>
    <div class="s">${q ? '다른 낱말로 찾아보세요.' : '`＋ 새 업무 메모` 로 적어 두면 달력에도 ✎ 표시가 붙습니다.'}</div>
  </div>`;
}

/* ───────── 클릭·검색 ───────── */
function wire(root) {
  onClick(root, '[data-nav]', (e, b) => {
    const [y, m] = ymOf().split('-').map(Number);
    const d = new Date(y, m - 1 + Number(b.dataset.nav), 1);
    app.workYM = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
    app.render();
  });
  onClick(root, '[data-gotoday]', () => {
    app.workDate = todayISO();
    app.workYM = todayISO().slice(0, 7);
    app.render();
  });
  onClick(root, '[data-day]', (e, b) => {
    const iso = b.dataset.day;
    app.workDate = iso;
    app.workYM = iso.slice(0, 7);          // 다른 달 칸을 누르면 그 달로 넘어간다
    app.render();
  });
  onClick(root, '[data-filter]', (e, b) => { app.workFilter = b.dataset.filter; app.render(); });
  onClick(root, '[data-new]', () => openWorkEditor(null, { date: selDate() }));
  onClick(root, '[data-addev]', () => openAddWorkEvent(selDate()));
  onClick(root, '[data-done]', (e, b) => {
    e.stopPropagation();
    const m = workMemos().find(x => x.id === b.dataset.done);
    if (!m) return;
    m.done = !m.done;
    m.updatedAt = new Date().toISOString();
    touch();
    toast(m.done ? '완료로 표시했습니다' : '완료를 풀었습니다');
  });
  root.querySelectorAll('.wcard[data-mid]').forEach(el => {
    el.addEventListener('click', ev => {
      if (ev.target.closest('button')) return;
      openWorkEditor(workMemos().find(m => m.id === el.dataset.mid));
    });
  });

  const q = root.querySelector('#wq');
  if (q) {
    q.addEventListener('input', () => {
      app.workQuery = q.value;
      clearTimeout(q._t);
      q._t = setTimeout(() => {
        const v = q.value;
        app.render();
        const n = document.querySelector('#wq');
        if (n) { n.focus(); n.setSelectionRange(v.length, v.length); }
      }, 320);
    });
  }
}

/* ══════════════════ 화면 가득 업무 메모 노트 ══════════════════ */
function openWorkEditor(memo, opts = {}) {
  const isNew = !memo;
  const m = memo || {
    title: '', body: '', date: opts.date || selDate(), pinned: false, done: false,
    strokes: [], attachments: [],
  };
  let dateIso = String(m.date || '');
  let pinned = !!m.pinned;
  const atts = JSON.parse(JSON.stringify(Array.isArray(m.attachments) ? m.attachments : []));
  const dataCache = {};              // 첨부 id → data URL (지금 화면에 보여 줄 것)
  const addedIds = new Set();        // 새로 올린 첨부 — 저장하지 않고 닫으면 지운다
  const removedIds = new Set();      // 저장할 때 지울 첨부
  let cur = 'text';                  // 'text' | 첨부 index
  let mode = 'type';
  let textPad = null, imgPad = null;
  let penColor = WORK_COLORS[0];

  openModal({
    key: 'work-form',
    title: isNew ? '새 업무 메모' : '업무 메모 고치기',
    size: 'memo-full work-full',
    titleHtml: `<div class="mf-top">
      <input type="text" id="w-title" class="mf-title" value="${esc(m.title || '')}" placeholder="업무 메모 제목" aria-label="업무 메모 제목">
      <button type="button" class="mf-date" id="w-date" title="날짜 연결 (선택)"><span>📅</span><b id="w-dateTx"></b></button>
      <button type="button" class="mf-pin${pinned ? ' on' : ''}" id="w-pin" aria-pressed="${pinned ? 'true' : 'false'}" title="목록 맨 위에 고정">📌<span>고정</span></button>
      <span class="push"></span>
      ${isNew ? '' : '<button type="button" class="btn soft mf-btn" data-a="del">삭제</button>'}
      <button type="button" class="btn soft mf-btn" data-a="cancel">취소</button>
      <button type="button" class="btn primary mf-btn" data-a="save">저장</button>
    </div>`,
    body: `
      <div class="wnote">
        <div class="mnote-tools wtools" id="wTools" role="toolbar" aria-label="업무 메모 도구">
          <button type="button" class="tool on" data-mode="type" aria-pressed="true">⌨️ 글쓰기</button>
          <button type="button" class="tool" data-mode="pen" aria-pressed="false">✏️ 펜</button>
          <button type="button" class="tool" data-mode="highlighter" aria-pressed="false">🖍 형광펜</button>
          <button type="button" class="tool" data-mode="eraser" aria-pressed="false">🧽 지우개</button>
          <span class="tb-sep"></span>
          <div class="dots">${WORK_COLORS.map((cl, i) => `<button type="button" class="d${i === 0 ? ' sel' : ''}" data-color="${cl}" style="background:${cl}" title="펜 색 ${i + 1}" aria-label="펜 색 ${i + 1}"></button>`).join('')}</div>
          <span class="tb-sep"></span>
          <button type="button" class="tool" id="wUndo" title="마지막 획 지우기">↶ 실행취소</button>
          <button type="button" class="tool" id="wClear" title="이 장의 손글씨만 지우기">🗑 손글씨 지우기</button>
          <span class="tb-sep"></span>
          <button type="button" class="tool" id="wPick">📷 사진·파일 올리기</button>
          <span class="tb-right"><span class="mnote-hint" id="wHint"></span></span>
        </div>
        <div class="wstrip" id="wStrip"></div>
        <div class="wstage" id="wStage" data-mode="type">
          <div class="wpage wtext" id="wTextPage">
            <canvas id="wTextPad"></canvas>
            <textarea id="wBody" spellcheck="false" aria-label="업무 메모 내용" placeholder="여기에 바로 적으세요 — 같은 노트에 타이핑과 손글씨를 함께 남길 수 있어요">${esc(m.body || '')}</textarea>
          </div>
          <div class="wpage wimg" id="wImgPage" hidden>
            <img id="wImg" alt="" hidden>
            <div class="wfileph" id="wFilePh" hidden><b></b><span>이 파일은 펜으로 표시해 두고, 원본은 기록에 함께 보관됩니다</span></div>
            <canvas id="wImgPad"></canvas>
          </div>
        </div>
      </div>
      <input type="file" id="wFile" multiple hidden>`,
    onMount: ({ el, close }) => {
      const stage = el.querySelector('#wStage');
      const textPage = el.querySelector('#wTextPage');
      const imgPage = el.querySelector('#wImgPage');
      const bodyEl = el.querySelector('#wBody');
      const titleEl = el.querySelector('#w-title');
      const hintEl = el.querySelector('#wHint');
      const strip = el.querySelector('#wStrip');
      const imgEl = el.querySelector('#wImg');
      const phEl = el.querySelector('#wFilePh');
      const fileEl = el.querySelector('#wFile');

      const dateTx = el.querySelector('#w-dateTx');
      const paintDate = () => {
        dateTx.textContent = dateIso ? `${mdLabel(dateIso)} (${wdName(dateIso)})` : '날짜 없음';
        el.querySelector('#w-date').classList.toggle('off', !dateIso);
      };
      paintDate();

      /* ── 손글씨 판 ── */
      textPad = new PenPad(el.querySelector('#wTextPad'), {
        strokes: Array.isArray(m.strokes) ? m.strokes : [], color: penColor, tool: 'pen',
      });
      const padOf = () => (cur === 'text' ? textPad : imgPad);

      const HINTS = {
        type: '⌨️ 글쓰는 중 — 손글씨는 ✏️ 펜, 사진 위 필기는 사진을 고르세요',
        pen: '✏️ 펜 — 검정·빨강·파랑, 형광펜은 🖍',
        highlighter: '🖍 형광펜 — 중요한 줄 위를 그어 두세요',
        eraser: '🧽 지우개 — 문지른 획을 지워요',
      };
      const applyMode = () => {
        stage.dataset.mode = mode;
        el.querySelectorAll('#wTools [data-mode]').forEach(b => {
          const on = b.dataset.mode === mode;
          b.classList.toggle('on', on);
          b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        el.querySelectorAll('#wTools [data-color]').forEach(b => b.classList.toggle('sel', b.dataset.color === penColor && mode === 'pen'));
        const pad = padOf();
        if (pad) {
          /* 색을 먼저 넣고 도구를 고른다 — PenPad.setColor 는 지우개 상태를 펜으로 되돌린다 */
          pad.setColor(mode === 'highlighter' ? HILITE : penColor);
          pad.setTool(mode === 'type' ? 'pen' : mode);
        }
        hintEl.textContent = cur === 'text' ? HINTS[mode] : (mode === 'type' ? HINTS.pen : HINTS[mode]);
        if (mode !== 'type') bodyEl.blur();
      };
      const setMode = (next) => { mode = next; applyMode(); };

      /* ── 장(페이지) 전환: 글 노트 ↔ 첨부 사진 ── */
      function selectPage(target) {
        if (cur !== 'text' && imgPad && atts[cur]) atts[cur].strokes = imgPad.getStrokes();
        cur = target;
        const isText = target === 'text';
        textPage.hidden = !isText;
        imgPage.hidden = isText;
        if (imgPad) { try { imgPad.destroy(); } catch (e) { /* 무시 */ } imgPad = null; }
        if (!isText) {
          const att = atts[target];
          const src = dataCache[att.id];
          const canShow = att.kind === 'image' && src;
          imgEl.hidden = !canShow;
          if (canShow) imgEl.src = src;
          phEl.hidden = !!canShow;
          if (!canShow) phEl.querySelector('b').textContent = att.name || '파일';
          fitImgPage();
          imgPad = new PenPad(el.querySelector('#wImgPad'), {
            strokes: att.strokes || [], color: penColor, tool: 'pen',
          });
          /* 판 크기가 그대로면 PenPad 가 다시 그리지 않는다 — 앞 장의 획이 남아 보이지 않게 한 번 지운다 */
          imgPad.redraw();
          if (mode === 'type') mode = 'pen';
        }
        drawStrip();
        applyMode();
      }

      /* 사진 페이지를 지금 보이는 칸에 꼭 맞춰(비율 유지) 캔버스와 사진을 겹친다 */
      function fitImgPage() {
        const att = atts[cur];
        if (!att) return;
        const cw = stage.clientWidth, ch = stage.clientHeight;
        if (!cw || !ch) return;
        const ar = (att.w && att.h) ? (att.w / att.h) : 0.707;   // 파일이면 A4 세로 비율
        let w = cw, h = w / ar;
        if (h > ch) { h = ch; w = h * ar; }
        imgPage.style.width = Math.max(120, Math.floor(w)) + 'px';
        imgPage.style.height = Math.max(120, Math.floor(h)) + 'px';
      }

      /* ── 첨부 줄(썸네일) ── */
      function drawStrip() {
        strip.innerHTML = `<button type="button" class="wtab${cur === 'text' ? ' on' : ''}" data-page="text">⌨️ 글</button>`
          + atts.map((a, i) => {
            const src = dataCache[a.id];
            return `<div class="wthumb${cur === i ? ' on' : ''}" data-page="${i}" role="button" tabindex="0" title="${esc(a.name || '첨부')}">
              ${a.kind === 'image' && src ? `<img src="${src}" alt="">` : `<span class="fic">${a.kind === 'image' ? '🖼' : '📄'}</span>`}
              <i class="n">${i + 1}</i>
              <button type="button" class="x" data-rm="${i}" title="이 장 빼기" aria-label="이 장 빼기">✕</button>
            </div>`;
          }).join('');
        strip.querySelectorAll('[data-page]').forEach(btn => {
          btn.onclick = (ev) => {
            if (ev.target.closest('[data-rm]')) return;
            const p = btn.dataset.page;
            selectPage(p === 'text' ? 'text' : Number(p));
          };
        });
        strip.querySelectorAll('[data-rm]').forEach(btn => {
          btn.onclick = async (ev) => {
            ev.stopPropagation();
            const i = Number(btn.dataset.rm);
            const att = atts[i];
            if (!att) return;
            if (!(await confirmDlg('이 장을 뺄까요?<br><span style="color:#8D8878">이 장에 그린 손글씨도 함께 빠집니다.</span>', { ok: '빼기', danger: true }))) return;
            if (addedIds.has(att.id)) { addedIds.delete(att.id); workFileDelete(att.id); }
            else removedIds.add(att.id);
            delete dataCache[att.id];
            atts.splice(i, 1);
            if (cur !== 'text' && Number(cur) >= atts.length) selectPage(atts.length ? atts.length - 1 : 'text');
            else if (cur === i) selectPage('text');
            else { if (cur !== 'text' && Number(cur) > i) cur = Number(cur) - 1; drawStrip(); }
          };
        });
      }

      /* ── 파일 올리기 ── */
      el.querySelector('#wPick').onclick = () => fileEl.click();
      fileEl.addEventListener('change', async ev => {
        const files = [...(ev.target.files || [])];
        ev.target.value = '';
        for (const f of files) {
          try {
            const made = await fileToWork(f);
            const id = uid('wf');
            const at = new Date().toISOString();
            dataCache[id] = made.data;
            await workFilePut(id, { data: made.data, name: made.name, kind: made.kind, w: made.w, h: made.h, at });
            addedIds.add(id);
            atts.push({ id, name: made.name, kind: made.kind, w: made.w, h: made.h, strokes: [] });
            selectPage(atts.length - 1);
            toast(made.kind === 'image' ? '사진을 올렸습니다 — 사진 위에 바로 필기하세요' : '파일을 올렸습니다', 'ok');
          } catch (err) {
            toast(err.message || '파일을 붙이지 못했습니다', 'err');
          }
        }
      });

      /* ── 도구 ── */
      el.querySelectorAll('#wTools [data-mode]').forEach(b => b.onclick = () => {
        if (cur !== 'text' && b.dataset.mode === 'type') { selectPage('text'); setMode('type'); return; }
        setMode(b.dataset.mode);
      });
      el.querySelectorAll('#wTools [data-color]').forEach(b => b.onclick = () => {
        penColor = b.dataset.color;
        setMode('pen');
      });
      el.querySelector('#wUndo').onclick = () => { const pad = padOf(); if (pad) pad.undo(); };
      el.querySelector('#wClear').onclick = async () => {
        const pad = padOf();
        if (!pad) return;
        if (pad.isEmpty()) { toast('지울 손글씨가 없습니다'); return; }
        const ok = await confirmDlg('이 장의 손글씨를 모두 지울까요?<br><span style="color:#8D8878">타이핑한 글과 사진은 그대로 남습니다.</span>', { ok: '손글씨 지우기', danger: true });
        if (!ok) return;
        pad.clear();
      };
      el.querySelector('#w-pin').onclick = () => {
        pinned = !pinned;
        const b = el.querySelector('#w-pin');
        b.classList.toggle('on', pinned);
        b.setAttribute('aria-pressed', pinned ? 'true' : 'false');
      };
      el.querySelector('#w-date').onclick = () => {
        openDatePicker({
          value: dateIso, title: '업무 메모 날짜', hint: '날짜를 비우면 달력에 ✎ 표시가 붙지 않습니다',
          onPick: v => { dateIso = v; paintDate(); },
          onClear: () => { dateIso = ''; paintDate(); },
        });
      };
      titleEl.addEventListener('keydown', e => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        setMode('type');
      });

      /* ── 저장·삭제·취소 ── */
      const saveBtn = el.querySelector('[data-a=save]');
      saveBtn.onclick = () => {
        if (saveBtn.dataset.busy === '1') return;
        const title = titleEl.value.trim();
        const body = bodyEl.value.trim();
        if (cur !== 'text' && imgPad && atts[cur]) atts[cur].strokes = imgPad.getStrokes();
        const strokes = textPad ? textPad.getStrokes() : [];
        const attachments = atts.map(a => ({
          id: a.id, name: a.name || '첨부', kind: a.kind || 'image',
          w: a.w || 0, h: a.h || 0, strokes: a.strokes || [],
        }));
        const hasInk = strokes.length || attachments.some(a => a.strokes.length);
        if (!title && !body && !hasInk && !attachments.length) {
          toast('제목·내용이나 사진을 남겨 주세요', 'err');
          setMode('type');
          return;
        }
        saveBtn.dataset.busy = '1';
        const now = new Date().toISOString();
        if (isNew) {
          workMemos().push({
            id: uid('wm'), title, body, date: dateIso, pinned, done: false,
            strokes, attachments, createdAt: now, updatedAt: now,
          });
        } else {
          Object.assign(memo, { title, body, date: dateIso, pinned, strokes, attachments, updatedAt: now });
        }
        if (dateIso) { app.workDate = dateIso; app.workYM = dateIso.slice(0, 7); }
        removedIds.forEach(id => workFileDelete(id));
        removedIds.clear();
        addedIds.clear();            // 저장했으니 닫을 때 지우지 않는다
        close();
        touch();
        toast(isNew ? '업무 메모를 저장했습니다' : '업무 메모를 고쳤습니다', 'ok');
      };

      const delBtn = el.querySelector('[data-a=del]');
      if (delBtn) delBtn.onclick = async () => {
        if (!memo) return;
        const ok = await confirmDlg('이 업무 메모를 지울까요?<br><span style="color:#8D8878">올린 사진과 손글씨도 함께 지워집니다.</span>', { ok: '삭제', danger: true });
        if (!ok) return;
        Y().workMemos = workMemos().filter(x => x.id !== memo.id);
        for (const a of (memo.attachments || [])) workFileDelete(a.id);
        addedIds.clear();
        close();
        touch();
        toast('업무 메모를 지웠습니다');
      };

      el.querySelector('[data-a=cancel]').onclick = () => close();

      /* 사진이 있으면 그 사진부터 보여 준다 (없으면 줄노트) */
      const warm = workFilesCached();
      const start = () => {
        drawStrip();
        if (atts.length) selectPage(0); else selectPage('text');
      };
      if (warm) {
        atts.forEach(a => { if (warm[a.id] && warm[a.id].data) dataCache[a.id] = warm[a.id].data; });
        start();
      } else {
        loadWorkFiles().then(map => {
          atts.forEach(a => { if (map[a.id] && map[a.id].data) dataCache[a.id] = map[a.id].data; });
          if (el.isConnected) start();
        }).catch(start);
        start();
      }

      /* 창 크기가 바뀌면(화면 돌리기 포함) 사진 페이지를 다시 맞춘다 */
      const ro = new ResizeObserver(() => { if (cur !== 'text') fitImgPage(); });
      ro.observe(stage);

      app.onCleanup(() => {
        try { ro.disconnect(); } catch (e) { /* 무시 */ }
        if (textPad) { textPad.destroy(); textPad = null; }
        if (imgPad) { imgPad.destroy(); imgPad = null; }
      });
    },
    /* 어떤 방식으로 닫히든(Esc·취소·저장·삭제) 판을 정리하고, 저장하지 않은 첨부는 지운다 */
    onClose: () => {
      if (textPad) { try { textPad.destroy(); } catch (e) { /* 무시 */ } textPad = null; }
      if (imgPad) { try { imgPad.destroy(); } catch (e) { /* 무시 */ } imgPad = null; }
      addedIds.forEach(id => workFileDelete(id));
      addedIds.clear();
    }
  });
}

/* 사진은 1400px 로 줄여 JPEG 로, 그 밖의 파일은 4MB 까지 그대로 보관 */
function fileToWork(file) {
  const name = String(file.name || '파일').slice(0, 80);
  if (/^image\//.test(file.type || '')) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        try {
          const MAX = 1400;
          const sc = Math.min(1, MAX / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
          const w = Math.max(1, Math.round((img.naturalWidth || 1) * sc));
          const h = Math.max(1, Math.round((img.naturalHeight || 1) * sc));
          const cv = document.createElement('canvas');
          cv.width = w; cv.height = h;
          cv.getContext('2d').drawImage(img, 0, 0, w, h);
          const data = cv.toDataURL('image/jpeg', 0.82);
          URL.revokeObjectURL(url);
          resolve({ data, w, h, kind: 'image', name });
        } catch (err) { URL.revokeObjectURL(url); reject(err); }
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('사진을 읽지 못했습니다 (HEIC 등은 저장할 수 없어요)')); };
      img.src = url;
    });
  }
  if (file.size > MAX_FILE) return Promise.reject(new Error('파일이 너무 큽니다 — 사진은 자동으로 줄지만, 다른 파일은 4MB까지 보관합니다'));
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve({ data: String(fr.result || ''), w: 0, h: 0, kind: 'file', name });
    fr.onerror = () => reject(new Error('파일을 읽지 못했습니다'));
    fr.readAsDataURL(file);
  });
}

/* ══════════════════ + 구글 업무 일정 추가 ══════════════════ */
function openAddWorkEvent(date) {
  const body = `
    <div class="field"><label>일정 이름</label><input type="text" id="wev-title" placeholder="예: 학폭위 회의, 생활기록부 점검"></div>
    <div class="frow three">
      <div class="field"><label>날짜</label><input type="date" id="wev-date" value="${esc(date)}"></div>
      <div class="field"><label>시작</label><input type="time" id="wev-start" value="15:20"></div>
      <div class="field"><label>끝</label><input type="time" id="wev-end"></div>
    </div>
    <div class="field"><label>메모</label><input type="text" id="wev-desc" placeholder="장소·준비물 (선택)"></div>
    <label class="checkline"><input type="checkbox" id="wev-gcal" ${calConfigured() ? 'checked' : 'disabled'}> 구글 캘린더 <b>업무</b>에도 함께 넣기</label>
    <div class="small" style="margin-top:4px">${calConfigured()
      ? '학급일지 업무 일정으로 남고, 체크하면 구글 캘린더 업무에도 들어갑니다.'
      : '구글 캘린더를 연결하면 이 일정이 업무 캘린더에도 들어갑니다.'}</div>`;
  openModal({
    title: '구글 업무 일정 추가', sub: mdLabel(date) + ' ' + wdLabel(date), body, key: 'addWorkEvent',
    footer: `<button class="btn soft" data-a="cancel">취소</button><div class="push"><button class="btn primary" data-a="save">저장</button></div>`,
    onMount: ({ el, close }) => {
      el.querySelector('[data-a=cancel]').onclick = close;
      el.querySelector('[data-a=save]').onclick = async () => {
        const title = el.querySelector('#wev-title').value.trim();
        const d = el.querySelector('#wev-date').value || date;
        const start = el.querySelector('#wev-start').value;
        const end = el.querySelector('#wev-end').value;
        const desc = el.querySelector('#wev-desc').value.trim();
        if (!title) { toast('일정 이름을 적어 주세요', 'err'); return; }
        addEvent({ date: d, title, kind: 'work', time: start, end, desc });
        app.workDate = d;
        app.workYM = d.slice(0, 7);
        close();
        touch();
        toast('업무 일정을 저장했습니다');
        if (el.querySelector('#wev-gcal').checked) {
          const r = await addToGoogle({ title, date: d, start, end, desc, kind: 'work' });
          if (r.ok) toast('구글 캘린더(업무)에도 넣었습니다', 'ok');
          else toast('구글 캘린더에는 넣지 못했습니다 — ' + (r.error || ''), 'err');
        }
      };
    }
  });
}
