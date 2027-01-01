// Turns a stream of microphone audio into words, on this computer, while the person is still talking.
// It re-reads the current phrase from its start every few dozen milliseconds with a full-context model: that is both faster and more accurate than a
// classic streaming recogniser, which has to wait to hear what comes next.
const RATE = 16000; const { press } = require('./carrier'); const { ON } = require('./wake');

const same = (w) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
class Listener {
  // sherpa: the sherpa-onnx-node module. emit(event) receives {type: ready|speech|partial|pause|final|level}
  constructor(sherpa, dir, emit, opt = {}) {
    const path = require('path'); const f = (n) => path.join(dir, n); this.emit = emit; this.o = { hop: 45, second: 1.2, threads: 2, pauseMs: 110, endMs: 1300, pre: 0.36, maxSec: 14, pad: 0.1, first: 640, again: 240, reach: 2100, gap: 260, busy: 600, least: 4, whole: 8, keep: 0.35, sure: -1.8, sureLong: -1.8, sureOwn: -1, sureOn: -0.4, over: 0.25, lead: 0.3, rest: 0, level: 0.14, lift: 300, ...opt };
    this.rec = new sherpa.OfflineRecognizer({ featConfig: { sampleRate: RATE, featureDim: 80 }, modelConfig: { transducer: { encoder: f('encoder.int8.onnx'), decoder: f('decoder.int8.onnx'), joiner: f('joiner.int8.onnx') }, modelType: 'nemo_transducer', tokens: f('tokens.txt'), numThreads: this.o.threads, provider: 'cpu', debug: 0 }, ...(this.o.beam ? { decodingMethod: 'modified_beam_search', maxActivePaths: this.o.beam } : { decodingMethod: 'greedy_search' }) });
    this.vad = new sherpa.Vad({ sileroVad: { model: f('silero_vad.onnx'), threshold: 0.42, minSpeechDuration: 0.05, minSilenceDuration: 0.09, windowSize: 512, maxSpeechDuration: 60 }, sampleRate: RATE, numThreads: 1, provider: 'cpu', debug: 0 }, 70);
    this.buf = new Float32Array(RATE * 32); this.n = 0; this.base = 0; this.total = 0; this.ring = new Float32Array(Math.round(RATE * this.o.pre)); this.rn = 0; this.win = new Float32Array(512); this.wn = 0;
    this.carrier = press(); this.skip = 0; this.on = false; this.lastLoud = 0; this.lastDecN = 0; this.lastVoice = 0; this.paused = false; this.text = ''; this.words = []; this.seq = 0; this.decMs = 40; this.pace = 25; /* milliseconds that one second of sound takes to be read */ this.lvl = 0; this.lvlT = 0; this.peak = 0; this.utt = 0; this.cuts = 0; this.noise = 0.003;
    this.decodeRaw(new Float32Array(RATE)); this.decodeRaw(new Float32Array(RATE)); this.decMs = 40; this.pace = 25;  // the first runs are slow: get them out of the way
  }
  decodeRaw(x) { const t = performance.now(), st = this.stream(x); this.rec.decode(st); return this.result(st, performance.now() - t, x.length); }
  async decode(x, hot) { const t = performance.now(), st = this.stream(x, hot); await this.rec.decodeAsync(st); return this.result(st, performance.now() - t, x.length); }
  stream(x, hot = this.hot) { const st = hot && this.o.beam ? this.rec.createStream(hot) : this.rec.createStream(); st.acceptWaveform({ samples: x, sampleRate: RATE }); return st; }
  result(st, ms, n = 0) {
    const r = this.rec.getResult(st); this.decMs = this.decMs * 0.7 + ms * 0.3; if (n >= RATE) { const p = ms / (n / RATE); this.pace = this.pace * 0.8 + p * 0.2; }
    const words = []; const tk = r.tokens || [], ts = r.timestamps || []; for (let i = 0; i < tk.length; i++) { const s = tk[i]; if (/^[\s▁]/.test(s) || !words.length) words.push({ w: s.replace(/^[\s▁]+/, ''), t: ts[i] || 0, e: ts[i] || 0 }); else { words[words.length - 1].w += s; words[words.length - 1].e = ts[i] || 0; } } return { text: (r.text || '').trim(), words, ms, raw: r };
  }
  feed(chunk) {  // Float32Array, 16 kHz mono
    let sum = 0, pk = 0; for (let i = 0; i < chunk.length; i++) { const a = Math.abs(chunk[i]); sum += a * a; if (a > pk) pk = a; } const rms = Math.sqrt(sum / chunk.length); this.lvl = Math.max(rms, this.lvl * 0.8); const start = this.total; this.total += chunk.length;
    if (!this.on) this.noise = this.noise * 0.98 + Math.min(rms, 0.02) * 0.02; if (this.on) { this.peak = Math.max(this.peak * 0.999, rms); if (rms > Math.max(this.noise * 2.5, this.peak * 0.09)) this.lastLoud = this.total; }
    if (this.on) { if (this.n + chunk.length <= this.buf.length) { this.buf.set(chunk, this.n); this.n += chunk.length; } } else { const R = this.ring, L = chunk.length; if (L >= R.length) { R.set(chunk.subarray(L - R.length)); this.rn = R.length; } else { R.copyWithin(0, L); R.set(chunk, R.length - L); this.rn = Math.min(R.length, this.rn + L); } }
    for (let i = 0; i < chunk.length;) { const k = Math.min(512 - this.wn, chunk.length - i); this.win.set(chunk.subarray(i, i + k), this.wn); this.wn += k; i += k; if (this.wn === 512) { this.vad.acceptWaveform(this.win); this.wn = 0; while (!this.vad.isEmpty()) this.vad.pop(); this.voice(this.vad.isDetected()); } }
    if (this.total - this.lvlT > RATE / (this.names ? 1 : 30)) { this.lvlT = this.total; this.emit({ type: 'level', v: this.lvl, at: this.total / RATE }); } void start;
  }
  voice(yes) {
    if (yes) { this.lastVoice = this.total; if (!this.on) { this.on = true; this.utt++; this.long = false; this.over = null; this.skip = Math.max(0, this.rn - Math.round(RATE * 0.2)); this.buf.set(this.ring.subarray(this.ring.length - this.rn), 0); this.n = this.rn; this.base = this.total - this.n; this.lastDecN = this.n - (RATE * 0.12 | 0); this.text = ''; this.words = []; this.paused = false; this.peak = 0; this.lastLoud = this.total; this.deaf = false; if (!this.names) this.emit({ type: 'speech', on: true, utt: this.utt, at: this.total / RATE }); } else if (this.paused) { this.paused = false; } }
  }
  quietMs() { return (this.total - this.lastLoud) / RATE * 1000; }
  silentMs() { return (this.total - this.lastVoice) / RATE * 1000; }
  // Call after feeding everything that has arrived, and wait for it before calling anything else. Reads the phrase again when there is enough new sound.
  async tick() {
    if (!this.on) return false; if (this.names) return this.watch(); const silent = this.silentMs(), fresh = (this.n - this.lastDecN) / RATE * 1000, hop = Math.max(this.o.hop, this.decMs * 1.15); let did = false;
    if (fresh >= hop && silent < this.o.pauseMs + 200) { await this.read(); did = true; } if (did && this.behind) { this.commit(); return true; }
    if (!this.paused && silent >= this.o.pauseMs) { if (!did && fresh > 25) { await this.read(); did = true; if (this.behind) { this.commit(); return true; } } this.paused = true; this.emit({ type: 'pause', utt: this.utt, cut: this.cuts, text: this.text, words: this.words, seq: this.seq }); }
    if (silent >= 100 && this.total - (this.quietT || 0) > RATE * 0.03) { this.quietT = this.total; this.emit({ type: 'quiet', silent, quiet: this.quietMs() }); if (!this.on) return true; }
    if (silent >= this.o.endMs) { this.finish(); return true; }
    if (silent < this.o.pauseMs && this.n > RATE * this.most()) this.commit(); return did;
  }
  // How long a phrase may get, in seconds, before its first part is settled. A slow computer would need longer and longer to read a long one, and the words would come later and later. A command is only understood as a whole, so that gets more time than a text they dictate.
  most() { return Math.max(this.long ? this.o.least : this.o.whole, Math.min(this.o.maxSec, this.o.busy / this.pace)); }
  // Every phrase is read at the same loudness, so that a quiet microphone, or somebody who sits far away, is understood as well as anybody else. Its level is what one moment (20 ms) in ten is louder than; quiet ones are raised to what the recogniser likes best.
  raise(x, n) { const l = []; for (let i = 0; i + 320 <= n; i += 320) { let e = 0; for (let j = i; j < i + 320; j++) e += x[j] * x[j]; l.push(e); } if (!l.length) return 1; l.sort((a, b) => a - b); const now = Math.sqrt(l[Math.floor(l.length * 0.9)] / 320), g = Math.min(this.o.lift, this.o.level / Math.max(now, 1e-6)); if (g <= 1) return 1; for (let i = 0; i < n; i++) x[i] *= g; return g; }
  // A very short phrase is read twice at the same time: as it is, and with the carrier word in front.
  async read() {
    /* more has come in than it can read at once: only the first part is read and then settled, and the rest is next. Otherwise every reading takes longer than the one before, and it never catches up */ const n = Math.min(this.n, Math.round((this.most() + 0.5) * RATE)), behind = this.behind = n < this.n;
    const pad = Math.round(this.o.pad * RATE), x = new Float32Array(n + pad); x.set(this.buf.subarray(0, n)); const g = this.raise(x, n); this.lastDecN = n; const slow = this.decMs > 70, twice = !this.over && this.n - this.skip < RATE * this.o.second && this.words.length <= 1 && (!slow || !this.words.length || this.quietMs() >= 40);  /* on a slow PC the second reading waits until the word seems to be over */
    const [r, two] = await Promise.all([this.decode(x), twice ? this.second(g) : null]), alt = r.words.length <= 1 ? two : null; this.words = this.rest(r.words.map((w) => ({ w: w.w, t: w.t + this.base / RATE, e: w.e + this.base / RATE }))); this.text = this.over ? this.words.map((w) => w.w).join(' ') : r.text; this.seq++;
    this.emit({ type: 'partial', utt: this.utt, cut: this.cuts, seq: this.seq, text: this.text, words: this.words, alt, quiet: behind ? 0 : Math.round(this.quietMs()), silent: behind ? 0 : Math.round(this.silentMs()), ms: Math.round(r.ms), at: (behind ? this.base + n : this.total) / RATE });
  }
  // A second opinion on a very short phrase: the same sound with the carrier word in front of it. Only what comes after the carrier counts.
  async second(g = 1) {
    const c = this.carrier, from = this.skip, pre = 1600 + c.length + 960, x = new Float32Array(pre + this.n - from + Math.round(this.o.pad * RATE)); for (let i = 0; i < pre; i++) x[i] = ((i * 7919) % 1000 / 1000 - 0.5) * 0.0006; for (let i = 0; i < c.length; i++) x[1600 + i] += c[i]; x.set(this.buf.subarray(from, this.n), pre); if (g > 1) for (let i = pre; i < pre + this.n - from; i++) x[i] *= g;
    const r = await this.decode(x), after = (1600 + c.length + 200) / RATE; return r.words.filter((w) => w.t > after).map((w) => w.w).join(' ');
  }
  finish() { const e = { type: 'final', utt: this.utt, cut: this.cuts, text: this.text, words: this.words }; this.on = false; this.n = 0; this.rn = 0; this.paused = false; this.emit(e); }
  // Everything before `t` (seconds) has been dealt with: forget it, so that the next words are read on their own. With `to`: somewhere between the two a word ends and the next one begins. `long`: from here on they dictate.
  consume(t, to = 0, long = false) { this.cuts++; if (long) this.long = true; if (this.over && t >= this.over.t) this.over = null; this.forget(to > t ? this.gap(t, to) : t, this.o.rest); }
  mean() { let s = 0; for (let i = 0; i < this.n; i++) s += Math.abs(this.buf[i]); return Math.max(1e-7, s / Math.max(1, this.n)); }
  // The quietest moment between two points in time: that is where one word ends, or where the lips close in it ("ty-pe").
  gap(a, b, w = 320) { const from = Math.max(0, Math.round(a * RATE) - this.base), to = Math.max(from, Math.min(this.n, Math.round(b * RATE) - this.base)); let at = to, low = Infinity; for (let i = from; i + w <= to; i += 80) { let e = 0; for (let j = 0; j < w; j++) e += Math.abs(this.buf[i + j]); if (e < low) { low = e; at = i + (w >> 1); } } this.low = low / w; return (this.base + at) / RATE; }
  // lead: seconds of quiet that are put in front of what is left. A phrase that begins in the middle of a sound is read badly; with a little quiet before it, as at the beginning of any other phrase, it is read well.
  forget(t, lead = 0) {
    this.behind = false; if (!this.on) return; const s = Math.max(this.base + this.skip, Math.min(this.total, Math.round(t * RATE))), k = s - this.base, l = Math.round(lead * RATE); if (k <= 0) return; this.buf.copyWithin(l, k, this.n); for (let i = 0; i < l; i++) this.buf[i] = ((i * 7919) % 1000 / 1000 - 0.5) * 0.0006; this.n += l - k; this.base = s - l; this.skip = l; this.lastDecN = Math.max(0, this.lastDecN + l - k); this.text = ''; this.words = []; this.seq++; if (this.silentMs() > 60 && this.lastVoice < s + RATE * 0.1 || this.n - l < RATE * 0.06) { this.on = false; this.n = 0; this.rn = 0; this.paused = false; this.emit({ type: 'speech', on: false, utt: this.utt }); }
  }
  // A very long phrase: its first part is settled, so that reading stays quick. It is divided between two words, where a sentence ends or where it is quietest, and keeps the words as they were just read, with everything around them.
  // The last of the settled words stay in the sound: a word that is cut off at its beginning is read badly ("everything | thing from"). They are left out of what is read next (rest()).
  commit() {
    const W = this.words, all = (this.lastDecN || this.n) / RATE, t0 = this.base / RATE, loud = this.mean(), from = (i) => Math.max(i ? W[i - 1].e + 0.1 : 0, W[i].t - 0.12), quiet = (i) => { this.gap(from(i), W[i].t + 0.04); return Math.min(2, this.low / loud); };
    let k = 0, best = -1e9; for (let i = 1; i < W.length; i++) { const at = (W[i].t - t0) / all; if (at < 0.4 || at > 0.9) continue; const v = (/[.?!]$/.test(W[i - 1].w) ? 0.5 : /,$/.test(W[i - 1].w) ? 0.25 : 0) - quiet(i); if (v > best) { best = v; k = i; } }
    let m = k; while (m > 0 && W[k].t - W[m].t < this.o.keep) m--; const cut = k ? this.gap(from(m), W[m].t + 0.04) : this.gap(t0 + all * 0.45, t0 + all * 0.85);
    const text = (l) => l.map((q) => q.w).join(' '); this.emit({ type: 'commit', utt: this.utt, cut: this.cuts, text: text(W.slice(0, k)), words: W.slice(0, k), rest: text(W.slice(k)) }); this.forget(cut, this.o.lead); this.over = m < k ? { last: same(W[k - 1].w), next: same(W[k].w), t: (W[k - 1].t + W[k].t) / 2 } : null; this.lastDecN = 0; this.paused = false; this.long = true; /* what is left is read once more in any case */
  }
  // Without the words that are settled already. The same word can be read a moment earlier or later than before, so the two words at the border are compared as well.
  rest(w) { const o = this.over; if (!o) return w; let j = 0; while (j < w.length && w[j].t < o.t) j++; if (o.last !== o.next) { if (w[j] && same(w[j].w) === o.last && w[j].t < o.t + 0.25 && !(j && same(w[j - 1].w) === o.last)) j++; else if (j && same(w[j - 1].w) === o.next && w[j - 1].t > o.t - 0.25) j--; } return w.slice(j); }

