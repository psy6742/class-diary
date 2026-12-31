/* ══════════════════════════════════════════════════════════════
   app.js — 시작 · 머리말 · 탭 이동 (v1.4)
   · renderBody()는 매번 새 루트 노드를 만들어 넣는다 →
     화면을 다시 그려도 예전 클릭 리스너가 쌓이지 않는다.
   ══════════════════════════════════════════════════════════════ */
import * as store from './store.js';
import { S, students, studentById, prevClassDay, nextClassDay, upcomingClassDay, evalAlertsOn, vacBadgeInfo } from './store.js';
import { app, TABS, SUBPAGES } from './runtime.js';
import { esc, korDate, todayISO } from './util.js';
import { openModal, toast, confirmDlg, onClick } from './ui.js';
import { renderToday, periodStatus } from './views/today.js';
import { renderWeekMonth } from './views/weekmonth.js';
import { renderAttendance } from './views/attendance.js';
import { renderStudents } from './views/students.js';
import { renderCounsel } from './views/counsel.js';
import { renderWork } from './views/work.js';
import { renderMemo } from './views/memo.js';
import { renderChecklist } from './views/checklist.js';
import { renderInfo } from './views/info.js';
import { renderMeal } from './views/meal.js';
import { renderLeave } from './views/leave.js';
import { renderEvaluation } from './views/evaluation.js';
import { openSettings } from './views/settings.js';
import * as gdrive from './gdrive.js';
import { seedSample, upgradeSampleIfNeeded } from './seed.js';
import { startAirClock } from './air.js';
import { applySavedTheme } from './theme.js';
import { applySavedLayout, watchLayout, applyRotation, rotationDeg } from './layout.js';
import { isPhone, initPhone, renderPhone, applyPhoneMode } from './phone.js';

const RENDERERS = {
  today: renderToday,
  weekmonth: renderWeekMonth,
  attendance: renderAttendance,
  checklist: renderChecklist,
  evaluation: renderEvaluation,
  students: renderStudents,
  counsel: renderCounsel,
  work: renderWork,
  memo: renderMemo,
  info: renderInfo,
  leave: renderLeave,
  meal: renderMeal,
};

const $ = id => document.getElementById(id);

/* ───────── v1.4.2 — 불러온 기록 틀 맞추기 ─────────
   파일(JSON) 불러오기와 구글 드라이브 복원은 모두 importObject() 를 거친다.
   · 옛 백업에 school·meal·air 가 없으면 설정 화면·학교 찾기가 TypeError 로 멈춘다 → ensureSettingsSchema()
   · 옛 6·8명 예시가 들어 있으면 20명으로 갈아 주고, 그 기록을 드라이브 백업에도 올린다(v1.6.3) */
async function afterImportFixup() {
  store.ensureSettingsSchema();
  applySavedTheme();                 // v1.4.4 — 백업에 실린 화면 테마·배치도 같이 맞춘다
  applySavedLayout();
  let upgraded = false;
  try {
    upgraded = await upgradeSampleIfNeeded();
  } catch (e) { console.warn('예시 학급 갱신 실패', e); }
  if (upgraded) gdrive.markDirty();          // 20명으로 갈아 준 기록을 드라이브 백업에도
  return upgraded;
}

/* ───────── 시작 ───────── */
boot();

