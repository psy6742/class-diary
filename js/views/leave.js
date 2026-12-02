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
  setAfterProgram,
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
        <button class="btn sm soft" data-afprog="1" title="방과후 과목별 교실·수업시간·강사님">🏫 방과후학교 정보</button>
        <div class="seg" id="qseg">
          ${QUARTERS.map(x => `<button data-q="${x.q}" class="${x.q === q ? 'on' : ''}" title="${x.range}">${x.label}</button>`).join('')}
        </div>
        <span class="meta">${esc(meta.range)}</span>
      </div>

      <div class="leavesum">
        ${LEAVE_DESTS.map(d => `<div class="lvsum ${d.cls}">
          <span class="ic">${d.icon}</span>
          <div><b>${c[d.id] || 0}</b><span>${d.ko}</span></div>
        </div>`).join('')}
        <div class="lvtotal"><b>${c.total}</b><span>오늘 하교 인원</span></div>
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
          <div class="leavefoot">
            <span>분기마다 따로 저장 · 오늘 일지 하교 칸에 이번 분기 인원이 나옵니다</span>
            <span class="push" id="lvCount">${c.total}명 · 정문 ${c.gate} · 돌봄 ${c.care} · 늘봄 ${c.neul} · 방과후 ${c.after}</span>
          </div>
          <div class="leavefoot aftersubfoot">
            <span>🎒 방과후 과목</span>
            <span class="afterbadges" id="afterBadges">${afterBadgesHTML(q)}</span>
            <span class="push"></span>
            <button class="btn sm soft" data-afprog="1" title="방과후 과목별 교실·수업시간·강사님 보기·고치기">🏫 방과후학교 정보</button>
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
