/* ══════════════════════════════════════════════════════════════
   behavior.js — v1.8.9 ✨ 행동발달 초안 (학생 탭 → 누가기록 줄 오른쪽 끝)
   · v1.8.8: 학생의 누가기록(생활 메모 연동 lifeMemos) 중 고른 것만 모아
     기기 안에서 먼저 익명화한다: 본인 → “{번호}번 학생”, 다른 학생 → 친구/친구들
   · v1.8.9
     ① 한 학생 안 + 학생 간 중복 문구 최소화 — 다른 학생의 저장된 최종 행동발달을
        실명 제거(익명) 후 최근 10건까지 참고로 프롬프트에 전달
     ② 목표 분량 드롭다운(200~1000 byte · 100 단위 · 기본 500) · ±25 byte 지시
        (앱의 byteLen() = UTF-8 기준과 같은 한글 글자 수 안내)
     ③ 2학기 필터에서 생성하면 1학기 최종 행동발달을 맨 앞에 그대로 두고
        그다음 줄(\n)에 새 2학기 문장만 붙인다 (±25 byte 는 새 2학기 문장에만)
     ④ 팝업 안 제목 “최종 행동발달” + 우상단 × 왼쪽 “📥 엑셀” —
        반 전체 학생을 한 시트(번호 | 이름 | 최종 행동발달) .xlsx 로 기기 안에서 생성
   · Gemini 원본 초안은 그대로 보존하고, 아래 최종 편집 칸에서 고쳐 “문구 복사”
   · 초안은 이 기기의 localStorage 에만 임시 저장 (백업·GitHub 0)
   ══════════════════════════════════════════════════════════════ */
import { S, students } from './store.js';
import { esc, pad2, byteLen, todayISO } from './util.js';
import { openModal, toast, copyText } from './ui.js';
import { askBehaviorDraft, hasGeminiKey, BEHAVIOR_TARGETS, BEHAVIOR_TARGET_DEFAULT, BEHAVIOR_TOLERANCE, BEHAVIOR_AVOID_MAX, behaviorTargetInfo } from './gemini.js';
import { loadSheetJS } from './sheet-reader.js';

const DRAFT_STORE = 'classDiary.behaviorDraft.v2';       // v1.8.9 — 학기별: `${학년도}:${학생id}:${all|1|2}`
const DRAFT_STORE_V1 = 'classDiary.behaviorDraft.v1';   // v1.8.8 — `${학년도}:${학생id}` (한 번만 v2 로 이전)
const SEMS = ['all', '1', '2'];
const EXCEL_HEAD = ['번호', '이름', '최종 행동발달'];
const PARTICLES = '이는|이가|에게|한테|에서는|에서|부터|까지|처럼|보다|하고|이며|이고|라도|조차|마저|이랑|은|는|이|가|을|를|의|에|와|과|도|만|랑|아|야|네|님|쯤';

