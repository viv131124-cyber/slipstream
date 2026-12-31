// Everything Slipstream shows on top of the desktop. It only draws: the engine's events come in through ov.on(type, data), and what the person does goes out through bridge.send().
const $ = (s, r = document) => r.querySelector(s); const bridge = window.host || { send() {}, on() {} }; const now = () => performance.now(); const clamp = (v, a, b) => Math.max(a, Math.min(b, v)); const mix = (a, b, t) => a + (b - a) * t;
const el = (t, c, p) => { const e = document.createElement(t); if (c) e.className = c; if (p) p.append(e); return e; }; const svg = (t, a, p) => { const e = document.createElementNS('http://www.w3.org/2000/svg', t); for (const k in a) e.setAttribute(k, a[k]); if (p) p.append(e); return e; };
const geo = { ox: 0, oy: 0, k: 1 }; const X = (x) => (x - geo.ox) / geo.k, Y = (y) => (y - geo.oy) / geo.k;  // pixels of the real screen -> ours
const hud = $('#hud'), bar = $('#bar'), pill = $('#pill'), label = $('#label'), say = $('#say'), stopB = $('#stop'), agent = $('#agent'), arrow = $('#arrowsvg'), tail = $('#tail'), confirmEl = $('#confirm'), layer = $('#layer'), ink = $('#ink'), root = document.documentElement.style;
let mode = null, working = false, task = 0, wordsT = 0; const opt = { words: false }, words = $('#words');

// --- the logo at the top
const orb = new Orb($('#orb'), 96, 27.5); const drawOrb = (t, dt) => orb.draw(t, dt, working);

// --- glass: tinted by whatever is behind it
function tint(which, rgb, nx, ny) {
  const box = which === 'bar' ? bar : pill, c = $('.tint', box); if (c.width !== nx || c.height !== ny) { c.width = nx; c.height = ny; } const g = c.getContext('2d'), im = g.createImageData(nx, ny); let r = 0, gg = 0, b = 0; const n = nx * ny; const glass = which === 'bar';
  for (let i = 0; i < n; i++) { let R = parseInt(rgb.substr(i * 6, 2), 16), G = parseInt(rgb.substr(i * 6 + 2, 2), 16), B = parseInt(rgb.substr(i * 6 + 4, 2), 16); r += R; gg += G; b += B; const lum = (R * 0.3 + G * 0.59 + B * 0.11) / 255; const blue = clamp((B - R) / 160, 0, 1), m = glass ? 0.36 + 0.3 * Math.max(0, 0.55 - lum) : clamp(0.4 + (0.72 - lum) * 0.98, 0.2, 0.84); const o = i * 4; im.data[o] = clamp(mix(R, 255, m), 0, 255); im.data[o + 1] = clamp(mix(G, 255, m + (glass ? 0.27 * blue : 0.03 * blue)), 0, 255); im.data[o + 2] = clamp(mix(B, 255, m + 0.16 * blue), 0, 255); im.data[o + 3] = 255; } g.putImageData(im, 0, 0);
  r /= n; gg /= n; b /= n; const s = box.style, k = (t, to) => `rgb(${[r, gg, b].map((v) => Math.round(mix(v, to, t))).join(' ')})`; const lum = (r * 0.3 + gg * 0.59 + b * 0.11) / 255; if (glass) { const bl = clamp((b - r) / 160, 0, 1), c3 = (a, q, w) => `rgb(${Math.round(clamp(a, 0, 255))} ${Math.round(clamp(q, 0, 255))} ${Math.round(clamp(w, 0, 255))})`; s.setProperty('--ring', c3(r * mix(0.84, 0.52, bl), gg * mix(0.84, 0.81, bl), b * mix(0.86, 0.95, bl))); s.setProperty('--edge', c3(mix(r, 255, 0.52), mix(gg, 255, 0.55 + 0.35 * bl), mix(b, 255, 0.7))); const dark = lum < 0.42; s.setProperty('--hint', c3(r * mix(dark ? 0.55 : 0.42, 0.12, bl), gg * mix(dark ? 0.55 : 0.42, 0.62, bl), b * mix(dark ? 0.58 : 0.44, 0.58, bl))); s.setProperty('--ink', c3(r * 0.08, gg * 0.13, b * 0.16)); } else { s.setProperty('--ink', k(0.88, 0)); s.setProperty('--dim', k(0.42, 0)); }
}

