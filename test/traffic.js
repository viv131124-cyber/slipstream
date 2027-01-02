// Shared by the two tests that look at the network (test/mac/traffic.js and test/win/traffic.js): where Slipstream may go, and a table of where it went.
// GitHub: is there a new version, and the new version itself. Anthropic: what the AI needs, and only with a key. Port 53: the question which number belongs to a name, as for every program.
const LIST = /^(?:github\.com:443|(?:objects|release-assets)\.githubusercontent\.com:443|api\.anthropic\.com:443|[0-9a-f.:]+:53)$/;
// The names it may ask a number for. Anything else, like "wpad" (is there a proxy in this network?), gives somebody in the same network a way in.
const NAMES = /^(?:github\.com|(?:objects|release-assets)\.githubusercontent\.com|api\.anthropic\.com)\.?$/i;
// rows: { at, who, host, ip, port, sent, size }, marks: [[when, what begins then], …]
function table(rows, marks) {
  const m = new Map(); for (const r of rows) { const part = [...marks].reverse().find(([t]) => t <= r.at), k = [part ? part[1] : 'before it starts', r.who, r.port === 53 ? 'asks for the number of a name' : `${r.host}:${r.port}`].join('\t'), x = m.get(k) || { n: 0, out: 0, in: 0 }; x.n++; x[r.sent ? 'out' : 'in'] += r.size; m.set(k, x); }
  const hosts = [...new Set(rows.map((r) => `${r.host}:${r.port}`))].sort(), lines = []; for (const [, n] of marks) { const own = [...m].filter(([k]) => k.split('\t')[0] === n); lines.push(n + ':' + (own.length ? '' : ' nothing')); for (const [k, x] of own) { const [, who, where] = k.split('\t'); lines.push(`   ${where}  by ${who}: ${x.out} bytes out, ${x.in} bytes in`); } } return { hosts, text: lines.join('\n'), at: (n) => [...new Set([...m.keys()].map((k) => k.split('\t')).filter((k) => k[0] === n).map((k) => k[2]))], sent: (n) => [...new Set([...m].filter(([k, x]) => k.split('\t')[0] === n && x.out > 0).map(([k]) => k.split('\t')[2]))] };
}
// What has to be true of a whole run: where it went, and when. Gives back what is wrong.
function faults(t, names) {
  const bad = [], off = t.hosts.filter((h) => !LIST.test(h)), odd = [...new Set(names)].filter((n) => !NAMES.test(n)); if (off.length) bad.push('not on the list: ' + off.join(', ')); if (odd.length) bad.push('it asks for the number of ' + odd.join(', '));
  for (const n of ['the installer', 'before "I understand"', 'while it listens', 'it is closed']) { const l = n === 'while it listens' ? t.sent(n) /* GitHub may hang up just then: the question for a new version was a minute ago, and that is 63 bytes to us and none from us */ : t.at(n); if (l.length) bad.push(`${n}: ${l.join(', ')}`); } const idle = t.at('after "I understand", nothing to do').filter((h) => !/^github\.com:443$|githubusercontent\.com:443$|number of a name/.test(h)); if (idle.length) bad.push('with nothing to do: ' + idle.join(', '));
  /* without these two nothing would be proven: the looking itself has to work */ if (!t.at('after "I understand", nothing to do').some((h) => /^github\.com/.test(h))) bad.push('the question for a new version was not seen'); if (!t.at('a key is put in').some((h) => /^api\.anthropic\.com:443$/.test(h))) bad.push('the key was not tried at api.anthropic.com, or that was not seen'); return bad;
}
// For the part in which it listens: a microphone made of a file. 0.8 s of a quiet room, then the words (16 bit, 16 kHz), then 9 s of a quiet room.
function microphone(words, file) {
  const fs = require('fs'), b = fs.readFileSync(words), at = b.indexOf('data') + 8, n = (b.length - at) >> 1, x = new Int16Array(12800 + n + 144000), o = Buffer.alloc(44 + x.length * 2); for (let i = 0; i < x.length; i++) x[i] = (Math.random() - 0.5) * 50; for (let i = 0; i < n; i++) x[12800 + i] += b.readInt16LE(at + i * 2) * 0.8;
  o.write('RIFF', 0); o.writeUInt32LE(36 + x.length * 2, 4); o.write('WAVEfmt ', 8); o.writeUInt32LE(16, 16); o.writeUInt16LE(1, 20); o.writeUInt16LE(1, 22); o.writeUInt32LE(16000, 24); o.writeUInt32LE(32000, 28); o.writeUInt16LE(2, 32); o.writeUInt16LE(16, 34); o.write('data', 36); o.writeUInt32LE(x.length * 2, 40); for (let i = 0; i < x.length; i++) o.writeInt16LE(x[i], 44 + i * 2); fs.writeFileSync(file, o);
}
const SPOKEN = 'open notepad and type hello world', MIC = (file) => ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-audio-capture=${file}%noloop`];
module.exports = { LIST, NAMES, table, faults, microphone, SPOKEN, MIC };
