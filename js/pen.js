/* ══════════════════════════════════════════════════════════════
   pen.js — 손글씨 판 (v1.8.0 팜 리젝션 · v1.8.6 iPad Safari 획 씹힘 근본 수정)
   · 획(strokes)을 벡터 그대로 보관: {tool,color,w,points:[[x,y,pressure],…]}
   · x·y 는 판 너비·높이에 대한 0~1 비율이라 화면 크기가 바뀌어도 그대로 그려진다.
   · '펜 전용'을 켜면 손바닥(터치)은 무시한다.
   · v1.8.0 자동 팜 리젝션 — 펜이 잡히면(pointerType==='pen') 그 뒤 0.9초 동안은
     손바닥·손가락(touch) 입력을 버리고, 펜을 쓰는 중에 들어오는 손바닥 터치도 버린다.
     (손으로만 그리는 기기·마우스는 그대로)
   · v1.8.5 — 다른 포인터(손바닥 터치 등)의 pointerup/pointercancel 을 _up 에서 완전히 무시한다.
     (v1.8.0~1.8.4 는 주석만 있고 return 이 없어 손바닥이 떼어질 때마다 펜 획이 끊겼다)
     · pointerleave·lostpointercapture·창 밖 pointerup 까지 활성 pointerId 일 때만 획을 마무리
     · _emit 은 끝난 획 배열의 얕은 복사만 넘긴다(획마다 JSON 전체 복사 제거)
   · v1.8.6 — iPad Safari + Apple Pencil 에서 앞 획을 뗀 뒤 ~0.32초마다 정확히 획이 씹히던 원인 3가지를
     모두 없앴다.
     ① body.pen-writing 클래스 토글과 320ms 지연 타이머 제거 — 매 획마다 body 스타일을 다시 계산시켜
        WebKit 이 짧은 획을 놓치던 코드. 버튼·툴바·라벨의 글씨 선택 차단은 styles-v183.css 의 상시 CSS 만으로 한다.
     ② _down 의 `if (this.drawing) return;` 펜 차단 제거 — 새 펜이 닿았는데 이전 펜 획이 아직 열려 있으면
        버리지 않고 이전 획을 정상 마무리(commit)한 뒤 즉시 새 펜 획을 시작한다.
        (비-펜 터치가 이미 진행 중인 펜 획에 끼어드는 경우만 무시)
     ③ 캔버스에 { passive:false } touchstart·touchmove preventDefault — Safari 가 짧고 빠른 연속 획을
        스크롤·탭·손글씨 제스처로 가로채 pointerdown 자체를 누락하지 못하게 막는다(touch-action:none 유지).
     + pointermove 의 getCoalescedEvents() 로 짧은 획의 중간 포인트 누락을 줄인다(지원 안 하면 e 그대로). */

export const PEN_COLORS = ['#2B4C8C', '#B0463F', '#1F6F63'];
const PALM_GUARD_MS = 900;
/* v1.8.1 — 🖐 펜 전용 기본 ON · 사용자가 바꾼 상태는 localStorage 에 기억한다 */
export const PEN_ONLY_KEY = 'classDiary.penOnly.v1';
export function penOnlyPref() {
  try { const v = localStorage.getItem(PEN_ONLY_KEY); return v == null ? true : v === '1'; } catch (e) { return true; }
}
export function setPenOnlyPref(v) {
  try { localStorage.setItem(PEN_ONLY_KEY, v ? '1' : '0'); } catch (e) { /* 무시 */ }
}