// --- the label under it
let labelT = '';
function setLabel(t) { if (!t || t === labelT) return; labelT = t; const b = $('b', label); b.textContent = t; label.style.width = b.offsetWidth + 1 + 'px'; report(); }
let repT = 0; function report() { clearTimeout(repT); repT = setTimeout(() => { const f = (e) => { if (e.hidden) return null; const p = e.offsetParent || document.body, x = e === pill ? hud.offsetLeft - hud.offsetWidth / 2 + pill.offsetLeft : e.offsetLeft - e.offsetWidth / 2, y = e === pill ? hud.offsetTop + pill.offsetTop : e.offsetTop; void p; return [Math.max(0, x), Math.max(0, y), e.offsetWidth, e.offsetHeight]; }; bridge.send('boxes', { pill: f(pill), bar: f(bar) }); }, 280); }

// --- the agent's own pointer
const A = { x: 0, y: 0, a: 0, on: false, mv: null, press: 0, idle: 0, rings: 0 };
function home() { const r = (mode === 'text' ? bar : orb.c).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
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

// --- words: written by a round pen that leaves the bubble like a drop when it is finished
const bubs = new Map(); let shown = [];
class Bubble {
  constructor(id, at) {
    this.id = id; this.task = task; this.q = ''; this.text = ''; this.at = at; this.e = el('div', 'bub one', layer); this.e.innerHTML = '<div class="shade"></div><div class="goo"><div class="bg"></div><div class="drop"></div></div><div class="tx"></div><button class="x" aria-label="Dismiss"></button>'; this.tx = $('.tx', this.e); this.pen = el('i', 'pen', this.tx); this.e.style.maxWidth = Math.min(566, innerWidth - 60) + 'px'; this.e.style.width = 'max-content'; $('.x', this.e).onclick = () => this.close(); agent.classList.add('off'); this.place(); shown.push(this); kick();
  }
  add(t) { this.q += t; kick(); }
  // Quick, but never so quick that it just appears.
  write(dt) { if (!this.q) { if (this.over && !this.let) this.leave(); return false; } const n = Math.max(1, Math.ceil(this.q.length * 0.09 + dt * 75)); let cut = Math.min(this.q.length, n); const part = this.q.slice(0, cut); this.q = this.q.slice(cut); this.text += part; const s = document.createElement('span'); s.textContent = part; this.tx.insertBefore(s, this.pen); this.fit(); return true; }
  fit() { const h = this.tx.offsetHeight; const one = h < 60 * (parseFloat(getComputedStyle(this.e).fontSize) / 22); this.e.classList.toggle('one', one); this.rad = one ? h / 2 : 21; $('.bg', this.e).style.borderRadius = $('.shade', this.e).style.borderRadius = this.rad + 'px'; this.place(); }
  place() { const w = this.e.offsetWidth, h = this.e.offsetHeight; let x, y; if (this.at) { x = this.at.x; y = this.at.y; } else { const top = mode === 'text' ? bar.offsetTop + bar.offsetHeight + 26 : hud.offsetTop + hud.offsetHeight + 28; let yy = top; for (const b of shown) { if (b === this) break; if (!b.at && !b.closed) yy += b.e.offsetHeight + 14; } x = innerWidth / 2 - w / 2 - 10; y = yy; } this.x = clamp(x, 12, innerWidth - w - 12); this.y = clamp(y, 8, innerHeight - h - 8); this.e.style.left = this.x + 'px'; this.e.style.top = this.y + 'px'; }
  end(brief) { this.over = true; this.brief = brief; kick(); }
  leave() { this.let = true; this.pen.remove(); this.fit(); this.e.classList.add('let'); setTimeout(() => { if (this.closed) return; this.e.classList.add('gone'); const r = this.e.getBoundingClientRect(); if (A.on && !A.mv && now() - A.idle > 700) { A.x = r.right + 26; A.y = r.bottom - 26; agent.style.transform = `translate3d(${A.x}px,${A.y}px,0)`; } agent.classList.remove('off'); }, 950); this.t = setTimeout(() => this.close(), this.brief ? 5200 : 16000 + this.text.length * 90); }
  close() { if (this.closed) return; this.closed = true; clearTimeout(this.t); this.e.classList.add('out'); bubs.delete(this.id); shown = shown.filter((b) => b !== this); setTimeout(() => { this.e.remove(); for (const b of shown) if (!b.at) b.place(); }, 240); }
}
function bubble(d) {
  let b = bubs.get(d.id); if (b && d.whole && b.text + b.q !== d.text) { b.close(); b = null; } if (!b) { if (!d.text && !d.more) return; for (const o of [...shown]) if (o.task !== task || o.brief) o.close(); if (shown.filter((o) => !o.at).length >= 3) shown.find((o) => !o.at).close(); b = new Bubble(d.id); bubs.set(d.id, b); if (d.end) d = { ...d, more: d.text, text: undefined }; }
  if (d.more) b.add(d.more); if (d.whole) { b.add(d.text); b.end(d.brief); } if (d.end) b.end();
}

// --- drawings and notes
let marks = [];
const drawLine = (path, ms, cls = '') => { const p = svg('path', { d: path, class: 'd ' + cls }, ink); const L = p.getTotalLength(); p.style.strokeDasharray = L; p.style.strokeDashoffset = L; p.getBoundingClientRect(); p.animate([{ strokeDashoffset: L }, { strokeDashoffset: 0 }], { duration: ms, easing: 'cubic-bezier(.4,.1,.3,1)', fill: 'forwards' }); return p; };
function note(x, y, text) { const e = el('div', 'note', layer); e.textContent = text; el('button', 'x', e); $('.x', e).onclick = () => rub([e]); e.style.left = clamp(x, 10, innerWidth - 60) + 'px'; e.style.top = clamp(y, 6, innerHeight - 40) + 'px'; const r = e.getBoundingClientRect(); if (r.right > innerWidth - 8) e.style.left = Math.max(8, innerWidth - 8 - r.width) + 'px'; return e; }
function rub(list) { for (const e of list) { e.classList.add('out'); setTimeout(() => e.remove(), 260); } marks = marks.filter((m) => !list.includes(m)); }
function pen(x, y) { if (!A.on) { A.on = true; agent.hidden = false; } A.mv = null; A.x = x; A.y = y; A.idle = now(); agent.classList.remove('off'); agent.classList.add('pen'); agent.style.transform = `translate3d(${x}px,${y}px,0)`; }
function draw(d) {
  const x = X(d.x), y = Y(d.y), b = d.box && { x: X(d.box.x), y: Y(d.box.y), w: d.box.w / geo.k, h: d.box.h / geo.k }; const add = (...e) => marks.push(...e.filter(Boolean)); while (marks.length > 40) rub([marks[0]]);
  if (d.kind === 'note') { add(note(x, y, d.text)); return; }
  if (d.kind === 'tick' || d.kind === 'cross') { const px = b ? b.x - 30 : x, py = b ? b.y + b.h / 2 : y; add(d.kind === 'tick' ? drawLine(`M${px - 9} ${py + 1} l7 8 l13 -17`, 170, 'tick') : drawLine(`M${px - 8} ${py - 8} l16 16 M${px + 8} ${py - 8} l-16 16`, 190, 'cross')); if (d.text) add(note(px + 20, py - 15, d.text)); return; }
  if (d.kind === 'circle') { const c = b || { x: x - 34, y: y - 34, w: 68, h: 68 }, rx = c.w / 2 + 11, ry = c.h / 2 + 11, cx = c.x + c.w / 2, cy = c.y + c.h / 2; const P = []; for (let i = 0; i <= 44; i++) { const a = -2.2 + i / 40 * 2 * Math.PI, k = 1 + 0.028 * Math.sin(a * 2 + 1) + i * 0.0009; P.push(`${(cx + Math.cos(a) * rx * k).toFixed(1)} ${(cy + Math.sin(a) * ry * k).toFixed(1)}`); } add(drawLine('M' + P.join('L'), 330)); if (d.text) { const t = new Bubble('d' + Math.random(), { x: cx + rx + 16, y: cy - ry - 20 }); t.add(d.text); t.end(); } return; }
  // point: words beside the thing, and an arrow drawn from them to it
  const right = x < innerWidth * 0.6, down = y < innerHeight * 0.3, hw = b ? b.w / 2 : 6, hh = b ? b.h / 2 : 6; let bx = right ? x + hw + 84 : x - hw - 84, by = down ? y + hh + 34 : y - hh - 84; let t = null; if (d.text) { t = new Bubble('p' + Math.random(), { x: bx, y: by }); if (!right) { const w = Math.min(566, d.text.length * 10.8 + 44); t.at.x = bx - w; t.place(); } t.add(d.text); t.end(); }
  const sx = bx + (right ? -16 : 16), sy = by + (down ? 14 : 34), ang = Math.atan2(y - sy, x - sx), ex = x - Math.cos(ang) * Math.min(hw + 9, Math.abs(Math.cos(ang)) > 0.01 ? (hw + 9) / Math.abs(Math.cos(ang)) * 0.75 : 1e9), ey = y - Math.sin(ang) * Math.min(hh + 9, 30); const q = drawLine(`M${sx} ${sy} L${ex} ${ey}`, 240); add(q); const h = (o) => `${ex - Math.cos(ang + o) * 19} ${ey - Math.sin(ang + o) * 19}`; setTimeout(() => add(drawLine(`M${h(0.62)} L${ex} ${ey} L${h(-0.62)}`, 120)), 215);
}
function clearAll() { for (const b of [...shown]) b.close(); rub([...marks]); }
function style(d) { if (d.text) { root.setProperty('--text', d.text); root.setProperty('--note', d.text); } if (d.bubble) { root.setProperty('--bub', d.bubble); if (!d.arrow) root.setProperty('--arrow', d.bubble); } if (d.arrow) root.setProperty('--arrow', d.arrow); if (d.size) root.setProperty('--size', d.size); for (const b of shown) b.fit(); styled = { ...styled, ...d }; }
let styled = {};
function defaults() { const v = mode !== 'text'; if (!styled.bubble) root.setProperty('--bub', v ? '#050506' : '#fbfbfd'); if (!styled.text) root.setProperty('--text', v ? '#ffffff' : '#0c0c0f'); if (!styled.arrow && !styled.bubble) root.setProperty('--arrow', '#ffffff'); }

// --- "Tab to send it now"
let conT = 0;
function ask(d) {
  confirmEl.className = ''; confirmEl.hidden = false; const s = $('span', confirmEl); s.textContent = `Tab to ${d.what}${d.kind === 'count' ? ' now' : ''}`; if (d.kind !== 'count') { const e = document.createElement('em'); e.textContent = 'Esc to skip'; s.append(e); } const c = $('.r1', confirmEl); c.getAnimations().forEach((a) => a.cancel()); if (d.ms) c.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: 100 }], { duration: d.ms, fill: 'forwards' }); else c.animate([{ opacity: 1 }, { opacity: 0.35 }, { opacity: 1 }], { duration: 1500, iterations: Infinity });
  clearTimeout(conT); const w = confirmEl.offsetWidth; let x, y; if (d.x != null) { const tx = X(d.x), ty = Y(d.y); x = tx + 19; y = ty - 46; if (x + w > innerWidth - 10) x = tx - w - 10; if (y < 8) y = ty + 40; } else { x = innerWidth / 2 - w / 2; y = (mode === 'text' ? bar.offsetTop + bar.offsetHeight : hud.offsetTop + hud.offsetHeight) + 22; } confirmEl.style.left = clamp(x, 10, innerWidth - w - 10) + 'px'; confirmEl.style.top = y + 'px';
}
function asked(d) { confirmEl.classList.add(d.yes ? 'yes' : 'no'); clearTimeout(conT); conT = setTimeout(() => { confirmEl.hidden = true; }, d.yes ? 260 : 190); }

