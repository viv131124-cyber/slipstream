// The listener with a stand-in for the recogniser: one word for every half second of sound, and as much time for a second of sound as the test says.
const test = require('node:test'), assert = require('node:assert/strict'); const { Listener, RATE } = require('../../app/ear/listener');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// `pace`: milliseconds for a second of sound. Every half second of the sound carries its number in its level, so that the stand-in can tell which words it hears.
function fake(pace) {
  class Rec { createStream() { return { acceptWaveform(o) { this.x = o.samples; } }; } decode() {} async decodeAsync(s) { await wait(pace * s.x.length / RATE); } getResult(s) { const tokens = [], timestamps = []; let last = 0; for (let i = 160; i < s.x.length; i += 800) { const v = Math.round(s.x[i] * 1000) - 200; if (v > 0 && v !== last) { last = v; tokens.push(' w' + v); timestamps.push(i / RATE); } } return { text: tokens.join('').trim(), tokens, timestamps }; } }
  class Vad { acceptWaveform(w) { this.on = Math.abs(w[0]) > 0.1; } isEmpty() { return true; } isDetected() { return this.on; } reset() { this.on = false; } }
  return { OfflineRecognizer: Rec, Vad };
}
const talk = (secs) => { const x = new Float32Array(RATE * secs); for (let i = 0; i < x.length; i++) x[i] = (200 + 1 + Math.floor(i / (RATE / 2))) / 1000; return x; };

// What was said, as the other side gets it: the parts that are settled, then the end.
const told = (ev) => ev.filter((e) => e.type === 'commit' || e.type === 'final').map((e) => e.text).join(' ').split(' ').filter(Boolean);
const check = (ev, n, note) => { const said = told(ev), twice = said.filter((w, i) => said.indexOf(w) !== i), missing = Array.from({ length: n }, (_, i) => 'w' + (i + 1)).filter((w) => !said.includes(w)); assert.deepEqual([twice, missing], [[], []], `${note}: ${said.join(' ')}`); };
// A fixed speed, whatever this machine needs for the stand-in.
const slow = (L, ms) => { Object.defineProperty(L, 'pace', { get: () => ms, set() {} }); return L; };

test('a slow computer settles what is dictated earlier, and no word is lost or said twice', async () => {
  for (const [pace, long, from, to] of [[25, true, 13.9, 14.2], [100, true, 5.9, 6.2], [170, true, 3.9, 4.2], [170, false, 7.9, 8.2], [25, false, 13.9, 14.2]]) {
    const ev = [], L = slow(new Listener(fake(0), '', (e) => ev.push(e), { busy: 600, level: 0 }), pace); const x = talk(30); let most = 0;
    for (let i = 0; i < x.length; i += 1600) { L.feed(x.slice(i, i + 1600)); if (i === 1600 && long) L.consume(0.05, 0, true); if (!L.parts) most = Math.max(most, L.n / RATE); await L.tick(); if (ev.some((e) => e.type === 'commit')) L.parts = true; } for (let i = 0; i < 20; i++) { L.feed(new Float32Array(1600)); await L.tick(); }
    assert.ok(most >= from && most <= to, `${pace} ms, ${long ? 'dictated' : 'not known yet'}: the first part had ${most.toFixed(1)} s`); check(ev, 60, `${pace} ms`);
  }
});
test('what came in during a long reading is caught up on, piece by piece', async () => {
  for (const burst of [1, 3, 6, 12]) { const ev = [], L = slow(new Listener(fake(0), '', (e) => ev.push(e), { busy: 600, level: 0 }), 170), x = talk(30), lens = []; L.consume(0, 0, true); const raw = L.decode.bind(L); L.decode = (q, h) => { lens.push(q.length / RATE); return raw(q, h); };
    for (let i = 0; i < x.length; i += RATE * burst) { for (let k = i; k < Math.min(x.length, i + RATE * burst); k += 1600) L.feed(x.slice(k, k + 1600)); for (let k = 0; k < burst; k++) await L.tick(); } for (let i = 0; i < 30; i++) { L.feed(new Float32Array(1600)); await L.tick(); }
    check(ev, 60, `${burst} s at once`); assert.ok(Math.max(...lens) < 8.8, `${burst} s at once: it read ${Math.max(...lens).toFixed(1)} s in one piece`); assert.equal(ev.filter((e) => e.type === 'final').length, 1); }
});
test('the end is not lost when a part is settled right after the last word', async () => {
  for (let extra = 0; extra < 16; extra++) { const ev = [], L = slow(new Listener(fake(0), '', (e) => ev.push(e), { busy: 600, level: 0 }), 25), secs = 13 + extra / 10, x = talk(secs), n = Math.floor((secs - 0.06) / 0.5) + 1; for (let i = 0; i < x.length; i += 1600) { L.feed(x.slice(i, i + 1600)); await L.tick(); } for (let i = 0; i < 20; i++) { L.feed(new Float32Array(1600)); await L.tick(); } check(ev, n, `${secs} s`); assert.ok(ev[ev.length - 1].type === 'final' || ev.some((e) => e.type === 'final' && e.text), 'an empty end'); }
});
test('it learns how fast this computer is', async () => { const L = new Listener(fake(20), '', () => {}, {}); assert.equal(Math.round(L.most()), 14); for (let i = 0; i < 25; i++) await L.decode(new Float32Array(RATE * 2)); assert.ok(L.pace >= 19 && L.pace < 32, 'pace ' + L.pace); for (let i = 0; i < 3; i++) L.result({ x: new Float32Array(10) }, 2400, RATE * 4); assert.equal(L.most(), 8, 'one slow reading after the other, and it still takes long ones'); L.long = true; assert.equal(L.most(), 4); });
test('quiet sound is raised, loud sound is left alone', () => {
  const L = new Listener(fake(1), '', () => {}, {}), tone = (a) => { const x = new Float32Array(RATE); for (let i = 0; i < x.length; i++) x[i] = a * Math.sin(i / 5); return x; }, top = (x) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  const q = tone(0.002), g = L.raise(q, q.length); assert.ok(g > 90 && g < 105, 'gain ' + g); assert.ok(top(q) > 0.18 && top(q) < 0.21); const l = tone(0.4); assert.equal(L.raise(l, l.length), 1); assert.ok(Math.abs(top(l) - 0.4) < 1e-3); const s = new Float32Array(RATE); assert.ok(L.raise(s, s.length) <= 300 && top(s) === 0);
});