export class PenPad {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.strokes = Array.isArray(opts.strokes) ? clone(opts.strokes) : [];
    this.tool = opts.tool || 'pen';
    this.color = opts.color || PEN_COLORS[0];
    this.penOnly = opts.penOnly === undefined ? penOnlyPref() : !!opts.penOnly;   // v1.8.1 — 기본 ON
    this.penAuto = opts.penAuto !== false;      // v1.8.0 — 자동 팜 리젝션 (펜 우선)
    this._lastPenAt = 0;
    this._penDown = false;
    this.pidType = '';
    this.onChange = opts.onChange || (() => { });
    this.minWidth = opts.minWidth || 900;   // 획 굵기 기준 판 너비
    this.minStrokePx = opts.minStrokePx || 1;  // 작은 판(썸네일)에서도 보이게 하는 최소 굵기
    this.drawing = false;
    this.last = null;
    this.erase = null;      // 지우개로 긁는 좌표들
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);   // v1.8.2 — 3x 폰에서도 2배까지만 (캔버스 픽셀·발열 절약)
    this.readOnly = !!opts.readOnly;
    if (!this.readOnly) this._bind();
    this.resize();
    this._ro = new ResizeObserver(() => this.resize());
    this._ro.observe(canvas);
  }

  destroy() {
    this._ro && this._ro.disconnect();
    if (this._winUp) {
      window.removeEventListener('pointerup', this._winUp, true);
      window.removeEventListener('pointercancel', this._winUp, true);
      this._winUp = null;
    }
    if (this._touchBlock) {
      this.canvas.removeEventListener('touchstart', this._touchBlock);
      this.canvas.removeEventListener('touchmove', this._touchBlock);
      this._touchBlock = null;
    }
  }

  _bind() {
    const c = this.canvas;
    c.addEventListener('pointerdown', e => this._down(e));
    c.addEventListener('pointermove', e => this._move(e));
    c.addEventListener('pointerup', e => this._up(e));
    c.addEventListener('pointercancel', e => this._up(e));
    /* v1.8.5 — 지금 그리는 그 포인터(pointerId)일 때만 마무리한다. 다른 손가락·손바닥의 leave/cancel 은 무시 */
    c.addEventListener('pointerleave', e => { if (this.drawing && e.pointerId === this.pid) this._up(e); });
    c.addEventListener('lostpointercapture', e => { if (this.drawing && e.pointerId === this.pid) this._up(e); });
    /* 캔버스 밖에서 pointerup 이 와도(캡처 실패 · 펜이 화면 밖으로 나가 떨어짐) 활성 획을 끝낸다 */
    this._winUp = e => { if (this.drawing && e.pointerId === this.pid) this._up(e); };
    window.addEventListener('pointerup', this._winUp, true);
    window.addEventListener('pointercancel', this._winUp, true);
    c.addEventListener('contextmenu', e => e.preventDefault());
    /* v1.8.6 ③ — iPad Safari 는 touch-action:none 만으로는 빠르고 짧은 연속 획을 스크롤·탭·손글씨
       제스처로 가로채 pointerdown 자체를 안 주는 경우가 있다. 캔버스 위 터치 기본 동작을 직접 막는다 */
    this._touchBlock = e => { if (e.cancelable) e.preventDefault(); };
    c.addEventListener('touchstart', this._touchBlock, { passive: false });
    c.addEventListener('touchmove', this._touchBlock, { passive: false });
  }

  resize() {
    /* v1.5 — 화면을 돌려도 판의 실제 크기는 offsetWidth/Height(배치 크기)로 잰다.
       getBoundingClientRect 는 돌아간 화면에서 너비·높이가 맞바뀌어 온다. */
    const w0 = this.canvas.offsetWidth, h0 = this.canvas.offsetHeight;
    if (!w0 || !h0) return;
    const w = Math.round(w0 * this.dpr), h = Math.round(h0 * this.dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
      this.redraw();
    }
    this.w = w0; this.h = h0;
  }

  setTool(t) { this.tool = t; }
  setColor(c) { this.color = c; if (this.tool === 'eraser') this.tool = 'pen'; }
  setPenOnly(v) { this.penOnly = !!v; }

  _pos(e) {
    const r = this.canvas.getBoundingClientRect();
    const deg = rotDeg();
    let x, y;
    if (deg === 90) {
      /* 화면을 90° 돌렸다 — 화면의 (가로, 세로) 를 판의 (세로, 가로) 로 되돌린다 */
      x = (e.clientY - r.top) / r.height;
      y = (r.right - e.clientX) / r.width;
    } else if (deg === -90) {
      x = (r.bottom - e.clientY) / r.height;
      y = (e.clientX - r.left) / r.width;
    } else {
      x = (e.clientX - r.left) / r.width;
      y = (e.clientY - r.top) / r.height;
    }
    return [
      Math.min(1, Math.max(0, x)),
      Math.min(1, Math.max(0, y)),
      e.pressure && e.pressure > 0 ? e.pressure : 0.5,
    ];
  }

  _palmBlocked(e) {
    if (e.pointerType === 'pen') return false;
    if (e.pointerType === 'mouse') return false;
    if (this.penOnly) return true;
    if (!this.penAuto) return false;
    /* 펜을 쓰는 동안, 그리고 펜이 올라간 뒤 잠깐(0.9초)은 손바닥·손가락 터치를 버린다 */
    if (this._penDown) return true;
    return (performance.now() - this._lastPenAt) < PALM_GUARD_MS;
  }

  _down(e) {
    if (e.pointerType === 'pen') {
      this._lastPenAt = performance.now();
      this._penDown = true;
      /* v1.8.6 ② — 이전 펜 획이 아직 열려 있으면(pointerup 지연·누락) 절대 버리지 않고 정상 마무리한 뒤
         새 펜 획을 바로 시작한다. 펜이 내려오면 그 전에 손가락으로 시작한 획은 손바닥으로 보고 물린다 */
      if (this.drawing) {
        if (this.pidType === 'pen') {
          this._commitActive();
        } else {
          if (this.cur) {
            const i = this.strokes.indexOf(this.cur);
            if (i >= 0) this.strokes.splice(i, 1);
          }
          this.cur = null; this.drawing = false; this.pid = null; this.pidType = ''; this.erase = null;
          this.redraw();
        }
      }
    }
    if (this._palmBlocked(e)) return;
    if (e.button != null && e.button !== 0 && e.pointerType === 'mouse') return;
    /* v1.8.6 — 이미 다른 포인터(손가락·손바닥)로 획을 긋는 중이면 새 pointerdown 은 무시.
       펜은 위에서 이전 획을 이미 마무리했으므로 여기 걸리지 않는다.
       (v1.8.5 까지는 여기서 펜까지 통째로 버려 0.32초 주기 획 씹힘이 났다) */
    if (this.drawing) return;
    if (e.cancelable) e.preventDefault();
    try { this.canvas.setPointerCapture(e.pointerId); } catch (err) { /* 무시 */ }
    const p = this._pos(e);
    this.drawing = true;
    this.pid = e.pointerId;
    this.pidType = e.pointerType || '';
    if (this.tool === 'eraser') {
      this.erase = [p];
      this._eraseAt(p);
      this.redraw();
      return;
    }
    /* 획 굵기는 판 너비에 대한 비율로 보관한다 (화면 크기가 달라도 같은 굵기) */
    const wUnits = (this.tool === "highlighter" ? 18 : 4.2) / this.minWidth;
    this.cur = { tool: this.tool, color: this.color, w: wUnits, points: [p] };
    this.strokes.push(this.cur);
    this._dot(this.cur, p);
  }

  /* v1.8.6 — 진행 중인 획을 정상 마무리(commit)한다. _up 과 새 펜 pointerdown 이 함께 쓴다 */
  _commitActive() {
    if (!this.drawing) return;
    this.drawing = false;
    this.pid = null;
    this.pidType = '';
    if (this.erase) {
      this.erase = null;
      this._emit();
      this.redraw();
      return;
    }
    if (this.cur && this.cur.points.length < 1) this.strokes.pop();
    this.cur = null;
    this._emit();
  }

  _move(e) {
    if (e.pointerType === 'pen') this._lastPenAt = performance.now();
    if (!this.drawing || e.pointerId !== this.pid) return;
    if (e.pointerType !== 'pen' && this._palmBlocked(e)) return;
    if (e.cancelable) e.preventDefault();
    /* v1.8.6 — getCoalescedEvents() 를 지원하면 빠른 획의 중간 포인트까지 받는다(없으면 e 하나) */
    let list = null;
    try { if (typeof e.getCoalescedEvents === 'function') list = e.getCoalescedEvents(); } catch (err) { list = null; }
    if (list && list.length) { for (const ce of list) this._extend(ce); }
    else this._extend(e);
  }

  _extend(ev) {
    if (!this.drawing) return;
    const p = this._pos(ev);
    if (this.erase) {
      this.erase.push(p);
      this._eraseAt(p);
      this.redraw();
      return;
    }
    if (!this.cur) return;
    const pts = this.cur.points;
    const prev = pts[pts.length - 1];
    if (Math.hypot(p[0] - prev[0], p[1] - prev[1]) < 0.0009) return;
    pts.push(p);
    this._segment(this.cur, pts[pts.length - 2], pts[pts.length - 1]);
  }

  _up(e) {
    if (e && e.pointerType === 'pen') {
      /* 진행 중인 획의 주인(pointerId)이거나 그리는 중이 아닐 때만 펜 상태를 내린다.
         새 펜 획이 이미 시작됐는데 이전 획의 늦은 pointerup 이 오면 무시 */
      if (!this.drawing || e.pointerId === this.pid) {
        this._lastPenAt = performance.now();
        this._penDown = false;
      }
    }
    if (!this.drawing) return;
    /* v1.8.5 근본 수정 — 다른 포인터의 up/cancel 은 완전히 무시한다.
       (v1.8.0~1.8.4 는 이 자리에 return 이 빠져 손바닥 터치의 pointerup/pointercancel 마다
        활성 Apple Pencil 획이 강제로 끊겼다) */
    if (e && e.pointerId !== this.pid) return;
    this._commitActive();
  }

  _emit() {
    /* v1.8.5 — 획마다 strokes 전체를 JSON.parse(JSON.stringify(...)) 로 깊은 복사하던 부담 제거.
       끝난 획 객체는 그 뒤 바뀌지 않고(새 획은 push · 지우개/되돌리기/전체 지우기는 배열 교체),
       받는 쪽은 이 배열을 스냅샷으로 보관하므로 얕은 복사면 충분하다. */
    this.onChange(this.strokes.slice());
  }

  /* ── 그리기 ── */
  _scale() { return this.dpr; }
  _px(n) { return n * this.canvas.width; }

  _style(ctx, stroke) {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const w = Math.max(this.minStrokePx, stroke.w * this.canvas.width);
    if (stroke.tool === 'highlighter') {
      ctx.globalAlpha = 0.32;
      ctx.lineWidth = w * 2.1;
      ctx.strokeStyle = stroke.color;
    } else {
      ctx.globalAlpha = 1;
      ctx.lineWidth = w;
      ctx.strokeStyle = stroke.color;
    }
  }

  _dot(stroke, p) {
    const ctx = this.ctx;
    this._style(ctx, stroke);
    const x = p[0] * this.canvas.width, y = p[1] * this.canvas.height;
    const w = Math.max(this.minStrokePx, stroke.w * this.canvas.width) * (stroke.tool === 'highlighter' ? 2.1 : 1);
    ctx.beginPath();
    ctx.arc(x, y, w / 2, 0, Math.PI * 2);
    ctx.fillStyle = stroke.color;
    if (stroke.tool === 'highlighter') ctx.globalAlpha = 0.32;
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  _segment(stroke, a, b) {
    const ctx = this.ctx;
    this._style(ctx, stroke);
    ctx.beginPath();
    ctx.moveTo(a[0] * this.canvas.width, a[1] * this.canvas.height);
    ctx.lineTo(b[0] * this.canvas.width, b[1] * this.canvas.height);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  redraw() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    for (const s of this.strokes) {
      if (!s.points || !s.points.length) continue;
      this._style(ctx, s);
      if (s.points.length === 1) {
        const p = s.points[0];
        const w = Math.max(this.minStrokePx, s.w * this.canvas.width) * (s.tool === 'highlighter' ? 2.1 : 1);
        ctx.beginPath();
        ctx.arc(p[0] * this.canvas.width, p[1] * this.canvas.height, w / 2, 0, Math.PI * 2);
        ctx.fillStyle = s.color;
        ctx.fill();
        ctx.globalAlpha = 1;
        continue;
      }
      ctx.beginPath();
      ctx.moveTo(s.points[0][0] * this.canvas.width, s.points[0][1] * this.canvas.height);
      for (let i = 1; i < s.points.length - 1; i++) {
        const p = s.points[i], n = s.points[i + 1];
        const mx = (p[0] + n[0]) / 2 * this.canvas.width;
        const my = (p[1] + n[1]) / 2 * this.canvas.height;
        ctx.quadraticCurveTo(p[0] * this.canvas.width, p[1] * this.canvas.height, mx, my);
      }
      const last = s.points[s.points.length - 1];
      ctx.lineTo(last[0] * this.canvas.width, last[1] * this.canvas.height);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  /* ── 지우개: 자국이 닿은 획을 통째로 지운다 ──
     좌표는 너비·높이 비율이라, 실제 화면 픽셀 거리로 바꿔서 판단한다. */
  _eraseAt(p) {
    const W = this.canvas.width, H = this.canvas.height;
    const rpx = 20 * this.dpr;            // 손끝 반경 20px
    this.strokes = this.strokes.filter(s => {
      if (!s.points) return false;
      return !s.points.some(q => {
        const dx = (q[0] - p[0]) * W;
        const dy = (q[1] - p[1]) * H;
        return Math.hypot(dx, dy) < rpx;
      });
    });
  }

  undo() {
    this.strokes.pop();
    this.redraw();
    this._emit();
  }

  clear() {
    this.strokes = [];
    this.redraw();
    this._emit();
  }

  getStrokes() { return clone(this.strokes); }
  isEmpty() { return this.strokes.length === 0; }
}

function clone(v) {
  if (v == null) return v;
  return JSON.parse(JSON.stringify(v));
}

/** v1.5 — 지금 화면이 돌아가 있는 각도 (0 · 90 · -90) */
function rotDeg() {
  const d = document.documentElement.dataset.rot;
  return d === '90' ? 90 : d === '-90' ? -90 : 0;
}

/** 판 위에 미리보기용으로 아주 작은 견본(빈 상태) — 첫 획을 그리면 사라진다 */
export function padHint(text) {
  const el = document.createElement('div');
  el.className = 'padhint';
  el.textContent = text;
  return el;
}
