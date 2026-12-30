/* ══════════════════════════════════════════════════════════════
   views/meal.js — ⑧ 급식 (v1.7.4 · 1번 안 + 좌우 2분할)
   · 달력 칸: 깔끔한 메뉴명만 크게. 알레르기 학생 이름은 넣지 않고
     그 날 걸린 학생이 있으면 칸 우상단에 `⚠️ N명` 배지 1개만.
   · 상단 학생 칩을 누르면 그 학생이 걸린 날만 빨간 테두리로 강조.
   · `*월 식단` 화면은 좌우 2분할 — 왼쪽 달력(약 71%) /
     오른쪽 선택한 날 상세 고정 패널(약 29%): 메뉴 전체 + 알레르기 주의 학생(이름·원인).
   · 날짜를 누르면 오른쪽 패널이 바로 바뀐다.
   · 오늘 일지 점심 칸에서 여는 큰 상세 팝업도 이 파일의 openLunchPop() 을 함께 쓴다.
   ══════════════════════════════════════════════════════════════ */
import { students } from '../store.js';
import { app } from '../runtime.js';
import { esc, todayISO, addMonthsISO, wdName, korDate } from '../util.js';
import { onClick } from '../ui.js';
import { loadMonth, allergyHits, schoolConfigured, schoolLabel } from '../meal.js';
import { openSettings } from './settings.js';

const WD_KO = ['월', '화', '수', '목', '금'];   // 토·일은 넣지 않는다

let curDays = null;
let curYM = '';
let popEl = null;
let cellRO = null;

/* ───────── 큰 상세 팝업 (오늘 일지 점심 칸 본문 →) ───────── */
function onEsc(e) { if (e.key === 'Escape') closeLunchPop(); }
export function closeLunchPop() {
  if (popEl) { try { popEl.remove(); } catch (e) { /* 무시 */ } popEl = null; }
  document.removeEventListener('keydown', onEsc);
}

export function openLunchPop(d, day, opts = {}) {
  closeLunchPop();
  const pickId = opts.pickId !== undefined ? opts.pickId : app.mealPick;
  const hits = day ? allergyHits(day) : [];
  // 고른 학생을 맨 위로, 나머지는 번호 순
  const sorted = [...hits].sort((a, b) => {
    const pa = a.student.id === pickId ? 0 : 1, pb = b.student.id === pickId ? 0 : 1;
    if (pa !== pb) return pa - pb;
    return (a.student.num || 0) - (b.student.num || 0);
  });
  // 음식 → 그 음식이 걸리는 알레르기 이름들
  const dishMap = new Map();
  hits.forEach(h => h.pairs.forEach(p => {
    if (!dishMap.has(p.dish)) dishMap.set(p.dish, []);
    const arr = dishMap.get(p.dish);
    if (!arr.includes(p.allergen)) arr.push(p.allergen);
  }));

  const dishes = day && Array.isArray(day.dishes) ? day.dishes : [];
  const menuHtml = dishes.map((x, i) => {
    const al = dishMap.get(x.name);
    return `<li class="${al ? 'hot' : ''}"><i>${i + 1}</i><span>${esc(x.name)}</span>${al ? `<em class="mhit">${esc(al.join(' · '))}</em>` : ''}</li>`;
  }).join('');
  const hitsHtml = sorted.length ? sorted.map(h => {
    const cause = [];
    h.pairs.forEach(p => { if (!cause.includes(p.dish)) cause.push(p.dish); });
    const sel = h.student.id === pickId;
    return `<div class="mpop-hit ${sel ? 'sel' : ''}">
      <div class="mh-top"><b class="mh-name">${esc(h.student.name)}</b><span class="mh-al">— ${esc(h.allergens.join(', '))}</span>${sel ? '<i class="mh-sel">고른 학생</i>' : ''}</div>
      <div class="mh-dishes"><em>원인 음식</em>${cause.map(x => `<span>${esc(x)}</span>`).join('')}</div>
    </div>`;
  }).join('') : '<div class="mpop-none">이 날은 알레르기 해당 학생이 없어요 🎉</div>';

  const m = Number(d.slice(5, 7)), dn = Number(d.slice(8, 10));
  const isToday = d === todayISO();
  popEl = document.createElement('div');
  popEl.className = 'mpop-bg';
  popEl.innerHTML = `
    <div class="mpop" role="dialog" aria-modal="true" aria-label="${m}월 ${dn}일 급식 자세히 보기">
      <div class="mpop-hd">
        <div>
          <div class="mpop-date"><b>${m}월 ${dn}일 (${wdName(d)})</b>${isToday ? '<i class="mtag">오늘</i>' : ''}</div>
          <div class="mpop-sub">점심${day && day.cal ? ' · ' + esc(day.cal) : ''} · 메뉴 ${dishes.length}가지</div>
        </div>
        <button type="button" class="mpop-x" data-mpop-close aria-label="닫기">✕</button>
      </div>
      ${day ? `<div class="mpop-bd">
        <section class="mpop-menu">
          <div class="mpop-lb">🍚 오늘의 메뉴</div>
          <ol>${menuHtml}</ol>
        </section>
        <section class="mpop-al">
          <div class="mpop-lb">⚠️ 알레르기 주의 학생 ${hits.length ? `<em>${hits.length}명</em>` : ''}</div>
          ${hitsHtml}
        </section>
      </div>` : '<div class="mpop-bd empty"><div class="mpop-none">이 날은 식단 정보가 없어요</div></div>'}
      <div class="mpop-ft">점심 칸 본문을 누르면 이렇게 크게 볼 수 있어요 · Esc 또는 ✕ 로 닫기</div>
    </div>`;
  document.body.appendChild(popEl);
  popEl.addEventListener('click', e => {
    if (e.target === popEl || (e.target.closest && e.target.closest('[data-mpop-close]'))) closeLunchPop();
  });
  document.addEventListener('keydown', onEsc);
  if (app.onCleanup) app.onCleanup(closeLunchPop);
}

