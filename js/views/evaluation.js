/* ══════════════════════════════════════════════════════════════
   views/evaluation.js — 평가 (v1.4 신설 · v1.7.8 개편)
   · 위: 1학기 / 2학기 · 전체 / 단원평가 / 수행평가 · + 과목 추가 · + 새 평가 등록
   · 과목 칩(전체 · 국어 · 수학 …)으로 거르기 — v1.7.8: 고른 과목 칩 옆 ✏️ 이름 바꾸기 · ✕ 삭제
   · 왼쪽 평가 목록 / 오른쪽 고른 평가 상세(달성률 · ◎○△× 통계 · 전체 채우기 · 나이스 엑셀)
   · v1.7.8: 기본 과목 미리 채우기 제거(빈 학급은 빈 상태 안내) · 파일 업로드 시 과목탭 자동 생성
   · v1.7.8: 평가계획 파일 CSV·TXT·XLSX·HWPX 를 기기 안에서 실제 파싱 (가짜 예시 완전 삭제)
   ══════════════════════════════════════════════════════════════ */
import {
  Y, S, students, touch, EVAL_SUBJECTS, EVAL_LEVELS,
  evals, evalOf, evalLevelOf, evalScoreOf, setEvalLevel, setEvalScore, evalStats,
  evalLevelsOf, evalModeOf, evalRecordOf, setEvalRecord,
} from '../store.js';
import { app } from '../runtime.js';
import { esc, uid, todayISO, shortMD, korDate } from '../util.js';
import { openModal, toast, onClick, confirmDlg, promptDlg } from '../ui.js';
import { readXlsx, readHwpx } from '../sheet-reader.js';

/** v1.7.8 — 과목탭(평가 과목)은 실제 학급에서 미리 채우지 않는다.
 *  · 예시 학급(settings.sample)만 예시 과목 유지
 *  · 옛 기록에 evalSubjects 가 없으면 이미 있는 평가의 과목명에서만 가져온다 */
function subjects() {
  const y = Y();
  if (!Array.isArray(y.evalSubjects)) {
    if (S.settings && S.settings.sample) y.evalSubjects = EVAL_SUBJECTS.slice();
    else y.evalSubjects = [...new Set((y.evals || []).map(e => e.subject).filter(Boolean))];
  }
  return y.evalSubjects;
}
function filtered() {
  let list = evals().filter(e => (e.term || '2') === app.evalTerm);
  if (app.evalFilter !== 'all') list = list.filter(e => e.type === app.evalFilter);
  if (app.evalSubject !== 'all') list = list.filter(e => e.subject === app.evalSubject);
  return list.slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
}
function ensureSel() {
  const list = filtered();
  if (!app.evalId || !list.some(e => e.id === app.evalId)) app.evalId = list.length ? list[0].id : null;
  return list;
}
const TYPE_KO = { 단원: '단원평가', 수행: '수행평가' };

export function renderEvaluation(root) {
  const subs = subjects();
  if (app.evalSubject !== 'all' && !subs.includes(app.evalSubject)) app.evalSubject = 'all';
  const list = ensureSel();
  const all = evals().filter(e => (e.term || '2') === app.evalTerm);
  const sel = app.evalId ? evalOf(app.evalId) : null;
  root.innerHTML = `
    <div class="view v14eval">
      <div class="daybar evalbar">
        <div class="datetitle">📊 평가</div>
        <div class="seg" id="termseg">
          <button data-term="1" class="${app.evalTerm === '1' ? 'on' : ''}">1학기</button>
          <button data-term="2" class="${app.evalTerm === '2' ? 'on' : ''}">2학기</button>
        </div>
        <div class="seg soft" id="typeseg">
          ${[['all', '전체'], ['단원', '단원평가'], ['수행', '수행평가']].map(([v, ko]) => `<button data-ftype="${v}" class="${app.evalFilter === v ? 'on' : ''}">${ko}</button>`).join('')}
        </div>
        <div class="push"></div>
        <button class="btn sm soft" data-addsubject="1">+ 과목 추가</button>
        <button class="btn sm soft" data-impeval="1">📄 파일로 평가 넣기</button>
        <button class="btn sm primary" data-addeval="1">+ 새 평가 등록</button>
      </div>

      <div class="subjchips" id="subjChips">
        ${subs.length ? `<button class="schip ${app.evalSubject === 'all' ? 'on' : ''}" data-subj="all">전체 <b>${all.length}</b></button>` : ''}
        ${subs.map(s => {
    const n = all.filter(e => e.subject === s).length;
    const on = app.evalSubject === s;
    return `<span class="schipwrap${on ? ' on' : ''}">
            <button class="schip ${on ? 'on' : ''}" data-subj="${esc(s)}">${esc(s)} <b>${n}</b></button>
            ${on ? `<button type="button" class="schip-tool" data-editsubj="${esc(s)}" title="과목 이름 바꾸기" aria-label="${esc(s)} 과목 이름 바꾸기">✏️</button><button type="button" class="schip-tool del" data-delsubj="${esc(s)}" title="과목 삭제" aria-label="${esc(s)} 과목 삭제">✕</button>` : ''}
          </span>`;
  }).join('')}
        ${!subs.length ? `<div class="subj-empty">
            <span>아직 과목이 없어요 — 평가를 넣을 과목을 먼저 만들어 주세요</span>
            <button type="button" class="btn sm soft" data-addsubject="1">＋ 과목 추가</button>
            <button type="button" class="btn sm soft" data-impeval="1">📄 파일로 평가 넣기</button>
          </div>` : ''}
      </div>

      <div class="grid-eval">
        <section class="card evlistcard">
          <div class="card-hd"><h2>평가 목록</h2><span class="sub">${list.length}건</span></div>
          <div class="card-bd">
            <div class="evlist" id="evalList">
              ${list.length ? list.map(e => evItemHTML(e, e.id === app.evalId)).join('') : `<div class="empty">${subs.length ? '이 조건의 평가가 없습니다 · [+ 새 평가 등록]' : '아직 평가가 없습니다 · [+ 과목 추가] 또는 [📄 파일로 평가 넣기]로 시작하세요'}</div>`}
            </div>
          </div>
        </section>
        <section class="card evdetail" id="evDetail">
          ${sel ? evDetailHTML(sel) : `<div class="card-bd"><div class="empty">${subs.length ? '왼쪽에서 평가를 고르거나 새로 등록하세요' : '과목을 추가하고 평가를 등록하면 여기에 학생별 기록 칸이 열립니다'}</div></div>`}
        </section>
      </div>
    </div>`;

  wire(root);
  if (sel) mountRoster(root, sel);
}

