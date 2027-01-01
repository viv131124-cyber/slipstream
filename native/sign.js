// The key that signs new versions. It lies next to the project, in a folder of its own, and never in it: ../slipstream-release-key, or wherever SLIP_KEYS says. Its public half is app/release.crt.
// On a Mac everything is signed with it, so that macOS takes a new version for the same program: what the person has allowed it stays allowed. Without that key the program is signed for this computer only.
// One thing is left as it is: the small program that keeps the Claude key (keeper.js). macOS hands the key only to that very file, so signing it anew would make every Mac ask for its password.
const { execFileSync } = require('child_process'); const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto'); const ROOT = path.join(__dirname, '..'), KEYS = process.env.SLIP_KEYS || path.join(ROOT, '../slipstream-release-key'), KEY = path.join(KEYS, 'slipstream.key'), OURS = path.join(ROOT, 'app/release.crt');
const run = (c, ...a) => execFileSync(c, a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }), has = () => fs.existsSync(KEY), der = (f) => new crypto.X509Certificate(fs.readFileSync(f)).raw;
function key() { const k = crypto.createPrivateKey(fs.readFileSync(KEY)), c = new crypto.X509Certificate(fs.readFileSync(OURS)); if (!c.checkPrivateKey(k)) throw new Error('the key next to the project does not belong to app/release.crt: installed copies would not accept what it signs'); return k; }

// `use` gets the words for codesign. The key is only ever in a keychain of its own, which is gone again at the end; the person's own keychain is not touched.
function identity(use) {
  if (!has()) return use(['--sign', '-'], false); key(); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'slip-sign-')), kc = path.join(dir, 'sign.keychain-db'), pw = crypto.randomBytes(24).toString('hex');
  try { run('security', 'create-keychain', '-p', pw, kc); run('security', 'unlock-keychain', '-p', pw, kc); run('security', 'set-keychain-settings', kc); run('security', 'import', KEY, '-k', kc, '-T', '/usr/bin/codesign'); run('security', 'import', OURS, '-k', kc); run('security', 'set-key-partition-list', '-S', 'apple-tool:,apple:', '-s', '-k', pw, kc); return use(['--sign', crypto.createHash('sha1').update(der(OURS)).digest('hex').toUpperCase(), '--keychain', kc, '--timestamp=none'], true); }
  finally { try { run('security', 'delete-keychain', kc); } catch {} fs.rmSync(dir, { recursive: true, force: true }); }
}
const app = (APP, ID = 'site.sideways.slipstream') => identity((who, ours) => { run('xattr', '-cr', APP); run('codesign', '--force', ...who, '--identifier', ID + '.helper', path.join(APP, 'Contents/Resources/native/bin/slipstream-helper')); run('codesign', '--force', '--deep', ...who, APP); if (!fs.readFileSync(path.join(APP, 'Contents/Resources/native/bin/slipstream-keeper')).equals(fs.readFileSync(path.join(ROOT, 'native/mac/keeper')))) throw new Error('signing has changed the program that keeps the key'); run('codesign', '--verify', '--deep', '--strict', ...(ours ? ['-R', `=identifier "${ID}" and certificate leaf = H"${crypto.createHash('sha1').update(der(OURS)).digest('hex')}"`] : []), APP); return ours; });

// What installed copies read to find out about a new version: see open() in app/update.js.
const letter = (what) => { const signed = JSON.stringify(what); return JSON.stringify({ signed, signature: crypto.sign('sha256', Buffer.from(signed), key()).toString('base64') }, null, 1) + '\n'; };
module.exports = { has, key, identity, app, letter };
