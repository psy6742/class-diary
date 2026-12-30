/* ══════════════════════════════════════════════════════════════
   eval-plan.js — v1.7.9 평가계획 표 두 양식 정밀 읽기 (기기 안에서만 · 순수 함수)
   · 양식 ① 요약 안내형: 과목 | (하위 과목) | 영역 | 단원명 | 성취 기준 | 평가 시기
       통합교과 + 바른생활/슬기로운생활/즐거운생활 하위 과목 열, 병합(rowSpan·colSpan)은
       sheet-reader.js 가 2D 격자로 펼쳐 둔 것을 그대로 읽는다.
   · 양식 ② 과목별 세부 운영계획형:
       시기 | 성취기준 | 단원명 | 평가 영역 | 평가 요소 | 수업평가 방법… | 평가 기준 [상/중/하 또는 4단계]
       - 제목 'OO과 교수학습 및 평가 운영계획' → 과목 · 학기 자동
       - 성취기준 코드 [2국02-01] 등 → 과목 자동 (기타 대신 국어·수학…)
       - rowSpan 3·4 로 묶인 행은 평가 항목 1건으로 병합 (펼친 격자에서 같은 값이 이어지는 줄)
       - 오른쪽 열의 상·중·하 → scale '3' + criteria { 상, 중, 하 } 저장 (4단계면 '4')
   · ※ 위의 내용은… · ▶ OO 총 횟수: N회 같은 각주·요약 줄은 넣지 않는다.
   ══════════════════════════════════════════════════════════════ */

const clean = s => String(s == null ? '' : s).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
const normKey = s => clean(s).replace(/\s+/g, '');
const pad2 = n => String(n).padStart(2, '0');

const SUBJECTS = ['바른생활', '슬기로운생활', '즐거운생활', '창의적체험활동', '통합교과', '국어', '수학', '사회', '과학', '도덕', '음악', '미술', '체육', '실과', '영어', '창체'];
const SUBJ_ORDER = SUBJECTS.slice().sort((a, b) => b.length - a.length);
const SUBJ_ALIAS = { '창의적체험활동': '창체' };
const SUB_SUBJECTS = ['바른생활', '슬기로운생활', '즐거운생활'];

const CODE_MAP = {
  '국': '국어', '수': '수학', '사': '사회', '과': '과학', '도': '도덕', '음': '음악', '미': '미술',
  '체': '체육', '실': '실과', '영': '영어', '바': '바른생활', '슬': '슬기로운생활', '즐': '즐거운생활',
  '통': '통합교과', '창': '창체',
};

export function normalizeSubject(v) {
  const s = clean(v);
  if (!s) return '';
  if (SUBJECTS.includes(s)) return SUBJ_ALIAS[s] || s;
  if (/과$/.test(s)) {
    const base = s.slice(0, -1);
    if (SUBJECTS.includes(base)) return SUBJ_ALIAS[base] || base;
  }
  return s;
}

/** 글 안의 'OO과'(국어과·수학과·바른생활과 …) 또는 제목의 과목 이름 → 과목 */
export function subjectFromText(text) {
  const t = clean(text);
  if (!t) return '';
  for (const k of SUBJ_ORDER) if (t.includes(k + '과')) return SUBJ_ALIAS[k] || k;
  if (/교수\s*학습|운영\s*계획|평가\s*계획|평가\s*안내/.test(t)) {
    for (const k of SUBJ_ORDER) if (t.includes(k)) return SUBJ_ALIAS[k] || k;
  }
  return '';
}

/** 성취기준 코드 [2국02-01] · [4수01-02] → 과목 */
export function subjectFromStdCode(text) {
  const t = clean(text);
  if (!t) return '';
  const re = /(?:^|[^가-힣])\[?\s*[1-6]\s*([가-힣]{1,2})\s*\d{1,2}\s*[-–]\s*\d{1,2}\s*\]?/g;
  let m;
  while ((m = re.exec(t))) {
    const key = m[1];
    if (CODE_MAP[key]) return CODE_MAP[key];
    if (key.length === 2 && CODE_MAP[key[0]]) return CODE_MAP[key[0]];
  }
  return '';
}

/** 표의 과목 칸 · 글들에서 과목 정하기 — 과목 칸이 비었거나 '기타'면 코드·제목에서 찾는다 */
export function inferSubject(subjectCell, texts, info = {}) {
  const cell = normalizeSubject(subjectCell);
  if (cell && cell !== '기타') return cell;
  const joined = Array.isArray(texts) ? texts.join(' ') : String(texts || '');
  const byCode = subjectFromStdCode(joined);
  if (byCode) return byCode;
  const byText = subjectFromText(joined);
  if (byText) return byText;
  if (info && info.subject) return info.subject;
  return '기타';
}

