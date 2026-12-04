/* ══════════════════════════════════════════════════════════════
   views/students.js — ⑥ 학생정보 (v1.4 · 옛 명렬표)
   · 방과후·돌봄 기입은 빼고, 하교 배정은 '하교' 페이지에서
   ══════════════════════════════════════════════════════════════ */
import {
  S, Y, students, studentById, addStudent, nextStudentNum, touch, flushNow, ALLERGENS,
  leaveOf, quarterOf, LEAVE_DESTS
} from '../store.js';
import { app } from '../runtime.js';
import { esc, uid, WEEKDAYS, wdName, todayISO, shortMD } from '../util.js';
import { openModal, toast, onClick, confirmDlg } from '../ui.js';
import { PenPad, PEN_COLORS } from '../pen.js';
import { openBundlePicker } from './bundle.js';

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
      <div class="small" style="margin-top:6px;line-height:1.6">엑셀에서 명단을 복사해 붙여넣으면 번호·성별·이름·생일·연락처가 한 번에 들어갑니다.</div>
      <div class="row" style="justify-content:center;margin-top:14px">
        <button class="btn primary" data-paste="1">📋 엑셀 붙여넣기</button>
        <button class="btn soft" data-add="1">＋ 학생 추가</button>
      </div>
    </div>`;
  }
  return `<div class="tablewrap">
    <table class="t roster-table">
      <thead><tr>
        <th class="num">번호</th><th style="width:30px"></th><th>이름</th><th>생일</th>
        <th>알레르기 · 특이사항</th><th>보호자 연락</th><th style="width:36px">우유</th>
      </tr></thead>
      <tbody>
        ${list.map(s => `<tr class="${s.id === app.rosterId ? 'sel' : ''}" data-stu="${s.id}">
          <td class="num">${s.num}</td>
          <td><span class="g ${s.gender === '여' ? 'f' : 'm'}">${esc(s.gender || '')}</span></td>
          <td class="nm">${esc(s.name)}</td>
          <td class="mut">${esc(s.birth || '—')}</td>
          <td class="note">${allergyTags(s)} ${s.note ? noteTags(s.note) : (s.allergies || []).length ? '' : '<span class="mut">—</span>'}</td>
          <td>${esc(s.guardianPhone || '—')}</td>
          <td style="text-align:center">${s.milk ? '✓' : '<span class="mut">×</span>'}</td>
        </tr>`).join('')}
      </tbody>
    </table>
  </div>`;
}

function profileCard(id) {
  const s = studentById(id);
  if (!s) return `<section class="card"><div class="card-bd"><div class="empty">학생을 선택하면 상세가 보입니다</div></div></section>`;
  const counsel = (Y().counsel || []).filter(c => c.studentId === s.id).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const q = quarterOf(todayISO());
  const dest = LEAVE_DESTS.find(d => d.id === leaveOf(s.id, q)) || LEAVE_DESTS[0];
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
        <div class="box"><div class="k">${q}분기 하교</div><div class="v">${esc(dest.ko)}</div></div>
        <div class="box"><div class="k">우유 급식</div><div class="v">${s.milk ? '신청' : '미신청'}</div></div>
      </div>
      <div class="k" style="font-size:10px;font-weight:700;color:var(--t-tx4);margin-top:10px">알레르기 · 건강</div>
      <div class="chips" style="margin-top:5px">${(s.allergies || []).length ? allergyTags(s) : ''} ${s.note ? noteTags(s.note) : ((s.allergies || []).length ? '' : '<span class="small">적어 둔 특이사항이 없습니다</span>')}</div>

      ${S.settings.leaveEnabled === false ? '' : `<div class="k" style="font-size:9.5px;font-weight:700;color:var(--t-tx4);margin-top:12px">🚸 하교 배정 <span class="tag" style="margin-left:4px">하교 페이지에서 분기별로</span></div>
      <button class="btn sm soft block" data-goleave="1" style="margin-top:5px">${q}분기 · ${esc(dest.icon)} ${esc(dest.ko)} — 하교 페이지에서 바꾸기 →</button>`}

      <div class="k" style="font-size:9.5px;font-weight:700;color:var(--t-tx4);margin-top:12px">보호자</div>
      <div class="gcitem" style="margin-top:5px">
        <span class="tm">${esc(s.guardianRelation || '모')}</span>
        <div><div class="ti">${esc(s.guardianPhone || '연락처 없음')}</div>
          ${s.guardianPhone ? `<div class="ds"><a href="tel:${esc(s.guardianPhone)}">전화 걸기</a></div>` : ''}</div>
      </div>

      <div class="k" style="font-size:9.5px;font-weight:700;color:var(--t-tx4);margin-top:12px">✏️ 학생별 메모 <span class="tag" style="margin-left:4px">생활 메모 연동</span>
        <span style="margin-left:auto;font-weight:600" id="stuPadSaved"></span>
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
  onClick(root, '[data-delmemom]', (e, b) => {
    e.stopPropagation();
    const s = studentById(app.rosterId);
    if (!s) return;
    s.lifeMemos = (s.lifeMemos || []).filter(m => m.id !== b.dataset.delmemom);
    touch();
    toast('학생 메모를 지웠습니다');
  });
  onClick(root, '[data-paste]', () => openPaste(false));
  onClick(root, '[data-bundle]', () => openBundlePicker());
  onClick(root, '[data-replace]', async () => {
    if (!students().length) return openPaste(true);
    const ok = await confirmDlg('지금 학생정보를 모두 지우고 새로 넣을까요?<br><span style="color:var(--t-coral-tx)">학생별 상담·체크·평가 기록도 함께 정리됩니다.</span>', { title: '학생정보 교체', ok: '교체하기', danger: true });
    if (ok) openPaste(true);
  });
  onClick(root, '[data-goleave]', () => { app.leaveQ = quarterOf(todayISO()); app.go('leave'); });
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

/* ───────── 학생 추가·수정 ───────── */
export function openStudentForm(stu) {
  const isNew = !stu;
  const s = stu || { num: nextStudentNum(), gender: '남', name: '', birth: '', note: '', guardianRelation: '모', guardianPhone: '', milk: true };
  const body = `
    <div class="frow three">
      <div class="field"><label>번호</label><input type="number" id="f-num" value="${s.num}" min="1"></div>
      <div class="field"><label>이름</label><input type="text" id="f-name" value="${esc(s.name)}" placeholder="홍길동"></div>
      <div class="field"><label>성별</label><select id="f-gender">
        <option value="남" ${s.gender === '남' ? 'selected' : ''}>남</option>
        <option value="여" ${s.gender === '여' ? 'selected' : ''}>여</option>
      </select></div>
    </div>
    <div class="frow">
      <div class="field"><label>생일</label><input type="text" id="f-birth" value="${esc(s.birth || '')}" placeholder="03.14"></div>
      <div class="field"><label>보호자 관계</label><select id="f-rel">
        <option value="모" ${s.guardianRelation === '모' ? 'selected' : ''}>모</option>
        <option value="부" ${s.guardianRelation === '부' ? 'selected' : ''}>부</option>
        <option value="조모" ${s.guardianRelation === '조모' ? 'selected' : ''}>조모</option>
        <option value="기타" ${s.guardianRelation === '기타' ? 'selected' : ''}>기타</option>
      </select></div>
    </div>
    <div class="field"><label>보호자 연락처</label><input type="text" id="f-phone" value="${esc(s.guardianPhone || '')}" placeholder="010-0000-0000"></div>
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
        const data = {
          num: Number(el.querySelector('#f-num').value) || nextStudentNum(),
          name,
          gender: el.querySelector('#f-gender').value,
          birth: el.querySelector('#f-birth').value.trim(),
          guardianRelation: el.querySelector('#f-rel').value,
          guardianPhone: el.querySelector('#f-phone').value.trim(),
          note: el.querySelector('#f-note').value.trim(),
          allergies: [...el.querySelectorAll('input[name=f-al]:checked')].map(x => x.value),
          milk: el.querySelector('#f-milk').checked,
        };
        if (isNew) {
          const created = addStudent(data);
          app.rosterId = created.id;
          // 번호 중복 정리
        } else {
          Object.assign(s, data);
        }
        touch(); close();
        toast(isNew ? '학생을 추가했습니다' : '저장했습니다', 'ok');
      };
    }
  });
}

