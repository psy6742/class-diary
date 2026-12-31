/* ══════════════════════════════════════════════════════════════
   ui.js — 모달 · 토스트 · 확인창 · 복사
   v1.3: onClick 위임은 '루트마다 리스너 1개'로 고정 —
         render*()가 여러 번 돌아도 같은 클릭이 여러 번 실행되지 않는다.
   ══════════════════════════════════════════════════════════════ */
import { esc, todayISO, pad2 } from './util.js';

let modalStack = [];
const openKeys = new Map();     // key → modal api (같은 key 중복 방지)
export const modalRoot = () => document.getElementById('modalRoot');

/* ══════════════════════════════════════════════════════════════
   v1.8.5 — 실제 평가 날짜(input[type=date]) 세로 가운데 정렬
   · iPad Safari 는 네이티브 date 입력칸의 display:flex 를 무시하고 글씨를 좌상단에 붙인다.
   · 평가 등록·수정 창(.evform)의 date 입력칸을 .datefield 로 감싸고,
     네이티브 글씨는 투명하게 둔 채 그 위에 flex 가운데 정렬한 표시 글씨(.dateface)를 얹는다.
     (값이 바뀔 때마다 input/change 이벤트로 표시를 맞춘다 — 실제 값은 원래 input 에 그대로 있다) */
export function decorateEvalDateInputs(scope) {
  if (!scope) return;
  scope.querySelectorAll('.evform input[type="date"]').forEach(inp => {
    if (inp.dataset.dateface === '1') return;
    const wrap = document.createElement('span');
    wrap.className = 'datefield';
    inp.parentNode.insertBefore(wrap, inp);
    wrap.appendChild(inp);
    const face = document.createElement('span');
    face.className = 'dateface';
    face.setAttribute('aria-hidden', 'true');
    wrap.appendChild(face);
    inp.dataset.dateface = '1';
    const sync = () => {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(inp.value || '').slice(0, 10));
      if (m) { face.textContent = `${m[1]}. ${Number(m[2])}. ${Number(m[3])}.`; wrap.classList.remove('empty'); }
      else { face.textContent = '날짜 선택'; wrap.classList.add('empty'); }
    };
    inp.addEventListener('input', sync);
    inp.addEventListener('change', sync);
    sync();
  });
}

export function openModal(opts) {
  const o = Object.assign({ title: '', sub: '', body: '', footer: '', size: '', onMount: null, closable: true, onClose: null, key: '', titleHtml: '' }, opts);

  // 같은 key의 모달이 이미 떠 있으면 하나만 남긴다
  if (o.key && openKeys.has(o.key)) {
    const prev = openKeys.get(o.key);
    try { prev.close(); } catch (e) { /* 무시 */ }
    openKeys.delete(o.key);
  }

  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.innerHTML = `
    <div class="modal ${o.size}" role="dialog" aria-modal="true" aria-label="${esc(o.title)}">
      <div class="modal-hd">
        <div class="mhd-main"><h3>${o.titleHtml || esc(o.title)}</h3>${o.sub ? `<div class="sub">${esc(o.sub)}</div>` : ''}</div>
        <div class="mhd-extra"></div>
        <button class="x" type="button" aria-label="닫기">✕</button>
      </div>
      <div class="modal-bd">${o.body}</div>
      ${o.footer ? `<div class="modal-ft">${o.footer}</div>` : ''}
    </div>`;
  const close = () => {
    if (!bg.parentNode) return;
    bg.remove();
    modalStack = modalStack.filter(m => m !== bg);
    document.removeEventListener('keydown', escKey);
    if (o.key && openKeys.get(o.key) === api) openKeys.delete(o.key);
    if (typeof o.onClose === 'function') o.onClose();
  };
  const escKey = e => {
    if (e.key !== 'Escape') return;
    if (modalStack[modalStack.length - 1] !== bg) return;  // 가장 위 모달만 닫는다
    e.preventDefault();
    close();
  };
  bg.addEventListener('mousedown', e => { if (e.target === bg && o.closable) close(); });
  bg.querySelector('.x').addEventListener('click', () => { if (o.closable) close(); });
  modalRoot().appendChild(bg);
  modalStack.push(bg);
  decorateEvalDateInputs(bg.querySelector('.modal-bd'));
  document.addEventListener('keydown', escKey);
  const api = {
    el: bg, modalEl: bg.querySelector('.modal'), bodyEl: bg.querySelector('.modal-bd'),
    footerEl: bg.querySelector('.modal-ft'), extraEl: bg.querySelector('.mhd-extra'), close
  };
  if (o.key) openKeys.set(o.key, api);
  if (typeof o.onMount === 'function') o.onMount(api);
  // 첫 입력칸 포커스
  const first = bg.querySelector('.modal-bd input:not([type=hidden]), .modal-bd textarea');
  if (first && !('ontouchstart' in window)) setTimeout(() => { if (bg.isConnected) first.focus(); }, 40);
  return api;
}

