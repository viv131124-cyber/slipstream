// The door: what runs before anything else when the program starts, before there is a window, a part of the engine or a connection.
// Whoever starts a program hands it words and variables, and the engine inside this one takes a great many of them: a port for remote control, another program in place of a part of it, a false microphone, no walls around its pages, another address for Claude. Somebody else's program could start Slipstream like that and then do whatever Slipstream is allowed to do.
// So the finished program knows the few words of its own. With any other it ends at once, and what could turn it around is taken out of the variables.
// Our own tests need some of them all the same, and they are made with the very package that people get. They bring a letter that is signed with our key (native/permit.js): for this version, for the account of a test machine, for a few hours.
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto'); const MAC = process.platform === 'darwin';
const packed = path.basename(path.dirname(__dirname)) === 'app.asar', app = packed ? require('electron').app : null;  // Electron goes by the name of the program file, and a copy can be given any name

// Everything that begins with - is taken for a switch, on Windows with / as well, and blanks in front of it do not count. So this asks the other way round: what is known, or what can only be a name.
const MINE = [/^--(?:quiet|updated)$/], MINE_MAC = [/^--update-over=\/.+\.app$/, /^--at=-?\d+,-?\d+,\d{3,4}$/, /^-psn_\d+_\d+$/], TESTS = [/^--remote-debugging-port=\d{1,5}$/, /^--remote-allow-origins=\*$/, /^--no-sandbox$/, /^--use-fake-(?:ui|device)-for-media-stream$/, /^--use-file-for-fake-audio-capture=.+$/];
const odd = (words, mac = MAC, tests = false) => words.filter((w) => w !== '' && !/^[\p{L}\p{N}]/u.test(w) && !(mac && w[0] === '/') && ![...MINE, ...(mac ? MINE_MAC : []), ...(tests ? TESTS : [])].some((r) => r.test(w)));
// The library for Claude takes its address and more from ANTHROPIC_..., Node its trust in a server from NODE_..., the engine writes down the secrets of a connection for SSLKEYLOGFILE.
const TURNS = /^(?:ANTHROPIC_|NODE_|ELECTRON_|CHROME_|SSL_CERT_|SSLKEYLOGFILE$|(?:https?|all|no|ftp|socks)_proxy$)/i, OURS = /^SLIP_/i;

function permit(file, { cert, version, name, now = Date.now() }) {
  try { const t = fs.readFileSync(file, 'utf8'), o = JSON.parse(t); if (t.length > 4000 || !crypto.verify('sha256', Buffer.from(o.signed), cert, Buffer.from(o.signature, 'base64'))) return null; const m = JSON.parse(o.signed); return m.app === 'slipstream tests' && [m.versions, m.names].every(Array.isArray) && m.versions.includes(version) && m.names.includes(name) && Number.isSafeInteger(m.until) && m.until > now && m.until < now + 72 * 3600000 ? m : null; } catch { return null; }
}
const p = packed && process.env.SLIP_PERMIT ? permit(process.env.SLIP_PERMIT, { cert: fs.readFileSync(path.join(__dirname, 'release.crt')), version: app.getVersion(), name: os.userInfo().username }) : null;
const may = !packed || !!(p && (p.own || process.env.SLIP_DATA));  // `own`: also with the settings of that account. On a computer that somebody works on, a test has to bring a folder of its own
if (packed) { const no = odd(process.argv.slice(1), MAC, may); if (no.length) { console.error('Slipstream does not know this word: ' + no[0]); app.exit(1); process.kill(process.pid, 'SIGKILL'); } }
if (!may) for (const k of Object.keys(process.env)) if (OURS.test(k)) delete process.env[k];
const env = { ...process.env };  // for the helper: what it opens for the person gets everything that they have set up for their own programs
for (const k of Object.keys(process.env)) if (TURNS.test(k)) delete process.env[k];
module.exports = { packed, may, env, odd, permit };