/* ───────── 왼쪽 평가 목록 ───────── */
function evItemHTML(e, on) {
  const st = evalStats(e);
  const pct = st.total ? Math.round((st.record ? st.recorded : st.scored) / st.total * 100) : 0;
  return `<button class="evitem ${on ? 'on' : ''}" data-ev="${e.id}">
    <div class="top">
      <span class="evtag ${e.type === '수행' ? 'perf' : 'unit'}">${e.type === '수행' ? '수행' : '단원'}</span>
      <span class="evsubj">${esc(e.subject)}</span>
      ${st.record ? '<span class="evmode">기록형</span>' : ''}
      <span class="evdate">${esc(shortMD(e.date))}</span>
    </div>
    <div class="evtitle">${esc(e.title)}</div>
    <div class="evprog ${st.record ? 'blue' : ''}"><i style="width:${pct}%"></i></div>
    <div class="evmeta"><span>${st.record ? '기록' : '채점'} ${st.record ? st.recorded : st.scored}/${st.total}</span><span>${st.record ? (st.recorded ? '기록 있음' : '기록 없음') : (st.scored ? `평균 ${st.avg}점` : '점수 없음')}</span></div>
  </button>`;
}

/* ───────── 오른쪽 상세 ───────── */
function evDetailHTML(e) {
  const st = evalStats(e);
  const levels = evalLevelsOf();
  const ach = e.total ? Math.min(100, Math.round(st.avg / e.total * 1000) / 10) : 0;
  const pctOf = n => st.marked ? Math.round(n / st.marked * 1000) / 10 : 0;
  const recPct = st.total ? Math.round(st.recorded / st.total * 1000) / 10 : 0;
  const topMark = levels[0] ? levels[0].mark : '◎';
  return `<div class="card-hd evdhd">
      <h2>${esc(e.title)}</h2>
      <span class="pill mint">${esc(e.subject)} · ${TYPE_KO[e.type] || e.type} · ${esc(shortMD(e.date))}</span>
      ${st.record ? '<span class="pill blue">기록형</span>' : `<span class="pill">단계형 ${levels.length}단계</span>`}
      <div class="push"></div>
      <button class="btn sm soft" data-deleval="${e.id}">삭제</button>
    </div>
    <div class="card-bd">
      <div class="evscore${st.record ? ' rec' : ''}">
        <div class="evbig">
          ${st.record
      ? `<div class="big"><b>${st.recorded}</b><span>/${st.total}</span></div>
             <div class="bar blue"><i style="width:${recPct}%"></i></div>
             <div class="lb">기록 <b>${st.recorded}/${st.total}명</b> · ${recPct}%</div>`
      : `<div class="big"><b>${st.avg || '—'}</b><span>/${e.total}</span></div>
             <div class="bar"><i style="width:${ach}%"></i></div>
             <div class="lb">채점 ${st.scored}/${st.total}명 · 평균 달성률 <b>${ach}%</b></div>`}
        </div>
        <div class="evstats">
          ${st.record
      ? `<span class="lvpill very"><i>✎</i>기록 있음 <b>${st.recorded}</b> <em>${recPct}%</em></span>
             <span class="lvpill none"><i>·</i>기록 없음 <b>${st.total - st.recorded}</b> <em>${st.total ? Math.round((st.total - st.recorded) / st.total * 1000) / 10 : 0}%</em></span>`
      : levels.map(l => `<span class="lvpill ${l.id}" title="${esc(l.ko)}"><i>${l.mark}</i>${esc(l.ko)} <b>${st.cnt[l.id]}</b> <em>${pctOf(st.cnt[l.id])}%</em></span>`).join('')}
        </div>
      </div>
      <div class="evacts">
        ${st.record
      ? `<button class="btn sm soft" data-fillall="1">✎ 기록 칸 비우기</button>`
      : `<button class="btn sm soft" data-fillall="1">전체 ${topMark} 채우기</button>`}
        <button class="btn sm soft" data-nice="1">📥 나이스 엑셀 받기</button>
        <span class="push"></span>
        <span class="evhint">${st.record
      ? '학생마다 한 줄(서술) 기록을 적으면 그 자리에서 저장됩니다'
      : `학생 이름 옆 ${levels.map(l => l.mark).join(' ')} 를 누르고, 점수 칸에 숫자를 넣으세요`}</span>
      </div>
      <div class="evroster${st.record ? ' rec' : ''}" id="evRoster"></div>
    </div>`;
}

