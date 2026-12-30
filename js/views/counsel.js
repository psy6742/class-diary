/* ══════════════════════════════════════════════════════════════
   views/counsel.js — ⑤ 상담기록 (v1.5.6)
   · 위: 🔍 검색 + 전체 / 👦 학생 / 👨‍👩‍👧 학부모 / 📌 후속필요 칩 + [+ 새 상담]
   · 📌 후속 확인 필요 배너 — 미완료 후속 할 일을 위에 모아 [✓ 완료 처리]
   · 왼쪽: 학생 목록(번호·이름·건수), 오른쪽: 상담 카드 목록 (10건씩 보기)
   · 카드: 대상·형태·주제·날짜·고정 / 경위·학생 의견·지도 내용·추후 계획 / #이름 · 📌 고정 · ✓ 완료
   · 작성 창: 학생 · 대상 · 형태(대면/전화/문자) · 주제(생활/교우/학업/가정) · 일시
             + 📋 상담 양식(4칸) ↔ 📝 자유 노트(v1.5.4 통합 줄노트)
   · v1.5.6 — 새 상담 작성 때 `＋ 학생 추가` 로 여러 학생을 한 번에:
             고른 학생은 학생 칸에 칩으로 쌓이고, 저장하면 학생마다 같은
             내용(대상·형태·주제·일시·사진·후속 할 일·손글씨)의 기록이 각각 생긴다.
             사진은 학생마다 따로 복사해 두어 한 기록을 지워도 다른 기록이 멀쩡하다.
   · '엑셀 통계' 는 넣지 않는다 (서연 님 요청 — 통계 기능 빼기)
   · v1.5.5 이전 기록의 주제값(면담·생활습관·교우관계·학습·기타)은 그대로 보여 준다
   ══════════════════════════════════════════════════════════════ */
import { S, Y, students, studentById, touch, photoPut, photoDelete, loadPhotos } from '../store.js';
import { app } from '../runtime.js';
import { esc, uid, shortMD, todayISO, nowHHMM, parseISO, isoOf } from '../util.js';
import { openModal, toast, confirmDlg } from '../ui.js';
import { PenPad, PEN_COLORS } from '../pen.js';

/* ───────── 대상 · 형태 · 주제 · 항목 ───────── */
export const COUNSEL_TARGETS = {
  student: { ko: '학생', icon: '👦', cls: 'blue' },
  parent: { ko: '학부모', icon: '👨‍👩‍👧', cls: 'mint' },
};

/* 형태 — 어떻게 이야기를 나눴나 */
export const COUNSEL_FORMS = {
  face: { ko: '대면' },
  phone: { ko: '전화' },
  text: { ko: '문자' },
};

/* 주제 — 무슨 이야기였나 (v1.5.5 부터) */
export const COUNSEL_TOPICS = {
  life: { ko: '생활', cls: 'mint' },
  peer: { ko: '교우', cls: 'blue' },
  academic: { ko: '학업', cls: 'amber' },
  home: { ko: '가정', cls: 'purple' },
};

/* v1.5.5 이전 기록의 주제값 — 라벨 그대로 남겨 옛 기록이 깨지지 않게 */
export const LEGACY_TOPICS = {
  meet: { ko: '면담', cls: 'gray' },
  habit: { ko: '생활습관', cls: 'purple' },
  friend: { ko: '교우관계', cls: 'mint' },
  study: { ko: '학습', cls: 'amber' },
  etc: { ko: '기타', cls: 'gray' },
};

export const COUNSEL_FIELDS = [
  { k: 'story', ko: '경위', ph: '언제, 무슨 일이 있었나요' },
  { k: 'opinion', ko: '학생 의견', ph: '학생이 한 말' },
  { k: 'guidance', ko: '지도 내용', ph: '어떻게 지도했나요' },
  { k: 'plan', ko: '추후 계획', ph: '앞으로 확인할 것' },
];

/* 옛 기록 호환 — v1.5.4 이전 type: parent | student | behavior */
export const COUNSEL_TYPES = {
  parent: { ko: '학부모 상담', cls: 'mint' },
  student: { ko: '학생 면담', cls: 'blue' },
  behavior: { ko: '행동 관찰', cls: 'amber' },
};

const WD = ['일', '월', '화', '수', '목', '금', '토'];

