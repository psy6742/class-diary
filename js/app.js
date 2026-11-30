/* ══════════════════════════════════════════════════════════════
   app.js — 시작 · 머리말 · 탭 이동
   ══════════════════════════════════════════════════════════════ */
import * as store from './store.js';
import { S, students, studentById } from './store.js';
import { app, TABS } from './runtime.js';
import { esc, korDate, todayISO, addDaysISO, nowHHMM, monthOf } from './util.js';
import { openModal, toast, confirmDlg, copyText, onClick } from './ui.js';
import { renderToday, periodStatus } from './views/today.js';
import { renderWeekMonth } from './views/weekmonth.js';
import { renderAttendance } from './views/attendance.js';
import { renderRoster } from './views/roster.js';
import { renderCounsel } from './views/counsel.js';
import { renderChecklist } from './views/checklist.js';
import { openSettings } from './views/settings.js';
import * as backup from './backup.js';
import { seedSample, isSampleMode } from './seed.js';

const RENDERERS = {
  today: renderToday,
  weekmonth: renderWeekMonth,
  attendance: renderAttendance,
  roster: renderRoster,
  counsel: renderCounsel,
  checklist: renderChecklist,
};

const $ = id => document.getElementById(id);

/* ───────── 시작 ───────── */
boot();

async function boot() {
  try {
    await store.bootStore();
  } catch (e) {
    document.getElementById('bootSplash').innerHTML = `<div class="boot-inner"><div class="boot-tile">⚠️</div><div>기록 저장소를 열지 못했습니다<br><span class="small">${esc(e.message)}</span></div></div>`;
    return;
  }

  if (S.firstRun) {
    try { await seedSample(); } catch (e) { console.warn('샘플 생성 실패', e); }
  }

  app.date = todayISO();
  app.attDate = todayISO();
  app.wmDate = todayISO();
  app.tab = (S.settings.view && S.settings.view.tab) || 'today';
  if (!RENDERERS[app.tab]) app.tab = 'today';

  app.render = renderShell;
  app.go = (tab, opts = {}) => {
    if (!RENDERERS[tab]) return;
    app.tab = tab;
    if (opts.date) app.date = opts.date;
    S.settings.view = { tab };
    store.touch({ silent: true, backup: false });
    renderShell();
    const main = $('view');
    if (main) main.scrollTop = 0;
  };

  store.subscribe((detail = {}) => {
    if (!detail.silent) {
      renderBody();
      renderHeader();
    }
    if (detail.backup !== false) backup.scheduleBackup();
  });

  wireHeader();
  renderHeader();
  renderShell();

  // 샘플 배너
  renderSampleBanner();

  // 클라우드 백업·동기화
  backup.setRemoteHandler(() => {
    app.date = app.date || todayISO();
    renderHeader(); renderBody();
    toast('다른 기기의 기록을 받아 반영했습니다', 'ok');
  });
  backup.startSync();
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) store.flushNow();   // 앱이 가려지기 전에 적어 둔 것은 바로 저장
    else backup.onVisible();
  });
  window.addEventListener('pagehide', () => store.flushNow());
  window.addEventListener('beforeunload', () => store.flushNow());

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
      if (e.key === 'ArrowLeft') { app.date = addDaysISO(app.date, -1); app.render(); }
      if (e.key === 'ArrowRight') { app.date = addDaysISO(app.date, 1); app.render(); }
      if (e.key.toLowerCase() === 't') { app.date = todayISO(); app.render(); }
    }
  });

  window.__classDiary = { S, app, store, backup };
}

/* ───────── 머리말 ───────── */
function renderHeader() {
  const chip = $('classChip');
  if (chip) chip.textContent = S.settings.className || '우리 반';
  document.title = `${S.settings.className || '우리 반'} 학급일지`;
  const av = $('avatar');
  if (av) av.textContent = (S.settings.teacherName || '김').slice(0, 1);

  const hd = $('headerDate');
  if (hd) {
    const d = app.tab === 'attendance' ? app.attDate : app.date;
    hd.innerHTML = `<b>${korDate(todayISO())}</b> · ${esc(periodStatus(todayISO()))}`;
  }

  const tabs = $('tabs');
  if (tabs) {
    tabs.innerHTML = TABS.map(t => `<button data-tab="${t.id}" class="${app.tab === t.id ? 'on' : ''}">${t.label}</button>`).join('');
    tabs.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => app.go(b.dataset.tab));
  }

  const ysel = $('yearSelect');
  if (ysel) {
    ysel.innerHTML = S.settings.years.map(y => `<option value="${y}" ${y === S.year ? 'selected' : ''}>${y}학년도</option>`).join('');
    ysel.onchange = async () => {
      await store.switchYear(Number(ysel.value));
      app.date = todayISO(); app.attDate = todayISO(); app.wmDate = todayISO();
      renderHeader(); renderBody();
      toast(`${S.year}학년도 기록입니다`, 'ok');
    };
  }
}

function wireHeader() {
  $('settingsBtn').onclick = () => openSettings();
  $('searchBtn').onclick = () => openSearch();
}

/* ───────── 본문 ───────── */
function renderShell() {
  renderHeader();
  renderBody();
  renderSampleBanner();
}

