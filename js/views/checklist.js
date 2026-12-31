/* ══════════════════════════════════════════════════════════════
   views/checklist.js — ⑥ 체크리스트
   · 카드 위에 안쪽 탭(서류제출 · 일기 · 평가 + 탭 추가/이름/삭제)
   · 칸: 미완료 → 완료 → 해당없음 → 미완료 (해당없음은 통계 분모에서 뺀다)
   · 항목마다 '3단계 체크' 또는 '기록 모드'(텍스트·점수)
   ══════════════════════════════════════════════════════════════ */
import { Y, students, touch, checkTabs, itemsOfTab, addCheckTab, renameCheckTab, deleteCheckTab } from '../store.js';
import { app } from '../runtime.js';
import { esc, uid, todayISO, shortMD, korDate } from '../util.js';
import { openModal, toast, onClick, confirmDlg, promptDlg } from '../ui.js';
import { openSendNoticePopup } from '../notice-ui.js';

const CYCLE = { none: 'done', done: 'na', na: 'none' };   // 미완료 → 완료 → 해당없음 → 미완료
const LABEL = { none: '미완료', done: '✓ 완료', na: '해당없음' };

function tabs() { return checkTabs(); }
function activeTabId() {
  const list = tabs();
  if (!app.checkTabId || !list.some(t => t.id === app.checkTabId)) app.checkTabId = list[0] ? list[0].id : null;
  return app.checkTabId;
}
function items() { return itemsOfTab(activeTabId()); }

function cellOf(c, sid) {
  const v = (c.cells || {})[sid];
  if (v == null) return '';
  if (v === 'missing') return '';           // v1.2의 '미제출'은 '미완료'로 읽는다
  return v;
}

function counts(c) {
  const list = students();
  let done = 0, none = 0, na = 0, filled = 0;
  list.forEach(s => {
    const v = cellOf(c, s.id);
    if (c.mode === 'text' || c.mode === 'score') {
      if (String(v).trim() !== '') filled++;
      return;
    }
    if (v === 'done') done++;
    else if (v === 'na') na++;
    else none++;
  });
  const total = list.length;
  if (c.mode === 'text' || c.mode === 'score') {
    const pct = total ? Math.round(filled / total * 100) : 0;
    return { done: filled, none: total - filled, na: 0, filled, total, effective: total, pct, record: true };
  }
  const effective = Math.max(1, total - na);
  return { done, none, na, filled, total, effective, pct: Math.round(done / effective * 100), record: false };
}

