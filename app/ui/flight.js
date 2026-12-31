// The movement of sideways.site: you fly through a corridor of thin frames, and on the way the camera rolls onto its side. The mark in the middle is the file itself and is never changed.
const MARK = new Image(); MARK.src = 'logo.png'; const VIOLET = (a) => `rgba(123,134,255,${a.toFixed(3)})`, AMBER = (a) => `rgba(255,177,59,${a.toFixed(3)})`; const STILL = matchMedia('(prefers-reduced-motion: reduce)');
const smooth = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };

// The sign that it is listening or at work. `near` and `far`: half the size of a frame when it appears and when it has gone by.
class Flight {
  constructor(c, { w, h, near, far, tile = 0, n = 5, round = 6, roll = true }) { Object.assign(this, { c, w, h, near, far, tile, n, round, roll }); this.g = c.getContext('2d'); this.level = 0; this.want = 0; this.pulse = 0; this.busy = 0; this.at = 0.35; this.turn = 0; }
  draw(dt, busy) {
    const o = this, g = this.g, d = window.devicePixelRatio || 1; if (o.c.width !== Math.round(o.w * d)) { o.c.width = Math.round(o.w * d); o.c.height = Math.round(o.h * d); }
    o.level += (o.want - o.level) * (o.want > o.level ? 0.42 : 0.13); o.want *= 0.9; o.busy += ((busy ? 1 : 0) - o.busy) * Math.min(1, dt * 9); o.pulse *= Math.exp(-dt * 4.4); const L = o.level, B = o.busy;
    if (!STILL.matches) { o.at += dt * (0.2 + B * 2.3 + o.pulse * 3 + L * 0.7); if (B > 0.05 || o.turn % 1) { const was = Math.floor(o.turn); o.turn += dt * 0.5 * Math.max(B, 0.4); if (B <= 0.05 && Math.floor(o.turn) > was) o.turn = Math.floor(o.turn); } }  /* one quarter turn after the other, and never stopping in the middle of one */
    g.setTransform(d, 0, 0, d, o.w / 2 * d, o.h / 2 * d); g.clearRect(-o.w / 2, -o.h / 2, o.w, o.h); const roll = o.roll ? (Math.floor(o.turn) + smooth((o.turn % 1) * 1.7)) * Math.PI / 2 : 0;
    const F = []; for (let i = 0; i < o.n; i++) { const p = ((o.at + i) / o.n) % 1, k = 1 / (1 + p * (1 / 6 - 1)), q = (k - 1) / 5; F.push({ p, x: o.near[0] + (o.far[0] - o.near[0]) * q, y: o.near[1] + (o.far[1] - o.near[1]) * q, a: Math.min(1, p * 6) * smooth((1 - p) * 2.6) }); } F.sort((a, b) => a.p - b.p);
    const strong = 0.55 + 0.45 * Math.max(B, Math.min(1, o.pulse)), line = (a) => { g.strokeStyle = `rgba(11,14,36,${(a * 0.34).toFixed(3)})`; g.lineWidth = 3.4; g.stroke(); g.strokeStyle = VIOLET(a); g.lineWidth = 1.5; g.stroke(); };  /* an edge of ink, so that the frames show on every background */ g.save(); g.rotate(roll); if (o.roll) for (let i = 1; i < F.length; i++) { const a = F[i - 1], b = F[i]; g.beginPath(); for (const [sx, sy] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) { g.moveTo(sx * a.x, sy * a.y); g.lineTo(sx * b.x, sy * b.y); } line(Math.min(a.a, b.a) * strong * 0.55); }
    for (const f of F) { g.beginPath(); if (o.roll) g.rect(-f.x, -f.y, f.x * 2, f.y * 2); else g.roundRect(-f.x, -f.y, f.x * 2, f.y * 2, o.round + f.y - o.near[1]); line(f.a * strong); } g.restore();
    if (!o.tile) return; const A = o.tile * (1 + L * 0.1 + o.pulse * 0.07), h = A / 2; if (L > 0.02) for (const [m, a] of [[13, 0.2], [6.5, 0.42]]) { const e = m * Math.min(1, L * 1.35); g.fillStyle = AMBER(a * Math.min(1, L * 1.7)); g.beginPath(); g.roundRect(-h - e, -h - e, A + 2 * e, A + 2 * e, A * 0.2135 + e); g.fill(); }  /* the voice: it spreads from the mark */
    g.imageSmoothingQuality = 'high'; if (MARK.complete && MARK.naturalWidth) g.drawImage(MARK, -h, -h, A, A);
  }
}