function renderBody() {
  const main = $('view');
  if (!main) return;
  app.runCleanups();
  const fn = RENDERERS[app.tab] || renderToday;
  main.innerHTML = '';
  try { fn(main); } catch (e) {
    console.error(e);
    main.innerHTML = `<div class="view"><div class="card"><div class="card-bd">
      <div style="font-weight:700">화면을 그리는 중 문제가 생겼습니다</div>
      <div class="small" style="margin-top:6px">${esc(e.message)}</div>
      <button class="btn primary sm" style="margin-top:10px" onclick="location.reload()">다시 열기</button>
    </div></div></div>`;
  }
}

function renderSampleBanner() {
  const el = $('sampleBanner');
  if (!el) return;
  if (!isSampleMode()) { el.classList.add('hidden'); el.innerHTML = ''; return; }
  el.classList.remove('hidden');
  el.innerHTML = `<span>🧪 <b>예시 데이터로 둘러보는 중입니다.</b> 6명의 학생과 이번 달 일정 몇 개만 넣어 두었어요.</span>
    <span class="sp">
      <button class="btn sm soft" id="btnStart">내 반 시작하기</button>
      <button class="btn sm soft" id="btnClearSample">샘플 지우기</button>
    </span>`;
  const clear = el.querySelector('#btnClearSample');
  if (clear) clear.onclick = async () => {
    if (!(await confirmDlg('예시 학생·일정을 모두 지우고 빈 반으로 시작할까요?', { ok: '지우기' }))) return;
    const { clearSample } = await import('./seed.js');
    await clearSample();
    app.rosterId = null;
    renderShell();
    toast('샘플을 지웠습니다 — 명렬표에 우리 반 학생을 넣어 주세요', 'ok');
  };
  const start = el.querySelector('#btnStart');
  if (start) start.onclick = async () => {
    const { clearSample } = await import('./seed.js');
    await clearSample();
    app.rosterId = null;
    renderShell();
    app.go('roster');
    openSettings('class');
    toast('학급 이름을 먼저 정하고, 명렬표를 붙여넣어 주세요', 'ok');
  };
}

/* ───────── 검색 ───────── */
function openSearch() {
  const m = openModal({
    title: '학생 · 기록 검색', sub: '이름, 상담 내용, 체크 항목',
    size: 'slim',
    body: `<div class="field" style="margin-bottom:8px"><input type="text" id="q" placeholder="예: 김민준, 알레르기, 급식" autocomplete="off"></div>
      <div id="results"><div class="small">이름이나 낱말을 넣어 보세요.</div></div>`,
    onMount: ({ el }) => {
      const q = el.querySelector('#q');
      const box = el.querySelector('#results');
      const run = () => {
        const v = q.value.trim();
        if (!v) { box.innerHTML = '<div class="small">이름이나 낱말을 넣어 보세요.</div>'; return; }
        const st = students().filter(s => s.name.includes(v) || String(s.note || '').includes(v) || String(s.afterSchool || '').includes(v));
        const cs = (S.years[S.year].counsel || []).filter(c => String(c.summary || '').includes(v));
        const ck = (S.years[S.year].checklists || []).filter(c => String(c.title || '').includes(v));
        box.innerHTML = `
          ${st.length ? `<div class="small" style="margin-bottom:4px">학생 ${st.length}</div>${st.map(s => `<div class="citem" data-s="${s.id}" style="margin-bottom:5px"><div class="top"><span class="who">${esc(s.name)}</span><span class="dt">${s.num}번</span></div><div class="tx">${esc(s.note || s.afterSchool || '')}</div></div>`).join('')}` : ''}
          ${cs.length ? `<div class="small" style="margin:8px 0 4px">상담 ${cs.length}</div>${cs.map(c => `<div class="citem" data-c="${c.id}" style="margin-bottom:5px"><div class="top"><span class="who">${esc(studentById(c.studentId)?.name || '학생')}</span><span class="dt">${esc(String(c.date).slice(0, 10))}</span></div><div class="tx">${esc(String(c.summary || '').slice(0, 70))}</div></div>`).join('')}` : ''}
          ${ck.length ? `<div class="small" style="margin:8px 0 4px">체크리스트</div>${ck.map(c => `<div class="citem" data-k="${c.id}" style="margin-bottom:5px"><div class="top"><span class="who">${esc(c.title)}</span><span class="dt">${esc(c.due || '')}</span></div></div>`).join('')}` : ''}
          ${!st.length && !cs.length && !ck.length ? '<div class="small">찾는 기록이 없습니다.</div>' : ''}`;
        box.querySelectorAll('[data-s]').forEach(x => x.onclick = () => { app.rosterId = x.dataset.s; close(); app.go('roster'); });
        box.querySelectorAll('[data-c]').forEach(x => x.onclick = () => { app.counselId = x.dataset.c; close(); app.go('counsel'); });
        box.querySelectorAll('[data-k]').forEach(x => x.onclick = () => { close(); app.go('checklist'); });
      };
      q.addEventListener('input', run);
      setTimeout(() => q.focus(), 40);
      const close = () => m.close();
    }
  });
}