async function boot() {
  store.setAfterImport(afterImportFixup);
  try {
    await store.bootStore();
  } catch (e) {
    document.getElementById('bootSplash').innerHTML = `<div class="boot-inner"><div class="boot-tile">⚠️</div><div>기록 저장소를 열지 못했습니다<br><span class="small">${esc(e.message)}</span></div></div>`;
    return;
  }

  if (S.firstRun) {
    try { await seedSample(); } catch (e) { console.warn('샘플 생성 실패', e); }
  } else {
    // 예시 학급이 옛 6·8명으로 저장된 기기 → 20명(1~20번)으로 한 번 갈아 준다 (v1.4.1)
    try {
      if (await upgradeSampleIfNeeded()) toast('예시 학급을 학생 20명(1~20번)으로 다시 채웠습니다', 'ok');
    } catch (e) { console.warn('예시 학급 갱신 실패', e); }
  }

  applySavedTheme();                 // v1.4.4 — 저장된 화면 테마
  applySavedLayout();                // v1.4.4 — 저장된 화면 배치(자동·가로·세로)
  watchLayout();                     // 자동 모드에서 기기를 돌리면 따라간다

  app.date = upcomingClassDay(todayISO());   // v1.4-2 — 수업 없는 날이면 가장 가까운 수업일부터
  app.attDate = todayISO();
  app.attYM = todayISO().slice(0, 7);
  app.wmDate = todayISO();
  app.tab = (S.settings.view && S.settings.view.tab) || 'today';
  if (!RENDERERS[app.tab]) app.tab = 'today';

  app.render = () => { if (isPhone()) renderPhone(); else renderShell(); };
  app.go = (tab, opts = {}) => {
    if (isPhone()) return;                       // v1.7.0 — 폰 컴팩트 모드에서는 아래 6탭으로만 움직인다
    if (!RENDERERS[tab]) return;
    app.tab = tab;
    /* v1.7.4 — 수업 탭 점심 칸에서 들어오면 그 날의 달·날짜를 그대로 연다 (기본은 이번 달부터) */
    if (tab === 'meal' && !opts.mealYM) app.mealYM = todayISO().slice(0, 7);
    if (opts.mealYM) app.mealYM = opts.mealYM;
    if (opts.mealSel !== undefined) app.mealSel = opts.mealSel;
    if (opts.date) app.date = opts.date;
    S.settings.view = { tab };
    store.touch({ silent: true, backup: false });
    renderShell();
    const main = $('view');
    if (main) main.scrollTop = 0;
  };

  store.subscribe((detail = {}) => {
    if (!detail.silent) {
      if (isPhone()) renderPhone();               // v1.7.0 — 폰 컴팩트 모드
      else { renderBody(); renderHeader(); }
    }
    if (detail.backup !== false) gdrive.markDirty();   // v1.6.3 — 구글 드라이브 백업만 (설정 백업 신호)
  });

  wireHeader();
  renderHeader();
  initPhone();                                   // v1.7.0 — 폰 컴팩트 모드(≤768px) 준비
  applyPhoneMode(isPhone());
  if (isPhone()) renderPhone(); else renderShell();
  /* v1.7.0 — 화면 너비가 768px 을 넘나들면 데스크탑 ↔ 폰 컴팩트를 바로 바꾼다 */
  const mqPhone = window.matchMedia('(max-width: 768px)');
  const onPhoneMq = () => {
    applyPhoneMode(mqPhone.matches);
    if (mqPhone.matches) renderPhone();
    else { renderHeader(); renderShell(); }
  };
  if (mqPhone.addEventListener) mqPhone.addEventListener('change', onPhoneMq);
  else if (mqPhone.addListener) mqPhone.addListener(onPhoneMq);
  startAirClock(() => { if (app.tab === 'today' && !isPhone()) renderBody(); });

  /* v1.6.0 — ☁️ 구글 드라이브 날짜별 백업 (설정·백업 코드는 이 기기 localStorage 에만 둔다) */
  gdrive.init({
    onApplied: async () => {
      await afterImportFixup();          // 테마·배치·설정 틀 맞추기
      if (!RENDERERS[app.tab]) app.tab = 'today';
      renderHeader();
      if (isPhone()) renderPhone(); else renderBody();
    },
  });
  gdrive.checkBoot().then(r => {
    if (r && r.applied) toast('☁️ 구글 드라이브의 최신 백업을 받아 반영했습니다', 'ok');
  }).catch(() => { });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { store.flushNow(); gdrive.onHidden(); }   // 앱이 가려지기 전에 적어 둔 것은 바로 저장·올림
  });
  window.addEventListener('pagehide', () => { store.flushNow(); gdrive.onHidden(); });
  window.addEventListener('beforeunload', () => store.flushNow());

  /* v1.8.0 — 파일을 끌어다 놓을 때 페이지 밖에 떨어뜨려도 브라우저가 그 파일을 열지 않게 */
  window.addEventListener('dragover', e => { if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) e.preventDefault(); });
  window.addEventListener('drop', e => { if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) e.preventDefault(); });

  // 첫 화면
  const splash = $('bootSplash');
  if (splash) { splash.classList.add('gone'); setTimeout(() => splash.remove(), 320); }

  // 서비스 워커 (홈 화면 앱처럼 열기)
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => { });
  }

  // 키보드
  document.addEventListener('keydown', e => {
    if (e.target.matches('input,textarea,select')) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openSearch(); return; }
    if (app.tab === 'today' && !document.querySelector('.modal-bg')) {
      if (e.key === 'ArrowLeft') { app.date = prevClassDay(app.date); app.render(); }
      if (e.key === 'ArrowRight') { app.date = nextClassDay(app.date); app.render(); }
      if (e.key.toLowerCase() === 't') { app.date = upcomingClassDay(todayISO()); app.render(); }
    }
  });

  window.__classDiary = { S, app, store, gdrive, isPhone };
}

