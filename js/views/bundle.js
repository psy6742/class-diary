/* ══════════════════════════════════════════════════════════════
   views/bundle.js — ⑥ 학생정보 → 📋 모아보기 (v1.4.2 시안)
   · 원하는 학생을 체크박스로 고르고, 학생 1명당 A4 1장으로
     성적 · 누가기록 · 평가 · 상담 · 출결 누계를 한 장에 모아 본다.
   · [🖨 인쇄 · PDF 저장] [💾 HTML 파일 저장] 지원
   ══════════════════════════════════════════════════════════════ */
import {
  S, Y, students, studentById, yearAttendance, evals, evalLevelOf, evalScoreOf,
  evalLevelsOf, touch,
} from '../store.js';
import { esc, korDate, todayISO, shortMD } from '../util.js';
import { openModal, toast } from '../ui.js';

const markOf = id => (evalLevelsOf().find(l => l.id === id) || {}).mark || '';
const levelKoOf = id => (evalLevelsOf().find(l => l.id === id) || {}).ko || '';

/* ───────── 고르기 창 ───────── */
export function openBundlePicker() {
  const list = students();
  if (!list.length) { toast('학생정보에 학생을 먼저 등록해 주세요', 'err'); return; }
  const picked = new Set(list.slice(0, Math.min(2, list.length)).map(s => s.id));

  openModal({
    key: 'bundlePick', size: 'wide',
    title: '📋 모아보기 — 한 장씩 파일 만들기',
    sub: '학생 1명당 A4 1장 · 성적 + 누가기록 + 평가 + 상담 + 출결 누계',
    body: `<div class="bp-head">
        <span class="bp-note">한 장에 담을 학생을 골라 주세요. <b>전체 선택</b>도 됩니다.</span>
        <div class="push"></div>
        <button class="btn sm soft" data-bp="all">전체 선택</button>
        <button class="btn sm soft" data-bp="none">선택 해제</button>
      </div>
      <div class="bp-grid" id="bpGrid">
        ${list.map(s => `<label class="bpick ${picked.has(s.id) ? 'on' : ''}" data-bs="${s.id}">
          <input type="checkbox" ${picked.has(s.id) ? 'checked' : ''} aria-label="${esc(s.name)}">
          <span class="bn">${s.num}</span>
          <span class="bname">${esc(s.name)}</span>
          <span class="bg">${esc(s.gender || '')}</span>
        </label>`).join('')}
      </div>`,
    footer: `<span class="small" id="bpCount">${picked.size}명 선택</span>
      <div class="push"><button class="btn soft" data-a="cancel">취소</button>
      <button class="btn primary" data-a="make">한 장씩 모아보기 파일 만들기</button></div>`,
    onMount: ({ el, close }) => {
      const grid = el.querySelector('#bpGrid');
      const cnt = el.querySelector('#bpCount');
      const sync = () => {
        grid.querySelectorAll('[data-bs]').forEach(l => {
          const on = picked.has(l.dataset.bs);
          l.classList.toggle('on', on);
          const cb = l.querySelector('input'); if (cb) cb.checked = on;
        });
        cnt.textContent = `${picked.size}명 선택`;
      };
      grid.addEventListener('click', e => {
        const l = e.target.closest('[data-bs]');
        if (!l) return;
        e.preventDefault();
        const id = l.dataset.bs;
        if (picked.has(id)) picked.delete(id); else picked.add(id);
        sync();
      });
      el.querySelector('[data-bp=all]').onclick = () => { list.forEach(s => picked.add(s.id)); sync(); };
      el.querySelector('[data-bp=none]').onclick = () => { picked.clear(); sync(); };
      el.querySelector('[data-a=cancel]').onclick = close;
      el.querySelector('[data-a=make]').onclick = () => {
        const ids = list.filter(s => picked.has(s.id)).map(s => s.id);
        if (!ids.length) { toast('학생을 한 명 이상 골라 주세요', 'err'); return; }
        close();
        openBundleSheets(ids);
      };
    }
  });
}

