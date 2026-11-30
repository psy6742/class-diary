/* ══════════════════════════════════════════════════════════════
   views/counsel.js — ⑤ 상담기록
   ══════════════════════════════════════════════════════════════ */
import { Y, students, studentById, touch, addEvent } from '../store.js';
import { app } from '../runtime.js';
import { esc, uid, korDate, shortMD, todayISO, nowHHMM, parseISO } from '../util.js';
import { openModal, toast, onClick, confirmDlg } from '../ui.js';
import { PenPad, PEN_COLORS } from '../pen.js';

export const COUNSEL_TYPES = {
  parent: { ko: '학부모 상담', cls: 'mint' },
  student: { ko: '학생 면담', cls: 'blue' },
  behavior: { ko: '행동 관찰', cls: 'amber' },
};

function records() {
  return (Y().counsel || []).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

function filtered() {
  const q = (app.counselQuery || '').trim();
  return records().filter(c => {
    if (app.counselFilter !== 'all' && c.type !== app.counselFilter) return false;
    if (!q) return true;
    const s = studentById(c.studentId);
    return (s && s.name.includes(q)) || String(c.summary || '').includes(q);
  });
}

export function renderCounsel(root) {
  const list = filtered();
  if (!app.counselId || !records().find(c => c.id === app.counselId)) app.counselId = list.length ? list[0].id : null;
  root.innerHTML = `
    <div class="view">
      <div class="daybar">
        <div class="filters" id="cf">
          <button data-f="all" class="${app.counselFilter === 'all' ? 'on' : ''}">전체</button>
          ${Object.keys(COUNSEL_TYPES).map(k => `<button data-f="${k}" class="${app.counselFilter === k ? 'on' : ''}"><span class="dot" style="background:${k === 'parent' ? '#3E9C88' : k === 'student' ? '#5A83CE' : '#C9902F'}"></span>${COUNSEL_TYPES[k].ko}</button>`).join('')}
        </div>
        <div class="push"></div>
        <input type="text" id="cq" value="${esc(app.counselQuery || '')}" placeholder="학생 이름·내용 검색" style="height:32px;border-radius:9px;border:1px solid #E9E1D3;padding:0 10px;font-size:11.5px;width:170px">
        <button class="btn primary" data-new="1">+ 새 상담 기록</button>
      </div>
      <div class="grid-counsel">
        <section class="card">
          <div class="card-hd"><h2>💬 상담 기록</h2><span class="sub">${list.length}건</span></div>
          <div class="card-bd">
            ${list.length ? `<div class="clist">${list.map(c => {
    const s = studentById(c.studentId);
    const t = COUNSEL_TYPES[c.type] || COUNSEL_TYPES.parent;
    const fu = (c.followups || []);
    return `<div class="citem ${c.id === app.counselId ? 'on' : ''}" data-cid="${c.id}">
                <div class="top">
                  <span class="dt">${esc(korDate(String(c.date).slice(0, 10)))} ${esc(String(c.date).slice(11, 16) || '')}</span>
                  <span class="who">${esc(s ? s.name : '학생')}</span>
                  <span class="pill ${t.cls}" style="margin-left:auto">${t.ko}</span>
                </div>
                <div class="tx">${esc(c.summary || '요약 없음')}</div>
                <div class="ft">
                  ${fu.length ? `<span class="tag ${fu.every(f => f.done) ? 'mint' : 'amber'}">후속 할 일 ${fu.filter(f => f.done).length}/${fu.length}</span>` : ''}
                  ${(c.strokes || []).length ? `<span class="tag blue">손글씨 ${c.strokes.length}획</span>` : ''}
                </div>
              </div>`;
  }).join('')}</div>` : `<div class="empty" style="padding:20px 0">아직 상담 기록이 없습니다 · [+ 새 상담 기록]</div>`}
          </div>
        </section>
        ${detailCard(app.counselId)}
      </div>
    </div>`;
  wire(root);
}

function detailCard(id) {
  const c = records().find(x => x.id === id);
  if (!c) return `<section class="card"><div class="card-bd"><div class="empty">기록을 선택하면 자세히 보입니다</div></div></section>`;
  const s = studentById(c.studentId);
  const t = COUNSEL_TYPES[c.type] || COUNSEL_TYPES.parent;
  return `<section class="card" id="cdetail">
    <div class="card-hd">
      <h2>${esc(s ? s.name : '학생')} · ${t.ko}</h2>
      <span class="sub">${esc(korDate(String(c.date).slice(0, 10)))} ${esc(String(c.date).slice(11, 16) || '')}</span>
    </div>
    <div class="card-bd">
      <div class="row" style="gap:6px;margin-bottom:10px">
        <button class="btn sm soft" data-edit="${c.id}">✏️ 수정</button>
        ${s ? `<button class="btn sm soft" data-openstu="${s.id}">명렬표에서 보기</button>` : ''}
        <button class="btn sm danger" style="margin-left:auto" data-del="${c.id}">삭제</button>
      </div>
      <div style="font-size:11px;font-weight:700;color:#8D8474;margin-bottom:5px">📝 상담 내용</div>
      <div style="font-size:12px;line-height:1.6;color:#3E4A5E;white-space:pre-wrap;background:#FCFBF7;border:1px solid #F1EBDF;border-radius:11px;padding:10px 12px">${esc(c.summary || '적어 둔 내용이 없습니다')}</div>

      <div style="font-size:11px;font-weight:700;color:#8D8474;margin:12px 0 5px">✏️ 손글씨 원본</div>
      <div class="mini-pad" style="height:190px"><canvas id="csPad"></canvas></div>

      <div style="font-size:11px;font-weight:700;color:#8D8474;margin:12px 0 5px">✅ 후속 할 일</div>
      <div class="todos">
        ${(c.followups || []).length ? c.followups.map(f => `<div class="todo ${f.done ? 'on' : ''}">
            <button class="box" data-fu="${f.id}">${f.done ? '✓' : ''}</button>
            <span class="lb">${esc(f.text)}</span>
            <button class="del" data-fudel="${f.id}">✕</button>
          </div>`).join('') : '<div class="empty">후속 할 일 없음</div>'}
      </div>
      <div class="inline-add">
        <input type="text" id="fuInput" placeholder="후속 할 일 추가">
        <button id="fuAdd">추가</button>
      </div>
    </div>
  </section>`;
}

function wire(root) {
  root.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { app.counselFilter = b.dataset.f; app.render(); });
  const q = root.querySelector('#cq');
  if (q) {
    q.addEventListener('input', () => {
      app.counselQuery = q.value;
      clearTimeout(q._t);
      q._t = setTimeout(() => { const v = q.value; app.render(); const n = document.querySelector('#cq'); if (n) { n.focus(); n.setSelectionRange(v.length, v.length); } }, 320);
    });
  }
  onClick(root, '[data-new]', () => openCounselForm(null));
  onClick(root, '[data-cid]', (e, el) => { app.counselId = el.dataset.cid; app.render(); });
  onClick(root, '[data-edit]', (e, b) => openCounselForm(records().find(x => x.id === b.dataset.edit)));
  onClick(root, '[data-del]', async (e, b) => {
    if (!(await confirmDlg('이 상담 기록을 지울까요?', { ok: '삭제', danger: true }))) return;
    const y = Y();
    y.counsel = y.counsel.filter(x => x.id !== b.dataset.del);
    app.counselId = null;
    touch(); toast('상담 기록을 지웠습니다');
  });
  onClick(root, '[data-openstu]', (e, b) => { app.rosterId = b.dataset.openstu; app.go('roster'); });
  onClick(root, '[data-fu]', (e, b) => {
    const c = records().find(x => x.id === app.counselId);
    if (!c) return;
    const f = (c.followups || []).find(x => x.id === b.dataset.fu);
    if (f) { f.done = !f.done; touch(); }
  });
  onClick(root, '[data-fudel]', (e, b) => {
    const c = records().find(x => x.id === app.counselId);
    if (!c) return;
    c.followups = (c.followups || []).filter(x => x.id !== b.dataset.fudel);
    touch();
  });
  const add = root.querySelector('#fuAdd');
  if (add) add.onclick = () => {
    const inp = root.querySelector('#fuInput');
    const text = inp.value.trim();
    if (!text) return;
    const c = records().find(x => x.id === app.counselId);
    if (!c) return;
    (c.followups = c.followups || []).push({ id: uid('fu'), text, done: false });
    touch();
  };

  const canvas = root.querySelector('#csPad');
  const c = records().find(x => x.id === app.counselId);
  if (canvas && c) {
    const pad = new PenPad(canvas, { strokes: c.strokes || [], readOnly: true, color: PEN_COLORS[0] });
    app.onCleanup(() => pad.destroy());
  }
}

