/* ══════════════════════════════════════════════════════════════
   yearbook.js — 📦 학년도 마감 · 영구 보존 파일 (v1.5)
   · 지금 학년도의 출결 · 시간표·진도 · 일지 · 체크리스트 · 평가 ·
     학생정보 · 상담 · 하교를 **HTML 파일 하나**로 묶는다.
   · 파일 안에 기록(JSON)과 열람 화면(HTML·CSS·JS)이 모두 들어 있어
     인터넷·앱·서버 없이 브라우저에서 그대로 열린다.
   · 손글씨 필기는 좌표(0~1)로 들어 있어 보존 파일에서도 그려진다.
   ══════════════════════════════════════════════════════════════ */
import { S, Y, students, evalLevelsOf, evalLevelsFor } from './store.js';
import { APP_VERSION } from './runtime.js';
import { esc, todayISO, WEEKDAYS } from './util.js';

const ATT_KO = { present: '출석', absent: '결석', late: '지각', early: '조퇴', field: '체험학습' };

function slimStrokes(arr) {
  if (!Array.isArray(arr) || !arr.length) return null;
  return arr.map(s => ({
    t: s.tool === 'highlighter' ? 'h' : 'p', c: s.color || '#2b2b2b', w: Math.round((s.w || 0.004) * 1000) / 1000,
    p: (s.points || []).map(pt => [Math.round(pt[0] * 1000) / 1000, Math.round(pt[1] * 1000) / 1000]),
  }));
}

