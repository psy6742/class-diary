/* ══════════════════════════════════════════════════════════════
   views/seating.js — ⑦ 정보 → 🪑 자리배치도 (v1.5)
   · 3월~2월 탭으로 달마다 자리를 따로 저장한다 (학년도 기준)
   · 기본은 '줄' 배치 — 몇 명씩 짝 · 몇 열 · 몇 줄
     (🪑 학생과 함께 자리 정하기 전체화면에서 정해 확정한 기록이 그대로 보인다)
     · 책상마다 좌석 수가 다를 수 있다(＋/−) · 뺀 책상(×)은 목록에서 빠진다
   · 열·줄 격자만 그리고 '분단' 라벨·외곽 박스는 두지 않는다
   · 🎨 모둠 묶기 — 학생과 함께 자리 정하기에서 묶은 모둠 색 테두리와 '1모둠' 배지가 그대로 보인다
     (모둠은 책상이 아니라 자리 칸마다 — 한 책상 안에서도 왼쪽/오른쪽 자리가 다른 모둠일 수 있다)
   · 모둠(4명씩) / 옛 기록의 분단 배치도 그대로 쓸 수 있다
   · 🧑‍🏫 선생님 시점 — 저장·표시는 교심을 등지고 아이들을 바라보는 방향(180도 반전)
     선생님 시점 — 저장·표시는 교심을 등지고 아이들을 바라보는 방향(180도 반전)
     칠판이 아래, 앞줄이 아래, 1열이 오른쪽, 짝 안의 좌우도 반전
   · 🖨️ 출력용 파일 — A4 가로 한 장짜리 단독 HTML·인쇄/PDF (선생님 시점 그대로)
   · 자리를 누르면 학생 고르기 · 📷 손글씨 사진으로 채우기(이름 줄로 채움)
   ══════════════════════════════════════════════════════════════ */
import { S, Y, students, touch } from '../store.js';
import { app } from '../runtime.js';
import { esc, todayISO } from '../util.js';
import { openModal, toast, onClick } from '../ui.js';
import { openSeatRoom } from './seatroom.js';
import { drawGroupOutlines } from './mooutline.js';
import { currentRotation } from '../layout.js';

const MONTHS = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2];

/** 학년도 기준 3월~2월 → 'YYYY-MM' */
function ymOf(month) {
  const y = month >= 3 ? S.year : S.year + 1;
  return `${y}-${String(month).padStart(2, '0')}`;
}
function monthOfYM(ym) {
  const m = Number(String(ym).slice(5, 7));
  return MONTHS.includes(m) ? m : 12;
}
function currentYM() {
  const t = todayISO().slice(0, 7);
  return MONTHS.map(ymOf).includes(t) ? t : ymOf(12);
}
const clamp = (v, lo, hi, dflt) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : dflt;
};

function capacity(layout, n, st) {
  if (layout === 'rows') return rowsCapacity(st);
  const c = Math.max(1, n || 1);
  return layout === 'divide' ? Math.ceil(c / 3) * 3 : Math.max(24, Math.ceil(c / 4) * 4);   // 모둠은 6모둠(24자리)부터
}

function rowsCapacity(st) {
  let n = 0;
  (st.seatsOf || []).forEach((v, i) => { if (!(st.gone || []).includes(i)) n += v; });
  return Math.max(1, n);
}
function rowsPlaced(st) {
  let n = 0;
  (st.desks || []).forEach((d, i) => { if (!(st.gone || []).includes(i)) n += d.filter(Boolean).length; });
  return n;
}

/** 그 달 자리 기록 — 없으면 번호순으로 한 번 깔아 준다 */
function seatState(ym) {
  const y = Y();
  y.seats = y.seats || {};
  const n = students().length || 1;
  let st = y.seats[ym];
  if (!st || typeof st !== 'object') {
    const layout = app.seatLayout === 'group' || app.seatLayout === 'divide' ? app.seatLayout : 'rows';
    st = y.seats[ym] = { layout, pair: 2, cols: 3, rows: 4, seats: [], filled: false };
  }
  st.layout = st.layout || 'rows';

  if (st.layout === 'rows') {
    st.pair = clamp(st.pair, 1, 4, 2);
    st.cols = clamp(st.cols, 2, 5, 3);
    st.rows = clamp(st.rows, 2, 6, 4);
    const total = st.cols * st.rows;
    if (!Array.isArray(st.seatsOf) || st.seatsOf.length !== total) {
      st.seatsOf = Array.from({ length: total }, (_, i) => (Array.isArray(st.desks) && Array.isArray(st.desks[i]) && st.desks[i].length) || st.pair);
    }
    st.seatsOf = st.seatsOf.map(v => clamp(v, 1, 6, st.pair));
    if (!Array.isArray(st.gone)) st.gone = [];
    st.gone = st.gone.map(Number).filter(i => i >= 0 && i < total);
    // 🎨 모둠 묶기 — 자리 칸별 1~10모둠 (0·빈칸 = 묶지 않음)
    //   ① 새 기록: slotGroups[책상][자리]  ② 옛 기록: groups[책상] 숫자 → 그 책상의 모든 자리에 같은 모둠
    const okG = v => { const g = Number(v); return g >= 1 && g <= 10 ? g : 0; };   // v1.5 — 모둠 2~10개
    const oldGroups = Array.isArray(st.groups) ? st.groups : [];
    st.slotGroups = Array.from({ length: total }, (_, i) => {
      const src = Array.isArray(st.slotGroups) ? st.slotGroups[i] : null;
      return Array.from({ length: st.seatsOf[i] }, (_, k) => okG(Array.isArray(src) ? src[k] : oldGroups[i]));
    });
    // 옛 앱·옛 코드가 읽어도 틀리지 않게 책상 단위 요약도 함께 남긴다 (자리마다 다르면 0)
    st.groups = st.slotGroups.map(a => (a.length && a.every(v => v === a[0]) ? a[0] : 0));
    if (Array.isArray(st.desks) && st.desks.length === total) {
      st.desks = st.desks.map((d, i) => {
        const arr = Array.isArray(d) ? d.slice(0, st.seatsOf[i]) : [];
        while (arr.length < st.seatsOf[i]) arr.push(null);
        return arr;
      });
    } else {
      const seats = Array.isArray(st.seats) ? st.seats : [];
      st.desks = Array.from({ length: total }, (_, i) =>
        Array.from({ length: st.seatsOf[i] }, (_, k) => seats[i * st.pair + k] || null));
    }
    if (!st.filled) {
      const list = students();
      let i = 0;
      st.desks.forEach((d, di) => {
        if (st.gone.includes(di)) return;
        d.forEach((v, k) => { if (i < list.length) d[k] = list[i++].id; });
      });
      st.filled = true;
      if (!st.confirmed) st.auto = true;
      st.seats = toFlatSeats(st);          // 옛 배치·사진 채우기가 같이 볼 수 있게
    }
    return st;
  }

  if (!Array.isArray(st.seats)) st.seats = [];
  const cap = capacity(st.layout, n, st);
  while (st.seats.length < cap) st.seats.push(null);
  if (st.seats.length > cap) st.seats.length = cap;
  if (!st.filled) {
    students().forEach((s, i) => { if (i < cap && !st.seats[i]) st.seats[i] = s.id; });
    st.filled = true;
  }
  return st;
}