export function renderChecklist(root) {
  const tabId = activeTabId();
  const list = items();
  /* v1.7.8 — 미제출자만 보기 옆 항목 드롭다운: 지금 탭에 없는 항목이면 전체 항목으로 초기화 */
  if (app.checkMissingItem && !list.some(c => c.id === app.checkMissingItem)) app.checkMissingItem = null;
  const filterItem = app.checkMissingItem ? list.find(c => c.id === app.checkMissingItem) : null;
  /* v1.8.1 — 항목을 고르면 그 항목만 보이고 나머지 열·목록은 화면에서만 숨긴다 (데이터는 절대 지우지 않는다) */
  const hideOthers = !!(app.checkMissingOnly && filterItem);
  const showList = hideOthers ? [filterItem] : list;
  const isMiss = (c, s) => { const v = cellOf(c, s.id); return v === '' || v === undefined; };
  const listStudents = app.checkMissingOnly
    ? students().filter(s => filterItem ? isMiss(filterItem, s) : list.some(c => isMiss(c, s)))
    : students();
  const tab = tabs().find(t => t.id === tabId) || { name: '체크' };
  root.innerHTML = `
    <div class="view">
      <div class="daybar">
        <div class="datetitle">📋 체크리스트</div>
        <span class="wd">${esc((Y().students || []).length)}명 · ${esc(korDate(todayISO(), false))} 기준</span>
        <div class="push"></div>
        <label class="checkline missline" style="margin:0;font-size:12px">
          <input type="checkbox" id="missOnly" ${app.checkMissingOnly ? 'checked' : ''}> 미제출자만 보기
        </label>
        ${app.checkMissingOnly ? `<select id="missItemSel" class="miss-itemsel" aria-label="미제출자만 보기 — 항목 고르기">
          <option value="" ${app.checkMissingItem ? '' : 'selected'}>전체 항목</option>
          ${list.map(c => `<option value="${esc(c.id)}" ${app.checkMissingItem === c.id ? 'selected' : ''}>${esc(c.title)}</option>`).join('')}
        </select>` : ''}
        <!-- v1.7.7 — 건마다 버튼 대신 화면 상단에 안내 문구 복사 버튼 1개 -->
        <button class="btn soft sendbtn" data-copynote="1">📋 안내 문구 복사</button>
        <button class="btn primary" data-newitem="1">+ 새 항목 추가</button>
      </div>
      <div class="grid-check">
        <section class="card">
          <div class="ctabbar">
            <div class="ctabs" role="tablist">
              ${tabs().map(t => `<button class="ctab ${t.id === tabId ? 'on' : ''}" data-ctab="${t.id}" role="tab">${esc(t.name)}</button>`).join('')}
              <button class="ctab add" data-addtab="1" title="탭 추가">+ 탭</button>
            </div>
            <div class="push"></div>
            <button class="ctabtool" data-renametab="1" title="이 탭 이름 바꾸기">✏️</button>
            <button class="ctabtool" data-deltab="1" title="이 탭 지우기">✕</button>
          </div>
          <div class="card-bd tight">
            ${tableHTML(listStudents, showList)}
          </div>
          <div class="card-ft">칸을 누르면 <b>미완료 → 완료 → 해당없음</b> 순서로 바뀝니다 · 항목 이름을 누르면 이름·마감일·기록 방식을 고칩니다.${hideOthers ? ' · 지금은 <b>고른 항목만</b> 보입니다(다른 항목은 숨김만, 기록 그대로 유지)' : ''}</div>
        </section>
        <div class="col miss-col">
          ${missingCard(showList, tab.name)}
        </div>
      </div>
    </div>`;
  wire(root);
}

function tableHTML(listStudents, list) {
  if (!list.length) {
    return `<div style="padding:22px 14px;text-align:center">
      <div style="font-size:26px">📋</div>
      <div style="font-weight:700;margin-top:6px">이 탭에 확인할 항목이 없습니다</div>
      <div class="small" style="margin-top:4px">제출물·동의서·준비물을 항목으로 만들어 두면 학생별로 한눈에 볼 수 있습니다.</div>
      <div class="row" style="justify-content:center;margin-top:12px"><button class="btn primary" data-newitem="1">＋ 새 항 항목 추가</button></div>
    </div>`;
  }
  if (!listStudents.length) return '<div class="empty" style="padding:20px">미제출자가 없습니다 🎉</div>';
  const dense = list.length > 3 ? ' dense' : '';
  const itemW = list.length > 3 ? 132 : 176;
  return `<div class="tablewrap">
    <table class="t check-table${dense}">
      <thead><tr>
        <th style="width:112px">번호 · 이름</th>
        ${list.map(c => {
    const k = counts(c);
    const dueLabel = c.due ? shortMD(c.due) + ' 마감' : '';
    const stat = k.record ? `${k.done}/${k.total} 기록` : `${k.done}/${k.effective} 완료`;
    return `<th class="item" data-item="${c.id}" style="width:${itemW}px">
        <div class="ith-top">
          <div class="ttl" title="${esc(c.title)}">${esc(c.title)}</div>
          <div class="ithmove">
            <button type="button" class="imv" data-move="-1" data-id="${c.id}" title="왼쪽으로" aria-label="${esc(c.title)} 왼쪽으로">◀</button>
            <button type="button" class="imv" data-move="1" data-id="${c.id}" title="오른쪽으로" aria-label="${esc(c.title)} 오른쪽으로">▶</button>
          </div>
        </div>
        <div class="due">${stat} · ${k.pct}%${dueLabel ? ' · ' + dueLabel : ''}</div>
        <div class="progress ${k.pct === 100 ? 'full' : ''}"><i style="width:${k.pct}%"></i></div>
      </th>`;
  }).join('')}
        <th class="filler"></th>
      </tr></thead>
      <tbody>
        ${listStudents.map(s => `<tr>
          <td class="nm">${s.num}. ${esc(s.name)}</td>
          ${list.map(c => {
    const v = cellOf(c, s.id);
    if (c.mode === 'text' || c.mode === 'score') {
      return `<td class="cell rec"><input class="ccell ${c.mode}" data-cellrec="${c.id}" data-sid="${s.id}" value="${esc(v)}" inputmode="${c.mode === 'score' ? 'numeric' : 'text'}" placeholder="${c.mode === 'score' ? '점수' : '메모'}"></td>`;
    }
    return `<td class="cell"><button class="cbtn ${v || 'none'}" data-cell="${c.id}" data-sid="${s.id}">${LABEL[v || 'none']}</button></td>`;
  }).join('')}
          <td class="filler"></td>
        </tr>`).join('')}
      </tbody>
    </table>
  </div>`;
}

