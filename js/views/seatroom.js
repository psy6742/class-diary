/* ══════════════════════════════════════════════════════════════
   views/seatroom.js — v1.5 🪑 학생과 함께 자리 정하기 (전체화면)
   · 정보 › 자리배치도 카드의 [🪑 학생과 함께 자리 정하기] 버튼으로 연다
   · 교실 TV·프로젝터에 띄우는 화면 — 뒤의 학급일지 내용은 완전히 가린다
   · 책상 구성(몇 명씩 짝 · 몇 열 · 몇 줄)에 맞춰 책상이 자동으로 깔린다
     - 책상의 ＋/− 로 그 자리만 한 칸 늘리거나 줄인다 (홀수 인원 · 3명 자리)
     - 빈 책상의 × 로 남는 책상 칸을 뺀다 (↺ 로 되돌리기)
   · 열·줄 격자만 깔고 '분단' 구분 표시(라벨·외곽 박스)는 두지 않는다
   · 🎨 모둠 묶기 — 모둠 색을 고른 뒤 '자리 칸'을 누르면 그 자리 칸만 그 색으로 묶인다
     (짝 책상도 왼쪽 자리·오른쪽 자리를 따로따로 다른 모둠으로 쪼갤 수 있다)
     · 같은 색을 다시 누르면 그 자리만 풀리고, '지우기'로 누르면 그 자리만 0으로 풀린다
     · 책상 위 번호 뱃지를 누르면 그 책상의 모든 자리를 한꺼번에 같은 모둠으로
     같은 모둠이면서 위아래·좌우로 붙은 자리 칸들은 '한 덩어리' 외곽선(SVG path) 하나로 감싸고,
     모둠 배지('1모둠')는 덩어리마다 1개만 왼쪽 위 자리 칸 모서리에 붙인다 (mooutline.js)
     (자리 확정 시 정보 › 자리배치도·A4 출력용 파일에도 그대로 담긴다)
   · 🎲 번호 랜덤 매기기 → 자리 칸마다 1~총 자리 수 번호를 새로 섞는다 (v1.5.1)
     · 번호는 책상이 아니라 '자리 칸(.sr-slot)'마다 매긴다 — 2인 책상이면 왼쪽 자리·오른쪽 자리가
       각각 다른 번호(예: 24자리면 1~24번)를 갖는다
   · 칠판 안쪽 오른쪽 끝의 🎲 주사위 버튼 → 대기열에 남은 학생 중 1명을 뽑는다
     - 누르면 곧바로 나오지 않고, 남은 이름들이 칠판 안에서 위→아래로 드르륵~ 지나가다
       (처음엔 빠르게, 끝으로 갈수록 느려지며) 최종 이름에 딱 멈춘다 — 슬롯/롤렛 애니메이션
       · 지나갈 때마다 가벼운 우드 클릭 톤(playTickSound), 멈추는 순간 '딩동!'(playDingDongSound)
     - 멈춘 이름은 30초 동안 칠판에 그대로 있고, 30초가 지나면 다시 "다음은 누구 차례?"로 돌아간다
       (30초 안에 그 학생을 자리에 앉히거나, 대기열이 0명이 되면 타이머를 정리한다)
     - 대기열이 0명이 되면 "자기 이름이 적힌 자리에 앉으세요!"가 뜨고 주사위는 사라진다
   · 오른쪽 대기열의 이름을 책상으로 끌어다 놓는다 (마우스·터치 Pointer Events)
     - 빈 자리 칸 → 그 자리의 번호가 사라지고 이름이 보인다 (학생을 빼면 다시 번호가 보인다)
     - 학생이 있는 책상 → 그 학생은 대기열로 돌아가고 새 학생이 앉는다
     - 앉은 학생을 누르거나 대기열로 끌어다 놓으면 빠진다
   · 이전 짝 중복 알림(ON/OFF) — 같은 책상(짝)이었거나, 1명씩 대형이면 좌우 옆자리였던 학생은
     그 자리 자체를 붉은 테두리 + '10·11월 짝' 배지로 표시한다 (위쪽 알림 배너 없음)
   · ✅ 자리 확정하기 → 그 달 자리배치도(y.seats[YYYY-MM])로 저장하고 닫는다
   ══════════════════════════════════════════════════════════════ */
import { S, Y, students, touch, seatNumRuleOf, saveSeatNumRuleYear, saveSeatNumRuleMonth } from '../store.js';
import { esc, todayISO } from '../util.js';
import { toast, confirmDlg, openModal } from '../ui.js';
import { drawGroupOutlines } from './mooutline.js';
import { currentRotation } from '../layout.js';

const MONTHS = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2];
const PAIR_OPTS = [1, 2, 3, 4];
const COL_OPTS = [2, 3, 4, 5];
const ROW_OPTS = [2, 3, 4, 5, 6];
const MAX_SEATS = 6;                       // 책상 하나에 최대 6명까지
const MIN_GROUPS = 2;                      // 🎨 모둠 수 최소·최대 (v1.5 — 늘리기/줄이기)
const MAX_GROUPS = 10;

export function ymOf(month) {
  const y = month >= 3 ? S.year : S.year + 1;
  return `${y}-${String(month).padStart(2, '0')}`;
}
export function monthOfYM(ym) {
  const m = Number(String(ym).slice(5, 7));
  return MONTHS.includes(m) ? m : 12;
}
export function currentYM() {
  const t = todayISO().slice(0, 7);
  return MONTHS.map(ymOf).includes(t) ? t : ymOf(12);
}

let CUR = null;
const seq = n => Array.from({ length: n }, (_, i) => i + 1);
const clamp = (v, lo, hi, dflt) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : dflt;
};
const nameOf = sid => {
  const s = CUR && CUR.students.find(x => x.id === sid);
  return s ? s.name : '';
};
const dlabel = di => {
  const arr = (CUR && CUR.slotNums && Array.isArray(CUR.slotNums[di])) ? CUR.slotNums[di].filter(v => v != null) : [];
  if (!arr.length) return '이 책상';
  const lo = Math.min(...arr), hi = Math.max(...arr);
  return lo === hi ? `${lo}번 자리` : `${lo}~${hi}번 자리`;
};

/* ── v1.5.1 — 번호는 책상이 아니라 자리 칸마다 ── */
/** 책상 하나의 자리 칸별 번호 배열 — 자리 수가 바뀌어도 길이를 맞춰 준다 */
function slotNs(R, di) {
  const n = R.seatsOf[di] || 0;
  let arr = R.slotNums[di];
  if (!Array.isArray(arr)) arr = R.slotNums[di] = [];
  while (arr.length < n) arr.push(null);
  if (arr.length > n) arr.length = n;
  return arr;
}

/** 지금 보이는(뺀 책상 제외) 자리 칸 [책상, 자리] 목록 — 책상 순서 · 자리 칸 순서 */
function activeRefs(R) {
  const out = [];
  R.seatsOf.forEach((n, di) => {
    if (R.gone.includes(di)) return;
    for (let si = 0; si < n; si++) out.push([di, si]);
  });
  return out;
}

/** 1번부터 차례대로 — 책상 순서 · 자리 칸 순서 (뺀 책상은 번호 없음) */
function seqSlotNums(R) {
  let k = 1;
  return R.seatsOf.map((n, di) => Array.from({ length: n }, () => (R.gone.includes(di) ? null : k++)));
}

/* ── v1.5.2 — 🔢 번호 범위 · 제외 번호 ──
   · 처음 열면 번호는 비어 있다 (바로 🎲 랜덤 · ✏️ 직접)
   · 범위는 '1~12, 51~62' 처럼 여러 구간, 제외는 '4, 15' 처럼
   · 규칙은 학년도 기본값으로 저장하거나 그 달만 고칠 수 있다 */
const NUMBER_MAX = 999;

/** '1~12, 51~62' · '1-12' · '1, 3, 5' → [1..12, 51..62] (쓰인 순서대로, 중복 없이) */
function parseNumList(text) {
  const out = [];
  const seen = new Set();
  String(text || '').split(/[,，·;\s]+/).forEach(tok => {
    if (!tok) return;
    const m = tok.match(/^(\d{1,3})\s*[~\-–]\s*(\d{1,3})$/);
    if (m) {
      let a = Number(m[1]), b = Number(m[2]);
      if (!Number.isFinite(a) || !Number.isFinite(b)) return;
      if (a > b) { const t = a; a = b; b = t; }
      a = Math.max(1, a); b = Math.min(NUMBER_MAX, b);
      for (let n = a; n <= b; n++) { if (!seen.has(n)) { seen.add(n); out.push(n); } }
      return;
    }
    if (/^\d{1,3}$/.test(tok)) {
      const n = Number(tok);
      if (n >= 1 && n <= NUMBER_MAX && !seen.has(n)) { seen.add(n); out.push(n); }
    }
  });
  return out;
}

/** 지금 규칙에서 쓸 수 있는 번호 — 범위가 비어 있으면 1~자리 수 */
function validNums(R) {
  const rule = R.rule || {};
  const range = parseNumList(rule.ranges);
  const base = range.length ? range : seq(Math.max(1, capacity(R)));
  const ex = new Set(parseNumList(rule.exclude));
  return base.filter(n => !ex.has(n));
}

function usedNums(R) {
  const used = new Set();
  R.seatsOf.forEach((n, di) => {
    if (R.gone.includes(di)) return;
    slotNs(R, di).forEach(v => { if (v != null) used.add(v); });
  });
  return used;
}

/** 규칙 안에서 아직 안 쓰인 다음 번호 (없으면 null) */
function nextNumInRule(R) {
  const used = usedNums(R);
  for (const n of validNums(R)) if (!used.has(n)) return n;
  return null;
}

/** 번호를 전부 지운다 */
function clearSlotNums(R) {
  R.slotNums = R.seatsOf.map(n => Array.from({ length: n }, () => null));
}

/** 규칙대로 자리 칸에 번호를 매긴다 — 순서대로(seq) 또는 섞어서(random) */
function fillNumbersFromRule(R, random) {
  const refs = activeRefs(R);
  const list = validNums(R).slice();
  if (random) {
    for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  }
  const pick = list.slice(0, refs.length);
  clearSlotNums(R);
  refs.forEach(([di, si], i) => { if (i < pick.length) slotNs(R, di)[si] = pick[i]; });
  return { filled: pick.length, left: Math.max(0, refs.length - pick.length), pool: list.length };
}

/** 규칙을 사람이 읽기 쉽게 — '1~12, 51~62 · 제외 4' */
function ruleText(rule) {
  const r = String((rule && rule.ranges) || '').trim();
  const e = String((rule && rule.exclude) || '').trim();
  if (!r && !e) return '1~' + '자리 수';
  return `${r || '1~자리 수'}${e ? ` · 제외 ${e}` : ''}`;
}
function ruleShort(rule) {
  const r = String((rule && rule.ranges) || '').trim();
  const e = String((rule && rule.exclude) || '').trim();
  if (!r && !e) return '정하기 전';
  return `${r || '1~자리 수'}${e ? ` · 제외 ${e}` : ''}`;
}