// The corridor behind the window: every page of it is a place further along, and going there rolls the camera.
class Corridor {
  constructor(c) { this.c = c; this.g = c.getContext('2d'); this.z = 0; this.to = 0; this.roll = 0; this.rollTo = 0; this.drift = 0; let s = 7; const r = () => (s = s * 16807 % 2147483647) / 2147483647; this.stars = Array.from({ length: 70 }, () => [r() * 9 - 4.5, r() * 6 - 3, r()]); }
  go(i) { this.to = i * 3.4; this.rollTo = i * Math.PI / 4; if (STILL.matches) { this.z = this.to; this.roll = this.rollTo; } }
  get moving() { return Math.abs(this.to - this.z) > 0.004 || Math.abs(this.rollTo - this.roll) > 0.002; }
  draw(dt) {
    const { c, g } = this, d = window.devicePixelRatio || 1, W = c.clientWidth, H = c.clientHeight; if (c.width !== Math.round(W * d) || c.height !== Math.round(H * d)) { c.width = Math.round(W * d); c.height = Math.round(H * d); } const e = 1 - Math.exp(-dt * 3.4); this.z += (this.to - this.z) * e; this.roll += (this.rollTo - this.roll) * e; if (!STILL.matches) this.drift += dt * 0.11;
    g.setTransform(d, 0, 0, d, W * 0.6 * d, H * 0.44 * d); g.clearRect(-W, -H, W * 2, H * 2); const f = Math.max(W, H * 0.8) * 0.62, yaw = -0.2, pitch = 0.07, cr = Math.cos(this.roll - 0.03), sr = Math.sin(this.roll - 0.03), cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), at = this.z + this.drift;
    const put = (x, y, z) => { const x1 = x * cy + z * sy, z1 = z * cy - x * sy, y1 = y * cp - z1 * sp, z2 = z1 * cp + y * sp; if (z2 < 0.08) return null; const X = x1 * f / z2, Y = y1 * f / z2; return [X * cr - Y * sr, X * sr + Y * cr, z2]; };
    for (const [x, y, q] of this.stars) { const z = ((q - at / 9) % 1 + 1) % 1 * 9 + 0.3, p = put(x, y, z); if (!p) continue; g.fillStyle = `rgba(236,238,248,${(0.62 * Math.min(1, (9.3 - z) / 3)).toFixed(3)})`; const s = Math.min(2.2, 2.6 / z + 0.5); g.fillRect(p[0], p[1], s, s); }
    const C = [[-1.55, -1], [1.55, -1], [1.55, 1], [-1.55, 1]]; let last = null; g.lineWidth = 1; for (let i = 0; i < 11; i++) { const z = i + 1 - (at % 1) - 0.35; const P = C.map(([x, y]) => put(x, y, z)), a = Math.max(0, 1 - z / 10.5) * 0.62; if (P.every(Boolean)) { g.strokeStyle = VIOLET(a * Math.min(1, z * 1.6)); g.beginPath(); P.forEach((p, k) => (k ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); g.stroke(); if (last) { g.strokeStyle = VIOLET(a * 0.7); g.beginPath(); P.forEach((p, k) => { g.moveTo(last[k][0], last[k][1]); g.lineTo(p[0], p[1]); }); g.stroke(); } last = P; } }
  }
}
// The corridor moves while somebody looks at its window, and rests otherwise.
function soar(c) { const sky = new Corridor(c); let t0 = 0, raf = 0, stale = true; const fly = () => { stale = true; if (!raf) { t0 = performance.now(); raf = requestAnimationFrame(loop); } }; function loop() { raf = 0; const t = performance.now(), dt = (t - t0) / 1000; if (stale || dt >= 0.03 || sky.moving) { stale = false; sky.draw(Math.min(0.06, dt)); t0 = t; } if (!document.hidden && (sky.moving || (document.hasFocus() && !STILL.matches))) raf = requestAnimationFrame(loop); } fly(); for (const e of ['focus', 'resize']) addEventListener(e, fly); document.addEventListener('visibilitychange', fly); return { sky, fly }; }
