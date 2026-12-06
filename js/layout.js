/* ══════════════════════════════════════════════════════════════
   layout.js — 화면 배치 · 화면 돌리기 (v1.5.1)
   · v1.5.1 에서 달라진 점
     - '화면 배치 (자동 / 가로 / 세로)' 설정을 없앴다. 배치는 언제나 기기 방향을 따른다.
       기기가 가로면 가로, 세로면 세로.
     - '화면 돌리기 0° / 90° / -90°' 는 그대로 — 돌리면 가로/세로가 뒤집혀
       돌린 방향에 맞는 배치로 다시 그린다.
       (아이패드 화면 회전 잠금이 켜져 있어도 학급일지만 돌려 쓸 수 있다)
   · 배치를 정하는 곳은 html[data-layout] 하나 — styles-v15.css 가 8개 탭과 상단 탭 줄을
     모두 이 값으로 정한다.
   · 돌리기는 body 를 transform 으로 90° 돌리고 너비·높이를 맞바꾼다 (styles-v15.css F절).
     고른 각도는 설정(S.settings.rotation → 백업 포함)과 localStorage 에 남겨
     첫 그림 전에 적용한다(index.html head 한 줄).
   ══════════════════════════════════════════════════════════════ */
import { S, touch } from './store.js';
import { app } from './runtime.js';

/* v1.5 — 화면 돌리기. 아이패드 화면 회전 잠금이 켜져 있어도 학급일지만 돌려 쓴다 */
export const ROTATIONS = [
  { deg: 0, name: '기본 0°', ic: '⬜', sub: '기기 방향 그대로' },
  { deg: 90, name: '시계 90°', ic: '↻', sub: '오른쪽으로 돌려 봄' },
  { deg: -90, name: '반시계 -90°', ic: '↺', sub: '왼쪽으로 돌려 봄' },
];

const mqPortrait = () => window.matchMedia('(orientation: portrait)');

export function layoutMode() { return 'auto'; }

/** 저장된 화면 돌리기 각도 — 설정(백업 포함)에 없으면 localStorage → 0 */
export function rotationDeg() {
  const s = (S.settings && S.settings.rotation);
  let r = Number(s);
  if (r !== 90 && r !== -90) {
    try { r = Number(localStorage.getItem('cd-rot')); } catch (e) { r = 0; }
  }
  return r === 90 || r === -90 ? r : 0;
}

/** 지금 배치 — 기기 방향을 따르고, 돌리기가 켜져 있으면 방향을 맞바꾼다 */
export function resolvedLayout() {
  const portrait = mqPortrait().matches;
  if (rotationDeg() === 0) return portrait ? 'portrait' : 'landscape';
  return portrait ? 'landscape' : 'portrait';
}

function paint() {
  const root = document.documentElement;
  const now = resolvedLayout();
  root.dataset.layout = now;
  root.dataset.layoutMode = 'auto';
  root.dataset.layoutForced = '0';
  return now;
}

/** 배치 적용 — 지금 방향으로 다시 칠한다 (rerender: 화면을 새 배치로 다시 그린다) */
export function applyLayout({ rerender = true } = {}) {
  const now = paint();
  if (rerender && typeof app.render === 'function') {
    try { app.render(); } catch (e) { console.warn('배치를 다시 그리지 못했습니다', e); }
  }
  try { window.dispatchEvent(new CustomEvent('cd:layout', { detail: { mode: 'auto', now } })); } catch (e) { /* 무시 */ }
  return { mode: 'auto', now };
}

export function applySavedLayout(opts = {}) {
  document.documentElement.dataset.rot = String(rotationDeg());
  return applyLayout({ rerender: false, ...opts });
}

/** 화면 돌리기 적용 — save: 설정에 저장 · rerender: 지금 화면을 새 방향으로 다시 그린다 */
export function applyRotation(deg, { save = false, rerender = true } = {}) {
  const r = deg === 90 || deg === -90 ? deg : 0;
  if (save && S.settings) S.settings.rotation = r;
  try { localStorage.setItem('cd-rot', String(r)); } catch (e) { /* 무시 */ }
  document.documentElement.dataset.rot = String(r);
  if (save && S.settings) touch({ silent: true });
  const res = applyLayout({ rerender });   // 돌리면 가로/세로 방향도 뒤집힌다
  try { window.dispatchEvent(new CustomEvent('cd:rot', { detail: { deg: r } })); } catch (e) { /* 무시 */ }
  return { rot: r, ...res };
}

/** 펜·좌표를 다루는 쪽이 묻는 지금 돌리기 각도 (html[data-rot]) */
export function currentRotation() {
  const d = document.documentElement.dataset.rot;
  return d === '90' ? 90 : d === '-90' ? -90 : 0;
}

/** 화면 좌표(clientX·clientY)를 돌리기 전 요소 안 좌표로 되돌린다.
 *  rect: 그 요소의 getBoundingClientRect() (돌린 화면에서는 너비·높이가 맞바뀌어 온다)
 *  → { x, y } : 요소 왼쪽 위부터 잰 좌표(px) — 돌리지 않았으면 client - rect.left/top 과 같다 */
export function unrotatePoint(clientX, clientY, rect, deg = currentRotation()) {
  if (deg === 90) return { x: clientY - rect.top, y: rect.right - clientX };
  if (deg === -90) return { x: rect.bottom - clientY, y: clientX - rect.left };
  return { x: clientX - rect.left, y: clientY - rect.top };
}

/* 기기를 돌리면 바로 따라간다 (배치를 다시 재는 화면은 한 번 다시 그린다) */
export function watchLayout() {
  let t = 0;
  const h = () => {
    const before = document.documentElement.dataset.layout;
    const now = paint();
    if (now !== before) {
      clearTimeout(t);
      t = setTimeout(() => {
        try { app.render(); } catch (e) { /* 무시 */ }
        window.dispatchEvent(new CustomEvent('cd:layout', { detail: { mode: 'auto', now } }));
      }, 120);
    }
  };
  const m = mqPortrait();
  if (m.addEventListener) m.addEventListener('change', h);
  else if (m.addListener) m.addListener(h);
  window.addEventListener('orientationchange', h);
  window.addEventListener('resize', h);
  return h;
}
