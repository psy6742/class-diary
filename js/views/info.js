/* ══════════════════════════════════════════════════════════════
   views/info.js — ⑦ 정보
   · 교실 비밀번호 · 학교 계정을 한 화면에서
   · 값은 기본으로 가려 두고 👁 로 잠깐 보기 (화면을 닫으면 다시 가림)
   ══════════════════════════════════════════════════════════════ */
import { Y, infos, addInfo, removeInfo, touch, students, studentById } from '../store.js';
import { app } from '../runtime.js';
import { esc, uid } from '../util.js';
import { openModal, toast, onClick, confirmDlg, copyText } from '../ui.js';
import { seatingHTML, wireSeating } from './seating.js';
import { NOTICE_TPL, NOTICE_META, josaForms, withName, josaExamples } from '../notice.js';

const GROUPS = ['교실', '학교 계정', '기타'];

export function renderInfo(root) {
  // v1.4.2 — 정보 안에 '자리배치도' 서브탭
  if (app.infoView === 'seat') {
    root.innerHTML = seatingHTML();
    wireSeating(root);
    onClick(root, '[data-iv]', (e, b) => { app.infoView = b.dataset.iv; app.render(); });
    return;
  }
  const list = infos();
  const masked = it => '••••••';
  root.innerHTML = `
    <div class="view v13info">
      <div class="daybar">
        <div class="datetitle">🔐 정보</div>
        <div class="seg" id="infoSeg">
          <button data-iv="info" class="on">🔐 비밀번호·계정</button>
          <button data-iv="seat">🪑 자리배치도</button>
        </div>
        <span class="wd">교실 비밀번호 · 학교 계정</span>
        <div class="push"></div>
        <span class="meta">${list.length}개 항목 · 이 기기에만 저장</span>
        <button class="btn primary" data-newinfo="1">+ 새 항목</button>
      </div>
      <div class="grid-info">
        ${GROUPS.map(g => infoCard(g, list.filter(x => (x.group || '기타') === g), masked)).join('')}
      </div>
      ${noticeSectionHTML()}
    </div>`;
  wire(root);
  wireNoticeSec(root);
  onClick(root, '[data-iv]', (e, b) => { app.infoView = b.dataset.iv; app.render(); });
}

