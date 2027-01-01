// "Search for my messages in WhatsApp": works out what to look for, and where. The place they name decides. Without one, their own things are looked for where they are kept, and only the rest on the web.
const { named, own, inFront, isIn } = require('./where'); const { APPS, OWN, HOLDS } = require('./places'); const { MAC } = require('./os');

const DET = "(?:(?:my|our|some|the|all|any|a|an|old|older|recent|new|latest|those|these|that|this|of) )*", CONN = "(?:from|with|to|about|by|called|named|titled|saying|that says?|that said|containing|mentioning|regarding|of|for|where|on)";
const NOUNS = {
  messages: ['(?:(?:text|chat|direct|voice|group) )?(?:messages|chats|conversations)|texts|convos|dms', '(?:(?:text|voice|group|direct) )?message|(?:group )?chat(?! gpt)|conversation|convo|dm|voice note'],
  mail: ['e-?mails|e mails|mails?|inbox', 'e-?mail'], files: ['files|folders', 'file|folder|document'], music: ['songs|music|playlists|tracks|albums|podcasts', 'song|track|album|playlist|podcast'],
};
const KINDS = Object.entries(NOUNS).map(([k, [many, one]]) => [k, new RegExp(`^(?:${DET}(?:${many})|(?:my|our) (?:${one})|(?:a|an|the|that|this|some|any|one|another) (?:${one})(?=$))(?: (${CONN})\\b ?(.*))?$`, 'i'), new RegExp(`^${DET}(?:${one}) (${CONN})\\b ?(.*)$`, 'i')]);
const THING = '(?:(?:text |chat |group |direct )?(?:messages?|chats?|conversations?)|texts|dms|e-?mails?|mails?|inbox|songs?|music|playlists?|podcasts?|videos?|files?|account|history|library)';
const TANGLED = /\b(?:from|about|with|that|where|when|since|before|after|between|yesterday|today|last|this (?:week|month|morning|year)|sent|said|but|except|not)\b/i;
const bare = (t) => t.trim().replace(/^(?:(?:my|the|a|an|our|some) )+(?=\S)/i, '').replace(/^(?:my|the|our|some|all)(?: (?:my|our|the|of|own))*$/i, '');
// What is left to look for once the words for the kind of thing are gone: "my messages from Andrew" -> Andrew. `tangled`: more to it than a search box can take.
function topic(t) {
  let w = t.match(new RegExp(`^${DET}(.+?)(?:'s|s') (?:(?:text|voice) )?(?:messages?|chats?|texts?|conversations?|e-?mails?)$`, 'i')); if (w) return { kind: /mail/i.test(t) ? 'mail' : 'messages', text: w[1], by: 'from' };  /* "Andrew's messages" */
  w = t.match(new RegExp(`^${DET}(?:(?:text|voice|whatsapp) )?(messages?|texts?|chats?|voice notes?|e-?mails?|mails?) (?:that |which )?(.{1,40}?) (?:has |have |had |just |already )*(?:sent|wrote|texted|messaged|mailed|e-?mailed|forwarded)\\b ?(.*)$`, 'i')); if (w) { const who = bare(w[2]), kind = /mail/i.test(w[1]) ? 'mail' : 'messages'; return { kind, text: /^(?:i|we|they|he|she|you|someone|somebody)$/i.test(who) ? bare(w[3].replace(/^(?:to|me|us)\b ?/i, '')) : who, by: 'from', tangled: !/^(?:(?:to )?(?:me|us))?$/i.test(w[3]) }; }  /* "the message Andrew sent me yesterday" */
  for (const [kind, many, one] of KINDS) { const m = t.match(many) || t.match(one); if (!m) continue; const by = (m[1] || '').toLowerCase(), x = bare(m[2] || ''); if (kind === 'music' && by && !/^(?:by|called|named|titled|from)$/.test(by)) return { kind, text: bare(t), by }; if (kind === 'music' && !by) return { kind, text: '' }; return { kind, text: x, by, tangled: kind !== 'music' && (TANGLED.test(x) || x.split(' ').length > 5) }; }
  if (!/\b(?:lyrics|meaning|chords|tabs|charts?)\b/i.test(t) && (w = t.match(/^(?:the |that )?(?:song|track|album|artist|band|singer|podcast) (\S.*)$/i))) return { kind: 'music', text: w[1], by: 'called' };
  const m = t.match(/^(?:my|our) (?:documents|downloads|photos|pictures|screenshots|pdfs|videos|spreadsheets|presentations)(?: (?:from|of|about|called|named) (.*))?$/i); if (m) return { kind: 'files', text: bare(m[1] || ''), tangled: TANGLED.test(m[1] || '') };
  w = t.match(/^(?:my|our) ((?:\S+ ){0,3}(?:homework|essays?|assignments?|coursework|projects?|reports?|worksheets?|slides|presentation|spreadsheet|resume|cv|certificates?|invoices?|receipts?|screenshot|recordings?|pdf|timetable))$/i); return w ? { kind: 'files', text: w[1] } : { kind: null, text: t };
}
// "my email", "my messages": not the name of an app, but whatever they keep these things in.
const MINE = [['messages', /^(?:text )?(?:messages|chats|texts|dms|conversations)$/i], ['mail', /^(?:e-?mails?|e mails?|mails?|inbox|mailbox|e-?mail inbox)$/i], ['music', /^(?:music|songs)$/i]];
// On a Mac "Messages", "Mail" and "Music" are the names of programs too. Said like a name, they are meant; "my messages" are wherever they keep them.
const called = (s, ctx) => (MAC && /^(?:the )?(?:messages|mail|music)(?: app)?$/i.test(s.trim()) ? named(s.trim().replace(/^the /i, '').replace(/ app$/i, ''), ctx) : null);
const mine = (s) => { const t = s.trim().replace(/^(?:(?:my|our|the|your|an?|some|all) )+/i, ''), k = MINE.find(([, re]) => re.test(t)); return k ? own(k[0], at.ctx) || { kind: 'unknown', of: k[0] } : null; };
const at = (s, own_) => (!own_ && called(s, at.ctx)) || mine(s) || named(s.replace(new RegExp(` ${THING}$`, 'i'), ''), at.ctx) || named(s, at.ctx);
// "WhatsApp for dinner", "my WhatsApp messages from mum"
function placeFirst(r, loose) { const m = [...r.matchAll(/ (for|from|with|about|to find|that says?|called|by|on) /gi)]; for (const x of m) { const head = r.slice(0, x.index), h = head.match(new RegExp(`^((?:my|our|the) )?(.+?)( ${THING})?$`, 'i')); if (!h || !(loose || h[1] || h[3])) continue; const g = mine(h[2]); if (g && !loose) continue; const p = g || named(h[2], at.ctx); if (p && (p.kind !== 'web' || loose)) return { place: p, what: (h[3] ? h[3].trim() + ' ' + x[1] + ' ' : '') + r.slice(x.index + x[0].length) }; } return null; }
// What is left of "WhatsApp" when its end was not heard. Only behind their messages: there it can be nothing else.
const HALF = /^(?:what(?:'?s)?|wh?ats?|watt?'?s?|wot'?s?|what'?s (?:a|up|at|ah|that|an))$/i, half = (what, tail) => (HALF.test(tail.trim()) && topic(what).kind === 'messages' ? named('WhatsApp', at.ctx) : null);
// "my messages in WhatsApp", "lofi on YouTube", "my messages in WhatsApp from mum"
function placeLast(r) {
  const m = [...r.matchAll(/(?:^| )(?:in|on|inside|using|through|via|within|over on|over in) (?:the |(my |our ))?/gi)].reverse();
  for (const x of m) { const what = r.slice(0, x.index).trim(), tail = r.slice(x.index + x[0].length); const p = at(tail, !!x[1]) || half(what, tail); if (p) return { place: p, what, last: true }; for (const y of [...tail.matchAll(/ (?:for|from|with|about|to|that says?|called|saying) /gi)]) { const q = named(tail.slice(0, y.index), at.ctx), k = topic(what); if (q && k.kind && !k.text) return { place: q, what: what + tail.slice(y.index) }; } }
  /* the "in" was lost, or is stuck to the word before or after it: "messages from Andrew Invats app", "Bluetoothin settings" */
  const w = r.split(' '); for (let n = Math.min(3, w.length - 1); n; n--) {
    const tail = w.slice(-n).join(' '), end = w.slice(0, -n).join(' '), p = mine(tail) ? null : named(tail, at.ctx); if (!p || /^(?:web|files|browser)$/.test(p.kind) || /(?:^| )(?:about|for|of|with|like|is|are|called|or|vs|to|than|from|by|the|a|new|use|install|download)$/i.test(end)) continue; const stuck = end.match(/^(.*[a-z]{4,})in$/i), and = end.match(/^(.+) (?:and|an|vin|inn|en|ian|then|thin|than|been)$/i);
    if (p.guess && /^(?:in|on|an|inn)(?=[a-z'])/i.test(tail)) return { place: p, what: end, last: true }; if (p.kind === 'app' && stuck) return { place: p, what: stuck[1], last: true }; if (p.key === 'settings' && and) return { place: p, what: and[1], last: true }; if (OWN.messages.includes(p.key) || OWN.music.includes(p.key)) return { place: p, what: end.replace(/ (?:and|an|in|on|vin|inn|en|ian|then|thin|than|been)$/i, ''), last: true };
  }
  return null;
}
const tell = (kind) => ({ op: 'tell', text: kind === 'mail' ? 'Where is your mail? Say “in Gmail” or “in Outlook”.' : 'Which app are your messages in? For example, say “in WhatsApp”.', label: 'Which app?', pace: 'whole' });
const web = (q) => 'https://www.google.com/search?q=' + encodeURIComponent(q);

// What comes before the request when it went wrong the first time, or when they put it politely: "no, not in Opera, I said look for my messages".
const LEAD = new RegExp(`^(?:(?:no+|nope|nah|wrong|sorry|listen|not (?:that|this|there)(?: one)?|not (?:in |on |the )?\\S+(?: gx| browser| chrome| edge)?|i (?:said|meant|mean|asked(?: you)? to|told you to|just want to|(?:only )?(?:want|need|have|would like|wanted|was trying|am trying) to)|i'd like to|i wanna|i gotta|let me|let's|help me(?: to)?|i'm (?:trying|looking) to|(?:can|could) i) )+(?=(?:(?:in|on|inside|using|with|use) .{1,30}? )?(?:search|look|find)\\b)`, 'i');

// -> a step, or null when this is nothing for a search or the AI understands it better. `more: true`: this is the beginning, the AI has to do the rest.
function look(said, ctx = {}) {
  at.ctx = ctx; let c = said.replace(/[’‘]/g, "'").replace(/[,!?;:"“”]+(?=\s|$)|\.+(?=\s|$)/g, '').replace(/\s+/g, ' ').trim().replace(LEAD, ''), inside = ctx.in || null, m;
  c = c.replace(/^(?:serge|surge|searge|sarge|church|searched|searches) (for )?(?=(.{2,30}?) (?:for|in|on) )/i, (m, f, x) => (f ? /^s[eau]+rge/i.test(m) : (named(x, ctx) || { kind: 'web' }).kind !== 'web') ? 'search ' + (f || '') : m);  /* "Serge WhatsApp for mum" */
  if (inside) c = c.replace(/^(?:and|then|can|an|in|hand|end|on) (?=(?:search|look|find)\b)/i, '');  /* what is left of "open WhatsApp and" */
  /* "in WhatsApp, search for mum", "use WhatsApp to look for mum" */
  if ((m = c.match(/^(?:in|on|inside|using|with|use|go (?:to|on|in|into)|open) (.{1,30}?) (?:app )?(?:to |and |please |can you |you )?((?:search(?:ed)?|look|find)\b.*)$/i)) || (m = c.match(/^((?!(?:search|look|find|google|and|then)\b)\S+(?: \S+){0,2}) (search(?:ed)? for\b.*)$/i))) { const p = called(m[1], ctx) || mine(m[1]) || named(m[1], ctx); if (p && p.kind !== 'web') { inside = p; c = m[2].replace(/^searched/i, 'search'); } }
  m = c.match(/^(search|google|look|find|hunt)(?: (?:me|us))?(?: (up|for|through|in|on|inside|over|around))?(?: (for))? (.+)$/i); if (!m) return null; const verb = m[1].toLowerCase(), prep = (m[2] || '').toLowerCase(); let r = m[4]; if (verb === 'look' && !prep || /^(?:it|that|this|for|up|at|them)$/i.test(r)) return null;
  const find = verb === 'find' || verb === 'look' && prep === 'in'; let hit = null; if (/^(?:in|on|inside|through|over|around)$/.test(prep)) { hit = placeFirst(r, true) || (at(r) ? { place: at(r), what: (r.match(new RegExp(THING + '$', 'i')) || [''])[0] } : null); if (!hit && prep !== 'through') return null; }
  if (!hit && (m = c.match(/^(?:search|look|find)(?: (?:on|in|through|around|up))? (?:this|the) (?:page|document|file|pdf|site|website|article|text|sheet|spreadsheet) for (.+)$/i))) return { op: 'find', where: { kind: 'page', key: 'page', name: 'this page' }, text: bare(m[1]), label: `Find ${bare(m[1])}`, pace: 'whole' };
  if (!hit) { const online = r.match(/^(.+?) (?:online|on the (?:web|internet)|on google)$/i); hit = online ? { place: { kind: 'web' }, what: online[1], last: true } : placeLast(r) || placeFirst(r, verb === 'search' && !prep); }
  if (!hit) { const own_ = r.match(new RegExp(`^((?:my|our) )?(.+?)( ${THING})?$`, 'i')), p = own_ && (own_[1] || own_[3] || (verb === 'search' && !prep)) && (mine(own_[2]) || named(own_[2], ctx)); if (p && p.kind !== 'web') hit = { place: p, what: (own_[3] || '').trim(), last: true }; }
  /* "search for WhatsApp": with the app on this PC they want the app */
  if (!hit && !inside && verb !== 'google') { const p = named(r, ctx); if (p && p.kind === 'app' && (r.length > 5 || APPS[r.toLowerCase()])) return ctx.ai ? null : { op: 'launch', app: p.id, name: p.name, label: `Open ${p.name}`, pace: 'whole' }; }
  if (inside && ctx.weak && inside === ctx.in) { const k = topic(r).kind; if (k && !HOLDS[k].includes(inside.key)) inside = null; }  /* the app they used a moment ago is meant, but not for things that are kept elsewhere */
  if (hit) return build(hit.place, hit.what, ctx, hit.last ? 'careful' : 'whole'); if (verb === 'google') return build({ kind: 'web' }, r, ctx, 'whole'); if (inside) return build(inside, r, ctx, 'whole');
  if (/\b(?:in|on) (?:this|that|here)\b|\bhere$/i.test(r)) { m = r.match(/^(?:the words? |the text |the phrase )?(.+?) (?:in|on) this (?:page|document|file|pdf|site|website|article|text|sheet|spreadsheet)$/i); return m && (!ctx.ai || /^(?:the )?(?:words?|text|phrase) /i.test(r)) ? { op: 'find', where: { kind: 'page', key: 'page', name: 'this page' }, text: bare(m[1]), label: `Find ${bare(m[1])}`, pace: 'careful' } : null; }
  /* their own messages or mail, in something whose name was not understood: it asks, or the AI works it out, but nobody wants that on the web */
  const lost = r.match(/^((?:(?:all|some|any|old|recent|new|latest|of) )*(?:my|our|the|all) .+?) (?:in|on|inside|using|through|via|within)(?: (?:the |my |our )?\S+(?: \S+){0,2})?$/i), of = lost && topic(lost[1]).kind; if (/^(?:messages|mail)$/.test(of || '')) { if (/ (?:in|on|inside|using|through|via|within)$/i.test(r)) r = lost[1]; else return ctx.ai ? null : tell(of); }
  const t = topic(r); if (t.kind) { const p = t.kind === 'files' ? named('files') : own(t.kind, ctx); if (p) return build(p, r, ctx, 'whole'); if (ctx.ai) return null; if (t.kind === 'music') return build(named('youtube', ctx), r, ctx, 'whole'); return tell(t.kind); }
  if (find) return null; if (ctx.ai && /^(?:my|our) /i.test(r)) return null; const f = inFront(ctx); if (f) return ctx.ai ? null : build(f, r, ctx, 'whole'); return build({ kind: 'web' }, r, ctx, 'whole');
}
// "lofi beats" is a word the recognizer does not know: it writes "low fiber beets". Where music is kept, that is what it means.
const LOFI = "(?:lo+w?|lof|loaf)[- ]?(?:f[iy]e?|five|fib(?:er|re|e)s?|fits?)|lof[iy]e?|loafy|lowf[iy]|l\\.?f\\.?[iy]\\.?", LOFI_AND = new RegExp(`\\b(?:${LOFI})(?:['’]?s)? (be[ae]?[tdkrg]s?|bees|be[iy]gs?|b[ei]gs?|music|radio|hip ?hop|playlist|mix|songs?|girl|jazz|piano|study|sleep|chill)\\b`, 'i'), LOFI_ONLY = new RegExp(`^(?:${LOFI})(?:['’]?s)?$`, 'i');
const spell = (t, p) => (HOLDS.music.includes(p.key) ? t.replace(LOFI_AND, (m, w) => 'lofi ' + (/^b/i.test(w) ? 'beats' : w)).replace(LOFI_ONLY, 'lofi') : t);
function build(place, what, ctx, pace) {
  what = spell(what, place);
  if (place.kind === 'unknown') return ctx.ai ? null : tell(place.of);
  if (place.kind === 'web') return what ? { op: 'open', url: web(what), label: `Search for ${what}`.slice(0, 60), pace: 'whole', open: true } : null; let t = topic(what); const talk = OWN.messages.includes(place.key) || OWN.mail.includes(place.key), chat = talk || place.kind === 'app' || place.kind === 'files' || t.kind; if (talk && !t.kind && /\b(?:messages?|chats?|texts?|conversations?|e-?mails?)\b/i.test(what)) t = { kind: null, tangled: true, text: what.replace(/\b(?:(?:text )?messages?|chats?|texts?|conversations?|e-?mails?|my|me|the|that|which|i|we|sent|got|had|have|to|with|from|said|told|wrote|a|an|some|all)\b/gi, ' ').replace(/\s+/g, ' ').trim() }; let q = (t.kind || t.tangled ? bare(t.text) : chat ? bare(what) : what).trim(); if (talk) q = q.replace(/^(?:friend|brother|sister|cousin|teacher|boss|colleague|neighbou?r|classmate) (?=\p{Lu})/u, '');
  if (t.tangled) { if (ctx.ai) return place.front || !place.id ? null : { op: 'launch', app: place.id, name: place.name, label: `Open ${place.name}`, pace, more: true }; q = q.split(TANGLED)[0].trim() || q; } if (t.kind === 'mail' && t.by === 'from' && q && /^(?:gmail|outlook)$/.test(place.key)) q = 'from:' + (/ /.test(q) ? `(${q})` : q);
  const where = { ...place }, label = `Search ${place.name}${q ? ' for ' + q.replace(/^from:\(?|\)$/g, '') : ''}`.slice(0, 60), direct = q && ((place.kind === 'app' && place.uri) || (place.kind === 'site' && place.q)); if (direct) return { op: 'open', url: direct.replace('%s', encodeURIComponent(q)), where, label, pace, open: true };
  if (place.kind === 'site' && !q && place.q) return { op: 'open', url: place.url, name: place.name, where, label: `Open ${place.name}`, pace, open: true }; return { op: 'find', where, text: q, label, pace };
}
// "my WhatsApp messages", "my messages in WhatsApp", "my messages": the app to open for this.
function place(t, ctx = {}) { at.ctx = ctx; const c = t.replace(/[.,!?]+$/, ''), m = c.match(new RegExp(`^(?:(?:my|our|the) )?(.+?) ${THING}$`, 'i')), p = m && named(m[1], ctx); if (p && p.kind !== 'web' && p.kind !== 'files') return p; const l = placeLast(c); if (l && l.place.kind !== 'web' && topic(l.what).kind && !topic(l.what).text) return l.place; const g = /^(?:chats?|songs)$/i.test(c) ? null : mine(c); return g && g.kind !== 'unknown' ? g : null; }
// For the AI: "search WhatsApp for Andrew". The words are taken as they are.
function seek(name, text, ctx) { const p = /^(?:here|this|(?:this|the) (?:page|app|window|document|chat))$/i.test(name.trim()) ? { kind: 'page', key: 'page', name: 'this page' } : named(name, ctx); if (!p) return null; if (p.kind === 'web') return { op: 'open', url: text ? web(text) : 'https://www.google.com' }; const u = text && ((p.kind === 'app' && p.uri) || (p.kind === 'site' && p.q)); return u ? { op: 'open', url: u.replace('%s', encodeURIComponent(text)), where: p } : { op: 'find', where: p, text: text || '' }; }
// The step that opens a place.
const go = (p, extra = {}) => (p.id ? { op: 'launch', app: p.id, name: p.name, label: `Open ${p.name}`, pace: 'normal', ...extra } : p.url ? { op: 'open', url: p.url, name: p.name, label: `Open ${p.name}`, pace: 'normal', ...extra } : p.front ? null : { op: 'find', where: p, text: '', label: `Open ${p.name}`, pace: 'normal', ...extra });
// Something for the AI to do in an app that they name ("reply to Andrew on WhatsApp"): the app is opened at once, so that it is there when the AI looks.
const DOING = /^(?:write|make|create|play|send|reply|respond|message|text|draw|add|put|draft|post|call|ring|ask|tell|start|set|schedule|sort|edit|change|fix|calculate|read|check|find|copy|save|turn|mute|join|delete|rename|type|open|show|go|look|search)\b/i;
function app(said, ctx = {}) {
  at.ctx = ctx; const c = said.replace(/[,!?;:"“”]+(?=\s|$)|\.+(?=\s|$)/g, '').trim(); if (!DOING.test(c)) return null; const near = (t) => { const w = t.split(' '); for (let n = Math.min(3, w.length); n; n--) { const p = named(w.slice(0, n).join(' '), ctx); if (p) return p; } return null; };
  let p = null; for (const x of [...c.matchAll(/ (?:in|on|inside|using|with|via|through) (?:the |my )?/gi)].reverse()) if ((p = near(c.slice(x.index + x[0].length)))) break; if (!p && /^(?:send|reply|respond|write|read|check)\b/i.test(c)) { const m = c.match(/\b(?:a|an|the|my|that|this) (\S+(?: \S+)?)/gi) || []; for (const x of m) { const q = near(x.replace(/^\S+ /, '')); if (q && OWN.messages.includes(q.key)) { p = q; break; } } }
  return p && p.kind === 'app' && !isIn({ title: ctx.title, exe: ctx.exe }, p) ? go(p, { more: true }) : null;
}
const seen = (said, ctx) => { const s = look(said, ctx); return s ? { ...s, seek: true } : s; };
module.exports = { look: seen, topic, place, app, go, seek, called };
