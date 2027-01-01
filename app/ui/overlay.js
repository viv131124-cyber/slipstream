// Everything Slipstream shows on top of the desktop. It only draws: the engine's events come in through ov.on(type, data), and what the person does goes out through bridge.send().
const $ = (s, r = document) => r.querySelector(s); const bridge = window.host || { send() {}, on() {} }; const now = () => performance.now(); const clamp = (v, a, b) => Math.max(a, Math.min(b, v)); const mix = (a, b, t) => a + (b - a) * t;
const el = (t, c, p) => { const e = document.createElement(t); if (c) e.className = c; if (p) p.append(e); return e; }; const svg = (t, a, p) => { const e = document.createElementNS('http://www.w3.org/2000/svg', t); for (const k in a) e.setAttribute(k, a[k]); if (p) p.append(e); return e; };
const geo = { ox: 0, oy: 0, k: 1, top: 0 };  /* top: how much of the screen is taken by a menu bar */ const X = (x) => (x - geo.ox) / geo.k, Y = (y) => (y - geo.oy) / geo.k;  // pixels of the real screen -> ours
const hud = $('#hud'), bar = $('#bar'), pill = $('#pill'), tile = $('#tile'), label = $('#label'), say = $('#say'), stopB = $('#stop'), agent = $('#agent'), arrow = $('#arrowsvg'), tail = $('#tail'), confirmEl = $('#confirm'), layer = $('#layer'), ink = $('#ink'), root = document.documentElement.style;
let mode = null, working = false, task = 0, wordsT = 0; const opt = { words: false }, words = $('#words');

// --- the mark at the top, and the frames that leave the bar while it works
const orb = new Flight($('#orb'), { w: 280, h: 176, near: [21, 13], far: [150, 94], tile: 54 }), wake = new Flight($('#wake'), { w: 532, h: 140, near: [214, 24], far: [262, 66], n: 3, round: 25, roll: false });

// --- what is going on: under the mark, or in the empty bar
let labelT = ''; const HINT = say.placeholder;
function setLabel(t) { if (!t || t === labelT) return; labelT = t; const b = $('b', label); b.textContent = t; label.style.width = b.offsetWidth + 1 + 'px'; report(); } const barHint = () => { say.placeholder = working && next ? next : HINT; };
// Where something of ours can be pressed: the places where it all comes to rest, also while it still moves. What is on its way out does not count any more.
const spot = (e) => { let x = 0, y = 0; for (let n = e; n && n !== document.body; n = n.offsetParent) { x += n.offsetLeft - (n === hud || n === bar ? n.offsetWidth / 2 : 0); y += n.offsetTop; } return [Math.max(0, x), Math.max(0, y), e.offsetWidth, e.offsetHeight]; }; const places = () => [...document.querySelectorAll('[data-hit],.x')].filter((e) => !e.closest('[hidden],.out,.yes,.no')).map(spot).filter((r) => r[2] && r[3]);
let repT = 0; function report(atOnce) { const f = () => bridge.send('boxes', mode ? places() : []); if (atOnce) f(); clearTimeout(repT); repT = setTimeout(f, 280); }

