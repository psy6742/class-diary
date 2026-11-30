/* ══════════════════════════════════════════════════════════════
   runtime.js — 화면 사이에서 함께 쓰는 상태
   ══════════════════════════════════════════════════════════════ */
import { todayISO } from './util.js';

export const app = {
  tab: 'today',
  date: todayISO(),          // 오늘 일지에서 보고 있는 날
  wmMode: 'week',            // 'week' | 'month'
  wmDate: todayISO(),
  attDate: todayISO(),
  rosterId: null,
  counselFilter: 'all',
  counselQuery: '',
  counselId: null,
  checkMissingOnly: false,
  searchQuery: '',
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
];
