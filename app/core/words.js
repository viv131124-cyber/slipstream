// Text helpers shared by the instant-command layer: clean-up, similarity, numbers.
const FILL = /^(?:(?:um+|uh+|er+|erm|hmm+|okay|ok|so|now|please|hey|hi|yeah|alright|right so|well|just|actually|slipstream|slip stream|can you|could you|would you|will you|can we|i want you to|i'd like you to|i need you to|go ahead and|let's|lets|and then|then|and)\b[\s,.!?]*)+/i;
const TAIL = /(?:[\s,.!?]*\b(?:please|for me|now|thanks|thank you|real quick|quickly|um+|uh+))+[\s,.!?]*$/i;

const norm = (s) => s.toLowerCase().replace(/[’‘]/g, "'").replace(/(\d)\s*%/g, '$1 percent').replace(/[^a-z0-9'+#.\s-]+/g, ' ').replace(/(^|\s)[.'-]+|[.'-]+(?=\s|$)/g, '$1').replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
const strip = (s) => { let t = s.trim(); const a = t.replace(FILL, ''); t = a.trim() ? a : t; const b = t.replace(TAIL, ''); return (b.trim() ? b : t).trim(); };
const tight = (s) => s.replace(/[^a-z0-9]+/g, '');
const squash = (s) => tight(s).replace(/(.)\1+/g, '$1');  // the recogniser stutters letters on half-heard words: "cllose", "noteepad"

function dist(a, b, max = 99) {
  if (a === b) return 0; if (Math.abs(a.length - b.length) > max) return max + 1; let p = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const c = [i]; let lo = i; for (let j = 1; j <= b.length; j++) { c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (c[j] < lo) lo = c[j]; } if (lo > max) return max + 1; p = c; } return p[b.length];
}
// 1 = same, 0 = nothing alike. Ignores spaces and doubled letters.
const sim = (a, b) => { const x = squash(a), y = squash(b); if (!x || !y) return 0; if (x === y) return 1; return Math.max(0, 1 - dist(x, y) / Math.max(x.length, y.length)); };

const ONES = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, a: 1, once: 1, twice: 2, half: 50, max: 100, maximum: 100, full: 100, minimum: 0 };
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
function number(s) { if (s == null) return null; const t = norm(String(s)).replace(/ percent$| times$| time$/, ''); if (/^\d+$/.test(t)) return +t; if (t === 'a hundred' || t === 'one hundred' || t === 'hundred') return 100; if (t in ONES) return ONES[t]; if (t in TENS) return TENS[t]; const [x, y] = t.split(' '); if (x in TENS && y in ONES && ONES[y] < 10 && ONES[y] > 0) return TENS[x] + ONES[y]; return null; }

module.exports = { norm, strip, tight, squash, dist, sim, number };
