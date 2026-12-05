/* ══════════════════════════════════════════════════════════════
   views/mooutline.js — 🎨 같은 모둠 '자리 칸'들을 '한 덩어리' 외곽선으로 감싼다 (v1.5)
   · 이제 모둠은 책상이 아니라 **자리 칸 하나하나**(짝 책상의 왼쪽 자리 / 오른쪽 자리)에 매긴다.
     → 한 책상 안에서도 왼쪽 자리는 1모둠, 오른쪽 자리는 2모둠처럼 쪼갤 수 있다.
   · 같은 모둠이면서 위아래·좌우로 붙어 있는 자리 칸들을 하나의 연결 요소(connected component)로
     묶은 뒤, 그 합집합(자리 칸 사각형 + 사이 간격)의 바깥 경계선을 닫힌 SVG path 하나로 그린다.
     · 같은 책상 안의 옆 자리 · 위아래 책상의 같은 열 자리 · 좌우 책상의 맞닿은 끝 자리까지 잇는다.
     · 다른 모둠(또는 빈자리)과 맞닿은 면은 그 자리 칸 안쪽으로 살짝 들어가 그린다
       → 이웃 모둠의 선과 겹치지 않고, 1모둠 외곽선은 1모둠 자리 칸만 감싼다.
   · 모둠 배지('4모둠' 등)는 덩어리마다 1개만, 그 덩어리의 가장 위-왼쪽 자리 칸 모서리에 붙인다.
   · 세 곳에서 같은 함수를 쓴다
       1) 학생과 함께 자리 정하기 (seatroom.js — itemSel '.sr-slot')
       2) 정보 › 자리배치도 (seating.js — itemSel '.dcell')
       3) A4 가로 출력용 파일 (seating.js — itemSel '.fscell', 출력용 HTML 안에 이 함수 소스를 그대로 넣는다)
   · ⚠️ 이 함수는 바깥 변수를 쓰지 않는 자족 함수다.
     출력용 HTML 파일에 drawGroupOutlines.toString() 으로 그대로 넣어
     인쇄·PDF 에서도 화면과 똑같은 선이 나오게 한다. (고칠 때 이 규칙을 지킬 것)
   ══════════════════════════════════════════════════════════════ */

/** 자리 칸 하나의 모둠 번호(0~10)
 *  · 새 기록: rec.slotGroups[책상][자리] — 자리 칸마다 따로
 *  · 옛 기록: rec.groups[책상] — 책상 하나에 숫자 하나 → 그 책상의 모든 자리에 같은 모둠 */
export function slotGroupAt(rec, di, k) {
  if (!rec) return 0;
  const sg = rec.slotGroups;
  if (Array.isArray(sg) && Array.isArray(sg[di])) {
    const v = Number(sg[di][k]);
    return v >= 1 && v <= 10 ? v : 0;
  }
  if (Array.isArray(rec.groups)) {
    const g = Number(rec.groups[di]);
    return g >= 1 && g <= 10 ? g : 0;
  }
  return 0;
}