/* ───────── 작성·수정 ───────── */
export function openCounselForm(rec, preset = {}) {
  const isNew = !rec;
  const list = students();
  const c = rec || {
    studentId: preset.studentId || (list[0] && list[0].id) || '',
    date: todayISO() + 'T' + nowHHMM(),
    type: 'parent', summary: '', followups: [], strokes: [],
  };
  const body = `
    <div class="frow">
      <div class="field"><label>학생</label><select id="c-student">
        ${list.map(s => `<option value="${s.id}" ${s.id === c.studentId ? 'selected' : ''}>${s.num}. ${esc(s.name)}</option>`).join('') || '<option value="">학생 없음</option>'}
      </select></div>
      <div class="field"><label>일시</label><input type="datetime-local" id="c-date" value="${esc(c.date)}"></div>
    </div>
    <div class="field"><label>구분</label><select id="c-type">
      ${Object.keys(COUNSEL_TYPES).map(k => `<option value="${k}" ${c.type === k ? 'selected' : ''}>${COUNSEL_TYPES[k].ko}</option>`).join('')}
    </select></div>
    <div class="field"><label>상담 내용 · 요약</label><textarea id="c-summary" rows="4" placeholder="학부모가 전한 내용, 상담 결론, 안내한 사항">${esc(c.summary || '')}</textarea></div>
    <div class="field"><label>손글씨 메모 (원본 그대로 보관)</label>
      <div class="toolbar" style="padding:0 0 6px" id="cPenTools">
        <button class="tool on" data-tool="pen">✏️ 펜</button>
        <button class="tool" data-tool="eraser">🧽 지우개</button>
        <span class="tb-sep"></span>
        <div class="dots">${PEN_COLORS.slice(0, 3).map((cl, i) => `<button class="d ${i === 0 ? 'sel' : ''}" data-color="${cl}" style="background:${cl}"></button>`).join('')}</div>
        <span class="tb-right"><button class="tool" id="cUndo">↶ 실행취소</button></span>
      </div>
      <div class="padwrap" style="margin:0;min-height:180px"><canvas id="cPad"></canvas></div>
    </div>
    <div class="field"><label>후속 할 일</label>
      <div class="todos" id="cFuList"></div>
      <div class="inline-add"><input type="text" id="cFuInput" placeholder="예: 급식실에 알레르기 명단 전달"><button id="cFuAdd">추가</button></div>
    </div>`;
  openModal({
    title: isNew ? '새 상담 기록' : '상담 기록 수정', sub: isNew ? '' : korDate(String(c.date).slice(0, 10)), size: 'wide',
    body,
    footer: `<button class="btn soft" data-a="cancel">취소</button><div class="push"><button class="btn primary" data-a="save">저장</button></div>`,
    onMount: ({ el, close }) => {
      const pad = new PenPad(el.querySelector('#cPad'), {
        strokes: c.strokes || [], color: PEN_COLORS[0],
        onChange: s => { c.strokes = s; }
      });
      el.querySelectorAll('#cPenTools [data-tool]').forEach(b => b.onclick = () => {
        pad.setTool(b.dataset.tool);
        el.querySelectorAll('#cPenTools [data-tool]').forEach(x => x.classList.toggle('on', x === b));
      });
      el.querySelectorAll('#cPenTools [data-color]').forEach(b => b.onclick = () => {
        pad.setColor(b.dataset.color);
        pad.setTool('pen');
        el.querySelectorAll('#cPenTools [data-tool]').forEach(x => x.classList.toggle('on', x.dataset.tool === 'pen'));
        el.querySelectorAll('#cPenTools [data-color]').forEach(x => x.classList.toggle('sel', x === b));
      });
      el.querySelector('#cUndo').onclick = () => pad.undo();

      const followups = JSON.parse(JSON.stringify(c.followups || []));
      const fuList = el.querySelector('#cFuList');
      const drawFu = () => {
        fuList.innerHTML = followups.length ? followups.map(f => `<div class="todo ${f.done ? 'on' : ''}" data-fid="${f.id}">
          <button class="box">${f.done ? '✓' : ''}</button><span class="lb">${esc(f.text)}</span>
          <button class="del">✕</button></div>`).join('') : '<div class="small">후속 할 일을 적어 두면 체크리스트처럼 확인할 수 있습니다</div>';
        fuList.querySelectorAll('[data-fid]').forEach(row => {
          const id = row.dataset.fid;
          row.querySelector('.box').onclick = () => { const f = followups.find(x => x.id === id); f.done = !f.done; drawFu(); };
          row.querySelector('.del').onclick = () => { const i = followups.findIndex(x => x.id === id); followups.splice(i, 1); drawFu(); };
        });
      };
      drawFu();
      el.querySelector('#cFuAdd').onclick = () => {
        const inp = el.querySelector('#cFuInput');
        const text = inp.value.trim();
        if (!text) return;
        followups.push({ id: uid('fu'), text, done: false });
        inp.value = '';
        drawFu();
      };
      el.querySelector('#cFuInput').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); el.querySelector('#cFuAdd').click(); } });

      el.querySelector('[data-a=cancel]').onclick = () => { pad.destroy(); close(); };
      el.querySelector('[data-a=save]').onclick = () => {
        const studentId = el.querySelector('#c-student').value;
        if (!studentId) { toast('학생을 먼저 등록해 주세요', 'err'); return; }
        const date = el.querySelector('#c-date').value || (todayISO() + 'T' + nowHHMM());
        const type = el.querySelector('#c-type').value;
        const summary = el.querySelector('#c-summary').value.trim();
        const strokes = pad.getStrokes();
        pad.destroy();
        const y = Y();
        if (isNew) {
          const nr = { id: uid('cs'), studentId, date, type, summary, followups, strokes, createdAt: new Date().toISOString() };
          y.counsel.push(nr);
          app.counselId = nr.id;
        } else {
          Object.assign(rec, { studentId, date, type, summary, followups, strokes });
          app.counselId = rec.id;
        }
        touch(); close();
        toast('상담 기록을 저장했습니다', 'ok');
      };
    }
  });
}
