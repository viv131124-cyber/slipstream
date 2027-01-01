// Moving from the disk image to the Applications folder, with real folders and a real older program that is running. Only on a Mac.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path'), { spawn, execFileSync } = require('child_process'); process.env.TMPDIR = fs.mkdtempSync(path.join(os.tmpdir(), 'slip-tmp-')); process.on('exit', () => fs.rmSync(process.env.TMPDIR, { recursive: true, force: true })); const { needed, offer, close, move, Mover, arrived } = require('../../app/move'); const MAC = process.platform === 'darwin', sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const box = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'slip-move-'))), exe = (a) => path.join(a, 'Contents/MacOS/Slipstream');
const make = (dir, v) => { const a = path.join(dir, 'Slipstream.app'); fs.mkdirSync(path.dirname(exe(a)), { recursive: true }); fs.copyFileSync(waits(), exe(a)); fs.writeFileSync(path.join(a, 'Contents/Info.plist'), `<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>CFBundleShortVersionString</key><string>${v}</string></dict></plist>`); fs.writeFileSync(path.join(a, 'Contents/what.txt'), v); return a; }, what = (a) => fs.readFileSync(path.join(a, 'Contents/what.txt'), 'utf8');

// A program that only waits, and with a word behind it does not want to end. Built here, because macOS does not let copies of its own programs run.
let built = ''; function waits() { if (built) return built; const d = box(), c = path.join(d, 'waits.c'); fs.writeFileSync(c, '#include <signal.h>\n#include <unistd.h>\nint main(int n, char** v) { if (n > 1) signal(SIGTERM, SIG_IGN); alarm(60); write(1, "up", 2); for (;;) pause(); }\n'); execFileSync('/usr/bin/clang', ['-O1', '-o', path.join(d, 'waits'), c]); process.on('exit', () => fs.rmSync(d, { recursive: true, force: true })); return (built = path.join(d, 'waits')); }

// Starts it, and waits until it is really running: macOS looks at a new program before it lets it run.
const run = (a, ...args) => { const p = spawn(exe(a), args, { stdio: ['ignore', 'pipe', 'ignore'] }); return new Promise((ok, no) => { p.stdout.once('data', () => ok(p)); p.once('exit', () => no(new Error('it did not start'))); }); };

test('it only wants to move when it was opened from a disk that cannot be written to, or from where macOS keeps downloads', () => {
  const at = (p, w = false) => needed(p + '/Slipstream.app/Contents/MacOS/Slipstream', () => w); assert.equal(at('/Volumes/Slipstream'), true); assert.equal(at('/Volumes/Slipstream 1'), true); assert.equal(at('/private/var/folders/x/T/AppTranslocation/0A-1/d', true), true);
  for (const p of ['/Applications', '/Users/you/Applications', '/Users/you/Downloads', '/Users/you/dist/mac-arm64']) assert.equal(at(p, true), false, p); assert.equal(at('/Volumes/Work', true), false, 'somebody keeps their programs on another disk'); assert.equal(needed('/Volumes/Tools/electron', () => false), false, 'not a program with a folder of its own');
});

test('what it offers depends on what is there', { skip: !MAC }, async () => {
  const a = box(), b = box(), dirs = [a, b]; try {
    assert.deepEqual(await offer('1.0.0', dirs), { does: 'move', version: '1.0.0', was: '', best: null, olds: [], to: path.join(a, 'Slipstream.app') }); assert.equal((await offer('1.0.0', dirs, (d) => d !== a)).to, path.join(b, 'Slipstream.app'), 'without the rights for everyone it goes to the own Applications folder');
    const o = make(b, '0.9.0'); let r = await offer('1.0.0', dirs); assert.equal(r.does, 'replace'); assert.equal(r.was, '0.9.0'); assert.deepEqual(r.olds, [o]); assert.equal(r.to, path.join(a, 'Slipstream.app')); const n = make(a, '1.2.0'); r = await offer('1.0.0', dirs); assert.equal(r.does, 'open'); assert.equal(r.best, n); assert.equal(r.was, '1.2.0'); make(a, '1.0.0'); r = await offer('1.0.0', dirs); assert.equal(r.does, 'replace', 'the same version again: this copy may still be another one'); assert.equal(r.was, '1.0.0'); assert.equal(r.olds.length, 2);
  } finally { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); }
});

