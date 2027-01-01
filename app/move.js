// A Mac: the program was opened right where it came from, in the window of the disk image, or where macOS keeps a download until somebody moves it. It cannot stay there: what macOS allows it would be gone
// together with the disk. So it offers to move to the Applications folder. An older Slipstream there is closed and goes to the Trash. Settings, history and the saved key are kept somewhere else and stay.
// An update ends here as well (see update.js): the version that runs has fetched the new one and opens it right out of its disk image, with the word which copy it takes the place of. That has been asked already.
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

// The copy is made first. Only when all of it is there is the older one closed and put away: whatever goes wrong before that, the older one goes on working. `kept`: where the older one waits until the new one is open, instead of the Trash.
async function move({ here, to, olds, trash, kept, run = sh, closing = close }) {
  const tmp = path.join(path.dirname(to), `.Slipstream-${process.pid}.app`); let closed = false;
  try { fs.mkdirSync(path.dirname(to), { recursive: true }); const r = await run('/usr/bin/ditto', [here, tmp]); if (!r.ok) return { ok: false, why: /no space|not enough/i.test(r.err) ? 'room' : 'place', closed, err: r.err }; await run('/usr/bin/xattr', ['-dr', 'com.apple.quarantine', tmp]); /* macOS has let this very program run already, so it need not ask about the copy once more. Electron does the same when it moves a program. */ if (olds.length) { await closing(olds); closed = true; } for (const o of olds) if (fs.existsSync(o)) { if (kept) fs.renameSync(o, kept); else await trash(o); } try { fs.renameSync(tmp, to); } catch (e) { if (kept && fs.existsSync(kept)) fs.renameSync(kept, to); throw e; } return { ok: true, closed }; }
  catch (e) { return { ok: false, why: 'place', closed, err: e.message }; } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

// The small window, here and for an update.
const SHOWN = 'slip://app/move.html', small = (o) => ({ width: 460, height: 420, useContentSize: true, show: false, resizable: false, minimizable: false, maximizable: false, fullscreenable: false, title: 'Slipstream', backgroundColor: '#0b0e24', acceptFirstMouse: true, ...(process.platform === 'darwin' ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 18, y: 18 } } : { titleBarStyle: 'hidden', titleBarOverlay: { color: '#0b0e24', symbolColor: '#9ba1c9', height: 38 } }), ...o });
// It is as tall as what it says: the page tells how much room it needs. It grows out of its middle and never shrinks, so that nothing jumps; on a very low screen it stays inside, and the list in it can be scrolled.
function fit(w, need, area = (b) => require('electron').screen.getDisplayMatching(b).workArea) { if (!w || w.isDestroyed() || !Number.isFinite(need)) return; const b = w.getContentBounds(), a = area(b), h = Math.min(Math.max(b.height, Math.ceil(need)), a.height - 24); if (h === b.height) return; w.setContentBounds({ ...b, height: h, y: Math.max(a.y + 12, Math.min(Math.round(b.y - (h - b.height) / 2), a.y + a.height - 12 - h)) }); }
// Resolves when there is something in the window to see, and the window is as tall as it has to be.
const drawn = (w, most = 1500) => Promise.all([new Promise((ok) => w.once('ready-to-show', ok)), new Promise((ok) => { w.drawn = ok; setTimeout(ok, most); })]);
const word = (w, argv = process.argv) => { const a = argv.find((x) => x.startsWith(w + '=')); return a ? a.slice(w.length + 1) : ''; }, over = (argv) => { const p = word('--update-over', argv); return p && path.isAbsolute(p) && /\.app$/.test(p) ? path.resolve(p) : ''; };  /* the copy that an update takes the place of */

