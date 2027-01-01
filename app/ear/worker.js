// Runs the listener in its own process so that recognition never holds up the rest of the app.
const { Listener } = require('./listener'), { Names, Words, hints } = require('./wake'); let L = null, port = null, dir = '', known = null; const q = []; let busy = false;
const out = (m) => process.parentPort.postMessage(m);
const later = [];  /* what the app wants while a reading is under way: done right after it */
function pump() { if (busy) return; busy = true; setImmediate(async () => { try { while (q.length) L.feed(q.shift()); await L.tick(); } catch (e) { out({ type: 'error', message: String(e && e.message || e) }); } busy = false; while (later.length) order(later.shift()); if (q.length) pump(); }); }
function order(d) { if (d.type === 'consume') L.consume(d.t, d.to); else if (d.type === 'reset') { q.length = 0; L.reset(); } else if (d.type === 'wait') { q.length = 0; if (!known || known.of !== d.names) { known = new Names(require('path').join(dir, 'tokens.txt'), d.names); known.of = d.names; } L.wait(known); } else if (d.type === 'talk') { q.length = 0; L.wait(null); } else if (d.type === 'opt') Object.assign(L.o, d.opt); }
function audio(b) { if (!L || !b) return; q.push(b instanceof Float32Array ? b : new Float32Array(b)); if (q.length > 400) q.splice(0, q.length - 400); pump(); }
process.parentPort.on('message', (e) => {
  const d = e.data; if (e.ports && e.ports[0]) { if (port) port.close(); port = e.ports[0]; port.on('message', (m) => audio(m.data)); port.start(); return; }
  if (d.type === 'init') { dir = d.dir; try { const t = Date.now(); L = new Listener(require('sherpa-onnx-node'), d.dir, out, d.opt || {}); L.hot = new Words(require('path').join(dir, 'tokens.txt')).push(hints()); out({ type: 'ready', ms: Date.now() - t, decMs: Math.round(L.decMs) }); } catch (err) { out({ type: 'error', fatal: true, message: String(err && err.message || err) }); } }
  else if (d.type === 'audio') audio(d.pcm); else if (L) { if (busy) later.push(d); else order(d); }
});