/** 2026.12.04 (금) */
function dotDate(s) {
  const d = parseISO(s);
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())} (${WD[d.getDay()]})`;
}

function records() {
  return (Y().counsel || []).slice().sort((a, b) => {
    const d = String(b.date).localeCompare(String(a.date));
    if (d) return d;
    return (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
  });
}

function targetOf(c) {
  if (c.target === 'student' || c.target === 'parent') return c.target;
  return c.type === 'parent' ? 'parent' : 'student';
}
/** 주제 키 — 새 주제(life·peer·academic·home) 또는 옛 주제(meet·habit·friend·study·etc) */
function topicOf(c) {
  if (COUNSEL_TOPICS[c.topic] || LEGACY_TOPICS[c.topic]) return c.topic;
  return c.type === 'behavior' ? 'habit' : 'meet';
}
/** 화면에 쓸 주제 라벨 — 옛 값도 그대로 */
function topicInfoOf(c) {
  const k = topicOf(c);
  return COUNSEL_TOPICS[k] || LEGACY_TOPICS[k] || LEGACY_TOPICS.meet;
}
/** 형태 키 — 옛 기록에는 없는 칸이라 비어 있을 수 있다 */
function formOf(c) {
  return (c && COUNSEL_FORMS[c.form]) ? c.form : null;
}
function formInfoOf(c) {
  const k = formOf(c);
  return k ? COUNSEL_FORMS[k] : null;
}
/** 작성 창 선택지 — 옛 기록은 '형태 —' / '면담 (이전)' 을 그대로 골라 둔다 */
function formOptionsHTML(c) {
  const cur = formOf(c);
  return (cur ? '' : '<option value="" selected>형태 —</option>')
    + Object.keys(COUNSEL_FORMS).map(k => `<option value="${k}"${cur === k ? ' selected' : ''}>${COUNSEL_FORMS[k].ko}</option>`).join('');
}
function topicOptionsHTML(c) {
  const cur = topicOf(c);
  const isLegacy = !COUNSEL_TOPICS[cur];
  return (isLegacy ? `<option value="${cur}" selected>${(LEGACY_TOPICS[cur] || LEGACY_TOPICS.meet).ko} (이전)</option>` : '')
    + Object.keys(COUNSEL_TOPICS).map(k => `<option value="${k}"${!isLegacy && cur === k ? ' selected' : ''}>${COUNSEL_TOPICS[k].ko}</option>`).join('');
}
/** 항목(경위·의견·지도·계획)이 하나라도 적혀 있으면 그 묶음을 돌려준다 */
function fieldsOf(c) {
  const f = c && c.fields;
  if (!f || typeof f !== 'object') return null;
  return COUNSEL_FIELDS.some(x => String(f[x.k] || '').trim()) ? f : null;
}
/** 자유 노트 글 — summary 가 원래 칸, 옛 memoText 칸도 받아 준다 */
function textOf(c) {
  if (!c) return '';
  const t = (c.summary != null && c.summary !== '') ? c.summary : c.memoText;
  return String(t || '');
}
function hwOf(c) {
  if (!c) return [];
  if (Array.isArray(c.strokes)) return c.strokes;
  if (Array.isArray(c.handwriting)) return c.handwriting;
  return [];
}
function isDone(c) { return !!c.done; }
function openFollow(c) { return (c.followups || []).filter(f => !f.done).length; }
function needsFollow(c) { return !isDone(c) && openFollow(c) > 0; }

/** 카드·배너에 쓸 한 줄 요약 */
function oneLine(c) {
  const f = fieldsOf(c);
  const raw = (f && (f.story || f.guidance || f.plan)) || textOf(c) || '';
  const line = String(raw).split('\n').map(s => s.trim()).filter(Boolean)[0] || '';
  return line.length > 70 ? line.slice(0, 70) + '…' : line;
}

function searchText(c) {
  const s = studentById(c.studentId);
  const f = fieldsOf(c);
  return [
    s ? s.name : '',
    textOf(c),
    f ? [f.story, f.opinion, f.guidance, f.plan].join(' ') : '',
    (c.followups || []).map(x => x.text).join(' '),
    topicInfoOf(c).ko || '',
    (formInfoOf(c) || {}).ko || '',
    (COUNSEL_TARGETS[targetOf(c)] || {}).ko || '',
  ].join(' ');
}

/** 필터(칩) + 학생 + 검색어 적용 */
function listFor() {
  const q = String(app.counselQuery || '').trim();
  const base = records();
  let list = base;
  if (app.counselStudentId) list = list.filter(c => c.studentId === app.counselStudentId);
  if (app.counselFilter === 'student') list = list.filter(c => targetOf(c) === 'student');
  else if (app.counselFilter === 'parent') list = list.filter(c => targetOf(c) === 'parent');
  else if (app.counselFilter === 'follow') list = list.filter(needsFollow);
  if (q) list = list.filter(c => searchText(c).includes(q));
  return { base, list };
}

function mainTitle() {
  if (app.counselStudentId) {
    const s = studentById(app.counselStudentId);
    return `${s ? s.name : '학생'} 기록`;
  }
  if (app.counselFilter === 'student') return '학생 상담 기록';
  if (app.counselFilter === 'parent') return '학부모 상담 기록';
  if (app.counselFilter === 'follow') return '후속 확인 필요';
  return '전체 최근 기록';
}

/* ══════════════════ 화면 ══════════════════ */
export function renderCounsel(root) {
  /* 다른 화면(학생정보·머리말 검색)에서 특정 기록을 열어 달라고 할 때 */
  const flashId = app.counselId;
  app.counselId = null;

  const { base, list } = listFor();
  const q = String(app.counselQuery || '').trim();
  const nAll = base.length;
  const nStudent = base.filter(c => targetOf(c) === 'student').length;
  const nParent = base.filter(c => targetOf(c) === 'parent').length;
  const follow = base.filter(needsFollow);
  const nFollow = follow.length;
  const per = Number(app.counselPageSize) || 10;

  /* 찾아온 기록이 지금 필터에 걸리지 않으면 전체로 되돌린다 */
  let target = flashId ? records().find(c => c.id === flashId) : null;
  if (target) {
    app.counselFilter = 'all';
    app.counselStudentId = null;
  }
  let view = target ? listFor().list : list;
  /* 검색어에 걸리지 않는 기록을 찾아왔으면 검색을 풀어 그 기록이 보이게 */
  if (target && !view.some(c => c.id === target.id)) { app.counselQuery = ''; view = listFor().list; }
  const n = view.length;
  const pages = Math.max(1, Math.ceil(n / per));
  if (app.counselPage > pages - 1) app.counselPage = pages - 1;
  if (app.counselPage < 0) app.counselPage = 0;

  let idx = target ? view.findIndex(c => c.id === target.id) : -1;
  if (idx >= 0) app.counselPage = Math.floor(idx / per);
  const start = app.counselPage * per;
  const page = view.slice(start, start + per);

  const chips = [
    { k: 'all', lb: '전체', n: nAll },
    { k: 'student', lb: '👦 학생', n: nStudent },
    { k: 'parent', lb: '👨‍👩‍👧 학부모', n: nParent },
    { k: 'follow', lb: '📌 후속필요', n: nFollow },
  ];

  root.innerHTML = `
    <div class="view counsel-v155">
      <div class="cv-bar card">
        <div class="cv-search">
          <span aria-hidden="true">🔍</span>
          <input type="text" id="cq" value="${esc(app.counselQuery || '')}" placeholder="학생 이름·내용 검색" aria-label="학생 이름·내용 검색">
        </div>
        <div class="cv-chips" id="cf" role="group" aria-label="상담 분류">
          ${chips.map(ch => `<button type="button" class="cv-chip${app.counselFilter === ch.k ? ' on' : ''}" data-f="${ch.k}">${ch.lb}<b>${ch.n}</b></button>`).join('')}
        </div>
        <span class="push"></span>
        <button type="button" class="btn primary cv-new" data-new="1">+ 새 상담</button>
      </div>

      ${nFollow ? followBanner(follow) : ''}

      <div class="cv-body">
        <aside class="card cv-side">
          <div class="card-hd"><h2>👦 학생</h2></div>
          <div class="cv-side-bd">
            <button type="button" class="cv-allrow${app.counselStudentId ? '' : ' on'}" data-stu="">
              <span class="lb">전체 최근 기록<small>기록 있는 학생 ${new Set(base.map(c => c.studentId)).size}명</small></span>
              <b class="cnt">${nAll}</b>
            </button>
            <div class="cv-slist">
              ${students().map(s => {
    const cnt = base.filter(c => c.studentId === s.id).length;
    return `<button type="button" class="cv-srow${app.counselStudentId === s.id ? ' on' : ''}${cnt ? '' : ' zero'}" data-stu="${s.id}">
                  <span class="no">${s.num}</span>
                  <span class="nm">${esc(s.name)}</span>
                  <b class="cnt">${cnt}</b>
                </button>`;
  }).join('')}
            </div>
            <div class="cv-sfoot">✏️ 학생을 누르면 그 학생 기록만 보여요</div>
          </div>
        </aside>

        <section class="card cv-main">
          <div class="card-hd">
            <h2>📋 ${mainTitle()} <span class="cv-num">${n}건</span></h2>
            <span class="sub cv-per">
              <select id="cper" aria-label="보기 단위">
                ${[10, 20, 50].map(v => `<option value="${v}" ${per === v ? 'selected' : ''}>${v}건씩 보기</option>`).join('')}
              </select>
            </span>
          </div>
          <div class="card-bd cv-main-bd">
            <div class="cv-cards">
              ${page.length ? page.map(c => cardHTML(c, target && c.id === target.id)).join('')
      : `<div class="cv-empty">${q ? `‘${esc(q)}’ 에 맞는 상담 기록이 없어요` : (app.counselFilter === 'follow' ? '후속 확인이 필요한 기록이 없어요' : '아직 상담 기록이 없습니다 · [+ 새 상담]')}</div>`}
            </div>
          </div>
          <div class="card-ft cv-pager-ft">
            <span class="cv-pageinfo">${n ? `${start + 1}–${Math.min(start + per, n)} / ${n}건` : '0건'}</span>
            <span class="push"></span>
            <button type="button" class="cv-pg" data-pg="-1" ${app.counselPage <= 0 ? 'disabled' : ''} aria-label="이전 쪽">‹</button>
            <span class="cv-pg-n">${app.counselPage + 1} / ${pages}</span>
            <button type="button" class="cv-pg" data-pg="1" ${app.counselPage >= pages - 1 ? 'disabled' : ''} aria-label="다음 쪽">›</button>
          </div>
        </section>
      </div>
    </div>`;

  wire(root);
  if (target) {
    requestAnimationFrame(() => {
      const el = root.querySelector(`.cv-item[data-cid="${target.id}"]`);
      if (el) {
        el.scrollIntoView({ block: 'center' });
        el.classList.add('flash');
        setTimeout(() => el.classList.remove('flash'), 1600);
      }
    });
  }
}

/* ───────── 📌 후속 확인 필요 배너 ───────── */
function followBanner(follow) {
  return `<section class="card cv-follow">
    <div class="cv-follow-hd">
      <span class="ttl">📌 후속 확인 필요</span>
      <b class="n">${follow.length}건</b>
      <span class="hint">할 일을 마치면 오른쪽 [✓ 완료 처리]</span>
    </div>
    <div class="cv-follow-list">
      ${follow.map(c => {
    const s = studentById(c.studentId);
    const tg = COUNSEL_TARGETS[targetOf(c)];
    const open = (c.followups || []).find(f => !f.done);
    return `<div class="cv-frow" data-cid="${c.id}">
          <span class="who">${esc(s ? s.name : '학생')}</span>
          <span class="pill ${tg.cls}">${tg.icon} ${tg.ko}</span>
          <span class="tx">${esc(open ? open.text : oneLine(c))}</span>
          <span class="dt">${dotDate(c.date)}</span>
          <button type="button" class="cv-fdone" data-done="${c.id}">✓ 완료 처리</button>
        </div>`;
  }).join('')}
    </div>
  </section>`;
}

/* ───────── 상담 카드 ───────── */
function cardHTML(c, flash) {
  const s = studentById(c.studentId);
  const tg = COUNSEL_TARGETS[targetOf(c)];
  const tp = topicInfoOf(c);
  const fm = formInfoOf(c);
  const f = fieldsOf(c);
  const txt = textOf(c);
  const strokes = hwOf(c);
  const photos = c.photos || [];
  const fu = c.followups || [];
  const fuOpen = fu.filter(x => !x.done).length;
  const done = isDone(c);

  const body = f
    ? COUNSEL_FIELDS.filter(x => String(f[x.k] || '').trim()).map(x => `
        <div class="ci-row"><span class="ci-lb">${x.ko}</span><div class="ci-tx">${esc(f[x.k])}</div></div>`).join('')
    : (txt ? `<div class="ci-note">${esc(txt)}</div>`
      : (strokes.length ? `<div class="ci-note muted">손글씨로 적은 기록 — 눌러서 보기</div>` : ''));

  /* v1.7.4 — 맨 윗줄 시작은 #학생이름 알약 · 우상단 [고정] [수정] [버리기] [완료] 순서 */
  return `<article class="cv-item${flash ? ' flash' : ''}${done ? ' done' : ''}" data-cid="${c.id}" tabindex="0">
    <header class="ci-hd">
      <span class="ci-tag">#${esc(s ? s.name : '학생')}</span>
      <span class="pill ${tg.cls}">${tg.icon} ${tg.ko}</span>
      ${fm ? `<span class="pill form">${fm.ko}</span>` : ''}
      <span class="pill topic ${tp.cls}">${tp.ko}</span>
      <span class="ci-date">${dotDate(c.date)}</span>
      ${c.pinned ? '<span class="pill pin">📌 고정</span>' : ''}
      <span class="push"></span>
      <button type="button" class="ci-btn pin${c.pinned ? ' on' : ''}" data-pin="${c.id}" title="${c.pinned ? '고정 풀기' : '목록 맨 위에 고정'}">📌 ${c.pinned ? '고정됨' : '고정'}</button>
      <button type="button" class="ci-ib" data-edit="${c.id}" title="수정" aria-label="수정"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M4 20h4L19.5 8.5a2.1 2.1 0 0 0-3-3L5 17v3z"/><path d="M14.5 6.5l3 3"/></svg></button>
      <button type="button" class="ci-ib danger" data-del="${c.id}" title="버리기" aria-label="버리기"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M4 7h16"/><path d="M9 7V4.5h6V7"/><path d="M6.5 7l.9 12.5h9.2L17.5 7"/><path d="M10 11v5.5M14 11v5.5"/></svg></button>
      <button type="button" class="ci-btn done${done ? ' on' : ''}" data-done="${c.id}" title="${done ? '완료 표시 풀기' : '완료로 표시'}">${done ? '✓ 완료됨' : '✓ 완료'}</button>
    </header>
    <div class="ci-body">
      ${body || '<div class="ci-note muted">적어 둔 내용이 없습니다</div>'}
      ${(strokes.length || photos.length || fu.length) ? `<div class="ci-chips">
        ${strokes.length ? `<span class="ci-chip">✏️ 손글씨</span>` : ''}
        ${photos.length ? `<button type="button" class="ci-chip ph" data-photo="${c.id}">📷 사진 ${photos.length}</button>` : ''}
        ${fu.length ? `<span class="ci-chip${fuOpen ? ' warn' : ' ok'}">✅ 후속 ${fu.length - fuOpen}/${fu.length}</span>` : ''}
      </div>` : ''}
    </div>
  </article>`;
}

/* ───────── 이벤트 ───────── */
function wire(root) {
  root.querySelectorAll('[data-f]').forEach(b => b.onclick = () => {
    app.counselFilter = b.dataset.f;
    app.counselStudentId = null;
    app.counselPage = 0;
    app.render();
  });

  const q = root.querySelector('#cq');
  if (q) {
    q.addEventListener('input', () => {
      app.counselQuery = q.value;
      app.counselPage = 0;
      clearTimeout(q._t);
      q._t = setTimeout(() => {
        const v = q.value;
        app.render();
        const n = document.querySelector('#cq');
        if (n) { n.focus(); n.setSelectionRange(v.length, v.length); }
      }, 320);
    });
  }

  root.querySelectorAll('[data-stu]').forEach(b => b.onclick = () => {
    const id = b.dataset.stu || null;
    app.counselStudentId = (app.counselStudentId === id) ? null : id;
    app.counselPage = 0;
    app.render();
  });

  const per = root.querySelector('#cper');
  if (per) per.onchange = () => { app.counselPageSize = Number(per.value) || 10; app.counselPage = 0; app.render(); };

  root.querySelectorAll('[data-pg]').forEach(b => b.onclick = () => {
    app.counselPage = Math.max(0, app.counselPage + Number(b.dataset.pg));
    app.render();
  });

  const newBtn = root.querySelector('[data-new]');
  if (newBtn) newBtn.onclick = () => openCounselForm(null);

  root.querySelectorAll('[data-edit]').forEach(b => b.onclick = e => {
    e.stopPropagation();
    openCounselForm(records().find(x => x.id === b.dataset.edit));
  });
  root.querySelectorAll('[data-del]').forEach(b => b.onclick = async e => {
    e.stopPropagation();
    await deleteRecord(b.dataset.del);
  });
  root.querySelectorAll('[data-pin]').forEach(b => b.onclick = e => {
    e.stopPropagation();
    const c = records().find(x => x.id === b.dataset.pin);
    if (!c) return;
    c.pinned = !c.pinned;
    touch();
    toast(c.pinned ? '목록 위에 고정했습니다' : '고정을 풀었습니다');
  });
  root.querySelectorAll('[data-done]').forEach(b => b.onclick = e => {
    e.stopPropagation();
    completeRecord(b.dataset.done);
  });
  root.querySelectorAll('[data-photo]').forEach(b => b.onclick = e => {
    e.stopPropagation();
    openPhotoViewer(b.dataset.photo, 0);
  });

  root.querySelectorAll('.cv-item').forEach(a => {
    const open = () => openCounselDetail(a.dataset.cid);
    a.addEventListener('click', e => { if (!e.target.closest('button')) open(); });
    a.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
  });
  root.querySelectorAll('.cv-frow').forEach(r => {
    r.addEventListener('click', e => { if (!e.target.closest('button')) openCounselDetail(r.dataset.cid); });
  });
}

function completeRecord(id) {
  const c = records().find(x => x.id === id);
  if (!c) return;
  if (isDone(c)) {
    c.done = false;
    touch();
    toast('완료 표시를 풀었습니다');
    return;
  }
  c.done = true;
  (c.followups || []).forEach(f => { f.done = true; });
  touch();
  toast('완료로 표시했습니다 · 후속 확인 목록에서 빠집니다', 'ok');
}

async function deleteRecord(id) {
  const c = records().find(x => x.id === id);
  if (!c) return;
  if (!(await confirmDlg('이 상담 기록을 지울까요?', { ok: '삭제', danger: true }))) return;
  const y = Y();
  (c.photos || []).forEach(p => photoDelete(p.id, S.year));
  y.counsel = y.counsel.filter(x => x.id !== id);
  touch();
  toast('상담 기록을 지웠습니다');
}

/* ══════════════════ 📋 상담 자세히 (읽기) ══════════════════ */
function openCounselDetail(id) {
  const c = records().find(x => x.id === id);
  if (!c) return;
  const s = studentById(c.studentId);
  const tg = COUNSEL_TARGETS[targetOf(c)];
  const tp = topicInfoOf(c);
  const fm = formInfoOf(c);
  const f = fieldsOf(c);
  const txt = textOf(c);
  const strokes = hwOf(c);
  const photos = c.photos || [];
  const fu = c.followups || [];

  openModal({
    key: 'counsel-detail',
    size: 'counsel-detail',
    title: `${s ? s.name : '학생'} · ${tp.ko}`,
    titleHtml: `<div class="cvd-title">
      <span class="pill ${tg.cls}">${tg.icon} ${tg.ko}</span>
      ${fm ? `<span class="pill form">${fm.ko}</span>` : ''}
      <span class="pill topic ${tp.cls}">${tp.ko}</span>
      <b>${esc(s ? s.name : '학생')}</b>
      <span class="cvd-dt">${dotDate(c.date)} ${esc(String(c.date).slice(11, 16) || '')}</span>
      ${c.pinned ? '<span class="pill pin">📌 고정</span>' : ''}
    </div>`,
    body: `<div class="cvd">
      ${f ? `<div class="ci-rows">${COUNSEL_FIELDS.filter(x => String(f[x.k] || '').trim()).map(x => `
        <div class="ci-row"><span class="ci-lb">${x.ko}</span><div class="ci-tx">${esc(f[x.k])}</div></div>`).join('')}</div>`
      : `<div class="cvd-note">${txt ? esc(txt) : (strokes.length ? '<span class="muted">손글씨로 적은 기록</span>' : '<span class="muted">적어 둔 내용이 없습니다</span>')}</div>`}
      ${strokes.length ? `<div class="cvd-sec">✏️ 손글씨 노트</div><div class="mini-pad"><canvas id="cdPad"></canvas></div>` : ''}
      ${photos.length ? `<div class="cvd-sec">📷 사진</div><button type="button" class="phchip" data-photo="${c.id}">📷 사진 ${photos.length}장 · 눌러서 크게 보기</button>` : ''}
      <div class="cvd-sec">✅ 후속 할 일</div>
      <div class="todos" id="cdFu">
        ${fu.length ? fu.map(x => `<div class="todo ${x.done ? 'on' : ''}">
          <button type="button" class="box" data-fu="${x.id}">${x.done ? '✓' : ''}</button>
          <span class="lb">${esc(x.text)}</span>
          <button type="button" class="del" data-fudel="${x.id}">✕</button>
        </div>`).join('') : '<div class="empty">후속 할 일 없음</div>'}
      </div>
      <div class="inline-add">
        <input type="text" id="cdFuInput" placeholder="후속 할 일 추가">
        <button type="button" id="cdFuAdd">추가</button>
      </div>
    </div>`,
    footer: `<button class="btn danger" data-a="del">🗑 삭제</button><div class="push"></div>
      <button class="btn soft" data-a="edit">✏️ 수정</button>
      <button class="btn primary" data-a="close">닫기</button>`,
    onMount: ({ el, close }) => {
      const canvas = el.querySelector('#cdPad');
      if (canvas) {
        const pad = new PenPad(canvas, { strokes, readOnly: true, color: PEN_COLORS[0] });
        app.onCleanup(() => pad.destroy());
      }
      const drawFu = () => {
        const box = el.querySelector('#cdFu');
        const list = c.followups || [];
        box.innerHTML = list.length ? list.map(x => `<div class="todo ${x.done ? 'on' : ''}">
            <button type="button" class="box" data-fu="${x.id}">${x.done ? '✓' : ''}</button>
            <span class="lb">${esc(x.text)}</span>
            <button type="button" class="del" data-fudel="${x.id}">✕</button>
          </div>`).join('') : '<div class="empty">후속 할 일 없음</div>';
        box.querySelectorAll('[data-fu]').forEach(b => b.onclick = () => {
          const x = (c.followups || []).find(v => v.id === b.dataset.fu);
          if (x) { x.done = !x.done; if (x.done) c.done = false; }
          drawFu();
          touch();
        });
        box.querySelectorAll('[data-fudel]').forEach(b => b.onclick = () => {
          c.followups = (c.followups || []).filter(v => v.id !== b.dataset.fudel);
          drawFu();
          touch();
        });
      };
      drawFu();
      el.querySelector('#cdFuAdd').onclick = () => {
        const inp = el.querySelector('#cdFuInput');
        const text = inp.value.trim();
        if (!text) return;
        (c.followups = c.followups || []).push({ id: uid('fu'), text, done: false });
        inp.value = '';
        drawFu();
        touch();
      };
      el.querySelector('#cdFuInput').addEventListener('keydown', ev => {
        if (ev.key === 'Enter') { ev.preventDefault(); el.querySelector('#cdFuAdd').click(); }
      });
      el.querySelector('[data-photo]')?.addEventListener('click', () => openPhotoViewer(c.id, 0));
      el.querySelector('[data-a=close]').onclick = () => close();
      el.querySelector('[data-a=edit]').onclick = () => { close(); openCounselForm(c); };
      el.querySelector('[data-a=del]').onclick = async () => { close(); await deleteRecord(c.id); };
    }
  });
}

/* ══════════════════ 📷 상담 사진 ══════════════════
   · 카드·본문에는 작은 칩('📷 사진 2')만 — 누르면 창에서 크게 본다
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

async function openPhotoViewer(counselId, start = 0) {
  const c = records().find(x => x.id === counselId);
  if (!c || !(c.photos || []).length) return;
  const s = studentById(c.studentId);
  const map = await loadPhotos(S.year);
  let i = Math.max(0, Math.min(start, c.photos.length - 1));

  openModal({
    title: '상담 사진', sub: `${s ? s.name : '학생'} · ${dotDate(c.date)}`, size: 'wide', key: 'photoview',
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
        else img.removeAttribute('src');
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
        toast('사진을 지웠습니다');
      };
      el.querySelector('[data-a=close]').onclick = () => close();
      paint();
    }
  });
}

/* ══════════════════ 📋 상담 양식 · 📝 자유 노트 (작성·수정) ══════════════════
   · 위에서 기록 양식을 고른다
     – 📋 상담 양식 : 경위 · 학생 의견 · 지도 내용 · 추후 계획 네 칸
     – 📝 자유 노트 : v1.5.4 의 한 장짜리 통합 줄노트 (⌨️ 타이핑 + ✏️ 손글씨)
   · 아래는 두 양식 모두 ✅ 후속 할 일 · 📌 고정 · 취소/저장
   · 저장은 예전 칸 그대로 — fields(새) · summary(글) · strokes(손글씨) · followups · photos
   ══════════════════════════════════════════════════════════════ */

/** 네 칸 → 한 덩이 글 (검색·옛 화면·누가기록에서도 읽히게) */
function composeFields(f) {
  return COUNSEL_FIELDS
    .filter(x => String((f || {})[x.k] || '').trim())
    .map(x => `${x.ko}: ${String(f[x.k]).trim()}`)
    .join('\n');
}

export function openCounselForm(rec, preset = {}) {
  const isNew = !rec;
  const list = students();
  const c = rec || {
    studentId: preset.studentId || (list[0] && list[0].id) || '',
    date: todayISO() + 'T' + nowHHMM(),
    target: 'student',
    form: 'face',
    topic: 'life',
    pinned: false,
    fields: { story: '', opinion: '', guidance: '', plan: '' },
    summary: '',
    followups: [],
    strokes: [],
    photos: [],
  };
  const hasFields = !!fieldsOf(c);
  let mode = hasFields ? 'fields' : (isNew ? 'fields' : 'note');
  /* v1.5.6 — 새 상담에서 함께 기록할 학생들 (첫 번째가 기본 학생) */
  const picked = [c.studentId || (list[0] && list[0].id) || ''].filter(Boolean);
  let pad = null;
  let saved = false;
  const addedIds = new Set();          // 새로 붙인 사진 — 저장하지 않고 닫으면 지운다

  openModal({
    key: 'counsel-form',
    title: isNew ? '새 상담 기록' : '상담 기록 수정',
    size: 'consult-full',
    titleHtml: `<div class="cf-top">
      <span class="cf-field cf-stuf"><span class="cf-lb" id="cStuLb">학생</span>
        <div class="cf-stu-box" id="cStuBox" role="group" aria-labelledby="cStuLb">
          <div class="cf-stu-chips" id="cStuChips"></div>
          ${isNew ? '<button type="button" class="cf-stu-add" id="cStuAdd" title="같은 상담 내용을 여러 학생에게 한 번에 남기기">＋ 학생 추가</button>' : ''}
        </div></span>
      <span class="cf-field"><label class="cf-lb" for="c-target">대상</label>
        <select id="c-target" class="cf-sel cf-target">
          ${Object.keys(COUNSEL_TARGETS).map(k => `<option value="${k}" ${targetOf(c) === k ? 'selected' : ''}>${COUNSEL_TARGETS[k].icon} ${COUNSEL_TARGETS[k].ko}</option>`).join('')}
        </select></span>
      <span class="cf-field"><label class="cf-lb" for="c-form">형태</label>
        <select id="c-form" class="cf-sel cf-form">
          ${formOptionsHTML(c)}
        </select></span>
      <span class="cf-field"><label class="cf-lb" for="c-topic">주제</label>
        <select id="c-topic" class="cf-sel cf-topic">
          ${topicOptionsHTML(c)}
        </select></span>
      <span class="cf-field"><label class="cf-lb" for="c-date">일시</label>
        <input type="datetime-local" id="c-date" class="cf-date" value="${esc(c.date)}"></span>
      <span class="push"></span>
      <button type="button" class="btn sm soft cf-photo" id="cPhotoAdd" title="사진 붙이기"><span>📷 사진 첨부</span><b class="pn" id="cPhotoN" hidden>0</b></button>
      <input type="file" id="cPhotoFile" accept="image/*" multiple hidden>
      ${isNew ? `<div class="cf-stu-pick" id="cStuPick" hidden>
        <span class="hd">👦 학생 고르기</span>
        <span class="hint">같은 상담을 여러 학생에게 — 이름을 눌러 넣고 빼세요</span>
        <span class="push"></span>
        <b class="n" id="cStuPickN">1명</b>
        <button type="button" class="btn sm soft" id="cStuPickDone">완료</button>
        <div class="list" id="cStuPickList"></div>
      </div>` : ''}
    </div>
    <div class="cf-photos" id="cPhotoList"></div>`,
    body: `
      <div class="cf-v155" id="cForm" data-cmode="${mode}">
        <div class="cf-modes" role="tablist" aria-label="기록 양식">
          <button type="button" class="m" data-cmode="fields" role="tab">📋 상담 양식</button>
          <button type="button" class="m" data-cmode="note" role="tab">📝 자유 노트</button>
          <span class="cf-modes-hint" id="cModeHint">경위·의견·지도·계획을 나눠 적으면 카드에 항목별로 보여요</span>
        </div>

        <div class="cf-fields" id="cFields">
          ${COUNSEL_FIELDS.map(x => `<label class="cf-frow">
            <span class="lb">${x.ko}</span>
            <textarea id="cf-${x.k}" spellcheck="false" placeholder="${x.ph}">${esc((c.fields && c.fields[x.k]) || '')}</textarea>
          </label>`).join('')}
        </div>

        <div class="mnote cf-note" id="cNoteWrap" ${mode === 'note' ? '' : 'hidden'}>
          <div class="mnote-tools" id="cPenTools" role="toolbar" aria-label="노트 도구">
            <button type="button" class="tool on" data-pmode="type" aria-pressed="true">⌨️ 글쓰기</button>
            <button type="button" class="tool" data-pmode="pen" aria-pressed="false">✏️ 펜</button>
            <button type="button" class="tool" data-pmode="eraser" aria-pressed="false">🧽 지우개</button>
            <span class="tb-sep"></span>
            <div class="dots">${PEN_COLORS.slice(0, 3).map((cl, i) => `<button type="button" class="d${i === 0 ? ' sel' : ''}" data-color="${cl}" style="background:${cl}" title="펜 색 ${i + 1}" aria-label="펜 색 ${i + 1}"></button>`).join('')}</div>
            <span class="tb-sep"></span>
            <button type="button" class="tool" id="cUndo" title="마지막 획 지우기">↶ 실행취소</button>
            <button type="button" class="tool" id="cClear" title="손글씨만 모두 지우기">🗑 손글씨 지우기</button>
            <span class="tb-right"><span class="mnote-hint" id="cPenHint"></span></span>
          </div>
          <div class="mnote-sheet" id="cSheet" data-mode="type">
            <canvas id="cPad"></canvas>
            <textarea id="c-note" spellcheck="false" aria-label="상담 내용" placeholder="상담 내용을 여기에 적으세요 — 같은 노트에 타이핑과 손글씨를 함께 남길 수 있어요">${esc(textOf(c))}</textarea>
          </div>
        </div>
      </div>

      <div class="cf-fu">
        <span class="cf-fu-lb">✅ 후속 할 일</span>
        <div class="cf-fu-list" id="cFuList"></div>
        <div class="cf-fu-add">
          <input type="text" id="cFuInput" placeholder="예: 급식실에 알레르기 명단 전달">
          <button type="button" class="btn sm soft" id="cFuAdd">추가</button>
        </div>
        <label class="cf-pin${c.pinned ? ' on' : ''}" id="cPinLb" title="목록 맨 위에 고정">
          <input type="checkbox" id="cPinned" ${c.pinned ? 'checked' : ''}>
          <span>📌 고정</span>
        </label>
      </div>`,
    footer: `<button class="btn soft" data-a="cancel">취소</button><div class="push"><button class="btn primary" data-a="save">저장</button></div>`,
    onMount: ({ el, close }) => {
      const wrap = el.querySelector('#cForm');
      const fieldsBox = el.querySelector('#cFields');
      const noteWrap = el.querySelector('#cNoteWrap');
      const noteEl = el.querySelector('#c-note');
      const hint2 = el.querySelector('#cModeHint');
      const fieldEls = COUNSEL_FIELDS.reduce((o, x) => { o[x.k] = el.querySelector('#cf-' + x.k); return o; }, {});
      const HINTS = {
        fields: '경위·의견·지도·계획을 나눠 적으면 카드에 항목별로 보여요',
        note: '⌨️ 글쓰기로 타이핑, ✏️ 펜으로 손글씨 — 한 노트에 함께',
      };

      /* ── 👦 학생 칸 · ＋ 학생 추가 (v1.5.6) ── */
      const chipsBox = el.querySelector('#cStuChips');
      const pickBox = el.querySelector('#cStuPick');
      const pickList = el.querySelector('#cStuPickList');
      const pickN = el.querySelector('#cStuPickN');
      const addBtn = el.querySelector('#cStuAdd');

      const drawStu = () => {
        chipsBox.innerHTML = picked.map(id => {
          const s = studentById(id);
          const no = s ? `<span class="no">${s.num}</span>` : '';
          const nm = s ? esc(s.name) : '(지운 학생)';
          const x = (isNew && picked.length > 1)
            ? `<button type="button" class="cx" data-rm="${id}" title="이 학생 빼기" aria-label="${nm} 빼기">✕</button>` : '';
          return `<span class="cf-stu-chip">${no}<span class="nm">${nm}</span>${x}</span>`;
        }).join('') || '<span class="cf-stu-none">학생이 없습니다</span>';
        chipsBox.querySelectorAll('[data-rm]').forEach(b => b.onclick = ev => { ev.stopPropagation(); dropStu(b.dataset.rm); });
        if (pickN) pickN.textContent = `${picked.length}명`;
      };

      const dropStu = id => {
        if (picked.length <= 1) { toast('학생은 한 명 이상 골라 주세요', 'err'); return; }
        const i = picked.indexOf(id);
        if (i >= 0) picked.splice(i, 1);
        drawStu(); drawPick();
      };

      const drawPick = () => {
        if (!pickList) return;
        pickList.innerHTML = list.map(s => {
          const on = picked.includes(s.id);
          return `<button type="button" class="cf-stu-opt${on ? ' on' : ''}" data-pick="${s.id}" aria-pressed="${on ? 'true' : 'false'}">
            <span class="no">${s.num}</span><span class="nm">${esc(s.name)}</span><b class="ck">${on ? '✓' : ''}</b></button>`;
        }).join('');
        pickList.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => {
          const id = b.dataset.pick;
          if (picked.includes(id)) { dropStu(id); return; }
          picked.push(id);
          drawStu(); drawPick();
        });
      };
      drawStu();
      if (addBtn) {
        addBtn.onclick = () => {
          const openNow = pickBox.hidden;
          pickBox.hidden = !openNow;
          addBtn.classList.toggle('on', openNow);
          if (openNow) { drawPick(); pickList.scrollTop = 0; }
        };
        el.querySelector('#cStuPickDone').onclick = () => { pickBox.hidden = true; addBtn.classList.remove('on'); };
      }

      /* ── 손글씨 판 — 자유 노트를 처음 열 때 만든다 (숨은 채로 만들면 크기를 못 잡는다) ── */
      let penMode = 'type';
      const penHint = el.querySelector('#cPenHint');
      const ensurePad = () => {
        if (pad) return pad;
        pad = new PenPad(el.querySelector('#cPad'), { strokes: hwOf(c), color: PEN_COLORS[0], tool: 'pen' });
        return pad;
      };
      const setPenMode = next => {
        penMode = next === 'pen' || next === 'eraser' ? next : 'type';
        const sheet = el.querySelector('#cSheet');
        sheet.dataset.mode = penMode;
        el.querySelectorAll('#cPenTools [data-pmode]').forEach(b => {
          const on = b.dataset.pmode === penMode;
          b.classList.toggle('on', on);
          b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        if (penMode === 'type') {
          ensurePad().setTool('pen');
          noteEl.focus({ preventScroll: true });
          const n = noteEl.value.length;
          try { noteEl.setSelectionRange(n, n); } catch (e) { /* 무시 */ }
        } else {
          ensurePad().setTool(penMode);
          noteEl.blur();
        }
        penHint.textContent = {
          type: '⌨️ 글쓰는 중 — 손글씨는 ✏️ 펜',
          pen: '✏️ 펜 — 글자를 고치려면 ⌨️ 글쓰기',
          eraser: '🧽 지우개 — 문지른 획을 지워요',
        }[penMode];
      };

      const fieldValues = () => COUNSEL_FIELDS.map(x => String(fieldEls[x.k].value || '').trim());

      /* ── 양식 전환 ── */
      const setMode = (next, initial = false) => {
        if (next !== 'fields' && next !== 'note') return;
        const before = mode;
        mode = next;
        wrap.dataset.cmode = mode;
        el.querySelectorAll('.cf-modes [data-cmode]').forEach(b => {
          const on = b.dataset.cmode === mode;
          b.classList.toggle('on', on);
          b.setAttribute('aria-selected', on ? 'true' : 'false');
        });
        fieldsBox.hidden = mode !== 'fields';
        noteWrap.hidden = mode !== 'note';
        hint2.textContent = HINTS[mode];

        if (!initial && mode === 'fields' && before === 'note') {
          /* 자유 노트에 적은 글이 있으면 경위 칸으로 옮겨 준다 (적은 글이 사라지지 않게) */
          const nt = noteEl.value.trim();
          const compNow = composeFields(COUNSEL_FIELDS.reduce((o, x) => { o[x.k] = fieldEls[x.k].value; return o; }, {}));
          if (nt && !fieldValues().some(Boolean)) { fieldEls.story.value = nt; noteEl.value = ''; }
          else if (nt && nt === compNow) noteEl.value = '';
          /* 노트에 다른 글이 더 있으면 지우지 않는다 — 저장할 때 summary 에 함께 남는다 */
        }
        if (!initial && mode === 'note' && before === 'fields') {
          /* 네 칸에 적은 글이 있으면 노트로 옮겨 준다 */
          if (!noteEl.value.trim()) {
            const comp = composeFields(fieldEls && COUNSEL_FIELDS.reduce((o, x) => { o[x.k] = fieldEls[x.k].value; return o; }, {}));
            if (comp) noteEl.value = comp;
          }
          ensurePad();
          setPenMode('type');
        }
        if (mode === 'fields') {
          const first = COUNSEL_FIELDS.map(x => fieldEls[x.k]).find(t => !t.value.trim()) || fieldEls.story;
          setTimeout(() => { try { first.focus({ preventScroll: true }); } catch (e) { } }, 30);
        } else {
          ensurePad();
        }
      };
      el.querySelectorAll('.cf-modes [data-cmode]').forEach(b => b.onclick = () => setMode(b.dataset.cmode));
      setMode(mode, true);

      el.querySelectorAll('#cPenTools [data-pmode]').forEach(b => b.onclick = () => setPenMode(b.dataset.pmode));
      el.querySelectorAll('#cPenTools [data-color]').forEach(b => b.onclick = () => {
        ensurePad().setColor(b.dataset.color);
        el.querySelectorAll('#cPenTools [data-color]').forEach(x => x.classList.toggle('sel', x === b));
        setPenMode('pen');
      });
      el.querySelector('#cUndo').onclick = () => ensurePad().undo();
      el.querySelector('#cClear').onclick = async () => {
        if (!pad || pad.isEmpty()) { toast('지울 손글씨가 없습니다'); return; }
        const ok = await confirmDlg(
          '손글씨를 모두 지울까요?<br><span style="color:#8D8878">타이핑한 글은 그대로 남습니다.</span>',
          { ok: '손글씨 지우기', danger: true }
        );
        if (!ok) return;
        pad.clear();
      };

      /* ── ✅ 후속 할 일 ── */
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

      /* ── 📌 고정 ── */
      const pinBox = el.querySelector('#cPinned');
      const pinLb = el.querySelector('#cPinLb');
      pinBox.addEventListener('change', () => pinLb.classList.toggle('on', pinBox.checked));

      /* ── 📷 사진 첨부 ── */
      const photos = JSON.parse(JSON.stringify(c.photos || []));
      const imgCache = {};
      const removed = new Set();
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

      /* ── 📷 사진을 학생마다 따로 복사 (여러 학생 저장 때) ── */
      const copyPhotos = async src => {
        const pmap = await loadPhotos(S.year);
        const out = [];
        for (const p of src) {
          const got = pmap[p.id] || (imgCache[p.id] ? { data: imgCache[p.id], name: p.name, at: p.at } : null);
          if (!got || !got.data) continue;      // 사진 자료를 못 찾으면 그 학생은 글만 남긴다
          const obj = Object.assign({}, got);
          delete obj.id;
          const nid = uid('ph');
          await photoPut(nid, obj, S.year);
          out.push({ id: nid, name: p.name || got.name || '사진', at: p.at || got.at || '' });
        }
        return out;
      };

      /* ── 저장 ── */
      el.querySelector('[data-a=cancel]').onclick = () => close();
      el.querySelector('[data-a=save]').onclick = async () => {
        const saveBtn = el.querySelector('[data-a=save]');
        if (saveBtn.dataset.busy === '1') return;
        const ids = picked.filter(Boolean);
        if (!ids.length) { toast('학생을 먼저 등록해 주세요', 'err'); return; }
        const date = el.querySelector('#c-date').value || (todayISO() + 'T' + nowHHMM());
        const target = el.querySelector('#c-target').value;
        const form = el.querySelector('#c-form').value || null;
        const topic = el.querySelector('#c-topic').value;
        const pinned = !!pinBox.checked;

        let fields = null;
        let summary = '';
        if (mode === 'fields') {
          const vals = COUNSEL_FIELDS.reduce((o, x) => { o[x.k] = String(fieldEls[x.k].value || '').trim(); return o; }, {});
          if (!COUNSEL_FIELDS.some(x => vals[x.k])) {
            toast('경위·의견·지도·계획 중 하나는 적어 주세요', 'err');
            return;
          }
          fields = vals;
          summary = composeFields(vals);
          /* 양식을 오가며 노트에 더 적어 둔 글이 있으면 함께 남긴다 */
          const extra = noteEl.value.trim();
          if (extra && extra !== summary) summary += '\n\n' + extra;
        } else {
          summary = noteEl.value.trim();
          if (!summary && !(pad && pad.getStrokes().length) && !photos.length) {
            toast('상담 내용이나 손글씨를 남겨 주세요', 'err');
            setPenMode('type');
            return;
          }
        }
        const strokes = pad ? pad.getStrokes() : hwOf(c);
        const clone = o => JSON.parse(JSON.stringify(o));

        /* 학생마다 따로 쓰는 한 벌 — 손글씨·후속 할 일·사진이 서로 엮이지 않게 복사한다 */
        const payloadOf = (studentId, ph) => ({
          studentId, date, target, form, topic, pinned,
          fields: fields ? clone(fields) : null,
          summary, memoText: summary,
          followups: clone(followups),
          strokes: clone(strokes),
          photos: ph,
          type: target === 'parent' ? 'parent' : (topic === 'habit' ? 'behavior' : 'student'),
        });

        const y = Y();

        if (!isNew) {
          removed.forEach(id => photoDelete(id, S.year));
          Object.assign(rec, payloadOf(ids[0] || rec.studentId, photos));
          app.counselId = rec.id;
          saved = true;
          close();
          touch();
          toast('상담 기록을 고쳤습니다', 'ok');
          return;
        }

        /* 새 기록 — 고른 학생 수만큼 기록을 만든다 (첫 학생은 지금 붙인 사진 그대로) */
        saveBtn.dataset.busy = '1';
        saveBtn.disabled = true;
        const made = [];
        try {
          for (let i = 0; i < ids.length; i++) {
            let ph;
            if (!photos.length) ph = [];
            else if (i === 0) ph = clone(photos);
            else ph = await copyPhotos(photos);
            const nr = Object.assign({ id: uid('cs'), done: false, createdAt: new Date().toISOString() }, payloadOf(ids[i], ph));
            y.counsel.push(nr);
            made.push(nr.id);
          }
        } catch (err) {
          toast(err.message || '상담 기록을 저장하지 못했습니다', 'err');
        } finally {
          saveBtn.dataset.busy = '0';
          saveBtn.disabled = false;
        }
        if (!made.length) return;
        app.counselId = made[0];
        app.counselFilter = 'all';
        app.counselStudentId = null;
        app.counselQuery = '';
        app.counselPage = 0;
        saved = true;
        close();
        touch();
        toast(made.length > 1
          ? `${made.length}명에게 상담 기록을 저장했습니다`
          : '상담 기록을 저장했습니다', 'ok');
      };

      if (mode === 'note') setPenMode('type');
    },
    onClose: () => {
      if (pad) { pad.destroy(); pad = null; }
      if (!saved) addedIds.forEach(id => photoDelete(id, S.year));
    }
  });
}