/** 줄 배치 기록 → 옛 배치(모둠·분단)의 seats 로 */
function toFlatSeats(st) {
  const out = [];
  (st.desks || []).forEach((d, i) => { if (!(st.gone || []).includes(i)) d.forEach(sid => out.push(sid || null)); });
  return out;
}

function layoutName(st, cap) {
  if (st.layout === 'rows') {
    const extra = (st.seatsOf || []).filter(v => v !== st.pair).length;
    return `${st.pair}명씩 짝 · ${st.cols}열 · ${st.rows}줄${extra ? ` · 한 칸 조절 ${extra}곳` : ''}${st.gone.length ? ` · 책상 ${st.gone.length}개 뺌` : ''}`;
  }
  return st.layout === 'divide' ? '1명씩 · 3열 (옛 배치)' : `${Math.ceil(cap / 4)}모둠`;
}

export function seatingHTML() {
  const ym = app.seatYM || (app.seatYM = currentYM());
  const st = seatState(ym);
  const layout = st.layout;
  const n = students().length;
  const cap = capacity(layout, n, st);
  const month = monthOfYM(ym);
  const placed = layout === 'rows' ? rowsPlaced(st) : st.seats.filter(Boolean).length;

  return `<div class="view v13info v142seat">
    ${seatBar(ym, month, placed, n)}
    <div class="seatwrap">
      <section class="card seatcard">
        <div class="card-hd seatchd">
          <h2>🪑 ${month}월 자리배치도</h2>
          <span class="sub">${layoutName(st, cap)} · ${cap}자리 중 <b>${placed}</b>자리${st.confirmed ? ' · 확정됨' : ''}</span>
          <div class="push"></div>
          <button class="btn primary sm seatroombtn" data-seatroom="1" title="교실 화면에 띄워 학생들과 함께 자리를 정합니다">🪑 학생과 함께 자리 정하기</button>
          <div class="seg soft" id="seatLayoutSeg">
            <button data-seat-layout="rows" class="${layout === 'rows' ? 'on' : ''}">줄</button>
            <button data-seat-layout="group" class="${layout === 'group' ? 'on' : ''}">모둠</button>
            ${layout === 'divide' ? '<button data-seat-layout="divide" class="on" title="예전에 정한 3열 배치">옛 배치</button>' : ''}
          </div>
          <button class="btn sm soft" data-seat-fill="1" title="번호 순서대로 다시 앉히기">↺ 번호순</button>
          <button class="btn sm soft seat-photo" data-seat-photo="1">📷 손글씨 사진</button>
          <button class="btn sm soft seatprintbtn" data-seat-print="1" title="A4 한 장에 꽉 차게 · 이름을 크게 넣은 인쇄/PDF용 파일을 만듭니다">🖨️ 출력용 파일</button>
        </div>
        <div class="card-bd">
          ${layout === 'rows' ? rowsHTML(st, n) : layout === 'divide' ? divideHTML(st, n) : groupHTML(st, n)}
          <div class="seatfront"><span>🧑‍🏫 교실 앞 · 칠판</span><span class="sfhint">선생님 시점 — 1열이 오른쪽 · 앞줄이 아래</span></div>
          <div class="seatnote">자리를 누르면 학생을 고를 수 있습니다 · 달마다 따로 저장됩니다 · <b>🪑 학생과 함께 자리 정하기</b>로 교실 화면에 띄워 학생들과 함께 정할 수 있어요</div>
        </div>
      </section>
    </div>
  </div>`;
}

