// The code that both helpers share, fed with nonsense while the compiler's own watchman looks on. Needs Apple's compiler, so it runs on Macs only.
const test = require('node:test'), assert = require('node:assert'); const { spawnSync, spawn } = require('child_process'); const fs = require('fs'), os = require('os'), path = require('path');
const here = process.platform === 'darwin' && spawnSync('xcrun', ['--find', 'clang++']).status === 0;
test('broken messages and areas outside the picture: nothing is read or written in the wrong place', { skip: !here && 'only on a Mac with Apple’s compiler', timeout: 120000 }, async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'slip-fuzz-')), exe = path.join(d, 'fuzz'); try {
    const b = spawnSync('xcrun', ['clang++', '-std=c++20', '-O1', '-g', '-fsanitize=address,undefined', '-fno-sanitize-recover=all', path.join(__dirname, '../native/fuzz.cpp'), '-o', exe], { encoding: 'utf8' }); assert.strictEqual(b.status, 0, b.stderr.slice(0, 2000));
    const ms = +process.env.FUZZ || 5000, run = (seed) => new Promise((ok) => { let s = ''; const p = spawn(exe, [String(ms), String(seed)]); for (const x of [p.stdout, p.stderr]) x.on('data', (y) => { s += y; }); p.on('close', (c) => ok([c, s])); }); for (const [c, s] of await Promise.all([1, Date.now() % 1e9].map(run))) assert.strictEqual(c, 0, s.slice(0, 3000));
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
