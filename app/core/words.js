// Text helpers shared by the instant-command layer: clean-up, similarity, numbers.
const FILL = /^(?:(?:um+|uh+|er+|erm|hmm+|okay|ok|so|now|please|hey|hi|yeah|alright|right so|well|just|actually|slipstream|slip stream|can you|could you|would you|will you|can we|i want you to|i'd like you to|i need you to|go ahead and|let's|lets|and then|then|and)\b[\s,.!?]*)+/i;
const TAIL = /(?:[\s,.!?]*\b(?:please|for me|now|thanks|thank you|real quick|quickly|um+|uh+))+[\s,.!?]*$/i;

const norm = (s) => s.toLowerCase().replace(/[’‘]/g, "'").replace(/(\d)\s*%/g, '$1 percent').replace(/[^a-z0-9'+#.\s-]+/g, ' ').replace(/(^|\s)[.'-]+|[.'-]+(?=\s|$)/g, '$1').replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
const strip = (s) => { let t = s.trim(); const a = t.replace(FILL, ''); t = a.trim() ? a : t; const b = t.replace(TAIL, ''); return (b.trim() ? b : t).trim(); };
const tight = (s) => s.replace(/[^a-z0-9]+/g, '');
const kept = (f) => { const m = new Map(); return (s) => { let r = m.get(s); if (r === undefined) { r = f(s); if (m.size > 4000) m.clear(); m.set(s, r); } return r; }; };  // the same names are compared again with every reading
const squash = kept((s) => tight(s).replace(/(.)\1+/g, '$1'));  // the recogniser stutters letters on half-heard words: "cllose", "noteepad"

function dist(a, b, max = 99) {
  if (a === b) return 0; if (Math.abs(a.length - b.length) > max) return max + 1; let p = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const c = [i]; let lo = i; for (let j = 1; j <= b.length; j++) { c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (c[j] < lo) lo = c[j]; } if (lo > max) return max + 1; p = c; } return p[b.length];
}
// 1 = same, 0 = nothing alike. Ignores spaces and doubled letters. With `min`, everything less alike than that counts as 0, which is much quicker.
const sim = (a, b, min = 0) => { const x = squash(a), y = squash(b); if (!x || !y) return 0; if (x === y) return 1; const n = Math.max(x.length, y.length), most = min ? Math.floor((1 - min) * n + 1e-9) : 99, d = dist(x, y, most); return d > most ? 0 : Math.max(0, 1 - d / n); };

const ONES = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, a: 1, once: 1, twice: 2, half: 50, max: 100, maximum: 100, full: 100, minimum: 0 };
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
function number(s) { if (s == null) return null; const t = norm(String(s)).replace(/ percent$| times$| time$/, ''); if (/^\d+$/.test(t)) return +t; if (t === 'a hundred' || t === 'one hundred' || t === 'hundred') return 100; if (t in ONES) return ONES[t]; if (t in TENS) return TENS[t]; const [x, y] = t.split(' '); if (x in TENS && y in ONES && ONES[y] < 10 && ONES[y] > 0) return TENS[x] + ONES[y]; return null; }

// How a name sounds, roughly: "Varts app" and "WhatsApp" come out the same. For names that the recogniser spells its own way, which depends a lot on the accent.
const phon = kept((s) => s.toLowerCase().replace(/[^a-z]+/g, '').replace(/wh|v/g, 'w').replace(/ph/g, 'f').replace(/[ao]ugh|igh/g, 'a').replace(/ck|q/g, 'k').replace(/tch|ch/g, 'C').replace(/sh/g, 'S').replace(/th/g, 't').replace(/c(?=[eiy])/g, 's').replace(/c/g, 'k').replace(/x/g, 'ks').replace(/z/g, 's').replace(/e(?=s?$)/, '').replace(/[aeiouy]+/g, 'a').replace(/r(?=[^a]|$)/g, '').replace(/(.)\1+/g, '$1'));
const NEAR = {}; for (const [k, c] of Object.entries({ wh: 0.3, wp: 0.5, wb: 0.5, wg: 0.5, wf: 0.4, wm: 0.7, td: 0.3, pb: 0.3, kg: 0.3, sS: 0.4, sC: 0.6, SC: 0.3, CJ: 0.4, jC: 0.3, mn: 0.4, lr: 0.6, fp: 0.6, jg: 0.4 })) { NEAR[k] = c; NEAR[k[1] + k[0]] = c; }
const cost = (c) => (c === 'a' ? 0.35 : c === 'h' || c === 'r' ? 0.3 : 1);
function alike(a, b) {
  const x = phon(a), y = phon(b); if (!x || !y || Math.abs(x.length - y.length) > 3) return 0; let p = [0]; for (let j = 1; j <= y.length; j++) p[j] = p[j - 1] + cost(y[j - 1]);
  for (let i = 1; i <= x.length; i++) { const c = [p[0] + cost(x[i - 1])]; for (let j = 1; j <= y.length; j++) { const u = x[i - 1], v = y[j - 1]; c[j] = Math.min(p[j] + cost(u), c[j - 1] + cost(v), p[j - 1] + (u === v ? 0 : u === 'a' || v === 'a' ? 1.2 : NEAR[u + v] ?? 1.2)); } p = c; } return Math.max(0, 1 - p[y.length] / Math.max(x.length, y.length));
}

module.exports = { norm, strip, tight, squash, dist, sim, number, phon, alike };
