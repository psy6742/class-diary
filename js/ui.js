/* ══════════════════════════════════════════════════════════════
   ui.js — 모달 · 토스트 · 확인창 · 복사
   ══════════════════════════════════════════════════════════════ */
import { esc } from './util.js';

let modalStack = [];
export const modalRoot = () => document.getElementById('modalRoot');

export function openModal(opts) {
  const o = Object.assign({ title: '', sub: '', body: '', footer: '', size: '', onMount: null, closable: true, onClose: null }, opts);
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.innerHTML = `
    <div class="modal ${o.size}" role="dialog" aria-modal="true" aria-label="${esc(o.title)}">
      <div class="modal-hd">
        <div><h3>${esc(o.title)}</h3>${o.sub ? `<div class="sub">${esc(o.sub)}</div>` : ''}</div>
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
  document.addEventListener('keydown', escKey);
  const api = { el: bg, modalEl: bg.querySelector('.modal'), bodyEl: bg.querySelector('.modal-bd'), footerEl: bg.querySelector('.modal-ft'), close };
  if (typeof o.onMount === 'function') o.onMount(api);
  // 첫 입력칸 포커스
  const first = bg.querySelector('.modal-bd input:not([type=hidden]), .modal-bd textarea');
  if (first && !('ontouchstart' in window)) setTimeout(() => first.focus(), 40);
  return api;
}

export function closeAllModals() { [...modalStack].reverse().forEach(bg => { bg.remove(); }); modalStack = []; }

export function confirmDlg(message, opts = {}) {
  return new Promise(resolve => {
    const m = openModal({
      title: opts.title || '확인', size: 'slim', closable: true,
      body: `<div style="font-size:12.5px;line-height:1.6;color:#3E4A5E">${message}</div>`,
      footer: `<button class="btn soft" data-a="no">${esc(opts.cancel || '취소')}</button><div class="push"><button class="btn ${opts.danger ? 'danger' : 'primary'}" data-a="yes">${esc(opts.ok || '확인')}</button></div>`,
      onMount: ({ el, close }) => {
        el.querySelector('[data-a=no]').onclick = () => { close(); resolve(false); };
        el.querySelector('[data-a=yes]').onclick = () => { close(); resolve(true); };
        el.querySelector('.x').addEventListener('click', () => resolve(false));
      },
      onClose: () => { if (!done) resolve(false); }
    });
    void m;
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

/** 위임 헬퍼: root 안에서 sel에 맞는 클릭을 잡는다 */
export function onClick(root, sel, fn) {
  root.addEventListener('click', e => {
    const t = e.target.closest(sel);
    if (t && root.contains(t)) fn(e, t);
  });
}
