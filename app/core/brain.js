// Talks to Claude. One Ask = one streamed answer, read line by line. An Ask can be started early and held until the person has finished speaking.
const { EventEmitter } = require('events'); const { LineReader } = require('./lines'); const { SYSTEM, FAST } = require('./prompt');

// Thinking is off on the quick model, because it has to answer in well under a second; the careful model always thinks, so its effort is kept low.
const MODELS = { __proto__: null,
  quick: { id: 'claude-haiku-5-5', thinking: { type: 'disabled' }, effort: 'low', max: 1500, fast: true },
  careful: { id: 'claude-opus-5-6', thinking: { type: 'adaptive' }, effort: 'low', max: 8000, fallback: true },
};

const HOME = 'https://api.anthropic.com';  // always said out loud: the library would otherwise take the address from a variable that any program can set, and the key would go there

class Ask extends EventEmitter {
  constructor(brain, turn, model, held) { super(); this.brain = brain; this.turn = turn; this.model = model; this.held = held; this.q = []; this.ctl = new AbortController(); this.t = { start: performance.now() }; this.done = false; this.dead = false; const said = turn.content.map((c) => c.text || '').join('').match(/<person>([\s\S]*?)<\/person>/); if (said) brain.quotes = /quot|["“”]|speech mark|inverted comma/i.test(said[1]); this.reader = new LineReader((a) => this.push(a), { quotes: !!brain.quotes }); this.ran = []; }
  push(a) { if (this.dead) return; if (!this.t.line) this.t.line = performance.now(); if (this.held) this.q.push(a); else this.emit('action', a); }
  release() { if (!this.held) return; this.held = false; this.t.release = performance.now(); const q = this.q; this.q = []; for (const a of q) { if (this.dead) return; this.emit('action', a); } if (this.over) { const o = this.over; this.over = null; this.emit(o[0], o[1]); } }
  finish(ev, x) { this.done = true; if (this.held) this.over = [ev, x]; else if (!this.dead) this.emit(ev, x); }
  abort() { if (this.dead) return; this.dead = true; this.q = []; this.ctl.abort(); }
}

class Brain {
  constructor({ apiKey, baseURL, log = () => {}, models } = {}) {
    const Anthropic = require('@anthropic-ai/sdk'); const C = Anthropic.default || Anthropic; const opt = { maxRetries: 2, timeout: 60000, logLevel: 'off', baseURL: baseURL || HOME };
    try { const { Agent } = require('undici'); opt.fetchOptions = { dispatcher: new Agent({ keepAliveTimeout: 55000, keepAliveMaxTimeout: 120000, connections: 6, pipelining: 1, connect: { rejectUnauthorized: true, minVersion: 'TLSv1.2' } }) }; const u = require('undici'); opt.fetch = u.fetch; } catch {}  // keep the connection open between requests: a new one costs a few round trips
    if (apiKey) opt.apiKey = apiKey; this.client = new C(opt); this.models = models || MODELS; this.history = []; this.log = log; this.warmT = -Infinity; this.stats = [];
  }
  // Opens the connection before it is needed. Listing models is free.
  async warm() { if (performance.now() - this.warmT < 40000) return; this.warmT = performance.now(); try { await this.client.models.retrieve(this.models.quick.id); return true; } catch (e) { this.warmT = -Infinity; return e; } }
  async check() { try { await this.client.models.retrieve(this.models.quick.id); return { ok: true }; } catch (e) { return { ok: false, ...explain(e) }; } }

  ask({ text, image, model = 'quick', held = false, zoom }) {
    const m = this.models[model]; const content = []; if (image) content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: image.toString('base64') } }); if (zoom) content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: zoom.toString('base64') } }); content.push({ type: 'text', text });
    const a = new Ask(this, { role: 'user', content }, model, held); this.warmT = performance.now(); this.run(a, m); return a;
  }
  async run(a, m) {
    const marked = { role: 'user', content: a.turn.content.map((c, i, all) => (i === all.length - 1 ? { ...c, cache_control: { type: 'ephemeral' } } : c)) };
    /* Nothing at all for a while means that the line is dead: say so instead of waiting for a minute. */
    let late = false, dog = null; const wake = (ms) => { clearTimeout(dog); dog = setTimeout(() => { late = true; a.ctl.abort(); }, ms); }; wake(this.patience || 15000);
    const req = { model: m.id, max_tokens: m.max, stream: true, system: [{ type: 'text', text: SYSTEM + (m.fast ? FAST : '') + (this.about || ''), cache_control: { type: 'ephemeral' } }], messages: [...this.history, marked], thinking: m.thinking, output_config: { effort: m.effort }, ...(m.speed ? { speed: m.speed } : {}) };
    try {
      const s = m.fallback ? await this.client.beta.messages.create({ ...req, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }, { signal: a.ctl.signal }) : await this.client.messages.create(req, { signal: a.ctl.signal }); let stop = null, usage = {};
      for await (const e of s) {
        if (a.dead) break; wake((this.patience || 15000) * (m.fast ? 2 : 8)); if (e.type === 'message_start') { a.t.open = performance.now(); usage = { ...e.message.usage }; } else if (e.type === 'content_block_delta' && e.delta.type === 'text_delta') { if (!a.t.first) a.t.first = performance.now(); a.reader.push(e.delta.text); } else if (e.type === 'message_delta') { stop = e.delta.stop_reason; Object.assign(usage, e.usage); }
      }
      clearTimeout(dog); if (a.dead) return; if (late || !stop) throw new Error('the connection broke off'); a.t.end = performance.now(); if (stop === 'refusal') return a.finish('fail', { kind: 'refused', say: 'I can’t help with that one.' }); a.reader.end(); a.usage = usage; this.note(a, m, usage); a.finish('end', { stop });
    } catch (e) { clearTimeout(dog); if (a.dead) return; if (late) { this.warmT = -Infinity; this.log('ai error', 'no answer'); return a.finish('fail', { kind: 'net', say: 'Claude is not answering. Simple commands still work.' }); } if (e.name === 'AbortError' || /abort/i.test(e.name || '')) return; this.log('ai error', e.status || '', String(e.message).slice(0, 200)); a.finish('fail', explain(e)); }
  }
  note(a, m, u) { const t = a.t; const r = { model: m.id, open: Math.round((t.open || 0) - t.start), first: Math.round((t.first || t.end) - t.start), line: Math.round((t.line || t.end) - t.start), total: Math.round(t.end - t.start), in: u.input_tokens, cached: u.cache_read_input_tokens, wrote: u.cache_creation_input_tokens, out: u.output_tokens }; this.stats.push(r); if (this.stats.length > 200) this.stats.shift(); this.log('ai', JSON.stringify(r)); }

  // The conversation only ever grows within a task. `text` is what was actually carried out.
  keep(a, text) { this.history.push(a.turn, { role: 'assistant', content: text.trim() || 'look' }); }
  // Between tasks the old pictures go: only the words are worth remembering.
  fresh(keepTurns = 6) {
    const h = []; for (let i = 0; i + 1 < this.history.length; i += 2) { const t = this.history[i].content.find((c) => c.type === 'text').text; const said = (t.match(/<person>[\s\S]*?<\/person>/) || [''])[0]; if (!said) { if (h.length) h[h.length - 1].content += '\n' + this.history[i + 1].content; continue; } h.push({ role: 'user', content: said }, { role: 'assistant', content: this.history[i + 1].content }); }
    this.history = h.slice(-keepTurns * 2).map((m) => ({ role: m.role, content: [{ type: 'text', text: typeof m.content === 'string' ? m.content.slice(-600) : m.content.map((c) => c.text || '').join('').slice(-600) }] }));
  }
  // Within one long task: drop pictures except the last two, but only now and then, since it means re-reading everything once.
  slim(max = 14) { const im = this.history.filter((m) => Array.isArray(m.content) && m.content.some((c) => c.type === 'image')); if (im.length < max) return; for (const m of im.slice(0, -2)) m.content = m.content.filter((c) => c.type !== 'image').map((c) => ({ type: 'text', text: c.text.replace(/<screen([^>]*)>[\s\S]*?<\/screen>/g, '<screen$1>(no longer shown)</screen>') })); }
}