/* ───────── 학생 1명 = A4 1장 ───────── */
function studentData(s) {
  const all = evals();
  const rows = all
    .filter(e => evalLevelOf(e, s.id) || evalScoreOf(e, s.id) !== '')
    .map(e => ({
      date: String(e.date || '').slice(0, 10), term: e.term || '2', subject: e.subject || '',
      title: e.title || '', type: e.type || '단원', total: e.total || 100,
      score: evalScoreOf(e, s.id), level: evalLevelOf(e, s.id), mark: markOf(evalLevelOf(e, s.id)),
    }))
    .sort((a, b) => b.date.localeCompare(a.date));

  const bySub = {};
  rows.forEach(r => {
    const k = r.subject || '기타';
    (bySub[k] = bySub[k] || { subject: k, n: 0, sum: 0, cnt: 0, marks: [] });
    bySub[k].n++;
    if (r.score !== '') { bySub[k].sum += Number(r.score) / Number(r.total) * 100; bySub[k].cnt++; }
    if (r.mark) bySub[k].marks.push(r.mark);
  });

  const notes = [];
  (s.lifeMemos || []).forEach(m => notes.push({ at: String(m.at || '').slice(0, 10), text: m.text || '' }));
  Object.keys(Y().days || {}).forEach(d => {
    const day = Y().days[d];
    (day.lifeNotes || []).forEach(n => {
      if (n.studentId !== s.id) return;
      notes.push({ at: String(n.at || d).slice(0, 10), text: n.text || '' });
    });
  });
  notes.sort((a, b) => b.at.localeCompare(a.at));

  const counsel = (Y().counsel || []).filter(c => c.studentId === s.id)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));

  return { s, rows, subjects: Object.values(bySub), notes, counsel, att: yearAttendance(s.id) };
}