function mountRoster(root, e) {
  const box = root.querySelector('#evRoster');
  if (!box) return;
  const list = students();
  const levels = evalLevelsOf();
  const record = evalModeOf(e) === 'record';

  /* 기록형 — 학생마다 한 줄/서술 메모. 두 칸으로 나누지 않고 전폭 한 줄씩 (글이 길어지기 때문) */
  if (record) {
    box.innerHTML = `
      <div class="evrhead rec"><span>번호 · 이름</span><span class="lvlegend">한 줄 기록 · 서술 메모 — 적는 대로 저장됩니다</span></div>
      <div class="evrcols one">
        <div class="evrcol">
          ${list.map(s => `<div class="evrow rec" data-row="${s.id}">
            <span class="no">${s.num}</span>
            <span class="nm">${esc(s.name)}</span>
            <textarea class="recin" rows="1" data-evrec="${s.id}" placeholder="관찰한 것·한 줄 기록">${esc(evalRecordOf(e, s.id))}</textarea>
          </div>`).join('')}
        </div>
      </div>`;
    box.querySelectorAll('[data-evrec]').forEach(ta => {
      const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(96, ta.scrollHeight + 2) + 'px'; };
      grow();
      ta.addEventListener('input', () => {
        setEvalRecord(e, ta.dataset.evrec, ta.value);
        grow();
        touch({ silent: true });
        refreshStats(root, e);
      });
    });
    return;
  }

  const half = Math.ceil(list.length / 2);
  box.innerHTML = `
    <div class="evrhead"><span>번호 · 이름</span><span class="lvlegend">${levels.map(l => `${esc(l.mark)} ${esc(l.ko)}`).join(' · ')}</span><span>점수</span></div>
    <div class="evrcols">
      ${[list.slice(0, half), list.slice(half)].map(col => `<div class="evrcol">
        ${col.map(s => {
    const lv = evalLevelOf(e, s.id);
    const sc = evalScoreOf(e, s.id);
    return `<div class="evrow" data-row="${s.id}">
          <span class="no">${s.num}</span>
          <span class="nm">${esc(s.name)}</span>
          <span class="lvseg">
            ${levels.map(l => `<button class="lvbtn ${l.id} ${lv === l.id ? 'on' : ''}" data-evlv="${s.id}" data-lv="${l.id}" title="${esc(l.ko)}">${esc(l.mark)}</button>`).join('')}
          </span>
          <input class="scin" type="number" min="0" max="${e.total}" value="${esc(sc)}" data-evsc="${s.id}" aria-label="${esc(s.name)} 점수">
        </div>`;
  }).join('')}
      </div>`).join('')}
    </div>`;

  onClick(box, '[data-evlv]', (ev, b) => {
    const sid = b.dataset.evlv;
    const lv = b.dataset.lv;
    const cur = evalLevelOf(e, sid);
    setEvalLevel(e, sid, cur === lv ? '' : lv);
    const row = b.closest('.evrow');
    const now = evalLevelOf(e, sid);
    row.querySelectorAll('[data-lv]').forEach(x => x.classList.toggle('on', x.dataset.lv === now));
    touch({ silent: true });
    refreshStats(root, e);
  });
  box.querySelectorAll('[data-evsc]').forEach(inp => inp.addEventListener('input', () => {
    setEvalScore(e, inp.dataset.evsc, inp.value.trim());
    touch({ silent: true });
    refreshStats(root, e);
  }));
}

/** 통계·목록 숫자만 다시 칠한다 */
function refreshStats(root, e) {
  const st = evalStats(e);
  const pctOf = n => st.marked ? Math.round(n / st.marked * 1000) / 10 : 0;
  const card = root.querySelector('#evDetail');
  if (card) {
    const big = card.querySelector('.evbig b');
    const bar = card.querySelector('.evbig .bar i');
    const lb = card.querySelector('.evbig .lb');
    if (st.record) {
      const recPct = st.total ? Math.round(st.recorded / st.total * 1000) / 10 : 0;
      if (big) big.textContent = String(st.recorded);
      if (bar) bar.style.width = recPct + '%';
      if (lb) lb.innerHTML = `기록 <b>${st.recorded}/${st.total}명</b> · ${recPct}%`;
      const pills = card.querySelectorAll('.lvpill');
      if (pills[0]) { const b = pills[0].querySelector('b'), em = pills[0].querySelector('em'); if (b) b.textContent = st.recorded; if (em) em.textContent = recPct + '%'; }
      if (pills[1]) { const b = pills[1].querySelector('b'), em = pills[1].querySelector('em'); if (b) b.textContent = st.total - st.recorded; if (em) em.textContent = (st.total ? Math.round((st.total - st.recorded) / st.total * 1000) / 10 : 0) + '%'; }
    } else {
      const ach = e.total ? Math.min(100, Math.round(st.avg / e.total * 1000) / 10) : 0;
      if (big) big.textContent = st.avg || '—';
      if (bar) bar.style.width = ach + '%';
      if (lb) lb.innerHTML = `채점 ${st.scored}/${st.total}명 · 평균 달성률 <b>${ach}%</b>`;
      card.querySelectorAll('.lvpill').forEach(p => {
        const lv = st.levels.find(l => p.classList.contains(l.id));
        if (!lv) return;
        const b = p.querySelector('b'), em = p.querySelector('em');
        if (b) b.textContent = st.cnt[lv.id];
        if (em) em.textContent = pctOf(st.cnt[lv.id]) + '%';
      });
    }
  }
  const item = root.querySelector(`.evitem[data-ev="${e.id}"]`);
  if (item) {
    const pct = st.total ? Math.round((st.record ? st.recorded : st.scored) / st.total * 100) : 0;
    const i = item.querySelector('.evprog i');
    if (i) i.style.width = pct + '%';
    const m = item.querySelector('.evmeta');
    if (m) m.innerHTML = st.record
      ? `<span>기록 ${st.recorded}/${st.total}</span><span>${st.recorded ? '기록 있음' : '기록 없음'}</span>`
      : `<span>채점 ${st.scored}/${st.total}</span><span>${st.scored ? `평균 ${st.avg}점` : '점수 없음'}</span>`;
  }
}