function seatBar(ym, month, placed, n) {
  return `<div class="daybar seatbar">
    <div class="datetitle">🪑 자리배치도</div>
    <div class="seg" id="infoSeg">
      <button data-iv="info">🔐 비밀번호·계정</button>
      <button data-iv="notice">📋 안내 문구</button>
      <button data-iv="seat" class="on">🪑 자리배치도</button>
    </div>
    <span class="wd">${S.year}학년도</span>
    <div class="seatmonths" id="seatMonths">
      ${MONTHS.map(m => {
    const on = month === m;
    const has = !!(Y().seats && Y().seats[ymOf(m)]);
    return `<button data-seat-month="${m}" class="${on ? 'on' : ''} ${has ? 'has' : ''}" title="${m}월 자리배치${has ? ' · 적어 둠' : ''}">${m}월</button>`;
  }).join('')}
    </div>
    <div class="push"></div>
    <span class="meta">${n}명 · ${placed}자리</span>
  </div>`;
}

function deskHTML(sid, idx, st) {
  const s = sid ? students().find(x => x.id === sid) : null;
  return `<button class="desk ${s ? 'on' : 'empty'}" data-seat="${idx}" title="${s ? `${s.num}번 ${s.name} — 눌러서 바꾸기` : '빈자리 — 눌러서 학생 넣기'}">
    ${s ? `<span class="dn">${s.num}</span><span class="dname">${esc(s.name)}</span>` : '<span class="dempty">＋</span>'}
  </button>`;
}

/* 줄 배치 — 열 × 줄 격자. 책상 하나에 몇 명씩 짝 (책상마다 다를 수 있다)
   🧑‍🏫 교사 시점(180도 반전): 칠판을 등지고 보면 1열이 오른쪽, 앞줄이 아래, 짝 안의 좌우도 반대
   '분단' 라벨·외곽 박스는 두지 않고 책상 격자만 깐다 */
function rowsHTML(st, n) {
  const { pair, cols, rows } = st;
  const colsHtml = [];
  for (let c = cols - 1; c >= 0; c--) {
    const cells = [];
    for (let r = rows - 1; r >= 0; r--) {
      const di = c * rows + r;
      if (st.gone.includes(di)) continue;
      const desk = st.desks[di] || [];
      const ids = desk.filter(Boolean);
      const seats = desk.length;
      // v1.5.1 — 번호는 자리 칸마다. 책상 이름은 그 책상 자리 번호들(11·12)로
      const sNs = (st.slotNums && Array.isArray(st.slotNums[di])) ? st.slotNums[di] : [];
      // 교사 시점이라 자리 칸은 좌우 반전 — 번호 뱃지도 화면에 보이는 순서대로
      const numList = Array.from({ length: seats }, (_, i) => sNs[seats - 1 - i]).filter(v => v != null);
      const num = numList.length ? numList.join('·') : String(di + 1);
      // 자리 칸별 번호 — 빈 자리는 번호가 보인다
      const seatNo = k => (sNs[k] != null ? sNs[k] : null);
      // 자리 칸마다 모둠 — 짝 안에서도 왼쪽 자리 / 오른쪽 자리를 따로 묶을 수 있다
      const gAt = k => ((st.slotGroups && st.slotGroups[di] && st.slotGroups[di][k]) || 0);
      // 자리 수만큼 칸을 나눈다 — 짝 안에서도 좌우 반전(교사 시점). 빈 자리는 번호(없으면 '＋')
      const dcellHTML = k => {
        const sid = desk[k];
        const s = sid ? students().find(x => x.id === sid) : null;
        const g = gAt(k);
        const sn = seatNo(k);
        return `<span class="dcell${s ? '' : ' vac'}${g ? ` mo mo${g}` : ''}">${s
          ? `<span class="dname">${esc(s.name)}</span>`
          : sn != null ? `<span class="dempty2 dseatnum">${sn}</span>` : '<span class="dempty2">＋</span>'}</span>`;
      };
      const cellsHTML = Array.from({ length: seats }, (_, i) => dcellHTML(seats - 1 - i)).join('');
      cells.push(`<button class="desk rowsdesk ${ids.length ? 'on' : 'empty'}" data-seat="${di}" title="자리 ${num} (${seats}자리) — 눌러서 바꾸기">
        <span class="dn">${num}번</span>
        <span class="dnames" data-n="${seats}" style="--n:${seats}">${cellsHTML}</span>
        ${seats !== pair ? `<span class="dtag">${seats}자리</span>` : ''}
      </button>`);
    }
    colsHtml.push(`<div class="ddivide rowsdivide">${cells.join('')}</div>`);
  }
  return `<div class="ddesks" style="grid-template-columns:repeat(${cols},minmax(0,1fr))">${colsHtml.join('')}</div>`;
}

function groupHTML(st, n) {
  const gN = Math.ceil(capacity('group', n) / 4);
  const groups = [];
  for (let g = gN - 1; g >= 0; g--) {                          // 교사 시점 — 모둠도 좌우 반전
    const base = g * 4;
    groups.push(`<div class="dgroup">
      <div class="dglabel">${g + 1}모둠</div>
      <div class="dgrid">${[3, 2, 1, 0].map(k => deskHTML(st.seats[base + k], base + k, st)).join('')}</div>
    </div>`);
  }
  const cols = gN <= 3 ? gN : gN <= 6 ? 3 : 4;
  return `<div class="dgroups" style="grid-template-columns:repeat(${cols},minmax(0,1fr))">${groups.join('')}</div>`;
}

