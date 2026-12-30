/* ══════════════════════════════════════════════════════════════
   info-reorder.js — v1.7.6 ≡(선 세 개) 손잡이로 정보 항목 순서 바꾸기
   · 손잡이([data-draghandle])를 잡고 위아래로 끌면 같은 목록([data-sort-list]) 안에서
     항목(자식 [data-sort-id])의 순서를 바꾼다 — 마우스·터치 Pointer Events 모두.
   · 손잡이에서 시작한 터치만 touch-action:none(CSS) 이라 목록을 스크롤할 때는 충돌하지 않는다.
   · 다 놓으면 onReorder(orderedIds, listEl) 를 부른다 — 저장(touch)·다시 그리기는 부르는 쪽 몫.
   · 키보드: 손잡이에 포커스를 두고 ↑/↓ 를 누르면 한 칸씩 옮긴다.
   ══════════════════════════════════════════════════════════════ */

/** ≡ 선 세 개 아이콘 (보기·복사·수정 버튼과 같은 24 그리드) */
export const DRAG_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M5 7h14"/><path d="M5 12h14"/><path d="M5 17h14"/></svg>';

const HANDLE = '[data-draghandle]';
const ITEM = '[data-sort-id]';

/**
 * 목록 컨테이너에 ≡ 손잡이 끌기·↑↓ 키를 붙인다.
 * @param {Element} container 이벤트를 받을 바깥 요소 (한 번만 붙는다)
 * @param {{onReorder:(ids:string[], listEl:Element)=>void}} opts 순서가 바뀌었을 때
 */
export function attachInfoReorder(container, opts = {}) {
  if (!container || container.__infoReorderBound) return;
  container.__infoReorderBound = true;

  let drag = null;

  const itemsOf = listEl => [...listEl.children].filter(el => el.nodeType === 1 && el.matches && el.matches(ITEM));

  function onDown(e) {
    if (drag) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const handle = e.target && e.target.closest ? e.target.closest(HANDLE) : null;
    if (!handle || !container.contains(handle)) return;
    const row = handle.closest(ITEM);
    if (!row) return;
    const listEl = row.closest('[data-sort-list]') || row.parentElement;
    if (!listEl) return;
    const items = itemsOf(listEl);
    if (items.length < 2) return;              // 한 항목뿐이면 바꿀 순서가 없다

    const rects = items.map(el => el.getBoundingClientRect());
    const fromIdx = items.indexOf(row);
    const gap = fromIdx + 1 < rects.length
      ? Math.max(0, rects[fromIdx + 1].top - rects[fromIdx].bottom)
      : Math.max(0, rects[fromIdx].top - rects[fromIdx - 1].bottom);

    drag = {
      pointerId: e.pointerId, handle, row, listEl, items, rects, fromIdx, gap,
      startY: e.clientY, moved: false, next: items.slice(),
      order0: items.map(el => el.dataset.sortId),
    };
    e.preventDefault();
    try { handle.setPointerCapture(e.pointerId); } catch (err) { /* 무시 */ }
    row.classList.add('sort-row-drag');
    document.body.classList.add('sort-dragging');
    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerup', onUp, true);
    window.addEventListener('pointercancel', onUp, true);
  }

  /** 미리보기: 끌고 있는 항목은 손가락을 따라, 나머지는 새 자리로 밀려난 만큼만 옮긴다 */
  function layout(next, dy) {
    const { items, rects, gap, row } = drag;
    const tops = new Map();
    let y = rects[0].top;
    next.forEach(el => {
      const i = items.indexOf(el);
      tops.set(el, y);
      y += rects[i].height + gap;
    });
    items.forEach((el, i) => {
      if (el === row) {
        el.style.position = 'relative';
        el.style.zIndex = '6';
        el.style.transform = `translateY(${dy.toFixed(1)}px)`;
      } else {
        const shift = tops.get(el) - rects[i].top;
        el.style.transform = Math.abs(shift) > 0.05 ? `translateY(${shift.toFixed(1)}px)` : '';
      }
    });
  }

  /** 지금 손가락 위치(중심)가 다른 항목들 사이 어디에 놓이는지 */
  function orderFor(dy) {
    const { items, rects, fromIdx, row } = drag;
    const center = rects[fromIdx].top + rects[fromIdx].height / 2 + dy;
    const others = items.filter((el, i) => i !== fromIdx);
    let ins = 0;
    others.forEach(el => {
      const i = items.indexOf(el);
      if (rects[i].top + rects[i].height / 2 < center) ins++;
    });
    const next = others.slice();
    next.splice(ins, 0, row);
    return next;
  }

  function onMove(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    if (!drag.row.isConnected) { endDrag(); return; }
    const dy = e.clientY - drag.startY;
    if (!drag.moved && Math.abs(dy) < 4) return;      // 작게 흔들린 탭은 끌기로 보지 않는다
    drag.moved = true;
    e.preventDefault();
    drag.next = orderFor(dy);
    layout(drag.next, dy);
  }

  function endDrag() {
    if (!drag) return null;
    const d = drag;
    drag = null;
    window.removeEventListener('pointermove', onMove, true);
    window.removeEventListener('pointerup', onUp, true);
    window.removeEventListener('pointercancel', onUp, true);
    try { if (d.handle.releasePointerCapture) d.handle.releasePointerCapture(d.pointerId); } catch (err) { /* 무시 */ }
    document.body.classList.remove('sort-dragging');
    d.row.classList.remove('sort-row-drag');
    d.items.forEach(el => { el.style.transform = ''; el.style.zIndex = ''; el.style.position = ''; });
    return d;
  }

  function onUp(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const moved = drag.moved;
    const cancelled = e.type === 'pointercancel';
    const ids = drag.next.map(el => el.dataset.sortId);
    const changed = moved && ids.join('|') !== drag.order0.join('|');
    const listEl = drag.listEl;
    endDrag();
    if (changed && !cancelled && typeof opts.onReorder === 'function') opts.onReorder(ids, listEl);
  }

  function onKey(e) {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    const handle = e.target && e.target.closest ? e.target.closest(HANDLE) : null;
    if (!handle || !container.contains(handle)) return;
    const row = handle.closest(ITEM);
    if (!row) return;
    const listEl = row.closest('[data-sort-list]') || row.parentElement;
    const items = itemsOf(listEl);
    const idx = items.indexOf(row);
    const to = idx + (e.key === 'ArrowUp' ? -1 : 1);
    if (idx < 0 || to < 0 || to >= items.length) return;
    e.preventDefault();
    const ids = items.map(el => el.dataset.sortId);
    const [one] = ids.splice(idx, 1);
    ids.splice(to, 0, one);
    if (typeof opts.onReorder === 'function') opts.onReorder(ids, listEl);
  }

  container.addEventListener('pointerdown', onDown);
  container.addEventListener('keydown', onKey);
}