/* ───────── 이벤트 ───────── */
function wire(root) {
  onClick(root, '[data-term]', (e, b) => { app.evalTerm = b.dataset.term; app.evalId = null; app.render(); });
  onClick(root, '[data-ftype]', (e, b) => { app.evalFilter = b.dataset.ftype; app.evalId = null; app.render(); });
  onClick(root, '[data-subj]', (e, b) => { app.evalSubject = b.dataset.subj; app.evalId = null; app.render(); });
  onClick(root, '[data-ev]', (e, b) => { app.evalId = b.dataset.ev; app.render(); });
  onClick(root, '[data-addeval]', () => openEvalForm());
  onClick(root, '[data-addsubject]', () => openSubjectForm());
  onClick(root, '[data-impeval]', () => openEvalImport());

  /* v1.7.8 — 과목탭(과목 칩) 이름 바꾸기 · 삭제 */
  onClick(root, '[data-editsubj]', async (e, b) => {
    e.stopPropagation();
    const old = b.dataset.editsubj;
    const name = await promptDlg({ title: '과목 이름 바꾸기', label: '새 과목 이름', value: old });
    if (!name || name === old) return;
    const list = subjects();
    if (list.includes(name)) { toast('같은 이름의 과목이 이미 있어요', 'err'); return; }
    const i = list.indexOf(old);
    if (i >= 0) list[i] = name;
    evals().forEach(ev => { if (ev.subject === old) ev.subject = name; });
    if (app.evalSubject === old) app.evalSubject = name;
    touch();
    toast(`'${old}' → '${name}' 이름을 바꿨어요`, 'ok');
  });
  onClick(root, '[data-delsubj]', async (e, b) => {
    e.stopPropagation();
    const s = b.dataset.delsubj;
    const n = evals().filter(ev => ev.subject === s).length;
    const ok = await confirmDlg(
      `<b>${esc(s)}</b> 과목을 삭제할까요?<br><span class="small">이 과목의 평가 <b>${n}건</b>과 학생별 평가 기록도 함께 지워집니다.</span>`,
      { title: '과목 삭제', ok: '삭제', danger: true }
    );
    if (!ok) return;
    const list = subjects();
    const i = list.indexOf(s);
    if (i >= 0) list.splice(i, 1);
    Y().evals = evals().filter(ev => ev.subject !== s);
    if (app.evalSubject === s) app.evalSubject = 'all';
    app.evalId = null;
    touch();
    toast(n ? `'${s}' 과목과 평가 ${n}건을 지웠어요` : `'${s}' 과목을 지웠어요`);
  });

  onClick(root, '[data-fillall]', async () => {
    const e = evalOf(app.evalId);
    if (!e) return;
    if (evalModeOf(e) === 'record') {
      if (!(await confirmDlg('이 평가의 <b>기록 칸을 모두 비울까요?</b><br><span class="small">학생별로 적어 둔 기록이 지워집니다.</span>', { ok: '모두 비우기', danger: true }))) return;
      e.students = {};
      touch();
      app.render();
      toast('기록 칸을 비웠습니다');
      return;
    }
    const levels = evalLevelsOf();
    const top = levels[0] || { mark: '◎', ko: '매우잘함' };
    if (!(await confirmDlg(`학생 <b>${students().length}명 모두</b>를 <b>${esc(top.mark)} ${esc(top.ko)}</b>으로 채울까요?<br><span class="small">이미 골라 둔 표시도 ${esc(top.mark)}로 바뀝니다. 점수 칸은 그대로 둡니다.</span>`, { ok: '전체 채우기', danger: false }))) return;
    students().forEach(s => setEvalLevel(e, s.id, levels[0].id));
    touch();
    app.render();
    toast(`${students().length}명을 ${top.mark} ${top.ko}으로 채웠습니다`, 'ok');
  });
  onClick(root, '[data-nice]', () => downloadNice());
  onClick(root, '[data-deleval]', async () => {
    const e = evalOf(app.evalId);
    if (!e) return;
    if (!(await confirmDlg(`'${esc(e.title)}' 평가와 학생별 기록을 지울까요?`, { ok: '삭제', danger: true }))) return;
    Y().evals = (Y().evals || []).filter(x => x.id !== e.id);
    app.evalId = null;
    touch();
    app.render();
    toast('평가를 지웠습니다');
  });
}

