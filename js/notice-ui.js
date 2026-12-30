/* ══════════════════════════════════════════════════════════════
   notice-ui.js — v1.7.1 📋 학부모 안내 문구 팝업 · 출석인정 사유 고르기 (데스크탑·아이패드)
   · 출결에서 출석인정을 고르면 사유(체험학습·경조사 결혼/사망·상·법정감염병)를 고르고
     바로 이 팝업이 뜬다. 칸을 채우면 문구가 그 자리에서 바뀐다.
   · 체험학습: 실제 수업일(주말·공휴일·방학 제외)로 일수를 세고
     누적 사용 기간은 이 학년도 지난 체험학습 수업일 + 이번 기간으로 자동으로 채운다(고칠 수 있음).
   · 경조사(결혼): 날짜 + 사유 / 경조사(사망·상): 시작일 + 끝일 + 사유(수업일 수 자동)
   · 법정감염병: 시작일 + 병명 + 이름(성 뗀 이름 + 의/이의)
   ══════════════════════════════════════════════════════════════ */
import { openModal, toast, copyText } from './ui.js';
import { esc, todayISO, addDaysISO } from './util.js';
import {
  NOTICE_META, NOTICE_SUB, keyOfKind, withName, fieldNotice, weddingNotice, funeralNotice, legalNotice,
  mdWd, fieldTotalDays, templateBody, stripSurname, sendNoticeText,
} from './notice.js';

/** 출석인정 사유 → 출결 사유 기본값 */
export function defaultReasonOf(kind) {
  if (kind === '체험학습') return '체험학습';
  if (kind === '경조사-결혼') return '경조사(결혼)';
  if (kind === '경조사-상') return '경조사(상)';
  if (kind === '법정감염병') return '법정감염병';
  return '';
}

/** 출석인정 사유 고르기 — 체험학습 / 경조사(결혼) / 경조사(사망·상) / 법정감염병 */
export function openFieldKindChooser({ name, onPick }) {
  openModal({
    key: 'fieldKind', size: 'slim', title: '출석인정 사유를 골라 주세요',
    sub: `${name ? name + ' · ' : ''}고르면 안내 문구가 바로 열려요`,
    body: `<div class="picklist">
      <button class="pickrow" data-kind="체험학습"><span class="no">🏞</span><span class="nm">체험학습</span><span class="sub">학교장허가 교외체험학습 · 수업일 기준 일수 자동</span></button>
      <button class="pickrow" data-kind="경조사-결혼"><span class="no">💍</span><span class="nm">경조사 — 결혼</span><span class="sub">1일간 · 청첩장 등</span></button>
      <button class="pickrow" data-kind="경조사-상"><span class="no">🕯️</span><span class="nm">경조사 — 사망(상)</span><span class="sub">5일 / 3일 · 사망진단서 등</span></button>
      <button class="pickrow" data-kind="법정감염병"><span class="no">🦠</span><span class="nm">법정감염병</span><span class="sub">완치 혹은 등교 가능 진단 · 격리기간 증빙서류</span></button>
    </div>`,
    onMount: ({ el, close }) => {
      el.querySelectorAll('[data-kind]').forEach(b => b.onclick = () => {
        const kind = b.dataset.kind;
        close();
        onPick(kind);
      });
    }
  });
}