export function isSeatRoomOpen() { return !!CUR; }

/* ══════════════════ 열기 / 닫기 ══════════════════ */
export function openSeatRoom(opts = {}) {
  if (CUR) closeRoom(true);
  const R = {
    ym: opts.ym || currentYM(),
    pair: 2, cols: 3, rows: 4,
    slotNums: [], desks: [], seatsOf: [], gone: [],
    dup: true, pen: false, penN: 0,
    students: students(),
    dirty: false, conflicts: [], dups: { sids: new Map() }, last: '', clockT: 0,
    pick: null, lastPick: null,          // 🎲 칠판 주사위로 뽑힌 학생 / 직전에 뽑힌 학생
    rolling: false, rollTimers: [],      // 🎲 롤링 중복 클릭 막기 / 롤링 타이머
    pickT: 0, pickHold: 30000,           // 🎲 뽑힌 이름을 칠판에 두는 시간 (30초)
    groups: [], moOn: false, moG: 1, moN: 6,   // 🎨 모둠 묶기 — 자리 칸별 모둠 번호([책상][자리] 0=없음) / 모드 / 고른 모둠 / 모둠 수(2~10)
    rule: { ranges: '', exclude: '', from: 'none' },   // 🔢 번호 범위·제외 번호 (학년도 기본 / 이번 달)
    moObs: null, moObsHost: null,        // 🎨 한 덩어리 외곽선 — 크기 변화 감시
    onClose: typeof opts.onClose === 'function' ? opts.onClose : null,
    el: null,
  };
  CUR = R;
  const el = document.createElement('div');
  el.className = 'seatroom';
  el.id = 'seatRoom';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', '학생과 함께 자리 정하기');
  R.el = el;
  loadRecord(R, R.ym);
  document.body.appendChild(el);
  el.addEventListener('pointerdown', onDown);
  el.addEventListener('click', onClickRoom);
  R.onKey = ev => { if (ev.key === 'Escape') { ev.preventDefault(); closeRoom(); } };
  document.addEventListener('keydown', R.onKey);
  document.body.classList.add('sr-open');
  window.__seatRoom = {
    get state() { return snapshot(); },
    place: (name, deskIdx, slotIdx) => {
      const s = CUR && CUR.students.find(x => x.name === name);
      if (!s) return false;
      placeAt(s.id, deskIdx, slotIdx == null ? null : slotIdx, null, null);
      return true;
    },
    lift: name => {
      const s = CUR && CUR.students.find(x => x.name === name);
      if (!s) return false;
      const at = CUR.desks.findIndex(d => d.includes(s.id));
      if (at < 0) return false;
      liftRaw(at, CUR.desks[at].indexOf(s.id));
      afterChange(`${s.name} 학생을 대기열로 뺐습니다`);
      return true;
    },
    roll: () => rollPick(),
    openRule: () => openNumRule(),
    setRule: (ranges, exclude, scope) => {
      if (!CUR) return null;
      const rule = { ranges: String(ranges || ''), exclude: String(exclude || '') };
      if (scope === 'year') saveSeatNumRuleYear({ ...rule, ym: CUR.ym });
      else if (scope === 'month') saveSeatNumRuleMonth(CUR.ym, rule);
      CUR.rule = { ...rule, from: scope === 'year' ? 'year' : scope === 'month' ? 'month' : CUR.rule.from };
      const res = fillNumbersFromRule(CUR, false);
      CUR.dirty = true; touch(); afterChange(`번호 규칙 — ${ruleText(CUR.rule)}`);
      return res;
    },
    hold: ms => { if (CUR) { CUR.pickHold = Math.max(200, Number(ms) || 0); return CUR.pickHold; } return 0; },
    outline: () => drawMoOutline(),
    close: () => closeRoom(true),
  };
  window.__srAudio = SR_AUDIO;
  render();
  R.clockT = setInterval(tickClock, 10000);      // 벽시계 분침이 실제 시각대로 움직이게
  if (typeof ResizeObserver === 'function') {
    R.moObs = new ResizeObserver(() => { if (CUR === R) scheduleMoOutline(); });
  }
  R.onResize = () => scheduleMoOutline();
  window.addEventListener('resize', R.onResize);
}

/** 벽시계만 다시 그린다 (화면 전체를 다시 그리지 않음) */
function tickClock() {
  const R = CUR;
  if (!R || !R.el) return;
  if (typeof document !== 'undefined' && document.hidden) return;   // v1.8.2 — 백그라운드에선 건너뛴다
  const c = R.el.querySelector('.sr-clock');
  if (c) c.innerHTML = clockSVG();
}

async function closeRoom(silent) {
  const R = CUR;
  if (!R) return;
  if (!silent && R.dirty) {
    const ok = await confirmDlg(
      `아직 저장하지 않은 자리가 있어요.<br><span style="color:#8D8878">저장하려면 <b>✅ 자리 확정하기</b>를 누르세요.</span><br><br>그냥 닫을까요?`,
      { ok: '그냥 닫기', cancel: '계속 정하기' }
    );
    if (!ok) return;
  }
  if (R.clockT) { clearInterval(R.clockT); R.clockT = 0; }
  stopRoll(R);
  if (R.pickT) { clearTimeout(R.pickT); R.pickT = 0; }
  if (R.moObs) { try { R.moObs.disconnect(); } catch (e) { } R.moObs = null; R.moObsHost = null; }
  window.removeEventListener('keydown', R.onKey);
  window.removeEventListener('resize', R.onResize);
  if (R.el && R.el.parentNode) R.el.remove();
  document.body.classList.remove('sr-open');
  CUR = null;
  window.__seatRoom = null;
  if (R.onClose) { try { R.onClose(); } catch (e) { console.warn(e); } }
}

function snapshot() {
  const R = CUR;
  if (!R) return null;
  return {
    ym: R.ym, month: monthOfYM(R.ym), pair: R.pair, cols: R.cols, rows: R.rows,
    deskCount: R.cols * R.rows, capacity: capacity(R),
    nums: R.slotNums.map(a => { const v = (a || []).filter(x => x != null); return v.length ? Math.min(...v) : null; }),
    slotNums: R.slotNums.map(a => (Array.isArray(a) ? a.slice() : [])),
    seatsOf: R.seatsOf.slice(), gone: R.gone.slice(), pen: R.pen,
    desks: R.desks.map(d => d.map(sid => (sid ? nameOf(sid) : null))),
    queue: poolList().map(s => s.name),
    pick: R.pick ? nameOf(R.pick) : null, lastPick: R.lastPick ? nameOf(R.lastPick) : null,
    rolling: !!R.rolling, pickHold: R.pickHold, pickT: !!R.pickT,
    groups: (R.groups || []).map(a => (Array.isArray(a) ? a.slice() : [])), moOn: !!R.moOn, moG: R.moG, moN: R.moN,
    numRule: { ...(R.rule || {}) }, validNums: validNums(R), ruleText: ruleText(R.rule),
    dice: !!R.el && !!R.el.querySelector('[data-sr="roll"]'),
    conflicts: R.conflicts.map(c => ({ pair: [nameOf(c.a), nameOf(c.b)], months: c.months.slice(), desk: c.desk + 1 })),
    dup: R.dup, dirty: R.dirty,
  };
}

/* ══════════════════ 기록 읽기 / 저장 ══════════════════ */
function blank(R, pair, cols, rows) {
  const n = cols * rows;
  R.pair = pair; R.cols = cols; R.rows = rows;
  R.seatsOf = Array.from({ length: n }, () => pair);
  R.desks = Array.from({ length: n }, () => Array.from({ length: pair }, () => null));
  R.gone = [];
  R.slotNums = R.seatsOf.map(n => Array.from({ length: n }, () => null));   // v1.5.2 — 처음엔 비어 있다
  R.groups = Array.from({ length: n }, (_, i) => Array.from({ length: R.seatsOf[i] }, () => 0));
}

/** 책상 하나의 자리 칸별 모둠 번호 배열 — 자리 수가 바뀌어도 길이를 맞춰 준다 */
function slotGs(R, di) {
  const n = R.seatsOf[di] || 0;
  let arr = R.groups[di];
  if (!Array.isArray(arr)) arr = R.groups[di] = [];
  while (arr.length < n) arr.push(0);
  if (arr.length > n) arr.length = n;
  return arr;
}

function loadRecord(R, ym) {
  const rec = (Y().seats || {})[ym];
  const ok = rec && rec.confirmed;
  R.rule = seatNumRuleOf(ym);              // v1.5.2 — 학년도 기본 / 이 달만 고친 번호 규칙
  const pair = clamp(ok ? rec.pair : 2, 1, 4, 2);
  const cols = clamp(ok ? rec.cols : 3, 2, 5, 3);
  const rows = clamp(ok ? rec.rows : 4, 2, 6, 4);
  blank(R, pair, cols, rows);
  const valid = new Set(R.students.map(s => s.id));
  if (ok) {
    const n = cols * rows;
    if (Array.isArray(rec.seatsOf) && rec.seatsOf.length === n) {
      R.seatsOf = rec.seatsOf.map(v => clamp(v, 1, MAX_SEATS, pair));
    } else if (Array.isArray(rec.desks)) {
      R.seatsOf = rec.desks.map(d => (Array.isArray(d) && d.length ? d.length : pair));
    }
    R.gone = Array.isArray(rec.gone) ? rec.gone.map(Number).filter(i => i >= 0 && i < n) : [];
    R.desks = Array.from({ length: n }, (_, i) => Array.from({ length: R.seatsOf[i] }, () => null));
    if (Array.isArray(rec.desks)) {
      rec.desks.forEach((d, di) => {
        if (di >= n || !Array.isArray(d)) return;
        d.forEach((sid, k) => { if (sid && valid.has(sid) && k < R.desks[di].length) R.desks[di][k] = sid; });
      });
    } else if (Array.isArray(rec.seats)) {
      let i = 0;
      R.desks.forEach(desk => desk.forEach((_, k) => { const sid = rec.seats[i++]; if (sid && valid.has(sid)) desk[k] = sid; }));
    }
    // 자리 칸 번호 (v1.5.1) — ① 새 기록: slotNums[책상][자리]
    //    ② 옛 기록: 책상별 nums[책상] 을 그 책상 번호 순서대로 자리 칸 번호로 옮긴다
    //       (2인 책상이면 번호 순서대로 1·2번, 3·4번 … 자리 칸마다 하나)
    R.slotNums = seqSlotNums(R);
    if (Array.isArray(rec.slotNums) && rec.slotNums.length === n) {
      R.slotNums = Array.from({ length: n }, (_, di) => {
        const src = Array.isArray(rec.slotNums[di]) ? rec.slotNums[di] : [];
        return Array.from({ length: R.seatsOf[di] }, (_, si) => {
          const v = Math.round(Number(src[si]));
          return Number.isFinite(v) && v >= 1 && v <= 999 ? v : null;
        });
      });
    } else if (Array.isArray(rec.nums) && rec.nums.length === n) {
      const order = R.seatsOf.map((_, di) => di)
        .sort((a, b) => (Number(rec.nums[a]) || 9999) - (Number(rec.nums[b]) || 9999) || a - b);
      let k = 1;
      const out = Array.from({ length: n }, (_, di) => Array.from({ length: R.seatsOf[di] }, () => null));
      order.forEach(di => {
        if (R.gone.includes(di)) return;
        out[di] = out[di].map(() => k++);
      });
      R.slotNums = out;
    }
    // 🎨 모둠 묶기 — ① 새 기록: 자리 칸별(slotGroups[책상][자리]) ② 옛 기록: 책상별(groups[책상] 숫자)
    //    옛 기록은 그 책상의 모든 자리에 같은 모둠이 들어가게 읽는다 (호환)
    R.moN = clamp(ok ? rec.groupCount : 6, 2, MAX_GROUPS, 6);   // 🎨 모둠 개수 (옛 기록은 6모둠)
    const okG = v => (Number(v) >= 1 && Number(v) <= MAX_GROUPS ? Number(v) : 0);
    if (Array.isArray(rec.slotGroups)) {
      R.groups = Array.from({ length: n }, (_, i) => {
        const src = Array.isArray(rec.slotGroups[i]) ? rec.slotGroups[i] : [];
        return Array.from({ length: R.seatsOf[i] }, (_, k) => okG(src[k]));
      });
    } else if (Array.isArray(rec.groups)) {
      R.groups = Array.from({ length: n }, (_, i) => {
        const g = okG(rec.groups[i]);
        return Array.from({ length: R.seatsOf[i] }, () => g);
      });
    }
  }
  R.pen = false;
  R.penN = 0;
  R.dirty = false;
  R.last = '';
  R.conflicts = computeConflicts(R);
}

