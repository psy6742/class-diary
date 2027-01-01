/* ══════════════════════════════════════════════════════════════
   views/students.js — ⑥ 학생정보 (v1.4 · 옛 명렬표)
   · 방과후·돌봄 기입은 빼고, 하교 배정은 '하교' 페이지에서
   v1.7.8 — 연락처 확장: 보호자1 · 보호자2(★ 주 연락처) · 학생 연락처 · 본교 형제
     · 엑셀 붙여넣기: 표 한 번에 붙여넣고 → 미리보기 각 열의 역할을 드롭다운으로 지정
       (머리글 줄 자동 매핑 · 빈 성별 칸은 윗줄 값으로 자동 채움)
   ══════════════════════════════════════════════════════════════ */
import {
  S, Y, students, studentById, addStudent, nextStudentNum, touch, flushNow, ALLERGENS,
  leaveOf, leavePlacesOf, leaveCountDest, wdKoOf, quarterOf, LEAVE_DESTS, normalizeStudent
} from '../store.js';
import { app } from '../runtime.js';
import { esc, uid, WEEKDAYS, wdName, todayISO, shortMD } from '../util.js';
import { openModal, toast, onClick, confirmDlg, copyText } from '../ui.js';
import { PenPad, PEN_COLORS } from '../pen.js';
import { openBundlePicker } from './bundle.js';
import { openBehaviorDraft } from '../behavior.js';
import { readXlsx, readHwpx, readXls } from '../sheet-reader.js';

/* ───────── v1.7.8 — 보호자 · 연락처 도우미 ───────── */
function phoneOf(s) {
  return {
    p1: String(s.guardian1Phone || s.guardianPhone || '').trim(),
    p2: String(s.guardian2Phone || '').trim(),
    st: String(s.studentPhone || '').trim(),
  };
}
function priGuardian(s) {
  return (s.primaryGuardian === '2' && String(s.guardian2Phone || '').trim()) ? '2' : '1';
}
function relOf(s, n) {
  if (n === 1) return String(s.guardian1Relation || s.guardianRelation || '모').trim() || '모';
  return String(s.guardian2Relation || '').trim() || '보호자2';
}
function contactCellHTML(s) {
  const { p1, p2, st } = phoneOf(s);
  const pri = priGuardian(s);
  const lines = [];
  lines.push(`<div class="phline ${pri === '1' && p1 ? 'pri' : ''}"><span class="phwho">${esc(relOf(s, 1))}</span><span class="phno ${p1 ? '' : 'mut'}">${esc(p1 || '—')}</span>${pri === '1' && p1 ? '<span class="star" title="주 연락처">★</span>' : ''}</div>`);
  if (p2 || s.guardian2Relation) {
    lines.push(`<div class="phline ${pri === '2' && p2 ? 'pri' : ''}"><span class="phwho">${esc(relOf(s, 2))}</span><span class="phno ${p2 ? '' : 'mut'}">${esc(p2 || '—')}</span>${pri === '2' && p2 ? '<span class="star" title="주 연락처">★</span>' : ''}</div>`);
  }
  if (st) lines.push(`<div class="phline stu"><span class="phwho">학생</span><span class="phno">${esc(st)}</span></div>`);
  return lines.join('');
}

export function renderStudents(root) {
  const list = students();
  if (!app.rosterId || !studentById(app.rosterId)) app.rosterId = list.length ? list[0].id : null;
  const boys = list.filter(s => s.gender === '남').length;
  const girls = list.filter(s => s.gender === '여').length;
  root.innerHTML = `
    <div class="view">
      <div class="daybar">
        <div class="datetitle">👥 ${list.length}명 <span class="wd">남 ${boys} · 여 ${girls}</span> <span class="wd">번호순</span></div>
        <div class="push"></div>
        <button class="btn sm soft" data-paste="1">📋 엑셀 붙여넣기</button>
        <button class="btn sm soft" data-pastefile="1" title=".xlsx · .xls · .csv · .hwpx 파일로 학생 명단을 바로 불러옵니다 (기기 안에서만)">📂 파일 불러오기</button>
        <button class="btn sm mint" data-bundle="1" title="고른 학생을 1명당 A4 1장으로 모아 봅니다">📋 모아보기</button>
        <button class="btn sm dark" data-replace="1">🔁 학생정보 교체</button>
        <button class="btn sm primary" data-add="1">+ 학생 추가</button>
      </div>
      <div class="grid-roster">
        <section class="card">
          <div class="card-hd"><h2>👥 ${esc(S.settings.className || '우리 반')} 학생정보</h2>
            <span class="sub">이름을 누르면 상세가 열립니다 · 칸을 눌러 바로 고치기</span></div>
          <div class="card-bd tight">
            ${tableHTML(list)}
          </div>
        </section>
        ${profileCard(app.rosterId)}
      </div>
    </div>`;
  wire(root);
  mountProfilePad(root);
}

function noteTags(note) {
  if (!note) return '';
  return String(note).split(/[,·/]/).map(t => t.trim()).filter(Boolean)
    .map(t => `<span class="tag warn">${esc(t)}</span>`).join(' ');
}

function allergyTags(s) {
  return (s.allergies || []).map(a => `<span class="tag allergy">${esc(a)}</span>`).join(' ');
}

function tableHTML(list) {
  if (!list.length) {
    return `<div style="padding:30px 16px;text-align:center">
      <div style="font-size:30px">📋</div>
      <div style="font-weight:700;margin-top:8px;font-size:14px">아직 학생이 없습니다</div>
      <div class="small" style="margin-top:6px;line-height:1.6">엑셀에서 명단을 복사해 붙여넣으면 번호·성별·이름·생일·연락처·본교 형제가 한 번에 들어갑니다.</div>
      <div class="row" style="justify-content:center;margin-top:14px">
        <button class="btn primary" data-paste="1">📋 엑셀 붙여넣기</button>
        <button class="btn soft" data-pastefile="1">📂 파일 불러오기</button>
        <button class="btn soft" data-add="1">＋ 학생 추가</button>
      </div>
    </div>`;
  }
  return `<div class="tablewrap">
    <table class="t roster-table">
      <thead><tr>
        <th class="num">번호</th><th>이름</th><th>생일</th>
        <th>알레르기 · 특이사항</th><th>연락처</th><th>본교 형제</th><th style="width:36px">우유</th>
      </tr></thead>
      <tbody>
        ${list.map(s => `<tr class="${s.id === app.rosterId ? 'sel' : ''}" data-stu="${s.id}">
          <td class="num">${s.num}</td>
          <td class="nm"><span class="g ${s.gender === '여' ? 'f' : 'm'}">${esc(s.gender || '')}</span><b>${esc(s.name)}</b></td>
          <td class="mut">${esc(s.birth || '—')}</td>
          <td class="note">${allergyTags(s)} ${s.note ? noteTags(s.note) : (s.allergies || []).length ? '' : '<span class="mut">—</span>'}</td>
          <td class="phones">${contactCellHTML(s)}</td>
          <td class="sib ${s.siblings ? '' : 'mut'}">${esc(s.siblings || '—')}</td>
          <td style="text-align:center">${s.milk ? '✓' : '<span class="mut">×</span>'}</td>
        </tr>`).join('')}
      </tbody>
    </table>
  </div>`;
}

