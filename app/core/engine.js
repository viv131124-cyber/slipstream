// The conductor: takes what the person says or types, decides who handles it (the instant layer or the AI), carries out the actions, and keeps the interface honest about
// what is going on. The person always wins: stop, Esc Esc, moving the mouse or simply saying something new takes effect at once.
const { EventEmitter } = require('events'); const { Voice } = require('./voice'); const { parse } = require('./intents'); const { guard, runs, sameThing, wants, vague, carries, START } = require('./guard'); const { BROWSER } = require('./where'); const { BAR } = require('./address'); const { turnText } = require('./prompt'); const { norm } = require('./words'); const { combo } = require('./keys'); const { named } = require('./where'); const { sleep } = require('./hands'); const { leaves, MAC } = require('./os');
const SETTLE = { __proto__: null, open: { quiet: 170, after: 1200, max: 6000, cells: 60 }, launch: { quiet: 170, after: 1500, max: 6000, cells: 60 }, place: { quiet: 170, after: 1500, max: 6000, cells: 60 }, click: { quiet: 80, after: 260, max: 2500 }, find: { quiet: 90, after: 500, max: 3500 }, keys: { quiet: 70, after: 200, max: 2000 }, type: { quiet: 45, after: 90, max: 700 }, fill: { quiet: 45, after: 90, max: 700 }, scroll: { quiet: 70, after: 160, max: 1200 }, win: { quiet: 120, after: 300, max: 1500 }, drag: { quiet: 80, after: 200, max: 1500 }, none: { quiet: 0, after: 0, max: 60 } };

// "Click Compose", "press the blue button": about something that is on the screen.
const POINT = /^\W*(?:(?:please|now|and|then|can you|could you)\s+)*(?:(?:double|right)[ -]?)?(?:click|press|tap|hit|select|choose|pick|tick|untick|check|uncheck|push)\b(?=(?:\W+\S+){1,8}\W*$)/i;

// Keys after which something opens that takes what is typed next: the Start menu, Run, Spotlight.
const OPENS = MAC ? /^(?:cmd\+space|alt\+space|alt\+cmd\+space|ctrl\+space)$/ : /^(?:win|win\+[a-z]|ctrl\+esc(?:ape)?|alt\+space)$/, MENU = MAC ? 'Spotlight' : 'searchhost.exe';
// How much of a text that is still being written can be typed already. The last word is not complete yet, and what looks like a number may become a longer one.
function ripe(t) { const m = /(?:\+?\d[\d ()./-]*|\S+)$/.exec(t); return !m ? t.length : m[0].length > 60 && !/[\d@:/.]/.test(m[0]) ? t.length : m.index; }

class Engine extends EventEmitter {
  constructor({ hands, brain, ui, settings = {}, log = () => {}, listen = {} }) {
    super(); Object.assign(this, { hands, brain, ui, settings, log, listen }); this.on_ = false; this.mode = null; this.cand = null; this.gen = 0; this.run = null; this.did = []; this.fast = Promise.resolve(); this.asking = null; this.lastSaid = ''; this.title = ''; this.turns = 0; this.times = []; this.taskT = 0; this.lastStep = 'none'; this.pendingFix = ''; this.noes = []; this.wrote = ''; this.agreed = ''; this.copied = false; this.asked = []; this.named = false; this.menuT = 0; this.stops = 0; this.tied = new Map(); this.tieN = 0;
    this.voice = new Voice({ ctx: () => this.ctx(), now: () => performance.now(), fire: (s, m) => this.fire(s, m), think: (t, o) => this.think(t, o), release: (t) => this.over(t), drop: () => this.drop(), consume: (t, to, long) => this.listen.consume && this.listen.consume(t, to, long), heard: (t, f) => this.ui('heard', { text: t, final: f }), typeStart: (s) => { this.unseen = !!(s && s.unseen); this.label('Typing'); this.acting(true); }, typeMore: (t) => { const unseen = this.unseen; return this.quick(() => this.hands.do({ op: 'type', text: this.line(t), unseen })); }, typeFix: (n, t) => this.quick(async () => { for (; n > 0; n -= 100) await this.hands.do({ op: 'keys', combo: 'backspace', repeat: Math.min(100, n) }); if (t) await this.hands.do({ op: 'type', text: this.line(t) }); }), typeEnd: () => this.quick(async () => { this.did.push('typed what they dictated'); this.rest(); }) });
    const l = hands.link; l.on('user', (e) => this.takeover(e && e.kind)); l.on('esc', (e) => { if (e.twice && this.on_) return this.end(); if (this.asking) this.answer(false); });  /* twice: it is over, whatever was going on */ l.on('tab', () => this.answer(true)); l.on('hit', (e) => { const v = this.hands.view; if (v) this.ui('cursor', { x: v.ox + e.x, y: v.oy + e.y, ms: 0, click: true, raw: true }); });
    hands.onCursor = (c) => this.ui('cursor', c);
  }
  // A spoken line break would run a command in a terminal. There it is a space; "press enter" runs it.
  line(t) { const v = this.hands.view || {}; return runs(v.exe, v.title, v.cls) ? t.replace(/\n/g, ' ') : t; }
  ctx() {
    const v = this.hands.view || {}, t = performance.now(), b = this.before, l = this.last;
    return { apps: this.hands.apps, windows: this.hands.windows, els: this.hands.els, title: v.title, exe: v.exe, country: this.hands.country, ai: !!this.brain, confirming: !!this.asking, before: b && t - b.t < 15000 ? { ...b, age: t - b.t } : null, last: l ? { ...l.place, age: t - l.t } : null };
  }