// --- the agent's own pointer
const A = { x: 0, y: 0, a: 0, on: false, mv: null, press: 0, idle: 0, rings: 0 };
function home() { const r = (mode === 'text' ? bar : tile).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
function cursor(d) {
  const x = X(d.x), y = Y(d.y); if (!A.on) { const h = home(); A.on = true; A.x = h.x; A.y = h.y; agent.hidden = false; } agent.classList.remove('off', 'pen'); A.idle = now(); const dx = x - A.x, dy = y - A.y, len = Math.hypot(dx, dy); if (d.raw || len < 2) { A.x = x; A.y = y; A.mv = null; if (d.click) ring(x, y); return kick(); }
  const pts = d.path ? d.path.map(([px, py]) => [X(px), Y(py)]) : null; const side = dx * 0.6 + dy > 0 ? 1 : -1, off = Math.min(70, len * 0.13) * side; A.mv = { x0: A.x, y0: A.y, x, y, cx: A.x + dx / 2 - dy / len * off, cy: A.y + dy / 2 + dx / len * off, t: now(), ms: Math.max(90, d.ms || 110), click: d.click, pts, len }; kick();
}
function stepAgent(t) {
  const m = A.mv; let sp = 0, dir = 0; if (m) { let u = clamp((t - m.t) / m.ms, 0, 1); const e = m.pts ? u : 1 - Math.pow(1 - u, 3); let nx, ny; if (m.pts) { const L = []; let tot = 0; for (let i = 1; i < m.pts.length; i++) { tot += Math.hypot(m.pts[i][0] - m.pts[i - 1][0], m.pts[i][1] - m.pts[i - 1][1]); L.push(tot); } let at = e * tot, i = 0; while (i < L.length - 1 && L[i] < at) i++; const s0 = i ? L[i - 1] : 0, f = (at - s0) / Math.max(1e-6, L[i] - s0); nx = mix(m.pts[i][0], m.pts[i + 1][0], f); ny = mix(m.pts[i][1], m.pts[i + 1][1], f); } else { const q = 1 - e; nx = q * q * m.x0 + 2 * q * e * m.cx + e * e * m.x; ny = q * q * m.y0 + 2 * q * e * m.cy + e * e * m.y; } dir = Math.atan2(ny - A.y, nx - A.x); sp = Math.hypot(nx - A.x, ny - A.y); A.x = nx; A.y = ny; if (u >= 1) { A.mv = null; if (m.click) { ring(m.x, m.y); A.press = 1; } } }
  let want = 0; if (m && m.len > 46 && sp > 1.2) { want = dir + Math.PI * 0.75; } let da = want - A.a; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI; A.a += da * (m ? 0.42 : 0.2); A.press *= 0.8; agent.style.transform = `translate3d(${A.x.toFixed(1)}px,${A.y.toFixed(1)}px,0)`; arrow.style.transform = `rotate(${(A.a * 57.3).toFixed(1)}deg) scale(${(1 - A.press * 0.2).toFixed(3)})`;
  if (sp > 3) { const l = Math.min(170, sp * 5.5); tail.style.width = l + 'px'; tail.style.opacity = Math.min(0.85, sp / 26); tail.style.transform = `translate(4px,4px) rotate(${(dir * 57.3 + 180).toFixed(1)}deg)`; } else tail.style.opacity = Math.max(0, +tail.style.opacity - 0.12); return !!m || Math.abs(da) > 0.01 || A.press > 0.01 || +tail.style.opacity > 0;
}
function ring(x, y) { if (now() - A.rings < 70) return; A.rings = now(); const r = el('i', 'ring', layer); r.style.left = x + 'px'; r.style.top = y + 'px'; setTimeout(() => r.remove(), 360); }

// --- answers: written by a small square that rolls out of the card when it is finished
const bubs = new Map(); let shown = [];
// Words are shown beside the thing they are about, unless there are very many of them. `d`: its place on the real screen, with px and py if one point in it is meant. null: that is no use, because it is not on this screen or nearly fills it.
const BIG = 0.42, GAP = 15, LONG = 420; const inter = (x, y, w, h, r, m = 0) => Math.max(0, Math.min(x + w + m, r[0] + r[2]) - Math.max(x - m, r[0])) * Math.max(0, Math.min(y + h + m, r[1] + r[3]) - Math.max(y - m, r[1]));
function nearOf(d) {
  if (!d) return null; let x = X(d.x), y = Y(d.y), w = d.w / geo.k, h = d.h / geo.k; if (d.px !== undefined && (w > 460 || h > 130)) { x = X(d.px); y = Y(d.py); w = h = 0; } if (w < 4 && h < 4) { x -= 7; y -= 7; w = h = 14; }
  const l = Math.max(0, x), t = Math.max(0, y), r = Math.min(innerWidth, x + w), b = Math.min(innerHeight, y + h); return r - l < 2 || b - t < 2 || (r - l) * (b - t) > innerWidth * innerHeight * BIG ? null : { x: l, y: t, w: r - l, h: b - t };
}
// What words must not lie on: the mark or the bar, a question, labels, and other words.
const walls = (me) => [...[mode === 'text' ? bar : hud, confirmEl, ...document.querySelectorAll('.note')].filter((e) => !e.hidden && !/\b(?:yes|no|out)\b/.test(e.className)).map(spot), ...shown.filter((o) => o !== me && !o.closed && o.x !== undefined).map((o) => [o.x, o.y, o.e.offsetWidth, o.e.offsetHeight])];
class Bubble {
  constructor(id, at, d = {}) {
    this.raw = d.near; this.n = d.near ? d.near.n : 0; this.near = nearOf(d.near); const o = this.near || { x: 0, y: 0 }; this.round = (d.round || []).map((r) => [X(r[0]) - o.x, Y(r[1]) - o.y, r[2] / geo.k, r[3] / geo.k]).filter((r) => r[2] * r[3] < innerWidth * innerHeight * 0.2);
    this.id = id; this.task = task; this.q = ''; this.text = ''; this.at = at; this.e = el('div', 'bub', layer); this.e.innerHTML = '<div class="tx"></div><button class="x" aria-label="Close">×</button><i class="tip" hidden></i>'; this.tx = $('.tx', this.e); this.tip = $('.tip', this.e); this.pen = el('i', 'pen', this.tx); this.e.style.maxWidth = this.wide() + 'px'; this.e.style.width = 'max-content'; $('.x', this.e).onclick = () => this.close(); agent.classList.add('off'); this.place(); shown.push(this); kick();
  }
  tie(d) { if (this.n && this.n !== d.n) bridge.send('closed', this.n); this.raw = d; this.n = d.n; this.side = null; this.place(); }
  add(t) { if (this.let) { clearTimeout(this.t); this.let = this.over = false; this.tx.append(this.pen); } this.q += t; kick(); }  /* more to say after all */
  again() { if (this.let) { clearTimeout(this.t); this.stay(); } }  /* the same once more: it only stays longer */
  wide() { return Math.min(this.near ? 368 * Math.min(1.7, styled.size || 1) : 566, innerWidth - 60); }
  stay() { this.t = setTimeout(() => this.close(), this.brief ? 5200 : (this.near ? 9000 : 16000) + this.text.length * 90); }  /* beside a thing it may be in the way */
  // Quick, but never so quick that it just appears.
  write(dt) { if (!this.q) { if (this.over && !this.let) this.leave(); return false; } const n = Math.max(1, Math.ceil(this.q.length * 0.09 + dt * 75)); let cut = Math.min(this.q.length, n); const part = this.q.slice(0, cut); this.q = this.q.slice(cut); this.text += part; const s = document.createElement('span'); s.textContent = part; this.tx.insertBefore(s, this.pen); this.fit(); return true; }
  fit() { this.place(); if (this.at) for (const o of shown) if (!o.at && !o.closed) o.place(); }
  // An answer keeps clear of the words that belong to a drawing. It is still being written, so what counts is how wide it may get.
  below(y, h) { const W = Math.min(566, innerWidth - 60), l = (innerWidth - W) / 2 - 10; for (let k = 0; k < 4; k++) { const b = shown.find((o) => o !== this && (o.at || o.near) && !o.closed && o.x < l + W + 20 && o.x + o.e.offsetWidth > l && o.y < y + h + 10 && o.y + o.e.offsetHeight > y - 10); if (!b) break; y = b.y + b.e.offsetHeight + 14; } return y; }
  place() { if (!this.at && this.raw) { this.near = this.text.length + this.q.length > LONG ? null : nearOf(this.raw); this.dress(); if (this.near) return this.beside(); } const w = this.e.offsetWidth, h = this.e.offsetHeight; let x, y; if (this.at) { x = this.at.x; y = this.at.y; } else { const top = mode === 'text' ? bar.offsetTop + bar.offsetHeight + 26 : hud.offsetTop + hud.offsetHeight + 28; let yy = top; for (const b of shown) { if (b === this) break; if (!b.at && !b.near && !b.closed) yy += b.e.offsetHeight + 14; } x = innerWidth / 2 - w / 2; y = this.below(yy, h); } this.x = clamp(x, 12, innerWidth - w - 12); this.y = clamp(y, 8, innerHeight - h - 8); this.e.style.left = this.x + 'px'; this.e.style.top = this.y + 'px'; report(); }
  dress() { const y = !!this.near; if (this.e.classList.contains('near') === y && this.had) return; this.had = true; this.side = null; this.e.classList.toggle('near', y); this.e.style.maxWidth = this.wide() + 'px'; if (!y) { this.e.style.width = 'max-content'; this.e.style.minHeight = ''; this.tip.hidden = true; } }
  // How big it gets with all the words that are known by now: it is that big at once, and the words are written into it. If they are all known from the start, the lines are made about equally long and the box fits them closely.
  full() { const k = [this.text.length + this.q.length, !!this.let, styled.size || 1, innerWidth].join(); if (this.fullK === k) return this.fullS; if (this.snug === undefined && this.text + this.q) this.snug = !!this.over; const m = el('div', 'bub near', layer); m.style.cssText = `visibility:hidden;animation:none;transition:none;left:0;top:0;width:max-content;max-width:${this.wide()}px`; const t = el('div', 'tx', m); t.textContent = this.text + this.q; if (!this.let) el('i', 'pen', t); if (this.snug) t.style.textWrap = 'balance'; let r = m.getBoundingClientRect(), w = Math.ceil(r.width); if (this.snug) { const g = document.createRange(); g.selectNodeContents(t); const e = Math.max(...[...g.getClientRects()].map((x) => x.right)); w = Math.min(w, Math.ceil(e - r.left + parseFloat(getComputedStyle(t).paddingRight) + 2)); t.style.textWrap = ''; m.style.width = w + 'px'; r = m.getBoundingClientRect(); } m.remove(); this.fullK = k; return (this.fullS = [w, Math.ceil(r.height)]); }
  // Where it would lie on one side of the thing, and how much there is against it: no room there, something of ours in the way, or covering what is around the thing. dx, dy: moved on, past something of ours.
  on(s, k, w, h, dx = 0, dy = 0) {
    const t = this.near, cx = t.x + t.w / 2, cy = t.y + t.h / 2, row = s === 'right' || s === 'left', x = dx + (s === 'right' ? t.x + t.w + GAP : s === 'left' ? t.x - GAP - w : s === 'in' ? [t.x + t.w - w - 12, t.x + 12][k & 1] : [t.x - 2, cx - w / 2, t.x + t.w - w + 2][k]), y = dy + (row ? [cy - 24, cy - h / 2, cy - h + 24][k] : s === 'below' ? t.y + t.h + GAP : s === 'above' ? t.y - GAP - h : [t.y + t.h - h - 12, t.y + 12][k >> 1]);
    const x1 = clamp(x, 10, innerWidth - w - 10), y1 = clamp(y, geo.top + 8, innerHeight - h - 8); let c = { right: 0, below: 2, left: 4, above: 5, in: 2000 }[s] + k + Math.hypot(dx, dy) * 0.7, wall = null; if (s !== 'in' && Math.abs(row ? x1 - x : y1 - y) > 0.5) c += 4000; for (const r of this.walls) if (inter(x1, y1, w, h, r, 6)) { c += 1000; wall = wall || r; } for (const r of this.round) c += inter(x1, y1, w, h, [r[0] + t.x, r[1] + t.y, r[2], r[3]]) / (w * h) * 40; return { s, k, x: x1, y: y1, c, dx, dy, wall };
  }
  // The best of all sides. Where something of ours is in the way, it is moved on past that.
  choose(w, h) {
    let b = null; const see = (s, k, dx, dy, n) => {
      const o = this.on(s, k, w, h, dx, dy); if (this.side && this.side.s === s && this.side.k === k) o.c -= 6; if (!b || o.c < b.c) b = o; if (!o.wall || n > 2 || s === 'in') return; const r = o.wall, left = r[0] - 7 - w - o.x, right = r[0] + r[2] + 7 - o.x, up = r[1] - 7 - h - o.y, down = r[1] + r[3] + 7 - o.y;
      for (const [x, y] of { right: [[right, 0], [0, up], [0, down]], left: [[left, 0], [0, up], [0, down]], below: [[0, down], [left, 0], [right, 0]], above: [[0, up], [left, 0], [right, 0]] }[s]) see(s, k, dx + x, dy + y, n + 1);
    }; for (const s of ['right', 'below', 'left', 'above', 'in']) for (let k = 0; k < (s === 'in' ? 4 : 3); k++) see(s, k, 0, 0, 0); return b;
  }
  // The side on which it is the least in the way. It stays on that side while it is being written and while the thing moves, as long as there is room.
  beside() {
    const [w, h] = this.full(), t = this.near; this.walls = walls(this); let p = this.side && !this.side.dx && !this.side.dy && this.on(this.side.s, this.side.k, w, h); if (!p || p.c >= 1000) { const b = this.side = this.choose(this.over ? w : Math.max(w, Math.min(this.wide(), 250)), this.over ? h : Math.max(h, 92)); p = this.on(b.s, b.k, w, h, b.dx, b.dy); if (p.wall || p.c >= 2000) { this.side = this.choose(w, h); p = this.side; } }
    this.x = p.x; this.y = p.y; const e = this.e.style; e.width = w + 'px'; e.minHeight = h + 'px'; e.left = p.x + 'px'; e.top = p.y + 'px';
    const row = p.s === 'right' || p.s === 'left', [a, l, b, m] = row ? [p.y, h, t.y, t.h] : [p.x, w, t.x, t.w], lo = Math.max(a + 17, b + Math.min(8, m / 2)), hi = Math.min(a + l - 17, b + m - Math.min(8, m / 2)), at = clamp(b + m / 2, lo, hi) - a; this.tip.hidden = p.s === 'in' || lo > hi + 1; this.tip.className = 'tip ' + p.s; this.tip.style.cssText = row ? `top:${at - 6}px` : `left:${at - 6}px`; e.transformOrigin = { right: `0 ${at}px`, left: `100% ${at}px`, below: `${at}px 0`, above: `${at}px 100%`, in: '50% 50%' }[p.s]; report();
  }
  end(brief) { this.over = true; this.brief = brief; kick(); }
  leave() {
    this.let = true; const a = this.pen.getBoundingClientRect(), b = this.e.getBoundingClientRect(), s = el('i', 'sq', this.e), d = Math.round((b.right - a.left + 18) / 12) * 12; this.pen.remove(); this.fit(); s.style.left = a.left - b.left - 1 + 'px'; s.style.top = a.top - b.top - 1 + 'px'; const ms = Math.min(620, 240 + d * 0.9);
    s.animate([{ transform: 'none' }, { transform: `translateX(${d}px) rotate(${d / 12 * 90}deg)` }], { duration: ms, easing: 'cubic-bezier(.35,.1,.3,1)', fill: 'forwards' }); setTimeout(() => s.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: 'forwards' }).finished.then(() => s.remove(), () => {}), ms + 60);
    setTimeout(() => { if (this.closed) return; const r = this.e.getBoundingClientRect(); if (A.on && !A.mv && !this.near && now() - A.idle > 700) { A.x = r.right + 20; A.y = r.bottom - 22; agent.style.transform = `translate3d(${A.x}px,${A.y}px,0)`; } agent.classList.remove('off'); }, ms); this.stay();
  }
  close() { if (this.closed) return; this.closed = true; clearTimeout(this.t); if (this.n) bridge.send('closed', this.n); this.e.classList.add('out'); report(true); bubs.delete(this.id); shown = shown.filter((b) => b !== this); setTimeout(() => { this.e.remove(); for (const b of shown) if (!b.at) b.place(); }, 240); }
}
function bubble(d) {
  let b = bubs.get(d.id); if (b && d.whole) { if (b.text + b.q === d.text) { if (d.near) b.tie(d.near); return b.again(); } b.close(); b = null; } if (!b) { if (!d.text && !d.more) return; for (const o of [...shown]) if (o.task !== task || o.brief) o.close(); if (shown.filter((o) => !o.at).length >= 3) shown.find((o) => !o.at).close(); b = new Bubble(d.id, null, d); bubs.set(d.id, b); if (d.end) d = { ...d, more: d.text, text: undefined }; }
  if (d.more) b.add(d.more); if (d.whole) { b.add(d.text); b.end(d.brief); } if (d.end) b.end(); if (b.near && !b.text) b.place();
}