function saveRecord(R) {
  const y = Y();
  y.seats = y.seats || {};
  // ✏️ 직접 매기기로 비워 둔 자리 칸은 남은 번호로 채운다 (규칙이 있으면 규칙 안의 남은 번호)
  let filled = 0;
  const refs = activeRefs(R);
  const used = new Set();
  refs.forEach(([di, si]) => { const v = slotNs(R, di)[si]; if (v != null) used.add(v); });
  const pool = validNums(R).filter(n => !used.has(n));
  let pi = 0, k = 1;
  refs.forEach(([di, si]) => {
    const arr = slotNs(R, di);
    if (arr[si] != null) return;
    let v = pi < pool.length ? pool[pi++] : null;
    if (v == null) { while (used.has(k)) k++; v = k; }
    arr[si] = v;
    used.add(v);
    filled++;
  });
  // 옛 앱(책상 단위 번호)이 읽어도 크게 틀리지 않게 — 책상마다 가장 작은 자리 번호를 함께 남긴다
  const deskNums = R.slotNums.map(a => {
    const v = (a || []).filter(x => x != null);
    return v.length ? Math.min(...v) : null;
  });
  const flat = [];
  R.desks.forEach((d, i) => { if (!R.gone.includes(i)) d.forEach(sid => flat.push(sid || null)); });
  // 자리 칸별 모둠 — slotGroups[책상][자리]. 옛 앱이 읽어도 틀리지 않게 groups(책상 단위)도 함께 남긴다
  const slotGroups = R.desks.map((_, i) => slotGs(R, i).slice());
  const deskGroups = slotGroups.map(a => (a.length && a.every(v => v === a[0]) ? a[0] : 0));
  y.seats[R.ym] = {
    layout: 'rows',
    pair: R.pair, cols: R.cols, rows: R.rows,
    nums: deskNums,
    slotNums: R.slotNums.map(a => (Array.isArray(a) ? a.slice() : [])),
    seatsOf: R.seatsOf.slice(),
    groups: deskGroups,
    slotGroups,
    groupCount: R.moN,          // 🎨 모둠 개수 (2~10)
    numRule: { ranges: String((R.rule || {}).ranges || ''), exclude: String((R.rule || {}).exclude || '') },   // 🔢 매길 때 쓴 번호 규칙
    gone: R.gone.slice(),
    desks: R.desks.map(d => d.slice()),
    seats: flat,
    filled: true, auto: false, confirmed: true,
    updatedAt: new Date().toISOString(),
  };
  return filled;
}

/* ══════════════════ 책상 배치 계산 ══════════════════ */
function capacity(R) {
  let cap = 0;
  R.seatsOf.forEach((n, i) => { if (!R.gone.includes(i)) cap += n; });
  return cap;
}

/** '짝' 묶음 — 1명씩 대형이면 같은 줄에서 (1열·2열) (3열·4열) … 처럼 2자리씩 짝 쌍으로만 */
function deskGroups(R) {
  const out = [];
  if (R.pair === 1) {
    for (let r = 0; r < R.rows; r++) {
      for (let c = 0; c + 1 < R.cols; c += 2) {          // 겹치지 않는 2자리 쌍
        const a = c * R.rows + r, b = (c + 1) * R.rows + r;
        if (R.gone.includes(a) || R.gone.includes(b)) continue;
        const x = R.desks[a] && R.desks[a][0], y = R.desks[b] && R.desks[b][0];
        if (x || y) out.push({ ids: [x, y].filter(Boolean), desk: x ? a : b });
      }
    }
    return out;
  }
  R.desks.forEach((d, i) => {
    if (R.gone.includes(i)) return;
    const ids = d.filter(Boolean);
    if (ids.length > 1) out.push({ ids, desk: i });
  });
  return out;
}

/* ══════════════════ 이전 짝 기록 ══════════════════ */
function pairKey(a, b) { return a < b ? `${a}|${b}` : `${b}|${a}`; }
const monthIdx = m => { const i = MONTHS.indexOf(m); return i < 0 ? 99 : i; };

/** 한 달 기록 → '짝(같은 책상 / 1명씩이면 좌우 옆자리)' 묶음 목록 */
function recordGroups(rec) {
  if (!rec) return [];
  if (Array.isArray(rec.desks)) {
    const pair = Number(rec.pair) || 2;
    const cols = Number(rec.cols) || 3, rows = Number(rec.rows) || 4;
    const gone = Array.isArray(rec.gone) ? rec.gone.map(Number) : [];
    const at = (di, k) => (Array.isArray(rec.desks[di]) ? rec.desks[di][k] : null);
    const out = [];
    if (pair === 1) {
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c + 1 < cols; c += 2) {        // 겹치지 않는 2자리 쌍
          const a = c * rows + r, b = (c + 1) * rows + r;
          if (gone.includes(a) || gone.includes(b)) continue;
          const x = at(a, 0), y = at(b, 0);
          if (x || y) out.push([x, y].filter(Boolean));
        }
      }
      return out;
    }
    rec.desks.forEach((d, di) => {
      if (di >= cols * rows || gone.includes(di) || !Array.isArray(d)) return;
      const ids = d.filter(Boolean);
      if (ids.length > 1) out.push(ids);
    });
    return out;
  }
  const seats = Array.isArray(rec.seats) ? rec.seats : [];
  if (rec.layout === 'divide') {              // 3분단 — 같은 분단에서 바로 앞뒤 줄이 옆자리
    const out = [];
    for (let c = 0; c < 3; c++) {
      for (let r = 0; r + 1 < seats.length / 3; r += 2) {
        const a = seats[r * 3 + c], b = seats[(r + 1) * 3 + c];
        if (a || b) out.push([a, b].filter(Boolean));
      }
    }
    return out;
  }
  const out = [];                             // 모둠(4명) — 2×2 이웃끼리
  for (let base = 0; base + 3 < seats.length; base += 4) {
    const g = seats.slice(base, base + 4);
    [[0, 1], [2, 3], [0, 2], [1, 3]].forEach(([i, j]) => { if (g[i] || g[j]) out.push([g[i], g[j]].filter(Boolean)); });
  }
  return out;
}

function pairHistory(R) {
  const out = new Map();                      // key → [월, …]
  const seats = Y().seats || {};
  Object.keys(seats).forEach(ym => {
    if (ym === R.ym) return;                  // 지금 정하고 있는 달은 빼고
    const rec = seats[ym];
    if (!rec || rec.auto || !rec.confirmed) return;   // 번호순으로 자동으로 깔아 둔 달은 '이전 짝'이 아니다
    const m = monthOfYM(ym);
    if (!MONTHS.includes(m)) return;
    recordGroups(rec).forEach(g => {
      for (let i = 0; i < g.length; i++) {
        for (let j = i + 1; j < g.length; j++) {
          const k = pairKey(g[i], g[j]);
          const list = out.get(k) || [];
          if (!list.includes(m)) list.push(m);
          out.set(k, list);
        }
      }
    });
  });
  return out;
}

function computeConflicts(R) {
  const hist = pairHistory(R);
  const out = [];
  deskGroups(R).forEach(g => {
    for (let i = 0; i < g.ids.length; i++) {
      for (let j = i + 1; j < g.ids.length; j++) {
        const months = hist.get(pairKey(g.ids[i], g.ids[j]));
        if (months && months.length) {
          out.push({
            a: g.ids[i], b: g.ids[j],
            months: months.slice().sort((x, y) => monthIdx(x) - monthIdx(y)),
            desk: g.desk,
          });
        }
      }
    }
  });
  return out;
}

/* ══════════════════ 그리기 ══════════════════ */
function poolList() {
  const R = CUR;
  const seated = new Set();
  R.desks.forEach((d, i) => { if (!R.gone.includes(i)) d.forEach(sid => { if (sid) seated.add(sid); }); });
  return R.students.filter(s => !seated.has(s.id));
}

function render() {
  const R = CUR;
  if (!R) return;
  const pool = poolList();
  // 뽑힌 학생이 자리에 앉아 대기열에서 빠지면 다음 뽑기 안내로 돌아간다
  if (R.pick && !pool.some(s => s.id === R.pick)) R.pick = null;
  if (!R.pick && R.pickT) { clearTimeout(R.pickT); R.pickT = 0; }   // 🎲 30초 타이머 정리
  R.dups = dupMarks(R);
  const list = R.el.querySelector('.sr-pool-list');
  const scroll = list ? list.scrollTop : 0;
  R.el.innerHTML = `${topHTML()}${configHTML()}${moHTML()}${alertHTML()}
    <div class="sr-body">${stageHTML(pool)}${poolHTML(pool)}</div>
    ${footHTML()}`;
  R.el.classList.toggle('sr-mo-on', !!R.moOn);      // 자리 칸을 눌러 묶는 중 — 커서·hover 표시
  const nl = R.el.querySelector('.sr-pool-list');
  if (nl) nl.scrollTop = scroll;
  scheduleMoOutline();          // 🎨 모둠 한 덩어리 외곽선 — 다시 그린 뒤 따라온다
}

