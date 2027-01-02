// Settings, the Claude key (encrypted by the system for this user only), spending and history. All of it stays on this computer.
const fs = require('fs'), path = require('path');
const DEF = { consent: 0, model: 'quick', speed: 'fast', wait: 'normal', custom: '', mic: '', shortcut: 'Control+Shift+Space', start: 'voice', keepFocus: true, showWords: false, login: false, history: true, pos: null, looked: false, build: '', swept: {}, wake: false, names: '', wakeLogin: false, keeper: '' };  // wake: starts when its name is said. wakeLogin: that is why it starts with the computer. keeper: which build of it has put the key away
const PRICE = { __proto__: null, 'claude-haiku-5-5': [0.1, 0.5], 'claude-sonnet-5-6': [2, 10], 'claude-opus-5-6': [4, 20] };  // dollars per million tokens
// Only what fits is taken, from the window and from the file: another program could have written anything into it.
const ONE = { model: ['quick', 'careful'], speed: ['deliberate', 'balanced', 'fast'], wait: ['short', 'normal', 'long'], start: ['voice', 'text'] }, LONG = { custom: 2000, mic: 300, names: 400, build: 100, keeper: 100 }, KEYS = /^(?:(?:Control|Command|CommandOrControl|Super|Alt|Shift)\+){1,4}(?:[A-Za-z0-9]{1,12}|[-;=,./`[\]\\])$/;
const fits = (k, v) => (!Object.hasOwn(DEF, k) ? false : ONE[k] ? ONE[k].includes(v) : k === 'shortcut' ? typeof v === 'string' && KEYS.test(v) : k === 'pos' ? v === null || (!!v && [v.x, v.y].every(Number.isFinite)) : typeof v === typeof DEF[k] && v !== null && (typeof v !== 'string' || v.length <= LONG[k]) && (typeof v !== 'number' || Number.isFinite(v)));
class Store {
  // `safe` is what the system offers to every program. `keeper`: on a Mac, the small program that keeps the key through all updates (keeper.js).
  constructor(dir, safe, keeper = null) { this.dir = dir; this.safe = safe; this.keeper = keeper; this.n = 0; fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); for (const f of ['settings.json', 'history.json', 'spend.json', 'key.bin']) try { fs.chmodSync(path.join(dir, f), 0o600); } catch {}  /* for nobody else on this computer; on Windows the folder itself takes care of that */ this.s = { ...DEF, ...Object.fromEntries(Object.entries(this.read('settings.json', {}) || {}).filter(([k, v]) => fits(k, v))) }; const h = this.read('history.json', []), m = this.read('spend.json', {}); this.h = Array.isArray(h) ? h.filter((e) => e && typeof e === 'object') : []; this.m = Object.fromEntries(Object.entries(m && typeof m === 'object' ? m : {}).filter(([, v]) => Number.isFinite(v))); }
  read(f, d) { try { return JSON.parse(fs.readFileSync(path.join(this.dir, f), 'utf8')); } catch { return d; } }
  write(f, v) { const p = path.join(this.dir, f); try { fs.writeFileSync(p + '.tmp', JSON.stringify(v), { mode: 0o600 }); fs.renameSync(p + '.tmp', p); } catch {} }
  set(k, v) { if (!fits(k, v)) return false; this.s[k] = v; this.write('settings.json', this.s); return true; }
  // Is there a key in a file of its own? On a Mac that is how versions before 1.1 kept it, and macOS asks for the password once before it can move to the keeper.
  saved() { return fs.existsSync(path.join(this.dir, 'key.bin')); }
  // Is this a start at which macOS asks for the password? Only after an update, and only when the key was put away by a program that is another one now.
  asks(build) { return this.s.build !== build && (this.saved() || (!!this.s.build && !!this.keeper && this.s.keeper !== this.keeper.mark)); }
  key() { return this.k || process.env.SLIP_KEY || ''; }
  async load() {
    const n = this.n;  /* a key typed in while macOS still asks about the old one counts */ this.kept = false; if (this.keeper) { const r = await this.keeper.get(); if (n !== this.n) return; this.kept = !r.not && /-(?:128|25293|25308|25315)\b/.test(r.why || '');  /* there is one, but somebody pressed "Deny", or nobody could be asked */ if (r.not) this.keeper = null; if (r.key) { this.k = r.key; this.away(); /* made by an earlier build of the keeper, so macOS has just asked for the password. Made anew by this one it never has to ask again, whichever button that was */ if (this.s.keeper !== (this.keeper.mark || '')) await this.setKey(r.key); return; } }
    let b; try { b = fs.readFileSync(path.join(this.dir, 'key.bin')); } catch { return; } try { const r = await this.safe.decryptStringAsync(b); if (n !== this.n) return; this.k = r.result; if (r.shouldReEncrypt || this.keeper) await this.setKey(this.k); } catch { if (n === this.n) this.k = ''; }
  }
  away() { try { fs.unlinkSync(path.join(this.dir, 'key.bin')); } catch {} }
  async setKey(k) {
    this.n++; this.k = ''; this.kept = false; const p = path.join(this.dir, 'key.bin'); if (!k) { this.away(); if (this.keeper) await this.keeper.del(); return true; } const mark = (this.keeper && this.keeper.mark) || ''; /* to change the entry of an earlier build, macOS would ask for the password; to take it away it does not */ if (this.keeper && this.s.keeper !== mark) await this.keeper.del(); if (this.keeper && (await this.keeper.put(k))) { this.away(); this.k = k; if (this.s.keeper !== mark) this.set('keeper', mark); return true; }
    try { if (!(await this.safe.isAsyncEncryptionAvailable())) return false; fs.writeFileSync(p, await this.safe.encryptStringAsync(k), { mode: 0o600 }); } catch { return false; } this.k = k; return true;
  }
  spent(r) { const p = PRICE[r.model]; if (!p) return; const d = new Date(), m = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; const c = ((r.in || 0) * p[0] + (r.wrote || 0) * p[0] * 1.25 + (r.cached || 0) * p[0] * 0.1 + (r.out || 0) * p[1]) / 1e6; this.m[m] = (this.m[m] || 0) + c; clearTimeout(this.mt); this.mt = setTimeout(() => this.flush(), 1500); }
  month() { const d = new Date(); return this.m[`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`] || 0; }
  log(e) { if (!this.s.history) return; this.h.unshift({ t: Date.now(), ...e }); this.h.length = Math.min(this.h.length, 200); clearTimeout(this.ht); this.ht = setTimeout(() => this.flush(), 800); }
  // Writes down what is still waiting to be written, also when the app is about to close.
  flush() { if (this.mt) { clearTimeout(this.mt); this.mt = null; this.write('spend.json', this.m); } if (this.ht) { clearTimeout(this.ht); this.ht = null; this.write('history.json', this.h); } }
  forget() { this.h = []; this.write('history.json', []); }
}
const CONSENT = 2;  // the version of the notice "Before you start": raised when more is sent than before
module.exports = { Store, CONSENT, fits };
