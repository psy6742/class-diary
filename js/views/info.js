/* ══════════════════════════════════════════════════════════════
   views/info.js — ⑦ 정보
   · 교실 비밀번호 · 학교 계정을 한 화면에서
   · 값은 기본으로 가려 두고 👁 로 잠깐 보기 (화면을 닫으면 다시 가림)
   v1.7.1 — 정보 안 서브탭 3개: 🔐 비밀번호·계정 · 📋 안내 문구 · 🪑 자리배치도
     · '기타' 칸은 없앴다 (교실 · 학교 계정 두 칸만)
     · 안내 문구: 왼쪽 목록(5종 + 추가 문구) · 오른쪽 본문 카드(✎·🗑 · 안내 문구 복사)
       위에 슬림 한 줄 — [ 학생 고르기 ▾ ] + [ 이름 직접 입력 ] (명단에서 고르면 성을 떼고 넣는다)
   ══════════════════════════════════════════════════════════════ */
import { Y, infos, addInfo, removeInfo, reorderInfoGroup, touch, students, studentById, bookmarks, addBookmark, removeBookmark, reorderBookmarks, reorderBookmarksInTab, bookmarkTabs, addBookmarkTab, renameBookmarkTab, removeBookmarkTab, moveBookmarkTab } from '../store.js';
import { app } from '../runtime.js';
import { esc } from '../util.js';
import { openModal, toast, onClick, confirmDlg, copyText, promptDlg } from '../ui.js';
import { attachInfoReorder, DRAG_ICON } from '../info-reorder.js';
import { seatingHTML, wireSeating } from './seating.js';
import {
  NOTICE_META, allNoticeTemplates, templateBody, templateTitle, saveNoticeTemplate,
  addNoticeTemplate, removeNoticeTemplate, resetNoticeTemplate, withName, legalNotice, stripSurname,
} from '../notice.js';

const GROUPS = ['교실', '학교 계정'];     // v1.7.1 — '기타' 칸 없앰

/* 안내 문구 화면 상태 (탭을 오가도 유지) */
const N = { key: '', selStudentId: '', given: '' };

export function renderInfo(root) {
  // v1.4.2 — 정보 안에 '자리배치도' 서브탭, v1.7.1 — '안내 문구' 서브탭이 그 사이에
  const iv = app.infoView || 'info';
  if (iv === 'seat') {
    root.innerHTML = seatingHTML();
    wireSeating(root);
    onClick(root, '[data-iv]', (e, b) => { app.infoView = b.dataset.iv; app.render(); });
    return;
  }
  if (iv === 'notice') { renderNotice(root); return; }
  if (iv === 'bookmark') { renderBookmarks(root); return; }

  const list = infos();
  const masked = it => '••••••';
  root.innerHTML = `
    <div class="view v13info">
      <div class="daybar">
        <div class="seg" id="infoSeg">
          <button data-iv="info" class="on">🔐 비밀번호·계정</button>
          <button data-iv="notice">📋 안내 문구</button>
          <button data-iv="seat">🪑 자리배치도</button>
          <button data-iv="bookmark">⭐ 즐겨찾기</button>
        </div>
        <div class="push"></div>
        <span class="meta">${list.length}개 항목 · 이 기기에만 저장</span>
        <button class="btn primary" data-newinfo="1">+ 새 항목</button>
      </div>
      <div class="grid-info">
        ${GROUPS.map(g => infoCard(g, list.filter(x => (x.group || '교실') === g), masked)).join('')}
      </div>
    </div>`;
  wire(root);
  onClick(root, '[data-iv]', (e, b) => { app.infoView = b.dataset.iv; app.render(); });
}

/* ══════════════════ v1.7.1 📋 안내 문구 (별도 서브탭) ══════════════════ */
/** 목록에 보여 줄 한 줄 미리보기 — <제목> 줄은 건너뛰고 첫 내용 줄 */
function firstLine(body) {
  const lines = String(body || '').split('\n').map(x => x.trim()).filter(Boolean);
  const line = lines.find(x => !/^<.*>$/.test(x)) || lines[0];
  return line || '빈 문구';
}

