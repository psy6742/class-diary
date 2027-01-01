/* ══════════════════════════════════════════════════════════════
   views/settings.js — 설정 (위쪽 탭 형식)
   · 길게 스크롤하지 않고 탭을 눌러 이동
   · 제목 '설정' 옆에 예시 모드일 때 [내 반 시작하기] [샘플 지우기]
   ══════════════════════════════════════════════════════════════ */
import {
  S, Y, students, touch, createYear, deleteYear, switchYear, yearTimetable,
  exportObject, importObject, wipeAll, flushNow, ensureSettingsSchema,
  playgroundBase, setPlaygroundBase, upcomingClassDay,
  EVAL_LEVELS, evalLevelsOf, evalLevelsFull, setEvalLevelDefs, hiddenEvalRecordCount,
  ROOM_PRESETS, roomRules, lunchRules, roomRuleSummary, roomIcon, vacBadgeInfo,
} from '../store.js';
import { app, APP_VERSION } from '../runtime.js';
import { esc, WEEKDAYS, korDate, todayISO, bytesLabel } from '../util.js';
import { openModal, toast, confirmDlg, promptDlg } from '../ui.js';
import * as db from '../db.js';
import * as gdrive from '../gdrive.js';
import { isConfigured as calConfigured, listDay } from '../gcal.js';
import { clearSample, isSampleMode, seedSample } from '../seed.js';
import { searchSchool, loadMonth, schoolConfigured } from '../meal.js';
import { loadAir, DEFAULT_AIR_PROXY } from '../air.js';
import { THEMES, themeId, applyTheme } from '../theme.js';
import { ROTATIONS, rotationDeg, applyRotation } from '../layout.js';
import { buildYearbookHTML, yearbookFileName } from '../yearbook.js';
import { readXlsx, readHwpx, readXls } from '../sheet-reader.js';
import { getGeminiKey, setGeminiKey, hasGeminiKey } from '../gemini.js';

const OFFICES = [
  ['B10', '서울특별시교육청'], ['C10', '부산광역시교육청'], ['D10', '대구광역시교육청'],
  ['E10', '인천광역시교육청'], ['F10', '광주광역시교육청'], ['G10', '대전광역시교육청'],
  ['H10', '울산광역시교육청'], ['I10', '세종특별자치시교육청'], ['J10', '경기도교육청'],
  ['K10', '강원특별자치도교육청'], ['L10', '충청북도교육청'], ['M10', '충청남도교육청'],
  ['N10', '전북특별자치도교육청'], ['O10', '전라남도교육청'], ['P10', '경상북도교육청'],
  ['Q10', '경상남도교육청'], ['R10', '제주특별자치도교육청'],
];

const SECTIONS = [
  { id: 'class', label: '학급 정보' },
  { id: 'schedule', label: '학사일정' },
  { id: 'eval', label: '평가' },
  { id: 'features', label: '화면·기능' },
  { id: 'etc', label: '기타 설정' },
];
/* v1.8.1 — 예전 탭 이름(시간표·공휴일·방학·급식·학년도·미세먼지)을 새 5탭으로 잇는다 */
const SECTION_ALIAS = { year: 'class', school: 'class', air: 'class', timetable: 'schedule', calendar: 'schedule', gcal: 'etc', backup: 'etc', data: 'etc' };

export function openSettings(startSection) {
  ensureSettingsSchema();            // v1.4.2 — 옛 설정에 school·meal·air 가 없어도 화면이 깨지지 않게
  if (SECTION_ALIAS[startSection]) startSection = SECTION_ALIAS[startSection];
  const start = SECTIONS.some(s => s.id === startSection) ? startSection : 'class';
  const sample = isSampleMode();
  const body = `
    <div class="settabs" role="tablist">
      ${SECTIONS.map(s => `<button data-sec="${s.id}" class="${s.id === start ? 'on' : ''}" role="tab">${s.label}</button>`).join('')}
    </div>
    <div class="setbody" id="setBody">
      ${classSection()}
      ${scheduleSection()}
      ${evalSection()}
      ${featuresSection()}
      ${etcSection()}
      ${aboutSection()}
    </div>`;
  const m = openModal({
    key: 'settings',
    title: '설정',
    /* v1.4.3 — 예시 모드가 아니어도 [✨ 예시 20명 불러오기] 는 늘 보이게 */
    titleHtml: `<span class="settitle">⚙ 설정</span><span class="settlebtns">
        ${sample ? `<button class="btn sm primary" id="btnStart">내 반 시작하기</button>
        <button class="btn sm soft" id="btnClearSample">샘플 지우기</button>
        <button class="btn sm soft" id="btnSeedSample">예시 20명 다시 채우기</button>`
      : `<button class="btn sm soft" id="btnSeedSample">✨ 예시 20명 불러오기</button>`}</span>`,
    sub: `${S.settings.className || ''} · ${S.year}학년도`,
    body, size: 'xwide',
    footer: `<span class="small" id="setStatus">바꾸면 바로 저장됩니다</span><div class="push"><button class="btn primary" data-a="close">닫기</button></div>`,
    onClose: () => { flushNow(); },        // 창을 바로 닫아도 적은 값이 날아가지 않게
    onMount: ({ el, close }) => {
      el.querySelector('[data-a=close]').onclick = close;
      const show = id => {
        el.querySelectorAll('#setBody .section').forEach(s => s.classList.toggle('on', s.id === 'sec-' + id));
        el.querySelectorAll('.settabs [data-sec]').forEach(x => x.classList.toggle('on', x.dataset.sec === id));
        const pane = el.querySelector('#setBody');
        if (pane) pane.scrollTop = 0;
        const bd = el.querySelector('.modal-bd');      // v1.5 — 탭을 바꾸면 그 탭 처음부터 보이게
        if (bd) bd.scrollTop = 0;
      };
      show(start);
      el.querySelectorAll('.settabs [data-sec]').forEach(b => b.onclick = () => show(b.dataset.sec));

      const startBtn = el.querySelector('#btnStart');
      if (startBtn) startBtn.onclick = async () => {
        await clearSample();
        app.rosterId = null;
        close();
        app.render();
        app.go('students');
        openSettings('class');
        toast('학급 이름을 먼저 정하고, 학생정보에 명단을 붙여넣어 주세요', 'ok');
      };
      const clr = el.querySelector('#btnClearSample');
      if (clr) clr.onclick = async () => {
        if (!(await confirmDlg('예시 학생·일정을 모두 지우고 빈 반으로 시작할까요?', { ok: '지우기' }))) return;
        await clearSample();
        app.rosterId = null;
        close();
        app.render();
        toast('샘플을 지웠습니다 — 학생정보에 우리 반 학생을 넣어 주세요', 'ok');
      };

      /* v1.4.3 — ✨ 예시 20명 불러오기 (설정 제목·데이터 탭 두 곳이 같은 동작) */
      const loadSample = async () => {
        if (!(await confirmDlg('현재 기기의 학급 데이터를 예시 학급(학생 20명 · 출결 · 평가 · 하교)으로 채울까요?<br>지금 저장된 학급 기록은 예시 데이터로 바뀝니다.', { ok: '예시 20명 불러오기' }))) return;
        await seedSample();                 // 명단 20명 · 출결 · 평가 · 하교 · 일정을 다시 채운다
        ensureSettingsSchema();             // 옛 설정 틀 보정
        touch();                            // 저장 알림 — 구글 드라이브 자동 백업 신호
        app.rosterId = null;
        app.selPeriod = null;
        app.date = upcomingClassDay(todayISO());   // 수업 없는 날이면 가장 가까운 수업일부터
        app.attDate = app.date;
        app.attYM = app.date.slice(0, 7);
        close();
        app.render();
        toast('예시 학급(학생 20명)을 불러왔습니다', 'ok');
      };
      el.querySelectorAll('#btnSeedSample, #doSeedSample').forEach(b => b.onclick = loadSample);

      wireSettings(el, close);
    }
  });
  return m;
}

/* ───────── ④ 화면·기능 — 화면 돌리기 · 화면 테마 (v1.5.1) ───────── */
function featuresSection() {
  const rot = rotationDeg();
  const cur = THEMES.find(t => t.id === themeId()) || THEMES[0];
  return `<div class="section" id="sec-features">
    <h4>🧩 화면·기능 <span class="sub">화면 돌리기 · 화면 테마</span></h4>

    <div class="laysec">
      <div class="themehd">
        <b>🔄 화면 돌리기 <span class="tsub">아이패드 화면 회전 잠금이 켜져 있어도 학급일지만 돌려 씁니다</span></b>
        <span class="themehint" id="rotHint">지금 · ${rot === 0 ? '0°' : rot === 90 ? '시계 90°' : '반시계 -90°'}</span>
      </div>
      <div class="layseg">
        ${ROTATIONS.map(r => `
          <button type="button" class="${r.deg === rot ? 'on' : ''}" data-rot-pick="${r.deg}"
                  aria-pressed="${r.deg === rot ? 'true' : 'false'}" title="${r.sub}">
            <span class="lic">${r.ic}</span><span>${r.name}</span>
          </button>`).join('')}
      </div>
      <div class="laynow" id="rotNow">${rot === 0 ? '지금 · 돌리지 않음' : `지금 · ${rot === 90 ? '시계 방향' : '반시계 방향'} 90° — 손글씨 펜 위치도 함께 맞춰집니다`}</div>
      <div class="hint" style="margin-top:8px">화면을 <b>시계 90°</b> 로 돌리면 아이패드를 세워 두어도 가로로 쓸 수 있고, <b>반시계 -90°</b> 는 반대 방향입니다. 돌리면 <b>가로/세로 배치도 서로 바뀌어</b> 그 방향에 맞게 다시 그려지고, 상단 8개 탭은 세로일 때 제목 아래 줄로 내려옵니다. 손글씨는 펜이 닿은 자리에 그대로 그려집니다. 헤더 오른쪽 <b>🔄</b> 버튼으로도 바로 돌릴 수 있어요.</div>
    </div>

    <div class="setblock themesec" style="margin-top:10px">
      <div class="themehd">
        <b>🎨 화면 테마 <span class="tsub">일지 전체의 종이색·강조색이 바뀝니다</span></b>
        <span class="themehint" id="themeHint">지금 · ${cur.name}</span>
      </div>
      <div class="themegrid">
        ${THEMES.map(t => `
          <button type="button" class="themecard ${t.id === cur.id ? 'on' : ''}" data-theme-pick="${t.id}"
                  aria-pressed="${t.id === cur.id ? 'true' : 'false'}">
            <span class="thsw">${t.sw.map(c => `<i style="background:${c}"></i>`).join('')}</span>
            <span class="thtx"><b>${t.name}</b><em>${t.sub}</em></span>
            <span class="thck">✓</span>
          </button>`).join('')}
      </div>
    </div>
  </div>`;
}

