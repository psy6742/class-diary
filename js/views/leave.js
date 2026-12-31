/* ══════════════════════════════════════════════════════════════
   views/leave.js — 하교 배정 (v1.4 신설 · v1.7.9 요일별·중복 참여·파일 누적 병합)
   · 1분기 / 2분기 / 3분기 / 4분기 — 분기 안에서 다시 월~금 요일마다 따로 저장
   · 학생마다 돌봄교실 · 늘봄교실 · 방과후교실을 여러 개 동시에 고를 수 있다 (돌봄+방과후 등)
     · 고른 것이 없으면 정문 (정문 버튼 = 모두 해제)
   · 인원 집계는 돌봄 > 늘봄 > 방과후 순으로 한 곳에만 센다
     — 돌봄과 겹친 학생은 돌봄에만 포함(중복 없이 학생 수 기준).
   · 방과후교실은 과목을 1~2과목 이상 고를 수 있고, 줄에 칩으로 나란히 보인다.
   · ↩ 이전 분기 불러오기 — 직전 분기의 월~금 배정·방과후 과목을 한 번에 복사
   · 📄 파일 불러오기 (자동인식) — .csv · .txt · .xlsx · .xls · .hwpx 를 기기 안에서만 읽는다
     (병합 표 복원 · 요일 열/요일 표기 자동 · 파일별 누적 병합 — 기존 배정은 지우지 않음)
   ══════════════════════════════════════════════════════════════ */
import {
  students, leavePlacesOf, setLeavePlaces, toggleLeavePlace, addLeavePlaces, leaveCountDest,
  leaveCounts, quarterOf, LEAVE_DAYS, wdKoOf, LEAVE_DESTS, QUARTERS, touch, S,
  leaveSubjectsOf, setLeaveSubjects, addLeaveSubjects, afterSubjectCounts, afterProgramList, afterProgramOf,
  setAfterProgram, AFTER_SUBJECTS, copyQuarterLeave, leaveNeulOf, addLeaveNeul,
} from '../store.js';
import { app } from '../runtime.js';
import { esc, todayISO } from '../util.js';
import { onClick, toast, promptDlg, openModal, confirmDlg, adjustDropText, isTouchOnlyDevice } from '../ui.js';
import { readXlsx, readHwpx, readXls } from '../sheet-reader.js';

export function renderLeave(root) {
  const q = app.leaveQ || quarterOf(todayISO());
  if (!LEAVE_DAYS.includes(app.leaveWd)) app.leaveWd = wdKoOf(todayISO()) || '월';
  const wd = app.leaveWd;
  const list = students();
  const c = leaveCounts(q, wd);
  const meta = QUARTERS.find(x => x.q === q) || QUARTERS[3];
  const half = Math.ceil(list.length / 2);
  const prevM = QUARTERS.find(x => x.q === q - 1);
  root.innerHTML = `
    <div class="view v14leave">
      <div class="daybar leavebar">
        <button class="backbtn" data-back="1">← 오늘 일지로 돌아가기</button>
        <div class="datetitle">🚸 하교 배정 <span class="wd">${esc(S.settings.className || '우리 반')}</span></div>
        <div class="push"></div>
        <button class="btn sm soft" data-leavefile="1" title="CSV·TXT·XLSX·HWPX 명단에서 이름·요일·하교·방과후 과목을 기기 안에서 읽어 누적 병합합니다">📄 파일 불러오기</button>
        <button class="btn sm soft" data-afprog="1" title="방과후 과목별 교실·수업시간·강사님">🏫 방과후 정보</button>
        <button class="btn sm soft" data-prevq="1" title="${prevM ? prevM.label + '의 월~금 배정·방과후 과목을 그대로 복사' : '1분기에는 이전 분기가 없습니다'}" ${q <= 1 ? 'disabled' : ''}>↩ 이전 분기</button>
        <div class="seg" id="qseg">
          ${QUARTERS.map(x => `<button data-q="${x.q}" class="${x.q === q ? 'on' : ''}" title="${x.range}">${x.label}</button>`).join('')}
        </div>
        <span class="meta">${esc(meta.range)}</span>
      </div>

      <div class="leavesum lvline lvone">
        ${LEAVE_DESTS.map(d => `<div class="lvsum ${d.cls}">
          <span class="ic">${d.icon}</span><span class="ko">${d.ko}</span><b class="n">${c[d.id] || 0}</b>
        </div>`).join('')}
        <div class="seg soft wdseg" id="wdseg" aria-label="요일 선택">
          ${LEAVE_DAYS.map(d => `<button data-wd="${d}" class="${d === wd ? 'on' : ''}" aria-pressed="${d === wd}">${d}</button>`).join('')}
        </div>
        <div class="lvtotal"><span class="ko">${esc(wd)}요일 하교 인원</span><b class="n">${c.total}</b></div>
      </div>
      <div class="lvmulti" id="lvMulti" ${c.multi ? '' : 'hidden'}>${c.multi ? `중복 참여 ${c.multi}명은 인원을 돌봄 → 늘봄 → 방과후 순으로 한 곳에만 셉니다 (돌봄 우선)` : ''}</div>

      <section class="card leavecard">
        <div class="card-hd">
          <h2>${q}분기 · ${esc(wd)}요일 하교 배정</h2>
        </div>
        <div class="card-bd">
          <div class="leavegrid">
            ${[list.slice(0, half), list.slice(half)].map(col => `
              <div class="lcol">
                ${col.map(s => leaveRowHTML(s, q, wd)).join('')}
              </div>`).join('')}
          </div>
        </div>
      </section>
    </div>`;

  onClick(root, '[data-back]', () => app.go('today'));
  onClick(root, '[data-q]', (e, b) => {
    app.leaveQ = Number(b.dataset.q);
    app.render();
  });
  onClick(root, '[data-wd]', (e, b) => {
    app.leaveWd = b.dataset.wd;
    app.render();
  });
  onClick(root, '[data-prevq]', async () => {
    if (q <= 1) { toast('1분기에는 불러올 이전 분기가 없습니다', 'err'); return; }
    const pm = QUARTERS.find(x => x.q === q - 1);
    const ok = await confirmDlg(
      `<b>${pm.label}</b>의 월~금 하교 배정과 방과후 과목을 <b>${q}분기</b>에 그대로 복사할까요?<br><span class="small">지금 ${q}분기에 적어 둔 월~금 배정은 이전 분기 내용으로 바뀝니다.</span>`,
      { title: '이전 분기 불러오기', ok: `${pm.label} 불러오기` }
    );
    if (!ok) return;
    const r = copyQuarterLeave(q - 1, q);
    touch();
    app.render();
    toast(r ? `${pm.label} 배정을 ${q}분기에 복사했습니다 · 학생 ${r.students}건 · 방과후 과목 ${r.subjects}건` : `${pm.label}에 복사할 배정이 없습니다`, 'ok');
  });
  onClick(root, '[data-lv]', (e, b) => {
    const sid = b.dataset.lv;
    const dest = b.dataset.dest;
    const s = students().find(x => x.id === sid);
    let places;
    if (dest === 'gate') places = setLeavePlaces(sid, [], q, wd);
    else places = toggleLeavePlace(sid, dest, q, wd);
    const row = b.closest('.lvrow');
    if (row && s) row.outerHTML = leaveRowHTML(s, q, wd);     // 방과후를 고르면 과목 칸이 열린다
    touch({ silent: true });
    refreshCounts(root, q, wd);
    const labels = places.length
      ? places.map(p => (LEAVE_DESTS.find(d => d.id === p) || {}).ko || '').filter(Boolean).join(' + ')
      : '정문';
    const noSub = places.includes('after') && !leaveSubjectsOf(sid, q, wd).length;
    toast(`${(s || {}).name || '학생'} → ${labels}${noSub ? ' · ＋ 과목을 눌러 과목도 골라 주세요' : ''}`, 'ok');
  });

  // 방과후 과목 고르기 — 칩이나 ＋를 누르면
  onClick(root, '[data-afpick]', (e, b) => {
    openAfterPicker(b.dataset.afpick, q, wd);
  });
  // 방과후학교 정보 · 관리
  onClick(root, '[data-afprog]', () => openAfterPrograms(q, wd));
  // 방과후·돌봄·늘봄 명단 파일 자동인식 (v1.4.2 · v1.7.9 hwpx/xlsx·요일·누적 병합)
  onClick(root, '[data-leavefile]', () => openLeaveImport(q, wd));
}

