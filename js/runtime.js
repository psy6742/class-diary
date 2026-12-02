/* ══════════════════════════════════════════════════════════════
   runtime.js — 화면 사이에서 함께 쓰는 상태 (v1.3)
   ══════════════════════════════════════════════════════════════ */
import { todayISO } from './util.js';

export const APP_VERSION = '1.3';

export const app = {
  tab: 'today',
  date: todayISO(),          // 오늘 일지에서 보고 있는 날
  wmMode: 'week',            // 'week' | 'month'
  wmDate: todayISO(),
  attDate: todayISO(),       // 출결에서 고른 날
  attYM: todayISO().slice(0, 7),   // 출결 달력에서 보고 있는 달
  memoMode: 'pen',           // 오늘 일지 오른쪽 카드: 'pen' 수업 필기 | 'life' 생활 메모
  selPeriod: null,           // 고른 교시 index (-1 = 예전 한 장 메모)
  rosterId: null,
  counselFilter: 'all',
  counselQuery: '',
  counselId: null,
  checkMissingOnly: false,
  checkTabId: null,          // 체크리스트 내부 탭
  searchQuery: '',
  mealYM: todayISO().slice(0, 7),  // 급식에서 보고 있는 달 (기본은 이번 달)
  mealView: 'cal',                 // 급식 보기: 'cal' 달력형 | 'list' 리스트형
  infoReveal: {},            // 정보 탭에서 잠깐 보여 준 항목
  cleanups: [],
  onCleanup(fn) { this.cleanups.push(fn); },
  runCleanups() { const list = this.cleanups; this.cleanups = []; list.forEach(fn => { try { fn(); } catch (e) { /* 무시 */ } }); },
  render() { },
  go() { },
};

export const TABS = [
  { id: 'today', label: '오늘 일지' },
  { id: 'weekmonth', label: '주간·월간' },
  { id: 'attendance', label: '출결' },
  { id: 'roster', label: '명렬표' },
  { id: 'counsel', label: '상담기록' },
  { id: 'checklist', label: '체크리스트' },
  { id: 'info', label: '정보' },
  { id: 'meal', label: '급식' },
];
