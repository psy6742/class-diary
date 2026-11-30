/* ══════════════════════════════════════════════════════════════
   views/checklist.js — ⑥ 체크리스트 (제출물·확인)
   ══════════════════════════════════════════════════════════════ */
import { Y, students, studentById, touch } from '../store.js';
import { app } from '../runtime.js';
import { esc, uid, todayISO, shortMD, korDate, parseISO, wdName } from '../util.js';
import { openModal, toast, onClick, copyText, confirmDlg } from '../ui.js';

const CYCLE = { none: 'done', done: 'missing', missing: 'na', na: 'none' };
const LABEL = { none: '—', done: '✓ 완료', missing: '미제출', na: '해당없음' };

function items() { return (Y().checklists || []); }

function counts(c) {
  const list = students();
  let done = 0, missing = 0, na = 0;
  list.forEach(s => {
    const v = (c.cells || {})[s.id] || 'none';
    if (v === 'done') done++; else if (v === 'missing') missing++; else if (v === 'na') na++;
  });
  const total = list.length;
  const effective = Math.max(1, total - na);
  return { done, missing, na, total, pct: Math.round(done / effective * 100) };
}

export function renderChecklist(root) {
  const list = items();
  const listStudents = app.checkMissingOnly ? students().filter(s => list.some(c => (c.cells || {})[s.id] === 'missing')) : students();
  root.innerHTML = `
    <div class="view">
      <div class="daybar">
        <div class="datetitle">📋 우리 반 제출·확인 체크표</div>
        <span class="wd">${esc((Y().students || []).length)}명 · ${esc(korDate(todayISO(), false))} 기준</span>
        <div class="push"></div>
        <label class="checkline" style="margin:0;font-size:11px">
          <input type="checkbox" id="missOnly" ${app.checkMissingOnly ? 'checked' : ''}> 미제출자만 보기
        </label>
        <button class="btn primary" data-newitem="1">+ 새 항목 추가</button>
      </div>
      <div class="grid-check">
        <section class="card">
          <div class="card-hd"><h2>✅ 제출물 · 확인 항목</h2><span class="sub">칸을 누르면 완료 → 미제출 → 해당없음 순서로 바뀝니다</span></div>
          <div class="card-bd tight">
            ${tableHTML(listStudents, list)}
            <div class="small" style="margin-top:8px">항목 이름을 누르면 이름·마감일을 고치거나 지울 수 있습니다.</div>
          </div>
        </section>
        <div class="col" style="display:flex;flex-direction:column;gap:14px;min-width:0">
          ${missingCard(list)}
          ${teacherTodoCard()}
        </div>
      </div>
    </div>`;
  wire(root);
}

function tableHTML(listStudents, list) {
  if (!list.length) {
    return `<div style="padding:26px 14px;text-align:center">
      <div style="font-size:26px">📋</div>
      <div style="font-weight:700;margin-top:6px">확인할 항목이 없습니다</div>
      <div class="small" style="margin-top:4px">제출물·동의서·준비물을 항목으로 만들어 두면 학생별로 한눈에 볼 수 있습니다.</div>
      <div class="row" style="justify-content:center;margin-top:12px"><button class="btn primary" data-newitem="1">＋ 새 항목 추가</button></div>
    </div>`;
  }
  if (!listStudents.length) return '<div class="empty" style="padding:20px">미제출자가 없습니다 🎉</div>';
  return `<div class="tablewrap" style="max-height:calc(100vh - 290px)">
    <table class="t check-table">
      <thead><tr>
        <th style="min-width:96px">번호 · 이름</th>
        ${list.map(c => {
    const k = counts(c);
    const dueLabel = c.due ? shortMD(c.due) + ' 마감' : '';
    return `<th class="item" data-item="${c.id}">
        <div class="ttl">${esc(c.title)}</div>
        <div class="due">${k.done}/${k.total} 완료 · ${k.pct}%${dueLabel ? ' · ' + dueLabel : ''}</div>
        <div class="progress ${k.pct === 100 ? 'full' : ''}"><i style="width:${k.pct}%"></i></div>
      </th>`;
  }).join('')}
      </tr></thead>
      <tbody>
        ${listStudents.map(s => `<tr>
          <td class="nm">${s.num}. ${esc(s.name)}</td>
          ${list.map(c => {
    const v = (c.cells || {})[s.id] || 'none';
    return `<td class="cell"><button class="cbtn ${v}" data-cell="${c.id}" data-sid="${s.id}">${LABEL[v]}</button></td>`;
  }).join('')}
        </tr>`).join('')}
      </tbody>
    </table>
  </div>`;
}