// --- switching between talking and typing
function setMode(m) {
  if (m === mode) return; const was = mode; mode = m; defaults(); const show = (e, yes) => { if (yes) { e.hidden = false; e.classList.add('out'); e.getBoundingClientRect(); e.classList.remove('out'); } else if (!e.hidden) { e.classList.add('out'); setTimeout(() => { if (e.classList.contains('out')) e.hidden = true; }, 240); } }; show(hud, m === 'voice'); show(bar, m === 'text'); if (m === 'voice') { labelT = ''; setLabel('Listening'); orb.pulse = 1; } if (m === 'text') { say.value = ''; setTimeout(() => say.focus(), 30); } report();
  words.hidden = true; if (!m) { clearAll(); confirmEl.hidden = true; A.on = false; agent.hidden = true; setWorking(false); } else if (was) for (const b of shown) b.place(); kick();
}
function setWorking(on) { working = on; bar.classList.toggle('busy', on); if (on) stopB.classList.remove('tick'); kick(); }
let flashT = 0; function flash(text, ms, tick) { if (mode !== 'voice') return; clearTimeout(flashT); setLabel(text); if (tick) { stopB.classList.add('tick'); orb.pulse = 1; } held = now() + ms; flashT = setTimeout(() => { stopB.classList.remove('tick'); held = 0; setLabel(next || (working ? 'Working' : 'Listening')); }, ms); }
let held = 0, next = '';