/* ───────── 머리말 ───────── */
let yearMenuOpen = false;
function renderHeader() {
  document.title = `${S.settings.className || '우리 반'} 학급일지`;
  paintVacBadge();

  // v1.7.5 — 제목 옆 '예시' 알약은 없앴다 (실제 사용 화면 느낌으로)
  const tabs = $('tabs');
  if (tabs) {
    const active = SUBPAGES[app.tab] ? 'today' : app.tab;
    const evalAlerts = evalAlertsOn(todayISO());      // v1.8.1 — 3단계 평가 알림: 오늘 평가 · 1주 전 예고 · 2주 전 시기 확인
    const evalN = evalAlerts.length;
    const evalTier = evalAlerts.some(a => a.phase === 'today') ? 'today' : evalAlerts.some(a => a.phase === 'soon') ? 'soon' : (evalN ? 'check' : '');
    const evalTip = evalN ? `평가 알림 ${evalN}건 — ${['today', 'soon', 'check'].map(p => `${({ today: '오늘 평가', soon: '1주 전 예고', check: '2주 전 시기 확인' })[p]} ${evalAlerts.filter(a => a.phase === p).length}`).join(' · ')}` : '';
    tabs.innerHTML = TABS.map(t => {
      const badge = t.id === 'evaluation' && evalN ? `<span class="tabbadge tier-${evalTier}" title="${esc(evalTip)}">${evalN > 9 ? '9+' : evalN}</span>` : '';
      return `<button data-tab="${t.id}" class="${active === t.id ? 'on' : ''}">${t.label}${badge}</button>`;
    }).join('');
    tabs.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => app.go(b.dataset.tab));
  }

  /* v1.8.2 — 좌상단 타이틀 아래 ‘2026학년도 3학년 2반’ 알약 = 학년도 전환 버튼 (세모 화살표 없음) */
  const yp = $('yearPill');
  const ym = $('yearMenu');
  if (yp) {
    yp.textContent = `${S.year}학년도 ${S.settings.className || '우리 반'}`;
    const years = S.settings.years || [S.year];
    yp.title = years.length > 1 ? '학년도 바꾸기 — 눌러서 학년도를 고르세요' : `${S.year}학년도 기록입니다 — 학년도는 ⚙ 설정에서 새로 만들 수 있어요`;
    yp.setAttribute('aria-expanded', yearMenuOpen ? 'true' : 'false');
    yp.classList.toggle('open', yearMenuOpen);
    if (ym) {
      ym.hidden = !yearMenuOpen;
      ym.innerHTML = years.map(y => `<button type="button" role="menuitem" data-yearpick="${y}" class="${y === S.year ? 'on' : ''}">${y}학년도${y === S.year ? ' ✓' : ''}</button>`).join('');
      ym.querySelectorAll('[data-yearpick]').forEach(b => b.onclick = async (e) => {
        e.stopPropagation();
        const y = Number(b.dataset.yearpick);
        yearMenuOpen = false;
        if (y !== S.year) {
          await store.switchYear(y);
          app.date = todayISO(); app.attDate = todayISO(); app.wmDate = todayISO();
          toast(`${S.year}학년도 기록입니다`, 'ok');
        }
        renderHeader(); renderBody();
      });
    }
    yp.onclick = (e) => {
      e.stopPropagation();
      if (years.length <= 1) { toast(`${S.year}학년도 기록입니다 — 학년도는 ⚙ 설정에서 새로 만들 수 있어요`); return; }
      yearMenuOpen = !yearMenuOpen;
      renderHeader();
    };
  }
}