/* ══════════════════════════════════════════════════════════════
   ⚠️ 미완료 안내 — v1.5 상하 블록형 카드
   · v1.4.3 은 좁은 오른쪽 칸 안에서 3열 grid(번호·이름·마감)로 찍어
     제목·학생 이름·마감일이 세로로 찌그러졌다.
   · v1.5 는 항목마다 위/아래 두 줄 블록:
       윗줄 — 항목 제목(왼쪽) + 마감일 배지(오른쪽)
       아랫줄 — 미완료 학생 이름을 읽기 좋은 칩으로 줄바꿈
   ══════════════════════════════════════════════════════════════ */
function dueBadge(c, k) {
  const days = (() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(c.due || ''))) return null;
    const t = new Date(todayISO() + 'T00:00:00').getTime();
    const d = new Date(c.due + 'T00:00:00').getTime();
    return Math.round((d - t) / 86400000);
  })();
  if (days == null) return `<span class="mb-due none">마감일 없음</span>`;
  const cls = days < 0 ? 'over' : days <= 2 ? 'soon' : '';
  const tail = days < 0 ? '지남' : days === 0 ? '오늘' : days === 1 ? '내일' : `${days}일 남음`;
  return `<span class="mb-due ${cls}"><b>${esc(shortMD(c.due))}</b> 마감<i>${tail}</i></span>`;
}

function missingCard(list, tabName) {
  const rows = list.filter(c => counts(c).none > 0 && c.mode !== 'text' && c.mode !== 'score');
  const recRows = list.filter(c => (c.mode === 'text' || c.mode === 'score') && counts(c).none > 0);
  const missOf = c => students().filter(s => cellOf(c, s.id) === '' || cellOf(c, s.id) === undefined);
  return `<section class="card misscard">
    <div class="card-hd"><h2>⚠️ 미완료 안내 <span class="pill">${esc(tabName)}</span></h2>
      <span class="sub">${esc(korDate(todayISO(), false))} · ${rows.length + recRows.length}항목</span></div>
    <div class="card-bd">
      ${rows.length || recRows.length ? `
        <div class="misslist">
        ${rows.map(c => {
    const miss = missOf(c);
    const k = counts(c);
    return `<article class="missblock">
        <div class="mb-top">
          <b class="mb-title" title="${esc(c.title)}">${esc(c.title)}</b>
          ${dueBadge(c, k)}
        </div>
        <div class="mb-names">${miss.map(s => `<span class="mbn">${esc(s.name)}</span>`).join('')}</div>
        <div class="mb-meta"><span class="mb-cnt">미완료 <b>${miss.length}</b>명</span>
          <span class="mb-bar"><i style="width:${k.pct}%"></i></span>
          <span>완료 ${k.done}/${k.effective}</span></div>
      </article>`;
  }).join('')}
        ${recRows.map(c => {
    const k = counts(c);
    const left = students().filter(s => String(cellOf(c, s.id)).trim() === '');
    return `<article class="missblock rec">
        <div class="mb-top">
          <b class="mb-title" title="${esc(c.title)}">${esc(c.title)}</b>
          ${dueBadge(c, k)}
        </div>
        <div class="mb-names">${left.map(s => `<span class="mbn quiet">${esc(s.name)}</span>`).join('') || '<span class="mbn quiet">모두 기록함</span>'}</div>
        <div class="mb-meta"><span class="mb-cnt">기록 <b>${k.done}</b>/${k.total}</span>
          <span class="mb-bar blue"><i style="width:${k.pct}%"></i></span>
          <span>${c.mode === 'score' ? '점수 기록' : '메모 기록'}</span></div>
      </article>`;
  }).join('')}
        </div>
      ` : '<div class="empty">미완료자가 없습니다 🎉</div>'}
    </div>
  </section>`;
}