function topHTML() {
  const R = CUR;
  const m = monthOfYM(R.ym);
  return `<div class="sr-top">
    <div class="sr-title">
      <div class="sr-tile" aria-hidden="true">🪑</div>
      <div class="sr-tt">
        <b>학생과 함께 자리 정하기</b>
        <small>${esc(S.settings.className || '우리 반')} · ${R.students.length}명 · 교실 화면에 띄워 함께 정합니다</small>
      </div>
    </div>
    <div class="sr-months" role="tablist" aria-label="자리배치도 달">
      ${MONTHS.map(x => {
    const rec = Y().seats && Y().seats[ymOf(x)];
    const has = !!(rec && rec.confirmed);
    return `<button data-sr="month" data-m="${x}" class="${x === m ? 'on' : ''} ${has ? 'has' : ''}" title="${x}월 자리배치${has ? ' · 확정됨' : ''}">${x}월</button>`;
  }).join('')}
    </div>
    <div class="sr-push"></div>
    <button class="btn sm soft" data-sr="close">✕ 닫기</button>
  </div>`;
}

function configHTML() {
  const R = CUR;
  const seg = (act, opts, cur, unit) => `<div class="seg mini sr-seg">${opts.map(v =>
    `<button data-sr="${act}" data-v="${v}" class="${cur === v ? 'on' : ''}">${unit ? v + unit : v}</button>`).join('')}</div>`;
  const cap = capacity(R);
  return `<div class="sr-config">
    <span class="sr-cfl">몇 명씩 짝</span>${seg('pair', PAIR_OPTS, R.pair, '명')}
    <span class="sr-cfl">몇 열</span>${seg('cols', COL_OPTS, R.cols, '')}
    <span class="sr-cfl">몇 줄</span>${seg('rows', ROW_OPTS, R.rows, '')}
    <button class="btn sm soft sr-mobtn ${R.moOn ? 'on' : ''}" data-sr="mo" aria-pressed="${R.moOn ? 'true' : 'false'}" title="모둠 색을 골라 책상을 눌러 묶습니다">🎨 모둠 묶기</button>
    <button class="btn sm soft sr-numbtn ${R.rule.from === 'month' ? 'on' : ''}" data-sr="numrule" title="번호 범위·제외 번호 — 학년도 기본값 또는 이번 달만">
      <span aria-hidden="true">🔢</span> 번호 설정${R.rule.from === 'none' ? '' : ` <span class="sum">${esc(ruleShort(R.rule))}</span>`}${R.rule.from === 'month' ? '<span class="mon">이번 달</span>' : ''}
    </button>
    <button class="btn sm soft sr-shuffle" data-sr="shuffle">🎲 번호 랜덤 매기기</button>
    <button class="btn sm soft sr-pen ${R.pen ? 'on' : ''}" data-sr="pen" aria-pressed="${R.pen ? 'true' : 'false'}" title="빈 자리 칸을 누른 순서대로 번호를 매깁니다">✏️ 번호 직접 매기기</button>
    <button class="sr-toggle ${R.dup ? 'on' : ''}" data-sr="dup" role="switch" aria-checked="${R.dup ? 'true' : 'false'}">
      <span class="sr-sw" aria-hidden="true"></span><span class="sr-tglabel">이전 짝 중복 알림</span><b>${R.dup ? 'ON' : 'OFF'}</b>
    </button>
  </div>`;
}

/** 🎨 모둠 묶기 — 모드가 켜졌을 때만 색 팔레트를 띄운다 */
function moHTML() {
  const R = CUR;
  if (!R || !R.moOn) return '';
  const chip = g => `<button class="sr-mob mo${g} ${R.moG === g ? 'on' : ''}" data-sr="mog" data-g="${g}" aria-pressed="${R.moG === g ? 'true' : 'false'}"><i class="sr-modot" aria-hidden="true"></i>${g}모둠</button>`;
  const nums = Array.from({ length: R.moN }, (_, i) => i + 1);
  return `<div class="sr-mopal">
    <span class="sr-mol"><span aria-hidden="true">🎨</span> 모둠 색 <b class="sr-mocntn" id="srMoN">${R.moN}개</b></span>
    ${nums.map(chip).join('')}
    <button class="sr-mob cnt" data-sr="moles" ${R.moN <= MIN_GROUPS ? 'disabled aria-disabled="true"' : ''} title="모둠 수 줄이기 (최소 ${MIN_GROUPS}모둠) — 사라진 모둠 번호는 지워집니다">−</button>
    <button class="sr-mob cnt" data-sr="momore" ${R.moN >= MAX_GROUPS ? 'disabled aria-disabled="true"' : ''} title="모둠 수 늘리기 (최대 ${MAX_GROUPS}모둠)">＋ 추가</button>
    <button class="sr-mob clr ${R.moG === 0 ? 'on' : ''}" data-sr="moclr" aria-pressed="${R.moG === 0 ? 'true' : 'false'}"><i class="sr-modot" aria-hidden="true"></i>지우기</button>
    <span class="sr-mohint">모둠을 고른 뒤 <b>자리 칸</b>을 누르면 그 자리만 묶여요 · 책상 <b>여백</b>을 누르면 책상 전체 · 같은 색을 다시 누르면 풀려요</span>
  </div>`;
}

function alertHTML() {
  const R = CUR;
  // ⚠️ 이전 짝 중복은 상단 배너로 띄우지 않는다 — 그 자리에 붉은 테두리로만 표시(dupMarks)
  return R.pen
    ? `<div class="sr-alerts"><div class="sr-tip"><span aria-hidden="true">✏️</span><span><b>번호 직접 매기기</b> — 빈 자리 칸을 누른 순서대로 번호가 매겨집니다 <span class="rule">(지금 규칙 <b>${esc(ruleText(R.rule))}</b>)</span> · 방금 매긴 자리를 다시 누르면 지워져요 · <b>✎</b> 로 원하는 숫자를 직접 입력</span></div></div>`
    : '';
}

/** 붉게 표시할 학생 — 상단 배너 대신 그 칸에 '10·11월 짝' 배지를 달기 위한 자료 */
function dupMarks(R) {
  const sids = new Map();                       // sid → Set(그 학생과 짝이었던 달)
  if (!R.dup) return { sids };
  R.conflicts.forEach(c => {
    [c.a, c.b].forEach(sid => {
      const set = sids.get(sid) || new Set();
      c.months.forEach(m => set.add(m));
      sids.set(sid, set);
    });
  });
  return { sids };
}

const dupLabel = (R, set) =>
  `${[...set].sort((a, b) => monthIdx(a) - monthIdx(b)).join('·')}월 ${R.pair === 1 ? '옆자리' : '짝'}`;

/** 교실 벽시계 — 지금 시각 */
function clockSVG() {
  const now = new Date();
  const h = now.getHours() % 12, m = now.getMinutes();
  const ha = (h + m / 60) * 30, ma = m * 6;
  let ticks = '';
  for (let i = 0; i < 12; i++) ticks += `<line x1="50" y1="7" x2="50" y2="${i % 3 ? 10 : 13}" transform="rotate(${i * 30} 50 50)"/>`;
  return `<svg viewBox="0 0 100 100" role="img" aria-label="교실 벽시계">
    <g stroke="#DCCDB5" stroke-width="2.4" stroke-linecap="round">${ticks}</g>
    <line x1="50" y1="50" x2="50" y2="29" stroke="#6E5B41" stroke-width="5.2" stroke-linecap="round" transform="rotate(${ha} 50 50)"/>
    <line x1="50" y1="50" x2="50" y2="19" stroke="#8A7659" stroke-width="3.6" stroke-linecap="round" transform="rotate(${ma} 50 50)"/>
    <circle cx="50" cy="50" r="4" fill="#6E5B41"/>
  </svg>`;
}

function stageHTML(pool) {
  const R = CUR;
  const groups = [];
  for (let c = 0; c < R.cols; c++) {
    const idx = [];
    let gmax = R.pair;
    for (let r = 0; r < R.rows; r++) {
      const di = c * R.rows + r;
      if (R.gone.includes(di)) continue;
      idx.push(di);
      const s = R.seatsOf[di] || R.pair;
      if (s > gmax) gmax = s;
    }
    const rows = idx.length || 1;
    // '분단' 라벨·외곽 박스 없이 책상 격자만 — 열은 이 칸으로만 나눈다
    groups.push(`<div class="sr-group" data-col="${c}" data-wide="${gmax > R.pair ? 1 : 0}" style="--w:${gmax};--rows:${rows};--gmax:${gmax}">
      <div class="sr-gbody">${idx.map(di => deskHTML(di, gmax)).join('')}</div>
    </div>`);
  }
  return `<div class="sr-stage">
    <div class="sr-scene">
      <div class="sr-teacher" aria-hidden="true"><b>선생님</b></div>
      <div class="sr-board">${chalkHTML(pool)}</div>
      <div class="sr-clock" aria-hidden="true">${clockSVG()}</div>
    </div>
    <div class="sr-floor" aria-hidden="true"></div>
    <div class="sr-desks">${groups.join('')}</div>
  </div>`;
}

/** 🎲 주사위 버튼 — 초록 판 안쪽 오른쪽 끝 */
function diceHTML(left, rolling) {
  return `<button class="sr-dice${rolling ? ' rolling' : ''}" data-sr="roll"${rolling ? ' aria-disabled="true"' : ''} title="대기열에 남은 ${left}명 중 한 명 뽑기" aria-label="대기열에 남은 ${left}명 중 한 명 뽑기">🎲</button>`;
}

/** 칠판 — 남은 학생이 있으면 🎲 주사위 + 뽑힌 이름, 다 앉으면 원래 안내 문구 */
function chalkHTML(pool) {
  const R = CUR;
  const left = pool.length;
  const picked = R.pick ? R.students.find(s => s.id === R.pick) : null;
  if (!left) {
    return `<div class="sr-chalk done"><span class="sr-chalk-txt">자기 이름이 적힌 자리에 앉으세요!</span></div>`;
  }
  const body = picked
    ? `<span class="sr-pick" role="status" aria-live="polite"><b class="sr-pick-num">${picked.num}번</b><b class="sr-pick-name">${esc(picked.name)}</b></span>`
    : `<span class="sr-chalk-txt tip">다음은 누구 차례?</span>`;
  return `<div class="sr-chalk ${picked ? 'picked' : 'tip'}">${body}${diceHTML(left, false)}</div>`;
}

