/* ══════════════════════════════════════════════════════════════
   views/meal.js — ⑧ 급식
   · 오른쪽 사이드 패널을 없애고 **달력이 화면 가로 전체(1140px)**
   · 위에 한 줄 요약 바(알레르기 학생 칩 + 범례)
   · 칸 안은 메뉴를 작은 칩으로 붙이지 않고 **1줄 1메뉴 세로 줄글(12px)**
     · 알레르기 유발 음식만 붉은 하이라이트 + 그 줄에 `이서아(우유)` 학생 태그
   · `달력형 / 리스트형` 전환(기본 달력형) — 리스트형도 음식 → 학생 매칭
   ══════════════════════════════════════════════════════════════ */
import { students } from '../store.js';
import { app } from '../runtime.js';
import { esc, todayISO, addMonthsISO, wdName, korDate, shortMD, isoOf } from '../util.js';
import { onClick } from '../ui.js';
import { loadMonth, allergyHits, dishHits, whoText, whoShort, schoolConfigured, schoolLabel } from '../meal.js';
import { openSettings } from './settings.js';

const WD_KO = ['월', '화', '수', '목', '금'];   // 토·일은 넣지 않는다

export function renderMeal(root) {
  const ym = app.mealYM || todayISO().slice(0, 7);
  const [y, m] = ym.split('-').map(Number);
  const view = app.mealView === 'list' ? 'list' : 'cal';
  root.innerHTML = `
    <div class="view v13meal">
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
          <span class="mnote" title="받아 온 달은 기기에 저장됩니다 · 알레르기 표시는 학생정보 기준 · 단독 우유(우유 한 품목)는 빼고, 우유가 든 요리·반찬만 알립니다 · 칸을 누르면 그 날 오늘 일지">붉은 줄 = 알레르기 음식 · 단독 우유는 뺌</span>
          <span class="mcount" id="mealHit">오늘 알레르기 —</span>
        </div>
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
      </div>
    </div>`;

  wire(root, ym);
  paint(root, ym);
}

