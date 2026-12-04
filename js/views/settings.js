/* ══════════════════════════════════════════════════════════════
   views/settings.js — 설정 (위쪽 탭 형식)
   · 길게 스크롤하지 않고 탭을 눌러 이동
   · 제목 '설정' 옆에 예시 모드일 때 [내 반 시작하기] [샘플 지우기]
   ══════════════════════════════════════════════════════════════ */
import {
  S, Y, students, touch, createYear, deleteYear, switchYear, yearTimetable,
  exportObject, importObject, wipeAll, flushNow, ensureSettingsSchema,
  playgroundBase, setPlaygroundBase, upcomingClassDay,
} from '../store.js';
import { app, APP_VERSION } from '../runtime.js';
import { esc, WEEKDAYS, korDate, todayISO, bytesLabel } from '../util.js';
import { openModal, toast, confirmDlg, promptDlg } from '../ui.js';
import * as db from '../db.js';
import * as backup from '../backup.js';
import { isConfigured as calConfigured, listDay } from '../gcal.js';
import { clearSample, isSampleMode, seedSample } from '../seed.js';
import { searchSchool, loadMonth, schoolConfigured } from '../meal.js';
import { loadAir, DEFAULT_AIR_PROXY } from '../air.js';
import { THEMES, themeId, applyTheme } from '../theme.js';
import { LAYOUTS, layoutMode, resolvedLayout, layoutName, applyLayout } from '../layout.js';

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
  { id: 'features', label: '화면·기능' },
  { id: 'year', label: '학년도' },
  { id: 'timetable', label: '시간표' },
  { id: 'calendar', label: '공휴일·방학' },
  { id: 'school', label: '학교·급식' },
  { id: 'air', label: '미세먼지' },
  { id: 'gcal', label: '구글 캘린더' },
  { id: 'backup', label: '클라우드 백업' },
  { id: 'data', label: '데이터' },
];

