/* ══════════════════════════════════════════════════════════════
   sheet-reader.js — v1.7.8 엑셀(.xlsx) · 한글(.hwpx) 표를 기기(브라우저) 안에서만 읽는다
   · 외부 서버·CDN·AI 전송 0 — 파일 바이트는 이 기기 안에서만 풀고 읽는다.
   · ZIP 해제: 브라우저 내장 DecompressionStream('deflate-raw') (압축 안 된 항목은 그대로)
   · .xlsx: xl/workbook.xml · xl/sharedStrings.xml · xl/styles.xml · xl/worksheets/sheetN.xml
   · .hwpx: Contents/sectionN.xml 의 <hp:tbl> 표(행·셀)와 표 밖 문단 텍스트
   ══════════════════════════════════════════════════════════════ */

const TD_UTF8 = new TextDecoder('utf-8');

async function inflateRaw(bytes) {
  if (typeof DecompressionStream !== 'function') throw new Error('이 브라우저에서는 압축 파일을 풀 수 없습니다');
  const ds = new DecompressionStream('deflate-raw');
  const stream = new Blob([bytes]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** ZIP 바이트 → { names, has(name), read(name) → Uint8Array, text(name) → string } */
export async function readZip(buffer) {
  const u8 = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let eocd = -1;
  const stop = Math.max(0, u8.length - 65558);
  for (let i = u8.length - 22; i >= stop; i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('ZIP 형식이 아닙니다');
  const total = dv.getUint16(eocd + 10, true);
  let off = dv.getUint32(eocd + 16, true);
  const entries = new Map();
  for (let n = 0; n < total; n++) {
    if (off + 46 > u8.length || dv.getUint32(off, true) !== 0x02014b50) break;
    const method = dv.getUint16(off + 10, true);
    const compSize = dv.getUint32(off + 20, true);
    const nameLen = dv.getUint16(off + 28, true);
    const extraLen = dv.getUint16(off + 30, true);
    const commentLen = dv.getUint16(off + 32, true);
    const localOff = dv.getUint32(off + 42, true);
    const name = TD_UTF8.decode(u8.subarray(off + 46, off + 46 + nameLen));
    entries.set(name, { method, compSize, localOff });
    off += 46 + nameLen + extraLen + commentLen;
  }
  return {
    names: [...entries.keys()],
    has: name => entries.has(name),
    async read(name) {
      const e = entries.get(name);
      if (!e) return null;
      const lo = e.localOff;
      if (dv.getUint32(lo, true) !== 0x04034b50) throw new Error('ZIP 항목이 손상되었습니다');
      const nLen = dv.getUint16(lo + 26, true);
      const xLen = dv.getUint16(lo + 28, true);
      const start = lo + 30 + nLen + xLen;
      const raw = u8.subarray(start, start + e.compSize);
      if (e.method === 0) return raw.slice();
      if (e.method === 8) return await inflateRaw(raw);
      throw new Error('지원하지 않는 ZIP 압축 방식입니다');
    },
    async text(name) {
      const b = await this.read(name);
      return b ? TD_UTF8.decode(b) : '';
    },
  };
}

function parseXml(text) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('XML를 읽지 못했습니다');
  return doc;
}
function allByLocal(root, local) {
  const out = [];
  const all = root.getElementsByTagName('*');
  for (let i = 0; i < all.length; i++) {
    if (all[i].localName === local || all[i].nodeName === local) out.push(all[i]);
  }
  return out;
}
function kidsByLocal(el, local) {
  return [...el.children].filter(c => c.localName === local);
}
function colRefToIdx(ref) {
  const m = /^([A-Z]+)/i.exec(String(ref || ''));
  if (!m) return 0;
  let n = 0;
  for (const ch of m[1].toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}
function excelSerialToISO(n) {
  const d = new Date(Date.UTC(1899, 11, 30) + Math.round(n * 86400000));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

/* ══════════════════════════════════════════════════════════════
   v1.8.1 — 구형 .xls(BIFF) 기기 안 파싱
   · SheetJS Community Edition(Apache-2.0, 무료 오픈소스) 로컬 번들 js/vendor/xlsx.full.min.js 를
     .xls 파일이 올라올 때 한 번만 불러온다 — 외부 서버·CDN·AI 전송 0 (파일 바이트는 기기 안에서만 읽는다)
   ══════════════════════════════════════════════════════════════ */
let _sheetjsPromise = null;
/* v1.8.9 — behavior.js 엑셀(.xlsx) 내보내기에서도 같은 로컬 번들을 쓴다 */
export function loadSheetJS() {
  if (typeof window !== 'undefined' && window.XLSX) return Promise.resolve(window.XLSX);
  if (!_sheetjsPromise) {
    _sheetjsPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = new URL('../js/vendor/xlsx.full.min.js', import.meta.url).href;
      s.async = true;
      s.onload = () => (window.XLSX ? resolve(window.XLSX) : reject(new Error('XLS_LOAD')));
      s.onerror = () => { _sheetjsPromise = null; reject(new Error('XLS_LOAD')); };
      document.head.appendChild(s);
    });
  }
  return _sheetjsPromise;
}
const _p2 = n => String(n).padStart(2, '0');
/** .xls 바이트 → { sheets: [{ name, rows: string[][] }] } (xlsx 와 같은 모양) */
export async function readXls(buffer) {
  const XLSX = await loadSheetJS();
  const wb = XLSX.read(new Uint8Array(buffer), { type: 'array', cellDates: true });
  const fmt = v => {
    if (v == null) return '';
    if (v instanceof Date) return `${v.getFullYear()}-${_p2(v.getMonth() + 1)}-${_p2(v.getDate())}`;
    return String(v).replace(/\s+/g, ' ').trim();
  };
  const sheets = [];
  (wb.SheetNames || []).forEach(name => {
    const ws = wb.Sheets[name];
    if (!ws) return;
    const arr = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '', blankrows: false });
    const rows = arr.map(r => (Array.isArray(r) ? r : []).map(fmt)).filter(r => r.some(c => c !== ''));
    sheets.push({ name, rows });
  });
  if (!sheets.length) throw new Error('엑셀 통합 문서가 아닙니다');
  return { sheets };
}

