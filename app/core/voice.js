// Decides when to act on what is being said. Listener events in; actions, dictation and AI requests out.
const { parse } = require('./intents'); const { norm } = require('./words'); const { tidy, OPEN } = require('./tidy');
const sig = (s) => s.op + '|' + (s.where && s.op !== 'open' ? s.where.name + '/' + s.text : '') + (s.combo || s.what || s.app || s.url || s.dir || (s.el && s.el.i) || s.to || s.by || s.mute || s.yes || '') + '|' + (s.repeat || 1);
const count = (t) => (t.trim() ? t.trim().split(/\s+/).length : 0);
// While they dictate everything is text, except "and press enter" at the very end.
const STOP = sig(parse('stop').steps[0]), ENTER = parse('press enter').steps[0], LAST = /^(.*?)[\s,.]*\b(?:and then |and |then )(?:press|hit) (?:enter|return)[.!]?$/is;
const writing = (t) => { const m = t.match(LAST); return { steps: [{ op: 'type', text: m ? m[1] : t, label: 'Typing', pace: 'dictate' }, ...(m ? [{ ...ENTER }] : [])], rest: '', done: true }; };
const OPEN_END = /(?:\b(?:and|then|or|but|to|the|a|an|of|for|with|in|on|at|from|my|your|is|are|that|which|because|so|if|when|like|about|by|as|um+|uh+|called|named|saying|says|write|say|make|put|add)|,)$/i;
// ... but these are finished: "until I say so", "zoom in", "turn it on", "undo that".
const CLOSED = /\b(?:(?:say|says|said|think|do|did|even|hope|or|not|guess|believe) so|(?:log|sign|zoom|plug|fill|check|come|go|turn (?:it|this|that|them)|switch it|carry|move|keep|hold|hang) (?:me )?(?:in|on)|(?:do|like|close|open|delete|remove|undo|stop|with|than|after|before|see|show me|read|send|click|save|fix|change|copy|play|about) that)$/i;

// The second reading of a very short phrase (see carrier.js): what it means when it is one of these words and nothing else. The other spellings are how the word is often misheard on its own.
const SHORT = { __proto__: null }; const heardAs = (w, l, play, weak) => { for (const x of l.split(' ')) SHORT[x] = { w, play, weak }; };
heardAs('up', 'up'); heardAs('left', 'left lift lived laughed'); heardAs('down', 'down'); heardAs('right', 'right write'); heardAs('stop', 'stop stomp'); heardAs('undo', 'undo undue'); heardAs('redo', 'redo'); heardAs('down', 'don dont dumb dum dawn done', true); heardAs('right', 'ride rides rite', true); heardAs('left', 'lif lefty', true); heardAs('up', 'ub', true);
// In a game only, and only when the word is over: these could also begin a sentence. Measured with test/bench/arrows.js.
heardAs('left', 'life lifes lifest lifestyle lev lef leff laff laugh lad led lead lent land less live list last', true, true); heardAs('up', 'of', true, true); heardAs('down', 'stone', true, true);
// Right after its name: what is left of it can stick to the first word ("Slipstream, close the window" -> "Enclose the window"), and the name of an app alone means that they want it.
const STUCK = /^\W*(?:(?:re|rem|ream|stream|dream|team|em|en|in|im|m|an|and|um|eem|to|p|slip|lip|ip)[\s,.]*)+(?=(?:open|clos|search|scroll|look|find|type|click|go|play|pause|start|stop|turn|show|switch|press|minimi|maximi|undo|volume|mute|what|where|who|how|write|send|make|read)\w*)/i;
const PLAYFUL = /\b(?:2048|snake|tetris|pac-?man|sokoban|maze|crossy|chess|slide show|slideshow|presenter view|games?)\b/i;
const ARROW = /^(?:left|right|up|down)$/;
// What could still go on in a way that changes everything ("search for my messages" ... "in WhatsApp") waits until the sentence is really over.
const WHOLE = 650, HANGS = 1250;  /* "... my messages from", and then they think */

