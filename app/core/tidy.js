// Makes dictated words read like written ones, on this PC and at once, without any AI: no "um", no word said twice by accident, spoken line breaks and marks, and a
// correction replaces what it corrects ("at six, actually seven" -> "at seven"). Careful on purpose: where it is not clear that something was a slip, it stays.
const W = "[\\w'’]+", NOT = "(?![\\w'’-])", STARTS = "(?<![\\w'’-])";
const FILL = new RegExp(`(,?)(\\s*)${STARTS}(u+h*m+|u+h+|e+r+m*)${NOT}([,.…!?]*)`, 'gi');
// Words nobody means to say twice in a row. "that that", "had had", "is is", "you you", "very very" can all be right, so they are not here.
const TWICE = "the|a|an|i|we|he|she|they|to|of|in|on|at|for|and|but|or|if|as|my|your|our|their|his|with|from|could|would|should|what|how|when|where|i'm|it's|we're|they're|you're|i've|we've|i'll|we'll|let's";
const ONE = new RegExp(`${STARTS}(${TWICE})(?:\\s+\\1)+${NOT}`, 'gi'), COMMA = new RegExp(`${STARTS}(the|a|an|i|my|your|our|their|his|and|but)(?:,\\s*\\1)+${NOT}(?=\\s)`, 'gi');
const PHRASE = new RegExp(`${STARTS}((?:${TWICE}|it|you|this|there|can|will|do|is|was)(?:\\s+${W}){1,2}),?\\s+\\1(?=\\s+[\\w'’])`, 'gi');
const LINE = /([,.!?;:]?)\s*\b(new ?line|new paragraph|next line|next paragraph)\b[,.!?;:]*\s*/gi, MARK = /\s*[,.]?\s*\b(comma|question mark|exclamation (?:mark|point)|full stop)\b[,.!?]*/gi;
// "a new line of phones", "the question mark at the end": these are talked about, not asked for.
const NAMED = /\b(?:a|an|the|this|that|these|those|my|your|our|his|her|its|their|another|each|every|any|no|one|some|of|with|whole|entire|brand|add|remove|insert|put|missing|after|before)$/i, OF = /^(?:of|for|items?|separated|delimited|splice|is|was|in|at the end)\b/i;
const NUM = 'one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety', HALF = "(?:\\s?(?:am|pm|a\\.m\\.|p\\.m\\.|o['’]clock))";
const KINDS = [`(?:\\d{1,4}(?:[:.]\\d\\d)?|(?:${NUM})(?:[ -](?:${NUM}))?)${HALF}?`, 'mondays?|tuesdays?|wednesdays?|thursdays?|fridays?|saturdays?|sundays?|today|tomorrow|tonight', 'january|february|april|june|july|august|september|october|november|december'];
const OOPS = "(?:no|actually|sorry|i mean|i meant|or rather|make (?:that|it)|wait)", FIX = KINDS.map((k) => new RegExp(`${STARTS}(${k})[,….]*\\s+${OOPS}(?:[,\\s]+(?:${OOPS}|let['’]s (?:do|say|make it)|at|on|in))*[,\\s]+(${k})${NOT}(?!\\s+(?:is|was|are|were|has|had|will|would|can|or)\\b)`, 'gi'));
const cap = (s) => s.replace(/^([^\p{L}\d]*)(\p{Ll})/u, (m, a, b) => a + b.toUpperCase()), big = (s) => /^\p{Lu}/u.test(s);

const CLAUSE = /^\s*(?:how|what|when|where|who|why|which|i|i['’]m|you|we|he|she|they|it|let['’]s|can|could|would|please|and|but|so)\b/i;  /* "hello there, um, how are you" keeps one comma, "I was, um, thinking" keeps none */

// Takes back what was said since the last full sentence.
function scratch(t) {
  const re = /\b(?:scratch|strike) that\b(?! (?:itch|surface|card|off))[.,!?]*\s*/i; for (let m, n = 0; n < 20 && (m = re.exec(t)); n++) { let head = t.slice(0, m.index).replace(/[\s,]+$/, ''); const tail = t.slice(m.index + m[0].length), body = head.replace(/[.!?]+$/, ''), k = Math.max(body.lastIndexOf('. '), body.lastIndexOf('! '), body.lastIndexOf('? '), body.lastIndexOf('\n')); head = k < 0 ? '' : head.slice(0, k + 1); t = head + (head && tail && !head.endsWith('\n') ? ' ' : '') + (big(m[0]) || k >= 0 || big(t) ? cap(tail) : tail); } return t;
}
function tidy(raw) {
  let t = raw.replace(/\bHelloWorld\b/g, 'Hello World').replace(/(?<!\b(?:day|night) )\b(to) (day|night|morrow)\b(?! (?:(?:to|and|by) (?:day|night)|trad|trip|dream|drink))/gi, '$1$2'); const cased = big(raw.trim());  /* "How are you to day?" */
  t = t.replace(FILL, (m, c, s, w, p, at) => { if (w.length > 1 && w === w.toUpperCase()) return m; const start = /^$|[.!?\n]\s*$/.test(t.slice(0, at)); if (start) return big(w) ? s + '\u0001' : s; const end = (p.match(/[.!?]/) || [''])[0]; return end || (c && (!p || CLAUSE.test(t.slice(at + m.length))) ? c : ''); });
  t = t.replace(/\u0001[\s,]*(\S?)/g, (m, x) => ' ' + x.toUpperCase()).replace(/ {2,}/g, ' ').replace(/^ /, '');
  t = t.replace(PHRASE, '$1').replace(ONE, '$1').replace(COMMA, '$1'); for (const f of FIX) t = t.replace(f, (m, a, b) => { if (a.toLowerCase() === b.toLowerCase()) return m; const h = a.match(new RegExp(HALF + '$', 'i')), r = h && !new RegExp(HALF + '$', 'i').test(b) ? b + h[0] : b; return big(a) ? cap(r) : r; });
  t = scratch(t); const talked = (at, end) => NAMED.test(t.slice(0, at).trimEnd()) || OF.test(t.slice(end).trimStart());
  t = t.replace(MARK, (m, w, at) => (talked(at, at + m.length) ? m : { c: ',', q: '?', e: '!', f: '.' }[w[0].toLowerCase()] + '\u0002')).replace(/([.?!])\u0002(\s*)(\S?)/g, (m, p, s, x) => p + s + (cased ? x.toUpperCase() : x)).replace(/\u0002/g, '');
  t = t.replace(LINE, (m, p, w, at) => (talked(at + (p ? 1 : 0), at + m.length) ? m : p + (/para/i.test(w) ? '\n\n' : '\n'))); if (cased) t = t.replace(/\n(\p{Ll})/gu, (m, x) => '\n' + x.toUpperCase());
  t = t.replace(/ {2,}/g, ' ').replace(/ +([,.!?;:](?!\d))/g, '$1').replace(/,(?=[,.!?])/g, '').replace(/ *\n/g, '\n').replace(/^[ ,]+/, ''); return cased ? cap(t) : t;
}
// The end of what is being said may be the beginning of one of these: worth waiting for the next word before writing it down.
const OPEN = /\s*\b(?:new|next|question|exclamation|full|scratch|strike)\s*$/i;
module.exports = { tidy, OPEN };
