// The AI answers in short action lines. This reads them while they are still being written, so that each one runs the moment it is complete;
// long text is typed as it arrives instead of waiting for the end of the line. It forgives untidy writing (numbering, brackets, remarks) as long as there is one clear meaning, and it never guesses.
const { number } = require('./words'); const { combos } = require('./keys'); const { MAC } = require('./os');
const HEX = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i; const COLORS = { __proto__: null, red: '#ff3b4e', green: '#30d158', blue: '#2f7bff', yellow: '#ffd60a', orange: '#ff9f0a', purple: '#af52ff', pink: '#ff5fa2', black: '#0b0b0f', white: '#ffffff', gray: '#8e8e93', grey: '#8e8e93', cyan: '#32d7ff', teal: '#1fc8b8', brown: '#a2845e' };
const color = (s) => { if (!s) return null; const t = s.trim().toLowerCase(); if (COLORS[t]) return COLORS[t]; const m = t.match(HEX); return m ? '#' + m.slice(1).join('') : null; };
const unesc = (s) => s.replace(/\\(n|t|\\)/g, (_, c) => (c === 'n' ? '\n' : c === 't' ? '\t' : '\\'));
const V = '(?:double|right|middle|triple)?click|hover|type|write|fill|keys?|press|hold|scroll|drag|open|search|window|volume|whenever|wait|zoom|look|done|say|ask|confirm|title|point|circle|tick|cross|note|style|clear|hard';
const VERB = new RegExp(`^(?:${V})$`), PLAIN = new RegExp(`^(?:${V})\\b`), CALL = new RegExp(`^(${V})\\((.*)\\)\\s*;?$`, 'i'), SPLIT = new RegExp(`\\s*;\\s*(?=(?:${V})\\b)|[\\s,]+(?:and then|then|and)\\s+(?=(?:${V})\\b)|\\s*(?:->|→)\\s*(?=(?:${V})\\b)|\\s*,\\s*(?=(?:${V})\\b)`);
const NEAT = /^\s*(?:(?:double|right)?click \d{1,4}(?:,\d{1,4})?|key \S+|done|look)[.!]?\s*$/i;  // unmistakable, even with a capital letter
const ALIAS = [[/^(double|right|middle|triple)[\s-]+click\b/i, '$1click'], [/^left[\s-]+click\b/i, 'click'], [/^(?:tap|select|choose|pick)(?=\s+[[(#@]*\d)/i, 'click'], [/^(?:launch|visit|go ?to|navigate(?: to)?|browse to|start)\s+(?=\S)/i, 'open '], [/^(?:finished|finish|complete|completed|end|stop)\s*[.!]*$/i, 'done'], [/^(?:screenshot|observe|refresh screen)\s*[.!]*$/i, 'look'], [/^(close(?=\s+\S)|minimi[sz]e|maximi[sz]e|restore)(?:\s+(?:the\s+|this\s+)?(?:window|it|this))?\s*[.!]*$/i, (_, a) => 'window ' + a.toLowerCase().replace(/is(?=e$)/, 'iz')], [/^(?:focus|switch to)\s+(?=\S)/i, 'window focus '], [/^clear\s+(?=[[(#@]*\d+[\])]*\s*$)/i, 'fill '], [/^scroll\s+(?:down\s+)?to\s+(?:the\s+)?(?:very\s+)?(?:bottom|end)\b.*$/i, 'key ctrl+end'], [/^scroll\s+(?:up\s+)?to\s+(?:the\s+)?(?:very\s+)?(?:top|start|beginning)\b.*$/i, 'key ctrl+home']];

// Takes off what is around an action: "2. ", "- ", "**click 14**", "<action>click 14</action>", "click(14)".
function tidy(line) {
  let s = line.trim(), p; do { p = s; s = s.replace(/^(?:\d{1,2}[.)]|[-*•–—>]+)\s+(?=\S)/, '').replace(/^(?:action|step)\s*\d*\s*[:.)-]\s*/i, '').replace(/^<(\w+)>\s*([\s\S]*?)\s*<\/\1>$/, '$2').replace(/^(`{1,2}|\*{1,3}|_{1,2})(\S[\s\S]*?)\1$/, '$2').trim(); } while (s !== p); for (const [a, b] of ALIAS) if (a.test(s)) { s = s.replace(a, b); break; } return s.replace(CALL, '$1 $2');
}
// The place at the start of `r`: "14", "[14]", "#14", "element 14", "640,360", "(640, 360)" -> { a, rest }. `loose` also takes "640 360".
function target(r, loose) {
  const s = r.trim().replace(/^(?:(?:on|at|the|element|thing|number|no\.?|item|button|link|field|box|id)\s+)+(?=[[(#@]*\d)/i, ''); let m;
  if ((m = s.match(/^[[(@#]*(\d{1,4})\s*,\s*(\d{1,4})[\])]*(?![\w])/))) return { a: { x: +m[1], y: +m[2] }, rest: s.slice(m[0].length) };
  if (loose && (m = s.match(/^[[(@#]*(\d{1,4})\s+(\d{1,4})[\])]*(?=\s*$|\s+[#("'a-z])(?!\s*(?:times|x\b|clicks))/i))) return { a: { x: +m[1], y: +m[2] }, rest: s.slice(m[0].length) };
  if ((m = s.match(/^[[(@#]*(\d{1,4})[\])]*(?![\w])/))) return { a: { el: +m[1] }, rest: s.slice(m[0].length) }; return null;
}
const at = (s) => { const t = s && target(s); return t && !t.rest.trim() ? t.a : null; };
const box = (s) => { const m = (s || '').trim().match(/^[[(]?\s*(\d{1,4})[\s,]+(\d{1,4})[\s,]+(\d{1,4})[\s,]+(\d{1,4})\s*[\])]?$/); return m ? m.slice(1).map(Number) : null; };
// Words can say what they are about: "say @14 It is full", "say @640,360 …", "say @100,80,60,40 …", "say @"Total" …". Only with the @ or in square brackets, so that "14 people" stays what it is.
const ABOUT = /^\s*(?:@\s*(?:[[(]\s*)?(\d{1,4}(?:\s*,\s*\d{1,4}){0,3})\s*[\])]?|\[\s*(\d{1,4}(?:\s*,\s*\d{1,4}){0,3})\s*\]|@\s*(?:"([^"\n]{1,60})"|“([^”\n]{1,60})”))(?:\s*[:,–—-](?=\s|$))?(?=\s|$)\s*/, MAYBE = /^\s*(?:@\s*(?:[[(]\s*)?[\d\s,]*[\])]?|\[[\d\s,]*\]?|@\s*(?:"[^"\n]{0,60}"?|“[^”\n]{0,60}”?))\s*[:,–—-]?\s*$/;
function about(s) { const m = s.match(ABOUT); if (!m) return { rest: s }; const n = (m[1] || m[2] || '').split(',').filter((x) => x.trim()).map(Number), name = (m[3] || m[4] || '').trim(), at = name ? { name } : { 1: { el: n[0] }, 2: { x: n[0], y: n[1] }, 4: { box: n } }[n.length]; return at ? { at, rest: s.slice(m[0].length) } : { rest: s }; }
const bare = (s) => { const m = s.trim().match(/^(?:"([^"]*)"|“([^”]*)”)$/); return m ? m[1] ?? m[2] : null; };  // text that is wrapped in one pair of quotes
const named = (r) => { const s = r.trim(), q = bare(s); const n = (q ?? s.replace(/^(?:on\s+)?(?:the\s+)?(?=\S)/i, '').replace(/[.!]+$/, '')).trim(); return n && n.length <= 60 && /[\p{L}\p{N}]/u.test(n) ? { name: n } : null; };
// A sentence about what it is doing, not an action: "Open the menu first."
const remark = (s) => /^\p{Lu}/u.test(s) && /[.!?:…]$/.test(s) && s.split(/\s+/).length >= 4;

// One line -> the actions in it. A remark comes back as { op: 'aside' }; something that looks like an action but makes no sense as { op: 'bad' }.
function parseLines(line) {
  if (/^\s*```/.test(line)) return []; let s = tidy(line); if (!s || /^(?:```|#|\/\/|---)/.test(s)) return []; const m = s.match(/^([a-z]+)(?![\w'’-])\s*:?\s*([\s\S]*)$/i), v = m && m[1].toLowerCase(); if (!m || !VERB.test(v)) return [{ op: 'aside', text: line.trim() }];
  const words = /^(?:type|write|say|fill|ask|confirm|title|note|point|circle|tick|cross)$/.test(v); if (!words && remark(s) && !(target(m[2]) && /click|hover/.test(v))) return [{ op: 'aside', text: line.trim() }]; let r = m[2], more = []; if (!words) { const i = r.search(SPLIT); if (i >= 0) { const k = r.slice(i).match(SPLIT)[0].length; more = parseLines(r.slice(i + k)); if (more.some((x) => /^(?:aside|bad)$/.test(x.op))) more = []; else r = r.slice(0, i); } }
  const one = action(v, r.trim(), m[2], s); return [...(Array.isArray(one) ? one : one ? [one] : []), ...more];
}
function action(v, r, raw, s) {
  const bad = (why) => ({ op: 'bad', why, line: s.slice(0, 160) }); let a, w, t;
  switch (v) {
    case 'click': case 'doubleclick': case 'rightclick': case 'tripleclick': case 'middleclick': case 'hover': {
      t = target(r, true); let rest = ''; if (t) { a = t.a; rest = t.rest.trim(); } else { w = r.match(/^(.*?)\s+(?:with|holding)\s+((?:ctrl|control|shift|alt|cmd|command|option|opt)\b.*)$/i); a = named(w ? w[1] : r); if (w) rest = w[2]; } if (!a) return bad(v + ' needs a number or x,y'); if (v === 'hover') return { op: 'hover', at: a };
      const k = rest.match(/^(?:with|holding|\+)?\s*((?:ctrl|control|shift|alt|cmd|command|option|opt)(?:\s*\+\s*(?:ctrl|control|shift|alt|cmd|command|option|opt))*)\b/i), n = rest.match(/^(?:[x×]\s*(\d)|(\d)\s*(?:x|times)|(twice))$/i); const c = { op: 'click', at: a, count: v === 'doubleclick' ? 2 : v === 'tripleclick' ? 3 : 1, button: v === 'rightclick' ? 'right' : v === 'middleclick' ? 'middle' : 'left', mods: k ? [...new Set(k[1].toLowerCase().replace(/\s+/g, '').split('+').map((x) => ({ control: 'ctrl', command: 'cmd', option: 'alt', opt: 'alt' }[x] || x)).map((x) => (x === 'cmd' && !MAC ? 'ctrl' : x)))].join('+') : '' };
      return n ? Array.from({ length: Math.max(1, n[3] ? 2 : +(n[1] || n[2])) }, () => ({ ...c })) : c; }
    case 'type': case 'write': return { op: 'type', text: unesc(raw) };
    case 'fill': t = target(raw); if (!t && (w = raw.match(/^\s*("[^"]+"|“[^”]+”)\s*(?:with\s+|:\s*)?([\s\S]*)$/))) t = { a: named(w[1]), rest: ' ' + w[2] }; if (!t) return bad('fill needs a field'); w = t.rest.replace(/^:(?=\s|$)/, '').replace(/^\s/, ''); return { op: 'fill', at: t.a, text: unesc(bare(w) ?? w) };
    case 'key': case 'keys': case 'press': w = combos(r.replace(/[.!]$/, (x) => (r.length > 1 ? '' : x))); if (!w && (t = r.match(/^(\S+(?:\s*\+\s*\S+)*)\s+(?:to|for|so|in|on|which|and|#|\(|-|–|—|\/\/)/i))) w = combos(t[1]); return w ? w.map((x) => ({ op: 'keys', combo: x.combo, repeat: x.repeat })) : bad('key needs a key name');
    case 'hold': w = r.match(/^(.+?)\s+(?:for\s+)?(\d+(?:\.\d+)?)\s*(ms|milliseconds?|s|secs?|seconds?)?$/i); a = w && combos(w[1]); return a && a.length === 1 ? { op: 'hold', combo: a[0].combo, ms: Math.min(30000, Math.round(+w[2] * (/^s/i.test(w[3] || '') || (!w[3] && +w[2] <= 20) ? 1000 : 1))) } : bad('hold needs a key and a time');
    case 'scroll': { w = r.match(/\b(up|down|left|right)\b/i); if (!w) return bad('scroll needs a direction'); const o = r.match(/\s(?:at|in|on|over)\s+(.+)$/i); a = o ? (target(o[1]) || {}).a || named(o[1]) : null; const q = (o ? r.slice(0, o.index) : r).replace(w[0], ' ').replace(/\b(?:by|notch(?:es)?|lines?|times|clicks?|steps?|pixels?|px)\b/gi, ' ').trim(), n = number(q) || +(q.match(/\d+/) || [0])[0] || 5; return { op: 'scroll', dir: w[1].toLowerCase(), n: Math.max(1, Math.min(60, n >= 100 ? Math.round(n / 100) : n)), at: a }; }
    case 'drag': { w = [...r.matchAll(/[[(@#]*(\d{1,4})(?:\s*,\s*(\d{1,4}))?/g)].map((x) => (x[2] === undefined ? { el: +x[1] } : { x: +x[1], y: +x[2] })); return w.length >= 2 ? { op: 'drag', path: w } : bad('drag needs two or more points'); }
    case 'open': w = (bare(r) ?? r).replace(/^(?:the app|app|website|site|url)\s*:?\s+(?=\S)/i, '').replace(/^['`]|['`]$/g, '').trim(); return w ? { op: 'place', what: w } : bad('open what?');
    case 'search': { const f = r.match(/^for\s+([\s\S]+?)\s+(?:in|on)\s+(\S+(?:\s+\S+){0,3})$/i); w = f ? [0, f[2], f[1]] : r.match(/^(?:in\s+|on\s+|the\s+)?("[^"]+"|“[^”]+”|[\s\S]+?)(?:\s+app)?(?:\s+for\s+|\s*:\s+)([\s\S]+)$/i) || (/^for\s/i.test(r) ? null : [0, r.replace(/^(?:in|on|the)\s+/i, ''), '']); return w && w[1].trim() ? { op: 'find', place: (bare(w[1]) ?? w[1]).trim(), text: (bare(w[2]) ?? w[2]).trim() } : bad('search needs a place: search WhatsApp for Andrew'); }
    case 'window': w = r.match(/^(close|minimi[sz]e|maximi[sz]e|restore|left|right|top|bottom|focus)(?:\s+(?:on\s+)?(.+))?$/i); return w ? { op: 'win', what: { minimize: 'min', maximize: 'max', minimise: 'min', maximise: 'max' }[w[1].toLowerCase()] || w[1].toLowerCase(), title: w[2] && (bare(w[2]) ?? w[2]) } : bad('unknown window action');
    case 'volume': if (/^(?:un)?mute/i.test(r)) return { op: 'volume', mute: /^mute/i.test(r) }; if ((w = r.match(/^(up|down)(?:\s+(?:by\s+)?(\d+))?/i))) return { op: 'volume', by: (/up/i.test(w[1]) ? 1 : -1) * Math.min(100, +(w[2] || 10)) / 100 }; w = number(r.replace(/^(?:to|at)\s+/i, '').replace(/%$/, '')); return w === null ? bad('volume needs a number') : { op: 'volume', to: Math.min(100, w) / 100 };
    case 'whenever': { const c = (r.match(/#?\b[0-9a-f]{6}\b/i) || r.match(new RegExp(`\\b(?:${Object.keys(COLORS).join('|')})\\b`, 'i')) || [])[0], act = (r.match(/\b(right[\s-]?click|click|point)\b/i) || [])[1], area = r.match(/\bin\s+([[(]?\s*\d+[\s,]+\d+[\s,]+\d+[\s,]+\d+)/i), secs = r.match(/\b(?:for\s+)?(\d+)\s*(m|mins?|minutes?|s|secs?|seconds?)\b/i) || r.match(/\bfor\s+(\d+)\b/i), tol = r.match(/\btolerance\s+(\d+)/i); return color(c) && act ? { op: 'reflex', rgb: color(c), act: { click: 'click', point: 'move' }[act.toLowerCase()] || 'right', area: area ? box(area[1].replace(/^[[(]/, '')) : null, secs: Math.min(600, secs ? +secs[1] * (/^m/i.test(secs[2] || '') ? 60 : 1) : 60), tol: tol ? +tol[1] : 28 } : bad('whenever needs a colour and an action'); }
    case 'wait': return { op: 'wait', ms: Math.min(10000, Math.round((parseFloat(r.replace(/^for\s+/i, '')) || 0.5) * (/\bms|milli/i.test(r) || /\d\s*ms/i.test(r) || parseFloat(r) > 30 ? 1 : 1000))) };
    case 'zoom': a = box(r); return a ? { op: 'zoom', box: a } : bad('zoom needs x,y,width,height');
    case 'look': return /^(?:again|at (?:it|the (?:screen|result|page)))?\W*$/i.test(r) ? { op: 'look' } : { op: 'aside', text: s };
    case 'done': t = about(raw); w = t.at ? [0, t.rest] : raw.trim().match(/^(?:[.:!–—-]+\s*)(\S[\s\S]*)$|^(\p{Lu}[\s\S]*)$/u); return { op: 'done', text: w ? (w[1] || w[2] || '').trim() : '', ...(t.at ? { at: t.at } : {}) };
    case 'say': t = about(raw); return { op: 'say', text: unesc(bare(t.rest) ?? t.rest), ...(t.at ? { at: t.at } : {}) };
    case 'ask': t = about(raw); return t.rest.trim() ? { op: 'ask', text: bare(t.rest) ?? t.rest.trim(), ...(t.at ? { at: t.at } : {}) } : bad('ask what?');
    case 'confirm': return { op: 'confirm', text: raw.trim().replace(/^to\s+/i, '') };
    case 'title': return { op: 'title', text: (bare(raw) ?? raw).trim().replace(/[."]+$/, '').slice(0, 42) };
    case 'point': case 'circle': case 'tick': case 'cross': case 'note': { w = raw.trim().match(/^[[(]?(\d{1,4}\s*,\s*\d{1,4}\s*,\s*\d{1,4}\s*,\s*\d{1,4})[\])]?(?:\s+([\s\S]*))?$/); if (w && v === 'circle') return { op: 'draw', kind: v, at: { box: box(w[1]) }, text: w[2] || '' }; t = target(raw); if (!t || (v === 'note' && !t.rest.trim())) return bad(v + ' needs a place' + (v === 'note' ? ' and text' : '')); const x = t.rest.replace(/^\s*[:–—-]\s+|^:/, '').trim(); return { op: 'draw', kind: v, at: t.a, text: unesc(bare(x) ?? x) }; }
    case 'style': { const o = {}; for (const [, k, val] of r.matchAll(/(text|bubble|size|arrow)\s*[=:]?\s*(\S+)/gi)) { if (k.toLowerCase() === 'size') { const n = { __proto__: null, small: 0.75, normal: 1, big: 1.5, large: 1.5, huge: 2.4, way: 3 }[val.toLowerCase()] || parseFloat(val); if (n) o.size = Math.max(0.5, Math.min(5, n)); } else { const c = color(val); if (c) o[k.toLowerCase()] = c; } } return { op: 'style', ...o }; }
    case 'clear': return /^(?:all|everything|(?:the |your |my )?(?:screen|drawings?|words))?\W*$/i.test(r) ? { op: 'clear' } : { op: 'aside', text: s };
    case 'hard': return /^\W*$/.test(r) ? { op: 'hard' } : { op: 'aside', text: s };
  }
  return bad('unknown action ' + v);
}
const parseLine = (l) => parseLines(l)[0] || null;

// Text that is typed or said while it is still arriving: "type …", also "2. type …" and "`type …`".
const LIVE = /^[ \t\r]*(?:(?:\d{1,2}[.)]|[-*•–—]+)[ \t]+)?([`*]{0,2})(type|write|say)(?::[ \t]?|[ \t])/;
class LineReader {
  // out(action): called as soon as each action is complete. For type/say it is called with {op, start}, then {op, more}, then {op, end}.
  // quotes: true when the person asked for something with quotation marks, so they are kept around typed text.
  constructor(out, { quotes = false } = {}) { this.out = out; this.quotes = quotes; this.buf = ''; this.live = null; this.said = null; this.n = 0; this.text = ''; this.asides = []; this.tail = null; this.blanks = 0; this.many = false; this.acts = 0; this.spoke = false; this.caps = false; this.late = null; this.thinks = ''; }
  push(chunk) {
    this.text += chunk; this.buf += chunk;
    for (;;) {
      if (this.live) { const i = this.buf.indexOf('\n'); this.stream(i >= 0 ? this.buf.slice(0, i) : this.buf, i >= 0); if (i < 0) { this.buf = ''; return; } this.buf = this.buf.slice(i + 1); continue; }
      const m = this.buf.match(LIVE); if (m && !(this.tail === 'type' && (this.many || this.blanks) && !PLAIN.test(this.buf))) { this.buf = this.buf.slice(m[0].length); this.begin(m[2].toLowerCase() === 'say' ? 'say' : 'type', m[1]); continue; }
      const i = this.buf.indexOf('\n'); if (i < 0) return; const line = this.buf.slice(0, i); this.buf = this.buf.slice(i + 1); this.line(line);
    }
  }
  begin(op, wrap = '') { this.endSaid(); this.tail = null; this.many = false; this.blanks = 0; if (op === 'say') this.spoke = true; else this.acts++; this.live = { op, id: ++this.n, text: '', wrap, held: '', whole: null, free: op !== 'say' }; this.out({ op, id: this.live.id, start: true }); }
  // `s`: what has arrived of the text; `last`: the line is complete. An unfinished "\", a closing "`" and text in quotation marks wait until it is clear what they are.
  stream(s, last) {
    const l = this.live; s = l.held + s; l.held = ''; if (!l.free) { if (!last && (!s.trim() || MAYBE.test(s))) { l.held = s; return; } const p = about(s); l.free = true; if (p.at) { l.at = p.at; s = p.rest; } }  /* what the words are about comes first */ if (l.whole === null && s.trim()) l.whole = /^\s*["“]/.test(s); else if (l.whole === null) { if (!last) { l.held = s; return; } l.whole = false; } if (l.whole && !last) { l.held = s; return; }
    if (last) { s = s.replace(/\r$/, ''); if (l.wrap && s.endsWith(l.wrap)) s = s.slice(0, -l.wrap.length); if (l.whole && !(l.op === 'type' && this.quotes)) s = bare(s) ?? s; } else { const w = l.wrap && s.match(/[`*]+$/), b = s.match(/\\+$/), k = w ? w.index : b && b[0].length % 2 ? s.length - 1 : -1; if (k >= 0) { l.held = s.slice(k); s = s.slice(0, k); } }
    if (s) this.more(unesc(s)); if (!last) return; this.live = null; this.tail = l.op; this.blanks = 0; if (l.op === 'say') this.said = l; else this.end_(l);
  }
  more(t) { const l = this.live || this.said; l.text += t; this.out({ op: l.op, id: l.id, more: t, ...(l.at ? { at: l.at } : {}) }); }
  end_(l) { this.out({ op: l.op, id: l.id, end: true, text: l.text.replace(/\s+$/, ''), ...(l.at ? { at: l.at } : {}) }); }
  endSaid() { const l = this.said; this.said = null; if (l) this.end_(l); }
  whole(op, text, at) { this.begin(op); if (at) this.live.at = at; this.more(text); const l = this.live; this.live = null; this.end_(l); }
  line(raw) {
    const l = raw.replace(/\r$/, ''); if (!l.trim()) { if (this.tail) this.blanks++; return; }
    /* thoughts written out loud are nobody's business, and a line that is only a tag says nothing */
    if (this.thinks) { if (l.includes('</' + this.thinks)) this.thinks = ''; return; } const typing = this.tail === 'type', th = !typing && l.trim().match(/^<(think|thinking|reasoning|analysis|reflection|scratchpad|plan)\b[^>]*>/i); if (th) { if (!l.includes('</' + th[1])) this.thinks = th[1]; return; } if (!typing && /^<\/?[\w-]+[^>]*>$/.test(l.trim())) return;
    let list = parseLines(l); if (NEAT.test(l) && /^\s*\p{Lu}/u.test(l)) this.caps = true; if (list.length === 1 && /^(?:type|say)$/.test(list[0].op) && remark(l.trim()) && !this.caps) list = [{ op: 'aside', text: l.trim() }]; const plain = PLAIN.test(l) || NEAT.test(l), talk = list.length ? list.every((a) => a.op === 'aside') : typing && !/^\s*```/.test(l);
    /* the text went on in a real new line instead of "\n" */
    if (this.tail && (talk || (list.length && !plain && (this.many || (this.blanks && typing))))) { const t = '\n'.repeat(this.blanks + 1) + l; this.blanks = 0; if (this.tail === 'say') return this.more(t.replace(/\n+/, '\n')); this.whole('type', unesc(t)); this.tail = 'type'; this.many = true; return; }
    for (const a of list) this.emit(a);
  }
  emit(a) {
    if (a.op === 'aside') { this.asides.push(a.text); return; } this.endSaid(); this.tail = null; this.many = false; this.blanks = 0; if (a.op === 'type' || a.op === 'say') return this.whole(a.op, a.text, a.at);
    if (a.op === 'done' && !a.text) { this.answer(); if (!this.acts && !this.spoke && !this.over) { this.late = a; this.over = true; return; } } if (/^(?:ask|done|draw)$/.test(a.op) && (a.op !== 'done' || a.text)) this.spoke = true; if (!/^(?:title|style|clear|done|look|ask|draw|hard)$/.test(a.op)) this.acts++; a.id = ++this.n; this.out(a); if (/^(?:done|look|hard)$/.test(a.op)) this.over = true;
  }
  // It answered in plain sentences and did nothing else: those sentences are the answer.
  answer() { if (this.asides.length && !this.acts && !this.spoke) { const t = this.asides.join(' '); this.asides = []; this.whole('say', t); } }
  end() { if (this.live) { const s = this.buf; this.buf = ''; this.stream(s, true); } else if (this.buf.trim()) { const b = this.buf; this.buf = ''; this.line(b); } this.endSaid(); if (!this.over || this.late) this.answer(); if (this.late) { this.late.id = ++this.n; this.out(this.late); this.late = null; } }
}
module.exports = { parseLine, parseLines, LineReader, color, at };