/* ───────── ① 학급 정보 — 학년도 · 학급 · 학교·급식 · 미세먼지 · 하교 기능 (v1.8.1 간격 압축) ───────── */
function classSection() {
  const s = S.settings;
  const sc = s.school || {};
  const meal = s.meal || {};
  const on = s.leaveEnabled !== false;
  return `<div class="section" id="sec-class">
    <h4>🏫 학급 정보 <span class="sub">학년도 · 학교 · 급식 · 미세먼지 · 하교</span></h4>

    <div class="setblock">
      <div class="themehd"><b>📆 학년도</b><span class="themehint">지금 · ${S.year}학년도</span></div>
      <div class="row" style="gap:8px;flex-wrap:wrap">
        ${S.settings.years.map(y => `<button class="btn ${y === S.year ? 'dark' : 'soft'} sm" data-year="${y}">${y}학년도${y === S.year ? ' · 사용 중' : ''}</button>`).join('')}
        <button class="btn sm soft" data-newyear="1">＋ 새 학년도</button>
      </div>
      <div class="hint" style="margin-top:5px">학년도마다 명단·일지·상담·평가 단계를 따로 보관합니다. 새 학년도를 만들어도 키·주소 설정은 그대로 남습니다.</div>
      ${S.settings.years.length > 1 ? `<button class="btn sm danger" style="margin-top:6px" data-delyear="1">지금 학년도(${S.year}) 기록 지우기</button>` : ''}
    </div>

    <div class="setblock">
      <div class="themehd"><b>✏️ 학급</b></div>
      <div class="crow crow-class">
        <div class="cfield"><label>학급 이름</label><input type="text" data-set="className" value="${esc(s.className || '')}" placeholder="예: 3학년 2반"></div>
        <div class="cfield csm" title="월간 ‘이번 달 한눈에’의 기준 정상근무일"><label>기준 근무일</label><input type="number" data-set="baseWorkdays" min="1" max="31" value="${Number(s.baseWorkdays) || 15}"></div>
        <div class="cfield"><label>학교 이름</label><input type="text" id="schoolQ" value="${esc(sc.schoolName || s.schoolName || '')}" placeholder="예: 답십리초등학교"></div>
      </div>
    </div>

    <div class="setblock">
      <div class="themehd"><b>🍚 학교 정보 · 급식</b><span class="themehint">NEIS</span></div>
      <div class="crow crow-meal">
        <div class="cfield"><label>교육청</label>
          <select data-school="officeCode">
            <option value="">교육청 선택</option>
            ${OFFICES.map(([c, n]) => `<option value="${c}" ${sc.officeCode === c ? 'selected' : ''}>${n}</option>`).join('')}
          </select>
        </div>
        <div class="cfield"><label>NEIS 인증키</label><input type="text" data-meal="key" value="${esc(meal.key || '')}" placeholder="open.neis.go.kr 에서 발급" autocomplete="off"></div>
        <div class="crow-act">
          <button class="btn sm soft" id="schoolSearch">🔍 학교 찾기</button>
          <button class="btn sm soft" id="mealTest">이번 달 급식</button>
          <label class="checkline"><input type="checkbox" data-meal="useExample" ${meal.useExample ? 'checked' : ''}> 예시 식단</label>
        </div>
      </div>
      <div class="small" id="schoolMsg" style="margin-top:4px">${sc.schoolCode ? `등록됨 · ${esc(sc.schoolName || '')} (${esc(sc.schoolCode)})` : '학교를 찾아 등록하면 급식 탭에 식단이 들어옵니다 · 키가 없으면 예시 식단'}</div>
      <div id="schoolResults" style="margin-top:6px"></div>
    </div>

    ${airBlock()}

    <div class="setrow" id="setLeaveRow">
      <div class="srow-ic">🚸</div>
      <div class="srow-tx">
        <b>하교 기능 사용</b>
        <span>끄면 오늘 일지 시간표 아래 <b>하교 칸</b>과 하교 페이지로 들어가는 길이 숨겨집니다. 배정해 둔 하교·방과후 기록은 지워지지 않고, 다시 켜면 그대로 보입니다.</span>
      </div>
      <label class="switch" title="${on ? '끄기' : '켜기'}">
        <input type="checkbox" id="setLeaveOn" ${on ? 'checked' : ''} aria-label="하교 기능 사용">
        <i></i>
      </label>
    </div>
  </div>`;
}

/* ───────── v1.8.1 새 탭: 평가 (학급정보에서 분리) ───────── */
function evalSection() {
  const levels = evalLevelsOf();
  const isFour = levels.length >= 4;
  const full = evalLevelsFull();
  return `<div class="section" id="sec-eval">
    <h4>📊 평가 <span class="sub">평가 단계 · 기호 · 문구</span></h4>
    ${evalLevelBlock(levels, isFour, full)}
  </div>`;
}

/* ───────── v1.8.1 학사일정 탭 — 시간표 + 특별실 · 점심 운동장 놀이 + 공휴일·방학 + 학기 종료일 ───────── */
function scheduleSection() {
  return `<div class="section" id="sec-schedule">
    <h4>🕘 학사일정 <span class="sub">시간표 · 특별실 · 점심 운동장 · 공휴일 · 방학 · 학기 종료일</span></h4>
    ${timetableBlock()}
    ${specialRulesBlock()}
    ${calendarSettingsBlock()}
  </div>`;
}

/* ② 평가 단계 — 3단계/4단계 + 기호·문구 (학년도마다) */
function evalLevelBlock(levels, isFour, full) {
  const row = (l, i) => `<div class="lvdefrow" data-lvrow="${i}">
      <span class="lvno">${i + 1}</span>
      <input type="text" class="lvmark" data-lvmark="${i}" maxlength="2" value="${esc(l.mark)}" aria-label="${i + 1}단계 기호">
      <input type="text" class="lvko" data-lvko="${i}" maxlength="8" value="${esc(l.ko)}" aria-label="${i + 1}단계 문구">
      <span class="lvprev" data-lvprev="${i}"><i>${esc(l.mark)}</i>${esc(l.ko)}</span>
    </div>`;
  const list = isFour ? levels : levels.slice(0, 3);
  return `<div class="setblock evalset">
      <div class="themehd"><b>📊 평가 단계</b><span class="themehint">${S.year}학년도 · ${isFour ? '4단계' : '3단계'}</span></div>
      <div class="seg lvcount" id="lvCountSeg">
        <button type="button" data-lvcount="3" class="${isFour ? '' : 'on'}">3단계</button>
        <button type="button" data-lvcount="4" class="${isFour ? 'on' : ''}">4단계</button>
      </div>
      <div class="lvdefs" id="lvDefs">
        ${list.map(row).join('')}
        ${isFour ? '' : `<div class="lvdefrow" data-lvrow="3" hidden>
          <span class="lvno">4</span>
          <input type="text" class="lvmark" data-lvmark="3" maxlength="2" value="${esc((full[3] || EVAL_LEVELS[3]).mark)}" aria-label="4단계 기호">
          <input type="text" class="lvko" data-lvko="3" maxlength="8" value="${esc((full[3] || EVAL_LEVELS[3]).ko)}" aria-label="4단계 문구">
          <span class="lvprev" data-lvprev="3"><i>${esc((full[3] || EVAL_LEVELS[3]).mark)}</i>${esc((full[3] || EVAL_LEVELS[3]).ko)}</span>
        </div>`}
      </div>
      <div class="lvdefs-hint">위에서부터 높은 단계입니다 — 평가 탭에서 학생 이름 옆에 이 기호가 버튼으로 나옵니다.</div>
      <div class="lvdefs-hint" style="color:var(--t-tx3)">💾 4단계 → 3단계로 줄여도 <b>× 노력요함 기록은 지우지 않고 보관</b>합니다. 다시 4단계로 돌리면 그 기록이 그대로 살아납니다.</div>
      <div class="row" style="gap:8px;margin-top:9px">
        <button class="btn sm primary" id="lvSave">이 단계로 저장</button>
        <button class="btn sm soft" id="lvReset">기본값(◎ ○ △ ×)으로</button>
        <span class="small" id="lvMsg"></span>
      </div>
    </div>`;
}

/* ───────── 요일별 시간표 (v1.8.1 — 하단 중복 '전담 교과'·'운동장 스케줄' 삭제, 특별실은 교시 편집에) ───────── */
/* v1.8.3 — 가로줄(열)=월~금 · 세로줄(행)=1교시~최대 교시 (저장 데이터 timetable 구조는 그대로) */
function timetableBlock() {
  const tt = yearTimetable(S.year);
  const maxN = Math.max(0, ...WEEKDAYS.map(w => (tt[w.key] || []).length));
  const cell = (w, i) => {
    const arr = tt[w.key] || [];
    const p = arr[i];
    if (!p) return `<td class="ttempty"><span class="mut">—</span></td>`;
    return `<td class="ttdaycell"><button type="button" class="ttcell" data-tt="${w.key}" title="${w.ko}요일 ${i + 1}교시 — 눌러서 편집">
      <span class="ttline"><b class="ttsubj">${esc(p.subject || '—')}</b>${p.specialist === true ? '<b class="ttspec">전담</b>' : ''}${p.room ? `<b class="ttroom">${roomIcon(p.room)} ${esc(p.room)}</b>` : ''}</span>
      <span class="tttime">${esc(p.start || '')}~${esc(p.end || '')}</span>
    </button></td>`;
  };
  return `<div class="setblock ttblock">
    <div class="themehd"><b>🕘 요일별 기본 시간표</b><span class="themehint">${S.year}학년도 · 교시마다 전담·특별실</span></div>
    <div class="tablewrap">
      <table class="t ttgrid" id="ttGrid">
        <thead><tr>
          <th class="ttno">교시</th>
          ${WEEKDAYS.map(w => `<th class="ttday"><span class="ttdaynm">${w.ko}</span><button class="btn sm soft ttdayedit" data-tt="${w.key}" title="${w.ko}요일 시간표 편집">편집</button></th>`).join('')}
        </tr></thead>
        <tbody>
          ${maxN ? Array.from({ length: maxN }, (_, i) => `<tr>
            <th class="ttno" scope="row">${i + 1}교시</th>
            ${WEEKDAYS.map(w => cell(w, i)).join('')}
          </tr>`).join('') : `<tr><td class="ttempty" colspan="6"><span class="mut">교시가 없습니다 — 요일 옆 [편집]으로 시간표를 만드세요.</span></td></tr>`}
        </tbody>
      </table>
    </div>
    <div class="hint" style="margin-top:6px">여기서 만든 시간표가 매일 ‘오늘 일지’에 자동으로 불러와집니다. <b>그 날 하루만</b> 바꾸려면 오늘 일지의 <b>✏️ 시간표 수정</b>을 쓰세요. 요일 옆 <b>편집</b>(또는 교시 칸)에서 교시마다 <b>전담</b>·<b>특별실</b>을 고릅니다.</div>
  </div>`;
}

/* v1.8.1 — 특별실 사용 조건 · 점심시간 운동장 놀이 규칙 목록 */
function specialRulesBlock() {
  const rr = roomRules(S.year);
  const lr = lunchRules(S.year);
  const row = (r, i, kind) => `<div class="rulerow" data-rule="${kind}:${i}">
      <span class="rroom">${kind === 'lunch' ? '🏃 점심 운동장' : `${roomIcon(r.room)} ${esc(r.room)}`}</span>
      <span class="rsum">${esc(roomRuleSummary(r))}</span>
      <button class="btn sm soft" data-editrule="${kind}:${i}">수정</button>
      <button class="btn sm danger" data-delrule="${kind}:${i}" aria-label="규칙 삭제">✕</button>
    </div>`;
  return `<div class="setblock specrules">
    <div class="themehd"><b>🏫 특별실 사용 조건</b><span class="themehint">매주 · 격주 · 요일 · 월 · 특정 날짜 · 학기 조합</span></div>
    <div class="rulelist" id="roomRuleList">
      ${rr.length ? rr.map((r, i) => row(r, i, 'room')).join('') : '<div class="small">등록된 특별실 조건이 없습니다 — [+ 특별실 규칙 추가]로 만드세요.</div>'}
    </div>
    <div class="row" style="gap:6px;margin-top:6px"><button class="btn sm soft" id="addRoomRule" data-addrule="room">＋ 특별실 규칙 추가</button></div>
    <div class="rulehint">· 요일별 시간표 편집에서 고른 특별실은 <b>매주</b> 그 요일·교시에 적용됩니다.<br>· 여기 규칙은 조건을 골라 조합합니다 — 안 고른 조건은 ‘제한 없음’(요일을 안 고르면 월~금 모두). <b>운동장</b>이면 미세먼지 ‘나쁨’ 때 실내 대체 경고가 뜹니다.</div>

    <div class="themehd" style="margin-top:12px"><b>🏃 점심시간 운동장 놀이 가능한 날</b><span class="themehint">수업 탭 ‘점심’ 옆에 🏃</span></div>
    <div class="rulelist" id="lunchRuleList">
      ${lr.length ? lr.map((r, i) => row(r, i, 'lunch')).join('') : '<div class="small">등록된 점심 운동장 놀이 날이 없습니다.</div>'}
    </div>
    <div class="row" style="gap:6px;margin-top:6px"><button class="btn sm soft" id="addLunchRule" data-addrule="lunch">＋ 점심 운동장 규칙 추가</button></div>
    <div class="rulehint">· 특별실과 같은 조건(매주·격주·요일·월·특정 날짜·학기)으로 정합니다. 그 날 수업 탭 ‘점심’ 옆에 <b>🏃</b>가 뜨고, 미세먼지 나쁨이면 실내 놀이 안내로 바뀝니다.</div>
  </div>`;
}