export function closeAllModals() {
  [...modalStack].reverse().forEach(bg => { bg.remove(); });
  modalStack = [];
  openKeys.clear();
}

export function confirmDlg(message, opts = {}) {
  return new Promise(resolve => {
    let done = false;
    openModal({
      title: opts.title || '확인', size: 'slim', closable: true,
      body: `<div style="font-size:13px;line-height:1.6;color:var(--t-tx1)">${message}</div>`,
      footer: `<button class="btn soft" data-a="no">${esc(opts.cancel || '취소')}</button><div class="push"><button class="btn ${opts.danger ? 'danger' : 'primary'}" data-a="yes">${esc(opts.ok || '확인')}</button></div>`,
      onMount: ({ el, close }) => {
        el.querySelector('[data-a=no]').onclick = () => { if (done) return; done = true; close(); resolve(false); };
        el.querySelector('[data-a=yes]').onclick = () => { if (done) return; done = true; close(); resolve(true); };
        el.querySelector('.x').addEventListener('click', () => { if (done) return; done = true; resolve(false); });
      },
      onClose: () => { if (!done) { done = true; resolve(false); } }
    });
  });
}

export function promptDlg(opts = {}) {
  return new Promise(resolve => {
    let done = false;
    openModal({
      title: opts.title || '입력', size: 'slim',
      body: `<div class="field"><label>${esc(opts.label || '내용')}</label><input type="text" id="pd-in" value="${esc(opts.value || '')}" placeholder="${esc(opts.placeholder || '')}"></div>`,
      footer: `<button class="btn soft" data-a="no">취소</button><div class="push"><button class="btn primary" data-a="yes">확인</button></div>`,
      onMount: ({ el, close }) => {
        const inp = el.querySelector('#pd-in');
        const ok = () => { if (done) return; done = true; const v = inp.value.trim(); close(); resolve(v || null); };
        const no = () => { if (done) return; done = true; close(); resolve(null); };
        el.querySelector('[data-a=yes]').onclick = ok;
        el.querySelector('[data-a=no]').onclick = no;
        el.querySelector('.x').addEventListener('click', no);
        inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); ok(); } });
        setTimeout(() => { inp.focus(); inp.select(); }, 40);
      }
    });
  });
}

export function toast(msg, type = '') {
  const root = document.getElementById('toastRoot');
  if (!root) return;
  const t = document.createElement('div');
  t.className = 'toast ' + type;
  t.textContent = msg;
  root.appendChild(t);
  setTimeout(() => { t.style.opacity = '0'; t.style.transition = 'opacity .25s'; }, 2100);
  setTimeout(() => t.remove(), 2500);
}

export async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (e) { /* 아래로 */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch (e) { return false; }
}

export function emptyBox(text, icon = '·') {
  return `<div class="empty"><span style="opacity:.6">${icon}</span>${esc(text)}</div>`;
}

/* ══════════════════════════════════════════════════════════════
   v1.4 — 날짜 달력 고르기 (할 일의 '언제')
   · 버튼을 누르면 달력이 뜨고, 누른 날짜를 onPick(YYYY-MM-DD) 로 돌려준다.
   · onClear 를 주면 '날짜 지우기' 를 함께 보여 준다.
   ══════════════════════════════════════════════════════════════ */