function leaveRowHTML(s, q, wd) {
  const places = leavePlacesOf(s.id, q, wd);
  const isAfter = places.includes('after');
  const isNeul = places.includes('neul');
  const subs = leaveSubjectsOf(s.id, q, wd);
  /* v1.8.4 — 늘봄교실도 여러 프로그램·반이 있으면 이름을 칩으로 보여 준다(이름이 없으면 늘봄교실만) */
  const neulNames = isNeul ? leaveNeulOf(s.id, q, wd) : [];
  const neulChips = neulNames.map(n => `<span class="afchip neul" title="늘봄교실 ${esc(n)}"><span>${esc(neulLabel(n))}</span></span>`).join('');
  const afterHTML = isAfter ? afterCellHTML(s.id, subs) : '';
  const lvAfter = (neulChips || afterHTML) ? (neulChips + afterHTML) : '<span class="afph">—</span>';
  return `<div class="lvrow ${isAfter ? 'is-after' : ''} ${places.length > 1 ? 'multi' : ''}" data-row="${s.id}">
    <span class="lvno">${s.num}</span>
    <span class="lvname">${esc(s.name)}</span>
    <div class="lvseg">
      ${LEAVE_DESTS.map(d => {
    const on = d.id === 'gate' ? places.length === 0 : places.includes(d.id);
    return `<button class="lv ${d.cls} ${on ? 'on' : ''}" data-lv="${s.id}" data-dest="${d.id}" aria-pressed="${on}" title="${d.ko}${d.id === 'gate' ? ' — 누르면 고른 곳 모두 해제' : ' — 누르면 켜기/끄기 (여러 곳 고르기 가능)'}">${esc(d.ko)}</button>`;
  }).join('')}
    </div>
    <div class="lvafter">${lvAfter}</div>
  </div>`;
}

/** 방과후 과목 칩 — 2개까지 나란히, 그 이상은 '+N' */
function afterCellHTML(sid, subs) {
  if (!subs.length) return `<button class="afadd miss" data-afpick="${sid}" title="방과후 과목 고르기">＋ 과목</button>`;
  const shown = subs.slice(0, 2);
  const rest = subs.length - shown.length;
  return shown.map(n => {
    const p = afterProgramOf(n);
    const tip = [n, p.room, p.time, p.teacher].filter(Boolean).join(' · ');
    return `<button class="afchip" data-afpick="${sid}" title="${esc(tip)} — 눌러서 바꾸기"><span>${esc(n)}</span></button>`;
  }).join('')
    + (rest > 0 ? `<button class="afchip more" data-afpick="${sid}" title="${esc(subs.join(' · '))} — 눌러서 바꾸기">＋${rest}</button>` : '')
    + `<button class="afadd" data-afpick="${sid}" title="과목 더 고르기">＋</button>`;
}

function refreshCounts(root, q, wd) {
  const nc = leaveCounts(q, wd);
  root.querySelectorAll('.lvsum').forEach(tile => {
    const cls = tile.classList[1];
    const d = LEAVE_DESTS.find(x => x.cls === cls);
    if (!d) return;
    const bEl = tile.querySelector('b');
    if (bEl) bEl.textContent = nc[d.id] || 0;
  });
  const totalEl = root.querySelector('.lvtotal b');
  if (totalEl) totalEl.textContent = nc.total;
  const multiEl = root.querySelector('#lvMulti');
  if (multiEl) {
    multiEl.hidden = !nc.multi;
    multiEl.textContent = nc.multi ? `중복 참여 ${nc.multi}명은 인원을 돌봄 → 늘봄 → 방과후 순으로 한 곳에만 셉니다 (돌봄 우선)` : '';
  }
}

/* ══════════════════════════════════════════════════════════════
   🎒 방과후 과목 고르기 — 한 학생, 여러 과목 (그 분기 · 그 요일)
   ══════════════════════════════════════════════════════════════ */