export function yearbookFileName() {
  const cls = String(S.settings.className || '학급').replace(/[\\/:*?"<>|\s]/g, '');
  return `학급일지-${S.year}-${cls}-보존.html`;
}

export function yearbookData() {
  const y = Y();
  const levels = evalLevelsOf();
  const days = Object.keys(y.days || {}).sort().map(d => {
    const day = y.days[d];
    const periods = (day.periods || []).map(p => ({
      no: p.no, subject: p.subject || '', start: p.start || '', end: p.end || '',
      page: p.page || '', progress: p.progress || '', strokes: slimStrokes(p.strokes),
    })).filter(p => p.subject || p.page || p.progress || p.strokes);
    return {
      date: d,
      attendance: day.attendance || {},
      docs: day.docs || {},
      notice: day.notice || '',
      memo: (day.memo2 && day.memo2.text) || (day.memo && day.memo.text) || '',
      memoStrokes: slimStrokes(day.memo2 && day.memo2.strokes),
      lifeNotes: (day.lifeNotes || []).map(n => ({ at: String(n.at || '').slice(0, 16), text: n.text || '', studentId: n.studentId || '' })),
      todos: day.todos || [],
      periods,
    };
  }).filter(d => d.periods.length || d.memo || d.memoStrokes || d.lifeNotes.length || d.notice || Object.keys(d.attendance).length || Object.keys(d.docs).length);

  return {
    meta: {
      app: '우리 반 학급일지', version: APP_VERSION, builtAt: new Date().toISOString(), builtDay: todayISO(),
      year: S.year, className: S.settings.className || '', schoolName: (S.settings.school && S.settings.school.schoolName) || S.settings.schoolName || '',
      teacherName: S.settings.teacherName || '', baseWorkdays: Number(S.settings.baseWorkdays) || 15,
    },
    students: (y.students || []).map(s => ({
      id: s.id, num: s.num, name: s.name, gender: s.gender || '', birth: s.birth || '',
      allergies: s.allergies || [], note: s.note || '',
    })),
    timetable: (S.settings.timetable && S.settings.timetable[S.year]) || {},
    holidays: (S.settings.holidays && S.settings.holidays[S.year]) || [],
    vacations: (S.settings.vacations && S.settings.vacations[S.year]) || [],
    days,
    checkTabs: (y.checkTabs || []).map(t => ({ id: t.id, name: t.name })),
    checklists: (y.checklists || []).map(c => ({ id: c.id, tabId: c.tabId, title: c.title, due: c.due || '', mode: c.mode || 'cycle', cells: c.cells || {} })),
    levels,
    evals: (y.evals || []).map(e => ({ id: e.id, term: e.term || '2', type: e.type || '단원', subject: e.subject || '', date: e.date || '', title: e.title || '', mode: e.mode === 'record' ? 'record' : 'level', scale: e.scale || '', total: e.total || 100, levels: evalLevelsFor(e), criteria: e.criteria || null, students: e.students || {} })),
    counsel: (y.counsel || []).map(c => ({ id: c.id, studentId: c.studentId, date: c.date || '', kind: c.kind || '', summary: c.summary || '', body: c.body || '', next: c.next || '' })),
    leave: { leave: y.leave || {}, subjects: y.leaveSubjects || {}, oldSubject: y.leaveSubject || {}, programs: y.afterPrograms || {}, days: y.leaveDays || {}, subjDays: y.leaveSubjectDays || {} },
    infos: (y.infos || []).map(i => ({ label: i.label || '', value: i.value || '', note: i.note || '' })),
  };
}

export function buildYearbookHTML() {
  const data = yearbookData();
  const json = JSON.stringify(data).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g, ' ');
  const m = data.meta;
  const title = `${m.className || '우리 반'} · ${m.year}학년도 학급일지`;
  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} — 영구 보존</title>
<style>
  :root{--ink:#232a2e;--ink2:#4b565c;--ink3:#7b878d;--line:#e3ddd1;--paper:#fbf8f2;--card:#fff;--acc:#2f7d5a;--acc2:#e8f2ec;--amber:#b7791f;--amber2:#fdf3e2;--blue:#2f6fb0;--blue2:#eaf1f9;--coral:#bb4a3c;--coral2:#fbeae7}
  *{box-sizing:border-box}
  body{margin:0;background:var(--paper);color:var(--ink);font-family:-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Malgun Gothic','맑은 고딕',sans-serif;line-height:1.5;-webkit-text-size-adjust:100%}
  header{background:linear-gradient(135deg,#2f7d5a,#256245);color:#fff;padding:20px 26px 16px}
  header .tag{display:inline-block;font-size:11px;font-weight:800;letter-spacing:.06em;background:rgba(255,255,255,.18);border:1px solid rgba(255,255,255,.35);border-radius:99px;padding:2px 9px;margin-bottom:8px}
  header h1{margin:0;font-size:21px;letter-spacing:-.02em}
  header .sub{margin-top:5px;font-size:12.5px;opacity:.92}
  nav{position:sticky;top:0;z-index:9;display:flex;gap:2px;overflow-x:auto;background:#fff;border-bottom:1px solid var(--line);padding:6px 18px;box-shadow:0 2px 10px -8px rgba(0,0,0,.5)}
  nav button{flex:0 0 auto;height:32px;padding:0 13px;border:0;border-radius:9px;background:transparent;color:var(--ink2);font:inherit;font-size:13px;font-weight:700;cursor:pointer}
  nav button.on{background:var(--acc);color:#fff}
  nav button:hover:not(.on){background:#f1ede4}
  main{max-width:1180px;margin:0 auto;padding:16px 18px 60px}
  section{display:none}
  section.on{display:block}
  h2{font-size:15px;margin:0 0 10px;display:flex;align-items:center;gap:8px}
  h2 .n{font-size:11px;font-weight:800;color:var(--acc);background:var(--acc2);border:1px solid #cfe4d7;border-radius:6px;padding:1px 6px}
  .card{background:var(--card);border:1px solid var(--line);border-radius:13px;padding:14px 16px;margin-bottom:12px;box-shadow:0 1px 2px rgba(30,30,30,.04)}
  .card h3{margin:0 0 8px;font-size:13.5px}
  .row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
  .push{margin-left:auto}
  .small{font-size:11.5px;color:var(--ink3)}
  .stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:9px}
  .stat{background:#faf7f1;border:1px solid var(--line);border-radius:11px;padding:9px 11px}
  .stat b{display:block;font-size:20px;letter-spacing:-.02em}
  .stat span{font-size:11px;color:var(--ink3);font-weight:700}
  table{width:100%;border-collapse:collapse;font-size:12px}
  th,td{border-bottom:1px solid #efeae0;padding:5px 7px;text-align:left;vertical-align:top}
  th{background:#f7f3ec;font-size:11px;color:var(--ink2);font-weight:800;position:sticky;top:0}
  td.c,th.c{text-align:center}
  .tblwrap{overflow:auto;max-height:70vh;border:1px solid var(--line);border-radius:10px}
  .pill{display:inline-block;font-size:11px;font-weight:800;border-radius:6px;padding:1px 6px;background:#f1ede4;color:var(--ink2);border:1px solid var(--line)}
  .pill.g{background:var(--acc2);color:var(--acc);border-color:#cfe4d7}
  .pill.b{background:var(--blue2);color:var(--blue);border-color:#d3e2f1}
  .pill.a{background:var(--amber2);color:var(--amber);border-color:#f0dfc0}
  .pill.r{background:var(--coral2);color:var(--coral);border-color:#f2d2cd}
  .chips{display:flex;gap:4px;flex-wrap:wrap}
  .chips i{font-style:normal;font-size:11.5px;font-weight:700;background:#f6f2ea;border:1px dashed #d9cbb4;color:var(--ink2);border-radius:6px;padding:0 6px}
  .day{border:1px solid var(--line);border-radius:11px;margin-bottom:9px;overflow:hidden}
  .day-hd{display:flex;gap:8px;align-items:center;background:#f7f3ec;padding:6px 11px;font-weight:800;font-size:12.5px;cursor:pointer}
  .day-bd{padding:9px 12px}
  .per{display:grid;grid-template-columns:44px minmax(0,1fr) auto;gap:8px;align-items:start;padding:5px 0;border-bottom:1px dashed #efeae0}
  .per:last-child{border-bottom:0}
  .per .no{font-size:10.5px;font-weight:800;color:var(--ink3)}
  .per .sj{font-weight:700;font-size:12.5px}
  .per .pg{font-size:11.5px;color:var(--ink2)}
  .per .pr{font-size:12px;color:var(--ink2);margin-top:1px;white-space:pre-wrap}
  .per .tm{font-size:10.5px;color:var(--ink3);white-space:nowrap}
  canvas.pad{width:100%;max-width:560px;height:74px;background:#fffdf8;border:1px solid #ece5d8;border-radius:7px;margin-top:4px}
  .life{font-size:12px;margin:3px 0}
  .life b{color:var(--acc)}
  .memo{white-space:pre-wrap;font-size:12.5px;background:#fbf8f0;border:1px solid #efe7d7;border-radius:8px;padding:7px 9px;margin-top:5px}
  .evb{display:inline-flex;align-items:center;justify-content:center;min-width:22px;height:20px;border-radius:6px;font-weight:800;font-size:12px;padding:0 5px;border:1px solid}
  .evb.very{background:#2f7d5a;color:#fff;border-color:#2f7d5a}
  .evb.well{background:#2f6fb0;color:#fff;border-color:#2f6fb0}
  .evb.normal{background:#b7791f;color:#fff;border-color:#b7791f}
  .evb.effort{background:#bb4a3c;color:#fff;border-color:#bb4a3c}
  .stu{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:9px}
  .stucard{border:1px solid var(--line);border-radius:11px;padding:9px 11px;background:#fff}
  .stucard b{font-size:13px}
  .stucard .meta{font-size:11px;color:var(--ink3);margin-top:1px}
  .foot{margin-top:18px;font-size:11px;color:var(--ink3);text-align:center}
  .btn{height:30px;padding:0 12px;border-radius:8px;border:1px solid var(--line);background:#fff;font:inherit;font-size:12px;font-weight:700;cursor:pointer}
  .btn:hover{background:#f6f2ea}
  .empty{padding:18px;text-align:center;color:var(--ink3);font-size:12px}
  @media print{nav{display:none}header{background:#fff;color:#000;border-bottom:1px solid #000}section{display:block!important}section+section{margin-top:14px;page-break-before:always}.day-bd{display:block!important}}
</style>
</head>
<body>
<header>
  <span class="tag">영구 보존 · 인터넷 없이 열림</span>
  <h1>${esc(title)}</h1>
  <div class="sub">${esc(m.schoolName || '')}${m.schoolName ? ' · ' : ''}담임 ${esc(m.teacherName || '—')} · 만든 날 ${esc(m.builtDay)} · 학급일지 v${esc(m.version)}</div>
</header>
<nav id="tabs"></nav>
<main id="main"></main>
<div class="foot">이 파일은 학급일지 v1.5의 ‘학년도 마감 · 영구 보존’으로 만들어졌습니다. 기록은 파일 안에 들어 있어, 이 파일 하나만 있으면 언제든 그대로 볼 수 있습니다.</div>
<script type="application/json" id="yb">${json}</script>
<script>
(function(){
  var D = JSON.parse(document.getElementById('yb').textContent);
  var STUD = {}; D.students.forEach(function(s){ STUD[s.id] = s; });
  var ATTKO = ${JSON.stringify(ATT_KO)};
  var LV = {}; D.levels.forEach(function(l,i){ LV[l.id] = l; });
  function esc(s){ return String(s==null?'':s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  function md(d){ return d ? (Number(d.slice(5,7))+'/'+Number(d.slice(8,10))) : ''; }
  function wd(d){ if(!d) return ''; var w=['일','월','화','수','목','금','토'][new Date(d+'T00:00:00').getDay()]; return w; }
  function stuName(id){ return (STUD[id] && STUD[id].name) || '—'; }
  function stuNum(id){ return STUD[id] ? STUD[id].num : 99; }
  function lvMark(id){ return (LV[id] && LV[id].mark) || ''; }
  function lvKo(id){ return (LV[id] && LV[id].ko) || ''; }
  var $ = function(t, c){ var e=document.createElement(t); if(c) e.innerHTML=c; return e; };

  /* ───── 요약 ───── */
  function sumCounts(){
    var c = {present:0,absent:0,late:0,early:0,field:0};
    D.days.forEach(function(d){ Object.keys(d.attendance).forEach(function(sid){ var st=(d.attendance[sid]||{}).status; if(st && c[st]!=null) c[st]++; }); });
    return c;
  }
  function renderSummary(){
    var att = sumCounts();
    var daysWith = D.days.filter(function(d){ return d.periods.length; }).length;
    var recCount = D.evals.filter(function(e){ return e.mode==='record'; }).length;
    var h = '<h2><span class="n">1</span>학년도 요약</h2>';
    h += '<div class="card"><div class="stats">'
      + stat(D.students.length, '학생')
      + stat(daysWith, '기록 있는 수업일')
      + stat(D.checklists.length, '체크리스트 항목')
      + stat(D.evals.length, '평가')
      + stat(D.counsel.length, '상담 기록')
      + '</div></div>';
    h += '<div class="card"><h3>출결 누계</h3><div class="stats">'
      + stat(att.present, '출석')
      + stat(att.absent, '결석')
      + stat(att.late, '지각')
      + stat(att.early, '조퇴')
      + stat(att.field, '체험학습')
      + '</div><div class="small" style="margin-top:8px">학생별 누계는 [출결] 탭에서 볼 수 있습니다.</div></div>';
    h += '<div class="card"><h3>평가 단계 (이 학년도)</h3><div class="chips">'
      + D.levels.map(function(l){ return '<i class="evb '+l.id+'">'+esc(l.mark)+' '+esc(l.ko)+'</i>'; }).join('')
      + '</div><div class="small" style="margin-top:6px">평가 ' + D.evals.length + '건 중 기록형 ' + recCount + '건</div></div>';
    if (D.holidays.length || D.vacations.length) {
      h += '<div class="card"><h3>공휴일 · 방학</h3>'
        + (D.holidays.length ? '<div class="small" style="margin-bottom:4px">공휴일</div><div class="chips">'+D.holidays.map(function(x){ return '<i>'+esc(x.date)+' '+esc(x.name||'')+'</i>'; }).join('')+'</div>' : '')
        + (D.vacations.length ? '<div class="small" style="margin:9px 0 4px">방학</div><div class="chips">'+D.vacations.map(function(v){ return '<i>'+esc(v.from)+'~'+esc(v.to)+' '+esc(v.label||'')+'</i>'; }).join('')+'</div>' : '')
        + '</div>';
    }
    return h;
  }
  function stat(n, l){ return '<div class="stat"><b>'+esc(n)+'</b><span>'+esc(l)+'</span></div>'; }

  /* ───── 출결 ───── */
  function renderAtt(){
    var h = '<h2><span class="n">2</span>출결</h2>';
    var per = {}; D.students.forEach(function(s){ per[s.id] = {present:0,absent:0,late:0,early:0,field:0}; });
    D.days.forEach(function(d){ Object.keys(d.attendance).forEach(function(sid){ if(!per[sid]) per[sid]={present:0,absent:0,late:0,early:0,field:0}; var st=(d.attendance[sid]||{}).status; if(st&&per[sid][st]!=null) per[sid][st]++; }); });
    h += '<div class="card"><h3>학생별 누계</h3><div class="tblwrap"><table><thead><tr><th class="c">번호</th><th>이름</th><th class="c">출석</th><th class="c">결석</th><th class="c">지각</th><th class="c">조퇴</th><th class="c">체험학습</th></tr></thead><tbody>';
    D.students.slice().sort(function(a,b){return a.num-b.num;}).forEach(function(s){ var p=per[s.id]||{}; h += '<tr><td class="c">'+s.num+'</td><td>'+esc(s.name)+'</td><td class="c">'+p.present+'</td><td class="c">'+p.absent+'</td><td class="c">'+p.late+'</td><td class="c">'+p.early+'</td><td class="c">'+p.field+'</td></tr>'; });
    h += '</tbody></table></div></div>';
    var rows = [];
    D.days.forEach(function(d){ Object.keys(d.attendance).forEach(function(sid){ var a=d.attendance[sid]||{}; if(!a.status || a.status==='present') return; rows.push({date:d.date, sid:sid, st:a.status, why:a.why||a.note||''}); }); });
    rows.sort(function(a,b){ return b.date.localeCompare(a.date); });
    h += '<div class="card"><h3>날짜별 출결 기록 <span class="small">('+rows.length+'건)</span></h3>';
    h += rows.length ? '<div class="tblwrap"><table><thead><tr><th>날짜</th><th>요일</th><th>학생</th><th>구분</th><th>사유</th></tr></thead><tbody>'
      + rows.map(function(r){ return '<tr><td>'+esc(r.date)+'</td><td>'+wd(r.date)+'</td><td>'+esc(stuName(r.sid))+'</td><td><span class="pill '+(r.st==='absent'?'r':r.st==='field'?'b':'a')+'">'+esc(ATTKO[r.st]||r.st)+'</span></td><td>'+esc(r.why)+'</td></tr>'; }).join('')
      + '</tbody></table></div>' : '<div class="empty">출석하지 않은 날이 없습니다</div>';
    h += '</div>';
    var docs = [];
    D.days.forEach(function(d){ Object.keys(d.docs||{}).forEach(function(sid){ if(d.docs[sid]) docs.push({date:d.date, sid:sid, v:d.docs[sid]}); }); });
    if (docs.length) {
      h += '<div class="card"><h3>서류 제출 기록</h3><div class="chips">'+docs.sort(function(a,b){return b.date.localeCompare(a.date);}).slice(0,200).map(function(x){ return '<i>'+md(x.date)+' '+esc(stuName(x.sid))+' '+esc(typeof x.v==='string'?x.v:'제출')+'</i>'; }).join('')+'</div></div>';
    }
    return h;
  }

  /* ───── 시간표 · 진도 ───── */
  function renderTT(){
    var h = '<h2><span class="n">3</span>시간표 · 진도</h2>';
    h += '<div class="card"><h3>요일별 기본 시간표</h3><div class="tblwrap"><table><thead><tr><th>요일</th><th>시간표</th></tr></thead><tbody>';
    ${JSON.stringify(WEEKDAYS)}.forEach(function(w){
      var arr = D.timetable[w.key] || [];
      h += '<tr><td style="white-space:nowrap">'+w.ko+'</td><td>'+(arr.length ? arr.map(function(p){ return '<span class="pill">'+p.no+'. '+esc(p.subject||'—')+' <span class="small">'+esc(p.start||'')+'~'+esc(p.end||'')+'</span></span>'; }).join(' ') : '<span class="small">없음</span>')+'</td></tr>';
    });
    h += '</tbody></table></div></div>';
    var rows = [];
    D.days.forEach(function(d){ d.periods.forEach(function(p){ if(!p.progress && !p.page) return; rows.push({date:d.date, p:p}); }); });
    rows.sort(function(a,b){ return b.date.localeCompare(a.date); });
    h += '<div class="card"><h3>날짜별 진도 <span class="small">('+rows.length+'건)</span></h3>';
    h += rows.length ? '<div class="tblwrap"><table><thead><tr><th>날짜</th><th class="c">교시</th><th>과목</th><th>쪽수</th><th>진도</th></tr></thead><tbody>'
      + rows.map(function(r){ return '<tr><td style="white-space:nowrap">'+esc(md(r.date))+' '+wd(r.date)+'</td><td class="c">'+esc(r.p.no)+'</td><td>'+esc(r.p.subject||'—')+'</td><td>'+esc(r.p.page||'')+'</td><td>'+esc(r.p.progress||'')+'</td></tr>'; }).join('')
      + '</tbody></table></div>' : '<div class="empty">적어 둔 진도가 없습니다</div>';
    h += '</div>';
    return h;
  }

  /* ───── 일지 ───── */
  function renderDays(){
    var h = '<h2><span class="n">4</span>일지 <span class="small">'+D.days.length+'일</span></h2>';
    if (!D.days.length) return h + '<div class="card"><div class="empty">기록된 일지가 없습니다</div></div>';
    D.days.slice().sort(function(a,b){ return b.date.localeCompare(a.date); }).forEach(function(d){
      h += '<div class="day"><div class="day-hd" data-toggle><span>'+esc(d.date)+'</span><span class="pill">'+wd(d.date)+'</span>'
        + (d.periods.length ? '<span class="small">'+d.periods.length+'교시</span>' : '')
        + (d.lifeNotes.length ? '<span class="pill g">생활 '+d.lifeNotes.length+'</span>' : '')
        + (d.memo ? '<span class="pill b">메모</span>' : '')
        + '</div><div class="day-bd">';
      if (d.notice) h += '<div class="memo"><b>공지</b> — '+esc(d.notice)+'</div>';
      d.periods.forEach(function(p){
        h += '<div class="per"><span class="no">'+esc(p.no)+'교시</span><div><div class="sj">'+esc(p.subject||'—')+'</div>'
          + (p.progress ? '<div class="pr">'+esc(p.progress)+'</div>' : '')
          + (p.strokes ? '<canvas class="pad" data-strokes="'+esc(JSON.stringify(p.strokes))+'"></canvas>' : '')
          + '</div><span class="tm">'+esc(p.start||'')+(p.page?'<br>'+esc(p.page):'')+'</span></div>';
      });
      if (d.memo || d.memoStrokes) {
        h += '<div style="margin-top:7px"><span class="pill">그 날 메모</span>' + (d.memo ? '<div class="memo">'+esc(d.memo)+'</div>' : '')
          + (d.memoStrokes ? '<canvas class="pad" data-strokes="'+esc(JSON.stringify(d.memoStrokes))+'"></canvas>' : '') + '</div>';
      }
      if (d.lifeNotes.length) {
        h += '<div style="margin-top:7px"><span class="pill g">생활 메모</span>'
          + d.lifeNotes.map(function(n){ return '<div class="life">'+(n.at?'<b>'+esc(n.at.slice(11))+'</b> ':'')+(n.studentId?'<span class="pill">'+esc(stuName(n.studentId))+'</span> ':'')+esc(n.text)+'</div>'; }).join('') + '</div>';
      }
      h += '</div></div>';
    });
    return h;
  }

  /* ───── 체크리스트 ───── */
  function renderChecks(){
    var h = '<h2><span class="n">5</span>체크리스트</h2>';
    if (!D.checklists.length) return h + '<div class="card"><div class="empty">체크리스트 항목이 없습니다</div></div>';
    var tabs = {}; D.checkTabs.forEach(function(t){ tabs[t.id] = t.name; });
    var groups = {};
    D.checklists.forEach(function(c){ var k = c.tabId || '(탭 없음)'; (groups[k] = groups[k] || []).push(c); });
    Object.keys(groups).forEach(function(k){
      h += '<div class="card"><h3>'+esc(tabs[k] || (k==='(탭 없음)'?'기타':'탭'))+'</h3>';
      groups[k].forEach(function(c){
        var rec = c.mode === 'text' || c.mode === 'score';
        var cells = c.cells || {};
        if (rec) {
          var vals = D.students.filter(function(s){ return String(cells[s.id]||'').trim() !== ''; });
          h += '<div style="margin-bottom:10px"><b>'+esc(c.title)+'</b> <span class="pill '+(c.mode==='score'?'b':'a')+'">'+(c.mode==='score'?'점수':'기록')+'</span>'
            + (c.due?' <span class="pill">'+esc(c.due)+' 마감</span>':'')
            + '<div class="small" style="margin-top:3px">기록 '+vals.length+'/'+D.students.length+'명</div>'
            + (vals.length ? '<div class="chips" style="margin-top:4px">'+vals.map(function(s){ return '<i>'+esc(s.name)+' '+esc(cells[s.id])+'</i>'; }).join('')+'</div>' : '')
            + '</div>';
          return;
        }
        var done = [], na = [], miss = [];
        D.students.forEach(function(s){ var v = cells[s.id]; if(v==='done') done.push(s.name); else if(v==='na') na.push(s.name); else miss.push(s.name); });
        h += '<div style="margin-bottom:10px"><b>'+esc(c.title)+'</b>'
          + (c.due?' <span class="pill">'+esc(c.due)+' 마감</span>':'')
          + '<div class="small" style="margin-top:3px">완료 '+done.length+' · 해당없음 '+na.length+' · 미완료 '+miss.length+'</div>'
          + (miss.length ? '<div class="chips" style="margin-top:3px"><span class="pill r">미완료</span>'+miss.map(function(n){ return '<i>'+esc(n)+'</i>'; }).join('')+'</div>' : '')
          + (na.length ? '<div class="chips" style="margin-top:3px"><span class="pill b">해당없음</span>'+na.map(function(n){ return '<i>'+esc(n)+'</i>'; }).join('')+'</div>' : '')
          + '</div>';
      });
      h += '</div>';
    });
    return h;
  }

  /* ───── 평가 ───── */
  function renderEvals(){
    var h = '<h2><span class="n">6</span>평가</h2>';
    if (!D.evals.length) return h + '<div class="card"><div class="empty">평가 기록이 없습니다</div></div>';
    var list = D.evals.slice().sort(function(a,b){ return String(b.date).localeCompare(String(a.date)); });
    list.forEach(function(e){
      var rec = e.mode === 'record';
      var sco = e.scale === 'score';
      var lvls = (e.levels && e.levels.length) ? e.levels : [];
      var lvMap = {}; lvls.forEach(function(l){ lvMap[l.id] = l; });
      var modeLabel = rec ? ' <span class="pill b">기록형</span>' : sco ? ' <span class="pill g">점수형</span>' : (e.scale === '3' ? ' <span class="pill g">3단계 상·중·하</span>' : ' <span class="pill g">'+lvls.length+'단계</span>');
      h += '<div class="card"><h3>'+esc(e.title)+' <span class="pill">'+esc(e.subject)+' · '+esc(e.type==='수행'?'수행평가':'단원평가')+' · '+esc(md(e.date))+' · '+(e.term)+'학기</span>'
        + modeLabel+'</h3>';
      if (rec) {
        var got = D.students.filter(function(s){ var v=e.students[s.id]||{}; return String(v.record||'').trim()!==''; });
        h += '<div class="small" style="margin-bottom:6px">기록 '+got.length+'/'+D.students.length+'명</div>'
          + '<div class="tblwrap"><table><thead><tr><th class="c">번호</th><th>이름</th><th>기록</th></tr></thead><tbody>'
          + D.students.slice().sort(function(a,b){return a.num-b.num;}).map(function(s){ var v=e.students[s.id]||{}; return '<tr><td class="c">'+s.num+'</td><td>'+esc(s.name)+'</td><td style="white-space:pre-wrap">'+esc(v.record||'')+'</td></tr>'; }).join('')
          + '</tbody></table></div>';
      } else if (sco) {
        var sumS=0, nS=0;
        D.students.forEach(function(s){ var v=e.students[s.id]||{}; if(v.score!=null&&v.score!==''){ sumS+=Number(v.score); nS++; } });
        h += '<div class="chips" style="margin-bottom:6px">'+(nS?'<span class="pill">평균 '+Math.round(sumS/nS*10)/10+' / '+e.total+'</span>':'<span class="pill">점수 없음</span>')+'</div>'
          + '<div class="tblwrap"><table><thead><tr><th class="c">번호</th><th>이름</th><th class="c">점수</th></tr></thead><tbody>'
          + D.students.slice().sort(function(a,b){return a.num-b.num;}).map(function(s){ var v=e.students[s.id]||{}; return '<tr><td class="c">'+s.num+'</td><td>'+esc(s.name)+'</td><td class="c">'+esc(v.score==null?'':v.score)+'</td></tr>'; }).join('')
          + '</tbody></table></div>';
      } else {
        var cnt = {}; lvls.forEach(function(l){ cnt[l.id]=0; });
        var sum=0, n=0;
        D.students.forEach(function(s){ var v=e.students[s.id]||{}; if(v.level&&cnt[v.level]!=null) cnt[v.level]++; if(v.score!=null&&v.score!==''){ sum+=Number(v.score); n++; } });
        h += '<div class="chips" style="margin-bottom:6px">'+lvls.map(function(l){ return '<i class="evb '+l.id+'">'+esc(l.mark)+' '+cnt[l.id]+'</i>'; }).join('')
          + (n?'<span class="pill">평균 '+Math.round(sum/n*10)/10+' / '+e.total+'</span>':'')+'</div>';
        if (e.criteria) {
          var cr = Object.keys(e.criteria).map(function(k){ return '<div class="small"><b>'+esc(k)+'</b> '+esc(e.criteria[k])+'</div>'; }).join('');
          if (cr) h += '<div style="margin-bottom:6px">'+cr+'</div>';
        }
        h += '<div class="tblwrap"><table><thead><tr><th class="c">번호</th><th>이름</th><th class="c">단계</th><th class="c">점수</th></tr></thead><tbody>'
          + D.students.slice().sort(function(a,b){return a.num-b.num;}).map(function(s){ var v=e.students[s.id]||{}; return '<tr><td class="c">'+s.num+'</td><td>'+esc(s.name)+'</td><td class="c">'+(v.level&&lvMap[v.level]?'<span class="evb '+v.level+'">'+esc(lvMap[v.level].mark)+'</span>':'')+'</td><td class="c">'+esc(v.score==null?'':v.score)+'</td></tr>'; }).join('')
          + '</tbody></table></div>';
      }
      h += '</div>';
    });
    return h;
  }

  /* ───── 학생정보 ───── */
  function renderStudents(){
    var h = '<h2><span class="n">7</span>학생정보 <span class="small">'+D.students.length+'명</span></h2>';
    if (!D.students.length) return h + '<div class="card"><div class="empty">학생 명단이 없습니다</div></div>';
    var notes = {}; D.days.forEach(function(d){ d.lifeNotes.forEach(function(n){ if(n.studentId) (notes[n.studentId]=notes[n.studentId]||[]).push({at:n.at, text:n.text}); }); });
    var counsel = {}; D.counsel.forEach(function(c){ (counsel[c.studentId]=counsel[c.studentId]||[]).push(c); });
    h += '<div class="stu">';
    D.students.slice().sort(function(a,b){return a.num-b.num;}).forEach(function(s){
      h += '<div class="stucard"><b>'+s.num+'. '+esc(s.name)+'</b><div class="meta">'+esc(s.gender||'')+(s.birth?' · '+esc(s.birth):'')+'</div>'
        + (s.allergies.length ? '<div class="small" style="margin-top:3px">알레르기: '+s.allergies.map(esc).join(', ')+'</div>' : '')
        + (s.note ? '<div class="small" style="margin-top:3px">'+esc(s.note)+'</div>' : '')
        + (notes[s.id] ? '<div class="small" style="margin-top:4px"><b>생활</b> '+notes[s.id].slice(-3).map(function(n){ return esc(n.text); }).join(' / ')+'</div>' : '')
        + (counsel[s.id] ? '<div class="small" style="margin-top:3px"><b>상담</b> '+counsel[s.id].length+'건</div>' : '')
        + '</div>';
    });
    h += '</div>';
    return h;
  }

  /* ───── 상담 ───── */
  function renderCounsel(){
    var h = '<h2><span class="n">8</span>상담 <span class="small">'+D.counsel.length+'건</span></h2>';
    if (!D.counsel.length) return h + '<div class="card"><div class="empty">상담 기록이 없습니다</div></div>';
    D.counsel.slice().sort(function(a,b){ return String(b.date).localeCompare(String(a.date)); }).forEach(function(c){
      h += '<div class="card"><h3>'+esc(stuName(c.studentId))+' <span class="pill">'+esc(c.date)+'</span>'+(c.kind?' <span class="pill b">'+esc(c.kind)+'</span>':'')+'</h3>'
        + (c.summary?'<div style="font-weight:700;font-size:12.5px">'+esc(c.summary)+'</div>':'')
        + (c.body?'<div class="memo">'+esc(c.body)+'</div>':'')
        + (c.next?'<div class="small" style="margin-top:5px">다음: '+esc(c.next)+'</div>':'')
        + '</div>';
    });
    return h;
  }

  /* ───── 하교 ───── */
  function renderLeave(){
    var h = '<h2><span class="n">9</span>하교 · 방과후</h2>';
    var Q = [1,2,3,4], QN = {1:'1분기 (3–5월)',2:'2분기 (6–8월)',3:'3분기 (9–11월)',4:'4분기 (12–2월)'};
    var WD = ['월','화','수','목','금'];
    var TAG = {care:'돌봄교실',neul:'늘봄교실',after:'방과후교실',gate:'정문'};
    var any = false;
    Q.forEach(function(q){
      var dd = (D.leave.days||{})[String(q)] || null;       // v1.7.9 — 요일별
      var sd = (D.leave.subjDays||{})[String(q)] || null;
      if (dd) {
        WD.forEach(function(w){
          var map = dd[w] || {};
          var subj = (sd && sd[w]) || {};
          var rows = D.students.filter(function(s){ return (map[s.id]||[]).length || (subj[s.id]||[]).length; });
          if (!rows.length) return;
          any = true;
          h += '<div class="card"><h3>'+QN[q]+' · '+w+'요일</h3><div class="tblwrap"><table><thead><tr><th class="c">번호</th><th>이름</th><th>하교</th><th>방과후 과목</th></tr></thead><tbody>';
          rows.sort(function(a,b){return a.num-b.num;}).forEach(function(s){
            var lab = (map[s.id]||[]).length ? (map[s.id]||[]).map(function(p){ return TAG[p]||p; }).join(' + ') : '정문';
            h += '<tr><td class="c">'+s.num+'</td><td>'+esc(s.name)+'</td><td>'+esc(lab)+'</td><td>'+esc((subj[s.id]||[]).join(', '))+'</td></tr>';
          });
          h += '</tbody></table></div></div>';
        });
        return;
      }
      var map = (D.leave.leave||{})[String(q)] || {};
      var subj = (D.leave.subjects||{})[String(q)] || {};
      var old = (D.leave.oldSubject||{})[String(q)] || {};
      var rows = D.students.filter(function(s){ return map[s.id] || subj[s.id] || old[s.id]; });
      if (!rows.length) return;
      any = true;
      h += '<div class="card"><h3>'+QN[q]+'</h3><div class="tblwrap"><table><thead><tr><th class="c">번호</th><th>이름</th><th>하교</th><th>방과후 과목</th></tr></thead><tbody>';
      rows.sort(function(a,b){return a.num-b.num;}).forEach(function(s){
        var dest = map[s.id] || 'gate';
        var dko = TAG[dest] || dest;
        var subs = (subj[s.id]||[]).concat(old[s.id]?[old[s.id]]:[]);
        h += '<tr><td class="c">'+s.num+'</td><td>'+esc(s.name)+'</td><td>'+esc(dko)+'</td><td>'+esc(subs.join(', '))+'</td></tr>';
      });
      h += '</tbody></table></div></div>';
    });
    var progs = Object.keys(D.leave.programs||{});
    if (progs.length) {
      h += '<div class="card"><h3>방과후 과목 정보</h3><div class="tblwrap"><table><thead><tr><th>과목</th><th>교실</th><th>시간</th><th>강사</th></tr></thead><tbody>'
        + progs.map(function(n){ var p=D.leave.programs[n]||{}; return '<tr><td>'+esc(n)+'</td><td>'+esc(p.room||'')+'</td><td>'+esc(p.time||'')+'</td><td>'+esc(p.teacher||'')+'</td></tr>'; }).join('')
        + '</tbody></table></div></div>';
    }
    if (!any && !progs.length) h += '<div class="card"><div class="empty">하교·방과후 기록이 없습니다</div></div>';
    return h;
  }

  /* ───── 탭 · 그리기 ───── */
  var TABS = [
    ['요약', renderSummary], ['출결', renderAtt], ['시간표·진도', renderTT], ['일지', renderDays],
    ['체크리스트', renderChecks], ['평가', renderEvals], ['학생정보', renderStudents], ['상담', renderCounsel], ['하교', renderLeave]
  ];
  var nav = document.getElementById('tabs'), main = document.getElementById('main');
  TABS.forEach(function(t, i){
    var b = document.createElement('button');
    b.textContent = t[0] + (i===3 ? ' ('+D.days.length+')' : '');
    b.onclick = function(){ show(i); };
    nav.appendChild(b);
  });
  function show(i){
    nav.querySelectorAll('button').forEach(function(b, k){ b.classList.toggle('on', k===i); });
    main.innerHTML = TABS[i][1]();
    main.querySelectorAll('[data-toggle]').forEach(function(hd){
      hd.onclick = function(){ var bd = hd.nextElementSibling; if(bd) bd.style.display = bd.style.display === 'none' ? '' : 'none'; };
    });
    drawPads();
    window.scrollTo(0,0);
  }
  function drawPads(){
    main.querySelectorAll('canvas[data-strokes]').forEach(function(cv){
      var strokes;
      try { strokes = JSON.parse(cv.getAttribute('data-strokes')); } catch(e){ return; }
      var w = cv.clientWidth || 560; var hgt = 74;
      var dpr = window.devicePixelRatio || 1;
      cv.width = w * dpr; cv.height = hgt * dpr;
      cv.style.height = hgt + 'px';
      var ctx = cv.getContext('2d');
      ctx.scale(dpr, dpr);
      strokes.forEach(function(s){
        if(!s.p || !s.p.length) return;
        ctx.strokeStyle = s.c || '#2b2b2b';
        ctx.fillStyle = s.c || '#2b2b2b';
        ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.lineWidth = Math.max(1.2, (s.w || .004) * w) * (s.t === 'h' ? 2 : 1);
        ctx.globalAlpha = s.t === 'h' ? .4 : 1;
        if (s.p.length === 1) { ctx.beginPath(); ctx.arc(s.p[0][0]*w, s.p[0][1]*hgt, ctx.lineWidth/2, 0, Math.PI*2); ctx.fill(); ctx.globalAlpha = 1; return; }
        ctx.beginPath(); ctx.moveTo(s.p[0][0]*w, s.p[0][1]*hgt);
        for (var i=1;i<s.p.length-1;i++){ var a=s.p[i], b=s.p[i+1]; ctx.quadraticCurveTo(a[0]*w, a[1]*hgt, (a[0]+b[0])/2*w, (a[1]+b[1])/2*hgt); }
        var last=s.p[s.p.length-1]; ctx.lineTo(last[0]*w, last[1]*hgt); ctx.stroke(); ctx.globalAlpha = 1;
      });
    });
  }
  show(0);
})();
</script>
</body>
</html>`;
}
