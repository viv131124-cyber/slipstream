// Speed + accuracy of one streaming speech model on short commands. Usage: node asr-bench.js <model dir> <wav dir> <phrases.tsv> [chunkMs] [threads]
// "seen" = audio time at which the partial text first contains the whole phrase, measured from when the speech ends (negative = before the person stopped).
const fs = require('fs'), path = require('path'); const sherpa = require('sherpa-onnx-node');
const [dir, wavs, tsv, chunkMs = '20', threads = '2'] = process.argv.slice(2); const has = (f) => fs.existsSync(path.join(dir, f)); const p = (f) => path.join(dir, f);
const pick = (n) => [`${n}.int8.onnx`, `${n}.onnx`].find(has);
const modelConfig = { tokens: p('tokens.txt'), numThreads: +threads, provider: 'cpu', debug: 0 };
if (pick('encoder')) modelConfig.transducer = { encoder: p(pick('encoder')), decoder: p(pick('decoder')), joiner: p(pick('joiner')) }; else modelConfig.nemoCtc = { model: p(pick('model')) };
const t0 = performance.now(); const rec = new sherpa.OnlineRecognizer({ featConfig: { sampleRate: 16000, featureDim: 80 }, modelConfig, decodingMethod: 'greedy_search', enableEndpoint: 0 }); const load = performance.now() - t0;
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();
const num = { ok: 'okay' }; const same = (a, b) => norm(a).replace(/ /g, '') === norm(b).replace(/ /g, '');
const wer = (h, r) => { h = norm(h).split(' ').filter(Boolean); r = norm(r).split(' '); const d = Array.from({ length: h.length + 1 }, (_, i) => [i]); for (let j = 0; j <= r.length; j++) d[0][j] = j; for (let i = 1; i <= h.length; i++) for (let j = 1; j <= r.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (h[i - 1] === r[j - 1] ? 0 : 1)); return [d[h.length][r.length], r.length]; };
const phrases = Object.fromEntries(fs.readFileSync(tsv, 'utf8').trim().split('\n').map((l) => l.split('\t')));
const rows = []; let err = 0, words = 0, cpu = 0, audio = 0, worst = 0;
for (const f of fs.readdirSync(wavs).filter((x) => x.endsWith('.wav'))) {
  const m = f.match(/^(.*)-([a-z]+)\.wav$/); const want = phrases[m[2]]; const w = sherpa.readWave(path.join(wavs, f)); let s = w.samples; if (w.sampleRate !== 16000) throw new Error('rate ' + w.sampleRate);
  let a = 0, b = s.length - 1; while (a < s.length && Math.abs(s[a]) < 0.01) a++; while (b > 0 && Math.abs(s[b]) < 0.01) b--; const lead = 8000, tail = 24000; const x = new Float32Array(lead + (b - a) + tail); x.set(s.subarray(a, b), lead);
  const start = lead / 16, end = (lead + b - a) / 16; const st = rec.createStream(); const n = Math.round(16 * +chunkMs); let first = null, full = null, text = '';
  for (let i = 0; i < x.length; i += n) { const c = performance.now(); st.acceptWaveform({ samples: x.slice(i, i + n), sampleRate: 16000 }); while (rec.isReady(st)) rec.decode(st); const dt = performance.now() - c; cpu += dt; worst = Math.max(worst, dt); const t = rec.getResult(st).text; if (t !== text) { text = t; const at = (i + n) / 16 + dt; if (first === null && t.trim()) first = at - start; if (same(t, want)) { if (full === null) full = at - end; } else full = null; } }
  audio += x.length / 16; const [e, r] = wer(text, want); err += e; words += r; rows.push({ v: m[1], id: m[2], want, got: text.trim(), first, full, ok: same(text, want) });
}
const med = (a) => { a = a.filter((x) => x !== null).sort((x, y) => x - y); return a.length ? Math.round(a[a.length >> 1]) : null; }; const p90 = (a) => { a = a.filter((x) => x !== null).sort((x, y) => x - y); return a.length ? Math.round(a[Math.floor(a.length * 0.9)]) : null; };
const ok = rows.filter((r) => r.ok); const one = ok.filter((r) => !r.want.includes(' '));
console.log(JSON.stringify({ model: path.basename(dir), chunkMs: +chunkMs, loadMs: Math.round(load), exact: `${ok.length}/${rows.length}`, werPct: +(100 * err / words).toFixed(1), firstWordAfterStart_med: med(rows.map((r) => r.first)), fullAfterEnd_med: med(ok.map((r) => r.full)), fullAfterEnd_p90: p90(ok.map((r) => r.full)), oneWordAfterEnd_med: med(one.map((r) => r.full)), realtimeFactor: +(cpu / audio).toFixed(3), worstChunkMs: Math.round(worst) }));
if (process.env.V) for (const r of rows.filter((r) => !r.ok)) console.log('  MISS', r.v, '|', r.want, '|', r.got);