function explain(e) {
  const s = e.status; if (s === 401 || s === 403) return { kind: 'key', say: 'Claude did not accept the key. Check it in the Slipstream window.' }; if (s === 429 && /monthly API usage|usage limits: your organization/i.test(e.message)) return { kind: 'credit', say: 'The Claude account has reached its monthly limit.' }; if (s === 429) return { kind: 'busy', say: 'Too many requests to Claude in a short time. Try again in a moment.' }; if (s === 400 && /specified (?:workspace )?API usage limits/i.test(e.message)) return { kind: 'credit', say: 'The spending limit set for this Claude account has been reached.' }; if (s === 400 && /credit|billing/i.test(e.message)) return { kind: 'credit', say: 'The Claude account is out of credit.' }; if (s >= 500) return { kind: 'busy', say: 'Claude is busy. Try again in a moment.' }; if (s === 404) return { kind: 'model', say: 'This Claude model is not available to the account.' };
  if (/connect|network|fetch|timeout|terminated|socket|ENOTFOUND|ECONN/i.test(String(e.message) + (e.cause && e.cause.code || ''))) return { kind: 'net', say: 'No connection to Claude. Simple commands still work.' }; return { kind: 'other', say: 'Something went wrong talking to Claude.' };
}
module.exports = { Brain, MODELS };
