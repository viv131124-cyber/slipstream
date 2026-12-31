// A Mac: the program was opened right where it came from, in the window of the disk image, or where macOS keeps a download until somebody moves it. It cannot stay there: what macOS allows it would be gone
// together with the disk. So it offers to move to the Applications folder. An older Slipstream there is closed and goes to the Trash. Settings, history and the saved key are kept somewhere else and stay.
const fs = require('fs'), os = require('os'), path = require('path'), { execFile } = require('child_process'); const { newer } = require('./older'); const NAME = 'Slipstream.app', sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const bundleOf = (exe) => path.resolve(exe, '../../..'), canWrite = (d) => { try { fs.accessSync(d, fs.constants.W_OK); return true; } catch { return false; } };
const needed = (exe, can = canWrite) => { const b = bundleOf(exe); return /\.app$/.test(b) && (/\/AppTranslocation\//.test(b) || (/^\/Volumes\/./.test(b) && !can(path.dirname(b)))); };  /* a disk that can be written to may well be where somebody keeps their programs */
const sh = (c, a, ms = 180000) => new Promise((ok) => execFile(c, a, { encoding: 'utf8', timeout: ms, maxBuffer: 1 << 24 }, (e, out, err) => ok({ ok: !e, out: out || '', err: String(err || (e && e.message) || '').trim() })));
const versionOf = async (a) => { const r = await sh('/usr/bin/plutil', ['-extract', 'CFBundleShortVersionString', 'raw', '-o', '-', path.join(a, 'Contents/Info.plist')], 5000); return r.ok ? r.out.trim() : '0'; };

// What to offer, from what is there already.
async function offer(version, dirs, can = canWrite) { const olds = []; for (const d of dirs) { const p = path.join(d, NAME); if (fs.existsSync(p)) olds.push({ p, v: await versionOf(p) }); } const best = olds.reduce((a, b) => (!a || newer(b.v, a.v) ? b : a), null); return { does: !best ? 'move' : newer(best.v, version) ? 'open' : 'replace', version, was: best ? best.v : '', best: best && best.p, olds: olds.map((o) => o.p), to: path.join(can(dirs[0]) || dirs.length < 2 ? dirs[0] : dirs[1], NAME) }; }

// Ends the older ones of this person: first politely, so that they save what they have to save.
async function close(olds, run = sh, wait = 7000) {
  const theirs = async () => (await run('/bin/ps', ['-axo', 'pid=,uid=,comm='], 5000)).out.split('\n').map((l) => l.match(/^\s*(\d+)\s+(\d+)\s+(.+)$/)).filter((m) => m && +m[2] === process.getuid() && +m[1] !== process.pid && olds.some((o) => m[3].startsWith(o + '/Contents/'))).map((m) => ({ pid: +m[1], main: olds.some((o) => m[3].startsWith(o + '/Contents/MacOS/')) })), end = (l, s) => { for (const p of l) try { process.kill(p.pid, s); } catch {} };
  end((await theirs()).filter((p) => p.main), 'SIGTERM'); for (const t = Date.now() + wait; Date.now() < t; await sleep(100)) if (!(await theirs()).length) return true; end(await theirs(), 'SIGKILL'); await sleep(400); return !(await theirs()).length;
}

// The copy is made first. Only when all of it is there is the older one closed and put away: whatever goes wrong before that, the older one goes on working.
async function move({ here, to, olds, trash, run = sh, closing = close }) {
  const tmp = path.join(path.dirname(to), `.Slipstream-${process.pid}.app`); let closed = false;
  try { fs.mkdirSync(path.dirname(to), { recursive: true }); const r = await run('/usr/bin/ditto', [here, tmp]); if (!r.ok) return { ok: false, why: /no space|not enough/i.test(r.err) ? 'room' : 'place', closed, err: r.err }; await run('/usr/bin/xattr', ['-dr', 'com.apple.quarantine', tmp]); /* macOS has let this very program run already, so it need not ask about the copy once more. Electron does the same when it moves a program. */ if (olds.length) { await closing(olds); closed = true; } for (const o of olds) if (fs.existsSync(o)) await trash(o); fs.renameSync(tmp, to); return { ok: true, closed }; }
  catch (e) { return { ok: false, why: 'place', closed, err: e.message }; } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

const dirs = () => (process.env.SLIP_APPS ? [process.env.SLIP_APPS] : ['/Applications', path.join(os.homedir(), 'Applications')]), DATA = path.join(os.tmpdir(), 'Slipstream-move');  /* a place of its own: an older one may be running on the real settings. SLIP_APPS: another folder, for tests */
// The one that has just moved in says when its window is open. Until then the small window stays, so that there is always something to see.
const WAIT = path.join(DATA, 'waits'), arrived = () => { try { fs.rmSync(WAIT, { force: true }); } catch {} };
class Mover {
  constructor(o) { Object.assign(this, { most: 45000 }, o); this.here = bundleOf(process.execPath); this.s = null; this.win = null; }
  async open({ BrowserWindow, web, lock }) {
    this.s = { at: 'ask', ...(await offer(this.app.getVersion(), dirs())) }; this.log('from the disk:', this.s.does, this.s.was, this.s.to); const w = this.win = new BrowserWindow({ width: 460, height: 420, useContentSize: true, show: false, resizable: false, minimizable: false, maximizable: false, fullscreenable: false, title: 'Slipstream', backgroundColor: '#0b0e24', titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 18, y: 18 }, acceptFirstMouse: true, webPreferences: web });
    lock(w); w.on('closed', () => this.leave()); w.once('ready-to-show', () => this.front()); this.app.on('activate', () => this.front()); return w.loadURL('slip://app/move.html');
  }
  front() { const w = this.win; if (!w || w.isDestroyed()) return; w.show(); w.moveTop(); this.app.focus({ steal: true }); w.focus(); }
  tell(s) { Object.assign(this.s, s); if (this.win && !this.win.isDestroyed()) this.win.webContents.send('ov', 'state', this.s); return this.s; }
  leave() { if (this.gone || (this.s && this.s.at === 'busy')) return; this.gone = true; fs.rmSync(DATA, { recursive: true, force: true }); this.app.exit(0); }
  // The new one is started by macOS, like with a double click. What this one was started with goes along.
  async start(p) { const args = process.argv.slice(1).filter((a) => a.startsWith('--')), env = Object.entries(process.env).filter(([k]) => /^SLIP_/.test(k) && k !== 'SLIP_APPS').flatMap(([k, v]) => ['--env', `${k}=${v}`]); const r = await sh('/usr/bin/open', ['-n', '-a', p, ...env, ...(args.length ? ['--args', ...args] : [])], 20000); if (!r.ok) this.log('could not open it:', r.err); return r.ok; }
  async ask(t) {
    const s = this.s; if (t === 'state') return s; if (t === 'log') return this.lines.join('\n'); if (t === 'no') return void setTimeout(() => this.leave(), 20); if (t === 'show') { await this.shell.openPath(/^\/Volumes\//.test(this.here) ? path.dirname(this.here) : path.dirname(s.to)); return true; } if (t !== 'go' || s.at === 'busy') return s;
    this.tell({ at: 'busy' }); if (s.does !== 'open') { const t0 = Date.now(), r = await move({ here: this.here, to: s.to, olds: s.olds, trash: (p) => this.shell.trashItem(p) }); this.log(r.ok ? `moved in ${Date.now() - t0} ms` : `not moved: ${r.err}`); if (!r.ok) return this.tell({ at: 'failed', why: r.why, closed: r.closed }); }
    fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(WAIT, ''); if (!(await this.start(s.does === 'open' ? s.best : s.to))) return this.tell({ at: 'failed', why: 'start' });
    for (const end = Date.now() + this.most; fs.existsSync(WAIT) && !this.gone; await sleep(50)) if (s.at === 'busy' && Date.now() > end) this.tell({ at: 'failed', why: 'start' });  /* it may still come */
    this.tell({ at: 'done' }); setTimeout(() => this.leave(), 60); return s;
  }
}
module.exports = { needed, offer, close, move, Mover, DATA, arrived };