function openTimetableEditor(key) {
  const tt = yearTimetable(S.year);
  const w = WEEKDAYS.find(x => x.key === key);
  const list = JSON.parse(JSON.stringify(tt[key] || []));
  openModal({
    key: 'ttEditor', title: `${w.ko}요일 기본 시간표`, sub: `${S.year}학년도 · 교시마다 전담·특별실`, size: 'wide',
    body: `<div id="ttRows"></div>
      <button class="addline" id="ttAdd">+ 교시 추가</button>
      <div class="hint" style="margin-top:8px">여기서 고친 내용은 앞으로의 ${w.ko}요일에 적용됩니다. 이미 적어 둔 날짜의 기록은 바뀌지 않습니다.<br><b>전담</b>을 켜면 ‘전담’ 배지가, <b>특별실</b>을 고르면 수업 탭 교시 칸에 특별실 배지가 뜹니다(운동장은 미세먼지 경고 연동).</div>`,
    footer: `<button class="btn soft" data-a="copy">다른 요일에서 가져오기</button><div class="push">
      <button class="btn soft" data-a="cancel">취소</button><button class="btn primary" data-a="save">저장</button></div>`,
    onMount: ({ el, close }) => {
      const rows = el.querySelector('#ttRows');
      const openRoomPicker = (i) => {
        if (!list[i]) return;
        const cur = list[i].room || '';
        openModal({
          key: 'ttRoomPick', title: '특별실 선택', sub: `${w.ko}요일 ${list[i].no}교시 · 매주 적용`, size: 'slim',
          body: `<div class="roompick">
            <button type="button" class="roomopt ${!cur ? 'on' : ''}" data-roompick="">없음</button>
            ${ROOM_PRESETS.map(r => `<button type="button" class="roomopt ${cur === r.name ? 'on' : ''}" data-roompick="${esc(r.name)}">${r.icon} ${esc(r.name)}</button>`).join('')}
            <button type="button" class="roomopt ${cur && !ROOM_PRESETS.some(r => r.name === cur) ? 'on' : ''}" data-roompick="__custom">✏️ 직접 입력…</button>
            <input type="text" id="roomCustom" class="tin" placeholder="예: 가사실 · 어학실" value="${cur && !ROOM_PRESETS.some(r => r.name === cur) ? esc(cur) : ''}" style="margin-top:6px;width:100%">
            <button type="button" class="btn sm primary" id="roomCustomOk" style="margin-top:6px;width:100%">직접 입력 이름으로 고르기</button>
          </div>`,
          onMount: ({ el: e2, close: c2 }) => {
            const setRoom = (name) => {
              if (!list[i]) return;
              if (name) list[i].room = name; else delete list[i].room;
              draw(); c2();
              toast(name ? `${name} 특별실로 정했습니다 — 저장을 눌러 주세요` : '특별실을 해제했습니다');
            };
            e2.querySelectorAll('[data-roompick]').forEach(b => b.onclick = () => {
              if (b.dataset.roompick === '__custom') { const inp = e2.querySelector('#roomCustom'); inp.focus(); inp.select(); return; }
              setRoom(b.dataset.roompick);
            });
            e2.querySelector('#roomCustomOk').onclick = () => {
              const v = e2.querySelector('#roomCustom').value.trim();
              if (!v) { toast('특별실 이름을 적어 주세요', 'err'); return; }
              setRoom(v);
            };
          }
        });
      };
      const draw = () => {
        rows.innerHTML = list.map((p, i) => `<div class="dttrow">
          <input type="number" value="${p.no}" data-i="${i}" data-f="no" class="ttin" style="width:52px">
          <input type="time" value="${esc(p.start || '')}" data-i="${i}" data-f="start" class="ttin" style="width:108px">
          <input type="time" value="${esc(p.end || '')}" data-i="${i}" data-f="end" class="ttin" style="width:108px">
          <input type="text" value="${esc(p.subject || '')}" data-i="${i}" data-f="subject" class="ttin" placeholder="과목" style="flex:1;min-width:0">
          <button class="spbtn ${p.specialist === true ? 'on' : ''}" data-sprow="${i}" title="교과전담 교사가 들어오는 교시">전담</button>
          <button class="roombtn ${p.room ? 'on' : ''}" data-roomrow="${i}" title="특별실 선택">${p.room ? `${roomIcon(p.room)} ${esc(p.room)}` : '특별실'}</button>
          <button class="btn sm danger" data-del="${i}">✕</button>
        </div>`).join('') || '<div class="small">교시가 없습니다 · [+ 교시 추가]</div>';
        rows.querySelectorAll('.ttin').forEach(inp => {
          inp.oninput = () => {
            const i = Number(inp.dataset.i), f = inp.dataset.f;
            list[i][f] = f === 'no' ? Number(inp.value) : inp.value;
          };
        });
        rows.querySelectorAll('[data-sprow]').forEach(b => b.onclick = () => {
          const p = list[Number(b.dataset.sprow)];
          if (!p) return;
          p.specialist = p.specialist !== true;
          b.classList.toggle('on', p.specialist);
        });
        rows.querySelectorAll('[data-roomrow]').forEach(b => b.onclick = () => openRoomPicker(Number(b.dataset.roomrow)));
        rows.querySelectorAll('[data-del]').forEach(b => b.onclick = () => {
          list.splice(Number(b.dataset.del), 1);
          list.forEach((p, i) => { p.no = i + 1; });
          draw();
        });
      };
      draw();
      el.querySelector('#ttAdd').onclick = () => {
        const last = list[list.length - 1];
        list.push({ no: list.length + 1, start: last ? last.end : '09:00', end: last ? addMin(last.end, 40) : '09:40', subject: '' });
        draw();
      };
      el.querySelector('[data-a=cancel]').onclick = close;
      el.querySelector('[data-a=copy]').onclick = () => {
        const other = WEEKDAYS.filter(x => x.key !== key);
        openModal({
          key: 'ttCopy', title: '다른 요일에서 가져오기', size: 'slim',
          body: `<div class="row" style="gap:6px;flex-wrap:wrap">${other.map(o => `<button class="btn sm soft" data-pick="${o.key}">${o.ko}요일</button>`).join('')}</div>`,
          onMount: ({ el: e2, close: c2 }) => {
            e2.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => {
              const src = JSON.parse(JSON.stringify(yearTimetable(S.year)[b.dataset.pick] || []));
              list.length = 0; src.forEach(p => list.push(p));
              draw(); c2(); toast('가져왔습니다 — 저장을 눌러 주세요');
            });
          }
        });
      };
      el.querySelector('[data-a=save]').onclick = () => {
        yearTimetable(S.year)[key] = list.map((p, i) => {
          const out = { no: i + 1, start: p.start, end: p.end, subject: p.subject };
          if (p.specialist === true) out.specialist = true;      // v1.7.0 — 전담 교과
          if (p.room) out.room = String(p.room).trim();          // v1.8.1 — 특별실 (매주)
          return out;
        });
        touch(); close();
        /* v1.8.2 — 설정창을 껴다 켜지 않아도 요일별 기본 시간표의 전담·특별실 알약이 바로 바뀌게 */
        refreshTimetableBlock();
        app.render();
        toast(`${w.ko}요일 시간표를 저장했습니다`, 'ok');
      };
    }
  });
}
/** 설정 창을 열어 둔 채 시간표 블록만 새 값으로 다시 그린다 (v1.8.2) */
function refreshTimetableBlock() {
  const old = document.querySelector('#setBody #sec-schedule .ttblock');
  if (!old) return;
  const tmp = document.createElement('div');
  tmp.innerHTML = timetableBlock();
  const fresh = tmp.firstElementChild;
  if (!fresh) return;
  old.replaceWith(fresh);
  fresh.querySelectorAll('[data-tt]').forEach(b => b.onclick = () => openTimetableEditor(b.dataset.tt));
}
function mondayOfTodayISO() {
  const dt = new Date(todayISO() + 'T00:00:00');
  const dow = (dt.getDay() + 6) % 7;
  dt.setDate(dt.getDate() - dow);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

/* ───────── v1.8.1 특별실 · 점심 운동장 놀이 규칙 편집 (조건 조합) ───────── */
function openRoomRuleEditor(kind, idx) {
  const isLunch = kind === 'lunch';
  const list = isLunch ? lunchRules(S.year) : roomRules(S.year);
  const isNew = idx == null || idx < 0 || !list[idx];
  const r0 = isNew
    ? { room: '운동장', wd: [], periods: [], repeat: 'weekly', ref: mondayOfTodayISO(), months: [], dates: [], terms: [] }
    : JSON.parse(JSON.stringify(list[idx]));
  const draft = {
    id: r0.id || ('rr-' + Date.now().toString(36)),
    room: isLunch ? '운동장' : (r0.room || '운동장'),
    wd: Array.isArray(r0.wd) ? r0.wd.slice() : [],
    periods: Array.isArray(r0.periods) ? r0.periods.map(Number).slice() : [],
    repeat: r0.repeat === 'odd' || r0.repeat === 'even' ? r0.repeat : 'weekly',
    ref: r0.ref || mondayOfTodayISO(),
    months: Array.isArray(r0.months) ? r0.months.map(Number) : [],
    dates: Array.isArray(r0.dates) ? r0.dates.slice() : [],
    terms: Array.isArray(r0.terms) ? r0.terms.slice() : [],
  };
  const body = `<div class="rform">
    ${isLunch ? '' : `<div class="rsec"><label>특별실</label>
      <div class="opts roomopts">${ROOM_PRESETS.map(r => `<button type="button" class="optbtn" data-rr-room="${esc(r.name)}">${r.icon} ${esc(r.name)}</button>`).join('')}</div>
      <input type="text" id="rrRoomCustom" class="tin" placeholder="직접 입력 (예: 가사실 · 어학실)" value="${ROOM_PRESETS.some(r => r.name === draft.room) ? '' : esc(draft.room)}" style="margin-top:5px;width:100%">
    </div>
    <div class="rsec"><label>교시</label>
      <div class="opts">${Array.from({ length: 8 }, (_, i) => `<button type="button" class="optbtn" data-rr-period="${i + 1}">${i + 1}교시</button>`).join('')}</div>
    </div>`}
    <div class="rsec"><label>요일 <span class="small">안 고르면 월~금 모두</span></label>
      <div class="opts">${WEEKDAYS.map(w => `<button type="button" class="optbtn" data-rr-wd="${w.key}">${w.ko}</button>`).join('')}</div>
    </div>
    <div class="rsec"><label>반복</label>
      <div class="opts">
        <button type="button" class="optbtn" data-rr-repeat="weekly">매주</button>
        <button type="button" class="optbtn" data-rr-repeat="odd">격주(홀주)</button>
        <button type="button" class="optbtn" data-rr-repeat="even">격주(짝주)</button>
      </div>
      <div class="row rrref" style="gap:6px;margin-top:5px;align-items:center"><span class="small">격주 기준일 — 기준일이 든 주가 홀주</span><input type="date" id="rrRef" value="${esc(draft.ref)}"></div>
    </div>
    <div class="rsec"><label>학기</label>
      <div class="opts">
        <button type="button" class="optbtn" data-rr-term="all">1·2학기 전체</button>
        <button type="button" class="optbtn" data-rr-term="1">1학기</button>
        <button type="button" class="optbtn" data-rr-term="2">2학기</button>
      </div>
    </div>
    <div class="rsec"><label>월 <span class="small">안 고르면 모든 달</span></label>
      <div class="opts">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(m => `<button type="button" class="optbtn" data-rr-month="${m}">${m}월</button>`).join('')}</div>
    </div>
    <div class="rsec"><label>특정 날짜 직접 지정 <span class="small">넣으면 그 날짜에만 적용 · 비우면 날짜 제한 없음</span></label>
      <div class="row" style="gap:6px"><input type="date" id="rrDate"><button type="button" class="btn sm soft" id="rrDateAdd">＋ 날짜 추가</button></div>
      <div class="datechips" id="rrDates"></div>
    </div>
  </div>`;
  openModal({
    key: 'roomRule', size: 'wide',
    title: isLunch ? (isNew ? '점심시간 운동장 놀이 규칙 추가' : '점심시간 운동장 놀이 규칙 수정') : (isNew ? '특별실 규칙 추가' : '특별실 규칙 수정'),
    sub: `${S.year}학년도 · 조건을 골라 조합합니다 (안 고른 조건은 제한 없음)`,
    body,
    footer: `<button class="btn soft" data-a="cancel">취소</button><div class="push"><button class="btn primary" data-a="save">저장</button></div>`,
    onMount: ({ el, close }) => {
      const paint = () => {
        el.querySelectorAll('[data-rr-room]').forEach(b => b.classList.toggle('on', b.dataset.rrRoom === draft.room));
        el.querySelectorAll('[data-rr-period]').forEach(b => b.classList.toggle('on', draft.periods.includes(Number(b.dataset.rrPeriod))));
        el.querySelectorAll('[data-rr-wd]').forEach(b => b.classList.toggle('on', draft.wd.includes(b.dataset.rrWd)));
        el.querySelectorAll('[data-rr-repeat]').forEach(b => b.classList.toggle('on', b.dataset.rrRepeat === draft.repeat));
        el.querySelectorAll('[data-rr-term]').forEach(b => {
          const k = b.dataset.rrTerm;
          const on = k === 'all' ? draft.terms.length === 0 : (draft.terms.length === 1 && draft.terms[0] === k);
          b.classList.toggle('on', on);
        });
        el.querySelectorAll('[data-rr-month]').forEach(b => b.classList.toggle('on', draft.months.includes(Number(b.dataset.rrMonth))));
        const dc = el.querySelector('#rrDates');
        if (dc) dc.innerHTML = draft.dates.length
          ? draft.dates.slice().sort().map(d => `<span class="tag blue">${esc(d)} <button type="button" data-rr-deldate="${esc(d)}" style="color:var(--t-coral-tx);font-weight:700">✕</button></span>`).join('')
          : '<span class="small">지정한 날짜 없음</span>';
        el.querySelectorAll('[data-rr-deldate]').forEach(b => b.onclick = () => { draft.dates = draft.dates.filter(x => x !== b.dataset.rrDeldate); paint(); });
      };
      if (!isLunch) {
        el.querySelectorAll('[data-rr-room]').forEach(b => b.onclick = () => { draft.room = b.dataset.rrRoom; el.querySelector('#rrRoomCustom').value = ''; paint(); });
        const rc = el.querySelector('#rrRoomCustom');
        if (rc) rc.oninput = () => { if (rc.value.trim()) { draft.room = rc.value.trim(); paint(); } };
        el.querySelectorAll('[data-rr-period]').forEach(b => b.onclick = () => {
          const no = Number(b.dataset.rrPeriod);
          const at = draft.periods.indexOf(no);
          if (at >= 0) draft.periods.splice(at, 1); else draft.periods.push(no);
          paint();
        });
      }
      el.querySelectorAll('[data-rr-wd]').forEach(b => b.onclick = () => {
        const k = b.dataset.rrWd;
        const at = draft.wd.indexOf(k);
        if (at >= 0) draft.wd.splice(at, 1); else draft.wd.push(k);
        paint();
      });
      el.querySelectorAll('[data-rr-repeat]').forEach(b => b.onclick = () => { draft.repeat = b.dataset.rrRepeat; paint(); });
      const refInp = el.querySelector('#rrRef');
      if (refInp) refInp.onchange = () => { draft.ref = refInp.value || mondayOfTodayISO(); };
      el.querySelectorAll('[data-rr-term]').forEach(b => b.onclick = () => { draft.terms = b.dataset.rrTerm === 'all' ? [] : [b.dataset.rrTerm]; paint(); });
      el.querySelectorAll('[data-rr-month]').forEach(b => b.onclick = () => {
        const m = Number(b.dataset.rrMonth);
        const at = draft.months.indexOf(m);
        if (at >= 0) draft.months.splice(at, 1); else draft.months.push(m);
        paint();
      });
      el.querySelector('#rrDateAdd').onclick = () => {
        const d = el.querySelector('#rrDate').value;
        if (!d) { toast('날짜를 고르세요', 'err'); return; }
        if (!draft.dates.includes(d)) draft.dates.push(d);
        paint();
      };
      el.querySelector('[data-a=cancel]').onclick = close;
      el.querySelector('[data-a=save]').onclick = () => {
        if (isLunch) draft.room = '운동장';
        if (!isLunch && (!String(draft.room || '').trim())) { toast('특별실을 골라 주세요', 'err'); return; }
        if (!isLunch && !draft.periods.length) { toast('교시를 하나 이상 골라 주세요', 'err'); return; }
        if (draft.repeat !== 'weekly' && !/^\d{4}-\d{2}-\d{2}$/.test(String(draft.ref || ''))) { toast('격주 기준일을 골라 주세요', 'err'); return; }
        const out = {
          id: draft.id, room: String(draft.room).trim(),
          wd: draft.wd.slice(),
          periods: isLunch ? [] : draft.periods.slice().sort((a, b) => a - b),
          repeat: draft.repeat, ref: draft.ref,
          months: draft.months.slice().sort((a, b) => a - b),
          dates: draft.dates.slice().sort(),
          terms: draft.terms.slice(),
        };
        if (isNew) list.push(out); else list[idx] = out;
        touch(); close();
        openSettings('schedule');
        app.render();
        toast(isLunch ? '점심시간 운동장 놀이 규칙을 저장했습니다' : `${out.room} 특별실 규칙을 저장했습니다`, 'ok');
      };
      paint();
    }
  });
}

function addMin(hhmm, n) {
  const [h, m] = String(hhmm || '09:00').split(':').map(Number);
  const t = h * 60 + m + n;
  return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
}

/* ───────── 공휴일 · 방학 · 학기 종료일 (v1.8.1 — 학사일정 탭 안) ───────── */
function calendarSettingsBlock() {
  const hol = (S.settings.holidays[S.year] || []);
  const vac = (S.settings.vacations[S.year] || []);
  const se1 = (S.settings.semesterEnd1 || {})[S.year] || '';
  const se2 = (S.settings.semesterEnd2 || {})[S.year] || '';
  const fb = (S.settings.semesterEnd || {})[S.year] || '';
  const showVac = S.settings.showVacBadge !== false;
  const vacInfo = vacBadgeInfo(todayISO());
  return `<div class="setblock calholblock" id="calSettBlock">
    <div class="themehd"><b>📆 학기 종료일</b><span class="themehint">월간 ‘남은 수업시수’ 계산</span></div>
    <div class="crow crow-sem">
      <div class="cfield"><label>1학기 종료일</label><input type="date" id="semEnd1" value="${esc(se1)}"></div>
      <div class="cfield"><label>2학기 종료일</label><input type="date" id="semEnd2" value="${esc(se2)}"></div>
    </div>
    <div class="hint" style="margin-top:4px">비워 두면 기존 학기말(${esc(fb)}) 기준으로 계산합니다. 3~8월은 1학기, 9~2월은 2학기로 나눕니다.</div>
  </div>

  <div class="setblock calholblock">
    <div class="themehd"><b>🎌 공휴일 · 방학</b><span class="themehint">월간 수업일수 계산에 반영</span></div>
    <div class="row" style="gap:6px;margin-bottom:6px">
      <input type="date" id="holDate">
      <input type="text" id="holName" placeholder="이름 (예: 성탄절)" class="tin">
      <button class="btn sm soft" id="holAdd">공휴일 추가</button>
    </div>
    <div class="namelist" style="gap:5px">
      ${hol.length ? hol.map((h, i) => `<span class="tag amber">${esc(h.date)} ${esc(h.name || '')} <button data-hol="${i}" style="color:var(--t-coral-tx);font-weight:700">✕</button></span>`).join('') : '<span class="small">등록된 공휴일이 없습니다</span>'}
    </div>
    <div class="row" style="gap:6px;margin:12px 0 6px">
      <input type="date" id="vacFrom">
      <span class="small">~</span>
      <input type="date" id="vacTo">
      <input type="text" id="vacName" placeholder="예: 여름방학" class="tin">
      <button class="btn sm soft" id="vacAdd">방학 추가</button>
    </div>
    <div class="namelist" style="gap:5px">
      ${vac.length ? vac.map((v, i) => `<span class="tag blue">${esc(v.from)} ~ ${esc(v.to)} ${esc(v.label || '')} <button data-vac="${i}" style="color:var(--t-coral-tx);font-weight:700">✕</button></span>`).join('') : '<span class="small">등록된 방학이 없습니다</span>'}
    </div>

    <div class="setblock impblock">
      <div class="themehd"><b>📄 파일로 한꺼번에 넣기</b><span class="themehint">.csv · .txt · .json · .hwpx · .xlsx · .xls</span></div>
      <div class="small" style="line-height:1.6;margin:2px 0 8px">
        교육청 학사일정 파일이나 직접 만든 목록을 올리면 <b>공휴일·방학이 자동으로 채워집니다.</b>
        <br>· <code>2026-12-25,성탄절</code> 처럼 <b>날짜,이름</b> 한 줄씩 (탭으로 나눠도 됩니다)
        <br>· 기간은 <code>2026-07-20,2026-08-14,여름방학</code> 처럼 <b>시작,끝,이름</b>
        · <b>이름에 ‘방학’</b>이 들어가면 방학으로, 나머지는 공휴일로 넣습니다.
        <br>· 한글(<b>.hwpx</b>) · 엑셀(<b>.xlsx · .xls</b>) 파일은 표의 날짜·이름 칸을 그대로 읽습니다 — 파일은 <b>기기 안에서만</b> 읽습니다.
      </div>
      <div class="row" style="gap:8px;flex-wrap:wrap">
        <button class="btn sm soft" id="holImport">📂 파일 불러오기</button>
        <input type="file" id="holFile" hidden>
        <select id="holImportMode" class="tin" style="max-width:190px">
          <option value="auto">이름 보고 나누기 (추천)</option>
          <option value="holiday">모두 공휴일로</option>
          <option value="vacation">모두 방학으로</option>
          <option value="replace">지금 목록을 지우고 새로</option>
        </select>
        <span class="small" id="holImportMsg"></span>
      </div>
      <div id="holImportPrev" style="margin-top:9px"></div>
    </div>
  </div>

  <!-- v1.8.6 — 방학 디데이 배지 ON/OFF (패드 🔍 왼쪽 · 폰 • 연동됨 앞) -->
  <div class="setblock vacbadgeblock" id="vacBadgeBlock">
    <div class="themehd"><b>🏖 방학 디데이 배지</b><span class="themehint">헤더 표시 ON/OFF</span></div>
    <div class="setrow vacbadgerow">
      <div class="srow-ic">${vacInfo ? vacInfo.icon : '🏖'}</div>
      <div class="srow-tx">
        <b>방학 디데이 배지 표시</b>
        <span>패드 우상단 🔍 왼쪽 · 폰 • 연동됨 앞에 가장 가까운 방학(여름 🏖 · 겨울 ⛄ · 봄 🌸) 시작까지 남은 날을 숫자로 보여 줍니다. 등록된 방학이 없으면 학기 종료일을 기준으로 하고, 방학 이름이 없으면 시작 월로 종류를 정합니다.</span>
      </div>
      <label class="switch" title="${showVac ? '끄기' : '켜기'}">
        <input type="checkbox" id="showVacBadge" ${showVac ? 'checked' : ''} aria-label="방학 디데이 배지 표시">
        <i></i>
      </label>
    </div>
    <div class="small vacbadge-prev" id="vacBadgePrevTx">${showVac
      ? (vacInfo ? `지금 표시: <b>${esc(vacInfo.text)}</b> · ${esc(vacInfo.title)}` : '표시할 방학·학기 종료일이 없습니다')
      : '배지 숨김 — 헤더에서 방학 디데이가 보이지 않습니다'}</div>
  </div>`;
}

/* 올린 파일 글 → { holidays:[{date,name}], vacations:[{from,to,label}], bad:[줄] } */
function parseHolidayFile(text, name, mode) {
  const out = { holidays: [], vacations: [], bad: [] };
  const t = String(text || '').trim();
  if (!t) return out;
  const pushVac = (from, to, label) => {
    if (!from) return;
    const to2 = to && to >= from ? to : (to || from);
    out.vacations.push({ from, to: to2, label: label || '방학' });
  };
  const pushHol = (date, nm) => { if (date) out.holidays.push({ date, name: nm || '' }); };
  const add = (date, to, label) => {
    const isVac = mode === 'vacation' || (mode !== 'holiday' && /방학|휴업|개학|재량/.test(label || ''));
    if (isVac) pushVac(date, to, label); else pushHol(date, label);
  };
  if (/\.json$/i.test(name || '') || /^[[{]/.test(t)) {
    try {
      const j = JSON.parse(t);
      const arr = Array.isArray(j) ? j : (j.holidays || j.vacations || j.items || []);
      if (Array.isArray(j.holidays)) j.holidays.forEach(h => add(normYMD(h.date || h.d), '', h.name || h.label || ''));
      if (Array.isArray(j.vacations)) j.vacations.forEach(v => pushVac(normYMD(v.from || v.start), normYMD(v.to || v.end), v.label || v.name || '방학'));
      if (Array.isArray(j) || (!j.holidays && !j.vacations)) arr.forEach(x => {
        if (typeof x === 'string') { const d = normYMD(x); add(d, '', ''); return; }
        add(normYMD(x.date || x.d || x.from), normYMD(x.to || x.end), x.name || x.label || x.title || '');
      });
    } catch (e) { out.bad.push('JSON 을 읽지 못했습니다 — ' + e.message); }
    return out;
  }
  t.replace(/\r/g, '').split('\n').forEach(raw => {
    const line = raw.trim();
    if (!line || /^(날짜|일자|date|구분|비고)/i.test(line)) return;
    const cells = line.split(/\t|,|;|\s{2,}|\s\|\s/).map(x => x.trim().replace(/^"|"$/g, ''));
    const dates = cells.filter(c => normYMD(c));
    const label = cells.filter(c => c && !normYMD(c)).join(' ').trim();
    if (!dates.length) { out.bad.push(line); return; }
    add(normYMD(dates[0]), dates[1] ? normYMD(dates[1]) : '', label);
  });
  return out;
}
function normYMD(s) {
  const t = String(s || '').trim();
  let m = t.match(/^(\d{4})[-./\s년]*(\d{1,2})[-./\s월]*(\d{1,2})/);
  if (m) return `${m[1]}-${String(m[2]).padStart(2, '0')}-${String(m[3]).padStart(2, '0')}`;
  m = t.match(/^(\d{1,2})[-./월\s]*(\d{1,2})$/);
  if (m) return `${S.year}-${String(m[1]).padStart(2, '0')}-${String(m[2]).padStart(2, '0')}`;
  return '';
}

/* ───────── 미세먼지 (시간표 탭 안) ───────── */
function airBlock() {
  const a = S.settings.air || {};
  return `<div class="setblock airset">
      <div class="themehd"><b>🌫 미세먼지</b><span class="themehint">오늘 일지 위쪽 오른쪽에 표시</span></div>
      <div class="crow crow-air">
        <div class="cfield"><label title="측정소 기준 학교 동네 (예: 답십리1동)">학교 동네</label><input type="text" data-air="region" value="${esc(a.region || '')}" placeholder="예: 답십리1동"></div>
        <div class="cfield"><label title="네이버 날씨 주소창 맨 끝 8자리 (예: 답십리1동 → 09230105)">동네 코드</label><input type="text" data-air="code" value="${esc(a.code || '')}" placeholder="09230105" inputmode="numeric" autocomplete="off"></div>
        <div class="cfield cwide"><label title="비우면 등원 대시보드와 같은 날씨 중계를 그대로 씁니다">중계 주소</label><input type="url" data-air="url" value="${esc(a.url || '')}" placeholder="${DEFAULT_AIR_PROXY}"></div>
        <button class="btn sm soft" id="airReload" title="지금 바로 미세먼지를 다시 불러오기">지금 새로 고침</button>
      </div>
      <div class="hint" style="margin-top:4px">동네 코드는 네이버 날씨에서 학교 동네를 검색한 뒤 주소창 맨 끝 숫자 8자리(예: 답십리1동 → 09230105) · 중계 주소를 비우면 기본 날씨 중계를 쓰고, 이 Worker 의 <code>/neis</code> 로 나이스 급식도 부릅니다</div>
    </div>`;
}

/* ───────── ⑤ 기타 설정 — 구글 캘린더 · 구글 드라이브 백업 · 데이터 · 학년도 마감 ───────── */
function etcSection() {
  const gd = gdrive.cfg();
  const gkOn = hasGeminiKey();
  const gkTail = gkOn ? String(getGeminiKey()).slice(-4) : '';
  return `<div class="section" id="sec-etc">
    <h4>🧰 기타 설정 <span class="sub">AI · 캘린더 · 백업 · 데이터 · 학년도 마감</span></h4>

    <div class="setblock" id="sec-gemini">
      <div class="themehd"><b>✨ Gemini API 키</b><span class="themehint">이 기기에만 저장</span></div>
      <div class="field"><label>Gemini API 키</label>
        <input type="password" id="geminiKeyIn" placeholder="${gkOn ? `저장됨 · ••••${esc(gkTail)} (바꿀 때만 새로 붙여넣기)` : 'AIza… (Gemini API 키를 붙여넣으세요)'}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false">
        <div class="hint">행동발달 초안 · 손글씨 인식에만 · 이 기기(localStorage)에만 저장됩니다 (백업·GitHub 0).</div>
      </div>
      <div class="row" style="gap:8px;flex-wrap:wrap">
        <button class="btn sm soft" id="geminiKeySave">저장</button>
        <button class="btn sm soft" id="geminiKeyClear">지우기</button>
        <span class="small" id="geminiKeyMsg"></span>
      </div>
    </div>

    <div class="setblock">
      <div class="themehd"><b>📅 구글 캘린더 연결</b><span class="themehint">업무 · 학사일정</span></div>
      <div class="field"><label>Apps Script 웹앱 주소</label>
        <input type="url" data-set="calendarUrl" value="${esc(S.settings.calendarUrl || '')}" placeholder="https://script.google.com/macros/s/…/exec">
        <div class="hint">내 구글 캘린더의 <b>업무</b>·<b>학사일정</b> 두 캘린더만 읽어오고, 학급일지에서 추가한 일정은 <b>업무</b> 캘린더에 넣습니다.</div>
      </div>
      <div class="row" style="gap:8px">
        <button class="btn sm soft" id="calTest">연결 확인</button>
        <span class="small" id="calTestMsg"></span>
      </div>
    </div>

    <div class="setblock" id="sec-gdrive">
      <div class="themehd"><b>☁️ 구글 드라이브 날짜별 백업</b><span class="themehint">덮어쓰기 잠금 · 날짜 골라 복원</span></div>
      <div class="frow">
        <div class="field"><label>웹 앱 URL</label><input type="url" data-gd="url" value="${esc(gd.url || '')}" placeholder="https://script.google.com/macros/s/…/exec">
          <div class="hint">통합 백업 Apps Script 를 배포한 주소(끝이 <code>/exec</code>).</div></div>
        <div class="field"><label>백업 코드</label><input type="text" data-gd="code" value="${esc(gd.code || '')}" placeholder="스크립트의 BACKUP_CODE" autocomplete="off">
          <div class="hint">이 기기에만 저장되고, 백업 내용에는 실리지 않습니다.</div></div>
      </div>
      <div class="frow">
        <div class="field"><label>자동 백업 주기</label>
          <select data-gd="interval">
            <option value="10" ${Number(gd.interval) === 10 ? 'selected' : ''}>10분마다</option>
            <option value="30" ${Number(gd.interval) === 30 ? 'selected' : ''}>30분마다</option>
            <option value="60" ${Number(gd.interval) === 60 ? 'selected' : ''}>1시간마다 (기본)</option>
            <option value="0" ${Number(gd.interval) === 0 ? 'selected' : ''}>끄기 (직접 올리기만)</option>
          </select>
          <div class="hint">고친 내용이 있을 때만 올립니다. 창을 닫거나 다른 앱으로 바꿀 때도 한 번 더 올립니다.</div></div>
        <div class="field"><label>지금 상태</label>
          <div class="gdstate" id="gdMsg">${esc(gdrive.statusText())}</div></div>
      </div>
      <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:8px">
        <button class="btn sm soft" id="gdCfgSave" title="웹 앱 URL·백업 코드·자동 백업 주기를 이 기기에만 저장">설정 저장</button>
        <button class="btn sm soft" id="gdHealth">연결 확인</button>
        <button class="btn sm primary" id="gdSave">⬆️ 올리기</button>
        <button class="btn sm soft" id="gdRestore">☁️ 드라이브 백업 골라서 복원</button>
        <span class="small" id="gdResult"></span>
      </div>
      <div class="hint" style="margin-top:7px">드라이브 <b>피클_앱_백업/학급일지</b> 폴더에 <code>class-diary-backup-YYYY-MM-DD.json</code> 으로 날짜별로 쌓입니다. 불러오기 전에 이 기기 기록은 드라이브에 <b>복원 전 사본</b>으로 먼저 남기고, 그 사본은 <b>최근 3개</b>만 유지합니다. 다른 기기에 더 새 백업이 있으면 이 기기 기록으로 덮어쓰지 않고 멈춥니다.</div>
    </div>

    <div class="setblock">
      <div class="themehd"><b>💾 데이터</b></div>
      <div class="row" style="gap:8px;flex-wrap:wrap">
        <button class="btn sm soft" id="doExport">JSON 내보내기</button>
        <button class="btn sm soft" id="doImport">JSON 가져오기</button>
        <button class="btn sm soft" id="doSeedSample">✨ 예시 20명 불러오기</button>
        <button class="btn sm danger" id="doWipe">전부 지우고 새로 시작</button>
      </div>
      <div class="hint" style="margin-top:6px">예시 20명을 불러오면 지금 이 기기의 학급 기록(명단·출결·평가·하교)이 예시 데이터로 바뀝니다. 남겨 둘 기록은 먼저 JSON 내보내기를 해 주세요.</div>
      <input type="file" id="importFile" class="hidden">
      <div class="small" id="storageInfo" style="margin-top:8px">저장 공간 확인 중…</div>
    </div>

    <div class="setblock yearbook">
      <div class="themehd">
        <b>📦 학년도 마감 · 영구 보존 파일 만들기</b>
        <span class="themehint">${S.year}학년도</span>
      </div>
      <div class="small" style="line-height:1.6;margin:2px 0 9px">
        지금 학년도의 <b>출결 · 시간표 · 진도 · 일지 · 체크리스트 · 평가 · 학생정보 · 상담 · 하교</b> 기록을
        <b>인터넷 없이도 브라우저에서 그대로 열어 볼 수 있는 HTML 파일 하나</b>로 내려받습니다.
        학년도가 끝나 기기를 바꾸거나 기록을 정리할 때, 이 파일만 있으면 그대로 다시 볼 수 있습니다.
      </div>
      <div class="row" style="gap:8px;flex-wrap:wrap">
        <button class="btn primary" id="doYearbook">📦 영구 보존 파일 만들기 (HTML)</button>
        <button class="btn sm soft" id="doYearbookJson">기록 원본(JSON)도 함께</button>
        <span class="small" id="yearbookMsg"></span>
      </div>
      <div class="hint" style="margin-top:7px">파일은 이 기기에서만 만들어지고 어디로도 올라가지 않습니다. 만든 파일은 ‘파일’ 앱이나 드라이브에 두세요.</div>
    </div>
  </div>`;
}

function aboutSection() {
  return `<div class="section" id="sec-about">
    <h4>📓 우리 반 학급일지 v${APP_VERSION}</h4>
    <div class="small" style="line-height:1.7">
      출결 · 시간표·진도 · 교시별 손글씨 · 생활 메모 · 학생정보 · 상담기록 · 체크리스트 · 평가 · 하교 · 정보 · 급식을 한 화면에.<br>
      기록은 기기 안(IndexedDB)에 남고, 설정한 구글 드라이브 백업에만 복사됩니다.
    </div>
  </div>`;
}

/* ───────── 동작 ───────── */
function wireSettings(el, close) {
  /* v1.4.4 — 화면 테마 고르기 */
  el.querySelectorAll('[data-theme-pick]').forEach(b => b.onclick = () => {
    const t = applyTheme(b.dataset.themePick, { save: true });
    el.querySelectorAll('[data-theme-pick]').forEach(x => {
      const on = x.dataset.themePick === t.id;
      x.classList.toggle('on', on);
      x.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    const hint = el.querySelector('#themeHint');
    if (hint) hint.textContent = `지금 · ${t.name}`;
    toast(`${t.name} 테마로 바꿨습니다`, 'ok');
  });
  /* v1.5 — 화면 돌리기 (기본 0° / 시계 90° / 반시계 -90°)
     아이패드 회전 잠금과 상관없이 학급일지만 돌린다 — 손글씨 펜 좌표도 함께 보정한다 */
  el.querySelectorAll('[data-rot-pick]').forEach(b => b.onclick = () => {
    const r = applyRotation(Number(b.dataset.rotPick), { save: true });
    el.querySelectorAll('[data-rot-pick]').forEach(x => {
      const on = Number(x.dataset.rotPick) === r.rot;
      x.classList.toggle('on', on);
      x.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    const h = el.querySelector('#rotHint');
    if (h) h.textContent = r.rot === 0 ? '지금 · 0°' : `지금 · ${r.rot === 90 ? '시계 90°' : '반시계 -90°'}`;
    const nw = el.querySelector('#rotNow');
    if (nw) nw.textContent = r.rot === 0 ? '지금 · 돌리지 않음' : `지금 · ${r.rot === 90 ? '시계 방향' : '반시계 방향'} 90° — 손글씨 펜 위치도 함께 맞춰집니다`;
    toast(r.rot === 0 ? '화면을 돌리지 않았습니다' : `화면을 ${r.rot === 90 ? '시계' : '반시계'} 90°로 돌렸습니다 — 설정을 닫으면 그대로 유지됩니다`, 'ok');
  });
  const refresh = () => app.render();
  ensureSettingsSchema();            // v1.4.2 — 빈 설정 객체를 기본값으로 채워 두고 시작
  const sc = () => (S.settings.school = S.settings.school || {});
  const ml = () => (S.settings.meal = S.settings.meal || {});
  const ai = () => (S.settings.air = S.settings.air || {});

  /* v1.8.8 — Gemini API 키 (localStorage 에만 저장 · S.settings·백업에 넣지 않는다) */
  const gkIn = el.querySelector('#geminiKeyIn');
  const gkMsg = el.querySelector('#geminiKeyMsg');
  const gkSave = el.querySelector('#geminiKeySave');
  if (gkSave && gkIn) {
    gkSave.onclick = () => {
      const v = gkIn.value.trim();
      if (!v) { if (gkMsg) gkMsg.textContent = hasGeminiKey() ? '이미 저장되어 있습니다 — 바꿀 때만 새 키를 붙여넣으세요' : '키를 붙여넣어 주세요'; return; }
      setGeminiKey(v);
      gkIn.value = '';
      gkIn.placeholder = `저장됨 · ••••${v.slice(-4)} (바꿀 때만 새로 붙여넣기)`;
      if (gkMsg) gkMsg.textContent = '저장했습니다 · 이 기기에만 보관';
      toast('Gemini API 키를 이 기기에만 저장했습니다', 'ok');
    };
    const gkClear = el.querySelector('#geminiKeyClear');
    if (gkClear) gkClear.onclick = () => {
      setGeminiKey('');
      gkIn.value = '';
      gkIn.placeholder = 'AIza… (Gemini API 키를 붙여넣으세요)';
      if (gkMsg) gkMsg.textContent = '지웠습니다';
      toast('Gemini API 키를 지웠습니다');
    };
  }

  // v1.4 — 글자 입력칸은 'input' 마다 바로 저장한다 (붙여넣고 창을 바로 닫아도 남게).
  //        화면을 다시 그리는 일은 'change'(칸 바깥 클릭·Enter) 때만 한다 — 타자마다 다시 그리면 커서가 튄다.
  el.querySelectorAll('[data-set]').forEach(inp => {
    const k = inp.dataset.set;
    const commit = (redraw) => {
      S.settings[k] = inp.type === 'number' ? Number(inp.value) : inp.value.trim();
      touch({ silent: true });
      if (redraw) refresh();
    };
    inp.addEventListener('input', () => commit(false));
    inp.addEventListener('change', () => commit(true));
  });
  el.querySelectorAll('[data-school]').forEach(inp => {
    inp.addEventListener('change', () => {
      const s = sc();
      s[inp.dataset.school] = inp.value;
      const off = OFFICES.find(o => o[0] === inp.value);
      if (off) s.officeName = off[1];
      touch({ silent: true });
    });
  });
  // 나이스 인증키 · 예시 식단 — 'input' 마다 저장 (키를 붙여넣고 바로 닫아도 남는다)
  el.querySelectorAll('[data-meal]').forEach(inp => {
    const k = inp.dataset.meal;
    const commit = () => {
      ml()[k] = inp.type === 'checkbox' ? inp.checked : inp.value.trim();
      touch({ silent: true });
    };
    inp.addEventListener('input', commit);
    inp.addEventListener('change', commit);
  });
  el.querySelectorAll('[data-air]').forEach(inp => {
    const k = inp.dataset.air;
    inp.addEventListener('input', () => { ai()[k] = inp.value.trim(); touch({ silent: true }); });
    inp.addEventListener('change', async () => {
      ai()[k] = inp.value.trim();
      touch({ silent: true });
      await loadAir(true);
      toast('미세먼지 정보를 새로 불러왔습니다', 'ok');
    });
  });

  // v1.4.2 바로 가기 (화면·기능 → 다른 탭)
  el.querySelectorAll('[data-goto]').forEach(b => b.onclick = () => {
    const tab = b.dataset.goto;
    close();
    app.go(tab);
  });

  // v1.8.6 — 방학 디데이 배지 ON/OFF (S.settings.showVacBadge · 드라이브 백업 포함)
  const vacSw = el.querySelector('#showVacBadge');
  if (vacSw) vacSw.onchange = () => {
    S.settings.showVacBadge = vacSw.checked;
    touch({ silent: true });
    const info = vacBadgeInfo(todayISO());
    const tx = el.querySelector('#vacBadgePrevTx');
    if (tx) tx.innerHTML = S.settings.showVacBadge
      ? (info ? `지금 표시: <b>${esc(info.text)}</b> · ${esc(info.title)}` : '표시할 방학·학기 종료일이 없습니다')
      : '배지 숨김 — 헤더에서 방학 디데이가 보이지 않습니다';
    const lb = vacSw.closest('label');
    if (lb) lb.title = S.settings.showVacBadge ? '끄기' : '켜기';
    toast(S.settings.showVacBadge ? '방학 디데이 배지를 켰습니다' : '방학 디데이 배지를 껐습니다', 'ok');
    app.render();
  };

  // v1.4.2 하교 기능 켜기/끄기
  const lv = el.querySelector('#setLeaveOn');
  if (lv) lv.onchange = () => {
    S.settings.leaveEnabled = lv.checked;
    touch({ silent: true });
    const row = el.querySelector('#setLeaveRow');
    if (row) row.classList.toggle('off', !lv.checked);
    toast(lv.checked ? '하교 기능을 켰습니다 — 오늘 일지에 하교 칸이 다시 나옵니다' : '하교 기능을 껐습니다 — 오늘 일지에서 하교 칸을 숨겼습니다', 'ok');
    if (!lv.checked && app.tab === 'leave') app.go('today');
    app.render();
  };

  // 학교 검색 — v1.4.2: S.settings.school / meal 이 비어 있어도 TypeError 없이 동작
  const search = el.querySelector('#schoolSearch');
  if (search) search.onclick = async () => {
    const msg = el.querySelector('#schoolMsg');
    const box = el.querySelector('#schoolResults');
    const school = sc();
    const meal = ml();
    const name = (el.querySelector('#schoolQ')?.value || '').trim();
    const office = school.officeCode || '';
    if (!office) { msg.textContent = '교육청을 먼저 고르세요'; return; }
    if (!name) { msg.textContent = '학교 이름을 적으세요'; return; }
    msg.textContent = '찾는 중…';
    const r = await searchSchool(name, office);
    if (!r.ok) {
      msg.textContent = r.error === 'NEIS 인증키가 없습니다'
        ? 'NEIS 인증키를 넣으면 학교를 찾아 등록할 수 있습니다 (키가 없으면 예시 식단으로 보입니다)'
        : '학교를 찾지 못했습니다 — ' + r.error;
      box.innerHTML = '';
      return;
    }
    msg.textContent = `${r.rows.length}곳 찾음 — 등록할 학교를 누르세요`;
    box.innerHTML = r.rows.slice(0, 8).map(x => `<button class="schoolrow" data-pick="${esc(x.schoolCode)}" data-name="${esc(x.schoolName)}">
      <b>${esc(x.schoolName)}</b><span>${esc(x.kind || '')} · ${esc(x.address || '')}</span></button>`).join('');
    box.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => {
      const s = sc();
      s.schoolCode = b.dataset.pick;
      s.schoolName = b.dataset.name;
      S.settings.schoolName = b.dataset.name;
      ml().useExample = false;
      touch({ silent: true });
      msg.textContent = `등록됨 · ${b.dataset.name}`;
      box.innerHTML = '';
      toast('학교를 등록했습니다 — 급식 탭에서 식단을 불러옵니다', 'ok');
    });
  };
  const mt = el.querySelector('#mealTest');
  if (mt) mt.onclick = async () => {
    const ym = todayISO().slice(0, 7);
    mt.disabled = true; mt.textContent = '불러오는 중…';
    const r = await loadMonth(ym, { force: true, background: false });
    mt.disabled = false; mt.textContent = '이번 달 급식 불러오기';
    const n = r && r.days ? Object.keys(r.days).length : 0;
    toast(n ? `이번 달 급식 ${n}일치를 받았습니다${r.source === 'example' ? ' (예시)' : ''}` : '급식을 받지 못했습니다', n ? 'ok' : 'err');
  };

  // 학년도
  el.querySelectorAll('[data-year]').forEach(b => b.onclick = async () => {
    const y = Number(b.dataset.year);
    if (y === S.year) return;
    await switchYear(y);
    app.attYM = app.attDate.slice(0, 7);
    app.selPeriod = null;
    app.checkTabId = null;
    app.render();
    toast(`${y}학년도로 바꿨습니다`, 'ok');
    close();
    openSettings('year');
  });
  const ny = el.querySelector('[data-newyear]');
  if (ny) ny.onclick = async () => {
    const v = await promptDlg({ title: '새 학년도', label: '학년도(연도)를 입력하세요', value: String(S.year + 1), placeholder: '2027' });
    if (!v) return;
    const year = Number(v);
    if (!year || year < 2000 || year > 2100) { toast('연도를 확인해 주세요', 'err'); return; }
    if (S.settings.years.includes(year)) { toast('이미 있는 학년도입니다', 'err'); return; }
    if (!(await confirmDlg(`${year}학년도를 새로 만들까요?<br><span class="small">기본 시간표와 학급 설정은 이어지고, 명단·일지·일정은 비어 있게 시작합니다.</span>`, { ok: '만들기' }))) return;
    createYear(year, S.year);
    await switchYear(year);
    touch(); close(); app.render();
    toast(`${year}학년도를 만들었습니다 — 학생정보에 명단을 새로 넣어 주세요`, 'ok');
  };
  const dy = el.querySelector('[data-delyear]');
  if (dy) dy.onclick = async () => {
    if (!(await confirmDlg(`${S.year}학년도 기록을 모두 지울까요?<br><span style="color:var(--t-coral-tx)">이 학년도의 명단·일지·상담·체크리스트가 지워집니다.</span>`, { ok: '지우기', danger: true }))) return;
    const y = S.year;
    if (!deleteYear(y)) { toast('학년도가 하나뿐이라 지울 수 없습니다', 'err'); return; }
    touch(); close(); app.render();
    toast(`${y}학년도 기록을 지웠습니다`);
  };

  el.querySelectorAll('[data-tt]').forEach(b => b.onclick = () => openTimetableEditor(b.dataset.tt));

  /* ═══ v1.8.1 — 학기 종료일 (1·2학기 남은 수업시수 계산) ═══ */
  const sem1 = el.querySelector('#semEnd1');
  if (sem1) {
    sem1.onchange = () => {
      if (!S.settings.semesterEnd1) S.settings.semesterEnd1 = {};
      S.settings.semesterEnd1[S.year] = sem1.value || '';
      touch({ silent: true });
      app.render();
    };
  }
  const sem2 = el.querySelector('#semEnd2');
  if (sem2) {
    sem2.onchange = () => {
      if (!S.settings.semesterEnd2) S.settings.semesterEnd2 = {};
      S.settings.semesterEnd2[S.year] = sem2.value || '';
      touch({ silent: true });
      app.render();
    };
  }
  /* ═══ v1.8.1 — 특별실 · 점심 운동장 놀이 규칙 추가/수정/삭제 ═══ */
  el.querySelectorAll('[data-addrule]').forEach(b => b.onclick = () => openRoomRuleEditor(b.dataset.addrule, -1));
  el.querySelectorAll('[data-editrule]').forEach(b => b.onclick = () => {
    const [kind, i] = String(b.dataset.editrule).split(':');
    openRoomRuleEditor(kind, Number(i));
  });
  el.querySelectorAll('[data-delrule]').forEach(b => b.onclick = async () => {
    const [kind, i] = String(b.dataset.delrule).split(':');
    const list = kind === 'lunch' ? lunchRules(S.year) : roomRules(S.year);
    if (!list[Number(i)]) return;
    if (!(await confirmDlg('이 규칙을 지울까요?', { ok: '지우기', danger: true }))) return;
    list.splice(Number(i), 1);
    touch(); close(); openSettings('schedule'); app.render();
    toast('규칙을 지웠습니다');
  });

  // 운동장 사용 스케줄 — 요일·교시를 눌러 켜고 끈다
  el.querySelectorAll('[data-pg]').forEach(b => b.onclick = () => {
    const wd = b.dataset.pg, no = Number(b.dataset.no);
    const base = playgroundBase();
    const arr = (base[wd] || []).slice();
    const at = arr.indexOf(no);
    if (at >= 0) arr.splice(at, 1); else arr.push(no);
    setPlaygroundBase(wd, arr);
    b.classList.toggle('on', at < 0);
    touch({ silent: true });
  });

  /* v1.7.0 — 요일별 기본 시간표의 전담 교과 켜고 끄기 (settings.timetable[학년도][요일][교시].specialist) */
  el.querySelectorAll('[data-specrow]').forEach(b => b.onclick = () => {
    const wd = b.dataset.specrow, no = Number(b.dataset.no);
    const tt = yearTimetable(S.year);
    const p = (tt[wd] || []).find(x => Number(x.no) === no);
    if (!p) return;
    const on = p.specialist !== true;
    if (on) p.specialist = true; else delete p.specialist;
    b.classList.toggle('on', on);
    b.dataset.spec = on ? '1' : '0';
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.textContent = on ? '전담' : (p.subject || '—');
    b.title = `${wd}요일 ${no}교시 ${p.subject || '과목 없음'} — ${on ? '전담 켜짐 (누르면 끄기)' : '전담 아님 (누르면 켜기)'}`;
    touch({ silent: true });
  });

  el.querySelector('#holAdd').onclick = () => {
    const d = el.querySelector('#holDate').value;
    const n = el.querySelector('#holName').value.trim();
    if (!d) { toast('날짜를 고르세요', 'err'); return; }
    (S.settings.holidays[S.year] = S.settings.holidays[S.year] || []).push({ date: d, name: n });
    touch({ silent: true }); close(); openSettings('calendar'); app.render();
  };
  el.querySelectorAll('[data-hol]').forEach(b => b.onclick = () => {
    S.settings.holidays[S.year].splice(Number(b.dataset.hol), 1);
    touch({ silent: true }); close(); openSettings('calendar'); app.render();
  });
  el.querySelector('#vacAdd').onclick = () => {
    const from = el.querySelector('#vacFrom').value, to = el.querySelector('#vacTo').value, label = el.querySelector('#vacName').value.trim();
    if (!from || !to) { toast('시작·끝 날짜를 고르세요', 'err'); return; }
    (S.settings.vacations[S.year] = S.settings.vacations[S.year] || []).push({ from, to, label });
    touch({ silent: true }); close(); openSettings('calendar'); app.render();
  };
  el.querySelectorAll('[data-vac]').forEach(b => b.onclick = () => {
    S.settings.vacations[S.year].splice(Number(b.dataset.vac), 1);
    touch({ silent: true }); close(); openSettings('calendar'); app.render();
  });

  const airReload = el.querySelector('#airReload');
  if (airReload) airReload.onclick = async () => {
    airReload.disabled = true;
    await loadAir(true);
    airReload.disabled = false;
    toast('미세먼지를 새로 불러왔습니다', 'ok');
  };

  el.querySelector('#calTest').onclick = async () => {
    const msg = el.querySelector('#calTestMsg');
    if (!calConfigured()) { msg.textContent = '주소를 먼저 넣고 저장(칸 밖 클릭)해 주세요'; msg.style.color = 'var(--t-coral-tx)'; return; }
    msg.textContent = '확인 중…'; msg.style.color = 'var(--t-tx4)';
    const r = await listDay(todayISO(), { force: true });
    if (r && r.ok) { msg.textContent = `연결됨 · 오늘 일정 ${r.events.length}건`; msg.style.color = 'var(--t-mint-tx)'; }
    else { msg.textContent = '연결 실패 — 배포 주소·권한(모든 사용자) 확인'; msg.style.color = 'var(--t-coral-tx)'; }
  };

  /* ═══ v1.6.0 — ☁️ 구글 드라이브 날짜별 백업 ═══ */
  el.querySelectorAll('[data-gd]').forEach(inp => {
    const k = inp.dataset.gd;
    const commit = (restart) => {
      const v = k === 'interval' ? Number(inp.value) : inp.value.trim();
      gdrive.setCfg({ [k]: v });
      const msg = el.querySelector('#gdMsg');
      if (msg) msg.textContent = gdrive.statusText();
      if (restart) gdrive.startAuto();
    };
    inp.addEventListener('input', () => commit(false));
    inp.addEventListener('change', () => commit(true));
  });
  const gdMsg = () => el.querySelector('#gdMsg');
  const gdRes = () => el.querySelector('#gdResult');
  /* v1.7.9 — 설정 저장 버튼: 웹 앱 URL·백업 코드·자동 백업 주기를 이 기기에만 저장 (드라이브 업로드 X) */
  const gdCfgSave = el.querySelector('#gdCfgSave');
  if (gdCfgSave) gdCfgSave.onclick = () => {
    el.querySelectorAll('[data-gd]').forEach(inp => {
      const k = inp.dataset.gd;
      gdrive.setCfg({ [k]: k === 'interval' ? Number(inp.value) : inp.value.trim() });
    });
    gdrive.startAuto();
    if (gdMsg()) gdMsg().textContent = gdrive.statusText();
    toast('구글 드라이브 연동 설정을 저장했어요', 'ok');
  };
  const gdHealth = el.querySelector('#gdHealth');
  if (gdHealth) gdHealth.onclick = async () => {
    const res = gdRes();
    if (!gdrive.isConfigured()) { toast('웹 앱 URL 과 백업 코드를 먼저 넣어 주세요', 'err'); return; }
    gdHealth.disabled = true;
    if (res) { res.textContent = '확인 중…'; res.style.color = 'var(--t-tx4)'; }
    try {
      const d = await gdrive.health();
      const apps = Array.isArray(d.apps) ? d.apps : [];
      const ok = apps.includes('class-diary');
      if (res) {
        res.textContent = ok
          ? `연결됨 · 폴더 ${d.folderName || '피클_앱_백업'}/학급일지`
          : '연결은 되었지만 학급일지를 모릅니다 — 통합 스크립트를 새로 배포해 주세요';
        res.style.color = ok ? 'var(--t-mint-tx)' : 'var(--t-coral-tx)';
      }
      toast(ok ? '구글 드라이브 백업에 연결되었습니다' : '스크립트를 확인해 주세요', ok ? 'ok' : 'err');
    } catch (e) {
      if (res) { res.textContent = e.message; res.style.color = 'var(--t-coral-tx)'; }
      toast(e.message, 'err');
    } finally {
      gdHealth.disabled = false;
      if (gdMsg()) gdMsg().textContent = gdrive.statusText();
    }
  };
  const gdSave = el.querySelector('#gdSave');
  if (gdSave) gdSave.onclick = async () => {
    const res = gdRes();
    gdSave.disabled = true;
    if (res) { res.textContent = '올리는 중…'; res.style.color = 'var(--t-tx4)'; }
    try {
      const r = await gdrive.saveNow({ kind: 'daily', manual: true });
      if (res) {
        if (r && r.ok) { res.textContent = `올림 완료 · ${r.fileName || ''}${r.rev ? ' · rev ' + r.rev : ''}`; res.style.color = 'var(--t-mint-tx)'; }
        else if (r && r.conflict) { res.textContent = '덮어쓰기를 막았습니다 — 드라이브 최신본을 받아오세요'; res.style.color = 'var(--t-coral-tx)'; }
      }
      if (r && r.ok) toast('☁️ 드라이브에 올렸어요', 'ok');
    } catch (e) {
      if (res) { res.textContent = e.message; res.style.color = 'var(--t-coral-tx)'; }
      toast(e.message, 'err');
    } finally {
      gdSave.disabled = false;
      if (gdMsg()) gdMsg().textContent = gdrive.statusText();
    }
  };
  const gdRestore = el.querySelector('#gdRestore');
  if (gdRestore) gdRestore.onclick = () => gdrive.openRestoreModal();

  el.querySelector('#doExport').onclick = async () => {
    const obj = await exportObject();
    const blob = new Blob([JSON.stringify(obj)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `학급일지-${S.year}-${todayISO()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast('JSON 파일을 내려받았습니다', 'ok');
  };
  const file = el.querySelector('#importFile');
  el.querySelector('#doImport').onclick = () => file.click();
  file.onchange = async () => {
    const f = file.files && file.files[0];
    if (!f) return;
    try {
      const text = await f.text();
      const obj = JSON.parse(text);
      if (!(await confirmDlg('이 파일의 기록으로 바꿀까요?<br><span class="small">지금 이 기기의 기록은 덮어써집니다.</span>', { ok: '가져오기' }))) return;
      await importObject(obj);
      app.date = todayISO(); app.attDate = todayISO(); app.wmDate = todayISO();
      close(); app.render();
      toast('기록을 가져왔습니다', 'ok');
    } catch (e) { toast('가져오지 못했습니다 — ' + e.message, 'err'); }
  };
  el.querySelector('#doWipe').onclick = async () => {
    if (!(await confirmDlg('모든 학년도 기록을 지우고 처음 상태로 돌릴까요?<br><span style="color:var(--t-coral-tx)">되돌릴 수 없습니다. 먼저 JSON 내보내기를 권합니다.</span>', { ok: '전부 지우기', danger: true }))) return;
    await wipeAll();
    app.rosterId = null;
    app.date = todayISO(); app.attDate = todayISO(); app.wmDate = todayISO();
    close(); app.render();
    toast('처음 상태로 되돌렸습니다');
  };

  /* ═══ v1.5 ② 평가 단계 편집 (3단계/4단계 · 기호 · 문구) ═══ */
  const lvSeg = el.querySelector('#lvCountSeg');
  const lvDefs = el.querySelector('#lvDefs');
  const lvCountNow = () => {
    const on = el.querySelector('#lvCountSeg [data-lvcount].on');
    return on && on.dataset.lvcount === '3' ? 3 : 4;
  };
  const paintLvPreview = () => {
    el.querySelectorAll('[data-lvrow]').forEach(r => {
      const i = Number(r.dataset.lvrow);
      const mark = (r.querySelector('[data-lvmark]') || {}).value || '';
      const ko = (r.querySelector('[data-lvko]') || {}).value || '';
      const pv = r.querySelector('[data-lvprev]');
      if (pv) pv.innerHTML = `<i>${esc(mark)}</i>${esc(ko)}`;
    });
  };
  if (lvSeg) {
    lvSeg.querySelectorAll('[data-lvcount]').forEach(b => b.onclick = () => {
      lvSeg.querySelectorAll('[data-lvcount]').forEach(x => x.classList.toggle('on', x === b));
      const n = Number(b.dataset.lvcount);
      el.querySelectorAll('[data-lvrow]').forEach(r => { r.hidden = Number(r.dataset.lvrow) >= n; });
      const hint = el.querySelector('#sec-eval .evalset .themehint') || el.querySelector('.evalset .themehint');
      if (hint) hint.textContent = `${S.year}학년도 · ${n}단계`;
    });
    el.querySelectorAll('[data-lvmark],[data-lvko]').forEach(inp => inp.addEventListener('input', paintLvPreview));
    const lvSaveBtn = el.querySelector('#lvSave');
    if (lvSaveBtn) lvSaveBtn.onclick = () => {
      const n = lvCountNow();
      const levels = [];
      for (let i = 0; i < n; i++) {
        const mark = (el.querySelector(`[data-lvmark="${i}"]`) || {}).value || '';
        const ko = (el.querySelector(`[data-lvko="${i}"]`) || {}).value || '';
        if (!mark.trim() || !ko.trim()) { toast(`${i + 1}단계 기호와 문구를 모두 적어 주세요`, 'err'); return; }
        levels.push({ mark: mark.trim(), ko: ko.trim() });
      }
      setEvalLevelDefs(S.year, levels);
      const hidden = n < 4 ? hiddenEvalRecordCount(S.year) : 0;   // 4→3단계 — 지우지 않고 보관한 기록 수
      touch();
      app.render();
      close();
      openSettings('eval');
      toast(`${S.year}학년도 평가를 ${n}단계(${levels.map(l => l.mark).join(' ')} ${levels.map(l => l.ko).join(' · ')})로 저장했습니다${hidden ? ` — 보관한 ‘노력요함’ 기록 ${hidden}건은 다시 4단계로 돌리면 살아납니다` : ''}`, 'ok');
    };
    const lvResetBtn = el.querySelector('#lvReset');
    if (lvResetBtn) lvResetBtn.onclick = () => {
      setEvalLevelDefs(S.year, EVAL_LEVELS.map(l => ({ mark: l.mark, ko: l.ko })));
      touch();
      app.render();
      close();
      openSettings('eval');
      toast('평가 단계를 기본값(◎ ○ △ ×)으로 되돌렸습니다', 'ok');
    };
  }

  /* ═══ v1.5 ③ 공휴일·방학 파일 불러오기 ═══ */
  const holBtn = el.querySelector('#holImport');
  const holFile = el.querySelector('#holFile');
  if (holBtn && holFile) {
    let parsed = null;
    holBtn.onclick = () => holFile.click();
    holFile.onchange = async () => {
      const f = holFile.files && holFile.files[0];
      if (!f) return;
      const msg = el.querySelector('#holImportMsg');
      const box = el.querySelector('#holImportPrev');
      const modeSel = el.querySelector('#holImportMode');
      try {
        /* v1.8.2 — .csv/.txt/.json 뿐 아니라 .hwpx·.xlsx·.xls 표도 기기 안에서 읽어 공휴일·방학을 한꺼번에 */
        const ext = (String(f.name || '').match(/\.([^.]+)$/) || ['', ''])[1].toLowerCase();
        let text = '';
        if (ext === 'hwpx' || ext === 'xlsx' || ext === 'xls') {
          if (ext === 'hwpx') {
            const res = await readHwpx(await f.arrayBuffer());
            const tables = res.tables || [];
            const lines = [];
            tables.forEach(tb => (tb || []).forEach(r => { const cells = (r || []).map(x => String(x == null ? '' : x).replace(/\s+/g, ' ').trim()); if (cells.some(Boolean)) lines.push(cells.filter((c, i, a) => c || (i > 0 && i < a.length - 1)).join(',')); }));
            text = lines.length ? lines.join('\n') : (res.paragraphs || []).join('\n');
          } else {
            const res = ext === 'xls' ? await readXls(await f.arrayBuffer()) : await readXlsx(await f.arrayBuffer());
            const lines = [];
            (res.sheets || []).forEach(sh => (sh.rows || []).forEach(r => {
              const cells = (r || []).map(x => String(x == null ? '' : x).replace(/\s+/g, ' ').trim());
              if (cells.some(Boolean)) lines.push(cells.join(','));
            }));
            text = lines.join('\n');
          }
          if (!String(text || '').trim()) { msg.textContent = `${f.name} — 표에서 날짜·이름 칸을 찾지 못했습니다`; box.innerHTML = ''; return; }
        } else {
          text = await f.text();
        }
        parsed = parseHolidayFile(text, ext === 'hwpx' || ext === 'xlsx' || ext === 'xls' ? '표.txt' : f.name, modeSel.value === 'replace' ? 'auto' : modeSel.value);
        msg.textContent = `${f.name} — 공휴일 ${parsed.holidays.length} · 방학 ${parsed.vacations.length}${parsed.bad.length ? ` · 못 읽은 줄 ${parsed.bad.length}` : ''}`;
        box.innerHTML = `<div class="holimp-prev">
          <div class="hi-hd"><b>읽은 내용</b><span class="small">${esc(f.name)}</span></div>
          <div class="hi-body">
            ${parsed.holidays.length ? `<div class="hi-row"><span class="hi-tag amber">공휴일</span><span>${parsed.holidays.slice(0, 40).map(h => `${esc(h.date)}${h.name ? ' ' + esc(h.name) : ''}`).join(' · ')}</span></div>` : ''}
            ${parsed.vacations.length ? `<div class="hi-row"><span class="hi-tag blue">방학</span><span>${parsed.vacations.map(v => `${esc(v.from)}~${esc(v.to)} ${esc(v.label)}`).join(' · ')}</span></div>` : ''}
            ${parsed.bad.length ? `<div class="hi-row"><span class="hi-tag coral">못 읽음</span><span>${parsed.bad.slice(0, 8).map(esc).join(' / ')}</span></div>` : ''}
          </div>
          <div class="hi-foot"><button class="btn primary sm" id="holApply">＋ ${S.year}학년도에 넣기</button>
            <span class="small">이미 있는 날짜는 두 번 들어가지 않습니다</span></div>
        </div>`;
        const ap = box.querySelector('#holApply');
        if (ap) ap.onclick = () => {
          const clear = modeSel.value === 'replace';
          const hol = clear ? [] : (S.settings.holidays[S.year] || []).slice();
          const vac = clear ? [] : (S.settings.vacations[S.year] || []).slice();
          let n = 0;
          parsed.holidays.forEach(h => { if (!hol.some(x => x.date === h.date)) { hol.push(h); n++; } });
          parsed.vacations.forEach(v => { if (!vac.some(x => x.from === v.from && x.to === v.to)) { vac.push(v); n++; } });
          hol.sort((a, b) => String(a.date).localeCompare(String(b.date)));
          vac.sort((a, b) => String(a.from).localeCompare(String(b.from)));
          S.settings.holidays[S.year] = hol;
          S.settings.vacations[S.year] = vac;
          touch({ silent: true });
          app.render();
          close();
          openSettings('calendar');
          toast(`${n}개를 넣었습니다 — 공휴일 ${hol.length} · 방학 ${vac.length}`, 'ok');
        };
      } catch (e) {
        msg.textContent = '파일을 읽지 못했습니다 — ' + e.message;
      }
    };
  }

  /* ═══ v1.5 ⑥ 학년도 마감 — 영구 보존 HTML ═══ */
  const yb = el.querySelector('#doYearbook');
  if (yb) yb.onclick = async () => {
    const msg = el.querySelector('#yearbookMsg');
    try {
      msg.textContent = '만드는 중…';
      await flushNow();
      const html = buildYearbookHTML();
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = yearbookFileName();
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
      const mb = (new Blob([html]).size / 1024 / 1024).toFixed(2);
      msg.textContent = `${a.download} · ${mb}MB`;
      toast('학년도 영구 보존 파일을 내려받았습니다 — 인터넷 없이 열립니다', 'ok');
    } catch (e) {
      msg.textContent = '만들지 못했습니다 — ' + e.message;
      toast('보존 파일을 만들지 못했습니다', 'err');
    }
  };
  const ybj = el.querySelector('#doYearbookJson');
  if (ybj) ybj.onclick = async () => {
    const obj = await exportObject();
    const only = { app: obj.app, version: obj.version, exportedAt: obj.exportedAt, settings: obj.settings, years: { [S.year]: obj.years[S.year] } };
    const blob = new Blob([JSON.stringify(only, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `학급일지-${S.year}-보존-${todayISO()}.json`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
    toast(`${S.year}학년도 기록 원본(JSON)을 내려받았습니다`, 'ok');
  };

  db.usage().then(u => {
    const info = el.querySelector('#storageInfo');
    if (info && u) info.textContent = `이 기기 저장 공간 사용: ${bytesLabel(u.usage)} / 여유 ${bytesLabel(u.quota)}`;
  });
}