export function openSettings(startSection) {
  ensureSettingsSchema();            // v1.4.2 — 옛 설정에 school·meal·air 가 없어도 화면이 깨지지 않게
  const start = SECTIONS.some(s => s.id === startSection) ? startSection : 'class';
  const sample = isSampleMode();
  const body = `
    <div class="settabs" role="tablist">
      ${SECTIONS.map(s => `<button data-sec="${s.id}" class="${s.id === start ? 'on' : ''}" role="tab">${s.label}</button>`).join('')}
    </div>
    <div class="setbody" id="setBody">
      ${classSection()}
      ${featuresSection()}
      ${yearSection()}
      ${timetableSection()}
      ${calendarSettingsSection()}
      ${schoolSection()}
      ${airSection()}
      ${gcalSection()}
      ${backupSection()}
      ${dataSection()}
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
        touch();                            // 클라우드 백업이 켜져 있으면 자동 백업 예약/갱신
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

/* ───────── 화면·기능 (v1.4.2) ───────── */
function featuresSection() {
  const on = S.settings.leaveEnabled !== false;
  const cur = THEMES.find(t => t.id === themeId()) || THEMES[0];
  const lay = layoutMode();
  const layNow = resolvedLayout(lay);
  return `<div class="section" id="sec-features">
    <h4>🧩 화면·기능 <span class="sub">필요한 것만 켜 두세요</span></h4>
    <div class="laysec">
      <div class="themehd">
        <b>🖥 화면 배치 <span class="tsub">기기를 돌리지 않아도 배치를 바꿔 볼 수 있습니다</span></b>
        <span class="themehint" id="layoutHint">지금 · ${layNow === 'portrait' ? '세로' : '가로'}</span>
      </div>
      <div class="layseg">
        ${LAYOUTS.map(l => `
          <button type="button" class="${l.id === lay ? 'on' : ''}" data-layout-pick="${l.id}"
                  aria-pressed="${l.id === lay ? 'true' : 'false'}">
            <span class="lic">${l.ic}</span><span>${l.name}</span>
          </button>`).join('')}
      </div>
      <div class="laynow" id="layoutNow">${layoutName(lay, layNow)}${lay === 'auto' ? '' : ' · 기기 방향과 관계없이 이 배치로 고정'}</div>
    </div>
    <div class="themesec">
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
    <div class="hint" style="margin-top:7px">하교 배정은 학기마다(분기 1~4) 학생정보·하교 페이지에서 바꿉니다.</div>

    <div class="setlinks">
      <button data-goto="students">📋 학생 모아보기 <span>학생정보 탭 · 1명 1장</span></button>
      <button data-goto="attendance">📄 서류 미제출자 <span>출결 탭 · 모아보기</span></button>
      <button data-goto="info">🪑 자리배치도 <span>정보 탭 · 3월~2월</span></button>
    </div>
  </div>`;
}

/* ───────── 학급 정보 ───────── */
function classSection() {
  const s = S.settings;
  const sc = s.school || {};
  return `<div class="section" id="sec-class">
    <h4>🏫 학급 정보</h4>
    <div class="frow">
      <div class="field"><label>학교 이름</label><input type="text" data-set="schoolName" value="${esc(s.schoolName || sc.schoolName || '')}" placeholder="예: 답십리초등학교"></div>
      <div class="field"><label>학급 이름</label><input type="text" data-set="className" value="${esc(s.className || '')}" placeholder="예: 3학년 2반"></div>
    </div>
    <div class="frow">
      <div class="field"><label>담임 (동그라미 글자)</label><input type="text" data-set="teacherName" maxlength="2" value="${esc(s.teacherName || '')}" placeholder="김"></div>
      <div class="field"><label>기준 정상근무일 (월)</label><input type="number" data-set="baseWorkdays" min="1" max="31" value="${Number(s.baseWorkdays) || 15}">
        <div class="hint">월간 ‘이번 달 한눈에’의 기준 일수입니다.</div></div>
    </div>
    <div class="hint">급식·학교 검색은 <b>학교·급식</b> 탭에서 등록합니다.</div>
  </div>`;
}

/* ───────── 학년도 ───────── */
function yearSection() {
  return `<div class="section" id="sec-year">
    <h4>📆 학년도 <span class="sub">학년도마다 명단·일지·상담을 따로 보관합니다</span></h4>
    <div class="row" style="gap:8px;flex-wrap:wrap">
      ${S.settings.years.map(y => `<button class="btn ${y === S.year ? 'dark' : 'soft'} sm" data-year="${y}">${y}학년도${y === S.year ? ' · 사용 중' : ''}</button>`).join('')}
      <button class="btn sm soft" data-newyear="1">＋ 새 학년도</button>
    </div>
    <div class="hint" style="margin-top:8px">새 학년도를 만들면 기본 시간표·학급 설정은 그대로 이어지고, 명단·일지·일정은 새로 시작합니다.</div>
    ${S.settings.years.length > 1 ? `<button class="btn sm danger" style="margin-top:8px" data-delyear="1">지금 학년도(${S.year}) 기록 지우기</button>` : ''}
  </div>`;
}

/* ───────── 요일별 시간표 ───────── */
function timetableSection() {
  const tt = yearTimetable(S.year);
  const maxP = Math.max(6, ...WEEKDAYS.map(w => (tt[w.key] || []).length));
  const pg = playgroundBase(S.year);
  return `<div class="section" id="sec-timetable">
    <h4>🕘 요일별 기본 시간표 <span class="sub">${S.year}학년도 · 요일마다 교시·시간·과목을 다르게</span></h4>
    <div class="tablewrap">
      <table class="t">
        <thead><tr><th>요일</th><th>교시 · 시간 · 과목</th><th style="width:64px"></th></tr></thead>
        <tbody>
          ${WEEKDAYS.map(w => {
    const arr = tt[w.key] || [];
    return `<tr>
              <td class="nm">${w.ko}요일</td>
              <td>${arr.length ? arr.map(p => `<span class="tag" style="margin:1px 2px">${p.no}. ${esc(p.subject || '—')} <span style="color:var(--t-tx5)">${esc(p.start || '')}~${esc(p.end || '')}</span></span>`).join('') : '<span class="mut">비어 있음</span>'}</td>
              <td><button class="btn sm soft" data-tt="${w.key}">편집</button></td>
            </tr>`;
  }).join('')}
        </tbody>
      </table>
    </div>
    <div class="hint" style="margin-top:6px">여기서 만든 시간표가 매일 ‘오늘 일지’에 자동으로 불러와집니다. <b>그 날 하루만</b> 바꾸려면 오늘 일지의 <b>✏️ 시간표 수정</b>을 쓰세요.</div>

    <div class="pgbox">
      <div class="pgbox-hd">
        <b>🏃 운동장 사용 스케줄</b>
        <span class="sub">운동장을 쓰는 교시를 체크해 두면, 미세먼지·초미세먼지가 ‘나쁨’ 이상인 날 경고가 뜹니다.</span>
      </div>
      <div class="pggrid">
        <div class="pgrow pgh" style="grid-template-columns:22px repeat(${maxP},minmax(0,1fr))"><span class="pgwd"></span>${Array.from({ length: maxP }, (_, i) => `<span class="pgnum">${i + 1}교시</span>`).join('')}</div>
        ${WEEKDAYS.map(w => {
    const arr = tt[w.key] || [];
    const on = pg[w.key] || [];
    return `<div class="pgrow" style="grid-template-columns:22px repeat(${maxP},minmax(0,1fr))">
            <span class="pgwd">${w.ko}</span>
            ${Array.from({ length: maxP }, (_, i) => {
      const no = i + 1;
      const p = arr[i];
      const isOn = on.includes(no);
      return `<button class="pgcell ${isOn ? 'on' : ''} ${p ? '' : 'void'}" data-pg="${w.key}" data-no="${no}" title="${w.ko}요일 ${no}교시 ${p ? esc(p.subject || '과목 없음') : '(교시 없음)'}">${p ? esc(p.subject || '—') : '·'}</button>`;
    }).join('')}
          </div>`;
  }).join('')}
      </div>
      <div class="pgnote">누른 칸이 운동장 사용 교시입니다 — 오늘 일지에서는 발바닥(🏃) 표시가 뜨고, 그 날만 바꾸려면 <b>✏️ 시간표 수정</b>에서 🏃를 누르세요.</div>
    </div>
  </div>`;
}

function openTimetableEditor(key) {
  const tt = yearTimetable(S.year);
  const w = WEEKDAYS.find(x => x.key === key);
  const list = JSON.parse(JSON.stringify(tt[key] || []));
  openModal({
    key: 'ttEditor', title: `${w.ko}요일 기본 시간표`, sub: `${S.year}학년도`, size: 'wide',
    body: `<div id="ttRows"></div>
      <button class="addline" id="ttAdd">+ 교시 추가</button>
      <div class="hint" style="margin-top:8px">여기서 고친 내용은 앞으로의 ${w.ko}요일에 적용됩니다. 이미 적어 둔 날짜의 기록은 바뀌지 않습니다.</div>`,
    footer: `<button class="btn soft" data-a="copy">다른 요일에서 가져오기</button><div class="push">
      <button class="btn soft" data-a="cancel">취소</button><button class="btn primary" data-a="save">저장</button></div>`,
    onMount: ({ el, close }) => {
      const rows = el.querySelector('#ttRows');
      const draw = () => {
        rows.innerHTML = list.map((p, i) => `<div class="dttrow">
          <input type="number" value="${p.no}" data-i="${i}" data-f="no" class="ttin" style="width:52px">
          <input type="time" value="${esc(p.start || '')}" data-i="${i}" data-f="start" class="ttin" style="width:108px">
          <input type="time" value="${esc(p.end || '')}" data-i="${i}" data-f="end" class="ttin" style="width:108px">
          <input type="text" value="${esc(p.subject || '')}" data-i="${i}" data-f="subject" class="ttin" placeholder="과목" style="flex:1;min-width:0">
          <button class="btn sm danger" data-del="${i}">✕</button>
        </div>`).join('') || '<div class="small">교시가 없습니다 · [+ 교시 추가]</div>';
        rows.querySelectorAll('.ttin').forEach(inp => {
          inp.oninput = () => {
            const i = Number(inp.dataset.i), f = inp.dataset.f;
            list[i][f] = f === 'no' ? Number(inp.value) : inp.value;
          };
        });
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
        yearTimetable(S.year)[key] = list.map((p, i) => ({ no: i + 1, start: p.start, end: p.end, subject: p.subject }));
        touch(); close();
        app.render();
        toast(`${w.ko}요일 시간표를 저장했습니다`, 'ok');
      };
    }
  });
}
function addMin(hhmm, n) {
  const [h, m] = String(hhmm || '09:00').split(':').map(Number);
  const t = h * 60 + m + n;
  return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
}

/* ───────── 공휴일 · 방학 ───────── */
function calendarSettingsSection() {
  const hol = (S.settings.holidays[S.year] || []);
  const vac = (S.settings.vacations[S.year] || []);
  return `<div class="section" id="sec-calendar">
    <h4>🎌 공휴일 · 방학 <span class="sub">월간 수업일수 계산에 반영됩니다</span></h4>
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
  </div>`;
}

/* ───────── 학교 · 급식 (NEIS) ───────── */
function schoolSection() {
  const sc = S.settings.school || {};
  const meal = S.settings.meal || {};
  return `<div class="section" id="sec-school">
    <h4>🍚 학교 정보 · 급식 <span class="sub">NEIS 교육정보 개방 포털</span></h4>
    <div class="frow">
      <div class="field"><label>교육청</label>
        <select data-school="officeCode">
          <option value="">교육청 선택</option>
          ${OFFICES.map(([c, n]) => `<option value="${c}" ${sc.officeCode === c ? 'selected' : ''}>${n}</option>`).join('')}
        </select>
      </div>
      <div class="field"><label>학교 이름</label><input type="text" id="schoolQ" value="${esc(sc.schoolName || '')}" placeholder="예: 답십리초등학교"></div>
    </div>
    <div class="row" style="gap:8px">
      <button class="btn sm soft" id="schoolSearch">🔍 학교 찾기</button>
      <span class="small" id="schoolMsg">${sc.schoolCode ? `등록됨 · ${esc(sc.schoolName || '')} (${esc(sc.schoolCode)})` : '학교를 찾아 등록하면 급식 탭에 식단이 들어옵니다'}</span>
    </div>
    <div id="schoolResults" style="margin-top:8px"></div>
    <div class="frow" style="margin-top:10px">
      <div class="field"><label>NEIS 인증키</label><input type="text" data-meal="key" value="${esc(meal.key || '')}" placeholder="open.neis.go.kr 에서 발급" autocomplete="off">
        <div class="hint">키가 없으면 <b>예시 식단</b>으로 채웁니다.</div></div>
      <div class="field"><label>급식 데이터</label>
        <label class="checkline" style="margin-top:6px"><input type="checkbox" data-meal="useExample" ${meal.useExample ? 'checked' : ''}> 예시 식단 보기 (키 없이)</label>
        <button class="btn sm soft" id="mealTest" style="margin-top:6px">이번 달 급식 불러오기</button>
      </div>
    </div>
    <div class="helptext">NEIS 구조: <code>mealServiceDietInfo</code> 에 <code>ATPT_OFCDC_SC_CODE</code>(교육청) · <code>SD_SCHUL_CODE</code>(표준학교코드) · <code>MLSV_FROM_YMD</code>~<code>MLSV_TO_YMD</code>(기간) 를 보내면 날짜별 <code>DDISH_NM</code>(식단) · <code>CAL_INFO</code>(칼로리) · <code>NTR_INFO</code>(영양) 를 줍니다. 알레르기 번호(예: 땅콩 4, 우유 2)는 식단 이름 뒤 괄호에 옵니다. 호출은 설정한 날씨 Worker 의 <code>/neis</code> 를 거치고, 중계가 없으면 나이스로 직접 부릅니다.</div>
  </div>`;
}

/* ───────── 미세먼지 ───────── */
function airSection() {
  const a = S.settings.air || {};
  return `<div class="section" id="sec-air">
    <h4>🌫 미세먼지 <span class="sub">오늘 일지 위쪽 오른쪽에 표시</span></h4>
    <div class="frow">
      <div class="field"><label>학교 동네 (측정소 기준)</label><input type="text" data-air="region" value="${esc(a.region || '')}" placeholder="예: 답십리1동"></div>
      <div class="field"><label>동네 코드 (네이버 날씨)</label><input type="text" data-air="code" value="${esc(a.code || '')}" placeholder="09230105" inputmode="numeric" autocomplete="off">
        <div class="hint">네이버 날씨(weather.naver.com)에서 학교 동네를 검색한 뒤 주소창 맨 끝 숫자 8자리를 적어요. 예: 답십리1동 → weather.naver.com/today/09230105 → 09230105</div></div>
    </div>
    <div class="field"><label>중계 주소 (선택)</label><input type="url" data-air="url" value="${esc(a.url || '')}" placeholder="${DEFAULT_AIR_PROXY}"><div class="hint">비우면 등원 대시보드와 같은 날씨 중계(네이버 날씨 · 미세먼지)를 그대로 씁니다. 이 Worker 의 <code>/neis</code> 로 나이스 급식도 부릅니다. 중계가 응답하지 않으면 마지막 값을 보여 줍니다.</div></div>
    <div class="row" style="gap:8px">
      <button class="btn sm soft" id="airReload">지금 새로 고침</button>
      <span class="small">일지를 켤 때 1회 · 매시 정각마다 자동 갱신</span>
    </div>
  </div>`;
}

/* ───────── 구글 캘린더 ───────── */
function gcalSection() {
  return `<div class="section" id="sec-gcal">
    <h4>📅 구글 캘린더 연결 <span class="sub">업무 · 학사일정 두 캘린더만</span></h4>
    <div class="field"><label>Apps Script 웹앱 주소</label>
      <input type="url" data-set="calendarUrl" value="${esc(S.settings.calendarUrl || '')}" placeholder="https://script.google.com/macros/s/…/exec">
      <div class="hint">내 구글 캘린더의 <b>업무</b>·<b>학사일정</b> 두 캘린더만 읽어와 일정에 캘린더 이름을 붙이고, 학급일지에서 추가한 일정은 <b>업무</b> 캘린더에 넣습니다.</div>
    </div>
    <button class="btn sm soft" id="calTest">연결 확인</button>
    <span class="small" id="calTestMsg" style="margin-left:8px"></span>
  </div>`;
}

/* ───────── 백업 ───────── */
function backupSection() {
  const b = S.settings.backup || {};
  return `<div class="section" id="sec-backup">
    <h4>☁️ 클라우드 백업 · 실시간 동기화</h4>
    <div class="frow">
      <div class="field"><label>백업 서버 주소</label><input type="url" data-backup="url" value="${esc(b.url || '')}" placeholder="https://cloud-backup.psy6742.workers.dev">
        <div class="hint">Worker 주소만 넣으세요 (끝의 <code>/backup</code> 은 빼도 됩니다).</div></div>
      <div class="field"><label>백업 코드</label><input type="text" data-backup="code" value="${esc(b.code || '')}" placeholder="다른 앱과 같은 코드" autocomplete="off"></div>
    </div>
    <label class="checkline"><input type="checkbox" data-backup="auto" ${b.auto ? 'checked' : ''}> 고친 내용을 2초 뒤 클라우드에 자동 저장</label>
    <label class="checkline"><input type="checkbox" data-backup="sync" ${b.sync ? 'checked' : ''}> 아이패드 ↔ 데스크탑 실시간 동기화 (5초마다 확인)</label>
    <div class="row" style="gap:8px;margin-top:8px">
      <button class="btn sm primary" id="doBackup">지금 백업</button>
      <button class="btn sm soft" id="doRestore">클라우드에서 불러오기</button>
      <span class="small" id="backupMsg">${esc(backup.statusText())}</span>
    </div>
    <div class="hint" style="margin-top:8px">같은 백업 코드를 쓰는 기기끼리 같은 기록을 봅니다. 두 기기에서 동시에 고치면 나중에 저장한 쪽이 남습니다.</div>
  </div>`;
}

/* ───────── 데이터 ───────── */
function dataSection() {
  return `<div class="section" id="sec-data">
    <h4>💾 데이터</h4>
    <div class="row" style="gap:8px;flex-wrap:wrap">
      <button class="btn sm soft" id="doExport">JSON 내보내기</button>
      <button class="btn sm soft" id="doImport">JSON 가져오기</button>
      <button class="btn sm soft" id="doSeedSample">✨ 예시 20명 불러오기</button>
      <button class="btn sm danger" id="doWipe">전부 지우고 새로 시작</button>
    </div>
    <div class="hint" style="margin-top:6px">예시 20명을 불러오면 지금 이 기기의 학급 기록(명단·출결·평가·하교)이 예시 데이터로 바뀝니다. 남겨 둘 기록은 먼저 JSON 내보내기를 해 주세요.</div>
    <input type="file" id="importFile" accept=".json,.txt,application/json,text/plain" class="hidden">
    <div class="small" id="storageInfo" style="margin-top:8px">저장 공간 확인 중…</div>
    <div class="hint" style="margin-top:6px">기록은 이 기기(브라우저) 안에 저장됩니다. 기기를 바꾸거나 사파리 기록을 지우기 전에 JSON 내보내기나 클라우드 백업을 해 두세요.</div>
  </div>`;
}

function aboutSection() {
  return `<div class="section" id="sec-about">
    <h4>📓 우리 반 학급일지 v${APP_VERSION}</h4>
    <div class="small" style="line-height:1.7">
      출결 · 시간표·진도 · 교시별 손글씨 · 생활 메모 · 학생정보 · 상담기록 · 체크리스트 · 평가 · 하교 · 정보 · 급식을 한 화면에.<br>
      기록은 기기 안(IndexedDB)에 남고, 설정한 백업 서버에만 복사됩니다.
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
  /* v1.4.4 — 화면 배치 (자동 / 가로 / 세로)
     기기를 돌리지 않아도 html[data-layout] 을 바꿔 그 배치를 바로 볼 수 있다 */
  el.querySelectorAll('[data-layout-pick]').forEach(b => b.onclick = () => {
    const r = applyLayout(b.dataset.layoutPick, { save: true });
    el.querySelectorAll('[data-layout-pick]').forEach(x => {
      const on = x.dataset.layoutPick === r.mode;
      x.classList.toggle('on', on);
      x.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    const h = el.querySelector('#layoutHint');
    if (h) h.textContent = `지금 · ${r.now === 'portrait' ? '세로' : '가로'}`;
    const nw = el.querySelector('#layoutNow');
    if (nw) nw.textContent = layoutName(r.mode, r.now) + (r.mode === 'auto' ? '' : ' · 기기 방향과 관계없이 이 배치로 고정');
    toast(`${LAYOUTS.find(l => l.id === r.mode).name}(으)로 바꿨습니다`, 'ok');
  });
  const refresh = () => app.render();
  ensureSettingsSchema();            // v1.4.2 — 빈 설정 객체를 기본값으로 채워 두고 시작
  const sc = () => (S.settings.school = S.settings.school || {});
  const ml = () => (S.settings.meal = S.settings.meal || {});
  const ai = () => (S.settings.air = S.settings.air || {});
  const bk = () => (S.settings.backup = S.settings.backup || {});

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
  el.querySelectorAll('[data-backup]').forEach(inp => {
    const k = inp.dataset.backup;
    const commit = (restart) => {
      bk()[k] = inp.type === 'checkbox' ? inp.checked : inp.value.trim();
      touch({ silent: true });
      if (restart) backup.startSync();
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

  el.querySelector('#doBackup').onclick = async () => {
    const msg = el.querySelector('#backupMsg');
    msg.textContent = '올리는 중…';
    try {
      const r = await backup.pushNow(true);
      msg.textContent = r ? '백업 완료 · ' + backup.statusText() : '백업하지 못했습니다';
      toast('클라우드에 백업했습니다', 'ok');
    } catch (e) { msg.textContent = e.message; toast(e.message, 'err'); }
  };
  el.querySelector('#doRestore').onclick = async () => {
    if (!(await confirmDlg('클라우드에 저장된 기록으로 이 기기를 바꿀까요?<br><span class="small">이 기기의 지금 기록은 덮어써집니다.</span>', { ok: '불러오기' }))) return;
    const msg = el.querySelector('#backupMsg');
    msg.textContent = '받는 중…';
    try {
      const r = await backup.pullNow(true);
      if (!r) { msg.textContent = '저장된 백업이 없습니다'; return; }
      close(); app.render();
      toast('클라우드에서 불러왔습니다', 'ok');
    } catch (e) { msg.textContent = e.message; toast(e.message, 'err'); }
  };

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

  db.usage().then(u => {
    const info = el.querySelector('#storageInfo');
    if (info && u) info.textContent = `이 기기 저장 공간 사용: ${bytesLabel(u.usage)} / 여유 ${bytesLabel(u.quota)}`;
  });
}