function sheetHTML(d, idx, total) {
  const { s, rows, subjects, notes, counsel, att } = d;
  const scored = rows.filter(r => r.score !== '');
  const avg = scored.length
    ? (scored.reduce((a, r) => a + Number(r.score) / Number(r.total) * 100, 0) / scored.length).toFixed(1)
    : '—';
  const levels = evalLevelsOf();
  const cnt = {};
  levels.forEach(l => { cnt[l.id] = 0; });
  rows.forEach(r => { if (r.level && cnt[r.level] != null) cnt[r.level]++; });
  const marks = levels.map(l => `${l.mark}${cnt[l.id]}`).join('  ');
  const cls = S.settings.className || '우리 반';
  const typeKo = t => (t === '수행' ? '수행평가' : '단원평가');

  return `<article class="sheet">
    <div class="sh-top">
      <div class="sh-class">${esc(cls)} · ${S.year}학년도</div>
      <div class="sh-title">학생 모아보기</div>
      <div class="sh-who">
        <b>${esc(s.name)}</b>
        <span>${s.num}번 · ${esc(s.gender || '-')} · ${esc(s.birth || '생일 -')}</span>
      </div>
      <div class="sh-page">${idx + 1} / ${total}</div>
    </div>

    <section class="sh-sec">
      <h2><i>1</i>성적 <em>과목별 성취 요약</em></h2>
      <div class="sh-stats">
        <div class="big"><b>${avg}</b><span>평균 점수</span></div>
        <div><b>${rows.length}</b><span>평가 건수</span></div>
        <div class="mk"><b>${marks}</b><span>수준 분포</span></div>
      </div>
      <div class="sh-subj">
        ${subjects.length ? subjects.map(x => `<div class="sj">
          <b>${esc(x.subject)}</b>
          <span>${x.cnt ? (x.sum / x.cnt).toFixed(1) + '점' : '점수 없음'}</span>
          <i>${x.marks.join('') || '—'}</i>
        </div>`).join('') : '<div class="sh-none">아직 기록된 평가가 없습니다</div>'}
      </div>
    </section>

    <section class="sh-sec">
      <h2><i>2</i>누가기록 <em>생활 메모 · 관찰 기록</em></h2>
      <div class="sh-notes">
        ${notes.length ? notes.slice(0, 5).map(n => `<div class="sh-note">
          <span class="nd">${esc(n.at ? shortMD(n.at) : '')}</span>
          <span class="nt">${esc(n.text)}</span>
        </div>`).join('') : '<div class="sh-none">적어 둔 누가기록이 없습니다 — 오늘 일지의 생활 메모에 적으면 여기에 모입니다</div>'}
      </div>
    </section>

    <section class="sh-sec">
      <h2><i>3</i>평가 <em>평가별 점수 · 수준</em></h2>
      <table class="sh-tb">
        <thead><tr><th>날짜</th><th>과목</th><th>평가</th><th>종류</th><th class="r">점수</th><th class="c">수준</th></tr></thead>
        <tbody>
          ${rows.length ? rows.slice(0, 6).map(r => `<tr>
            <td>${esc(r.date ? shortMD(r.date) : '')}</td>
            <td>${esc(r.subject)}</td>
            <td class="t">${esc(r.title)}</td>
            <td>${typeKo(r.type)}</td>
            <td class="r">${esc(r.score || '—')}<em> / ${esc(String(r.total))}</em></td>
            <td class="c"><span class="lv ${r.level}">${r.mark || '—'}</span></td>
          </tr>`).join('') : '<tr><td colspan="6" class="none">평가 기록이 없습니다</td></tr>'}
        </tbody>
      </table>
    </section>

    <section class="sh-sec">
      <h2><i>4</i>상담 <em>학부모 상담 · 학생 면담</em></h2>
      <div class="sh-coun">
        ${counsel.length ? counsel.slice(0, 3).map(c => `<div class="sh-cn">
          <span class="cd">${esc(String(c.date || '').slice(0, 10))}</span>
          <span class="ck">${c.type === 'student' ? '학생 면담' : c.type === 'behavior' ? '행동 관찰' : '학부모 상담'}</span>
          <span class="ct">${esc(c.summary || '요약 없음')}</span>
        </div>`).join('') : '<div class="sh-none">상담 기록이 없습니다</div>'}
      </div>
    </section>

    <section class="sh-sec">
      <h2><i>5</i>출결 누계 <em>${S.year}학년도 3월 ~ 오늘</em></h2>
      <div class="sh-att">
        <div><b>${att.present}</b><span>출석</span></div>
        <div><b class="coral">${att.absent}</b><span>결석</span></div>
        <div><b class="blue">${att.field}</b><span>체험학습</span></div>
        <div><b class="amber">${att.late}</b><span>지각</span></div>
        <div><b class="amber">${att.early}</b><span>조퇴</span></div>
        <div class="rate"><b>${att.rate}%</b><span>출석률</span></div>
      </div>
      <div class="sh-fine">출석률은 체험학습을 수업일수에서 빼고 셈했습니다 · 누가기록은 오늘 일지의 생활 메모에서 모았습니다.</div>
    </section>

    <div class="sh-foot">${esc(cls)} · ${esc(s.name)} · ${esc(korDate(todayISO()))} 저장</div>
  </article>`;
}

/* ───────── 미리보기 · 인쇄 · 저장 ───────── */
export function openBundleSheets(ids) {
  const list = ids.map(studentById).filter(Boolean);
  const data = list.map(studentData);
  const sheets = data.map((d, i) => sheetHTML(d, i, data.length));
  ensureSheetCss();

  openModal({
    key: 'bundleSheets', size: 'xwide',
    title: '📋 학생 모아보기 — 1명 1장',
    sub: `${data.length}명 · A4 1장씩 · 성적 + 누가기록 + 평가 + 상담 + 출결 누계`,
    body: `<div class="bundle">
      <div class="bundbar">
        <span class="pill mint">A4 ${data.length}장</span>
        <span class="small">인쇄·PDF로 저장하거나 HTML 파일로 내려받을 수 있습니다 · 페이지는 A4 세로 기준입니다</span>
        <div class="push"></div>
        <span class="bundnames">${data.map(d => esc(d.s.name)).join(' · ')}</span>
      </div>
      <div class="sheetgrid">
        ${data.map((d, i) => `<div class="sheetwrap">
          <div class="sheetlabel">${i + 1} · ${esc(d.s.name)} <span>${d.s.num}번</span></div>
          <div class="sheetframe"><div class="sheetinner">${sheets[i]}</div></div>
        </div>`).join('')}
      </div>
    </div>`,
    footer: `<button class="btn soft" data-a="close">닫기</button>
      <div class="push"><button class="btn soft" data-a="html">💾 HTML 파일 저장</button>
      <button class="btn primary" data-a="print">🖨 인쇄 · PDF 저장</button></div>`,
    onMount: ({ el, close }) => {
      el.querySelector('[data-a=close]').onclick = close;
      el.querySelector('[data-a=html]').onclick = () => saveHTML(sheets);
      el.querySelector('[data-a=print]').onclick = () => printSheets(sheets);
    }
  });
}

