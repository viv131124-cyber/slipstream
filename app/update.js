// New versions. A few seconds after the start, and every few hours while Slipstream runs, it looks whether there is one. If there is, a small window asks: Install or Cancel. After Cancel it asks again at the next start.
// What there is stands in update.json, next to the files of a release, and that letter is signed with our key (native/sign.js). Only what it names, when it is newer than this version and has arrived byte for byte, is ever opened.
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto'), { spawn } = require('child_process'); const { packed } = require('./doors'), { newer, ID } = require('./older'), { bundleOf, canWrite, sh, small, fit, drawn, SHOWN } = require('./move');
const HOME = 'https://github.com/viv131124-cyber/slipstream/releases', MB = 1 << 20, sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// --- the letter. Anything about it that is not as it should be: it does not count.
function open(text, cert) {
  const o = JSON.parse(text); if (!o || typeof o.signed !== 'string' || typeof o.signature !== 'string') throw new Error('it is not signed'); if (!crypto.verify('sha256', Buffer.from(o.signed), cert, Buffer.from(o.signature, 'base64'))) throw new Error('it is not signed by us');
  const m = JSON.parse(o.signed), whole = (n) => Number.isSafeInteger(n) && n > 0 && n < 4096 * MB; if (m.app !== 'slipstream' || !/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(m.version)) throw new Error('it is not about a version of Slipstream');
  const files = {}; for (const k of ['win', 'mac']) { const f = (m.files || {})[k]; if (!f) continue; if (typeof f.name !== 'string' || !/^[\w-][\w.-]*$/.test(f.name) || !whole(f.size) || !whole(f.room) || !/^[0-9a-f]{128}$/.test(f.sha512)) throw new Error('it does not say clearly which file is meant'); files[k] = { name: f.name, size: f.size, room: f.room, sha512: f.sha512 }; }
  return { version: m.version, news: (Array.isArray(m.news) ? m.news : []).filter((n) => typeof n === 'string' && n.trim()).slice(0, 3).map((n) => n.trim().slice(0, 120)), files };
}

// --- fetching a large file. What has arrived stays, also when the connection breaks, the program ends or the computer is switched off: the next try goes on from there.
const sizeOf = (f) => { try { return fs.statSync(f).size; } catch { return 0; } }, sum = (f) => new Promise((ok) => { const h = crypto.createHash('sha512'), s = fs.createReadStream(f, { highWaterMark: 4 * MB }); s.on('error', () => ok('')); s.on('data', (b) => h.update(b)); s.on('end', () => ok(h.digest('hex'))); });
async function some({ fetch, url, part, size, signal, quiet, say }) {
  let n = sizeOf(part), t; const c = new AbortController(), off = () => c.abort(), alive = () => { clearTimeout(t); t = setTimeout(off, quiet); }; signal.addEventListener('abort', off); let f;
  try {
    alive(); const r = await fetch(url, { headers: n ? { Range: `bytes=${n}-` } : {}, signal: c.signal, cache: 'no-store' }); const from = r.status === 206 ? +((r.headers.get('content-range') || '').match(/^bytes (\d+)-/) || [])[1] : r.status === 200 ? 0 : NaN;
    if (from !== n && from !== 0) { if (r.status === 416) fs.rmSync(part, { force: true }); throw new Error(`the answer was ${r.status}`); } f = await fs.promises.open(part, from ? 'a' : 'w'); n = from; say(n);
    for await (const b of r.body) { alive(); if (n + b.length > size) { await f.truncate(0); throw new Error('it is longer than it should be'); } let k = 0; while (k < b.length) k += (await f.write(b, k)).bytesWritten; say(n += b.length); }
  } finally { clearTimeout(t); signal.removeEventListener('abort', off); off(); if (f) await f.close().catch(() => {}); }
}
async function download({ fetch, url, to, size, sha512, signal, say = () => {}, log = () => {}, waits = [1, 2, 4, 8, 15, 30], quiet = 30000, second = 1000 }) {
  const part = to + '.part'; if (sizeOf(to) === size && (await sum(to)) === sha512) return { ok: true, had: true }; let tries = 0, anew = 0;
  for (;;) {
    let e = null; if (sizeOf(part) > size) fs.rmSync(part, { force: true }); const before = sizeOf(part); if (before < size) try { await some({ fetch, url, part, size, signal, quiet, say }); } catch (x) { e = x; } if (signal.aborted) return { ok: false, why: 'stopped' }; const now = sizeOf(part);
    if (now === size) { if ((await sum(part)) === sha512) { fs.renameSync(part, to); return { ok: true }; } log('update: what has arrived is not what was sent'); fs.rmSync(part, { force: true }); if (anew++) return { ok: false, why: 'broken' }; continue; }
    if (e && e.code === 'ENOSPC') return { ok: false, why: 'room' }; if (now - before > MB / 4) tries = 0; log(`update: ${now} of ${size} bytes, then ${e ? e.message : 'it ended'}`); if (tries >= waits.length) return { ok: false, why: 'net' }; for (const end = Date.now() + waits[tries++] * second; Date.now() < end && !signal.aborted;) await sleep(Math.min(50, second));
  }
}
const free = async (d) => { try { const s = await fs.promises.statfs(d); return s.bavail * s.bsize; } catch { return Infinity; } }, same = (a, b) => { try { return fs.statSync(a).dev === fs.statSync(b).dev; } catch { return true; } };