/** 학부모 안내 문구 팝업 — 복사 1탭 */
export function openNoticePopup(opts = {}) {
  const name = String(opts.name || '').trim();     // 명단의 이름 (예: 강하윤)
  const given = givenFromName(name);               // 성을 뗀 이름 (예: 하윤)
  const kind = opts.kind || '체험학습';
  const key = keyOfKind(kind) || 'field';
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(opts.date || '')) ? opts.date : todayISO();
  const studentId = opts.studentId || opts.sid || null;
  const onDetail = typeof opts.onDetail === 'function' ? opts.onDetail : null;   // v1.7.7 — 입력한 목적지·사유·병명을 출결 줄에 바로 남긴다
  const initDetail = String(opts.detail || '').trim();

  /* 입력값 */
  const v = {
    from: opts.from || date,
    to: opts.to || addDaysISO(opts.from || date, key === 'field' ? 1 : 0),
    date: opts.date || date,
    dest: opts.dest != null ? opts.dest : (key === 'field' ? initDetail : ''),
    accum: '',
    reason: opts.reason != null ? opts.reason : ((key === 'wedding' || key === 'funeral') ? initDetail : ''),
    illness: opts.illness != null ? opts.illness : (key === 'legal' ? initDetail : ''),
  };
  let accumAuto = true;
  if (key === 'field') {
    v.accum = accumText(studentId, v.from, v.to);
  }

  const textOf = () => {
    if (key === 'field') {
      const okD = isISO(v.from) && isISO(v.to) && v.to >= v.from;
      return fieldNotice({
        from: okD ? v.from : '', to: okD ? v.to : '',
        dest: v.dest,
        accum: v.accum ? (/일$/.test(v.accum) ? v.accum : v.accum + '일') : '',
      });
    }
    if (key === 'wedding') return weddingNotice({ date: v.date, reason: v.reason });
    if (key === 'funeral') return funeralNotice({ from: v.from, to: v.to, reason: v.reason });
    if (key === 'legal') return legalNotice({ from: v.from, illness: v.illness, name: given });
    if (key === 'safety') return withName(templateBody('safety'), given || 'OO');
    return '';
  };

  const title = key === 'field' ? '학부모 안내 문구가 준비됐어요'
    : key === 'safety' ? '학교안전공제회 안내 문구'
    : key === 'legal' ? '법정감염병 안내 문구가 준비됐어요'
    : '경조사 안내 문구가 준비됐어요';
  const sub = `${name ? name + ' · ' : ''}${NOTICE_SUB[key] || ''}`;

  let fieldsHTML = '';
  if (key === 'field') {
    fieldsHTML = `<div class="ntfields">
        <label class="ntf"><span>기간 시작</span><input type="date" id="ntFrom" value="${esc(v.from)}"></label>
        <label class="ntf"><span>기간 끝</span><input type="date" id="ntTo" value="${esc(v.to)}"></label>
        <label class="ntf"><span>목적지</span><input type="text" id="ntDest" value="${esc(v.dest)}" placeholder="예: 제주도"></label>
        <label class="ntf"><span>누적 사용 기간</span><input type="text" id="ntAccum" value="${esc(v.accum)}" placeholder="예: 2일"></label>
      </div>`;
  } else if (key === 'wedding') {
    fieldsHTML = `<div class="ntfields two">
        <label class="ntf"><span>날짜</span><input type="date" id="ntWedDate" value="${esc(v.date)}"></label>
        <label class="ntf"><span>사유</span><input type="text" id="ntReason" value="${esc(v.reason)}" placeholder="예: 형제·자매 결혼 등"></label>
      </div>`;
  } else if (key === 'funeral') {
    fieldsHTML = `<div class="ntfields three">
        <label class="ntf"><span>시작일</span><input type="date" id="ntFrom" value="${esc(v.from)}"></label>
        <label class="ntf"><span>끝일</span><input type="date" id="ntTo" value="${esc(v.to)}"></label>
        <label class="ntf"><span>사유</span><input type="text" id="ntReason" value="${esc(v.reason)}" placeholder="예: 조부모상, 외조부모상, 부모상 등"></label>
      </div>`;
  } else if (key === 'legal') {
    fieldsHTML = `<div class="ntfields two">
        <label class="ntf"><span>시작일</span><input type="date" id="ntFrom" value="${esc(v.from)}"></label>
        <label class="ntf"><span>병명</span><input type="text" id="ntIllness" value="${esc(v.illness)}" placeholder="예: 인플루엔자, 수두"></label>
      </div>`;
  }

  openModal({
    key: 'noticePopup', size: 'wide', title, sub,
    body: `<div class="ntpop" data-ntkey="${esc(key)}">
      ${fieldsHTML}
      <pre class="ntbox" id="ntBox">${esc(textOf())}</pre>
      <div class="nt-hint">원문 그대로 · 복사해서 학부모님께 보내세요</div>
    </div>`,
    footer: `<button class="btn soft" data-a="close">닫기</button><div class="push"></div><button class="btn primary" data-a="copy">📋 복사</button>`,
    onMount: ({ el, close }) => {
      const box = el.querySelector('#ntBox');
      const repaint = () => { box.textContent = textOf(); };
      const bind = (id, fn) => {
        const inp = el.querySelector(id);
        if (!inp) return;
        const run = () => { fn(inp.value); repaint(); };
        inp.addEventListener('input', run);
        inp.addEventListener('change', run);
      };
      if (key === 'field') {
        const syncAccum = () => { if (accumAuto) { v.accum = accumText(studentId, v.from, v.to); const a = el.querySelector('#ntAccum'); if (a) a.value = v.accum; } };
        bind('#ntFrom', val => { v.from = val; syncAccum(); });
        bind('#ntTo', val => { v.to = val; syncAccum(); });
        bind('#ntDest', val => { v.dest = val; if (onDetail) onDetail(val); });
        bind('#ntAccum', val => {
          v.accum = val;
          const auto = accumText(studentId, v.from, v.to);
          accumAuto = !auto ? true : (val.trim() === auto || val.trim() === auto.replace(/일$/, ''));
        });
      } else if (key === 'wedding') {
        bind('#ntWedDate', val => { v.date = val; });
        bind('#ntReason', val => { v.reason = val; if (onDetail) onDetail(val); });
      } else if (key === 'funeral') {
        bind('#ntFrom', val => { v.from = val; });
        bind('#ntTo', val => { v.to = val; });
        bind('#ntReason', val => { v.reason = val; if (onDetail) onDetail(val); });
      } else if (key === 'legal') {
        bind('#ntFrom', val => { v.from = val; });
        bind('#ntIllness', val => { v.illness = val; if (onDetail) onDetail(val); });
      }
      el.querySelector('[data-a=close]').onclick = close;
      el.querySelector('[data-a=copy]').onclick = async () => {
        const ok = await copyText(textOf());
        toast(ok ? `복사했어요 · ${NOTICE_META[key].label} 안내 문구` : '복사하지 못했어요', ok ? 'ok' : 'err');
      };
    }
  });
}

