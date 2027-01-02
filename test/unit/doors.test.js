// The door of the program (app/doors.js): who starts it, with which words, and what is in the variables.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto'), { spawnSync } = require('child_process');
const { odd, permit } = require('../../app/doors'), none = (w, mac, tests) => assert.deepEqual(odd(w, mac, tests), [], w.join(' ')), stop = (w, mac, tests) => assert.equal(odd(w, mac, tests).length, w.length, w.join(' '));

test('the program knows its own words, and nothing else gets in', () => {
  for (const mac of [true, false]) { none(['--quiet'], mac); none(['--updated'], mac); none([''], mac); none(['C:\\Users\\me\\a file.txt'], mac); none(['öffnen'], mac);
    for (const w of ['--remote-debugging-port=9222', '-remote-debugging-port=9222', ' --remote-debugging-port=9222', '\u0085--remote-debugging-port=9222', '\u00a0-no-sandbox', '--remote-debugging-pipe', '--no-sandbox', '--gpu-launcher=x', '--renderer-cmd-prefix=x', '--utility-cmd-prefix=x', '--js-flags=--expose-gc', '--inspect', '--inspect-brk=0', '-e', '-r', '--require', '--use-fake-ui-for-media-stream', '--use-file-for-fake-audio-capture=/x.wav', '--proxy-server=1.2.3.4:80', '--host-resolver-rules=MAP * 1.2.3.4', '--ignore-certificate-errors', '--load-extension=/x', '--user-data-dir=/x', '--type=utility', '--log-net-log=/x', '--ssl-key-log-file=/x', '--', '-', '--quiet=1', '--quiet --no-sandbox', '--QUIET', '--permit=x', '"--no-sandbox"', '*']) stop([w], mac);
  }
  none(['--update-over=/Applications/Slipstream.app', '--at=-10,20,450', '/Users/me/a.txt', '-psn_0_12345'], true); stop(['--update-over=relative.app', '--update-over=/Applications', '--at=1,2', '--at=1,2,300 --no-sandbox'], true); stop(['--update-over=/Applications/Slipstream.app', '--at=-10,20,450', '/no-sandbox', '/remote-debugging-port=1', '-psn_0_12345'], false);
  assert.deepEqual(odd(['--quiet', '--no-sandbox', 'x', '--inspect'], false), ['--no-sandbox', '--inspect']);
});
test('a test gets in with a few words more, and only these', () => { none(['--remote-debugging-port=0', '--remote-allow-origins=*', '--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--use-file-for-fake-audio-capture=/tmp/a b.wav%noloop'], true, true); stop(['--remote-debugging-pipe', '--gpu-launcher=x', '--inspect', '--remote-allow-origins=https://a.b', '--remote-debugging-port=99999999', '--js-flags=x'], false, true); });

test('the letter for tests: signed by us, for this version, this account and a few hours', () => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }), other = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'slip-doors-')), f = path.join(dir, 'permit.json'), H = 3600000, now = 1.8e12;
  const write = (m, k = privateKey, change = (x) => x) => { const signed = JSON.stringify(m); fs.writeFileSync(f, JSON.stringify({ signed: change(signed), signature: crypto.sign('sha256', Buffer.from(signed), k).toString('base64') })); }, ask = (o = {}) => permit(f, { cert: publicKey, version: '1.1.1', name: 'runner', now, ...o }), good = { app: 'slipstream tests', versions: ['1.1.1'], names: ['runner'], own: true, until: now + H };
  write(good); assert.ok(ask()); assert.equal(ask({ version: '1.1.2' }), null); assert.equal(ask({ name: 'somebody' }), null); assert.equal(ask({ now: now + H }), null, 'too late'); assert.equal(ask({ now: now - 80 * H }), null, 'longer than it may be');
  write(good, other.privateKey); assert.equal(ask(), null, 'somebody else'); write(good, privateKey, (s) => s.replace('runner', 'sombdy')); assert.equal(ask({ name: 'sombdy' }), null, 'changed'); write({ ...good, app: 'slipstream' }); assert.equal(ask(), null, 'a letter about a new version'); write({ ...good, until: String(now + H) }); assert.equal(ask(), null);
  fs.writeFileSync(f, 'x'); assert.equal(ask(), null); assert.equal(ask.call(null, {}) && 1, null); fs.rmSync(f); assert.equal(ask(), null, 'not there'); assert.equal(permit(undefined, {}), null);
  // and the other way round: such a letter never counts as a new version
  const { open } = require('../../app/update'); write(good); assert.throws(() => open(fs.readFileSync(f, 'utf8'), publicKey), /not about a version/); fs.rmSync(dir, { recursive: true });
});

test('variables that could turn the program around are gone, and the helper still gets those of the person', () => {
  const r = spawnSync(process.execPath, ['-e', `const d = require(${JSON.stringify(path.join(__dirname, '../../app/doors.js'))}); console.log(JSON.stringify({ now: Object.keys(process.env).filter((k) => /^(anth|node_|elec|ssl|http|no_p|keep)/i.test(k)).sort(), env: d.env.ANTHROPIC_BASE_URL + ' ' + d.env.KEEP_ME, packed: d.packed }))`], { encoding: 'utf8', env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot || '', ANTHROPIC_BASE_URL: 'http://1.2.3.4', ANTHROPIC_CUSTOM_HEADERS: 'a: b', NODE_TLS_REJECT_UNAUTHORIZED: '0', NODE_DEBUG: '', ELECTRON_RUN_AS_NODE: '', SSLKEYLOGFILE: '/x', https_proxy: 'http://1.2.3.4', NO_PROXY: '*', KEEP_ME: 'yes' } });
  assert.deepEqual(JSON.parse(r.stdout), { now: ['KEEP_ME'], env: 'http://1.2.3.4 yes', packed: false }, r.stderr);
});
test('the key and the pictures go to Anthropic, whatever the variables say, and only over a connection that can be trusted', () => {
  process.env.ANTHROPIC_BASE_URL = 'http://127.0.0.1:1'; process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'; try { const { Brain } = require('../../app/core/brain'), b = new Brain({ apiKey: 'sk-ant-test' }); assert.equal(b.client.baseURL, 'https://api.anthropic.com'); assert.equal(new Brain({ apiKey: 'sk-ant-test', baseURL: 'http://127.0.0.1:2' }).client.baseURL, 'http://127.0.0.1:2'); assert.equal(b.client.logLevel, 'off'); } finally { delete process.env.ANTHROPIC_BASE_URL; delete process.env.NODE_TLS_REJECT_UNAUTHORIZED; }
});
