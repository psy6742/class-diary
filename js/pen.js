/* ══════════════════════════════════════════════════════════════
   pen.js — 손글씨 판
   · 획(strokes)을 벡터 그대로 보관: {tool,color,w,points:[[x,y,pressure],…]}
   · x·y 는 판 너비·높이에 대한 0~1 비율이라 화면 크기가 바뀌어도 그대로 그려진다.
   · '펜 전용'을 켜면 손바닥(터치)은 무시하고 펜 입력만 받는다.
   ══════════════════════════════════════════════════════════════ */

export const PEN_COLORS = ['#2B4C8C', '#B0463F', '#1F6F63'];

export class PenPad {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.strokes = Array.isArray(opts.strokes) ? clone(opts.strokes) : [];
    this.tool = opts.tool || 'pen';
    this.color = opts.color || PEN_COLORS[0];
    this.penOnly = !!opts.penOnly;
    this.onChange = opts.onChange || (() => { });
    this.minWidth = opts.minWidth || 900;   // 획 굵기 기준 판 너비
    this.minStrokePx = opts.minStrokePx || 1;  // 작은 판(썸네일)에서도 보이게 하는 최소 굵기
    this.drawing = false;
    this.last = null;
    this.erase = null;      // 지우개로 긁는 좌표들
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.readOnly = !!opts.readOnly;
    if (!this.readOnly) this._bind();
    this.resize();
    this._ro = new ResizeObserver(() => this.resize());
    this._ro.observe(canvas);
  }

  destroy() { this._ro && this._ro.disconnect(); }

  _bind() {
    const c = this.canvas;
    c.addEventListener('pointerdown', e => this._down(e));
    c.addEventListener('pointermove', e => this._move(e));
    c.addEventListener('pointerup', e => this._up(e));
    c.addEventListener('pointercancel', e => this._up(e));
    c.addEventListener('pointerleave', e => { if (this.drawing && e.pointerType !== 'pen') this._up(e); });
    c.addEventListener('contextmenu', e => e.preventDefault());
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

  _down(e) {
    if (this.penOnly && e.pointerType !== 'pen') return;
    if (e.button != null && e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    try { this.canvas.setPointerCapture(e.pointerId); } catch (err) { /* 무시 */ }
    const p = this._pos(e);
    this.drawing = true;
    this.pid = e.pointerId;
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

  _move(e) {
    if (!this.drawing || e.pointerId !== this.pid) return;
    if (this.penOnly && e.pointerType !== 'pen') return;
    e.preventDefault();
    const p = this._pos(e);
    if (this.tool === 'eraser') {
      this.erase.push(p);
      this._eraseAt(p);
      this.redraw();
      return;
    }
    const pts = this.cur.points;
    const prev = pts[pts.length - 1];
    if (Math.hypot(p[0] - prev[0], p[1] - prev[1]) < 0.0009) return;
    pts.push(p);
    this._segment(this.cur, pts[pts.length - 2], pts[pts.length - 1]);
  }

  _up(e) {
    if (!this.drawing) return;
    if (e && e.pointerType !== 'pen' && this.penOnly) { /* 무시 */ }
    this.drawing = false;
    this.pid = null;
    if (this.tool === 'eraser') {
      this.erase = null;
      this._emit();
      this.redraw();
      return;
    }
    if (this.cur && this.cur.points.length < 1) this.strokes.pop();
    this.cur = null;
    this._emit();
  }

  _emit() {
    const snapshot = clone(this.strokes);
    this.onChange(snapshot);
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