function deskHTML(di, gmax) {
  const R = CUR;
  const desk = R.desks[di];
  const ids = desk.filter(Boolean);
  const seats = R.seatsOf[di] || R.pair;
  const ns = slotNs(R, di);
  const extra = seats - R.pair;
  const gw = Math.max(gmax || seats, seats);
  const dstyle = `--n:${seats};--dw:${(seats / gw * 100).toFixed(2)}%`;
  const pcols = seats <= 4 ? seats : 3;      // 1~4자리는 한 줄로, 5~6자리만 두 줄
  const prows = Math.ceil(seats / pcols);
  const deskDup = !!R.dups && ids.some(sid => R.dups.sids.has(sid));
  const gs = slotGs(R, di);
  const slotCls = si => { const g = gs[si] || 0; return g ? ` mo mo${g}` : ''; };
  const moBadge = '';        // 모둠 배지는 덩어리마다 1개 (외곽선 층이 그린다)
  /* v1.5.1 — 빈 자리 칸의 번호 — 학생이 앉으면 이름이 보이고 번호는 숨는다 */
  const numIn = si => {
    const n = ns[si];
    return n == null ? '<span class="sr-slotplus">＋</span>' : `<span class="sr-seatnum">${n}</span>`;
  };
  const penIn = si => (R.pen
    ? `<button class="sr-tool pen sr-slotpen" data-sr="pennum" data-d="${di}" data-slot="${si}" title="이 자리 번호 직접 입력">✎</button>`
    : '');
  const cellCls = si => `sr-slot${slotCls(si)}${ns[si] != null ? ' hasnum' : ''}`;
  const tools = `<span class="sr-tools">
      ${ids.length ? '' : `<button class="sr-tool del" data-sr="deld" data-d="${di}" title="빈 책상 빼기">×</button>`}
      ${extra > 0 ? `<button class="sr-tool" data-sr="subseat" data-d="${di}" title="한 자리 줄이기">−</button>` : ''}
      ${seats < MAX_SEATS ? `<button class="sr-tool add" data-sr="addseat" data-d="${di}" title="이 자리만 한 칸 늘리기 (3명 자리)">＋</button>` : ''}
    </span>`;
  // 🪑 의자 등받이 — 이 책상의 자리 수만큼, 학생 칸마다 하나씩
  const backs = `<span class="sr-backs" aria-hidden="true" style="--pcols:${pcols};--prows:${prows}">${Array.from({ length: seats }, () => '<i class="sr-chair"></i>').join('')}</span>`;
  if (!ids.length) {
    // 빈 책상일 때도 책상 면을 자리 수만큼 나눈다 — 2자리면 2칸, 3자리면 3칸 (등받이와 1:1)
    // 자리 칸마다 번호를 보여 준다 (예: 왼쪽 3번 · 오른쪽 17번)
    const ecells = Array.from({ length: seats }, (_, si) =>
      `<div class="sr-ecell ${cellCls(si)}" data-sit="1" data-slot="${si}">${numIn(si)}${penIn(si)}</div>`).join('');
    return `<div class="sr-desk empty${R.pen ? ' penmode' : ''}" data-desk="${di}" data-seats="${seats}" style="${dstyle}">
      ${tools}${backs}
      <div class="sr-seats sr-emptyseats" data-n="${seats}" style="--pcols:${pcols};--prows:${prows}">${ecells}</div>
      ${extra > 0 ? `<span class="sr-dtag">${seats}자리</span>` : ''}
      ${moBadge}
    </div>`;
  }
  const cells = desk.map((sid, si) => {
    if (!sid) return `<div class="sr-slot-empty ${cellCls(si)}" data-sit="1" data-slot="${si}">${numIn(si)}${penIn(si)}</div>`;
    const s = R.students.find(x => x.id === sid);
    const dupMonths = R.dups && R.dups.sids.get(sid);
    return `<button class="sr-sit sr-slot${slotCls(si)}${dupMonths ? ' dupm' : ''}" data-sid="${sid}" data-sit="1" data-slot="${si}" title="${s ? `${s.num}번 ${s.name}` : ''} — ${R.moOn ? '눌러서 이 자리 모둠 색 묶기/풀기 · 끌어서 옮기기' : '끌어서 옮기거나 눌러서 대기열로 빼기'}">
      <span class="sr-snum">${s ? s.num : ''}</span><span class="sr-sname">${esc(s ? s.name : '')}</span>${dupMonths ? `<span class="sr-dupbadge">${esc(dupLabel(R, dupMonths))}</span>` : ''}
    </button>`;
  }).join('');
  return `<div class="sr-desk on${deskDup ? ' dup-warn' : ''}" data-desk="${di}" data-seats="${seats}" style="${dstyle}">
    ${tools}${backs}
    <div class="sr-seats" data-n="${seats}" style="--pcols:${pcols};--prows:${prows}">${cells}</div>
    ${extra > 0 ? `<span class="sr-dtag">${seats}자리</span>` : ''}
    ${moBadge}
  </div>`;
}

function poolHTML(pool) {
  const R = CUR;
  return `<aside class="sr-pool">
    <div class="sr-pool-hd"><span>🧺 학생 대기열</span><span class="sr-pool-n">${pool.length}명</span></div>
    <div class="sr-pool-list">
      ${pool.length
      ? pool.map(s => `<button class="sr-chip${R.pick === s.id ? ' is-pick' : ''}" data-sid="${s.id}" title="${s.num}번 ${esc(s.name)} — 책상으로 끌어다 놓으세요${R.pick === s.id ? ' (칠판에 뽑힌 학생)' : ''}">
          <span class="sr-snum">${s.num}</span><span class="sr-cname">${esc(s.name)}</span>${R.pick === s.id ? '<span class="sr-pick-flag" aria-hidden="true">🎲</span>' : ''}</button>`).join('')
      : '<div class="sr-pool-empty">모두 자리에 앉았어요 🎉</div>'}
    </div>
    <div class="sr-pool-hint">이름을 책상으로 <b>끌어다 놓으세요</b><br>앉은 학생을 누르면 대기열로 돌아갑니다<br>책상 <b>＋/−</b> 는 그 자리만 한 칸 · <b>×</b> 는 빈 책상 빼기</div>
  </aside>`;
}

function footHTML() {
  const R = CUR;
  const cap = capacity(R);
  const seated = R.desks.reduce((n, d, i) => n + (R.gone.includes(i) ? 0 : d.filter(Boolean).length), 0);
  const short = Math.max(0, R.students.length - cap);
  return `<div class="sr-foot">
    <button class="btn sm soft" data-sr="clear">↩ 모두 대기열로</button>
    ${R.gone.length ? `<button class="btn sm soft" data-sr="restored" title="마지막으로 뺀 빈 책상을 되돌립니다">↺ 뺀 책상 ${R.gone.length}개 되돌리기</button>` : ''}
    <span class="sr-count"><b>${seated}</b> / ${cap}자리 · ${R.students.length}명 · 책상 ${R.cols * R.rows - R.gone.length}개</span>
    ${short ? `<span class="sr-warn">자리가 ${short}개 모자라요 — 열·줄을 늘리거나 ＋로 한 칸 더</span>` : ''}
    ${R.last ? `<span class="sr-last">방금: ${esc(R.last)}</span>` : ''}
    <div class="sr-push"></div>
    <button class="btn primary sr-confirm" data-sr="confirm">✅ 자리 확정하기</button>
  </div>`;
}

function afterChange(msg) {
  const R = CUR;
  if (!R) return;
  R.conflicts = computeConflicts(R);
  if (msg) R.last = msg;
  render();
}

/* ══════════════════ 🎨 모둠 한 덩어리 외곽선 ══════════════════
   같은 모둠이면서 위아래·좌우로 붙은 책상들을 하나의 굵은 SVG 외곽선으로 감싼다.
   render() 로 책상이 새로 깔릴 때마다, 책상 크기가 바뀔 때마다 다시 그린다. */
let moRAF = 0;
function drawMoOutline() {
  const R = CUR;
  if (!R || !R.el) return null;
  const host = R.el.querySelector('.sr-desks');
  if (!host) return null;
  let res = null;
  try {
    res = drawGroupOutlines({ host, itemSel: '.sr-slot', stroke: 4.5, pad: 5, radius: 11, badgeDx: 16, rot: currentRotation() });
  } catch (e) { console.warn('모둠 외곽선을 그리지 못했습니다', e); }
  if (R.moObs && R.moObsHost !== host) {
    try { R.moObs.disconnect(); R.moObs.observe(host); } catch (e) { /* 무시 */ }
    R.moObsHost = host;
  }
  return res;
}
function scheduleMoOutline() {
  if (moRAF) cancelAnimationFrame(moRAF);
  moRAF = requestAnimationFrame(() => { moRAF = 0; drawMoOutline(); });
}

/* ══════════════════ 책상 위 자리 다루기 ══════════════════ */
function liftRaw(di, slot) {
  const R = CUR;
  if (di == null || di < 0 || di >= R.desks.length) return null;
  const desk = R.desks[di];
  let k = slot != null && slot >= 0 && slot < desk.length ? slot : -1;
  if (k < 0) k = desk.findIndex(Boolean);
  if (k < 0) return null;
  const sid = desk[k];
  desk[k] = null;
  return sid;
}

function placeAt(sid, di, slotHint, fromDesk, fromSlot) {
  const R = CUR;
  if (di == null || di < 0 || di >= R.desks.length || R.gone.includes(di)) return;
  if (fromDesk != null) liftRaw(fromDesk, fromSlot);
  else R.desks.forEach((d, i) => { if (!R.gone.includes(i)) { const k = d.indexOf(sid); if (k >= 0) d[k] = null; } });

  const desk = R.desks[di];
  let slot = slotHint != null && slotHint >= 0 && slotHint < desk.length ? slotHint : null;
  if (slot == null) {
    slot = desk.indexOf(null);
    if (slot < 0) { slot = desk.length - 1; desk[slot] = null; }   // 다 찬 책상 — 그 자리 학생은 대기열로
  } else {
    desk[slot] = null;                                            // 그 자리에 있던 학생은 대기열로
  }
  desk[slot] = sid;
  R.dirty = true;
  afterChange(`${nameOf(sid)} → ${dlabel(di)}`);
}

/* ══════════════════ 마우스 · 터치 끌기 ══════════════════ */
function makeGhost(sid, x, y) {
  const R = CUR;
  const s = R.students.find(v => v.id === sid);
  const g = document.createElement('div');
  g.className = 'sr-ghost';
  g.innerHTML = `<span class="sr-snum">${s ? s.num : ''}</span><span class="sr-cname">${esc(s ? s.name : '')}</span>`;
  g.style.left = `${x}px`;
  g.style.top = `${y}px`;
  document.body.appendChild(g);
  return g;
}

