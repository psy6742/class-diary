/* ══════════════════════════════════════════════════════════════
   room-pop.js — v1.8.7 오늘 시간표 「그날만 특별실」 팝오버 (아이패드·데스크탑)
   · 과목 옆 특별실 배지(또는 은은한 ＋)를 누르면 그 교시 옆에 뜬다
   · 고른 특별실은 그 날짜·그 교시에만 적용(per-date override, days[날짜].roomOv)
     — 요일 기본 시간표(.room)·반복 규칙(roomRules)·다른 날짜는 절대 건드리지 않는다
   · [없음(해제)] 는 그 날짜·교시의 특별실만 해제 (반복 기본값이 있으면 그날만 가림)
   · [반복 규칙 관리 ›] → 설정 → 학사일정의 특별실 규칙 블록으로
   ══════════════════════════════════════════════════════════════ */
import { specialRoomOn, dayRoomOverride, setDayRoom, roomChips, roomIcon, touch } from './store.js';
import { esc } from './util.js';
import { toast } from './ui.js';
import { openSettings } from './views/settings.js';

let cur = null;      // { el, anchor, onDown, onKey, onScroll, onResize }

export function isRoomPopOpen() { return !!cur; }

export function closeRoomPop() {
  const c = cur;
  if (!c) return;
  cur = null;
  document.removeEventListener('pointerdown', c.onDown, true);
  document.removeEventListener('keydown', c.onKey, true);
  window.removeEventListener('scroll', c.onScroll, true);
  window.removeEventListener('resize', c.onResize);
  if (c.el && c.el.parentNode) c.el.remove();
}

/** 반복 규칙 관리 — 설정 → 학사일정의 ‘특별실 사용 조건’ 블록으로 이동 */
export function openRoomRules() {
  closeRoomPop();
  try {
    openSettings('schedule');
    setTimeout(() => {
      const blk = document.querySelector('#modalRoot .specrules');
      if (!blk) return;
      const bd = blk.closest ? blk.closest('.modal-bd') : null;
      if (bd) {
        /* 설정 창의 탭 줄(.settabs)은 sticky 라서 블록을 맨 위로 올리면 제목이 탭 뒤에 가린다 → 탭 높이만큼 아래로 */
        const tabs = bd.querySelector('.settabs');
        const sticky = tabs ? tabs.getBoundingClientRect().height : 0;
        const delta = blk.getBoundingClientRect().top - bd.getBoundingClientRect().top;
        const top = Math.max(0, bd.scrollTop + delta - sticky - 6);
        try { bd.scrollTo({ top, behavior: 'instant' }); } catch (e) { bd.scrollTop = top; }
      } else if (typeof blk.scrollIntoView === 'function') blk.scrollIntoView({ block: 'start' });
    }, 90);
  } catch (e) { /* 설정 창을 못 열어도 앱은 그대로 */ }
}

/** 바꾼 뒤 결과 안내 — v = 고른 이름('' = 해제), after = 바꾼 뒤 그 교시 특별실 */
export function roomChangeToast(no, v, after) {
  if (v) toast(`${no}교시 특별실: ${v} — 오늘만 적용`, 'ok');
  else if (!after) toast(`${no}교시 특별실 해제 — 오늘만 적용`, 'ok');
  else toast(`${no}교시 특별실을 바꿨어요 — 오늘만 적용`, 'ok');
}

/**
 * 팝오버를 연다.
 * @param {{date:string, no:number, idx?:number, subject?:string, anchor:Element, onChanged?:Function}} opts
 */
