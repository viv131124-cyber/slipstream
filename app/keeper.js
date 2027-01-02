// The Claude key in the keychain of a Mac, kept by a small program that is the same in every version, so that macOS asks for nothing after an update: see native/mac/keeper.mm.
const { execFile } = require('child_process');
class Keeper {
  constructor(file, name) { this.file = file; this.name = name; }
  // Which build of it this is. macOS hands an entry without a question only to the very build that has made it.
  get mark() { if (this.m === undefined) try { this.m = require('crypto').createHash('sha256').update(require('fs').readFileSync(this.file)).digest('hex').slice(0, 16); } catch { this.m = ''; } return this.m; }
  run(what, text) { return new Promise((ok) => { const p = execFile(this.file, [what, this.name], { maxBuffer: 1 << 18 }, (e, out, err) => ok({ code: e ? (typeof e.code === 'number' ? e.code : -1) : 0, out, err: String(err || (e && e.message) || '').slice(0, 200) })); if (p.stdin) { p.stdin.on('error', () => {}); p.stdin.end(text || ''); } }); }
  // { key }, { none: true } when there is none, { not: true } when it does not work for this copy of the program, { why } when macOS says no.
  async get() { const r = await this.run('get'); return r.code === 0 && r.out ? { key: r.out } : r.code === 44 ? { none: true } : r.code === 77 || r.code === -1 ? { not: true, why: r.err } : { why: `${r.code} ${r.err}`.trim() }; }
  // Only what can be read again is stored.
  async put(k) { const r = await this.run('put', k); return r.code === 0 && (await this.get()).key === k; }
  async del() { const r = await this.run('del'); return r.code === 0 || r.code === 44; }
}
module.exports = { Keeper };
