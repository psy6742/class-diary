/* ══════════════════════════════════════════════════════════════
   behavior.js — v1.8.8 ✨ 행동발달 초안 (학생 탭 → 누가기록 줄 오른쪽 끝)
   · 학생의 누가기록(생활 메모 연동 lifeMemos) 중 고른 것만 모아
     기기 안에서 먼저 익명화한다: 본인 → “{번호}번 학생”, 다른 학생 → 친구/친구들
   · 전송 미리보기에서 확인·수정하고, “익명 내용으로 AI 다듬기” 를 누를 때만 Gemini 호출
   · Gemini 원본 초안은 그대로 보존하고, 아래 최종 편집 칸에서 고쳐 “문구 복사”
   · 초안은 이 기기의 localStorage 에만 임시 저장 (백업·GitHub 0)
   ══════════════════════════════════════════════════════════════ */
import { S, students, touch } from './store.js';
import { esc, pad2 } from './util.js';
import { openModal, toast, copyText } from './ui.js';
import { askBehaviorDraft, hasGeminiKey } from './gemini.js';

const DRAFT_STORE = 'classDiary.behaviorDraft.v1';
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

function loadDrafts() {
  try { const o = JSON.parse(localStorage.getItem(DRAFT_STORE) || '{}'); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; }
}
function saveDraftRec(key, rec) {
  const all = loadDrafts();
  if (rec) all[key] = rec; else delete all[key];
  try { localStorage.setItem(DRAFT_STORE, JSON.stringify(all)); } catch (e) { /* 무시 */ }
}
function byteLen(s) { try { return new TextEncoder().encode(String(s || '')).length; } catch (e) { return String(s || '').length * 3; } }
function hhmmNow() { const d = new Date(); return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`; }
function mdOf(iso) { const d = String(iso || ''); return d.length >= 10 ? `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}` : ''; }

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
  let lastReplaced = 0;

  const subjectOf = () => all.find(s => s.id === sid) || all[0];
  const recsOf = (s, f) => {
    const list = Array.isArray(s.lifeMemos) ? s.lifeMemos.slice() : [];
    list.sort((a, b) => String(a.at).localeCompare(String(b.at)));
    return f === 'all' ? list : list.filter(r => semesterOf(r.at) === f);
  };
  const draftKey = s => `${S.year}:${s.id}`;
  const loadForStudent = () => {
    const s = subjectOf();
    const rec = loadDrafts()[draftKey(s)] || null;
    draft = rec && rec.draft ? String(rec.draft) : '';
    finalText = rec && rec.final ? String(rec.final) : '';
    model = rec && rec.model ? String(rec.model) : '';
    savedAt = rec && rec.at ? String(rec.at) : '';
  };
  const persist = () => {
    const s = subjectOf();
    if (!draft && !finalText) { saveDraftRec(draftKey(s), null); return; }
    saveDraftRec(draftKey(s), { draft, final: finalText, model, at: savedAt || new Date().toISOString() });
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
    <div class="bdm-box bdm-resbox" id="bdResBox" hidden>
      <div class="bdm-hd"><b>✨ Gemini 원본 초안</b><span class="bdm-sub" id="bdModel"></span></div>
      <div class="bdm-orig" id="bdOrig"></div>
      <div class="bdm-hd bdm-finalhd"><b>📝 최종 행동발달 초안</b><span class="bdm-sub">AI 초안을 여기서 직접 고쳐요 · 1,500 byte 안으로</span></div>
      <textarea id="bdFinal" spellcheck="false" aria-label="최종 행동발달 초안"></textarea>
      <div class="bdm-finalfoot">
        <span class="bdm-bytes" id="bdBytes">0 / 1,500 byte</span>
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
    onMount: ({ el, close }) => {
      const q = s => el.querySelector(s);
      const selEl = q('#bdStudent'), listEl = q('#bdList'), countEl = q('#bdCount'), titleEl = q('#bdListTitle');
      const prevEl = q('#bdPreview'), statEl = q('#bdAStat'), msgEl = q('#bdMsg'), runBtn = q('#bdRun');
      const resBox = q('#bdResBox'), origEl = q('#bdOrig'), finalEl = q('#bdFinal'), bytesEl = q('#bdBytes'), copyBtn = q('#bdCopy'), modelEl = q('#bdModel');
      const savedEl = q('#bdSaved');
      const setSaved = () => {
        if (!savedEl) return;
        savedEl.textContent = savedAt ? `이 기기에만 임시 저장됨 · ${hhmmNowFrom(savedAt)}` : '이 기기에만 임시 저장됨';
      };
      function hhmmNowFrom(iso) { const d = new Date(iso); return isNaN(d.getTime()) ? hhmmNow() : `${pad2(d.getHours())}:${pad2(d.getMinutes())}`; }
      const stampSaved = () => { savedAt = new Date().toISOString(); persist(); setSaved(); };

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
        const s = subjectOf();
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
        void s;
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
        const has = !!(draft || finalText);
        resBox.hidden = !has;
        if (!has) return;
        origEl.textContent = draft || '';
        finalEl.value = finalText || draft || '';
        modelEl.textContent = model ? `(${model})` : '';
        bytesEl.textContent = `${byteLen(finalEl.value)} / 1,500 byte`;
        bytesEl.classList.toggle('over', byteLen(finalEl.value) > 1500);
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
      el.querySelectorAll('#bdFilter [data-f]').forEach(b => b.onclick = () => {
        filter = b.dataset.f;
        el.querySelectorAll('#bdFilter [data-f]').forEach(x => x.classList.toggle('on', x === b));
        resetSelection();
        paintList();
      });
      q('#bdSelAll').onclick = () => { recsOf(subjectOf(), filter).forEach(r => selected.add(r.id)); paintList(); };
      q('#bdSelNone').onclick = () => { selected.clear(); paintList(); };
      prevEl.addEventListener('input', () => updateStat(lastReplaced));
      finalEl.addEventListener('input', () => {
        finalText = finalEl.value;
        bytesEl.textContent = `${byteLen(finalText)} / 1,500 byte`;
        bytesEl.classList.toggle('over', byteLen(finalText) > 1500);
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
        runBtn.disabled = true; const old = runBtn.textContent; runBtn.textContent = '✨ 초안 쓰는 중…';
        if (msgEl) msgEl.textContent = '';
        try {
          const r = await askBehaviorDraft(payload);
          draft = String(r.text || '');
          finalText = draft;
          model = String(r.model || '');
          if (msgEl) msgEl.textContent = `✨ AI가 초안을 썼어요 (${model}) · 마음에 들면 아래에서 직접 고치세요`;
          paintResult();
          stampSaved();
        } catch (e) {
          if (msgEl) msgEl.textContent = (e && e.message) || '초안을 만들지 못했어요';
          toast((e && e.message) || '초안을 만들지 못했어요', 'err');
        } finally {
          runBtn.disabled = false; runBtn.textContent = old;
        }
      };
      copyBtn.onclick = async () => {
        const t = finalEl.value.trim();
        if (!t) { toast('복사할 문구가 없습니다', 'err'); return; }
        const ok = await copyText(t);
        toast(ok ? '행동발달 초안 문구를 복사했습니다' : '복사하지 못했습니다', ok ? 'ok' : 'err');
      };
      q('[data-a=bdDone]').onclick = () => { persist(); close(); };
    }
  });
}
