// How long one reading of speech takes on this machine: with more threads, and with the two readings of a short word after each other or at the same time.
// Run: node test/win/ear.js [wav]     Without a file it uses the voice that comes with Windows.
const fs = require('fs'), path = require('path'), os = require('os'); const { med, until } = require('./lib'); void until; const { Listener, RATE } = require('../../app/ear/listener');
(async () => {
  let file = process.argv[2]; if (!file) { const { Person } = require('./person'); const me = new Person(); await me.start(); file = path.join(os.tmpdir(), 'ear.wav'); await me.voice('open notepad and type hello world from the bar', file); me.stop(); }
  const sherpa = require('sherpa-onnx-node'), w = sherpa.readWave(file).samples; let a = 0; while (Math.abs(w[a]) < 0.01) a++; const cut = (s) => { const n = Math.round(s * RATE), x = new Float32Array(n); x.set(w.subarray(a, a + Math.min(n, w.length - a))); return x; };
  const clips = { '0.5 s': cut(0.5), '1.0 s': cut(1), '2.5 s': cut(2.5) }; const c = os.cpus(); console.log(`${c.length} processors, ${c[0].model.trim()}`); const rows = [];
  for (const threads of [1, 2, 3, 4]) {
    const L = new Listener(sherpa, path.join(__dirname, '../../models/ear'), () => {}, { threads }); const row = { threads }; const st = (x) => { const s = L.rec.createStream(); s.acceptWaveform({ samples: x, sampleRate: RATE }); return s; };
    for (const [k, x] of Object.entries(clips)) { const t = []; for (let i = 0; i < 14; i++) t.push(L.decodeRaw(x).ms); row[k] = +med(t).toFixed(1); }
    const x = clips['0.5 s'], y = clips['1.0 s'], one = [], both = []; for (let i = 0; i < 14; i++) { let t = performance.now(); L.rec.decode(st(x)); L.rec.decode(st(y)); one.push(performance.now() - t); t = performance.now(); await Promise.all([L.rec.decodeAsync(st(x)), L.rec.decodeAsync(st(y))]); both.push(performance.now() - t); } row['two in a row'] = +med(one).toFixed(1); row['two at once'] = +med(both).toFixed(1); rows.push(row); console.log(JSON.stringify(row));
  }
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### listening: ${c.length} × ${c[0].model.trim()}\n\n|${Object.keys(rows[0]).join('|')}|\n|${Object.keys(rows[0]).map(() => '-').join('|')}|\n${rows.map((r) => `|${Object.values(r).join('|')}|`).join('\n')}\n`); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