export function normTermText(s) {
  const t = clean(s);
  if (!t) return '';
  const m = t.match(/([12])\s*학기/);
  if (m) return m[1];
  if (/^[12]$/.test(t)) return t;
  return '';
}

/** '4월' · '4월 · 5월' · '2026-04-12' · '4.12' → YYYY-MM-DD (월만 있으면 1일 · 학년도 기준 연도) */
export function monthToISO(text, baseYear) {
  const t = clean(text);
  if (!t) return '';
  const by = Number(baseYear) || new Date().getFullYear();
  let m = t.match(/(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})/);
  if (m) return `${m[1]}-${pad2(m[2])}-${pad2(m[3])}`;
  m = t.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/);
  if (m) return schoolDateISO(Number(m[1]), Number(m[2]), by);
  m = t.match(/(\d{1,2})\s*월/);
  if (m) return schoolDateISO(Number(m[1]), 1, by);
  m = t.match(/(?:^|[^\d])(\d{1,2})\s*[./]\s*(\d{1,2})(?!\d)/);
  if (m) return schoolDateISO(Number(m[1]), Number(m[2]), by);
  return '';
}
function schoolDateISO(mo, da, baseYear) {
  if (!(mo >= 1 && mo <= 12) || !(da >= 1 && da <= 31)) return '';
  const y = mo >= 3 ? baseYear : baseYear + 1;      // 3~2월이 한 학년도
  return `${y}-${pad2(mo)}-${pad2(da)}`;
}

function isFootnoteRow(text) {
  const t = clean(text);
  if (!t) return true;
  if (/^(※|▶|◀|\*|주\)|주\s*\d|【|\[안내\]|비고)/.test(t)) return true;
  if (/위의\s*내용은|총\s*횟수|총횟수/.test(t)) return true;
  return false;
}

/* ══════════════════ v1.8.0 — 평가 시기(파일에 적힌 그대로) ══════════════════
   · '4월' → when '4월', date 'YYYY-04-01'
   · '4월 3주차' / '4월 3주' → when '4월 3주차', date 그 주 첫날
   · '2026-04-12' / '4/12' / '4월 12일' → when 'YYYY-MM-DD'(파일에 날짜가 적힌 경우 그 날), date 그 날
   전에는 모두 'M월 1일'로 바뀌어 평가 탭에 '4/1'처럼 보였다 → 파일에 적힌 시기 글을 그대로 보관한다 */