function onDown(e) {
  const R = CUR;
  if (!R) return;
  const chip = e.target.closest('[data-sid]');
  if (!chip || (e.pointerType === 'mouse' && e.button !== 0)) return;
  const sid = chip.dataset.sid;
  const deskEl = chip.closest('[data-desk]');
  const fromDesk = deskEl ? Number(deskEl.dataset.desk) : null;
  const fromSlot = chip.dataset.slot != null ? Number(chip.dataset.slot) : null;
  const x0 = e.clientX, y0 = e.clientY;
  let moved = false, ghost = null, overEl = null;

  const move = ev => {
    if (!moved) {
      if (Math.abs(ev.clientX - x0) + Math.abs(ev.clientY - y0) < 7) return;
      moved = true;
      ghost = makeGhost(sid, ev.clientX, ev.clientY);
      chip.classList.add('sr-dragging');
      R.el.classList.add('sr-dragging');
    }
    if (ev.cancelable) ev.preventDefault();
    ghost.style.left = `${ev.clientX}px`;
    ghost.style.top = `${ev.clientY}px`;
    const el = document.elementFromPoint(ev.clientX, ev.clientY);
    const desk = el && el.closest('[data-desk]');
    if (overEl && overEl !== desk) overEl.classList.remove('over');
    if (desk) { desk.classList.add('over'); overEl = desk; } else overEl = null;
  };

  const up = ev => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', up);
    if (ghost) ghost.remove();
    chip.classList.remove('sr-dragging');
    R.el.classList.remove('sr-dragging');
    if (overEl) overEl.classList.remove('over');
    if (!CUR) return;
    const el = document.elementFromPoint(ev.clientX, ev.clientY);
    const onDesk = el && el.closest('[data-desk]');
    const onSit = el && el.closest('[data-sit]');
    if (moved) {
      R.noTap = Date.now();
      if (onDesk) placeAt(sid, Number(onDesk.dataset.desk), onSit ? Number(onSit.dataset.slot) : null, fromDesk, fromSlot);
      else if (fromDesk != null) { liftRaw(fromDesk, fromSlot); R.dirty = true; afterChange(`${nameOf(sid)} 학생을 대기열로 뺐습니다`); }
    } else if (fromDesk != null) {
      // 🎨 모둠 묶기 중에는 책상을 누르면 '모둠 지정'만 — 앉은 학생을 대기열로 빼지 않는다
      if (R.moOn) return;
      liftRaw(fromDesk, fromSlot);
      R.dirty = true;
      afterChange(`${nameOf(sid)} 학생을 대기열로 뺐습니다`);
    }
  };

  window.addEventListener('pointermove', move, { passive: false });
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
}

/* ══════════════════ 버튼 ══════════════════ */
function onClickRoom(e) {
  const R = CUR;
  if (!R) return;
  if (e.target.closest('.sr-numin')) return;
  const b = e.target.closest('[data-sr]');
  if (!b) {
    const dEl = e.target.closest('.sr-desk');
    // 번호 직접 매기기 — 빈 자리 칸을 누를 때마다 차례대로 번호 (v1.5.1: 자리 칸마다)
    if (R.pen) {
      const slotEl = e.target.closest('[data-slot]');
      if (dEl && slotEl && dEl.contains(slotEl)) tapSlotNum(Number(dEl.dataset.desk), Number(slotEl.dataset.slot));
    } else if (R.moOn) {
      // 🎨 모둠 묶기 — 누른 곳으로 정한다
      //   · 자리 칸 → 그 자리만   · 책상 번호 뱃지·책상 여백 → 그 책상의 모든 자리
      // (방금 이름을 끌어 옮긴 뒤 따라오는 click 으로 모둠 색이 바뀌지 않게 막는다)
      if (dEl && !(R.noTap && Date.now() - R.noTap < 250)) {
        const di = Number(dEl.dataset.desk);
        const slotEl = e.target.closest('[data-slot]');
        if (slotEl && dEl.contains(slotEl)) toggleSlotGroup(di, Number(slotEl.dataset.slot));
        else toggleDeskGroup(di);
      }
    }
    return;
  }
  const act = b.dataset.sr;
  if (act === 'close') closeRoom();
  else if (act === 'month') setMonth(Number(b.dataset.m));
  else if (act === 'pair' || act === 'cols' || act === 'rows') setCfg(act, Number(b.dataset.v));
  else if (act === 'addseat') {
    const di = Number(b.dataset.d);
    if (R.seatsOf[di] >= MAX_SEATS) return;
    R.seatsOf[di] += 1;
    R.desks[di].push(null);
    slotGs(R, di).push(0);
    const ns = slotNs(R, di);
    const nextN = nextNumInRule(R);
    if (ns[ns.length - 1] == null && nextN != null) ns[ns.length - 1] = nextN;   // 새 자리에도 규칙 안의 번호 하나
    R.dirty = true;
    afterChange(`${dlabel(di)}을 ${R.seatsOf[di]}명 자리로 늘렸습니다`);
  } else if (act === 'subseat') {
    const di = Number(b.dataset.d);
    if (R.seatsOf[di] <= 1 || R.seatsOf[di] <= R.pair) return;
    const sid = R.desks[di][R.desks[di].length - 1];
    R.seatsOf[di] -= 1;
    R.desks[di].pop();
    slotGs(R, di).pop();
    R.dirty = true;
    afterChange(sid ? `${nameOf(sid)} 학생을 대기열로 빼고 ${dlabel(di)}을 ${R.seatsOf[di]}명 자리로 줄였습니다` : `${dlabel(di)}을 ${R.seatsOf[di]}명 자리로 줄였습니다`);
  } else if (act === 'deld') {
    const di = Number(b.dataset.d);
    if (R.desks[di].some(Boolean)) { toast('학생이 앉은 책상은 뺄 수 없어요 — 먼저 이름을 대기열로 빼 주세요', 'err'); return; }
    R.gone.push(di);
    R.dirty = true;
    afterChange(`${dlabel(di)}을 뺐습니다`);
  } else if (act === 'restored') {
    const di = R.gone.pop();
    R.dirty = true;
    afterChange(`${dlabel(di)}을 되돌렸습니다`);
  } else if (act === 'roll') {
    rollPick();
  } else if (act === 'mo') {
    R.moOn = !R.moOn;
    if (R.moOn) { R.pen = false; R.penN = 0; if (!R.moG) R.moG = 1; }
    afterChange(R.moOn ? '모둠 묶기를 켰습니다 — 모둠 색을 고르고 책상을 눌러 주세요' : '모둠 묶기를 껐습니다');
    toast(R.moOn ? '🎨 모둠 색을 고른 뒤 책상을 누르면 그 색 테두리로 묶여요' : '모둠 묶기를 껐습니다 — 묶어 둔 색은 그대로 남아 있어요');
  } else if (act === 'mog') {
    R.moG = Number(b.dataset.g) || 0;
    R.moOn = true;
    afterChange(`${R.moG}모둠 색을 골랐습니다 — 책상을 눌러 묶으세요`);
  } else if (act === 'momore') {
    // 🎨 모둠 개수 늘리기 (최대 10모둠) — 자리마다 매긴 모둠 색은 그대로
    if (R.moN >= MAX_GROUPS) return;
    R.moN += 1;
    R.dirty = true;
    afterChange(`모둠을 ${R.moN}개로 늘렸습니다 — ${R.moN - 1}모둠 색까지 고를 수 있어요`);
  } else if (act === 'moles') {
    // 🎨 모둠 개수 줄이기 (최소 2모둠) — 사라진 모둠 번호가 매겨진 자리는 0(미지정)으로 정리
    if (R.moN <= MIN_GROUPS) return;
    R.moN -= 1;
    let cleared = 0;
    (R.groups || []).forEach(arr => {
      if (!Array.isArray(arr)) return;
      arr.forEach((v, k) => { if (Number(v) > R.moN) { arr[k] = 0; cleared++; } });
    });
    if (R.moG > R.moN) R.moG = 0;
    R.dirty = true;
    afterChange(`모둠을 ${R.moN}개로 줄였습니다${cleared ? ` — ${R.moN + 1}모둠 이상이던 자리 ${cleared}칸은 미지정으로 정리했어요` : ''}`);
  } else if (act === 'moclr') {
    R.moG = 0;
    R.moOn = true;
    afterChange('모둠 색 지우기 — 책상을 누르면 묶인 색이 풀립니다');
  } else if (act === 'shuffle') {
    // 🎲 전체 자리 칸에 규칙 안의 번호를 무작위로 (2인 책상도 왼쪽·오른쪽 번호가 따로)
    const res = fillNumbersFromRule(R, true);
    R.pen = false; R.penN = 0;
    R.dirty = true;
    afterChange(`자리 칸 번호를 새로 섞었습니다${res.left ? ` — 번호가 ${res.pool}개뿐이라 ${res.left}칸은 비워 뒀어요` : ''}`);
    if (res.left) toast(`쓸 수 있는 번호가 ${res.pool}개뿐입니다 — [🔢 번호 설정] 에서 범위를 넓혀 주세요`, 'err');
  } else if (act === 'numrule') {
    openNumRule();
  } else if (act === 'pen') {
    R.pen = !R.pen;
    R.penN = 0;
    afterChange(R.pen ? '번호 직접 매기기를 켰습니다 — 빈 자리 칸을 눌러 주세요' : '번호 직접 매기기를 껐습니다');
    toast(R.pen ? '빈 자리 칸을 누른 순서대로 1, 2, 3… 번호를 매길 수 있어요 (✎ 로 원하는 숫자도)' : '번호 직접 매기기를 껐습니다');
  } else if (act === 'pennum') {
    editSlotNum(Number(b.dataset.d), Number(b.dataset.slot));
  } else if (act === 'dup') {
    R.dup = !R.dup;
    afterChange();
    toast(R.dup ? '이전 짝 중복 알림을 켰습니다' : '이전 짝 중복 알림을 껐습니다');
  } else if (act === 'clear') {
    R.desks = R.desks.map((d, i) => Array.from({ length: R.seatsOf[i] }, () => null));
    R.dirty = true;
    afterChange('모든 학생을 대기열로 옮겼습니다');
  } else if (act === 'confirm') {
    confirmSave();
  }
}

/* ══════════════════ 🎨 모둠 묶기 ══════════════════ */
/** 책상 하나의 모둠 — 같은 색을 다시 누르면 풀리고, 지우기(0)면 어떤 색이든 지운다 */
function toggleSlotGroup(di, si) {
  const R = CUR;
  if (!R || !R.moOn || di == null || di < 0 || di >= R.desks.length || R.gone.includes(di)) return;
  const arr = slotGs(R, di);
  if (!(si >= 0 && si < arr.length)) return;
  const cur = arr[si] || 0;
  const next = R.moG === 0 ? 0 : (cur === R.moG ? 0 : R.moG);
  if (cur === next) return;
  arr[si] = next;
  R.dirty = true;
  afterChange(next
    ? `${dlabel(di)} ${si + 1}번째 자리 → ${next}모둠`
    : `${dlabel(di)} ${si + 1}번째 자리 모둠 색을 지웠습니다`);
}

