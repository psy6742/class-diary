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
  mdSlash, mdWd, schoolDaysBetween, fieldTotalDays, templateBody, stripSurname,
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
      <button class="pickrow" data-kind="법정감염병"><span class="no">🦠</span><span class="nm">법정감염병</span><span class="sub">완치시까지 · 격리기간 증빙서류</span></button>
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

  /* 입력값 */
  const v = {
    from: opts.from || date,
    to: opts.to || addDaysISO(opts.from || date, key === 'field' ? 1 : 0),
    date: opts.date || date,
    dest: opts.dest || '',
    accum: '',
    reason: '',
    illness: '',
  };
  let accumAuto = true;
  if (key === 'field') {
    v.accum = accumText(studentId, v.from, v.to);
  }

  const textOf = () => {
    if (key === 'field') {
      const okD = isISO(v.from) && isISO(v.to) && v.to >= v.from;
      return fieldNotice({
        period: okD ? `${mdSlash(v.from)}~${mdSlash(v.to)}` : 'O/O~O/O',
        days: okD ? `${schoolDaysBetween(v.from, v.to)}일간` : 'O일간',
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

  const strip = key === 'field' ? '⚡ 출석인정으로 저장됐어요 · 아래 <b class="fillkey">파란 글씨</b> 칸을 채우면 문구가 바로 바뀝니다'
    : key === 'wedding' ? '⚡ 출석인정으로 저장됐어요 · 날짜와 사유를 넣으면 문구가 바로 바뀝니다'
    : key === 'funeral' ? '⚡ 출석인정으로 저장됐어요 · 시작일·끝일과 사유를 넣으면 문구가 바로 바뀝니다'
    : key === 'legal' ? '⚡ 출석인정으로 저장됐어요 · 시작일과 병명을 넣으면 문구가 바로 바뀝니다'
    : '👤 받침이 있으면 이름 뒤에 <b>이</b>가 붙어요 — 하윤 → 하윤이의';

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
      <div class="ntstrip">${strip}</div>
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
        bind('#ntDest', val => { v.dest = val; });
        bind('#ntAccum', val => {
          v.accum = val;
          const auto = accumText(studentId, v.from, v.to);
          accumAuto = !auto ? true : (val.trim() === auto || val.trim() === auto.replace(/일$/, ''));
        });
      } else if (key === 'wedding') {
        bind('#ntWedDate', val => { v.date = val; });
        bind('#ntReason', val => { v.reason = val; });
      } else if (key === 'funeral') {
        bind('#ntFrom', val => { v.from = val; });
        bind('#ntTo', val => { v.to = val; });
        bind('#ntReason', val => { v.reason = val; });
      } else if (key === 'legal') {
        bind('#ntFrom', val => { v.from = val; });
        bind('#ntIllness', val => { v.illness = val; });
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