  // --- session
  // `named`: it was started by its name, so nobody knows whether the person is near.
  async begin(mode, named = false) {
    this.named = named; if (this.on_ && this.mode === mode) return; const first = !this.on_; this.on_ = true; this.mode = mode; this.ui('mode', { mode }); this.rest(); this.hands.alive = true; this.hands.watch(true); this.hands.dirty = true; if (this.brain) this.brain.warm(); if (first) { this.did = []; this.lastStep = 'none'; this.hands.els = []; /* what was on the screen the last time may be gone, and what was done then is history */ this.hands.look(true).catch((e) => this.log('look', e.message)); this.hands.refreshWindows(); this.hands.refreshApps(); } }
  end() { this.stopTask('end'); this.on_ = false; this.mode = null; this.tied.clear(); this.hands.alive = false; this.hands.pending = null; this.hands.watch(false); this.voice.clear(); this.voice.typed = null; if (this.brain) this.brain.fresh(3); this.ui('mode', { mode: null }); this.emit('ended'); }

  // --- what the person sees
  label(t, working = true) { this.ui('label', { text: t, working }); }
  rest() { if (!this.on_) return; if (this.run && !this.run.dead) return this.label(this.title || 'Working', true); this.acting(false); this.label(this.mode === 'voice' ? 'Listening' : '', false); }
  acting(on) { if (this.active === on) return; this.active = on; this.hands.busy(on); this.ui('working', { on }); }

  // --- words beside what they are about
  // `d`: the message. `at`: a place as the AI gives it, `e`: a thing. Without one, or when it cannot be seen, the words are shown under the mark.
  async words(d, at, e, v = this.hands.view) {
    const p = (at || e) && v && (d.text || d.more) ? await this.hands.beside(v, at, e).catch((x) => { this.log('place', x.message); return null; }) : null; if (!this.on_) return; if (!p) return this.ui('bubble', d);
    const n = ++this.tieN, { tie, ...near } = p; if (tie) { this.tied.set(n, { ...tie, s: [near.x, near.y, near.w, near.h].join() }); this.keep(); } this.ui('bubble', { ...d, near: { ...near, n }, round: this.hands.around(near, tie && !v.els.includes(tie.e) ? this.hands.els : v.els) });
  }
  // They stay beside it when it moves. When it cannot be seen any more they go under the mark, and they come back when it does.
  // Browsers tell new places only every half second, so this goes on asking for a while after the last movement.
  async keep() {
    if (this.keeping) return; this.keeping = true; let last = 0;
    try { while (this.on_ && this.tied.size) {
      await sleep(80); const t = performance.now(); if (this.hands.changeT < t - 700 && t - last < 1000) continue; last = t;
      for (const [n, o] of [...this.tied]) { if (t < (o.rest || 0)) continue; const b = await this.hands.now(o).catch(() => undefined), s = b ? [b.x, b.y, b.w, b.h].join() : ''; if (o.ms > 25) o.rest = performance.now() + Math.min(2000, o.ms * 6); /* a program that answers slowly is asked less often: the lists of the screen wait in the same line */ if (b === undefined || !this.tied.has(n)) continue; if (b) o.gone = 0; else if (!o.gone) o.gone = t; if (s === o.s || (!b && t - o.gone < 240)) continue; o.s = s; this.ui('near', b ? { n, ...b } : { n, away: true }); }
    } } finally { this.keeping = false; }
  }
  untie(n) { this.tied.delete(n); }

  // --- listening
  ear(e) {
    this.voice.slow = { short: 0.7, long: 1.7 }[this.settings.wait] || 1;
    if (!this.on_ || this.mode !== 'voice') return; if (e.type === 'level') return this.ui('level', { v: e.v }); if (e.type === 'speech' && e.on) { this.hands.look().catch(() => {}); this.hands.refreshWindows(); if (this.brain) this.brain.warm(); }
    if (e.type === 'quiet') return this.voice.tick(e.silent, e.quiet); this.voice.on(e);
  }