function contactSectionHTML(s) {
  const { p1, p2, st } = phoneOf(s);
  const pri = priGuardian(s);
  const row = (n) => {
    const rel = relOf(s, n);
    const phone = n === 1 ? p1 : p2;
    if (n === 2 && !phone && !s.guardian2Relation) return '';
    const prime = pri === String(n) && !!phone;
    return `<div class="gcitem gcrow ${prime ? 'prime' : ''}" data-grow="${n}">
      <span class="tm">${esc(rel)}</span>
      <div class="gcmain">
        <div class="ti">${phone ? esc(phone) : '<span class="mut">연락처 없음</span>'}${prime ? ' <span class="pri-badge">★ 주 연락처</span>' : ''}</div>
        <div class="ds">
          ${phone ? `<a href="tel:${esc(phone)}">전화 걸기</a>` : ''}
          ${phone && !prime ? `${phone ? ' · ' : ''}<button type="button" class="linkbtn" data-setprimary="${n}">★ 주 연락처로</button>` : ''}
        </div>
      </div>
      ${phone ? `<button type="button" class="gccopy" data-copyphone="${n}" title="번호 복사" aria-label="${esc(rel)} 연락처 복사">📋</button>` : ''}
    </div>`;
  };
  const hasAny = p1 || p2 || st || s.siblings || s.guardian2Relation;
  return `<div class="k" style="font-size:9.5px;font-weight:700;color:var(--t-tx4);margin-top:12px">보호자 · 연락처</div>
    <div class="stucont" id="stuContacts">
      ${row(1)}
      ${row(2)}
      ${st ? `<div class="gcitem gcrow stuline"><span class="tm">학생</span><div class="gcmain"><div class="ti">${esc(st)}</div><div class="ds"><a href="tel:${esc(st)}">전화 걸기</a></div></div><button type="button" class="gccopy" data-copyphone="student" title="번호 복사" aria-label="학생 연락처 복사">📋</button></div>` : ''}
      ${s.siblings ? `<div class="gcitem gcrow sibline"><span class="tm">형제</span><div class="gcmain"><div class="ti">${esc(s.siblings)}</div><div class="ds">본교 형제·자매</div></div></div>` : ''}
      ${!hasAny ? '<div class="small" style="padding:4px 0">등록된 연락처가 없습니다 · [✏️ 수정]에서 넣을 수 있어요</div>' : ''}
    </div>`;
}

