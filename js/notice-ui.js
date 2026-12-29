/* ══════════════════════════════════════════════════════════════
   notice-ui.js — v1.7.0 📋 학부모 안내 문구 팝업 · 출석인정 사유 고르기 (데스크탑·아이패드)
   · 출결에서 체험학습·경조사(결혼/사망·상)를 고르면 바로 이 팝업이 뜬다.
   · 체험학습은 기간·목적지·누적 사용 기간을 채우면 문구가 바로 바뀐다.
   · 📋 복사 한 번으로 학부모님께 보낼 글을 클립보드에 담는다.
   ══════════════════════════════════════════════════════════════ */
import { openModal, toast, copyText } from './ui.js';
import { esc, todayISO, addDaysISO, shortMD } from './util.js';
import { NOTICE_TPL, NOTICE_META, withName, fieldNotice, mdSlash, spanDays, noticeForKind } from './notice.js';

/** 출석인정 사유 고르기 — 체험학습 / 경조사(결혼) / 경조사(사망·상) */
export function openFieldKindChooser({ name, onPick }) {
  openModal({
    key: 'fieldKind', size: 'slim', title: '출석인정 사유를 골라 주세요',
    sub: `${name ? name + ' · ' : ''}고르면 안내 문구가 바로 열려요`,
    body: `<div class="picklist">
      <button class="pickrow" data-kind="체험학습"><span class="no">🏞</span><span class="nm">체험학습</span><span class="sub">학교장허가 교외체험학습 · 기간·누적 일수 자동</span></button>
      <button class="pickrow" data-kind="경조사-결혼"><span class="no">💍</span><span class="nm">경조사 — 결혼</span><span class="sub">1일간 · 청첩장 등</span></button>
      <button class="pickrow" data-kind="경조사-상"><span class="no">🕯️</span><span class="nm">경조사 — 사망(상)</span><span class="sub">5일 / 3일 · 사망진단서 등</span></button>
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
  const name = String(opts.name || '').trim();
  const kind = opts.kind || '체험학습';
  const meta = NOTICE_META[kind] || NOTICE_META.field;
  const date = opts.date || todayISO();
  const v = {
    from: opts.from || date,
    to: opts.to || addDaysISO(opts.from || date, kind === '체험학습' ? 1 : 0),
    dest: opts.dest || '',
    accum: opts.accum || '',
  };
  const isField = kind === '체험학습' || kind === 'field';
  const isSafety = kind === 'safety' || kind === '학교안전공제회';
  const textOf = () => {
    if (isField) {
      const okD = /^\d{4}-\d{2}-\d{2}$/.test(v.from) && /^\d{4}-\d{2}-\d{2}$/.test(v.to);
      return fieldNotice({
        period: okD ? `${mdSlash(v.from)}~${mdSlash(v.to)}` : 'O/O~O/O',
        days: okD ? `${Math.max(1, spanDays(v.from, v.to))}일간` : 'O일간',
        dest: v.dest, accum: v.accum ? (/일$/.test(v.accum) ? v.accum : v.accum + '일') : '',
      });
    }
    if (isSafety) return withName(NOTICE_TPL.safety, name || 'OO');
    return kind === '경조사-결혼' ? NOTICE_TPL.wedding : NOTICE_TPL.funeral;
  };
  const title = isField ? '학부모 안내 문구가 준비됐어요'
    : isSafety ? '학교안전공제회 안내 문구'
    : '경조사 안내 문구가 준비됐어요';
  const sub = `${name ? name + ' · ' : ''}${meta.kind === '체험학습' ? '체험학습(출석인정)' : isSafety ? '학교안전공제회 보상 청구' : meta.kind === '경조사-결혼' ? '경조사(결혼) · 1일간' : '경조사(사망·상) · 5일 / 3일'}`;

  openModal({
    key: 'noticePopup', size: 'wide', title, sub,
    body: `<div class="ntpop">
      <div class="ntstrip">${isField ? '⚡ 출석인정으로 저장됐어요 · 아래 <b class="fillkey">파란 글씨</b> 칸을 채우면 문구가 바로 바뀝니다' : isSafety ? '👤 받침이 있으면 이름 뒤에 <b>이</b>가 붙어요 — 하준 → 하준이의' : '⚡ 출석인정으로 저장됐어요 · ○ 부분만 상황에 맞게 채워 보내세요'}</div>
      ${isField ? `<div class="ntfields">
        <label class="ntf"><span>기간 시작</span><input type="date" id="ntFrom" value="${esc(v.from)}"></label>
        <label class="ntf"><span>기간 끝</span><input type="date" id="ntTo" value="${esc(v.to)}"></label>
        <label class="ntf"><span>목적지</span><input type="text" id="ntDest" value="${esc(v.dest)}" placeholder="예: 제주도"></label>
        <label class="ntf"><span>누적 사용 기간</span><input type="text" id="ntAccum" value="${esc(v.accum)}" placeholder="예: 2일"></label>
      </div>` : ''}
      <pre class="ntbox" id="ntBox">${esc(textOf())}</pre>
      <div class="nt-hint">원문 그대로 · 복사해서 학부모님께 보내세요</div>
    </div>`,
    footer: `<button class="btn soft" data-a="close">닫기</button><div class="push"></div><button class="btn primary" data-a="copy">📋 복사</button>`,
    onMount: ({ el, close }) => {
      const box = el.querySelector('#ntBox');
      const repaint = () => { box.textContent = textOf(); };
      const bind = (id, key) => {
        const inp = el.querySelector(id);
        if (!inp) return;
        inp.addEventListener('input', () => { v[key] = inp.value.trim ? inp.value.trim() : inp.value; repaint(); });
        inp.addEventListener('change', () => { v[key] = inp.value; repaint(); });
      };
      bind('#ntFrom', 'from'); bind('#ntTo', 'to'); bind('#ntDest', 'dest'); bind('#ntAccum', 'accum');
      el.querySelector('[data-a=close]').onclick = close;
      el.querySelector('[data-a=copy]').onclick = async () => {
        const ok = await copyText(textOf());
        toast(ok ? `복사했어요 · ${isField ? '체험학습' : isSafety ? '학교안전공제회' : '경조사'} 안내 문구` : '복사하지 못했어요', ok ? 'ok' : 'err');
      };
    }
  });
}