/** 이름이 들어가는 문구(학교안전공제회·법정감염병)에 성을 뗀 이름을 넣는다. 비면 자리표시 그대로 */
function templateText(key, given) {
  const g = String(given || '').trim();
  if (key === 'safety') return withName(templateBody('safety'), g);
  if (key === 'legal') return legalNotice({ name: g });
  return templateBody(key);
}
function templateHint(key) {
  if (key === 'safety') return 'OO의 자리에 학생 이름이 받침에 맞게 들어가요 · 비우면 OO의 그대로';
  if (key === 'legal') return 'OO의 자리에 학생 이름이 받침에 맞게 들어가요 · 비우면 OO의 그대로';
  if (key === 'field') return '체험학습 기간·목적지·누적 사용 기간은 출결의 출석인정 팝업에서 채워요';
  if (key === 'wedding' || key === 'funeral') return '날짜·사유는 출결의 출석인정 팝업에서 넣으면 문구가 바로 바뀌어요';
  return '직접 적은 안내 문구 · 자유롭게 고쳐서 복사하세요';
}

function renderNotice(root) {
  const tpls = allNoticeTemplates();
  if (!tpls.some(t => t.key === N.key)) N.key = tpls.length ? tpls[0].key : '';
  const cur = tpls.find(t => t.key === N.key) || null;
  const body = cur ? templateText(cur.key, N.given) : '';
  const list = students();

  root.innerHTML = `
    <div class="view v13info noticeview">
      <div class="daybar">
        <div class="seg" id="infoSeg">
          <button data-iv="info">🔐 비밀번호·계정</button>
          <button data-iv="notice" class="on">📋 안내 문구</button>
          <button data-iv="seat">🪑 자리배치도</button>
          <button data-iv="bookmark">⭐ 즐겨찾기</button>
        </div>
        <div class="push"></div>
      </div>

      <section class="card ntc-page" id="noticePage">
        <div class="ntc-slim">
          <span class="ntc-lb">👤 학생</span>
          <select id="ntStudent" class="ntc-sel" aria-label="학생 고르기">
            <option value="">학생 고르기</option>
            ${list.map(s => `<option value="${esc(s.id)}" ${N.selStudentId === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
          </select>
          <input id="ntName" class="ntc-in" type="text" value="${esc(N.given)}" placeholder="이름 직접 입력 (예: 보연)" autocomplete="off" aria-label="이름 직접 입력">
          <span class="ntc-hint">OO(이) 자리에 이름이 받침에 맞게 들어가요 · 비우면 OO(이) 그대로</span>
        </div>

        ${cur ? `<div class="ntc-cols">
          <aside class="ntc-list" id="ntcList">
            <div class="ntc-list-hd"><b>📋 안내 문구</b><span>${tpls.length}개</span><span class="push"></span><button type="button" class="btn sm primary" data-ntadd="1">+ 문구 추가</button></div>
            <div class="ntc-items">
              ${tpls.map(t => `<button type="button" class="ntc-item ${t.key === cur.key ? 'on' : ''}" data-ntsel="${esc(t.key)}">
                <span class="ntc-t">${esc(t.title)}</span>
                <span class="ntc-s"><i class="ntc-badge ${t.cls}">${esc(t.badge)}</i> ${esc(firstLine(t.body))}</span>
              </button>`).join('')}
            </div>
          </aside>
          <section class="ntc-body">
            <div class="ntc-bhd">
              <h3>${esc(cur.title)}</h3>
              <span class="ntc-badge ${cur.cls}">${esc(cur.badge)}</span>
              <span class="push"></span>
              <button type="button" class="ntc-ib" data-ntedit="${esc(cur.key)}" title="문구 고치기" aria-label="문구 고치기">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19.5 8.5a2.1 2.1 0 0 0-3-3L5 17v3z"/><path d="M14.5 6.5l3 3"/></svg>
              </button>
              <button type="button" class="ntc-ib danger" data-ntdel="${esc(cur.key)}" title="문구 지우기" aria-label="문구 지우기">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16"/><path d="M9 7V4.5h6V7"/><path d="M6.5 7l.9 12.5h9.2L17.5 7"/><path d="M10 11v5.5M14 11v5.5"/></svg>
              </button>
            </div>
            <pre class="ntc-tx" id="ntcTx">${esc(body)}</pre>
            <div class="ntc-bft">
              <span class="ntc-hint2" id="ntcHint">${esc(templateHint(cur.key))}</span>
              <span class="push"></span>
              <button type="button" class="btn primary" data-ntcopy="${esc(cur.key)}">📋 안내 문구 복사</button>
            </div>
          </section>
        </div>` : `<div class="empty" style="padding:22px 0">문구가 없습니다 · [+ 문구 추가]</div>`}
      </section>
    </div>`;

  wireNotice(root);
  onClick(root, '[data-iv]', (e, b) => { app.infoView = b.dataset.iv; app.render(); });
}

function paintNoticeBody() {
  const cur = allNoticeTemplates().find(t => t.key === N.key);
  const tx = document.getElementById('ntcTx');
  if (!cur || !tx) return;
  tx.textContent = templateText(cur.key, N.given);
}

function wireNotice(root) {
  const sel = root.querySelector('#ntStudent');
  const inp = root.querySelector('#ntName');
  if (sel) sel.onchange = () => {
    const s = studentById(sel.value);
    N.selStudentId = s ? s.id : '';
    if (s) { N.given = stripSurname(s.name); if (inp) inp.value = N.given; }
    paintNoticeBody();
  };
  if (inp) inp.addEventListener('input', () => {
    N.given = inp.value.trim();
    if (N.selStudentId) {                       // 직접 고친 이름은 더 이상 명단에서 고른 것이 아니다
      const s = studentById(N.selStudentId);
      if (!s || stripSurname(s.name) !== N.given) { N.selStudentId = ''; if (sel) sel.value = ''; }
    }
    paintNoticeBody();
  });

  onClick(root, '[data-ntsel]', (e, b) => {
    N.key = b.dataset.ntsel;
    app.render();
  });
  onClick(root, '[data-ntadd]', () => openNoticeEditor(null));
  onClick(root, '[data-ntedit]', (e, b) => openNoticeEditor(b.dataset.ntedit));
  onClick(root, '[data-ntdel]', async (e, b) => {
    const key = b.dataset.ntdel;
    const meta = NOTICE_META[key];
    const custom = String(key).startsWith('custom:');
    const msg = custom
      ? '이 안내 문구를 지울까요?'
      : `<b>${esc(templateTitle(key))}</b> 기본 문구를 지울까요?<br><span class="small">목록에서 빠집니다. 고친 내용이 있었다면 함께 사라집니다.</span>`;
    if (!(await confirmDlg(msg, { ok: '지우기', danger: true }))) return;
    removeNoticeTemplate(key);
    touch({ silent: true });
    app.render();
    toast(custom ? '안내 문구를 지웠어요' : `${meta ? meta.label : ''} 문구를 목록에서 뺐어요`);
  });
  onClick(root, '[data-ntcopy]', async (e, b) => {
    const key = b.dataset.ntcopy;
    const cur = allNoticeTemplates().find(t => t.key === key);
    const ok = await copyText(templateText(key, N.given));
    toast(ok ? `복사했어요 · ${cur ? cur.label : '안내 문구'}` : '복사하지 못했어요', ok ? 'ok' : 'err');
  });
}

function openNoticeEditor(key) {
  const isNew = !key;
  const cur = key ? allNoticeTemplates().find(t => t.key === key) : null;
  const title = isNew ? '' : (cur ? cur.title : templateTitle(key));
  const body = isNew ? '' : (cur ? cur.body : templateBody(key));
  const builtin = !isNew && !String(key).startsWith('custom:');
  openModal({
    key: 'noticeEdit', size: 'wide',
    title: isNew ? '안내 문구 추가' : '안내 문구 고치기',
    sub: isNew ? '학부모님께 보낼 문구를 새로 만들어 목록에 더합니다' : '고친 문구는 이 기기에 저장됩니다',
    body: `<div class="ntf-edit">
        <label class="ntf"><span>제목</span><input type="text" id="nteTitle" value="${esc(title)}" placeholder="예: 현장체험학습 안내"></label>
        <label class="ntf"><span>본문</span><textarea id="nteBody" rows="12" spellcheck="false" placeholder="학부모님께 보낼 문구를 적어 주세요">${esc(body)}</textarea></label>
        ${builtin ? `<div class="nt-hint">기본 문구의 칸 표시(예: ○/○(○) ~ ○/○(○), ○/○(○), OO의)를 지우면 자동으로 채워지지 않아요.</div>` : ''}
      </div>`,
    footer: `${builtin ? '<button class="btn soft" data-a="reset">↺ 기본 문구로</button>' : ''}
      <div class="push"><button class="btn soft" data-a="cancel">취소</button><button class="btn primary" data-a="save">저장</button></div>`,
    onMount: ({ el, close }) => {
      el.querySelector('[data-a=cancel]').onclick = close;
      const rs = el.querySelector('[data-a=reset]');
      if (rs) rs.onclick = () => { resetNoticeTemplate(key); touch({ silent: true }); close(); app.render(); toast('기본 문구로 되돌렸어요', 'ok'); };
      el.querySelector('[data-a=save]').onclick = () => {
        const t = el.querySelector('#nteTitle').value.trim();
        const bd = el.querySelector('#nteBody').value;
        if (!t) { toast('제목을 적어 주세요', 'err'); return; }
        if (!bd.trim()) { toast('본문을 적어 주세요', 'err'); return; }
        if (isNew) {
          const c = addNoticeTemplate({ title: t, body: bd });
          N.key = 'custom:' + c.id;
        } else {
          saveNoticeTemplate(key, { title: t, body: bd });
        }
        touch({ silent: true });
        close();
        app.render();
        toast(isNew ? '안내 문구를 추가했어요' : '안내 문구를 고쳤어요', 'ok');
      };
    }
  });
}

/* ══════════════════ v1.7.8 ⭐ 즐겨찾기 (정보 서브탭) · v1.7.9 세부 탭 ══════════════════
   · 세부 탭 없이 '밖(미분류)'에만 저장해도 되고, ＋ 탭으로 세부 탭을 만들어 분류할 수 있다.
   · 세부 탭: 추가(＋ 탭) · 이름 수정(✏️) · 삭제(✕ — 안의 주소는 밖(미분류)으로 안전 이동) · 순서(◀ ▶)
   · 즐겨찾기 추가·수정 창에서 소속 탭(밖(미분류) 또는 만든 세부 탭) 선택·이동
   · settings.bookmarkTabs · bookmarks[].tabId — 학년도 무관 전역 공통(S.settings)이라 해가 바뀌어도 유지 */
const BM = { tabId: '' };       // 지금 보고 있는 세부 탭 ('' = 밖(미분류))

function normBookmarkUrl(raw) {
  let s = String(raw || '').trim();
  if (!s) return '';
  if (/^\/\//.test(s)) s = 'https:' + s;
  else if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = 'https://' + s;
  else if (!/^https?:\/\//i.test(s)) return '';       // javascript: · ftp: 같은 주소는 막는다
  try {
    const u = new URL(s);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    return u.href;
  } catch (e) { return ''; }
}
function hostOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch (e) { return String(url || ''); }
}

function renderBookmarks(root) {
  const list = bookmarks();
  const tabs = bookmarkTabs();
  if (BM.tabId && !tabs.some(t => t.id === BM.tabId)) BM.tabId = '';
  const tab = BM.tabId;
  const countOf = id => list.filter(b => String(b.tabId || '') === id).length;
  const shown = list.filter(b => String(b.tabId || '') === tab);
  const curTab = tabs.find(t => t.id === tab) || null;
  const emptyMsg = tab === ''
    ? `<div class="bme-t">아직 즐겨찾기가 없습니다</div><div class="small">자주 쓰는 인터넷 사이트 주소를 넣어 두면 여기서 한 번에 열 수 있어요</div>`
    : `<div class="bme-t">‘${esc(curTab ? curTab.name : '')}’ 탭에는 아직 즐겨찾기가 없습니다</div><div class="small">[＋ 즐겨찾기 추가]에서 소속 탭을 고르거나, 다른 탭의 즐겨찾기를 ✏️ 수정으로 이 탭에 옮길 수 있어요</div>`;
  root.innerHTML = `
    <div class="view v13info bmview">
      <div class="daybar">
        <div class="seg" id="infoSeg">
          <button data-iv="info">🔐 비밀번호·계정</button>
          <button data-iv="notice">📋 안내 문구</button>
          <button data-iv="seat">🪑 자리배치도</button>
          <button data-iv="bookmark" class="on">⭐ 즐겨찾기</button>
        </div>
        <div class="push"></div>
        <span class="meta">${list.length}개 사이트 · 이 기기에 저장</span>
        <button class="btn primary" data-newbm="1">+ 즐겨찾기 추가</button>
      </div>
      <section class="card bmcard">
        <div class="ctabbar bmtabs" id="bmTabs" role="tablist" aria-label="즐겨찾기 세부 탭">
          <div class="ctabs">
            <button type="button" role="tab" class="ctab ${tab === '' ? 'on' : ''}" data-bmtab="" aria-selected="${tab === ''}">밖(미분류) <b>${countOf('')}</b></button>
            ${tabs.map(t => {
    const on = tab === t.id;
    return `<button type="button" role="tab" class="ctab ${on ? 'on' : ''}" data-bmtab="${esc(t.id)}" aria-selected="${on}">${esc(t.name)} <b>${countOf(t.id)}</b></button>`;
  }).join('')}
            <button type="button" class="ctab add" data-addbmtab="1" title="새 세부 탭 만들기">+ 새 탭</button>
          </div>
          <div class="push"></div>
          ${curTab ? `<button type="button" class="ctabtool" data-renbmtab="${esc(curTab.id)}" title="탭 이름 수정" aria-label="${esc(curTab.name)} 탭 이름 수정">✏️</button>
          <button type="button" class="ctabtool" data-mvbmtab="${esc(curTab.id)}" data-dir="-1" title="탭 순서 앞으로" aria-label="${esc(curTab.name)} 탭 앞으로" ${tabs.findIndex(x => x.id === curTab.id) === 0 ? 'disabled' : ''}>◀</button>
          <button type="button" class="ctabtool" data-mvbmtab="${esc(curTab.id)}" data-dir="1" title="탭 순서 뒤로" aria-label="${esc(curTab.name)} 탭 뒤로" ${tabs.findIndex(x => x.id === curTab.id) === tabs.length - 1 ? 'disabled' : ''}>▶</button>
          <button type="button" class="ctabtool" data-delbmtab="${esc(curTab.id)}" title="탭 삭제 — 안의 주소는 밖(미분류)으로 이동" aria-label="${esc(curTab.name)} 탭 삭제">✕</button>` : ''}
        </div>
        <div class="card-hd"><h2>${tab === '' ? '⭐ 즐겨찾기 · 밖(미분류)' : `⭐ ${esc(curTab ? curTab.name : '')}`}</h2>
          <span class="sub">자주 쓰는 사이트 주소 · 누르면 새 탭으로 열려요 · ≡ 손잡이로 순서를 바꿉니다</span></div>
        <div class="card-bd tight">
          ${shown.length ? `<div class="infolist bmlist" data-sort-list="bookmarks" data-tab="${esc(tab)}">
            ${shown.map(b => `<div class="bmrow" data-bm="${esc(b.id)}" data-sort-id="${esc(b.id)}">
              <button type="button" class="ifdrag" data-draghandle="${esc(b.id)}" title="끌어서 순서 바꾸기" aria-label="${esc(b.name)} 순서 바꾸기 — 위아래로 끌거나 ↑↓ 키">${DRAG_ICON}</button>
              <a class="bmlink" href="${esc(b.url)}" target="_blank" rel="noopener noreferrer" title="${esc(b.url)}">
                <span class="bmname">${esc(b.name)}</span>
                <span class="bmurl">${esc(hostOf(b.url))}${b.note ? ` · ${esc(b.note)}` : ''}</span>
              </a>
              <div class="ifbtns">
                <button class="ghostbtn" data-copybm="${esc(b.id)}" title="주소 복사" aria-label="${esc(b.name)} 주소 복사">📋</button>
                <button class="ghostbtn" data-editbm="${esc(b.id)}" title="수정" aria-label="${esc(b.name)} 수정">✏️</button>
                <button class="ghostbtn del" data-delbm="${esc(b.id)}" title="지우기" aria-label="${esc(b.name)} 지우기">✕</button>
              </div>
            </div>`).join('')}
          </div>` : `<div class="bmempty">
            <div class="bme-ic">⭐</div>
            ${emptyMsg}
            <button type="button" class="btn primary" data-newbm="1">＋ 즐겨찾기 추가</button>
          </div>`}
        </div>
      </section>
    </div>`;
  wireBookmarks(root);
  onClick(root, '[data-iv]', (e, b) => { app.infoView = b.dataset.iv; app.render(); });
}

function wireBookmarks(root) {
  /* ≡ 손잡이로 위·아래 순서 변경 — 지금 보는 탭 안에서만 */
  attachInfoReorder(root, {
    onReorder: ids => {
      reorderBookmarksInTab(BM.tabId, ids);
      touch();
      toast('즐겨찾기 순서를 바꿨어요');
    },
  });
  /* 세부 탭 고르기 */
  onClick(root, '[data-bmtab]', (e, b) => { BM.tabId = b.dataset.bmtab || ''; app.render(); });
  onClick(root, '[data-addbmtab]', async () => {
    const name = await promptDlg({ title: '세부 탭 추가', label: '탭 이름', placeholder: '예: 행정 · 수업 · 학교' });
    if (!name) return;
    if (bookmarkTabs().some(t => t.name === name)) { toast('같은 이름의 탭이 이미 있어요', 'err'); return; }
    const t = addBookmarkTab(name);
    if (t) BM.tabId = t.id;
    touch();
    toast(`‘${name}’ 탭을 만들었어요`, 'ok');
  });
  onClick(root, '[data-renbmtab]', async (e, b) => {
    e.stopPropagation();
    const id = b.dataset.renbmtab;
    const t = bookmarkTabs().find(x => x.id === id);
    if (!t) return;
    const name = await promptDlg({ title: '탭 이름 수정', label: '새 탭 이름', value: t.name });
    if (!name || name === t.name) return;
    if (bookmarkTabs().some(x => x.id !== id && x.name === name)) { toast('같은 이름의 탭이 이미 있어요', 'err'); return; }
    renameBookmarkTab(id, name);
    touch();
    toast(`탭 이름을 ‘${name}’(으)로 바꿨어요`, 'ok');
  });
  onClick(root, '[data-mvbmtab]', (e, b) => {
    e.stopPropagation();
    const id = b.dataset.mvbmtab;
    const dir = Number(b.dataset.dir) < 0 ? -1 : 1;
    if (!moveBookmarkTab(id, dir)) return;
    touch();
    toast('탭 순서를 바꿨어요');
  });
  onClick(root, '[data-delbmtab]', async (e, b) => {
    e.stopPropagation();
    const id = b.dataset.delbmtab;
    const t = bookmarkTabs().find(x => x.id === id);
    if (!t) return;
    const n = bookmarks().filter(x => x.tabId === id).length;
    const ok = await confirmDlg(
      `<b>${esc(t.name)}</b> 탭을 삭제할까요?<br><span class="small">안에 있던 즐겨찾기 <b>${n}개</b>는 사라지지 않고 <b>밖(미분류)</b>으로 안전하게 옮겨집니다.</span>`,
      { title: '세부 탭 삭제', ok: '탭 삭제', danger: true }
    );
    if (!ok) return;
    const moved = removeBookmarkTab(id);
    if (BM.tabId === id) BM.tabId = '';
    touch();
    toast(moved ? `‘${t.name}’ 탭을 지우고 즐겨찾기 ${moved}개를 밖(미분류)으로 옮겼어요` : `‘${t.name}’ 탭을 지웠어요`);
  });

  onClick(root, '[data-newbm]', () => openBookmarkForm(null));
  onClick(root, '[data-editbm]', (e, b) => openBookmarkForm(bookmarks().find(x => x.id === b.dataset.editbm)));
  onClick(root, '[data-copybm]', async (e, b) => {
    const bm = bookmarks().find(x => x.id === b.dataset.copybm);
    if (!bm) return;
    const ok = await copyText(String(bm.url || ''));
    toast(ok ? `주소를 복사했습니다 · ${bm.url}` : '복사하지 못했습니다', ok ? 'ok' : 'err');
  });
  onClick(root, '[data-delbm]', async (e, b) => {
    const bm = bookmarks().find(x => x.id === b.dataset.delbm);
    if (!bm) return;
    if (!(await confirmDlg(`<b>${esc(bm.name)}</b> 즐겨찾기를 지울까요?`, { ok: '지우기', danger: true }))) return;
    removeBookmark(bm.id);
    touch();
    toast('즐겨찾기를 지웠어요');
  });
}

function openBookmarkForm(bm) {
  const isNew = !bm;
  const c = bm || { name: '', url: '', note: '', tabId: BM.tabId || '' };
  const tabs = bookmarkTabs();
  const curTabId = tabs.some(t => t.id === c.tabId) ? c.tabId : '';
  openModal({
    key: 'bookmarkForm',
    title: isNew ? '⭐ 즐겨찾기 추가' : '⭐ 즐겨찾기 수정',
    sub: '사이트 주소는 http/https 가 없으면 https:// 를 붙여 저장합니다 · 이 기기에만 저장',
    body: `<div class="field"><label>사이트 이름</label><input type="text" id="bm-name" value="${esc(c.name || '')}" placeholder="예: 에듀파인"></div>
      <div class="field"><label>주소 (URL)</label><input type="text" id="bm-url" value="${esc(c.url || '')}" placeholder="예: www.neis.go.kr" autocomplete="off" autocapitalize="off" spellcheck="false"></div>
      <div class="field"><label>짧은 메모 (선택)</label><input type="text" id="bm-note" value="${esc(c.note || '')}" placeholder="예: 출결·급식 입력"></div>
      <div class="field"><label>소속 탭</label>
        <select id="bm-tab">
          <option value="" ${curTabId === '' ? 'selected' : ''}>밖(미분류) — 탭 없이 두기</option>
          ${tabs.map(t => `<option value="${esc(t.id)}" ${curTabId === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
        </select>
        <div class="hint">세부 탭은 ⭐ 즐겨찾기 화면의 [＋ 탭]으로 만들 수 있어요 · 여기서 다른 탭으로 옮길 수도 있습니다</div></div>`,
    footer: `${isNew ? '' : '<button class="btn danger" data-a="del">지우기</button>'}<div class="push">
      <button class="btn soft" data-a="cancel">취소</button><button class="btn primary" data-a="save">저장</button></div>`,
    onMount: ({ el, close }) => {
      el.querySelector('[data-a=cancel]').onclick = close;
      const del = el.querySelector('[data-a=del]');
      if (del) del.onclick = async () => {
        if (!(await confirmDlg(`<b>${esc(c.name)}</b> 즐겨찾기를 지울까요?`, { ok: '지우기', danger: true }))) return;
        removeBookmark(c.id); touch(); close(); toast('즐겨찾기를 지웠어요');
      };
      el.querySelector('[data-a=save]').onclick = () => {
        const name = el.querySelector('#bm-name').value.trim();
        const urlRaw = el.querySelector('#bm-url').value.trim();
        const url = normBookmarkUrl(urlRaw);
        if (!name) { toast('사이트 이름을 적어 주세요', 'err'); return; }
        if (!urlRaw) { toast('사이트 주소를 적어 주세요', 'err'); return; }
        if (!url) { toast('http/https 주소만 넣을 수 있어요', 'err'); return; }
        const note = el.querySelector('#bm-note').value.trim();
        const tabSel = el.querySelector('#bm-tab');
        const tabId = tabSel && tabs.some(t => t.id === tabSel.value) ? tabSel.value : '';
        if (isNew) addBookmark({ name, url, note, tabId });
        else Object.assign(c, { name, url, note, tabId });
        touch(); close(); toast('즐겨찾기를 저장했습니다', 'ok');
      };
    }
  });
}

/* ───────── 비밀번호·계정 카드 ───────── */
function infoCard(group, list, masked) {
  return `<section class="card infocard">
    <div class="card-hd"><h2>${group === '교실' ? '🏫' : '🔑'} ${esc(group)}</h2><span class="sub">${list.length}개</span>
      <button class="btn sm soft" data-newinfo="${esc(group)}" style="margin-left:auto">+ 추가</button></div>
    <div class="card-bd tight">
      ${list.length ? `<div class="infolist" data-sort-list="info" data-group="${esc(group)}">
        ${list.map(it => {
    const revealed = !!app.infoReveal[it.id];
    return `<div class="inforow" data-info="${it.id}" data-sort-id="${esc(it.id)}">
        <button type="button" class="ifdrag" data-draghandle="${esc(it.id)}" title="끌어서 순서 바꾸기" aria-label="${esc(it.label)} 순서 바꾸기 — 위아래로 끌거나 ↑↓ 키">${DRAG_ICON}</button>
        <div class="ifmain">
          <div class="iflabel">${esc(it.label)}</div>
          <div class="ifval">${it.secret === false ? esc(it.value) : revealed ? `<span class="plain">${esc(it.value)}</span>` : `<span class="masked">${masked(it)}</span>`}</div>
          ${it.note ? `<div class="ifnote">${esc(it.note)}</div>` : ''}
        </div>
        <div class="ifbtns">
          ${it.secret === false ? '' : `<button class="ghostbtn" data-reveal="${it.id}" title="${revealed ? '가리기' : '보기'}">${revealed ? '🙈' : '👁'}</button>`}
          <button class="ghostbtn" data-copyinfo="${it.id}" title="복사">📋</button>
          <button class="ghostbtn" data-editinfo="${it.id}" title="수정">✏️</button>
          <button class="ghostbtn del" data-delinfo="${it.id}" title="지우기">✕</button>
        </div>
      </div>`;
  }).join('')}
      </div>` : `<div class="empty" style="padding:16px 0">아직 적어 둔 항목이 없습니다 · [+ 추가]</div>`}
    </div>
  </section>`;
}

function wire(root) {
  /* v1.7.6 — ≡ 손잡이로 교실 · 학교 계정 그룹 안 항목 순서 바꾸기 (infos 배열에 저장) */
  attachInfoReorder(root, {
    onReorder: (ids, listEl) => {
      const group = (listEl && listEl.dataset && listEl.dataset.group) || '교실';
      reorderInfoGroup(group, ids);
      touch();
      toast('순서를 바꿨어요 · 폰에도 반영');
    },
  });
  onClick(root, '[data-newinfo]', (e, b) => openInfoForm(null, b.dataset.newinfo));
  onClick(root, '[data-editinfo]', (e, b) => openInfoForm(infos().find(x => x.id === b.dataset.editinfo)));
  onClick(root, '[data-reveal]', (e, b) => {
    const id = b.dataset.reveal;
    app.infoReveal[id] = !app.infoReveal[id];
    app.render();
  });
  onClick(root, '[data-copyinfo]', async (e, b) => {
    const it = infos().find(x => x.id === b.dataset.copyinfo);
    if (!it) return;
    const ok = await copyText(String(it.value || ''));
    toast(ok ? `${it.label} 값을 복사했습니다` : '복사하지 못했습니다', ok ? 'ok' : 'err');
  });
  onClick(root, '[data-delinfo]', async (e, b) => {
    const it = infos().find(x => x.id === b.dataset.delinfo);
    if (!it) return;
    if (!(await confirmDlg(`<b>${esc(it.label)}</b> 항목을 지울까요?`, { ok: '지우기', danger: true }))) return;
    removeInfo(it.id);
    touch();
  });
}

export function openInfoForm(it, group) {
  const isNew = !it;
  const c = it || { group: group && group !== '1' ? group : '교실', label: '', value: '', note: '', secret: true };
  const opts = GROUPS.slice();
  if (!opts.includes(c.group || '교실')) opts.push(c.group);      // 옛 '기타' 항목을 고칠 때는 그대로 보여 준다
  openModal({
    key: 'infoForm',
    title: isNew ? '정보 추가' : '정보 수정',
    sub: '이 기기(브라우저) 안에만 저장됩니다',
    body: `<div class="field"><label>분류</label>
        <select id="if-group">${opts.map(g => `<option value="${esc(g)}" ${(c.group || '교실') === g ? 'selected' : ''}>${esc(g)}</option>`).join('')}</select></div>
      <div class="field"><label>이름</label><input type="text" id="if-label" value="${esc(c.label)}" placeholder="예: 교실 와이파이"></div>
      <div class="field"><label>값</label><input type="text" id="if-value" value="${esc(c.value)}" placeholder="비밀번호 · 계정" autocomplete="off"></div>
      <div class="field"><label>메모</label><input type="text" id="if-note" value="${esc(c.note || '')}" placeholder="언제 쓰는지 (선택)"></div>
      <label class="checkline"><input type="checkbox" id="if-secret" ${c.secret !== false ? 'checked' : ''}> 가려 두기 (👁 로 보기)</label>`,
    footer: `${isNew ? '' : '<button class="btn danger" data-a="del">지우기</button>'}<div class="push">
      <button class="btn soft" data-a="cancel">취소</button><button class="btn primary" data-a="save">저장</button></div>`,
    onMount: ({ el, close }) => {
      el.querySelector('[data-a=cancel]').onclick = close;
      const del = el.querySelector('[data-a=del]');
      if (del) del.onclick = async () => {
        if (!(await confirmDlg('이 항목을 지울까요?', { ok: '지우기', danger: true }))) return;
        removeInfo(c.id); touch(); close(); toast('지웠습니다');
      };
      el.querySelector('[data-a=save]').onclick = () => {
        const label = el.querySelector('#if-label').value.trim();
        if (!label) { toast('이름을 적어 주세요', 'err'); return; }
        const data = {
          group: el.querySelector('#if-group').value,
          label,
          value: el.querySelector('#if-value').value.trim(),
          note: el.querySelector('#if-note').value.trim(),
          secret: el.querySelector('#if-secret').checked,
        };
        if (isNew) addInfo(data);
        else Object.assign(c, data);
        touch(); close(); toast('저장했습니다', 'ok');
      };
    }
  });
}