/** 책상 번호 뱃지 — 그 책상의 모든 자리를 한꺼번에 (모두 같은 색이면 한 번에 풀린다) */
function toggleDeskGroup(di) {
  const R = CUR;
  if (!R || !R.moOn || di == null || di < 0 || di >= R.desks.length || R.gone.includes(di)) return;
  const arr = slotGs(R, di);
  if (!arr.length) return;
  const next = R.moG === 0 ? 0 : (arr.every(v => v === R.moG) ? 0 : R.moG);
  if (arr.every(v => v === next)) return;
  arr.forEach((_, k) => { arr[k] = next; });
  R.dirty = true;
  afterChange(next ? `${dlabel(di)} 전체 → ${next}모둠` : `${dlabel(di)} 모둠 색을 지웠습니다`);
}

/* ══════════════════ 🎲 칠판 주사위 — 롤링(슬롯) + 효과음 ══════════════════ */

/** 효과음 상태 — 테스트에서도 볼 수 있게 window.__srAudio 로 내준다 */
const SR_AUDIO = { ticks: 0, dings: 0, ctx: null, state: 'none', lastError: '' };

/** 브라우저 오디오 잠금 풀기 — 사용자 클릭(제스처) 안에서 불린다 */
function audioCtx() {
  try {
    if (!SR_AUDIO.ctx) {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) { SR_AUDIO.state = 'unsupported'; return null; }
      SR_AUDIO.ctx = new C();
    }
    const ac = SR_AUDIO.ctx;
    if (ac.state === 'suspended') ac.resume().catch(() => { });
    SR_AUDIO.state = ac.state;
    return ac;
  } catch (e) {
    SR_AUDIO.lastError = String(e && e.message || e);
    return null;
  }
}

/** 드르륵~ — 이름이 지나갈 때마다 짧고 경쾌한 우드/클릭 톤 */
function playTickSound(intensity) {
  const ac = audioCtx();
  if (!ac) return;
  try {
    const t = ac.currentTime + 0.002;
    const vol = 0.07 + 0.05 * Math.max(0, Math.min(1.4, intensity == null ? 1 : intensity));
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = 'triangle';
    const f = 780 + Math.random() * 240;
    o.frequency.setValueAtTime(f, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(170, f * 0.4), t + 0.05);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.075);
    o.connect(g); g.connect(ac.destination);
    o.start(t); o.stop(t + 0.1);
    SR_AUDIO.ticks++;
  } catch (e) { SR_AUDIO.lastError = String(e && e.message || e); }
}

