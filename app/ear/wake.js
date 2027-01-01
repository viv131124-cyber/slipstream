// The name that starts a session: "Slipstream", "Hey Slip", and what the person has added. The listener uses this while it waits; see watch() in listener.js.
// The model writes down whatever it hears, and "Hey Slip" easily becomes "He slept". So the names get a push while it reads. What only sounds like them gets a smaller one, or "hey, flip it" would turn into a name.
// In the end two things count: the name has to be the very first thing that is said, and the model has to be sure enough of its pieces.
const fs = require('fs'); const letters = (s) => s.toLowerCase().replace(/[^a-z]+/g, '');
const HELLO = ['hey', 'hi', 'hello', 'ok', 'okay', 'yo'], BEFORE = ['', ...HELLO, 'hay', 'heythere', 'hithere', 'wakeup', 'start', 'open', 'launch'];
// Nobody says these, so they can only be its name.
const LONG = ['slipstream', 'slipsstream', 'slipstreams', 'slipsdream', 'slipdream', 'sleepstream'];
// No command begins like this: "hey, flip it", "he slipped on the ice".
const ON = new Set('it on in into off of away out past by through him her them me a an the and ed ped pery ing'.split(' '));
const PUSH = ['Hey slip', 'hey slip', 'Hi slip', 'OK slip', 'Okay slip', 'Yo slip', 'Slipstream', 'slipstream', 'Slip stream', 'slip stream'], DECOYS = ['Hey flip', 'hey flip', 'He slept', 'he slept', 'He slipped', 'he slipped', 'Hey sleep', 'hey sleep', 'Hey Phillip', 'hey Phillip'];

// Words of their own: at most five, and nothing so short that it would be heard everywhere.
const own = (text) => [...new Set(String(text || '').split(/[,;\n]+/).map((s) => s.replace(/[^A-Za-z' -]+/g, ' ').replace(/\s+/g, ' ').trim()).filter((s) => letters(s).length >= 4 && s.length <= 30 && s.split(' ').length <= 4))].slice(0, 5);

class Words {
  // file: tokens.txt of the model, one piece of a word and its number in each line, in the order in which they were learned.
  constructor(file) { this.rank = new Map(fs.readFileSync(file, 'utf8').trim().split('\n').map((l) => { const i = l.lastIndexOf(' '); return [l.slice(0, i), +l.slice(i + 1)]; })); }
  // A word in the pieces that the model knows, cut the way its makers did it: the pair that was learned first is joined first.
  pieces(text) { const out = []; for (const w of text.trim().split(/\s+/)) { const p = [...('▁' + w)]; for (;;) { let at = -1, best = Infinity; for (let i = 0; i + 1 < p.length; i++) { const k = this.rank.get(p[i] + p[i + 1]); if (k !== undefined && k < best) { best = k; at = i; } } if (at < 0) break; p.splice(at, 2, p[at] + p[at + 1]); } out.push(...p); } return out.every((p) => this.rank.has(p)) ? out : []; }
  // [word, how strong], ... in the form in which the recogniser takes them.
  push(list) { const l = new Map(); for (const [w, by] of list) { const p = by > 0 ? this.pieces(w).join(' ') : ''; if (p && !l.has(p)) l.set(p, by); } return [...l].map(([p, by]) => `${p} :${by}`).join('/'); }
}
// What they are likely to say gets a small push as well while everything is read: "Type hello" is not written down as "Tipello" then, and "WhatsApp" not as "water".
const SAY = [['Type', 1.5], ['type', 1]], MAKER = /^(?:Microsoft|Google|Adobe|Apple|Mozilla|Autodesk) /;
const hints = (names = [], by = 1) => [...SAY, ...names.flatMap((n) => { const t = String(n).replace(/\([^)]*\)|\b(?:v?\d[\d.]*|x64|x86|64-bit|32-bit|app|desktop|browser)\b/gi, ' ').replace(/[^\p{L}' ]+/gu, ' ').replace(/\s+/g, ' ').trim(); return letters(t).length >= 4 && t.split(' ').length <= 4 ? [[t, by], ...(MAKER.test(t) ? [[t.replace(MAKER, ''), by]] : [])] : []; })];

class Names extends Words {
  constructor(file, more = '', { push = 2, decoy = 0.5 } = {}) {
    super(file); this.own = own(more); this.want = new Map(); for (const b of BEFORE) for (const l of LONG) this.want.set(b + l, { name: 'Slipstream', long: true }); for (const b of [...HELLO, 'hay']) this.want.set(b + 'slip', { name: 'Hey Slip' });
    for (const o of this.own) for (const b of ['', ...HELLO]) this.want.set(b + letters(o), { name: o, own: true }); this.longest = Math.max(...[...this.want.keys()].map((k) => k.length));
    this.hot = this.push([...[...PUSH, ...this.own.flatMap((o) => [o, o[0].toUpperCase() + o.slice(1)])].map((n) => [n, push]), ...DECOYS.map((n) => [n, decoy])]);
  }
  // r: what the recogniser gives back. The longest name at the very beginning of it, how sure the model was of its pieces (0 = completely, below that less), when its last piece begins, when the next word begins, and that word.
  find(r) {
    const words = []; (r.tokens || []).forEach((x, i) => { const w = letters(x), t = (r.timestamps || [])[i] || 0, p = (r.ys_log_probs || [])[i] || 0; if (/^[\s▁]/.test(x) || !words.length) words.push({ w: '', t, e: t, sum: 0, n: 0 }); const q = words[words.length - 1]; if (w) { q.w += w; q.e = t; q.sum += p; q.n++; } });
    let said = '', sum = 0, n = 0, hit = null; for (let i = 0; i < words.length && said.length <= this.longest; i++) { const q = words[i], next = words[i + 1]; said += q.w; sum += q.sum; n += q.n; const k = q.w && this.want.get(said); if (k) hit = { ...k, sure: sum / n, to: q.e, next: next ? next.t : null, word: next ? next.w : '' }; } return hit;
  }
}
module.exports = { Names, Words, hints, own, letters, ON };