/* ══════════════════ 식단 화면 ══════════════════ */
export function renderMeal(root) {
  const ym = app.mealYM || todayISO().slice(0, 7);
  const [y, m] = ym.split('-').map(Number);
  const view = app.mealView === 'list' ? 'list' : 'cal';
  root.innerHTML = `
    <div class="view v13meal opt1">
      <div class="daybar mealbar">
        <button class="backbtn" data-back="1">← 오늘 일지로 돌아가기</button>
        <div class="nav"><button data-mnav="-1" title="이전 달">◀</button><button data-mnav="1" title="다음 달">▶</button></div>
        <div class="datetitle">${y}년 ${m}월 급식</div>
        <span class="wd" id="mealSub">불러오는 중…</span>
        <div class="push"></div>
        <span class="meta" id="mealSchool">${esc(schoolLabel())}</span>
        <button class="todaybtn" data-mnow="1">이번 달</button>
        <button class="btn sm soft" data-mgo="1">학교·급식 설정</button>
      </div>
      <div class="mealwrap">
        <div class="mealbar" id="mealBar">
          <span class="mbhd">⚠️ 알레르기</span>
          <div class="mchips" id="alChips"></div>
          <span class="mcount" id="mealHit">오늘 알레르기 —</span>
        </div>
        <div class="mealsplit">
          <section class="card mealcard">
            <div class="card-hd">
              <h2>🍚 ${m}월 식단 <span class="sub" id="mealSrc"></span></h2>
              <div class="mviewtabs" role="tablist">
                <button data-mview="cal" class="${view === 'cal' ? 'on' : ''}" role="tab" aria-selected="${view === 'cal'}">📅 달력형</button>
                <button data-mview="list" class="${view === 'list' ? 'on' : ''}" role="tab" aria-selected="${view === 'list'}">☰ 리스트형</button>
              </div>
              <span class="push"></span>
              <span class="sub">월~금 · 토·일 빼고</span>
            </div>
            <div class="card-bd" id="mealBody"><div class="empty">불러오는 중…</div></div>
          </section>
          <aside class="card mealpanel" id="mealPanel" aria-live="polite"></aside>
        </div>
      </div>
    </div>`;

  wire(root, ym);
  paint(root, ym);
}