// --- putting it in. Both ways end this program; only when that does not happen do they come back, with the reason.
// Windows: our own installer, without its questions. It closes this program, shows how far it is, and opens the new one. The helper starts it (native/win/put.hpp): it holds the file, so that nobody can exchange it while Windows asks, and looks once more whether it is what the letter names.
const putWin = (file, { all, sha512, helper, run = spawn, log }) => new Promise((ok) => { let o = ''; const bad = (e) => { log('update:', e.message); ok('start'); }; try { const p = run(helper, ['--put', file, sha512, all ? 'all' : 'me'], { detached: true, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'], cwd: os.tmpdir() }); p.stdout.on('data', (d) => { o += d; }); p.on('error', bad); p.on('close', () => { let r = {}; try { r = JSON.parse(o); } catch {} log('update: the installer ended:', o || 'no answer'); ok(r.ok ? 'no' : r.err === 'changed' ? 'broken' : 'start'); }); p.unref(); } catch (e) { bad(e); } });
// A Mac: the new version is opened right out of its disk image and takes the place of this one: see Mover in move.js. When it cannot, it leaves a note.
const note = (dir) => path.join(dir, 'why'), readNote = (dir) => { try { const w = fs.readFileSync(note(dir), 'utf8').trim(); fs.rmSync(note(dir), { force: true }); return /^[a-z]+$/.test(w) ? w : 'place'; } catch { return ''; } };
// What macOS has to find in a program before it counts as ours: our name and our key, both in its signature, and nothing changed since.
const ours = (cert) => `=identifier "site.sideways.slipstream" and certificate leaf = H"${crypto.createHash('sha1').update(new crypto.X509Certificate(cert).raw).digest('hex')}"`;
async function putMac(file, { dir, me, at, words = [], most = 120000, run = sh, log, cert, version }) {
  readNote(dir); const disk = fs.mkdtempSync(path.join(dir, 'disk-')), r = await run('/usr/bin/hdiutil', ['attach', file, '-nobrowse', '-readonly', '-noautoopen', '-noverify', '-mountpoint', disk]); if (!r.ok) { log('update: the disk image does not open:', r.err); return 'broken'; }
  const it = path.join(disk, 'Slipstream.app'), sure = await run('/usr/bin/codesign', ['--verify', '--deep', '--strict', '-R', ours(cert), it], 120000); if (!sure.ok) { log('update: this is not a version of ours:', sure.err); return 'broken'; }
  const v = (await run('/usr/bin/plutil', ['-extract', 'CFBundleShortVersionString', 'raw', '-o', '-', path.join(it, 'Contents/Info.plist')], 5000)).out.trim(); if (v !== version) { log('update: this is version', v, 'and not', version); return 'broken'; }
  const env = Object.entries(process.env).filter(([k]) => /^SLIP_/.test(k)).flatMap(([k, v]) => ['--env', `${k}=${v}`]), o = await run('/usr/bin/open', ['-g', '-n', '-a', it, ...env, '--args', ...words, '--update-over=' + me, ...(at ? [`--at=${at}`] : [])], 60000); if (!o.ok) { log('update: it does not start:', o.err); return 'start'; }
  for (const end = Date.now() + most; Date.now() < end; await sleep(200)) { const w = readNote(dir); if (w) return w; } return 'start';
}

// Takes away what an update has left behind: the file itself, and the disk it was on. Half a download stays, unless it is of no more use.
async function tidy(dir, version, { run = sh, tries = 12, pause = 2500, log = () => {} } = {}) {
  for (let k = 0; k < tries; k++) { let left = 0, names = []; try { names = fs.readdirSync(dir); } catch { return true; } for (const n of names) { const p = path.join(dir, n), v = (n.match(/^slipstream-([\d.]+)\.(?:exe|dmg)\.part$/) || [])[1]; if (n === 'why' || (v && newer(v, version))) continue; try { if (/^disk-/.test(n)) { if (process.platform === 'darwin' && !same(p, dir)) await run('/usr/bin/hdiutil', ['detach', p], 20000); fs.rmdirSync(p); } else fs.rmSync(p, { force: true, recursive: true }); } catch { left++; } } if (!left) return true; await sleep(pause); } log('update: something old is still in', dir); return false;
}

class Updater {
  // version: this one; os: win or mac; busy: a session is on; able: may this copy be changed (says why not); put: puts it in; window: makes the small window; ready: the person has read the notice; told: something has changed; high: the small window is there or comes up, and has to be on top of everything
  constructor(o) { Object.assign(this, { first: 4000, patience: 1500, every: 4 * 3600000, soon: [60000, 300000, 900000], base: HOME, log() {}, told() {}, high() {}, ready: () => true, busy: () => false, able: async () => '', opt: {} }, o); this.s = { at: 'idle', does: 'update', version: '', was: this.version, news: [] }; this.tries = 0; this.win = null; }
  set(s) { Object.assign(this.s, s); const w = this.win, b = JSON.stringify(this.brief()); if (w && !w.isDestroyed()) w.webContents.send('ov', 'state', this.s); if (b !== this.last) { this.last = b; this.told(); } return this.s; }
  start() { const w = readNote(this.dir); if (w) { this.log('update: it did not work:', w); this.missed = w; } tidy(this.dir, this.version, { log: this.log }).catch(() => {}); this.begin(); return this; }
  // Not before the person has read the notice: until then nothing goes over the network at all.
  begin() { if (!this.t && !this.over && this.ready()) this.t = setTimeout(() => this.round(), this.first); }
  end() { this.over = true; clearTimeout(this.t); if (this.stop) this.stop.abort(); if (this.win && !this.win.isDestroyed()) this.win.destroy(); }
  // Looks once: new, newest, net (not reached), bad (something there is not right).
  async look() {
    try {
      const r = await this.fetch(this.base + '/latest/download/update.json', { signal: AbortSignal.timeout(20000), cache: 'no-store' }); if (r.status === 404) return 'newest'; if (!r.ok) { this.log('update: the answer was', r.status); return 'net'; } const text = await r.text(); let m;
      try { if (text.length > 100000) throw new Error('it is far too long'); m = open(text, this.cert); } catch (e) { this.log('update: there is a letter, but', e.message); return 'bad'; } if (!m.files[this.os] || !newer(m.version, this.version)) return 'newest'; this.m = m; this.seen = Date.now(); return 'new';
    } catch (e) { this.log('update: could not look:', e.message); return 'net'; }
  }
  working() { return /^(?:get|put)$/.test(this.s.at); }
  async round(asked) {
    clearTimeout(this.t); if (this.working()) return this.s; const before = this.s.at; if (asked || before === 'idle') this.set({ at: 'looking' }); const r = await this.look(); this.tries = r === 'net' ? this.tries + 1 : 0; this.t = setTimeout(() => this.round(), (r === 'net' && this.soon[this.tries - 1]) || this.every); if (this.working()) return this.s;
    if (r !== 'new') { if (!this.m) this.set({ at: r === 'bad' ? 'newest' : r }); else if (this.s.at === 'looking') this.set({ at: before === 'failed' ? 'failed' : 'ask' }); return this.s; }
    const other = this.s.version !== this.m.version; this.log(`update: version ${this.m.version} is there`); if (this.missed) { this.set({ at: 'failed', why: this.missed, ...this.about() }); this.missed = ''; } else if (other || !/^(?:ask|failed)$/.test(this.s.at)) this.set({ at: 'ask', ...this.about() }); if (!this.no || asked) this.up(); return this.s;
  }
  about() { const f = this.m.files[this.os]; return { version: this.m.version, news: this.m.news, size: f.size, got: 0, room: Math.ceil((f.size + f.room) / MB / 50) * 50 }; }

  // --- the small window. It comes without taking the keyboard, never in the middle of a session, and goes out of the way when one begins.
  async up() { if (this.busy() || !this.ready()) { this.want = true; return; } this.want = false; const show = (w) => { if (this.busy()) this.want = true; else if (!w.isDestroyed() && !this.hidden) { w.showInactive(); this.high(); } }; if (this.win && !this.win.isDestroyed()) return show(this.win); const w = this.win = this.window(); this.high(); w.on('closed', () => { if (this.win !== w) return; this.win = null; this.cancel(); }); drawn(w, this.patience).then(() => show(w)); await w.loadURL(SHOWN).catch(() => {}); }
  hold() { if (this.win && !this.win.isDestroyed()) { this.win.hide(); this.want = true; } }
  released() { this.begin(); if (this.want) { clearTimeout(this.wt); this.wt = setTimeout(() => this.want && this.up(), 1200); } }
  cancel() { this.no = true; if (this.s.at === 'get' && this.stop) this.stop.abort(); if (/^(?:get|failed)$/.test(this.s.at)) this.set({ at: 'ask', got: 0 }); const w = this.win; this.win = null; this.want = false; if (w && !w.isDestroyed()) w.close(); }
  fail(why) { this.log('update: not installed:', why); this.set({ at: 'failed', why }); this.up(); }
  async go() {
    if (this.working() || !this.m) return; const stop = this.stop = new AbortController(); this.set({ at: 'get', got: 0 }); if (Date.now() - this.seen > 600000) await this.look(); if (stop.signal.aborted) return; const m = this.m, f = m.files[this.os], to = path.join(this.dir, `slipstream-${m.version}.${this.os === 'win' ? 'exe' : 'dmg'}`); this.set(this.about());
    const no = await this.able(); if (no) return this.fail(no); try { fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 }); for (const n of fs.readdirSync(this.dir)) if (/\.part$/.test(n) && n !== path.basename(to) + '.part') fs.rmSync(path.join(this.dir, n), { force: true }); } catch (e) { this.log('update:', e.message); return this.fail('room'); }
    const needs = f.size - sizeOf(to) - sizeOf(to + '.part') + 50 * MB, place = this.place || this.dir, one = same(place, this.dir); if ((await free(this.dir)) < needs + (one ? f.room : 0) || (!one && (await free(place)) < f.room)) return this.fail('room');
    let t = 0; const r = await download({ fetch: this.fetch, url: `${this.base}/download/v${m.version}/${f.name}`, to, size: f.size, sha512: f.sha512, signal: stop.signal, log: this.log, say: (n) => { const now = Date.now(); if (now - t < 120 && n < f.size) return; t = now; if (!stop.signal.aborted) this.set({ got: n }); }, ...this.opt }); if (stop.signal.aborted) return; if (!r.ok) return this.fail(r.why); this.log(`update: version ${m.version} has arrived`);
    while (this.busy()) await sleep(300); if (stop.signal.aborted) return; this.set({ at: 'put', got: f.size }); await sleep(500); const why = await this.put(to, m); if (why === 'broken') fs.rmSync(to, { force: true }); this.fail(why || 'start');
  }
  // What the small window wants.
  async ask(t, d) { if (t === 'state') return this.s; if (t === 'tall') { fit(this.win, d); if (this.win && this.win.drawn) this.win.drawn(); return; } if (t === 'no') return void setTimeout(() => this.cancel(), 20); if (t === 'show') { this.shell.openExternal(HOME + '/latest'); return true; } if (t === 'go') this.go().catch((e) => { this.log('update:', e.stack || e.message); this.fail('start'); }); return this.s; }
  // What the home window wants: to look now, or to install what is there.
  async now() { if (this.working()) { this.up(); return this.s; } if (this.m && /^(?:ask|failed)$/.test(this.s.at)) { this.no = false; this.up(); this.go().catch((e) => { this.log('update:', e.stack || e.message); this.fail('start'); }); return this.s; } return this.round(true); }
  brief() { const s = this.s; return { at: s.at, version: s.version, done: s.size ? Math.floor((s.got / s.size) * 100) : 0 }; }
}

// How it goes together in the app. Says null where nothing can be updated: a copy that was not installed, or the program in its workshop.
async function make({ app, BrowserWindow, web, lock, shell, session, helper, log, ...o }) {
  const test = process.env.SLIP_UPDATES && /^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.SLIP_UPDATES) ? process.env.SLIP_UPDATES : '', WIN = process.platform === 'win32', MAC = process.platform === 'darwin', own = !packed; if ((own && !test) || (!WIN && !MAC)) return null;  /* another address is only for tests: what it sends has to be signed by us all the same */
  const exe = process.execPath, me = MAC ? bundleOf(exe) : path.dirname(exe); let all = false; if (WIN && !own) { if (!fs.existsSync(path.join(me, 'Uninstall Slipstream.exe'))) return null; try { const flat = (p) => path.win32.normalize(String(p || '')).replace(/[\\/]+$/, '').toLowerCase(), r = await sh(helper, ['--older'], 20000); all = JSON.parse(r.out).copies.some((c) => c.all && c.id === ID && flat(c.dir) === flat(me)); } catch (e) { log('update:', e.message); } }
  const dir = process.env.SLIP_DATA ? path.join(process.env.SLIP_DATA, 'updater') : WIN ? path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'slipstream-updater') : path.join(os.homedir(), 'Library/Caches/site.sideways.slipstream.updater'), ses = session.fromPartition('updates', { cache: false });  /* nothing about these requests is kept, and none of our other settings go along */
  const u = new Updater({ version: app.getVersion(), os: WIN ? 'win' : 'mac', base: test || HOME, dir, place: path.dirname(me), log, shell, cert: fs.readFileSync(own && process.env.SLIP_UPDATE_KEY ? process.env.SLIP_UPDATE_KEY : path.join(__dirname, 'release.crt')), fetch: (url, x) => ses.fetch(url, { ...x, headers: { ...(x && x.headers), 'User-Agent': 'Slipstream', 'Accept-Language': 'en' } }),
    window: () => { const w = new BrowserWindow(small({ title: 'A new update is here', height: 450, alwaysOnTop: true, skipTaskbar: false, webPreferences: { ...web, offscreen: !!o.hidden } })); lock(w); return w; }, able: async () => (MAC && !own && !canWrite(path.dirname(me)) ? 'admin' : ''),
    put: (file, m) => { if (own) { log('update: would open', file); return sleep(600000); } if (WIN) return putWin(file, { all, log, helper, sha512: m.files.win.sha512 }); const w = u.win && !u.win.isDestroyed() ? u.win.getContentBounds() : null; return putMac(file, { dir, me, log, cert: u.cert, version: m.version, at: w && `${w.x},${w.y},${w.height}`, words: process.argv.slice(1).filter((a) => a.startsWith('--') && !/^--(?:quiet$|updated$|at=|update-)/.test(a)) }); }, ...o }); u.s.all = all; return u;
}
module.exports = { HOME, open, download, tidy, putWin, putMac, readNote, Updater, make };