const SHEET_CSS = `
.sheet{width:794px;height:1123px;box-sizing:border-box;padding:36px 40px 26px;background:#fff;color:#22304A;
  font-family:'Apple SD Gothic Neo','Pretendard','Noto Sans KR','Malgun Gothic',sans-serif;display:flex;flex-direction:column;gap:12px;justify-content:space-between;
  letter-spacing:-0.01em}
.sheet *{box-sizing:border-box}
.sh-top{display:flex;align-items:flex-end;gap:10px;border-bottom:2px solid #22304A;padding-bottom:8px;flex-wrap:wrap}
.sh-class{font-size:11px;font-weight:800;color:#7C8497;letter-spacing:0}
.sh-title{font-size:19px;font-weight:800;letter-spacing:-0.04em}
.sh-who{margin-left:auto;display:flex;align-items:baseline;gap:7px}
.sh-who b{font-size:22px;letter-spacing:-0.04em}
.sh-who span{font-size:11px;font-weight:700;color:#7C8497}
.sh-page{font-size:10px;font-weight:800;color:#A8A294}
.sh-sec{border:1px solid #EDE5D8;border-radius:12px;padding:12px 14px 13px;display:flex;flex-direction:column;gap:9px}
.sh-sec h2{margin:0;font-size:13.5px;font-weight:800;display:flex;align-items:center;gap:6px;letter-spacing:-0.02em}
.sh-sec h2 i{font-style:normal;width:17px;height:17px;border-radius:5px;background:#22304A;color:#fff;font-size:10px;
  display:flex;align-items:center;justify-content:center;font-weight:800}
.sh-sec h2 em{font-style:normal;font-size:9.5px;font-weight:700;color:#A8A294;margin-left:2px}
.sh-stats{display:grid;grid-template-columns:1.1fr .8fr 1.6fr;gap:7px}
.sh-stats > div{background:#FCFAF6;border:1px solid #F2ECE2;border-radius:9px;padding:6px 10px;display:flex;flex-direction:column;gap:1px}
.sh-stats .big{background:#E9F6F1;border-color:#CBE7DD}
.sh-stats b{font-size:21px;font-weight:800;letter-spacing:-0.04em;line-height:1.1}
.sh-stats .big b{color:#2F7D6C}
.sh-stats span{font-size:9.5px;font-weight:700;color:#8D8878}
.sh-subj{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}
.sh-subj .sj{border:1px solid #F2ECE2;border-radius:8px;padding:5px 8px;display:flex;flex-direction:column;gap:1px;background:#FFFDFA}
.sh-subj .sj b{font-size:12px;font-weight:800}
.sh-subj .sj span{font-size:10.5px;font-weight:700;color:#7C8497}
.sh-subj .sj i{font-style:normal;font-size:10px;font-weight:800;color:#5A83CE;letter-spacing:.06em}
.sh-notes{display:flex;flex-direction:column;gap:5px}
.sh-note{display:flex;gap:8px;align-items:baseline;background:#FFFDFA;border:1px solid #F4EEE3;border-radius:8px;padding:5px 8px}
.sh-note .nd{flex:0 0 40px;font-size:9.5px;font-weight:800;color:#A8A294}
.sh-note .nt{font-size:12px;font-weight:600;line-height:1.4;color:#3E4A5E}
.sh-tb{width:100%;border-collapse:collapse;font-size:11.5px}
.sh-tb th{font-size:10.5px;font-weight:800;color:#8D8878;text-align:left;border-bottom:1px solid #EDE5D8;padding:3px 5px}
.sh-tb td{padding:3px 5px;border-bottom:1px solid #F7F2E9;font-weight:600;color:#3E4A5E}
.sh-tb tr:last-child td{border-bottom:none}
.sh-tb .r{text-align:right}
.sh-tb .c{text-align:center}
.sh-tb .t{font-weight:700;max-width:250px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sh-tb em{font-style:normal;font-size:9px;color:#A8A294}
.sh-tb .none{text-align:center;color:#B0AA9C;font-weight:600;padding:10px 0}
.lv{display:inline-flex;width:20px;height:18px;border-radius:5px;align-items:center;justify-content:center;font-weight:800;font-size:11px}
.lv.very{background:#E9F6F1;color:#2F7D6C}
.lv.well{background:#EBF1FB;color:#3F68AE}
.lv.normal{background:#FCF3E3;color:#A5792A}
.lv.effort{background:#FBEDEB;color:#B0463F}
.sh-coun{display:flex;flex-direction:column;gap:5px}
.sh-cn{display:flex;gap:8px;align-items:baseline;border-left:3px solid #CBE7DD;padding:2px 0 2px 8px}
.sh-cn .cd{flex:0 0 66px;font-size:9.5px;font-weight:800;color:#A8A294}
.sh-cn .ck{flex:0 0 62px;font-size:9px;font-weight:800;color:#2F7D6C;background:#E9F6F1;border-radius:4px;text-align:center}
.sh-cn .ct{font-size:11.5px;font-weight:600;line-height:1.45;color:#3E4A5E}
.sh-att{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:6px}
.sh-att > div{background:#FCFAF6;border:1px solid #F2ECE2;border-radius:9px;padding:6px 0;text-align:center;display:flex;flex-direction:column;gap:1px}
.sh-att b{font-size:19px;font-weight:800;letter-spacing:-0.03em}
.sh-att b.coral{color:#B0463F}.sh-att b.blue{color:#3F68AE}.sh-att b.amber{color:#A5792A}
.sh-att span{font-size:9px;font-weight:700;color:#8D8878}
.sh-att .rate{background:#E9F6F1;border-color:#CBE7DD}
.sh-att .rate b{color:#2F7D6C}
.sh-fine{font-size:9.5px;color:#B0AA9C;font-weight:600;line-height:1.4}
.sh-foot{border-top:1px dashed #EDE5D8;padding-top:6px;font-size:8.5px;color:#B0AA9C;font-weight:600;text-align:right}
.sh-none{font-size:10px;color:#B0AA9C;font-weight:600;padding:6px 2px}
@media print{
  @page{size:A4 portrait;margin:0}
  html,body{margin:0;padding:0;background:#fff}
  .sheet{page-break-after:always;break-after:page;margin:0}
  .sheet:last-child{page-break-after:auto;break-after:auto}
}
`;

