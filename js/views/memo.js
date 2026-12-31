/* ══════════════════════════════════════════════════════════════
   views/memo.js — v1.5.3 📝 메모 (상담과 정보 사이)
   · 안쪽 탭(수업 메모 · 업무 메모 · 회의·연수 · 개인 메모 + 탭 추가/이름/삭제)마다
     서로 다른 메모장을 갖는다
   · 한 탭 안에서는 메모 카드가 아래로 이어지며 카드 안에서 스크롤한다
     (제목 · 미니 노트 · 작성일 · 고정/수정/삭제)
   · 카드에는 통합 노트 한 장을 그대로 축소한 '미니 노트'가 보인다 —
     타이핑한 글과 손글씨 획이 편집 창과 같은 좌표 그대로 겹쳐 보인다(v1.5.3)
   · 한 메모에 타이핑과 손글씨를 함께 남길 수 있다 — 손글씨는 오늘 일지·상담과
     같은 판(PenPad)을 그대로 써서 획 그대로 보관한다(handwriting)
   ══════════════════════════════════════════════════════════════ */
import { Y, memoTabs, memosOfTab, addMemoTab, renameMemoTab, deleteMemoTab, touch } from '../store.js';
import { app } from '../runtime.js';
import { esc, uid, isoOf, shortMD } from '../util.js';
import { openModal, toast, onClick, confirmDlg, promptDlg } from '../ui.js';
import { PenPad, PEN_COLORS, penOnlyPref, setPenOnlyPref } from '../pen.js';

function tabs() { return memoTabs(); }

function activeTabId() {
  const list = tabs();
  if (!app.memoTabId || !list.some(t => t.id === app.memoTabId)) app.memoTabId = list[0] ? list[0].id : null;
  return app.memoTabId;
}

function allOfTab() { return memosOfTab(activeTabId()); }

function filtered() {
  const q = String(app.memoQuery || '').trim();
  const list = allOfTab();
  if (!q) return list;
  return list.filter(m => String(m.title || '').includes(q) || String(m.body || '').includes(q));
}

/** 이 메모의 손글씨 획 — v1.5.2 에서는 handwriting 칸에 둔다 */
function hwOf(m) {
  if (!m) return [];
  if (Array.isArray(m.handwriting)) return m.handwriting;
  if (Array.isArray(m.strokes)) return m.strokes;
  return [];
}

/* ══════════════════════════════════════════════════════════════
   v1.5.3 — 미니 노트: 통합 노트 한 장(1088×623)을 카드 너비에 맞춰 통째로 축소
   · 종이·줄은 편집 창과 같은 비율로 그리고, 그 위에
     – 타이핑한 글: 편집 창 textarea 와 같은 글꼴 크기·줄 높이·여백 → 줄 위치가 같다
     – 손글씨 획  : PenPad 가 저장한 0~1 비율 좌표를 SVG 로 그대로 옮긴다
   · 카드 너비가 바뀌면(창 크기·화면 돌리기) scale 만 다시 맞춘다
   ══════════════════════════════════════════════════════════════ */
const NOTE_W = 1088, NOTE_H = 623;   // 1180×820 가로에서 편집 창 노트 한 장의 크기
/* v1.8.4 — 미리보기는 노트 전체를 줄이면 글씨를 알아볼 수 없으므로 좌상단 60% 영역만 확대해 보여 준다.
   가로·세로를 같은 비율로 잘라내 비율(1088:623)은 그대로다. */