function divideHTML(st, n) {
  const rows = Math.ceil(capacity('divide', n) / 3);
  const cols = [];
  for (let c = 2; c >= 0; c--) {                               // 교사 시점 — 1분단이 오른쪽
    const cells = [];
    for (let r = rows - 1; r >= 0; r--) {                      // 앞줄이 아래
      const idx = r * 3 + c;
      cells.push(deskHTML(st.seats[idx], idx, st));
    }
    cols.push(`<div class="ddivide plaindivide">${cells.join('')}</div>`);
  }
  return `<div class="ddivides">${cols.join('')}</div>`;
}

/* ───────── 동작 ───────── */
export function wireSeating(root) {
  onClick(root, '[data-seat-month]', (e, b) => {
    app.seatYM = ymOf(Number(b.dataset.seatMonth));
    app.render();
  });
  onClick(root, '[data-seatroom]', () => {
    openSeatRoom({ ym: app.seatYM || currentYM(), onClose: () => app.render() });
  });
  onClick(root, '[data-seat-layout]', (e, b) => {
    const ym = app.seatYM || currentYM();
    const st = seatState(ym);
    const layout = b.dataset.seatLayout;
    if (st.layout === layout) return;
    const wasRows = st.layout === 'rows';
    st.layout = layout;
    st.filled = true;
    if (wasRows && layout !== 'rows') st.seats = toFlatSeats(st);   // 줄 배치 → 옛 배치로 옮겨 담기
    const cap = capacity(layout, students().length, st);
    while (st.seats.length < cap) st.seats.push(null);
    if (st.seats.length > cap) st.seats.length = cap;
    app.seatLayout = layout;
    touch({ silent: true });
    app.render();
  });
  onClick(root, '[data-seat-fill]', () => {
    const ym = app.seatYM || currentYM();
    const st = seatState(ym);
    const list = students();
    if (st.layout === 'rows') {
      let i = 0;
      st.desks.forEach((d, di) => {
        if (st.gone.includes(di)) return;
        d.forEach((v, k) => { d[k] = i < list.length ? list[i++].id : null; });
      });
    } else {
      st.seats = st.seats.map(() => null);
      list.forEach((s, i) => { if (i < st.seats.length) st.seats[i] = s.id; });
    }
    touch();
    toast('번호 순서대로 다시 앉혔습니다', 'ok');
  });
  onClick(root, '[data-seat-photo]', () => openPhotoFill(app.seatYM || currentYM()));
  onClick(root, '[data-seat-print]', () => openSeatPrint());
  onClick(root, '[data-seat]', (e, b) => {
    openSeatPicker(app.seatYM || currentYM(), Number(b.dataset.seat));
  });

  // 🎨 모둠 한 덩어리 외곽선 — 화면이 그려진 뒤 · 책상 크기가 바뀔 때마다 다시
  const drawMo = () => {
    const host = root.querySelector('.ddesks');
    if (!host) return null;
    try { return drawGroupOutlines({ host, itemSel: '.dcell', stroke: 4.5, pad: 4, radius: 9, rot: currentRotation() }); }
    catch (e) { console.warn('모둠 외곽선을 그리지 못했습니다', e); return null; }
  };
  requestAnimationFrame(drawMo);
  const onResize = () => requestAnimationFrame(drawMo);
  window.addEventListener('resize', onResize);
  let moObs = null;
  if (typeof ResizeObserver === 'function') {
    moObs = new ResizeObserver(() => requestAnimationFrame(drawMo));
    const host = root.querySelector('.ddesks');
    if (host) moObs.observe(host);
  }
  app.onCleanup(() => {
    window.removeEventListener('resize', onResize);
    if (moObs) { try { moObs.disconnect(); } catch (e) { /* 무시 */ } }
  });
}