/* v1.7.7 — 우측 하단 ✔️ 할 일 박스 삭제 (수업 탭과 중복) → 미완료 안내 카드가 오른쪽 칸을 모두 쓴다 */

/** v1.7.7 — 📋 안내 문구 복사 팝업에 넣을 학생·항목 — 미완료(제출물)가 있는 학생만 */
function sendEntries() {
  const list = items().filter(c => c.mode !== 'text' && c.mode !== 'score');
  const out = [];
  students().forEach(s => {
    const its = list
      .filter(c => { const v = cellOf(c, s.id); return v === '' || v === undefined; })
      .map(c => ({ id: c.id, label: c.title, due: /^\d{4}-\d{2}-\d{2}$/.test(String(c.due || '')) ? c.due : '' }));
    if (its.length) out.push({ studentId: s.id, name: s.name, items: its });
  });
  return out;
}

/** 같은 탭 안에서 항목 순서 바꾸기 — order 값을 맞바꿔 저장한다 */
function moveItem(itemId, dir) {
  const list = items();
  const i = list.findIndex(x => x.id === itemId);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return false;
  const a = list[i], b = list[j];
  const oa = Number(a.order), ob = Number(b.order);
  a.order = ob; b.order = oa;
  if (Number(a.order) === Number(b.order)) {
    list.forEach((x, k) => { x.order = k; });
    const t = list[i].order; list[i].order = list[j].order; list[j].order = t;
  }
  return true;
}

