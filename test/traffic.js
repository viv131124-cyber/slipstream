// Shared by the two tests that look at the network (test/mac/traffic.js and test/win/traffic.js): where Slipstream may go, and a table of where it went.
// GitHub: is there a new version, and the new version itself. Anthropic: what the AI needs, and only with a key. Port 53: the question which number belongs to a name, as for every program.
const LIST = /^(?:github\.com:443|(?:objects|release-assets)\.githubusercontent\.com:443|api\.anthropic\.com:443|[0-9a-f.:]+:53)$/;
// rows: { at, who, host, ip, port, sent, size }, marks: [[when, what begins then], …]
function table(rows, marks) {
  const m = new Map(); for (const r of rows) { const part = [...marks].reverse().find(([t]) => t <= r.at), k = [part ? part[1] : 'before it starts', r.who, r.port === 53 ? 'asks for the number of a name' : `${r.host}:${r.port}`].join('\t'), x = m.get(k) || { n: 0, out: 0, in: 0 }; x.n++; x[r.sent ? 'out' : 'in'] += r.size; m.set(k, x); }
  const hosts = [...new Set(rows.map((r) => `${r.host}:${r.port}`))].sort(), lines = []; for (const [, n] of marks) { const own = [...m].filter(([k]) => k.split('\t')[0] === n); lines.push(n + ':' + (own.length ? '' : ' nothing')); for (const [k, x] of own) { const [, who, where] = k.split('\t'); lines.push(`   ${where}  by ${who}: ${x.out} bytes out, ${x.in} bytes in`); } } return { hosts, text: lines.join('\n') };
}
module.exports = { LIST, table };