function wire(root, ym) {
  closeLunchPop();
  onClick(root, '[data-back]', () => app.go('today'));
  root.querySelectorAll('[data-mnav]').forEach(b => b.onclick = () => {
    app.mealYM = addMonthsISO(`${ym}-01`, Number(b.dataset.mnav)).slice(0, 7);
    app.mealSel = null;
    app.render();
  });
  onClick(root, '[data-mnow]', () => { app.mealYM = todayISO().slice(0, 7); app.mealSel = null; app.render(); });
  onClick(root, '[data-mgo]', () => openSettings('school'));
  onClick(root, '[data-mview]', (e, b) => {
    const v = b.dataset.mview === 'list' ? 'list' : 'cal';
    if (app.mealView === v) return;
    app.mealView = v;
    app.render();
  });
  /* v1.7.4 — 날짜를 누르면 오늘 일지로 가지 않고 오른쪽 상세 패널만 바뀐다 */
  onClick(root, '[data-mday]', (e, row) => {
    const d = row.dataset.mday;
    if (!d) return;
    app.mealSel = d;
    markSelected(root);
    paintPanel(root);
  });
}

/* 월~금 칸 만들기 — 1일이 주말이면 그 주는 비운다 */
function monthCells(ym) {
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
    cells.push({ d: `${ym}-${String(d).padStart(2, '0')}` });
  }
  while (cells.length % 5) cells.push({ pad: true });
  return cells;
}

/* ───────── 달력형 칸 — 깔끔한 메뉴명 + ⚠️ N명 배지 ───────── */
function cellHTML(c, days, pickId, sel) {
  if (c.pad) return '<div class="mcell pad" aria-hidden="true"></div>';
  const d = c.d;
  const day = days[d];
  const isToday = d === todayISO();
  const isSel = d === sel;
  const dn = Number(d.slice(8, 10));
  if (!day) {
    return `<div class="mcell nodata ${isToday ? 'today' : ''} ${isSel ? 'sel' : ''}" data-mday="${d}" title="${esc(korDate(d))} — 식단 없음">
      <div class="mcd"><b>${dn}</b><span>${wdName(d)}</span>${isToday ? '<i class="mtag">오늘</i>' : ''}</div>
      <div class="mnone">식단 없음</div>
    </div>`;
  }
  const hits = allergyHits(day);
  const n = hits.length;
  const pickHit = !!(pickId && hits.some(h => h.student.id === pickId));
  const badge = n ? `<i class="albadge" title="알레르기 주의 ${n}명">⚠️ ${n}명</i>` : '';
  const lines = (day.dishes || []).map(x => `<div class="dline"><span class="dnm">${esc(x.name)}</span></div>`).join('');
  const tip = `${korDate(d)} — ${(day.dishes || []).map(x => x.name).join(', ')}`;
  return `<div class="mcell ${isToday ? 'today' : ''} ${isSel ? 'sel' : ''} ${pickHit ? 'pickhit' : ''} ${n ? 'hasal' : ''}" data-mday="${d}" title="${esc(tip)}">
    <div class="mcd"><b>${dn}</b><span>${wdName(d)}</span>${isToday ? '<i class="mtag">오늘</i>' : ''}<span class="push"></span>${badge}</div>
    <div class="mlines">${lines}</div>
  </div>`;
}

function calBody(cells, days, pickId, sel) {
  const rows = Math.ceil(cells.length / 5);
  return `
    <div class="mcal">
      <div class="mcal-dow">${WD_KO.map(w => `<span>${w}</span>`).join('')}</div>
      <div class="mcal-grid ${rows >= 6 ? 'six' : ''}">${cells.map(c => cellHTML(c, days, pickId, sel)).join('')}</div>
    </div>`;
}