const dirs = () => (process.env.SLIP_APPS ? [process.env.SLIP_APPS] : ['/Applications', path.join(os.homedir(), 'Applications')]), DATA = path.join(os.tmpdir(), 'Slipstream-move');  /* a place of its own: an older one may be running on the real settings. SLIP_APPS: another folder, for tests */
// The one that has just moved in says when its window is open. Until then the small window stays, so that there is always something to see.
const WAIT = path.join(DATA, 'waits'), arrived = () => { try { fs.rmSync(WAIT, { force: true }); } catch {} };
class Mover {
  constructor(o) { Object.assign(this, { most: 45000, over: over() }, o); this.here = bundleOf(process.execPath); this.s = null; this.win = null; }
  async open({ BrowserWindow, web, lock }) {
    const o = this.over, at = (word('--at').match(/^(-?\d+),(-?\d+),(\d{3,4})$/) || []).map(Number); this.s = o ? { at: 'busy', does: 'update', version: this.app.getVersion(), was: await versionOf(o), olds: [o], to: o } : { at: 'ask', ...(await offer(this.app.getVersion(), dirs())) }; this.log('from the disk:', this.s.does, this.s.was, this.s.to);
    const w = this.win = new BrowserWindow(small({ webPreferences: web, ...(o ? { alwaysOnTop: true, ...(at.length ? { x: at[1], y: at[2], height: at[3] } : { height: 450 }) } : {}) })); lock(w); w.on('closed', () => this.leave()); drawn(w).then(() => { if (w.isDestroyed()) return; if (!o) return this.front(); w.showInactive(); this.update().catch((e) => { this.log('update:', e.stack || e.message); this.quit(); }); }); this.app.on('activate', () => this.front()); return w.loadURL(SHOWN);
  }
  front() { const w = this.win; if (!w || w.isDestroyed()) return; w.show(); w.moveTop(); this.app.focus({ steal: true }); w.focus(); }
  tell(s) { Object.assign(this.s, s); if (this.win && !this.win.isDestroyed()) this.win.webContents.send('ov', 'state', this.s); return this.s; }
  leave() { if (this.gone || (this.s && this.s.at === 'busy')) return; this.quit(); }
  quit() { if (this.gone) return; this.gone = true; fs.rmSync(DATA, { recursive: true, force: true }); this.app.exit(0); }
  // The new one is started by macOS, like with a double click. What this one was started with goes along.
  async start(p, more = []) { const args = [...process.argv.slice(1).filter((a) => a.startsWith('--') && !/^--(?:update-over|at)=/.test(a)), ...more], env = Object.entries(process.env).filter(([k]) => /^SLIP_/.test(k) && k !== 'SLIP_APPS').flatMap(([k, v]) => ['--env', `${k}=${v}`]); const r = await sh('/usr/bin/open', [...(this.over ? ['-g'] : []), '-n', '-a', p, ...env, ...(args.length ? ['--args', ...args] : [])], 20000); if (!r.ok) this.log('could not open it:', r.err); return r.ok; }
  async ask(t, d) {
    const s = this.s; if (t === 'state') return s; if (t === 'tall') { fit(this.win, d); if (this.win && this.win.drawn) this.win.drawn(); return; } if (t === 'log') return this.lines.join('\n'); if (t === 'no') return void setTimeout(() => this.leave(), 20); if (t === 'show') { await this.shell.openPath(/^\/Volumes\//.test(this.here) ? path.dirname(this.here) : path.dirname(s.to)); return true; } if (t !== 'go' || s.at === 'busy') return s;
    this.tell({ at: 'busy' }); if (s.does !== 'open') { const t0 = Date.now(), r = await move({ here: this.here, to: s.to, olds: s.olds, trash: (p) => this.shell.trashItem(p) }); this.log(r.ok ? `moved in ${Date.now() - t0} ms` : `not moved: ${r.err}`); if (!r.ok) return this.tell({ at: 'failed', why: r.why, closed: r.closed }); }
    fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(WAIT, ''); if (!(await this.start(s.does === 'open' ? s.best : s.to))) return this.tell({ at: 'failed', why: 'start' });
    for (const end = Date.now() + this.most; fs.existsSync(WAIT) && !this.gone; await sleep(50)) if (s.at === 'busy' && Date.now() > end) this.tell({ at: 'failed', why: 'start' });  /* it may still come */
    this.tell({ at: 'done' }); setTimeout(() => this.leave(), 60); return s;
  }
  // An update. Until the window of the new one is open the older one lies beside it, and if it does not open, everything goes back to how it was. What went wrong is left as a note for the older one, which tells it to the person.
  async update() {
    const s = this.s, t0 = Date.now(), from = path.dirname(path.dirname(this.here)), kept = path.join(path.dirname(s.to), `.Slipstream-before-${process.pid}.app`), why = (w) => { try { fs.writeFileSync(path.join(from, 'why'), w); } catch (e) { this.log(e.message); } }, running = async (p) => (await sh('/bin/ps', ['-axo', 'comm='], 5000)).out.split('\n').some((l) => l.startsWith(p + '/Contents/MacOS/'));
    if ((await this.idOf(s.to)) !== (await this.idOf(this.here))) { this.log('update: this is another program:', s.to); why('place'); return this.quit(); } const r = await this.moving({ here: this.here, to: s.to, olds: s.olds, kept }); this.log(r.ok ? `update: moved in ${Date.now() - t0} ms` : `update: not moved: ${r.err}`); if (!r.ok) { why(r.why); if (r.closed) await this.start(s.to); return this.quit(); }
    fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(WAIT, ''); const up = await this.start(s.to, ['--updated']); if (up) for (const end = Date.now() + this.most; fs.existsSync(WAIT) && Date.now() < end;) await sleep(50);
    if (!up || (fs.existsSync(WAIT) && !(await running(s.to)))) { this.log('update: the new one does not open, the older one comes back'); await close([s.to]); fs.rmSync(s.to, { recursive: true, force: true }); fs.renameSync(kept, s.to); why('start'); await this.start(s.to); return this.quit(); }
    fs.rmSync(kept, { recursive: true, force: true }); this.tell({ at: 'done' }); setTimeout(() => this.quit(), 60);
  }
  async idOf(a) { const r = await sh('/usr/bin/plutil', ['-extract', 'CFBundleIdentifier', 'raw', '-o', '-', path.join(a, 'Contents/Info.plist')], 5000); return r.ok ? r.out.trim() : ''; }
  moving(o) { return move(o); }
}
module.exports = { needed, over, offer, close, move, Mover, DATA, arrived, bundleOf, canWrite, sh, small, fit, drawn, SHOWN };