/** v1.8.6 — 헤더 방학 디데이 배지 (패드: 🔍 바로 왼쪽). 설정 → 학사일정에서 끄고 켤 수 있다 */
function paintVacBadge() {
  const el = $('vacBadge');
  if (!el) return;
  const info = S.settings.showVacBadge !== false ? vacBadgeInfo(todayISO()) : null;
  if (!info) { el.hidden = true; el.textContent = ''; el.removeAttribute('title'); return; }
  el.hidden = false;
  el.textContent = info.text;
  el.title = `${info.title} · 설정 → 학사일정에서 끄고 켤 수 있어요`;
  el.setAttribute('aria-label', el.title);
}

function wireHeader() {
  document.addEventListener('click', e => {
    if (yearMenuOpen && !(e.target.closest && e.target.closest('#yearPill, #yearMenu'))) { yearMenuOpen = false; renderHeader(); }
  });
  $('settingsBtn').onclick = () => openSettings();
  $('searchBtn').onclick = () => openSearch();
  /* v1.8.0 — ☁️ 버튼은 누르면 바로 구글 드라이브에 올리기만 한다 (불러오기는 설정에서)
     2버튼 팝업을 없앴다 — 한 번 누르면 바로 올리고 결과를 토스트로 알린다 */
  const cloud = $('cloudBtn');
  if (cloud) cloud.onclick = () => cloudUploadNow(cloud);
  /* v1.5.1 — 🔍 과 ⚙ 사이의 화면 돌리기 버튼 — 0° → 90° → -90° → 0° 순서로 */
  const rot = $('rotateBtn');
  if (rot) rot.onclick = () => {
    const cur = rotationDeg();
    const next = cur === 0 ? 90 : cur === 90 ? -90 : 0;
    applyRotation(next, { save: true });
    paintRotBtn();
    toast(next === 0 ? '화면을 원래대로 돌렸습니다' : `화면을 ${next === 90 ? '시계' : '반시계'} 90°로 돌렸습니다`, 'ok');
  };
  paintRotBtn();
  window.addEventListener('cd:rot', paintRotBtn);
}

/** 화면 돌리기 버튼의 지금 각도 표시 (설정에서 돌려도 맞춰진다) */
function paintRotBtn() {
  const b = $('rotateBtn');
  if (!b) return;
  const r = rotationDeg();
  const label = r === 0 ? '화면 돌리기' : `화면 돌리기 (지금 ${r === 90 ? '시계' : '반시계'} 90°)`;
  b.title = label;
  b.setAttribute('aria-label', label);
  b.setAttribute('aria-pressed', r !== 0 ? 'true' : 'false');
  b.classList.toggle('on', r !== 0);
}

/* ══════════════════════════════════════════════════════════════
   v1.8.0 — ☁️ 구글 드라이브 올리기 전용 버튼 (팝업 없음 · 토스트로 결과)
   ══════════════════════════════════════════════════════════════ */