/* ───────── 리스트형 줄 ───────── */
function listRowHTML(c, days, sel) {
  if (c.pad) return '';
  const d = c.d;
  const day = days[d];
  const dn = Number(d.slice(8, 10));
  const isToday = d === todayISO();
  const isSel = d === sel;
  if (!day) {
    return `<div class="mlrow nodata ${isToday ? 'today' : ''} ${isSel ? 'sel' : ''}" data-mday="${d}">
      <span class="md">${dn} <i>${wdName(d)}</i></span><span class="mm"><span class="mnone">식단 없음</span></span><span class="mal"><span class="none">—</span></span></div>`;
  }
  const hits = allergyHits(day);
  const pairs = [];
  hits.forEach(h => h.pairs.forEach(p => pairs.push(`${p.dish}: ${h.student.name}(${p.allergen})`)));
  const menu = (day.dishes || []).map(x => `<span class="dm">${esc(x.name)}</span>`).join('<span class="sep">·</span>');
  return `<div class="mlrow ${isToday ? 'today' : ''} ${isSel ? 'sel' : ''}" data-mday="${d}" title="${esc(pairs.join(' · '))}">
    <span class="md">${dn} <i>${wdName(d)}</i></span>
    <span class="mm">${menu}</span>
    <span class="mal">${hits.length ? `⚠️ ${hits.length}명` : '<span class="none">알레르기 없음</span>'}</span>
  </div>`;
}

function listBody(cells, days, sel) {
  return `<div class="mlist">
    <div class="mlrow head"><span class="md">날짜</span><span class="mm">식단</span><span class="mal">알레르기</span></div>
    ${cells.map(c => listRowHTML(c, days, sel)).join('')}
  </div>`;
}

/* ───────── 위쪽 요약 바 — 학생 칩(누르면 그 학생 걸린 날 강조) ───────── */
function currentPickId() {
  return app.mealPick && students().some(s => s.id === app.mealPick && (s.allergies || []).length) ? app.mealPick : null;
}
function pickStats(pickId, days) {
  const st = students().find(s => s.id === pickId);
  if (!st) return null;
  const n = days ? Object.keys(days).filter(d => allergyHits(days[d]).some(h => h.student.id === pickId)).length : 0;
  return { st, n };
}

function paintBar(root, days) {
  const chips = root.querySelector('#alChips');
  const hitEl = root.querySelector('#mealHit');
  if (!chips) return;
  const list = students().filter(s => (s.allergies || []).length);
  const today = days ? days[todayISO()] : null;
  const todayHit = today ? allergyHits(today) : [];
  const pickId = currentPickId();
  chips.innerHTML = list.length
    ? list.map(s => {
      const names = (s.allergies || []).join('·');
      const on = todayHit.some(h => h.student.id === s.id);
      const picked = pickId === s.id;
      return `<button type="button" class="mchip ${on ? 'today' : ''} ${picked ? 'on' : ''}" data-mpick="${s.id}" aria-pressed="${picked}" title="${esc(s.name)} · ${esc(names)} — 누르면 걸린 날만 강조"><b>${esc(s.name)}</b><em>${esc(names)}</em></button>`;
    }).join('')
    : '<span class="mchip none">학생정보에 적어 둔 알레르기가 없습니다</span>';
  chips.querySelectorAll('[data-mpick]').forEach(b => b.onclick = () => {
    app.mealPick = app.mealPick === b.dataset.mpick ? null : b.dataset.mpick;
    renderLeft(root);
  });
  if (hitEl) {
    const ps = pickId ? pickStats(pickId, days) : null;
    if (ps) {
      hitEl.textContent = `${ps.st.name} · 걸린 날 ${ps.n}일`;
      hitEl.classList.add('pick');
      hitEl.classList.remove('zero');
    } else {
      const n = todayHit.length;
      hitEl.textContent = n ? `오늘 알레르기 ${n}명` : '오늘 알레르기 없음';
      hitEl.classList.remove('pick');
      hitEl.classList.toggle('zero', !n);
    }
  }
}