const NOTE_CROP = 0.6;
const CROP_W = Math.round(NOTE_W * NOTE_CROP), CROP_H = Math.round(NOTE_H * NOTE_CROP);
const INK_COLOR_OK = /^[#0-9a-zA-Z(),.%\s-]*$/;
let noteRO = null;

function inkColor(c) {
  const v = String(c || PEN_COLORS[0]);
  return INK_COLOR_OK.test(v) ? v : PEN_COLORS[0];
}

/** 저장된 획 → SVG (PenPad 의 그리기 방식 그대로: 점·이차 곡선) */
function inkSVG(strokes) {
  return (Array.isArray(strokes) ? strokes : []).map(s => {
    const pts = Array.isArray(s && s.points) ? s.points.filter(p => p && isFinite(p[0]) && isFinite(p[1])) : [];
    if (!pts.length) return '';
    const w = Math.max(0.9, (Number(s.w) || 4.2 / 900) * NOTE_W) * (s.tool === 'highlighter' ? 2.1 : 1);
    const col = inkColor(s.color);
    const op = s.tool === 'highlighter' ? '0.32' : '1';
    const X = p => (Number(p[0]) * NOTE_W).toFixed(1);
    const Y = p => (Number(p[1]) * NOTE_H).toFixed(1);
    if (pts.length === 1) {
      return `<circle cx="${X(pts[0])}" cy="${Y(pts[0])}" r="${(w / 2).toFixed(1)}" fill="${col}" opacity="${op}"/>`;
    }
    let d = `M${X(pts[0])} ${Y(pts[0])}`;
    for (let i = 1; i < pts.length - 1; i++) {
      const c = pts[i], n = pts[i + 1];
      d += `Q${X(c)} ${Y(c)} ${((Number(c[0]) + Number(n[0])) / 2 * NOTE_W).toFixed(1)} ${((Number(c[1]) + Number(n[1])) / 2 * NOTE_H).toFixed(1)}`;
    }
    const last = pts[pts.length - 1];
    d += `L${X(last)} ${Y(last)}`;
    return `<path d="${d}" fill="none" stroke="${col}" stroke-width="${w.toFixed(1)}" stroke-linecap="round" stroke-linejoin="round" opacity="${op}"/>`;
  }).join('');
}

function noteHTML(m) {
  const strokes = hwOf(m);
  const body = String(m.body || '');
  /* 손글씨만 있는 메모에는 아무 글자도 넣지 않는다 — 노트에 적힌 그대로만 보이게 */
  const inside = body ? esc(body) : (strokes.length ? '' : '<span class="mc-note-none">내용 없음</span>');
  return `<div class="mc-note" aria-hidden="true">
    <div class="mc-note-page"><div class="mc-note-text">${inside}</div></div>
    ${strokes.length ? `<svg class="mc-note-ink" viewBox="0 0 ${CROP_W} ${CROP_H}" preserveAspectRatio="none" focusable="false">${inkSVG(strokes)}</svg>` : ''}
  </div>`;
}

/** 카드마다 노트 한 장을 카드 너비에 맞춰 축소 */
function fitNoteCards(root) {
  const boxes = [...root.querySelectorAll('.mc-note')];
  if (!boxes.length) { if (noteRO) { noteRO.disconnect(); noteRO = null; } return; }
  const apply = () => {
    for (const box of boxes) {
      const page = box.firstElementChild;
      if (!page) continue;
      const w = box.getBoundingClientRect().width;
      if (w > 0) page.style.transform = `scale(${(w / CROP_W).toFixed(5)})`;   // v1.8.4 — 좌상단 60% 크롭 확대
    }
  };
  apply();
  requestAnimationFrame(apply);          // 격자 너비가 정해진 다음 한 번 더
  if (noteRO) noteRO.disconnect();
  noteRO = new ResizeObserver(apply);
  const first = boxes[0].closest('.memo-cards');
  if (first) noteRO.observe(first);
  else { noteRO.disconnect(); noteRO = null; }
}

export function renderMemo(root) {
  const tabId = activeTabId();
  const list = filtered();
  const total = allOfTab().length;
  const tab = tabs().find(t => t.id === tabId) || { name: '메모' };
  root.innerHTML = `
    <div class="view memoview">
      <div class="daybar">
        <div class="datetitle">📝 메모</div>
        <span class="wd">탭마다 다른 메모장 · ${esc(tab.name)} ${total}개</span>
        <div class="push"></div>
        <input type="text" id="mq" value="${esc(app.memoQuery || '')}" placeholder="이 탭에서 찾기 (제목·내용)" class="memoq">
        <button class="btn primary" data-newmemo="1">+ 메모 추가</button>
      </div>
      <section class="card memocard">
        <div class="ctabbar">
          <div class="ctabs" role="tablist" aria-label="메모 탭">
            ${tabs().map(t => `<button class="ctab ${t.id === tabId ? 'on' : ''}" data-mtab="${t.id}" role="tab">${esc(t.name)}</button>`).join('')}
            <button class="ctab add" data-addtab="1" title="메모 탭 추가">+ 새 탭</button>
          </div>
          <div class="push"></div>
          <button class="ctabtool" data-renametab="1" title="이 탭 이름 바꾸기">✏️</button>
          <button class="ctabtool" data-deltab="1" title="이 탭 지우기">✕</button>
        </div>
        <div class="card-bd memo-bd">
          ${list.length ? `<div class="memo-cards">${list.map(cardHTML).join('')}</div>` : emptyHTML(!!String(app.memoQuery || '').trim())}
        </div>
        <div class="card-ft">메모는 <b>이 학년도</b>에 쌓입니다 · 📌 를 누르면 맨 위에 고정 · 카드는 노트 <b>왼쪽 위를 확대</b>해 보여 주는 미니 노트 — 눌러서 펼쳐 고쳐요</div>
      </section>
    </div>`;
  wire(root);
  fitNoteCards(root);
}

function emptyHTML(searched) {
  return `<div class="memo-empty">
    <div style="font-size:30px">🗒️</div>
    <div style="font-weight:800;margin-top:6px">${searched ? '찾는 메모가 없습니다' : '이 탭에는 아직 메모가 없습니다'}</div>
    <div class="small" style="margin-top:4px">${searched ? '다른 낱말로 찾아보거나 [+ 메모 추가] 로 새로 적을 수 있어요.' : '수업 준비·업무·회의에서 떠오른 것을 [+ 메모 추가] 로 적어 두세요.'}</div>
    ${searched ? '' : '<div class="row" style="justify-content:center;margin-top:12px"><button class="btn primary" data-newmemo="1">+ 메모 추가</button></div>'}
  </div>`;
}

function cardHTML(m) {
  const when = m.updatedAt || m.createdAt || '';
  const edited = m.updatedAt && m.createdAt && String(m.updatedAt).slice(0, 16) !== String(m.createdAt).slice(0, 16);
  const hw = hwOf(m).length;
  return `<article class="mc${m.pinned ? ' pinned' : ''}" data-mid="${m.id}" title="눌러서 고치기">
    <div class="mc-hd">
      ${m.title ? `<h3>${esc(m.title)}</h3>` : '<h3 class="untitled">제목 없음</h3>'}
      <button class="mc-pin${m.pinned ? ' on' : ''}" data-pin="${m.id}" title="${m.pinned ? '고정 풀기' : '맨 위에 고정'}" aria-pressed="${m.pinned ? 'true' : 'false'}">📌</button>
    </div>
    ${noteHTML(m)}
    <div class="mc-ft">
      <span class="mc-when">${when ? esc(shortMD(isoOf(new Date(when)))) + (edited ? ' 고침' : '') : ''}</span>
      ${hw ? `<button class="mchw" data-hw="${m.id}" title="손글씨 ${hw}획 — 눌러서 보고 이어 쓸 수 있어요">✏️ 손글씨</button>` : ''}
      <span class="push"></span>
      <button class="mc-tool" data-edit="${m.id}" title="고치기">✏️</button>
      <button class="mc-tool del" data-del="${m.id}" title="지우기">🗑</button>
    </div>
  </article>`;
}

function wire(root) {
  onClick(root, '[data-mtab]', (e, b) => { app.memoTabId = b.dataset.mtab; app.memoQuery = ''; app.render(); });
  onClick(root, '[data-newmemo]', () => openMemoForm(null, activeTabId()));
  onClick(root, '[data-edit]', (e, b) => { e.stopPropagation(); openMemoForm(Y().memos.find(m => m.id === b.dataset.edit), activeTabId()); });
  onClick(root, '[data-hw]', (e, b) => { e.stopPropagation(); openMemoForm(Y().memos.find(m => m.id === b.dataset.hw), activeTabId()); });
  onClick(root, '[data-pin]', (e, b) => {
    e.stopPropagation();
    const m = Y().memos.find(x => x.id === b.dataset.pin);
    if (!m) return;
    m.pinned = !m.pinned;
    m.updatedAt = m.updatedAt || new Date().toISOString();
    touch();
    toast(m.pinned ? '메모를 위에 고정했습니다' : '고정을 풀었습니다');
  });
  onClick(root, '[data-del]', async (e, b) => {
    e.stopPropagation();
    const m = Y().memos.find(x => x.id === b.dataset.del);
    if (!m) return;
    if (!(await confirmDlg('이 메모를 지울까요?<br><span style="color:#8D8878">손글씨로 적은 것도 함께 지워집니다.</span>', { ok: '삭제', danger: true }))) return;
    Y().memos = Y().memos.filter(x => x.id !== m.id);
    touch();
    toast('메모를 지웠습니다');
  });
  // 카드를 눌러도 고치기 (안쪽 버튼은 위에서 먼저 처리)
  root.querySelectorAll('.mc[data-mid]').forEach(el => el.addEventListener('click', ev => {
    if (ev.target.closest('button')) return;
    openMemoForm(Y().memos.find(m => m.id === el.dataset.mid), activeTabId());
  }));

  onClick(root, '[data-addtab]', async () => {
    const name = await promptDlg({ title: '메모 탭 추가', label: '탭 이름', placeholder: '예: 12월 학급 운영' });
    if (!name) return;
    const t = addMemoTab(name);
    app.memoTabId = t.id;
    touch();
    toast(`「${t.name}」 탭을 만들었습니다`, 'ok');
  });
  onClick(root, '[data-renametab]', async () => {
    const cur = tabs().find(t => t.id === activeTabId());
    if (!cur) return;
    const name = await promptDlg({ title: '탭 이름 바꾸기', label: '탭 이름', value: cur.name });
    if (!name) return;
    renameMemoTab(cur.id, name);
    touch();
    toast('탭 이름을 바꿨습니다', 'ok');
  });
  onClick(root, '[data-deltab]', async () => {
    const cur = tabs().find(t => t.id === activeTabId());
    if (!cur) return;
    const n = memosOfTab(cur.id).length;
    const ok = await confirmDlg(
      `「${esc(cur.name)}」 탭을 지울까요?${n ? `<br><span style="color:#8D8878">이 탭의 메모 <b>${n}개</b>도 함께 지워집니다.</span>` : ''}`,
      { ok: '탭 지우기', danger: true }
    );
    if (!ok) return;
    deleteMemoTab(cur.id);
    app.memoTabId = tabs()[0] ? tabs()[0].id : null;
    touch();
    toast('탭을 지웠습니다');
  });

  const q = root.querySelector('#mq');
  if (q) {
    q.addEventListener('input', () => {
      app.memoQuery = q.value;
      clearTimeout(q._t);
      q._t = setTimeout(() => {
        const v = q.value;
        app.render();
        const n = document.querySelector('#mq');
        if (n) { n.focus(); n.setSelectionRange(v.length, v.length); }
      }, 320);
    });
  }
}

/* ───────── 작성·수정 — v1.5.3 한 장의 통합 노트 ─────────
   화면을 거의 다 채우는 편집 창 안에 '줄노트' 한 장을 두고,
   그 위에 textarea(투명)와 PenPad 캔버스를 겹쳐 놓는다.
   · ⌨️ 글쓰기 — 캔버스는 pointer-events:none(그린 손글씨는 그대로 보인다)
                  textarea 로 노트 전체에 타이핑
   · ✏️ 펜 · 🧽 지우개 — textarea 는 pointer-events:none,
                  캔버스가 노트 전체에서 입력을 받는다
   ═══════════════════════════════════════════════════════════ */
function openMemoForm(memo, tabId) {
  const isNew = !memo;
  const m = memo || { title: '', body: '', handwriting: [], pinned: false };
  const strokes0 = hwOf(m);
  const curTab = isNew ? tabId : (m.tabId || tabId);
  const tabsNow = tabs().find(t => t.id === curTab) || tabs()[0] || { id: '', name: '메모' };
  let pad = null;
  let penOnly0 = penOnlyPref();       // v1.8.1 — 🖐 펜 전용 기본 ON · 기기에 기억

  openModal({
    key: 'memo-form',
    title: isNew ? '새 메모' : '메모 고치기',
    size: 'memo-full',
    titleHtml: `<div class="mf-top">
      <input type="text" id="mm-title" class="mf-title" value="${esc(m.title || '')}" placeholder="제목 (없어도 돼요)" aria-label="메모 제목">
      <select id="mm-tab" class="mf-tab" aria-label="메모장 탭">
        ${tabs().map(t => `<option value="${t.id}" ${t.id === tabsNow.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
      </select>
      <button type="button" class="mf-pin${m.pinned ? ' on' : ''}" id="mm-pin" aria-pressed="${m.pinned ? 'true' : 'false'}" title="맨 위에 고정">📌<span>고정</span></button>
      <span class="push"></span>
      <button type="button" class="btn soft mf-btn" data-a="cancel">취소</button>
      <button type="button" class="btn primary mf-btn" data-a="save">저장</button>
    </div>`,
    body: `
      <div class="mnote">
        <div class="mnote-tools" id="mPenTools" role="toolbar" aria-label="노트 도구">
          <button type="button" class="tool on" data-mode="type" aria-pressed="true">⌨️ 글쓰기</button>
          <button type="button" class="tool" data-mode="pen" aria-pressed="false">✏️ 펜</button>
          <button type="button" class="tool" data-mode="eraser" aria-pressed="false">🧽 지우개</button>
          <span class="tb-sep"></span>
          <div class="dots">${PEN_COLORS.slice(0, 3).map((cl, i) => `<button type="button" class="d${i === 0 ? ' sel' : ''}" data-color="${cl}" style="background:${cl}" title="펜 색 ${i + 1}" aria-label="펜 색 ${i + 1}"></button>`).join('')}</div>
          <span class="tb-sep"></span>
          <button type="button" class="tool" id="mPenOnly" title="펜만 받고 손바닥 터치는 무시합니다" aria-pressed="false">🖐 펜 전용</button>
          <span class="tb-sep"></span>
          <button type="button" class="tool" id="mUndo" title="마지막 획 지우기">↶ 실행취소</button>
          <button type="button" class="tool" id="mClear" title="손글씨만 모두 지우기">🗑 손글씨 지우기</button>
          <span class="tb-right"><span class="mnote-hint" id="mModeHint"></span></span>
        </div>
        <div class="mnote-sheet" id="mSheet" data-mode="type">
          <canvas id="mPad"></canvas>
          <textarea id="mm-body" spellcheck="false" aria-label="메모 내용" placeholder="여기에 바로 적으세요 — 같은 노트에 타이핑과 손글씨를 함께 남길 수 있어요">${esc(m.body || '')}</textarea>
        </div>
      </div>`,
    onMount: ({ el, close }) => {
      const sheet = el.querySelector('#mSheet');
      const bodyEl = el.querySelector('#mm-body');
      const titleEl = el.querySelector('#mm-title');
      const hintEl = el.querySelector('#mModeHint');
      const pinBtn = el.querySelector('#mm-pin');

      /* 손글씨 판 — 오늘 일지·상담과 같은 판을 그대로 쓴다 (v1.8.0 자동 팜 리젝션 포함) */
      pad = new PenPad(el.querySelector('#mPad'), {
        strokes: strokes0, color: PEN_COLORS[0], tool: 'pen', penOnly: penOnly0
      });
      const po = el.querySelector('#mPenOnly');
      if (po) {
        po.classList.toggle('on', penOnly0);
        po.setAttribute('aria-pressed', penOnly0 ? 'true' : 'false');
        po.onclick = () => {
          penOnly0 = !penOnly0;
          setPenOnlyPref(penOnly0);
          pad.setPenOnly(penOnly0);
          po.classList.toggle('on', penOnly0);
          po.setAttribute('aria-pressed', penOnly0 ? 'true' : 'false');
          toast(penOnly0 ? '펜 전용 — 손바닥 터치는 무시합니다' : '펜 전용 해제 — 손으로도 그려집니다');
        };
      }

      const HINTS = {
        type: '⌨️ 글쓰는 중 — 손글씨는 ✏️ 펜',
        pen: '✏️ 펜 — 글자를 고치려면 ⌨️ 글쓰기',
        eraser: '🧽 지우개 — 문지른 획을 지워요'
      };
      let mode = 'type';
      const setMode = (next) => {
        mode = next === 'pen' || next === 'eraser' ? next : 'type';
        sheet.dataset.mode = mode;
        el.querySelectorAll('#mPenTools [data-mode]').forEach(b => {
          const on = b.dataset.mode === mode;
          b.classList.toggle('on', on);
          b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        if (mode === 'type') {
          pad.setTool('pen');
          bodyEl.focus({ preventScroll: true });
          const n = bodyEl.value.length;
          try { bodyEl.setSelectionRange(n, n); } catch (e) { /* 무시 */ }
        } else {
          pad.setTool(mode);
          bodyEl.blur();
        }
        hintEl.textContent = HINTS[mode];
      };

      el.querySelectorAll('#mPenTools [data-mode]').forEach(b => b.onclick = () => setMode(b.dataset.mode));
      el.querySelectorAll('#mPenTools [data-color]').forEach(b => b.onclick = () => {
        pad.setColor(b.dataset.color);
        el.querySelectorAll('#mPenTools [data-color]').forEach(x => x.classList.toggle('sel', x === b));
        setMode('pen');
      });
      el.querySelector('#mUndo').onclick = () => pad.undo();
      el.querySelector('#mClear').onclick = async () => {
        if (pad.isEmpty()) { toast('지울 손글씨가 없습니다'); return; }
        const ok = await confirmDlg(
          '손글씨를 모두 지울까요?<br><span style="color:#8D8878">타이핑한 글은 그대로 남습니다.</span>',
          { ok: '손글씨 지우기', danger: true }
        );
        if (!ok) return;
        pad.clear();
      };
      pinBtn.onclick = () => {
        const on = pinBtn.classList.toggle('on');
        pinBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
      };

      titleEl.addEventListener('keydown', e => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        setMode('type');
      });
      setMode('type');

      el.querySelector('[data-a=cancel]').onclick = () => close();
      el.querySelector('[data-a=save]').onclick = () => {
        const t = titleEl.value.trim();
        const text = bodyEl.value.trim();
        const tab = el.querySelector('#mm-tab').value;
        const pinned = pinBtn.classList.contains('on');
        const handwriting = pad.getStrokes();
        if (!t && !text && !handwriting.length) {
          toast('제목·내용이나 손글씨를 남겨 주세요', 'err');
          setMode('type');
          return;
        }
        const now = new Date().toISOString();
        if (isNew) {
          Y().memos.push({ id: uid('mm'), tabId: tab, title: t, body: text, handwriting, pinned, createdAt: now, updatedAt: now });
        } else {
          Object.assign(memo, { tabId: tab, title: t, body: text, handwriting, pinned, updatedAt: now });
        }
        app.memoTabId = tab;
        close();
        touch();
        toast(isNew ? '메모를 저장했습니다' : '메모를 고쳤습니다', 'ok');
      };
    },
    /* 어떤 방식으로 닫히든(Esc · 취소 · 저장) 판을 정리한다 */
    onClose: () => { if (pad) { pad.destroy(); pad = null; } }
  });
}