async function cloudUploadNow(btn) {
  if (!gdrive.isConfigured()) {
    toast('⚙ 설정 → 기타 설정에서 구글 드라이브 웹 앱 URL 과 백업 코드를 먼저 넣어 주세요', 'err');
    return;
  }
  if (btn) { btn.disabled = true; btn.classList.add('busy'); }
  try {
    const r = await gdrive.saveNow({ kind: 'daily', manual: true });
    if (r && r.ok) toast(`☁️ 드라이브에 올렸어요 · ${r.fileName || ''}${r.rev ? ' · rev ' + r.rev : ''}`, 'ok');
    else if (r && r.conflict) { /* 덮어쓰기 잠금 창은 gdrive 쪽에서 띄운다 */ }
    else toast('드라이브에 올리지 못했어요', 'err');
  } catch (e) {
    toast((e && e.message) || '드라이브에 올리지 못했어요', 'err');
  } finally {
    if (btn) { btn.disabled = false; btn.classList.remove('busy'); }
  }
}

/* ══════════════════════════════════════════════════════════════
   v1.7.9 — ☁️ 구글 드라이브 작은 2버튼 팝업 (v1.8.0 부터 ☁️ 버튼은 올리기 전용 · 이 함수는 남겨 둠)
   ══════════════════════════════════════════════════════════════ */
function openCloudPop() {
  const sub = gdrive.isConfigured()
    ? gdrive.statusText()
    : '⚙ 설정에서 웹 앱 URL 과 백업 코드를 먼저 넣어 주세요';
  openModal({
    key: 'cloudPop', size: 'slim', title: '☁️ 구글 드라이브', sub,
    body: `<div class="cloud2">
        <button type="button" class="cbtn up" data-cp="up" title="이 기기 기록을 구글 드라이브에 올리기"><b>⬆️ 올리기</b><small>이 기기 기록을 드라이브에 올려요</small></button>
        <button type="button" class="cbtn down" data-cp="down" title="드라이브 최신 기록을 이 기기로 불러오기"><b>⬇️ 불러오기</b><small>드라이브 최신 기록을 받아와요<br>(먼저 이 기기 기록을 사본으로 남김)</small></button>
      </div>`,
    footer: `<div class="push"><button class="btn soft" data-a="close">닫기</button></div>`,
    onMount: ({ el, close }) => {
      const up = el.querySelector('[data-cp=up]');
      const down = el.querySelector('[data-cp=down]');
      const need = () => {
        if (!gdrive.isConfigured()) { toast('⚙ 설정에서 웹 앱 URL 과 백업 코드를 먼저 넣어 주세요', 'err'); return false; }
        return true;
      };
      el.querySelector('[data-a=close]').onclick = close;
      up.onclick = async () => {
        if (!need()) return;
        up.disabled = true; down.disabled = true;
        const b = up.querySelector('b'); const b0 = b.textContent; b.textContent = '⬆️ 올리는 중…';
        try {
          const r = await gdrive.saveNow({ kind: 'daily', manual: true });
          if (r && r.ok) { close(); toast(`☁️ 드라이브에 올렸어요 · ${r.fileName || ''}${r.rev ? ' · rev ' + r.rev : ''}`, 'ok'); }
          else if (r && r.conflict) { close(); }
          else { b.textContent = b0; up.disabled = false; down.disabled = false; }
        } catch (e) {
          b.textContent = b0; up.disabled = false; down.disabled = false;
          toast(e.message || '드라이브에 올리지 못했어요', 'err');
        }
      };
      down.onclick = async () => {
        if (!need()) return;
        up.disabled = true; down.disabled = true;
        const b = down.querySelector('b'); const b0 = b.textContent; b.textContent = '⬇️ 불러오는 중…';
        try {
          await gdrive.pullLatest({ withSafety: true });
          close();
          toast('☁️ 드라이브 최신 기록을 불러왔어요', 'ok');
        } catch (e) {
          b.textContent = b0; up.disabled = false; down.disabled = false;
          toast(e.message || '드라이브에서 불러오지 못했어요', 'err');
        }
      };
    }
  });
}