function missingCard(list) {
  const rows = list.filter(c => counts(c).missing > 0);
  return `<section class="card">
    <div class="card-hd"><h2>⚠️ 미제출 안내</h2><span class="sub">${esc(korDate(todayISO(), false))}</span></div>
    <div class="card-bd">
      ${rows.length ? rows.map(c => {
    const miss = students().filter(s => (c.cells || {})[s.id] === 'missing');
    return `<div style="margin-bottom:12px">
        <div class="row" style="gap:6px"><b style="font-size:11.5px">${esc(c.title)}</b>
          <span class="pill coral" style="margin-left:auto">미제출 ${miss.length}명</span></div>
        <div class="namelist">${miss.map(s => `<span class="n">${esc(s.name)}</span>`).join('')}</div>
        ${c.due ? `<div class="small" style="margin-top:4px">${esc(korDate(c.due))} 마감</div>` : ''}
      </div>`;
  }).join('') : '<div class="empty">미제출자가 없습니다 🎉</div>'}
      ${rows.length ? `<button class="btn primary block" data-copynote="1">📋 알림장 문구 복사</button>` : ''}
    </div>
  </section>`;
}

function teacherTodoCard() {
  const todos = Y().todos || [];
  const done = todos.filter(t => t.done).length;
  return `<section class="card" id="teacherTodo">
    <div class="card-hd"><h2>✔️ 선생님 할 일</h2><span class="sub"><span class="pill navy">${done} / ${todos.length}</span></span></div>
    <div class="card-bd">
      <div class="todos">
        ${todos.map(t => `<div class="todo ${t.done ? 'on' : ''}">
          <button class="box" data-ytoggle="${t.id}">${t.done ? '✓' : ''}</button>
          <span class="lb">${esc(t.text)}</span>
          ${t.due ? `<span class="when">${esc(t.due)}</span>` : ''}
          <button class="del" data-ydel="${t.id}">✕</button>
        </div>`).join('') || '<div class="empty">이번 주 할 일을 적어 두세요</div>'}
      </div>
      <div class="inline-add">
        <input type="text" id="ytInput" placeholder="할 일을 입력하고 Enter">
        <input type="text" id="ytDue" placeholder="언제" style="flex:0 0 78px">
        <button id="ytAdd">추가</button>
      </div>
    </div>
  </section>`;
}

function announceText(list) {
  const lines = [];
  list.forEach(c => {
    const miss = students().filter(s => (c.cells || {})[s.id] === 'missing');
    if (!miss.length) return;
    const due = c.due ? ` ${korDate(c.due, false)}까지` : '';
    lines.push(`[${c.title}] 아직 보내지 않으셨어요.${due ? due + ' 제출 부탁드립니다.' : ''}\n- ${miss.map(s => s.name).join(', ')}`);
  });
  if (!lines.length) return '';
  return `안녕하세요, 학부모님. 아래 항목이 아직 제출되지 않아 알려드립니다.\n\n${lines.join('\n\n')}\n\n감사합니다.`;
}

