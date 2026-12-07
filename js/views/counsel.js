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
    return (s && s.name.includes(q)) || textOf(c).includes(q);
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
                <div class="tx">${esc(textOf(c) || (hwOf(c).length ? '손글씨로 적은 기록' : '요약 없음'))}</div>
                <div class="ft">
                  ${fu.length ? `<span class="tag ${fu.every(f => f.done) ? 'mint' : 'amber'}">후속 할 일 ${fu.filter(f => f.done).length}/${fu.length}</span>` : ''}
                  ${hwOf(c).length ? `<span class="tag blue">손글씨 ${hwOf(c).length}획</span>` : ''}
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
      <div class="cdtext">${esc(textOf(c) || (hwOf(c).length ? '손글씨로 적은 기록 — ✏️ 수정에서 그 노트를 펼쳐 볼 수 있어요.' : '적어 둔 내용이 없습니다'))}</div>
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
    const pad = new PenPad(canvas, { strokes: hwOf(c), readOnly: true, color: PEN_COLORS[0] });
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

/* ══════════════════ ✍️ 작성·수정 — v1.5.4 한 장의 통합 노트 ══════════════════
   메모 v1.5.3 과 같은 '줄노트 한 장'을 상담 기록에도 그대로 쓴다.
   · ⌨️ 글쓰기 — 노트 전체에 타이핑 (이미 그린 손글씨는 그대로 보인다)
   · ✏️ 펜 · 🧽 지우개 — 노트 전체에 손으로 적고 지운다
   · 타이핑한 글은 예전과 같은 summary 칸에 저장해 목록·검색·미리보기가 그대로 읽는다
   · '상담 내용 · 요약' 칸과 따로 있던 손글씨 판은 없앴다 (한 노트에 함께)
   ══════════════════════════════════════════════════════════════ */

/** 상담 기록의 손글씨 획 — strokes 가 원래 칸, 옛 handwriting 칸도 받아 준다 */
function hwOf(c) {
  if (!c) return [];
  if (Array.isArray(c.strokes)) return c.strokes;
  if (Array.isArray(c.handwriting)) return c.handwriting;
  return [];
}

/** 상담 기록의 글 — summary 가 원래 칸, 옛 memoText 칸도 받아 준다 */
function textOf(c) {
  if (!c) return '';
  const t = (c.summary != null && c.summary !== '') ? c.summary : c.memoText;
  return String(t || '');
}

