// Text helpers shared by the instant-command layer: clean-up, similarity, numbers.
const FILL = /^(?:(?:um+|uh+|er+|erm|hmm+|okay|ok|so|now|please|hey|hi|yeah|alright|right so|well|just|actually|slipstream|slip stream|can you|could you|would you|will you|can we|i want you to|i'd like you to|i need you to|go ahead and|let's|lets|and then|then|and)\b[\s,.!?]*)+/i;
// Its name in front of a command: "Hey Slip, scroll down", also while it is listening anyway. Their own words for it come from the settings.
const NAME = '(?:(?:(?:hey|hay|hi|hello|ok|okay|yo|wake up)[\\s,]+)?slip ?stream|(?:hey|hay|hi|hello|ok|okay|yo)[\\s,]+slip)'; let CALL = new RegExp(`^\\W*${NAME}\\b[\\s,.!?]*`, 'i');
const calls = (own = []) => { CALL = new RegExp(`^\\W*(?:${[NAME, ...own.map((o) => `(?:(?:hey|hi|hello|ok|okay|yo)[\\s,]+)?${o.toLowerCase().replace(/[^a-z]+/g, '[^a-z]+')}`)].join('|')})\\b[\\s,.!?]*`, 'i'); };
// How a command begins.
const VERB = '(?:open|launch|start|close|type|press|hit|click|double click|right click|tap|scroll|go|search|google|look|write|make|play|pause|turn|set|mute|unmute|select|copy|paste|save|undo|redo|minimize|maximize|minimise|maximise|switch|show|find|draw|send|add|create|delete|move|drag|put|tell|say|explain|help|download|book|order|buy|read|check|fill|change|rename|zoom|refresh|reload|new tab|take)';
// Said again while it listens, without a hint to the recogniser, "Hey Slip" is often read as "Hey sleep" or "High slim". Alone, or with a command right behind it, that is the name too ("he slid down the hill" is not).
const LIKE = new RegExp(`^\\W*(?:(?:(?:he|hey|hay|hi|high|hello|ok|okay|yo|wake up)[\\s,]+)?(?:slips?|sleeps?|sip|slit|slick|slim|slid|snip|flip|clip) ?(?:stream|dream)s?|(?:he|hey|hay|hi|high|ok|okay|yo)[\\s,]+(?:slip|sleep|slim|slid|slit|slick|snip))\\b[\\s,.!?]*(?=$|(?:${VERB}|stop|what|where|who|when|why|how|which|can|could|is|are|do|does|please|next|previous|volume|louder|quieter)\\b)`, 'i');
// Nothing but the name.
const bare = (s) => { const c = s.replace(CALL, ''); return (c !== s || LIKE.test(s)) && !/[a-z0-9]/i.test(c === s ? s.replace(LIKE, '') : c); };
const TAIL = /(?:[\s,.!?]*\b(?:please|for me|now|thanks|thank you|real quick|quickly|um+|uh+))+[\s,.!?]*$/i;