/** 딩동! — 최종 이름에 딱 멈추는 순간의 2음 차임벨 */
function playDingDongSound() {
  const ac = audioCtx();
  if (!ac) return;
  try {
    const base = ac.currentTime + 0.02;
    const bell = (freq, at, vol, dur) => {
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(vol, at + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
      g.connect(ac.destination);
      [[1, 1], [2, 0.32], [3.01, 0.12]].forEach(([mul, amp]) => {
        const o = ac.createOscillator(), og = ac.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(freq * mul, at);
        og.gain.setValueAtTime(amp, at);
        o.connect(og); og.connect(g);
        o.start(at); o.stop(at + dur + 0.05);
      });
    };
    bell(1318.51, base, 0.15, 1.0);           // 미(E6) — 딩
    bell(987.77, base + 0.17, 0.14, 1.2);     // 시(B5) — 동
    SR_AUDIO.dings++;
  } catch (e) { SR_AUDIO.lastError = String(e && e.message || e); }
}

/** 롤링 타이머 정리 */
function stopRoll(R) {
  if (!R) return;
  (R.rollTimers || []).forEach(t => clearTimeout(t));
  R.rollTimers = [];
  R.rolling = false;
}

/** 뽑힌 이름을 칠판에 그대로 두는 30초 타이머 — 지나면 "다음은 누구 차례?"로 */
function startPickTimer() {
  const R = CUR;
  if (!R) return;
  if (R.pickT) { clearTimeout(R.pickT); R.pickT = 0; }
  R.pickT = setTimeout(() => {
    if (CUR !== R) return;
    R.pickT = 0;
    if (!R.pick) return;
    if (!poolList().some(s => s.id === R.pick)) return;
    R.pick = null;
    afterChange();
  }, R.pickHold || 30000);
}

function rollPick() {
  const R = CUR;
  if (!R || R.rolling) return;                       // 롤링 중에는 중복 클릭을 막는다
  const pool = poolList();
  if (!pool.length) return;                          // 모두 앉았으면 뽑을 사람이 없다
  const chalk = R.el.querySelector('.sr-chalk');
  if (!chalk) return;

  // 바로 전에 뽑힌 학생은 피해서 뽑는다 (남은 학생이 1명뿐이면 어쩔 수 없이 그 학생)
  let cand = pool;
  if (pool.length > 1 && R.lastPick) {
    const fresh = pool.filter(s => s.id !== R.lastPick);
    if (fresh.length) cand = fresh;
  }
  const final = cand[Math.floor(Math.random() * cand.length)];
  const others = pool.filter(s => s.id !== final.id);

  // 지나갈 이름 줄 — 맨 위(도착 자리)가 최종 당첨, 그 아래로 스쳐 가는 이름들
  const steps = pool.length <= 1 ? 2 : pool.length <= 3 ? 4 : 16;
  let bag = [];
  const nextName = () => {
    if (!bag.length) bag = others.slice().sort(() => Math.random() - 0.5);
    return bag.pop() || final;
  };
  const rows = [final];
  for (let i = 0; i < steps; i++) {
    let s = nextName();
    if (others.length > 1 && s.id === rows[rows.length - 1].id) s = nextName();
    rows.push(s);
  }

  audioCtx();                                        // 클릭(사용자 제스처) 안에서 오디오 잠금 해제
  if (R.pickT) { clearTimeout(R.pickT); R.pickT = 0; }
  stopRoll(R);
  R.rolling = true;
  const n = rows.length;
  const pct = 100;                                   // 한 칸 = 릴 높이의 100% (한 번에 이름 하나)
  chalk.className = 'sr-chalk rolling';
  chalk.innerHTML = `<div class="sr-reel">${rows.map((s, i) =>
    `<span class="sr-reelrow${i === 0 ? ' home' : ''}">` +
    `<b class="sr-reelnum">${s.num}번</b><b class="sr-reelname">${esc(s.name)}</b></span>`).join('')}</div>` +
    diceHTML(pool.length, true);

  const reel = chalk.querySelector('.sr-reel');
  let idx = n - 1;                                   // 맨 아래 이름부터 보이며
  reel.style.transition = 'none';
  reel.style.transform = `translateY(${-(idx * pct)}%)`;
  void reel.offsetHeight;                            // 시작 위치를 먼저 고정

  const slow = pool.length <= 3;
  let delay = slow ? 78 : 32;
  const grow = slow ? 1.42 : 1.10;
  const gen = (R.rollGen || 0) + 1;
  R.rollGen = gen;
  const alive = () => CUR === R && R.rollGen === gen && R.el;

  const finish = () => {
    if (!alive()) return;
    R.rolling = false;
    R.pick = final.id;
    R.lastPick = final.id;
    playDingDongSound();
    afterChange(`🎲 ${final.num}번 ${final.name} 뽑힘`);
    if (CUR !== R || !R.el) return;
    const c2 = R.el.querySelector('.sr-chalk');
    if (c2) c2.classList.add('justrolled');
    const chip = R.el.querySelector('.sr-chip.is-pick');
    if (chip && chip.scrollIntoView) chip.scrollIntoView({ block: 'nearest' });
    startPickTimer();                                // 30초 뒤 "다음은 누구 차례?"
  };

  const stepOnce = () => {
    if (!alive()) return;
    idx -= 1;
    const dur = Math.max(48, Math.min(300, delay * 1.4));
    reel.style.transition = `transform ${Math.round(dur)}ms cubic-bezier(.25,.55,.3,1)`;
    reel.style.transform = `translateY(${-(idx * pct)}%)`;
    playTickSound(delay / 150);                      // 느려질수록 조금 더 묵직하게
    delay *= grow;
    if (idx <= 0) R.rollTimers.push(setTimeout(finish, Math.max(230, dur + 80)));
    else R.rollTimers.push(setTimeout(stepOnce, Math.max(34, Math.round(delay))));
  };
  R.rollTimers.push(setTimeout(stepOnce, slow ? 80 : 55));
}

/* ══════════════════ 번호 직접 매기기 (자리 칸마다 · v1.5.1) ══════════════════ */
/** 빈 자리 칸 누르기 — 처음 누르면 규칙의 첫 번호부터 새로, 매긴 번호를 다시 누르면 지움 */
function tapSlotNum(di, si) {
  const R = CUR;
  if (!R || !R.pen || di == null || di < 0 || R.gone.includes(di)) return;
  const desk = R.desks[di];
  if (!desk || si == null || si < 0 || si >= desk.length) return;
  if (desk[si]) return;                // 학생이 앉은 자리는 이름이 보인다 — 번호 칸이 아니다
  if (!R.penN) {                       // 이번에 처음 누른 자리 — 번호를 규칙의 첫 번호부터 새로 시작
    clearSlotNums(R);
    R.penN = 1;
  }
  const ns = slotNs(R, di);
  if (ns[si] != null) {
    const was = ns[si];
    ns[si] = null;
    R.dirty = true;
    afterChange(`${was}번을 지웠습니다 — 다시 누르면 다음 번호`);
    return;
  }
  const n = nextNumInRule(R);
  if (n == null) {
    toast(`규칙(${ruleText(R.rule)}) 안의 번호를 다 썼습니다 — [🔢 번호 설정] 에서 범위를 넓혀 주세요`, 'err');
    return;
  }
  ns[si] = n;
  R.penN = n + 1;
  R.dirty = true;
  afterChange(`${dlabel(di)} ${si + 1}번째 자리에 ${n}번을 매겼습니다`);
}

/** ✎ — 이 자리 칸 번호를 직접 입력 (이미 있는 번호면 서로 바꿈) */
function editSlotNum(di, si) {
  const R = CUR;
  if (!R || di == null || si == null) return;
  const dEl = R.el.querySelector(`.sr-desk[data-desk="${di}"]`);
  const slotEl = dEl && dEl.querySelector(`.sr-slot[data-slot="${si}"]`);
  if (!slotEl || slotEl.querySelector('.sr-numin')) return;
  if (R.desks[di] && R.desks[di][si]) return;    // 학생이 앉은 자리는 번호가 없다
  const ns = slotNs(R, di);
  const showEl = slotEl.querySelector('.sr-seatnum, .sr-slotplus');
  if (showEl) showEl.style.visibility = 'hidden';
  const inp = document.createElement('input');
  inp.className = 'sr-numin';
  inp.type = 'number';
  inp.setAttribute('inputmode', 'numeric');
  inp.min = '1'; inp.max = '999';
  inp.value = ns[si] == null ? '' : String(ns[si]);
  inp.placeholder = '번호';
  inp.setAttribute('aria-label', '이 자리 번호 직접 입력');
  slotEl.appendChild(inp);
  inp.focus();
  inp.select();
  let done = false;
  const finish = apply => {
    if (done) return;
    done = true;
    const raw = inp.value.trim();
    if (inp.parentNode) inp.remove();
    if (!apply) { render(); return; }
    const v = Number(raw);
    if (!raw || !Number.isFinite(v) || v < 1 || v > 999) {
      if (ns[si] == null) { render(); return; }
      ns[si] = null;
      R.dirty = true;
      afterChange(`${dlabel(di)} ${si + 1}번째 자리의 번호를 지웠습니다`);
      return;
    }
    const n = Math.round(v);
    const prev = ns[si];
    let other = null;                             // 이미 매긴 번호면 그 자리와 서로 바꾼다
    R.seatsOf.forEach((cnt, dj) => {
      if (dj === di || R.gone.includes(dj)) return;
      slotNs(R, dj).forEach((x, sj) => { if (x === n) other = [dj, sj]; });
    });
    ns[si] = n;
    if (other) slotNs(R, other[0])[other[1]] = prev;
    R.pen = true;
    R.dirty = true;
    afterChange(`${dlabel(di)} ${si + 1}번째 자리에 ${n}번을 매겼습니다${other ? ' — 다른 자리와 서로 바꿨어요' : ''}`);
  };
  inp.addEventListener('keydown', ev => {
    ev.stopPropagation();
    if (ev.key === 'Enter') { ev.preventDefault(); finish(true); }
    else if (ev.key === 'Escape') { ev.preventDefault(); finish(false); }
  });
  inp.addEventListener('click', ev => ev.stopPropagation());
  inp.addEventListener('blur', () => finish(true));
}

function setCfg(key, val) {
  const R = CUR;
  if (R[key] === val) return;
  const prevDesks = R.desks;
  const prevSeats = R.seatsOf;
  const prevGroups = R.groups || [];
  R[key] = val;
  const n = R.cols * R.rows;
  const nd = Array.from({ length: n }, (_, i) => {
    const src = prevDesks[i] || [];
    return Array.from({ length: R.pair }, (_, k) => src[k] || null);
  });
  R.seatsOf = Array.from({ length: n }, () => R.pair);
  R.desks = nd;
  R.gone = R.gone.filter(i => i < n);
  fillNumbersFromRule(R, false);        // v1.5.2 — 책상 구성을 바꾸면 규칙대로 다시 매긴다
  // 자리 번호가 같은 자리는 모둠 색 유지 (자리 수가 줄면 그 자리 모둠은 사라진다)
  R.groups = Array.from({ length: n }, (_, i) => {
    const prev = Array.isArray(prevGroups[i]) ? prevGroups[i] : [];
    return Array.from({ length: R.pair }, (_, k) => (Number(prev[k]) >= 1 && Number(prev[k]) <= MAX_GROUPS ? Number(prev[k]) : 0));
  });
  R.penN = 0;
  R.dirty = true;
  afterChange(`책상 구성을 바꿨습니다 — ${R.pair}명씩 짝 · ${R.cols}열 · ${R.rows}줄`);
}

/* ══════════════════ 🔢 번호 설정 — 범위 · 제외 번호 (v1.5.2) ══════════════════ */
function openNumRule() {
  const R = CUR;
  if (!R) return;
  const month = monthOfYM(R.ym);
  const cur = { ranges: String((R.rule || {}).ranges || ''), exclude: String((R.rule || {}).exclude || '') };
  const yearRule = Y().seatNumRule || null;
  openModal({
    title: '🔢 번호 범위 · 제외 번호',
    sub: `${month}월 자리 · ${S.settings.className || '우리 반'} · ${capacity(R)}자리`,
    size: 'slim', key: 'sr-numrule',
    body: `<div class="nr-wrap">
      <div class="nr-two">
        <div class="field"><label>번호 범위</label>
          <input type="text" class="nr-in" id="nr-ranges" value="${esc(cur.ranges)}" placeholder="1~12, 51~62" autocomplete="off" inputmode="numeric"></div>
        <div class="field"><label>제외 번호</label>
          <input type="text" class="nr-in" id="nr-ex" value="${esc(cur.exclude)}" placeholder="4, 15" autocomplete="off" inputmode="numeric"></div>
      </div>
      <div class="nr-hint">학년도 기본값: <b>${yearRule ? esc(ruleText(yearRule)) : '아직 없음'}</b>${R.rule.from === 'month' ? ' · 이 달은 따로 고친 값으로 뜹니다' : ''}<br>쉼표로 여러 구간을 넣을 수 있어요 — <b>1~12, 51~62</b> 라고 쓰면 12번 다음이 바로 51번입니다. 제외 번호는 전학·결석처럼 그 달에 빼는 번호예요.</div>
      <div class="nr-prev">
        <div class="nr-prevh"><span>매길 수 있는 번호</span><span class="cnt" id="nr-cnt"></span></div>
        <div class="nr-nums" id="nr-nums"></div>
      </div>
      <div class="nr-note" id="nr-note"></div>
    </div>`,
    footer: `<button class="btn soft" data-a="cancel">취소</button><div class="push"></div>
      <button class="btn" data-a="month">이번 달만 저장</button>
      <button class="btn primary" data-a="year">학년도 기본으로 저장</button>`,
    onMount: ({ el, close }) => {
      const inR = el.querySelector('#nr-ranges');
      const inE = el.querySelector('#nr-ex');
      const numsBox = el.querySelector('#nr-nums');
      const cnt = el.querySelector('#nr-cnt');
      const note = el.querySelector('#nr-note');
      const paint = () => {
        const ranges = parseNumList(inR.value);
        const ex = new Set(parseNumList(inE.value));
        const base = ranges.length ? ranges : seq(Math.max(1, capacity(R)));
        const ok = base.filter(n => !ex.has(n));
        cnt.textContent = `${ok.length}개`;
        numsBox.innerHTML = base.map(n => `<span class="nr-num ${ex.has(n) ? 'off' : 'on'}">${n}</span>`).join('');
        const cap = capacity(R);
        note.innerHTML = ok.length < cap
          ? `<span style="color:#B4462F;font-weight:900">자리가 ${cap}칸인데 번호는 ${ok.length}개</span> — 모자란 ${cap - ok.length}칸은 비어 있게 됩니다.`
          : `자리 ${cap}칸에 번호 ${ok.length}개 — ${ok.length > cap ? `${ok.slice(cap, cap + 1)[0]}번 이후는 이번 자리에서 쓰지 않습니다.` : '딱 맞습니다.'}`;
      };
      inR.addEventListener('input', paint);
      inE.addEventListener('input', paint);
      paint();
      setTimeout(() => { inR.focus(); inR.select(); }, 40);

      const save = (scope) => {
        const rule = { ranges: inR.value.trim(), exclude: inE.value.trim() };
        if (!rule.ranges && !rule.exclude) { toast('번호 범위나 제외 번호를 적어 주세요', 'err'); return; }
        if (scope === 'year') saveSeatNumRuleYear({ ...rule, ym: R.ym });
        else saveSeatNumRuleMonth(R.ym, rule);
        R.rule = { ...rule, from: scope === 'year' ? 'year' : 'month' };
        const res = fillNumbersFromRule(R, false);
        R.pen = false; R.penN = 0;
        R.dirty = true;
        close();
        touch();
        afterChange(`번호 규칙을 저장했습니다 — ${ruleText(R.rule)}`);
        setTimeout(() => {
          toast(
            `${scope === 'year' ? '학년도 기본' : `${month}월만`} 번호 규칙으로 저장했습니다 · ${ruleText(R.rule)}`
            + (res.left ? ` (번호가 ${res.pool}개라 ${res.left}칸은 비워 둠)` : ` — ${res.filled}칸에 번호를 매겼어요`),
            res.left ? 'err' : 'ok'
          );
        }, 60);
      };
      el.querySelector('[data-a=cancel]').onclick = () => close();
      el.querySelector('[data-a=month]').onclick = () => save('month');
      el.querySelector('[data-a=year]').onclick = () => save('year');
      el.querySelectorAll('.nr-in').forEach(inp => inp.addEventListener('keydown', ev => {
        ev.stopPropagation();
        if (ev.key === 'Enter') { ev.preventDefault(); save('year'); }
      }));
    }
  });
}

async function setMonth(m) {
  const R = CUR;
  const ym = ymOf(m);
  if (ym === R.ym) return;
  if (R.dirty) {
    const ok = await confirmDlg(
      `<b>${monthOfYM(R.ym)}월</b> 자리를 아직 저장하지 않았어요.<br>저장하지 않고 <b>${m}월</b>로 넘어갈까요?`,
      { ok: '넘어가기', cancel: '계속 정하기' }
    );
    if (!ok || !CUR) return;
  }
  CUR.ym = ym;
  loadRecord(CUR, ym);
  afterChange();
}

async function confirmSave() {
  const R = CUR;
  if (!R) return;
  const cap = capacity(R);
  const seated = R.desks.reduce((n, d, i) => n + (R.gone.includes(i) ? 0 : d.filter(Boolean).length), 0);
  const unplaced = R.students.length - seated;
  const prev = (Y().seats || {})[R.ym];
  const wasConfirmed = !!(prev && prev.confirmed);
  const month = monthOfYM(R.ym);

  if (unplaced > 0) {
    const ok = await confirmDlg(
      `<b>${unplaced}명</b>이 아직 자리에 앉지 않았어요.<br>그대로 <b>${month}월</b> 자리배치도로 저장할까요?`,
      { ok: '그대로 저장', cancel: '더 정하기' }
    );
    if (!ok || !CUR) return;
  } else if (wasConfirmed) {
    const ok = await confirmDlg(
      `<b>${month}월</b>에 저장된 자리배치도를 지금 화면으로 바꿀까요?`,
      { ok: '바꾸기', cancel: '그만두기' }
    );
    if (!ok || !CUR) return;
  }

  const filledNums = saveRecord(R);
  R.dirty = false;
  touch();
  await closeRoom(true);
  toast(`${month}월 자리배치도를 저장했습니다 · 정보 › 자리배치도에 반영${filledNums ? ` (빈 번호 ${filledNums}개는 남은 번호로 채웠어요)` : ''}`, 'ok');
}