function wire(root) {
  const miss = root.querySelector('#missOnly');
  if (miss) miss.onchange = () => {
    app.checkMissingOnly = miss.checked;
    if (!miss.checked) app.checkMissingItem = null;
    app.render();
  };
  /* v1.7.8 — 미제출자만 보기 옆 항목 드롭다운: 특정 항목의 미제출·미완료 학생만 왼쪽 표에 */
  const missSel = root.querySelector('#missItemSel');
  if (missSel) missSel.onchange = () => { app.checkMissingItem = missSel.value || null; app.render(); };

  // 안쪽 탭
  onClick(root, '[data-ctab]', (e, b) => {
    if (b.dataset.ctab === activeTabId()) return;
    app.checkTabId = b.dataset.ctab;
    app.checkMissingItem = null;              // v1.7.8 — 다른 세부 탭으로 바꾸면 전체 항목으로 초기화
    app.render();
  });
  onClick(root, '[data-addtab]', async () => {
    const name = await promptDlg({ title: '탭 추가', label: '탭 이름', placeholder: '예: 준비물' });
    if (!name) return;
    const t = addCheckTab(name);
    app.checkTabId = t.id;
    touch();
    toast(`'${t.name}' 탭을 만들었습니다`, 'ok');
  });
  onClick(root, '[data-renametab]', async () => {
    const t = tabs().find(x => x.id === activeTabId());
    if (!t) return;
    const name = await promptDlg({ title: '탭 이름 바꾸기', label: '새 이름', value: t.name });
    if (!name) return;
    renameCheckTab(t.id, name);
    touch();
  });
  onClick(root, '[data-deltab]', async () => {
    const t = tabs().find(x => x.id === activeTabId());
    if (!t) return;
    const n = items().length;
    if (!(await confirmDlg(`'${esc(t.name)}' 탭을 지울까요?<br><span class="small">이 탭의 항목 ${n}개와 체크 기록도 함께 지워집니다.</span>`, { ok: '지우기', danger: true }))) return;
    deleteCheckTab(t.id);
    app.checkTabId = null;
    touch();
    toast('탭을 지웠습니다');
  });

  // 3단계 순환
  onClick(root, '[data-cell]', (e, b) => {
    const c = items().find(x => x.id === b.dataset.cell);
    if (!c) return;
    c.cells = c.cells || {};
    const cur = cellOf(c, b.dataset.sid) || 'none';
    const nx = CYCLE[cur] || 'done';
    if (nx === 'none') delete c.cells[b.dataset.sid];
    else c.cells[b.dataset.sid] = nx;
    // 칸·통계를 그 자리에서 바꾼다 (화면 전체를 다시 그리지 않음)
    b.className = 'cbtn ' + nx;
    b.textContent = LABEL[nx];
    paintStats(root, c);
    paintMissing(root);
    touch();
  });

  // 기록 모드 입력
  root.querySelector('.check-table')?.addEventListener('input', e => {
    const inp = e.target.closest('[data-cellrec]');
    if (!inp) return;
    const c = items().find(x => x.id === inp.dataset.cellrec);
    if (!c) return;
    c.cells = c.cells || {};
    const v = inp.value.trim();
    if (!v) delete c.cells[inp.dataset.sid];
    else c.cells[inp.dataset.sid] = v;
    paintStats(root, c);
    touch({ silent: true });
  });

  onClick(root, '[data-newitem]', () => openItemForm(null));
  onClick(root, '[data-item]', (e, th) => {
    if (e.target.closest('[data-cell]') || e.target.closest('[data-move]')) return;
    openItemForm(items().find(x => x.id === th.dataset.item));
  });
  onClick(root, '[data-move]', (e, b) => {
    e.stopPropagation();
    if (moveItem(b.dataset.id, Number(b.dataset.move))) { touch(); toast(Number(b.dataset.move) < 0 ? '왼쪽으로 옮겼어요' : '오른쪽으로 옮겼어요'); }
  });
  onClick(root, '[data-copynote]', () => {
    const entries = sendEntries();
    if (!entries.length) { toast('미완료인 학생이 없습니다', 'err'); return; }
    openSendNoticePopup({ entries, hint: '항목 마감일을 기본으로 채웠어요 · 직접 고치거나 지울 수 있어요' });
  });
}

/** 항목 열의 완료/퍼센트를 그 자리에서 다시 쓴다 */
function paintStats(root, c) {
  const th = root.querySelector(`th.item[data-item="${c.id}"]`);
  if (!th) return;
  const k = counts(c);
  const due = c.due ? shortMD(c.due) + ' 마감' : '';
  const stat = k.record ? `${k.done}/${k.total} 기록` : `${k.done}/${k.effective} 완료`;
  const dueEl = th.querySelector('.due');
  if (dueEl) dueEl.textContent = `${stat} · ${k.pct}%${due ? ' · ' + due : ''}`;
  const bar = th.querySelector('.progress');
  if (bar) { bar.classList.toggle('full', k.pct === 100); const i = bar.querySelector('i'); if (i) i.style.width = k.pct + '%'; }
}

function paintMissing(root) {
  const box = root.querySelector('.misscard');
  if (!box || !box.parentNode) return;
  const tabName = (tabs().find(t => t.id === activeTabId()) || {}).name || '체크';
  const all = items();
  const showList = (app.checkMissingOnly && app.checkMissingItem) ? all.filter(c => c.id === app.checkMissingItem) : all;   // v1.8.1 — 필터 중에는 그 항목만
  const html = missingCard(showList.length ? showList : all, tabName);
  const tmp = document.createElement('div');
  tmp.innerHTML = html;
  box.replaceWith(tmp.firstElementChild);
}