// --- drawings and notes
let marks = [];
const drawLine = (path, ms, cls = '') => { const g = svg('g', { class: cls }, ink); for (const c of ['e', 'd']) { const p = svg('path', { d: path, class: c }, g), L = p.getTotalLength() + 1; p.style.strokeDasharray = L; p.style.strokeDashoffset = L; p.getBoundingClientRect(); p.animate([{ strokeDashoffset: L }, { strokeDashoffset: 0 }], { duration: ms, easing: 'cubic-bezier(.4,.1,.3,1)', fill: 'forwards' }); } return g; };  // amber with an edge of ink: it can be seen on white and on black
function note(x, y, text) { const e = el('div', 'note', layer); e.textContent = text; el('button', 'x', e).textContent = '×'; $('.x', e).onclick = () => rub([e]); e.style.left = clamp(x, 10, innerWidth - 60) + 'px'; e.style.top = clamp(y, 6, innerHeight - 40) + 'px'; const r = e.getBoundingClientRect(); if (r.right > innerWidth - 8) e.style.left = Math.max(8, innerWidth - 8 - r.width) + 'px'; report(); return e; }
function rub(list) { for (const e of list) { e.classList.add('out'); setTimeout(() => e.remove(), 260); } if (list.length) report(true); marks = marks.filter((m) => !list.includes(m)); }
function pen(x, y) { if (!A.on) { A.on = true; agent.hidden = false; } A.mv = null; A.x = x; A.y = y; A.idle = now(); agent.classList.remove('off'); agent.classList.add('pen'); agent.style.transform = `translate3d(${x}px,${y}px,0)`; }
function draw(d) {
  const x = X(d.x), y = Y(d.y), b = d.box && { x: X(d.box.x), y: Y(d.box.y), w: d.box.w / geo.k, h: d.box.h / geo.k }; const add = (...e) => marks.push(...e.filter(Boolean)); while (marks.length > 40) rub([marks[0]]);
  if (d.kind === 'note') { add(note(x, y, d.text)); return; }
  if (d.kind === 'tick' || d.kind === 'cross') { const px = b ? b.x - 30 : x, py = b ? b.y + b.h / 2 : y; add(d.kind === 'tick' ? drawLine(`M${px - 9} ${py + 1} l7 8 l13 -17`, 170, 'tick') : drawLine(`M${px - 8} ${py - 8} l16 16 M${px + 8} ${py - 8} l-16 16`, 190, 'cross')); if (d.text) add(note(px + 19, py - 16, d.text)); return; }
  if (d.kind === 'circle') { const c = b || { x: x - 34, y: y - 34, w: 68, h: 68 }, w = c.w / 2 + 10, h = c.h / 2 + 10, cx = c.x + c.w / 2, cy = c.y + c.h / 2, q = Math.min(10, w, h), t = -0.026 * Math.min(1, 160 / w), P = (px, py) => `${(cx + px * Math.cos(t) - py * Math.sin(t)).toFixed(1)} ${(cy + px * Math.sin(t) + py * Math.cos(t)).toFixed(1)}`;  /* a frame, turned a little */ add(drawLine(`M${P(-w + q, -h)}L${P(w - q, -h)}Q${P(w, -h)} ${P(w, -h + q)}L${P(w, h - q)}Q${P(w, h)} ${P(w - q, h)}L${P(-w + q, h)}Q${P(-w, h)} ${P(-w, h - q)}L${P(-w, -h + q)}Q${P(-w, -h)} ${P(-w + q, -h)}Z`, 330)); if (d.text) { const n = new Bubble('d' + Math.random(), { x: cx + w + 16, y: cy - h - 12 }); n.add(d.text); n.end(); } return; }
  // point: words beside the thing, and an arrow drawn from them to it
  const right = x < innerWidth * 0.6, down = y < innerHeight * 0.3, hw = b ? b.w / 2 : 6, hh = b ? b.h / 2 : 6; let bx = right ? x + hw + 84 : x - hw - 84, by = down ? y + hh + 34 : y - hh - 84; const lid = (mode === 'text' ? bar : hud).getBoundingClientRect(), wide = Math.min(566, (d.text || '').length * 9.6 + 44); if (d.text && mode && by < lid.bottom + 6 && by + 52 > lid.top && (right ? bx < lid.right && bx + wide > lid.left : bx > lid.left && bx - wide < lid.right)) by = lid.bottom + 12;  /* not under the bar or the mark */ let t = null; if (d.text) { t = new Bubble('p' + Math.random(), { x: bx, y: by }); if (!right) { t.at.x = bx - wide; t.place(); } t.add(d.text); t.end(); }
  const sx = bx + (right ? -16 : 16), sy = by + (down ? 14 : 34), ang = Math.atan2(y - sy, x - sx), ex = x - Math.cos(ang) * Math.min(hw + 9, Math.abs(Math.cos(ang)) > 0.01 ? (hw + 9) / Math.abs(Math.cos(ang)) * 0.75 : 1e9), ey = y - Math.sin(ang) * Math.min(hh + 9, 30); const q = drawLine(`M${sx} ${sy} L${ex} ${ey}`, 240); add(q); const h = (o) => `${ex - Math.cos(ang + o) * 19} ${ey - Math.sin(ang + o) * 19}`; setTimeout(() => add(drawLine(`M${h(0.62)} L${ex} ${ey} L${h(-0.62)}`, 120)), 215);
}
function clearAll() { for (const b of [...shown]) b.close(); rub([...marks]); }
function style(d) { if (d.text) { root.setProperty('--text', d.text); root.setProperty('--note', d.text); } if (d.bubble) { root.setProperty('--bub', d.bubble); if (!d.arrow) root.setProperty('--arrow', d.bubble); } if (d.arrow) root.setProperty('--arrow', d.arrow); if (d.size) root.setProperty('--size', d.size); styled = { ...styled, ...d }; for (const b of shown) b.fit(); }
let styled = {};
function defaults() { if (!styled.bubble) root.removeProperty('--bub'); if (!styled.text) { root.removeProperty('--text'); root.removeProperty('--note'); } if (!styled.arrow && !styled.bubble) root.removeProperty('--arrow'); }