const norm = (s) => s.toLowerCase().replace(/[’‘]/g, "'").replace(/(\d)\s*%/g, '$1 percent').replace(/[^a-z0-9'+#.\s-]+/g, ' ').replace(/(^|\s)[.'-]+|[.'-]+(?=\s|$)/g, '$1').replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
const uncall = (s) => { const t = s.trim(); let c = t.replace(CALL, ''); if (c === t) c = t.replace(LIKE, ''); return /[a-z0-9]/i.test(c) ? c : t; };
const strip = (s) => { let t = uncall(s); const a = t.replace(FILL, ''); t = a.trim() ? a : t; const b = t.replace(TAIL, ''); return (b.trim() ? b : t).trim(); };
const tight = (s) => s.replace(/[^a-z0-9]+/g, '');
const kept = (f) => { const m = new Map(); return (s) => { let r = m.get(s); if (r === undefined) { r = f(s); if (m.size > 4000) m.clear(); m.set(s, r); } return r; }; };  // the same names are compared again with every reading
const squash = kept((s) => tight(s).replace(/(.)\1+/g, '$1'));  // the recogniser stutters letters on half-heard words: "cllose", "noteepad"

function dist(a, b, max = 99) {
  if (a === b) return 0; if (Math.abs(a.length - b.length) > max) return max + 1; let p = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const c = [i]; let lo = i; for (let j = 1; j <= b.length; j++) { c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (c[j] < lo) lo = c[j]; } if (lo > max) return max + 1; p = c; } return p[b.length];
}
// 1 = same, 0 = nothing alike. Ignores spaces and doubled letters. With `min`, everything less alike than that counts as 0, which is much quicker.
const sim = (a, b, min = 0) => { const x = squash(a), y = squash(b); if (!x || !y) return 0; if (x === y) return 1; const n = Math.max(x.length, y.length), most = min ? Math.floor((1 - min) * n + 1e-9) : 99, d = dist(x, y, most); return d > most ? 0 : Math.max(0, 1 - d / n); };

const ONES = { __proto__: null, zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, a: 1, once: 1, twice: 2, half: 50, max: 100, maximum: 100, full: 100, minimum: 0 };
const TENS = { __proto__: null, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
function number(s) { if (s == null) return null; const t = norm(String(s)).replace(/ percent$| times$| time$/, ''); if (/^\d+$/.test(t)) return +t; if (t === 'a hundred' || t === 'one hundred' || t === 'hundred') return 100; if (t in ONES) return ONES[t]; if (t in TENS) return TENS[t]; const [x, y] = t.split(' '); if (x in TENS && y in ONES && ONES[y] < 10 && ONES[y] > 0) return TENS[x] + ONES[y]; return null; }

// How a name sounds, roughly: "Varts app" and "WhatsApp" come out the same. For names that the recogniser spells its own way, which depends a lot on the accent.
const phon = kept((s) => s.toLowerCase().replace(/[^a-z]+/g, '').replace(/wh|v/g, 'w').replace(/ph/g, 'f').replace(/[ao]ugh|igh/g, 'a').replace(/ck|q/g, 'k').replace(/tch|ch/g, 'C').replace(/sh/g, 'S').replace(/th/g, 't').replace(/c(?=[eiy])/g, 's').replace(/c/g, 'k').replace(/x/g, 'ks').replace(/z/g, 's').replace(/e(?=s?$)/, '').replace(/[aeiouy]+/g, 'a').replace(/r(?=[^a]|$)/g, '').replace(/(.)\1+/g, '$1'));
const NEAR = { __proto__: null }; for (const [k, c] of Object.entries({ wh: 0.3, wp: 0.5, wb: 0.5, wg: 0.5, wf: 0.4, wm: 0.7, td: 0.3, pb: 0.3, kg: 0.3, sS: 0.4, sC: 0.6, SC: 0.3, CJ: 0.4, jC: 0.3, mn: 0.4, lr: 0.6, fp: 0.6, jg: 0.4 })) { NEAR[k] = c; NEAR[k[1] + k[0]] = c; }
const cost = (c, first) => (c === 'a' ? 0.35 : c === 'h' || (c === 'r' && !first) ? 0.3 : 1);  /* an r is easily lost in the middle, but not at the beginning: "reader's code" is not Discord */
function alike(a, b) {
  const x = phon(a), y = phon(b); if (!x || !y || Math.abs(x.length - y.length) > 3) return 0; let p = [0]; for (let j = 1; j <= y.length; j++) p[j] = p[j - 1] + cost(y[j - 1], j === 1);
  for (let i = 1; i <= x.length; i++) { const c = [p[0] + cost(x[i - 1], i === 1)]; for (let j = 1; j <= y.length; j++) { const u = x[i - 1], v = y[j - 1]; c[j] = Math.min(p[j] + cost(u, i === 1), c[j - 1] + cost(v, j === 1), p[j - 1] + (u === v ? 0 : u === 'a' || v === 'a' ? 1.2 : NEAR[u + v] ?? 1.2)); } p = c; } return Math.max(0, 1 - p[y.length] / Math.max(x.length, y.length));
}

module.exports = { VERB, calls, bare, uncall, norm, strip, tight, squash, dist, sim, number, phon, alike };