function openAfterPicker(sid, q, wd) {
  const st = students().find(x => x.id === sid);
  if (!st) return;
  const cur = new Set(leaveSubjectsOf(sid, q, wd));
  const chosen = () => [...cur];

  openModal({
    title: `🎒 ${st.name} — 방과후 과목`,
    sub: `${q}분기 · ${wd}요일 · 하루 2과목인 날은 2개까지 고르면 줄에 나란히 보입니다`,
    key: 'afterPick', size: '',
    body: `<div id="afPickBody"></div>
      <div class="afpick-note"><span class="pill amber" id="afPickCount"></span><span>고른 과목은 교실·수업시간·강사님과 함께 하교 줄에 나옵니다</span></div>`,
    footer: `<button class="btn soft" data-a="cancel">닫기</button><div class="push"><button class="btn soft" data-a="clear">과목 지우기</button><button class="btn primary" data-a="save">저장</button></div>`,
    onMount: ({ el, close }) => {
      const body = el.querySelector('#afPickBody');
      const cnt = el.querySelector('#afPickCount');

      const draw = () => {
        const opts = afterProgramList();
        // 목록에 없는 과목(직접 입력한 값)도 함께 보인다
        chosen().forEach(n => { if (!opts.some(o => o.name === n)) opts.push({ name: n, room: '', time: '', teacher: '' }); });
        body.innerHTML = `<div class="afpick">
          ${opts.map(o => {
          const on = cur.has(o.name);
          const info = [o.room, o.time, o.teacher].filter(Boolean).join(' · ') || '교실·시간·강사 미입력';
          return `<button class="afopt ${on ? 'on' : ''}" data-opt="${esc(o.name)}">
              <span class="ck">${on ? '✓' : ''}</span>
              <span class="txt"><b>${esc(o.name)}</b><small>${esc(info)}</small></span>
            </button>`;
        }).join('')}
          <button class="afopt" data-optadd="1" style="border-style:dashed">
            <span class="ck">＋</span>
            <span class="txt"><b>직접 입력</b><small>목록에 없는 과목을 적습니다</small></span>
          </button>
        </div>`;
        cnt.textContent = cur.size ? `${cur.size}과목 고름` : '아직 고른 과목 없음';
        cnt.classList.toggle('coral', !cur.size);
      };

      body.addEventListener('click', async e => {
        const add = e.target.closest('[data-optadd]');
        if (add) {
          const v = await promptDlg({ title: '방과후 과목', label: '목록에 없는 과목 이름', placeholder: '예: 창의보드게임' });
          if (!v) return;
          setAfterProgram(v, { room: '', time: '', teacher: '' });
          cur.add(v);
          draw();
          return;
        }
        const b = e.target.closest('[data-opt]');
        if (!b) return;
        const n = b.dataset.opt;
        if (cur.has(n)) cur.delete(n); else cur.add(n);
        draw();
      });

      el.querySelector('[data-a=cancel]').onclick = close;
      el.querySelector('[data-a=clear]').onclick = () => {
        setLeaveSubjects(sid, [], q, wd);
        touch({ silent: true });
        close(); app.render();
        toast(`${st.name} 방과후 과목을 지웠습니다`, 'ok');
      };
      el.querySelector('[data-a=save]').onclick = () => {
        const arr = chosen();
        setLeaveSubjects(sid, arr, q, wd);
        touch({ silent: true });
        close(); app.render();
        toast(`${st.name} 방과후 — ${arr.length ? arr.join(' · ') : '과목 없음'}`, 'ok');
      };
      draw();
    }
  });
}

/* ══════════════════════════════════════════════════════════════
   🏫 방과후학교 정보 — 과목별 교실 · 수업시간 · 강사님
   ══════════════════════════════════════════════════════════════ */
export function openAfterPrograms(q, wd) {
  const quarter = q || app.leaveQ || quarterOf(todayISO());
  const day = wd || app.leaveWd || wdKoOf(todayISO()) || '월';
  openModal({
    title: '🏫 방과후학교 정보',
    sub: '과목별 교실 · 수업시간 · 강사님을 적어 두면 하교 줄과 과목 고르기에 함께 나옵니다',
    key: 'afterProg', size: 'wide',
    body: `<div id="afProgBody"></div>
      <div class="afpnote">${quarter}분기 ${esc(day)}요일 방과후로 집계된 학생 수를 과목 옆에 함께 보여 줍니다 · 고친 내용은 <b>저장</b>을 눌러야 반영됩니다</div>`,
    footer: `<button class="btn soft" data-a="cancel">닫기</button><div class="push"><button class="btn soft" data-a="add">＋ 과목 추가</button><button class="btn primary" data-a="save">저장</button></div>`,
    onMount: ({ el, close }) => {
      const body = el.querySelector('#afProgBody');
      const draw = () => {
        const counts = new Map(afterSubjectCounts(quarter, day));
        const list = afterProgramList();
        body.innerHTML = `<div class="afptable">
          <div class="afphead"><span>과목</span><span>교실</span><span>수업시간</span><span>강사님</span></div>
          ${list.map(p => `<div class="afprow" data-pfrow="${esc(p.name)}">
            <span class="nm"><b>${esc(p.name)}</b><span>${quarter}분기 ${esc(day)} ${counts.get(p.name) || 0}명</span></span>
            <input type="text" data-pf="room" value="${esc(p.room)}" placeholder="예: 본관 2층 어학실">
            <input type="text" data-pf="time" value="${esc(p.time)}" placeholder="예: 14:10~15:00">
            <input type="text" data-pf="teacher" value="${esc(p.teacher)}" placeholder="예: 김선생님">
          </div>`).join('')}
        </div>`;
      };
      draw();

      el.querySelector('[data-a=cancel]').onclick = close;
      el.querySelector('[data-a=save]').onclick = () => {
        let n = 0;
        el.querySelectorAll('[data-pfrow]').forEach(row => {
          const name = row.dataset.pfrow;
          setAfterProgram(name, {
            room: row.querySelector('[data-pf=room]').value,
            time: row.querySelector('[data-pf=time]').value,
            teacher: row.querySelector('[data-pf=teacher]').value,
          });
          n++;
        });
        touch({ silent: true });
        close(); app.render();
        toast(`방과후학교 ${n}과목 정보를 저장했습니다`, 'ok');
      };
      el.querySelector('[data-a=add]').onclick = async () => {
        const v = await promptDlg({ title: '방과후 과목 추가', label: '과목 이름', placeholder: '예: 창의보드게임' });
        if (!v) return;
        setAfterProgram(v, { room: '', time: '', teacher: '' });
        openAfterPrograms(quarter, day);     // 같은 key라 앞 모달을 닫고 새로 그린다
      };
    }
  });
}