export function parseWhen(text, baseYear) {
  const t = clean(text);
  if (!t) return { when: '', date: '', kind: '' };
  const by = Number(baseYear) || new Date().getFullYear();
  const pad = n => String(n).padStart(2, '0');
  const mk = (mo, da) => { const y = mo >= 3 ? by : by + 1; return `${y}-${pad(mo)}-${pad(da)}`; };
  let m = t.match(/(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})/);
  if (m) {
    const iso = `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
    return { when: iso, date: iso, kind: 'date' };
  }
  m = t.match(/(\d{1,2})\s*월\s*(?:(\d{1,2})\s*(?:주\s*차?|째\s*주))?/);
  if (m) {
    const mo = Number(m[1]);
    if (mo >= 1 && mo <= 12) {
      if (m[2]) {
        const wk = Math.max(1, Math.min(6, Number(m[2])));
        const lastDay = new Date(mo >= 3 ? by : by + 1, mo, 0).getDate();
        const d0 = Math.min(lastDay, 1 + (wk - 1) * 7);
        return { when: `${mo}월 ${wk}주차`, date: mk(mo, d0), kind: 'week' };
      }
      return { when: `${mo}월`, date: mk(mo, 1), kind: 'month' };
    }
  }
  m = t.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/);
  if (m) {
    const mo = Number(m[1]), da = Number(m[2]);
    if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) return { when: mk(mo, da), date: mk(mo, da), kind: 'date' };
  }
  m = t.match(/(?:^|[^\d])(\d{1,2})\s*[./]\s*(\d{1,2})(?!\d)/);
  if (m) {
    const mo = Number(m[1]), da = Number(m[2]);
    if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) return { when: mk(mo, da), date: mk(mo, da), kind: 'date' };
  }
  return { when: t, date: '', kind: '' };
}

/** 문서 제목·머리 줄에서 과목 · 학기 · 평가 종류 찾기 */
export function detectDocInfo(lines, fallbackTerm = '', baseYear = new Date().getFullYear()) {
  const arr = (Array.isArray(lines) ? lines : String(lines || '').split('\n')).map(clean).filter(Boolean);
  let subject = '';
  for (const l of arr.slice(0, 14)) {
    if (/교수\s*학습|운영\s*계획|평가\s*계획|수행\s*평가\s*안내|평가\s*안내/.test(l)) {
      const s = subjectFromText(l);
      if (s) { subject = s; break; }
    }
  }
  if (!subject) {
    for (const l of arr.slice(0, 6)) { const s = subjectFromText(l); if (s) { subject = s; break; } }
  }
  let term = '';
  for (const l of arr.slice(0, 20)) { const m = l.match(/([12])\s*학기/); if (m) { term = m[1]; break; } }
  if (!term) term = normTermText(fallbackTerm) || '';
  /* 제목에 적힌 학년도(예: 2026학년도 2학기)가 있으면 그 해를 기준 연도로 */
  let by = Number(baseYear) || new Date().getFullYear();
  for (const l of arr.slice(0, 12)) {
    const my = l.match(/(20\d{2})\s*학년도/);
    if (my) { by = Number(my[1]); break; }
  }
  const head = arr.slice(0, 25).join(' ');
  const type = /수행\s*평가|평가\s*영역|평가\s*요소/.test(head) ? '수행' : '';
  return { subject, term, type, baseYear: by };
}

/* ══════════════════ 양식 ① 요약 안내형 ══════════════════ */
function summaryHeaderRole(cell) {
  const t = normKey(cell);
  if (!t) return '';
  if (/^(과목|교과|과목명|교과명)$/.test(t)) return 'subject';
  if (/^(영역|단원영역)$/.test(t)) return 'area';
  if (/^(단원명|단원)$/.test(t)) return 'unit';
  if (/성취기준|성취수준/.test(t)) return 'standard';
  if (/^(평가시기|평가일|실시일|시기|평가주간|평가예정|예정)$/.test(t)) return 'date';
  return '';
}

function headerHasDetailedWords(row) {
  return row.some(c => /평가\s*기준|평가\s*요소|수업\s*평가\s*방법/.test(clean(c)));
}

/** 요약 안내형 표 → 평가 줄들 (아니면 빈 배열) */
export function parseSummaryPlan(matrix, info = {}) {
  const grid = (matrix || []).map(r => (r || []).map(clean));
  if (!grid.length) return { rows: [], format: 'summary' };

  let hr = -1, col = null, best = 0;
  for (let i = 0; i < Math.min(grid.length, 12); i++) {
    const row = grid[i];
    if (headerHasDetailedWords(row)) continue;
    const m = {}; let hits = 0;
    row.forEach((c, ci) => {
      const role = summaryHeaderRole(c);
      if (!role) return;
      if (role === 'subject' && m.subject != null && m.sub == null) { m.sub = ci; hits++; return; }
      if (m[role] == null) { m[role] = ci; hits++; }
    });
    const core = m.standard != null && (m.unit != null || m.area != null) && (m.date != null || m.area != null);
    if (core && hits >= 3 && hits > best) { best = hits; hr = i; col = m; }
  }
  if (hr < 0) return { rows: [], format: 'summary' };

  // 머리글이 빈 둘째 칸(과목이 두 칸에 걸친 표)이면 그 칸을 하위 과목 열로 본다
  if (col.sub == null && col.subject != null) {
    const nums = Object.values(col).filter(v => typeof v === 'number' && v > col.subject).sort((a, b) => a - b);
    const next = nums[0];
    if (next != null && next > col.subject + 1) col.sub = col.subject + 1;
  }

  const baseYear = info.baseYear || new Date().getFullYear();
  /* v1.8.0 — 요약형 표에 '단계별 평가 기준' · '평가 기준' 열이 있으면 함께 읽는다 */
  const headRow = grid[hr] || [];
  const critCols = [];
  const maxLenH = grid.reduce((m, r) => Math.max(m, r.length), 0);
  headRow.forEach((c, ci) => {
    const t = normKey(c);
    if (!t) return;
    if (Object.values(col).includes(ci) && col.sub !== ci) return;
    if (/평가기준|단계별|성취수준|기준/.test(t) && !/성취기준/.test(t)) {
      critCols.push(ci);
      for (let k = ci + 1; k < Math.min(maxLenH, ci + 4); k++) {
        if (clean(headRow[k]) || critCols.includes(k)) break;
        critCols.push(k);
      }
    }
  });
  const out = [];
  const seen = new Set();
  for (let i = hr + 1; i < grid.length; i++) {
    const row = grid[i];
    const joined = clean(row.join(' '));
    if (!joined) continue;
    if (isFootnoteRow(joined)) continue;
    // 머리글 줄이 페이지마다 되풀이되면 건너뛴다
    let roleHits = 0;
    row.forEach((c, ci) => { const r = summaryHeaderRole(c); if (r && (col[r] === ci || col.sub === ci)) roleHits++; });
    if (roleHits >= 3) continue;

    const at = k => (col[k] != null ? clean(row[col[k]]) : '');
    const group = at('subject');
    const sub = col.sub != null ? clean(row[col.sub]) : '';
    const area = at('area');
    const unitName = at('unit');
    const std = at('standard').replace(/^[•·]\s*/, '');
    const when = at('date');
    if (!unitName && !std) continue;

    let subject = normalizeSubject(group);
    if (sub && SUB_SUBJECTS.includes(normalizeSubject(sub))) subject = normalizeSubject(sub);
    if (!subject) subject = inferSubject('', [std, unitName, area].join(' '), info);
    const title = unitName || std;
    if (!title) continue;
    const w = parseWhen(when, baseYear);
    const date = w.date || monthToISO(when, baseYear) || '';
    /* 단계별 기준 — 한 칸에 '상: … / 중: …' 또는 상·중·하 열에 나뉘어 있을 수 있다 */
    let criteria = null;
    if (critCols.length) {
      const crit = {};
      const horiz = critCols.map(c => ({ col: c, label: levelLabel(row[c]) || levelLabel(headRow[c]) })).filter(x => x.label);
      if (horiz.length >= 2) {
        horiz.forEach(h => { const t2 = clean(row[h.col]); if (t2 && !levelLabel(t2)) crit[h.label] = t2; });
      } else {
        const one = critOfRow(row, critCols);
        if (one) crit[one.label] = one.text;
        // 한 칸에 '상: … 중: … 하: …' 처럼 줄줄이 적힌 경우 — 단계 이름+콜론 앞에서 나눈다
        critCols.forEach(ci => {
          const t2 = clean(row[ci]);
          if (!t2) return;
          const segs = t2.split(/(?=(?:매우잘함|잘함|보통|노력요함|상|중|하)\s*[:：·\-])/);
          segs.forEach(seg => {
            const mm = clean(seg).match(/^(매우잘함|잘함|보통|노력요함|상|중|하)\s*[:：·\-]\s*(.+)$/);
            if (mm) { const k = mm[1], v = clean(mm[2]); if (v && !crit[k]) crit[k] = v; }
          });
        });
      }
      if (Object.keys(crit).length) criteria = crit;
    }
    const key = [subject, title, std, date, area].join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    const scale = criteria ? scaleOfCriteria(criteria) : '';
    out.push({
      date,
      when: w.when,
      term: info.term || '',
      subject,
      title,
      type: info.type || '수행',
      total: '',
      unit: area || (sub && !SUB_SUBJECTS.includes(normalizeSubject(sub)) ? clean(sub) : ''),
      standard: std,
      area: area || '',
      element: '',
      method: '',
      scale,
      criteria: scale ? criteria : (criteria || null),
    });
  }
  return { rows: out, format: 'summary' };
}

/* ══════════════════ 양식 ② 과목별 세부 운영계획형 ══════════════════ */
const L3 = ['상', '중', '하'];
const L4 = ['매우잘함', '잘함', '보통', '노력요함'];

function levelLabel(text) {
  const t = clean(text).replace(/\s+/g, '');
  if (!t || t.length > 10) return '';
  const m = t.match(/^(매우잘함|잘함|보통|노력요함|상|중|하)(?:\([^)]*\))?$/);
  return m ? m[1] : '';
}

function detailedHeaderRole(cell) {
  const t = normKey(cell);
  if (!t) return '';
  if (/^(시기|평가시기|평가일|평가일시|실시일|일시|평가주간|평가예정|예정일|주)$/.test(t)) return 'date';
  if (/평가시기|평가일시|평가일|실시일|평가주간/.test(t) && !/기준/.test(t)) return 'date';
  if (/성취기준|성취수준/.test(t) && !/평가기준/.test(t)) return 'standard';
  if (/^(단원명|단원|대단원|소단원|단원명\/영역|단원·영역)$/.test(t)) return 'unit';
  if (/^평가영역$/.test(t)) return 'area';
  if (/^평가요소$/.test(t)) return 'element';
  if (/수업평가방법|평가방법|교수학습방법|주안점|연계/.test(t)) return 'method';
  /* v1.8.0 — '평가 기준' · '단계별 평가 기준' · '평가기준(상/중/하)' · '단계별 성취기준' 처럼 이름이 조금 달라도 잡는다 */
  if (/평가기준|단계별|성취수준/.test(t)) return 'criteria';
  if (/^(평가명|평가제목|평가내용|평가항목|과제|주제)$/.test(t)) return 'title';
  if (/^영역$/.test(t)) return 'area';
  return '';
}

function critOfRow(row, critCols) {
  for (let k = 0; k < critCols.length; k++) {
    const c = critCols[k];
    const txt = clean(row[c]);
    if (!txt) continue;
    const lab = levelLabel(txt);
    if (lab) {
      let desc = '';
      for (let j = k + 1; j < critCols.length; j++) {
        const t2 = clean(row[critCols[j]]);
        if (t2 && !levelLabel(t2)) { desc = t2; break; }
      }
      if (!desc) desc = clean(txt.replace(/^(매우잘함|잘함|보통|노력요함|상|중|하)[:\-·.]?\s*/, ''));
      return { label: lab, text: desc };
    }
    const m = txt.match(/^(매우잘함|잘함|보통|노력요함|상|중|하)\s*[:·\-]\s*(.+)$/);
    if (m) return { label: m[1], text: clean(m[2]) };
  }
  return null;
}

function scaleOfCriteria(criteria) {
  const keys = Object.keys(criteria || {});
  if (!keys.length) return '';
  const inL3 = keys.every(k => L3.includes(k));
  const inL4 = keys.every(k => L4.includes(k));
  if (inL4 && keys.length >= 3) return '4';
  if (inL3 && keys.length >= 2) return '3';
  return '';
}

/** 세부 운영계획형 표 → 평가 줄들 (아니면 빈 배열) */
export function parseDetailedPlan(matrix, info = {}) {
  const grid = (matrix || []).map(r => (r || []).map(clean));
  if (!grid.length) return { rows: [], format: 'detailed' };

  let hr = -1, col = null, best = 0, inlineLevels = null;
  for (let i = 0; i < Math.min(grid.length, 15); i++) {
    const row = grid[i];
    const m = {}; let hits = 0;
    const lvCols = [];
    row.forEach((c, ci) => {
      const role = detailedHeaderRole(c);
      if (role === 'criteria') { (m.criteria = m.criteria || []).push(ci); hits++; return; }
      if (role) { if (m[role] == null) { m[role] = ci; hits++; } return; }
      if (levelLabel(c)) lvCols.push(ci);
    });
    if (!m.criteria && lvCols.length >= 2) { m.criteria = lvCols; m.inlineLevels = true; hits += lvCols.length; }
    const core = m.standard != null || m.element != null || m.area != null || m.unit != null;
    if (core && m.criteria && m.criteria.length && hits >= 3 && hits > best) { best = hits; hr = i; col = m; inlineLevels = !!m.inlineLevels; }
  }
  if (hr < 0) return { rows: [], format: 'detailed' };

  // '평가 기준' 머리글이 한 칸만 잡혔으면(엑셀·한글 병합은 윗칸만 값이 있다) 바로 오른쪽 빈 칸들을 기준 문장 열로 본다 (최대 3칸 더)
  if (!col.inlineLevels && col.criteria && col.criteria.length === 1) {
    const c0 = col.criteria[0];
    const used = Object.values(col).filter(v => typeof v === 'number');
    const maxLen = grid.reduce((m, r) => Math.max(m, r.length), 0);
    for (let c = c0 + 1; c < Math.min(maxLen, c0 + 4); c++) {
      if (used.includes(c) || clean(grid[hr][c])) break;
      col.criteria.push(c);
    }
  }

  const critCols = col.criteria;
  let ds = hr + 1;
  let horiz = null;                        // [{ col, label }] — 상·중·하 가 열로 나뉜 양식

  if (inlineLevels) {
    horiz = critCols.map(c => ({ col: c, label: levelLabel(grid[hr][c]) })).filter(x => x.label);
  } else {
    // 머리글 바로 아래 줄이 '상 | 중 | 하' 같은 단계 이름만 늘어선 줄이면 가로 단계 열 양식
    const next = grid[ds] || [];
    const leftAllEmpty = next.every((c, ci) => critCols.includes(ci) || !c);
    if (leftAllEmpty) {
      const labs = critCols.map(c => levelLabel(next[c]));
      const uniq = new Set(labs.filter(Boolean));
      if (labs.every(Boolean) && uniq.size >= 2) {
        horiz = critCols.map((c, k) => ({ col: c, label: labs[k] }));
        ds += 1;
      }
    }
  }

  const leftRoles = ['date', 'standard', 'unit', 'area', 'element', 'method', 'title'];
  const leftVals = r => leftRoles.map(role => (col[role] != null ? clean(r[col[role]]) : ''));
  const items = [];
  let cur = null;

  for (let i = ds; i < grid.length; i++) {
    const row = grid[i];
    const joined = clean(row.join(' '));
    if (!joined) continue;
    if (isFootnoteRow(joined)) continue;
    // 머리글이 되풀이된 줄
    if (detailedHeaderRole(row[0]) === 'date' && row.some(c => /평가\s*기준/.test(clean(c)))) continue;

    const lv = leftVals(row);
    const allLeftEmpty = lv.every(v => !v);
    const key = lv.join('\u0001');

    if (horiz) {
      const crit = {};
      horiz.forEach(h => { const t = clean(row[h.col]); if (t && !levelLabel(t)) crit[h.label] = t; });
      const hasCrit = Object.keys(crit).length > 0;
      if (allLeftEmpty) {
        if (cur && hasCrit) Object.keys(crit).forEach(k => { if (!cur.criteria[k]) cur.criteria[k] = crit[k]; });
        continue;
      }
      if (!hasCrit && !lv.some(v => v)) continue;
      // 같은 줄이 되풀이된 경우(병합으로 생긴 빈 줄 등)는 건너뛴다
      if (cur && cur.key === key && JSON.stringify(cur.criteria) === JSON.stringify(crit)) continue;
      cur = { key, vals: lv, criteria: { ...crit } };
      items.push(cur);
      continue;
    }

    const crit = critOfRow(row, critCols);
    const sameItem = !!cur && (allLeftEmpty || key === cur.key);
    if (crit) {
      if (sameItem && !cur.criteria[crit.label]) {
        cur.criteria[crit.label] = crit.text;
      } else {
        cur = { key: (allLeftEmpty && cur) ? cur.key : key, vals: (allLeftEmpty && cur) ? cur.vals : lv, criteria: { [crit.label]: crit.text } };
        items.push(cur);
      }
    } else if (!allLeftEmpty && !(sameItem && key === cur.key)) {
      cur = { key, vals: lv, criteria: {} };
      items.push(cur);
    }
  }

  const baseYear = info.baseYear || new Date().getFullYear();
  const rows = [];
  const seen = new Set();
  items.forEach(it => {
    const [dateTxt, stdTxt, unitTxt, areaTxt, elemTxt, methodTxt, titleTxt] = it.vals;
    const standard = clean(stdTxt);
    const element = clean(elemTxt);
    const unitName = clean(unitTxt);
    const area = clean(areaTxt);
    const method = clean(methodTxt);
    const title = clean(titleTxt) || standard || element || unitName;
    if (!title) return;
    const subject = inferSubject('', [standard, unitName, area, element, method, title].join(' '), info);
    const w = parseWhen(dateTxt, baseYear);
    const date = w.date || monthToISO(dateTxt, baseYear) || '';
    const criteria = {};
    Object.keys(it.criteria).forEach(k => { if (clean(it.criteria[k])) criteria[k] = clean(it.criteria[k]); });
    const scale = scaleOfCriteria(criteria);
    const key = [subject, title, date, unitName, area, element].join('|');
    if (seen.has(key)) return;
    seen.add(key);
    rows.push({
      date,
      when: w.when,
      term: info.term || '',
      subject,
      title,
      type: info.type || '수행',
      total: '',
      unit: unitName,
      standard,
      area,
      element,
      method,
      scale,
      criteria: Object.keys(criteria).length ? criteria : null,
    });
  });
  return { rows, format: 'detailed' };
}

/** 아무 표에서나 — 세부형 → 요약형 → (아니면 빈 결과) */
export function parseAnyPlan(matrix, info = {}) {
  const d = parseDetailedPlan(matrix, info);
  if (d.rows.length) return d;
  const s = parseSummaryPlan(matrix, info);
  if (s.rows.length) return s;
  return { rows: [], format: '' };
}