export function openRoomPop(opts) {
  const { date, no, anchor, onChanged } = opts || {};
  if (!date || no == null) return null;
  closeRoomPop();

  const curRoom = specialRoomOn(date, no);
  const ov = dayRoomOverride(date, no);
  const chips = roomChips();

  const el = document.createElement('div');
  el.className = 'roompop';
  el.id = 'roomPop';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', `${no}교시 특별실`);
  el.innerHTML = `
    <div class="rp-hd">
      <div class="rp-tt">
        <b>${esc(no)}교시 특별실</b>
        <span class="rp-cur">${curRoom ? `${roomIcon(curRoom)} ${esc(curRoom)}${ov !== undefined ? ' · 오늘만' : ' · 반복'}` : '지금 없음'}</span>
      </div>
      <button type="button" class="rp-x" aria-label="닫기" title="닫기">×</button>
    </div>
    <div class="rp-chips">
      ${chips.map(c => `<button type="button" class="rp-chip${curRoom === c ? ' on' : ''}" data-room="${esc(c)}">${roomIcon(c)} ${esc(c)}</button>`).join('')}
    </div>
    <div class="rp-input">
      <input type="text" id="rpCustom" class="tin" placeholder="직접 입력 (예: 가사실)" autocomplete="off" aria-label="특별실 직접 입력">
      <button type="button" class="rp-apply" id="rpApply">적용</button>
    </div>
    <div class="rp-bot">
      <button type="button" class="rp-none" id="rpNone">없음(해제)</button>
      <button type="button" class="rp-link" id="rpRules">반복 규칙 관리 ›</button>
    </div>`;

  // 화면 밖으로 나가지 않게 자리 잡기 (교시 줄 바로 아래, 아래가 좁으면 위로)
  el.style.visibility = 'hidden';
  document.body.appendChild(el);
  const r = anchor && anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : null;
  const pw = el.offsetWidth || 320;
  const ph = el.offsetHeight || 220;
  const vw = window.innerWidth || 1180;
  const vh = window.innerHeight || 820;
  let left = r ? r.left - 14 : Math.round((vw - pw) / 2);
  if (left + pw > vw - 8) left = vw - pw - 8;
  if (left < 8) left = 8;
  let top = r ? r.bottom + 6 : 80;
  if (top + ph > vh - 8) top = r ? Math.max(8, r.top - ph - 6) : Math.max(8, vh - ph - 8);
  if (top < 8) top = 8;
  el.style.left = `${Math.round(left)}px`;
  el.style.top = `${Math.round(top)}px`;
  el.style.visibility = '';

  const input = el.querySelector('#rpCustom');
  const apply = (name) => {
    const v = String(name == null ? '' : name).trim();
    const after = setDayRoom(date, no, v);
    closeRoomPop();
    if (typeof onChanged === 'function') { try { onChanged(after); } catch (e) { /* 무시 */ } }
    touch();
    roomChangeToast(no, v, after);
  };

  el.querySelector('.rp-x').onclick = () => closeRoomPop();
  el.querySelectorAll('.rp-chip').forEach(b => { b.onclick = () => apply(b.dataset.room); });
  el.querySelector('#rpApply').onclick = () => {
    const v = input.value.trim();
    if (!v) { toast('특별실 이름을 적어 주세요', 'err'); input.focus(); return; }
    apply(v);
  };
  input.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    e.stopPropagation();
    el.querySelector('#rpApply').click();
  });
  el.querySelector('#rpNone').onclick = () => apply('');
  el.querySelector('#rpRules').onclick = () => openRoomRules();

  const onDown = e => {
    const t = e.target;
    if (el.contains(t)) return;
    if (anchor && anchor.contains && anchor.contains(t)) return;   // 배지를 다시 누르면 아래 click 이 새로 연다
    closeRoomPop();
  };
  const onKey = e => {
    if (e.key !== 'Escape') return;
    if (document.body.classList.contains('sr-open')) return;   // 자리 정하기 전체화면이 열려 있으면 Esc 는 그 화면이 닫는다
    e.preventDefault();
    e.stopPropagation();
    closeRoomPop();
  };
  const onScroll = e => { if (!(e && el.contains(e.target))) closeRoomPop(); };
  const onResize = () => closeRoomPop();
  document.addEventListener('pointerdown', onDown, true);
  document.addEventListener('keydown', onKey, true);
  window.addEventListener('scroll', onScroll, true);
  window.addEventListener('resize', onResize);

  cur = { el, anchor, onDown, onKey, onScroll, onResize };
  if (!('ontouchstart' in window)) setTimeout(() => { if (cur && cur.el === el && el.isConnected) input.focus(); }, 40);
  return el;
}