/* ───────── 엑셀 붙여넣기 ───────── */
export function openPaste(replaceMode) {
  const body = `
    <div class="field">
      <label>엑셀·한셀에서 복사한 학생 명단을 붙여넣으세요</label>
      <textarea id="pasteArea" rows="7" placeholder="1&#9;남&#9;김민준&#9;03.14&#9;천식&#9;010-2345-1188&#9;O"></textarea>
      <div class="hint">열 순서: 번호 · 성별 · 이름 · 생일 · 알레르기/특이사항 · 보호자 연락 · 우유 (없는 열은 비워도 됩니다)<br>머리글(번호/이름 …) 줄은 자동으로 건너뜁니다. 이름만 있어도 넣을 수 있어요. 방과후·돌봄은 [하교 페이지]에서 분기별로 정합니다.</div>
    </div>
    <div class="row">
      <label class="checkline" style="margin:0"><input type="checkbox" id="keepMemo" checked> 이미 있는 학생의 메모·상담은 남기기</label>
    </div>
    <div id="preview" style="margin-top:10px"></div>`;
  openModal({
    title: replaceMode ? '학생정보 교체' : '엑셀 붙여넣기', sub: replaceMode ? '지금 학생정보를 지우고 새로 넣습니다' : '빈 칸이 있으면 그대로 둡니다',
    body, size: 'wide',
    footer: `<button class="btn soft" data-a="cancel">취소</button><div class="push"><button class="btn primary" data-a="apply">${replaceMode ? '교체하기' : '넣기'}</button></div>`,
    onMount: ({ el, close }) => {
      const ta = el.querySelector('#pasteArea');
      const pv = el.querySelector('#preview');
      let parsed = [];
      const update = () => {
        parsed = parseRoster(ta.value);
        if (!parsed.length) { pv.innerHTML = '<div class="small">붙여넣으면 미리보기가 나옵니다.</div>'; return; }
        pv.innerHTML = `<div class="small" style="margin-bottom:6px">${parsed.length}명 인식</div>
          <div class="tablewrap" style="max-height:220px"><table class="t">
            <thead><tr><th>번호</th><th>이름</th><th>성별</th><th>생일</th><th>특이사항</th><th>보호자</th><th>우유</th></tr></thead>
            <tbody>${parsed.slice(0, 40).map(r => `<tr><td>${r.num}</td><td class="nm">${esc(r.name)}</td><td>${esc(r.gender)}</td><td>${esc(r.birth)}</td><td>${esc(r.note)}</td><td>${esc(r.guardianPhone)}</td><td>${r.milk ? '✓' : '×'}</td></tr>`).join('')}</tbody>
          </table></div>`;
      };
      ta.addEventListener('input', update);
      ta.addEventListener('paste', () => setTimeout(update, 30));
      update();
      el.querySelector('[data-a=cancel]').onclick = close;
      el.querySelector('[data-a=apply]').onclick = () => {
        if (!parsed.length) { toast('붙여넣은 내용이 없습니다', 'err'); return; }
        const keep = el.querySelector('#keepMemo').checked;
        const y = Y();
        const old = y.students || [];
        if (replaceMode) {
          const memo = {};
          if (keep) old.forEach(s => { memo[s.name + '|' + (s.birth || '')] = s; });
          y.students = parsed.map(r => {
            const hit = memo[r.name + '|' + r.birth];
            return Object.assign({ id: uid('st'), memo: [], guardianRelation: '모' }, r, hit ? { id: hit.id, memo: hit.memo || [], note: r.note || hit.note } : {});
          });
          // 없어진 학생의 상담 기록·체크 칸 정리
          const ids = new Set(y.students.map(s => s.id));
          y.counsel = (y.counsel || []).filter(c => ids.has(c.studentId));
          (y.checklists || []).forEach(c => {
            if (!c.cells) return;
            Object.keys(c.cells).forEach(sid => { if (!ids.has(sid)) delete c.cells[sid]; });
          });
          app.rosterId = y.students[0] ? y.students[0].id : null;
        } else {
          parsed.forEach(r => {
            const exist = y.students.find(s => s.name === r.name && (s.birth || '') === (r.birth || ''));
            if (exist) Object.assign(exist, r);
            else y.students.push(Object.assign({ id: uid('st'), memo: [], guardianRelation: '모' }, r));
          });
        }
        y.students.sort((a, b) => (a.num || 999) - (b.num || 999));
        touch(); close();
        toast(`${parsed.length}명을 반영했습니다`, 'ok');
      };
    }
  });
}

