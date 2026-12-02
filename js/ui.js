/* ══════════════════════════════════════════════════════════════
   ui.js — 모달 · 토스트 · 확인창 · 복사
   v1.3: onClick 위임은 '루트마다 리스너 1개'로 고정 —
         render*()가 여러 번 돌아도 같은 클릭이 여러 번 실행되지 않는다.
   ══════════════════════════════════════════════════════════════ */
import { esc } from './util.js';

let modalStack = [];
const openKeys = new Map();     // key → modal api (같은 key 중복 방지)
export const modalRoot = () => document.getElementById('modalRoot');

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
      body: `<div style="font-size:13px;line-height:1.6;color:#3E4A5E">${message}</div>`,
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