function profileCard(id) {
  const s = studentById(id);
  if (!s) return `<section class="card"><div class="card-bd"><div class="empty">학생을 선택하면 상세가 보입니다</div></div></section>`;
  const counsel = (Y().counsel || []).filter(c => c.studentId === s.id).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const q = quarterOf(todayISO());
  const wd = wdKoOf(todayISO()) || '월';
  const places = leavePlacesOf(s.id, q, wd);
  const dest = LEAVE_DESTS.find(d => d.id === leaveCountDest(places)) || LEAVE_DESTS[0];
  const destLabel = places.length ? places.map(p => (LEAVE_DESTS.find(d => d.id === p) || {}).ko || '').filter(Boolean).join(' · ') : '정문';
  const destIcons = places.length ? places.map(p => (LEAVE_DESTS.find(d => d.id === p) || {}).icon || '').filter(Boolean).join(' ') : '🚪';
  return `<section class="card">
    <div class="profile-hd">
      <div class="big">${esc(String(s.name || '?').slice(0, 1))}</div>
      <div class="who"><b>${esc(s.name)}</b>
        <span>${esc(s.birth || '')} · ${esc(s.gender || '')} · ${s.num}번${s.milk ? ' · 우유' : ''}</span></div>
      <span class="sub" style="margin-left:auto;font-size:10px;color:var(--t-tx4);font-weight:600">상담 ${counsel.length}건</span>
    </div>
    <div class="card-bd">
      <div class="row" style="gap:6px">
        <button class="btn sm soft" data-edit="${s.id}">✏️ 수정</button>
        <button class="btn sm soft" data-counsel="${s.id}">💬 상담 기록</button>
        <button class="btn sm danger" data-del="${s.id}" style="margin-left:auto">삭제</button>
      </div>
      <div class="kv">
        <div class="box"><div class="k">${q}분기 ${esc(wd)}요일 하교</div><div class="v">${esc(destLabel)}</div></div>
        <div class="box"><div class="k">우유 급식</div><div class="v">${s.milk ? '신청' : '미신청'}</div></div>
      </div>
      <div class="k" style="font-size:10px;font-weight:700;color:var(--t-tx4);margin-top:10px">알레르기 · 건강</div>
      <div class="chips" style="margin-top:5px">${(s.allergies || []).length ? allergyTags(s) : ''} ${s.note ? noteTags(s.note) : ((s.allergies || []).length ? '' : '<span class="small">적어 둔 특이사항이 없습니다</span>')}</div>

      ${contactSectionHTML(s)}

      ${S.settings.leaveEnabled === false ? '' : `<div class="k" style="font-size:9.5px;font-weight:700;color:var(--t-tx4);margin-top:12px">🚸 하교 배정 <span class="tag" style="margin-left:4px">하교 페이지에서 요일별로</span></div>
      <button class="btn sm soft block" data-goleave="1" style="margin-top:5px">${q}분기 ${esc(wd)} · ${destIcons} ${esc(destLabel)} — 하교 페이지에서 바꾸기 →</button>`}

      <div class="k namerow">
        <span class="nr-t">✏️ 누가기록 <span class="tag">생활 메모 연동</span></span>
        <span class="push"></span>
        <span id="stuPadSaved"></span>
        <button type="button" class="btn sm soft bddraftbtn" data-bddraft="${s.id}" title="누가기록으로 행동발달 초안 만들기">✨ 행동발달 초안</button>
      </div>
      <div class="stumemos" id="stuMemos">
        ${(s.lifeMemos || []).length ? s.lifeMemos.slice().sort((a, b) => String(b.at).localeCompare(String(a.at))).map(m => {
    const at = new Date(m.at);
    const stamp = isNaN(at.getTime()) ? '' : `${at.getMonth() + 1}/${at.getDate()} ${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
    return `<div class="stumemo"><span class="st">${stamp}</span><span class="sx">${esc(m.text)}</span><button class="sdel" data-delmemom="${esc(m.id)}" title="지우기">✕</button></div>`;
  }).join('') : '<div class="small" style="padding:4px 0">생활 메모에 이 학생 이름을 넣어 기록하면 여기에도 쌓입니다</div>'}
      </div>
      <div class="mini-pad"><canvas id="stuPad"></canvas></div>
      <div class="small" style="margin-top:6px">건강·가정 정보는 담임만 열람 · 상담기록과 따로 보관됩니다.</div>
    </div>
  </section>`;
}

function parseAfterSchool(text) {
  const out = {};
  if (!text) return out;
  const t = String(text);
  // '월·수 영어' 처럼 요일이 묶인 경우를 먼저 본다
  const group = t.match(/([월화수목금](?:\s*[·,\/]\s*[월화수목금])+)\s*([가-힣A-Za-z0-9]+)/);
  if (group) {
    const subject = group[2];
    group[1].split(/[·,\/]/).map(x => x.trim()).filter(Boolean).forEach(d => {
      const w = WEEKDAYS.find(x => x.ko === d);
      if (w) out[w.key] = subject;
    });
  }
  WEEKDAYS.forEach(w => {
    if (out[w.key]) return;
    const m = t.match(new RegExp(w.ko + '\\s*[·,]?\\s*([가-힣A-Za-z0-9]+)'));
    if (m && !/^[월화수목금]$/.test(m[1])) out[w.key] = m[1];
  });
  return out;
}

function mountProfilePad(root) {
  const canvas = root.querySelector('#stuPad');
  const s = studentById(app.rosterId);
  if (!canvas || !s) return;
  const pad = new PenPad(canvas, {
    strokes: s.memo || [],
    color: PEN_COLORS[1],
    onChange: strokes => {
      s.memo = strokes;
      const lbl = root.querySelector('#stuPadSaved');
      if (lbl) lbl.textContent = '저장됨';
      touch({ silent: true });
    }
  });
  app.onCleanup(() => pad.destroy());
}

function wire(root) {
  onClick(root, '[data-stu]', (e, tr) => {
    app.rosterId = tr.dataset.stu;
    app.render();
  });
  onClick(root, '[data-add]', () => openStudentForm(null));
  onClick(root, '[data-edit]', (e, b) => openStudentForm(studentById(b.dataset.edit)));
  onClick(root, '[data-copyphone]', async (e, b) => {
    e.stopPropagation();
    const s = studentById(app.rosterId);
    if (!s) return;
    const { p1, p2, st } = phoneOf(s);
    const k = b.dataset.copyphone;
    const val = k === 'student' ? st : k === '2' ? p2 : p1;
    if (!val) { toast('복사할 연락처가 없습니다', 'err'); return; }
    const ok = await copyText(val);
    toast(ok ? `연락처를 복사했습니다 · ${val}` : '복사하지 못했습니다', ok ? 'ok' : 'err');
  });
  onClick(root, '[data-setprimary]', (e, b) => {
    e.stopPropagation();
    const s = studentById(app.rosterId);
    if (!s) return;
    s.primaryGuardian = b.dataset.setprimary === '2' ? '2' : '1';
    normalizeStudent(s);
    touch();
    toast('★ 주 연락처를 바꿨어요');
  });
  onClick(root, '[data-delmemom]', (e, b) => {
    e.stopPropagation();
    const s = studentById(app.rosterId);
    if (!s) return;
    s.lifeMemos = (s.lifeMemos || []).filter(m => m.id !== b.dataset.delmemom);
    touch();
    toast('학생 메모를 지웠습니다');
  });
  onClick(root, '[data-bddraft]', (e, b) => { e.stopPropagation(); openBehaviorDraft(b.dataset.bddraft); });
  onClick(root, '[data-paste]', () => openPaste(false));
  /* v1.8.2 — 파일 불러오기 버튼은 ‘학생 명단 불러오기’ 팝업만 먼저 연다 (파일 선택창과 팝업이 동시에 뜨지 않게) */
  onClick(root, '[data-pastefile]', () => openPaste(false));
  onClick(root, '[data-bundle]', () => openBundlePicker());
  onClick(root, '[data-replace]', async () => {
    if (!students().length) return openPaste(true);
    const ok = await confirmDlg('지금 학생정보를 모두 지우고 새로 넣을까요?<br><span style="color:var(--t-coral-tx)">학생별 상담·체크·평가 기록도 함께 정리됩니다.</span>', { title: '학생정보 교체', ok: '교체하기', danger: true });
    if (ok) openPaste(true);
  });
  onClick(root, '[data-goleave]', () => { app.leaveQ = quarterOf(todayISO()); app.leaveWd = wdKoOf(todayISO()) || '월'; app.go('leave'); });
  onClick(root, '[data-del]', async (e, b) => {
    const s = studentById(b.dataset.del);
    if (!s) return;
    if (!(await confirmDlg(`<b>${esc(s.name)}</b> 학생을 학생정보에서 지울까요?`, { ok: '삭제', danger: true }))) return;
    const y = Y();
    y.students = y.students.filter(x => x.id !== s.id);
    y.counsel = (y.counsel || []).filter(c => c.studentId !== s.id);
    (y.checklists || []).forEach(c => { if (c.cells) delete c.cells[s.id]; });
    app.rosterId = y.students[0] ? y.students[0].id : null;
    touch(); toast('학생을 지웠습니다');
  });
  onClick(root, '[data-counsel]', (e, b) => {
    app.go('counsel');
    setTimeout(async () => {
      const mod = await import('./counsel.js');
      mod.openCounselForm(null, { studentId: b.dataset.counsel });
    }, 60);
  });
}

/* ───────── 학생 추가·수정 (v1.7.8 — 보호자1·2 · ★ 주 연락처 · 학생 연락처 · 본교 형제) ───────── */
export function openStudentForm(stu) {
  const isNew = !stu;
  if (stu) normalizeStudent(stu);
  const s = stu || {
    num: nextStudentNum(), gender: '남', name: '', birth: '', note: '',
    guardian1Relation: '모', guardian1Phone: '', guardian2Relation: '', guardian2Phone: '',
    primaryGuardian: '1', studentPhone: '', siblings: '', milk: true, allergies: [],
  };
  const rels = ['모', '부', '조모', '조부', '기타'];
  const relSelect = (id, cur, allowEmpty) => {
    const list = allowEmpty ? ['', ...rels] : rels.slice();
    if (cur && !list.includes(cur)) list.push(cur);
    return `<select id="${id}">${list.map(v => `<option value="${esc(v)}" ${String(cur || '') === v ? 'selected' : ''}>${v ? esc(v) : '관계 (선택)'}</option>`).join('')}</select>`;
  };
  const pri = (s.primaryGuardian === '2' && String(s.guardian2Phone || '').trim()) ? '2' : '1';
  const body = `
    <div class="frow three">
      <div class="field"><label>번호</label><input type="number" id="f-num" value="${s.num}" min="1"></div>
      <div class="field"><label>이름</label><input type="text" id="f-name" value="${esc(s.name)}" placeholder="홍길동"></div>
      <div class="field"><label>성별</label><select id="f-gender">
        <option value="남" ${s.gender === '남' ? 'selected' : ''}>남</option>
        <option value="여" ${s.gender === '여' ? 'selected' : ''}>여</option>
      </select></div>
    </div>
    <div class="frow three">
      <div class="field"><label>생일</label><input type="text" id="f-birth" value="${esc(s.birth || '')}" placeholder="03.14"></div>
      <div class="field"><label>학생 연락처</label><input type="text" id="f-sphone" value="${esc(s.studentPhone || '')}" placeholder="010-0000-0000" autocomplete="off"></div>
      <div class="field"><label>본교 형제·자매</label><input type="text" id="f-sib" value="${esc(s.siblings || '')}" placeholder="예: 1-3 강하린(여동생)"></div>
    </div>
    <div class="gpair">
      <div class="gbox">
        <div class="gbox-hd"><b>보호자 1</b>
          <label class="pripick"><input type="radio" name="f-primary" value="1" ${pri === '1' ? 'checked' : ''}> ★ 주 연락처</label>
        </div>
        <div class="frow">
          <div class="field"><label>관계</label>${relSelect('f-rel1', s.guardian1Relation || '모', false)}</div>
          <div class="field"><label>연락처</label><input type="text" id="f-phone1" value="${esc(s.guardian1Phone || '')}" placeholder="010-0000-0000" autocomplete="off"></div>
        </div>
      </div>
      <div class="gbox">
        <div class="gbox-hd"><b>보호자 2</b>
          <label class="pripick"><input type="radio" name="f-primary" value="2" ${pri === '2' ? 'checked' : ''}> ★ 주 연락처</label>
        </div>
        <div class="frow">
          <div class="field"><label>관계</label>${relSelect('f-rel2', s.guardian2Relation || '', true)}</div>
          <div class="field"><label>연락처</label><input type="text" id="f-phone2" value="${esc(s.guardian2Phone || '')}" placeholder="010-0000-0000 (선택)" autocomplete="off"></div>
        </div>
      </div>
    </div>
    <div class="field"><label>알레르기 · 특이사항</label><input type="text" id="f-note" value="${esc(s.note || '')}" placeholder="예: 천식, 아토피"></div>
    <div class="field"><label>급식 알레르기 항목 <span class="tag" style="margin-left:4px">급식 탭·점심 줄에 표시</span></label>
      <div class="alpick">
        ${ALLERGENS.map(a => `<label class="alck ${(s.allergies || []).includes(a.name) ? 'on' : ''}"><input type="checkbox" name="f-al" value="${esc(a.name)}" ${(s.allergies || []).includes(a.name) ? 'checked' : ''}>${esc(a.name)}</label>`).join('')}
      </div>
      <div class="hint">학생이 먹지 못하는 것만 골라 두세요. 같은 항목이 든 날은 급식 탭과 오늘 일지 점심 줄에 이름이 나옵니다.</div>
    </div>
    <label class="checkline"><input type="checkbox" id="f-milk" ${s.milk ? 'checked' : ''}> 우유 급식 신청</label>`;
  openModal({
    title: isNew ? '학생 추가' : '학생 정보 수정', sub: isNew ? '' : `${s.num}번 ${s.name}`,
    body, size: 'wide',
    footer: `<button class="btn soft" data-a="cancel">취소</button><div class="push"><button class="btn primary" data-a="save">저장</button></div>`,
    onMount: ({ el, close }) => {
      el.querySelector('[data-a=cancel]').onclick = close;
      el.querySelector('[data-a=save]').onclick = () => {
        const name = el.querySelector('#f-name').value.trim();
        if (!name) { toast('이름을 적어 주세요', 'err'); return; }
        const g1Rel = el.querySelector('#f-rel1').value || '모';
        const g1Phone = el.querySelector('#f-phone1').value.trim();
        const g2Rel = el.querySelector('#f-rel2').value;
        const g2Phone = el.querySelector('#f-phone2').value.trim();
        let primary = (el.querySelector('input[name=f-primary]:checked') || {}).value === '2' ? '2' : '1';
        if (primary === '2' && !g2Phone) primary = '1';          // 보호자2 연락처가 없으면 보호자1이 주 연락처
        const data = {
          num: Number(el.querySelector('#f-num').value) || nextStudentNum(),
          name,
          gender: el.querySelector('#f-gender').value,
          birth: el.querySelector('#f-birth').value.trim(),
          studentPhone: el.querySelector('#f-sphone').value.trim(),
          siblings: el.querySelector('#f-sib').value.trim(),
          guardian1Relation: g1Rel, guardian1Phone: g1Phone,
          guardian2Relation: g2Rel, guardian2Phone: g2Phone,
          primaryGuardian: primary,
          guardianRelation: g1Rel, guardianPhone: g1Phone,      // 하위 호환 — 옛 필드와 동기
          note: el.querySelector('#f-note').value.trim(),
          allergies: [...el.querySelectorAll('input[name=f-al]:checked')].map(x => x.value),
          milk: el.querySelector('#f-milk').checked,
        };
        if (isNew) {
          const created = addStudent(data);
          app.rosterId = created.id;
        } else {
          Object.assign(s, data);
          normalizeStudent(s);
        }
        touch(); close();
        toast(isNew ? '학생을 추가했습니다' : '저장했습니다', 'ok');
      };
    }
  });
}

/* ══════════════════════════════════════════════════════════════
   엑셀 붙여넣기 (v1.7.8)
   · 표 전체를 한 번에 붙여넣고 → 실제 표 미리보기의 각 열 머리 위 <select>로 역할 지정
   · 머리글 줄이 있으면 자동 추천 매핑 · 없어도 값으로 추정
   · 성별 칸이 비어 있으면(병합 셀) 윗줄 값으로 자동 채움 (기본 ON)
   ══════════════════════════════════════════════════════════════ */
const PASTE_ROLE_DEFS = [
  ['skip', '건너뛰기'], ['num', '번호'], ['name', '이름'], ['gender', '성별'], ['birth', '생일'],
  ['note', '알레르기/특이사항'], ['studentPhone', '학생 연락처'],
  ['g1Rel', '보호자1 관계'], ['g1Phone', '보호자1 연락처'],
  ['g2Rel', '보호자2 관계'], ['g2Phone', '보호자2 연락처'],
  ['siblings', '본교 형제'], ['milk', '우유'],
];

function roleFromHeader(h) {
  const t = String(h || '').replace(/\s+/g, '');
  if (!t) return '';
  const isPhone = /(연락|전화|휴대|폰|tel|phone)/i.test(t) || (/(학생|본인|보호자|학부모|부모|어머니|아버지)/.test(t) && /번호/.test(t));
  const isRel = /관계|호칭/.test(t);
  if (/학생|본인/.test(t) && isPhone) return 'studentPhone';
  if (/(보호자|학부모|부모|가족|어머니|아버지|엄마|아빠)/.test(t)) {
    const n2 = /2|둘|두번|두번째/.test(t);
    if (isPhone) return n2 ? 'g2Phone' : 'g1Phone';
    if (isRel) return n2 ? 'g2Rel' : 'g1Rel';
  }
  if (isPhone) {
    if (/2/.test(t)) return 'g2Phone';
    return 'g1Phone';
  }
  if (isRel) return /2/.test(t) ? 'g2Rel' : 'g1Rel';
  if (/형제|자매|동생|언니|오빠|누나/.test(t)) return 'siblings';
  if (/우유/.test(t)) return 'milk';
  if (/생일|생년|출생/.test(t)) return 'birth';
  if (/성별|남녀/.test(t)) return 'gender';
  if (/알레르기|특이|비고|주의|건강|기타/.test(t)) return 'note';
  if (/번호|연번/.test(t)) return 'num';
  if (/이름|성명/.test(t)) return 'name';
  return '';
}

function detectHeaderRow(rows) {
  for (let i = 0; i < Math.min(rows.length, 12); i++) {
    const r = rows[i] || [];
    const nonEmpty = r.filter(c => String(c || '').trim() !== '').length;
    if (nonEmpty < 2) continue;
    const roles = new Set();
    let matched = 0;
    r.forEach(c => { const role = roleFromHeader(c); if (role) { matched++; roles.add(role); } });
    if (matched >= 2 && roles.size >= 2) return i;
  }
  return -1;
}

function autoMapHeader(headerRow, cols) {
  const map = new Array(cols).fill('skip');
  const used = new Set();
  for (let i = 0; i < cols; i++) {
    let role = roleFromHeader(headerRow[i]);
    if (!role || role === 'skip') continue;
    if (used.has(role)) {
      if (role === 'g1Phone' && !used.has('g2Phone')) role = 'g2Phone';
      else if (role === 'g1Rel' && !used.has('g2Rel')) role = 'g2Rel';
      else continue;
    }
    map[i] = role; used.add(role);
  }
  return map;
}

function autoMapData(rows, cols) {
  const map = new Array(cols).fill('skip');
  const used = new Set();
  const colVals = i => rows.map(r => String(r[i] || '').trim()).filter(Boolean);
  const every = (vals, re) => vals.length > 0 && vals.every(v => re.test(v));
  const mostly = (vals, re, k = 0.7) => vals.length > 0 && vals.filter(v => re.test(v)).length >= Math.ceil(vals.length * k);

  /* 1차 — 값 모양이 뚜렷한 열 (성별·번호·생일·연락처·관계·우유·형제) */
  for (let i = 0; i < cols; i++) {
    const vals = colVals(i);
    if (!vals.length) continue;
    let role = '';
    if (!used.has('gender') && every(vals, /^(남|여|남자|여자|남아|여아|M|F)$/i)) role = 'gender';
    else if (!used.has('num') && every(vals, /^\d{1,3}$/) && vals.every(v => Number(v) <= 200)) role = 'num';
    else if (!used.has('birth') && mostly(vals, /(\d{1,2}\s*[./-]\s*\d{1,2}|\d{4}[-.]\d{1,2}[-.]\d{1,2}|\d{1,2}월\s*\d{1,2}일)/, 0.8)) role = 'birth';
    else if (mostly(vals, /^(?:\+?82[-. ]?)?0?\d{1,2}[-. )]*\d{3,4}[-. ]?\d{4}$/, 0.7)) {
      for (const k of ['g1Phone', 'g2Phone', 'studentPhone']) if (!used.has(k)) { role = k; break; }
    } else if (every(vals, /^(모|부|조모|조부|부모|친척|기타)$/)) {
      if (!used.has('g1Rel')) role = 'g1Rel'; else if (!used.has('g2Rel')) role = 'g2Rel';
    } else if (!used.has('milk') && every(vals, /^(o|O|✓|✔|V|v|신청|y|Y|1|x|X|×|-|미신청|n|N|0)$/) && vals.some(v => /^(o|O|✓|✔|V|v|신청|y|Y|1|x|X|×|-|미신청|n|N|0)$/.test(v))) role = 'milk';
    else if (!used.has('siblings') && mostly(vals, /(형|동생|오빠|언니|누나|자매)/, 0.5)) role = 'siblings';
    if (role) { map[i] = role; used.add(role); }
  }
  /* 2차 — 이름 (2~4글자 한글) · 3차 — 남은 글자 열은 알레르기/특이사항 */
  if (!used.has('name')) {
    for (let i = 0; i < cols; i++) {
      if (map[i] !== 'skip') continue;
      const vals = colVals(i);
      if (every(vals, /^[가-힣]{2,4}$/)) { map[i] = 'name'; used.add('name'); break; }
    }
  }
  for (let i = 0; i < cols; i++) {
    if (map[i] !== 'skip') continue;
    const vals = colVals(i);
    if (!vals.length) continue;
    if (!used.has('note') && mostly(vals, /[가-힣a-zA-Z]/, 0.5)) { map[i] = 'note'; used.add('note'); }
  }
  return map;
}

function splitPasteRows(text) {
  const raw = String(text || '').replace(/\r\n?/g, '\n');
  const lines = raw.split('\n').filter(l => l.trim() !== '');
  if (!lines.length) return { rows: [] };
  const tabN = (lines[0].match(/\t/g) || []).length;
  const commaN = (lines[0].match(/,/g) || []).length;
  /* 탭(엑셀·한셀 복사) 구분 우선 */
  const delim = tabN > 0 ? '\t' : (commaN > 0 ? ',' : '');
  const splitLine = l => {
    if (!delim) return [l.trim()];
    if (delim === '\t') return l.split('\t').map(c => c.trim());
    const out = []; let cur = ''; let inQ = false;
    for (let i = 0; i < l.length; i++) {
      const ch = l[i];
      if (inQ) {
        if (ch === '"') { if (l[i + 1] === '"') { cur += '"'; i++; } else inQ = false; }
        else cur += ch;
      } else if (ch === '"') inQ = true;
      else if (ch === ',') { out.push(cur.trim()); cur = ''; }
      else cur += ch;
    }
    out.push(cur.trim());
    return out;
  };
  const rows = lines.map(splitLine);
  const cols = rows.reduce((m, r) => Math.max(m, r.length), 0);
  rows.forEach(r => { while (r.length < cols) r.push(''); });
  return { rows };
}

function applyGenderFill(dataRows, map) {
  const gCol = map.indexOf('gender');
  if (gCol < 0) return dataRows;
  let last = '';
  dataRows.forEach(r => {
    const v = normGender(r[gCol]);
    if (v) last = v;
    else if (!String(r[gCol] || '').trim() && last) r[gCol] = last;   // 병합된 성별 칸 → 윗줄 값
  });
  return dataRows;
}

function objectsFromMapped(dataRows, map) {
  const roleIdx = role => map.indexOf(role);
  const cell = (r, role) => { const i = roleIdx(role); return i >= 0 ? String(r[i] || '').trim() : ''; };
  const out = [];
  dataRows.forEach(r => {
    const name = cell(r, 'name');
    if (!name) return;
    const o = { name };
    const ns = cell(r, 'num'); if (/^\d+$/.test(ns)) o.num = Number(ns);
    const g = normGender(cell(r, 'gender')); if (g) o.gender = g;
    const birth = cell(r, 'birth'); if (birth) o.birth = birth;
    const note = cell(r, 'note'); if (note) o.note = note;
    const sp = cell(r, 'studentPhone'); if (sp) o.studentPhone = sp;
    const sib = cell(r, 'siblings'); if (sib) o.siblings = sib;
    const g1r = cell(r, 'g1Rel'); if (g1r) o.guardian1Relation = g1r;
    const g1p = cell(r, 'g1Phone'); if (g1p) o.guardian1Phone = g1p;
    const g2r = cell(r, 'g2Rel'); if (g2r) o.guardian2Relation = g2r;
    const g2p = cell(r, 'g2Phone'); if (g2p) o.guardian2Phone = g2p;
    if (roleIdx('milk') >= 0) o.milk = normMilk(cell(r, 'milk'));
    out.push(o);
  });
  return out;
}

export function openPaste(replaceMode, opts = {}) {
  const body = `
    <div class="pst-drop" id="pstDrop">
      <button type="button" class="btn sm primary" id="pstFileBtn">📂 파일 불러오기</button>
      <span class="small">.xlsx · .xls · .csv · .hwpx 파일을 여기에 끌어다 놓거나 눌러서 고르세요 — 파일은 기기 안에서만 읽습니다</span>
      <input type="file" id="pstFile" hidden>
    </div>
    <div class="field">
      <label>또는 엑셀·한셀에서 복사한 학생 명단을 그대로 붙여넣으세요</label>
      <textarea id="pasteArea" rows="6" placeholder="번호	성별	이름	생일	알레르기	보호자1 연락처	보호자2 연락처	학생 연락처	본교 형제	우유"></textarea>
      <div class="hint">표 전체를 <b>딱 한 번</b> 그대로 복사해 붙여넣으세요 — 아래 <b>실제 표 미리보기</b>에서 열마다 역할을 드롭다운으로 바꿀 수 있어요.<br>머리글 줄(번호/이름 …)이 있으면 자동으로 추천하고, 없어도 값으로 추정합니다. 탭(엑셀·한셀) 구분 우선. 이름만 있어도 넣을 수 있고, 방과후·돌봄은 [하교 페이지]에서 분기별로 정합니다.</div>
    </div>
    <div class="row" style="flex-wrap:wrap;gap:6px 14px">
      <label class="checkline" style="margin:0"><input type="checkbox" id="keepMemo" checked> 이미 있는 학생의 메모·상담은 남기기</label>
    </div>
    <div id="preview" class="pst-preview" style="margin-top:10px"></div>`;
  openModal({
    title: replaceMode ? '학생정보 교체' : '학생 명단 불러오기', sub: replaceMode ? '지금 학생정보를 지우고 새로 넣습니다 — 파일 · 엑셀 붙여넣기 모두 가능' : '파일(.xlsx · .xls · .csv · .hwpx) 또는 엑셀 붙여넣기 · 빈 칸은 그대로 둡니다',
    body, size: 'wide',
    footer: `<button class="btn soft" data-a="cancel">취소</button><div class="push"><button class="btn primary" data-a="apply">${replaceMode ? '교체하기' : '넣기'}</button></div>`,
    onMount: ({ el, close }) => {
      const ta = el.querySelector('#pasteArea');
      const pv = el.querySelector('#preview');
      let grid = [];            // 붙여넣은 전체 표 (2D)
      let headIdx = -1;         // 머리글 줄 위치 (-1 없음)
      let fillGender = true;    // 빈 성별 칸은 윗줄 값으로 채우기
      let mapping = [];         // 열별 역할

      const dataRowsOf = () => {
        const base = (headIdx >= 0 ? grid.slice(headIdx + 1) : grid).map(r => r.slice());
        return fillGender ? applyGenderFill(base, mapping) : base;
      };
      const sampleCell = (rows, i) => {
        for (const r of rows) { const v = String(r[i] || '').trim(); if (v) return v; }
        return '';
      };

      const renderPreview = () => {
        if (!grid.length) { pv.innerHTML = '<div class="small">붙여넣으면 실제 표 미리보기와 열 지정 드롭다운이 나옵니다.</div>'; return; }
        const cols = grid[0].length;
        const headerCells = headIdx >= 0 ? grid[headIdx] : null;
        const dataRows = dataRowsOf();
        const nameCol = mapping.indexOf('name');
        const validName = dataRows.filter(r => nameCol >= 0 && String(r[nameCol] || '').trim()).length;
        const prevWrap = pv.querySelector('.pstwrap');
        const sc = prevWrap ? [prevWrap.scrollTop, prevWrap.scrollLeft] : [0, 0];
        pv.innerHTML = `
          <div class="pst-head">
            <div class="pst-info">표 <b>${dataRows.length}줄</b> · 이름 인식 <b>${validName}명</b>${nameCol < 0 ? ' <span class="coral">— 「이름」 열을 골라 주세요</span>' : ''}</div>
            <label class="checkline"><input type="checkbox" id="pstHeader" ${headIdx >= 0 ? 'checked' : ''}> 머리글 줄 건너뛰기</label>
            <label class="checkline"><input type="checkbox" id="pstFillGender" ${fillGender ? 'checked' : ''}> 빈 성별 칸은 윗줄 값으로 채우기</label>
          </div>
          <div class="tablewrap pstwrap" style="max-height:300px"><table class="t pstable">
            <thead><tr>
              ${Array.from({ length: cols }, (_, i) => `<th class="pst-th">
                <select class="colrole" data-colrole="${i}" aria-label="${i + 1}열 역할">
                  ${PASTE_ROLE_DEFS.map(([v, l]) => `<option value="${v}" ${mapping[i] === v ? 'selected' : ''}>${l}</option>`).join('')}
                </select>
                <div class="colsample">${headerCells && String(headerCells[i] || '').trim() ? `📋 ${esc(headerCells[i])}` : `예: ${esc(sampleCell(dataRows, i))}`}</div>
              </th>`).join('')}
            </tr></thead>
            <tbody>
              ${dataRows.slice(0, 40).map(r => `<tr>${Array.from({ length: cols }, (_, i) => `<td class="${mapping[i] === 'skip' ? 'skipped' : ''}">${esc(r[i] || '')}</td>`).join('')}</tr>`).join('')}
            </tbody>
          </table></div>
          ${dataRows.length > 40 ? `<div class="small" style="margin-top:4px">미리보기는 앞 40줄만 · 나머지 ${dataRows.length - 40}줄도 함께 반영됩니다</div>` : ''}`;
        const nw = pv.querySelector('.pstwrap');
        if (nw) { nw.scrollTop = sc[0]; nw.scrollLeft = sc[1]; }
      };

      const update = () => {
        const { rows } = splitPasteRows(ta.value);
        grid = rows;
        if (!grid.length) { mapping = []; headIdx = -1; pv.innerHTML = '<div class="small">붙여넣으면 실제 표 미리보기와 열 지정 드롭다운이 나옵니다.</div>'; return; }
        const cols = grid[0].length;
        headIdx = detectHeaderRow(grid);
        const headerRow = headIdx >= 0 ? grid[headIdx] : null;
        const dataRows = headIdx >= 0 ? grid.slice(headIdx + 1) : grid;
        mapping = headerRow ? autoMapHeader(headerRow, cols) : autoMapData(dataRows, cols);
        renderPreview();
      };

      /* 열 역할 드롭다운 · 머리글 · 성별 채움 체크박스 (이벤트 위임 — 미리보기를 다시 그려도 유지) */
      pv.addEventListener('change', e => {
        const sel = e.target.closest('[data-colrole]');
        if (sel) { mapping[Number(sel.dataset.colrole)] = sel.value; renderPreview(); return; }
        if (e.target.id === 'pstHeader') {
          if (e.target.checked) {
            const hi = detectHeaderRow(grid);
            headIdx = hi >= 0 ? hi : 0;
            mapping = autoMapHeader(grid[headIdx], grid[0].length);
          } else {
            headIdx = -1;
            mapping = autoMapData(grid, grid[0].length);
          }
          renderPreview();
          return;
        }
        if (e.target.id === 'pstFillGender') { fillGender = e.target.checked; renderPreview(); }
      });

      /* v1.8.1 — 파일(.xlsx · .xls · .csv · .hwpx)로 바로 불러오기 (기기 안에서만) */
      const fileIn = el.querySelector('#pstFile');
      const dropBox = el.querySelector('#pstDrop');
      const decodeTxt = buf => {
        const u8 = new Uint8Array(buf);
        if (u8.length >= 3 && u8[0] === 0xEF && u8[1] === 0xBB && u8[2] === 0xBF) return new TextDecoder('utf-8').decode(u8.subarray(3));
        let text = new TextDecoder('utf-8').decode(u8);
        if ((text.match(/\uFFFD/g) || []).length > 1) { try { const alt = new TextDecoder('euc-kr').decode(u8); if ((alt.match(/\uFFFD/g) || []).length < (text.match(/\uFFFD/g) || []).length) text = alt; } catch (e) { /* 무시 */ } }
        return text;
      };
      const textMatrix = text => {
        const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n').filter(l => l.trim() !== '');
        if (!lines.length) return [];
        const tab = (lines[0].match(/\t/g) || []).length;
        const comma = (lines[0].match(/,/g) || []).length;
        const delim = tab ? '\t' : (comma ? ',' : '');
        if (delim === '\t') return lines.map(l => l.split('\t').map(x => x.replace(/\s+/g, ' ').trim()));
        if (delim === ',') return lines.map(l => { const out = []; let cur = ''; let q = false; for (let i = 0; i < l.length; i++) { const ch = l[i]; if (q) { if (ch === '"') { if (l[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; } else if (ch === '"') q = true; else if (ch === ',') { out.push(cur.replace(/\s+/g, ' ').trim()); cur = ''; } else cur += ch; } out.push(cur.replace(/\s+/g, ' ').trim()); return out; });
        return lines.map(l => l.split(/\s{2,}/).map(x => x.trim()).filter(Boolean));
      };
      const bestTable = tables => {
        const ok = (tables || []).map(t => (t || []).map(r => (r || []).map(x => String(x == null ? '' : x).replace(/\s+/g, ' ').trim()))).filter(t => t.some(r => r.some(c => c)));
        ok.sort((a, b) => b.length - a.length || (b[0] || []).length - (a[0] || []).length);
        return ok[0] || [];
      };
      const loadRosterFile = async f => {
        if (!f) return;
        const ext = (String(f.name || '').match(/\.([^.]+)$/) || ['', ''])[1].toLowerCase();
        try {
          let matrix = [];
          if (ext === 'hwp') { toast('구버전 .hwp 파일은 바로 읽지 못합니다 — .hwpx 또는 .csv로 저장해 올려 주세요', 'err'); return; }
          if (ext === 'csv' || ext === 'txt') matrix = textMatrix(decodeTxt(await f.arrayBuffer()));
          else if (ext === 'xlsx') { const res = await readXlsx(await f.arrayBuffer()); matrix = bestTable((res.sheets || []).map(sh => sh.rows)); }
          else if (ext === 'xls') { const res = await readXls(await f.arrayBuffer()); matrix = bestTable((res.sheets || []).map(sh => sh.rows)); }
          else if (ext === 'hwpx') { const res = await readHwpx(await f.arrayBuffer()); matrix = bestTable(res.tables || []); }
          else { toast('지원하지 않는 파일 형식입니다 — .xlsx · .xls · .csv · .hwpx', 'err'); return; }
          if (!matrix.length) { toast('파일에서 학생 명단 표를 찾지 못했습니다', 'err'); return; }
          ta.value = matrix.map(r => r.join('\t')).join('\n');
          update();
          toast(`${f.name} — ${matrix.length}줄을 읽었습니다. 아래 미리보기에서 열을 확인하세요`, 'ok');
        } catch (e) {
          toast('파일을 읽지 못했습니다 — ' + ((e && e.message === 'XLS_LOAD') ? '.xls 읽기 도구를 불러오지 못했습니다' : (e && e.message) || e), 'err');
        }
      };
      el.querySelector('#pstFileBtn').onclick = () => fileIn.click();
      fileIn.onchange = () => { const f = fileIn.files && fileIn.files[0]; if (f) loadRosterFile(f); fileIn.value = ''; };
      if (dropBox) {
        dropBox.addEventListener('dragover', e => { e.preventDefault(); e.stopPropagation(); dropBox.classList.add('over'); });
        dropBox.addEventListener('dragleave', e => { e.preventDefault(); dropBox.classList.remove('over'); });
        dropBox.addEventListener('drop', e => { e.preventDefault(); e.stopPropagation(); dropBox.classList.remove('over'); const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if (f) loadRosterFile(f); });
      }
      if (opts.pickFile) setTimeout(() => { try { fileIn.click(); } catch (e) { /* 무시 */ } }, 80);

      ta.addEventListener('input', update);
      ta.addEventListener('paste', () => setTimeout(update, 30));
      update();
      el.querySelector('[data-a=cancel]').onclick = close;
      el.querySelector('[data-a=apply]').onclick = () => {
        if (!grid.length) { toast('붙여넣은 내용이 없습니다', 'err'); return; }
        if (mapping.indexOf('name') < 0) { toast('「이름」 열을 먼저 골라 주세요', 'err'); return; }
        const list = objectsFromMapped(dataRowsOf(), mapping);
        if (!list.length) { toast('이름이 있는 줄이 없습니다', 'err'); return; }
        const keep = el.querySelector('#keepMemo').checked;
        const y = Y();
        const old = y.students || [];
        const fresh = (r, hit) => {
          const base = Object.assign({
            id: uid('st'), num: 0, gender: '', birth: '', note: '',
            guardian1Relation: '모', guardian1Phone: '', guardian2Relation: '', guardian2Phone: '',
            primaryGuardian: '1', studentPhone: '', siblings: '', allergies: [], milk: true,
            memo: [], lifeMemos: [], createdAt: new Date().toISOString(),
          }, r, hit ? {
            id: hit.id, memo: hit.memo || [], lifeMemos: hit.lifeMemos || [],
            guardian1Relation: r.guardian1Relation || hit.guardian1Relation || hit.guardianRelation || '모',
            guardian1Phone: r.guardian1Phone || hit.guardian1Phone || hit.guardianPhone || '',
            note: r.note || hit.note,
          } : {});
          base.guardianRelation = base.guardian1Relation;
          base.guardianPhone = base.guardian1Phone;
          if (!base.primaryGuardian || base.primaryGuardian === '1') {
            if (!String(base.guardian1Phone || '').trim() && String(base.guardian2Phone || '').trim()) base.primaryGuardian = '2';
          }
          return normalizeStudent(base);
        };
        if (replaceMode) {
          const memo = {};
          if (keep) old.forEach(s => { memo[s.name + '|' + (s.birth || '')] = s; });
          y.students = list.map(r => fresh(r, memo[r.name + '|' + (r.birth || '')]));
          y.students.forEach((s, i) => { if (!s.num) s.num = i + 1; });
          // 없어진 학생의 상담 기록·체크 칸 정리
          const ids = new Set(y.students.map(s => s.id));
          y.counsel = (y.counsel || []).filter(c => ids.has(c.studentId));
          (y.checklists || []).forEach(c => {
            if (!c.cells) return;
            Object.keys(c.cells).forEach(sid => { if (!ids.has(sid)) delete c.cells[sid]; });
          });
          app.rosterId = y.students[0] ? y.students[0].id : null;
        } else {
          list.forEach(r => {
            const exist = y.students.find(s => s.name === r.name && (r.birth === undefined || (s.birth || '') === r.birth));
            if (exist) {
              Object.assign(exist, r);
              if (exist.primaryGuardian !== '2' && !String(exist.guardian1Phone || '').trim() && String(exist.guardian2Phone || '').trim()) exist.primaryGuardian = '2';
              normalizeStudent(exist);
            } else {
              const base = Object.assign({
                guardian1Relation: '모', guardian1Phone: '', guardian2Relation: '', guardian2Phone: '',
                primaryGuardian: '1', studentPhone: '', siblings: '', milk: true, allergies: [], memo: [], lifeMemos: [],
              }, r);
              base.guardianRelation = base.guardian1Relation;
              base.guardianPhone = base.guardian1Phone;
              if (!String(base.guardian1Phone || '').trim() && String(base.guardian2Phone || '').trim()) base.primaryGuardian = '2';
              normalizeStudent(base);
              y.students.push(Object.assign({ id: uid('st'), createdAt: new Date().toISOString() }, base));
            }
          });
          const usedNums = new Set(y.students.map(s => Number(s.num) || 0));
          let next = 1;
          y.students.forEach(s => { if (!Number(s.num)) { while (usedNums.has(next)) next++; s.num = next; usedNums.add(next); } });
        }
        y.students.sort((a, b) => (a.num || 999) - (b.num || 999));
        touch(); close();
        toast(`${list.length}명을 반영했습니다`, 'ok');
      };
    }
  });
}

/** 붙여넣은 글 → 학생 목록 (v1.7.8 — 열 역할 자동 추정 · 머리글 자동 건너뜀 · 병합 성별 자동 채움) */
export function parseRoster(text) {
  const { rows } = splitPasteRows(text);
  if (!rows.length) return [];
  const cols = rows.reduce((m, r) => Math.max(m, r.length), 0);
  rows.forEach(r => { while (r.length < cols) r.push(''); });
  const hi = detectHeaderRow(rows);
  const headerRow = hi >= 0 ? rows[hi] : null;
  const dataRows = (hi >= 0 ? rows.slice(hi + 1) : rows).map(r => r.slice());
  const map = headerRow ? autoMapHeader(headerRow, cols) : autoMapData(dataRows, cols);
  applyGenderFill(dataRows, map);
  return objectsFromMapped(dataRows, map);
}

function normGender(v) {
  const s = String(v || '').trim();
  if (/여|여자|F|f/.test(s)) return '여';
  if (/남|남자|M|m/.test(s)) return '남';
  return '';
}
function normMilk(v) {
  const s = String(v == null ? '' : v).trim();
  if (!s) return true;
  if (/^(x|X|×|-|미|미신청|n|N|no|false|0)$/.test(s)) return false;
  return true;
}