  // --- waiting for a name (wake.js). Until it is heard nobody is told anything: what is said meanwhile is read here, at the beginning of each phrase only, and forgotten.
  wait(names) { this.reset(); this.names = names; }
  async watch() {
    const o = this.o, silent = this.silentMs(), len = (this.n - this.skip) / RATE * 1000, fresh = (this.n - this.lastDecN) / RATE * 1000; let did = false;
    if (!this.deaf && (len >= o.first && fresh >= Math.max(o.again, len * 0.26) || silent >= o.pauseMs && fresh > 60 && len >= 350)) { did = true; if (await this.named(silent)) return true; if (len >= o.reach) this.deaf = true; }
    if (silent >= o.gap) { this.on = false; this.n = 0; this.rn = 0; } else if (this.deaf) this.n = Math.min(this.n, RATE); return did;
  }
  // Is the name at the beginning? It counts when it is over: something else follows, or a moment without a voice. Otherwise it is read once more, a little later.
  async named(silent) {
    const x = new Float32Array(this.n + Math.round(this.o.pad * RATE)); x.set(this.buf.subarray(0, this.n)); this.raise(x, this.n); this.lastDecN = this.n; const end = this.n / RATE, r = await this.decode(x, this.names.hot), hit = this.names.find(r.raw); if (this.o.seen) this.o.seen(r.text, hit, { end, silent });
    if (!hit || hit.sure < (hit.long ? this.o.sureLong : hit.own ? this.o.sureOwn : ON.has(hit.word) ? this.o.sureOn : this.o.sure) || /^st/.test(hit.word) && !hit.long || hit.next === null && silent < this.o.pauseMs && end - hit.to < this.o.over) return false;
    // What follows in the same breath is the first command. The cut goes to the quietest moment between the two.
    const t0 = this.base / RATE; let at = this.gap(t0 + hit.to + 0.1, t0 + (hit.next === null ? end : hit.next + 0.02));
    this.names = null; this.emit({ type: 'wake', name: hit.name, sure: hit.sure, at: this.total / RATE }); const more = hit.next !== null; if (!more && silent >= this.o.pauseMs) at = t0 + end; const utt = ++this.utt; this.text = ''; this.words = []; this.paused = false; this.emit({ type: 'speech', on: true, utt, named: true, at: this.total / RATE }); this.forget(at - (more ? 0.04 : 0), this.o.lead); if (more) this.lastDecN = 0;  /* it is read at once: nothing more may come */ return true;
  }
  reset() { this.on = false; this.deaf = false; this.n = 0; this.rn = 0; this.paused = false; this.text = ''; this.words = []; this.vad.reset(); this.wn = 0; }
}
module.exports = { Listener, RATE };