  // --- the instant layer
  quick(f) { this.left = (this.left || 0) + 1; this.fast = this.fast.then(f).catch((e) => { this.log('instant', e.message); if (e.known || /password/.test(e.message)) this.oops(e); }).then(() => { if (!--this.left) this.emit('idle'); }); return this.fast; }
  async oops(e) { const pw = /password/.test(e.message), box = pw || /^the (?:text there|keyboard did) /.test(e.message); const it = e.about || (box && (await this.hands.lit().catch(() => null))) || null; return this.words({ id: 'note', text: pw ? 'That is a password box, so please type it yourself.' : cap(e.message) + '.', whole: true, brief: true }, null, it); }
  // What was looked for last, and where: "... in WhatsApp" may still follow, and "and search for ..." means the app that has just been opened.
  note(s, said) { const p = s.where || (/^(?:launch|open)$/.test(s.op) && s.name ? named(s.name, this.ctx()) : null); if (p && !/^(?:page|web)$/.test(p.kind)) this.last = { place: p, t: performance.now() }; this.before = s.seek || s.op === 'tell' ? { text: said, place: s.where || null, asked: s.op === 'tell' ? 'where' : s.op === 'find' && !s.text && s.where.kind !== 'page' ? 'what' : null, t: performance.now() } : null; }
  fire(s, m = {}) {
    const said = s.said || m.text || s.label; if (s.op !== 'control' && s.op !== 'answer') this.note(s, said); if (s.op === 'tell') { this.ui('bubble', { id: 'note', text: s.text, whole: true }); return this.rest(); }
    const t = performance.now(); if (s.op === 'control') return this.control(s.what); if (s.op === 'answer') return s.yes && this.named && this.asking && this.asking.kind === 'ask' ? this.ui('bubble', { id: 'note', text: 'For that, please press Tab or click on the question.', whole: true, brief: true }) : this.answer(s.yes);  /* a voice has started it, and a voice alone is not enough for something like this: it could come from a video, or from the next room */ this.emit('instant', s); const aside = s.op === 'volume' || /^(?:playpause|nexttrack|prevtrack)$/.test(s.combo || ''); if (!aside) this.steer(said); if (s.joined) this.turning = null;  /* it completes the sentence before it, so that one is not taken up again */
    this.quick(async () => {
      this.acting(true); this.label(s.label); const v = this.hands.view || {}; const g = guard(s, { name: s.el && s.el.n, role: s.el && s.el.r, extra: s.el && s.el.e, app: v.exe, title: v.title, cls: v.cls, said: m.text || s.label, own: true }); if (g.act === 'no') { this.oops({ message: g.why.replace(/\.$/, ''), about: s.el }); return this.rest(); }
      if (g.act !== 'go' && !(await this.confirm(g.what, g.act, s.el))) return this.rest(); let res; try { res = await this.hands.do(s); } catch (e) { if (e.quiet) return this.rest(); if (!e.about) e.about = s.el; if (s.op !== 'find' || !this.brain) throw e; this.log('find', e.message); this.did.push(`tried to ${s.label.toLowerCase()}, but ${e.message}`); setTimeout(() => { if (!this.on_ || this.run || this.cand) return; this.think(said); this.release(said); }, 0); return; }  /* the AI looks at the screen and finds another way */
      if (this.before && this.before.text === said) this.before.t = performance.now(); if (res && res.empty && s.seek) this.words({ id: 'note', text: 'What should I look for?', whole: true, brief: true }, null, res.about); this.lastStep = s.op; this.stepT = performance.now(); this.did.push(s.label.toLowerCase()); if (this.did.length > 8) this.did.shift(); this.times.push({ kind: 'instant', ms: performance.now() - t, what: s.label }); this.hands.dirty = true; this.emit('acted', { s, ms: performance.now() - t }); clearTimeout(this.restT); this.restT = setTimeout(() => this.rest(), 420);
      if (/^(?:launch|open|win|find)$/.test(s.op)) setTimeout(() => this.hands.refreshWindows(), 700); this.turnBack();
    });
  }
  // A quick command in the middle of an AI task: it is carried out at once, then the AI is shown the new situation and decides whether its task still makes sense.
  steer(text) { const r = this.run; if (!r || r.dead) return; this.kill(r); this.brain.keep(r.ask, r.lines.join('\n')); this.run = null; this.turning = { text, of: this.lastSaid }; }
  turnBack() { clearTimeout(this.turnT); if (!this.turning) return; this.turnT = setTimeout(() => { const t = this.turning; this.turning = null; if (!t || this.run || this.cand || !this.on_) return; this.think(t.text, { after: t.of }); this.release(t.text); }, 250); }
  control(what) { if (what === 'stop') { if (!this.stopTask('said stop')) this.rest(); } else if (what === 'end') this.end(); else if (what === 'clear') { this.ui('clear', {}); this.did.push('cleared the drawings'); } this.emit('control', what); }

  // --- typed requests
  typing(text) { clearTimeout(this.typeT); const t = text.trim(); this.typingNow = !!t; if (t) this.pause(); else this.resume(); if (this.cand && norm(this.cand.text) !== norm(t)) this.drop(); if (t.length < 8) return; this.typeT = setTimeout(() => { const p = parse(t, this.ctx()); if (p.rest) this.think(t, { hold: true }); }, 260); }
  async submit(text) {
    clearTimeout(this.typeT); this.typingNow = false; const t = text.trim(), n = this.sent = (this.sent || 0) + 1; if (!t) return this.resume(); let p = parse(t, this.ctx());
    if (p.rest ? POINT.test(p.rest) && (this.hands.coming() || this.hands.stale()) : this.hands.rolled && p.steps.some((s) => s.el)) { await this.hands.list().catch(() => {}); if (!this.on_ || n !== this.sent) return; p = parse(t, this.ctx()); }  /* "click Compose", typed before the list of what is on the screen has come: a moment of waiting is faster than asking the AI where it is */
    if (this.asking && p.steps[0] && p.steps[0].op === 'answer') return this.answer(p.steps[0].yes);
    for (const s of p.steps) { if (s.op === 'type') { this.quick(async () => { await this.hands.do({ op: 'type', text: s.text, unseen: s.unseen }); this.did.push('typed the text'); }); continue; } this.fire(s, { text: t }); } if (p.rest) { if (!(this.cand && norm(this.cand.text) === norm(t))) this.think(t); this.release(t); } else { this.drop(); this.resume(); } }

