// Turns a stream of microphone audio into words, on this computer, while the person is still talking.
// It re-reads the current phrase from its start every few dozen milliseconds with a full-context model: that is both faster and more accurate than a
// classic streaming recogniser, which has to wait to hear what comes next.
const RATE = 16000; const { press } = require('./carrier');

class Listener {
  // sherpa: the sherpa-onnx-node module. emit(event) receives {type: ready|speech|partial|pause|final|level}
  constructor(sherpa, dir, emit, opt = {}) {
    const path = require('path'); const f = (n) => path.join(dir, n); this.emit = emit; this.o = { hop: 45, second: 1.2, threads: 2, pauseMs: 110, endMs: 1300, pre: 0.36, maxSec: 14, pad: 0.1, ...opt };
    this.rec = new sherpa.OfflineRecognizer({ featConfig: { sampleRate: RATE, featureDim: 80 }, modelConfig: { transducer: { encoder: f('encoder.int8.onnx'), decoder: f('decoder.int8.onnx'), joiner: f('joiner.int8.onnx') }, modelType: 'nemo_transducer', tokens: f('tokens.txt'), numThreads: this.o.threads, provider: 'cpu', debug: 0 }, decodingMethod: 'greedy_search' });
    this.vad = new sherpa.Vad({ sileroVad: { model: f('silero_vad.onnx'), threshold: 0.42, minSpeechDuration: 0.05, minSilenceDuration: 0.09, windowSize: 512, maxSpeechDuration: 60 }, sampleRate: RATE, numThreads: 1, provider: 'cpu', debug: 0 }, 70);
    this.buf = new Float32Array(RATE * 32); this.n = 0; this.base = 0; this.total = 0; this.ring = new Float32Array(Math.round(RATE * this.o.pre)); this.rn = 0; this.win = new Float32Array(512); this.wn = 0;
    this.carrier = press(); this.skip = 0; this.on = false; this.lastLoud = 0; this.lastDecN = 0; this.lastVoice = 0; this.paused = false; this.text = ''; this.words = []; this.seq = 0; this.decMs = 40; this.lvl = 0; this.lvlT = 0; this.peak = 0; this.utt = 0; this.cuts = 0; this.noise = 0.003;
    this.decodeRaw(new Float32Array(RATE)); this.decodeRaw(new Float32Array(RATE)); this.decMs = 40;  // the first runs are slow: get them out of the way
  }
  decodeRaw(x) { const t = performance.now(), st = this.stream(x); this.rec.decode(st); return this.result(st, performance.now() - t); }
  async decode(x) { const t = performance.now(), st = this.stream(x); await this.rec.decodeAsync(st); return this.result(st, performance.now() - t); }
  stream(x) { const st = this.rec.createStream(); st.acceptWaveform({ samples: x, sampleRate: RATE }); return st; }
  result(st, ms) {
    const r = this.rec.getResult(st); this.decMs = this.decMs * 0.7 + ms * 0.3;
    const words = []; const tk = r.tokens || [], ts = r.timestamps || []; for (let i = 0; i < tk.length; i++) { const s = tk[i]; if (/^[\s▁]/.test(s) || !words.length) words.push({ w: s.replace(/^[\s▁]+/, ''), t: ts[i] || 0, e: ts[i] || 0 }); else { words[words.length - 1].w += s; words[words.length - 1].e = ts[i] || 0; } } return { text: (r.text || '').trim(), words, ms };
  }
  feed(chunk) {  // Float32Array, 16 kHz mono
    let sum = 0, pk = 0; for (let i = 0; i < chunk.length; i++) { const a = Math.abs(chunk[i]); sum += a * a; if (a > pk) pk = a; } const rms = Math.sqrt(sum / chunk.length); this.lvl = Math.max(rms, this.lvl * 0.8); const start = this.total; this.total += chunk.length;
    if (!this.on) this.noise = this.noise * 0.98 + Math.min(rms, 0.02) * 0.02; if (this.on) { this.peak = Math.max(this.peak * 0.999, rms); if (rms > Math.max(this.noise * 2.5, this.peak * 0.09)) this.lastLoud = this.total; }
    if (this.on) { if (this.n + chunk.length <= this.buf.length) { this.buf.set(chunk, this.n); this.n += chunk.length; } } else { const R = this.ring, L = chunk.length; if (L >= R.length) { R.set(chunk.subarray(L - R.length)); this.rn = R.length; } else { R.copyWithin(0, L); R.set(chunk, R.length - L); this.rn = Math.min(R.length, this.rn + L); } }
    for (let i = 0; i < chunk.length;) { const k = Math.min(512 - this.wn, chunk.length - i); this.win.set(chunk.subarray(i, i + k), this.wn); this.wn += k; i += k; if (this.wn === 512) { this.vad.acceptWaveform(this.win); this.wn = 0; while (!this.vad.isEmpty()) this.vad.pop(); this.voice(this.vad.isDetected()); } }
    if (this.total - this.lvlT > RATE / 30) { this.lvlT = this.total; this.emit({ type: 'level', v: this.lvl, at: this.total / RATE }); } void start;
  }
  voice(yes) {
    if (yes) { this.lastVoice = this.total; if (!this.on) { this.on = true; this.utt++; this.skip = Math.max(0, this.rn - Math.round(RATE * 0.2)); this.buf.set(this.ring.subarray(this.ring.length - this.rn), 0); this.n = this.rn; this.base = this.total - this.n; this.lastDecN = this.n - (RATE * 0.12 | 0); this.text = ''; this.words = []; this.paused = false; this.peak = 0; this.lastLoud = this.total; this.emit({ type: 'speech', on: true, utt: this.utt, at: this.total / RATE }); } else if (this.paused) { this.paused = false; } }
  }
  quietMs() { return (this.total - this.lastLoud) / RATE * 1000; }
  silentMs() { return (this.total - this.lastVoice) / RATE * 1000; }
  // Call after feeding everything that has arrived, and wait for it before calling anything else. Reads the phrase again when there is enough new sound.
  async tick() {
    if (!this.on) return false; const silent = this.silentMs(), fresh = (this.n - this.lastDecN) / RATE * 1000, hop = Math.max(this.o.hop, this.decMs * 1.15); let did = false;
    if (fresh >= hop && silent < this.o.pauseMs + 200) { await this.read(); did = true; }
    if (!this.paused && silent >= this.o.pauseMs) { if (!did && fresh > 25) { await this.read(); did = true; } this.paused = true; this.emit({ type: 'pause', utt: this.utt, cut: this.cuts, text: this.text, words: this.words, seq: this.seq }); }
    if (silent >= 100 && this.total - (this.quietT || 0) > RATE * 0.03) { this.quietT = this.total; this.emit({ type: 'quiet', silent, quiet: this.quietMs() }); if (!this.on) return true; }
    if (silent >= this.o.endMs) { this.finish(); return true; }
    if (this.n > RATE * this.o.maxSec) this.commit(); return did;
  }
  // A very short phrase is read twice at the same time: as it is, and with the carrier word in front.
  async read() {
    const pad = Math.round(this.o.pad * RATE), x = new Float32Array(this.n + pad); x.set(this.buf.subarray(0, this.n)); this.lastDecN = this.n; const slow = this.decMs > 70, twice = this.n - this.skip < RATE * this.o.second && this.words.length <= 1 && (!slow || !this.words.length || this.quietMs() >= 40);  /* on a slow PC the second reading waits until the word seems to be over */
    const [r, two] = await Promise.all([this.decode(x), twice ? this.second() : null]), alt = r.words.length <= 1 ? two : null; this.text = r.text; this.words = r.words.map((w) => ({ w: w.w, t: w.t + this.base / RATE, e: w.e + this.base / RATE })); this.seq++;
    this.emit({ type: 'partial', utt: this.utt, cut: this.cuts, seq: this.seq, text: r.text, words: this.words, alt, quiet: Math.round(this.quietMs()), silent: Math.round(this.silentMs()), ms: Math.round(r.ms), at: this.total / RATE });
  }
  // A second opinion on a very short phrase: the same sound with the carrier word in front of it. Only what comes after the carrier counts.
  async second() {
    const c = this.carrier, from = this.skip, pre = 1600 + c.length + 960, x = new Float32Array(pre + this.n - from + Math.round(this.o.pad * RATE)); for (let i = 0; i < pre; i++) x[i] = ((i * 7919) % 1000 / 1000 - 0.5) * 0.0006; for (let i = 0; i < c.length; i++) x[1600 + i] += c[i]; x.set(this.buf.subarray(from, this.n), pre);
    const r = await this.decode(x), after = (1600 + c.length + 200) / RATE; return r.words.filter((w) => w.t > after).map((w) => w.w).join(' ');
  }
  finish() { const e = { type: 'final', utt: this.utt, cut: this.cuts, text: this.text, words: this.words }; this.on = false; this.n = 0; this.rn = 0; this.paused = false; this.emit(e); }
  // Everything before `t` (seconds) has been dealt with: forget it, so that the next words are read on their own.
  consume(t) {
    this.cuts++; if (!this.on) return; const s = Math.max(this.base, Math.min(this.total, Math.round(t * RATE))), k = s - this.base; if (k <= 0) return; this.buf.copyWithin(0, k, this.n); this.n -= k; this.base = s; this.skip = 0; this.lastDecN = Math.max(0, this.lastDecN - k); this.text = ''; this.words = []; this.seq++; if (this.silentMs() > 60 || this.n < RATE * 0.06) { this.on = false; this.n = 0; this.rn = 0; this.paused = false; this.emit({ type: 'speech', on: false, utt: this.utt }); }
  }
  // A very long phrase: settle the first part at its quietest point so that reading stays quick.
  commit() {
    const from = Math.floor(this.n * 0.45), to = Math.floor(this.n * 0.85), w = 800; let best = from, lo = Infinity; for (let i = from; i < to; i += 400) { let e = 0; for (let j = 0; j < w; j++) e += Math.abs(this.buf[i + j]); if (e < lo) { lo = e; best = i + (w >> 1); } }
    const r = this.decodeRaw(this.buf.slice(0, best)); this.emit({ type: 'commit', utt: this.utt, cut: this.cuts, text: r.text, words: r.words.map((q) => ({ w: q.w, t: q.t + this.base / RATE, e: q.e + this.base / RATE })) }); this.buf.copyWithin(0, best, this.n); this.n -= best; this.base += best; this.lastDecN = 0;
  }
  reset() { this.on = false; this.n = 0; this.rn = 0; this.paused = false; this.text = ''; this.words = []; this.vad.reset(); this.wn = 0; }
}
module.exports = { Listener, RATE };