function isISO(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')); }

/** 팝업에 받는 이름은 명단의 이름 — 성을 떼고 넣는다 (강하윤 → 하윤) */
function givenFromName(name) {
  return stripSurname(name || '');
}

/** 누적 사용 기간 기본값 — 지난 체험학습 수업일 + 이번 기간 수업일 (0이면 빈 칸) */
function accumText(studentId, from, to) {
  if (!studentId) return '';
  if (!isISO(from) || !isISO(to) || to < from) return '';
  return `${fieldTotalDays(studentId, from, to)}일`;
}

/* ══════════════════════════════════════════════════════════════
   v1.7.7 — 📋 안내 문구 복사 팝업 (체크 탭 · 출결 서류 미제출자만 보기 공통)
   · entries: [{ studentId, name, items: [{ id, label, due }] }] — 미제출·미완료 있는 학생만
   · 학생 고르기(안내 문구 탭과 같은 슬림 스타일) · 항목 체크박스(기본 전체 체크 · 쉼표로 한 문장)
   · 마감일 날짜 선택칸(직접 수정 · 지우면 문구에서 ○월 ○일 ○요일까지 자동 제외)
   · 복사 문구에는 학생 이름 0건
   ══════════════════════════════════════════════════════════════ */
export function openSendNoticePopup(opts = {}) {
  const entries = (Array.isArray(opts.entries) ? opts.entries : []).filter(e => e && Array.isArray(e.items) && e.items.length);
  if (!entries.length) { toast('미제출·미완료인 학생이 없습니다', 'err'); return; }
  const isISO = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
  const itemDue = it => (isISO(it.due) ? it.due : '');
  const mdOf = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso); return m ? `${Number(m[2])}/${Number(m[3])}` : ''; };

  let stuIdx = entries.findIndex(e => e.studentId === opts.studentId);
  if (stuIdx < 0) stuIdx = 0;
  let checked = new Set();
  let due = '';
  let dueManual = false;
  const cur = () => entries[stuIdx];
  const autoDue = () => {
    const dues = cur().items.filter(it => checked.has(it.id)).map(itemDue).filter(Boolean).sort();
    return dues[0] || '';
  };
  const resetStudent = idx => {
    stuIdx = Math.max(0, Math.min(entries.length - 1, idx));
    checked = new Set(cur().items.map(it => it.id));
    dueManual = false;
    due = autoDue();
  };
  resetStudent(stuIdx);

  const itemsHTML = () => cur().items.map(it => `<label class="senditem">
      <input type="checkbox" data-senditem="${esc(it.id)}" ${checked.has(it.id) ? 'checked' : ''}>
      <span class="senditem-t">${esc(it.label)}</span>
      ${itemDue(it) ? `<i class="senditem-d">${esc(mdOf(itemDue(it)))} 마감</i>` : ''}
    </label>`).join('');
  const namesSel = () => cur().items.filter(it => checked.has(it.id)).map(it => it.label);

  openModal({
    key: 'sendNotice', size: 'default', closable: true,
    title: '📋 안내 문구 복사',
    sub: '학생을 고르고 항목·마감일을 확인한 뒤 복사하세요 — 학생 이름은 문구에 들어가지 않아요',
    body: `<div class="sendpop">
      <div class="ntc-slim send-slim">
        <span class="ntc-lb">👤 학생 고르기</span>
        <select id="sendStudent" class="ntc-sel" aria-label="학생 고르기">
          ${entries.map((e, i) => `<option value="${i}" ${i === stuIdx ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}
        </select>
        <span class="ntc-hint">${esc(opts.studentHint || '미제출·미완료 있는 학생만')}</span>
      </div>
      <div class="send-lb">항목 <span>여러 건은 쉼표(, )로 한 문장에 묶여요 · 체크를 풀면 그 건만 빠져요</span></div>
      <div class="send-items" id="sendItems">${itemsHTML()}</div>
      <div class="send-row">
        <label class="send-due"><span>마감일</span><input type="date" id="sendDue" value="${esc(due)}" aria-label="마감일"></label>
        <button type="button" class="btn sm soft" id="sendDueClear" title="날짜를 비우면 문구에서 날짜 부분이 빠집니다">날짜 지우기</button>
      </div>
      <pre class="ntbox" id="sendBox"></pre>
      <div class="send-hint">${esc(opts.hint || '마감일을 직접 고치거나 지울 수 있어요')}</div>
    </div>`,
    footer: `<button class="btn soft" data-a="close">닫기</button><div class="push"><button class="btn primary" data-a="copy">📋 복사</button></div>`,
    onMount: ({ el, close }) => {
      const box = el.querySelector('#sendBox');
      const dueInp = el.querySelector('#sendDue');
      const paint = () => {
        const names = namesSel();
        box.textContent = names.length ? sendNoticeText({ names, date: due }) : '항목을 하나 이상 체크해 주세요.';
        if (dueInp.value !== due) dueInp.value = due;
      };
      const syncAuto = () => { if (!dueManual) due = autoDue(); };
      el.querySelector('#sendStudent').onchange = e => {
        resetStudent(Number(e.target.value) || 0);
        el.querySelector('#sendItems').innerHTML = itemsHTML();
        paint();
      };
      el.querySelector('#sendItems').addEventListener('change', e => {
        const cb = e.target.closest('[data-senditem]');
        if (!cb) return;
        if (cb.checked) checked.add(cb.dataset.senditem); else checked.delete(cb.dataset.senditem);
        syncAuto();
        paint();
      });
      const onDue = () => { due = isISO(dueInp.value) ? dueInp.value : ''; dueManual = true; paint(); };
      dueInp.addEventListener('input', onDue);
      dueInp.addEventListener('change', onDue);
      el.querySelector('#sendDueClear').onclick = () => { due = ''; dueManual = true; paint(); };
      paint();
      el.querySelector('[data-a=close]').onclick = close;
      el.querySelector('[data-a=copy]').onclick = async () => {
        const names = namesSel();
        if (!names.length) { toast('항목을 먼저 체크해 주세요', 'err'); return; }
        const ok = await copyText(sendNoticeText({ names, date: due }));
        toast(ok ? '안내 문구를 복사했습니다 — 붙여넣기 하세요' : '복사하지 못했습니다', ok ? 'ok' : 'err');
      };
    }
  });
}
