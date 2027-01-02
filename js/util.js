/* ══════════════════════════════════════════════════════════════
   util.js — 날짜·문자열·숫자 도우미
   ══════════════════════════════════════════════════════════════ */

export const pad2 = n => String(n).padStart(2, '0');

/* v1.8.9 — 앱의 바이트 계산 기준: UTF-8(TextEncoder). 한글 1자 3 byte · 영문·숫자·공백 1 byte · · 2 byte */
export function byteLen(s) {
  try { return new TextEncoder().encode(String(s || '')).length; }
  catch (e) { return String(s || '').length * 3; }
}

export function isoOf(d) {
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}
export function todayISO() { return isoOf(new Date()); }

export function parseISO(s) {
  if (!s) return new Date();
  const [y, m, d] = String(s).slice(0, 10).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}
export function addDaysISO(s, n) {
  const d = parseISO(s); d.setDate(d.getDate() + n); return isoOf(d);
}
export function addMonthsISO(s, n) {
  const d = parseISO(s); d.setDate(1); d.setMonth(d.getMonth() + n); return isoOf(d);
}
export function diffDays(a, b) {
  return Math.round((parseISO(b) - parseISO(a)) / 86400000);
}
export const WD = ['일', '월', '화', '수', '목', '금', '토'];
export function wdIndex(s) { return parseISO(s).getDay(); }
export function wdName(s) { return WD[wdIndex(s)]; }
export function isWeekend(s) { const i = wdIndex(s); return i === 0 || i === 6; }

export function korDate(s, withWd = true) {
  const d = parseISO(s);
  const base = `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일`;
  return withWd ? `${base} (${WD[d.getDay()]})` : base;
}
export function korMonth(year, month) { return `${year}년 ${month}월`; }
export function shortMD(s) {
  const d = parseISO(s);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

export function monthDays(year, month) {
  const first = new Date(year, month - 1, 1);
  const last = new Date(year, month, 0);
  const out = [];
  for (let d = 1; d <= last.getDate(); d++) out.push(isoOf(new Date(year, month - 1, d)));
  return out;
}
export function monthOf(iso) {
  const d = parseISO(iso);
  return { year: d.getFullYear(), month: d.getMonth() + 1 };
}
/** 그 주 월요일 */
export function mondayOf(iso) {
  const d = parseISO(iso);
  const i = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - i);
  return isoOf(d);
}

export function minutesOf(hhmm) {
  if (!hhmm) return null;
  const [h, m] = String(hhmm).split(':').map(Number);
  if (isNaN(h)) return null;
  return h * 60 + (m || 0);
}
export function nowMinutes() {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
}
export function nowHHMM() {
  const d = new Date();
  return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}
export function hhmmLabel(min) {
  if (min == null) return '';
  return pad2(Math.floor(min / 60)) + ':' + pad2(min % 60);
}

export function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
export function attr(s) { return esc(s); }

export function uid(prefix = 'id') {
  return prefix + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

export function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }

export function sortByNum(a, b) { return (a.num || 999) - (b.num || 999) || String(a.name).localeCompare(String(b.name), 'ko'); }

export function bytesLabel(n) {
  if (!n) return '0 B';
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
  if (n < 1024 * 1024 * 1024) return (n / 1024 / 1024).toFixed(2) + ' MB';
  return (n / 1024 / 1024 / 1024).toFixed(2) + ' GB';
}

export function relativeTime(iso) {
  if (!iso) return '';
  const t = new Date(iso).getTime();
  if (!t) return '';
  const diff = Math.round((Date.now() - t) / 1000);
  if (diff < 45) return '방금';
  if (diff < 3600) return Math.round(diff / 60) + '분 전';
  if (diff < 86400) return Math.round(diff / 3600) + '시간 전';
  const d = new Date(t);
  return `${d.getMonth() + 1}/${d.getDate()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export const SUBJECT_COLORS = {
  '국어': 'p-kor', '수학': 'p-mat', '영어': 'p-eng', '사회': 'p-soc', '과학': 'p-soc',
  '미술': 'p-art', '음악': 'p-art', '체육': 'p-clb', '창체': 'p-clb', '동아리': 'p-clb',
  '도덕': 'p-etc', '실과': 'p-etc', '바슬즐': 'p-etc', '안전': 'p-etc', '자율': 'p-etc'
};
export function subjectClass(subject) {
  const s = String(subject || '').trim();
  if (SUBJECT_COLORS[s]) return SUBJECT_COLORS[s];
  for (const k of Object.keys(SUBJECT_COLORS)) if (s.includes(k)) return SUBJECT_COLORS[k];
  return 'p-etc';
}
export const WEEKDAYS = [
  { key: 'mon', ko: '월', idx: 1 },
  { key: 'tue', ko: '화', idx: 2 },
  { key: 'wed', ko: '수', idx: 3 },
  { key: 'thu', ko: '목', idx: 4 },
  { key: 'fri', ko: '금', idx: 5 },
];
export function wdKey(iso) {
  const i = wdIndex(iso);
  return ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][i];
}