const on = {
  geo: (d) => Object.assign(geo, d), pos: (d) => { for (const e of [hud, bar]) { e.style.left = clamp(d.x * innerWidth, 60, innerWidth - 60) + 'px'; e.style.top = clamp(d.y * innerHeight, 4, innerHeight - 90) + 'px'; } report(); }, mode: (d) => setMode(d.mode), working: (d) => setWorking(d.on), label: (d) => { next = d.text; if (d.working && held) { clearTimeout(flashT); held = 0; stopB.classList.remove('tick'); } if (!held) setLabel(d.text || 'Listening'); }, level: (d) => { orb.want = Math.max(orb.want, clamp(d.v * 7, 0, 1)); }, cursor, bubble, draw, style, clear: clearAll, confirm: ask, confirmed: asked, tint: (d) => tint(d.which, d.rgb, d.nx, d.ny),
  task: () => { task++; }, finished: () => { flash('Done', 850, true); if (mode === 'text') { bar.animate([{ boxShadow: '0 0 0 2px var(--ring),0 0 0 7px #2fbf5b66' }, { boxShadow: '0 0 0 2px var(--ring),0 8px 26px #00000026' }], { duration: 700 }); } }, stopped: () => flash('Stopped', 750), yours: () => flash('You’re in control', 1500), heard: (d) => { if (!opt.words || mode !== 'voice' || !d.text) return; words.textContent = d.text; words.hidden = false; words.classList.remove('out'); clearTimeout(wordsT); wordsT = setTimeout(() => words.classList.add('out'), d.final ? 1600 : 2600); }, opt: (d) => { Object.assign(opt, d); if (!opt.words) words.hidden = true; }, focus: () => { say.focus(); }, fill: (d) => { say.value = d.text; },
};
const ov = { on(t, d) { if (on[t]) on[t](d || {}); }, state: () => ({ mode, working, label: labelT, bubbles: shown.map((b) => ({ text: b.text + b.q, x: b.x, y: b.y })), marks: marks.length, agent: { x: A.x, y: A.y, on: A.on } }), boxes: () => { const f = (e) => { const r = e.getBoundingClientRect(); return e.hidden ? null : [r.left, r.top, r.width, r.height].map((v) => +v.toFixed(1)); }; return { pill: f(pill), bar: f(bar), orb: f(orb.c), confirm: f(confirmEl) }; } }; window.ov = ov;

