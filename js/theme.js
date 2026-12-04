/* ══════════════════════════════════════════════════════════════
   theme.js — 화면 테마 6가지 (v1.4.4)
   · html[data-theme] 로 styles-v144-themes.css 의 토큰이 바뀐다
   · 고른 테마는 S.settings.theme 에 저장(백업·다른 기기에도 따라감)
     + localStorage 에도 남겨 첫 그림이 깜빡이지 않게 한다
   ══════════════════════════════════════════════════════════════ */
import { S, touch } from './store.js';

export const THEMES = [
  { id: 'cream',    name: '크림 · 세이지 그린', sub: '지금 쓰는 기본 톤',            sw: ['#FAF6EF', '#FFFFFF', '#3E9C88'] },
  { id: 'snow',     name: '스노우 · 네이비',    sub: '깔끔한 흰 종이 + 차분한 남색', sw: ['#F5F7FB', '#FFFFFF', '#33507F'] },
  { id: 'butter',   name: '버터 · 웜 옐로우',   sub: '포근한 연노랑 + 골드 포인트',  sw: ['#FCF8E6', '#FFFFFF', '#B07410'] },
  { id: 'lavender', name: '소프트 · 라벤더',    sub: '은은한 연보라 + 라벤더',       sw: ['#F7F4FC', '#FFFFFF', '#7A63B8'] },
  { id: 'peach',    name: '웜 · 피치 샌드',     sub: '따뜻한 베이지 + 테라코타',     sw: ['#FBF0E6', '#FFFDFB', '#C2603F'] },
  { id: 'night',    name: '나이트 · 다크',      sub: '눈 편한 어두운 화면 + 민트',   sw: ['#141A21', '#1D242E', '#6FDCBF'] },
];

export function themeId() {
  const id = S.settings && S.settings.theme;
  return THEMES.some(t => t.id === id) ? id : 'cream';
}

export function applyTheme(id, { save = false } = {}) {
  const t = THEMES.find(x => x.id === id) || THEMES[0];
  document.documentElement.dataset.theme = t.id;
  try { localStorage.setItem('cd-theme', t.id); } catch (e) { /* 무시 */ }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = t.sw[0];
  if (save && S.settings) {
    S.settings.theme = t.id;
    touch();
  }
  return t;
}

export function applySavedTheme() { return applyTheme(themeId()); }