/* ══════════════════════════════════════════════════════════════
   📄 하교 명단 파일 불러오기 (자동인식) — v1.4.2 · v1.7.9
   · .csv · .txt · .xlsx · .xls · .hwpx 를 기기 안에서만 읽는다 (외부 서버·AI 전송 0)
     · .hwpx 는 병합 표(rowSpan·colSpan)를 2D 격자로 되살려 읽는다 (sheet-reader.js)
     · 구버전 .hwp / .xls 는 솔직하게 .hwpx/.csv 로 저장해 올리라고 안내
   · 파일에 요일 정보가 있으면(요일 열 · 요일별 열 월~금 · '월·수' 표기 · '수요일')
     그 요일들에만 넣고, 없으면 지금 고른 요일(또는 확인 선택)에 넣는다.
   · 누적 병합 — 같은 분기 · 같은 요일에 기존 배정을 지우지 않고 더한다.
     돌봄 파일 따로 · 늘봄 파일 따로 · 방과후 파일 따로 올려도 쌓인다.
   ══════════════════════════════════════════════════════════════ */
const DEST_WORDS = [
  { id: 'neul', re: /늘봄/ },
  { id: 'care', re: /돌봄/ },
  { id: 'after', re: /방과후|특기적성|부서|프로그램/ },
  { id: 'gate', re: /정문|후문|귀가|하교|직접|집으로/ },
];
function destOfText(text) {
  const t = String(text || '');
  for (const d of DEST_WORDS) if (d.re.test(t)) return d.id;
  return '';
}
function destKo(id) { return (LEAVE_DESTS.find(d => d.id === id) || {}).ko || ''; }
function subjectOfText(text) {
  const t = String(text || '');
  const names = [...new Set([...AFTER_SUBJECTS, ...afterProgramList().map(p => p.name), ...Object.keys(afterProgramsStored())])].filter(Boolean);
  return names.filter(n => t.includes(n)).sort((a, b) => b.length - a.length);
}
function afterProgramsStored() {
  const y = S.years[S.year] || {};
  return y.afterPrograms || {};
}

const WD_CH = '월화수목금';
const clean = s => String(s == null ? '' : s).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();

/** 글에서 요일 찾기 — '월·수' '월/수/금' '화,목' '수요일' '매주 화' '화(14:10~15:00)' · (loose) 칸 전체가 '월수금' 같은 요일 글자만
 *  v1.8.0 — 한 글자 요일('매주 화', '화 14:10')과 요일 열의 '월수'도 읽는다.
 *  ('수업'→수, '지급'→금 같은 낱말 속 글자는 건드리지 않는다) */
function parseWeekdays(text, loose = false) {
  const t = clean(text);
  if (!t) return [];
  const out = new Set();
  const add = w => { if (WD_CH.includes(w)) out.add(w); };
  const reG = new RegExp(`(?:^|[^가-힣A-Za-z0-9])([${WD_CH}](?:\\s*[·,/\\-]\\s*[${WD_CH}])+)(?=$|[^가-힣A-Za-z0-9])`, 'g');
  let m;
  while ((m = reG.exec(t))) m[1].split(/[·,/\-]/).forEach(x => add(x.trim()));
  const reY = /([월화수목금])\s*요일/g;
  while ((m = reY.exec(t))) add(m[1]);
  /* '매주 화', '화 14:10', '화(…)', '(화)' 처럼 요일 한 글자가 낱자로 선 경우 */
  const reSolo = /(?:^|[\s(\[,·\/])([월화수목금])(?=$|[\s)\]·,/:~\-(])/g;
  while ((m = reSolo.exec(t))) add(m[1]);
  if (loose) {
    /* 요일 열 전용 칸 — 매주·격주·시간·괄호 글을 걷어내고 남은 글자가 모두 요일이면 그대로 */
    const s = t.replace(/\([^)]*\)/g, ' ').replace(/매주|격주|요일|주\s*\d*|\d{1,2}\s*[:시]\s*\d{0,2}(\s*[~\-]\s*\d{1,2}\s*[:시]\s*\d{0,2})?/g, ' ').replace(/[\s~\-\/·,]/g, '');
    if (s && /^[월화수목금]{1,5}$/.test(s)) [...s].forEach(add);
  }
  return LEAVE_DAYS.filter(d => out.has(d));
}

/** 방과후 과목 칸을 과목 이름들로 — "영어, 코딩" · " 영어(14:10~15:00)" · "로봇과학 2반" */
function splitSubjectCell(text) {
  const t = clean(text);
  if (!t) return [];
  const out = [];
  t.split(/[,，/·\n]+|\s*\+\s*/).forEach(part => {
    let s = clean(part).replace(/\([^)]*\)/g, ' ').replace(/\d{1,2}\s*[:시]\s*\d{0,2}(\s*[~\-]\s*\d{1,2}\s*[:시]\s*\d{0,2})?/g, ' ');
    s = clean(s).replace(/\s*(?:반|부|팀|그룹)$/g, '').trim();
    if (!s) return;
    if (/^(방과후|방과후학교|특기적성|부서|프로그램|없음|미참여|미신청|N|no)$/i.test(s)) return;
    if (s.length > 24) s = s.slice(0, 24);
    if (!out.includes(s)) out.push(s);
  });
  return out;
}

/** v1.8.4 — 늘봄교실 이름(프로그램·반) 읽기 — '늘봄교실 1반' → ['1반'] · '늘봄'·'늘봄교실'만 → []
 *  · 이름이 있는 칸(늘봄 열 · 하교 칸 · 과목 칸 · 줄 글)에서 ‘늘봄’ 뒤의 이름이나 ‘…반/팀/부/그룹/프로그램’을 읽는다
 *  · 학교에 따라 늘봄교실이 하나뿐이라 별도 이름이 없으면 비워 둔다(기존처럼 ‘늘봄교실’만 표시) */