/* ───────── 새 항목 / 항목 수정 ─────────
   v1.4 — opts: { title, tabId, fromPeriod }
   · 오늘 일지 수업 필기의 [+ 체크리스트]에서 열면 제목 기본값(12/03-체육)과
     넣을 탭을 고를 수 있는 칸이 함께 나온다. */
export function openItemForm(item, opts = {}) {
  const isNew = !item;
  const c = item || { title: opts.title || '', due: '', mode: 'cycle' };
  const origTab = item ? (item.tabId || activeTabId()) : null;
  let pickTab = opts.tabId || activeTabId();
  const tabChips = () => tabs().map(t => `<button type="button" class="tabpick ${t.id === pickTab ? 'on' : ''}" data-tabpick="${t.id}">${esc(t.name)}</button>`).join('');
  const from = opts.fromPeriod;
  openModal({
    key: 'itemForm',
    title: isNew ? '새 체크리스트 항목' : '항목 수정',
    sub: isNew
      ? (from ? `${esc(korDate(app.date, false))} ${from.no}교시 ${esc(from.subject || '')} — 어느 탭에 넣을지 고르세요` : '어느 탭에 넣을지 고르고 항목을 만드세요')
      : `${counts(c).done}/${counts(c).total} 기록`,
    body: `<div class="field"><label>항목 이름</label><input type="text" id="i-title" value="${esc(c.title)}" placeholder="예: 12월 급식 신청서"></div>
      <div class="field"><label>넣을 탭</label>
        <div class="tabpickrow">
          <div class="tabpicks" id="i-tabs">${tabChips()}</div>
          <button type="button" class="tabpick add" id="i-addtab" title="그 자리에서 새 탭을 만들고 바로 고릅니다">＋ 새 탭 추가</button>
        </div>
        <div class="newtabrow" id="i-newtabrow" hidden>
          <input type="text" id="i-newtabname" placeholder="새 탭 이름 (예: 준비물)" autocomplete="off">
          <button type="button" class="btn sm primary" id="i-newtabok">만들기</button>
          <button type="button" class="btn sm soft" id="i-newtabcancel">취소</button>
        </div>
      </div>
      <div class="field"><label>마감일</label><input type="date" id="i-due" value="${esc(c.due || '')}"></div>
      <div class="field"><label>기록 방식</label>
        <div class="radios">
          <label class="radio ${c.mode !== 'text' && c.mode !== 'score' ? 'on' : ''}"><input type="radio" name="i-mode" value="cycle" ${c.mode !== 'text' && c.mode !== 'score' ? 'checked' : ''}><b>3단계 체크</b><span>미완료 / 완료 / 해당없음</span></label>
          <label class="radio ${c.mode === 'text' ? 'on' : ''}"><input type="radio" name="i-mode" value="text" ${c.mode === 'text' ? 'checked' : ''}><b>기록 모드 · 글자</b><span>학생마다 짧은 메모</span></label>
          <label class="radio ${c.mode === 'score' ? 'on' : ''}"><input type="radio" name="i-mode" value="score" ${c.mode === 'score' ? 'checked' : ''}><b>기록 모드 · 점수</b><span>학생마다 숫자 기록</span></label>
        </div>
      </div>
      ${from && (from.page || from.progress) ? `<div class="hint" style="margin-top:2px">오늘 적어 둔 진도: ${esc([from.page, from.progress].filter(Boolean).join(' · '))}</div>` : ''}`,
    footer: `${isNew ? '' : '<button class="btn danger" data-a="del">삭제</button>'}<div class="push">
      <button class="btn soft" data-a="cancel">취소</button><button class="btn primary" data-a="save">저장</button></div>`,
    onMount: ({ el, close }) => {
      el.querySelector('[data-a=cancel]').onclick = close;
      const tabsBox = el.querySelector('#i-tabs');
      const bindTabPicks = () => {
        el.querySelectorAll('[data-tabpick]').forEach(b => b.onclick = () => {
          pickTab = b.dataset.tabpick;
          el.querySelectorAll('[data-tabpick]').forEach(x => x.classList.toggle('on', x === b));
        });
      };
      bindTabPicks();
      /* v1.7.7 — 넣을 탭 줄 옆 [＋ 새 탭 추가]: 그 자리에서 이름을 넣어 바로 만들고 그 새 탭을 고른다 */
      const addBtn = el.querySelector('#i-addtab');
      const ntRow = el.querySelector('#i-newtabrow');
      const ntInp = el.querySelector('#i-newtabname');
      const openNewTab = () => { ntRow.hidden = false; addBtn.classList.add('on'); ntInp.value = ''; setTimeout(() => ntInp.focus(), 30); };
      const closeNewTab = () => { ntRow.hidden = true; addBtn.classList.remove('on'); ntInp.value = ''; };
      const makeTab = () => {
        const name = ntInp.value.trim();
        if (!name) { toast('새 탭 이름을 적어 주세요', 'err'); ntInp.focus(); return; }
        const t = addCheckTab(name);
        pickTab = t.id;
        tabsBox.innerHTML = tabChips();
        bindTabPicks();
        closeNewTab();
        touch({ silent: true });
        toast(`'${t.name}' 탭을 만들었어요 · 바로 골랐습니다`, 'ok');
      };
      addBtn.onclick = () => { if (ntRow.hidden) openNewTab(); else closeNewTab(); };
      el.querySelector('#i-newtabok').onclick = makeTab;
      el.querySelector('#i-newtabcancel').onclick = closeNewTab;
      ntInp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); makeTab(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeNewTab(); } });
      el.querySelectorAll('input[name=i-mode]').forEach(r => r.onchange = () => {
        el.querySelectorAll('.radio').forEach(x => x.classList.toggle('on', x.contains(r) && r.checked));
      });
      const del = el.querySelector('[data-a=del]');
      if (del) del.onclick = async () => {
        if (!(await confirmDlg('이 항목과 체크 기록을 지울까요?', { ok: '삭제', danger: true }))) return;
        Y().checklists = (Y().checklists || []).filter(x => x.id !== c.id);
        touch(); close(); toast('항목을 지웠습니다');
      };
      el.querySelector('[data-a=save]').onclick = () => {
        const title = el.querySelector('#i-title').value.trim();
        if (!title) { toast('항목 이름을 적어 주세요', 'err'); return; }
        const due = el.querySelector('#i-due').value;
        const mode = (el.querySelector('input[name=i-mode]:checked') || {}).value || 'cycle';
        const moved = !isNew && pickTab !== origTab;
        if (isNew) {
          const cur = itemsOfTab(pickTab);
          const minOrder = cur.reduce((m, x) => Math.min(m, Number(x.order)), 0);
          Y().checklists.push({ id: uid('ck'), tabId: pickTab, title, due, mode, cells: {}, order: cur.length ? minOrder - 1 : 0, fromPeriod: from ? { date: app.date, subject: from.subject, no: from.no } : null, createdAt: new Date().toISOString() });
          app.checkTabId = pickTab;
        } else {
          const prevMode = c.mode;
          c.title = title; c.due = due; c.mode = mode; c.tabId = pickTab;
          /* v1.7.7 — 탭만 옮기면(같은 기록 방식) 학생별 cells(완료/미완료/해당없음/글자/점수)를 그대로 둔다 */
          if (mode !== 'text' && mode !== 'score' && (prevMode === 'text' || prevMode === 'score')) {
            Object.keys(c.cells || {}).forEach(sid => { if (!['done', 'na'].includes(c.cells[sid])) delete c.cells[sid]; });
          }
        }
        touch(); close();
        const newTabName = (tabs().find(t => t.id === pickTab) || {}).name || '';
        toast(isNew ? `${newTabName} 탭에 넣었습니다` : (moved ? `${newTabName} 탭으로 옮겼습니다 · 체크 기록 그대로` : '저장했습니다'), 'ok');
      };
    }
  });
}
