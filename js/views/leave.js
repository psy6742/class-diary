/* ══════════════════════════════════════════════════════════════
   views/leave.js — 하교 배정 (v1.4 신설 · 상단 탭에 없는 페이지)
   · 1분기 / 2분기 / 3분기 / 4분기 탭 — 분기마다 따로 저장
   · 학생마다 정문 · 돌봄교실 · 늘봄교실 · 방과후교실 중 하나
   · v1.4-3: 방과후교실은 과목을 1~2과목 이상 고를 수 있고, 줄에 칩으로 나란히 보인다.
     과목마다 교실 · 수업시간 · 강사님을 적어 두면 칩 툴팁과 [🏫 방과후학교 정보]에 함께 나온다.
   ══════════════════════════════════════════════════════════════ */
import {
  students, leaveOf, setLeave, leaveCounts, quarterOf, LEAVE_DESTS, QUARTERS, touch, S,
  leaveSubjectsOf, setLeaveSubjects, afterSubjectCounts, afterProgramList, afterProgramOf,
  setAfterProgram, AFTER_SUBJECTS,
} from '../store.js';
import { app } from '../runtime.js';
import { esc, todayISO } from '../util.js';
import { onClick, toast, promptDlg, openModal } from '../ui.js';

export function renderLeave(root) {
  const q = app.leaveQ || quarterOf(todayISO());
  const list = students();
  const c = leaveCounts(q);
  const meta = QUARTERS.find(x => x.q === q) || QUARTERS[3];
  const half = Math.ceil(list.length / 2);
  root.innerHTML = `
    <div class="view v14leave">
      <div class="daybar leavebar">
        <button class="backbtn" data-back="1">← 오늘 일지로 돌아가기</button>
        <div class="datetitle">🚸 하교 배정 <span class="wd">${esc(S.settings.className || '우리 반')}</span></div>
        <div class="push"></div>
        <button class="btn sm soft" data-leavefile="1" title="CSV·텍스트 명단에서 이름·하교·방과후 과목을 자동으로 읽습니다">📄 파일 불러오기 (자동인식)</button>
        <button class="btn sm soft" data-afprog="1" title="방과후 과목별 교실·수업시간·강사님">🏫 방과후학교 정보</button>
        <div class="seg" id="qseg">
          ${QUARTERS.map(x => `<button data-q="${x.q}" class="${x.q === q ? 'on' : ''}" title="${x.range}">${x.label}</button>`).join('')}
        </div>
        <span class="meta">${esc(meta.range)}</span>
      </div>

      <div class="leavesum lvline">
        ${LEAVE_DESTS.map(d => `<div class="lvsum ${d.cls}">
          <span class="ic">${d.icon}</span><span class="ko">${d.ko}</span><b class="n">${c[d.id] || 0}</b>
        </div>`).join('')}
        <div class="lvtotal"><span class="ko">오늘 하교 인원</span><b class="n">${c.total}</b></div>
      </div>

      <section class="card leavecard">
        <div class="card-hd">
          <h2>${q}분기 하교 배정</h2>
          <span class="sub">학생마다 한 곳을 고르면 바로 저장됩니다 · 기본값은 정문 · <b>방과후교실</b>은 과목을 1~2개(그 이상도) 고를 수 있습니다</span>
        </div>
        <div class="card-bd">
          <div class="leavegrid">
            ${[list.slice(0, half), list.slice(half)].map(col => `
              <div class="lcol">
                ${col.map(s => leaveRowHTML(s, q)).join('')}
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
  onClick(root, '[data-lv]', (e, b) => {
    const sid = b.dataset.lv;
    const dest = b.dataset.dest;
    setLeave(sid, dest, q);
    const row = b.closest('.lvrow');
    const s = students().find(x => x.id === sid);
    if (row && s) row.outerHTML = leaveRowHTML(s, q);     // 방과후를 고르면 과목 칸이 열린다
    touch({ silent: true });
    refreshCounts(root, q);
    const noSub = dest === 'after' && !leaveSubjectsOf(sid, q).length;
    toast(`${(s || {}).name || '학생'} → ${(LEAVE_DESTS.find(d => d.id === dest) || {}).ko || ''}${noSub ? ' · ＋ 과목을 눌러 과목도 골라 주세요' : ''}`, 'ok');
  });

  // 방과후 과목 고르기 — 칩이나 ＋를 누르면
  onClick(root, '[data-afpick]', (e, b) => {
    openAfterPicker(b.dataset.afpick, q);
  });
  // 방과후학교 정보 · 관리
  onClick(root, '[data-afprog]', () => openAfterPrograms(q));
  // 방과후·돌봄·늘봄 명단 파일 자동인식 (v1.4.2)
  onClick(root, '[data-leavefile]', () => openLeaveImport(q));
}