/* ───────── v1.7.0 📋 안내 문구 — 학부모 발송용 4종 (원문 그대로) ───────── */
let noticePickId = null;
function noticeTextOf(key, name) {
  return key === 'safety' ? withName(NOTICE_TPL.safety, name) : NOTICE_TPL[key];
}
function noticeSectionHTML() {
  const list = students();
  const picked = studentById(noticePickId) || list[0] || null;
  if (picked && noticePickId !== picked.id) noticePickId = picked.id;
  const name = picked ? picked.name : '학생';
  const ex = { withB: '하준', noB: '민서' };   // 받침 조사 예시 — 늘 이 두 이름
  const chips = list.map(s => `<button class="chip ${picked && picked.id === s.id ? 'on' : ''}" data-ntpick="${s.id}">${esc(s.name)}</button>`).join('');
  const jline = n => { const f = josaForms(n); return `<div class="ntjosa"><b>${esc(n)} → ${esc(f.ui)}</b><span>${esc(f.eun)} · ${esc(f.i)} · ${esc(f.eul)} · ${esc(f.ui)}</span></div>`; };
  const card = key => {
    const m = NOTICE_META[key];
    const txt = noticeTextOf(key, name);
    const badge = key === 'wedding' ? '<span class="pill mint">💍 결혼</span>'
      : key === 'funeral' ? '<span class="pill purple">🕯️ 사망·상</span>'
      : key === 'safety' ? `<span class="pill blue">👤 ${esc(name)}${esc(josaForms(name).ui.slice(name.length))}</span>` : '';
    return `<article class="ntcard" data-ntfull="${key}">
      <div class="ntcard-hd"><span class="ntnum ${key}">${m.no}</span><h3>${esc(m.title)}</h3>${badge}<span class="push"></span>
        <button class="btn sm primary" data-ntcopy="${key}" title="학부모님께 보낼 문구를 복사">📋 복사</button></div>
      <pre class="ntcard-tx">${esc(txt)}</pre>
      <div class="ntmore">누르면 원문 전체 보기 · 복사 1탭</div>
    </article>`;
  };
  return `<section class="card notice-sec" id="noticeSec">
    <div class="card-hd"><h2>📋 안내 문구</h2><span class="sub">학부모 발송용 4종 · 지금: <b>${esc(name)} → ${esc(josaForms(name).ui)}</b></span><span class="push"></span><span class="small">${list.length}명</span></div>
    <div class="card-bd">
      <div class="ntpickrow">
        <div class="chips ntc" id="ntChips">${chips || '<span class="small">학생정보에 학생이 없습니다</span>'}</div>
        <div class="ntjosaprev">${jline(ex.noB)}${jline(ex.withB)}</div>
      </div>
      <div class="ntgrid">${['field', 'wedding', 'funeral', 'safety'].map(card).join('')}</div>
    </div>
  </section>`;
}
function openNoticeFull(key, name) {
  const m = NOTICE_META[key];
  const txt = noticeTextOf(key, name);
  openModal({
    key: 'noticeFull', size: 'wide', title: m.title,
    sub: `${name ? name + ' · ' : ''}원문 그대로 · 복사해서 학부모님께 보내세요`,
    body: `<pre class="ntfull">${esc(txt)}</pre>`,
    footer: `<button class="btn soft" data-a="close">닫기</button><div class="push"></div><button class="btn primary" data-a="copy">📋 복사</button>`,
    onMount: ({ el, close }) => {
      el.querySelector('[data-a=close]').onclick = close;
      el.querySelector('[data-a=copy]').onclick = async () => {
        const ok = await copyText(txt);
        toast(ok ? `복사했어요 · ${m.label}` : '복사하지 못했어요', ok ? 'ok' : 'err');
      };
    }
  });
}
function wireNoticeSec(root) {
  const sec = root.querySelector('#noticeSec');
  if (!sec) return;
  const picked = () => studentById(noticePickId) || students()[0] || null;
  onClick(sec, '[data-ntpick]', (e, b) => { noticePickId = b.dataset.ntpick; app.render(); });
  onClick(sec, '[data-ntcopy]', async (e, b) => {
    const key = b.dataset.ntcopy;
    const p = picked();
    const ok = await copyText(noticeTextOf(key, p ? p.name : ''));
    toast(ok ? `복사했어요 · ${NOTICE_META[key].label}${key === 'safety' && p ? ' · ' + p.name + josaForms(p.name).ui.slice(p.name.length) : ''}` : '복사하지 못했어요', ok ? 'ok' : 'err');
  });
  onClick(sec, '[data-ntfull]', (e, b) => {
    if (e.target.closest('[data-ntcopy]')) return;
    const p = picked();
    openNoticeFull(b.dataset.ntfull, p ? p.name : '');
  });
}

function infoCard(group, list, masked) {
  return `<section class="card infocard">
    <div class="card-hd"><h2>${group === '교실' ? '🏫' : group === '학교 계정' ? '🔑' : '📌'} ${esc(group)}</h2><span class="sub">${list.length}개</span>
      <button class="btn sm soft" data-newinfo="${esc(group)}" style="margin-left:auto">+ 추가</button></div>
    <div class="card-bd tight">
      ${list.length ? `<div class="infolist">
        ${list.map(it => {
    const revealed = !!app.infoReveal[it.id];
    return `<div class="inforow" data-info="${it.id}">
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
  openModal({
    key: 'infoForm',
    title: isNew ? '정보 추가' : '정보 수정',
    sub: '이 기기(브라우저) 안에만 저장됩니다',
    body: `<div class="field"><label>분류</label>
        <select id="if-group">${GROUPS.map(g => `<option value="${esc(g)}" ${c.group === g ? 'selected' : ''}>${esc(g)}</option>`).join('')}</select></div>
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