test('an older one that is running is closed and put away, and the new one takes its place', { skip: !MAC }, async () => {
  const from = box(), apps = box(), bin = box(); try {
    const here = make(from, '1.0.0'), old = make(apps, '0.9.0'); fs.symlinkSync('MacOS', path.join(here, 'Contents/link')); for (const f of [here, exe(here)]) execFileSync('xattr', ['-w', 'com.apple.quarantine', '0081;0;Safari;', f]); const p = await run(old); let ended = null; p.on('exit', (_c, s) => { ended = s; }); await sleep(60); assert.equal(ended, null);
    const seen = [], r = await move({ here, to: old, olds: [old], trash: async (x) => { seen.push(what(x), ended); fs.renameSync(x, path.join(bin, 'Slipstream.app')); } }); assert.deepEqual(r, { ok: true, closed: true }); assert.deepEqual(seen, ['0.9.0', 'SIGTERM'], 'it is closed before it is put away'); assert.equal(what(old), '1.0.0'); assert.equal(what(path.join(bin, 'Slipstream.app')), '0.9.0'); assert.equal(fs.readlinkSync(path.join(old, 'Contents/link')), 'MacOS'); assert.equal(execFileSync('xattr', ['-r', old], { encoding: 'utf8' }).includes('quarantine'), false); assert.deepEqual(fs.readdirSync(apps), ['Slipstream.app'], 'nothing else is left lying there');
  } finally { for (const d of [from, apps, bin]) fs.rmSync(d, { recursive: true, force: true }); }
});

test('one that does not want to end is ended, and other programs are left alone', { skip: !MAC }, async () => {
  const apps = box(), other = box(); try {
    const old = make(apps, '0.9.0'), not = make(other, '0.9.0'); const [stubborn, else_] = await Promise.all([run(old, 'stubborn'), run(not)]); let how = null, gone = null; stubborn.on('exit', (_c, s) => { how = s; }); else_.on('exit', (_c, s) => { gone = s; });
    const t = Date.now(); assert.equal(await close([old], undefined, 900), true); assert.ok(Date.now() - t >= 850); await sleep(60); assert.equal(how, 'SIGKILL'); assert.equal(gone, null, 'a program from another folder is not ours to close'); else_.kill();
  } finally { for (const d of [apps, other]) fs.rmSync(d, { recursive: true, force: true }); }
});

test('when it does not work, the older one stays as long as possible, and nothing half is left', { skip: !MAC }, async () => {
  const from = box(), apps = box(); try {
    const here = make(from, '1.0.0'), old = make(apps, '0.9.0'), base = { here, to: old, olds: [old] }; let closed = 0; const closing = async () => { closed++; };
    let r = await move({ ...base, closing, trash: async () => assert.fail('nothing is put away'), run: async () => ({ ok: false, err: 'ditto: /x: No space left on device' }) }); assert.deepEqual([r.ok, r.why, r.closed, closed], [false, 'room', false, 0]); assert.equal(what(old), '0.9.0');
    r = await move({ ...base, closing, trash: async () => { throw new Error('you don’t have permission'); } }); assert.deepEqual([r.ok, r.why, r.closed, closed], [false, 'place', true, 1]); assert.equal(what(old), '0.9.0'); assert.deepEqual(fs.readdirSync(apps), ['Slipstream.app']);
  } finally { for (const d of [from, apps]) fs.rmSync(d, { recursive: true, force: true }); }
});

test('the small window stays until the window of the new one is open', async () => {
  const begin = (start, most = 5000) => { const left = [], m = new Mover({ app: { exit: () => left.push(Date.now()) }, shell: {}, log() {}, lines: [], most }); m.s = { at: 'ask', does: 'open', best: '/x', to: '/x', version: '1.0.0', was: '1.0.1' }; m.start = start; return { m, left }; };
  let { m, left } = begin(async () => { setTimeout(arrived, 400); return true; }), t = Date.now(); const go = m.ask('go'); await sleep(250); assert.equal(m.s.at, 'busy'); m.leave(); assert.equal(left.length, 0, 'it does not go away in the middle of it'); await go; await sleep(120); assert.equal(left.length, 1); assert.ok(left[0] - t >= 400);
  ({ m, left } = begin(async () => true, 200)); const late = m.ask('go'); await sleep(420); assert.deepEqual([m.s.at, m.s.why, left.length], ['failed', 'start', 0], 'it says that nothing has come'); arrived(); await late; await sleep(120); assert.equal(left.length, 1, 'it comes after all: then the small window goes');
  ({ m, left } = begin(async () => true, 100)); m.ask('go'); await sleep(260); assert.equal(m.s.at, 'failed'); m.leave(); await sleep(120); assert.equal(left.length, 1, 'closed by the person'); ({ m, left } = begin(async () => false)); await m.ask('go'); assert.deepEqual([m.s.at, m.s.why], ['failed', 'start']);
});