function reEsc(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

/* 치환 뒤 조사 맞춤 — “1번 학생은/이/을/과”, “친구는/가/를/와”, “친구들은/이/을/과” */
function ownParticle(p) {
  if (!p) return '';
  if (p === '아' || p === '야') return '';
  const map = { '이가': '이', '이는': '은', '이': '이', '가': '이', '는': '은', '를': '을', '와': '과', '과': '과', '랑': '이랑' };
  return map[p] != null ? map[p] : p;
}
function friendParticle(p, plural) {
  if (!p) return '';
  if (p === '아' || p === '야') return '';
  const map = plural
    ? { '이가': '이', '이는': '은', '이': '이', '가': '이', '는': '은', '를': '을', '와': '과', '과': '과', '랑': '이랑', '이랑': '이랑' }
    : { '이가': '가', '이는': '는', '이': '가', '가': '가', '은': '는', '는': '는', '을': '를', '를': '를', '와': '와', '과': '와', '랑': '랑', '이랑': '랑' };
  return map[p] != null ? map[p] : p;
}
/** 일반 “학생” 뒤에 붙는 조사 맞춤 (학생은·학생이·학생을·학생의 …) */
function studentParticle(p) { return ownParticle(p); }

/** 1학기(3~8월) · 2학기(9~다음 해 2월) */
export function semesterOf(iso) {
  const m = Number(String(iso || '').slice(5, 7));
  if (!m) return '';
  return (m >= 3 && m <= 8) ? '1' : '2';
}

function nameMap(all, subject) {
  const subjId = subject && subject.id;
  const full = new Map();
  const given = new Map();
  (all || []).forEach(s => {
    const nm = String((s && s.name) || '').trim();
    if (nm.length < 2) return;
    const own = !!subjId && s.id === subjId;
    const f0 = full.get(nm);
    if (!f0 || own) full.set(nm, { own });
    if (nm.length >= 3) {
      const g = nm.slice(1);
      const g0 = given.get(g);
      if (!g0 || own) given.set(g, { own });
    }
  });
  return { full, given, subjId };
}

function seenInText(text, all, subjId, maps) {
  const ids = new Set();
  (all || []).forEach(s => {
    if (!s || s.id === subjId) return;
    const nm = String(s.name || '').trim();
    if (nm.length < 2) return;
    if (text.includes(nm)) { ids.add(s.id); return; }
    if (nm.length >= 3) {
      const g = nm.slice(1);
      if (new RegExp(reEsc(g) + '(?=(?:' + PARTICLES + ')?(?:[^가-힣]|$))').test(text)) ids.add(s.id);
    }
  });
  void maps;
  return ids;
}

/** 글 한 줄 익명화 — { text, replaced, leaks } */
export function anonymizeText(text, subject, all = students()) {
  let out = String(text == null ? '' : text);
  const maps = nameMap(all, subject);
  const ownRepl = `${subject && subject.num != null ? subject.num : ''}번 학생`;
  const otherIds = seenInText(out, all, maps.subjId, maps);
  const multi = otherIds.size >= 2;
  const friendWord = multi ? '친구들' : '친구';
  let replaced = 0;

  /* 1) 이름 전체(성 포함) — 긴 이름부터 (+ 뒤 조사는 치환한 말에 맞게) */
  const fullNames = [...maps.full.keys()].sort((a, b) => b.length - a.length);
  if (fullNames.length) {
    const re = new RegExp('(' + fullNames.map(reEsc).join('|') + ')(들?)((?:' + PARTICLES + ')?)(?=[^가-힣]|$)', 'g');
    out = out.replace(re, (m, name, d, particle) => {
      replaced++;
      const info = maps.full.get(name);
      if (info.own) return ownRepl + (d || '') + ownParticle(particle);
      const pl = multi || !!d;
      return (pl ? '친구들' : '친구') + friendParticle(particle, pl);
    });
  }
  /* 2) 이름만 부른 경우(성 뗀 이름 + 조사/호격) — 낱말 안(예: 지우개)은 건드리지 않는다 */
  const givens = [...maps.given.keys()].sort((a, b) => b.length - a.length);
  givens.forEach(g => {
    const info = maps.given.get(g);
    const re = new RegExp(reEsc(g) + '((?:' + PARTICLES + ')?)(?=[^가-힣]|$)', 'g');
    out = out.replace(re, (m, particle) => {
      replaced++;
      if (info.own) return ownRepl + ownParticle(particle);
      return friendWord + friendParticle(particle, multi);
    });
  });
  return { text: out, replaced, leaks: findNameLeaks(out, all) };
}

/** 글에 남아 있는 학생 이름(전체 이름·성 뗀 이름+조사) 찾기 */
export function findNameLeaks(text, all = students()) {
  const t = String(text || '');
  const hits = [];
  (all || []).forEach(s => {
    const nm = String((s && s.name) || '').trim();
    if (nm.length < 2) return;
    if (t.includes(nm)) hits.push(nm);
    if (nm.length >= 3) {
      const g = nm.slice(1);
      if (new RegExp(reEsc(g) + '(?=(?:' + PARTICLES + ')?(?:[^가-힣]|$))').test(t)) hits.push(g);
    }
  });
  return [...new Set(hits)];
}

/** v1.8.9 — 참고용 문장(다른 학생의 최종 행동발달·이전 학기 문장)의 모든 학생 이름을 “학생”으로 지운다.
 *  낱말 안(지우개)은 건드리지 않고, 조사가 맞으면 “학생이/학생은/학생을”로 맞춘다. 남은 이름이 있으면 마지막에 한 번 더 지운다. */
export function anonymizeReference(text, all = students()) {
  let out = String(text == null ? '' : text);
  const fulls = [];
  const givens = [];
  (all || []).forEach(s => {
    const nm = String((s && s.name) || '').trim();
    if (nm.length < 2) return;
    fulls.push(nm);
    if (nm.length >= 3) givens.push(nm.slice(1));
  });
  const uniq = arr => [...new Set(arr)].sort((a, b) => b.length - a.length);
  uniq(fulls).forEach(nm => {
    const re = new RegExp(reEsc(nm) + '(들?)((?:' + PARTICLES + ')?)(?=[^가-힣]|$)', 'g');
    out = out.replace(re, (m, d, p) => (d ? '학생들' + ownParticle(p) : '학생' + studentParticle(p)));
  });
  uniq(givens).forEach(g => {
    const re = new RegExp(reEsc(g) + '((?:' + PARTICLES + ')?)(?=[^가-힣]|$)', 'g');
    out = out.replace(re, (m, p) => '학생' + studentParticle(p));
  });
  if (findNameLeaks(out, all).length) {
    uniq(fulls).forEach(nm => { out = out.split(nm).join('학생'); });
    uniq(givens).forEach(g => { out = out.split(g).join('학생'); });
  }
  return out;
}

/** v1.8.9 — 현재 학생의 1학기 최종 문장을 프롬프트용으로 익명화 (본인 → N번 학생, 다른 학생 → 친구) */
export function anonymizePrevForStudent(text, subject, all = students()) {
  const a = anonymizeText(text, subject, all);
  let out = a.text;
  if (findNameLeaks(out, all).length) out = anonymizeReference(out, all);
  return out;
}

/** 고른 누가기록 → 익명 전송 본문 */
export function buildAnonymizedPayload(subject, records, all = students()) {
  const list = Array.isArray(records) ? records : [];
  const lines = [];
  let replaced = 0;
  list.forEach((r, i) => {
    const a = anonymizeText(r.text, subject, all);
    replaced += a.replaced;
    lines.push(`${i + 1}. ${a.text}`);
  });
  const head = `출석번호 ${subject && subject.num != null ? subject.num : ''}번 학생 누가기록 (선택 ${list.length}건)`;
  const payload = lines.length ? `${head}\n\n${lines.join('\n')}` : head;
  return { payload, replaced, leaks: findNameLeaks(payload, all) };
}

/* ───────── 저장(이 기기의 localStorage 에만 · 학기별) ───────── */
function loadDrafts() {
  let o = {};
  try { o = JSON.parse(localStorage.getItem(DRAFT_STORE) || '{}'); } catch (e) { o = {}; }
  if (!o || typeof o !== 'object') o = {};
  /* v1.8.8 저장본(`${학년도}:${학생id}`)은 저장 시각의 학기 자리로 한 번만 옮긴다 */
  let v1 = null;
  try { v1 = JSON.parse(localStorage.getItem(DRAFT_STORE_V1) || 'null'); } catch (e) { v1 = null; }
  if (v1 && typeof v1 === 'object') {
    let moved = 0;
    Object.keys(v1).forEach(k => {
      const r = v1[k];
      if (!r || typeof r !== 'object') return;
      const parts = String(k).split(':');
      if (parts.length !== 2) return;
      const sem = semesterOf(r.at || todayISO()) || '2';
      const k2 = `${k}:${sem}`;
      if (!o[k2]) { o[k2] = Object.assign({}, r, { target: r.target == null ? BEHAVIOR_TARGET_DEFAULT : r.target }); moved++; }
    });
    if (moved) { try { localStorage.setItem(DRAFT_STORE, JSON.stringify(o)); } catch (e) { /* 무시 */ } }
    try { localStorage.removeItem(DRAFT_STORE_V1); } catch (e) { /* 무시 */ }
  }
  return o;
}
function saveDraftRec(key, rec) {
  const all = loadDrafts();
  if (rec) all[key] = rec; else delete all[key];
  try { localStorage.setItem(DRAFT_STORE, JSON.stringify(all)); } catch (e) { /* 무시 */ }
}
function recKeyOf(s, sem) { return `${S.year}:${s.id}:${sem}`; }

/** 학생 1명의 최종 행동발달(엑셀·참고용) — 2학기(1학기 앞붙임 포함) > 1학기 > 전체 */
export function composeStudentFinal(s, drafts) {
  const d = drafts || loadDrafts();
  const r1 = d[recKeyOf(s, '1')], r2 = d[recKeyOf(s, '2')], ra = d[recKeyOf(s, 'all')];
  const f1 = r1 && r1.final ? String(r1.final) : '';
  const f2 = r2 && r2.final ? String(r2.final) : '';
  const fa = ra && ra.final ? String(ra.final) : '';
  if (f2) {
    if (!f1 || f2 === f1) return f2;
    if (f2.startsWith(f1 + '\n')) return f2;               // 이미 1학기 문장이 앞에 붙어 있다
    const prev = r2.prev != null ? String(r2.prev) : '';
    if (prev && f2.startsWith(prev + '\n')) return f1 + '\n' + f2.slice(prev.length + 1);   // 1학기만 바뀐 경우 새 1학기로 교체
    return f1 + '\n' + f2;
  }
  if (f1) return f1;
  return fa;
}

/** v1.8.9 — 다른 학생의 이미 저장된 최종 행동발달(익명·최근 최대 10건) → 프롬프트 참고용 */
export function buildAvoidList(allStu, currentId, drafts) {
  const d = drafts || loadDrafts();
  const list = (allStu || students());
  const out = [];
  list.forEach(s => {
    if (!s || s.id === currentId) return;
    const txt = composeStudentFinal(s, d).trim();
    if (!txt) return;
    const recs = ['2', '1', 'all'].map(sem => d[recKeyOf(s, sem)]).filter(r => r && r.final === txt);
    const at = (recs[0] && recs[0].at) || '';
    out.push({ id: s.id, at, text: txt });
  });
  out.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  const picked = out.slice(0, BEHAVIOR_AVOID_MAX);
  const res = [];
  picked.forEach(x => {
    const anon = anonymizeReference(x.text, list).replace(/\s+/g, ' ').trim();
    if (anon && !findNameLeaks(anon, list).length) res.push(anon);
  });
  return res;
}

/** v1.8.9 — 전체 학생 엑셀 한 시트: 번호 | 이름 | 최종 행동발달 (1행 1학생 · 번호순) */
export function buildBehaviorExcelRows(allStu, drafts) {
  const d = drafts || loadDrafts();
  const list = (allStu || students()).slice().sort((a, b) => (a.num || 999) - (b.num || 999));
  const rows = [EXCEL_HEAD.slice()];
  list.forEach(s => {
    rows.push([s.num != null ? Number(s.num) : '', String(s.name || ''), composeStudentFinal(s, d)]);
  });
  return rows;
}

/** v1.8.9 — 기기 안에서 바로 .xlsx 생성 (로컬 SheetJS 번들 · 외부 전송 0) → 즉시 다운로드 */
export async function exportBehaviorXlsx(allStu, drafts) {
  const list = (allStu || students()).slice().sort((a, b) => (a.num || 999) - (b.num || 999));
  const rows = buildBehaviorExcelRows(list, drafts || loadDrafts());
  const XLSX = await loadSheetJS();
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [{ wch: 6 }, { wch: 12 }, { wch: 96 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, '행동발달');
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array', compression: true });
  const blob = new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const cls = String((S.settings && S.settings.className) || '우리반').replace(/\s+/g, '');
  const fname = `행동발달_${S.year}학년도_${cls}_${todayISO()}.xlsx`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = fname;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => { try { URL.revokeObjectURL(url); } catch (e) { /* 무시 */ } }, 2000);
  return { name: fname, bytes: blob.size, rows: list.length, columns: EXCEL_HEAD.slice() };
}

function hhmmNow() { const d = new Date(); return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`; }
function mdOf(iso) { const d = String(iso || ''); return d.length >= 10 ? `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}` : ''; }
void SEMS;

/** ✨ 행동발달 초안 팝업 */
export function openBehaviorDraft(studentId) {
  const all = students();
  if (!all.length) { toast('학생이 없습니다', 'err'); return; }
  let sid = all.some(s => s.id === studentId) ? studentId : all[0].id;
  let filter = 'all';
  let selected = new Set();
  let draft = '';
  let finalText = '';
  let model = '';
  let savedAt = '';
  let targetBytes = BEHAVIOR_TARGET_DEFAULT;
  let recPrev = '';            // 2학기 저장본에 앞에 붙인 1학기 최종 문장(그때 붙인 것)
  let lastReplaced = 0;

  const subjectOf = () => all.find(s => s.id === sid) || all[0];
  const recsOf = (s, f) => {
    const list = Array.isArray(s.lifeMemos) ? s.lifeMemos.slice() : [];
    list.sort((a, b) => String(a.at).localeCompare(String(b.at)));
    return f === 'all' ? list : list.filter(r => semesterOf(r.at) === f);
  };
  const sem1FinalOf = s => {
    const r = loadDrafts()[recKeyOf(s, '1')];
    return r && r.final ? String(r.final) : '';
  };
  const loadForStudent = () => {
    const s = subjectOf();
    const rec = loadDrafts()[recKeyOf(s, filter)] || null;
    draft = rec && rec.draft ? String(rec.draft) : '';
    finalText = rec && rec.final ? String(rec.final) : '';
    model = rec && rec.model ? String(rec.model) : '';
    savedAt = rec && rec.at ? String(rec.at) : '';
    recPrev = rec && rec.prev ? String(rec.prev) : '';
    const tg = rec ? Number(rec.target) : NaN;
    targetBytes = BEHAVIOR_TARGETS.includes(tg) ? tg : BEHAVIOR_TARGET_DEFAULT;
  };
  const persist = () => {
    const s = subjectOf();
    if (!draft && !finalText) { saveDraftRec(recKeyOf(s, filter), null); return; }
    const rec = { draft, final: finalText, model, target: targetBytes, at: savedAt || new Date().toISOString() };
    if (recPrev) rec.prev = recPrev;
    saveDraftRec(recKeyOf(s, filter), rec);
  };
  const resetSelection = () => {
    selected = new Set(recsOf(subjectOf(), filter).map(r => r.id));
  };
  loadForStudent();
  resetSelection();

  const body = `<div class="bdm" id="bdModal">
    <div class="bdm-top">
      <label class="bdm-stu"><span>학생</span><select id="bdStudent" aria-label="학생 고르기">
        ${all.slice().sort((a, b) => (a.num || 999) - (b.num || 999)).map(s => `<option value="${s.id}" ${s.id === sid ? 'selected' : ''}>${s.num}번 · ${esc(s.name)}</option>`).join('')}
      </select></label>
      <div class="seg bdm-seg" id="bdFilter" role="tablist">
        <button type="button" data-f="all" class="on">전체</button>
        <button type="button" data-f="1">1학기</button>
        <button type="button" data-f="2">2학기</button>
      </div>
      <label class="bdm-target" title="목표 분량 ±25 byte — 새로 만드는 문장에만 적용돼요"><span>목표 분량</span><select id="bdTarget" aria-label="목표 분량(byte)">
        ${BEHAVIOR_TARGETS.map(v => `<option value="${v}" ${v === targetBytes ? 'selected' : ''}>${v} byte</option>`).join('')}
      </select></label>
      <span class="push"></span>
      <span class="bdm-cnt" id="bdCount">0건 선택됨</span>
    </div>
    <div class="bdm-listbox">
      <div class="bdm-listhd">
        <b id="bdListTitle">누가기록</b>
        <span class="bdm-sub">행발에 넣고 싶은 기록만 골라서 체크하세요</span>
        <span class="push"></span>
        <button type="button" class="btn sm soft" id="bdSelAll">전체 선택</button>
        <button type="button" class="btn sm soft" id="bdSelNone">전체 해제</button>
      </div>
      <div class="bdm-list" id="bdList"></div>
    </div>
    <div class="bdm-box">
      <div class="bdm-hd"><b>🔒 전송 미리보기 (익명)</b><span class="bdm-sub">이대로 전송돼요 · 빠진 이름은 직접 고칠 수 있어요</span></div>
      <textarea id="bdPreview" spellcheck="false" aria-label="익명 전송 미리보기"></textarea>
      <div class="bdm-prevfoot">
        <span class="bdm-ok" id="bdAStat"></span>
        <span class="push"></span>
        <button type="button" class="btn sm primary" id="bdRun">🔒 익명 내용으로 AI 다듬기</button>
      </div>
      <div class="bdm-msg" id="bdMsg"></div>
    </div>
    <div class="bdm-semnote" id="bdSemNote" hidden></div>
    <div class="bdm-box bdm-resbox" id="bdResBox" hidden>
      <div class="bdm-hd"><b>✨ Gemini 원본 초안</b><span class="bdm-sub" id="bdModel"></span></div>
      <div class="bdm-orig" id="bdOrig"></div>
      <div class="bdm-hd bdm-finalhd"><b>📝 최종 행동발달</b><span class="bdm-sub">AI 초안을 여기서 직접 고쳐요</span></div>
      <textarea id="bdFinal" spellcheck="false" aria-label="최종 행동발달"></textarea>
      <div class="bdm-finalfoot">
        <span class="bdm-bytes" id="bdBytes">0 / 1,500 byte</span>
        <span class="bdm-targetchk" id="bdTargetChk"></span>
        <span class="push"></span>
        <button type="button" class="btn sm soft" id="bdCopy">📋 문구 복사</button>
      </div>
    </div>
  </div>`;

  openModal({
    key: 'behaviorDraft', title: '✨ 행동발달 초안', size: 'wide',
    sub: '넣고 싶은 누가기록만 골라 초안을 만들어요 · 이름은 빼고 익명으로만 전송',
    body,
    footer: `<span class="small" id="bdSaved"></span><div class="push"><button class="btn primary" data-a="bdDone">완료</button></div>`,
    onClose: () => { try { persist(); } catch (e) { /* 무시 */ } },
    onMount: ({ el, close, extraEl }) => {
      const q = s => el.querySelector(s);
      const selEl = q('#bdStudent'), listEl = q('#bdList'), countEl = q('#bdCount'), titleEl = q('#bdListTitle');
      const prevEl = q('#bdPreview'), statEl = q('#bdAStat'), msgEl = q('#bdMsg'), runBtn = q('#bdRun');
      const resBox = q('#bdResBox'), origEl = q('#bdOrig'), finalEl = q('#bdFinal'), bytesEl = q('#bdBytes'), copyBtn = q('#bdCopy'), modelEl = q('#bdModel');
      const targetSel = q('#bdTarget'), semNote = q('#bdSemNote'), targetChk = q('#bdTargetChk');
      const savedEl = q('#bdSaved');
      const filterBtns = [...el.querySelectorAll('#bdFilter [data-f]')];
      const setSaved = () => {
        if (!savedEl) return;
        savedEl.textContent = savedAt ? `이 기기에만 임시 저장됨 · ${hhmmNowFrom(savedAt)}` : '이 기기에만 임시 저장됨';
      };
      function hhmmNowFrom(iso) { const d = new Date(iso); return isNaN(d.getTime()) ? hhmmNow() : `${pad2(d.getHours())}:${pad2(d.getMinutes())}`; }
      const stampSaved = () => { savedAt = new Date().toISOString(); persist(); setSaved(); };

      /* v1.8.9 — 목표 분량(±25 byte)은 새로 만드는 문장(2학기면 앞에 붙은 1학기 문장을 뺀 나머지)에만 적용 */
      const curBase = () => {
        if (filter !== '2') return '';
        return recPrev || sem1FinalOf(subjectOf());
      };
      const updateTargetChk = () => {
        if (!targetChk) return;
        const t = behaviorTargetInfo(targetBytes);
        const val = finalEl.value || '';
        if (!val) { targetChk.className = 'bdm-targetchk'; targetChk.textContent = `목표 ${t.range} byte (±${t.tol} byte)`; return; }
        const base = curBase();
        let part = val;
        if (filter === '2' && base && val.startsWith(base + '\n')) part = val.slice(base.length + 1);
        const pb = byteLen(part);
        const inRange = Math.abs(pb - t.target) <= t.tol;
        const label = filter === '2' ? '2학기 문장 ' : '';
        targetChk.className = 'bdm-targetchk' + (inRange ? ' ok' : ' off');
        targetChk.textContent = inRange
          ? `${label}${pb} byte · 목표 ${t.range} ±${t.tol} ✓`
          : `${label}${pb} byte · 목표 ${t.range} (${pb < t.lo ? '조금 짧음' : '조금 김'})`;
      };
      const updateBytes = () => {
        const val = finalEl.value || '';
        const base = curBase();
        const limit = 1500 + (filter === '2' && base ? byteLen(base) + 1 : 0);
        const b = byteLen(val);
        bytesEl.textContent = `${b} / ${limit.toLocaleString()} byte`;
        bytesEl.classList.toggle('over', b > limit);
        updateTargetChk();
      };
      const paintSemNote = () => {
        if (!semNote) return;
        const s = subjectOf();
        if (filter === '2' && sem1FinalOf(s)) {
          semNote.hidden = false;
          semNote.textContent = (draft || finalText)
            ? '📌 1학기 최종 행동발달이 맨 앞에 그대로 붙어 있어요 · 새로 만드는 2학기 문장에만 목표 분량(±25 byte)이 적용돼요'
            : '📌 1학기 최종 행동발달이 저장되어 있어요 — 2학기 문장을 만들면 1학기 문장은 맨 앞에 그대로 남고, 새 2학기 문장만 그다음 줄에 붙어요';
          return;
        }
        if (filter === 'all' && !(draft || finalText)) {
          const d = loadDrafts();
          const r1 = d[recKeyOf(s, '1')], r2 = d[recKeyOf(s, '2')];
          const has1 = !!(r1 && r1.final), has2 = !!(r2 && r2.final);
          if (has1 || has2) {
            semNote.hidden = false;
            semNote.textContent = `📌 ${[has1 ? '1학기' : '', has2 ? '2학기' : ''].filter(Boolean).join('·')} 최종 행동발달이 저장되어 있어요 — 1학기 / 2학기 를 눌러 확인하세요`;
            return;
          }
        }
        semNote.hidden = true; semNote.textContent = '';
      };

      const selectedRecs = () => {
        const s = subjectOf();
        return recsOf(s, filter).filter(r => selected.has(r.id));
      };
      const rebuildPreview = () => {
        const s = subjectOf();
        const p = buildAnonymizedPayload(s, selectedRecs(), all);
        prevEl.value = p.payload;
        lastReplaced = p.replaced;
        updateStat(p.replaced);
        if (msgEl) msgEl.textContent = '';
      };
      const updateStat = replaced => {
        if (!statEl) return;
        const leaks = findNameLeaks(prevEl.value, all);
        const any = prevEl.value.trim();
        if (!any) { statEl.className = 'bdm-ok'; statEl.textContent = '누가기록을 골라 주세요'; return; }
        if (leaks.length) {
          statEl.className = 'bdm-ok bad';
          statEl.textContent = `⚠️ 남은 실명 ${leaks.length}건 — 보내기 전에 이름을 빼 주세요`;
        } else {
          statEl.className = 'bdm-ok';
          statEl.textContent = `익명화 OK · 이름 ${replaced != null ? replaced : 0}곳 → 친구/급우 · 남은 실명 0건`;
        }
      };
      const paintList = () => {
        const s = subjectOf();
        const recs = recsOf(s, filter);
        titleEl.textContent = `누가기록 ${recs.length}건`;
        listEl.innerHTML = recs.length ? recs.map(r => `<label class="bdrec ${selected.has(r.id) ? 'on' : ''}">
            <input type="checkbox" data-rec="${esc(r.id)}" ${selected.has(r.id) ? 'checked' : ''}>
            <span class="bddate">${esc(mdOf(r.at))}</span>
            <span class="bdtext">${esc(r.text)}</span>
          </label>`).join('') : '<div class="bdempty">누가기록이 없습니다 — 수업 → 생활 메모에 이 학생 이름을 넣어 기록하세요</div>';
        listEl.querySelectorAll('[data-rec]').forEach(cb => cb.onchange = () => {
          const id = cb.dataset.rec;
          if (cb.checked) selected.add(id); else selected.delete(id);
          cb.closest('.bdrec').classList.toggle('on', cb.checked);
          countEl.textContent = `${selected.size}건 선택됨`;
          rebuildPreview();
        });
        countEl.textContent = `${selected.size}건 선택됨`;
        rebuildPreview();
      };
      const paintResult = () => {
        if (targetSel) targetSel.value = String(targetBytes);
        const has = !!(draft || finalText);
        resBox.hidden = !has;
        paintSemNote();
        if (!has) { origEl.textContent = ''; finalEl.value = ''; modelEl.textContent = ''; updateTargetChk(); return; }
        origEl.textContent = draft || '';
        finalEl.value = finalText || draft || '';
        modelEl.textContent = model ? `(${model})` : '';
        updateBytes();
      };
      const resetForStudent = () => {
        loadForStudent();
        resetSelection();
        paintList();
        paintResult();
        setSaved();
      };

      paintList(); paintResult(); setSaved();

      selEl.onchange = () => { sid = selEl.value; resetForStudent(); };
      filterBtns.forEach(b => b.onclick = () => {
        if (filter === b.dataset.f) return;
        persist();
        filter = b.dataset.f;
        filterBtns.forEach(x => x.classList.toggle('on', x === b));
        loadForStudent();
        resetSelection();
        paintList();
        paintResult();
        setSaved();
      });
      if (targetSel) targetSel.onchange = () => {
        targetBytes = Number(targetSel.value) || BEHAVIOR_TARGET_DEFAULT;
        if (draft || finalText) stampSaved(); else updateTargetChk();
      };
      q('#bdSelAll').onclick = () => { recsOf(subjectOf(), filter).forEach(r => selected.add(r.id)); paintList(); };
      q('#bdSelNone').onclick = () => { selected.clear(); paintList(); };
      prevEl.addEventListener('input', () => updateStat(lastReplaced));
      finalEl.addEventListener('input', () => {
        finalText = finalEl.value;
        updateBytes();
        stampSaved();
      });
      runBtn.onclick = async () => {
        if (!selectedRecs().length) { if (msgEl) msgEl.textContent = '누가기록을 하나 이상 골라 주세요'; return; }
        /* 보내기 직전 한 번 더: 미리보기 글에 이름이 남아 있으면 기기 안에서 다시 익명화한다 */
        const s = subjectOf();
        const leaks = findNameLeaks(prevEl.value, all);
        if (leaks.length) {
          const a = anonymizeText(prevEl.value, s, all);
          prevEl.value = a.text;
          updateStat(a.replaced);
          if (findNameLeaks(prevEl.value, all).length) {
            if (msgEl) msgEl.textContent = '이름이 남아 있어 보내지 않았어요 — 미리보기를 고쳐 주세요';
            return;
          }
        }
        if (!hasGeminiKey()) {
          if (msgEl) msgEl.innerHTML = 'Gemini API 키가 없습니다 — <button type="button" class="bdlink" id="bdKeyGo">설정 → 기타 설정 열기</button>';
          const go = el.querySelector('#bdKeyGo');
          if (go) go.onclick = async () => {
            close();
            const mod = await import('./views/settings.js');
            mod.openSettings('etc');
          };
          return;
        }
        const payload = prevEl.value.trim();
        if (!payload) { if (msgEl) msgEl.textContent = '보낼 내용이 없습니다'; return; }
        if (findNameLeaks(payload, all).length) { if (msgEl) msgEl.textContent = '이름이 남아 있어 보내지 않았어요'; return; }
        const sem = filter;
        const base = sem === '2' ? sem1FinalOf(s) : '';
        const prevFinalAnon = base ? anonymizePrevForStudent(base, s, all) : '';
        const avoid = buildAvoidList(all, s.id, loadDrafts());
        const target = targetBytes;
        runBtn.disabled = true; selEl.disabled = true; filterBtns.forEach(x => x.disabled = true); if (targetSel) targetSel.disabled = true;
        const old = runBtn.textContent; runBtn.textContent = '✨ 초안 쓰는 중…';
        if (msgEl) msgEl.textContent = '';
        try {
          const r = await askBehaviorDraft(payload, { targetBytes: target, prevFinal: prevFinalAnon, avoid });
          draft = String(r.text || '');
          model = String(r.model || '');
          if (sem === '2' && base) {
            finalText = base + '\n' + draft;
            recPrev = base;
            if (msgEl) msgEl.textContent = `✨ AI가 2학기 초안을 썼어요 (${model}) · 1학기 최종 문장은 맨 앞에 그대로 두고 새 2학기 문장만 붙였어요`;
          } else {
            finalText = draft;
            recPrev = '';
            if (msgEl) msgEl.textContent = `✨ AI가 초안을 썼어요 (${model}) · 마음에 들면 아래에서 직접 고치세요`;
          }
          paintResult();
          stampSaved();
        } catch (e) {
          if (msgEl) msgEl.textContent = (e && e.message) || '초안을 만들지 못했어요';
          toast((e && e.message) || '초안을 만들지 못했어요', 'err');
        } finally {
          runBtn.disabled = false; selEl.disabled = false; filterBtns.forEach(x => x.disabled = false); if (targetSel) targetSel.disabled = false;
          runBtn.textContent = old;
        }
      };
      copyBtn.onclick = async () => {
        const t = finalEl.value.trim();
        if (!t) { toast('복사할 문구가 없습니다', 'err'); return; }
        const ok = await copyText(t);
        toast(ok ? '최종 행동발달 문구를 복사했습니다' : '복사하지 못했습니다', ok ? 'ok' : 'err');
      };
      q('[data-a=bdDone]').onclick = () => { persist(); close(); };

      /* v1.8.9 — 팝업 우상단 × 왼쪽 “📥 엑셀” — 반 전체 학생 최종 행동발달을 한 시트 .xlsx 로 */
      if (extraEl) {
        extraEl.innerHTML = '<button type="button" class="btn sm soft bdexcel" id="bdExcel" title="반 전체 학생의 최종 행동발달을 엑셀(.xlsx) 파일 하나로 내려받기">📥 엑셀</button>';
        const xb = extraEl.querySelector('#bdExcel');
        xb.onclick = async () => {
          if (xb.disabled) return;
          xb.disabled = true; const oldT = xb.textContent; xb.textContent = '📥 만드는 중…';
          try {
            persist();
            const res = await exportBehaviorXlsx(all, loadDrafts());
            toast(`${res.rows}명 최종 행동발달 엑셀(.xlsx)을 내려받았어요`, 'ok');
          } catch (e) {
            toast('엑셀을 만들지 못했어요', 'err');
          } finally { xb.disabled = false; xb.textContent = oldT; }
        };
      }
    }
  });
}