// --- "Tab to send it now"
let conT = 0, tickT = null; const untick = () => { clearInterval(tickT); tickT = null; };
function ask(d) {
  confirmEl.className = ''; confirmEl.hidden = false; $('span', confirmEl).textContent = `to ${d.what}${d.kind === 'count' ? ' now' : ''}`; const left = $('b', confirmEl), line = $('i', confirmEl), end = now() + (d.ms || 0), say = () => { left.textContent = `${Math.max(0, (end - now()) / 1000).toFixed(1)} s`; }; line.getAnimations().forEach((a) => a.cancel()); untick(); left.hidden = !d.ms; if (d.ms) { say(); tickT = setInterval(say, 100); line.animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], { duration: d.ms, fill: 'forwards' }); }
  clearTimeout(conT); const w = confirmEl.offsetWidth; let x, y; if (d.x != null) { const tx = X(d.x), ty = Y(d.y); x = tx + 19; y = ty - 68; if (x + w > innerWidth - 10) x = tx - w - 10; if (y < geo.top + 8) y = ty + 40; } else { x = innerWidth / 2 - w / 2; y = (mode === 'text' ? bar.offsetTop + bar.offsetHeight : hud.offsetTop + hud.offsetHeight) + 22; } confirmEl.style.left = clamp(x, 10, innerWidth - w - 10) + 'px'; confirmEl.style.top = y + 'px'; for (const b of shown) if (b.near) b.place(); report(true);
}
function asked(d) { untick(); confirmEl.classList.add(d.yes ? 'yes' : 'no'); report(true); clearTimeout(conT); conT = setTimeout(() => { confirmEl.hidden = true; }, d.yes ? 260 : 190); }