// An update: the new version lies in a disk image that the older one has fetched, and was told which copy it takes the place of.
const info = (a) => fs.writeFileSync(path.join(a, 'Contents/Info.plist'), fs.readFileSync(path.join(a, 'Contents/Info.plist'), 'utf8').replace('<dict>', '<dict><key>CFBundleIdentifier</key><string>site.sideways.slipstream</string>'));
async function updating({ start, moving, other }) {
  const from = box(), apps = box(), disk = path.join(from, 'disk-x'); fs.mkdirSync(disk); const here = make(disk, '1.1.0'), old = make(apps, '1.0.0'); info(here); if (!other) info(old); const p = await run(old); let ended = null; p.on('exit', (_c, s) => { ended = s; }); const left = [], started = [], m = new Mover({ app: { exit: () => left.push(Date.now()), getVersion: () => '1.1.0' }, shell: {}, log() {}, lines: [], most: 900, over: old }); m.here = here; m.s = { at: 'busy', does: 'update', version: '1.1.0', was: '1.0.0', olds: [old], to: old }; if (moving) m.moving = (o) => moving(o); m.start = async (a, more = []) => { started.push([what(a), more.join()]); return start ? start(a, started.length) : true; };
  await m.update(); await sleep(120); const note = (() => { try { return fs.readFileSync(path.join(from, 'why'), 'utf8'); } catch { return ''; } })(), r = { now: fs.existsSync(old) ? what(old) : 'nothing', note, started, left: left.length, ended, files: fs.readdirSync(apps), close: () => { p.kill(); for (const d of [from, apps]) fs.rmSync(d, { recursive: true, force: true }); } }; return r;
}
test('an update takes the place of the one that runs, without asking, and nothing of the older one stays', { skip: !MAC }, async () => {
  let aside = ''; const r = await updating({ start: async (a) => { aside = fs.readdirSync(path.dirname(a)).sort().join(); setTimeout(arrived, 300); return true; } }); try { assert.deepEqual([r.now, r.note, r.ended, r.left], ['1.1.0', '', 'SIGTERM', 1]); assert.deepEqual(r.started, [['1.1.0', '--updated']]); assert.match(aside, /^\.Slipstream-before-\d+\.app,Slipstream\.app$/, 'until the new one is open the older one lies beside it'); assert.deepEqual(r.files, ['Slipstream.app']); } finally { r.close(); }
});
test('when the new one does not open, the older one comes back and is opened again', { skip: !MAC }, async () => {
  let r = await updating({ start: async () => true }); try { assert.deepEqual([r.now, r.note, r.left], ['1.0.0', 'start', 1], 'it was started, but it does not run and has no window'); assert.deepEqual(r.started, [['1.1.0', '--updated'], ['1.0.0', '']]); assert.deepEqual(r.files, ['Slipstream.app']); } finally { r.close(); }
  r = await updating({ start: async (_a, k) => k > 1 }); try { assert.deepEqual([r.now, r.note], ['1.0.0', 'start'], 'macOS does not start it at all'); } finally { r.close(); }
  let slow; r = await updating({ start: async (a) => { slow = await run(a); return true; } }); try { assert.deepEqual([r.now, r.note, r.files.join()], ['1.1.0', '', 'Slipstream.app'], 'it runs, only its window takes long: it stays'); } finally { slow.kill(); r.close(); }
});
test('when there is no room, or macOS does not allow it, the older one goes on', { skip: !MAC }, async () => {
  let r = await updating({ moving: (o) => move({ ...o, run: async () => ({ ok: false, err: 'ditto: No space left on device' }) }) }); try { assert.deepEqual([r.now, r.note, r.ended, r.left, r.started.length], ['1.0.0', 'room', null, 1, 0], 'it has not even been closed'); } finally { r.close(); }
  const real = fs.renameSync; let no = 0; fs.renameSync = (a, b) => { if (/Slipstream-before/.test(b)) { no++; throw Object.assign(new Error('EPERM: operation not permitted'), { code: 'EPERM' }); } return real(a, b); }; try { r = await updating({}); } finally { fs.renameSync = real; } try { assert.equal(no, 1); assert.deepEqual([r.now, r.note, r.ended], ['1.0.0', 'place', 'SIGTERM']); assert.deepEqual(r.started, [['1.0.0', '']], 'it is opened again'); assert.deepEqual(r.files, ['Slipstream.app']); } finally { r.close(); }
  let n = 0; fs.renameSync = (a, b) => { if (/\.Slipstream-\d+\.app$/.test(a) && !n++) throw Object.assign(new Error('EPERM'), { code: 'EPERM' }); return real(a, b); }; try { r = await updating({}); } finally { fs.renameSync = real; } try { assert.deepEqual([r.now, r.note, r.files.join()], ['1.0.0', 'place', 'Slipstream.app'], 'the older one was aside already: it goes back'); } finally { r.close(); }
});
test('it never takes the place of another program', { skip: !MAC }, async () => { const r = await updating({ other: true }); try { assert.deepEqual([r.now, r.note, r.ended, r.left, r.started.length], ['1.0.0', 'place', null, 1, 0]); } finally { r.close(); } const { over } = require('../../app/move'); assert.equal(over(['x', '--update-over=/Applications/Slipstream.app']), '/Applications/Slipstream.app'); for (const a of ['', 'Slipstream.app', '/Applications/Slipstream', '/etc']) assert.equal(over(['--update-over=' + a]), '', a); });
