/* ══════════════════════════════════════════════════════════════
   views/counsel.js — ⑤ 상담기록
   ══════════════════════════════════════════════════════════════ */
import { S, Y, students, studentById, touch, addEvent, photoPut, photoDelete, loadPhotos } from '../store.js';
import { app } from '../runtime.js';
import { esc, uid, korDate, shortMD, todayISO, nowHHMM, parseISO, isoOf } from '../util.js';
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
          ${Object.keys(COUNSEL_TYPES).map(k => `<button data-f="${k}" class="${app.counselFilter === k ? 'on' : ''}"><span class="dot" style="background:${k === 'parent' ? 'var(--t-mint-tx)' : k === 'student' ? 'var(--t-blue-tx2)' : 'var(--t-amber-tx)'}"></span>${COUNSEL_TYPES[k].ko}</button>`).join('')}
        </div>
        <div class="push"></div>
        <input type="text" id="cq" value="${esc(app.counselQuery || '')}" placeholder="학생 이름·내용 검색" style="height:32px;border-radius:9px;border:1px solid var(--t-tx6);padding:0 10px;font-size:11.5px;width:170px">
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
                  ${(c.photos || []).length ? `<span class="phchip mini">📷 ${c.photos.length}</span>` : ''}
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
  return `<section class="card counsel-detail" id="cdetail">
    <div class="card-hd">
      <h2>${esc(s ? s.name : '학생')} · ${t.ko}</h2>
      <span class="sub">${esc(korDate(String(c.date).slice(0, 10)))} ${esc(String(c.date).slice(11, 16) || '')}</span>
    </div>
    <div class="card-bd">
      <div class="row" style="gap:5px;margin-bottom:4px">
        <button class="btn sm soft" data-edit="${c.id}">✏️ 수정</button>
        ${s ? `<button class="btn sm soft" data-openstu="${s.id}">학생정보에서 보기</button>` : ''}
        <button class="btn sm danger" style="margin-left:auto" data-del="${c.id}">삭제</button>
      </div>
      <div class="sec-t2">📝 상담 내용</div>
      <div class="cdtext">${esc(c.summary || '적어 둔 내용이 없습니다')}</div>
      ${photoBlock(c)}

      <div class="sec-t2">✏️ 손글씨 원본</div>
      <div class="mini-pad"><canvas id="csPad"></canvas></div>

      <div class="sec-t2">✅ 후속 할 일</div>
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

function photoBlock(c) {
  const n = (c.photos || []).length;
  if (!n) return '';
  return `<div class="photochips">
    <button class="phchip" data-photo="${c.id}">📷 사진 <span class="pn">${n}</span>장 · 눌러서 크게 보기</button>
  </div>`;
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
    const gone = y.counsel.find(x => x.id === b.dataset.del);
    if (gone) (gone.photos || []).forEach(p => photoDelete(p.id, S.year));   // 붙인 사진도 함께
    y.counsel = y.counsel.filter(x => x.id !== b.dataset.del);
    app.counselId = null;
    touch(); toast('상담 기록을 지웠습니다');
  });
  onClick(root, '[data-openstu]', (e, b) => { app.rosterId = b.dataset.openstu; app.go('students'); });
  onClick(root, '[data-photo]', (e, b) => { openPhotoViewer(b.dataset.photo, 0); });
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

/* ══════════════════ 📷 상담 사진 (v1.5.2) ══════════════════
   · 목록·본문에는 작은 칩('📷 사진 2장')만 — 누르면 모달에서 크게 본다
   · 사진 알맹이는 store.js 의 학년도 사진 칸(photos:학년도)에 따로 둔다 */

/** 고른 사진 파일 → 긴 변 1400px · JPEG (기록·백업이 너무 커지지 않게) */
function fileToPhoto(file) {
  return new Promise((resolve, reject) => {
    if (!/^image\//.test(file.type || '')) { reject(new Error('사진 파일이 아닙니다')); return; }
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      try {
        const MAX = 1400;
        const sc = Math.min(1, MAX / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
        const w = Math.max(1, Math.round((img.naturalWidth || 1) * sc));
        const h = Math.max(1, Math.round((img.naturalHeight || 1) * sc));
        const cv = document.createElement('canvas');
        cv.width = w; cv.height = h;
        cv.getContext('2d').drawImage(img, 0, 0, w, h);
        const data = cv.toDataURL('image/jpeg', 0.82);
        URL.revokeObjectURL(url);
        resolve({ data, w, h });
      } catch (err) { URL.revokeObjectURL(url); reject(err); }
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('사진을 읽지 못했습니다 (HEIC 등은 저장할 수 없어요)')); };
    img.src = url;
  });
}

/** 상담 한 건의 사진을 크게 보는 창 — 여러 장이면 ‹ › 로 넘기고, 여기서 지울 수 있다 */
async function openPhotoViewer(counselId, start = 0) {
  const c = records().find(x => x.id === counselId);
  if (!c || !(c.photos || []).length) return;
  const s = studentById(c.studentId);
  const map = await loadPhotos(S.year);
  let i = Math.max(0, Math.min(start, c.photos.length - 1));

  openModal({
    title: '상담 사진', sub: `${s ? s.name : '학생'} · ${korDate(String(c.date).slice(0, 10))}`, size: 'wide', key: 'photoview',
    body: `<div class="photolb"><div class="imwrap"><img id="lbImg" alt="상담 사진"></div>
      <div class="cap"><span id="lbCap"></span><div class="push"></div>
        <button class="navbtn" data-nav="-1" title="이전 사진">‹</button>
        <button class="navbtn" data-nav="1" title="다음 사진">›</button>
        <button class="btn sm danger" data-delphoto="1">🗑 사진 지우기</button>
      </div></div>`,
    footer: `<div class="push"></div><button class="btn primary" data-a="close">닫기</button>`,
    onMount: ({ el, close }) => {
      const img = el.querySelector('#lbImg');
      const cap = el.querySelector('#lbCap');
      const paint = () => {
        const list = c.photos || [];
        if (!list.length) { close(); return; }
        i = Math.max(0, Math.min(i, list.length - 1));
        const p = list[i];
        const rec = (map && map[p.id]) || null;
        if (rec && rec.data) img.src = rec.data;
        else { img.removeAttribute('src'); }
        cap.innerHTML = `<span class="capmain">사진 ${i + 1} / ${list.length}</span>`
          + `${p.at ? `<span class="capm">· ${esc(shortMD(isoOf(new Date(p.at))))} 붙임</span>` : ''}`
          + `${rec ? (rec.w && rec.h ? `<span class="capm">· ${esc(rec.w + '×' + rec.h)}</span>` : '') : '<span class="capm" style="color:#B4462F">· 사진을 찾지 못했습니다</span>'}`;
        const [prev, next] = [el.querySelector('[data-nav="-1"]'), el.querySelector('[data-nav="1"]')];
        prev.disabled = list.length < 2;
        next.disabled = list.length < 2;
      };
      el.querySelectorAll('[data-nav]').forEach(b => b.onclick = () => {
        const list = c.photos || [];
        if (list.length < 2) return;
        i = (i + (Number(b.dataset.nav) || 0) + list.length) % list.length;
        paint();
      });
      el.querySelector('[data-delphoto]').onclick = async () => {
        const list = c.photos || [];
        const p = list[i];
        if (!p) return;
        if (!(await confirmDlg('이 사진을 지울까요?<br><span style="color:#8D8878">상담 기록의 다른 내용은 그대로 남습니다.</span>', { ok: '사진 지우기', danger: true }))) return;
        c.photos = list.filter(x => x.id !== p.id);
        await photoDelete(p.id, S.year);
        if (!c.photos.length) { touch(); close(); toast('사진을 지웠습니다'); return; }
        paint();
        touch();
        const chip = document.querySelector('[data-photo]');
        if (chip) chip.innerHTML = `📷 사진 <span class="pn">${c.photos.length}</span>장 · 눌러서 크게 보기`;
        toast('사진을 지웠습니다');
      };
      el.querySelector('[data-a=close]').onclick = () => close();
      paint();
    }
  });
}

/* ───────── 작성·수정 ───────── */
export function openCounselForm(rec, preset = {}) {
  const isNew = !rec;
  const list = students();
  const c = rec || {
    studentId: preset.studentId || (list[0] && list[0].id) || '',
    date: todayISO() + 'T' + nowHHMM(),
    type: 'parent', summary: '', followups: [], strokes: [], photos: [],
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
    <div class="field"><label>사진 <span class="small" style="font-weight:700;color:var(--t-tx4)">— 여러 장 붙일 수 있어요</span></label>
      <div class="row" style="gap:6px;flex-wrap:wrap">
        <button class="btn sm soft" id="cPhotoAdd" type="button">📷 사진 첨부</button>
        <input type="file" id="cPhotoFile" accept="image/*" multiple hidden>
        <span class="small" style="font-weight:700;color:var(--t-tx4);align-self:center">아이 작품·안내문 사진도 좋아요</span>
      </div>
      <div class="cphotos" id="cPhotoList"></div>
      <div class="cphoto-hint" id="cPhotoHint">목록에는 사진을 펼치지 않고 <b>📷 사진 N장</b> 칩만 보입니다 — 누르면 크게 떼요.</div>
    </div>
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

      /* 📷 사진 첨부 — 고른 사진을 줄여 기록하고, 붙인 사진은 미리보기로 */
      const photos = JSON.parse(JSON.stringify(c.photos || []));       // [{id,name,at}]
      const imgCache = {};                                            // id → dataURL
      const added = new Set();                                        // 새로 붙인 사진 (취소하면 지운다)
      const removed = new Set();                                      // 뺀 사진 (저장하면 지운다)
      const strip = el.querySelector('#cPhotoList');
      const hint = el.querySelector('#cPhotoHint');
      const drawPhotos = () => {
        strip.innerHTML = photos.map(p => `<div class="cphoto${imgCache[p.id] ? '' : ' busy'}" data-pid="${p.id}" title="${esc(p.name || '사진')}">
          ${imgCache[p.id] ? `<img src="${imgCache[p.id]}" alt="${esc(p.name || '상담 사진')}">` : '읽는 중…'}
          <button class="x" data-px="${p.id}" title="이 사진 빼기">✕</button>
        </div>`).join('');
        strip.querySelectorAll('[data-px]').forEach(b => b.onclick = () => {
          const id = b.dataset.px;
          const i = photos.findIndex(x => x.id === id);
          if (i >= 0) photos.splice(i, 1);
          if (added.has(id)) { added.delete(id); photoDelete(id, S.year); } else removed.add(id);
          drawPhotos();
        });
        hint.innerHTML = photos.length
          ? `목록에는 사진을 펼치지 않고 <b>📷 사진 ${photos.length}장</b> 칩만 보입니다 — 누르면 크게 떼요.`
          : '목록에는 사진을 펼치지 않고 <b>📷 사진 N장</b> 칩만 보입니다 — 누르면 크게 떼요.';
      };
      drawPhotos();
      // 이미 붙어 있던 사진 미리보기
      loadPhotos(S.year).then(map => {
        let dirty = false;
        photos.forEach(p => { if (!imgCache[p.id] && map[p.id] && map[p.id].data) { imgCache[p.id] = map[p.id].data; dirty = true; } });
        if (dirty) drawPhotos();
      });
      el.querySelector('#cPhotoAdd').onclick = () => el.querySelector('#cPhotoFile').click();
      el.querySelector('#cPhotoFile').addEventListener('change', async ev => {
        const files = [...(ev.target.files || [])];
        ev.target.value = '';
        if (!files.length) return;
        for (const f of files) {
          try {
            const made = await fileToPhoto(f);
            const id = uid('ph');
            const at = new Date().toISOString();
            const name = String(f.name || '사진').slice(0, 60);
            imgCache[id] = made.data;
            photos.push({ id, name, at });
            added.add(id);
            await photoPut(id, { data: made.data, name, w: made.w, h: made.h, at }, S.year);
            drawPhotos();
          } catch (err) {
            toast(err.message || '사진을 붙이지 못했습니다', 'err');
          }
        }
        drawPhotos();
      });

      el.querySelector('[data-a=cancel]').onclick = () => {
        pad.destroy();
        added.forEach(id => photoDelete(id, S.year));      // 저장하지 않고 닫으면 방금 붙인 사진은 지운다
        close();
      };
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
          const nr = { id: uid('cs'), studentId, date, type, summary, followups, strokes, photos, createdAt: new Date().toISOString() };
          y.counsel.push(nr);
          app.counselId = nr.id;
        } else {
          removed.forEach(id => photoDelete(id, S.year));
          Object.assign(rec, { studentId, date, type, summary, followups, strokes, photos });
          app.counselId = rec.id;
        }
        touch(); close();
        toast('상담 기록을 저장했습니다', 'ok');
      };
    }
  });
}