const NEUL_GENERIC_RE = /^(?:늘봄(?:교실)?|돌봄(?:교실)?|교실|학급|반|프로그램|과정|명단|없음|미참여|미신청|대상|참여|배정|X|N|NO|no|-|–|—|·|\+)$/i;
const neulLabel = n => (/^늘봄/.test(String(n || '')) ? String(n) : '늘봄 ' + String(n || ''));
/** 줄 전체 글에서 늘봄 이름 찾기 — ‘늘봄 1반’처럼 한 낱말만 집는다(뒤의 다른 칸 글씨를 삼키지 않게) */
function neulNamesFromRowText(text) {
  const t = clean(text);
  const out = [];
  const re = /늘봄(?:교실)?\s*([가-힣A-Za-z0-9]{1,10}(?:반|팀|부|그룹|프로그램)?)/g;
  let m;
  while ((m = re.exec(t))) {
    const nm = clean(m[1]).replace(/^[:\-–·]+|[\-–—·•]+$/g, '');
    if (!nm || NEUL_GENERIC_RE.test(nm)) continue;
    if (!out.includes(nm)) out.push(nm);
  }
  return out;
}
function neulNamesFromCell(text) {
  const t = clean(text);
  if (!t) return [];
  const out = [];
  t.split(/[,，/·\n]+|\s*\+\s*/).forEach(part => {
    let s = clean(part);
    if (!s) return;
    /* (1반) 같은 괄호는 이름으로 살리고 (14:10~15:00) 같은 시간 괄호는 뺀다 */
    s = s.replace(/\(([^)]*)\)/g, (m, inner) => (NEUL_GENERIC_RE.test(clean(inner)) ? ' ' : ' ' + inner + ' '));
    s = s.replace(/\d{1,2}\s*[:시]\s*\d{0,2}(\s*[~\-]\s*\d{1,2}\s*[:시]\s*\d{0,2})?/g, ' ');
    s = clean(s);
    let nm = '';
    const m = s.match(/늘봄(?:교실)?\s*(.*)$/);
    if (m) nm = clean(m[1]).replace(/^[:\-–·]\s*/, '');
    else if (/(?:반|팀|부|그룹|프로그램)$/.test(s) && s.length <= 16) nm = s;
    nm = clean(nm).replace(/^[\s"'“”‘’\[\]<>()]+|[\s"'“”‘’\[\]<>()+\-–—·•]+$/g, '').trim();
    if (!nm || NEUL_GENERIC_RE.test(nm)) return;
    if (nm.length > 20) nm = nm.slice(0, 20);
    if (!out.includes(nm)) out.push(nm);
  });
  return out;
}

/** 한 줄에서 우리 반 학생 찾기 — 이름이 여럿(동명이인)이면 번호로 가른다 */
function studentInLine(line) {
  const list = students();
  const hits = list.filter(s => s.name && line.includes(s.name));
  if (!hits.length) return null;
  if (hits.length === 1) return hits[0];
  const byNum = hits.find(s => new RegExp(`(^|[^0-9])0?${Number(s.num)}([^0-9]|$)`).test(line));
  return byNum || hits[0];
}

function splitCsvLine(line, delim) {
  const out = []; let cur = ''; let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQ) {
      if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else inQ = false; }
      else cur += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === delim) { out.push(cur.trim()); cur = ''; }
    else cur += ch;
  }
  out.push(cur.trim());
  return out.map(x => x.replace(/\s+/g, ' ').trim());
}

function decodeTextBuffer(buf) {
  const u8 = new Uint8Array(buf);
  if (u8.length >= 3 && u8[0] === 0xEF && u8[1] === 0xBB && u8[2] === 0xBF) return new TextDecoder('utf-8').decode(u8.subarray(3));
  let text = new TextDecoder('utf-8').decode(u8);
  const bad = (text.match(/\uFFFD/g) || []).length;
  if (bad > 1) {                       // 엑셀에서 저장한 CSV는 대개 CP949(euc-kr)
    try {
      const alt = new TextDecoder('euc-kr').decode(u8);
      if ((alt.match(/\uFFFD/g) || []).length < bad) text = alt;
    } catch (e) { /* 브라우저가 euc-kr 을 모르면 그대로 */ }
  }
  return text;
}

function matrixFromText(text) {
  const raw = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const lines = raw.split('\n').map(l => l.replace(/\u00a0/g, ' ').trimEnd())
    .filter(l => l.trim() && !/^[-=,_\s]*$/.test(l));
  if (!lines.length) return [];
  const tab = (lines[0].match(/\t/g) || []).length;
  const comma = (lines[0].match(/,/g) || []).length;
  const delim = tab ? '\t' : (comma ? ',' : '');
  if (delim) return lines.map(l => splitCsvLine(l, delim));
  return lines.map(l => {
    const parts = l.split(/\s{2,}/).map(x => x.trim()).filter(Boolean);
    return parts.length > 1 ? parts : l.trim().split(/\s+/);
  });
}

function fileDestOf(name, headerText) {
  const t = String(name || '') + ' ' + String(headerText || '');
  if (/늘봄/.test(t)) return 'neul';
  if (/돌봄/.test(t)) return 'care';
  if (/방과후|특기적성|부서|프로그램/.test(t)) return 'after';
  return '';
}
function isMarkCell(v) {
  const t = clean(v);
  if (!t) return false;
  if (/^[×xX\-–—.]$/.test(t)) return false;
  if (/^(없음|미참여|미신청|N|n|no|NO|아니오|비대상)$/.test(t)) return false;
  return true;
}
function wdOfHeaderCell(c) {
  const t = clean(c).replace(/\s+/g, '');
  if (/^[월화수목금]$/.test(t)) return t;
  if (/^(월|화|수|목|금)요일$/.test(t)) return t[0];
  return '';
}
function wdHeaderOnly(row) {
  const cells = row.map(c => clean(c)).filter(Boolean);
  if (cells.length === 1) {
    const w = parseWeekdays(cells[0], true);
    if (w.length === 1 && /요일|^[월화수목금]$/.test(cells[0])) return w[0];
  }
  return '';
}

/** 요일별 표기 — '월·수' '매주 화' '수요일' 한 칸이 여러 요일을 담을 수 있다 */
function parseWeekdaysLoose(text) { return parseWeekdays(text, true); }