// --- what the person does with it
stopB.onclick = () => bridge.send('stop'); $('#stop2').onclick = () => bridge.send('stop'); $('#mic').onclick = () => bridge.send('mode', 'voice'); orb.c.onclick = () => { if (!dragged) bridge.send('mode', 'text'); }; confirmEl.onclick = () => bridge.send('answer', true);
say.oninput = () => bridge.send('typing', say.value); say.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); const t = say.value; say.value = ''; bridge.send('submit', t); } else if (e.key === 'Escape') { if (say.value) { say.value = ''; bridge.send('typing', ''); } else bridge.send('escape'); } else if (e.key === 'Tab') { e.preventDefault(); bridge.send('answer', true); } }; bar.onmousedown = (e) => { if (e.target !== say && !e.target.closest('button')) { e.preventDefault(); say.focus(); } bridge.send('want-focus'); }; say.onfocus = () => bridge.send('focus', true); say.onblur = () => bridge.send('focus', false);
let hit = false; const over = (x, y) => { const e = document.elementFromPoint(x, y); return !!(e && e.closest('[data-hit],.x')); }; addEventListener('mousemove', (e) => { const h = !!drag || (now() - A.idle > 60 || !working) && over(e.clientX, e.clientY); if (h !== hit) { hit = h; bridge.send('hit', h); } if (drag) move(e); });
let drag = null, dragged = false; for (const h of [orb.c, pill, bar]) h.addEventListener('pointerdown', (e) => { if (e.target.closest('button,input')) return; const box = h === bar ? bar : hud; drag = { box, x: e.clientX, y: e.clientY, l: box.offsetLeft, t: box.offsetTop }; dragged = false; }); addEventListener('pointerup', () => { if (drag && dragged) bridge.send('moved', { x: drag.box.offsetLeft / innerWidth, y: drag.box.offsetTop / innerHeight }); if (drag) report(); drag = null; setTimeout(() => { dragged = false; }, 0); });
function move(e) { const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (!dragged && Math.hypot(dx, dy) < 5) return; dragged = true; const s = drag.box.style; s.left = clamp(drag.l + dx, 60, innerWidth - 60) + 'px'; s.top = clamp(drag.t + dy, 4, innerHeight - 90) + 'px'; for (const b of shown) if (!b.at) b.place(); }

// --- one loop for everything that moves; it rests when nothing does
let raf = 0, lastT = 0, skip = 0; function kick() { if (!raf) { lastT = now(); raf = requestAnimationFrame(loop); } }
function loop() {
  raf = 0; const t = now(), dt = Math.min(0.05, (t - lastT) / 1000); lastT = t; let more = false; if (A.on) more = stepAgent(t) || more; for (const b of shown) more = b.write(dt) || b.q.length > 0 || more; if (mode === 'voice') { const calm = !working && orb.level < 0.03 && orb.pulse < 0.03; if (!calm || ++skip % 2 === 0) drawOrb(t / 1000, calm ? dt * 2 : dt); more = true; } if (A.on && !working && now() - A.idle > 25000) agent.classList.add('off'); if (more) raf = requestAnimationFrame(loop);
}
if (bridge.on) bridge.on((t, d) => ov.on(t, d)); defaults(); bridge.send('ready');