  // --- the AI
  // They have finished talking. For "click Compose" the list of what is on the screen may have come by now, or be about to: then it does not need the AI any more.
  over(text) {
    if (!POINT.test(text)) return this.release(text); if (this.late(text)) return; if (!this.hands.coming() && !this.hands.stale()) return this.release(text);
    const g = this.gen, n = this.stops; return this.hands.list(700).catch(() => {}).then(() => { if (!this.on_ || n !== this.stops) return; const same = g === this.gen; if (!this.late(text, same) && same) this.release(text); });
  }
  late(text, drop = true) { if (!this.hands.els.length) return false; const p = parse(text, this.ctx()); if (p.rest || !p.steps.length || p.steps.some((s) => !s.el)) return false; if (drop) this.drop(); for (const s of p.steps) this.fire(s, { text }); return true; }
  // Starts a request, possibly before the person has finished. Nothing is carried out until release().
  async think(text, { after } = {}) {
    if (!this.brain) return this.ui('bubble', { id: 'note', text: 'Add your Claude key in the Slipstream window to use this. Simple commands work without it.', whole: true, brief: true }); this.drop(); this.pause(); clearTimeout(this.resumeT); this.turning = null; const g = ++this.gen, t0 = performance.now(); let v; try { await this.fastIdle(); v = await this.hands.look(); } catch (e) { this.log('look', e.message); return this.fail({ say: 'I can’t see the screen right now.' }); } if (g !== this.gen) return;
    if (!this.run || this.run.dead) this.brain.fresh(); const history = this.brain.history.slice(); const r = this.run; if (r && !r.dead) { history.push(r.ask.turn, { role: 'assistant', content: (r.lines.join('\n') || 'look') }); }
    const turn = turnText({ said: text, did: this.did, screen: v, windows: this.hands.windows, custom: history.length ? '' : this.settings.custom, since: after ? 'What they just said has been carried out already. You were in the middle of: ' + after + '. If that still makes sense, carry on with it from here; if they have moved on, answer done.' : '' }); const keep = this.brain.history; this.brain.history = history; const ask = this.brain.ask({ text: turn, image: v.img, model: this.model(), held: true }); this.brain.history = keep; this.cand = { text, view: v, ask, history, g, t0, after }; if (this.want && norm(this.want) === norm(text)) this.release(text);
  }
  // An instant command may have been carried out just before: the picture for the AI has to show what came of it. If that was a while ago, there is nothing left to wait for.
  async fastIdle() { let done = false; const p = this.fast.then(() => { done = true; }); await Promise.race([p, sleep(1500)]); if (this.did.length && done && this.lastStep !== 'none') { const s = SETTLE[this.lastStep] || SETTLE.click, age = performance.now() - (this.stepT || 0), max = Math.min(s.max, 2000) - age; this.lastStep = 'none'; if (max > 0) { await this.hands.settle({ ...s, after: Math.max(0, s.after - age), max: Math.max(150, max) }); this.hands.dirty = true; } } }
  model() { return this.settings.model === 'careful' ? 'careful' : 'quick'; }
  release(text) { const c = this.cand; if (!c || norm(c.text) !== norm(text)) { this.want = text; return; } this.want = null; this.cand = null; if (this.run) this.kill(this.run); this.brain.history = c.history; this.lastSaid = text; if (!c.after) { this.asked.push({ text, t: performance.now() }); if (this.asked.length > 5) this.asked.shift(); this.copied = false; } this.wrote = ''; this.agreed = ''; this.before = /^\W*(?:(?:can|could) you |please )?(?:search|look|find)\b/i.test(text) ? { text, t: performance.now() } : null; if (!c.after) this.noes = []; this.acted = null; this.did = []; this.title = ''; this.turns = 0; this.taskT = performance.now(); this.acting(true); this.label('Working'); this.ui('task', { text }); this.emit('task', { text }); this.attach(c.ask, c.view, { waited: performance.now() - c.t0 }); }
  drop() { this.gen++; this.want = null; if (this.cand) { this.cand.ask.abort(); this.cand = null; } clearTimeout(this.resumeT); if (this.run && this.run.gate) this.resumeT = setTimeout(() => { if (!this.cand && !this.typingNow) this.resume(); }, 1800); }
  kill(r) { if (r.dead) return; r.dead = true; r.ask.abort(); if (r.gate) r.open(); if (r.acting) { this.hands.cancel(); if (this.active) this.hands.busy(true); } }
  pause() { const r = this.run; if (!r || r.dead || r.gate) return; r.gate = new Promise((k) => { r.open = () => { r.gate = null; k(); }; }); this.emit('paused'); }
  resume() { clearTimeout(this.resumeT); if (this.run && this.run.gate) { this.run.open(); this.emit('resumed'); } }
  async clear_(r) { while (r.gate) await r.gate; return !r.dead && !r.failed; }