export function parseRoster(text) {
  const raw = String(text || '').replace(/\r/g, '');
  const lines = raw.split('\n').map(l => l.trim()).filter(Boolean);
  if (!lines.length) return [];
  const delim = lines[0].includes('\t') ? '\t' : (lines[0].includes(',') ? ',' : null);
  const split = l => delim ? l.split(delim) : l.split(/\s{2,}|\s/);
  let rows = lines.map(l => split(l).map(c => String(c).trim()));
  if (rows.length && rows[0].some(c => /번호|성명|이름|생일|성별/.test(c))) rows = rows.slice(1);
  const out = [];
  rows.forEach((r, i) => {
    if (!r.length) return;
    let obj = { num: i + 1, gender: '', name: '', birth: '', note: '', guardianRelation: '모', guardianPhone: '', milk: true };
    if (r.length >= 3 && /^\d+$/.test(r[0])) {
      obj.num = Number(r[0]) || i + 1;
      /* 번호·이름·성별 순서로 붙여넣은 경우도 알아서 맞춘다 */
      if (!normGender(r[1]) && normGender(r[2])) {
        obj.name = r[1] || '';
        obj.gender = normGender(r[2]);
      } else {
        obj.gender = normGender(r[1]);
        obj.name = r[2] || '';
      }
      obj.birth = r[3] || '';
      obj.note = r[4] || '';
      obj.guardianPhone = r[5] || '';
      obj.milk = normMilk(r[6]);
    } else if (r.length >= 3) {
      obj.gender = normGender(r[0]);
      obj.name = r[1] || r[0];
      obj.birth = r[2] || '';
      obj.note = r[3] || '';
      obj.guardianPhone = r[4] || '';
      obj.milk = normMilk(r[5]);
    } else {
      obj.name = r[0] || '';
      obj.guardianPhone = r[1] || '';
    }
    if (!obj.name) return;
    out.push(obj);
  });
  return out;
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
