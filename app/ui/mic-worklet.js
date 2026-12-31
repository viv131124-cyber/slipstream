// Runs on the audio thread: hands over 16 ms of sound at a time, straight to the listener process.
// The samples are copied, not moved: a moved buffer arrives in the other process as null.
class Tap extends AudioWorkletProcessor {
  constructor() { super(); this.b = new Float32Array(256); this.n = 0; this.out = null; this.port.onmessage = (e) => { if (e.ports && e.ports[0]) this.out = e.ports[0]; else if (e.data === 'stop') this.dead = true; }; }
  process(i) { const c = i[0] && i[0][0]; if (c) for (let k = 0; k < c.length; k++) { this.b[this.n++] = c[k]; if (this.n === 256) { if (this.out) this.out.postMessage(this.b); this.n = 0; } } return !this.dead; }
}
registerProcessor('tap', Tap);