  attach(ask, view) {
    const r = { n: (this.runN = (this.runN || 0) + 1), ask, view, lines: [], chain: Promise.resolve(), dead: false, failed: null, next: null, typing: null, okay: false, acts: 0, last: 'none' }; this.run = r; const add = (f) => { r.chain = r.chain.then(() => (r.dead ? null : f())).catch((e) => { if (!r.dead) { this.log('step', e.message); r.failed = r.failed || e.message; } }); };
    ask.on('action', (a) => {
      if (r.dead) return;
      if (a.start) { if (a.op === 'type') r.typing = { buf: '' }; else add(() => { if (!r.failed) this.ui('bubble', { id: 'say' + r.n + '.' + a.id, text: '', live: true }); }); return; }
      if (a.more !== undefined) { if (a.op === 'type') { const ty = r.typing; ty.buf += a.more; if (!ty.queued) { ty.queued = true; add(() => this.flush(r, ty)); } } else add(() => { if (r.failed) return; const d = { id: 'say' + r.n + '.' + a.id, more: a.more, live: true }; if (r.saying === d.id) return this.ui('bubble', d); r.saying = d.id; return this.words(d, a.at, a.at ? null : r.about, r.view); }); return; }
      if (a.end) { if (a.op === 'type') { const ty = r.typing; add(async () => { if (r.failed) return; await this.flush(r, ty, true); if (r.failed || r.dead) return; r.last = 'type'; r.lines.push('type ' + a.text.replace(/\n/g, '\\n')); r.acts++; }); } else add(() => { if (r.failed) return; r.lines.push('say ' + by(a) + a.text); r.said = a.text; this.ui('bubble', { id: 'say' + r.n + '.' + a.id, end: true, text: a.text }); }); return; }
      add(() => this.step(a, r));
    });
    ask.on('end', (x) => add(() => {}) || r.chain.then(() => (r.dead ? null : this.after(r, x)))); ask.on('fail', (x) => { if (!r.dead) { this.kill(r); this.fail(x); } }); ask.release();
  }
  // Text is typed while the AI is still writing it, word by word. Where a line does something (in a terminal, the Start menu, the address bar) all of it waits until the end, because the guard and the person have to see all of it.
  async flush(r, ty, last) {
    if (!(await this.clear_(r))) return; ty.queued = false; if (!ty.buf) return; if (!ty.x) { ty.x = await this.now({ op: 'type' }, r, r.view); const x = ty.x; ty.hold = START.test(x.app || '') || runs(x.app, x.title, x.cls, x.lit) || (BROWSER.test(x.app || '') && !!x.lit && BAR.test(x.lit.n || '')); } if (r.dead || (ty.hold && !last)) return;
    const n = last ? ty.buf.length : ripe(ty.buf); if (!n) return; const text = ty.buf.slice(0, n), l = this.hands.launched; ty.buf = ty.buf.slice(n); if (ty.x.old && BROWSER.test(ty.x.app || '') && carries(text, this.facts(ty.x))) await this.anew(ty.x);  /* whose page is it by now? */ await this.put(r, { op: 'type', text, unseen: !!l && l.t > r.view.t }, ty.x, r.view);
  }
  // What the guard has to know: what is in front and has the keyboard at this very moment. An earlier line of the same answer may have opened something, and then the picture that the AI has answered to shows the window before it.
  async now(a, r, v) {
    if (this.hands.pending) await this.hands.reach(true); let f = await this.hands.focus(); const late = () => performance.now() - this.menuT, menu = () => !!f && (START.test(f.exe || '') || runs(f.exe, f.title, f.cls)); if (this.menuT && late() > 4000) this.menuT = 0;
    while (this.menuT && !menu() && late() < 1500 && !r.dead) { await sleep(40); f = await this.hands.focus(); } const key = /^(?:keys|hold)$/.test(a.op) ? a.combo : '', x = { app: f ? f.exe : v.exe, title: f ? f.title : v.title, cls: f ? f.cls : v.cls, hwnd: f ? f.hwnd : v.hwnd, lit: f && (f.lit || f.main) ? { r: '', n: '', ...f.lit, main: f.main || '' } : null };
    if (this.menuT && !menu()) x.app = MENU;  /* it has been asked for, but it does not show: what is typed now may still end up in it */
    x.els = v.hwnd === x.hwnd ? v.els : []; x.old = x.hwnd !== v.hwnd || r.acts > 0 || this.hands.stale();  /* a question may have come up since, or another page */
    if (/(?:^|\+)(?:enter|return|kp_enter|space)$/i.test(key) && (x.hwnd !== v.hwnd || (x.lit && (vague(x.lit.n) || vague(x.lit.main))) || (r.acts > 0 && !/^(?:type|fill)$/.test(r.last)))) await this.anew(x); return x;
  }
  // The list of what is there now, for the guard.
  async anew(x) { const u = await Promise.race([this.hands.scan(), sleep(900)]); x.els = u && u.ok && (x.hwnd === undefined || u.hwnd === x.hwnd) ? u.els : []; x.old = false; }
  // The rest of it: what they have asked for, and what the AI has done so far.
  facts(x) { const t = performance.now(); return { ...x, said: this.lastSaid, lately: this.asked.filter((q) => q.text !== this.lastSaid && t - q.t < 600000).map((q) => q.text).join(' . '), custom: this.settings.custom || '', country: this.hands.country, typed: this.wrote, copied: this.copied }; }
  // Asks the guard, and the person if the guard wants that. True: it may be done.
  async may(a, r, x, v, e) {
    const all = e && e.also ? [e, e.also] : [e], rank = { go: 0, count: 1, ask: 2, no: 3 }; let g = all.map((y) => guard(a, this.facts({ ...x, name: y && y.n, role: y && y.r, extra: y && y.e, el: y }))).sort((p, q) => rank[q.act] - rank[p.act])[0];
    if (r.okay && !g.sure && g.act !== 'no' && (g.act !== 'ask' || sameThing(r.okay, g.what, e && e.n))) g = { act: 'go' }; r.okay = false;  /* a yes counts for what they were asked about, not for something else, and never for a password */
    if (g.act === 'no') { r.failed = 'not allowed: ' + g.why; await this.words({ id: 'note', text: g.why, whole: true }, null, e, v); return false; } if (g.act === 'go' || (g.key && this.agreed === g.key)) return true; const y = await this.allowed(r, g.what, g.act, e); if (y && g.key) this.agreed = g.key; return y;  /* an address is asked about before it is written, and not once more at Enter */
  }
  // Types or presses, in the window that the guard has looked at. If a key before it has just opened another one, that one is looked at too.
  async put(r, a, x, v) {
    for (let k = 0; ; k++) {
      const q = performance.now(); if (!(await this.may(a, r, x, v)) || r.dead) return null; this.mark(); if (performance.now() - q > 400) { const y = await this.now(a, r, v); if (y.hwnd !== x.hwnd || y.app !== x.app) throw Object.assign(new Error('another window came to the front before it could be typed'), { known: true }); }  /* they have thought about it for a while */
      try { const res = await this.touch(r, { ...a, ...(x.hwnd && !START.test(x.app || '') ? { win: x.hwnd } : {}) }); this.told(a, x); return res; } catch (e) { if (k || r.place || r.dead || !/^another window came to the front/.test(e.message)) throw e; x = Object.assign(x, await this.now(a, r, v)); }
    }
  }
  // Keeps in mind what the AI has written into the place where the keyboard is: Enter may send it, run it or open it.
  told(a, x = {}) {
    if (a.op === 'type') { this.wrote = (this.wrote + a.text).slice(-4000); return; } if (a.op === 'fill') { this.wrote = a.text; return; } if (a.op !== 'keys' && a.op !== 'hold') { if (!/^(?:scroll|hover|wait|volume)$/.test(a.op)) this.wrote = ''; return; }
    const c = combo(a.combo) || ''; if (/^(?:ctrl|cmd)\+(?:c|x)$/.test(c)) this.copied = true; if (OPENS.test(c)) { this.menuT = START.test(x.app || '') ? 0 : performance.now(); this.wrote = ''; } else if (/(?:^|\+)(?:enter|tab|esc|escape)$/.test(c) || /^(?:ctrl|cmd|alt)\+(?:l|t|k|a|d|n|e|f|o|p)$/.test(c)) { this.wrote = ''; if (/esc/.test(c)) this.menuT = 0; }
  }
  // `r.place`: the window that the text is going to, once the AI has clicked into a box or begun to type. If another one comes to the front in between, the rest is not typed there.
  async touch(r, a, v) {
    r.acting = true; try { const res = await this.hands.do(r.place && /^(?:type|keys|hold)$/.test(a.op) ? { ...a, win: r.place } : a, v), e = a.op === 'click' && a.at ? this.hands.thing(v || r.view, a.at) : null; if (/^(?:type|fill)$/.test(a.op) || (e && /^(?:field|document|dropdown)$/.test(e.r))) r.place = (res && res.win) || null; else if (!/^(?:keys|hold|hover|scroll|wait|volume)$/.test(a.op) || leaves(a.combo)) r.place = null; return res; } finally { r.acting = false; }
  }
  mark() { if (this.taskT && !this.firstT) { this.firstT = performance.now(); this.times.push({ kind: 'ai-first', ms: this.firstT - this.taskT, what: this.lastSaid }); this.emit('first', { ms: this.firstT - this.taskT }); } }

