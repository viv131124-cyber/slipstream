// Takes the sound from the microphone as it comes, brings it to 16,000 values a second and hands it to the listener process.
// It waits in a queue until it is read, so nothing is lost while the computer is busy. (An AudioContext runs by a clock of its own: when that is late, it leaves out what it should have played, and the words come out in pieces.)
const RATE = 16000, SIZE = 256; let line = null, early = [], go = 0;
const out = (b) => { if (line) line.postMessage(b); else { early.push(b); if (early.length > 120) early.shift(); } };
// From the rate of the microphone to ours: a short window of the sound is weighed for each new value, so that high tones do not turn into false low ones.
class Down {
  constructor(from) { this.k = from / RATE; this.half = Math.max(16, Math.ceil(16 * Math.max(1, this.k))); this.x = new Float32Array(0); this.at = this.half; this.cut = Math.min(1, 1 / this.k) * 0.95; this.w = []; const P = this.steps = Number.isInteger(this.k) ? 1 : 160; for (let p = 0; p < P; p++) { const w = new Float32Array(2 * this.half); let s = 0; for (let i = 0; i < w.length; i++) { const d = i - this.half + 1 - p / P, a = Math.PI * d * this.cut, win = 0.5 + 0.5 * Math.cos(Math.PI * d / this.half); w[i] = Math.abs(d) >= this.half ? 0 : (d === 0 ? 1 : Math.sin(a) / a) * win; s += w[i]; } for (let i = 0; i < w.length; i++) w[i] /= s; this.w.push(w); } }
  run(b, put) { if (this.k === 1) { for (let i = 0; i < b.length; i++) put(b[i]); return; } const x = new Float32Array(this.x.length + b.length); x.set(this.x); x.set(b, this.x.length); const h = this.half; let at = this.at; for (; Math.floor(at) + h < x.length; at += this.k) { let i = Math.floor(at), p = Math.round((at - i) * this.steps); if (p === this.steps) { p = 0; i++; if (i + h >= x.length) break; } const w = this.w[p]; let s = 0; for (let j = 0, q = i - h + 1; j < w.length; j++, q++) s += w[j] * x[q]; put(s); } const keep = Math.max(0, Math.floor(at) - h); this.x = x.slice(keep); this.at = at - keep; }
}
async function read(stream, g) {
  const r = stream.getReader(); let down = null, from = 0, one = new Float32Array(0), b = new Float32Array(SIZE), n = 0; const put = (v) => { b[n++] = v; if (n === SIZE) { out(b); b = new Float32Array(SIZE); n = 0; } };
  for (;;) { const { done, value: a } = await r.read(); if (done) break; if (g !== go) { a.close(); r.cancel(); break; } if (a.sampleRate !== from) { from = a.sampleRate; down = new Down(from); } if (one.length !== a.numberOfFrames) one = new Float32Array(a.numberOfFrames); a.copyTo(one, { planeIndex: 0, format: 'f32-planar' }); a.close(); down.run(one, put); }
}
onmessage = (e) => { const d = e.data; if (d.line) { line = d.line; for (const b of early.splice(0)) line.postMessage(b); } if (d.stream) { early = []; read(d.stream, ++go).catch((x) => postMessage({ err: x.message })); } if (d.stop) { go++; early = []; } };
if (typeof module !== 'undefined') module.exports = { Down };