function wire(root, ym) {
  onClick(root, '[data-back]', () => app.go('today'));
  root.querySelectorAll('[data-mnav]').forEach(b => b.onclick = () => {
    app.mealYM = addMonthsISO(`${ym}-01`, Number(b.dataset.mnav)).slice(0, 7);
    app.render();
  });
  onClick(root, '[data-mnow]', () => { app.mealYM = todayISO().slice(0, 7); app.render(); });
  onClick(root, '[data-mgo]', () => openSettings('school'));
  onClick(root, '[data-mview]', (e, b) => {
    const v = b.dataset.mview === 'list' ? 'list' : 'cal';
    if (app.mealView === v) return;
    app.mealView = v;
    app.render();
  });
  onClick(root, '[data-mday]', (e, row) => {
    const d = row.dataset.mday;
    if (!d) return;
    app.date = d;
    app.go('today');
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
    cells.push({ d: isoOf(dt) });
  }
  while (cells.length % 5) cells.push({ pad: true });
  return cells;
}

/* ───────── 달력형 칸 ───────── */
function cellHTML(c, days) {
  if (c.pad) return '<div class="mcell pad" aria-hidden="true"></div>';
  const d = c.d;
  const day = days[d];
  const isToday = d === todayISO();
  const dn = Number(d.slice(8, 10));
  const head = (extra = '') => `<div class="mcd"><b>${dn}</b><span>${wdName(d)}</span>${isToday ? '<i class="mtag">오늘</i>' : ''}<span class="push"></span>${extra}</div>`;
  if (!day) {
    return `<div class="mcell nodata ${isToday ? 'today' : ''}" data-mday="${d}" title="${esc(korDate(d))} — 눌러서 오늘 일지로">
      ${head()}<div class="mnone">식단 없음</div>
    </div>`;
  }
  const map = dishHits(day);
  const lines = (day.dishes || []).map(x => {
    const hit = map.get(x.name);
    if (!hit) return `<div class="dline"><span class="dnm">${esc(x.name)}</span></div>`;
    const who = whoShort(hit);
    const full = whoText(hit);
    return `<div class="dline alr" title="${esc(x.name)} → ${esc(full)}">
      <span class="dnm">⚠ ${esc(x.name)}</span><span class="dwho">${esc(who)}</span>
    </div>`;
  }).join('');
  return `<div class="mcell ${isToday ? 'today' : ''}" data-mday="${d}" title="${esc(korDate(d))} · 눌러서 오늘 일지로">
    ${head(`<i class="kcal">${esc(day.cal || '')}</i>`)}
    <div class="mlines">${lines}</div>
  </div>`;
}

function calBody(cells, days) {
  const rows = Math.ceil(cells.length / 5);
  return `
    <div class="mcal">
      <div class="mcal-dow">${WD_KO.map(w => `<span>${w}</span>`).join('')}</div>
      <div class="mcal-grid ${rows >= 6 ? 'six' : ''}">${cells.map(c => cellHTML(c, days)).join('')}</div>
    </div>`;
}

/* ───────── 리스트형 줄 ───────── */
function listRowHTML(c, days) {
  if (c.pad) return '';
  const d = c.d;
  const day = days[d];
  const dn = Number(d.slice(8, 10));
  const isToday = d === todayISO();
  if (!day) {
    return `<div class="mlrow nodata ${isToday ? 'today' : ''}" data-mday="${d}" title="${esc(korDate(d))} — 눌러서 오늘 일지로">
      <span class="md">${dn} <i>${wdName(d)}</i></span>
      <span class="mm"><span class="mnone">식단 없음</span></span>
      <span class="mal"><span class="none">—</span></span>
    </div>`;
  }
  const map = dishHits(day);
  const menu = (day.dishes || []).map(x => {
    const name = map.has(x.name)
      ? `<mark title="${esc(x.name)} → ${esc(whoText(map.get(x.name)))}">${esc(x.name)}</mark>`
      : `<span class="dm">${esc(x.name)}</span>`;
    return name;
  }).join('<span class="sep">·</span>');
  const pairs = [];
  (day.dishes || []).forEach(x => { const hit = map.get(x.name); if (hit) pairs.push(`⚠ ${x.name} → ${whoText(hit)}`); });
  return `<div class="mlrow ${isToday ? 'today' : ''}" data-mday="${d}" title="${esc(korDate(d))} · 눌러서 오늘 일지로">
    <span class="md">${dn} <i>${wdName(d)}</i></span>
    <span class="mm">${menu}</span>
    <span class="mal" title="${esc(pairs.join(' · '))}">${pairs.length ? esc(pairs.join(' · ')) : '<span class="none">알레르기 없음</span>'}</span>
  </div>`;
}

function listBody(cells, days) {
  return `<div class="mlist">
    <div class="mlrow head"><span class="md">날짜</span><span class="mm">식단</span><span class="mal">알레르기 · 대상 음식</span></div>
    ${cells.map(c => listRowHTML(c, days)).join('')}
  </div>`;
}

/* ───────── 위쪽 요약 바 · 그리기 ───────── */
function paintBar(root, days) {
  const chips = root.querySelector('#alChips');
  const hitEl = root.querySelector('#mealHit');
  if (!chips) return;
  const list = students().filter(s => (s.allergies || []).length);
  const today = days ? days[todayISO()] : null;
  const todayHit = today ? allergyHits(today) : [];
  chips.innerHTML = list.length
    ? list.map(s => {
      const names = (s.allergies || []).join('·');
      const on = todayHit.some(h => h.student.id === s.id);
      return `<span class="mchip ${on ? 'today' : ''}" title="${esc(s.name)} · ${esc(names)}${on ? ' · 오늘 급식에 해당 음식' : ''}"><b>${esc(s.name)}</b><em>${esc(names)}</em></span>`;
    }).join('')
    : '<span class="mchip none">학생정보에 적어 둔 알레르기가 없습니다</span>';
  if (hitEl) {
    const n = todayHit.length;
    hitEl.textContent = n ? `오늘 알레르기 ${n}명` : '오늘 알레르기 없음';
    hitEl.classList.toggle('zero', !n);
  }
}

async function paint(root, ym) {
  const body = root.querySelector('#mealBody');
  const src = root.querySelector('#mealSrc');
  const sub = root.querySelector('#mealSub');
  if (!body) return;
  let r = null;
  try { r = await loadMonth(ym); } catch (e) { r = null; }
  if (!body.isConnected) return;
  if (!r || !r.days || !Object.keys(r.days).length) {
    body.innerHTML = `<div class="empty" style="padding:20px">이 달 급식 정보가 없습니다 · [학교·급식 설정]에서 학교를 등록하면 NEIS에서 받아옵니다</div>`;
    if (src) src.textContent = '';
    if (sub) sub.textContent = schoolConfigured() ? '식단 없음' : '학교 미등록';
    paintBar(root, null);
    return;
  }
  const days = r.days;
  const keys = Object.keys(days).sort();
  const hitDays = keys.filter(d => allergyHits(days[d]).length);
  if (src) src.textContent = r.source === 'neis' ? '· NEIS' : '· 예시 식단';
  if (sub) sub.textContent = `${keys.length}일 · 알레르기 주의 ${hitDays.length}일`;

  const cells = monthCells(ym);
  body.innerHTML = app.mealView === 'list' ? listBody(cells, days) : calBody(cells, days);
  paintBar(root, days);
  fitCells(body);
}

/* ───────── v1.4.2 — 메뉴가 많아도 한 칸에 다 들어오게 글자 크기·줄간격 자동 축소 ─────────
   · 5개 이하는 기본(12px/16px), 6개부터 조금씩 줄여 칸 높이에 맞춘다 (최소 6.5px)
   · 칸 높이는 달력 줄 수에 따라 달라지므로 실제로 넘치는지 재어 가며 줄인다 */
function fitCells(body) {
  const boxes = [...body.querySelectorAll('.mcell .mlines')];
  const run = () => {
    boxes.forEach(box => {
      if (!box.isConnected) return;
      const lines = [...box.children];
      if (!lines.length) return;
      const maxH = box.clientHeight;
      if (!maxH) return;
      // 9가지 이상은 두 칸으로 나눠 적는다 — 글자가 너무 작아지지 않게
      const cols2 = lines.length >= 9;
      box.classList.toggle('cols2', cols2);
      if (cols2) box.style.gridTemplateRows = `repeat(${Math.ceil(lines.length / 2)}, auto)`;
      const ratio = cols2 ? 1.3 : lines.length >= 6 ? 1.24 : 1.32;
      let fs = cols2 ? 10.5 : 12;
      const paint = () => {
        const lh = Math.max(7.3, +(fs * ratio).toFixed(2));
        lines.forEach(l => {
          l.style.fontSize = fs.toFixed(2) + 'px';
          l.style.lineHeight = lh + 'px';
        });
      };
      paint();
      let guard = 0;
      while (box.scrollHeight > maxH + 1 && fs > (cols2 ? 8 : 6.8) && guard++ < 24) {
        fs -= 0.25;
        paint();
      }
      const dense = lines.length >= 9 ? 'dense3' : lines.length >= 6 ? 'dense2' : '';
      box.parentElement.classList.remove('dense2', 'dense3');
      if (dense) box.parentElement.classList.add(dense);
      box.parentElement.dataset.menus = lines.length;
    });
  };
  requestAnimationFrame(run);
  if (app.onCleanup) {
    const ro = new ResizeObserver(() => { try { run(); } catch (e) { /* 무시 */ } });
    ro.observe(body);
    app.onCleanup(() => { try { ro.disconnect(); } catch (e) { /* 무시 */ } });
  }
}