  async step(a, r) {
    if (r.next || !(await this.clear_(r))) return; let v = r.view; const line = write(a);
    switch (a.op) {
      case 'title': this.title = a.text; this.label(a.text); r.lines.push(line); return; case 'look': r.next = 'look'; return; case 'done': r.next = 'done'; if (a.text && !r.said) await this.words({ id: 'done' + r.n + '.' + a.id, text: a.text, whole: true }, a.at, a.at ? null : r.about, v); return; case 'hard': r.next = 'hard'; return;
      case 'zoom': r.zoom = a.box; r.next = 'look'; r.lines.push(line); return; case 'style': this.ui('style', a); r.lines.push(line); return; case 'clear': this.ui('clear', {}); r.lines.push(line); return; case 'ask': await this.words({ id: 'ask' + r.n + '.' + a.id, text: a.text, whole: true }, a.at, a.at ? null : r.about, v); r.next = 'done'; r.lines.push('say ' + by(a) + a.text); return;
      case 'draw': { const p = a.at.box ? null : await this.hands.spot(v, a.at); const e = p && p.e; const b = a.at.box ? { x: v.ox + a.at.box[0] * v.k, y: v.oy + a.at.box[1] * v.k, w: a.at.box[2] * v.k, h: a.at.box[3] * v.k } : a.at.el && e ? { x: e.x, y: e.y, w: e.w, h: e.h } : null; this.ui('draw', { kind: a.kind, x: p ? p.x : b.x + b.w / 2, y: p ? p.y : b.y + b.h / 2, box: b, text: a.text }); r.lines.push(line); return; }
      case 'confirm': { if (!(await this.allowed(r, a.text || 'do this', wants(this.lastSaid, 'send') && /\b(?:send|post|share|submit|reply)\b/.test(norm(a.text)) ? 'count' : 'ask'))) return; r.okay = a.text || 'do this'; r.lines.push(line); return; }
      case 'bad': r.failed = `"${a.line}" is not an action line (${a.why})`; return;
    }
    if (a.at && a.at.name && r.acts && !this.hands.thing(v, a.at)) { const n = await this.hands.expect(a.at.name, v); if (r.dead) return; if (n) v = n; }  /* the last action brings it onto the screen */
    const e = a.at ? (/^(?:click|fill)$/.test(a.op) ? await this.hands.whatIs(v, a.at) : this.hands.thing(v, a.at)) : a.path ? this.hands.thing(v, a.path[0]) : null, press = /^(?:keys|hold)$/.test(a.op), x = press ? await this.now(a, r, v) : { app: v.exe, title: v.title, cls: v.cls, els: v.els, ...(a.op === 'reflex' ? { things: this.within(v, a.area) } : {}) }; if (r.dead || (!press && !(await this.may(a, r, x, v, e))) || r.dead) return;
    this.mark();
    if (a.op === 'reflex') this.label(this.title || 'Reflex'); const res = press ? await this.put(r, a, x, v) : await this.touch(r, a, v); if (!res) return; if (!press) this.told(a, x); r.last = a.op; r.acts++; if (e && /^(?:click|fill|hover)$/.test(a.op)) r.about = this.acted = e; else if (/^(?:open|launch|place|find|win|reflex|drag)$/.test(a.op)) r.about = this.acted = null; this.hands.dirty = true; r.lines.push(line + (a.op === 'reflex' ? `` : '')); if (a.op === 'reflex') r.note = `the reflex ran for ${(res.ms / 1000).toFixed(1)} s and acted ${res.hits} times (${res.why})`; this.emit('acted', { a, res });
  }

