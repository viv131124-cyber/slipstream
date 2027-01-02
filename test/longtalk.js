// A long dictation without a break: the words, and how many of them did not arrive. Used by the whole-app tests on the practice desktop and on real ones.
const WORDS = 'hello everybody I wanted to tell you about the plan for the weekend because we have been talking about it for such a long time and nobody has written it down so far we are going to meet at the station at nine and take the train to the coast and then we will walk along the beach until we find a good place for lunch and in the afternoon we can rent some bikes or just stay there and read';
const plain = (t) => t.toLowerCase().replace(/\b9(?::00)?\b/g, 'nine').replace(/[^a-z' ]+/g, ' ').split(/\s+/).filter(Boolean);
// The fewest words that would have to be changed, added or taken away.
const miss = (a, b) => { let p = [...Array(b.length + 1).keys()]; a.forEach((w, i) => { const c = [i + 1]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (w === b[j - 1] ? 0 : 1)); p = c; }); return p[b.length]; };
module.exports = { WORDS, LAST: /\bthere and \w+\W*$/i, score: (note) => { const want = plain(WORDS); return { n: want.length, bad: miss(want, plain(note)) }; } };
