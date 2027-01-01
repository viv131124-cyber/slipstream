'use strict';
// A microphone that the helper opens instead of the browser engine: on Windows, while Slipstream waits for its name (native/win/mic.hpp says why). It is a program of its own, and its output is the sound: 16,000 values of 16 bits a second.
const { spawn } = require('child_process');
class Own {
  // put(sound) gets what comes. tell(event) hears { ok: true, name } when the first sound is there, and { ok: false, code, why } when there is none or no more: then the browser engine has to do it.
  constructor({ put, tell, start = spawn, now = Date.now, wait = 2500, pause = 200 }) { Object.assign(this, { put, tell, start, now, wait, pause }); this.run = null; this.key = ''; }
  on({ exe, args = [], label = '' }) { const key = JSON.stringify([exe, args, label]); if (this.run && this.key === key) return; this.off(); this.key = key; this.open(this.run = { exe, args: [...args, label], again: [] }); }
  off() { const r = this.run; this.run = null; if (r) this.end(r); }
  end(r) { clearTimeout(r.t); const p = r.p; r.p = null; if (p) { try { p.stdin.end(); } catch {} try { p.kill(); } catch {} } }
  open(r) {
    let heard = r.live = false, odd = null, about = {}, p = null;
    const over = (code, why) => {
      if (this.run !== r || r.p !== p) return; this.end(r); const now = this.now(); r.again = r.again.filter((t) => now - t < 60000);
      if (code === 3 && r.again.length < 6) { r.again.push(now); r.t = setTimeout(() => { if (this.run === r) this.open(r); }, this.pause); return; }  // another microphone is the usual one now, or this one was away for a moment: simply once more, unless that goes on and on
      this.run = null; this.tell({ ok: false, code, why: why || about.why || '' });
    };
    try { p = r.p = this.start(r.exe, r.args, { windowsHide: true, stdio: 'pipe' }); } catch (e) { r.p = p = null; return over(7, e.message); }
    r.t = setTimeout(() => over(4, 'no sound'), this.wait); p.on('error', (e) => over(7, e.message)); p.on('exit', (code) => over(code === null ? 7 : code)); p.stdin.on('error', () => {});
    let line = ''; p.stderr.on('data', (d) => { line += d; for (let i; (i = line.indexOf('\n')) >= 0; line = line.slice(i + 1)) try { about = { ...about, ...JSON.parse(line.slice(0, i)) }; } catch {} });
    p.stdout.on('data', (b) => {
      if (this.run !== r || r.p !== p) return; if (odd) b = Buffer.concat([odd, b]); const n = b.length >> 1; odd = b.length & 1 ? b.subarray(2 * n) : null; if (!n) return; const x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = b.readInt16LE(2 * i) / 32768;
      if (!heard) { heard = r.live = true; clearTimeout(r.t); this.tell({ ok: true, name: about.name || '' }); } this.put(x);
    });
  }
}
module.exports = { Own };
