/* ══════════════════════════════════════════════════════════════
   layout.js — 화면 배치 (자동 / 가로 / 세로) · 화면 돌리기 (0° / 90° / -90°) · v1.5
   · v1.5 에서 달라진 점 (⑨ 전환 안 됨 고침)
     1) 배치를 정하는 곳을 한 군데로 모았다 — html[data-layout] 하나만 본다.
        v1.4.4 는 탭마다 일부 CSS 만 html[data-layout] 을 따르고, 나머지는 창 너비
        (@media max-width:1099px · orientation)를 따라 '반만' 바뀌었다.
        → v1.5 는 styles-v15.css 가 8개 탭 모두의 배치를 html[data-layout] 로만 정한다.
     2) 바꾼 뒤 그 자리에서 화면을 다시 그린다(app.render) — 손글씨판(canvas) 크기·
        주간 칸 너비처럼 그릴 때 재는 것들이 새 배치에 맞춰 다시 잡힌다.
     3) 창 너비와 상관없이 전환된다 — 1180 가로 창에서 '세로 배치', 820 세로 창에서
        '가로 배치' 둘 다 실제로 배치가 바뀐다(예전에는 한쪽만 바뀌었다).
   · 고른 값은 S.settings.layout → JSON·클라우드 백업에 실리고, localStorage 에도 남겨
     첫 그림 전에 적용한다(index.html head 한 줄).
   ══════════════════════════════════════════════════════════════ */
import { S, touch } from './store.js';
import { app } from './runtime.js';

export const LAYOUTS = [
  { id: 'auto', name: '자동 (기기 방향)', ic: '🔄', sub: '기기를 돌리면 배치도 따라갑니다' },
  { id: 'landscape', name: '가로 배치', ic: '🖥', sub: '가로 화면 배치로 고정' },
  { id: 'portrait', name: '세로 배치', ic: '📱', sub: '세로 화면 배치로 고정' },
];

/* v1.5 — 화면 돌리기. 아이패드 화면 회전 잠금이 켜져 있어도 학급일지만 돌려 쓴다.
   · body 를 transform 으로 90° 돌리고 너비·높이를 맞바꾼다 (styles-v15.css F절)
   · 돌린 만큼 '가로/세로' 방향도 뒤집힌다 — 자동 배치는 돌린 화면에 맞는 배치가 된다 */
export const ROTATIONS = [
  { deg: 0, name: '기본 0°', ic: '⬜', sub: '기기 방향 그대로' },
  { deg: 90, name: '시계 90°', ic: '↻', sub: '오른쪽으로 돌려 봄' },
  { deg: -90, name: '반시계 -90°', ic: '↺', sub: '왼쪽으로 돌려 봄' },
];

const mqPortrait = () => window.matchMedia('(orientation: portrait)');

export function layoutMode() {
  const m = S.settings && S.settings.layout;
  return LAYOUTS.some(l => l.id === m) ? m : 'auto';
}

/** 저장된 화면 돌리기 각도 — 설정(백업 포함)에 없으면 localStorage → 0 */
export function rotationDeg() {
  const s = (S.settings && S.settings.rotation);
  let r = Number(s);
  if (r !== 90 && r !== -90) {
    try { r = Number(localStorage.getItem('cd-rot')); } catch (e) { r = 0; }
  }
  return r === 90 || r === -90 ? r : 0;
}

/** 기준 방향(기기·고른 배치) — 돌리기가 켜져 있으면 방향을 맞바꾼다 */
function baseLayout(mode = layoutMode()) {
  if (mode === 'portrait' || mode === 'landscape') return mode;
  return mqPortrait().matches ? 'portrait' : 'landscape';
}

export function resolvedLayout(mode = layoutMode()) {
  const base = baseLayout(mode);
  if (rotationDeg() === 0) return base;
  return base === 'portrait' ? 'landscape' : 'portrait';
}

export function layoutName(mode = layoutMode(), now = resolvedLayout(mode)) {
  const l = LAYOUTS.find(x => x.id === mode) || LAYOUTS[0];
  return mode === 'auto' ? `${l.name} · 지금 ${now === 'portrait' ? '세로' : '가로'}` : l.name;
}

function paint(mode, now) {
  const root = document.documentElement;
  root.dataset.layout = now;
  root.dataset.layoutMode = mode;
  root.dataset.layoutForced = mode === 'auto' ? '0' : '1';
}

/** 배치 적용 — save: 설정에 저장 · rerender: 지금 화면을 새 배치로 다시 그린다 */
export function applyLayout(mode, { save = false, rerender = true } = {}) {
  const m = LAYOUTS.some(l => l.id === mode) ? mode : 'auto';
  if (save && S.settings) { S.settings.layout = m; }
  try { localStorage.setItem('cd-layout', m); } catch (e) { /* 무시 */ }
  const now = resolvedLayout(m);
  paint(m, now);
  if (save && S.settings) touch({ silent: true });   // 백업에 실릴 값 — 화면은 아래에서 한 번만 다시 그린다
  if (rerender && typeof app.render === 'function') {
    try { app.render(); } catch (e) { console.warn('배치를 바꾼 뒤 화면을 다시 그리지 못했습니다', e); }
  }
  try { window.dispatchEvent(new CustomEvent('cd:layout', { detail: { mode: m, now } })); } catch (e) { /* 무시 */ }
  return { mode: m, now };
}

export function applySavedLayout(opts = {}) {
  document.documentElement.dataset.rot = String(rotationDeg());
  return applyLayout(layoutMode(), { rerender: false, ...opts });
}

/** 화면 돌리기 적용 — save: 설정에 저장 · rerender: 지금 화면을 새 방향으로 다시 그린다 */
export function applyRotation(deg, { save = false, rerender = true } = {}) {
  const r = deg === 90 || deg === -90 ? deg : 0;
  if (save && S.settings) S.settings.rotation = r;
  try { localStorage.setItem('cd-rot', String(r)); } catch (e) { /* 무시 */ }
  document.documentElement.dataset.rot = String(r);
  if (save && S.settings) touch({ silent: true });
  const res = applyLayout(layoutMode(), { rerender });   // 돌리면 가로/세로 방향도 뒤집힌다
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

/* 자동 모드에서 기기를 돌리면 바로 따라간다 (배치를 다시 재는 화면은 한 번 다시 그린다) */
export function watchLayout() {
  let t = 0;
  const h = () => {
    const mode = layoutMode();
    if (mode !== 'auto') return;
    const before = document.documentElement.dataset.layout;
    const now = resolvedLayout(mode);
    paint(mode, now);
    if (now !== before) {
      clearTimeout(t);
      t = setTimeout(() => {
        try { app.render(); } catch (e) { /* 무시 */ }
        window.dispatchEvent(new CustomEvent('cd:layout', { detail: { mode, now } }));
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