// --- switching between talking and typing
// The very first picture is slow: letters, logo and graphics card have to get ready for it. So everything is drawn once at the start, too faint to be seen, before anybody asks.
let warmT = 0, warmB = null; function cool() { if (!warmB) return; clearTimeout(warmT); warmB.remove(); warmB = null; hud.hidden = bar.hidden = true; document.body.classList.remove('warm'); }
function warm() { if (mode || warmB) return; document.body.classList.add('warm'); warmB = el('div', 'bub', layer); warmB.textContent = 'Slipstream 0123456789'; hud.hidden = bar.hidden = false; kick(); warmT = setTimeout(cool, 600); }
function setMode(m) {
  if (m === mode) return; cool(); const was = mode; mode = m; defaults(); clearTimeout(flashT); held = 0; took(0); const show = (e, yes) => { if (yes) { e.hidden = false; e.classList.add('out'); e.getBoundingClientRect(); e.classList.remove('out'); } else if (!e.hidden) { e.classList.add('out'); setTimeout(() => { if (e.classList.contains('out')) e.hidden = true; }, 240); } }; show(hud, m === 'voice'); show(bar, m === 'text'); if (m === 'voice') { labelT = ''; setLabel('Listening'); orb.pulse = 1; } if (m === 'text') { say.value = ''; setTimeout(() => say.focus(), 30); } report(!m);
  words.hidden = true; if (!m) { clearAll(); confirmEl.hidden = true; untick(); A.on = false; agent.hidden = true; setWorking(false); } else if (was) for (const b of shown) b.place(); kick();
}
function setWorking(on) { working = on; bar.classList.toggle('busy', on); hud.classList.toggle('busy', on); barHint(); kick(); }
/* How long it took is said in the colour for time. */
const took = (ms) => { for (const e of document.querySelectorAll('.took')) { e.hidden = !ms; if (ms) e.textContent = `${e.parentNode === bar ? 'Done · ' : ''}${(ms / 1000).toFixed(ms < 9950 ? 1 : 0)} s`; } };
let flashT = 0; function flash(text, ms, done) { clearTimeout(flashT); if (mode === 'voice') setLabel(text); if (done) { orb.pulse = wake.pulse = 1; took(done); kick(); } held = now() + ms; flashT = setTimeout(() => { held = 0; took(0); setLabel(next || (working ? 'Working' : 'Listening')); report(); }, ms); }
let held = 0, next = '';