  // The names of the buttons in an area of the picture, or in all of it: a rule for a colour could click any of them.
  within(v, b) { const q = b && { x: v.ox + b[0] * v.k, y: v.oy + b[1] * v.k, w: b[2] * v.k, h: b[3] * v.k }; return v.els.filter((e) => e.n && !e.tb && !/^(?:text|header|document|field)$/.test(e.r) && (!q || (e.x < q.x + q.w && e.x + e.w > q.x && e.y < q.y + q.h && e.y + e.h > q.y))).map((e) => e.n); }

  async after(r, x) {
    if (r.gate) await r.gate; if (r.dead) return; if (r.over) { this.brain.keep(r.ask, r.lines.join('\n') + '\ndone'); await this.words({ id: 'note', text: 'Okay, I left that.', whole: true, brief: true }, null, r.about, r.view); return r.dead ? undefined : this.finished(r); } this.brain.keep(r.ask, r.lines.join('\n') + (r.next === 'done' ? '\ndone' : r.next === 'look' ? '\nlook' : '')); if (r.next === 'hard' && this.model() !== 'careful') { this.settings = { ...this.settings, model: 'careful' }; this.once('finished', () => { this.settings = { ...this.settings, model: undefined }; }); return this.again(r, ''); }
    if (!r.failed && (r.next === 'done' || (r.next !== 'look' && (r.said || !r.acts)))) return this.finished(r); if (++this.turns > 60) { this.ui('bubble', { id: 'note', text: 'This is taking a lot of steps. Should I carry on?', whole: true }); return this.finished(r); }
    const s = SETTLE[r.last] || SETTLE.click; if (r.acts) { await this.hands.settle(s); this.hands.dirty = true; } else if (r.next === 'look' && !r.failed && !r.zoom && this.hands.changeT <= r.view.t) { await this.hands.settle({ quiet: 120, after: 1200, max: 5000, cells: 2 }); this.hands.dirty = true; }  /* it only wants to see more: wait for something to happen instead of asking again and again */
    if (r.dead) return; return this.again(r, r.failed ? `Stopped: ${r.failed}. The lines after it were not carried out.` : r.note || (x && x.stop === 'max_tokens' ? 'Your answer was cut off. Carry on from here.' : 'done'));
  }
  async again(r, note) {
    let v; try { v = await this.hands.look(); } catch { return this.fail({ say: 'I can’t see the screen right now.' }); } if (r.dead) return;
    const did = r.lines.join('\n') + (r.failed ? '\n!' + r.failed : ''), idle = !r.acts && !r.failed; if (did === this.sameL && v.list === r.view.list) this.sameN++; else { this.sameL = did; this.sameN = 0; }  // whole turns that repeat and change nothing: say so, and do not go on for ever
    if (this.sameN >= (idle ? 10 : r.acts ? 5 : 3)) { await this.words({ id: 'note', text: 'I’m stuck: that isn’t doing anything. Can you show me or say it another way?', whole: true }, null, this.acted, v); return r.dead ? undefined : this.finished(r); } if (this.sameN >= 2 && !idle) note = r.acts ? `You have now done exactly this ${this.sameN + 1} times and nothing on the screen changed. Try another way.` : note + ' This is the same mistake again. Try another way, or tell them with say what is in the way.'; const zoom = r.zoom ? await this.hands.zoom(v, r.zoom) : null; if (r.dead) return; this.brain.slim(); const text = turnText({ note, did: this.did, screen: v, since: zoom ? 'The second picture is the part you asked to see larger. Coordinates still refer to the first picture.' : '' }); this.did = []; this.attach(this.brain.ask({ text, image: v.img, zoom, model: this.model(), held: false }), v);
  }
  finished(r) { const ms = performance.now() - this.taskT; if (this.run === r) this.run = null; r.dead = true; this.times.push({ kind: 'task', ms, what: this.lastSaid, turns: this.turns + 1 }); this.firstT = 0; this.sameL = null; this.acting(false); this.ui('finished', { title: this.title, ms }); this.emit('finished', { ms, turns: this.turns + 1, text: this.lastSaid, title: this.title }); this.title = ''; clearTimeout(this.restT); this.restT = setTimeout(() => this.rest(), 900); }
  fail(x) { this.ui('bubble', { id: 'note', text: x.say || 'Something went wrong.', whole: true, brief: true }); if (this.run) { this.kill(this.run); this.run = null; } this.firstT = 0; this.emit('failed', x); this.rest(); }

