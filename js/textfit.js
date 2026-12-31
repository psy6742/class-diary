/* ══════════════════════════════════════════════════════════════
   textfit.js — v1.8.3 긴 ‘한 줄 진도’·‘쪽수’ 자동 맞춤
   · 오늘 시간표(수업 탭) 왼쪽 교시 칸:
     - 한 줄 진도(.pr14): 한 줄에 안 들어가면 최대 2줄 + 글씨 자동 축소(12.5→10.5~11px)
       줄 높이·다음 칸을 밀지 않게 줄 안에서만 맞춘다.
     - 쪽수(.pg14.two): ‘/’ 기준으로 줄바꿈한 2줄을 글씨 자동 축소로 줄 안에 맞춘다.
   · 주간 보기(.week-cell .pr): 칸 안에 긴 진도가 들어가면 글씨를 자동 축소해
     최대한 전체 문장이 잘리지 않고 보이게 한다(그래도 길면 3줄 … 유지).
   ══════════════════════════════════════════════════════════════ */

function fits(el, maxW, maxH) {
  return el.scrollWidth <= maxW + 1 && el.scrollHeight <= maxH + 1;
}

/* ───────── 오늘 시간표 — 한 교시 줄 ───────── */
function fitPrCell(row, el) {
  el.style.removeProperty('font-size');
  el.classList.remove('two', 'clamp2');
  el.removeAttribute('data-fs');
  const cs = getComputedStyle(el);
  if (el.scrollWidth <= el.clientWidth + 1) {               // 한 줄에 다 들어간다 — 그대로
    el.dataset.fs = String(parseFloat(cs.fontSize) || '');
    return;
  }
  el.classList.add('two');                                  // 두 줄 허용 — 두 줄이 되면 글씨를 먼저 11px로 줄인다(12.5~13 → 11)
  const base = parseFloat(cs.fontSize) || 13;
  const minFs = window.innerWidth < 1100 ? 9.5 : 10;
  const rowH = row.clientHeight;
  const maxH = Math.max(20, rowH - 3);                      // 줄(교시 칸)을 넘지 않게
  let fs = Math.min(base, 11);
  for (; fs >= minFs; fs -= 0.5) {
    el.style.setProperty('font-size', fs + 'px', 'important');
    const lineCap = fs * 1.2 * 2 + 2.5;                     // 최대 2줄 높이
    if (el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= Math.min(maxH, lineCap) + 0.5) break;
  }
  if (fs < minFs) fs = minFs;
  el.style.setProperty('font-size', fs + 'px', 'important');
  const cap = Math.min(maxH, fs * 1.2 * 2 + 2.5);
  if (el.scrollHeight > cap + 0.5) el.classList.add('clamp2');   // 그래도 길면 2줄 말줄임
  el.dataset.fs = fs.toFixed(1);
}

function fitPgCell(row, el) {
  el.style.removeProperty('font-size');
  el.classList.remove('clamp');
  if (!el.classList.contains('two')) return;
  const cs = getComputedStyle(el);
  const base = parseFloat(cs.fontSize) || 10.5;
  const minFs = 8.5;
  const maxH = Math.max(20, row.clientHeight - 4);
  let fs = base;
  const capOf = f => Math.min(maxH, f * 1.14 * 2 + 3);     // ‘/’ 기준 2줄까지만
  for (; fs >= minFs; fs -= 0.5) {
    el.style.setProperty('font-size', fs + 'px', 'important');
    if (el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= capOf(fs) + 0.5) break;
  }
  if (fs < minFs) fs = minFs;
  el.style.setProperty('font-size', fs + 'px', 'important');
  if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > capOf(fs) + 0.5) el.classList.add('clamp');
  el.dataset.fs = fs.toFixed(1);
}

/** 오늘 시간표 카드 전체(또는 한 줄만) 맞춤 */
export function fitTodayTimetable(root, onlyRow) {
  if (!root) return;
  const rows = onlyRow ? [onlyRow] : Array.from(root.querySelectorAll('#ttCard .period.p14:not(.lunch14):not(.leave14)'));
  rows.forEach(row => {
    const pr = row.querySelector('.pr14');
    if (pr && !pr.classList.contains('empty')) fitPrCell(row, pr);
    else if (pr) { pr.style.removeProperty('font-size'); pr.classList.remove('two', 'clamp2'); pr.removeAttribute('data-fs'); }
    const pg = row.querySelector('.pg14');
    if (pg && !pg.classList.contains('none')) fitPgCell(row, pg);
    else if (pg) { pg.style.removeProperty('font-size'); pg.classList.remove('clamp'); pg.removeAttribute('data-fs'); }
  });
}

/* ───────── 주간 보기 — 교시 칸 진도 ───────── */
export function fitWeekProgress(root) {
  if (!root) return;
  const cells = root.querySelectorAll('.week-grid .week-cell');
  cells.forEach(cell => {
    const pr = cell.querySelector('.pr');
    if (!pr) return;
    pr.style.removeProperty('font-size');
    pr.classList.remove('fit', 'clamp');
    pr.removeAttribute('data-fs');
    const cs = getComputedStyle(cell);
    const padT = parseFloat(cs.paddingTop) || 0;
    const padB = parseFloat(cs.paddingBottom) || 0;
    const sj = cell.querySelector('.sj');
    const sjH = sj ? sj.getBoundingClientRect().height : 0;
    const avail = cell.clientHeight - padT - padB - sjH - 1;   // 진도에 쓸 수 있는 남은 높이
    const base = parseFloat(getComputedStyle(pr).fontSize) || 12;
    const minFs = 8;
    pr.classList.add('fit');
    let fs = base;
    for (; fs >= minFs; fs -= 0.5) {
      pr.style.setProperty('font-size', fs + 'px', 'important');
      if (pr.scrollHeight <= avail + 0.5) break;
    }
    if (fs < minFs) fs = minFs;
    pr.style.setProperty('font-size', fs + 'px', 'important');
    if (pr.scrollHeight > avail + 0.5) pr.classList.add('clamp');
    pr.dataset.fs = fs.toFixed(1);
  });
}

/** 글꼴이 늦게 준비돼도 한 번 더 맞춘다 */
export function refitWhenFonts(root, fn) {
  try {
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => { if (root && root.isConnected) fn(); });
    }
  } catch (e) { /* 무시 */ }
}