// --- comparing two readings of a text, letter by letter and word by word
const NEAR = 40; const head = (a, b) => { let k = 0; while (k < a.length && k < b.length && a[k] === b[k]) k++; return k; }, bits = (t) => [...t.matchAll(/(\s*)(\S+)/g)].map((m) => ({ w: m[2], at: m.index + m[1].length, n: m[1].replace(/[^\n]+/g, '') + m[2].toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '') }));  /* a new line before it makes it another word */
// What both begin with, in whole words, without the last word of the newer one: that may still be growing.
const agreed = (now, was, less = 1) => { const a = now.split(/(?<=\s)/), b = was.split(/(?<=\s)/); let k = 0; while (k < a.length - less && k < b.length && a[k] === b[k]) k++; return a.slice(0, k).join(''); };
// The first word from which on it has to be written anew: another word, or another comma or capital in the last `near` letters. -1: none.
const differ = (a, b, len, near) => { for (let i = 0; i < a.length && i < b.length; i++) if (a[i].n !== b[i].n || (a[i].w !== b[i].w && len - a[i].at <= near)) return i; return -1; };
// Everything from the i-th word on is written anew, or only from the letter on where that one begins to be another: the places of it in both.
const split = (have, want, a, b, i) => { const x = i ? a[i - 1].at + a[i - 1].w.length : 0, y = i ? b[i - 1].at + b[i - 1].w.length : 0, k = head(have.slice(x), want.slice(y)); return [x + k, y + k]; };

class Voice {
  // h: { ctx() , fire(step), typeStart(), typeMore(text), typeFix(back, text), typeEnd(), think(text, {hold}), release(text), drop(), consume(t), heard(text, final), now() }
  constructor(h) { this.h = h; this.slow = 1; this.cuts = 0; this.cutT = -1e9; this.spent = 0; this.nameT = -1e9; this.fixT = -1e9; this.clear(); this.typed = null; this.saidT = 0; }
  clear() { this.hist = []; this.fired = []; this.did = []; this.upto = 0; this.many = 0; this.prefix = ''; this.only = false; this.done = ''; this.low = ''; this.spec = null; this.waitT = 0; this.lastText = ''; this.lastAt = 0; this.words = []; }
  full(t) { return (this.prefix + ' ' + t).trim(); }
  // What the words mean. After "click Compose" the list of what is on the screen is made anew, and the same words are read once more: they still mean the click that has been done, not another one, even when the button is gone by now.
  read(text, words) {
    if (this.only) return writing(this.cased(text)); if (this.prefix) return { steps: [], rest: text, done: false }; let p = parse(text, this.h.ctx()); let n = this.fired.length; /* "stop" is carried out at once. With more words it can turn out to be something else ("stop listening", "stop the music"), and that is still to be done */ if (n === 1 && this.fired[0] === STOP && p.steps.length && sig(p.steps[0]) !== STOP && words && words.length > 1 && words[words.length - 1].t > this.upto + 0.12) { this.fired = []; this.did = []; this.upto = n = 0; } if (this.called && !n && !p.steps.length && p.rest) p = this.first(text) || p; if (!n || !this.then || this.fired.every((f, i) => p.steps[i] && sig(p.steps[i]) === f)) return p;
    const q = parse(text, this.then); if (this.fired.every((f, i) => q.steps[i] && sig(q.steps[i]) === f)) return q;
    /* "Click Send" has been done, and now the same sound is read as "click in": without a new word behind it there is nothing new in that */
    return p.steps.length < n && this.upto && words && words.length && words.every((w) => w.t <= this.upto + (words.length <= this.many ? 0.25 : 0.12)) ? { steps: this.did, rest: '', done: true } : p;
  }