/* ══════════════════ 🖨️ 출력용 파일 — A4 가로 한 장 · 교사 시점 ══════════════════ */
const SEAT_PRINT_CSS = `
.fsseat{width:1123px;height:794px;box-sizing:border-box;padding:26px 30px 20px;background:#fff;color:#3A2D1C;
  font-family:'Apple SD Gothic Neo','Pretendard','Noto Sans KR','Malgun Gothic',sans-serif;
  display:flex;flex-direction:column;gap:10px;letter-spacing:-.02em}
.fsseat *{box-sizing:border-box}
.fstop{display:flex;align-items:flex-end;gap:14px;border-bottom:3px solid #3A2D1C;padding-bottom:9px;flex:0 0 auto}
.fscls{font-size:13px;font-weight:800;color:#8A7A5E;margin-bottom:2px}
.fstop h1{margin:0;font-size:30px;font-weight:900;letter-spacing:-.04em;line-height:1.1}
.fsgrid{flex:1 1 auto;min-height:0;display:grid;gap:12px;position:relative}
.fscol{position:relative;display:flex;flex-direction:column;min-height:0;padding:0;border:none;background:none}
.fslabel{position:absolute;left:11px;top:-12px;background:#fff;border:2px solid #E4D6BE;border-radius:999px;
  padding:1px 13px;font-size:12.5px;font-weight:900;color:#6B5636}
.fscells{flex:1 1 auto;min-height:0;display:grid;grid-auto-rows:minmax(0,1fr);gap:9px}
.fsdesk{position:relative;display:flex;align-items:center;justify-content:center;padding:6px 12px;
  border:2px solid #D9C49C;border-radius:12px;background:#FFF9EC;min-height:0}
.fsdesk.empty{border-style:dashed;background:#FDFBF6;border-color:#E8DCC6}
.fsnum{position:absolute;left:8px;top:6px;font-size:12px;font-weight:900;color:#B08A46}
/* 🎨 같은 모둠 책상 = 한 덩어리 외곽선 (mooutline.js 가 그린다) */
.molayer{position:absolute;inset:0;pointer-events:none;z-index:4}
.molayer svg{display:block;width:100%;height:100%;overflow:visible}
.molayer path{fill:none;stroke:var(--mo-c,#3E9C88);stroke-linejoin:round;stroke-linecap:round}
.mo-badge{position:absolute;z-index:2;white-space:nowrap;padding:0 6px;border-radius:6px;line-height:15px;
  font-size:9.5px;font-weight:900;color:#fff;background:var(--mo-c);transform:translateY(-50%);
  box-shadow:0 1px 3px rgba(60,40,10,.45),0 0 0 1.5px #fff}
.fsnames{display:grid;align-self:stretch;width:100%;align-items:stretch;
  grid-template-columns:repeat(var(--n,1),minmax(0,1fr))}
.fscell{display:flex;align-items:center;justify-content:center;min-width:0;padding:0 4px;border-radius:6px}
.fscell.mo{background:var(--mo-bg)}
.fscell + .fscell{border-left:1.5px dashed #E6D2AC}
.fsnames b{font-size:var(--fs,30px);font-weight:900;letter-spacing:-.045em;line-height:1.12}
.fsnames[data-n="2"] .fsempty,
.fsnames[data-n="3"] .fsempty,
.fsnames[data-n="4"] .fsempty,
.fsnames[data-n="5"] .fsempty,
.fsnames[data-n="6"] .fsempty{font-size:11.5px}
.fsempty{font-size:14px;font-weight:800;color:#C9BDA6}
.mo1{--mo-c:#3E9C88;--mo-ln:#9ED6C5;--mo-bg:#E7F6F1}
.mo2{--mo-c:#3F68AE;--mo-ln:#A6C2E8;--mo-bg:#EAF1FA}
.mo3{--mo-c:#C99A22;--mo-ln:#EBD08A;--mo-bg:#FCF4E0}
.mo4{--mo-c:#7C6AAE;--mo-ln:#C9BCE8;--mo-bg:#F2EEFA}
.mo5{--mo-c:#D4598C;--mo-ln:#F0B9D0;--mo-bg:#FCEAF2}
.mo6{--mo-c:#DE7A2E;--mo-ln:#F3C6A0;--mo-bg:#FDF0E5}
.mo7{--mo-c:#1E8E8E;--mo-ln:#8FD2D2;--mo-bg:#E5F5F5}
.mo8{--mo-c:#33507F;--mo-ln:#9DB3D7;--mo-bg:#EAEFF7}
.mo9{--mo-c:#7CAA2A;--mo-ln:#C9E292;--mo-bg:#F1F8E2}
.mo10{--mo-c:#8B5E34;--mo-ln:#D6B894;--mo-bg:#F6EDE3}
.fsfront{flex:0 0 auto;display:flex;align-items:center;gap:12px;padding:9px 16px;border-radius:12px;
  background:#E7F1EA;border:2px solid #C3DACE}
.fschalk{font-size:16px;font-weight:900;color:#2F7D6C;letter-spacing:-.02em}
.fshint{margin-left:auto;font-size:11.5px;font-weight:800;color:#7E9C8C}
@media print{@page{size:A4 landscape;margin:0}html,body{margin:0;padding:0;background:#fff}}
`;

function ensureSeatPrintCss() {
  let st = document.getElementById('seatPrintCss');
  if (!st) {
    st = document.createElement('style');
    st.id = 'seatPrintCss';
    document.head.appendChild(st);
  }
  st.textContent = SEAT_PRINT_CSS;
}

/** 화면에 보이는 자리 기록 → 출력용 열·책상 모델 (모두 교사 시점) */
function printModel() {
  const ym = app.seatYM || currentYM();
  const st = seatState(ym);
  const byId = new Map(students().map(s => [s.id, s]));
  const nm = sid => (byId.get(sid) || {}).name || '';
  const seatNo = sid => (byId.get(sid) || {}).num || '';
  const grp = (di, k) => ((st.slotGroups && st.slotGroups[di] && st.slotGroups[di][k]) || 0);
  const cols = [];
  if (st.layout === 'rows') {
    for (let c = st.cols - 1; c >= 0; c--) {                 // 1열이 오른쪽
      const cells = [];
      for (let r = st.rows - 1; r >= 0; r--) {               // 앞줄이 아래
        const di = c * st.rows + r;
        if (st.gone.includes(di) || !Array.isArray(st.desks[di])) continue;
        const desk = st.desks[di];
        const rev = desk.map((_, k) => desk.length - 1 - k);   // 짝 안의 좌우도 반전
        const pNos = rev.map(k => { const a = st.slotNums && st.slotNums[di]; const v = a ? a[k] : null; return v == null ? null : v; }).filter(v => v != null);
        cells.push({
          num: pNos.length ? pNos.join('·') : String(di + 1),
          groups: rev.map(k => grp(di, k)),
          names: rev.filter(k => desk[k]).map(k => nm(desk[k])),
          slots: rev.map(k => (desk[k] ? nm(desk[k]) : null)),   // 자리 칸 그대로 (빈 칸 = null)
          slotNos: rev.map(k => { const a = st.slotNums && st.slotNums[di]; const v = a ? a[k] : null; return v == null ? null : v; }),
          seats: desk.length,
        });
      }
      cols.push({ cells });
    }
  } else if (st.layout === 'divide') {
    const rows = Math.ceil(st.seats.length / 3);
    for (let c = 2; c >= 0; c--) {
      const cells = [];
      for (let r = rows - 1; r >= 0; r--) {
        const idx = r * 3 + c, sid = st.seats[idx];
        cells.push({ num: sid ? seatNo(sid) : '', groups: [0], names: sid ? [nm(sid)] : [], slots: [sid ? nm(sid) : null], seats: 1 });
      }
      cols.push({ cells });
    }
  } else {
    const gN = Math.ceil(st.seats.length / 4);
    for (let g = gN - 1; g >= 0; g--) {
      const cells = [];
      for (let k = 3; k >= 0; k--) {
        const idx = g * 4 + k, sid = st.seats[idx];
        cells.push({ num: sid ? seatNo(sid) : '', groups: [0], names: sid ? [nm(sid)] : [], slots: [sid ? nm(sid) : null], seats: 1 });
      }
      cols.push({ label: `${g + 1}모둠`, cells });
    }
  }
  return { ym, st, cols };
}

