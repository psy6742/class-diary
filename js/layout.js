/* ══════════════════════════════════════════════════════════════
   layout.js — 화면 배치 (자동 / 가로 / 세로) · v1.4.4
   · 기기를 물리적으로 돌리지 않아도 설정에서 배치를 바꿔 볼 수 있다.
   · html[data-layout="portrait"|"landscape"] 를 바꾸면 CSS 의 세로/가로 배치 규칙이 따른다.
     (자동 = 지금 기기 방향, 가로·세로 = 그 배치로 고정)
   · 고른 값은 S.settings.layout 에 저장 → JSON 내보내기·클라우드 백업에 함께 실린다.
     + localStorage 에도 남겨 첫 그림 전에 적용한다(index.html head 한 줄).
   ══════════════════════════════════════════════════════════════ */
import { S, touch } from './store.js';

export const LAYOUTS = [
  { id: 'auto',      name: '자동 (기기 방향)', ic: '🔄', sub: '기기를 돌리면 배치도 따라갑니다' },
  { id: 'landscape', name: '가로 배치',        ic: '🖥', sub: '가로 화면 배치로 고정' },
  { id: 'portrait',  name: '세로 배치',        ic: '📱', sub: '세로 화면 배치로 고정' },
];

const mqPortrait = () => window.matchMedia('(orientation: portrait)');

export function layoutMode() {
  const m = S.settings && S.settings.layout;
  return LAYOUTS.some(l => l.id === m) ? m : 'auto';
}

export function resolvedLayout(mode = layoutMode()) {
  if (mode === 'portrait' || mode === 'landscape') return mode;
  return mqPortrait().matches ? 'portrait' : 'landscape';
}

export function layoutName(mode = layoutMode(), now = resolvedLayout(mode)) {
  const l = LAYOUTS.find(x => x.id === mode) || LAYOUTS[0];
  return mode === 'auto' ? `${l.name} · 지금 ${now === 'portrait' ? '세로' : '가로'}` : l.name;
}

function paint(mode, now) {
  const root = document.documentElement;
  root.dataset.layout = now;
  root.dataset.layoutMode = mode;
}

export function applyLayout(mode, { save = false } = {}) {
  const m = LAYOUTS.some(l => l.id === mode) ? mode : 'auto';
  if (save && S.settings) { S.settings.layout = m; touch(); }
  try { localStorage.setItem('cd-layout', m); } catch (e) { /* 무시 */ }
  const now = resolvedLayout(m);
  paint(m, now);
  return { mode: m, now };
}

export function applySavedLayout() { return applyLayout(layoutMode()); }

/* 자동 모드에서 기기를 돌리면 바로 따라간다 */
export function watchLayout() {
  const h = () => {
    const mode = layoutMode();
    if (mode !== 'auto') return;
    paint(mode, resolvedLayout(mode));
  };
  const m = mqPortrait();
  if (m.addEventListener) m.addEventListener('change', h);
  else if (m.addListener) m.addListener(h);
  window.addEventListener('orientationchange', h);
  window.addEventListener('resize', h);
  return h;
}