const on = {
  geo: (d) => { Object.assign(geo, d); root.setProperty('--top', geo.top + 'px'); report(); }, pos: (d) => { for (const e of [hud, bar]) { e.style.left = clamp(d.x * innerWidth, 60, innerWidth - 60) + 'px'; e.style.top = clamp(d.y * innerHeight, geo.top + 4, innerHeight - 90) + 'px'; } report(); }, mode: (d) => setMode(d.mode), working: (d) => setWorking(d.on), label: (d) => { next = d.text; if (d.working && held) { clearTimeout(flashT); held = 0; took(0); } if (!held) setLabel(d.text || 'Listening'); barHint(); }, level: (d) => { orb.want = Math.max(orb.want, clamp(d.v * 7, 0, 1)); }, cursor, bubble, near: (d) => { const b = shown.find((o) => o.n && o.n === d.n); if (!b) return; b.raw = d.away ? { w: 0, h: 0, x: -1e6, y: -1e6, n: d.n } : d; for (const o of [b, ...shown]) if (!o.at && !o.closed) o.place(); }, draw, style, clear: clearAll, confirm: ask, confirmed: asked, warm,
  task: () => { task++; }, finished: (d) => flash('Done', 950, d.ms || 1), stopped: () => flash('Stopped', 750), yours: () => flash('You’re in control', 1500), heard: (d) => { if (!opt.words || mode !== 'voice' || !d.text) return; words.textContent = d.text; words.hidden = false; words.classList.remove('out'); clearTimeout(wordsT); wordsT = setTimeout(() => words.classList.add('out'), d.final ? 1600 : 2600); }, opt: (d) => { Object.assign(opt, d); if (!opt.words) words.hidden = true; }, focus: () => { say.focus(); }, fill: (d) => { say.value = d.text; },
};
const ov = { on(t, d) { if (on[t]) on[t](d || {}); }, state: () => ({ mode, working, label: labelT, bubbles: shown.map((b) => ({ text: b.text + b.q, x: b.x, y: b.y, w: b.e.offsetWidth, h: b.e.offsetHeight, side: b.near ? b.side.s : null })), marks: marks.length, agent: { x: A.x, y: A.y, on: A.on } }), boxes: () => { const f = (e) => { const r = e.getBoundingClientRect(); return e.hidden ? null : [r.left, r.top, r.width, r.height].map((v) => +v.toFixed(1)); }; return { pill: f(pill), bar: f(bar), orb: f(tile), confirm: f(confirmEl) }; } }; window.ov = ov;