function seatSheetHTML(m) {
  const month = monthOfYM(m.ym);
  const cls = S.settings.className || '우리 반';
  const cell = c => {
    const slots = Array.isArray(c.slots) ? c.slots : (c.names || []);
    const gs = Array.isArray(c.groups) ? c.groups : [];
    const named = slots.filter(Boolean);
    const k = named.length || c.seats;
    const fs = k >= 4 ? 21 : k === 3 ? 25 : k === 2 ? 30 : 34;
    // 자리 수만큼 칸을 나란히 — 칸 사이 은은한 세로 점선 · 자리 칸마다 모둠 색
    const nos = Array.isArray(c.slotNos) ? c.slotNos : [];
    const inner = slots.map((nmv, i) => {
      const g = gs[i] || 0;
      return (nmv
        ? `<span class="fscell${g ? ` mo mo${g}` : ''}"><b>${esc(nmv)}</b></span>`
        : `<span class="fscell vac${g ? ` mo mo${g}` : ''}"><span class="fsempty">${nos[i] != null ? `${nos[i]}번` : '빈자리'}</span></span>`);
    }).join('');
    const n = Math.max(1, slots.length);
    return `<div class="fsdesk${named.length ? '' : ' empty'}" style="--fs:${fs}px">
      ${c.num !== '' ? `<span class="fsnum">${c.num}</span>` : ''}
      <span class="fsnames" data-n="${n}" style="--n:${n}">${inner}</span>
    </div>`;
  };
  return `<article class="fsseat">
    <header class="fstop">
      <div>
        <div class="fscls">${esc(cls)}</div>
        <h1>${month}월 자리배치도</h1>
      </div>
    </header>
    <div class="fsgrid" style="grid-template-columns:repeat(${Math.max(1, m.cols.length)},minmax(0,1fr))">
      ${m.cols.map(col => `<div class="fscol">
        ${col.label ? `<div class="fslabel">${col.label}</div>` : ''}
        <div class="fscells">${col.cells.map(cell).join('')}</div>
      </div>`).join('')}
    </div>
    <footer class="fsfront">
      <span class="fschalk">🧑‍🏫 교실 앞 · 칠판</span>
      <span class="fshint">선생님 시점 — 1열이 오른쪽 · 앞줄이 아래</span>
    </footer>
  </article>`;
}

/** 출력용 문서에 넣는 '한 덩어리 외곽선' 그리기 스크립트 — 화면과 똑같은 함수(mooutline.js)를 그대로 넣는다 */
function moLayerScript() {
  return `<script>(function(){\nvar drawGroupOutlines=${drawGroupOutlines.toString()};\n` +
    `function run(){try{drawGroupOutlines({host:'.fsgrid',itemSel:'.fscell',stroke:4.5,pad:4,radius:9});}catch(e){}}\n` +
    `if(document.readyState==='complete')run();else window.addEventListener('load',run);\n})();<\/script>`;
}