export function openDatePicker(opts = {}) {
  const { value = '', onPick, onClear, title = '언제까지 할까요?', hint = '' } = opts;
  const WD = ['일', '월', '화', '수', '목', '금', '토'];
  const isISO = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
  let sel = isISO(value) ? value : '';
  let ym = (sel || todayISO()).slice(0, 7);        // 'YYYY-MM'

  const body = `<div class="dpick" id="dpick">
    <div class="dp-hd">
      <button type="button" class="dp-nav" data-dp="prev" aria-label="지난달">◀</button>
      <b id="dpTitle"></b>
      <button type="button" class="dp-nav" data-dp="next" aria-label="다음달">▶</button>
    </div>
    <div class="dp-wd">${WD.map(w => `<span>${w}</span>`).join('')}</div>
    <div class="dp-grid" id="dpGrid"></div>
    ${hint ? `<div class="hint" style="margin-top:6px">${esc(hint)}</div>` : ''}
  </div>`;

  openModal({
    key: 'datepick', title, size: 'slim', body,
    footer: `<button class="btn soft" data-a="cancel">취소</button>${onClear ? '<button class="btn soft" data-a="clear">날짜 지우기</button>' : ''}
      <div class="push"><button class="btn primary" data-a="today">오늘</button></div>`,
    onMount: ({ el, close }) => {
      const grid = el.querySelector('#dpGrid');
      const ttl = el.querySelector('#dpTitle');
      const draw = () => {
        const [y, m] = ym.split('-').map(Number);
        ttl.textContent = `${y}년 ${m}월`;
        const first = new Date(y, m - 1, 1).getDay();
        const days = new Date(y, m, 0).getDate();
        const prevDays = new Date(y, m - 1, 0).getDate();
        const cells = [];
        for (let i = first - 1; i >= 0; i--) cells.push({ d: `${ym.slice(0, 4)}-${pad2(m - 1 < 1 ? 12 : m - 1)}-${pad2(prevDays - i)}`, out: true });
        for (let d = 1; d <= days; d++) {
          const iso = `${y}-${pad2(m)}-${pad2(d)}`;
          cells.push({ d: iso, out: false, today: iso === todayISO(), sel: iso === sel, sun: new Date(y, m - 1, d).getDay() === 0, sat: new Date(y, m - 1, d).getDay() === 6 });
        }
        while (cells.length % 7) cells.push({ d: '', out: true });
        grid.innerHTML = cells.map(c => c.d
          ? `<button type="button" class="dp-d ${c.out ? 'out' : ''} ${c.today ? 'today' : ''} ${c.sel ? 'sel' : ''} ${c.sun ? 'sun' : ''} ${c.sat ? 'sat' : ''}" data-day="${c.d}">${Number(c.d.slice(8, 10))}</button>`
          : '<span class="dp-d out"></span>').join('');
      };
      el.addEventListener('click', e => {
        const nav = e.target.closest('[data-dp]');
        if (nav) {
          const [y, m] = ym.split('-').map(Number);
          const d = new Date(y, m - 1 + (nav.dataset.dp === 'next' ? 1 : -1), 1);
          ym = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
          draw();
          return;
        }
        const day = e.target.closest('[data-day]');
        if (day && !day.classList.contains('out')) {
          sel = day.dataset.day;
          if (onPick) onPick(sel);
          close();
        }
      });
      el.querySelector('[data-a=cancel]').onclick = close;
      const clr = el.querySelector('[data-a=clear]');
      if (clr) clr.onclick = () => { if (onClear) onClear(); close(); };
      el.querySelector('[data-a=today]').onclick = () => {
        const t = todayISO();
        if (onPick) onPick(t);
        close();
      };
      draw();
    }
  });
}

/* ══════════════════════════════════════════════════════════════
   v1.8.0 — 파일 끌어오기(드래그 앤 드롭) 공통 도우미
   · 데스크탑: 끌어다 놓기 + 누르기 둘 다
   · iPad·폰(끌어오기 불가): 안내 글을 '눌러서 고르기'로 바꿔 준다
   ══════════════════════════════════════════════════════════════ */
export function isTouchOnlyDevice() {
  try {
    return (('ontouchstart' in window) || navigator.maxTouchPoints > 1) && !window.matchMedia('(hover: hover)').matches;
  } catch (e) { return false; }
}
export function adjustDropText(drop, sel = 'b') {
  if (!drop || !isTouchOnlyDevice()) return;
  const b = drop.querySelector(sel);
  if (b) b.textContent = String(b.textContent || '').replace(/끌어다\s*놓거나\s*/, '').replace(/끌어다\s*놓고\s*/, '').trim() || '눌러서 파일 고르기';
}
/** 끌어오기 안전 장치 — 파일을 페이지 밖에 놓았을 때 브라우저가 파일을 열지 않게 */
export function guardFileDrop(el) {
  if (!el) return;
  el.addEventListener('dragover', e => { e.preventDefault(); });
  el.addEventListener('drop', e => { e.preventDefault(); });
}

/* ───────── 클릭 위임: 루트마다 리스너 1개 ───────── */
const delegates = new WeakMap();

export function onClick(root, sel, fn) {
  let d = delegates.get(root);
  if (!d) {
    d = { list: [] };
    d.handler = e => {
      for (const reg of d.list) {
        const t = e.target.closest(reg.sel);
        if (t && root.contains(t)) reg.fn(e, t);
      }
    };
    root.addEventListener('click', d.handler);
    delegates.set(root, d);
  }
  const found = d.list.find(r => r.sel === sel);
  if (found) found.fn = fn;          // 같은 선택자는 마지막 것으로 교체 (중복 실행 없음)
  else d.list.push({ sel, fn });
}