  // --- questions
  // Asks, and remembers a no for the rest of the task: trying the same thing again does not start a new countdown, it ends the task.
  async allowed(r, what, kind, e) {
    const name = (e && e.n) || ''; if (e) r.about = e; if (this.noes.length > 2 || this.noes.some((n) => n === what || sameThing(n, what, name))) { r.over = true; r.failed = 'they already said no to that'; return false; }
    if (await this.confirm(what, kind, e)) return !r.dead; if (r.dead) return false; this.noes.push((what + ' ' + name).trim()); r.failed = 'they said no to that. Do not try it again in any way. Do the rest if there is any, otherwise done'; return false;
  }
  confirm(what, kind, e) {
    if (this.asking) this.answer(false); this.hands.arm(true); this.hands.busy(false); const wait = kind === 'count' ? (this.settings.countMs || 4000) : 45000; return new Promise((ok) => { const v = this.hands.view; this.asking = { ok, what, kind, timer: setTimeout(() => this.answer(kind === 'count', true), wait) }; this.ui('confirm', { what, kind, ms: kind === 'count' ? wait : 0, x: e ? e.x + e.w / 2 : null, y: e ? e.y : null, hasView: !!v }); this.emit('asking', { what, kind }); });
  }
  answer(yes, timed) { const q = this.asking; if (!q) return; this.asking = null; clearTimeout(q.timer); this.hands.arm(false); if (this.active) this.hands.busy(true); this.ui('confirmed', { yes, timed: !!timed }); q.ok(yes); }

  // --- stopping. Returns true if there was something to stop.
  stopTask(why) { this.stops++; const was = !!(this.run || this.cand || this.asking || this.active || this.turning); this.turning = null; clearTimeout(this.turnT); this.typingNow = false; this.drop(); if (this.run) { const r = this.run; this.kill(r); this.brain.keep(r.ask, r.lines.join('\n')); this.run = null; } if (this.asking) this.answer(false); this.hands.cancel(); this.voice.typed = null; this.firstT = 0; this.active = false; this.ui('working', { on: false }); if (was) { this.ui('stopped', { why }); this.emit('stopped', why); } this.rest(); return was; }
  takeover(kind) { if (!this.run && !this.active) return; if (kind) this.log('they took over:', kind); this.stopTask('person'); this.ui('yours', {}); }
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const by = (a) => (a.at ? `@${place(a.at)} ` : '');
const place = (p) => (p.name ? `"${p.name}"` : p.el ? String(p.el) : p.box ? p.box.join(',') : `${p.x},${p.y}`);
function write(a) { switch (a.op) { case 'click': return `${a.count === 2 ? 'doubleclick' : a.button === 'right' ? 'rightclick' : 'click'} ${place(a.at)}${a.mods ? ' with ' + a.mods : ''}`; case 'hover': return 'hover ' + place(a.at); case 'fill': return `fill ${place(a.at)} ${a.text.replace(/\n/g, '\\n')}`; case 'keys': return `key ${a.combo}${a.repeat > 1 ? ' x' + a.repeat : ''}`; case 'scroll': return `scroll ${a.dir} ${a.n}${a.at ? ' at ' + place(a.at) : ''}`; case 'drag': return 'drag ' + a.path.map(place).join(' '); case 'place': return 'open ' + a.what; case 'find': return `search ${a.place}${a.text ? ' for ' + a.text : ''}`; case 'win': return `window ${{ min: 'minimize', max: 'maximize' }[a.what] || a.what}${a.title ? ' ' + a.title : ''}`; case 'volume': return 'volume ' + (a.mute !== undefined ? (a.mute ? 'mute' : 'unmute') : a.by !== undefined ? `${a.by < 0 ? 'down' : 'up'} ${Math.round(Math.abs(a.by) * 100)}` : Math.round(a.to * 100)); case 'wait': return 'wait ' + a.ms / 1000; case 'reflex': return `whenever ${a.rgb} ${a.act === 'move' ? 'point' : 'click'}${a.area ? ' in ' + a.area.join(',') : ''} for ${a.secs}s`; case 'title': return 'title ' + a.text; case 'zoom': return 'zoom ' + a.box.join(','); case 'draw': return `${a.kind} ${place(a.at)}${a.text ? ' ' + a.text : ''}`; case 'confirm': return 'confirm ' + a.text; case 'clear': return 'clear'; case 'style': return 'style'; case 'hold': return `hold ${a.combo} ${a.ms}`; default: return a.op; } }
module.exports = { Engine, write };