function seatPrintDoc(sheet, cls) {
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8">
<title>자리배치도 — ${esc(cls)}</title>
<style>${SEAT_PRINT_CSS}
html,body{margin:0;padding:0;background:#fff}
body{display:flex;justify-content:center}
@media screen{body{background:#EFE7D8;padding:14px 0}}</style></head>
<body>${sheet}${moLayerScript()}</body></html>`;
}

function openSeatPrint() {
  const m = printModel();
  const sheet = seatSheetHTML(m);
  const hasMo = (m.st.slotGroups || []).some(a => (a || []).some(g => g > 0));
  const cls = S.settings.className || '우리 반';
  const month = monthOfYM(m.ym);
  ensureSeatPrintCss();
  openModal({
    key: 'seatPrint', size: 'xwide',
    title: '🖨️ 자리배치도 출력용 파일',
    sub: `A4 가로 1장 · 교사 시점(칠판 아래) · ${month}월 · ${cls}`,
    body: `<div class="seatprintprev"><div class="fpwrap">${sheet}</div></div>
      <div class="hint" style="margin-top:9px">그대로 인쇄하면 <b>A4 가로 한 장에 꽉 차게</b> 나옵니다 · 이름이 큼직해 다른 선생님이 보거나 게시하기에도 좋습니다 · <b>칠판이 아래(선생님 시점)</b>입니다${hasMo ? ' · 모둠 색 테두리가 함께 인쇄됩니다' : ''}</div>`,
    footer: `<button class="btn soft" data-a="close">닫기</button>
      <div class="push"><button class="btn soft" data-a="html">💾 HTML 파일 저장</button>
      <button class="btn primary" data-a="print">🖨️ 인쇄 · PDF 저장</button></div>`,
    onMount: ({ el, close }) => {
      el.querySelector('[data-a=close]').onclick = close;
      // A4 한 장이 창에 꼭 맞게 보이도록 비율만 줄여 미리보기
      const box = el.querySelector('.seatprintprev');
      const wrap = el.querySelector('.seatprintprev .fpwrap');
      const fit = () => {
        if (!box || !wrap) return;
        const aw = box.clientWidth - 20;
        const ah = Math.max(260, window.innerHeight - 250);
        const z = Math.max(0.3, Math.min(1, Math.min(aw / 1123, ah / 794)));
        wrap.style.transform = `scale(${z})`;
        wrap.style.marginBottom = `${Math.round(-794 * (1 - z))}px`;
      };
      fit();
      window.addEventListener('resize', fit);
      // 🎨 모둠 한 덩어리 외곽선 — 미리보기에도 화면·인쇄본과 똑같이 그린다
      const drawMo = () => {
        const host = el.querySelector('.seatprintprev .fsgrid');
        if (!host) return;
        try { drawGroupOutlines({ host, itemSel: '.fscell', stroke: 4.5, pad: 4, radius: 9, rot: currentRotation() }); }
        catch (e) { console.warn('모둠 외곽선을 그리지 못했습니다', e); }
      };
      requestAnimationFrame(drawMo);
      el.querySelector('[data-a=html]').onclick = () => {
        try {
          const blob = new Blob([seatPrintDoc(sheet, cls)], { type: 'text/html;charset=utf-8' });
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = `자리배치도_${cls.replace(/\s+/g, '')}_${m.ym}.html`;
          document.body.appendChild(a);
          a.click();
          setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
          toast('출력용 HTML 파일을 저장했습니다 — 브라우저에서 열어 인쇄할 수 있어요', 'ok');
        } catch (e) {
          toast('파일을 만들지 못했습니다', 'err');
        }
      };
      el.querySelector('[data-a=print]').onclick = () => {
        const ifr = document.createElement('iframe');
        ifr.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0';
        document.body.appendChild(ifr);
        ifr.srcdoc = seatPrintDoc(sheet, cls);
        ifr.onload = () => setTimeout(() => {
          try {
            ifr.contentWindow.focus();
            ifr.contentWindow.print();
            toast('인쇄 창을 열었습니다 — PDF로 저장을 고르세요', 'ok');
          } catch (e) { toast('인쇄 창을 열지 못했습니다', 'err'); }
          setTimeout(() => ifr.remove(), 60000);
        }, 250);
      };
    }
  });
}

function openSeatPicker(ym, deskIdx) {
  const st = seatState(ym);
  const rowsMode = st.layout === 'rows';
  const desk = rowsMode ? st.desks[deskIdx] : null;
  const cur = rowsMode ? (desk.find(Boolean) || null) : st.seats[deskIdx];
  const list = students();
  const place = sid => {
    if (rowsMode) {
      const prev = st.desks.findIndex(d => d.includes(sid));
      if (prev >= 0) st.desks[prev][st.desks[prev].indexOf(sid)] = null;
      let at = desk.indexOf(null);
      if (at < 0) at = 0;
      desk[at] = sid;
    } else {
      const prev = st.seats.indexOf(sid);
      if (prev >= 0) st.seats[prev] = null;
      st.seats[deskIdx] = sid;
    }
  };
  openModal({
    key: 'seatPick', size: 'wide',
    title: '🪑 자리에 학생 넣기',
    sub: `${monthOfYM(ym)}월 · ${deskIdx + 1}번 책상${rowsMode ? ` (${desk.length}자리)` : ''}`,
    body: `<div class="seatpick">
      <div class="spgrid">
        ${list.map(s => `<button class="spick ${cur === s.id ? 'on' : ''}" data-sp="${s.id}">
          <span class="spn">${s.num}</span><span class="spname">${esc(s.name)}</span>
          ${(rowsMode ? st.desks.some(d => d.includes(s.id)) : st.seats.includes(s.id)) && s.id !== cur ? '<span class="spwhere">자리 있음</span>' : ''}
        </button>`).join('')}
      </div>
      <div class="hint" style="margin-top:9px">다른 자리에 이미 앉은 학생을 고르면 그 자리에서 이 자리로 옮겨집니다. <b>빈자리로 두기</b>를 누르면 자리만 비웁니다.</div>
    </div>`,
    footer: `<button class="btn soft" data-a="empty">빈자리로 두기</button><div class="push"><button class="btn soft" data-a="cancel">취소</button></div>`,
    onMount: ({ el, close }) => {
      el.querySelector('[data-a=cancel]').onclick = close;
      el.querySelector('[data-a=empty]').onclick = () => {
        if (rowsMode) desk.fill(null);
        else st.seats[deskIdx] = null;
        touch(); close();
        toast('자리를 비웠습니다');
      };
      el.querySelectorAll('[data-sp]').forEach(b => b.onclick = () => {
        const sid = b.dataset.sp;
        place(sid);
        touch(); close();
        toast(`${students().find(s => s.id === sid)?.name || ''} 학생을 앉혔습니다`, 'ok');
      });
    }
  });
}

/* ───────── 📷 손글씨 사진으로 채우기 ───────── */
function openPhotoFill(ym) {
  const st = seatState(ym);
  const rowsMode = st.layout === 'rows';
  const namesNow = rowsMode
    ? st.desks.flatMap((d, i) => (st.gone.includes(i) ? [] : d.map(sid => (sid ? (students().find(x => x.id === sid) || {}).name || '' : ''))))
    : st.seats.map(id => {
      const s = id ? students().find(x => x.id === id) : null;
      return s ? s.name : '';
    });
  openModal({
    key: 'seatPhoto', size: 'wide',
    title: '📷 손글씨 사진으로 채우기',
    sub: `${monthOfYM(ym)}월 자리배치 · 이름을 자리 순서대로 채웁니다`,
    body: `<div class="flowbox">
        <div class="fb-step"><i>1</i><b>손글씨 사진</b><small>자리표를 찍은 사진</small></div>
        <div class="fb-arrow">→</div>
        <div class="fb-step"><i>2</i><b>이름 줄 확인</b><small>한 줄에 한 명 · 자리 순서</small></div>
        <div class="fb-arrow">→</div>
        <div class="fb-step"><i>3</i><b>자리 채우기</b><small>이 달 자리배치에 반영</small></div>
      </div>
      <div class="updrop" id="seatDrop">
        <div class="upic">📷</div>
        <div><b>손글씨 자리표 사진을 끌어다 놓거나 눌러서 고르세요</b></div>
        <div class="small">사진은 이 기기 안에서만 보입니다 · 피클에게 사진을 보내면 이름을 텍스트로 바꿔 드립니다</div>
        <input type="file" id="seatFile" accept="image/*" hidden>
      </div>
      <div class="seatphotobox">
        <div class="spb-t">이름 줄 <span class="tag">한 줄에 한 명 · 왼쪽 위부터 자리 순서</span></div>
        <textarea id="seatNames" rows="7" spellcheck="false" placeholder="1번 자리부터 차례대로 이름을 한 줄씩 적어 주세요">${esc(namesNow.join('\n'))}</textarea>
        <div class="hint">사진에서 이름을 읽어 채우는 기능은 다음 업데이트에 들어갑니다. 지금은 <b>피클에게 사진을 보내 텍스트로 바꾼 뒤</b> 이 칸에 붙여넣거나, 직접 적어 주세요.</div>
      </div>`,
    footer: `<button class="btn soft" data-a="cancel">닫기</button><div class="push"><button class="btn primary" data-a="apply">이름 줄로 자리 채우기</button></div>`,
    onMount: ({ el, close }) => {
      const drop = el.querySelector('#seatDrop');
      const file = el.querySelector('#seatFile');
      const ta = el.querySelector('#seatNames');
      drop.onclick = () => file.click();
      drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
      drop.addEventListener('dragleave', () => drop.classList.remove('over'));
      drop.addEventListener('drop', e => {
        e.preventDefault(); drop.classList.remove('over');
        const f = e.dataTransfer.files && e.dataTransfer.files[0];
        if (f) show(f);
      });
      file.onchange = () => { if (file.files && file.files[0]) show(file.files[0]); };
      const show = f => {
        if (!/^image\//.test(f.type || '')) { toast('사진 파일을 골라 주세요', 'err'); return; }
        drop.querySelector('.upic').textContent = '✅';
        drop.querySelector('b').textContent = `${f.name} — 사진을 열었습니다 (이 기기 안에서만)`;
        drop.querySelector('.small').textContent = '사진에서 이름을 읽는 기능은 다음 업데이트 — 아래 이름 줄을 확인하고 고쳐 주세요';
        const ex = drop.querySelector('img');
        if (ex) ex.remove();
        const img = document.createElement('img');
        img.alt = '손글씨 자리표';
        img.src = URL.createObjectURL(f);
        drop.appendChild(img);
        ta.focus();
      };
      el.querySelector('[data-a=cancel]').onclick = close;
      el.querySelector('[data-a=apply]').onclick = () => {
        const lines = String(ta.value || '').split(/\n+/).map(x => x.trim().replace(/^\d+[.)]?\s*/, '')).filter(Boolean);
        if (!lines.length) { toast('이름을 한 줄 이상 적어 주세요', 'err'); return; }
        const list = students();
        let hit = 0;
        const find = nm => list.find(x => x.name === nm) || list.find(x => x.name.includes(nm) || nm.includes(x.name));
        if (rowsMode) {
          let i = 0;
          st.desks.forEach((d, di) => {
            if (st.gone.includes(di)) return;
            d.forEach((v, k) => {
              if (i >= lines.length) { d[k] = null; i++; return; }
              const s = find(lines[i]); d[k] = s ? s.id : null; if (s) hit++;
              i++;
            });
          });
        } else {
          st.seats = st.seats.map(() => null);
          lines.forEach((nm, i) => {
            if (i >= st.seats.length) return;
            const s = find(nm);
            if (s) { st.seats[i] = s.id; hit++; }
          });
        }
        if (!hit) { toast('적어 둔 이름과 맞는 학생을 찾지 못했습니다', 'err'); return; }
        touch(); close();
        toast(`${hit}자리를 이름 줄로 채웠습니다${hit < lines.length ? ` · ${lines.length - hit}줄은 학생을 찾지 못함` : ''}`, 'ok');
      };
    }
  });
}