function leaveRowHTML(s, q) {
  const cur = leaveOf(s.id, q);
  const subs = leaveSubjectsOf(s.id, q);
  const isAfter = cur === 'after';
  return `<div class="lvrow ${isAfter ? 'is-after' : ''}" data-row="${s.id}">
    <span class="lvno">${s.num}</span>
    <span class="lvname">${esc(s.name)}</span>
    <div class="lvseg">
      ${LEAVE_DESTS.map(d => `<button class="lv ${d.cls} ${cur === d.id ? 'on' : ''}" data-lv="${s.id}" data-dest="${d.id}" aria-pressed="${cur === d.id}" title="${d.ko}">${esc(d.ko)}</button>`).join('')}
    </div>
    <div class="lvafter">${isAfter ? afterCellHTML(s.id, subs) : '<span class="afph">—</span>'}</div>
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

function afterBadgesHTML(q) {
  const list = afterSubjectCounts(q);
  if (!list.length) return '<span class="afnone">방과후교실 학생이 없습니다</span>';
  return list.map(([s, n]) => `<span class="afbadge ${s === '과목 미정' ? 'miss' : ''}">${esc(s)} <b>${n}</b></span>`).join('');
}

function refreshCounts(root, q) {
  const nc = leaveCounts(q);
  const cnt = root.querySelector('#lvCount');
  if (cnt) cnt.textContent = `${nc.total}명 · 정문 ${nc.gate} · 돌봄 ${nc.care} · 늘봄 ${nc.neul} · 방과후 ${nc.after}`;
  root.querySelectorAll('.lvsum').forEach(tile => {
    const cls = tile.classList[1];
    const d = LEAVE_DESTS.find(x => x.cls === cls);
    if (!d) return;
    const bEl = tile.querySelector('b');
    if (bEl) bEl.textContent = nc[d.id] || 0;
  });
  const totalEl = root.querySelector('.lvtotal b');
  if (totalEl) totalEl.textContent = nc.total;
  const badges = root.querySelector('#afterBadges');
  if (badges) badges.innerHTML = afterBadgesHTML(q);
}

/* ══════════════════════════════════════════════════════════════
   🎒 방과후 과목 고르기 — 한 학생, 여러 과목
   ══════════════════════════════════════════════════════════════ */
function openAfterPicker(sid, q) {
  const st = students().find(x => x.id === sid);
  if (!st) return;
  const cur = new Set(leaveSubjectsOf(sid, q));
  const chosen = () => [...cur];

  openModal({
    title: `🎒 ${st.name} — 방과후 과목`,
    sub: `${q}분기 · 하루 2과목인 날은 2개까지 고르면 줄에 나란히 보입니다`,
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
        setLeaveSubjects(sid, [], q);
        touch({ silent: true });
        close(); app.render();
        toast(`${st.name} 방과후 과목을 지웠습니다`, 'ok');
      };
      el.querySelector('[data-a=save]').onclick = () => {
        const arr = chosen();
        setLeaveSubjects(sid, arr, q);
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
export function openAfterPrograms(q) {
  const quarter = q || app.leaveQ || quarterOf(todayISO());
  openModal({
    title: '🏫 방과후학교 정보',
    sub: '과목별 교실 · 수업시간 · 강사님을 적어 두면 하교 줄과 과목 고르기에 함께 나옵니다',
    key: 'afterProg', size: 'wide',
    body: `<div id="afProgBody"></div>
      <div class="afpnote">이번 분기 방과후교실 학생 수를 과목 옆에 함께 보여 줍니다 · 고친 내용은 <b>저장</b>을 눌러야 반영됩니다</div>`,
    footer: `<button class="btn soft" data-a="cancel">닫기</button><div class="push"><button class="btn soft" data-a="add">＋ 과목 추가</button><button class="btn primary" data-a="save">저장</button></div>`,
    onMount: ({ el, close }) => {
      const body = el.querySelector('#afProgBody');
      const draw = () => {
        const counts = new Map(afterSubjectCounts(quarter));
        const list = afterProgramList();
        body.innerHTML = `<div class="afptable">
          <div class="afphead"><span>과목</span><span>교실</span><span>수업시간</span><span>강사님</span></div>
          ${list.map(p => `<div class="afprow" data-pfrow="${esc(p.name)}">
            <span class="nm"><b>${esc(p.name)}</b><span>${quarter}분기 ${counts.get(p.name) || 0}명</span></span>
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
        openAfterPrograms(quarter);     // 같은 key라 앞 모달을 닫고 새로 그린다
      };
    }
  });
}

/* ══════════════════════════════════════════════════════════════
   📄 하교 명단 파일 불러오기 (자동인식) — v1.4.2
   · 방과후 · 돌봄 · 늘봄 명단(.csv · .txt)을 올리면
     학생 이름(동명이인은 번호)과 정문 / 돌봄교실 / 늘봄교실 / 방과후교실,
     방과후 과목을 읽어 지금 보는 분기 배정에 한꺼번에 넣는다.
   · 파일은 기기 안에서만 읽고 어디에도 올리지 않는다.
   · 엑셀(.xlsx)은 앱에 파서가 없어 CSV로 저장해 올리도록 안내한다.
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

/** 한 줄에서 우리 반 학생 찾기 — 이름이 여럿(동명이인)이면 번호로 가른다 */
function studentInLine(line) {
  const list = students();
  const hits = list.filter(s => s.name && line.includes(s.name));
  if (!hits.length) return null;
  if (hits.length === 1) return hits[0];
  const byNum = hits.find(s => new RegExp(`(^|[^0-9])0?${Number(s.num)}([^0-9]|$)`).test(line));
  return byNum || hits[0];
}

function splitRow(line, delim) {
  if (!delim) return line.split(/\s+/).filter(Boolean);
  if (delim === 'space') return line.split(/\s{2,}/).map(x => x.trim()).filter(Boolean);
  const out = [];
  let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q;
    } else if (ch === delim && !q) { out.push(cur.trim()); cur = ''; }
    else cur += ch;
  }
  out.push(cur.trim());
  return out.map(x => x.replace(/\s+/g, ' ').trim());
}
function delimOf(line) {
  const t = (line.match(/\t/g) || []).length;
  const c = (line.match(/,/g) || []).length;
  const s = (line.match(/\s{2,}/g) || []).length;
  if (t && t >= c && t >= s) return '\t';
  if (c && c >= s) return ',';
  if (s) return 'space';
  return '';
}

/** 명단 글 → [{ studentId, num, name, dest, subjects, raw }] */
function parseLeaveText(text) {
  const raw = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const lines = raw.split('\n').map(l => l.replace(/\u00a0/g, ' ').trim())
    .filter(l => l && !/^[-=,_\s]*$/.test(l));
  const empty = { rows: [], header: false, lines: 0 };
  if (!lines.length) return empty;

  const d0 = delimOf(lines[0]);
  const first = splitRow(lines[0], d0);
  const idx = (re, not) => first.findIndex(h => re.test(h) && !(not && not.test(h)));
  const iName = idx(/이름|성명|학생명|학생/, /반|학급|번호/);
  const iNum = idx(/번호|^번$|no\.?$/i);
  const iDest = idx(/하교|귀가|구분|대상|소속|방법/);
  const iSubj = idx(/과목|부서|프로그램|수업|특기/);
  const header = iName >= 0 && first.some(h => /이름|성명|학생/.test(h));

  const rows = [];
  const body = header ? lines.slice(1) : lines;
  body.forEach(line => {
    const d = delimOf(line) || d0;
    const cells = splitRow(line, d);
    const at = i => (i >= 0 ? String(cells[i] || '') : '');
    const st = studentInLine(header ? `${at(iName)} ${line}` : line);
    const destText = header ? [at(iDest), at(iSubj), line].join(' ') : line;
    let dest = destOfText(destText);
    const subjects = subjectOfText(header ? `${at(iSubj)} ${at(iDest)} ${line}` : line);
    if (!dest && subjects.length) dest = 'after';          // 과목만 적혀 있으면 방과후로 본다
    if (!dest && st && header) dest = 'gate';              // 하교 칸이 비었으면 기본값(정문)
    const numTxt = header ? at(iNum) : (line.match(/^\D*?(\d{1,2})(?!\d)/) || [])[1];
    rows.push({
      studentId: st ? st.id : '',
      num: st ? st.num : (Number(String(numTxt || '').replace(/\D/g, '')) || ''),
      name: st ? st.name : (header ? at(iName) : (line.split(/[,	]|\s{2,}/)[0] || '').trim()),
      dest: dest || '',
      subjects: dest === 'after' || subjects.length ? subjects : [],
      raw: line,
    });
  });
  return { rows, header, lines: lines.length };
}

async function readTextFile(file) {
  const buf = await file.arrayBuffer();
  let text = new TextDecoder('utf-8').decode(buf);
  const bad = (text.match(/\uFFFD/g) || []).length;
  if (bad > 1) {                       // 엑셀에서 저장한 CSV는 대개 CP949(euc-kr)
    try {
      const alt = new TextDecoder('euc-kr').decode(buf);
      if ((alt.match(/\uFFFD/g) || []).length < bad) text = alt;
    } catch (e) { /* 브라우저가 euc-kr 을 모르면 그대로 */ }
  }
  return text;
}

export function openLeaveImport(q) {
  const quarter = q || app.leaveQ || quarterOf(todayISO());
  let parsed = { rows: [], header: false, lines: 0 };
  let fileName = '';

  openModal({
    title: '📄 하교 명단 파일 불러오기 (자동인식)',
    sub: `.csv · .txt 명단에서 이름과 정문 · 돌봄교실 · 늘봄교실 · 방과후교실, 방과후 과목을 읽어 ${quarter}분기 배정에 넣습니다`,
    key: 'leaveImport', size: 'wide',
    body: `<div class="flowbox">
        <div class="fb-step"><i>1</i><b>명단 파일</b><small>CSV · 텍스트</small></div>
        <div class="fb-arrow">→</div>
        <div class="fb-step"><i>2</i><b>이름·하교 확인</b><small>못 찾은 줄은 빼고</small></div>
        <div class="fb-arrow">→</div>
        <div class="fb-step"><i>3</i><b>${quarter}분기 배정에 넣기</b><small>한꺼번에 저장</small></div>
      </div>
      <div class="updrop" id="lvDrop">
        <div class="upic">📄</div>
        <div><b>방과후 · 돌봄 · 늘봄 명단 파일을 끌어다 놓거나 눌러서 고르세요</b></div>
        <div class="small">.csv · .txt — 파일은 기기 안에서만 읽습니다 (엑셀은 CSV로 저장해 올려 주세요)</div>
        <input type="file" id="lvFile" accept=".csv,.txt,.xlsx,.xls,text/csv,text/plain" hidden>
      </div>
      <div class="imp-prev" id="lvImpPrev"><div class="small">파일을 고르면 이름·하교·과목을 읽어 여기에 보여 줍니다.</div></div>
      <div class="imphint">
        <b>읽는 말</b> · <code>이름, 하교</code> 또는 <code>번호, 이름, 과목</code>
        <span class="small">— 하교 칸에는 정문 · 돌봄교실 · 늘봄교실 · 방과후교실 이라고 적혀 있으면 그대로 알아봅니다. 방과후는 과목(영어 · 주산암산 · 로봇과학 …)도 함께 읽습니다.</span>
      </div>`,
    footer: `<button class="btn soft" data-a="cancel">닫기</button><div class="push">
      <span class="small" id="lvImpMsg" style="margin-right:10px">파일을 골라 주세요</span>
      <button class="btn primary" data-a="apply" disabled>이 분기 배정에 넣기 (0명)</button></div>`,
    onMount: ({ el, close }) => {
      const drop = el.querySelector('#lvDrop');
      const fileIn = el.querySelector('#lvFile');
      const prev = el.querySelector('#lvImpPrev');
      const msg = el.querySelector('#lvImpMsg');
      const applyBtn = el.querySelector('[data-a=apply]');

      const matched = () => {
        const map = new Map();
        parsed.rows.forEach(r => {
          if (!r.studentId) return;
          const cur = map.get(r.studentId) || { studentId: r.studentId, num: r.num, name: r.name, dest: '', subjects: [] };
          if (r.dest) cur.dest = r.dest;                    // 여러 줄이면 마지막 줄의 하교
          r.subjects.forEach(s => { if (!cur.subjects.includes(s)) cur.subjects.push(s); });
          map.set(r.studentId, cur);
        });
        return [...map.values()];
      };

      const draw = () => {
        const ok = matched();
        const bad = parsed.rows.filter(r => !r.studentId);
        const cnt = { gate: 0, care: 0, neul: 0, after: 0 };
        ok.forEach(r => { cnt[r.dest || 'gate'] = (cnt[r.dest || 'gate'] || 0) + 1; });
        applyBtn.disabled = !ok.length;
        applyBtn.textContent = `이 분기 배정에 넣기 (${ok.length}명)`;
        msg.textContent = !parsed.rows.length
          ? '파일을 골라 주세요'
          : `${fileName} · ${parsed.lines}줄 읽음 · 이름 맞음 ${parsed.rows.length - bad.length}줄`;
        if (!parsed.rows.length) {
          prev.innerHTML = '<div class="small">파일을 고르면 이름·하교·과목을 읽어 여기에 보여 줍니다.</div>';
          return;
        }
        prev.innerHTML = `
          <div class="lvi-sum">
            <span class="lvi-s">학생 <b>${ok.length}</b>명</span>
            <span class="lvi-s gate">정문 <b>${cnt.gate || 0}</b></span>
            <span class="lvi-s care">돌봄 <b>${cnt.care || 0}</b></span>
            <span class="lvi-s neul">늘봄 <b>${cnt.neul || 0}</b></span>
            <span class="lvi-s after">방과후 <b>${cnt.after || 0}</b></span>
            ${bad.length ? `<span class="lvi-s miss">이름 못 찾음 <b>${bad.length}</b>줄</span>` : ''}
            <span class="push small">${parsed.header ? '머리글 줄을 찾아 열을 맞췄습니다' : '머리글 없이 줄마다 이름으로 찾았습니다'}</span>
          </div>
          <div class="imtable lvi-table">
            <div class="imt-scroll">
              <div class="lvi-hd"><span>번호</span><span>이름</span><span>하교</span><span>방과후 과목</span></div>
              ${ok.map(r => `<div class="lvi-row ${r.dest ? '' : 'nodest'}">
                <span class="d">${esc(String(r.num || ''))}</span>
                <span class="nm">${esc(r.name)}</span>
                <span class="ds ${esc(r.dest || 'gate')}">${esc(r.dest ? destKo(r.dest) : '정문 (하교 칸 없음)')}</span>
                <span class="sub">${r.subjects.length ? r.subjects.map(s => `<i>${esc(s)}</i>`).join('') : '<em>—</em>'}</span>
              </div>`).join('')}
              ${bad.map(r => `<div class="lvi-row bad">
                <span class="d">${esc(String(r.num || ''))}</span>
                <span class="nm">${esc(r.name || '(이름 없음)')}</span>
                <span class="ds">이름 못 찾음 — 빼고 넣습니다</span>
                <span class="sub"><em>${esc((r.raw || '').slice(0, 34))}</em></span>
              </div>`).join('')}
            </div>
          </div>`;
      };

      const load = async f => {
        if (!f) return;
        fileName = f.name;
        if (/\.(xlsx|xls)$/i.test(f.name)) {
          parsed = { rows: [], header: false, lines: 0 };
          prev.innerHTML = `<div class="lvi-warn">📊 <b>엑셀 파일은 앱에서 바로 읽지 못합니다.</b>
            <div class="small">엑셀에서 <b>파일 → 다른 이름으로 저장 → CSV(쉼표로 분리)</b> 로 저장한 뒤 그 파일을 올려 주세요. 명렬표·방과후 명단이 그대로 들어옵니다.</div></div>`;
          msg.textContent = 'CSV로 저장해 올려 주세요';
          applyBtn.disabled = true;
          applyBtn.textContent = '이 분기 배정에 넣기 (0명)';
          return;
        }
        try {
          const text = await readTextFile(f);
          parsed = parseLeaveText(text);
          draw();
        } catch (e) {
          parsed = { rows: [], header: false, lines: 0 };
          prev.innerHTML = `<div class="lvi-warn">파일을 읽지 못했습니다 — ${esc(e.message || e)}</div>`;
        }
      };

      drop.onclick = () => fileIn.click();
      fileIn.onchange = () => load(fileIn.files && fileIn.files[0]);
      drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
      drop.addEventListener('dragleave', () => drop.classList.remove('over'));
      drop.addEventListener('drop', e => {
        e.preventDefault();
        drop.classList.remove('over');
        const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        load(f);
      });

      el.querySelector('[data-a=cancel]').onclick = close;
      applyBtn.onclick = () => {
        const ok = matched();
        if (!ok.length) return;
        let subs = 0;
        ok.forEach(r => {
          setLeave(r.studentId, r.dest || 'gate', quarter);
          if ((r.dest || 'gate') === 'after' && r.subjects.length) {
            setLeaveSubjects(r.studentId, r.subjects, quarter);
            subs += r.subjects.length;
          }
        });
        touch();
        close();
        app.render();
        toast(`${quarter}분기 하교 배정에 ${ok.length}명을 넣었습니다${subs ? ` · 방과후 과목 ${subs}건` : ''}`, 'ok');
      };
      draw();
    }
  });
}
