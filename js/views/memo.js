/* ══════════════════════════════════════════════════════════════
   views/memo.js — v1.5.2 📝 메모 (상담과 정보 사이)
   · 안쪽 탭(수업 메모 · 업무 메모 · 회의·연수 · 개인 메모 + 탭 추가/이름/삭제)마다
     서로 다른 메모장을 갖는다
   · 한 탭 안에서는 메모 카드가 아래로 이어지며 카드 안에서 스크롤한다
     (제목 · 내용 · 작성일 · 고정/수정/삭제)
   · 한 메모에 타이핑과 손글씨를 함께 남길 수 있다 — 손글씨는 오늘 일지·상담과
     같은 판(PenPad)을 그대로 써서 획 그대로 보관한다(handwriting)
   ══════════════════════════════════════════════════════════════ */
import { Y, memoTabs, memosOfTab, addMemoTab, renameMemoTab, deleteMemoTab, touch } from '../store.js';
import { app } from '../runtime.js';
import { esc, uid, isoOf, shortMD } from '../util.js';
import { openModal, toast, onClick, confirmDlg, promptDlg } from '../ui.js';
import { PenPad, PEN_COLORS } from '../pen.js';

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
        <div class="card-ft">메모는 <b>이 학년도</b>에 쌓입니다 · 📌 를 누르면 맨 위에 고정 · 카드를 눌러 고쳐요 · 한 메모에 타이핑과 손글씨를 함께 남길 수 있어요</div>
      </section>
    </div>`;
  wire(root);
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
  const bodyEmpty = !m.body;
  return `<article class="mc${m.pinned ? ' pinned' : ''}" data-mid="${m.id}" title="눌러서 고치기">
    <div class="mc-hd">
      ${m.title ? `<h3>${esc(m.title)}</h3>` : '<h3 class="untitled">제목 없음</h3>'}
      <button class="mc-pin${m.pinned ? ' on' : ''}" data-pin="${m.id}" title="${m.pinned ? '고정 풀기' : '맨 위에 고정'}" aria-pressed="${m.pinned ? 'true' : 'false'}">📌</button>
    </div>
    <div class="mc-bd">${bodyEmpty ? `<span class="mc-noBody">${hw ? '손글씨로 적어 둔 메모' : '내용 없음'}</span>` : esc(m.body)}</div>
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

/* ───────── 작성·수정 (타이핑 + 손글씨) ───────── */
function openMemoForm(memo, tabId) {
  const isNew = !memo;
  const m = memo || { title: '', body: '', handwriting: [] };
  const strokes0 = hwOf(m);
  const tabsNow = tabs().find(t => t.id === tabId) || tabs()[0] || { id: '', name: '메모' };
  openModal({
    title: isNew ? '새 메모' : '메모 고치기',
    sub: tabsNow.name,
    size: '', key: 'memo-form',
    body: `
      <div class="field"><label>제목</label><input type="text" id="mm-title" value="${esc(m.title || '')}" placeholder="예: 4교시 체육 — 강당 사용"></div>
      <div class="field"><label>내용</label><textarea id="mm-body" rows="7" placeholder="수업 준비, 학급 운영, 회의에서 나온 일…">${esc(m.body || '')}</textarea></div>
      <div class="field"><label>손글씨 <span class="small" style="font-weight:700;color:var(--t-tx4)">— 위에 타이핑하거나, 여기에 손으로 적거나, 둘 다 해도 됩니다</span></label>
        <div class="toolbar" style="padding:0 0 6px" id="mPenTools">
          <button class="tool on" data-tool="pen">✏️ 펜</button>
          <button class="tool" data-tool="eraser">🧽 지우개</button>
          <span class="tb-sep"></span>
          <div class="dots">${PEN_COLORS.slice(0, 3).map((cl, i) => `<button class="d ${i === 0 ? 'sel' : ''}" data-color="${cl}" style="background:${cl}"></button>`).join('')}</div>
          <span class="tb-right">
            <button class="tool" id="mUndo" title="마지막 획 지우기">↶ 실행취소</button>
            <button class="tool" id="mClear" title="손글씨 모두 지우기">🗑 전체 지우기</button>
          </span>
        </div>
        <div class="padwrap" style="margin:0;min-height:190px"><canvas id="mPad"></canvas></div>
      </div>
      <div class="field"><label>메모장</label><select id="mm-tab">
        ${tabs().map(t => `<option value="${t.id}" ${t.id === (isNew ? tabsNow.id : (m.tabId || tabsNow.id)) ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
      </select></div>
      <label class="checkline" style="margin:2px 0 0;font-size:12px"><input type="checkbox" id="mm-pin" ${m.pinned ? 'checked' : ''}> 위에 고정</label>`,
    footer: `<button class="btn soft" data-a="cancel">취소</button><div class="push"></div><button class="btn primary" data-a="save">저장</button>`,
    onMount: ({ el, close }) => {
      const title = el.querySelector('#mm-title');
      setTimeout(() => title.focus(), 40);

      /* 손글씨 판 — 오늘 일지·상담과 같은 판을 그대로 쓴다 */
      const pad = new PenPad(el.querySelector('#mPad'), {
        strokes: strokes0, color: PEN_COLORS[0]
      });
      el.querySelectorAll('#mPenTools [data-tool]').forEach(b => b.onclick = () => {
        pad.setTool(b.dataset.tool);
        el.querySelectorAll('#mPenTools [data-tool]').forEach(x => x.classList.toggle('on', x === b));
      });
      el.querySelectorAll('#mPenTools [data-color]').forEach(b => b.onclick = () => {
        pad.setColor(b.dataset.color);
        pad.setTool('pen');
        el.querySelectorAll('#mPenTools [data-tool]').forEach(x => x.classList.toggle('on', x.dataset.tool === 'pen'));
        el.querySelectorAll('#mPenTools [data-color]').forEach(x => x.classList.toggle('sel', x === b));
      });
      el.querySelector('#mUndo').onclick = () => pad.undo();
      el.querySelector('#mClear').onclick = () => pad.clear();

      el.querySelector('[data-a=cancel]').onclick = () => { pad.destroy(); close(); };
      el.querySelector('[data-a=save]').onclick = () => {
        const t = title.value.trim();
        const body = el.querySelector('#mm-body').value.trim();
        const tab = el.querySelector('#mm-tab').value;
        const pinned = el.querySelector('#mm-pin').checked;
        const handwriting = pad.getStrokes();
        if (!t && !body && !handwriting.length) { toast('제목·내용이나 손글씨를 남겨 주세요', 'err'); return; }
        pad.destroy();
        const now = new Date().toISOString();
        if (isNew) {
          Y().memos.push({ id: uid('mm'), tabId: tab, title: t, body, handwriting, pinned, createdAt: now, updatedAt: now });
        } else {
          Object.assign(memo, { tabId: tab, title: t, body, handwriting, pinned, updatedAt: now });
        }
        app.memoTabId = tab;
        close();
        touch();
        toast(isNew ? '메모를 저장했습니다' : '메모를 고쳤습니다', 'ok');
      };
    }
  });
}