/* 나이스에 붙여넣을 엑셀(CSV) — 번호, 이름, 평가, 점수, 수준 (기록형은 기록 글) */
function downloadNice() {
  const e = evalOf(app.evalId);
  if (!e) return;
  const levels = evalLevelsOf();
  const record = evalModeOf(e) === 'record';
  const rows = [['번호', '이름', '학기', '평가종류', '과목', '평가명', record ? '기록' : '점수', '배점', '수준']];
  students().forEach(s => {
    const lv = levels.find(l => l.id === evalLevelOf(e, s.id));
    rows.push([s.num, s.name, (e.term || '2') + '학기', TYPE_KO[e.type] || e.type, e.subject, e.title,
      record ? evalRecordOf(e, s.id) : evalScoreOf(e, s.id), record ? '' : e.total, lv ? lv.ko : '']);
  });
  const csv = '\uFEFF' + rows.map(r => r.map(x => `"${String(x == null ? '' : x).replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `나이스_${e.subject}_${e.title.replace(/[\\/:*?"<>|]/g, '')}_${String(e.date).slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  toast('나이스에 붙여넣을 엑셀(CSV)을 받았습니다', 'ok');
}

/* ───────── 새 평가 · 과목 ───────── */
function openEvalForm() {
  const subs = subjects();
  if (!subs.length) {
    toast('먼저 과목을 추가해 주세요', 'err');
    openSubjectForm();
    return;
  }
  const levels = evalLevelsOf();
  openModal({
    title: '새 평가 등록', sub: `${app.evalTerm}학기 · ${app.evalSubject !== 'all' ? app.evalSubject : '과목 선택'}`, key: 'evalForm',
    body: `<div class="field"><label>평가 이름</label><input type="text" id="e-title" placeholder="예: 5단원 평면도형의 넓이"></div>
      <div class="field"><label>평가 방식</label>
        <div class="radios">
          <label class="radio on"><input type="radio" name="e-mode" value="level" checked><b>단계형</b><span>${levels.map(l => `${esc(l.mark)} ${esc(l.ko)}`).join(' · ')}</span></label>
          <label class="radio"><input type="radio" name="e-mode" value="record"><b>기록형</b><span>학생마다 한 줄·서술 메모</span></label>
        </div>
      </div>
      <div class="frow three">
        <div class="field"><label>과목</label><select id="e-subject">${subs.map(s => `<option ${s === app.evalSubject ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></div>
        <div class="field"><label>종류</label><select id="e-type"><option value="단원">단원평가</option><option value="수행">수행평가</option></select></div>
        <div class="field" id="e-total-field"><label>배점</label><input type="number" id="e-total" value="100" min="1"><div class="hint">기록형은 배점을 쓰지 않습니다</div></div>
      </div>
      <div class="frow three">
        <div class="field"><label>학기</label><select id="e-term"><option value="1" ${app.evalTerm === '1' ? 'selected' : ''}>1학기</option><option value="2" ${app.evalTerm === '2' ? 'selected' : ''}>2학기</option></select></div>
        <div class="field"><label>날짜</label><input type="date" id="e-date" value="${todayISO()}"></div>
        <div class="field"><label>단원 (선택)</label><input type="text" id="e-unit" placeholder="5단원"></div>
      </div>`,
    footer: `<button class="btn soft" data-a="cancel">취소</button><div class="push"><button class="btn primary" data-a="save">등록</button></div>`,
    onMount: ({ el, close }) => {
      el.querySelector('[data-a=cancel]').onclick = close;
      el.querySelectorAll('input[name=e-mode]').forEach(r => r.onchange = () => {
        el.querySelectorAll('.radio').forEach(x => x.classList.toggle('on', x.contains(r) && r.checked));
        const tf = el.querySelector('#e-total-field');
        if (tf) tf.style.opacity = r.value === 'record' ? '.4' : '1';
        const tot = el.querySelector('#e-total');
        if (tot) tot.disabled = r.value === 'record';
      });
      el.querySelector('[data-a=save]').onclick = () => {
        const title = el.querySelector('#e-title').value.trim();
        if (!title) { toast('평가 이름을 적어 주세요', 'err'); return; }
        const mode = (el.querySelector('input[name=e-mode]:checked') || {}).value === 'record' ? 'record' : 'level';
        const e = {
          id: uid('ev'), term: el.querySelector('#e-term').value, type: el.querySelector('#e-type').value,
          subject: el.querySelector('#e-subject').value, date: el.querySelector('#e-date').value, mode,
          title, unit: el.querySelector('#e-unit').value.trim(), total: Number(el.querySelector('#e-total').value) || 100,
          students: {}, createdAt: new Date().toISOString(),
        };
        Y().evals = Y().evals || [];
        Y().evals.push(e);
        app.evalTerm = e.term; app.evalFilter = 'all'; app.evalSubject = 'all'; app.evalId = e.id;
        touch(); close(); app.render();
        toast('평가를 등록했습니다', 'ok');
      };
    }
  });
}

function openSubjectForm() {
  openModal({
    title: '과목 추가', sub: '평가 과목 탭에 더합니다', size: 'slim', key: 'subjForm',
    body: `<div class="field"><label>과목 이름</label><input type="text" id="s-name" placeholder="예: 한자"></div>
      <div class="hint">평가계획 파일을 올리면 파일에 있는 과목명으로도 탭이 자동으로 생깁니다.</div>`,
    footer: `<button class="btn soft" data-a="cancel">취소</button><div class="push"><button class="btn primary" data-a="save">추가</button></div>`,
    onMount: ({ el, close }) => {
      el.querySelector('[data-a="cancel"]').onclick = close;
      el.querySelector('[data-a=save]').onclick = () => {
        const name = el.querySelector('#s-name').value.trim();
        if (!name) { toast('과목 이름을 적어 주세요', 'err'); return; }
        if (!subjects().includes(name)) subjects().push(name);
        touch(); close(); app.render();
        toast(`${name} 과목을 더했습니다`, 'ok');
      };
    }
  });
}

/* ══════════════════════════════════════════════════════════════
   📄 평가계획 파일 → 평가 목록 (v1.7.8 — 기기 안 실제 파싱)
   · CSV · TXT · XLSX · HWPX 를 브라우저 안에서만 읽는다 (서버·CDN·AI 전송 0)
   · 구버전 .hwp / .xls 는 가짜 줄을 넣지 않고 솔직하게 안내
   · 읽은 줄이 0건이면 "인식한 평가 항목이 없습니다. 파일 형식을 확인해 주세요."
   ══════════════════════════════════════════════════════════════ */
const HWP_OLD_MSG = '구버전 .hwp 파일은 앱에서 바로 읽지 못합니다. 한글에서 .hwpx 또는 .csv로 저장해 올려 주세요.';
const XLS_OLD_MSG = '구버전 .xls 파일은 앱에서 바로 읽지 못합니다. 엑셀에서 .xlsx 또는 .csv로 저장해 올려 주세요.';
const NO_ITEMS_MSG = '인식한 평가 항목이 없습니다. 파일 형식을 확인해 주세요.';
const UNSUPPORTED_MSG = '지원하지 않는 파일 형식입니다. .csv · .txt · .xlsx · .hwpx 파일을 올려 주세요.';

function normImportDate(s) {
  const t = String(s || '').trim();
  if (!t) return '';
  let m = t.match(/(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})/);
  if (m) return `${m[1]}-${String(m[2]).padStart(2, '0')}-${String(m[3]).padStart(2, '0')}`;
  m = t.match(/(\d{1,2})\s*[-./월]\s*(\d{1,2})/);
  if (m) return `${todayISO().slice(0, 4)}-${String(m[1]).padStart(2, '0')}-${String(m[2]).padStart(2, '0')}`;
  return '';
}
function normTerm(s) {
  const t = String(s || '').trim();
  const m = t.match(/([12])\s*학기/);
  if (m) return m[1];
  if (/^[12]$/.test(t)) return t;
  return '';
}

/** 표 머리글 칸 → 역할 (과목 · 학기 · 평가일 · 종류 · 배점 · 단원/영역 · 평가명/요소/내용/성취기준) */
function classifyPlanHeader(cell) {
  const t = String(cell || '').replace(/\s+/g, '');
  if (!t) return '';
  if (/학기/.test(t)) return 'term';
  if (/과목|교과/.test(t)) return 'subject';
  if (/(평가일|평가시기|실시일|평가주간|일자|날짜|시기|일정)/.test(t)) return 'date';
  if (/(종류|구분|유형|평가방법|방법)/.test(t)) return 'type';
  if (/(배점|만점|반영비율|비율|점수)/.test(t)) return 'total';
  if (/(단원|영역|범위)/.test(t)) return 'unit';
  if (/(평가명|평가제목|제목|평가요소|평가내용|평가기준|성취기준|평가항목|평가도구|주제|과제)/.test(t)) return 'title';
  return '';
}

function splitCsvLine(line, delim) {
  if (delim === '\t') return line.split('\t').map(c => c.trim());
  if (!delim) return [line.trim()];
  const out = []; let cur = ''; let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQ) {
      if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else inQ = false; }
      else cur += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === delim) { out.push(cur.trim()); cur = ''; }
    else cur += ch;
  }
  out.push(cur.trim());
  return out;
}
function textToMatrix(text) {
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n').filter(l => l.trim() !== '');
  if (!lines.length) return [];
  const tab = (lines[0].match(/\t/g) || []).length;
  const comma = (lines[0].match(/,/g) || []).length;
  const delim = tab > 0 ? '\t' : (comma > 0 ? ',' : '');
  return lines.map(l => splitCsvLine(l, delim));
}

/** 2차원 표(행·열) → 평가계획 줄. 엑셀·한글 표와 CSV 모두 이 함수로 들어온다 (fallbackTerm: 표에 학기 열이 없을 때 기본 학기) */
function parsePlanMatrix(matrix, fallbackTerm = '') {
  const rows = (matrix || []).map(r => (r || []).map(c => String(c == null ? '' : c).replace(/\s+/g, ' ').trim()));
  const nonEmpty = rows.filter(r => r.some(c => c));
  if (!nonEmpty.length) return { mode: 'none', rows: [] };

  /* 1) 머리글 줄 찾기 — 앞 15줄 안에서 열 이름이 2개 이상 맞는 줄 */
  let headIdx = -1; let headScore = 0; let headMap = null;
  for (let i = 0; i < Math.min(nonEmpty.length, 15); i++) {
    const r = nonEmpty[i];
    if (r.filter(c => c).length < 2) continue;
    const hasName = r.some(c => /^(이름|성명)$|성명|이름/.test(c));
    const hasScore = r.some(c => /점수|성적|득점/.test(c));
    if (hasName && hasScore) return { mode: 'score', rows: [] };
    const map = {};
    let hits = 0;
    r.forEach((c, ci) => {
      const key = classifyPlanHeader(c);
      if (key && map[key] === undefined) { map[key] = ci; hits++; }
    });
    if (hits >= 2 && hits > headScore) { headScore = hits; headIdx = i; headMap = map; }
  }

  let dataStart; let map;
  if (headIdx >= 0) {
    dataStart = headIdx + 1; map = headMap;
  } else {
    /* 머리글이 없으면 옛 방식(위치 순서): 평가일 · 과목 · 평가명 · 종류 · 배점 */
    dataStart = 0;
    map = { date: 0, subject: 1, title: 2, type: 3, total: 4 };
    const r0 = nonEmpty[0] || [];
    if (r0.some(c => /점수|성적|득점/.test(c)) && r0.some(c => /이름|성명/.test(c))) return { mode: 'score', rows: [] };
  }

  /* 표 제목 줄(머리글 위)에 학기 힌트가 있으면 기본 학기로 */
  let titleTerm = '';
  for (let i = 0; i < Math.max(1, headIdx); i++) {
    const m = nonEmpty[i].join(' ').match(/([12])\s*학기/);
    if (m) titleTerm = m[1];
  }
  const baseTerm = titleTerm || fallbackTerm || '';

  const out = [];
  const last = { subject: '', term: '', unit: '' };
  for (let i = dataStart; i < nonEmpty.length; i++) {
    const r = nonEmpty[i];
    const at = k => (map[k] !== undefined ? String(r[map[k]] || '').trim() : '');
    const subjectCell = at('subject');
    const termCell = normTerm(at('term'));
    const rawUnit = at('unit');
    if (subjectCell) last.subject = subjectCell;
    if (termCell) last.term = termCell;
    if (rawUnit) last.unit = rawUnit;
    const unitVal = rawUnit || (headIdx >= 0 ? last.unit : '');   // 병합된 단원·영역 칸은 위 줄 값으로

    let title = at('title');
    let unit = unitVal;
    if (!title && unitVal) { title = unitVal; unit = ''; }        // 평가명 없이 단원/영역만 있는 표
    const subject = subjectCell || last.subject;
    if (!title && !subject) continue;
    if (!title) continue;
    if (/^(합계|계|소계|총계|총점|평균)$/.test(title.replace(/\s+/g, ''))) continue;

    const ty = at('type');
    const perf = /수행/.test(ty) || /수행|과제|발표|프로젝트|포트폴리오|실기|실험|보고서|관찰|구술|토의|토론/.test(ty + ' ' + title);
    const total = (at('total').match(/\d+(\.\d+)?/) || [''])[0].replace(/\.0+$/, '');
    out.push({
      date: normImportDate(at('date')),
      term: termCell || last.term || baseTerm || '',
      subject,
      title,
      type: perf ? '수행' : '단원',
      total,
      unit,
    });
  }
  if (!out.length) return { mode: 'none', rows: [] };
  return { mode: 'plan', rows: out };
}

/** 표 글(CSV·TXT) → 평가계획 줄 */
function parsePlanTable(text, fallbackTerm = '') {
  return parsePlanMatrix(textToMatrix(text), fallbackTerm);
}

/** CSV·TXT 바이트 → 글 (UTF-8 우선, 아니면 CP949/EUC-KR) */
function decodeTextBuffer(buf) {
  const u8 = new Uint8Array(buf);
  if (u8.length >= 3 && u8[0] === 0xEF && u8[1] === 0xBB && u8[2] === 0xBF) {
    return new TextDecoder('utf-8').decode(u8.subarray(3));
  }
  try { return new TextDecoder('utf-8', { fatal: true }).decode(u8); } catch (e) { /* UTF-8 아님 */ }
  try { return new TextDecoder('euc-kr').decode(u8); } catch (e) { /* 아래 */ }
  return new TextDecoder('utf-8').decode(u8);
}

function openEvalImport() {
  const term0 = app.evalTerm || '2';
  let mode = 'none';
  let rows = [];
  let checked = [];
  let errMsg = '';

  const isDup = r => evals().some(e => String(e.date).slice(0, 10) === r.date && e.subject === r.subject && e.title === r.title);

  openModal({
    title: '📄 평가계획 파일로 평가 목록 만들기',
    sub: '평가일 · 학기 · 과목 · 평가명 · 종류 · 배점이 적힌 표를 올리면 평가 목록에 한꺼번에 세팅됩니다',
    key: 'evalImport', size: 'wide',
    body: `<div class="flowbox">
        <div class="fb-step"><i>1</i><b>평가계획 파일</b><small>CSV · XLSX · HWPX</small></div>
        <div class="fb-arrow">→</div>
        <div class="fb-step"><i>2</i><b>평가 줄 확인</b><small>평가일 · 과목 · 평가명 · 종류 · 배점</small></div>
        <div class="fb-arrow">→</div>
        <div class="fb-step"><i>3</i><b>평가 목록에 추가</b><small>점수는 평가 탭에서 기록</small></div>
      </div>
      <div class="updrop" id="imDrop">
        <div class="upic">📄</div>
        <div><b id="imDropTitle">평가계획 파일을 끌어다 놓거나 눌러서 고르세요</b></div>
        <div class="small">.csv · .txt · .xlsx · .hwpx — 파일은 <b>기기 안에서만</b> 읽습니다 (서버·AI 전송 0)</div>
        <input type="file" id="imFile" accept=".csv,.txt,.xlsx,.hwpx,.hwp" hidden>
      </div>

      <div class="imp-prev" id="imPrev"></div>
      <div class="imphint">
        <b>표 머리글</b> · <code>평가일, 학기, 과목, 평가명, 종류, 배점</code>
        <span class="small">— 머리글이 있으면 열 순서가 달라도 되고, 단원 · 영역 · 평가요소 · 성취기준 열도 찾아 읽습니다. 과목명은 과목탭으로 자동 생성됩니다.</span>
      </div>`,
    footer: `<button class="btn soft" data-a="cancel">닫기</button><div class="push"><button class="btn primary" data-a="apply" disabled>평가 목록에 추가 (0건)</button></div>`,
    onMount: ({ el, close }) => {
      const prev = el.querySelector('#imPrev');
      const applyBtn = el.querySelector('[data-a=apply]');
      const dropTitle = el.querySelector('#imDropTitle');

      const tableHTML = (list) => `
        <div class="imtable">
          <div class="imt-scroll">
            <div class="imt-hd"><span></span><span>평가일</span><span>학기</span><span>과목</span><span>평가명</span><span>종류</span><span>배점</span></div>
            ${list.map((r, i) => {
        const isOn = checked[i];
        const dup = r._dup;
        return `<label class="imt-row ${isOn ? '' : 'off'}">
                <input class="ck" type="checkbox" data-i="${i}" ${isOn ? 'checked' : ''} ${dup ? 'title="이미 같은 평가가 목록에 있습니다"' : ''}>
                <span class="d">${esc(r.date ? shortMD(r.date) : '날짜 없음')}</span>
                <span class="tm">${esc(r.term ? r.term + '학기' : '')}</span>
                <span class="sj">${esc(r.subject || '—')}</span>
                <span class="t" title="${esc(r.title)}">${esc(r.title || '평가명 없음')}</span>
                <span class="ty ${/수행/.test(r.type) ? 'perf' : 'unit'}">${esc(/수행/.test(r.type) ? '수행' : '단원')}</span>
                <span class="tot">${esc(r.total || '—')}${r.total ? '점' : ''}</span>
              </label>`;
      }).join('')}
          </div>
          <div class="imt-foot">
            <span>${checked.filter(Boolean).length}건 등록</span>
            <span class="push">${list.some(r => r._dup) ? '이미 있는 평가는 체크를 풀어 두었습니다' : '체크를 풀면 그 줄은 빼고 등록합니다'}</span>
          </div>
        </div>`;

      const syncApply = () => {
        const n = checked.filter(Boolean).length;
        applyBtn.textContent = `평가 목록에 추가 (${n}건)`;
        applyBtn.disabled = !n;
      };

      const draw = () => {
        if (mode === 'none') {
          /* v1.7.8 — 가짜 예시 표 완전 삭제: 글 안내만 */
          prev.innerHTML = `<div class="imguide">
              <div class="img-ic">📄</div>
              <b>평가계획 파일을 올려 주세요</b>
              <div class="small">CSV · TXT · XLSX · HWPX 표를 <b>기기 안에서만</b> 읽어 평가 목록으로 바꿉니다(서버 전송 없음).<br>
              표 머리글 예: <code>평가일 · 학기 · 과목 · 평가명 · 종류 · 배점</code> — 머리글 이름이 같으면 열 순서는 달라도 되고, 과목 · 단원 · 영역 · 평가요소 · 성취기준 열도 알아서 찾습니다.<br>
              예시 줄은 넣지 않습니다 — 실제로 올린 파일의 내용만 보여 줍니다.</div>
            </div>`;
          syncApply();
          return;
        }
        if (mode === 'error') {
          prev.innerHTML = `<div class="imwarn"><span class="imwarn-ic">⚠</span><div>${esc(errMsg)}</div></div>`;
          syncApply();
          return;
        }
        if (mode === 'score') {
          prev.innerHTML = `<div class="imwarn"><span class="imwarn-ic">⚠</span><div>이 파일은 <b>학생 점수 파일</b>로 보입니다. 점수는 평가 목록에서 평가를 고른 뒤 적고,
              여기에는 <b>평가계획 파일</b>(평가일 · 학기 · 과목 · 평가명 · 종류 · 배점)을 올려 주세요.</div></div>`;
          syncApply();
          return;
        }
        const on = checked.filter(Boolean).length;
        prev.innerHTML = `<div class="imt-top"><span class="imtag plan">읽은 평가계획</span><b>${rows.length}건</b>
            <span class="small">${rows.some(r => r._dup) ? '이미 있는 평가는 체크를 풀었습니다' : '평가 목록에 그대로 등록됩니다'}</span></div>
          ${tableHTML(rows)}
          <div class="imnote">${on}건을 넣으면 이 탭의 평가 목록에 빈 점수칸으로 생기고, 파일에 있는 과목명은 과목탭으로 자동 생성됩니다 · 점수·◎○△×는 평가를 골라 기록하세요.</div>`;
        syncApply();
      };

      prev.addEventListener('change', e => {
        const ck = e.target.closest('input.ck');
        if (!ck) return;
        checked[Number(ck.dataset.i)] = ck.checked;
        draw();
      });

      const fail = msg => {
        mode = 'error'; errMsg = msg; rows = []; checked = [];
        dropTitle.textContent = '파일을 읽지 못했습니다 — 안내를 확인해 주세요';
        draw();
      };

      const done = (m, list, note) => {
        mode = m;
        rows = list.map(r => ({ ...r, _dup: isDup(r) }));
        checked = rows.map(r => !r._dup);
        errMsg = '';
        el.querySelector('#imDrop .upic').textContent = '✅';
        dropTitle.textContent = m === 'score'
          ? `${lastName} — 학생 점수 파일로 보입니다`
          : `${lastName} — 평가계획 ${list.length}건을 읽었습니다${note ? ' · ' + note : ''}`;
        draw();
      };
      let lastName = '';

      const read = async f => {
        const name = String(f.name || '');
        lastName = name;
        const ext = (name.match(/\.([^.]+)$/) || ['', ''])[1].toLowerCase();
        try {
          if (ext === 'hwp') { fail(HWP_OLD_MSG); return; }
          if (ext === 'xls') { fail(XLS_OLD_MSG); return; }
          if (ext === 'csv' || ext === 'txt') {
            const buf = await f.arrayBuffer();
            const r = parsePlanTable(decodeTextBuffer(buf), term0);
            if (r.mode === 'score') { done('score', r.rows, ''); return; }
            if (!r.rows.length) { fail(NO_ITEMS_MSG); return; }
            done('plan', r.rows, '');
            return;
          }
          if (ext === 'xlsx') {
            const buf = await f.arrayBuffer();
            const res = await readXlsx(buf);
            let best = null; let sheetName = '';
            for (const sh of (res.sheets || [])) {
              const r = parsePlanMatrix(sh.rows, term0);
              if (r.mode === 'score') { best = r; sheetName = sh.name; break; }
              if (r.rows.length > ((best && best.rows.length) || 0)) { best = r; sheetName = sh.name; }
            }
            if (!best || best.mode === 'none' || !best.rows.length) { fail(NO_ITEMS_MSG); return; }
            done(best.mode, best.rows, sheetName ? `${sheetName} 시트` : '');
            return;
          }
          if (ext === 'hwpx') {
            const buf = await f.arrayBuffer();
            const res = await readHwpx(buf);
            const paraTerm = ((res.paragraphs || []).join(' ').match(/([12])\s*학기/) || [])[1] || term0;
            let best = null; let where = '';
            for (const tbl of (res.tables || [])) {
              const r = parsePlanMatrix(tbl, paraTerm);
              if (r.rows.length > ((best && best.rows.length) || 0)) { best = r; where = '한글 표에서 읽음'; }
            }
            if (!best || !best.rows.length) {
              /* 표가 없으면 문단 줄을 탭/두 칸 이상 공백으로 나눠 표처럼 */
              const paraRows = (res.paragraphs || []).map(l => l.split(/\t|\s{2,}/).map(c => c.trim())).filter(r => r.some(Boolean));
              const r = parsePlanMatrix(paraRows, paraTerm);
              if (r.rows.length) { best = r; where = '한글 문단에서 읽음'; }
            }
            if (!best || !best.rows.length) { fail(NO_ITEMS_MSG); return; }
            done('plan', best.rows, where);
            return;
          }
          fail(UNSUPPORTED_MSG);
        } catch (err) {
          console.warn('평가계획 파일 읽기 실패', err);
          fail('파일을 읽지 못했습니다. 파일이 손상되었거나 열 수 없는 형식인지 확인해 주세요.');
        }
      };

      const drop = el.querySelector('#imDrop');
      const file = el.querySelector('#imFile');
      drop.onclick = () => file.click();
      drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
      drop.addEventListener('dragleave', () => drop.classList.remove('over'));
      drop.addEventListener('drop', e => {
        e.preventDefault(); drop.classList.remove('over');
        const f = e.dataTransfer.files && e.dataTransfer.files[0];
        if (f) read(f);
      });
      file.onchange = () => { if (file.files && file.files[0]) read(file.files[0]); };

      el.querySelector('[data-a=cancel]').onclick = close;
      applyBtn.onclick = () => {
        if (mode !== 'plan' || !rows.length) { toast('먼저 평가계획 파일을 올려 주세요', 'err'); return; }
        const picked = rows.filter((r, i) => checked[i] && r.title);
        if (!picked.length) { toast('등록할 평가를 하나 이상 체크해 주세요', 'err'); return; }
        const subjList = subjects();
        let madeSubj = 0;
        Y().evals = Y().evals || [];
        picked.forEach(r => {
          const subject = String(r.subject || '').trim() || '기타';
          if (!subjList.includes(subject)) { subjList.push(subject); madeSubj++; }   // v1.7.8 — 파일의 과목명으로 과목탭 자동 생성 (중복 없이)
          Y().evals.push({
            id: uid('ev'), term: r.term || term0, type: /수행/.test(r.type) ? '수행' : '단원',
            subject, date: r.date || todayISO(),
            title: r.title, unit: r.unit || '', total: Number(r.total) || 100, students: {},
            createdAt: new Date().toISOString(),
          });
        });
        app.evalTerm = picked[0].term || term0;
        app.evalFilter = 'all'; app.evalSubject = 'all'; app.evalId = null;
        touch(); close(); app.render();
        toast(`평가계획 ${picked.length}건을 평가 목록에 넣었습니다${madeSubj ? ` · 과목 ${madeSubj}개 자동 생성` : ''}`, 'ok');
      };
      draw();
    }
  });
}