function wire(root) {
  const miss = root.querySelector('#missOnly');
  if (miss) miss.onchange = () => { app.checkMissingOnly = miss.checked; app.render(); };

  onClick(root, '[data-cell]', (e, b) => {
    const c = items().find(x => x.id === b.dataset.cell);
    if (!c) return;
    c.cells = c.cells || {};
    const cur = c.cells[b.dataset.sid] || 'none';
    const nx = CYCLE[cur];
    if (nx === 'none') delete c.cells[b.dataset.sid];
    else c.cells[b.dataset.sid] = nx;
    touch();
  });

  onClick(root, '[data-newitem]', () => openItemForm(null));
  onClick(root, '[data-item]', (e, th) => {
    if (e.target.closest('[data-cell]')) return;
    openItemForm(items().find(x => x.id === th.dataset.item));
  });
  onClick(root, '[data-copynote]', async () => {
    const text = announceText(items());
    if (!text) { toast('미제출자가 없습니다', 'err'); return; }
    const ok = await copyText(text);
    toast(ok ? '알림장 문구를 복사했습니다 — 붙여넣기 하세요' : '복사하지 못했습니다', ok ? 'ok' : 'err');
    if (ok) openModal({
      title: '알림장 문구', sub: '필요하면 고쳐서 쓰세요',
      body: `<textarea rows="9" style="width:100%;border:1px solid #E9E1D3;border-radius:10px;padding:10px;font-size:12px;line-height:1.55">${esc(text)}</textarea>`,
      footer: `<div class="push"><button class="btn primary" data-a="close">닫기</button></div>`,
      onMount: ({ el, close }) => { el.querySelector('[data-a=close]').onclick = close; }
    });
  });

  // 선생님 할 일 (연간)
  root.querySelectorAll('[data-ytoggle]').forEach(b => b.onclick = () => {
    const t = (Y().todos || []).find(x => x.id === b.dataset.ytoggle);
    if (t) { t.done = !t.done; touch(); }
  });
  root.querySelectorAll('[data-ydel]').forEach(b => b.onclick = () => {
    Y().todos = (Y().todos || []).filter(x => x.id !== b.dataset.ydel);
    touch();
  });
  const addY = root.querySelector('#ytAdd');
  if (addY) addY.onclick = () => {
    const inp = root.querySelector('#ytInput');
    const due = root.querySelector('#ytDue');
    const text = inp.value.trim();
    if (!text) return;
    Y().todos = Y().todos || [];
    Y().todos.push({ id: uid('td'), text, due: due.value.trim(), done: false });
    touch();
  };
  const yi = root.querySelector('#ytInput');
  if (yi) yi.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addY.click(); } });
}

export function openItemForm(item) {
  const isNew = !item;
  const c = item || { title: '', due: '' };
  openModal({
    title: isNew ? '새 항목 추가' : '항목 수정', sub: isNew ? '학생 모두에게 같은 항목이 생깁니다' : `${counts(c).done}/${counts(c).total} 완료`,
    body: `<div class="field"><label>항목 이름</label><input type="text" id="i-title" value="${esc(c.title)}" placeholder="예: 12월 급식 신청서"></div>
      <div class="field"><label>마감일</label><input type="date" id="i-due" value="${esc(c.due || '')}"></div>`,
    footer: `${isNew ? '' : '<button class="btn danger" data-a="del">삭제</button>'}<div class="push">
      <button class="btn soft" data-a="cancel">취소</button><button class="btn primary" data-a="save">저장</button></div>`,
    onMount: ({ el, close }) => {
      el.querySelector('[data-a=cancel]').onclick = close;
      const del = el.querySelector('[data-a=del]');
      if (del) del.onclick = async () => {
        if (!(await confirmDlg('이 항목과 체크 기록을 지울까요?', { ok: '삭제', danger: true }))) return;
        Y().checklists = items().filter(x => x.id !== c.id);
        touch(); close(); toast('항목을 지웠습니다');
      };
      el.querySelector('[data-a=save]').onclick = () => {
        const title = el.querySelector('#i-title').value.trim();
        if (!title) { toast('항목 이름을 적어 주세요', 'err'); return; }
        const due = el.querySelector('#i-due').value;
        if (isNew) {
          Y().checklists.push({ id: uid('ck'), title, due, cells: {}, createdAt: new Date().toISOString() });
        } else {
          c.title = title; c.due = due;
        }
        touch(); close(); toast('저장했습니다', 'ok');
      };
    }
  });
}