/** 표들 → [{ studentId, num, name, days, dest, subjects, raw }] (누적 병합용 줄) */
function parseLeaveMatrices(matrices, opts = {}) {
  const defaultWd = LEAVE_DAYS.includes(opts.defaultWd) ? opts.defaultWd : '월';
  const out = [];
  const bad = [];
  const seen = new Set();
  let headerCount = 0;
  let curFileDest = '';
  let sectionWd = '';                 // '월요일' 같은 줄 아래 목록의 요일

  (matrices || []).forEach(matrix => {
    const grid = (matrix || []).map(r => (r || []).map(c => clean(c)));
    if (!grid.length) return;

    /* 머리글 찾기 — v1.8.0: '부서명/프로그램명/강좌명'은 하교가 아니라 과목 열로, 이름·요일을 먼저 찾는다 */
    let hr = -1; let col = null;
    for (let i = 0; i < Math.min(grid.length, 12); i++) {
      const row = grid[i];
      const m = { dayCols: [] };
      row.forEach((c, ci) => {
        const t = c.replace(/\s+/g, '');
        if (!t) return;
        const w = wdOfHeaderCell(c);
        if (w) { m.dayCols.push({ col: ci, wd: w }); return; }
        if (/요일/.test(t) && m.wday == null) { m.wday = ci; return; }
        if (/이름|성명|학생명/.test(t) && !/반|학급|번호|학생수/.test(t) && m.name == null) { m.name = ci; return; }
        if (/번호|연번|^번$|^no\.?$/i.test(t) && m.num == null) { m.num = ci; return; }
        if (/과목|부서|강좌|특기적성|프로그램|과정|수업명|교실명/.test(t) && m.subj == null) { m.subj = ci; return; }
        if (/늘봄/.test(t) && m.neul == null) m.neul = ci;
        if (/하교|귀가|구분|대상|소속|방법|돌봄|늘봄|방과후/.test(t) && m.dest == null) { m.dest = ci; return; }
      });
      const hits = Object.keys(m).filter(k => k !== 'dayCols' && m[k] != null).length + (m.dayCols.length ? 1 : 0);
      const isHeader = (m.name != null && hits >= 2) || (m.dayCols.length >= 2 && hits >= 2);
      if (isHeader) { hr = i; col = m; break; }
    }
    if (hr >= 0) {
      headerCount++;
      const headerText = grid.slice(0, hr + 1).map(r => r.join(' ')).join(' ');
      curFileDest = fileDestOf(opts.fileName, headerText) || curFileDest;
    }
    const bodyStart = hr >= 0 ? hr + 1 : 0;

    for (let i = bodyStart; i < grid.length; i++) {
      const row = grid[i];
      const rowText = clean(row.join(' '));
      if (!rowText) continue;
      if (/^(※|▶|◀|\*)/.test(rowText)) continue;
      // '월요일' 처럼 요일 이름만 있는 줄 → 아래 줄들의 기본 요일
      const wOnly = wdHeaderOnly(row);
      if (wOnly) { sectionWd = wOnly; continue; }
      if (hr < 0) {
        // 표 안 머리글이 없는 파일 — 요일만 적힌 줄을 여기서도 본다
        const w2 = row.length <= 2 ? parseWeekdays(rowText, row.length === 1) : [];
        if (w2.length === 1 && /요일/.test(rowText)) { sectionWd = w2[0]; continue; }
      }

      if (hr >= 0 && col.dayCols && col.dayCols.length >= 2) {
        // 요일별 열 머리글이 되풀이되는 줄은 건너뛴다
        const again = col.dayCols.filter(dc => wdOfHeaderCell(row[dc.col])).length;
        if (again >= 2) continue;
      }
      { // 머리글이 되풀이된 줄(이름 칸에 '이름' 등)은 건너뛴다
        const again = col && col.name != null && /^(이름|성명|학생명)$/.test(clean(row[col.name]).replace(/\s+/g, ''));
        if (again) continue;
      }

      const at = k => (col && col[k] != null ? clean(row[col[k]]) : '');
      let st = null;
      if (col && col.name != null) st = studentInLine(at('name') + ' ' + rowText);
      if (!st) st = studentInLine(rowText);
      if (!st) {
        // 이름은 못 찾아도 한글 이름처럼 보이는 줄이면 '못 찾음'으로 보여 준다
        const looksName = /[가-힣]{2,4}/.test(rowText) && !(/요일|구분|명단|번호|합계/.test(rowText) && !/[\d]/.test(rowText));
        if (looksName && !(hr >= 0 && col.name != null && !at('name'))) bad.push({ raw: rowText });
        continue;
      }

      // 요일 — 요일별 열 체크 / 요일 칸 / 줄 속 표기 / '월요일' 아래 구역 / 기본 요일
      const days = new Set();
      if (col && col.dayCols && col.dayCols.length) {
        col.dayCols.forEach(dc => { if (isMarkCell(row[dc.col])) days.add(dc.wd); });
      }
      if (col && col.wday != null) parseWeekdaysLoose(row[col.wday]).forEach(d => days.add(d));
      parseWeekdays(rowText, false).forEach(d => days.add(d));
      if (!days.size && sectionWd) days.add(sectionWd);
      let dayList = LEAVE_DAYS.filter(d => days.has(d));
      if (!dayList.length) dayList = [defaultWd];

      /* 과목 — 과목 칸이 있으면 그 글을 그대로 과목으로(목록에 없는 이름도), 없으면 줄 글에서 찾는다
         v1.8.2 — 과목 칸이 있으면 줄 글에서 다시 찾지 않는다: ‘영어A’ 칸에 ‘영어’까지 찾아 2건이 되던 것을 막는다 */
      const destCell = at('dest');
      const subjCell = at('subj');
      let subjects = [];
      if (subjCell) subjects = splitSubjectCell(subjCell);
      if (!subjCell || !subjects.length) {
        subjectOfText(rowText).forEach(n => { if (!subjects.includes(n)) subjects.push(n); });
      }
      if (subjects.length > 4) subjects = subjects.slice(0, 4);

      let dest = '';
      if (destCell) dest = destOfText(destCell);
      if (!dest && !destCell) dest = destOfText(rowText);
      if (!dest && !destCell && subjects.length) dest = 'after';
      /* v1.8.4 — 머리글이 ‘늘봄’인 칸에 값이 있으면 늘봄으로 (예: 늘봄교실 열에 ‘1반’) */
      const neulCell = at('neul');
      if (!dest && neulCell && isMarkCell(neulCell) && !/^[×xX\-–—.]+$/.test(clean(neulCell))) dest = 'neul';
      if (!dest) dest = curFileDest;
      if (!dest) continue;                    // 하교·과목 정보가 없는 줄 (명렬표 머리 등)은 건너뛴다
      if (dest === 'gate') continue;          // 정문은 태그 없음(중복 배정을 지우지 않는다) → 더할 것이 없다
      /* 하교가 '방과후'가 아니면 (돌봄·늘봄 줄) 과목은 넣지 않는다 */
      if (dest !== 'after') subjects = [];
      /* v1.8.4 — 늘봄교실 이름(프로그램·반) — 있을 때만. 없으면 기존처럼 ‘늘봄교실’만 */
      let neulNames = [];
      if (dest === 'neul') {
        [destCell, neulCell, subjCell].forEach(txt => {
          neulNamesFromCell(txt).forEach(n => { if (!neulNames.includes(n)) neulNames.push(n); });
        });
        neulNamesFromRowText(rowText).forEach(n => { if (!neulNames.includes(n)) neulNames.push(n); });
        if (neulNames.length > 4) neulNames = neulNames.slice(0, 4);
      }

      const numTxt = at('num') || (rowText.match(/^\D*?(\d{1,2})(?!\d)/) || [])[1] || '';
      /* 한 줄에 여러 과목이 적혔으면 과목마다 한 건씩 나눈다 (예: '영어, 코딩' → 2건) */
      const subjSets = dest === 'after' ? (subjects.length ? subjects.map(x => [x]) : [[]]) : [[]];
      subjSets.forEach(subjArr => {
        const cur = {
          studentId: st.id, num: st.num || (Number(String(numTxt).replace(/\D/g, '')) || ''),
          name: st.name, days: dayList, dest,
          subjects: subjArr,
          neul: dest === 'neul' ? neulNames.slice() : [],
          raw: rowText,
        };
        const key = [cur.studentId, cur.days.join('/'), cur.dest, cur.subjects.join(','), (cur.neul || []).join(',')].join('|');
        if (seen.has(key)) return;
        seen.add(key);
        out.push(cur);
      });
    }
  });
  return { rows: out, bad, headerCount };
}