/* ───────── 오른쪽: 선택한 날 상세 고정 패널 ───────── */
function panelHTML(d, days) {
  if (!d) {
    return `<div class="mp-hd"><div class="mp-date"><b>날짜를 골라 주세요</b></div></div>
      <div class="mp-bd"><div class="mp-none">달력에서 날짜를 누르면 그 날 메뉴와 알레르기 주의 학생을 크게 보여 줘요</div></div>`;
  }
  const day = days ? days[d] : null;
  const m = Number(d.slice(5, 7)), dn = Number(d.slice(8, 10));
  const isToday = d === todayISO();
  const pickId = currentPickId();
  const hits = day ? allergyHits(day) : [];
  const sorted = [...hits].sort((a, b) => {
    const pa = a.student.id === pickId ? 0 : 1, pb = b.student.id === pickId ? 0 : 1;
    if (pa !== pb) return pa - pb;
    return (a.student.num || 0) - (b.student.num || 0);
  });
  const dishMap = new Map();
  hits.forEach(h => h.pairs.forEach(p => {
    if (!dishMap.has(p.dish)) dishMap.set(p.dish, []);
    const arr = dishMap.get(p.dish);
    if (!arr.includes(p.allergen)) arr.push(p.allergen);
  }));
  const head = `<div class="mp-hd">
    <div class="mp-date"><b>${m}월 ${dn}일</b><span class="wd">${wdName(d)}</span>${isToday ? '<i class="mtag">오늘</i>' : ''}</div>
    <div class="mp-sub">${day ? `점심${day.cal ? ' · ' + esc(day.cal) : ''} · 메뉴 ${(day.dishes || []).length}가지` : '식단 없음'}</div>
  </div>`;
  if (!day) {
    return `${head}<div class="mp-bd"><div class="mp-none">이 날은 식단 정보가 없어요</div></div>`;
  }
  const menu = (day.dishes || []).map((x, i) => {
    const al = dishMap.get(x.name);
    return `<li class="${al ? 'hot' : ''}"><i>${i + 1}</i><span>${esc(x.name)}</span>${al ? `<em>${esc(al.join(' · '))}</em>` : ''}</li>`;
  }).join('');
  const hitsHtml = sorted.length ? sorted.map(h => {
    const cause = [];
    h.pairs.forEach(p => { if (!cause.includes(p.dish)) cause.push(p.dish); });
    const sel = h.student.id === pickId;
    return `<div class="mp-hit ${sel ? 'sel' : ''}">
      <div class="mp-htop"><b>${esc(h.student.name)}</b><span class="mp-hal">${esc(h.allergens.join(', '))}</span></div>
      <div class="mp-hdishes"><em>원인 음식</em>${cause.map(x => `<span>${esc(x)}</span>`).join('')}</div>
    </div>`;
  }).join('') : '<div class="mp-none">이 날은 알레르기 해당 학생이 없어요 🎉</div>';
  return `${head}
    <div class="mp-bd">
      <section class="mp-sec">
        <div class="mp-lb">🍚 메뉴</div>
        <ol class="mp-menu">${menu}</ol>
      </section>
      <section class="mp-sec mp-al">
        <div class="mp-lb">⚠️ 알레르기 주의 학생 ${hits.length ? `<em>${hits.length}명</em>` : ''}</div>
        <div class="mp-hits">${hitsHtml}</div>
      </section>
    </div>`;
}

function paintPanel(root) {
  const el = root.querySelector('#mealPanel');
  if (!el) return;
  el.innerHTML = panelHTML(app.mealSel, curDays);
}

function markSelected(root) {
  root.querySelectorAll('[data-mday]').forEach(el => {
    const on = el.dataset.mday === app.mealSel;
    el.classList.toggle('sel', on);
    if (on) el.setAttribute('aria-current', 'true'); else el.removeAttribute('aria-current');
  });
}