/** .xlsx 바이트 → { sheets: [{ name, rows: string[][] }] } */
export async function readXlsx(buffer) {
  const zip = await readZip(buffer);
  const wbXml = await zip.text('xl/workbook.xml');
  if (!wbXml) throw new Error('엑셀 통합 문서가 아닙니다');
  const wb = parseXml(wbXml);

  const relMap = {};
  const relsXml = await zip.text('xl/_rels/workbook.xml.rels');
  if (relsXml) {
    allByLocal(parseXml(relsXml), 'Relationship').forEach(r => {
      relMap[r.getAttribute('Id')] = r.getAttribute('Target') || '';
    });
  }

  /* 공유 문자열 (sharedStrings) */
  const sst = [];
  const ssXml = await zip.text('xl/sharedStrings.xml');
  if (ssXml) {
    allByLocal(parseXml(ssXml), 'si').forEach(si => {
      sst.push(allByLocal(si, 't').map(t => t.textContent || '').join(''));
    });
  }

  /* 날짜 서식 셀(styles.xml) — 숫자를 YYYY-MM-DD 로 바꾼다 */
  const dateStyles = new Set();
  const stXml = await zip.text('xl/styles.xml');
  if (stXml) {
    try {
      const st = parseXml(stXml);
      const custom = {};
      allByLocal(st, 'numFmt').forEach(nf => { custom[Number(nf.getAttribute('numFmtId'))] = nf.getAttribute('formatCode') || ''; });
      const cellXfs = allByLocal(st, 'cellXfs')[0];
      if (cellXfs) {
        kidsByLocal(cellXfs, 'xf').forEach((xf, i) => {
          const id = Number(xf.getAttribute('numFmtId') || 0);
          const code = custom[id] || '';
          const isDate = (id >= 14 && id <= 22) || (id >= 45 && id <= 47) || (/[ymd]/i.test(code.replace(/"[^"]*"/g, '')) && !/[#0]/.test(code));
          if (isDate) dateStyles.add(i);
        });
      }
    } catch (e) { /* 스타일을 못 읽어도 숫자 그대로 진행 */ }
  }

  const sheetEls = allByLocal(wb, 'sheet');
  const sheets = [];
  for (let i = 0; i < sheetEls.length; i++) {
    const name = sheetEls[i].getAttribute('name') || `시트${i + 1}`;
    const rid = sheetEls[i].getAttribute('r:id')
      || sheetEls[i].getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id')
      || sheetEls[i].getAttributeNS('http://purl.oclc.org/ooxml/officeDocument/relationships', 'id');
    let target = relMap[rid] || `worksheets/sheet${i + 1}.xml`;
    target = String(target).replace(/^\/+/, '');
    if (!/^xl\//i.test(target)) target = 'xl/' + target;
    let xml = await zip.text(target);
    if (!xml) xml = await zip.text(`xl/worksheets/sheet${i + 1}.xml`);
    if (!xml) continue;
    const doc = parseXml(xml);
    const rows = [];
    allByLocal(doc, 'row').forEach(rowEl => {
      const rIdx = Number(rowEl.getAttribute('r') || 0);
      const cells = [];
      kidsByLocal(rowEl, 'c').forEach(cEl => {
        const ref = cEl.getAttribute('r') || '';
        let ci = ref ? colRefToIdx(ref) : cells.length;
        const t = cEl.getAttribute('t') || '';
        const s = Number(cEl.getAttribute('s') || -1);
        let val = '';
        if (t === 'inlineStr') {
          val = allByLocal(cEl, 't').map(x => x.textContent || '').join('');
        } else {
          const vEl = allByLocal(cEl, 'v')[0];
          const raw = vEl ? (vEl.textContent || '') : '';
          if (t === 's') val = sst[Number(raw)] ?? '';
          else if (t === 'b') val = raw === '1' ? 'TRUE' : 'FALSE';
          else if (t === 'str' || t === 'e') val = raw;
          else if (raw !== '' && dateStyles.has(s) && /^-?\d+(\.\d+)?$/.test(raw)) val = excelSerialToISO(Number(raw));
          else val = raw;
        }
        while (cells.length < ci) cells.push('');
        cells[ci] = String(val).replace(/\s+/g, ' ').trim();
      });
      if (rIdx > 0) while (rows.length < rIdx - 1) rows.push([]);
      rows.push(cells);
    });
    /* v1.8.2 — 엑셀 병합 셀(mergeCells)도 hwpx 처럼 2D 격자에 펼친다 (양식 A·B의 세로 병합 요일·교시 칸) */
    try {
      allByLocal(doc, 'mergeCell').forEach(mc => {
        const ref = mc.getAttribute('ref') || '';
        const [a, b] = ref.split(':');
        if (!a || !b) return;
        const ma = /^\$?([A-Z]+)\$?(\d+)$/i.exec(a), mb = /^\$?([A-Z]+)\$?(\d+)$/i.exec(b);
        if (!ma || !mb) return;
        const c0 = colRefToIdx(ma[1]), r0 = Number(ma[2]) - 1, c1 = colRefToIdx(mb[1]), r1 = Number(mb[2]) - 1;
        const v = (rows[r0] && rows[r0][c0] != null) ? rows[r0][c0] : '';
        if (v === '') return;
        for (let r = r0; r <= r1; r++) {
          if (!rows[r]) rows[r] = [];
          for (let c = c0; c <= c1; c++) {
            while (rows[r].length <= c) rows[r].push('');
            if (rows[r][c] === '' || rows[r][c] == null) rows[r][c] = v;
          }
        }
      });
    } catch (e) { /* 병합을 못 읽어도 값은 그대로 진행 */ }
    sheets.push({ name, rows: rows.filter(r => r.some(c => String(c || '').trim() !== '')) });
  }
  return { sheets };
}

function cellTextOf(tc) {
  const ps = allByLocal(tc, 'p').map(p => allByLocal(p, 't').map(t => t.textContent || '').join('').trim()).filter(Boolean);
  return ps.join(' ').replace(/\s+/g, ' ').trim();
}

/* v1.7.9 — 한글 표의 병합 셀을 2D 격자로 완전히 펼친다.
   <hp:cellAddr rowAddr colAddr> · <hp:cellSpan rowSpan colSpan> 을 읽어
   병합된 칸이 차지하는 모든 자리에 같은 글자를 채운다 → 윗줄·옆줄이 밀리지 않는다. */
function hwpxTableGrid(tbl) {
  const trs = kidsByLocal(tbl, 'tr');
  const grid = [];
  const put = (r, c, text) => {
    while (grid.length <= r) grid.push([]);
    const row = grid[r];
    while (row.length <= c) row.push('');
    row[c] = text;
  };
  trs.forEach((tr, ri) => {
    let seq = 0;
    kidsByLocal(tr, 'tc').forEach(tc => {
      const addr = allByLocal(tc, 'cellAddr')[0];
      const span = allByLocal(tc, 'cellSpan')[0];
      let r = addr ? parseInt(addr.getAttribute('rowAddr'), 10) : ri;
      let c = addr ? parseInt(addr.getAttribute('colAddr'), 10) : seq;
      if (!Number.isFinite(r) || r < 0) r = ri;
      if (!Number.isFinite(c) || c < 0) c = seq;
      let rs = span ? parseInt(span.getAttribute('rowSpan'), 10) : 1;
      let cs = span ? parseInt(span.getAttribute('colSpan'), 10) : 1;
      if (!Number.isFinite(rs) || rs < 1) rs = 1;
      if (!Number.isFinite(cs) || cs < 1) cs = 1;
      const text = cellTextOf(tc);
      for (let dr = 0; dr < rs; dr++) for (let dc = 0; dc < cs; dc++) put(r + dr, c + dc, text);
      seq = c + cs;
    });
  });
  const cols = grid.reduce((m, r) => Math.max(m, r.length), 0);
  return grid.map(r => {
    const out = r.slice();
    while (out.length < cols) out.push('');
    return out;
  });
}

/** .hwpx 바이트 → { tables: string[][][], paragraphs: string[], lines: string[] }
 *  · tables — 병합(rowSpan·colSpan)을 펏친 2D 격자 (표마다)
 *  · paragraphs — 표 밖 문단 글
 *  · lines — 문서 안 모든 문단(표 속 포함) 한 줄씩 — 제목·학기·과목 찾기용 */
export async function readHwpx(buffer) {
  const zip = await readZip(buffer);
  const secNames = zip.names.filter(n => /^Contents\/section\d+\.xml$/i.test(n)).sort();
  if (!secNames.length) throw new Error('한글(hwpx) 문서가 아닙니다');
  const tables = [];
  const paragraphs = [];
  const lines = [];
  for (const sn of secNames) {
    const xml = await zip.text(sn);
    const doc = parseXml(xml);
    /* 표 — <hp:tbl> 의 <hp:tr> 행 / <hp:tc> 셀 (병합 복원) */
    allByLocal(doc, 'tbl').forEach(tbl => {
      const g = hwpxTableGrid(tbl);
      if (g.some(r => r.some(c => c))) tables.push(g);
    });
    /* 표 밖 문단 — 글자 줄만 모은다 */
    allByLocal(doc, 'p').forEach(p => {
      const t = allByLocal(p, 't').map(x => x.textContent || '').join('').replace(/\s+/g, ' ').trim();
      if (!t) return;
      lines.push(t);
      let inTbl = false;
      for (let q = p.parentElement; q; q = q.parentElement) { if (q.localName === 'tbl') { inTbl = true; break; } }
      if (!inTbl) paragraphs.push(t);
    });
  }
  return { tables, paragraphs, lines };
}
