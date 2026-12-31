// A stand-in for the Claude API with a chosen delay, so that the app's own overhead can be measured and its behaviour tested without spending anything.
const http = require('http');
function mock({ first = 500, perToken = 6, script, port = 0 }) {
  const reqs = []; const srv = http.createServer((q, s) => {
    if (q.method === 'GET') { s.setHeader('content-type', 'application/json'); return s.end(JSON.stringify({ id: 'claude-haiku-5-5', type: 'model', display_name: 'mock', created_at: '2026-01-01T00:00:00Z' })); }
    let b = ''; q.on('data', (d) => { b += d; }); q.on('end', async () => {
      const j = JSON.parse(b); const r = { t: performance.now(), body: j, bytes: b.length, aborted: false }; reqs.push(r); let gone = false; s.on('close', () => { if (!s.writableEnded) { gone = true; r.aborted = true; } }); const last = j.messages[j.messages.length - 1]; const text = last.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n'); const said = (text.match(/<person>([\s\S]*?)<\/person>/) || [])[1] || ''; let out = script({ text, said, n: reqs.length, messages: j.messages, body: j }); if (out && out.hang) return; const cut = out && out.cut; if (cut) out = out.text;  /* hang: never answers; cut: the connection breaks after that many pieces */
      if (out && out.status) { s.statusCode = out.status; s.setHeader('content-type', 'application/json'); return s.end(JSON.stringify({ type: 'error', error: { type: out.type || 'api_error', message: out.message || 'mock error' } })); }
      const ev = (type, d) => { if (!gone) s.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...d })}\n\n`); }; s.setHeader('content-type', 'text/event-stream'); s.setHeader('cache-control', 'no-cache'); await new Promise((k) => setTimeout(k, typeof first === 'function' ? first() : first));
      ev('message_start', { message: { id: 'msg_' + reqs.length, type: 'message', role: 'assistant', model: j.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 100, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } }); ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
      const tk = (out || 'done').match(/\s?[^\s]{1,5}|\s/g) || []; let k = 0; for (const t of tk) { if (gone) return; if (cut && ++k > cut) return s.destroy(); ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text: t } }); await new Promise((k) => setTimeout(k, perToken)); } ev('content_block_stop', { index: 0 }); ev('message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: tk.length } }); ev('message_stop', {}); s.end();
    });
  }); return new Promise((ok) => srv.listen(port, '127.0.0.1', () => ok({ url: 'http://127.0.0.1:' + srv.address().port, reqs, close: () => srv.close() })));
}
module.exports = { mock };