/* ───────── 왼쪽(달력/리스트) + 위 칩 + 오른쪽 패널 다시 그리기 ───────── */
function renderLeft(root) {
  const body = root.querySelector('#mealBody');
  if (!body || !curDays) return;
  const cells = monthCells(curYM);
  const pickId = currentPickId();
  body.innerHTML = app.mealView === 'list' ? listBody(cells, curDays, app.mealSel) : calBody(cells, curDays, pickId, app.mealSel);
  paintBar(root, curDays);
  paintPanel(root);
  markSelected(root);
  fitCells(body);
}

async function paint(root, ym) {
  const body = root.querySelector('#mealBody');
  const src = root.querySelector('#mealSrc');
  const sub = root.querySelector('#mealSub');
  if (!body) return;
  let r = null;
  try { r = await loadMonth(ym); } catch (e) { r = null; }
  if (!body.isConnected) return;
  curYM = ym;
  if (!r || !r.days || !Object.keys(r.days).length) {
    curDays = null;
    body.innerHTML = `<div class="empty" style="padding:20px">이 달 급식 정보가 없습니다 · [학교·급식 설정]에서 학교를 등록하면 NEIS에서 받아옵니다</div>`;
    if (src) src.textContent = '';
    if (sub) sub.textContent = schoolConfigured() ? '식단 없음' : '학교 미등록';
    paintBar(root, null);
    paintPanel(root);
    return;
  }
  const days = r.days;
  curDays = days;
  const keys = Object.keys(days).sort();
  const hitDays = keys.filter(d => allergyHits(days[d]).length);
  if (src) src.textContent = r.source === 'neis' ? '· NEIS' : '· 예시 식단';
  if (sub) sub.textContent = `${keys.length}일 · 알레르기 주의 ${hitDays.length}일`;

  /* 선택한 날 — 이번 달이 아니면 오늘(이번 달일 때) 또는 첫 식단 있는 날 */
  let sel = app.mealSel && app.mealSel.slice(0, 7) === ym ? app.mealSel : null;
  if (!sel) sel = (todayISO().slice(0, 7) === ym && days[todayISO()]) ? todayISO() : (keys[0] || null);
  app.mealSel = sel;
  renderLeft(root);
}

/* ───────── 글자 크기 자동 맞춤 (v1.7.4 — 15.5px 부터, 6가지 이상은 12px대) ───────── */
function fitCells(body) {
  const boxes = [...body.querySelectorAll('.mcell .mlines')];
  const run = () => {
    boxes.forEach(box => {
      if (!box.isConnected) return;
      const lines = [...box.children];
      if (!lines.length) return;
      const maxH = box.clientHeight;
      if (!maxH) return;
      const dense = lines.length >= 6;           // 6가지 이상은 줄간격을 조금 조여 12px대를 지킨다
      let fs = 15.5;
      const ratio = dense ? 1.13 : 1.2;
      const paint = () => {
        const lh = Math.max(8, +(fs * ratio).toFixed(2));
        lines.forEach(l => {
          l.style.fontSize = fs.toFixed(2) + 'px';
          l.style.lineHeight = lh + 'px';
        });
      };
      const tooWide = () => lines.some(l => {
        const n = l.querySelector('.dnm');
        return n && n.scrollWidth > n.clientWidth + 1;
      });
      paint();
      let guard = 0;
      while ((box.scrollHeight > maxH + 0.5 || tooWide()) && fs > 9 && guard++ < 40) {
        fs -= 0.25;
        paint();
      }
      box.parentElement.dataset.fs = fs.toFixed(2);
    });
  };
  requestAnimationFrame(run);
  if (cellRO) { try { cellRO.disconnect(); } catch (e) { /* 무시 */ } cellRO = null; }
  if (app.onCleanup) {
    const ro = new ResizeObserver(() => { try { run(); } catch (e) { /* 무시 */ } });
    ro.observe(body);
    cellRO = ro;
    app.onCleanup(() => { try { ro.disconnect(); } catch (e) { /* 무시 */ } if (cellRO === ro) cellRO = null; });
  }
}