// --- what the person does with it
stopB.onclick = () => bridge.send('stop'); $('#stop2').onclick = () => bridge.send('stop'); $('#mic').onclick = () => bridge.send('mode', 'voice'); tile.onclick = () => { if (!dragged) bridge.send('mode', 'text'); }; confirmEl.onclick = () => bridge.send('answer', true);
say.oninput = () => bridge.send('typing', say.value); say.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); const t = say.value; say.value = ''; bridge.send('submit', t); } else if (e.key === 'Escape') { if (say.value) { say.value = ''; bridge.send('typing', ''); } else bridge.send('escape'); } else if (e.key === 'Tab') { e.preventDefault(); bridge.send('answer', true); } }; bar.onmousedown = (e) => { if (e.target !== say && !e.target.closest('button')) { e.preventDefault(); say.focus(); } bridge.send('want-focus'); }; say.onfocus = () => bridge.send('focus', true); say.onblur = () => bridge.send('focus', false);
addEventListener('mousemove', (e) => { if (drag) move(e); }); addEventListener('resize', () => report());
let drag = null, dragged = false; for (const h of [tile, pill, bar]) h.addEventListener('pointerdown', (e) => { if (e.target.closest('button,input')) return; const box = h === bar ? bar : hud; drag = { box, x: e.clientX, y: e.clientY, l: box.offsetLeft, t: box.offsetTop }; dragged = false; }); addEventListener('pointerup', () => { if (drag && dragged) bridge.send('moved', { x: drag.box.offsetLeft / innerWidth, y: drag.box.offsetTop / innerHeight }); if (drag) report(true); drag = null; setTimeout(() => { dragged = false; }, 0); });
function move(e) { const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (!dragged && Math.hypot(dx, dy) < 5) return; dragged = true; const s = drag.box.style; s.left = clamp(drag.l + dx, 60, innerWidth - 60) + 'px'; s.top = clamp(drag.t + dy, geo.top + 4, innerHeight - 90) + 'px'; for (const b of shown) if (!b.at) b.place(); }

