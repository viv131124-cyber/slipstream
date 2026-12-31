// Same measurement as asr-bench.js, for full-context models that re-read the whole growing clip every `hop` ms.
// Usage: node asr-redecode.js <model dir> <wav dir> <phrases.tsv> [hopMs] [threads]
const fs = require('fs'), path = require('path'); const sherpa = require('sherpa-onnx-node');
const [dir, wavs, tsv, hopMs = '80', threads = '2'] = process.argv.slice(2); const p = (f) => path.join(dir, f); const has = (f) => fs.existsSync(p(f));
const pick = (n) => [`${n}.int4.onnx`, `${n}.int8.onnx`, `${n}.onnx`].find(has); const modelConfig = { tokens: p('tokens.txt'), numThreads: +threads, provider: 'cpu', debug: 0 };
if (has('decoder_model_merged.ort')) modelConfig.moonshine = { encoder: p('encoder_model.ort'), mergedDecoder: p('decoder_model_merged.ort') };
else if (pick('encoder')) { modelConfig.transducer = { encoder: p(pick('encoder')), decoder: p(pick('decoder')), joiner: p(pick('joiner')) }; modelConfig.modelType = 'nemo_transducer'; }
else modelConfig.nemoCtc = { model: p(pick('model')) };
const t0 = performance.now(); const rec = new sherpa.OfflineRecognizer({ featConfig: { sampleRate: 16000, featureDim: 80 }, modelConfig, decodingMethod: 'greedy_search' }); const load = performance.now() - t0;
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim(); const same = (a, b) => norm(a).replace(/ /g, '') === norm(b).replace(/ /g, '');
const wer = (h, r) => { h = norm(h).split(' ').filter(Boolean); r = norm(r).split(' '); const d = Array.from({ length: h.length + 1 }, (_, i) => [i]); for (let j = 0; j <= r.length; j++) d[0][j] = j; for (let i = 1; i <= h.length; i++) for (let j = 1; j <= r.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (h[i - 1] === r[j - 1] ? 0 : 1)); return [d[h.length][r.length], r.length]; };
const phrases = Object.fromEntries(fs.readFileSync(tsv, 'utf8').trim().split('\n').map((l) => l.split('\t'))); const run = (x) => { const st = rec.createStream(); st.acceptWaveform({ samples: x, sampleRate: 16000 }); const c = performance.now(); rec.decode(st); return [rec.getResult(st).text, performance.now() - c]; };
run(new Float32Array(16000)); const rows = []; let err = 0, words = 0; const dts = [];
for (const f of fs.readdirSync(wavs).filter((x) => x.endsWith('.wav'))) {
  const m = f.match(/^(.*)-([a-z]+)\.wav$/); const want = phrases[m[2]]; const w = sherpa.readWave(path.join(wavs, f)); const s = w.samples; let a = 0, b = s.length - 1; while (a < s.length && Math.abs(s[a]) < 0.01) a++; while (b > 0 && Math.abs(s[b]) < 0.01) b--;
  const pre = 3200, tail = 9600, len = b - a; const x = new Float32Array(pre + len + tail); x.set(s.subarray(a, b), pre); const end = (pre + len) / 16, start = pre / 16; const hop = 16 * +hopMs; let full = null, first = null, text = ''; const trail = [];
  for (let n = pre + hop * 2; n <= x.length; n += hop) { const [t, dt] = run(x.slice(0, n)); dts.push(dt); const at = n / 16 + dt; if (norm(t) && first === null) first = at - start; if (same(t, want)) { if (full === null) full = at - end; } else full = null; if (norm(t) !== norm(text)) trail.push(Math.round(n / 16 - end) + ':' + norm(t)); text = t; }
  const [e, r] = wer(text, want); err += e; words += r; rows.push({ v: m[1], want, got: text.trim(), first, full, ok: same(text, want), trail });
}
const q = (a, k) => { a = a.filter((x) => x !== null).sort((x, y) => x - y); return a.length ? Math.round(a[Math.min(a.length - 1, Math.floor(a.length * k))]) : null; }; const ok = rows.filter((r) => r.ok), one = ok.filter((r) => !r.want.includes(' '));
console.log(JSON.stringify({ model: path.basename(dir), hopMs: +hopMs, threads: +threads, loadMs: Math.round(load), exact: `${ok.length}/${rows.length}`, werPct: +(100 * err / words).toFixed(1), firstTextAfterStart_med: q(rows.map((r) => r.first), 0.5), fullAfterEnd_med: q(ok.map((r) => r.full), 0.5), fullAfterEnd_p90: q(ok.map((r) => r.full), 0.9), oneWordAfterEnd_med: q(one.map((r) => r.full), 0.5), decodeMs_med: q(dts, 0.5), decodeMs_p90: q(dts, 0.9) }));
if (process.env.V) for (const r of rows.filter((r) => !r.ok)) console.log('  MISS', r.v, '|', r.want, '|', r.got); if (process.env.T) for (const r of rows.filter((r) => r.want.split(' ').length < 4)) console.log('  ', r.v, r.want, '=>', r.trail.join(' > '));
