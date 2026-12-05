/* ══════════════════════════════════════════════════════════════
   views/evaluation.js — 평가 (v1.4 신설)
   · 위: 1학기 / 2학기 · 전체 / 단원평가 / 수행평가 · + 과목 추가 · + 새 평가 등록
   · 과목 칩(전체 · 국어 · 수학 …)으로 거르기
   · 왼쪽 평가 목록 / 오른쪽 고른 평가 상세(달성률 · ◎○△× 통계 · 전체 채우기 · 나이스 엑셀)
   · 20명 2열 ◎ ○ △ × + 점수 칸 — 우리 학급일지 색으로
   ══════════════════════════════════════════════════════════════ */
import {
  Y, S, students, touch, EVAL_SUBJECTS, EVAL_LEVELS,
  evals, evalOf, evalLevelOf, evalScoreOf, setEvalLevel, setEvalScore, evalStats,
  evalLevelsOf, evalModeOf, evalRecordOf, setEvalRecord,
} from '../store.js';
import { app } from '../runtime.js';
import { esc, uid, todayISO, shortMD, korDate, addDaysISO } from '../util.js';
import { openModal, toast, onClick, confirmDlg } from '../ui.js';

function subjects() {
  const y = Y();
  if (!Array.isArray(y.evalSubjects) || !y.evalSubjects.length) y.evalSubjects = EVAL_SUBJECTS.slice();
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
        <button class="schip ${app.evalSubject === 'all' ? 'on' : ''}" data-subj="all">전체 <b>${all.length}</b></button>
        ${subjects().map(s => {
    const n = all.filter(e => e.subject === s).length;
    return `<button class="schip ${app.evalSubject === s ? 'on' : ''}" data-subj="${esc(s)}">${esc(s)} <b>${n}</b></button>`;
  }).join('')}
      </div>

      <div class="grid-eval">
        <section class="card evlistcard">
          <div class="card-hd"><h2>평가 목록</h2><span class="sub">${list.length}건</span></div>
          <div class="card-bd">
            <div class="evlist" id="evalList">
              ${list.length ? list.map(e => evItemHTML(e, e.id === app.evalId)).join('') : '<div class="empty">이 조건의 평가가 없습니다 · [+ 새 평가 등록]</div>'}
            </div>
          </div>
        </section>
        <section class="card evdetail" id="evDetail">
          ${sel ? evDetailHTML(sel) : '<div class="card-bd"><div class="empty">왼쪽에서 평가를 고르거나 새로 등록하세요</div></div>'}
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
    title: '과목 추가', sub: '평가 과목 칩에 더합니다', size: 'slim', key: 'subjForm',
    body: `<div class="field"><label>과목 이름</label><input type="text" id="s-name" placeholder="예: 한자"></div>`,
    footer: `<button class="btn soft" data-a="cancel">취소</button><div class="push"><button class="btn primary" data-a="save">추가</button></div>`,
    onMount: ({ el, close }) => {
      el.querySelector('[data-a=cancel]').onclick = close;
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
   📄 평가계획 파일 → 평가 목록 (v1.4-3)
   · 목적: 평가일 · 학기 · 과목 · 평가명 · 종류 · 배점이 적힌 평가계획 표를 올려
     평가 목록에 여러 평가를 한 번에 세팅한다. 점수·등급은 그 뒤 이 탭에서 기록한다.
   · CSV·텍스트는 실제로 읽고, 엑셀(xlsx)·한글(hwpx·hwp)은 예시 표로 흐름을 보여 준다.
   ══════════════════════════════════════════════════════════════ */
const PLAN_EXAMPLE = () => ([
  { date: addDaysISO(todayISO(), 4), term: '2', subject: '국어', title: '6단원 글쓴이의 주장과 근거', type: '단원', total: '100' },
  { date: addDaysISO(todayISO(), 6), term: '2', subject: '수학', title: '6단원 분수의 곱셈', type: '단원', total: '100' },
  { date: addDaysISO(todayISO(), 7), term: '2', subject: '과학', title: '온도와 열 · 실험 보고서', type: '수행', total: '30' },
  { date: addDaysISO(todayISO(), 9), term: '2', subject: '사회', title: '2단원 인권 존중과 정의로운 사회', type: '단원', total: '100' },
  { date: addDaysISO(todayISO(), 11), term: '2', subject: '영어', title: '11단원 말하기 · 내가 좋아하는 것', type: '수행', total: '20' },
  { date: addDaysISO(todayISO(), 12), term: '2', subject: '체육', title: '줄넘기 30초 기록 측정', type: '수행', total: '20' },
]);

function normImportDate(s) {
  const t = String(s || '').trim();
  let m = t.match(/^(\d{4})[-./\s년]*(\d{1,2})[-./\s월]*(\d{1,2})/);
  if (m) return `${m[1]}-${String(m[2]).padStart(2, '0')}-${String(m[3]).padStart(2, '0')}`;
  m = t.match(/^(\d{1,2})[-./월\s]*(\d{1,2})$/);
  if (m) return `${todayISO().slice(0, 4)}-${String(m[1]).padStart(2, '0')}-${String(m[2]).padStart(2, '0')}`;
  return '';
}
function normTerm(s) {
  const t = String(s || '');
  if (/1\s*학기/.test(t)) return '1';
  if (/2\s*학기/.test(t)) return '2';
  return '';
}

/** 표 글 → { mode:'plan'|'score'|'none', rows } — 평가계획 표(평가일·과목·평가명)를 읽는다 */
function parsePlanTable(text) {
  const lines = String(text || '').replace(/\r/g, '').split('\n').map(l => l.trim()).filter(Boolean);
  if (!lines.length) return { mode: 'none', rows: [] };
  const tab = (lines[0].match(/\t/g) || []).length;
  const comma = (lines[0].match(/,/g) || []).length;
  const delim = tab > comma ? '\t' : ',';
  const cells = l => l.split(delim).map(x => x.trim().replace(/^"|"$/g, ''));
  const head = cells(lines[0]);
  const iName = head.findIndex(h => /이름|성명/.test(h));
  const iScore = head.findIndex(h => /점수|성적|득점/.test(h));
  const iDate = head.findIndex(h => /평가일|날짜|일자/.test(h));
  const iTerm = head.findIndex(h => /학기/.test(h));
  const iSubj = head.findIndex(h => /과목|교과/.test(h));
  const iType = head.findIndex(h => /종류|구분/.test(h));
  const iTotal = head.findIndex(h => /배점|만점/.test(h));
  const iTitle = head.findIndex(h => /평가명|제목|내용|단원|주제|평가/.test(h) && !/과목|배점|평가일|날짜|일자|학기|종류|구분|점수|이름|성명/.test(h));
  const hasHead = iDate >= 0 || iSubj >= 0 || iTitle >= 0 || iTerm >= 0 || iType >= 0 || iTotal >= 0;
  if ((iName >= 0 && iScore >= 0) || (iScore >= 0 && !hasHead)) return { mode: 'score', rows: [] };
  const body = hasHead ? lines.slice(1) : lines.slice();
  const rows = [];
  body.forEach(line => {
    const c = cells(line);
    if (!c.join('').trim()) return;
    const at = i => (hasHead && i >= 0 ? String(c[i] || '') : '');
    const row = {
      date: normImportDate(at(iDate) || (hasHead ? '' : c[0])),
      term: normTerm(at(iTerm)),
      subject: (at(iSubj) || (hasHead ? '' : String(c[1] || ''))).trim(),
      title: (at(iTitle) || (hasHead ? '' : String(c[2] || ''))).trim(),
      type: (at(iType) || (hasHead ? '' : String(c[3] || ''))).trim(),
      total: (at(iTotal) || (hasHead ? '' : String(c[4] || ''))).replace(/[^\d]/g, ''),
    };
    if (!row.title && !row.subject) return;
    rows.push(row);
  });
  if (!rows.length) return { mode: 'none', rows: [] };
  return { mode: 'plan', rows };
}

function openEvalImport() {
  const subs = subjects();
  const term0 = app.evalTerm || '2';
  let mode = 'none';
  let rows = [];
  let checked = [];

  const isDup = r => evals().some(e => String(e.date).slice(0, 10) === r.date && e.subject === r.subject && e.title === r.title);

  openModal({
    title: '📄 평가계획 파일로 평가 목록 만들기',
    sub: '평가일 · 학기 · 과목 · 평가명 · 종류 · 배점이 적힌 표를 올리면 평가 목록에 한꺼번에 세팅됩니다',
    key: 'evalImport', size: 'wide',
    body: `<div class="flowbox">
        <div class="fb-step"><i>1</i><b>평가계획 파일</b><small>CSV · 엑셀 · 한글</small></div>
        <div class="fb-arrow">→</div>
        <div class="fb-step"><i>2</i><b>평가 줄 확인</b><small>평가일 · 과목 · 평가명 · 종류 · 배점</small></div>
        <div class="fb-arrow">→</div>
        <div class="fb-step"><i>3</i><b>평가 목록에 추가</b><small>점수는 평가 탭에서 기록</small></div>
      </div>
      <div class="updrop" id="imDrop">
        <div class="upic">📄</div>
        <div><b>평가계획 파일을 끌어다 놓거나 눌러서 고르세요</b></div>
        <div class="small">.csv · .xlsx · .hwpx · .hwp — 파일은 기기 안에서만 읽습니다</div>
        <input type="file" id="imFile" accept=".csv,.txt,.xlsx,.xls,.hwpx,.hwp" hidden>
      </div>

      <div class="imp-prev" id="imPrev"></div>
      <div class="imphint">
        <b>표 머리글</b> · <code>평가일, 학기, 과목, 평가명, 종류, 배점</code>
        <span class="small">— 머리글 이름이 같으면 열 순서는 달라도 됩니다. 학생 점수는 이 파일이 아니라 이 탭에서 평가를 골라 기록합니다.</span>
      </div>`,
    footer: `<button class="btn soft" data-a="cancel">닫기</button><div class="push"><button class="btn primary" data-a="apply" disabled>평가 목록에 추가 (0건)</button></div>`,
    onMount: ({ el, close }) => {
      const prev = el.querySelector('#imPrev');
      const applyBtn = el.querySelector('[data-a=apply]');

      const tableHTML = (list, example) => `
        <div class="imtable">
          <div class="imt-scroll">
            <div class="imt-hd"><span></span><span>평가일</span><span>학기</span><span>과목</span><span>평가명</span><span>종류</span><span>배점</span></div>
            ${list.map((r, i) => {
        const isOn = example || checked[i];
        const dup = !example && r._dup;
        return `<label class="imt-row ${isOn ? '' : 'off'}">
                ${example ? '<span></span>' : `<input class="ck" type="checkbox" data-i="${i}" ${isOn ? 'checked' : ''} ${dup ? 'title="이미 같은 평가가 목록에 있습니다"' : ''}>`}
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
            <span>${example ? '예시' : `${checked.filter(Boolean).length}건 등록`} · ${example ? '이런 표를 올리면 됩니다' : '체크를 풀면 그 줄은 빼고 등록합니다'}</span>
            <span class="push">${example ? '파일을 올리면 이 자리에 읽은 줄이 그대로 나옵니다' : (list.some(r => r._dup) ? '이미 있는 평가는 체크를 풀어 두었습니다' : '')}</span>
          </div>
        </div>`;

      const syncApply = () => {
        const n = checked.filter(Boolean).length;
        applyBtn.textContent = `평가 목록에 추가 (${n}건)`;
        applyBtn.disabled = !n;
      };

      const draw = () => {
        if (mode === 'none') {
          prev.innerHTML = `<div class="imt-top"><span class="imtag plan">예시</span><b>이런 표를 올리면 됩니다</b>
              <span class="small">평가일 · 학기 · 과목 · 평가명 · 종류 · 배점 — 점수는 없는 표</span></div>
            ${tableHTML(PLAN_EXAMPLE(), true)}
            <div class="imnote">파일을 고르면 위 예시 대신 <b>읽은 평가 줄</b>이 나오고, [평가 목록에 추가]로 그대로 등록됩니다.</div>`;
          syncApply();
          return;
        }
        if (mode === 'score') {
          prev.innerHTML = `<div class="imwarn">⚠ 이 파일은 <b>학생 점수 파일</b>로 보입니다. 점수는 평가 목록에서 평가를 고른 뒤 적고,
              여기에는 <b>평가계획 파일</b>(평가일 · 학기 · 과목 · 평가명 · 종류 · 배점)을 올려 주세요.</div>`;
          syncApply();
          return;
        }
        const on = checked.filter(Boolean).length;
        prev.innerHTML = `<div class="imt-top"><span class="imtag plan">읽은 평가계획</span><b>${rows.length}건</b>
            <span class="small">${rows.some(r => r._dup) ? '이미 있는 평가는 체크를 풀었습니다' : '평가 목록에 그대로 등록됩니다'}</span></div>
          ${tableHTML(rows, false)}
          <div class="imnote">${on}건을 넣으면 이 탭의 평가 목록에 빈 점수칸으로 생깁니다 · 점수·◎○△×는 평가를 골라 기록하세요.</div>`;
        syncApply();
      };

      prev.addEventListener('change', e => {
        const ck = e.target.closest('input.ck');
        if (!ck) return;
        checked[Number(ck.dataset.i)] = ck.checked;
        draw();
      });

      const read = f => {
        const name = String(f.name || '');
        const done = (m, list, note) => {
          mode = m;
          rows = list.map(r => ({ ...r, _dup: isDup(r) }));
          checked = rows.map(r => !r._dup);
          el.querySelector('#imDrop .upic').textContent = '✅';
          el.querySelector('#imDrop b').textContent = m === 'score'
            ? `${name} — 학생 점수 파일로 보입니다`
            : `${name} — 평가계획 ${list.length}건을 읽었습니다${note ? ' · ' + note : ''}`;
          draw();
        };
        if (/\.(csv|txt)$/i.test(name)) {
          const reader = new FileReader();
          reader.onload = () => {
            const r = parsePlanTable(reader.result);
            if (!r.rows.length && r.mode !== 'score') { toast('읽을 평가 줄이 없습니다 — 머리글과 줄을 확인해 주세요', 'err'); return; }
            done(r.mode, r.rows);
          };
          reader.readAsText(f, 'utf-8');
        } else {
          // xlsx·hwpx·hwp — 지금은 파일을 고르는 자리까지 (줄은 평가계획 예시)
          setTimeout(() => done('plan', PLAN_EXAMPLE(), '엑셀·한글은 예시 줄'), 250);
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
        Y().evals = Y().evals || [];
        picked.forEach(r => {
          Y().evals.push({
            id: uid('ev'), term: r.term || term0, type: /수행/.test(r.type) ? '수행' : '단원',
            subject: r.subject || subs[0] || '국어', date: r.date || todayISO(),
            title: r.title, unit: '', total: Number(r.total) || 100, students: {},
            createdAt: new Date().toISOString(),
          });
        });
        app.evalTerm = picked[0].term || term0;
        app.evalFilter = 'all'; app.evalSubject = 'all'; app.evalId = null;
        touch(); close(); app.render();
        toast(`평가계획 ${picked.length}건을 평가 목록에 넣었습니다 — 점수는 평가를 골라 기록하세요`, 'ok');
      };
      draw();
    }
  });
}