export function openLeaveImport(q, wd) {
  const quarter = q || app.leaveQ || quarterOf(todayISO());
  const day0 = LEAVE_DAYS.includes(wd) ? wd : (LEAVE_DAYS.includes(app.leaveWd) ? app.leaveWd : (wdKoOf(todayISO()) || '월'));
  let parsed = { rows: [], bad: [], headerCount: 0 };
  let lastMatrices = [];
  let fileName = '';

  openModal({
    title: '📄 하교 명단 파일 불러오기 (자동인식)',
    sub: `.csv · .txt · .xlsx · .xls · .hwpx 명단에서 이름과 요일, 돌봄교실 · 늘봄교실 · 방과후교실, 방과후 과목을 읽어 ${quarter}분기에 누적 병합합니다 (기존 배정은 지우지 않음)`,
    key: 'leaveImport', size: 'wide',
    body: `<div class="flowbox">
        <div class="fb-step"><i>1</i><b>명단 파일</b><small>CSV · TXT · XLSX · HWPX</small></div>
        <div class="fb-arrow">→</div>
        <div class="fb-step"><i>2</i><b>이름·요일·하교 확인</b><small>못 찾은 줄은 빼고</small></div>
        <div class="fb-arrow">→</div>
        <div class="fb-step"><i>3</i><b>${quarter}분기 누적 병합</b><small>기존 배정 유지</small></div>
      </div>
      <div class="updrop" id="lvDrop">
        <div class="upic">📄</div>
        <div><b>돌봄 · 늘봄 · 방과후 명단 파일을 끌어다 놓거나 눌러서 고르세요</b></div>
        <div class="small">.csv · .txt · .xlsx · .xls · .hwpx — 파일은 <b>기기 안에서만</b> 읽습니다 (구버전 .hwp 는 .hwpx · .csv 로 저장해 올려 주세요)</div>
        <input type="file" id="lvFile" hidden>
      </div>
      <div class="lvi-defrow">
        <span class="lvi-deflb">요일 정보가 없는 줄은</span>
        <select id="lvDefWd" class="lvi-wdsel" aria-label="요일 정보가 없는 줄을 넣을 요일">
          ${LEAVE_DAYS.map(d => `<option value="${d}" ${d === day0 ? 'selected' : ''}>${d}요일</option>`).join('')}
        </select>
        <span class="small">에 넣습니다 · 파일에 요일(요일 열 · 월~금 체크 열 · '월·수' · '수요일')이 있으면 그 요일에만 넣어요</span>
      </div>
      <div class="imp-prev" id="lvImpPrev"><div class="small">파일을 고르면 이름·요일·하교·과목을 읽어 여기에 보여 줍니다.</div></div>
      <div class="imphint">
        <b>읽는 말</b> · <code>이름, 하교</code> · <code>번호, 이름, 요일, 과목</code> · 파일 이름(돌봄 · 늘봄 · 방과후)으로도 구분
        <span class="small">— 돌봄 파일 따로, 늘봄 파일 따로, 방과후 파일 따로 올려도 같은 분기 · 같은 요일에 <b>기존 배정을 지우지 않고 더합니다</b>(누적 병합).</span>
      </div>`,
    footer: `<button class="btn soft" data-a="cancel">닫기</button><div class="push">
      <span class="small" id="lvImpMsg" style="margin-right:10px">파일을 골라 주세요</span>
      <button class="btn primary" data-a="apply" disabled>${quarter}분기에 누적 병합 (0건)</button></div>`,
    onMount: ({ el, close }) => {
      const drop = el.querySelector('#lvDrop');
      const fileIn = el.querySelector('#lvFile');
      const prev = el.querySelector('#lvImpPrev');
      const msg = el.querySelector('#lvImpMsg');
      const applyBtn = el.querySelector('[data-a=apply]');
      const defSel = el.querySelector('#lvDefWd');

      const drawWarn = html => {
        prev.innerHTML = `<div class="lvi-warn">${html}</div>`;
        applyBtn.disabled = true;
        applyBtn.textContent = `${quarter}분기에 누적 병합 (0건)`;
      };

      const draw = () => {
        const ok = parsed.rows;
        const bad = parsed.bad;
        const dayCnt = { 월: 0, 화: 0, 수: 0, 목: 0, 금: 0 };
        const stSet = new Set();
        ok.forEach(r => { stSet.add(r.studentId); r.days.forEach(d => { dayCnt[d]++; }); });
        const assignments = ok.reduce((n, r) => n + r.days.length, 0);
        applyBtn.disabled = !ok.length;
        applyBtn.textContent = `${quarter}분기에 누적 병합 (${assignments}건)`;
        msg.textContent = fileName
          ? `${fileName} · 학생 ${stSet.size}명 일치${bad.length ? ` · 이름 못 찾음 ${bad.length}줄` : ''}`
          : '파일을 골라 주세요';
        if (!fileName) {
          prev.innerHTML = '<div class="small">파일을 고르면 이름·요일·하교·과목을 읽어 여기에 보여 줍니다.</div>';
          return;
        }
        prev.innerHTML = `
          <div class="lvi-sum">
            <span class="lvi-s">학생 <b>${stSet.size}</b>명</span>
            ${LEAVE_DAYS.map(d => `<span class="lvi-s ${dayCnt[d] ? '' : 'dim'}">${d} <b>${dayCnt[d]}</b></span>`).join('')}
            ${bad.length ? `<span class="lvi-s miss">이름 못 찾음 <b>${bad.length}</b>줄</span>` : ''}
            <span class="push small">누적 병합 — 기존 배정을 지우지 않고 더합니다${parsed.headerCount ? ' · 머리글에서 열을 찾았습니다' : ' · 이름으로 줄을 찾았습니다'}</span>
          </div>
          <div class="imtable lvi-table lvi4">
            <div class="imt-scroll">
              <div class="lvi-hd"><span>번호</span><span>이름</span><span>요일</span><span>하교 (더할 곳)</span><span>늘봄 · 방과후 프로그램</span></div>
              ${ok.map(r => {
                const tags = [
                  ...(r.neul || []).map(n => `<i class="neul">${esc(neulLabel(n))}</i>`),
                  ...r.subjects.map(s => `<i>${esc(s)}</i>`),
                ].join('');
                return `<div class="lvi-row">
                <span class="d">${esc(String(r.num || ''))}</span>
                <span class="nm">${esc(r.name)}</span>
                <span class="wds">${r.days.map(d => `<i>${d}</i>`).join('')}</span>
                <span class="ds ${esc(r.dest)}">+ ${esc(destKo(r.dest))}</span>
                <span class="sub">${tags || '<em>—</em>'}</span>
              </div>`;
              }).join('')}
              ${bad.map(r => `<div class="lvi-row bad">
                <span class="d">—</span>
                <span class="nm">(이름 못 찾음)</span>
                <span class="wds"></span>
                <span class="ds">이름 못 찾음 — 빼고 넣습니다</span>
                <span class="sub"><em>${esc((r.raw || '').slice(0, 40))}</em></span>
              </div>`).join('')}
            </div>
          </div>`;
      };

      const load = async f => {
        if (!f) return;
        fileName = f.name || '';
        parsed = { rows: [], bad: [], headerCount: 0 };
        lastMatrices = [];
        const ext = (fileName.match(/\.([^.]+)$/) || ['', ''])[1].toLowerCase();
        try {
          if (ext === 'hwp') {
            drawWarn(`구버전 <b>.hwp</b> 파일은 앱에서 바로 읽지 못합니다. 한글에서 <b>.hwpx 또는 .csv</b>로 저장해 올려 주세요.`);
            return;
          }
          if (ext === 'csv' || ext === 'txt') {
            const text = decodeTextBuffer(await f.arrayBuffer());
            lastMatrices = [matrixFromText(text)];
          } else if (ext === 'xlsx' || ext === 'xls') {
            const res = ext === 'xls' ? await readXls(await f.arrayBuffer()) : await readXlsx(await f.arrayBuffer());
            lastMatrices = (res.sheets || []).map(sh => sh.rows);
          } else if (ext === 'hwpx') {
            const res = await readHwpx(await f.arrayBuffer());
            if (res.tables && res.tables.length) lastMatrices = res.tables;
            else lastMatrices = [(res.paragraphs || []).map(l => l.split(/\t|\s{2,}/).map(x => x.trim()).filter(Boolean)).filter(r => r.length)];
          } else {
            drawWarn('지원하지 않는 파일 형식입니다. .csv · .txt · .xlsx · .xls · .hwpx 파일을 올려 주세요.');
            return;
          }
          parsed = parseLeaveMatrices(lastMatrices, { fileName, defaultWd: defSel.value });
          draw();
        } catch (e) {
          parsed = { rows: [], bad: [], headerCount: 0 };
          drawWarn(`파일을 읽지 못했습니다 — ${esc((e && e.message) || e)}`);
        }
      };

      defSel.onchange = () => {
        if (!fileName || !lastMatrices.length) return;
        parsed = parseLeaveMatrices(lastMatrices, { fileName, defaultWd: defSel.value });
        draw();
      };

      adjustDropText(drop, 'b');
      if (isTouchOnlyDevice()) { const sm = drop.querySelector('.small'); if (sm) sm.textContent = '.csv · .txt · .xlsx · .xls · .hwpx — 파일은 기기 안에서만 읽습니다 (끌어다 놓기는 컴퓨터에서 · 구버전 .hwp 는 .hwpx·.csv 로)'; }
      drop.onclick = () => fileIn.click();
      fileIn.onchange = () => load(fileIn.files && fileIn.files[0]);
      drop.addEventListener('dragover', e => { e.preventDefault(); e.stopPropagation(); drop.classList.add('over'); });
      drop.addEventListener('dragleave', () => drop.classList.remove('over'));
      drop.addEventListener('drop', e => {
        e.preventDefault();
        e.stopPropagation();
        drop.classList.remove('over');
        const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        load(f);
      });

      el.querySelector('[data-a=cancel]').onclick = close;
      applyBtn.onclick = () => {
        const ok = parsed.rows;
        if (!ok.length) return;
        let added = 0, addedSub = 0, assignments = 0;
        const stuSet = new Set();
        ok.forEach(r => {
          r.days.forEach(day => {
            assignments++;
            stuSet.add(r.studentId);
            const before = leavePlacesOf(r.studentId, quarter, day).join(',');
            const after = addLeavePlaces(r.studentId, [r.dest], quarter, day);
            if (after.join(',') !== before) added++;
            if (r.dest === 'after' && r.subjects.length) {
              const beforeS = leaveSubjectsOf(r.studentId, quarter, day).join(',');
              const afterS = addLeaveSubjects(r.studentId, r.subjects, quarter, day);
              if (afterS.join(',') !== beforeS) addedSub += afterS.length - (beforeS ? beforeS.split(',').length : 0);
            }
            if (r.dest === 'neul' && r.neul && r.neul.length) {
              const beforeN = leaveNeulOf(r.studentId, quarter, day).join(',');
              const afterN = addLeaveNeul(r.studentId, r.neul, quarter, day);
              if (afterN.join(',') !== beforeN) addedSub += afterN.length - (beforeN ? beforeN.split(',').length : 0);
            }
          });
        });
        touch();
        close();
        app.render();
        toast(`${quarter}분기 하교 배정에 누적 병합 — 학생 ${stuSet.size}명 · 요일 ${assignments}건 (새로 더함 ${added}건${addedSub ? ` · 방과후 과목 ${addedSub}건` : ''})`, 'ok');
      };
      draw();
    }
  });
}