export function drawGroupOutlines(opt) {
  var o = opt || {};
  var host = typeof o.host === 'string' ? document.querySelector(o.host) : o.host;
  if (!host) return null;
  var itemSel = o.itemSel || '.desk';
  var stroke = o.stroke == null ? 5 : o.stroke;
  var pad = o.pad == null ? 6 : o.pad;
  var radius = o.radius == null ? 12 : o.radius;
  var badgeDx = o.badgeDx == null ? 3 : o.badgeDx;
  var out = { count: 0, groups: [] };

  /* 이전에 그린 층은 지운다 */
  Array.prototype.slice.call(host.children).forEach(function (c) {
    if (c.className && String(c.className).indexOf('molayer') >= 0) c.remove();
  });

  var rot = o.rot === 90 || o.rot === -90 ? o.rot : 0;   // v1.5 — 화면 돌리기 보정
  var hr = host.getBoundingClientRect();
  if (!hr.width || !hr.height) return out;
  var k = 1;
  if (!rot && host.offsetWidth) k = hr.width / host.offsetWidth;    // 화면에 축소돼 보일 때(미리보기) 보정
  if (!(k > 0)) k = 1;
  var W = rot ? (host.offsetWidth || hr.height) : (host.offsetWidth || hr.width);
  var H = rot ? (host.offsetHeight || hr.width) : (host.offsetHeight || hr.height);

  /* ── 1) 모둠이 매겨진 자리 칸들 재기 ── */
  var items = [];
  Array.prototype.forEach.call(host.querySelectorAll(itemSel), function (el) {
    var m = / mo(10|[1-9])(?:\s|$)/.exec(' ' + String(el.className || '') + ' ');
    if (!m) return;
    var r = el.getBoundingClientRect();
    if (r.width < 6 || r.height < 6) return;
    var x, y, w, h;
    if (rot === 90) {
      /* 90° 돌림 — 화면에서는 (가로, 세로)가 자리 칸 기준 (세로, 가로)로 바뀐다 */
      x = r.top - hr.top; y = W - ((r.left - hr.left) + r.width); w = r.height; h = r.width;
    } else if (rot === -90) {
      x = H - ((r.top - hr.top) + r.height); y = r.left - hr.left; w = r.height; h = r.width;
    } else {
      x = (r.left - hr.left) / k; y = (r.top - hr.top) / k; w = r.width / k; h = r.height / k;
    }
    items.push({ g: +m[1], x: x, y: y, w: w, h: h });
  });
  var n = items.length;
  if (!n) return out;

  /* ── 2) 같은 모둠 + 위아래·좌우로 붙어 있으면 잇는다 (연결 요소) ── */
  var par = [];
  for (var i = 0; i < n; i++) par.push(i);
  function find(a) { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; }
  function uni(a, b) { a = find(a); b = find(b); if (a !== b) par[b] = a; }
  function ovl(a1, a2, b1, b2) { return Math.max(0, Math.min(a2, b2) - Math.max(a1, b1)); }

  function touching(A, B) {
    var vGap = A.y > B.y + B.h ? A.y - (B.y + B.h) : (B.y > A.y + A.h ? B.y - (A.y + A.h) : 0);
    var hGap = A.x > B.x + B.w ? A.x - (B.x + B.w) : (B.x > A.x + A.w ? B.x - (A.x + A.w) : 0);
    var ox = ovl(A.x, A.x + A.w, B.x, B.x + B.w);
    var oy = ovl(A.y, A.y + A.h, B.y, B.y + B.h);
    // 위아래로 이웃 — 가로로 겹치고 사이가 자리 칸 높이에 견줘 가깝다
    if (ox > Math.min(A.w, B.w) * 0.34 && vGap <= Math.max(28, Math.min(A.h, B.h) * 0.42)) return true;
    // 좌우로 이웃 — 세로로 겹치고 사이가 자리 칸 너비에 견줘 가깝다
    if (oy > Math.min(A.h, B.h) * 0.34 && hGap <= Math.max(36, Math.min(A.w, B.w) * 0.42)) return true;
    return false;
  }

  for (i = 0; i < n; i++) {
    for (var j = i + 1; j < n; j++) {
      if (items[i].g !== items[j].g) continue;
      if (touching(items[i], items[j])) uni(i, j);
    }
  }

  /* ── 3) 자리 칸마다 '같은 모둠 이웃 쪽으로는 간격을 메우고, 바깥으로는 조금만' 부풀린 사각형 ──
     · 같은 모둠 이웃 쪽: 두 자리 칸 사이 간격의 절반 + 살짝 → 간격이 메워져 한 덩어리
     · 다른 모둠·빈자리 쪽: 그 자리 칸 안쪽으로 조금 들어가 선이 이웃과 겹치지 않게 */
  function grown(idx) {
    var it = items[idx];
    var sL = -1, sR = -1, sT = -1, sB = -1;
    var lL = Infinity, lR = Infinity, lT = Infinity, lB = Infinity;
    for (var q = 0; q < n; q++) {
      if (q === idx) continue;
      var B = items[q];
      var xo = ovl(it.x, it.x + it.w, B.x, B.x + B.w);      // 가로로 겹친 길이
      var yo = ovl(it.y, it.y + it.h, B.y, B.y + B.h);      // 세로로 겹친 길이
      var same = find(idx) === find(q);
      var gap;
      if (yo > 1 && B.x + B.w <= it.x + 1) { gap = it.x - (B.x + B.w); if (same) sL = Math.max(sL, gap); else lL = Math.min(lL, gap); }
      if (yo > 1 && B.x >= it.x + it.w - 1) { gap = B.x - (it.x + it.w); if (same) sR = Math.max(sR, gap); else lR = Math.min(lR, gap); }
      if (xo > 1 && B.y + B.h <= it.y + 1) { gap = it.y - (B.y + B.h); if (same) sT = Math.max(sT, gap); else lT = Math.min(lT, gap); }
      if (xo > 1 && B.y >= it.y + it.h - 1) { gap = B.y - (it.y + it.h); if (same) sB = Math.max(sB, gap); else lB = Math.min(lB, gap); }
    }
    var inside = stroke / 2 + 0.4;                        // 다른 모둠 쪽으로 들어가는 최대 깊이
    function val(sameGap, lim) {
      if (sameGap >= 0) return sameGap / 2 + 0.8;
      if (lim === Infinity) return pad;
      return Math.min(pad, Math.max(-inside, (lim - stroke) / 2 - 0.6));
    }
    var l = val(sL, lL), r = val(sR, lR), t = val(sT, lT), b = val(sB, lB);
    return {
      l: l, r: r, t: t, b: b,
      rect: { x: it.x - l, y: it.y - t, w: it.w + l + r, h: it.h + t + b },
    };
  }

  /* ── 4) 사각형들의 합집합 → 바깥 경계선을 따라 도는 점 목록 ── */
  function uniq(arr) {
    arr = arr.slice().sort(function (a, b) { return a - b; });
    var res = [];
    for (var q = 0; q < arr.length; q++) {
      if (!res.length || Math.abs(arr[q] - res[res.length - 1]) > 0.35) res.push(arr[q]);
    }
    return res;
  }
  function keyOf(x, y) { return (Math.round(x * 20) / 20) + ',' + (Math.round(y * 20) / 20); }

  function loopsOf(rects) {
    var xs = [], ys = [];
    rects.forEach(function (r) { xs.push(r.x, r.x + r.w); ys.push(r.y, r.y + r.h); });
    xs = uniq(xs); ys = uniq(ys);
    var nx = xs.length - 1, ny = ys.length - 1;
    if (nx < 1 || ny < 1) return [];
    function covered(a, b) {
      if (a < 0 || b < 0 || a >= nx || b >= ny) return false;
      var cx = (xs[a] + xs[a + 1]) / 2, cy = (ys[b] + ys[b + 1]) / 2;
      for (var q = 0; q < rects.length; q++) {
        var r = rects[q];
        if (cx > r.x && cx < r.x + r.w && cy > r.y && cy < r.y + r.h) return true;
      }
      return false;
    }
    // 경계에 놓인 변 — 진행 방향의 오른쪽이 늘 '안쪽'이 되게 방향을 맞춘다
    var segs = [];
    for (var a = 0; a < nx; a++) {
      for (var b = 0; b < ny; b++) {
        if (!covered(a, b)) continue;
        if (!covered(a, b - 1)) segs.push([xs[a], ys[b], xs[a + 1], ys[b]]);
        if (!covered(a + 1, b)) segs.push([xs[a + 1], ys[b], xs[a + 1], ys[b + 1]]);
        if (!covered(a, b + 1)) segs.push([xs[a + 1], ys[b + 1], xs[a], ys[b + 1]]);
        if (!covered(a - 1, b)) segs.push([xs[a], ys[b + 1], xs[a], ys[b]]);
      }
    }
    var from = {}, used = [], loops = [];
    segs.forEach(function (s, si) {
      var kk = keyOf(s[0], s[1]);
      (from[kk] = from[kk] || []).push(si);
    });
    for (var si = 0; si < segs.length; si++) {
      if (used[si]) continue;
      var pts = [], cur = si, guard = 0;
      while (cur != null && guard++ < 6000) {
        used[cur] = 1;
        var s2 = segs[cur];
        pts.push([s2[0], s2[1]]);
        var cands = from[keyOf(s2[2], s2[3])] || [], nxt = null;
        for (var c = 0; c < cands.length; c++) { if (!used[cands[c]]) { nxt = cands[c]; break; } }
        cur = nxt;
      }
      if (pts.length > 3) loops.push(pts);
    }
    return loops;
  }

  function straight(pts) {
    var res = [];
    for (var q = 0; q < pts.length; q++) {
      var a = res[res.length - 1], b = pts[q], c = pts[(q + 1) % pts.length];
      if (a && Math.abs((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) < 0.01) continue;
      res.push(b);
    }
    return res.length > 2 ? res : pts;
  }

  function f(v) { return Math.round(v * 10) / 10; }

  function pathOf(pts) {
    var m = pts.length;
    if (m < 3) return '';
    var d = '';
    for (var q = 0; q < m; q++) {
      var v = pts[q], a = pts[(q - 1 + m) % m], b = pts[(q + 1) % m];
      var la = Math.hypot(v[0] - a[0], v[1] - a[1]) || 1;
      var lb = Math.hypot(b[0] - v[0], b[1] - v[1]) || 1;
      var rr = Math.max(0, Math.min(radius, la / 2 - 0.2, lb / 2 - 0.2));
      var p1x = v[0] + (a[0] - v[0]) / la * rr, p1y = v[1] + (a[1] - v[1]) / la * rr;
      var p2x = v[0] + (b[0] - v[0]) / lb * rr, p2y = v[1] + (b[1] - v[1]) / lb * rr;
      d += (q === 0 ? 'M' : 'L') + f(p1x) + ',' + f(p1y);
      d += 'Q' + f(v[0]) + ',' + f(v[1]) + ' ' + f(p2x) + ',' + f(p2y);
    }
    return d + 'Z';
  }

  /* ── 5) 덩어리마다 path + 배지 하나 ── */
  var NS = 'http://www.w3.org/2000/svg';
  var layer = document.createElement('div');
  layer.className = 'molayer';
  var svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 ' + f(W) + ' ' + f(H));
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  layer.appendChild(svg);

  var seen = {};
  for (i = 0; i < n; i++) {
    var root = find(i);
    if (seen[root]) continue;
    seen[root] = 1;
    var idxs = [];
    for (var q2 = 0; q2 < n; q2++) if (find(q2) === root) idxs.push(q2);
    var grows = idxs.map(grown);
    var rects = grows.map(function (g) { return g.rect; });
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    rects.forEach(function (r) {
      minX = Math.min(minX, r.x); minY = Math.min(minY, r.y);
      maxX = Math.max(maxX, r.x + r.w); maxY = Math.max(maxY, r.y + r.h);
    });
    var loops = loopsOf(rects);
    var ds = [];
    loops.forEach(function (pts) {
      var d = pathOf(straight(pts));
      if (!d) return;
      var p = document.createElementNS(NS, 'path');
      p.setAttribute('d', d);
      p.setAttribute('class', 'mopath mo' + items[idxs[0]].g);
      p.setAttribute('fill', 'none');
      p.setAttribute('stroke-width', String(stroke));
      p.setAttribute('stroke-linejoin', 'round');
      p.setAttribute('stroke-linecap', 'round');
      svg.appendChild(p);
      ds.push(d);
    });
    if (!ds.length) continue;
    // 배지 — 덩어리 안에서 '가장 위-왼쪽 자리 칸'의 모서리에 (ㄱ자처럼 비어 있는 자리가 있어도 엉뚱한 칸 위에 붙지 않게)
    var aIdx = 0;
    for (var q3 = 1; q3 < idxs.length; q3++) {
      var it3 = items[idxs[q3]], an3 = items[aIdx];
      if (it3.y < an3.y - 0.5 || (Math.abs(it3.y - an3.y) <= 0.5 && it3.x < an3.x)) aIdx = q3;
    }
    var anchor = grows[aIdx];
    var badge = document.createElement('span');
    badge.className = 'mo-badge mo' + items[idxs[0]].g;
    badge.textContent = items[idxs[0]].g + '모둠';
    badge.style.left = f(anchor.rect.x + badgeDx) + 'px';
    badge.style.top = f(anchor.rect.y + 1) + 'px';
    layer.appendChild(badge);
    out.groups.push({
      g: items[idxs[0]].g, desks: idxs.length,
      x: f(minX), y: f(minY), w: f(maxX - minX), h: f(maxY - minY), d: ds[0],
    });
  }
  out.count = out.groups.length;
  if (!out.count) return out;
  host.appendChild(layer);
  return out;
}
