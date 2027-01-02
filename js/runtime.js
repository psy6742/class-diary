/* ══════════════════════════════════════════════════════════════
   runtime.js — 화면 사이에서 함께 쓰는 상태 (v1.4.3)
   ══════════════════════════════════════════════════════════════ */
import { todayISO } from './util.js';

export const APP_VERSION = '1.8.10';

export const app = {
  tab: 'today',
  date: todayISO(),          // 오늘 일지에서 보고 있는 날
  wmMode: 'week',            // 'week' | 'month'
  wmDate: todayISO(),
  wmSel: null,               // 주간·월간에서 고른 날 (오른쪽 그 날 카드)
  attDate: todayISO(),       // 출결에서 고른 날
  attYM: todayISO().slice(0, 7),   // 출결 달력에서 보고 있는 달
  memoMode: 'pen',           // 오늘 일지 오른쪽 카드: 'pen' 수업 필기 | 'life' 생활 메모
  selPeriod: null,           // 고른 교시 index (-1 = 예전 한 장 메모)
  rosterId: null,
  counselFilter: 'all',       // v1.5.5 — all | student | parent | follow
  counselStudentId: null,     // v1.5.5 — 왼쪽 학생 목록에서 고른 학생
  counselPage: 0,             // v1.5.5 — 카드 목록 쪽
  counselPageSize: 10,        // v1.5.5 — 10 / 20 / 50건씩 보기
  counselQuery: '',
  counselId: null,
  checkMissingOnly: false,
  checkMissingItem: null,    // v1.7.8 — 미제출자만 보기에서 고른 항목 (null = 전체 항목 · 다른 탭으로 바꾸면 초기화)
  checkTabId: null,          // 체크리스트 내부 탭
  memoTabId: null,           // v1.5.2 메모 내부 탭
  memoQuery: '',
  /* v1.6.1 — 업무 탭 */
  workDate: todayISO(),      // 업무 달력에서 고른 날
  workYM: todayISO().slice(0, 7),   // 업무 달력에서 보고 있는 달
  workFilter: 'all',         // all | day | todo
  workQuery: '',             // 업무 메모 제목·내용 검색
  searchQuery: '',
  mealYM: todayISO().slice(0, 7),  // 급식에서 보고 있는 달 (기본은 이번 달)
  mealView: 'cal',                 // 급식 보기: 'cal' 달력형 | 'list' 리스트형
  mealPick: null,                  // v1.7.4 — 고른 알레르기 학생 (걸린 날만 빨간 테두리)
  mealSel: null,                   // v1.7.4 — 오른쪽 상세 패널에서 보는 날짜 (YYYY-MM-DD)
  infoReveal: {},            // 정보 탭에서 잠깐 보여 준 항목
  infoView: 'info',          // v1.4.2 정보 탭: 'info' 비밀번호·계정 | 'seat' 자리배치도
  seatYM: null,              // v1.4.2 자리배치도에서 보고 있는 달 (YYYY-MM)
  attMissingOnly: false,     // v1.4.2 출결: 서류 미제출자만 모아보기
  leaveQ: null,              // 하교에서 보고 있는 분기 (null = 이번 분기)
  leaveWd: null,             // v1.7.9 — 하교에서 보고 있는 요일 ('월'~'금', null = 오늘 요일)
  evalTerm: '2',             // 평가: '1' | '2'
  evalFilter: 'all',         // 평가: all | 단원 | 수행
  evalSubject: 'all',
  evalId: null,
  cleanups: [],
  onCleanup(fn) { this.cleanups.push(fn); },
  runCleanups() { const list = this.cleanups; this.cleanups = []; list.forEach(fn => { try { fn(); } catch (e) { /* 무시 */ } }); },
  render() { },
  go() { },
};

/* 상단 탭 10개 (v1.7.4 — 2글자 + 이모지, 출결 탭 복원) — 하교·급식은 오늘 일지 안에서 들어가는 페이지 */
export const TABS = [
  { id: 'today', label: '📚 수업' },
  { id: 'weekmonth', label: '📅 달력' },
  { id: 'attendance', label: '🏫 출결' },
  { id: 'checklist', label: '✅ 체크' },
  { id: 'evaluation', label: '📝 평가' },
  { id: 'students', label: '🪪 학생' },
  { id: 'counsel', label: '💬 상담' },
  { id: 'work', label: '📋 업무' },
  { id: 'memo', label: '🗒️ 메모' },
  { id: 'info', label: '🔐 정보' },
];

/** 상단 탭에 없는 페이지 — 머리말은 '오늘 일지'를 켜 둔 채로 연다 */
export const SUBPAGES = {
  leave: { label: '하교', from: 'today' },
  meal: { label: '급식', from: 'today' },
};
