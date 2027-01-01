// Runs the listener in its own process so that recognition never holds up the rest of the app.
const { Listener } = require('./listener'), { Names, Words, hints } = require('./wake'), { Own } = require('./own'); let L = null, port = null, dir = '', known = null; const q = []; let busy = false;
const out = (m) => process.parentPort.postMessage(m);
const later = [];  /* what the app wants while a reading is under way: done right after it */
function pump() { if (busy) return; busy = true; setImmediate(async () => { try { while (q.length) L.feed(q.shift()); await L.tick(); } catch (e) { out({ type: 'error', message: String(e && e.message || e) }); } busy = false; while (later.length) order(later.shift()); if (q.length) pump(); }); }
function order(d) { if (d.type === 'consume') L.consume(d.t, d.to, d.long); else if (d.type === 'reset') { if (d.line && own.run) return;  /* the other microphone is still on, and somebody may be speaking */ q.length = 0; L.reset(); } else if (d.type === 'wait') { q.length = 0; if (!known || known.of !== d.names) { known = new Names(require('path').join(dir, 'tokens.txt'), d.names); known.of = d.names; } L.wait(known); } else if (d.type === 'talk') { q.length = 0; L.wait(null); } else if (d.type === 'opt') Object.assign(L.o, d.opt); }
let beat = 0;  /* a sign that sound is coming in, also while a long reading holds up everything else. Not needed while it waits for its name: what it reads then is short */
function audio(b) { if (!L || !b) return; if (busy && !L.names && Date.now() - beat > 400) { beat = Date.now(); out({ type: 'sound' }); } q.push(b instanceof Float32Array ? b : new Float32Array(b)); if (q.length > 400) q.splice(0, q.length - 400); pump(); }
// The helper's microphone (own.js). While it is on, nothing else is listened to. `gently`: the browser engine has one open now, so this one ends as soon as nobody is speaking, at the latest after four seconds.
let going = 0; const own = new Own({ put: (x) => { audio(x); if (going && (!L || !L.on || L.silentMs() > 250 || Date.now() - going > 4000)) { going = 0; own.off(); } }, tell: (m) => out({ type: 'own', ...m }) });
process.parentPort.on('message', (e) => {
  const d = e.data; if (e.ports && e.ports[0]) { if (port) port.close(); port = e.ports[0]; port.on('message', (m) => { if (!own.run) audio(m.data); }); port.start(); return; }
  if (d.type === 'own') { if (d.on) { going = 0; own.on(d); } else if (d.gently && own.run && own.run.live) going = Date.now(); else { going = 0; own.off(); } return; }
  if (d.type === 'init') { dir = d.dir; try { const t = Date.now(); L = new Listener(require('sherpa-onnx-node'), d.dir, out, d.opt || {}); L.hot = new Words(require('path').join(dir, 'tokens.txt')).push(hints()); out({ type: 'ready', ms: Date.now() - t, decMs: Math.round(L.decMs) }); } catch (err) { out({ type: 'error', fatal: true, message: String(err && err.message || err) }); } }
  else if (d.type === 'audio') audio(d.pcm); else if (L) { if (busy) later.push(d); else order(d); }
});