  // These words have been dealt with. The listener works in a process of its own: it may be in the middle of reading them once more, or have done so already. What it says carries the number of times it has been told to forget something, so that can be told.
  cut(t, to, long) { this.cuts++; this.cutT = this.h.now(); this.spent = t; this.h.consume(t, to, long); }
  // ... up to the k-th of these words: what follows is dictated.
  before(w, k) { const t = w[k].t; this.cut(Math.max(0, Math.min(t - 0.04, (w[k - 1].e || w[k - 1].t) + 0.1)), t + 0.1, true); }
  // An old reading: nothing in it is new. Only the end of a phrase is not read again, so of that what comes after the words that are done with is kept.
  late(e) { if (!/^(?:final|commit)$/.test(e.type)) return null; const w = (e.words || []).filter((x) => x.t >= this.spent - 0.03); return w.length ? { ...e, words: w, text: w.map((x) => x.w).join(' ') } : null; }

  on(e) {
    if (e.cut !== undefined && e.cut !== this.cuts) { if (this.h.now() - this.cutT > 4000) this.cuts = e.cut; /* it has been started afresh */ else { const l = this.late(e); if (!l) { if (e.type === 'final') { this.endType(); this.clear(); } return; } e = l; } }
    if (e.type === 'partial') this.partial(e); else if (e.type === 'pause') this.pause(e); else if (e.type === 'final') this.final(e); else if (e.type === 'commit') this.commit(e);
    else if (e.type === 'speech') { if (e.on) { if (!this.keep) this.clear(); this.keep = false; if (e.named) this.nameT = this.h.now(); this.called = this.h.now() - this.nameT < 4000;  /* "Hey Slip", a breath, "WhatsApp": that still belongs to the name */ } else { this.hist = []; this.fired = []; } }
  }
  // A very long phrase has lost its first part (see commit() in listener.js). What they dictate goes on after it, and with a small letter if that is how it was read a moment ago, in the middle of the sentence.
  // On a slow computer that can come before it was clear that they dictate: now it is. What they want before that ("open Notepad and type ...") is done first.
  commit(e) {
    let text = e.text; if (!this.only) { const p = text && !this.prefix ? this.read(text, e.words) : null, n = p ? p.steps.length : 0, s = n && p.steps[n - 1]; if (!s || s.op !== 'type' || !s.text || p.rest) { this.prefix = this.full(text); return; } for (let i = this.fired.length; i < n - 1; i++) this.h.fire(p.steps[i], { text, at: this.lastAt }); text = s.text; if (this.typed === null) { this.typed = ''; this.h.typeStart(s); text = text.replace(/^\p{Ll}/u, (c) => c.toUpperCase()); } this.only = true; this.fired = []; }
    if (!text && !e.rest) return; this.done = (this.done + ' ' + this.cased(text)).trim(); this.low = (e.rest || '').split(' ')[0]; const p = writing(e.rest || ''); this.hist = [{ text: e.rest || '', p, sigs: p.steps.map(sig) }];
  }
  cased(t) { const w = this.low, m = w && /^\p{Ll}/u.test(w) ? t.match(/^(\p{Lu})(\S*)/u) : null; return m && !/^I(?:['’]\w+)?[,.]?$/.test(m[0]) ? m[1].toLowerCase() + t.slice(1) : t; }
  // Arrow words are quick once they are in use, or when what is in front is clearly moved with them.
  inPlay() { return this.h.now() - (this.arrowT || -1e9) < 6000 || PLAYFUL.test(this.h.ctx().title || ''); }
  // How much quiet it takes to be sure that was all. Outside a game "left" may be "left side ...", "down" "download", "right" "write ...", and "go back" is often "go back to ...";
  // people leave up to about 160 ms between such words. 0 = no special rule.
  hush(s) { if (ARROW.test(s.combo || '') && !this.inPlay()) return { right: 200, left: 200, up: 170, down: 130 }[s.combo]; return s.pace === 'breath' ? 180 : 0; }
  meant(alt) { const m = SHORT[norm(alt || '').replace(/[^a-z]/g, '')]; return m && (!m.play || this.inPlay()) ? m : null; }
  partial(e) {
    let text = e.text.trim(); const m = this.prefix || this.typed !== null ? null : this.meant(e.alt) || (count(text) === 1 && this.inPlay() ? this.meant(text) : null), two = m && (!m.weak || e.quiet >= 90) ? m.w : null; if (!text && !two) return; let p = this.read(text, e.words); const first = p.steps.length === 1 && !p.rest ? p.steps[0] : null;
    if (two) { const q = parse(two, this.h.ctx()); if (first && sig(first) === sig(q.steps[0])) e.sure = true; else if (!first && !p.steps.length && count(text) <= 1) { p = q; text = two; e.second = true; } } this.lastText = text; this.words = e.words; this.lastAt = e.at; this.saidT = this.h.now(); const prev = this.hist[this.hist.length - 1]; this.hist.push({ text, p, second: !!e.second, weak: m && !two && count(text) <= 1 && !p.steps.length ? m.w : null, sigs: p.steps.map(sig) }); if (this.hist.length > 8) this.hist.shift(); this.h.heard(this.full(text), false);
    if (this.spec && norm(this.spec) !== norm(this.full(text)) && e.silent < 60) { this.spec = null; this.h.drop(); }  // they carried on talking
    this.act(e, p, prev); /* "Open note" ... "pad": the gap inside a name is no reason to ask */ if (p.rest && e.quiet >= (/^(?:open|launch|start|close|go to|switch to)\s+\S+$/i.test(p.rest.trim()) ? 160 : 60) && count(p.rest) >= 2 && prev && norm(prev.text) === norm(text)) this.early(text);
  }
  // Ask the AI early, at the first hint of a pause; its answer is held until we are sure they have finished.
  early(text) { const t = this.full(text); if (this.spec && norm(this.spec) === norm(t)) return; if (this.spec) this.h.drop(); this.spec = t; this.h.think(t, { hold: true }); }
  act(e, p, prev) {
    const n = p.steps.length; let i = this.fired.length;
    if (this.typed === null && this.fired.length && !n && !p.rest) return;
    const pair = n === 2 && !p.rest && !this.inPlay() && p.steps.every((s) => ARROW.test(s.combo || '')); /* outside a game two arrow words wait for quiet like one does: "write a ..." is heard as "right up" for a moment */
    for (; i < n; i++) {
      const s = p.steps[i], last = i === n - 1 && !p.rest; if (s.op === 'type') { this.dictate(s, e, prev && prev.p.steps[i], n > i + 1); if (n > i + 1) { if (e.quiet < 200 && !e.end) return; this.endType(); this.fired.push(sig(s)); /* it counts as done, or what comes after it would be done once per reading */ } continue; }
      const same = prev && prev.sigs[i] === sig(s); let go; const q = Math.max(e.quiet, 0);
      const arrow = ARROW.test(s.combo || ''), lone = arrow && !s.words && n === 1, hush = last ? this.hush(s) : pair ? this.hush(p.steps[1]) : 0, then = p.steps[i + 1];
      if (e.end) go = true; else if (hush) go = q >= hush && same || q >= hush + 60; else if ((lone || s.op === 'control' && s.what === 'stop') && e.sure) go = true; else if (!last && arrow && !this.inPlay()) go = same && (then ? prev.sigs[i + 1] === sig(then) : norm(prev.p.rest).split(' ')[0] === norm(p.rest).split(' ')[0]);  /* what follows an arrow word has to be read the same way twice */ else if (!last) go = same && s.pace !== 'careful' || same && q >= 200; else if (s.pace === 'eager') go = same || q >= 50; else if (s.pace === 'normal') go = q >= 100 && same || q >= 140; else if (s.pace === 'whole' || s.hangs) go = q >= (s.hangs ? HANGS : WHOLE) * this.slow; else go = q >= 240 && same;
      if (s.partial) go = false; if (!go) return this.settle(e, p); if (!this.fired.length) this.then = this.h.ctx(); this.fired.push(sig(s)); this.did = p.steps.slice(0, i + 1); this.upto = last && e.words && e.words.length ? e.words[e.words.length - 1].t : 0; this.many = (e.words || []).length; if (ARROW.test(s.combo || '')) this.arrowT = this.h.now(); this.nameT = -1e9; this.h.fire(s, { text: e.text, at: e.at });
    }
    this.settle(e, p);
  }
  // Forget audio that has been acted on, at a point where that cannot cut a word in half.
  settle(e, p) {
    if (!this.fired.length || this.typed !== null) return; const all = this.fired.length >= p.steps.length; if (!all) return;
    if (p.rest) { const k = e.words.length - count(p.rest); const w = e.words[k]; if (w && k > 0) { this.cut(Math.max(0, w.t - 0.06)); this.after = [...(this.after || []), ...this.fired].slice(-6); this.fired = []; this.hist = []; } }
    /* "Spoti-fy": the short stop in the middle of a word is not the end of it, and what is left would be taken for something else ("bye"). Only words for playing are often said without any gap. */
    else if (e.end || e.quiet >= 50 && (e.silent >= 30 || p.steps.every((s) => s.again))) { this.cut(e.at); this.fired = []; this.hist = []; this.lastText = ''; this.only = false; }
  }
  // "type ..." is written while it is being spoken: words count as settled once two readings agree and newer words follow them.
  dictate(s, e, before, closing) {
    const all = (t) => tidy((this.done + ' ' + t).trim()), now = all(s.text), was = before && before.op === 'type' ? all(before.text) : ''; if (this.typed === null) { if (!now || (!was && !e.end && !(e.quiet >= 200))) return; this.typed = ''; this.h.typeStart(s); if (!closing && !e.end) this.begin(s, e); }
    if (e.end || closing || e.quiet > 180) this.write(now); else { const o = this.hist[this.hist.length - 3], t = o && o.p.steps.find((x) => x.op === 'type'), two = agreed(now, was); this.go(two.replace(OPEN, ''), t ? agreed(two, all(t.text), 0) : ''); } if (e.end) this.endType();
  }
  first(text) { const c = this.h.ctx(), t = text.replace(STUCK, ''); if (t && t !== text) { const p = parse(t, c); if (p.steps.length) return p; } if (count(text) > 3) return null; const p = parse('open ' + text, c), s = p.steps[0]; return p.steps.length === 1 && !p.rest && s.op === 'launch' && s.q >= 0.93 ? { ...p, steps: [{ ...s, pace: 'careful' }] } : null; }
  // From here on only what they dictate is listened to. The word "type" itself is easily heard as something else a moment later ("Tipello, how are you"), and then nobody would know any more that this is dictation.
  begin(s, e) { const k = (e.words || []).length - count(s.text), w = k > 0 && e.words[k]; if (!w) return; this.before(e.words, k); const p = writing(s.text); this.only = true; this.fired = []; this.hist = [{ text: s.text, p, sigs: p.steps.map(sig) }]; }
  // While they talk: `want` is what the last two readings agree on, `firm` what the last three do. Commas and capitals often change once more when more of the sentence is known. Close to the end that is corrected at once, as long as it is only a few letters; further back it stays as it is. So the words keep coming, and there is never much to be written once more.
  go(want, firm) {
    const have = this.typed; if (!want || want === have) return; if (want.startsWith(have)) return this.more(want.slice(have.length)); const a = bits(have), b = bits(want), i = differ(a, b, have.length, NEAR); if (i < 0) { if (b.length > a.length) this.from(have, want, a, b, a.length); return; }
    if (split(have, want, a, b, i)[0] >= have.length) return this.from(have, want, a, b, i);  /* nothing has to be taken back for it */ const f = bits(firm)[i], t = this.h.now(); if (!f || f.w !== b[i].w || b.length < a.length - 2 || t - this.fixT < (have.length - a[i].at > NEAR ? 1500 : 700)) return; this.fixT = t; this.from(have, want, a, b, i);
  }
  // They have paused, or that was all: now it has to be right, with every comma. What was settled before does not change any more (see commit() in listener.js), so this never goes back further than a few lines.
  write(want) { const have = this.typed; if (want === have) return; const k = head(have, want); this.back(have, k, want.slice(k)); }
  from(have, want, a, b, i) { const [x, y] = split(have, want, a, b, i); if (x < have.length || y < want.length) this.back(have, x, want.slice(y)); }
  more(x) { this.typed += x; this.h.typeMore(x); }
  back(have, k, x) { this.typed = have.slice(0, k) + x; if (k < have.length) this.h.typeFix(have.length - k, x); else this.h.typeMore(x); }
  endType() { if (this.typed !== null) { this.typed = null; this.h.typeEnd(); } }

  pause(e) {
    const h = this.hist[this.hist.length - 1]; if (h && (h.second || h.weak)) return; const text = (e.text || '').trim(); if (!text) return; const p = this.read(text, e.words);
    if (p.rest || !p.done) this.early(text);
  }
  // How long a silence means "finished", given how the sentence sounds so far.
  // The AI is already working on it during this time, so most of the wait costs nothing.
  patience(text) { const t = text.trim(); const e = t.replace(/[.\s]+$/, ''); return this.slow * (OPEN_END.test(e) && !CLOSED.test(e) ? 1300 : /[.?!]$/.test(t) ? 420 : count(t) <= 2 ? 700 : 600); }
  // Called often with the current silence, in ms: by the speech detector, and by the loudness of the sound. The detector sometimes loses a voice for a moment
  // in the middle of a word, so a short silence only counts when the sound has gone quiet too.
  tick(silent, quiet = silent) {
    const w = this.hist[this.hist.length - 1]; if (w && w.weak && !this.fired.length && silent >= 110 && quiet >= 90) { const p = parse(w.weak, this.h.ctx()); w.weak = null; if (this.spec) { this.spec = null; this.h.drop(); } this.act({ text: w.text, words: this.words, at: this.lastAt + 0.3, quiet: silent, silent, end: true }, p, { p, sigs: p.steps.map(sig) }); return true; }
    if (this.lastText && this.spec && silent >= this.patience(this.lastText)) { this.finishNow(); return true; }
    if (this.lastText && silent >= 110 && !this.spec) { const h = this.hist[this.hist.length - 1]; if (h && !h.p.rest && h.p.steps.length) { const s = h.p.steps[h.p.steps.length - 1]; const hush = this.hush(s), need = s.op === 'type' ? 200 : s.hangs ? HANGS * this.slow : s.pace === 'whole' ? WHOLE * this.slow : s.pace === 'careful' ? 260 : Math.max(150, hush); if (silent >= need && (quiet >= (hush || 120) || silent >= need + 200)) { this.act({ text: this.lastText, words: this.words, at: this.lastAt + 0.3, quiet: silent, silent, end: s.op !== 'type' }, h.p, h); return true;  /* dictation ends with the phrase itself, not here: whatever is not written yet is written now, and nothing twice */ } } }
    return false;
  }
  finishNow() { const t = this.spec; this.nameT = -1e9; this.h.heard(t, true); this.h.release(t); this.cut(this.h.now() / 1000 + 1e6); this.clear(); }
  final(e) {
    const h = this.hist[this.hist.length - 1]; const text = h && h.second ? h.text : h && h.weak && count(e.text || '') <= 1 ? h.weak : (e.text || '').trim(); if (text) { const p = this.read(text, e.words); const ev = { text, words: e.words, at: Infinity, quiet: 999, silent: 999, end: true }; if (p.done) this.act(ev, p, { p, sigs: p.steps.map(sig) }); else { if (p.steps.length) this.act(ev, p, { p, sigs: p.steps.map(sig) }); const t = this.full(p.steps.length ? p.rest : text); if (!this.spec || norm(this.spec) !== norm(this.full(text))) { if (this.spec) this.h.drop(); this.h.think(t, { hold: false }); } this.h.heard(t, true); this.h.release(t); } this.nameT = -1e9; }
    this.endType(); this.clear();
  }
}
module.exports = { Voice, sig };