/* ───────── 본문 ───────── */
function renderShell() {
  renderHeader();
  renderBody();
}

function renderBody() {
  const main = $('view');
  if (!main) return;
  if (isPhone()) return;                           // v1.7.0 — 폰 컴팩트 모드에서는 데스크탑 화면을 그리지 않는다
  app.runCleanups();
  // 매번 새 루트 → 이전 화면의 위임 리스너는 DOM과 함께 사라진다
  const root = document.createElement('div');
  root.className = 'viewroot';
  main.innerHTML = '';
  main.appendChild(root);
  const fn = RENDERERS[app.tab] || renderToday;
  try { fn(root); } catch (e) {
    console.error(e);
    root.innerHTML = `<div class="view"><div class="card"><div class="card-bd">
      <div style="font-weight:700">화면을 그리는 중 문제가 생겼습니다</div>
      <div class="small" style="margin-top:6px">${esc(e.message)}</div>
      <button class="btn primary sm" style="margin-top:10px" onclick="location.reload()">다시 열기</button>
    </div></div></div>`;
  }
}

/* ───────── 검색 ───────── */
function openSearch() {
  openModal({
    title: '학생 · 기록 검색', sub: '이름, 상담 내용, 체크 항목', size: 'slim', key: 'search',
    body: `<div class="field" style="margin-bottom:8px"><input type="text" id="q" placeholder="예: 김민준, 알레르기, 급식" autocomplete="off"></div>
      <div id="results"><div class="small">이름이나 낱말을 넣어 보세요.</div></div>`,
    onMount: ({ el, close }) => {
      const q = el.querySelector('#q');
      const box = el.querySelector('#results');
      const run = () => {
        const v = q.value.trim();
        if (!v) { box.innerHTML = '<div class="small">이름이나 낱말을 넣어 보세요.</div>'; return; }
        const st = students().filter(s => s.name.includes(v) || String(s.note || '').includes(v));
        const cs = (S.years[S.year].counsel || []).filter(c => String(c.summary || '').includes(v));
        const ck = (S.years[S.year].checklists || []).filter(c => String(c.title || '').includes(v));
        box.innerHTML = `
          ${st.length ? `<div class="small" style="margin-bottom:4px">학생 ${st.length}</div>${st.map(s => `<div class="citem" data-s="${s.id}" style="margin-bottom:5px"><div class="top"><span class="who">${esc(s.name)}</span><span class="dt">${s.num}번</span></div><div class="tx">${esc(s.note || '')}</div></div>`).join('')}` : ''}
          ${cs.length ? `<div class="small" style="margin:8px 0 4px">상담 ${cs.length}</div>${cs.map(c => `<div class="citem" data-c="${c.id}" style="margin-bottom:5px"><div class="top"><span class="who">${esc(studentById(c.studentId)?.name || '학생')}</span><span class="dt">${esc(String(c.date).slice(0, 10))}</span></div><div class="tx">${esc(String(c.summary || '').slice(0, 70))}</div></div>`).join('')}` : ''}
          ${ck.length ? `<div class="small" style="margin:8px 0 4px">체크리스트</div>${ck.map(c => `<div class="citem" data-k="${c.id}" style="margin-bottom:5px"><div class="top"><span class="who">${esc(c.title)}</span><span class="dt">${esc(c.due || '')}</span></div></div>`).join('')}` : ''}
          ${!st.length && !cs.length && !ck.length ? '<div class="small">찾는 기록이 없습니다.</div>' : ''}`;
        box.querySelectorAll('[data-s]').forEach(x => x.onclick = () => { app.rosterId = x.dataset.s; close(); app.go('students'); });
        box.querySelectorAll('[data-c]').forEach(x => x.onclick = () => { app.counselId = x.dataset.c; close(); app.go('counsel'); });
        box.querySelectorAll('[data-k]').forEach(x => x.onclick = () => { close(); app.go('checklist'); });
      };
      q.addEventListener('input', run);
      setTimeout(() => q.focus(), 40);
    }
  });
}