function ensureSheetCss() {
  let st = document.getElementById('bundleSheetCss');
  if (!st) {
    st = document.createElement('style');
    st.id = 'bundleSheetCss';
    document.head.appendChild(st);
  }
  st.textContent = SHEET_CSS;
}

function docHTML(sheets) {
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8">
<title>학생 모아보기 — ${esc(S.settings.className || '우리 반')}</title>
<style>${SHEET_CSS}
body{margin:0;background:#F2ECE2;display:flex;flex-direction:column;align-items:center;gap:0}
.sheet{background:#fff;margin:0 auto}
@media print{body{background:#fff}}</style></head><body>${sheets.join('')}</body></html>`;
}

function saveHTML(sheets) {
  try {
    const blob = new Blob([docHTML(sheets)], { type: 'text/html;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `학생모아보기_${(S.settings.className || '우리반').replace(/\s+/g, '')}_${todayISO()}.html`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    toast('HTML 파일로 저장했습니다 — 브라우저에서 열어 인쇄할 수 있습니다', 'ok');
  } catch (e) {
    toast('파일을 만들지 못했습니다', 'err');
  }
}

function printSheets(sheets) {
  const ifr = document.createElement('iframe');
  ifr.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0';
  document.body.appendChild(ifr);
  ifr.srcdoc = docHTML(sheets);
  ifr.onload = () => setTimeout(() => {
    try {
      ifr.contentWindow.focus();
      ifr.contentWindow.print();
      toast('인쇄 창을 열었습니다 — PDF로 저장을 고르세요', 'ok');
    } catch (e) { toast('인쇄 창을 열지 못했습니다', 'err'); }
    setTimeout(() => ifr.remove(), 60000);
  }, 250);
}
