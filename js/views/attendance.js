/* ══════════════════════════════════════════════════════════════
   views/attendance.js — ③ 출결 (월간에서 분리)
   ══════════════════════════════════════════════════════════════ */
import {
  S, Y, students, studentById, attStatus, attReason, setAttendance, attendanceStats,
  ensureDay, touch, ATT, isSchoolDay, dayOf
} from '../store.js';
import { app } from '../runtime.js';
import {
  esc, korDate, korMonth, monthDays, monthOf, addDaysISO, addMonthsISO, todayISO,
  wdName, isWeekend, shortMD, parseISO, WD
} from '../util.js';
import { toast, onClick, confirmDlg } from '../ui.js';

const STATUS_ORDER = ['present', 'absent', 'late', 'early', 'field'];

export function renderAttendance(root) {
  const date = app.attDate || todayISO();
  const { year, month } = monthOf(date);
  root.innerHTML = `
    <div class="view">
      <div class="daybar">
        <div class="nav"><button data-nav="-1">◀</button><button data-nav="1">▶</button></div>
        <div class="datetitle">${korDate(date)} <span class="wd">${wdName(date)}요일</span></div>
        <span class="meta" id="attMeta">${statLine(date)}</span>
        <div class="push"></div>
        <input type="date" id="attDatePick" value="${date}">
        <button class="todaybtn" data-today="1">오늘</button>
      </div>
      <div class="grid-att">
        <div class="col" style="display:flex;flex-direction:column;gap:14px;min-width:0">
          ${editorCard(date)}
        </div>
        <div class="col" style="display:flex;flex-direction:column;gap:14px;min-width:0">
          ${matrixCard(year, month)}
          ${totalsCard(year, month)}
        </div>
      </div>
    </div>`;
  wire(root, date);
}

function statLine(date) {
  const st = attendanceStats(date);
  return `출석 ${st.present} · 결석 ${st.absent} · 체험 ${st.field}`;
}

function editorCard(date) {
  const st = attendanceStats(date);
  const list = students();
  return `<section class="card" id="attEditor">
    <div class="card-hd"><h2>👥 ${esc(shortMD(date))} 학생별 출결</h2>
      <span class="sub"><span class="pill navy">${st.present} / ${st.total} 출석</span></span></div>
    <div class="card-bd">
      <div class="row" style="margin-bottom:8px">
        <button class="btn sm soft" data-allpresent="1">모두 출석</button>
        <button class="btn sm soft" data-copy="1">이전 수업일 그대로</button>
        <span class="small" style="margin-left:auto">버튼을 누르면 바로 저장됩니다</span>
      </div>
      <div id="attList">
        ${list.length ? list.map(s => {
    const status = attStatus(date, s.id);
    return `<div class="att-row" data-row="${s.id}">
          <div class="nm"><span class="no">${s.num}</span>${esc(s.name)}</div>
          <div class="seg mini" data-seg="${s.id}">
            ${STATUS_ORDER.map(k => `<button data-st="${k}" class="${status === k ? 'on' : ''}">${ATT[k].ko}</button>`).join('')}
          </div>
          <input type="text" data-reason="${s.id}" placeholder="사유 (결석·지각 등)" value="${esc(attReason(date, s.id))}" ${status === 'present' ? 'disabled' : ''}>
        </div>`;
  }).join('') : `<div style="padding:18px 6px;text-align:center"><div class="small">명렬표에 학생을 먼저 등록해 주세요</div><button class="btn primary sm" style="margin-top:8px" data-goroster="1">명렬표로 가기</button></div>`}
      </div>
    </div>
  </section>`;
}

function matrixCard(year, month) {
  const days = monthDays(year, month);
  const list = students();
  const head = days.map(d => {
    const wd = new Date(d + 'T00:00:00').getDay();
    return `<th style="text-align:center;padding:4px 0;min-width:22px;${wd === 0 ? 'color:#B0463F' : wd === 6 ? 'color:#3F68AE' : ''}">${Number(d.slice(8, 10))}</th>`;
  }).join('');
  return `<section class="card">
    <div class="card-hd"><h2>📆 ${month}월 출결 현황</h2><span class="sub">칸을 누르면 그 날로 이동</span></div>
    <div class="card-bd tight">
      <div class="tablewrap" style="max-height:420px">
        <table class="t" style="min-width:${Math.max(560, 120 + days.length * 24)}px">
          <thead><tr><th style="min-width:92px">학생</th>${head}</tr></thead>
          <tbody>
            ${list.length ? list.map(s => `<tr>
              <td class="nm" style="position:sticky;left:0;background:#fff;z-index:1">${s.num}. ${esc(s.name)}</td>
              ${days.map(d => {
    const st = attStatus(d, s.id);
    const rec = dayOf(d);
    const show = rec || (isSchoolDay(d) && d <= todayISO());
    const cls = !show ? 'color:#DCD6C9' : st === 'present' ? '' : st === 'absent' ? 'color:#B0463F;background:#FBEDEB' : st === 'field' ? 'color:#3F68AE;background:#EBF1FB' : 'color:#9A6E1C;background:#FCF3E3';
    const label = show ? ATT[st].short : '·';
    return `<td style="text-align:center;padding:3px 0;font-weight:700;font-size:10.5px;${cls}" data-jump="${d}">${label}</td>`;
  }).join('')}
            </tr>`).join('') : '<tr><td colspan="32" class="mut">학생을 먼저 등록해 주세요</td></tr>'}
          </tbody>
        </table>
      </div>
      <div class="legend" style="margin-top:8px">
        <span><i style="background:#F1ECE1"></i>O 출석</span>
        <span><i style="background:#F2DAD6"></i>X 결석</span>
        <span><i style="background:#FCF3E3"></i>지 지각 · 조 조퇴</span>
        <span><i style="background:#DCE7F8"></i>체 체험학습</span>
      </div>
    </div>
  </section>`;
}