// --- one loop for everything that moves; it rests when nothing does
let raf = 0, nap = 0, lastT = 0; const next_ = () => { nap = 0; if (!raf) raf = requestAnimationFrame(loop); }; function kick() { if (nap) { clearTimeout(nap); nap = 0; } else if (!raf) lastT = now(); if (!raf) raf = requestAnimationFrame(loop); }
function loop() {
  raf = 0; const t = now(), dt = Math.min(0.06, (t - lastT) / 1000); lastT = t; let more = false, calm = true; if (A.on) more = stepAgent(t) || more; for (const b of shown) more = b.write(dt) || b.q.length > 0 || more;
  if (mode === 'voice' || warmB) { orb.draw(dt, working); calm = !working && orb.level < 0.03 && orb.pulse < 0.03 && orb.busy < 0.03; more = more || !calm || !!warmB; } else if (mode === 'text' && (working || wake.busy > 0.01 || wake.pulse > 0.01)) { wake.draw(dt, working); more = true; if (!working && wake.busy <= 0.01 && wake.pulse <= 0.01) wake.g.clearRect(-300, -100, 600, 200); }
  if (A.on && !working && now() - A.idle > 25000) agent.classList.add('off'); if (more) raf = requestAnimationFrame(loop); else if (mode === 'voice' && !STILL.matches) nap = setTimeout(next_, 45);  /* only listening: the corridor drifts by slowly, and the computer can rest in between */
}
if (bridge.on) bridge.on((t, d) => ov.on(t, d)); defaults(); bridge.send('ready');
