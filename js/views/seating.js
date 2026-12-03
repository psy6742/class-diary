/* ══════════════════════════════════════════════════════════════
   views/seating.js — ⑦ 정보 → 🪑 자리배치도 (v1.4.2 시안)
   · 3월~2월 탭으로 달마다 자리를 따로 저장한다 (학년도 기준)
   · 모둠(4명씩) / 분단(3분단) 두 가지 배치
   · 자리를 누르면 학생 고르기 · 📷 손글씨 사진으로 채우기(이름 줄로 채움)
   ══════════════════════════════════════════════════════════════ */
import { S, Y, students, touch } from '../store.js';
import { app } from '../runtime.js';
import { esc, todayISO } from '../util.js';
import { openModal, toast, onClick } from '../ui.js';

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

/** 그 달 자리 기록 — 없으면 번호순으로 한 번 깔아 준다 */
function seatState(ym) {
  const y = Y();
  y.seats = y.seats || {};
  const n = students().length || 1;
  const layout = (app.seatLayout || (y.seats[ym] && y.seats[ym].layout) || 'group');
  if (!y.seats[ym]) y.seats[ym] = { layout, seats: [] };
  const st = y.seats[ym];
  st.layout = st.layout || layout;
  if (!Array.isArray(st.seats)) st.seats = [];
  const cap = capacity(st.layout, n);
  while (st.seats.length < cap) st.seats.push(null);
  if (!st.filled) {                       // 처음 여는 달 — 번호순으로 채워 둔다
    students().forEach((s, i) => { if (i < cap && !st.seats[i]) st.seats[i] = s.id; });
    st.filled = true;
  }
  return st;
}
function capacity(layout, n) {
  const c = Math.max(1, n || 1);
  return layout === 'divide' ? Math.ceil(c / 3) * 3 : Math.max(24, Math.ceil(c / 4) * 4);   // 모둠은 6모둠(24자리)부터
}

export function seatingHTML() {
  const ym = app.seatYM || (app.seatYM = currentYM());
  const st = seatState(ym);
  const layout = st.layout;
  const n = students().length;
  const cap = capacity(layout, n);
  const month = monthOfYM(ym);
  const placed = st.seats.filter(Boolean).length;

  return `<div class="view v13info v142seat">
    ${seatBar(ym, month, layout, placed, n)}
    <div class="seatwrap">
      <section class="card seatcard">
        <div class="card-hd">
          <h2>🪑 ${month}월 자리배치도</h2>
          <span class="sub">${layout === 'divide' ? '3분단' : `${Math.ceil(cap / 4)}모둠`} · ${placed}자리 배정</span>
          <div class="push"></div>
          <div class="seg soft" id="seatLayoutSeg">
            <button data-seat-layout="group" class="${layout === 'group' ? 'on' : ''}">모둠</button>
            <button data-seat-layout="divide" class="${layout === 'divide' ? 'on' : ''}">분단</button>
          </div>
          <button class="btn sm soft" data-seat-fill="1" title="번호 순서대로 다시 앉히기">↺ 번호순</button>
          <button class="btn sm soft seat-photo" data-seat-photo="1">📷 손글씨 사진으로 채우기</button>
        </div>
        <div class="card-bd">
          <div class="seatfront"><span>🧑‍🏫 교실 앞 · 칠판</span></div>
          ${layout === 'divide' ? divideHTML(st, n) : groupHTML(st, n)}
          <div class="seatnote">자리를 누르면 학생을 고를 수 있습니다 · 달마다 따로 저장됩니다 · 📷 손글씨 사진은 피클에게 보내 텍스트로 바꾸거나 아래에서 직접 적어 채웁니다</div>
        </div>
      </section>
    </div>
  </div>`;
}