export function openCounselForm(rec, preset = {}) {
  const isNew = !rec;
  const list = students();
  const c = rec || {
    studentId: preset.studentId || (list[0] && list[0].id) || '',
    date: todayISO() + 'T' + nowHHMM(),
    type: 'parent', summary: '', followups: [], strokes: [], photos: [],
  };
  let pad = null;
  let saved = false;
  const addedIds = new Set();          // 새로 붙인 사진 — 저장하지 않고 닫으면 지운다

  openModal({
    key: 'counsel-form',
    title: isNew ? '새 상담 기록' : '상담 기록 수정',
    size: 'consult-full',
    titleHtml: `<div class="cf-top">
      <span class="cf-field"><label class="cf-lb" for="c-student">학생</label>
        <select id="c-student" class="cf-sel">
          ${list.map(s => `<option value="${s.id}" ${s.id === c.studentId ? 'selected' : ''}>${s.num}. ${esc(s.name)}</option>`).join('') || '<option value="">학생 없음</option>'}
        </select></span>
      <span class="cf-field"><label class="cf-lb" for="c-type">구분</label>
        <select id="c-type" class="cf-sel cf-type">
          ${Object.keys(COUNSEL_TYPES).map(k => `<option value="${k}" ${c.type === k ? 'selected' : ''}>${COUNSEL_TYPES[k].ko}</option>`).join('')}
        </select></span>
      <span class="cf-field"><label class="cf-lb" for="c-date">일시</label>
        <input type="datetime-local" id="c-date" class="cf-date" value="${esc(c.date)}"></span>
      <span class="push"></span>
      <button type="button" class="btn sm soft cf-photo" id="cPhotoAdd" title="사진 붙이기"><span>📷 사진 첨부</span><b class="pn" id="cPhotoN" hidden>0</b></button>
      <input type="file" id="cPhotoFile" accept="image/*" multiple hidden>
    </div>
    <div class="cf-photos" id="cPhotoList"></div>`,
    body: `
      <div class="mnote cf-note">
        <div class="mnote-tools" id="cPenTools" role="toolbar" aria-label="노트 도구">
          <button type="button" class="tool on" data-mode="type" aria-pressed="true">⌨️ 글쓰기</button>
          <button type="button" class="tool" data-mode="pen" aria-pressed="false">✏️ 펜</button>
          <button type="button" class="tool" data-mode="eraser" aria-pressed="false">🧽 지우개</button>
          <span class="tb-sep"></span>
          <div class="dots">${PEN_COLORS.slice(0, 3).map((cl, i) => `<button type="button" class="d${i === 0 ? ' sel' : ''}" data-color="${cl}" style="background:${cl}" title="펜 색 ${i + 1}" aria-label="펜 색 ${i + 1}"></button>`).join('')}</div>
          <span class="tb-sep"></span>
          <button type="button" class="tool" id="cUndo" title="마지막 획 지우기">↶ 실행취소</button>
          <button type="button" class="tool" id="cClear" title="손글씨만 모두 지우기">🗑 손글씨 지우기</button>
          <span class="tb-right"><span class="mnote-hint" id="cModeHint"></span></span>
        </div>
        <div class="mnote-sheet" id="cSheet" data-mode="type">
          <canvas id="cPad"></canvas>
          <textarea id="c-note" spellcheck="false" aria-label="상담 내용" placeholder="상담 내용을 여기에 적으세요 — 같은 노트에 타이핑과 손글씨를 함께 남길 수 있어요">${esc(textOf(c))}</textarea>
        </div>
      </div>
      <div class="cf-fu">
        <span class="cf-fu-lb">✅ 후속 할 일</span>
        <div class="cf-fu-list" id="cFuList"></div>
        <div class="cf-fu-add">
          <input type="text" id="cFuInput" placeholder="예: 급식실에 알레르기 명단 전달">
          <button type="button" class="btn sm soft" id="cFuAdd">추가</button>
        </div>
      </div>`,
    footer: `<button class="btn soft" data-a="cancel">취소</button><div class="push"><button class="btn primary" data-a="save">저장</button></div>`,
    onMount: ({ el, close }) => {
      const sheet = el.querySelector('#cSheet');
      const noteEl = el.querySelector('#c-note');
      const hintEl = el.querySelector('#cModeHint');

      /* 손글씨 판 — 메모·오늘 일지와 같은 판을 그대로 쓴다 */
      pad = new PenPad(el.querySelector('#cPad'), {
        strokes: hwOf(c), color: PEN_COLORS[0], tool: 'pen'
      });

      const HINTS = {
        type: '⌨️ 글쓰는 중 — 손글씨는 ✏️ 펜',
        pen: '✏️ 펜 — 글자를 고치려면 ⌨️ 글쓰기',
        eraser: '🧽 지우개 — 문지른 획을 지워요'
      };
      let mode = 'type';
      const setMode = (next) => {
        mode = next === 'pen' || next === 'eraser' ? next : 'type';
        sheet.dataset.mode = mode;
        el.querySelectorAll('#cPenTools [data-mode]').forEach(b => {
          const on = b.dataset.mode === mode;
          b.classList.toggle('on', on);
          b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        if (mode === 'type') {
          pad.setTool('pen');
          noteEl.focus({ preventScroll: true });
          const n = noteEl.value.length;
          try { noteEl.setSelectionRange(n, n); } catch (e) { /* 무시 */ }
        } else {
          pad.setTool(mode);
          noteEl.blur();
        }
        hintEl.textContent = HINTS[mode];
      };

      el.querySelectorAll('#cPenTools [data-mode]').forEach(b => b.onclick = () => setMode(b.dataset.mode));
      el.querySelectorAll('#cPenTools [data-color]').forEach(b => b.onclick = () => {
        pad.setColor(b.dataset.color);
        el.querySelectorAll('#cPenTools [data-color]').forEach(x => x.classList.toggle('sel', x === b));
        setMode('pen');
      });
      el.querySelector('#cUndo').onclick = () => pad.undo();
      el.querySelector('#cClear').onclick = async () => {
        if (pad.isEmpty()) { toast('지울 손글씨가 없습니다'); return; }
        const ok = await confirmDlg(
          '손글씨를 모두 지울까요?<br><span style="color:#8D8878">타이핑한 글은 그대로 남습니다.</span>',
          { ok: '손글씨 지우기', danger: true }
        );
        if (!ok) return;
        pad.clear();
      };
      setMode('type');

      /* ✅ 후속 할 일 — 한 줄 칩으로 (많으면 그 안에서 스크롤) */
      const followups = JSON.parse(JSON.stringify(c.followups || []));
      const fuList = el.querySelector('#cFuList');
      const drawFu = () => {
        fuList.innerHTML = followups.length
          ? followups.map(f => `<span class="cf-fu-chip${f.done ? ' on' : ''}" data-fid="${f.id}">
              <button type="button" class="bx" title="${f.done ? '완료 취소' : '완료'}">${f.done ? '✓' : ''}</button>
              <span class="lb">${esc(f.text)}</span>
              <button type="button" class="del" title="지우기">✕</button>
            </span>`).join('')
          : '<span class="cf-fu-none">아직 없음 — 아래에 적고 [추가]</span>';
        fuList.querySelectorAll('[data-fid]').forEach(chip => {
          const id = chip.dataset.fid;
          chip.querySelector('.bx').onclick = () => {
            const f = followups.find(x => x.id === id);
            if (f) f.done = !f.done;
            drawFu();
          };
          chip.querySelector('.del').onclick = () => {
            const i = followups.findIndex(x => x.id === id);
            if (i >= 0) followups.splice(i, 1);
            drawFu();
          };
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
      el.querySelector('#cFuInput').addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); el.querySelector('#cFuAdd').click(); }
      });

      /* 📷 사진 첨부 — 고른 사진을 줄여 기록하고, 붙인 사진은 작은 미리보기로 */
      const photos = JSON.parse(JSON.stringify(c.photos || []));       // [{id,name,at}]
      const imgCache = {};                                            // id → dataURL
      const removed = new Set();                                      // 뺀 사진 (저장하면 지운다)
      const strip = el.querySelector('#cPhotoList');
      const nBadge = el.querySelector('#cPhotoN');
      const drawPhotos = () => {
        strip.innerHTML = photos.map(p => `<div class="cphoto${imgCache[p.id] ? '' : ' busy'}" data-pid="${p.id}" title="${esc(p.name || '사진')}">
          ${imgCache[p.id] ? `<img src="${imgCache[p.id]}" alt="${esc(p.name || '상담 사진')}">` : '읽는 중…'}
          <button type="button" class="x" data-px="${p.id}" title="이 사진 빼기">✕</button>
        </div>`).join('');
        strip.querySelectorAll('[data-px]').forEach(b => b.onclick = () => {
          const id = b.dataset.px;
          const i = photos.findIndex(x => x.id === id);
          if (i >= 0) photos.splice(i, 1);
          if (addedIds.has(id)) { addedIds.delete(id); photoDelete(id, S.year); } else removed.add(id);
          drawPhotos();
        });
        nBadge.textContent = String(photos.length);
        nBadge.hidden = photos.length === 0;
        el.querySelector('#cPhotoAdd').classList.toggle('has', photos.length > 0);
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
            addedIds.add(id);
            await photoPut(id, { data: made.data, name, w: made.w, h: made.h, at }, S.year);
            drawPhotos();
          } catch (err) {
            toast(err.message || '사진을 붙이지 못했습니다', 'err');
          }
        }
        drawPhotos();
      });

      el.querySelector('[data-a=cancel]').onclick = () => close();
      el.querySelector('[data-a=save]').onclick = () => {
        const studentId = el.querySelector('#c-student').value;
        if (!studentId) { toast('학생을 먼저 등록해 주세요', 'err'); return; }
        const date = el.querySelector('#c-date').value || (todayISO() + 'T' + nowHHMM());
        const type = el.querySelector('#c-type').value;
        const summary = noteEl.value.trim();
        const strokes = pad.getStrokes();
        if (!summary && !strokes.length && !photos.length) {
          toast('상담 내용이나 손글씨를 남겨 주세요', 'err');
          setMode('type');
          return;
        }
        const y = Y();
        if (isNew) {
          const nr = { id: uid('cs'), studentId, date, type, summary, memoText: summary, followups, strokes, photos, createdAt: new Date().toISOString() };
          y.counsel.push(nr);
          app.counselId = nr.id;
        } else {
          removed.forEach(id => photoDelete(id, S.year));
          Object.assign(rec, { studentId, date, type, summary, memoText: summary, followups, strokes, photos });
          app.counselId = rec.id;
        }
        saved = true;
        close();
        touch();
        toast(isNew ? '상담 기록을 저장했습니다' : '상담 기록을 고쳤습니다', 'ok');
      };
    },
    /* 어떤 방식으로 닫히든(Esc · 취소 · 저장) 판을 정리하고, 저장하지 않은 새 사진은 지운다 */
    onClose: () => {
      if (pad) { pad.destroy(); pad = null; }
      if (!saved) addedIds.forEach(id => photoDelete(id, S.year));
    }
  });
}
