// Speaks to the Windows helper: requests with an id, answers by id, and events.
const { spawn } = require('child_process'); const { EventEmitter } = require('events');
class HelperLink extends EventEmitter {
  // `env`: the variables of the person, for what the helper opens for them (doors.js).
  constructor(exe, env) { super(); this.exe = exe; this.env = env; this.id = 0; this.wait = new Map(); this.buf = []; this.len = 0; this.up = false; }
  start() {
    this.p = spawn(this.exe, [], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, ...(this.env ? { env: this.env } : {}) }); this.p.stdout.on('data', (d) => this.data(d)); this.p.stderr.on('data', (d) => this.emit('log', String(d))); this.p.stdin.on('error', () => {});
    this.p.on('error', (e) => this.emit('down', e.message)); this.p.on('exit', (c) => { this.up = false; for (const [, w] of this.wait) w.no(new Error('helper stopped')); this.wait.clear(); this.emit('down', 'exit ' + c); }); return new Promise((ok, no) => { this.once('hello', (h) => { this.up = true; this.hello = h; ok(h); }); this.once('down', (m) => no(new Error(m))); });
  }
  request(m, ms = 8000) { const id = ++this.id; const b = Buffer.from(JSON.stringify({ ...m, id })); const h = Buffer.alloc(4); h.writeUInt32LE(b.length); return new Promise((ok, no) => { if (!this.p || this.p.exitCode !== null) return no(new Error('helper is not running')); const t = setTimeout(() => { this.wait.delete(id); no(new Error(m.op + ' took too long')); }, m.op === 'reflex' || m.op === 'hold' ? 700000 : /^(?:launch|open|files|win|click|drag|keys)$/.test(m.op) ? Math.max(ms, 28000) : ms);  /* the first program that is started after switching a slow PC on can take a while, and so can one that is still taking in what was typed */ this.wait.set(id, { ok: (v) => { clearTimeout(t); ok(v); }, no: (e) => { clearTimeout(t); no(e); } }); this.p.stdin.write(Buffer.concat([h, b])); }); }
  data(d) {
    this.buf.push(d); this.len += d.length;
    while (this.len >= 5) { if (this.buf[0].length < 4) this.buf = [Buffer.concat(this.buf)]; const n = this.buf[0].readUInt32LE(0); if (this.len < n + 4) return; if (this.buf.length > 1) this.buf = [Buffer.concat(this.buf)]; const all = this.buf[0], f = all.subarray(4, 4 + n); const rest = all.subarray(4 + n); this.buf = rest.length ? [rest] : []; this.len = rest.length; this.frame(f); }
  }
  frame(f) { let j, img = null; if (f[0] === 1) j = JSON.parse(f.toString('utf8', 1)); else { const n = f.readUInt32LE(1); j = JSON.parse(f.toString('utf8', 5, 5 + n)); img = Buffer.from(f.subarray(5 + n)); } if (j.ev) return this.emit(j.ev, j); const w = this.wait.get(j.id); if (!w) return; this.wait.delete(j.id); if (img) j.img = img; w.ok(j); }
  stop() { try { this.p.stdin.end(); } catch {} setTimeout(() => { try { this.p.kill(); } catch {} }, 800); }
}
module.exports = { HelperLink };