function seatBar(ym, month, layout, placed, n) {
  return `<div class="daybar seatbar">
    <div class="datetitle">🪑 자리배치도</div>
    <div class="seg" id="infoSeg">
      <button data-iv="info">🔐 비밀번호·계정</button>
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

function groupHTML(st, n) {
  const gN = Math.ceil(capacity('group', n) / 4);
  const groups = [];
  for (let g = 0; g < gN; g++) {
    const base = g * 4;
    groups.push(`<div class="dgroup">
      <div class="dglabel">${g + 1}모둠</div>
      <div class="dgrid">${[0, 1, 2, 3].map(k => deskHTML(st.seats[base + k], base + k, st)).join('')}</div>
    </div>`);
  }
  const cols = gN <= 3 ? gN : gN <= 6 ? 3 : 4;
  return `<div class="dgroups" style="grid-template-columns:repeat(${cols},minmax(0,1fr))">${groups.join('')}</div>`;
}

function divideHTML(st, n) {
  const rows = Math.ceil(capacity('divide', n) / 3);
  const cols = [];
  for (let c = 0; c < 3; c++) {
    const cells = [];
    for (let r = 0; r < rows; r++) {
      const idx = r * 3 + c;
      cells.push(deskHTML(st.seats[idx], idx, st));
    }
    cols.push(`<div class="ddivide"><div class="dglabel">${c + 1}분단</div>${cells.join('')}</div>`);
  }
  return `<div class="ddivides">${cols.join('')}</div>`;
}

/* ───────── 동작 ───────── */
export function wireSeating(root) {
  onClick(root, '[data-seat-month]', (e, b) => {
    app.seatYM = ymOf(Number(b.dataset.seatMonth));
    app.render();
  });
  onClick(root, '[data-seat-layout]', (e, b) => {
    const ym = app.seatYM || currentYM();
    const st = seatState(ym);
    const layout = b.dataset.seatLayout;
    if (st.layout === layout) return;
    st.layout = layout;
    const cap = capacity(layout, students().length);
    while (st.seats.length < cap) st.seats.push(null);
    app.seatLayout = layout;
    touch({ silent: true });
    app.render();
  });
  onClick(root, '[data-seat-fill]', () => {
    const ym = app.seatYM || currentYM();
    const st = seatState(ym);
    st.seats = st.seats.map(() => null);
    students().forEach((s, i) => { if (i < st.seats.length) st.seats[i] = s.id; });
    touch();
    toast('번호 순서대로 다시 앉혔습니다', 'ok');
  });
  onClick(root, '[data-seat-photo]', () => openPhotoFill(app.seatYM || currentYM()));
  onClick(root, '[data-seat]', (e, b) => {
    openSeatPicker(app.seatYM || currentYM(), Number(b.dataset.seat));
  });
}

function openSeatPicker(ym, idx) {
  const st = seatState(ym);
  const list = students();
  const cur = st.seats[idx];
  openModal({
    key: 'seatPick', size: 'wide',
    title: '🪑 자리에 학생 넣기',
    sub: `${monthOfYM(ym)}월 · ${idx + 1}번째 자리`,
    body: `<div class="seatpick">
      <div class="spgrid">
        ${list.map(s => `<button class="spick ${cur === s.id ? 'on' : ''}" data-sp="${s.id}">
          <span class="spn">${s.num}</span><span class="spname">${esc(s.name)}</span>
          ${st.seats.includes(s.id) && s.id !== cur ? `<span class="spwhere">${st.seats.indexOf(s.id) + 1}</span>` : ''}
        </button>`).join('')}
      </div>
      <div class="hint" style="margin-top:9px">다른 자리에 이미 앉은 학생을 고르면 그 자리에서 이 자리로 옮겨집니다. <b>빈자리로 두기</b>를 누르면 자리만 비웁니다.</div>
    </div>`,
    footer: `<button class="btn soft" data-a="empty">빈자리로 두기</button><div class="push"><button class="btn soft" data-a="cancel">취소</button></div>`,
    onMount: ({ el, close }) => {
      el.querySelector('[data-a=cancel]').onclick = close;
      el.querySelector('[data-a=empty]').onclick = () => {
        st.seats[idx] = null;
        touch(); close();
        toast('자리를 비웠습니다');
      };
      el.querySelectorAll('[data-sp]').forEach(b => b.onclick = () => {
        const sid = b.dataset.sp;
        const prev = st.seats.indexOf(sid);
        if (prev >= 0 && prev !== idx) st.seats[prev] = null;
        st.seats[idx] = sid;
        touch(); close();
        toast(`${students().find(s => s.id === sid)?.name || ''} 학생을 앉혔습니다`, 'ok');
      });
    }
  });
}

/* ───────── 📷 손글씨 사진으로 채우기 ───────── */
function openPhotoFill(ym) {
  const st = seatState(ym);
  const namesNow = st.seats.map(id => {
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
        st.seats = st.seats.map(() => null);
        lines.forEach((nm, i) => {
          if (i >= st.seats.length) return;
          const s = list.find(x => x.name === nm) || list.find(x => x.name.includes(nm) || nm.includes(x.name));
          if (s) { st.seats[i] = s.id; hit++; }
        });
        if (!hit) { toast('적어 둔 이름과 맞는 학생을 찾지 못했습니다', 'err'); return; }
        touch(); close();
        toast(`${hit}자리를 이름 줄로 채웠습니다${hit < lines.length ? ` · ${lines.length - hit}줄은 학생을 찾지 못함` : ''}`, 'ok');
      };
    }
  });
}