function totalsCard(year, month) {
  const list = students();
  const days = monthDays(year, month).filter(d => isSchoolDay(d) && d <= todayISO());
  const rows = list.map(s => {
    const c = { present: 0, absent: 0, late: 0, early: 0, field: 0 };
    days.forEach(d => { c[attStatus(d, s.id)]++; });
    const attended = c.present + c.late + c.early;
    const base = attended + c.absent; // 체험학습은 수업일수에서 제외
    const rate = base ? Math.round(attended / base * 100) : 0;
    return { s, c, rate, base };
  });
  return `<section class="card">
    <div class="card-hd"><h2>📊 학생별 출결 누계</h2><span class="sub">${month}월 · 수업일 ${days.length}일</span></div>
    <div class="card-bd tight">
      <div class="tablewrap" style="max-height:330px">
        <table class="t">
          <thead><tr><th>학생</th><th style="text-align:center">출석</th><th style="text-align:center">결석</th><th style="text-align:center">지각</th><th style="text-align:center">조퇴</th><th style="text-align:center">체험</th><th style="text-align:center">출석률</th></tr></thead>
          <tbody>
            ${rows.length ? rows.map(r => `<tr>
              <td class="nm">${r.s.num}. ${esc(r.s.name)}</td>
              <td style="text-align:center">${r.c.present + r.c.late + r.c.early}</td>
              <td style="text-align:center;color:${r.c.absent ? '#B0463F' : ''};font-weight:${r.c.absent ? 700 : 400}">${r.c.absent}</td>
              <td style="text-align:center">${r.c.late}</td>
              <td style="text-align:center">${r.c.early}</td>
              <td style="text-align:center">${r.c.field}</td>
              <td style="text-align:center"><span class="pill ${r.rate >= 95 ? 'mint' : r.rate >= 90 ? 'amber' : 'coral'}">${r.rate}%</span></td>
            </tr>`).join('') : '<tr><td colspan="7" class="mut">학생을 먼저 등록해 주세요</td></tr>'}
          </tbody>
        </table>
      </div>
      <div class="small" style="margin-top:7px">체험학습은 수업일수에서 빼고 계산했습니다.</div>
    </div>
  </section>`;
}

function wire(root, date) {
  root.querySelectorAll('[data-nav]').forEach(b => b.onclick = () => {
    app.attDate = addDaysISO(app.attDate, Number(b.dataset.nav));
    app.render();
  });
  const t = root.querySelector('[data-today]');
  if (t) t.onclick = () => { app.attDate = todayISO(); app.render(); };
  const pick = root.querySelector('#attDatePick');
  if (pick) pick.onchange = () => { if (pick.value) { app.attDate = pick.value; app.render(); } };

  const list = root.querySelector('#attList');
  if (list) {
    list.addEventListener('click', e => {
      const b = e.target.closest('[data-st]');
      if (!b) return;
      const seg = b.closest('[data-seg]');
      const sid = seg.dataset.seg;
      const status = b.dataset.st;
      const reason = list.querySelector(`[data-reason="${sid}"]`);
      setAttendance(date, sid, status, reason.value.trim());
      seg.querySelectorAll('[data-st]').forEach(x => x.classList.toggle('on', x === b));
      reason.disabled = status === 'present';
      if (status === 'present') reason.value = '';
      touch({ silent: true });
      const st = attendanceStats(date);
      const pill = root.querySelector('#attEditor .pill');
      if (pill) pill.textContent = `${st.present} / ${st.total} 출석`;
      const mm = root.querySelector('#attMeta');
      if (mm) mm.textContent = statLine(date);
    });
    list.addEventListener('input', e => {
      const inp = e.target.closest('[data-reason]');
      if (!inp) return;
      setAttendance(date, inp.dataset.reason, attStatus(date, inp.dataset.reason), inp.value);
      touch({ silent: true });
    });
  }

  onClick(root, '[data-goroster]', () => app.go('roster'));
  onClick(root, '[data-allpresent]', () => {
    students().forEach(s => setAttendance(date, s.id, 'present', ''));
    touch(); toast('모두 출석으로 표시했습니다');
  });
  onClick(root, '[data-copy]', async () => {
    let prev = addDaysISO(date, -1), guard = 0;
    while (!isSchoolDay(prev) && guard++ < 20) prev = addDaysISO(prev, -1);
    const src = dayOf(prev);
    if (!src || !src.attendance || !Object.keys(src.attendance).length) {
      toast(`${shortMD(prev)}에 기록한 출결이 없습니다`, 'err'); return;
    }
    if (!(await confirmDlg(`${shortMD(prev)} 출결을 그대로 가져올까요?`, { ok: '가져오기' }))) return;
    const d = ensureDay(date);
    d.attendance = JSON.parse(JSON.stringify(src.attendance));
    touch(); toast('이전 수업일 출결을 가져왔습니다', 'ok');
  });
  onClick(root, '[data-jump]', (e, cell) => {
    app.attDate = cell.dataset.jump;
    app.render();
  });
}
